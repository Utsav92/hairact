"""Face parsing (SegFormer, CelebAMask-HQ labels) and MediaPipe face landmarks."""
import math
from functools import lru_cache

import cv2
import numpy as np

from .config import MODELS, PARSE_REPO

LABELS = ["background", "skin", "nose", "eye_g", "l_eye", "r_eye", "l_brow", "r_brow", "l_ear", "r_ear",
          "mouth", "u_lip", "l_lip", "hair", "hat", "ear_r", "neck_l", "neck", "cloth"]
HAIR, SKIN, NECK = LABELS.index("hair"), LABELS.index("skin"), LABELS.index("neck")
FEATURES = [LABELS.index(n) for n in ("nose", "eye_g", "l_eye", "r_eye", "mouth", "u_lip", "l_lip")]


@lru_cache(1)
def _parser():
    import torch
    from transformers import SegformerForSemanticSegmentation, SegformerImageProcessor

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    proc = SegformerImageProcessor.from_pretrained(PARSE_REPO)
    model = SegformerForSemanticSegmentation.from_pretrained(PARSE_REPO).eval().to(device)
    return proc, model, device


def parse(rgb: np.ndarray) -> np.ndarray:
    """Return an HxW uint8 label map for an RGB image."""
    import torch

    proc, model, device = _parser()
    with torch.no_grad():
        x = proc(images=rgb, return_tensors="pt").to(device)
        logits = model(**x).logits
        up = torch.nn.functional.interpolate(logits, size=rgb.shape[:2], mode="bilinear", align_corners=False)
        return up.argmax(1)[0].to("cpu").numpy().astype(np.uint8)


@lru_cache(1)
def _landmarker():
    import mediapipe as mp
    from mediapipe.tasks import python as mpp
    from mediapipe.tasks.python import vision

    opts = vision.FaceLandmarkerOptions(
        base_options=mpp.BaseOptions(model_asset_path=str(MODELS / "face_landmarker.task")),
        output_facial_transformation_matrixes=True, num_faces=1)
    return mp, vision.FaceLandmarker.create_from_options(opts)


def landmarks(rgb: np.ndarray):
    """Return (478x3 pixel-space landmarks, pose dict in degrees) or (None, None) if no face."""
    mp, det = _landmarker()
    res = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb)))
    if not res.face_landmarks:
        return None, None
    h, w = rgb.shape[:2]
    pts = np.array([[p.x * w, p.y * h, p.z * w] for p in res.face_landmarks[0]], np.float32)
    m = np.array(res.facial_transformation_matrixes[0])[:3, :3]
    pose = {"yaw": math.degrees(math.asin(float(np.clip(-m[2, 0], -1, 1)))),
            "pitch": math.degrees(math.atan2(m[2, 1], m[2, 2])),
            "roll": math.degrees(math.atan2(m[1, 0], m[0, 0]))}
    return pts, pose


def morphology(pts: np.ndarray) -> dict:
    """Neutral geometric proportions. Used for preference-based suggestions, never scoring."""
    d = lambda a, b: float(np.linalg.norm(pts[a, :2] - pts[b, :2]))
    length, width = d(10, 152), d(234, 454)
    jaw, forehead = d(172, 397), d(54, 284)
    ratio, jr, fr = length / width, jaw / width, forehead / width
    if ratio > 1.38:
        shape = "oblong"
    elif ratio < 1.18:
        shape = "square" if jr > 0.80 else "round"
    elif fr - jr > 0.12:
        shape = "heart"
    elif jr > 0.82:
        shape = "square"
    else:
        shape = "oval"
    return {"length_to_width": round(ratio, 3), "jaw_to_width": round(jr, 3),
            "forehead_to_width": round(fr, 3), "approximate_shape": shape,
            "note": "Estimated from 2D landmarks; pose and lens distortion affect it."}


def beard_region(pts: np.ndarray, shape) -> np.ndarray:
    """CelebAMask has no facial-hair class, so the beard area comes from landmarks."""
    jaw = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454]
    face_w = np.linalg.norm(pts[234, :2] - pts[454, :2])
    poly = pts[jaw, :2].copy()
    poly[3:-3, 1] += face_w * 0.14  # extend below the jaw for longer beards
    poly = np.vstack([poly, pts[[425, 2, 205], :2]])
    mask = np.zeros(shape[:2], np.uint8)
    cv2.fillPoly(mask, [poly.astype(np.int32)], 1)
    return mask.astype(bool)
