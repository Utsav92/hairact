"""Download every model HairAct uses. Run: cd backend && uv run python ../scripts/install_models.py"""
import urllib.request
from pathlib import Path

from huggingface_hub import snapshot_download

MODELS = Path(__file__).resolve().parent.parent / "models"
MEDIAPIPE = {
    "face_landmarker.task": "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    "hair_segmenter.tflite": "https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/latest/hair_segmenter.tflite",
    "hand_landmarker.task": "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
}

if __name__ == "__main__":
    MODELS.mkdir(exist_ok=True)
    for name, url in MEDIAPIPE.items():
        if not (MODELS / name).exists():
            urllib.request.urlretrieve(url, MODELS / name)
        print("ok", name)
    print(snapshot_download("jonathandinu/face-parsing", allow_patterns=["*.json", "model.safetensors"]))
    print(snapshot_download("mlx-community/flux2-klein-4b-4bit"))
    print(snapshot_download("mlx-community/Qwen3-4B-4bit"))
    print(snapshot_download("openai/clip-vit-base-patch32",
                            allow_patterns=["*.json", "*.txt", "pytorch_model.bin"]))
    print(snapshot_download("depth-anything/Depth-Anything-V2-Small-hf",
                            allow_patterns=["*.json", "model.safetensors"]))
