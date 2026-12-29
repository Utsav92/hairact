"""Monocular relative depth (Depth Anything V2 Small) as a coloured point cloud."""
from functools import lru_cache

import numpy as np
from PIL import Image

from . import store
from .config import DEPTH_REPO


@lru_cache(1)
def _pipe():
    from transformers import pipeline

    return pipeline("depth-estimation", model=DEPTH_REPO, device="mps")


def depth(pid: str, stride: int = 4):
    d = store.project_dir(pid)
    img = Image.open(d / "photo.png").convert("RGB")
    dep = np.array(_pipe()(img)["predicted_depth"].squeeze().cpu(), np.float32)
    dep = (dep - dep.min()) / max(float(np.ptp(dep)), 1e-6)
    Image.fromarray((dep * 255).astype(np.uint8)).resize(img.size).save(d / "depth.png")
    small = img.resize((img.width // stride, img.height // stride))
    z = np.array(Image.fromarray(dep).resize(small.size))
    rgb = np.array(small)
    keep = z > 0.15
    ys, xs = np.nonzero(keep)
    pts = np.stack([xs / small.width - 0.5, 0.5 - ys / small.height, z[keep] * 0.5], 1)
    return {"depth_url": f"/files/{pid}/depth.png", "model": DEPTH_REPO, "kind": "relative depth, not metric",
            "positions": np.round(pts, 3).ravel().tolist(), "colors": (rgb[keep] / 255).round(3).ravel().tolist()}
