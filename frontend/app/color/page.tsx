"use client";
import { useEffect } from "react";
import { useApp } from "@/components/context";
import { ColorState, session } from "@/lib/session";

const MODES: ColorState["mode"][] = ["full", "ombre", "balayage", "roots", "gradient", "region"];

export default function Color() {
  const app = useApp(), { catalog, spec, setSpec, generate, project, busy, tool, setTool } = app, c = session.color;
  const set = (p: Partial<ColorState>) => { Object.assign(session.color, p); app.refresh(); };
  useEffect(() => () => setTool((t) => ({ ...t, kind: "none" })), [setTool]);
  const slider = (label: string, key: "amount" | "saturation" | "warmth" | "highlightAmount", min: number, max: number) => (
    <label className="block text-sm">{label}<input type="range" min={min} max={max} step={0.02} value={c[key]} onChange={(e) => set({ [key]: +e.target.value })} /></label>);
  const nameOf = (hex: string) => Object.entries(catalog?.colors ?? {}).find(([, v]) => v === hex)?.[0] ?? hex;
  return (
    <>
      <div className="card">
        <h2>Live recolor</h2>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(catalog?.colors ?? {}).map(([name, hex]) => (<button key={name} title={name} onClick={() => set({ color: hex, amount: c.amount || 0.75 })} className={`h-9 w-9 rounded-full border-2 ${c.color === hex ? "border-gold" : "border-line"}`} style={{ background: hex }} />))}
          <input type="color" value={c.color} onChange={(e) => set({ color: e.target.value, amount: c.amount || 0.75 })} title="custom" />
        </div>
        <div className="flex flex-wrap gap-1">{MODES.map((m) => (<button key={m} className={`btn ${c.mode === m ? "btn-on" : ""}`} onClick={() => { set({ mode: m, amount: c.amount || 0.75 }); setTool({ ...tool, kind: m === "region" ? "region" : "none" }); }}>{m}</button>))}</div>
        {c.mode === "gradient" && <label className="flex items-center gap-2 text-sm">Tip color <input type="color" value={c.second} onChange={(e) => set({ second: e.target.value })} /></label>}
        {c.mode === "region" && <p className="note">Paint over the hair to color only that region (photo or camera).</p>}
        {slider("Intensity", "amount", 0, 1)}{slider("Saturation", "saturation", 0, 1.8)}{slider("Warmth", "warmth", -1, 1)}
        <h2>Highlights / lowlights</h2>
        <div className="flex items-center gap-2"><input type="color" value={c.highlight} onChange={(e) => set({ highlight: e.target.value, highlightAmount: c.highlightAmount || 0.6 })} /><span className="note">lighter = highlights, darker = lowlights</span></div>
        {slider("Highlight strength", "highlightAmount", 0, 1)}
        <button className="btn" onClick={() => set({ amount: 0, highlightAmount: 0, saturation: 1, warmth: 0 })}>Clear</button>
      </div>
      <div className="card">
        <h2>Generative color</h2>
        <p className="note">The live shader keeps the original strands and lighting. The model can re-render the color instead.</p>
        <button className="btn-main" disabled={!project || !!busy} onClick={() => { const next: Record<string, string> = { ...spec, color: nameOf(c.color) }; if (c.highlightAmount > 0) next.highlights = nameOf(c.highlight); else delete next.highlights; setSpec(next); generate(next, { title: `Color ${next.color}` }); }}>Generate {nameOf(c.color)}</button>
      </div>
    </>
  );
}
