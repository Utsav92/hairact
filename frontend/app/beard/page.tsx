"use client";
import { useState } from "react";
import { useApp } from "@/components/context";

export default function Beard() {
  const { catalog, spec, setSpec, generate, project, busy } = useApp();
  const [o, setO] = useState<Record<string, string>>({});
  const select = (key: string, label: string, options: string[]) => (
    <label className="block text-sm">{label}<select className="field" value={o[key] ?? ""} onChange={(e) => setO({ ...o, [key]: e.target.value })}><option value="">unchanged</option>{options.map((v) => (<option key={v}>{v}</option>))}</select></label>);
  function go(style: string) {
    const details = Object.values(o).filter(Boolean).join(", ");
    const next: Record<string, string> = { ...spec, beard: style };
    if (details) next.extra = details; else delete next.extra;
    setSpec(next); generate(next, { title: style.replaceAll("-", " ") });
  }
  return (
    <>
      <div className="card">
        <h2>Adjustments</h2>
        {select("len", "Beard length", ["shorter beard", "longer beard"])}
        {select("density", "Density", ["sparser beard", "denser beard"])}
        {select("cheek", "Cheek line", ["low natural cheek line", "high sharp cheek line"])}
        {select("neck", "Neckline", ["clean high neckline", "natural low neckline"])}
        {select("moustache", "Moustache", ["short moustache", "long moustache"])}
        {select("color", "Beard color", ["black beard", "brown beard", "gray beard", "salt-and-pepper beard", "blonde beard", "auburn beard"])}
        {select("sideburns", "Sideburns", ["no sideburns", "short sideburns", "long sideburns"])}
      </div>
      <div className="card">
        <h2>Beard styles</h2>
        <div className="grid grid-cols-2 gap-1.5">{Object.keys(catalog?.beards ?? {}).map((b) => (<button key={b} disabled={!project || !!busy} className={`btn ${spec.beard === b ? "btn-on" : ""}`} onClick={() => go(b)}>{b.replaceAll("-", " ")}</button>))}</div>
        <p className="note">Any hairstyle already in your request is generated together with the beard. Beard edits are limited to a landmark-defined lower-face region.</p>
      </div>
    </>
  );
}
