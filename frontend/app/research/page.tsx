"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/context";
import { api, upload } from "@/lib/api";
import { session } from "@/lib/session";

const Table = ({ data }: { data: Record<string, unknown> }) => (
  <table className="w-full text-sm"><tbody>{Object.entries(data).map(([k, v]) => (<tr key={k} className="border-b border-line/50"><td className="py-1 pr-3 text-white/50">{k}</td><td className="break-all">{v === null || v === undefined ? "not measured" : typeof v === "object" ? JSON.stringify(v) : String(v)}</td></tr>))}</tbody></table>);

export default function Research() {
  const { project, spec, run, job, busy, open } = useApp();
  const [status, setStatus] = useState<any>(null), [videoOut, setVideo] = useState<any>(null);
  useEffect(() => { const load = () => api("/api/status").then(setStatus).catch(() => setStatus(null)); load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, []);
  const latest = project?.results?.[0];
  const video = (f: File) => run("Video", async () => {
    const out = await job(() => upload(`/api/projects/${project!.id}/video?spec=${encodeURIComponent(JSON.stringify(spec))}`, f, "input.mp4"), "Video");
    setVideo({ url: `/files/${project!.id}/${out.results[0]}.mp4`, metrics: out.metrics }); await open(project!.id);
  });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card"><h2>Models and backend</h2>
        {status?.models.map((m: any) => (<div key={m.role} className="border-b border-line/50 pb-1 text-sm"><b>{m.role}</b> — {m.name}<span className="note block">{m.runtime} · {m.installed ? "installed" : "NOT INSTALLED"}{m.loaded !== undefined && ` · ${m.loaded ? `loaded in ${m.load_s?.toFixed(1)} s` : "not loaded yet"}`}</span></div>))}
        {status && <Table data={status.memory} />}
        <h2>Not supported in this build</h2><ul className="note list-disc pl-4">{status?.not_supported.map((s: string) => (<li key={s}>{s}</li>))}</ul>
      </div>
      <div className="card"><h2>Segmentation, landmarks and pose</h2>
        {project ? (<>
          <div className="grid grid-cols-2 gap-2">
            <img src={`/files/${project.id}/parse.png`} alt="face parsing" className="rounded-lg" />
            <svg viewBox={`0 0 ${project.width} ${project.height}`} className="rounded-lg"><image href={`/files/${project.id}/photo.png`} width={project.width} height={project.height} />{project.landmarks.map((p, i) => (<circle key={i} cx={p[0]} cy={p[1]} r={1.6} fill="#5ff" />))}</svg>
          </div>
          <Table data={{ "hair pixel fraction": project.hair_fraction.toFixed(3), ...project.pose, ...project.latency, ...project.morphology }} />
        </>) : <p className="note">Load a photo first.</p>}
      </div>
      <div className="card"><h2>Latest generation (measured)</h2>{latest ? <Table data={latest.metrics} /> : <p className="note">No generation yet.</p>}
        <p className="note">PSNR is the raw model output against your photo outside the edit mask; the composite restores those pixels. Landmark drift is a geometry proxy, not a face-recognition identity score. CLIP similarity is a weak instruction-alignment proxy.</p></div>
      <div className="card"><h2>Live tracking (last camera session)</h2><Table data={Object.keys(session.stats).length ? session.stats : { status: "start the camera in Live Studio" }} />
        <p className="note">Segmentation Dice, IoU and boundary F1 need labeled ground truth, which is not included, so they are not reported.</p></div>
      <div className="card lg:col-span-2"><h2>Video transformation (asynchronous)</h2>
        <p className="note">Generates keyframes with the image model and propagates them with landmarks and optical flow. Up to 240 frames. Current request: {Object.keys(spec).length ? JSON.stringify(spec) : "none — describe one in Live Studio first"}.</p>
        <input type="file" accept="video/*" disabled={!project || !!busy || !Object.keys(spec).length} onChange={(e) => e.target.files?.[0] && video(e.target.files[0])} />
        {videoOut && <div className="grid gap-3 md:grid-cols-2"><video src={videoOut.url} controls loop autoPlay muted className="rounded-lg" /><Table data={videoOut.metrics} /></div>}
      </div>
    </div>
  );
}
