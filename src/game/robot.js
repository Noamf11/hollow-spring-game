// The helper robot's rules: where it wants to be and what it does there. Its figure, sound and
// the world it flies through are in src/actors/robot.js; this file is pure logic (no three.js),
// so Node can test it. Points are plain arrays [x, y, z] in metres.
//
// What it does:
//   sleep    rests where it was left (by the Great Hall's entrance at first) until called
//   follow   hovers at about chest height, 2 m from you; out of sight, it follows the trail
//            of places you have been (where you could go, it can fly); lost or far behind, it
//            hops back to you
//   wait     stays where it is ("Q" while looking at it), until called again
//   go       flies to a target you looked at and pressed Q on:
//              a switch  it nudges it with its nose ("press"), then comes back
//              a vent    it folds its propeller, goes in through the opening along the vent's
//                        passage (hidden inside the wall), presses the latch at the far end, and
//                        comes back out the same way
//              a spot    it goes there and waits
// It is never in your way: it has no collision for you (src/actors/robot.js adds none), and it
// slides out of the space right in front of your eyes.
//
// Targets are registered by the zones (src/play/systems.js passes them in):
//   { id: 'greatHall.pumpVent', zone, kind: 'vent' | 'switch' | 'spot', label: 'the grille',
//     pos: [x, y, z]        the thing itself (what you aim at)
//     approach: [x, y, z]   a point in open air in front of it, where the helper lines up
//     passage: [[x, y, z], ...]   vents: from the mouth inwards
//     gap: { w, h }         vents and low gaps: the size of the opening (it must fit, see fits())
//     press: 'id' }         the switch it presses (at a vent: the one at the far end)
//
// update(dt, world) moves it and returns what happened, as events with a sound cue id:
//   wake, call, stay, go, refuse (why: 'small' | 'far' | 'busy'), arrive, enter, press (id), exit,
//   done (id), blink (it hopped back to you), tick (its clockwork clicks every few steps).
// world: { feet: [x,y,z] (the player's), eye: [x,y,z], dir: [x,y,z] (where the player looks),
//          clear(a, b) -> true when nothing solid is between two points,
//          floor(x, y, z) -> height of the floor below, or null,
//          water(x, z) -> height of a water surface there, or null }
import { TUNING } from '../tuning.js';

const CUES = { wake: 'helperWake', call: 'helperCall', stay: 'helperStay', go: 'helperGo', refuse: 'helperNo', arrive: 'helperArrive',
  enter: 'helperEnter', press: 'helperPress', exit: 'helperExit', done: 'helperDone', blink: 'helperBlink', tick: 'helperTick' };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const dist = (a, b) => len(sub(a, b));
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

// Can something of this size get through this opening?
export const fits = (gap, size) => !!gap && gap.w >= size.w && gap.h >= size.h;
// The player, as small as they can make themselves (crouched), for the same question.
export const PLAYER_SIZE = { w: TUNING.player.radius * 2, h: TUNING.player.crouchHeight };

export class HelperBrain {
  constructor({ pos = [0, 0, 0], asleep = true, T = TUNING.helper } = {}) {
    this.T = T;
    this.pos = pos.slice();
    this.vel = [0, 0, 0];
    this.heading = 0;            // which way it faces (radians about the vertical, 0 = north / -z)
    this.mode = asleep ? 'sleep' : 'follow';
    this.trail = [];             // where the player has been (chest height), newest last
    this.job = null;             // { target, stage, path, i, t }
    this.inside = false;         // inside a vent or a gap (hidden; walls do not stop it there)
    this.folded = false;         // propeller folded (to fit through a vent)
    this.lostT = 0; this.stuckT = 0; this.tickD = 0;
    this.moving = false;
    this._out = [];
  }

  get busy() { return this.mode === 'go' && this.job !== null; }
  get asleep() { return this.mode === 'sleep'; }

  // ---- what the player asks (Q) --------------------------------------------------------------
  wake() { if (this.mode !== 'sleep') return false; this.mode = 'follow'; this._say('wake'); return true; }
  call() {
    if (this.mode === 'sleep') return this.wake();
    if (this.inside) { this._say('refuse', { why: 'busy' }); return false; }    // finishing a job in a vent
    this.job = null; this.mode = 'follow'; this._say('call'); return true;
  }
  stay() {
    if (this.mode === 'sleep' || this.inside) return false;
    this.job = null; this.mode = 'wait'; this._say('stay'); return true;
  }

  // Send it to a target. `from` is the player's eye: the player saw the target from there, so the
  // way from there is clear even when the helper itself cannot see the target yet.
  send(target, from) {
    if (this.inside) { this._say('refuse', { id: target.id, why: 'busy' }); return { ok: false, why: 'busy' }; }
    if (target.gap && !fits(target.gap, this.T.size)) { this._say('refuse', { id: target.id, why: 'small' }); return { ok: false, why: 'small' }; }
    if (from && dist(from, target.pos) > this.T.sendRange) { this._say('refuse', { id: target.id, why: 'far' }); return { ok: false, why: 'far' }; }
    if (this.mode === 'sleep') this.wake();
    const via = from ? [from[0], from[1] + 0.5, from[2]] : null;
    this.mode = 'go';
    this.job = { target, stage: 'fly', path: [target.approach || target.pos], i: 0, t: 0, via };
    this._say('go', { id: target.id });
    return { ok: true };
  }

  // ---- every frame ---------------------------------------------------------------------------
  update(dt, w) {
    if (dt <= 0) return this._take();
    this._remember(w);
    if (this.mode === 'sleep') { this._brake(dt); return this._take(); }
    if (this.mode === 'go') this._job(dt, w);
    else if (this.mode === 'wait') this._hold(dt, w, this.pos);
    else this._follow(dt, w);
    // face where it goes; when still, face the player (or the thing it works on)
    const sp = Math.hypot(this.vel[0], this.vel[2]);
    let look = null;
    if (sp > 0.35) look = this.vel;
    else if (this.job && this.job.target) look = sub(this.job.target.pos, this.pos);
    else look = sub(w.eye, this.pos);
    if (look && Math.hypot(look[0], look[2]) > 1e-3) this.heading = turnToward(this.heading, Math.atan2(-look[0], -look[2]), 6 * dt);
    return this._take();
  }

  // ---- inside --------------------------------------------------------------------------------
  // What happened since the last update, including what the player asked in between (send, call).
  _say(type, extra = {}) { this._out.push(Object.assign({ type, cue: CUES[type] }, extra)); }
  _take() { const out = this._out; this._out = []; return out; }

  // Keep a trail of where the player has been, at chest height, one point every 0.6 m.
  _remember(w) {
    const p = [w.feet[0], w.feet[1] + this.T.hover, w.feet[2]], last = this.trail[this.trail.length - 1];
    if (last && dist(last, p) > 12) this.trail.length = 0;           // a teleport, not a walk: the old trail leads nowhere
    if (!last || dist(last, p) > 0.6) { this.trail.push(p); if (this.trail.length > 80) this.trail.shift(); }
  }

  // The height it likes to fly at above a place: chest height, but never into the floor or the water.
  _hoverAt(p, w, base) {
    let y = base;
    const f = w.floor ? w.floor(p[0], Math.max(p[1], base) + 0.6, p[2]) : null;
    if (f !== null && f !== undefined) y = Math.max(y, f + this.T.minAboveFloor);
    const s = w.water ? w.water(p[0], p[2]) : null;
    if (s !== null && s !== undefined) y = Math.max(y, s + this.T.aboveWater);
    return y;
  }

  _follow(dt, w) {
    const T = this.T, chest = [w.feet[0], w.feet[1] + T.hover, w.feet[2]];
    const far = flat(this.pos, chest);
    if (far > T.lose) { this._blink(w); return; }
    let goal;
    if (w.clear(this.pos, chest)) {
      this.lostT = 0;
      // a point 2 m from the player, on the side the helper is already on
      const d = Math.max(far, 1e-3), k = T.follow / d;
      goal = [chest[0] + (this.pos[0] - chest[0]) * k, chest[1], chest[2] + (this.pos[2] - chest[2]) * k];
      // close enough: stay put (and do not creep after every small step the player takes)
      if (!this.moving && far < T.follow + T.slack && far > T.follow * 0.5) goal = this.pos.slice();
      else if (this.moving && Math.abs(far - T.follow) < 0.15) this.moving = false;
      else this.moving = far > T.follow + 0.15 || far < T.follow * 0.5;
      goal[1] = this._hoverAt(goal, w, chest[1]);
      this._personalSpace(goal, w);
    } else {
      // out of sight: fly to the newest place on the trail it can see
      let pick = null;
      for (let i = this.trail.length - 1; i >= 0; i--) if (w.clear(this.pos, this.trail[i])) { pick = this.trail[i]; break; }
      if (!pick) { this.lostT += dt; if (this.lostT > T.lostTime) this._blink(w); this._brake(dt); return; }
      this.moving = true;
      goal = pick.slice();
    }
    const speed = far > T.follow * 3 ? T.catchUp : T.speed;
    this._fly(dt, w, goal, speed);
  }

  // Never hang right in front of the player's face: slide the goal out of that space, sideways.
  _personalSpace(goal, w) {
    const T = this.T, d = w.dir, rel = sub(goal, w.eye);
    const along = rel[0] * d[0] + rel[1] * d[1] + rel[2] * d[2];
    if (along <= 0 || along > T.personalSpace * 1.6) return;
    const off = [rel[0] - d[0] * along, rel[1] - d[1] * along, rel[2] - d[2] * along], o = len(off);
    const need = T.personalSpace * 0.6;
    if (o >= need) return;
    // push to the side it is already on (to the right if dead ahead)
    let sx = off[0], sz = off[2];
    if (Math.hypot(sx, sz) < 1e-3) { sx = -d[2]; sz = d[0]; }
    const n = Math.hypot(sx, sz) || 1;
    goal[0] += (sx / n) * (need - o); goal[2] += (sz / n) * (need - o);
  }

  _hold(dt, w, at) { this._fly(dt, w, at, this.T.speed); }

  _job(dt, w) {
    const j = this.job, t = j.target, T = this.T;
    if (j.stage === 'fly') {
      const goal = j.path[j.i];
      // the first leg: if it cannot see where it is going, it goes the way the player looked
      if (j.i === 0 && j.via && !w.clear(this.pos, goal)) {
        if (w.clear(this.pos, j.via)) { j.path.unshift(j.via); }
        else { this.pos = j.via.slice(); this.vel = [0, 0, 0]; this._say('blink'); j.path.unshift(j.via); }
        j.via = null;
      }
      if (this._fly(dt, w, j.path[j.i], T.speed) < 0.12) {
        j.i++;
        if (j.i >= j.path.length) {
          j.via = null;
          if (t.kind === 'vent') { j.stage = 'in'; j.path = t.passage.slice(); j.i = 0; this.inside = true; this.folded = true; this._say('enter', { id: t.id }); }
          else if (t.kind === 'switch') { j.stage = 'nudge'; this._say('arrive', { id: t.id }); }
          else { this._say('arrive', { id: t.id }); this.job = null; this.mode = 'wait'; }
        }
      } else if (this.stuckT > 2) { this.pos = j.path[j.i].slice(); this.vel = [0, 0, 0]; this.stuckT = 0; this._say('blink'); }
      return;
    }
    if (j.stage === 'in' || j.stage === 'out') {
      if (this._glide(dt, j.path[j.i], T.passageSpeed) < 0.04) {
        j.i++;
        if (j.i >= j.path.length) {
          if (j.stage === 'in') { j.stage = 'work'; j.t = 0; }
          else {
            this.inside = false; this.folded = false;
            this._say('exit', { id: t.id });
            this._finish();
          }
        }
      }
      return;
    }
    if (j.stage === 'nudge') {
      // a touch with the nose: right up to the switch, then back
      const nose = [t.pos[0] + (t.approach[0] - t.pos[0]) * 0.18, t.pos[1] + (t.approach[1] - t.pos[1]) * 0.18, t.pos[2] + (t.approach[2] - t.pos[2]) * 0.18];
      if (this._glide(dt, nose, T.passageSpeed) < 0.03) { j.stage = 'work'; j.t = 0; }
      return;
    }
    if (j.stage === 'work') {
      this._brake(dt);
      const before = j.t; j.t += dt;
      if (before < T.workTime * 0.5 && j.t >= T.workTime * 0.5 && t.press) this._say('press', { id: t.press, target: t.id });
      if (j.t >= T.workTime) {
        if (t.kind === 'vent') { j.stage = 'out'; j.path = t.passage.slice().reverse().slice(1).concat([t.approach]); j.i = 0; }
        else { j.stage = 'back'; }
      }
      return;
    }
    if (j.stage === 'back') { if (this._glide(dt, t.approach, T.passageSpeed) < 0.05) this._finish(); }
  }

  _finish() { const id = this.job.target.id; this.job = null; this.mode = 'follow'; this.moving = true; this._say('done', { id }); }

  // Hop back to the player: to the newest trail point at least a little behind them (a place the
  // player walked through, so open air), or just above their head.
  _blink(w) {
    const chest = [w.feet[0], w.feet[1] + this.T.hover, w.feet[2]];
    let at = null;
    for (let i = this.trail.length - 1; i >= 0; i--) { const d = flat(this.trail[i], chest); if (d > 1.2 && d < 4) { at = this.trail[i]; break; } }
    this.pos = (at || [chest[0], chest[1] + 0.9, chest[2]]).slice();
    this.vel = [0, 0, 0]; this.lostT = 0; this.stuckT = 0; this.moving = false;
    this.trail = [chest];
    this._say('blink');
  }

  _brake(dt) { const k = Math.exp(-6 * dt); this.vel[0] *= k; this.vel[1] *= k; this.vel[2] *= k; }

  // Steer toward a goal and move, stopping at walls (a wall in the way only stops it; the follow
  // and job rules pick goals it can see). Returns the distance left to the goal.
  _fly(dt, w, goal, speed) {
    const T = this.T, to = sub(goal, this.pos), d = len(to);
    const want = Math.min(speed, d * 2.2), k = d > 1e-6 ? want / d : 0;
    const dv = [to[0] * k - this.vel[0], to[1] * k - this.vel[1], to[2] * k - this.vel[2]], m = len(dv), cap = T.accel * dt;
    const s = m > cap ? cap / m : 1;
    for (let i = 0; i < 3; i++) this.vel[i] += dv[i] * s;
    const next = [this.pos[0] + this.vel[0] * dt, this.pos[1] + this.vel[1] * dt, this.pos[2] + this.vel[2] * dt];
    if (this.inside || w.clear(this.pos, next)) { this._step(next); this.stuckT = 0; }
    else { this.vel = [0, 0, 0]; this.stuckT += dt; }
    return dist(this.pos, goal);
  }

  // Inside a vent, or nudging a switch: a slow straight glide, no walls to ask about.
  _glide(dt, goal, speed) {
    const to = sub(goal, this.pos), d = len(to);
    if (d < 1e-6) { this.vel = [0, 0, 0]; return 0; }
    const step = Math.min(d, speed * dt);
    this.vel = [to[0] / d * speed, to[1] / d * speed, to[2] / d * speed];
    this._step([this.pos[0] + to[0] / d * step, this.pos[1] + to[1] / d * step, this.pos[2] + to[2] / d * step]);
    if (step >= d) this.vel = [0, 0, 0];
    return dist(this.pos, goal);
  }

  _step(next) {
    this.tickD += dist(this.pos, next);
    this.pos = next;
    if (this.tickD > this.T.tickStride) { this.tickD = 0; this._say('tick'); }
  }
}

// Turn an angle toward another by at most `max` radians, the short way round.
function turnToward(a, b, max) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + Math.max(-max, Math.min(max, d));
}
