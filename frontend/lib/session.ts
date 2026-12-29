// State that must survive page switches: cut map, colour settings, tracker statistics.
export const MAP = 512;
export const UNTOUCHED = 255;

export type ColorState = { color: string; amount: number; saturation: number; warmth: number; highlight: string;
  highlightAmount: number; mode: "full" | "ombre" | "balayage" | "roots" | "gradient" | "region"; second: string };

export const session = {
  // RGBA per cell: R = remaining hair length in mm (255 untouched), G = painted colour region.
  edit: makeMap() as Uint8Array,
  version: 0,
  history: [] as Uint8Array[],
  timeline: [] as Uint8Array[],
  color: { color: "#7a2d18", amount: 0, saturation: 1, warmth: 0, highlight: "#c9a15a", highlightAmount: 0, mode: "full", second: "#2b4f9e" } as ColorState,
  stats: {} as Record<string, number | string>,
  projectId: "",
};

export function makeMap(): Uint8Array {
  const m = new Uint8Array(MAP * MAP * 4);
  for (let i = 0; i < m.length; i += 4) { m[i] = UNTOUCHED; m[i + 3] = 255; }
  return m;
}
export function snapshot() { session.history.push(session.edit.slice()); if (session.history.length > 40) session.history.shift(); }
export function commit() { session.timeline.push(session.edit.slice()); if (session.timeline.length > 120) session.timeline.shift(); session.version++; }
export function undo() { const p = session.history.pop(); if (p) { session.edit = p; session.timeline.pop(); session.version++; } }
export function resetCut() { session.edit = makeMap(); session.history = []; session.timeline = []; session.version++; }
