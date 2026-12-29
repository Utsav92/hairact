"""Photo analysis, hairstyle generation and barber keyframes. Runs on the single model thread."""
import json
import time
import uuid

import cv2
import numpy as np
import psutil
from PIL import Image

from . import composite, instructions, parsing, store
from .config import GEN_SIDE, WORK_SIDE
from .generator import ADAPTERS

generator = ADAPTERS["klein"]()


def fit(rgb: np.ndarray, side: int) -> np.ndarray:
    h, w = rgb.shape[:2]
    s = min(1.0, side / max(h, w))
    nw, nh = max(64, int(w * s) // 16 * 16), max(64, int(h * s) // 16 * 16)
    return cv2.resize(rgb, (nw, nh), interpolation=cv2.INTER_AREA)


def save(path, arr):
    Image.fromarray(arr).save(path)


def load_rgb(path):
    return np.array(Image.open(path).convert("RGB"))


def _palette(labels):
    colors = (np.random.default_rng(4).integers(40, 255, (len(parsing.LABELS), 3))).astype(np.uint8)
    colors[0] = 0
    return colors[labels]


def analyze(rgb: np.ndarray) -> dict:
    rgb = fit(rgb, WORK_SIDE)
    t = time.time()
    labels = parsing.parse(rgb)
    parse_s = time.time() - t
    t = time.time()
    pts, pose = parsing.landmarks(rgb)
    lm_s = time.time() - t
    if pts is None:
        raise ValueError("No face found. Use a well-lit, mostly front-facing photo of one person.")
    pid = store.new_project()
    d = store.project_dir(pid)
    hair = cv2.GaussianBlur((labels == parsing.HAIR).astype(np.float32), (0, 0), 1.2)
    save(d / "photo.png", rgb)
    save(d / "hair.png", (hair * 255).astype(np.uint8))
    save(d / "labels.png", labels)
    save(d / "parse.png", (0.45 * rgb + 0.55 * _palette(labels)).astype(np.uint8))
    meta = {"id": pid, "width": rgb.shape[1], "height": rgb.shape[0], "pose": pose,
            "landmarks": np.round(pts, 2).tolist(), "morphology": parsing.morphology(pts),
            "hair_fraction": float((labels == parsing.HAIR).mean()),
            "latency": {"face_parsing_s": round(parse_s, 3), "landmarks_s": round(lm_s, 3)}}
    (d / "meta.json").write_text(json.dumps(meta))
    return meta


def meta(pid):
    return json.loads((store.project_dir(pid) / "meta.json").read_text())


def _clip_score(rgb, text):
    try:
        import torch
        from transformers import CLIPModel, CLIPProcessor

        from .config import CLIP_REPO
        global _clip
        if "_clip" not in globals():
            _clip = (CLIPModel.from_pretrained(CLIP_REPO, local_files_only=True).eval(),
                     CLIPProcessor.from_pretrained(CLIP_REPO, local_files_only=True))
        model, proc = _clip
        with torch.no_grad():
            out = model(**proc(text=[text], images=Image.fromarray(rgb), return_tensors="pt",
                               padding=True, truncation=True))
        return round(float(out.logits_per_image[0, 0]) / float(model.logit_scale.exp()), 4)
    except Exception:
        return None


def _measure(src, raw, out, alpha, src_pts, out_labels):
    """Measured values only. None means not measurable."""
    outside = alpha < 0.01
    mse = float(np.mean((raw[outside].astype(np.float32) - src[outside]) ** 2)) if outside.any() else None
    out_pts, _ = parsing.landmarks(out)
    drift = None
    if out_pts is not None:
        iod = np.linalg.norm(src_pts[33, :2] - src_pts[263, :2])
        inner = [33, 133, 362, 263, 1, 61, 291, 13, 14]
        drift = round(float(np.linalg.norm(out_pts[inner, :2] - src_pts[inner, :2], axis=1).mean() / iod), 4)
    return {"raw_psnr_outside_mask_db": None if not mse else round(10 * np.log10(255 ** 2 / mse), 2),
            "edited_area_fraction": round(float((alpha > 0.5).mean()), 4),
            "landmark_drift_over_interocular": drift,
            "hair_fraction_after": round(float((out_labels == parsing.HAIR).mean()), 4)}


def run_edit(src, prompt, edit_hair, edit_beard, seed, reference=None, progress=lambda *_: None):
    """Generate, align to the source, composite inside the protection mask. Returns (out, alpha, labels, metrics)."""
    meta_pts, _ = parsing.landmarks(src)
    small = fit(src, GEN_SIDE)
    images = [small] + ([fit(reference, GEN_SIDE)] if reference is not None else [])
    progress("loading model" if generator.model is None else "generating")
    raw, gen_s = generator.edit(images, prompt, seed)
    progress("compositing")
    raw = cv2.resize(raw, (src.shape[1], src.shape[0]), interpolation=cv2.INTER_LANCZOS4)
    gen_pts, _ = parsing.landmarks(raw)
    raw = composite.align(raw, gen_pts, meta_pts)
    src_labels, raw_labels = parsing.parse(src), parsing.parse(raw)
    alpha = composite.edit_alpha(src_labels, raw_labels, meta_pts, edit_hair, edit_beard)
    raw = composite.match_tone(raw, src, alpha)
    if edit_hair:
        alpha = composite.edit_alpha(src_labels, raw_labels, meta_pts, edit_hair, edit_beard,
                                     composite.changed_pixels(src, raw))
    out = composite.blend(src, raw, alpha)
    out_labels = parsing.parse(out)
    m = _measure(src, raw, out, alpha, meta_pts, out_labels)
    import mlx.core as mx
    m.update(generation_s=round(gen_s, 2), model=generator.name, backend=generator.backend,
             resolution=f"{small.shape[1]}x{small.shape[0]}", steps=4, seed=seed,
             mlx_peak_gb=round(mx.get_peak_memory() / 1e9, 2),
             process_rss_gb=round(psutil.Process().memory_info().rss / 1e9, 2))
    return out, alpha, out_labels, m


def _save_layers(d, rid, out, alpha, labels):
    """PNG result plus RGBA hair layer used by the live tracked preview."""
    save(d / f"{rid}.png", out)
    hair = cv2.GaussianBlur((labels == parsing.HAIR).astype(np.float32), (0, 0), 1.5)
    save(d / f"{rid}_hair.png", (hair * 255).astype(np.uint8))
    save(d / f"{rid}_layer.png", np.dstack([out, (hair * 255).astype(np.uint8)]))


def generate(pid, spec, seed=1, variations=1, reference=None, title="", progress=lambda *_: None):
    d = store.project_dir(pid)
    src = load_rgb(d / "photo.png")
    ref = load_rgb(d / reference) if reference else None
    prompt, hair, beard = instructions.to_prompt(spec, reference is not None)
    if not (hair or beard):
        raise ValueError("Nothing to change: choose a style, color or beard option.")
    ids = []
    for i in range(variations):
        out, alpha, labels, m = run_edit(src, prompt, hair, beard, seed + i, ref, progress)
        m["clip_similarity_to_request"] = _clip_score(out, prompt.split(" Keep the same")[0])
        m["prompt"] = prompt
        rid = uuid.uuid4().hex[:16]
        _save_layers(d, rid, out, alpha, labels)
        store.add_result(pid, rid, "image", title or "Custom edit", spec, m)
        ids.append(rid)
    return {"results": ids}


# Clipper keyframes: the generated states that the virtual barber reveals locally.
STAGES = [("short", 25, "a short scissor cut, about 25 mm long evenly all over the head"),
          ("buzz", 6, "a very short 6 mm clipper buzz cut evenly all over the head"),
          ("bald", 0, "a completely clean shaved bald head with a smooth natural scalp")]


def barber(pid, seed=1, progress=lambda *_: None):
    d = store.project_dir(pid)
    src = load_rgb(d / "photo.png")
    timings = {}
    # Each stage is conditioned on the original so identity error does not accumulate.
    for name, mm, desc in STAGES:
        if (d / f"stage_{name}.png").exists():
            continue
        progress(f"generating {name} keyframe ({mm} mm)")
        # The bald wording used by normal edits also removes the tufts behind the ears.
        prompt = (instructions.to_prompt({"length": "bald"})[0] if name == "bald" else
                  f"Change the hairstyle to: {desc}. Keep the existing facial hair exactly as it is. {instructions.KEEP}")
        out, alpha, labels, m = run_edit(src, prompt, True, False, seed)
        _save_layers(d, f"stage_{name}", out, alpha, labels)
        timings[name] = m["generation_s"]
    return {"stages": {name: {"mm": mm, "url": f"/files/{pid}/stage_{name}.png",
                              "hair": f"/files/{pid}/stage_{name}_hair.png"} for name, mm, _ in STAGES},
            "generation_s": timings}


def refine(pid, filename, seed=1, progress=lambda *_: None):
    """Generative clean-up of an interactively cut preview, keeping the user's cut lengths."""
    d = store.project_dir(pid)
    src = load_rgb(d / filename)
    prompt = ("Turn this rough haircut preview into a clean, natural, realistic haircut. Keep exactly the same hair "
              "length in every area, the same hair outline and fade pattern. Smooth the transitions between lengths. "
              f"Keep the existing facial hair exactly as it is. {instructions.KEEP}")
    out, alpha, labels, m = run_edit(src, prompt, True, False, seed, progress=progress)
    m["prompt"] = prompt
    rid = uuid.uuid4().hex[:16]
    _save_layers(d, rid, out, alpha, labels)
    store.add_result(pid, rid, "image", "Refined interactive cut", {}, m)
    return {"results": [rid]}
