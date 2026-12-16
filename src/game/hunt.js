// The rules of the horror under the water: the scare director that paces it, and the mind of
// the Understudy, the creature that hunts you (design: docs/creatures.md).
//
// Pure logic, no three.js, so Node can test every rule (tests/unit/hunt.test.js). The figures,
// the raycasts and the sounds live in src/actors/hunt.js, src/actors/creature.js and
// src/actors/anomalies.js; they hand these classes what they sense every frame.
//
// THE DIRECTOR (ScareDirector). A horror film is not frightening all the time: it is quiet, then
// uneasy, then something builds, and most of the time nothing comes of it. That is what makes the
// one time something does come land so hard. Its states:
//   calm        nothing at all (shortened by depth and the spooky level)
//   unease      small wrong things: the lesser anomalies appear now and then
//   buildup     the four warnings, in order: a whisper from nowhere, the music skipping, your
//               bubbles stalling, the lamp flickering once
//   falseAlarm  ...then a glimpse of the Understudy, a lesser anomaly, or nothing at all
//   attack      ...or the real thing: the Understudy comes, or one of the hunting anomalies
//               (src/game/anomalies.js; which one: pickAttacker, TUNING.hunt.attackKinds). Its
//               rules take over until it reports back with end('kill' | 'escape')
//   release     the tension drains away
//   quiet       nothing at all; longest after a death, shortest after a false alarm
// Spooky 'off' (level null): always calm, never a warning, never a creature.
//
// THE UNDERSTUDY (UnderstudyBrain). A performer; your lamp is its spotlight. Its states:
//   gone      not here
//   enter     it hangs at the edge of your lamp, still: the glimpse before an attack
//   glimpse   a false alarm: the same, and gone once you look away
//   stalk     it closes in, keeping just outside the beam; fast when your back is turned
//   frozen    the lamp is on it: it holds its pose (the tableau). Held long enough, it bows
//   windup    close enough: it draws back before the lunge (the stinger starts here)
//   lunge     it comes at you, arms wide
//   seize     it has you (the actor plays the death)
//   bow       the scene is over: a slow bow, then it leaves
//   wait      you are in an air pocket or a station: it waits outside, staring, then leaves
//   withdraw  it swims away into the dark
// Every number is in src/tuning.js (hunt).
import { TUNING } from '../tuning.js';
import { clamp, rng } from '../util.js';

export const DIRECTOR_STATES = ['calm', 'unease', 'buildup', 'falseAlarm', 'attack', 'release', 'quiet'];
export const CREATURE_STATES = ['gone', 'enter', 'glimpse', 'stalk', 'frozen', 'windup', 'lunge', 'seize', 'bow', 'wait', 'withdraw'];
export const CUES = ['whisper', 'musicSkip', 'bubbles', 'flicker'];

// The rules of a spooky level, or null when nothing may come at all ('off', or unknown).
export function huntLevel(spooky, T = TUNING.hunt) {
  return spooky && Object.hasOwn(T.levels, spooky) ? T.levels[spooky] : null;
}

// How much the depth hurries things along, depthMin (at the surface) .. 1 (at depthFull and below).
export function depthPace(depth, T = TUNING.hunt) {
  return clamp(T.depthMin + (1 - T.depthMin) * (Math.max(0, depth || 0) / T.depthFull), T.depthMin, 1);
}

const pickIn = (rnd, [a, b]) => a + (b - a) * rnd();

// Who an attack sends: a key of `W` (TUNING.hunt.attackKinds: weights), for r in [0, 1).
export function pickAttacker(r, W = TUNING.hunt.attackKinds) {
  const keys = Object.keys(W || {}), sum = keys.reduce((s, k) => s + W[k], 0);
  if (!keys.length || sum <= 0) return 'understudy';
  let x = clamp(r, 0, 0.999999) * sum;
  for (const k of keys) { if (x < W[k]) return k; x -= W[k]; }
  return keys[keys.length - 1];
}

// ================================================================================ the director
export class ScareDirector {
  constructor({ T = TUNING.hunt, seed = 1912 } = {}) {
    this.T = T;
    this.rnd = rng(seed);
    // which attacker comes has its own dice, so adding a kind does not change when attacks come
    this.pickRnd = rng(seed + 101);
    this.time = 0;                  // seconds the hunt has run (only while active)
    this.state = 'calm'; this.stateT = 0; this.goal = 0;
    this.level = null;
    this.falseStreak = 0;           // build-ups in a row that came to nothing
    this.lastScare = -Infinity;     // the end of the last false alarm or attack
    this.lastAttack = -Infinity;
    this.outcome = null;            // how the last attack ended: 'kill' | 'escape'
    this.cuesLeft = [];             // the warnings still to come in this build-up
    this.anomalyIn = Infinity;
    this.tension = 0;
    this.log = [];                  // the last state changes, for tests and the console
    this.counts = { buildup: 0, attack: 0, falseAlarm: 0, kill: 0, escape: 0 };
    this._pace = 1;
    this.events = [];
    this._enter('calm');
  }

  // One frame. ctx: {
  //   level    huntLevel(spooky): null = off
  //   active   true while the hunt may run: playing, in the water of a zone that hunts
  //   depth    metres under the surface (deeper: sooner)
  //   safe     in an air pocket, at an air station, in a gap too tight for it
  // }
  // Returns the events of this frame: { type: 'state', from, to } | { type: 'cue', cue } |
  // { type: 'anomaly' } | { type: 'falseAlarm', kind: 'glimpse' | 'anomaly' | 'nothing' } |
  // { type: 'attack', kind } (kind: 'understudy' or an ANOMALY_KINDS one) |
  // { type: 'abort' } (the level went off or the hunt stopped mid-scare).
  update(dt, ctx = {}) {
    const T = this.T, L = ctx.level || null;
    this.events = [];
    this.level = L;
    // off: whatever was happening stops, and nothing ever starts
    if (!L) {
      if (this.state !== 'calm') { this.events.push({ type: 'abort' }); this._set('calm'); }
      this._tension(dt, 0);
      return this.events;
    }
    // out of the water, or the game is in a menu: a scare in progress is over; calm waits
    if (!ctx.active) {
      if (this.state === 'buildup' || this.state === 'falseAlarm' || this.state === 'attack') {
        this.events.push({ type: 'abort' });
        if (this.state === 'attack') this._endAttack('escape'); else this._set('quiet');
      }
      this._tension(dt, 0);
      return this.events;
    }
    this.time += dt;
    this._pace = L.pace * depthPace(ctx.depth, T);
    const safe = !!ctx.safe;
    // calm and unease do not move on while you rest in an air pocket: no build-up starts there
    if (!(safe && (this.state === 'calm' || this.state === 'unease'))) this.stateT += dt;
    switch (this.state) {
      case 'calm':
        if (this.stateT >= this.goal) this._set('unease');
        break;
      case 'unease':
        this.anomalyIn -= safe ? 0 : dt;
        if (this.anomalyIn <= 0) { this.events.push({ type: 'anomaly' }); this.anomalyIn = pickIn(this.rnd, T.anomalyEvery) / this._pace; }
        if (this.stateT >= this.goal) this._set('buildup');
        break;
      case 'buildup': {
        // the warnings, each at its share of the build-up, in order
        while (this.cuesLeft.length && this.stateT >= this.cuesLeft[0].at) this.events.push({ type: 'cue', cue: this.cuesLeft.shift().cue });
        if (this.stateT >= this.goal) this._decide(ctx, safe);
        break;
      }
      case 'falseAlarm':
        if (this.stateT >= this.goal) { this.lastScare = this.time; this._set('release'); }
        break;
      case 'attack':
        // the creature reports back (end()); this is only the backstop
        if (this.stateT >= T.maxAttack) { this.events.push({ type: 'abort' }); this._endAttack('escape'); }
        break;
      case 'release':
        if (this.stateT >= this.goal) this._set('quiet');
        break;
      case 'quiet':
        if (this.stateT >= this.goal) this._set('calm');
        break;
      default: break;
    }
    this._tension(dt, T.tension[this.state] ?? 0);
    return this.events;
  }

  // The creature is done: it killed you ('kill') or you got away ('escape').
  end(outcome) {
    if (this.state !== 'attack') return;
    this._endAttack(outcome === 'kill' ? 'kill' : 'escape');
  }

  // Jump to a state now (tests, the console): 'buildup' gives the warnings, 'attack' sends one
  // (`kind`: who; picked as in play when not given).
  force(state, kind = null) {
    if (!DIRECTOR_STATES.includes(state)) throw new Error('no director state ' + state);
    if (state === 'attack') { this._set('attack'); this.events.push({ type: 'attack', kind: kind || this._attacker() }); this.counts.attack++; this.lastAttack = this.time; return this.events; }
    this._set(state);
    return this.events;
  }

  // How hard the air goes now (DIVE's panic multiplier), from the state alone; the actor raises it
  // while the creature is lit in front of you.
  get panic() { return this.T.panic[this.state] ?? 1; }

  _decide(ctx, safe) {
    const T = this.T, L = this.level;
    this.counts.buildup++;
    const recent = this.time - this.lastAttack < T.recentAttack;
    const p = L.attack * (0.55 + 0.45 * depthPace(ctx.depth, T)) * (recent ? 0.5 : 1);
    const attack = !safe && (this.falseStreak >= L.maxFalse || this.rnd() < p);
    if (attack) {
      this.falseStreak = 0; this.lastAttack = this.time; this.counts.attack++;
      this._set('attack');
      this.events.push({ type: 'attack', kind: this._attacker() });
      return;
    }
    this.falseStreak++; this.counts.falseAlarm++;
    let kind = 'nothing';
    if (!safe) {
      const W = T.falseKinds, sum = W.glimpse + W.anomaly + W.nothing, r = this.rnd() * sum;
      kind = r < W.glimpse ? 'glimpse' : r < W.glimpse + W.anomaly ? 'anomaly' : 'nothing';
    }
    this._set('falseAlarm');
    this.events.push({ type: 'falseAlarm', kind });
  }

  _attacker() { return pickAttacker(this.pickRnd(), this.T.attackKinds); }

  _endAttack(outcome) {
    this.outcome = outcome; this.lastScare = this.time;
    this.counts[outcome]++;
    this._set('release');
  }

  _enter(to) {
    const T = this.T, L = this.level, pace = this._pace || 1, q = L ? L.quiet : 1;
    switch (to) {
      case 'calm': this.goal = pickIn(this.rnd, T.calm) / pace; break;
      case 'unease': this.goal = pickIn(this.rnd, T.unease) / pace; this.anomalyIn = pickIn(this.rnd, T.anomalyEvery) * 0.4 / pace; break;
      case 'buildup': {
        this.goal = T.buildup;
        this.cuesLeft = CUES.map((cue) => ({ cue, at: T.cues[cue] * T.buildup })).sort((a, b) => a.at - b.at);
        break;
      }
      case 'falseAlarm': this.goal = T.falseAlarm; break;
      case 'attack': this.goal = T.maxAttack; break;
      case 'release': this.goal = T.release; break;
      case 'quiet': {
        const span = this.outcome === 'kill' ? T.quietAfterKill : this.outcome === 'escape' ? T.quietAfterAttack : T.quiet;
        this.goal = pickIn(this.rnd, span) * q;
        this.outcome = null;
        break;
      }
      default: this.goal = 0;
    }
  }

  _set(to) {
    if (this.state === to && to !== 'calm') return;
    const from = this.state;
    this.state = to; this.stateT = 0;
    if (to !== 'buildup') this.cuesLeft = [];
    this._enter(to);
    if (from !== to) {
      this.events.push({ type: 'state', from, to });
      this.log.push({ t: +this.time.toFixed(1), from, to });
      if (this.log.length > 80) this.log.shift();
    }
  }

  _tension(dt, want) {
    this.tension += (want - this.tension) * (1 - Math.exp(-this.T.tensionRate * dt));
  }
}

// ================================================================================ small vectors
// Plain { x, y, z } objects: this file must not import three.js.
const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const len = (a) => Math.hypot(a.x, a.y, a.z);
const norm = (a) => { const l = len(a) || 1; return v3(a.x / l, a.y / l, a.z / l); };
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const addS = (a, b, k) => v3(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);
const cross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
// the angle between two directions (radians), 0..PI
export const angleBetween = (a, b) => Math.acos(clamp(dot(norm(a), norm(b)), -1, 1));
export const vec = { v3, sub, len, norm, dot, addS, cross };

// Is a point in the lamp's beam? lamp: { on, x, y, z (where the light comes from), dir: {x, y, z} }.
export function inBeam(p, lamp, T = TUNING.hunt.creature) {
  if (!lamp || !lamp.on) return false;
  const d = sub(p, lamp);
  return len(d) <= T.litRange && angleBetween(d, lamp.dir) <= T.litCone;
}

// Where the creature first shows itself, given your eyes and where you look: at the edge of the
// lamp (appearAngle off the centre of view, a little above or below), appearDist away. Returns a
// list of candidates, best first; the actor keeps the first one that is in open water and in
// sight. side: 1 or -1 (right or left).
export function edgeSpots(eye, look, rnd = Math.random, T = TUNING.hunt.creature, n = 8) {
  const f = norm(look), up = Math.abs(f.y) > 0.95 ? v3(1, 0, 0) : v3(0, 1, 0);
  const right = norm(cross(f, up)), upv = norm(cross(right, f));
  const out = [];
  const side0 = rnd() < 0.5 ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? -side0 : side0;
    const a = pickIn(rnd, T.appearAngle), d = pickIn(rnd, T.appearDist) * (1 - 0.08 * Math.floor(i / 2));
    const tilt = (rnd() - 0.6) * 0.35;      // more often a little below the eyes than above
    const dir = norm(addS(addS(f, right, Math.tan(a) * side), upv, tilt));
    out.push(addS(eye, dir, d));
  }
  return out;
}

// ================================================================================ the Understudy
export class UnderstudyBrain {
  // level: huntLevel(...); T: TUNING.hunt.creature
  constructor({ level = null, T = TUNING.hunt.creature, seed = 1913 } = {}) {
    this.T = T; this.L = level;
    this.rnd = rng(seed);
    this.state = 'gone'; this.stateT = 0;
    this.pos = v3(0, -1000, 0); this.vel = v3();
    this.facing = v3(0, 0, -1);     // where the body points (it swims head first)
    this.lit = false; this.litT = 0; this.darkT = 0; this.heldT = 0;
    this.seen = false; this.lostT = 0; this.lastSeen = null;
    this.mode = null; this.attackT = 0; this.flickerIn = Infinity;
    this.why = null;                // why it left: 'bow' | 'refuge' | 'lost' | 'missed' | 'timeout' | 'glimpse'
    this.speed = 0; this.moving = false;
    this.log = [];
    this.events = [];
  }

  get present() { return this.state !== 'gone'; }
  get dangerous() { return this.state === 'stalk' || this.state === 'windup' || this.state === 'lunge' || this.state === 'frozen' || this.state === 'enter' || this.state === 'wait'; }

  setLevel(L) { this.L = L; }

  // It appears at `at` ({ x, y, z }): 'attack' (the glimpse, then the hunt) or 'glimpse' (a
  // false alarm: it is gone once you look away).
  begin(mode, at) {
    this.pos = v3(at.x, at.y, at.z); this.vel = v3();
    this.mode = mode; this.attackT = 0; this.heldT = 0; this.litT = 0; this.darkT = 0; this.lostT = 0; this.why = null;
    this.lastSeen = null;
    this.glimpseFor = pickIn(this.rnd, this.T.glimpse);
    this._set(mode === 'glimpse' ? 'glimpse' : 'enter');
    return this;
  }

  // Off it goes, wherever it is (the level went off, the hunt stopped).
  vanish() { if (this.state !== 'gone') { this.why = this.why || 'abort'; this._set('gone'); } }

  // One frame. s: {
  //   eye: { x, y, z }        your eyes
  //   look: { x, y, z }       where you look (unit)
  //   lamp: { on, x, y, z, dir }   the beam (on is false while it flickers off)
  //   fov: half the view's width (radians), to know what you can see
  //   clear(a, b)            nothing solid between two points
  //   swim(from, to)         where it really gets to when it tries to move from -> to (walls,
  //                          the water's surface and floor, refuges it may not enter)
  //   safe: null | { x, y, z, r }   the refuge you are in
  // }
  // Returns events: { type: 'state', from, to } | { type: 'stinger' } (the windup began) |
  // { type: 'seize' } | { type: 'gone', why } | { type: 'flicker' } (it wants the lamp to stutter).
  update(dt, s) {
    const T = this.T, L = this.L;
    this.events = [];
    this.stateT += dt; this.moving = false; this.speed = 0;
    if (this.state === 'gone') return this.events;
    if (!L) { this.vanish(); return this.events; }
    this.attackT += dt;
    const eye = s.eye, chest = v3(this.pos.x, this.pos.y, this.pos.z);
    const toEye = sub(eye, chest), dist = len(toEye);
    // what it can tell: are you in sight of each other, is it in the beam, are you facing it
    this.seen = s.clear ? s.clear(chest, eye) : true;
    const litNow = this.seen && inBeam(chest, s.lamp, T);
    if (litNow) { this.litT += dt; this.darkT = 0; } else { this.darkT += dt; this.litT = 0; }
    this.lit = litNow && this.litT >= T.freezeAfter;
    const away = angleBetween(s.look, sub(chest, eye));     // 0 = you look straight at it
    const inView = this.seen && away < (s.fov || 0.75);
    if (this.seen) { this.lostT = 0; this.lastSeen = v3(eye.x, eye.y, eye.z); } else this.lostT += dt;
    // the hunt has a limit
    if (this.mode === 'attack' && this.attackT > (TUNING.hunt.maxAttack - 1) && this.state !== 'seize' && this.state !== 'withdraw' && this.state !== 'bow') this._leave('timeout');

    switch (this.state) {
      case 'enter':
        this._face(toEye);
        if (s.safe) { this._set('wait'); break; }
        if (this.lit) { this._set('frozen'); break; }
        if (this.stateT >= T.enter) this._set('stalk');
        break;
      case 'glimpse':
        this._face(toEye);
        if (this.lit) { this.heldT += dt; break; }        // in the beam it holds, even a glimpse
        if (this.stateT >= this.glimpseFor || (this.stateT >= 0.6 && !inView)) this._leave('glimpse', true);
        break;
      case 'stalk': {
        if (s.safe) { this._set('wait'); break; }
        if (this.lit) { this._set('frozen'); break; }
        if (this.lostT >= L.loseSight) { this._leave('lost'); break; }
        if (dist <= L.lungeRange && this.seen && !litNow) { this._set('windup'); this.events.push({ type: 'stinger' }); break; }
        // toward you, or where it last saw you
        const goal = this.seen || !this.lastSeen ? eye : this.lastSeen;
        let dir = norm(sub(goal, this.pos));
        const behind = away > T.behindAngle;
        // keep to the edge of the beam: if the straight way in crosses the light, go round it
        if (s.lamp && s.lamp.on && !behind) {
          const fromLamp = sub(this.pos, s.lamp), a = angleBetween(fromLamp, s.lamp.dir);
          if (a < T.litCone + T.edge) {
            // the way out of the beam: away from its axis, across it
            const axisPt = addS(s.lamp, norm(s.lamp.dir), dot(fromLamp, norm(s.lamp.dir)));
            const out = norm(sub(this.pos, axisPt));
            const k = clamp((T.litCone + T.edge - a) / T.edge, 0, 1.5);
            dir = norm(addS(dir, out, 1.6 * k));
          }
        }
        this._move(dt, dir, behind ? L.behind : L.stalk, s);
        break;
      }
      case 'frozen':
        // the tableau: nothing moves (the actor keeps the costume drifting)
        this.vel = v3();
        if (litNow) {
          this.heldT += dt;
          if (this.heldT >= L.holdMax) { this._set('bow'); break; }
          this.flickerIn -= dt;
          if (this.flickerIn <= 0) { this.events.push({ type: 'flicker' }); this.flickerIn = pickIn(this.rnd, L.flickerEvery); }
        }
        if (this.darkT >= T.unfreezeAfter) {
          if (s.safe) this._set('wait');
          else if (dist <= L.lungeRange && this.seen) { this._set('windup'); this.events.push({ type: 'stinger' }); }
          else this._set('stalk');
        }
        break;
      case 'windup':
        // it draws back a little, gathering itself
        this._face(toEye);
        this._move(dt, norm(sub(this.pos, eye)), 0.6, s);
        if (L.freezeWindup && this.lit) { this._set('frozen'); break; }
        if (s.safe) { this._set('wait'); break; }
        if (this.stateT >= L.windup) { this._set('lunge'); this.vel = addS(v3(), norm(toEye), L.lungeSpeed); }
        break;
      case 'lunge': {
        // homing, but only so fast: a quick dodge sideways can still make it miss
        const want = norm(toEye), cur = this.vel.x || this.vel.y || this.vel.z ? norm(this.vel) : want;
        const ang = angleBetween(cur, want), turn = Math.min(1, (L.lungeTurn * dt) / Math.max(ang, 1e-4));
        const dir = norm(addS(cur, sub(want, cur), turn));
        const before = len(sub(eye, this.pos));
        this._move(dt, dir, L.lungeSpeed, s);
        const after = len(sub(eye, this.pos));
        if (after <= T.seize && !s.safe) { this._set('seize'); this.events.push({ type: 'seize' }); break; }
        if (s.safe) { this._set('wait'); break; }
        // missed: it went past you, or was stopped short (a wall, a refuge's edge)
        if (this.stateT >= T.lungeTime || (after > before + 0.01 && this.stateT > 0.2) || (this.stateT > 0.25 && before - after < L.lungeSpeed * dt * 0.2)) this._leave('missed');
        break;
      }
      case 'seize':
        this.vel = v3();
        break;
      case 'bow':
        this.vel = v3();
        if (this.stateT >= T.bow) this._leave('bow');
        break;
      case 'wait':
        // at the edge of the air pocket, looking in
        this._face(toEye);
        if (!s.safe) { this._set(this.stateT > T.refugeWait ? 'withdraw' : 'stalk'); break; }
        if (this.stateT >= T.refugeWait) this._leave('refuge');
        break;
      case 'withdraw': {
        const dir = norm(sub(this.pos, eye));
        this._move(dt, dir, T.withdraw, s);
        if (dist >= T.goneDist || (this.stateT > 1.5 && !inView) || this.stateT > 7) this._set('gone');
        break;
      }
      default: break;
    }
    return this.events;
  }

  // Leave: a glimpse simply is not there any more; a creature in the hunt swims away first.
  _leave(why, instant = false) {
    this.why = why;
    if (instant) this._set('gone'); else this._set('withdraw');
  }

  _face(dir) { const l = len(dir); if (l > 1e-4) this.facing = v3(dir.x / l, dir.y / l, dir.z / l); }

  _move(dt, dir, speed, s) {
    const to = addS(this.pos, dir, speed * dt);
    const got = s.swim ? s.swim(this.pos, to) : to;
    const d = sub(got, this.pos), moved = len(d);
    this.vel = dt > 0 ? v3(d.x / dt, d.y / dt, d.z / dt) : v3();
    this.pos = v3(got.x, got.y, got.z);
    this.moving = moved > 1e-4; this.speed = dt > 0 ? moved / dt : 0;
    if (this.state !== 'windup') this._face(dir);
  }

  _set(to) {
    if (this.state === to) return;
    const from = this.state;
    this.state = to; this.stateT = 0;
    if (to === 'frozen') this.flickerIn = this.L ? pickIn(this.rnd, this.L.flickerEvery) : Infinity;
    if (to === 'gone') this.events.push({ type: 'gone', why: this.why || 'gone' });
    this.events.push({ type: 'state', from, to });
    this.log.push({ from, to });
    if (this.log.length > 60) this.log.shift();
  }
}
