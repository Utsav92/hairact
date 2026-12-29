"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { FaceLandmarker } from "@mediapipe/tasks-vision";
import { useApp } from "@/components/context";
import { api } from "@/lib/api";
import { loadImage } from "@/lib/compositor";
import { Head, Params, SEG, Strands } from "@/lib/hairsim";

const INITIAL = { gravity: 6, wind: 0, stiffness: 0.12, damping: 0.08, curl: 0, curlRadius: 0.02, length: 1, volume: 0.6, density: 1800, turn: 0 };

export default function ThreeStudio() {
  const { project, selected, run } = useApp();
  const holder = useRef<HTMLDivElement>(null);
  const [p, setP] = useState(INITIAL), [view, setView] = useState<"head" | "cloud">("head"), [mark, setMark] = useState(false), [stats, setStats] = useState(""), [cloud, setCloud] = useState<any>(null);
  const live = useRef(p); live.current = p;
  const marked = useRef(mark); marked.current = mark;
  const strandsRef = useRef<Strands | null>(null);

  useEffect(() => {
    if (!project) return;
    const el = holder.current!, renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(el.clientWidth, el.clientHeight); renderer.setPixelRatio(devicePixelRatio); el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color("#0c0b0f");
    const camera = new THREE.PerspectiveCamera(32, el.clientWidth / el.clientHeight, 0.01, 50); camera.position.set(0, 0, 4.6);
    const controls = new OrbitControls(camera, renderer.domElement);
    let frame = 0, dead = false;

    (async () => {
      if (view === "cloud") {
        const data = cloud?.id === project.id ? cloud : await run("Estimating depth", () => api(`/api/projects/${project.id}/depth`, { method: "POST" }));
        if (!data || dead) return;
        if (cloud?.id !== project.id) setCloud({ ...data, id: project.id });
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(data.positions, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(data.colors, 3));
        const points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.008, vertexColors: true })); points.scale.setScalar(2); scene.add(points);
        setStats(`${data.positions.length / 3} points · ${data.kind} · ${data.model}`);
        const loop = () => { frame = requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); }; loop();
        return;
      }
      const base = selected?.kind === "image" && selected.project_id === project.id ? selected.id : null;
      const [img, maskImg] = await Promise.all([loadImage(base ? `/files/${project.id}/${base}.png` : `/files/${project.id}/photo.png`), loadImage(base ? `/files/${project.id}/${base}_hair.png` : `/files/${project.id}/hair.png`)]);
      if (dead) return;
      const W = project.width, H = project.height, lm = project.landmarks;
      const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
      const g2 = canvas.getContext("2d", { willReadFrequently: true })!;
      g2.drawImage(maskImg, 0, 0); const mask = g2.getImageData(0, 0, W, H).data;
      g2.drawImage(img, 0, 0); const rgb = g2.getImageData(0, 0, W, H).data;
      const unit = Math.abs(lm[454][0] - lm[234][0]), cx = (lm[234][0] + lm[454][0]) / 2, cy = (lm[10][1] + lm[152][1]) / 2;
      const faceH = (lm[152][1] - lm[10][1]) / unit;
      const world = (x: number, y: number, z: number) => [(x - cx) / unit, (cy - y) / unit, -z / unit];

      // Observed face: MediaPipe mesh textured with the photo.
      const edges = FaceLandmarker.FACE_LANDMARKS_TESSELATION, idx: number[] = [];
      for (let i = 0; i + 2 < edges.length; i += 3) idx.push(edges[i].start, edges[i + 1].start, edges[i + 2].start);
      const face = new THREE.BufferGeometry();
      face.setAttribute("position", new THREE.Float32BufferAttribute(lm.slice(0, 468).flatMap((q) => world(q[0], q[1], q[2])), 3));
      face.setAttribute("uv", new THREE.Float32BufferAttribute(lm.slice(0, 468).flatMap((q) => [q[0] / W, 1 - q[1] / H]), 2));
      face.setIndex(idx);
      const texture = new THREE.Texture(img); texture.needsUpdate = true; texture.colorSpace = THREE.SRGBColorSpace;
      const headGroup = new THREE.Group(); scene.add(headGroup);
      headGroup.add(new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })));

      // Estimated scalp: an ellipsoid fitted to face width and height.
      const head: Head = { cx: 0, cy: faceH * 0.1, cz: -0.42, rx: 0.52, ry: faceH * 0.6, rz: 0.55 };
      const skin = [0, 0, 0]; for (const i of [50, 280, 151]) for (let a = 0; a < 3; a++) skin[a] += rgb[(Math.round(lm[i][1]) * W + Math.round(lm[i][0])) * 4 + a] / 765;
      const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(skin[0] * 0.85, skin[1] * 0.85, skin[2] * 0.85, THREE.SRGBColorSpace) }));
      skull.scale.set(head.rx * 0.97, head.ry * 0.97, head.rz * 0.93); skull.position.set(0, head.cy, head.cz - 0.04); headGroup.add(skull);

      // Strand length per screen column comes from how far the observed hair mask hangs.
      let mean = [0, 0, 0], n = 0, lowest = cy;
      for (let i = 0; i < mask.length; i += 4) if (mask[i] > 128) { mean[0] += rgb[i]; mean[1] += rgb[i + 1]; mean[2] += rgb[i + 2]; n++; lowest = Math.max(lowest, (i / 4 / W) | 0); }
      mean = mean.map((v) => v / Math.max(1, n) / 255);
      const hang = Math.max(0, (lowest - lm[234][1]) / unit), top = lm[10][1];
      let topHair = top; for (let y = 0; y < top; y++) if (mask[(y * W + Math.round(cx)) * 4] > 128) { topHair = y; break; }
      const length = Math.min(1.9, Math.max(n ? 0.05 : 0, (top - topHair) / unit * 0.5 + hang));

      const roots: number[] = [], lens: number[] = [], colors: number[] = [], observed: boolean[] = [];
      let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let tries = 0; lens.length < (n ? live.current.density : 0) && tries < 200000; tries++) {
        const u = rand() * 2 - 1, th = rand() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        const x = head.rx * r * Math.cos(th), y = head.cy + head.ry * u, z = head.cz + head.rz * r * Math.sin(th);
        const front = z > head.cz, rel = (y - head.cy) / head.ry;
        if (rel < -0.25 || (front && rel < 0.62 && Math.abs(x) < head.rx * 0.8)) continue; // face and neck stay bare
        const px = Math.round(cx + x * unit), py = Math.round(cy - y * unit), k = (py * W + px) * 4;
        const seen = front && px >= 0 && px < W && py >= 0 && py < H && mask[k] > 100;
        roots.push(x, y, z); lens.push(length * (0.75 + rand() * 0.35)); observed.push(seen);
        const c = seen ? [rgb[k] / 255, rgb[k + 1] / 255, rgb[k + 2] / 255] : mean.map((v) => v * (0.85 + rand() * 0.3));
        colors.push(...c);
      }
      const strands = new Strands(new Float32Array(roots), new Float32Array(lens), head); strandsRef.current = strands;
      let params: Params = { ...live.current }; strands.style(params);
      const segs = strands.n * (SEG - 1), linePos = new Float32Array(segs * 6), lineCol = new Float32Array(segs * 6);
      const paint = () => {
        for (let s = 0, o = 0; s < strands.n; s++) for (let k = 0; k < (SEG - 1) * 2; k++, o += 3) {
          const col = marked.current && !observed[s] ? [0.2, 0.45, 1] : [colors[s * 3], colors[s * 3 + 1], colors[s * 3 + 2]];
          const c = new THREE.Color().setRGB(col[0], col[1], col[2], THREE.SRGBColorSpace);
          lineCol[o] = c.r; lineCol[o + 1] = c.g; lineCol[o + 2] = c.b;
        }
        lines.geometry.attributes.color.needsUpdate = true;
      };
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(linePos, 3)); geo.setAttribute("color", new THREE.BufferAttribute(lineCol, 3));
      const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true })); lines.frustumCulled = false; scene.add(lines); paint();

      let last = performance.now(), acc = 0, steps = 0, fps = 0, shown = 0, wasMarked = marked.current;
      const loop = (now: number) => {
        frame = requestAnimationFrame(loop);
        const q = live.current;
        if (q.length !== params.length || q.curl !== params.curl || q.curlRadius !== params.curlRadius || q.volume !== params.volume) strands.style(q);
        params = { ...q };
        const dt = Math.min(0.1, (now - last) / 1000); fps = fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05; last = now; acc += dt;
        const angle = (q.turn * Math.PI) / 180; headGroup.rotation.y = angle;
        for (let i = 0; acc >= 1 / 60 && i < 3; i++) { strands.step(1 / 60, angle, q, now / 1000); acc -= 1 / 60; steps++; }
        acc = Math.min(acc, 1 / 60);
        for (let s = 0, o = 0; s < strands.n; s++) for (let k = 0; k < SEG - 1; k++) { const i = (s * SEG + k) * 3; for (let a = 0; a < 6; a++) linePos[o++] = strands.pos[i + a]; }
        geo.attributes.position.needsUpdate = true;
        if (wasMarked !== marked.current) { wasMarked = marked.current; paint(); }
        controls.update(); renderer.render(scene, camera);
        if (now - shown > 700) {
          setStats(`${strands.n} proxy strands · ${fps.toFixed(0)} render fps · ${((steps * 1000) / (now - shown)).toFixed(0)} sim steps/s · collision corrections ${((strands.collisions / Math.max(1, strands.checks)) * 100).toFixed(1)}% of point checks · length error ${(strands.lengthError() * 100).toFixed(2)}% · ${observed.filter(Boolean).length} strands coloured from observed pixels`);
          shown = now; steps = 0; strands.collisions = strands.checks = 0;
        }
      };
      frame = requestAnimationFrame(loop);
    })().catch((e) => setStats(e.message));
    return () => { dead = true; cancelAnimationFrame(frame); controls.dispose(); renderer.dispose(); el.innerHTML = ""; };
  }, [project?.id, selected?.id, view, p.density]);

  if (!project) return <p className="card">Upload or capture a photo in Live Studio first.</p>;
  const slider = (label: string, key: keyof typeof INITIAL, min: number, max: number, step: number) => (
    <label className="block text-sm">{label}: {p[key]}<input type="range" min={min} max={max} step={step} value={p[key]} onChange={(e) => setP({ ...p, [key]: +e.target.value })} /></label>);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-2"><div ref={holder} className="h-[74vh] overflow-hidden rounded-2xl border border-line" /><p className="note">{stats}</p></div>
      <aside className="card">
        <div className="flex gap-1">{(["head", "cloud"] as const).map((v) => (<button key={v} className={`btn ${view === v ? "btn-on" : ""}`} onClick={() => setView(v)}>{v === "head" ? "Head + strands" : "Depth point cloud"}</button>))}</div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mark} onChange={(e) => setMark(e.target.checked)} /> Tint estimated (unseen) strands blue</label>
        <p className="note">Only the front face texture and front hair colors are observed. Skull, back of head and strand shapes are estimates from one photo, not a reconstruction of your real head.</p>
        {slider("Head turn (°)", "turn", -90, 90, 1)}{slider("Wind", "wind", 0, 14, 0.5)}{slider("Gravity (hair weight)", "gravity", 0, 14, 0.5)}{slider("Stiffness", "stiffness", 0, 0.6, 0.01)}
        {slider("Damping", "damping", 0.01, 0.4, 0.01)}{slider("Strand length ×", "length", 0.1, 2, 0.05)}{slider("Volume", "volume", 0, 2, 0.05)}{slider("Curl", "curl", 0, 1, 0.05)}{slider("Curl radius", "curlRadius", 0, 0.07, 0.005)}{slider("Strand count", "density", 300, 5000, 100)}
        <p className="note">Strand-to-strand contact is not simulated.</p>
      </aside>
    </div>
  );
}
