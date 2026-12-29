// Position-based strand simulation on an ellipsoid head. Units: head width = 1.
export type Head = { cx: number; cy: number; cz: number; rx: number; ry: number; rz: number };
export type Params = { gravity: number; wind: number; stiffness: number; damping: number; curl: number; curlRadius: number; length: number; volume: number };
export const SEG = 10;

export class Strands {
  n: number; rest: Float32Array; pos: Float32Array; prev: Float32Array; len: Float32Array;
  collisions = 0; checks = 0;
  roots: Float32Array; lengths: Float32Array; head: Head;
  constructor(roots: Float32Array, lengths: Float32Array, head: Head) {
    this.roots = roots; this.lengths = lengths; this.head = head;
    this.n = lengths.length;
    this.rest = new Float32Array(this.n * SEG * 3); this.pos = new Float32Array(this.n * SEG * 3);
    this.prev = new Float32Array(this.n * SEG * 3); this.len = lengths.slice();
  }
  /** Rest shape: leave the scalp along the normal, then fall, with an optional helix for curl. */
  style(p: Params) {
    const h = this.head;
    for (let s = 0; s < this.n; s++) {
      const r = this.roots.subarray(s * 3, s * 3 + 3), step = (this.lengths[s] * p.length) / (SEG - 1);
      this.len[s] = step;
      let nx = (r[0] - h.cx) / h.rx ** 2, ny = (r[1] - h.cy) / h.ry ** 2, nz = (r[2] - h.cz) / h.rz ** 2;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      let x = r[0], y = r[1], z = r[2];
      for (let k = 0; k < SEG; k++) {
        const t = k / (SEG - 1), out = p.volume * (1 - t);
        let dx = nx * out, dy = ny * out - t * 1.1, dz = nz * out - (r[2] > h.cz ? t * 0.3 : 0);
        const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
        if (k) { x += dx * step; y += dy * step; z += dz * step; }
        const phase = t * this.lengths[s] * p.length * p.curl * 28 + s, rad = p.curlRadius * Math.min(1, t * 3) * (p.curl > 0 ? 1 : 0);
        const i = (s * SEG + k) * 3;
        this.rest[i] = x + Math.cos(phase) * rad; this.rest[i + 1] = y; this.rest[i + 2] = z + Math.sin(phase) * rad;
      }
    }
    this.pos.set(this.rest); this.prev.set(this.rest);
  }
  /** angle = head yaw in radians; strands live in world space, roots follow the head. */
  step(dt: number, angle: number, p: Params, time: number) {
    const c = Math.cos(angle), sn = Math.sin(angle), h = this.head, q = this.pos, o = this.prev, dt2 = dt * dt;
    const gust = p.wind * (0.7 + 0.3 * Math.sin(time * 3.1) * Math.sin(time * 1.3));
    for (let s = 0; s < this.n; s++) {
      for (let k = 0; k < SEG; k++) {
        const i = (s * SEG + k) * 3, rx = this.rest[i], ry = this.rest[i + 1], rz = this.rest[i + 2];
        const wx = c * rx + sn * rz, wz = -sn * rx + c * rz;
        if (k === 0) { q[i] = o[i] = wx; q[i + 1] = o[i + 1] = ry; q[i + 2] = o[i + 2] = wz; continue; }
        const stiff = p.stiffness * (1 - (k / SEG) * 0.7);
        for (let a = 0; a < 3; a++) {
          const cur = q[i + a], vel = (cur - o[i + a]) * (1 - p.damping);
          o[i + a] = cur;
          const target = a === 0 ? wx : a === 1 ? ry : wz;
          const force = (a === 0 ? gust : a === 1 ? -p.gravity : gust * 0.25);
          q[i + a] = cur + vel + force * dt2 + (target - cur) * stiff * 0.3;
        }
      }
      for (let k = 1; k < SEG; k++) {
        const i = (s * SEG + k) * 3, j = i - 3;
        let x = q[i], y = q[i + 1], z = q[i + 2];
        // collision in head space
        const lx = c * x - sn * z - h.cx, lz = sn * x + c * z - h.cz, ly = y - h.cy;
        const e = Math.hypot(lx / h.rx, ly / h.ry, lz / h.rz);
        this.checks++;
        if (e < 1) {
          this.collisions++;
          const hx = h.cx + lx / e, hz = h.cz + lz / e;
          x = c * hx + sn * hz; y = h.cy + ly / e; z = -sn * hx + c * hz;
        }
        // follow-the-leader keeps segment length
        const dx = x - q[j], dy = y - q[j + 1], dz = z - q[j + 2], d = Math.hypot(dx, dy, dz) || 1, f = this.len[s] / d;
        q[i] = q[j] + dx * f; q[i + 1] = q[j + 1] + dy * f; q[i + 2] = q[j + 2] + dz * f;
      }
    }
  }
  lengthError() {
    let e = 0, n = 0;
    for (let s = 0; s < this.n; s += 7)
      for (let k = 1; k < SEG; k++) {
        const i = (s * SEG + k) * 3, p = this.pos;
        e += Math.abs(Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]) - this.len[s]) / (this.len[s] || 1); n++;
      }
    return n ? e / n : 0;
  }
}
