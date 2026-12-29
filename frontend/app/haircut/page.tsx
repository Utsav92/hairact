"use client";
import { useEffect, useRef, useState } from "react";
import { Tool, useApp } from "@/components/context";
import Library from "@/components/Library";
import { api, upload } from "@/lib/api";
import { fade } from "@/lib/barber";
import { commit, resetCut, session, snapshot, undo } from "@/lib/session";

const TOOLS: [Tool["kind"], string][] = [["none", "Off"], ["clipper", "Clippers"], ["scissors", "Scissors"], ["restore", "Comb back"]];
const SLIDERS = { length: ["shorter", "keep", "longer"], volume: ["flatter", "keep", "fuller"], curl: ["straighter", "keep", "curlier"], frizz: ["smoother", "keep", "frizzier"], layering: ["fewer layers", "keep", "more layers"], hairline: ["rounded hairline", "keep", "sharp squared hairline"], sideburns: ["shorter sideburns", "keep", "longer sideburns"] };

export default function Haircut() {
  const app = useApp(), { project, tool, setTool, stages, busy, run, job, spec, setSpec, generate } = app;
  const [adjust, setAdjust] = useState<Record<string, number>>({}), [direction, setDirection] = useState(""), [step, setStep] = useState(0);
  const playing = useRef(0);
  useEffect(() => () => clearInterval(playing.current), []);
  const change = (p: Partial<Tool>) => setTool({ ...tool, ...p });

  const prepare = () => run("Barber", async () => {
    await job(() => api(`/api/projects/${project!.id}/barber`, { method: "POST" }), "Barber");
    app.setStages(true); app.setSelected(null); change({ kind: "clipper" });
  });
  function show(map: Uint8Array) { session.edit = map.slice(); session.version++; }
  function replay() {
    const frames = session.timeline.slice(); if (!frames.length) return;
    let i = 0; clearInterval(playing.current); app.setSelected(null);
    playing.current = window.setInterval(() => { show(frames[i]); setStep(i); if (++i >= frames.length) clearInterval(playing.current); }, 450);
  }
  const refine = () => run("Refining cut", async () => {
    app.setSelected(null);
    await new Promise((r) => setTimeout(r, 200));
    const canvas = document.querySelector("canvas")!;
    const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), "image/png"));
    const j = await upload(`/api/projects/${project!.id}/refine`, blob);
    const out = await job(async () => j, "Refining");
    change({ kind: "none" });
    await app.showJobResult(project!.id, out.results);
  });
  function applyStyling() {
    const parts = Object.entries(adjust).filter(([, v]) => v !== 1).map(([k, v]) => `${SLIDERS[k as keyof typeof SLIDERS][v]}${k === "curl" || k === "length" ? " hair" : k === "volume" || k === "frizz" ? " hair texture" : ""}`);
    if (direction) parts.push(`hair styled ${direction}`);
    if (!parts.length) return app.setError("Move a styling control first.");
    const next = { ...spec, extra: parts.join(", ") }; setSpec(next); generate(next, { title: "Styling adjustment" });
  }
  return (
    <>
      <div className="card">
        <h2>Virtual barber</h2>
        {!stages ? (<>
          <p className="note">First the model generates your photo three times: 25 mm, 6 mm and bald. The tools then reveal those images exactly where you cut. This takes a few minutes, once per photo.</p>
          <button className="btn-main" disabled={!project || !!busy} onClick={prepare}>Prepare my haircut</button>
        </>) : (<>
          <div className="flex flex-wrap gap-1">{TOOLS.map(([k, label]) => (<button key={k} className={`btn ${tool.kind === k ? "btn-on" : ""}`} onClick={() => change({ kind: k })}>{label}</button>))}</div>
          <label className="block text-sm">Clipper guard: {tool.guard} mm<input type="range" min={0} max={25} step={0.5} value={tool.guard} onChange={(e) => change({ guard: +e.target.value })} /></label>
          <div className="flex gap-1">{[0, 1.5, 3, 6, 10, 13, 19, 25].map((g) => (<button key={g} className={`btn !px-2 !py-0.5 !text-xs ${tool.guard === g ? "btn-on" : ""}`} onClick={() => change({ guard: g, kind: "clipper" })}>{g}</button>))}</div>
          <label className="block text-sm">Tool size<input type="range" min={0.015} max={0.14} step={0.005} value={tool.size} onChange={(e) => change({ size: +e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={tool.finger} onChange={(e) => change({ finger: e.target.checked, kind: "clipper" })} /> Use my index finger as the clipper (camera on)</label>
          <h2>Fades</h2>
          <div className="flex gap-1">{(["low", "mid", "high", "skin"] as const).map((k) => (<button key={k} className="btn" onClick={() => { app.setSelected(null); snapshot(); fade(k, project!.landmarks, project!.width, project!.height); commit(); app.refresh(); }}>{k}</button>))}</div>
          <div className="flex flex-wrap gap-1">
            <button className="btn" onClick={() => { undo(); app.refresh(); }}>Undo</button>
            <button className="btn" onClick={() => { resetCut(); app.refresh(); }}>Reset</button>
            <button className="btn" onClick={replay} disabled={!session.timeline.length}>Replay progression</button>
            <button className="btn-main" disabled={!!busy || !session.timeline.length} onClick={refine}>Refine with AI</button>
          </div>
          {session.timeline.length > 1 && <label className="block text-sm">Progression step {Math.min(step, session.timeline.length - 1) + 1}/{session.timeline.length}<input type="range" min={0} max={session.timeline.length - 1} value={Math.min(step, session.timeline.length - 1)} onChange={(e) => { setStep(+e.target.value); show(session.timeline[+e.target.value]); }} /></label>}
          <p className="note">Simulated cutting: the tools blend generated keyframes. No model here generates video conditioned on your tool movements. Turn the camera on to cut on your live view (2D head tracking, best within about 15° of the captured pose).</p>
        </>)}
      </div>
      <div className="card">
        <h2>Styling (generative)</h2>
        {Object.entries(SLIDERS).map(([k, labels]) => (<label key={k} className="block text-sm capitalize">{k}: <span className="text-white/50">{labels[adjust[k] ?? 1]}</span><input type="range" min={0} max={2} value={adjust[k] ?? 1} onChange={(e) => setAdjust({ ...adjust, [k]: +e.target.value })} /></label>))}
        <select className="field" value={direction} onChange={(e) => setDirection(e.target.value)}><option value="">styling direction</option>{["swept back", "forward", "to the left", "to the right", "upward", "with a middle part"].map((d) => (<option key={d}>{d}</option>))}</select>
        <button className="btn" disabled={!project || !!busy} onClick={applyStyling}>Apply with AI</button>
      </div>
      <Library />
    </>
  );
}
