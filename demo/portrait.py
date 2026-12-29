"""Original AI-generated demo model (not a real person)."""
from huggingface_hub import snapshot_download
import mlx.core as mx
from mflux.models.common.config import ModelConfig
from mflux.models.flux2.variants import Flux2Klein

mx.set_cache_limit(2 * 1024**3)
m = Flux2Klein(model_config=ModelConfig.flux2_klein_4b(),
               model_path=snapshot_download("mlx-community/flux2-klein-4b-4bit", local_files_only=True))
for seed in (3, 11, 24):
    m.generate_image(seed=seed, num_inference_steps=4, width=768, height=960, guidance=1.0, prompt=(
        "Elegant beauty campaign portrait photograph of a fictional adult woman fashion model in her late twenties, "
        "long straight dark brown hair, green eyes, natural makeup, black turtleneck, facing the camera, head and "
        "shoulders with space above the head, plain warm light grey studio background, soft diffused light")
    ).image.convert("RGB").save(f"demo/assets/candidate_{seed}.png")
