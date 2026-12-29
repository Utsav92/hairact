export type Meta = { id: string; width: number; height: number; landmarks: number[][]; pose: Record<string, number>;
  morphology: any; latency: Record<string, number>; hair_fraction: number; results?: Result[] };
export type Result = { id: string; project_id: string; kind: string; title: string; spec: any; metrics: any; favorite: number; url: string; created: number };
export type Spec = Record<string, string>;

export async function api<T = any>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const r = await fetch(path, init?.json === undefined ? init : { ...init, method: init.method ?? "POST", body: JSON.stringify(init.json), headers: { "content-type": "application/json" } });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? `${r.status} ${r.statusText}`);
  return r.json();
}
export function upload<T = any>(path: string, file: Blob, name = "photo.png") {
  const f = new FormData();
  f.append("file", file, name);
  return api<T>(path, { method: "POST", body: f });
}
export async function waitJob(id: string, onStage: (s: string) => void): Promise<any> {
  for (;;) {
    const j = await api(`/api/jobs/${id}`);
    if (j.status === "done") return j.result;
    if (j.status === "error") throw new Error(j.error);
    onStage(j.stage);
    await new Promise((r) => setTimeout(r, 700));
  }
}
