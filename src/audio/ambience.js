// The quiet life of a room: what you hear when you stand still. Warm, alive, a little eerie,
// never busy. Every sound has a place in the room (the panner puts it there) and its own slow
// clock, so they rarely pile up:
//   - a faint room tone (air moving in a big space) and wind through broken panes, all the time
//   - drips from a few leaks in the roof into the pool, each leak at its own pace
//   - the pool's water lapping at its rim
//   - the iron-and-glass vault ticking as the evening cools it, in little clusters
//   - swifts racing past outside now and then
//   - once in a long while, a pigeon taking off somewhere up in the vault (or in any of the
//     zone's `pigeon.places`), and, where `pigeon.coo` says, pigeons cooing in the dark
//
// Scheduling looks a little ahead: schedule(until) starts every sound due before `until` at its
// exact time. The game calls it each frame a quarter of a second ahead; the browser test calls it
// once for the whole recording. The same code makes both.
import { LOOPS } from './sounds.js';

const lerp = (a, b, t) => a + (b - a) * t;

// Levels of the steady background. Both are far away or everywhere, and the hall's echo makes
// them much louder than they are at their source, so they start very quiet:
//   room: the room tone, at the edge of hearing
//   wind: the hollow band (calm .. full gust), the deep part, and the thin whistle in a gust
const LEVEL = { room: 0.006, wind: { body: [0.025, 0.12], low: [0.003, 0.015], thin: 0.25 } };

export class Ambience {
  // desc: the zone's `ambience` (see zones.js). env: { rect(waterId) -> { x0, z0, x1, z1 } | null,
  //   surfaceY(waterId, x, z) -> water height there, or null when there is no water,
  //   floorY(waterId) -> the pool's floor, othersDrip() -> true while another system makes the drips }.
  // opts.first: { swifts, pigeon, vault } seconds after start for their first time (the browser
  // test uses this to hear everything in a short recording).
  constructor(eng, desc, env, opts = {}) {
    this.eng = eng; this.d = desc || {}; this.env = env || {}; this.R = eng.R;
    this.first = opts.first || {};
    this.loops = []; this.started = false;
  }

  start(t) {
    const d = this.d, R = this.R, eng = this.eng;
    this.started = true; this.t0 = t;
    const between = (a) => a[0] + (a[1] - a[0]) * R();
    if (d.roomTone) {
      const v = eng.voice({ bus: 'ambience', wet: 0.25, at: t });
      if (v) this.loops.push({ kind: 'room', v, c: LOOPS.roomTone(v, { level: LEVEL.room * d.roomTone }), next: t + 3 });
    }
    for (const p of d.wind || []) {
      const v = eng.voice({ bus: 'ambience', pos: p, wet: 0.9, at: t });
      if (v) this.loops.push({ kind: 'wind', v, c: LOOPS.wind(v), next: t + R() * 2 });
    }
    // the leaks: fixed spots over the pool; one or two of them drip at a time
    const rect = d.drips && this.env.rect ? this.env.rect(d.drips.water) : null;
    this.leaks = [];
    if (rect) for (let i = 0; i < (d.drips.leaks || 3); i++) {
      this.leaks.push({ x: lerp(rect.x0 + 1, rect.x1 - 1, R()), z: lerp(rect.z0 + 1.5, rect.z1 - 1.5, R()), period: between(d.drips.every), next: t + 0.5 + R() * 3, on: false });
    }
    this.leakSwap = t;
    this.clock = {
      stray: d.drips ? t + between(d.drips.stray) : Infinity,
      lap: d.lapping ? t + between(d.lapping.every) * 0.5 : Infinity,
      vault: d.vault ? t + (this.first.vault ?? between(d.vault.every) * 0.6) : Infinity,
      swifts: d.swifts ? t + (this.first.swifts ?? between(d.swifts.every) * 0.6) : Infinity,
      pigeon: d.pigeon ? t + (this.first.pigeon ?? between(d.pigeon.every) * 0.5) : Infinity,
      coo: d.pigeon && d.pigeon.coo ? t + (this.first.coo ?? between(d.pigeon.coo) * 0.4) : Infinity,
    };
  }

  stop(fade = 1.5) {
    for (const l of this.loops) l.v.stop(fade);
    this.loops.length = 0; this.started = false;
  }

  schedule(until) {
    if (!this.started) return;
    const d = this.d, R = this.R, eng = this.eng, C = this.clock;
    const between = (a) => a[0] + (a[1] - a[0]) * R();
    // slow changes in the loops: a gust of wind, the room breathing
    for (const l of this.loops) {
      while (l.next < until) {
        const t = l.next;
        if (l.kind === 'wind') {
          const gust = R() ** 1.6;          // mostly calm, sometimes a gust
          const k = 0.6 + R() * 1.6;       // how quickly it changes (time constant, s)
          const W = LEVEL.wind;
          l.c.body.setTargetAtTime(W.body[0] + W.body[1] * gust, t, k);
          l.c.low.setTargetAtTime(W.low[0] + W.low[1] * gust, t, k);
          l.c.band.setTargetAtTime(450 + 450 * R(), t, k);
          l.c.whistle.setTargetAtTime(880 + 420 * R(), t, k * 1.5);
          l.c.thin.setTargetAtTime(gust > 0.55 ? W.thin * gust : 0.02, t, k);   // the eerie whistle only in gusts
          l.next = t + 2.5 + R() * 4;
        } else {
          l.c.level.setTargetAtTime(LEVEL.room * (d.roomTone || 1) * (0.8 + R() * 0.4), t, 2);
          l.next = t + 4 + R() * 5;
        }
      }
    }
    // drips
    if (this.leaks.length) {
      if (until > this.leakSwap) {
        // one leak (now and then two) takes over every 30 to 60 s: the rain on the roof shifts
        const a = Math.floor(R() * this.leaks.length), b = R() < 0.3 ? Math.floor(R() * this.leaks.length) : a;
        this.leaks.forEach((l, i) => { const on = i === a || i === b; if (on && !l.on) l.next = Math.max(l.next, this.leakSwap + 0.5 + R() * 2); l.on = on; });
        this.leakSwap += 30 + R() * 30;
      }
      for (const l of this.leaks) {
        if (!l.on) continue;
        while (l.next < until) { this._drip(l.x, l.z, l.next); l.next += l.period * (0.88 + R() * 0.24); }
      }
      while (C.stray < until) {
        const r = this.env.rect(d.drips.water);
        if (r) this._drip(lerp(r.x0 + 0.5, r.x1 - 0.5, R()), lerp(r.z0 + 0.5, r.z1 - 0.5, R()), C.stray);
        C.stray += between(d.drips.stray);
      }
    }
    while (C.lap < until) {
      const r = this.env.rect && this.env.rect(d.lapping.water), A = d.lapping.along;
      if (r || A) {
        let x, z;
        if (A) { const u = R(); x = lerp(A[0][0], A[1][0], u); z = lerp(A[0][1], A[1][1], u); }   // along one edge (the stage front)
        else {
          // a point on the rim, just inside the water
          const side = Math.floor(R() * 4), u = R();
          x = side === 0 ? r.x0 + 0.15 : side === 1 ? r.x1 - 0.15 : lerp(r.x0, r.x1, u);
          z = side === 2 ? r.z0 + 0.15 : side === 3 ? r.z1 - 0.15 : lerp(r.z0, r.z1, u);
        }
        const y = this.env.surfaceY(d.lapping.water, x, z);
        if (y !== null && y !== undefined) eng.play(d.lapping.sound || 'lap', { pos: [x, y, z], at: C.lap, volume: 0.7 + R() * 0.5 });
      }
      C.lap += between(d.lapping.every);
    }
    while (C.vault < until) {
      const V = d.vault, n = 1 + Math.floor(R() ** 1.5 * 4);
      const x = lerp(V.x[0], V.x[1], R()), y = lerp(V.y[0], V.y[1], R()), z = lerp(V.z[0], V.z[1], R());
      let t = C.vault;
      for (let i = 0; i < n; i++) {
        eng.play('vaultTick', { pos: [x + (R() - 0.5) * 3, y, z + (R() - 0.5) * 3], at: t, volume: 0.5 + R() * 0.5 });
        t += 0.15 + R() * 1.2;
      }
      C.vault += between(V.every);
    }
    while (C.swifts < until) { this._swifts(C.swifts); C.swifts += between(d.swifts.every); }
    while (C.pigeon < until) { this._pigeon(C.pigeon); C.pigeon += between(d.pigeon.every); }
    while (C.coo < until) {
      // one bird coos two or three times, then falls quiet
      const p = this._pigeonSpot(), pitch = 0.9 + R() * 0.2;
      for (let i = 0, n = 1 + Math.floor(R() * 3), at = C.coo; i < n; i++, at += 1.4 + R() * 0.8) this.eng.play('coo', { pos: p, at, pitch, volume: 0.6 + R() * 0.4 });
      C.coo += between(d.pigeon.coo);
    }
  }

  // Somewhere the pigeons are: one of the zone's places for them, or the one box it gives.
  _pigeonSpot() {
    const P = this.d.pigeon, R = this.R, B = P.places ? P.places[Math.floor(R() * P.places.length)] : P;
    return [lerp(B.x[0], B.x[1], R()), lerp(B.y[0], B.y[1], R()), lerp(B.z[0], B.z[1], R())];
  }

  _drip(x, z, t) {
    if (this.env.othersDrip && this.env.othersDrip()) return;     // the water system's drops are the drips now
    const id = this.d.drips.water, y = this.env.surfaceY(id, x, z);
    const hard = y === null || y === undefined;
    const floor = this.env.floorY ? this.env.floorY(id, x, z) : null;
    const yy = hard ? (floor ?? 0) : y;
    this.eng.play('drip', { pos: [x, yy, z], at: t, hard, volume: 0.6 + this.R() * 0.4 });
  }

  // A small flock races past outside, along the hall: each bird screams once or twice as it goes.
  _swifts(t) {
    const S = this.d.swifts, R = this.R, side = R() < 0.5 ? -1 : 1, dir = R() < 0.5 ? 1 : -1;
    const y = lerp(S.y[0], S.y[1], R()), zA = dir > 0 ? S.z[0] : S.z[1], zB = dir > 0 ? S.z[1] : S.z[0];
    const flight = 2.6 + R() * 1.6, birds = 3 + Math.floor(R() * 4);
    for (let b = 0; b < birds; b++) {
      const start = t + R() * 1.6, x = side * (S.x + (R() - 0.5) * 6), yb = y + (R() - 0.5) * 3;
      for (let k = 0, n = 1 + Math.floor(R() * 2.5); k < n; k++) {
        const s = R() * 0.85, dur = 0.25 + R() * 0.3;
        const at = start + s * flight, p = (u) => [x, yb, lerp(zA, zB, u)];
        const v = this.eng.play('swift', { pos: p(s), at, dur, volume: 0.7 + R() * 0.3 });
        if (v) v.moveTo(p(Math.min(1, s + dur / flight)), at + dur);
      }
    }
  }

  // A pigeon takes off somewhere up in the vault and flies a few metres along it.
  _pigeon(t) {
    const R = this.R, a = this._pigeonSpot();
    const dz = (R() < 0.5 ? -1 : 1) * (6 + R() * 6), b = [a[0] + (R() - 0.5) * 6, a[1] + (R() - 0.5), a[2] + dz];
    const flaps = 7 + Math.floor(R() * 7);
    const v = this.eng.play('pigeon', { pos: a, at: t, flaps });
    if (v) v.moveTo(b, t + flaps * 0.11);
  }
}
