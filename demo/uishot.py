"""Screenshot the real app with generated looks, for review and for the video."""
import time
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    g = b.new_page(viewport={"width": 1728, "height": 1000}, device_scale_factor=2)
    g.goto("http://localhost:8765/color/"); g.wait_for_load_state("networkidle")
    g.locator("input[type=file]").first.set_input_files("demo/assets/candidate_11.png")
    g.wait_for_timeout(8000)
    for n, label in enumerate(["emerald green", "golden blonde", "deep burgundy"]):
        pid = g.evaluate("fetch('/api/projects').then(r=>r.json()).then(x=>x[0].id)")
        g.evaluate("""async ([pid, c]) => { let j = await (await fetch(`/api/projects/${pid}/generate`, {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({spec:{extra: c + ' hair color, same hairstyle'}, title: c})})).json();
          while (j.status!=='done' && j.status!=='error') { await new Promise(r=>setTimeout(r,1000)); j = await (await fetch('/api/jobs/'+j.id)).json(); } }""", [pid, label])
    g.goto("http://localhost:8765/gallery/"); g.wait_for_timeout(1500)
    g.goto("http://localhost:8765/color/"); g.wait_for_timeout(4000)
    g.screenshot(path="demo/assets/ui.png"); b.close()
