#!/bin/sh
# HairAct: builds the UI if needed and serves everything on http://localhost:8765 (this Mac only).
set -e
cd "$(dirname "$0")"
[ -d frontend/out ] || (cd frontend && npm install && npm run build)
[ -f models/face_landmarker.task ] || (cd backend && uv run python ../scripts/install_models.py)
cd backend && exec uv run uvicorn hairact.app:app --host 127.0.0.1 --port 8765
