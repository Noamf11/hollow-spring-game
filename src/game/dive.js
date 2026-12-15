// The dive's rules: how much air is left, how fast it goes, where it comes back, the air
// stations (the checkpoints) and the blackout. Pure logic, no three.js, so Node can test it
// (tests/unit/dive.test.js). The game side (src/play/dive.js) asks the world the questions
// (are the eyes under water? is the head in an air pocket? is a station near?) and passes the
// answers to step(); everything that follows from them is decided here.
//
// Air is counted in seconds of calm breathing. A full tank is TUNING.dive.tank (4 minutes).
// Finning uses it faster, finning hard faster still, and fear (scare(), called by the creatures)
// multiplies that until it calms down again.
//
// The phases, as the air runs down:
//   'ok'        plenty
//   'low'       below `low`: the heartbeat starts, the computer turns amber
//   'alarm'     below `alarm`: the computer beeps, the view begins to narrow
//   'empty'     the tank is empty: you hold your last breath for `lastBreath` seconds
//   'blackout'  you passed out. Nothing changes until respawn() (you wake at the last station)
// Any air (the surface, an air pocket, a station) refills the tank and ends 'empty' at once.
import { TUNING } from '../tuning.js';
import { clamp } from '../util.js';

const ORDER = { ok: 0, low: 1, alarm: 2, empty: 3, blackout: 4 };

export class DiveRules {
  constructor(T = TUNING.dive) {
    this.T = T;
    this.air = T.tank;          // seconds of calm breathing left
    this.panic = 1;             // 1 calm .. T.panicMax: air goes this many times faster
    this.held = 0;              // seconds the last breath has been held (tank empty)
    this.phase = 'ok';
    this.under = false;         // the eyes were under water at the last step
    this.source = null;         // what filled the tank at the last step: 'surface', 'pocket', 'station' or null
    this.stations = new Map();  // id -> { id, zone, pos, yaw, set }
    this.last = null;           // id of the station you wake at
    this.underFor = 0;          // seconds since the eyes last went under (for the gasp when you come up)
  }

  get share() { return clamp(this.air / this.T.tank, 0, 1); }
  get blackedOut() { return this.phase === 'blackout'; }

  // How hard the body works, from its speed through the water (m/s) and whether it sprints.
  effort(speed, sprint = false) {
    if (sprint && speed > this.T.calmSpeed) return 'sprint';
    return speed > this.T.calmSpeed ? 'swim' : 'calm';
  }

  // Air used per second for an effort, with the fear on top.
  rate(effort) {
    const T = this.T, base = effort === 'sprint' ? T.rateSprint : effort === 'swim' ? T.rateSwim : T.rateCalm;
    return base * this.panic;
  }

  // Something frightening happened: breathe faster for a while. k = 1 is a real fright.
  scare(k = 1) { this.panic = clamp(this.panic + Math.max(0, k), 1, this.T.panicMax); }

  // ---- air stations ------------------------------------------------------------------------
  // A place a station can stand (b.airStation in a zone file). Registering again keeps its state.
  addStation({ id, zone = null, pos = [0, 0, 0], yaw = 0, set = false }) {
    const old = this.stations.get(id);
    const s = { id, zone, pos: pos.slice(), yaw, set: old ? old.set : !!set };
    this.stations.set(id, s);
    if (s.set && !this.last) this.last = id;
    return s;
  }
  isSet(id) { const s = this.stations.get(id); return !!(s && s.set); }
  // Set a station up (E held at its spot). It becomes the place you wake. True the first time.
  setUp(id) {
    const s = this.stations.get(id);
    if (!s) return false;
    const first = !s.set;
    s.set = true; this.last = id;
    return first;
  }
  // The station you wake at: the last one used, or null (none set up yet).
  wakeStation() { return this.last && this.isSet(this.last) ? this.stations.get(this.last) : null; }

  // ---- every frame ---------------------------------------------------------------------------
  // ctx: { under: the eyes are under water, inAir: 'surface' | 'pocket' | null (the head is in
  //   air, and where), station: id of a set-up station within reach, or null, speed (m/s),
  //   sprint (bool) }
  // Returns the events of this step, in order (an array reused by the next call):
  //   'low', 'alarm', 'empty', 'blackout'   the air crossed into that phase
  //   'breathe'   the head came up into air after being under (the gasp; louder when air was low)
  //   'refilled'  the tank just became full again
  //   'station'   a station's air was used: it is now the one you wake at
  step(dt, ctx = {}) {
    const T = this.T, ev = (this._ev || (this._ev = [])); ev.length = 0;
    if (!(dt > 0)) return ev;
    // fear calms down
    this.panic = Math.max(1, this.panic - T.panicDecay * dt);
    if (this.phase === 'blackout') return ev;
    const wasUnder = this.under, before = this.air, beforePhase = this.phase;
    this.under = !!ctx.under && !ctx.inAir;
    this.source = null;
    if (ctx.station && this.isSet(ctx.station)) {
      // a station's regulator: breathe from it and fill the tank, under water or not
      this.source = 'station';
      if (this.last !== ctx.station) { this.last = ctx.station; ev.push('station'); }
      this.air = Math.min(T.tank, this.air + (T.tank / T.refillStation) * dt);
    } else if (!this.under) {
      this.source = ctx.inAir === 'pocket' ? 'pocket' : 'surface';
      this.air = Math.min(T.tank, this.air + (T.tank / T.refillSurface) * dt);
    } else {
      this.air = Math.max(0, this.air - this.rate(this.effort(ctx.speed || 0, !!ctx.sprint)) * dt);
    }
    if (this.under) this.underFor += dt;
    if (wasUnder && !this.under && this.source !== 'station') ev.push('breathe');
    if (!this.under) this.underFor = 0;
    // the last breath: held while the tank is empty and no air is to be had
    if (this.air <= 0 && this.under && this.source === null) this.held += dt; else this.held = 0;
    this.phase = this._phaseOf();
    if (this.held >= T.lastBreath) this.phase = 'blackout';
    if (ORDER[this.phase] > ORDER[beforePhase]) {
      // crossing several phases in one step (a long frame) reports each one
      for (const p of ['low', 'alarm', 'empty', 'blackout']) if (ORDER[p] > ORDER[beforePhase] && ORDER[p] <= ORDER[this.phase]) ev.push(p);
    }
    if (before < T.tank && this.air >= T.tank) ev.push('refilled');
    return ev;
  }

  _phaseOf() {
    const s = this.share, T = this.T;
    if (this.air <= 0 && this.under) return 'empty';
    return s <= T.alarm ? 'alarm' : s <= T.low ? 'low' : 'ok';
  }

  // How close you are to passing out, 0..1: 0 above the alarm, about 0.5 when the tank runs
  // dry, 1 at the blackout. The view narrows and darkens with it.
  danger() {
    const T = this.T;
    if (this.phase === 'blackout') return 1;
    if (this.air <= 0) return 0.5 + 0.5 * clamp(this.held / T.lastBreath, 0, 1);
    const s = this.share;
    return s >= T.alarm ? 0 : 0.5 * (1 - s / T.alarm);
  }

  // Wake up: a full tank, calm, at the last station (returned; null if none is set up yet).
  respawn() {
    this.air = this.T.tank; this.held = 0; this.panic = 1; this.phase = 'ok';
    this.under = false; this.underFor = 0; this.source = null;
    return this.wakeStation();
  }

  // ---- saving: the stations set up and the last one used (kept as flags by the game side) ----
  toJSON() { return { set: [...this.stations.values()].filter((s) => s.set).map((s) => s.id), last: this.last }; }
  load(data) {
    if (!data || typeof data !== 'object') return;
    const set = Array.isArray(data.set) ? data.set.filter((x) => typeof x === 'string') : [];
    for (const id of set) {
      const s = this.stations.get(id);
      if (s) s.set = true; else this.stations.set(id, { id, zone: null, pos: [0, 0, 0], yaw: 0, set: true });
    }
    if (typeof data.last === 'string' && this.isSet(data.last)) this.last = data.last;
  }
}
