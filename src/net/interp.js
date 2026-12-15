// Smooth movement of the other players. Pure logic: no three.js, no page.
//
// Updates about another player arrive about ten times a second, never evenly spaced (the
// network bunches them up and holds some back). Drawing each one as it comes would make the
// figure stutter. So every figure is drawn a little in the PAST (TUNING.coop.delay, 120 ms):
// by then the update after the moment being drawn has usually arrived, and the figure glides
// between two known places. If the next update is late, the figure keeps going the way it was
// going for a short while (extrapolate, at most TUNING.coop.extrapolate), then waits.
//
// Each update carries the time on the SENDER's clock. Pages do not share a clock, so the
// receiver learns the difference (ClockSync): the fastest update seen so far tells how far
// apart the two clocks are, plus the shortest travel time. Gliding by the sender's own times
// keeps the speed even when updates arrive in bunches.
//
// A teleport (a jump counter change, another zone, or a jump too long to walk) is never glided
// through: the figure waits at the old place until that moment, then appears at the new one.
import { TUNING } from '../tuning.js';

const RESYNC = 1000;     // ms: a clock this far off is learnt again from scratch (a tab that slept)
const SLEW = 0.1;        // the learnt difference may change by at most 10 % of the time passing,
                         // so a better guess never makes a figure jump forward or back
const KEEP = 32;         // updates kept per player (3 seconds at ten a second)

const lerp = (a, b, t) => a + (b - a) * t;
const angleLerp = (a, b, t) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };

export class ClockSync {
  constructor() { this.target = null; this.used = null; }
  // arrival: our clock (ms) when an update arrived; sent: the sender's clock (ms) written in it
  observe(arrival, sent) {
    const est = arrival - sent;
    // the fastest update wins at once; a slower one only nudges (routes change, clocks drift)
    if (this.target === null || est < this.target || est > this.target + RESYNC) this.target = est;
    else this.target += (est - this.target) * 0.02;
    if (this.used === null || Math.abs(this.target - this.used) > RESYNC) this.used = this.target;
  }
  advance(dtMs) {
    if (this.used === null) return;
    const d = this.target - this.used, s = Math.max(0, dtMs) * SLEW;
    this.used += d > s ? s : d < -s ? -s : d;
  }
  // our clock -> the sender's clock
  toRemote(local) { return local - (this.used ?? 0); }
  get ready() { return this.used !== null; }
}

// One player's path: updates in, a smooth place and look out.
export class Track {
  constructor(opt = {}) {
    const C = TUNING.coop;
    this.delay = (opt.delay ?? C.delay) * 1000;
    this.maxExtrap = (opt.extrapolate ?? C.extrapolate) * 1000;
    this.snapDistance = opt.snapDistance ?? C.snapDistance;
    this.samples = [];
    this.clock = new ClockSync();
    this.epoch = 0;          // counts teleports; a figure snaps when the epoch it shows changes
    this.out = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, epoch: 0, extrapolating: false, waiting: false, zone: '' };
  }

  // s: { t, x, y, z, yaw, pitch, jumps, zone } (a decoded update); arrival: our clock in ms.
  // Returns false for an update that is older than one already known (they can arrive out of order).
  push(s, arrival) {
    const last = this.samples[this.samples.length - 1];
    if (last && s.t <= last.t) return false;
    this.clock.observe(arrival, s.t);
    const far = last && Math.hypot(s.x - last.x, s.y - last.y, s.z - last.z) > this.snapDistance;
    const cut = !!last && (s.jumps !== last.jumps || s.zone !== last.zone || far);
    if (cut) this.epoch++;
    this.samples.push({ t: s.t, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, jumps: s.jumps, zone: s.zone, cut, epoch: this.epoch });
    if (this.samples.length > KEEP) this.samples.splice(0, this.samples.length - KEEP);
    return true;
  }

  get empty() { return this.samples.length === 0; }
  get latest() { return this.samples[this.samples.length - 1] || null; }

  // Where to draw the player now. localNow: our clock in ms; dtMs: time since the last call.
  sample(localNow, dtMs = 0) {
    const o = this.out, S = this.samples;
    this.clock.advance(dtMs);
    if (!S.length) return null;
    const rt = this.clock.toRemote(localNow) - this.delay;
    o.extrapolating = false; o.waiting = false;
    let i = S.length - 1;
    while (i > 0 && S[i].t > rt) i--;
    const a = S[i], b = S[i + 1];
    if (rt <= a.t && i === 0) { this._set(a, a, 0); o.vx = o.vy = o.vz = 0; return o; }     // older than anything known
    if (b) {
      // between two updates: glide, unless the second one is a teleport (then wait for it)
      const k = (rt - a.t) / Math.max(1, b.t - a.t);
      if (b.cut) { this._set(a, a, 0); o.vx = o.vy = o.vz = 0; return o; }
      this._set(a, b, k);
      const dt = Math.max(1, b.t - a.t) / 1000;
      o.vx = (b.x - a.x) / dt; o.vy = (b.y - a.y) / dt; o.vz = (b.z - a.z) / dt;
      return o;
    }
    // past the newest update: keep going the way it went, for a short while
    const p = S[i - 1];
    if (p && !a.cut && a.t > p.t) {
      const dt = (a.t - p.t) / 1000, e = Math.min(rt - a.t, this.maxExtrap) / 1000;
      o.vx = (a.x - p.x) / dt; o.vy = (a.y - p.y) / dt; o.vz = (a.z - p.z) / dt;
      o.x = a.x + o.vx * e; o.y = a.y + o.vy * e; o.z = a.z + o.vz * e;
      o.yaw = a.yaw; o.pitch = a.pitch; o.zone = a.zone; o.epoch = a.epoch;
      o.extrapolating = rt - a.t <= this.maxExtrap;
      o.waiting = !o.extrapolating;
      if (o.waiting) o.vx = o.vy = o.vz = 0;      // given up: stand still where the guess ended
      return o;
    }
    this._set(a, a, 0); o.vx = o.vy = o.vz = 0; o.waiting = rt - a.t > this.maxExtrap;
    return o;
  }

  _set(a, b, k) {
    const o = this.out;
    o.x = lerp(a.x, b.x, k); o.y = lerp(a.y, b.y, k); o.z = lerp(a.z, b.z, k);
    o.yaw = angleLerp(a.yaw, b.yaw, k); o.pitch = lerp(a.pitch, b.pitch, k);
    o.zone = b.zone; o.epoch = k >= 1 ? b.epoch : a.epoch;
  }
}
