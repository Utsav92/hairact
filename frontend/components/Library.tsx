"use client";
import { useMemo, useState } from "react";
import { useApp } from "./context";

export default function Library() {
  const { catalog, spec, setSpec, generate, busy, project } = useApp();
  const [q, setQ] = useState(""), [cat, setCat] = useState("");
  const all = catalog?.presets ?? [];
  const cats = useMemo(() => [...new Set(all.map((p) => p.category))], [all]);
  const list = all.filter((p) => (!cat || p.category === cat) && `${p.name} ${p.texture} ${p.length}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="card">
      <h2>Hairstyle library · {all.length} presets</h2>
      <input className="field" placeholder="Search: fade, curly, bridal…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="flex flex-wrap gap-1">{["", ...cats].map((c) => (<button key={c} className={`btn !py-0.5 !text-xs ${cat === c ? "btn-on" : ""}`} onClick={() => setCat(c)}>{c || "all"}</button>))}</div>
      <div className="grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto">
        {list.map((p) => (
          <button key={p.id} disabled={!!busy || !project} title={p.prompt} className={`rounded-xl border p-2 text-left text-sm disabled:opacity-40 ${spec.preset === p.id ? "border-gold" : "border-line"}`}
            onClick={() => { const next: Record<string, string> = { preset: p.id }; for (const k of ["color", "highlights", "beard"]) if (spec[k]) next[k] = spec[k]; setSpec(next); generate(next, { title: p.name }); }}>
            {p.name}<span className="note block">{p.length} · {p.texture}</span>
          </button>))}
      </div>
      <p className="note">Selecting a style generates it from your photo. Presets are text conditioning, not stickers.</p>
    </div>
  );
}
