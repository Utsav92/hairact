import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from hairact import catalog, composite, config, instructions, parsing, store, video


def test_catalog_size_and_unique():
    assert len(catalog.PRESETS) >= 150
    assert len(catalog.BY_ID) == len(catalog.PRESETS)


@pytest.mark.parametrize("text,expected", [
    ("Give me a low taper fade with a textured fringe", {"fade": "low", "top": "textured fringe"}),
    ("Give me shoulder-length curly hair", {"length": "shoulder-length", "texture": "curly"}),
    ("Show me how I would look with completely shaved hair", {"length": "bald"}),
    ("Make my hair silver", {"color": "silver"}),
    ("Add subtle blonde highlights", {"highlights": "blonde"}),
    ("Make my hair look thicker", {"volume": "thicker"}),
])
def test_rules(text, expected):
    got = instructions.rules(text)
    assert expected.items() <= got.items()


def test_refinement_preserves_and_replaces():
    s = instructions.merge({}, instructions.rules("classic pompadour"))
    s = instructions.merge(s, instructions.rules("make it silver"))
    assert s["preset"] == "pompadour" and s["color"] == "silver"
    s = instructions.merge(s, instructions.rules("buzz cut"))
    assert s["color"] == "silver" and s["preset"] == "buzz-cut"


def test_keep_beard_is_not_a_beard_edit():
    prompt, hair, beard = instructions.to_prompt(instructions.merge({}, instructions.rules("keep my beard, pompadour")))
    assert hair and not beard and "Keep the existing facial hair" in prompt


def test_validate_drops_unknown_values():
    assert instructions.validate({"length": "huge", "color": "#ff0000", "beard": "x", "evil": "1"}) == {"color": "#ff0000"}


def test_mask_protects_background_and_eyes():
    src = np.zeros((200, 200), np.uint8)
    src[20:80, 50:150] = parsing.HAIR
    src[100:110, 70:90] = parsing.LABELS.index("l_eye")
    alpha = composite.edit_alpha(src, src.copy(), None)
    assert alpha[190, 10] < 0.01 and alpha[105, 80] < 0.2 and alpha[50, 100] > 0.95
    img = np.full((200, 200, 3), 10, np.uint8)
    out = composite.blend(img, np.full_like(img, 250), alpha)
    assert (out[190, 10] == 10).all() and out[50, 100, 0] > 240


def test_scene_cut():
    a = np.zeros((64, 64, 3), np.uint8)
    a[...] = (200, 30, 30)
    b = np.zeros_like(a)
    b[...] = (30, 30, 200)
    assert video.scene_cut(a, b) and not video.scene_cut(a, a)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.setattr(config, "PROJECTS", tmp_path / "projects")
    from hairact.app import app

    return TestClient(app)


def test_api_rejects_foreign_origin_and_bad_ids(client):
    assert client.get("/api/catalog", headers={"origin": "https://example.com"}).status_code == 403
    assert client.get("/api/projects/../../etc").status_code == 404
    assert client.get("/files/" + "0" * 32 + "/photo.png").status_code == 404
    assert client.post("/api/projects", files={"file": ("a.png", b"nope")}).status_code == 422


def test_delete_removes_files(client):
    pid = store.new_project()
    (config.PROJECTS / pid / "photo.png").write_bytes(b"x")
    assert client.delete(f"/api/projects/{pid}").status_code == 200
    assert not (config.PROJECTS / pid).exists() and client.get("/api/projects").json() == []


def test_interpret_without_llm(client):
    r = client.post("/api/interpret", json={"text": "silver buzz cut", "state": {}, "use_llm": False}).json()
    assert r["spec"]["color"] == "silver" and r["spec"]["length"] == "buzz"


def test_video_process_propagates_keyframe(tmp_path, monkeypatch):
    """Every frame after the first goes through warping; the generator and face detector are stubbed."""
    frames = [np.full((64, 64, 3), 90, np.uint8)] * 3
    pts = np.random.default_rng(0).uniform(10, 50, (478, 3)).astype(np.float32)
    monkeypatch.setattr(video, "read_frames", lambda _: (frames, 12))
    monkeypatch.setattr(video.parsing, "landmarks", lambda _: (pts, {"yaw": 0.0}))
    monkeypatch.setattr(video.pipeline, "run_edit",
                        lambda f, *a, **k: (f, np.ones(f.shape[:2], np.float32), None, {}))
    monkeypatch.setattr(video.store, "project_dir", lambda _: tmp_path)
    monkeypatch.setattr(video.store, "add_result", lambda *a: None)
    got = video.process("p", "in.mp4", {"color": "blonde"})
    assert got["metrics"]["frames"] == 3 and got["metrics"]["keyframes"] == 1
