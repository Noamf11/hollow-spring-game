// Wind: the air of one zone. Plain numbers only (no three.js), so Node can test it.
//
// A closed hall is never quite still. Air comes in where the building is open: under an old door,
// through a broken pane in the roof, between the slats of a shutter. Each such opening is a
// "draft": a stream of air that starts at the opening with a given speed and direction, widens
// as it travels into the room and slows down as it widens (the same air spread over a bigger
// cross-section), until it is lost in the room after `reach` metres. On top of that the whole
// room breathes a little: a faint, slowly turning drift (warm air rising, cold air sinking).
//
// Drafts are not steady either: outside, the wind comes in gusts. Every draft has its own slow
// gust (smooth noise in time: a lull, a push, a lull), and its direction wanders a little, the
// way a curtain in a doorway is pushed now this way, now that.
//
// Use:
//   const w = new Wind({ drafts: [{ id: 'door', at: [0, 1, 22], dir: [0, 0, -1], strength: 1.2, radius: 1, reach: 10 }] });
//   w.step(time)               once per frame (the World does this for every drawn zone)
//   w.at(p, out)               the air's velocity at p ({x, y, z}) in m/s, written into out
//   w.set(id, k)               scale one draft (0 = the door was shut, 1 = as built)
// at() is cheap (a few dozen multiplications per draft), meant to be called a few hundred times
// a frame: once per cloth corner, hanging lamp, floating leaf or scrap of paper.
import { TUNING } from '../tuning.js';

// A whole number to a repeatable number in -1..1 (the same draft always gusts the same way).
const hash = (n) => { let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1; };

// Smooth noise in time: random heights at whole numbers, joined by a curve with no kinks (its
// first and second change are zero at each whole number), so a gust rises and falls softly.
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const a = hash(i * 7919 + seed * 104729), b = hash((i + 1) * 7919 + seed * 104729);
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return a + (b - a) * u;
}
// Two layers: a slow swell and a quicker flutter on top (still within -1..1).
export function gustNoise(t, seed = 0) { return 0.7 * noise1(t, seed) + 0.3 * noise1(t * 2.7 + 17.3, seed + 11); }

export class Wind {
  constructor({ drafts = [], still = null, T = TUNING.motion } = {}) {
    this.T = T;
    this.still = still ?? T.still;
    this.drafts = [];
    this.time = 0;
    this.sx = 0; this.sy = 0; this.sz = 0;      // the room's own drift right now
    for (const d of drafts) this.draft(d);
    this.step(0);
  }

  // An opening the air comes through. at: its middle; dir: where the air goes (made unit length);
  // strength: speed at the opening (m/s); radius: half its width (m); reach: how far it carries.
  draft({ id = null, at, dir, strength = 1, radius = 0.6, reach = 8, gust = 1 }) {
    const l = Math.hypot(dir[0], dir[1], dir[2]) || 1, dx = dir[0] / l, dy = dir[1] / l, dz = dir[2] / l;
    // two directions across the stream, for its wandering
    let ux = -dz, uy = 0, uz = dx;
    if (Math.hypot(ux, uz) < 1e-3) { ux = 1; uy = 0; uz = 0; }
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const d = {
      id, x: at[0], y: at[1], z: at[2], dx, dy, dz, ux, uy, uz, vx, vy, vz,
      strength, radius: Math.max(0.05, radius), reach: Math.max(0.1, reach), gust,
      seed: this.drafts.length + 1, k: 1,
      // this frame's values (step() sets them)
      g: 1, cx: dx, cy: dy, cz: dz,
    };
    this.drafts.push(d);
    return d;
  }

  // Scale a draft: a puzzle shuts a door (0) or opens it again (1).
  set(id, k) { for (const d of this.drafts) if (d.id === id) d.k = k; }

  // Move the gusts on to time t (seconds). Cheap, and safe to call more than once per frame.
  step(t) {
    this.time = t;
    const T = this.T, rate = T.gustRate, amt = T.gustAmount, wob = T.draftWander;
    for (const d of this.drafts) {
      const n = gustNoise(t * rate + d.seed * 3.1, d.seed);
      // a lull never stops a draft completely, a gust can nearly double it
      d.g = d.k * Math.max(0, 1 + amt * d.gust * n);
      // the stream's direction wanders across itself, slower than the gusts
      const a = wob * noise1(t * rate * 0.6 + d.seed * 5.7, d.seed + 31), b = wob * noise1(t * rate * 0.5 + d.seed * 2.3, d.seed + 47);
      let cx = d.dx + a * d.ux + b * d.vx, cy = d.dy + a * d.uy + b * d.vy, cz = d.dz + a * d.uz + b * d.vz;
      const l = Math.hypot(cx, cy, cz); d.cx = cx / l; d.cy = cy / l; d.cz = cz / l;
    }
    // the room's drift: very slow, turning about in the horizontal, rising and sinking a little
    const s = this.still, ang = noise1(t * 0.021, 101) * Math.PI * 2, m = 0.65 + 0.35 * noise1(t * 0.05, 103);
    this.sx = Math.cos(ang) * s * m; this.sz = Math.sin(ang) * s * m; this.sy = 0.25 * s * noise1(t * 0.033, 107);
  }

  // The air's velocity at p, in m/s, written into out (anything with x, y, z). Returns out.
  at(p, out) {
    let wx = this.sx, wy = this.sy, wz = this.sz;
    const spread = this.T.draftSpread;
    for (let i = 0; i < this.drafts.length; i++) {
      const d = this.drafts[i];
      if (d.g <= 0) continue;
      const rx = p.x - d.x, ry = p.y - d.y, rz = p.z - d.z;
      const s = rx * d.cx + ry * d.cy + rz * d.cz;          // how far along the stream
      if (s < -d.radius || s > d.reach) continue;            // behind the opening, or past its reach
      const r2 = rx * rx + ry * ry + rz * rz - s * s;        // how far off its middle, squared
      const sa = s > 0 ? s : 0, w = d.radius + sa * spread;  // the stream's half-width here
      if (r2 > 9 * w * w) continue;                          // well outside it
      const f = sa / d.reach, fade = (1 - f * f) * (1 - f * f);
      const v = d.strength * d.g * (d.radius / w) * Math.exp(-r2 / (w * w)) * fade;
      wx += d.cx * v; wy += d.cy * v; wz += d.cz * v;
      // ...and it spreads: a little of it turns outward, away from its middle
      if (r2 > 1e-6) {
        const lx = rx - d.cx * s, ly = ry - d.cy * s, lz = rz - d.cz * s, k = (v * spread * 0.5) / Math.sqrt(r2);
        wx += lx * k; wy += ly * k; wz += lz * k;
      }
    }
    out.x = wx; out.y = wy; out.z = wz;
    return out;
  }
}
