// Node's type stripping loads the TypeScript simulation directly.
import assert from "node:assert";
import { SEG, Strands } from "../lib/hairsim.ts";

const head = { cx: 0, cy: 0, cz: 0, rx: 0.5, ry: 0.6, rz: 0.5 };
const roots = new Float32Array(300), lengths = new Float32Array(100).fill(1);
for (let i = 0; i < 100; i++) roots.set([0.5 * Math.cos(i), 0, 0.5 * Math.sin(i)], i * 3);
const s = new Strands(roots, lengths, head);
const p = { gravity: 6, wind: 8, stiffness: 0.1, damping: 0.08, curl: 0.5, curlRadius: 0.02, length: 1, volume: 0.5 };
s.style(p);
for (let i = 0; i < 300; i++) s.step(1 / 60, Math.sin(i / 30), p, i / 60);
assert(s.pos.every(Number.isFinite), "unstable");
assert(s.lengthError() < 0.001, "strand length not preserved");
let inside = 0;
for (let i = 3; i < s.pos.length; i += 3) if (Math.hypot(s.pos[i] / 0.5, s.pos[i + 1] / 0.6, s.pos[i + 2] / 0.5) < 0.9) inside++;
assert(inside / (100 * SEG) < 0.02, `too many points inside the head: ${inside}`);
console.log("sim ok, length error", s.lengthError().toExponential(2), "penetrating points", inside);
