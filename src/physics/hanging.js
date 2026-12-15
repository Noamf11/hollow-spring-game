// Hanging things: lamps on cords, chandeliers on rods, ropes and sandbags in a fly tower. Plain
// numbers only (no three.js), so Node can test it; src/engine/motion.js runs it in the game.
//
// Each is a short chain of weights below a fixed point: one link for a lamp or a chandelier (a
// pendulum: the cord or rod keeps its length, the whole thing swings about the point it hangs
// from), several for a rope, so it can bend as it swings. The last weight carries the thing's
// mass. Gravity pulls it back under its anchor, the air slows it, so a swing dies away by itself:
// heavy things (a chandelier) are hardly moved by a knock or the wind and settle slowly, light
// ones (a cord lamp, an empty rope) swing wide.
import { TUNING } from '../tuning.js';

// How each kind behaves when the zone does not say: settle = seconds for a swing to die to about a
// third, area = how much of it the wind catches (m²), links = joints in its cord.
export const HANG_KINDS = {
  chandelier: { mass: 60, settle: 7, area: 0.8, links: 1 },
  lamp: { mass: 1.5, settle: 5, area: 0.12, links: 1 },
  rope: { mass: 0.6, settle: 6, area: 0.05, links: 8 },
  sandbag: { mass: 12, settle: 9, area: 0.12, links: 6 },
};

export class Hanging {
  // anchor: [x, y, z] where it hangs from; length: down to its centre of mass (m)
  constructor({ anchor, length, mass, kind = 'lamp', links, settle, area, T = TUNING.motion }) {
    const K = HANG_KINDS[kind] || HANG_KINDS.lamp;
    this.T = T; this.kind = kind;
    this.mass = mass ?? K.mass; this.area = area ?? K.area; this.settle = settle ?? K.settle;
    this.links = Math.max(1, links ?? K.links);
    this.anchor = anchor.slice(); this.length = length;
    const n = this.links + 1;
    this.pos = new Float64Array(n * 3); this.prev = new Float64Array(n * 3);
    // a rope's own weight is spread along it; the thing at its end carries the rest
    this.w = new Float64Array(n);
    for (let i = 1; i < n; i++) this.w[i] = i === n - 1 ? this.mass : this.mass * 0.05;
    this.seg = length / this.links;
    for (let i = 0; i < n; i++) { this.pos[i * 3] = anchor[0]; this.pos[i * 3 + 1] = anchor[1] - i * this.seg; this.pos[i * 3 + 2] = anchor[2]; }
    this.prev.set(this.pos);
    this.asleep = true; this.still = 0;
    this._wind = { x: 0, y: 0, z: 0 };
  }
  get n() { return this.links + 1; }
  // the end weight (where the thing hangs)
  end(out) { const o = this.links * 3; out[0] = this.pos[o]; out[1] = this.pos[o + 1]; out[2] = this.pos[o + 2]; return out; }
  // its speed (m/s), as of the last step
  speed(dt = this.T.clothStep) { const o = this.links * 3; return Math.hypot(this.pos[o] - this.prev[o], this.pos[o + 1] - this.prev[o + 1], this.pos[o + 2] - this.prev[o + 2]) / dt; }
  // how far it swings out from straight below the anchor (m, horizontal)
  offset() { const o = this.links * 3; return Math.hypot(this.pos[o] - this.anchor[0], this.pos[o + 2] - this.anchor[2]); }

  // A knock: an impulse (kg m/s) on its end. It moves by how heavy it is.
  push(jx, jy, jz, dt = this.T.clothStep) {
    const o = this.links * 3, m = this.mass;
    this.prev[o] -= (jx / m) * dt; this.prev[o + 1] -= (jy / m) * dt; this.prev[o + 2] -= (jz / m) * dt;
    this.asleep = false; this.still = 0;
  }
  // Its end's velocity (m/s) into out.
  velocity(out, dt = this.T.clothStep) { const o = this.links * 3; out[0] = (this.pos[o] - this.prev[o]) / dt; out[1] = (this.pos[o + 1] - this.prev[o + 1]) / dt; out[2] = (this.pos[o + 2] - this.prev[o + 2]) / dt; return out; }

  // One step. windAt(x, y, z, out) or null.
  step(dt, windAt = null) {
    const T = this.T, n = this.n, p = this.pos, q = this.prev, g = T.gravity;
    // the wind: drag on what it catches, a = 0.5 rho Cd A |u| u / m (u: air past the thing)
    let wx = 0, wy = 0, wz = 0;
    if (windAt) { const o = this.links * 3, w = windAt(p[o], p[o + 1], p[o + 2], this._wind); wx = w.x; wy = w.y; wz = w.z; }
    if (this.asleep) {
      // asleep, hanging straight: only a wind strong enough to show wakes it
      const f = (0.5 * T.airDensity * 1.1 * this.area * (wx * wx + wz * wz)) / this.mass;
      if (f / g * this.length < T.hangSleep * 2) return false;
      this.asleep = false; this.still = 0;
    }
    const keep = Math.exp(-dt / this.settle);
    for (let i = 1; i < n; i++) {
      const o = i * 3, x = p[o], y = p[o + 1], z = p[o + 2];
      let vx = (x - q[o]) / dt, vy = (y - q[o + 1]) / dt, vz = (z - q[o + 2]) / dt;
      let ax = 0, ay = -g, az = 0;
      if (windAt) {
        const share = i === n - 1 ? 1 : 0.3, ux = wx - vx, uy = wy - vy, uz = wz - vz, u = Math.hypot(ux, uy, uz);
        const k = (0.5 * T.airDensity * 1.1 * this.area * share * u) / this.w[i];
        ax += k * ux; ay += k * uy; az += k * uz;
      }
      vx = vx * keep + ax * dt; vy = vy * keep + ay * dt; vz = vz * keep + az * dt;
      q[o] = x; q[o + 1] = y; q[o + 2] = z;
      p[o] = x + vx * dt; p[o + 1] = y + vy * dt; p[o + 2] = z + vz * dt;
    }
    // the cord keeps its length (the anchor does not move; heavier weights move less)
    p[0] = this.anchor[0]; p[1] = this.anchor[1]; p[2] = this.anchor[2];
    for (let it = 0; it < (n > 2 ? 12 : 1); it++) {
      for (let i = 0; i < n - 1; i++) {
        const a = i * 3, b = a + 3, wa = i === 0 ? 0 : 1 / this.w[i], wb = 1 / this.w[i + 1], ws = wa + wb;
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.hypot(dx, dy, dz) || 1e-9;
        const s = (d - this.seg) / (d * ws);
        p[a] += dx * s * wa; p[a + 1] += dy * s * wa; p[a + 2] += dz * s * wa;
        p[b] -= dx * s * wb; p[b + 1] -= dy * s * wb; p[b + 2] -= dz * s * wb;
      }
    }
    // A pendulum's constraint must not add speed: the step's motion along the cord is dropped
    // from the remembered position, so only the swing (across the cord) is kept.
    if (n === 2) {
      const dx = p[3] - p[0], dy = p[4] - p[1], dz = p[5] - p[2], d = Math.hypot(dx, dy, dz);
      const vx = p[3] - q[3], vy = p[4] - q[4], vz = p[5] - q[5], along = (vx * dx + vy * dy + vz * dz) / (d * d);
      q[3] += dx * along; q[4] += dy * along; q[5] += dz * along;
    }
    // still?
    const o = this.links * 3, mv = Math.hypot(p[o] - q[o], p[o + 1] - q[o + 1], p[o + 2] - q[o + 2]);
    if (mv < T.hangSleep * dt && this.offset() < T.hangSleep) {
      this.still += dt;
      if (this.still > 1) { this.asleep = true; for (let i = 1; i < n; i++) { p[i * 3] = this.anchor[0]; p[i * 3 + 1] = this.anchor[1] - i * this.seg; p[i * 3 + 2] = this.anchor[2]; } q.set(p); }
    } else this.still = 0;
    return true;
  }

  // The turn that carries "straight down" onto the line from the anchor to the end weight, as a
  // quaternion [x, y, z, w] (the whole lamp or chandelier is turned by it about its anchor).
  turn(out, link = this.links) {
    const o = link * 3, a = (link - 1) * 3;
    let dx = this.pos[o] - this.pos[a], dy = this.pos[o + 1] - this.pos[a + 1], dz = this.pos[o + 2] - this.pos[a + 2];
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    // from (0, -1, 0) to d: axis = (0,-1,0) x d = (-dz, 0, dx), cos = -dy
    const c = -dy, x = -dz, z = dx, w = 1 + c;
    if (w < 1e-6) { out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0; return out; }
    const L = Math.hypot(x, z, w); out[0] = x / L; out[1] = 0; out[2] = z / L; out[3] = w / L;
    return out;
  }
}
