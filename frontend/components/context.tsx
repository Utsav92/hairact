"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, Meta, Result, Spec, waitJob } from "@/lib/api";
import { resetCut, session } from "@/lib/session";

export type Tool = { kind: "none" | "clipper" | "restore" | "scissors" | "region"; guard: number; size: number; finger: boolean };
type Catalog = { presets: any[]; beards: Record<string, string>; colors: Record<string, string> };

function useStore() {
  const [project, setProject] = useState<Meta | null>(null);
  const [selected, setSelected] = useState<Result | null>(null);
  const [spec, setSpec] = useState<Spec>({});
  const [tool, setTool] = useState<Tool>({ kind: "none", guard: 6, size: 0.05, finger: false });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [stages, setStages] = useState(false);
  const [, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const run = useCallback(async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(label); setError("");
    try { return await fn(); } catch (e: any) { setError(e.message ?? String(e)); } finally { setBusy(""); }
  }, []);

  const open = useCallback(async (id: string) => {
    const meta = await api<Meta>(`/api/projects/${id}`);
    if (session.projectId !== id) resetCut();
    session.projectId = id; localStorage.setItem("hairact-project", id);
    setProject(meta); setSelected(null);
    const probe = await fetch(`/files/${id}/stage_bald.png`, { method: "GET" });
    setStages(probe.ok);
  }, []);

  const job = useCallback(async (start: () => Promise<{ id: string }>, label: string) => {
    const j = await start();
    return waitJob(j.id, (s) => setBusy(`${label}: ${s}`));
  }, []);

  const showJobResult = useCallback(async (id: string, ids: string[]) => {
    const meta = await api<Meta>(`/api/projects/${id}`);
    setProject(meta);
    setSelected(meta.results!.find((r) => r.id === ids[0]) ?? null);
  }, []);

  const generate = useCallback((next: Spec, opts: { variations?: number; reference?: string; title?: string } = {}) =>
    run("Generating", async () => {
      if (!project) throw new Error("Upload or capture a photo first.");
      const out = await job(() => api(`/api/projects/${project.id}/generate`, { json: { spec: next, ...opts } }), "Generating");
      setTool((t) => ({ ...t, kind: "none" }));
      await showJobResult(project.id, out.results);
    }), [project, run, job, showJobResult]);

  useEffect(() => {
    api<Catalog>("/api/catalog").then(setCatalog).catch(() => setError("Backend is not running. Start it with ./start.sh"));
    const last = localStorage.getItem("hairact-project");
    if (last) open(last).catch(() => localStorage.removeItem("hairact-project"));
  }, [open]);

  return { project, setProject, open, selected, setSelected, spec, setSpec, tool, setTool, busy, setBusy, error, setError,
    catalog, stages, setStages, run, job, generate, showJobResult, refresh };
}

const Ctx = createContext<ReturnType<typeof useStore>>(null!);
export const useApp = () => useContext(Ctx);
export function Provider({ children }: { children: React.ReactNode }) {
  return <Ctx.Provider value={useStore()}>{children}</Ctx.Provider>;
}
