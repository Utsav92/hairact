"""Generate every look through the running HairAct API."""
import json, time
import httpx

c = httpx.Client(base_url="http://127.0.0.1:8765", timeout=900)
for _ in range(90):
    try:
        c.get("/api/status"); break
    except Exception:
        time.sleep(1)
p = c.post("/api/projects", files={"file": ("m.png", open("demo/assets/candidate_11.png", "rb"), "image/png")}).json()
pid = p["id"]
open(f"demo/assets/source.png", "wb").write(c.get(f"/files/{pid}/photo.png").content)

KEEP_LEN = " hair color, keeping the same long straight hairstyle and length"
colors = {"brown": "warm chestnut brown", "black": "deep jet black", "blonde": "light blonde",
          "golden": "rich golden honey blonde", "burgundy": "deep burgundy wine red", "silver": "metallic silver",
          "platinum": "icy platinum white blonde", "copper": "bright copper orange", "auburn": "auburn red",
          "purple": "vivid royal purple", "lavender": "soft pastel lavender", "rose": "pastel rose pink",
          "blue": "midnight sapphire blue"}
styles = {"bob": "a sleek chin length French bob cut", "waves": "long glamorous Hollywood waves",
          "curls": "voluminous shoulder length curly hair", "pixie": "a very short chic pixie cut",
          "bangs": "a shoulder length layered cut with full curtain bangs", "bun": "an elegant high bun updo",
          "braid": "one thick side braid over the shoulder", "ponytail": "a high sleek ponytail"}
jobs = {f"color_{k}": {"extra": v + KEEP_LEN} for k, v in colors.items()}
jobs |= {f"style_{k}": {"extra": v + ", keeping the same dark brown hair color"} for k, v in styles.items()}
for name, spec in jobs.items():
    j = c.post(f"/api/projects/{pid}/generate", json={"spec": spec}).json()
    while j["status"] not in ("done", "error"):
        time.sleep(1); j = c.get(f"/api/jobs/{j['id']}").json()
    if j["status"] == "error":
        print(name, j["error"]); continue
    open(f"demo/assets/{name}.png", "wb").write(c.get(f"/files/{pid}/{j['result']['results'][0]}.png").content)
    print(name, j["seconds"], flush=True)
