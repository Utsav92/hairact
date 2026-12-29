"""Alignment and protection-mask compositing: pixels outside the edited region stay original."""
import cv2
import numpy as np

from . import parsing

STABLE = [33, 133, 362, 263, 168, 6, 197, 4, 2, 98, 327, 234, 454]


def align(generated, gen_pts, src_pts):
    """Similarity-align a generated image onto the source using stable facial landmarks."""
    if gen_pts is None or src_pts is None:
        return generated
    m, _ = cv2.estimateAffinePartial2D(gen_pts[STABLE, :2], src_pts[STABLE, :2], method=cv2.LMEDS)
    if m is None:
        return generated
    h, w = generated.shape[:2]
    return cv2.warpAffine(generated, m, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)


def _kernel(px):
    px = max(1, int(px)) | 1
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (px, px))


def edit_alpha(src_labels, out_labels, pts, edit_hair=True, edit_beard=False, changed=None):
    """Soft mask of the pixels taken from the generated image."""
    h, w = src_labels.shape
    scale = max(h, w)
    region = np.zeros((h, w), np.uint8)
    out_hair = out_labels == parsing.HAIR
    brows = [parsing.LABELS.index(n) for n in ("l_brow", "r_brow")]
    features = np.isin(src_labels, parsing.FEATURES + brows)
    if edit_hair:
        hair = (src_labels == parsing.HAIR) | out_hair
        # The parser misses wispy strands, so take a wide halo around the hair, not only the labelled pixels.
        region |= cv2.dilate(hair.astype(np.uint8), _kernel(scale * 0.09))
        src_hair = src_labels == parsing.HAIR
        if pts is not None and src_hair.any():
            xs = np.where(src_hair.any(axis=0))[0]
            chin = int(pts[152, 1])
            if np.where(src_hair.any(axis=1))[0][-1] > chin:
                # Long hair: its ends over clothing often go unlabelled, so take the clothing below it as well.
                under = src_labels == parsing.LABELS.index("cloth")
                under[:chin] = False
                under[:, :xs[0]] = False
                under[:, xs[-1] + 1:] = False
                region |= under.astype(np.uint8)
        if changed is not None:
            # Dark strands over dark clothing are often not labelled as hair: follow the pixels that changed.
            _, ids = cv2.connectedComponents((changed | region.astype(bool)).astype(np.uint8))
            region |= np.isin(ids, np.unique(ids[hair & (ids > 0)])).astype(np.uint8)
        # Forehead and ears change when hair moves; replacing them whole avoids a seam at the old hairline.
        ears = [parsing.LABELS.index(n) for n in ("l_ear", "r_ear", "ear_r")]
        region |= cv2.dilate(np.isin(src_labels, ears).astype(np.uint8), _kernel(scale * 0.02))
        if pts is not None:
            brow_y = int(pts[[70, 63, 105, 66, 107, 336, 296, 334, 293, 300], 1].min())
            skin = (src_labels == parsing.SKIN) | (out_labels == parsing.SKIN)
            skin[max(0, brow_y):] = False
            region |= skin.astype(np.uint8)
    features &= ~out_hair  # bangs may cover, nothing else may repaint features
    protect = cv2.dilate(features.astype(np.uint8), _kernel(scale * 0.012))
    if pts is not None:
        # Lower face (eyes to chin) stays original unless new hair falls across it.
        face = np.zeros((h, w), np.uint8)
        lower = [33, 133, 168, 362, 263, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152,
                 148, 176, 149, 150, 136, 172, 58, 132, 93, 234]
        cv2.fillPoly(face, [pts[lower, :2].astype(np.int32)], 1)
        protect |= face & (~out_hair).astype(np.uint8)
    if edit_beard and pts is not None:
        beard = parsing.beard_region(pts, (h, w))
        region |= beard.astype(np.uint8)
        keep = np.isin(src_labels, [i for i in parsing.FEATURES if parsing.LABELS[i] != "u_lip"])
        protect[beard] = 0
        protect[cv2.dilate(keep.astype(np.uint8), _kernel(scale * 0.008)) > 0] = 1
    region[protect > 0] = 0
    return cv2.GaussianBlur(region.astype(np.float32), (0, 0), scale * 0.008)


def changed_pixels(src, gen, threshold=14):
    """Where the generated image differs visibly from the photo, with speckle removed."""
    scale = max(src.shape[:2])
    diff = np.abs(src.astype(np.float32) - gen).max(axis=2)
    mask = (cv2.GaussianBlur(diff, (0, 0), scale * 0.003) > threshold).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, _kernel(scale * 0.006))
    return cv2.dilate(mask, _kernel(scale * 0.012)).astype(bool)


def match_tone(gen, src, alpha):
    """Shift the generated image so its untouched surroundings match the photo."""
    outside = alpha < 0.01
    if outside.sum() < 100:
        return gen
    shift = np.median(src[outside].astype(np.float32) - gen[outside], axis=0)
    return np.clip(gen + shift + 0.5, 0, 255).astype(np.uint8)


def blend(src, gen, alpha):
    a = alpha[..., None]
    return (gen.astype(np.float32) * a + src.astype(np.float32) * (1 - a) + 0.5).astype(np.uint8)
