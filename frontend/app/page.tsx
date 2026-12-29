"use client";
import { useState } from "react";
import { useApp } from "@/components/context";
import Library from "@/components/Library";
import { api, upload } from "@/lib/api";

const IDEAS = ["Give me a low taper fade with a textured fringe", "Show me with a completely shaved head", "Shoulder-length curly hair", "Make my hair silver", "Keep my beard but give me a pompadour"];

export default function Studio() {
  const { project, spec, setSpec, generate, busy, run, catalog } = useApp();
  const [text, setText] = useState(""), [log, setLog] = useState<string[]>([]), [ref, setRef] = useState(""), [n, setN] = useState(1);
  const [filters, setFilters] = useState({ length: "", texture: "", maintenance: "" }), [recs, setRecs] = useState<any[]>([]);

  async function send(value: string) {
    if (!value.trim()) return;
    setText("");
    await run("Understanding request", async () => {
      const r = await api("/api/interpret", { json: { text: value, state: spec } });
      setLog((l) => [...l, `You: ${value}`, r.question ?? `Stylist (${r.parser}): ${Object.entries(r.spec).map(([k, v]) => `${k} = ${v}`).join(", ")}`, ...(r.warning ? [r.warning] : [])]);
      setSpec(r.spec);
    });
  }
  return (
    <>
      <div className="card">
        <h2>AI stylist</h2>
        <div className="max-h-40 space-y-1 overflow-y-auto text-sm">{log.map((l, i) => (<p key={i} className={l.startsWith("You:") ? "" : "text-white/60"}>{l}</p>))}</div>
        <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex gap-2">
          <input className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder="Describe the change…" /><button className="btn" disabled={!!busy}>Send</button>
        </form>
        <div className="flex flex-wrap gap-1">{IDEAS.map((i) => (<button key={i} className="btn !py-0.5 !text-xs" onClick={() => send(i)}>{i}</button>))}</div>
        <div className="flex flex-wrap gap-1">{Object.entries(spec).map(([k, v]) => (<button key={k} className="btn btn-on !py-0.5 !text-xs" title="remove" onClick={() => { const s = { ...spec }; delete s[k]; setSpec(s); }}>{k}: {v} ×</button>))}</div>
        <div className="flex items-center gap-2">
          <button className="btn-main" disabled={!project || !!busy || (!Object.keys(spec).length && !ref)} onClick={() => generate(spec, { variations: n, reference: ref || undefined })}>Generate</button>
          <select className="field !w-auto" value={n} onChange={(e) => setN(+e.target.value)}>{[1, 2, 3, 4].map((v) => (<option key={v} value={v}>{v} variation{v > 1 ? "s" : ""}</option>))}</select>
          {!!Object.keys(spec).length && <button className="btn" onClick={() => { setSpec({}); setLog([]); }}>Reset</button>}
        </div>
      </div>
      <div className="card">
        <h2>Reference hairstyle</h2>
        <input type="file" accept="image/*" className="text-sm" disabled={!project} onChange={(e) => { const f = e.target.files?.[0]; if (f) run("Reading reference", async () => setRef((await upload(`/api/projects/${project!.id}/reference`, f)).reference)); }} />
        {ref && project && <><img src={`/files/${project.id}/${ref}`} alt="reference" className="h-28 rounded-lg" /><button className="btn" onClick={() => setRef("")}>Remove</button></>}
        <p className="note">Only hair is requested from the reference; your face pixels are protected by the edit mask. Use photos you have the right to use.</p>
      </div>
      <Library />
      <div className="card">
        <h2>Suggestions</h2>
        {project && <p className="note">Estimated outline: {project.morphology.approximate_shape} (length/width {project.morphology.length_to_width}). {project.morphology.note}</p>}
        <div className="grid grid-cols-3 gap-1">
          {([["length", ["buzz", "short", "medium", "long"]], ["texture", ["straight", "wavy", "curly", "coily"]], ["maintenance", ["low", "medium", "high"]]] as const).map(([k, opts]) => (
            <select key={k} className="field" value={filters[k]} onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}><option value="">{k}</option>{opts.map((o) => (<option key={o}>{o}</option>))}</select>))}
        </div>
        <button className="btn" disabled={!project} onClick={() => api(`/api/recommend?shape=${project!.morphology.approximate_shape}&${new URLSearchParams(Object.entries(filters).filter(([, v]) => v))}`).then(setRecs)}>Suggest</button>
        {recs.map((r) => (<button key={r.id} className="block text-left text-sm" onClick={() => setSpec({ ...spec, preset: r.id })}><span className="text-gold">{r.name}</span><span className="note block">{r.why} Maintenance: {r.maintenance}.</span></button>))}
        {!catalog && <p className="note">Waiting for backend…</p>}
      </div>
    </>
  );
}
