"use client";
import { useEffect, useRef, useState } from "react";
import { upload, Meta } from "@/lib/api";
import { brush, Cut, scissors } from "@/lib/barber";
import { Compositor, loadImage } from "@/lib/compositor";
import { commit, session, snapshot, UNTOUCHED } from "@/lib/session";
import { similarity, trackers, yawDegrees } from "@/lib/tracking";
import { useApp } from "./context";

type Particle = { x: number; y: number; vx: number; vy: number; a: number; spin: number };

export default function Stage() {
  const app = useApp(), { project, selected, tool, stages } = app;
  const canvas = useRef<HTMLCanvasElement>(null), overlay = useRef<HTMLCanvasElement>(null), video = useRef<HTMLVideoElement>(null);
  const comp = useRef<Compositor | null>(null), photo = useRef<HTMLImageElement | null>(null);
  const hair = useRef<Uint8ClampedArray | null>(null), particles = useRef<Particle[]>([]);
  const state = useRef({ tool, project, selected, stages }); state.current = { tool, project, selected, stages };
  const [camera, setCamera] = useState(false), [compare, setCompare] = useState(false), [masks, setMasks] = useState(false);
  const [split, setSplit] = useState(0.5), [hud, setHud] = useState(""), [recording, setRecording] = useState(false);
  const drag = useRef<Cut | null>(null), recorder = useRef<MediaRecorder | null>(null);

  const hairAt = (x: number, y: number) => (hair.current ? hair.current[(Math.min(511, (y * 512) | 0) * 512 + Math.min(511, (x * 512) | 0)) * 4] / 255 : 0);

  function fall(points: Cut[]) {
    for (const p of points.slice(0, 60)) particles.current.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 0.06, vy: -Math.random() * 0.05, a: Math.random() * 3, spin: (Math.random() - 0.5) * 6 });
    particles.current = particles.current.slice(-500);
  }

  // Load the project layers into textures.
  useEffect(() => {
    const c = comp.current ?? (comp.current = new Compositor(canvas.current!));
    let cancelled = false;
    (async () => {
      if (!project) { photo.current = null; return; }
      const [img, mask] = await Promise.all([loadImage(`/files/${project.id}/photo.png`), loadImage(`/files/${project.id}/hair.png`)]);
      if (cancelled) return;
      photo.current = img; c.image("uPhotoHair", mask);
      const small = document.createElement("canvas"); small.width = small.height = 512;
      const g = small.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(mask, 0, 0, 512, 512); hair.current = g.getImageData(0, 0, 512, 512).data;
      g.drawImage(img, 0, 0, 512, 512); const rgb = g.getImageData(0, 0, 512, 512).data;
      let lum = 0, n = 0, top = 511, bottom = 0;
      for (let i = 0; i < rgb.length; i += 4) if (hair.current[i] > 128) { lum += (0.299 * rgb[i] + 0.587 * rgb[i + 1] + 0.114 * rgb[i + 2]) / 255; n++; const y = (i / 4 / 512) | 0; top = Math.min(top, y); bottom = Math.max(bottom, y); }
      c.hairLum = n ? lum / n : 0.25; c.extent = n ? [top / 512, bottom / 512] : [0.05, 0.6];
    })().catch((e) => app.setError(e.message));
    return () => { cancelled = true; };
  }, [project?.id]);

  useEffect(() => {
    const c = comp.current!;
    if (!project || !stages) return;
    (async () => {
      const names = ["short", "buzz", "bald"] as const;
      const imgs = await Promise.all(names.flatMap((n) => [loadImage(`/files/${project.id}/stage_${n}.png`), loadImage(`/files/${project.id}/stage_${n}_hair.png`)]));
      c.image("uShort", imgs[0]); c.image("uBuzz", imgs[2]); c.image("uBald", imgs[4]);
      const pack = document.createElement("canvas"); pack.width = imgs[0].width; pack.height = imgs[0].height;
      const g = pack.getContext("2d", { willReadFrequently: true })!, out = g.createImageData(pack.width, pack.height);
      [1, 3, 5].forEach((k, ch) => { g.drawImage(imgs[k], 0, 0); const d = g.getImageData(0, 0, pack.width, pack.height).data; for (let i = 0; i < d.length; i += 4) out.data[i + ch] = d[i]; });
      for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255;
      g.putImageData(out, 0, 0); c.image("uStageHair", pack);
    })().catch((e) => app.setError(e.message));
  }, [project?.id, stages]);

  useEffect(() => {
    if (selected && selected.kind === "image") loadImage(`/files/${selected.project_id}/${selected.id}_layer.png`).then((i) => comp.current!.image("uOver", i)).catch((e) => app.setError(e.message));
  }, [selected?.id]);

  // Camera permission is requested only when the user presses the button.
  useEffect(() => {
    if (!camera) return;
    let stream: MediaStream | undefined, stopped = false;
    navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false }).then(async (s) => {
      if (stopped) return s.getTracks().forEach((t) => t.stop());
      stream = s; video.current!.srcObject = s; await video.current!.play();
    }).catch((e) => { app.setError(`Camera: ${e.message}`); setCamera(false); });
    return () => { stopped = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [camera]);

  useEffect(() => {
    let frame = 0, last = performance.now(), fps = 0, videoTime = -1, hudAt = 0, uploadedPhoto: HTMLImageElement | null = null, models: Awaited<ReturnType<typeof trackers>> | null = null, loadingModels = false, finger = false;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const c = comp.current!, cv = canvas.current!, v = video.current!, s = state.current, dt = Math.min(0.05, (now - last) / 1000);
      fps = fps * 0.95 + (1000 / Math.max(1, now - last)) * 0.05; last = now;
      const over = s.selected?.kind === "image" && s.selected.project_id === s.project?.id;
      const cutting = s.stages && !over;
      if (camera && v.videoWidth) {
        if (cv.width !== v.videoWidth) { cv.width = v.videoWidth; cv.height = v.videoHeight; }
        if (!models && !loadingModels) { loadingModels = true; trackers().then((m) => (models = m)).catch((e) => app.setError(`Trackers: ${e.message}`)); }
        c.flags.live = true;
        if (v.currentTime !== videoTime) {
          videoTime = v.currentTime; c.image("uBase", v); uploadedPhoto = null;
          if (models) {
            let t = performance.now();
            const face = models.face.detectForVideo(v, now), faceMs = performance.now() - t;
            t = performance.now();
            models.hair.segmentForVideo(v, now, (r) => { const m = r.confidenceMasks![1]; c.mask(m.getAsFloat32Array(), m.width, m.height); });
            const hairMs = performance.now() - t, lm = face.faceLandmarks[0];
            let ok = false, yaw = 0;
            if (lm && s.project) {
              const px = lm.map((p) => [p.x * v.videoWidth, p.y * v.videoHeight]);
              const q = similarity(px, s.project.landmarks), W = v.videoWidth, H = v.videoHeight, pw = s.project.width, ph = s.project.height;
              c.transform = [(q.a * W) / pw, (q.b * W) / ph, 0, (-q.b * H) / pw, (q.a * H) / ph, 0, q.tx / pw, q.ty / ph, 1];
              yaw = yawDegrees(face.facialTransformationMatrixes?.[0]) - (s.project.pose?.yaw ?? 0);
              ok = Math.abs(yaw) < 30;
            }
            c.flags.photo = ok; c.flags.over = ok && !!over; c.flags.stages = ok && !!cutting;
            finger = false;
            if (s.tool.finger && ok && cutting) {
              const tip = models.hand.detectForVideo(v, now).landmarks[0]?.[8];
              if (tip) {
                const T = c.transform, x = T[0] * tip.x + T[3] * tip.y + T[6], y = T[1] * tip.x + T[4] * tip.y + T[7];
                const cut: Cut[] = []; brush({ x, y }, s.tool.size, s.project!.width / s.project!.height, s.tool.guard, 0, cut); fall(cut.map(() => ({ x: tip.x, y: tip.y }))); finger = true;
              }
            }
            Object.assign(session.stats, { liveFps: +fps.toFixed(1), faceMs: +faceMs.toFixed(1), hairMs: +hairMs.toFixed(1), yawVsPhoto: +yaw.toFixed(1), resolution: `${v.videoWidth}x${v.videoHeight}` });
            if (now - hudAt > 300) { hudAt = now; setHud(`${fps.toFixed(0)} fps · face ${faceMs.toFixed(0)} ms · hair ${hairMs.toFixed(0)} ms${s.project && !ok ? " · turn back toward the camera: overlay paused" : Math.abs(yaw) > 15 ? " · large head turn: 2D overlay is approximate" : ""}${finger ? " · finger clipper active" : ""}`); }
          } else setHud("loading live trackers…");
        }
      } else if (photo.current) {
        const p = photo.current;
        if (cv.width !== p.width || cv.height !== p.height) { cv.width = p.width; cv.height = p.height; uploadedPhoto = null; }
        if (uploadedPhoto !== p) { c.image("uBase", p); uploadedPhoto = p; }
        c.transform = [1, 0, 0, 0, 1, 0, 0, 0, 1];
        Object.assign(c.flags, { live: false, photo: true, over: !!over, stages: !!cutting });
        if (hudAt !== -1) { setHud(""); hudAt = -1; }
      } else return;
      c.draw();
      const o = overlay.current!, g = o.getContext("2d")!;
      if (o.width !== cv.width || o.height !== cv.height) { o.width = cv.width; o.height = cv.height; }
      g.clearRect(0, 0, o.width, o.height);
      g.strokeStyle = `rgb(${Math.round(c.hairLum * 200)},${Math.round(c.hairLum * 150)},${Math.round(c.hairLum * 120)})`; g.lineWidth = 1.6;
      particles.current = particles.current.filter((p) => {
        p.vy += 0.9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.spin * dt;
        const x = p.x * o.width, y = p.y * o.height; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(p.a) * 9, y + Math.sin(p.a) * 9); g.stroke();
        return p.y < 1.05;
      });
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [camera]);

  useEffect(() => { const c = comp.current!; c.flags.compare = compare; c.flags.mask = masks; c.split = split; }, [compare, masks, split]);

  // Pointer position in canvas-uv and photo-uv. The webcam view is mirrored like a mirror.
  function pointer(e: React.PointerEvent) {
    const r = canvas.current!.getBoundingClientRect(), cv = canvas.current!;
    const scale = Math.min(r.width / cv.width, r.height / cv.height), w = cv.width * scale, h = cv.height * scale;
    let u = (e.clientX - r.left - (r.width - w) / 2) / w; const v = (e.clientY - r.top - (r.height - h) / 2) / h;
    if (camera) u = 1 - u;
    const T = comp.current!.transform;
    return { screen: { x: u, y: v }, photo: { x: T[0] * u + T[3] * v + T[6], y: T[1] * u + T[4] * v + T[7] } };
  }
  function apply(e: React.PointerEvent) {
    const p = pointer(e), aspect = project!.width / project!.height, cut: Cut[] = [];
    if (tool.kind === "region") brush(p.photo, tool.size, aspect, 255, 1);
    else brush(p.photo, tool.size, aspect, tool.kind === "restore" ? UNTOUCHED : tool.guard, 0, cut);
    fall(cut.map(() => p.screen));
  }
  const needsStages = tool.kind === "clipper" || tool.kind === "scissors";
  function down(e: React.PointerEvent) {
    if (!project || tool.kind === "none") return;
    if (needsStages && !stages) return app.setError("Prepare the barber keyframes first (Haircut Studio).");
    if (needsStages && selected) app.setSelected(null);
    e.currentTarget.setPointerCapture(e.pointerId); snapshot(); drag.current = pointer(e).photo;
    if (tool.kind !== "scissors") apply(e);
  }
  function move(e: React.PointerEvent) { if (drag.current && tool.kind !== "scissors") apply(e); }
  function up(e: React.PointerEvent) {
    if (!drag.current) return;
    if (tool.kind === "scissors") {
      const removed: Cut[] = [];
      scissors(drag.current, pointer(e).photo, hairAt, removed);
      const end = pointer(e).screen; fall(removed.map((p) => ({ x: camera ? end.x + (Math.random() - 0.5) * 0.1 : p.x, y: camera ? end.y : p.y })));
    }
    drag.current = null; commit(); app.refresh();
  }

  async function take(file: Blob) {
    await app.run("Analysing photo", async () => { const m = await upload<Meta>("/api/projects", file); await app.open(m.id); });
  }
  function capture() {
    const v = video.current!, c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0); c.toBlob((b) => b && take(b), "image/png");
  }
  function exportImage() {
    const cv = canvas.current!, c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height;
    const g = c.getContext("2d")!; if (camera) { g.translate(c.width, 0); g.scale(-1, 1); } g.drawImage(cv, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
    g.font = "14px sans-serif"; g.fillStyle = "white"; g.strokeStyle = "black"; g.lineWidth = 3;
    const label = selected ? "AI-generated appearance edit (HairAct)" : "Simulated preview (HairAct)";
    g.strokeText(label, 10, c.height - 10); g.fillText(label, 10, c.height - 10);
    save(c.toDataURL("image/png"), "hairact.png");
  }
  const save = (href: string, name: string) => { const a = document.createElement("a"); a.href = href; a.download = name; a.click(); };
  function record() {
    if (recording) return recorder.current!.stop();
    const chunks: Blob[] = [], r = new MediaRecorder(canvas.current!.captureStream(30), { mimeType: "video/webm" });
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = () => { setRecording(false); save(URL.createObjectURL(new Blob(chunks, { type: "video/webm" })), "hairact.webm"); };
    r.start(); recorder.current = r; setRecording(true);
  }

  const generated = !!selected && !camera;
  const results = project?.results?.filter((r) => r.kind === "image") ?? [];
  return (
    <div className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-start">
    <section className="min-w-0 space-y-3 xl:w-[min(44%,600px)] xl:shrink-0">
      <div className="relative overflow-hidden rounded-2xl border border-line bg-black" style={{ aspectRatio: camera ? "16/9" : project ? `${project.width}/${project.height}` : "4/3", maxHeight: "74vh" }}>
        <canvas ref={canvas} className="h-full w-full object-contain" style={{ transform: camera ? "scaleX(-1)" : undefined }} />
        <canvas ref={overlay} className="absolute inset-0 h-full w-full touch-none object-contain" style={{ transform: camera ? "scaleX(-1)" : undefined, cursor: tool.kind === "none" ? "default" : "crosshair" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} />
        <video ref={video} className="hidden" muted playsInline />
        {!camera && !project && <div className="absolute inset-0 grid place-items-center text-center"><p className="note max-w-xs">Upload a front-facing photo, or start your camera and capture one.</p></div>}
        <span className="absolute left-3 top-3 rounded-full bg-black/70 px-3 py-1 text-xs">
          {camera ? (selected ? "LIVE · tracked 2D layer from a generated image" : "LIVE · procedural preview") : generated ? `GENERATED · ${selected.metrics.model}` : "PHOTO · interactive simulation"}
        </span>
        {hud && <span className="absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1 text-xs">{hud}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn">Upload photo<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setCamera(false); take(f); } e.target.value = ""; }} /></label>
        <button className={`btn ${camera ? "btn-on" : ""}`} onClick={() => setCamera(!camera)}>{camera ? "Stop camera" : "Start camera"}</button>
        {camera && <button className="btn-main" onClick={capture}>Capture my photo</button>}
        <button className={`btn ${compare ? "btn-on" : ""}`} onClick={() => setCompare(!compare)}>Before / after</button>
        <button className={`btn ${masks ? "btn-on" : ""}`} onClick={() => setMasks(!masks)}>Hair mask</button>
        {selected && <button className="btn" onClick={() => app.setSelected(null)}>Show original</button>}
        <button className="btn" onClick={exportImage}>Save image</button>
        <button className={`btn ${recording ? "btn-on" : ""}`} onClick={record}>{recording ? "Stop & save video" : "Record video"}</button>
      </div>
      {compare && <input type="range" min={0} max={1} step={0.005} value={split} onChange={(e) => setSplit(+e.target.value)} />}
    </section>
      {results.length > 0 && (
        <section className="min-w-0 flex-1">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-gold">Generated looks · {results.length}</h2>
          <div className={`grid max-h-[82vh] gap-3 overflow-y-auto pr-1 ${results.length > 1 ? "grid-cols-2" : ""}`}>
            {results.map((r) => (
              <button key={r.id} onClick={() => app.setSelected(r)} title={r.title} className={`overflow-hidden rounded-2xl border-2 text-left ${selected?.id === r.id ? "border-gold" : "border-line"}`}>
                <img src={r.url} alt={r.title} className="w-full" />
                <span className="note block truncate px-3 py-1">{r.title}</span>
              </button>))}
          </div>
        </section>
      )}
    </div>
  );
}
