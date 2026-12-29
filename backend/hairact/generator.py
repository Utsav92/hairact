"""Replaceable image-editing adapters. All MLX work runs on one dedicated thread."""
import tempfile
import time
from pathlib import Path

import numpy as np
from PIL import Image

from .config import GEN_REPO

MLX_CACHE_BYTES = 2 * 1024**3


class GeneratorUnavailable(RuntimeError):
    """Raised instead of ever returning mock output."""


class KleinEditAdapter:
    name = "FLUX.2 klein 4B (4-bit, mflux)"
    backend = "MLX / Metal"

    def __init__(self):
        self.model = None
        self.load_seconds = None

    def load(self):
        if self.model is not None:
            return
        t = time.time()
        try:
            import mlx.core as mx
            from huggingface_hub import snapshot_download
            from mflux.models.common.config import ModelConfig
            from mflux.models.flux2.variants import Flux2KleinEdit

            # MLX otherwise keeps ~16 GB of freed buffers, which pushes a 24 GB Mac into swap.
            mx.set_cache_limit(MLX_CACHE_BYTES)
            path = snapshot_download(GEN_REPO, local_files_only=True)
            self.model = Flux2KleinEdit(model_config=ModelConfig.flux2_klein_4b(), model_path=path)
        except Exception as e:
            raise GeneratorUnavailable(f"{self.name} is not available: {e}. Run scripts/install_models.py") from e
        self.load_seconds = time.time() - t

    def edit(self, images: list[np.ndarray], prompt: str, seed: int, steps: int = 4):
        """images[0] is the photo to edit; further images are references. Returns RGB at images[0] size."""
        self.load()
        h, w = images[0].shape[:2]
        with tempfile.TemporaryDirectory() as d:
            paths = []
            for i, im in enumerate(images):
                p = Path(d) / f"{i}.png"
                Image.fromarray(im).save(p)
                paths.append(str(p))
            t = time.time()
            out = self.model.generate_image(seed=seed, prompt=prompt, image_paths=paths,
                                            num_inference_steps=steps, height=h, width=w, guidance=1.0)
            seconds = time.time() - t
        rgb = np.array(out.image.convert("RGB"))
        if rgb.shape[:2] != (h, w):
            rgb = np.array(Image.fromarray(rgb).resize((w, h), Image.LANCZOS))
        return rgb, seconds


ADAPTERS = {"klein": KleinEditAdapter}
