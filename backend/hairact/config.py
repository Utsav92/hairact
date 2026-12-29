from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "models"
DATA = ROOT / "data"
PROJECTS = DATA / "projects"
FRONTEND = ROOT / "frontend" / "out"
GEN_REPO = "mlx-community/flux2-klein-4b-4bit"
PARSE_REPO = "jonathandinu/face-parsing"
LLM_REPO = "mlx-community/Qwen3-4B-4bit"
CLIP_REPO = "openai/clip-vit-base-patch32"
DEPTH_REPO = "depth-anything/Depth-Anything-V2-Small-hf"
WORK_SIDE = 1024
GEN_SIDE = 768
