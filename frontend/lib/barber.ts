// Pure edits of the length map. Coordinates are photo-normalised (0..1).
import { MAP, session, UNTOUCHED } from "./session";

export type Cut = { x: number; y: number };
type Hair = (x: number, y: number) => number;

export function brush(at: Cut, radius: number, aspect: number, value: number, channel: 0 | 1, removed?: Cut[]) {
  const rx = radius, ry = radius * aspect, m = session.edit;
  for (let j = Math.max(0, Math.floor((at.y - ry) * MAP)); j < Math.min(MAP, (at.y + ry) * MAP); j++)
    for (let i = Math.max(0, Math.floor((at.x - rx) * MAP)); i < Math.min(MAP, (at.x + rx) * MAP); i++) {
      const d = Math.hypot((i / MAP - at.x) / rx, (j / MAP - at.y) / ry);
      if (d > 1) continue;
      const k = (j * MAP + i) * 4 + channel, edge = Math.min(1, (1 - d) * 3);
      if (channel === 1) { m[k] = Math.max(m[k], value * edge); continue; }
      if (value === UNTOUCHED) { if (d < 0.9) m[k] = UNTOUCHED; continue; }
      const next = Math.round(m[k] + (value - m[k]) * edge);
      if (next < m[k]) { if (removed && m[k] - next > 20 && Math.random() < 0.03) removed.push({ x: i / MAP, y: j / MAP }); m[k] = next; }
    }
  session.version++;
}

/** Scissors: remove the hair hanging below the drawn line. */
export function scissors(a: Cut, b: Cut, hair: Hair, removed: Cut[]) {
  const [l, r] = a.x < b.x ? [a, b] : [b, a];
  if (r.x - l.x < 0.01) return 0;
  let count = 0;
  for (let i = Math.floor(l.x * MAP); i < r.x * MAP && i < MAP; i++) {
    const x = i / MAP, line = l.y + ((x - l.x) / (r.x - l.x)) * (r.y - l.y);
    for (let j = Math.max(0, Math.ceil(line * MAP)); j < MAP; j++) {
      if (hair(x, j / MAP) < 0.3) continue;
      session.edit[(j * MAP + i) * 4] = 0; count++;
      if (Math.random() < 0.02) removed.push({ x, y: j / MAP });
    }
  }
  session.version++;
  return count;
}

/** Side fade from face landmarks: skin-short below the fade line, ramping up to 25 mm above it. */
export function fade(kind: "low" | "mid" | "high" | "skin", lm: number[][], w: number, h: number) {
  const faceW = Math.abs(lm[454][0] - lm[234][0]) / w, faceH = (lm[152][1] - lm[10][1]) / h;
  const cx = (lm[234][0] + lm[454][0]) / 2 / w, ear = (lm[234][1] + lm[454][1]) / 2 / h;
  const line = ear + { low: 0.02, mid: -0.08, high: -0.18, skin: -0.08 }[kind] * faceH;
  const floor = kind === "skin" ? 0 : 2, band = faceH * 0.2;
  for (let j = 0; j < MAP; j++)
    for (let i = 0; i < MAP; i++) {
      const side = Math.min(1, Math.max(0, (Math.abs(i / MAP - cx) - faceW * 0.3) / (faceW * 0.14)));
      const up = Math.min(1, Math.max(0, (line - j / MAP) / band));
      const top = Math.min(1, Math.max(0, (up - 0.75) * 4));
      const target = (floor + (25 - floor) * up) * (1 - top) + UNTOUCHED * top;
      const k = (j * MAP + i) * 4, next = Math.round(UNTOUCHED + (target - UNTOUCHED) * side);
      if (next < session.edit[k]) session.edit[k] = next;
    }
  session.version++;
}
