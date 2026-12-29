"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/context";
import { api, Result } from "@/lib/api";

export default function Gallery() {
  const app = useApp(), router = useRouter();
  const [items, setItems] = useState<Result[]>([]), [projects, setProjects] = useState<{ id: string }[]>([]), [pick, setPick] = useState<Result[]>([]), [onlyFav, setFav] = useState(false), [label, setLabel] = useState(true);
  const load = useCallback(() => { api<Result[]>("/api/results").then(setItems); api("/api/projects").then(setProjects); }, []);
  useEffect(load, [load]);
  const forget = () => { localStorage.removeItem("hairact-project"); app.setProject(null); app.setSelected(null); };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className={`btn ${onlyFav ? "btn-on" : ""}`} onClick={() => setFav(!onlyFav)}>Favorites</button>
        <label className="text-sm"><input type="checkbox" checked={label} onChange={(e) => setLabel(e.target.checked)} /> add “AI-generated” label to image downloads</label>
        <button className="btn ml-auto !border-red-500/60" onClick={() => confirm("Permanently delete every photo and result stored by HairAct?") && api("/api/projects", { method: "DELETE" }).then(() => { forget(); setPick([]); load(); })}>Delete all my data</button>
      </div>
      {pick.length === 2 && <div className="grid grid-cols-2 gap-3">{pick.map((r) => (<figure key={r.id}><img src={r.url} alt={r.title} className="rounded-xl" /><figcaption className="note">{r.title}</figcaption></figure>))}</div>}
      <h2>Projects</h2>
      <div className="flex gap-3 overflow-x-auto">{projects.map((p) => (
        <div key={p.id} className="shrink-0 space-y-1"><img src={`/files/${p.id}/photo.png`} alt="project" className="h-32 rounded-xl" />
          <div className="flex gap-1"><button className="btn !text-xs" onClick={() => app.open(p.id).then(() => router.push("/"))}>Restore</button>
            <button className="btn !text-xs" onClick={() => confirm("Delete this photo and its results?") && api(`/api/projects/${p.id}`, { method: "DELETE" }).then(() => { if (app.project?.id === p.id) forget(); load(); })}>Delete</button></div></div>))}</div>
      <h2>Results · tick two to compare</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{items.filter((r) => !onlyFav || r.favorite).map((r) => (
        <div key={r.id} className="card !p-2">
          {r.kind === "video" ? <video src={r.url} controls loop className="rounded-lg" /> : <img src={r.url} alt={r.title} className="rounded-lg" />}
          <p className="text-sm">{r.title}</p>
          <div className="flex flex-wrap gap-1">
            <button className="btn !text-xs" onClick={() => api(`/api/results/${r.id}/favorite?value=${!r.favorite}`, { method: "POST" }).then(load)}>{r.favorite ? "★" : "☆"}</button>
            <a className="btn !text-xs" href={`${r.url}${label && r.kind !== "video" ? "?label=true" : ""}`} download={`hairact-${r.id}.${r.kind === "video" ? "mp4" : "png"}`}>Download</a>
            {r.kind !== "video" && <label className="btn !text-xs"><input type="checkbox" checked={pick.some((p) => p.id === r.id)} onChange={(e) => setPick(e.target.checked ? [...pick, r].slice(-2) : pick.filter((p) => p.id !== r.id))} /> compare</label>}
          </div>
        </div>))}</div>
    </div>
  );
}
