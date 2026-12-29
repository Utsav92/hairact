import io
import json
import re
import threading
import time
import traceback
import uuid
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

import numpy as np
import psutil
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageDraw, ImageOps
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import catalog, config, depth, instructions, pipeline, store, video

app = FastAPI(title="HairAct local inference service")
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])
LOCAL = {"localhost", "127.0.0.1"}
# One thread owns every model: MLX streams are thread-local and unified memory is shared.
worker = ThreadPoolExecutor(max_workers=1)
jobs: dict[str, dict] = {}
lock = threading.Lock()


@app.middleware("http")
async def local_origin_only(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and urlparse(origin).hostname not in LOCAL:
        return JSONResponse({"detail": "cross-origin requests are not allowed"}, 403)
    return await call_next(request)


@app.exception_handler(KeyError)
async def missing(_, exc):
    return JSONResponse({"detail": "not found"}, 404)


@app.exception_handler(ValueError)
async def bad(_, exc):
    return JSONResponse({"detail": str(exc)}, 422)


def submit(kind, fn, *args, **kw):
    jid = uuid.uuid4().hex[:12]
    job = jobs[jid] = {"id": jid, "kind": kind, "status": "queued", "stage": "queued", "created": time.time()}

    def run():
        job.update(status="running", started=time.time())
        try:
            job["result"] = fn(*args, progress=lambda s: job.update(stage=s), **kw)
            job.update(status="done", stage="done")
        except Exception as e:
            traceback.print_exc()
            job.update(status="error", error=str(e))
        job["seconds"] = round(time.time() - job["started"], 2)

    worker.submit(run)
    return job


async def read_upload(file: UploadFile, limit_mb: int) -> bytes:
    data = await file.read(limit_mb * 1024 * 1024 + 1)
    if len(data) > limit_mb * 1024 * 1024:
        raise HTTPException(413, f"file exceeds {limit_mb} MB")
    return data


def decode_image(data: bytes) -> np.ndarray:
    try:
        return np.array(ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB"))
    except Exception as e:
        raise ValueError("not a readable image") from e


@app.get("/api/status")
def status():
    from huggingface_hub import try_to_load_from_cache

    def have(repo, f):
        return isinstance(try_to_load_from_cache(repo, f), str)

    vm = psutil.virtual_memory()
    g = pipeline.generator
    return {
        "backend": g.backend,
        "models": [
            {"role": "Hairstyle generation", "name": g.name, "runtime": "MLX", "loaded": g.model is not None,
             "installed": have(config.GEN_REPO, "transformer/0.safetensors"), "load_s": g.load_seconds},
            {"role": "Face parsing", "name": config.PARSE_REPO, "runtime": "PyTorch MPS",
             "installed": have(config.PARSE_REPO, "model.safetensors")},
            {"role": "Instruction parsing", "name": config.LLM_REPO, "runtime": "MLX (rules first)",
             "installed": have(config.LLM_REPO, "config.json")},
            {"role": "Depth", "name": config.DEPTH_REPO, "runtime": "PyTorch MPS",
             "installed": have(config.DEPTH_REPO, "config.json")},
            {"role": "Live tracking", "name": "MediaPipe face/hair/hand", "runtime": "browser WebAssembly + GPU",
             "installed": (config.MODELS / "hair_segmenter.tflite").exists()},
        ],
        "not_supported": ["interaction-conditioned video generation", "real-time neural video rendering",
                          "FLAME/DECA reconstruction", "Gaussian splatting", "LoRA training", "cloud GPU backend"],
        "memory": {"total_gb": round(vm.total / 1e9, 1), "available_gb": round(vm.available / 1e9, 1),
                   "process_rss_gb": round(psutil.Process().memory_info().rss / 1e9, 2)},
    }


@app.get("/api/catalog")
def get_catalog():
    return {"presets": catalog.PRESETS, "beards": catalog.BEARDS, "colors": catalog.COLORS}


@app.get("/api/recommend")
def recommend(shape: str = "oval", length: str | None = None, texture: str | None = None,
              maintenance: str | None = None):
    return catalog.recommend(shape, length, texture, maintenance)


class Interpret(BaseModel):
    text: str = Field(max_length=500)
    state: dict = {}
    use_llm: bool = True


@app.post("/api/interpret")
def interpret(req: Interpret):
    state = instructions.validate(req.state)
    ruled = instructions.rules(req.text)
    used, warning, delta = "rules", None, {}
    if req.use_llm:
        try:
            delta = worker.submit(instructions.llm, req.text, state).result(timeout=600)
            used = f"rules + {config.LLM_REPO}"
        except Exception as e:
            warning = f"language model unavailable, used rules only: {e}"
    # The model may only fill gaps: color and beard are never taken unless the text mentions them.
    words = req.text.lower()
    if not re.search(r"colou?r|dye|blond|silver|highlight|brown|black|red|#", words):
        delta.pop("color", None), delta.pop("highlights", None)
    if not re.search(r"beard|moustache|mustache|stubble|shave|goatee", words) or "beard" in ruled:
        delta.pop("beard", None)
    if any(k in ruled for k in ("preset", "length")):
        delta.pop("length", None), delta.pop("extra", None)
    delta.update(ruled)
    spec = instructions.merge(state, delta)
    question = None if spec != state or "beard" in ruled else \
        "What should change: length, style, color or beard?"
    return {"spec": spec, "delta": delta, "parser": used, "warning": warning, "question": question,
            "prompt": instructions.to_prompt(spec)[0] if spec else None}


@app.post("/api/projects")
async def create_project(file: UploadFile = File(...)):
    rgb = decode_image(await read_upload(file, 25))
    return worker.submit(pipeline.analyze, rgb).result(timeout=300)


@app.get("/api/projects")
def list_projects():
    return store.projects()


@app.get("/api/projects/{pid}")
def get_project(pid: str):
    return {**pipeline.meta(pid), "results": store.results(pid)}


@app.delete("/api/projects/{pid}")
def delete_project(pid: str):
    store.delete_project(pid)
    return {"ok": True}


@app.delete("/api/projects")
def delete_all():
    store.delete_all()
    return {"ok": True}


@app.post("/api/projects/{pid}/reference")
async def reference(pid: str, file: UploadFile = File(...)):
    d = store.project_dir(pid)
    name = f"ref_{uuid.uuid4().hex[:8]}.png"
    pipeline.save(d / name, pipeline.fit(decode_image(await read_upload(file, 25)), config.WORK_SIDE))
    return {"reference": name}


class Generate(BaseModel):
    spec: dict = {}
    seed: int = Field(1, ge=0, le=2**31)
    variations: int = Field(1, ge=1, le=4)
    reference: str | None = None
    title: str = Field("", max_length=80)


@app.post("/api/projects/{pid}/generate")
def generate(pid: str, req: Generate):
    d = store.project_dir(pid)
    if req.reference and not (re.fullmatch(r"ref_[0-9a-f]{8}\.png", req.reference) and (d / req.reference).exists()):
        raise ValueError("unknown reference")
    return submit("generate", pipeline.generate, pid, instructions.validate(req.spec), req.seed,
                  req.variations, req.reference, req.title)


@app.post("/api/projects/{pid}/barber")
def barber(pid: str):
    store.project_dir(pid)
    return submit("barber", pipeline.barber, pid)


@app.post("/api/projects/{pid}/refine")
async def refine(pid: str, file: UploadFile = File(...)):
    d = store.project_dir(pid)
    rgb = decode_image(await read_upload(file, 25))
    name = f"cut_{uuid.uuid4().hex[:8]}.png"
    src = pipeline.load_rgb(d / "photo.png")
    pipeline.save(d / name, np.array(Image.fromarray(rgb).resize((src.shape[1], src.shape[0]), Image.LANCZOS)))
    return submit("refine", pipeline.refine, pid, name)


@app.post("/api/projects/{pid}/video")
async def video_job(pid: str, spec: str, file: UploadFile = File(...)):
    d = store.project_dir(pid)
    name = f"input_{uuid.uuid4().hex[:8]}.mp4"
    (d / name).write_bytes(await read_upload(file, 200))
    return submit("video", video.process, pid, name, instructions.validate(json.loads(spec)))


@app.post("/api/projects/{pid}/depth")
def depth_cloud(pid: str):
    store.project_dir(pid)
    return worker.submit(depth.depth, pid).result(timeout=600)


@app.get("/api/jobs/{jid}")
def job(jid: str):
    return jobs[jid]


@app.get("/api/results")
def all_results():
    return store.results()


@app.post("/api/results/{rid}/favorite")
def favorite(rid: str, value: bool = True):
    store.set_favorite(rid, value)
    return {"ok": True}


@app.get("/files/{pid}/{name}")
def files(pid: str, name: str, label: bool = False):
    d = store.project_dir(pid)
    if not re.fullmatch(r"[A-Za-z0-9_]+\.(png|mp4)", name) or not (d / name).is_file():
        raise KeyError(name)
    if label and name.endswith(".png"):
        im = Image.open(d / name).convert("RGB")
        ImageDraw.Draw(im).text((10, im.height - 18), "AI-generated appearance edit (HairAct)", fill="white",
                                stroke_width=2, stroke_fill="black")
        buf = io.BytesIO()
        im.save(buf, "PNG")
        return Response(buf.getvalue(), media_type="image/png")
    return FileResponse(d / name)


if (config.MODELS).is_dir():
    app.mount("/models", StaticFiles(directory=config.MODELS), name="models")
if config.FRONTEND.is_dir():
    app.mount("/", StaticFiles(directory=config.FRONTEND, html=True), name="ui")
