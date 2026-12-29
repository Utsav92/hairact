"""Video edit: generated keyframes, landmark + optical-flow propagation. Not a video diffusion model."""
import subprocess
import time
import uuid

import cv2
import numpy as np

from . import composite, instructions, parsing, pipeline, store

MAX_FRAMES = 240


def scene_cut(a, b, threshold=0.45):
    h = [cv2.normalize(cv2.calcHist([cv2.cvtColor(x, cv2.COLOR_RGB2HSV)], [0, 1], None, [32, 32],
                                    [0, 180, 0, 256]), None).flatten() for x in (a, b)]
    return cv2.compareHist(h[0], h[1], cv2.HISTCMP_BHATTACHARYYA) > threshold


def warp_to(frame, key, frame_pts, key_pts, images):
    """Warp keyframe-space images onto the current frame: similarity from landmarks, then DIS flow residual."""
    h, w = frame.shape[:2]
    m, _ = cv2.estimateAffinePartial2D(key_pts[composite.STABLE, :2], frame_pts[composite.STABLE, :2],
                                       method=cv2.LMEDS)
    moved = [cv2.warpAffine(i, m, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
             for i in [key, *images]]
    g = lambda x: cv2.cvtColor(x, cv2.COLOR_RGB2GRAY)
    flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM).calc(g(frame), g(moved[0]), None)
    flow = cv2.GaussianBlur(flow, (0, 0), 3)
    grid = np.dstack(np.meshgrid(np.arange(w), np.arange(h))).astype(np.float32) + flow
    return [cv2.remap(i, grid, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for i in moved]


def read_frames(path):
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 24
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or MAX_FRAMES
    step = max(1, int(np.ceil(total / MAX_FRAMES)))
    frames, i = [], 0
    while len(frames) < MAX_FRAMES:
        ok, f = cap.read()
        if not ok:
            break
        if i % step == 0:
            frames.append(pipeline.fit(cv2.cvtColor(f, cv2.COLOR_BGR2RGB), pipeline.GEN_SIDE))
        i += 1
    cap.release()
    return frames, fps / step


def process(pid, filename, spec, seed=1, progress=lambda *_: None):
    d = store.project_dir(pid)
    frames, fps = read_frames(d / filename)
    if not frames:
        raise ValueError("Could not read any frames from that video.")
    prompt, hair, beard = instructions.to_prompt(spec)
    if not (hair or beard):
        raise ValueError("Choose a style before processing video.")
    t0 = time.time()
    rid = uuid.uuid4().hex[:16]
    h, w = frames[0].shape[:2]
    silent = d / f"{rid}_silent.mp4"
    writer = cv2.VideoWriter(str(silent), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
    key, prev, keyframes, errors, flicker, no_face, first = None, None, 0, [], [], 0, None
    for i, frame in enumerate(frames):
        pts, pose = parsing.landmarks(frame)
        if pts is None:
            no_face += 1
            writer.write(cv2.cvtColor(frame, cv2.COLOR_RGB2BGR))
            prev = None
            continue
        need = key is None or scene_cut(key["frame"], frame) or abs(pose["yaw"] - key["yaw"]) > 25
        if need:
            progress(f"generating keyframe at frame {i + 1}/{len(frames)}")
            out, alpha, labels, _ = pipeline.run_edit(frame, prompt, hair, beard, seed)
            key = {"frame": frame, "pts": pts, "yaw": pose["yaw"], "out": out, "alpha": alpha}
            keyframes += 1
            if first is None:
                first = time.time() - t0
            result = out
        else:
            progress(f"propagating frame {i + 1}/{len(frames)}")
            _, gen, alpha = warp_to(frame, key["frame"], pts, key["pts"], [key["out"], key["alpha"]])
            result = composite.blend(frame, gen, alpha)
        if prev is not None:
            warped = warp_to(frame, prev[0], pts, prev[2], [prev[1]])
            mask = cv2.dilate((alpha > 0.5).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
            if mask.any():
                err = lambda a, b: float(np.abs(a.astype(np.float32) - b)[mask].mean() / 255)
                edited = err(result, warped[1])
                errors.append(edited)
                flicker.append(edited - err(frame, warped[0]) > 0.03)
        prev = (frame, result, pts)
        writer.write(cv2.cvtColor(result, cv2.COLOR_RGB2BGR))
    writer.release()
    if not keyframes:
        silent.unlink()
        raise ValueError("No face found in the video.")
    out_path = d / f"{rid}.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(silent), "-c:v", "libx264", "-pix_fmt",
                    "yuv420p", str(out_path)], check=True)
    silent.unlink()
    total = time.time() - t0
    metrics = {"method": "keyframe edit + landmark/optical-flow propagation", "frames": len(frames),
               "keyframes": keyframes, "frames_without_face": no_face, "total_s": round(total, 2),
               "first_generated_frame_s": round(first, 2), "processing_fps": round(len(frames) / total, 2),
               "warp_error_in_edit_region": round(float(np.mean(errors)), 4) if errors else None,
               "flicker_rate": round(float(np.mean(flicker)), 4) if flicker else None,
               "audio": "not preserved", "model": pipeline.generator.name}
    store.add_result(pid, rid, "video", "Video transformation", spec, metrics)
    return {"results": [rid], "metrics": metrics}
