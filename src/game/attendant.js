// The Attendant's rules: what he hears, what he sees, what he remembers and what he does about it.
//
// He is the last night watchman of the baths, still doing his rounds long after the flood of 1979
// closed them. He walks his route with his lantern, checks the doors, and if he finds someone in
// the building after hours he walks them, gently, to a bench. He never hurts anyone.
//
// Pure logic, no three.js, so Node can test every rule (tests/unit/attendant.test.js). The figure
// that you see and the raycasts that tell him about walls live in src/actors/attendant.js; it
// hands this file a `senses` object every frame (see AttendantBrain.update).
//
// His states:
//   patrol       walking his route, stopping at some points (a door to check)
//   listen       he heard or glimpsed something: he stops, turns to it, lifts the lantern (the warning)
//   investigate  he walks, a little faster, to the place he remembers
//   search       he looks round that place for a while (the give-up timer), then gives up
//   follow       he sees you and walks after you
//   escort       he caught you: he holds your arm while the picture goes dark (the game takes over)
//   return       back to the nearest point of his route, then patrol again
//
// Every number is in src/tuning.js (attendant); the spooky level picks one of its `levels`.
import { TUNING } from '../tuning.js';
import { clamp, rng } from '../util.js';

export const STATES = ['patrol', 'listen', 'investigate', 'search', 'follow', 'escort', 'return'];

// The rules for a spooky level, or null when he should not exist at all ('off', or unknown).
export function levelOf(spooky, T = TUNING.attendant) {
  return spooky && Object.hasOwn(T.levels, spooky) ? T.levels[spooky] : null;
}

// ---------------------------------------------------------------------------------- hearing
// How far (m) the player's own movement carries right now. p: { speed (m/s, along the floor),
// sprinting, crouched, state ('walk' | 'air' | 'swim' | 'climb'), submerged }.
// Running is loud, walking soft, crouching silent; swimming at the surface laps a little; under
// water you make no sound he could hear.
export function movementNoise(p, T = TUNING.attendant, P = TUNING.player) {
  if (!p || p.submerged) return 0;
  const speed = p.speed || 0;
  if (p.state === 'swim') return speed > 0.3 ? T.noise.swim * clamp(speed / P.swimSpeed, 0, 1.3) : 0;
  if (p.state === 'air' || p.state === 'climb') return 0;      // jumps and landings are one-off sounds
  if (speed < 0.2) return 0;
  if (p.crouched) return T.noise.crouch;
  if (p.sprinting) return T.noise.run;
  return T.noise.walk * clamp(speed / P.walkSpeed, 0, 1);
}

// How far a one-off sound carries: 'jump', 'land' (strength = impact 0..1), 'splash' (strength 0..1).
export function eventNoise(kind, strength = 1, T = TUNING.attendant) {
  const base = T.noise[kind] || 0;
  return kind === 'jump' ? base : base * clamp(strength, 0, 1);
}

// How loud a sound is at his ear, 0 (not heard) .. 1 (right beside him). reach: metres the
// sound carries (see above); dist: metres between; walls: how many walls are between; L: level.
export function heard(reach, dist, walls, L, T = TUNING.attendant) {
  if (!L || !(reach > 0)) return 0;
  const range = reach * L.hearing * Math.pow(T.wallDamp, Math.max(0, walls || 0));
  return dist < range ? 1 - dist / range : 0;
}

// ---------------------------------------------------------------------------------- sight
// How far he can see you. light: how lit you are by the room (0 dark .. 1 daylight, see the
// actor); flashlight: yours is on (then you are easy to see, from far).
export function sightRange(light, flashlight, L, T = TUNING.attendant) {
  if (!L) return 0;
  const lit = flashlight ? 1 : clamp(light, 0, 1) * T.daylight;
  return (T.dark + (T.lit - T.dark) * lit) * L.sight;
}

// Is the player in his view? me: { x, y, z } (his feet), yaw (0 = north, -z), target: the
// player { x, y, z, light, flashlight, crouched, hidden, submerged } (crouched in the dark you are
// a smaller shape: seen from less far); clear(): true when no wall is between
// his eyes and you (only asked when everything else says yes: it is the costly part).
// Returns the distance when seen, or -1.
export function sees(me, yaw, target, L, clear, T = TUNING.attendant) {
  if (!L || !target || target.hidden || target.submerged) return -1;
  const dx = target.x - me.x, dz = target.z - me.z, dist = Math.hypot(dx, dz, (target.y || 0) - (me.y || 0));
  const range = sightRange(target.light, target.flashlight, L, T) * (target.crouched && !target.flashlight ? T.crouchSight : 1);
  const byLantern = dist <= T.lantern;
  if (!byLantern) {
    if (dist > range) return -1;
    // facing: his forward is (-sin yaw, -cos yaw)
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), flat = Math.hypot(dx, dz) || 1e-6;
    const cos = (dx * fx + dz * fz) / flat;
    if (cos < Math.cos(T.cone)) return -1;
  }
  if (clear && !clear()) return -1;
  return dist;
}

// ---------------------------------------------------------------------------------- the route
// A route is a little map of points he can walk between: { points: [{ id, pos: [x, y, z],
// wait (seconds he stands there on his round), links: [ids] }], loop: [ids in the order of his
// round] }. Consecutive points of the loop are linked by themselves; `links` adds other walkable
// connections (a short cut used when he follows you). Returns { nodes: Map, loop: [nodes] }.
export function makeNav(route) {
  const nodes = new Map();
  for (const p of route.points) {
    if (nodes.has(p.id)) throw new Error('route point twice: ' + p.id);
    nodes.set(p.id, { id: p.id, x: p.pos[0], y: p.pos[1], z: p.pos[2], wait: p.wait || 0, links: new Set() });
  }
  const link = (a, b) => {
    const A = nodes.get(a), B = nodes.get(b);
    if (!A || !B) throw new Error(`route link to an unknown point: ${a} - ${b}`);
    if (A !== B) { A.links.add(B); B.links.add(A); }
  };
  const loop = (route.loop || route.points.map((p) => p.id)).map((id) => { if (!nodes.has(id)) throw new Error('unknown loop point ' + id); return nodes.get(id); });
  for (let i = 0; i < loop.length; i++) link(loop[i].id, loop[(i + 1) % loop.length].id);
  for (const p of route.points) for (const l of p.links || []) link(p.id, l);
  return { nodes, loop };
}

const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// The shortest walk between two points of the route (A*): a list of nodes from `from` to `to`.
export function findPath(nav, from, to) {
  if (from === to) return [from];
  const open = new Set([from]), came = new Map(), g = new Map([[from, 0]]), f = new Map([[from, d3(from, to)]]);
  while (open.size) {
    let cur = null;
    for (const n of open) if (!cur || f.get(n) < f.get(cur)) cur = n;
    if (cur === to) {
      const path = [cur];
      while (came.has(path[0])) path.unshift(came.get(path[0]));
      return path;
    }
    open.delete(cur);
    for (const nb of cur.links) {
      const tg = g.get(cur) + d3(cur, nb);
      if (tg < (g.has(nb) ? g.get(nb) : Infinity)) { came.set(nb, cur); g.set(nb, tg); f.set(nb, tg + d3(nb, to)); open.add(nb); }
    }
  }
  return null;
}

// The route points nearest to p, nearest first (at most n).
export function nearestNodes(nav, p, n = 4) {
  return [...nav.nodes.values()].sort((a, b) => d3(a, p) - d3(b, p)).slice(0, n);
}

// ---------------------------------------------------------------------------------- the brain
export class AttendantBrain {
  // route: see makeNav. level: levelOf(...). start: the id of the route point he starts at.
  constructor({ route, level, start = null, seed = 1912, T = TUNING.attendant }) {
    this.T = T;
    this.nav = makeNav(route);
    this.L = level;
    this.rnd = rng(seed);
    const s = start ? this.nav.nodes.get(start) : this.nav.loop[0];
    if (!s) throw new Error('unknown start point ' + start);
    this.pos = { x: s.x, y: s.y, z: s.z };
    this.yaw = 0; this.speed = 0; this.moving = false;
    this.state = 'patrol'; this.stateT = 0;
    this.loopIndex = Math.max(0, this.nav.loop.indexOf(s));
    this.path = []; this.pathGoal = null; this.reaches = true; this.replanT = 0;
    this.waitT = 0;                 // standing still at a point (patrol wait, a search pause)
    this.memory = null;             // { x, y, z, t, kind: 'heard' | 'seen' | 'hide' }
    this.lastSeen = -Infinity;      // time he last saw you
    this.notice = 0;                // 0..1: how sure he is that he saw someone
    this.heardLevel = 0;            // the loudest sound of the current listen
    this.lostT = 0;                 // following without seeing you
    this.searchT = 0;               // time spent searching (the give-up timer)
    this.grace = 0;                 // after a catch he pays no attention for a while
    this.openLocker = null;         // the locker he saw you step into (hard: he opens it)
    this.wasHidden = false;
    this.time = 0; this.senseT = 0;
    this.noises = [];               // one-off sounds since the last listen: { reach, x, y, z }
    this.tension = 0;               // 0..1, eased (the drone follows it)
    this.lanternUp = 0;             // 0..1, how high he holds the lantern (the figure reads it)
    this.lookYaw = 0;               // where his head looks, relative to where he walks
    this.log = [];                  // the last state changes, for tests and the console
    this.events = [];
    this._yawGoal = 0;
  }

  setLevel(L) { this.L = L; }

  // Put him on a route point (a test, or after a catch: back on his round, far from you).
  place(id) {
    const n = this.nav.nodes.get(id); if (!n) throw new Error('unknown route point ' + id);
    this.pos.x = n.x; this.pos.y = n.y; this.pos.z = n.z;
    this.loopIndex = Math.max(0, this.nav.loop.indexOf(n));
    this.path = []; this.waitT = 0; this.speed = 0;
    return this;
  }

  // A one-off sound (a jump, a landing, a splash): it is listened to at the next sense tick.
  noise(reach, x, y, z) { if (reach > 0) this.noises.push({ reach, x, y, z }); }

  // After a catch, when the screen is dark: he is somewhere on his route again, walking back to
  // his round, and leaves you alone for a while.
  release(id) {
    if (id) this.place(id);
    this.memory = null; this.notice = 0; this.lostT = 0; this.searchT = 0; this.openLocker = null;
    this.grace = this.L ? this.L.grace : 0;
    this._set('return');
  }

  // One frame. senses: {
  //   player: { x, y, z, speed, sprinting, crouched, state, light, flashlight, hidden, hideSpot,
  //             submerged },
  //   clear(a, b)    nothing solid between two points (his eyes, your body)
  //   walls(a, b)    how many walls are between two points (for hearing)
  //   canWalk(a, b)  he can walk straight from a to b (floor, nothing in the way, no deep water)
  // }
  // Returns the events of this frame: { type: 'state', from, to } | { type: 'caught' } |
  // { type: 'gaveUp' } | { type: 'openLocker', spot } | { type: 'heard', level } | { type: 'arrive', id }.
  update(dt, senses) {
    const T = this.T, L = this.L; this.events = [];
    this.time += dt; this.stateT += dt;
    if (!L) { this.speed = 0; this.noises.length = 0; return this.events; }
    if (this.grace > 0) this.grace = Math.max(0, this.grace - dt);
    const pl = senses.player;
    // 1. perception, every senseEvery seconds (and on the first frame)
    this.senseT -= dt;
    if (this.senseT <= 0 && this.state !== 'escort') {
      const step = Math.max(dt, T.senseEvery - Math.min(0, this.senseT));
      this.senseT = T.senseEvery;
      this._sense(step, senses);
    }
    // 2. what he does about it
    this._think(dt, senses);
    // 3. walking
    this._walk(dt, senses);
    // 4. how it feels: the drone and the lantern
    const want = T.tension[this.state] || 0;
    this.tension += (want - this.tension) * (1 - Math.exp(-T.tensionRate * dt));
    const up = this.state === 'patrol' ? (this.waitT > 0 ? 0.6 : 0) : this.state === 'return' || this.state === 'escort' ? 0.2 : 1;
    this.lanternUp += (up - this.lanternUp) * (1 - Math.exp(-3 * dt));
    return this.events;
  }

  // ---- perception ----------------------------------------------------------------------------
  _sense(dt, senses) {
    const T = this.T, L = this.L, pl = senses.player;
    const noises = this.noises.splice(0);
    if (!pl) return;
    const newlyHidden = !!pl.hidden && !this.wasHidden;
    this.wasHidden = !!pl.hidden;
    if (this.grace > 0) return;
    const eye = { x: this.pos.x, y: this.pos.y + T.eye, z: this.pos.z };
    const body = { x: pl.x, y: pl.y + 1.0, z: pl.z };
    // You stepped into a locker just now: did he see you do it?
    if (newlyHidden && pl.hideSpot && this.time - this.lastSeen <= T.hideSeen) {
      this.memory = { x: pl.hideSpot.x, y: pl.hideSpot.y, z: pl.hideSpot.z, t: this.time, kind: 'hide' };
      this.notice = 1;
      if (L.opensLocker && d2(this.pos, pl.hideSpot) <= (L.openReach || 0)) this.openLocker = pl.hideSpot;
      this._set('investigate'); this._planTo(this.memory, senses);
      return;
    }
    // Sight
    const dist = sees(this.pos, this.yaw + this.lookYaw, { ...pl, y: pl.y }, L, () => (senses.clear ? senses.clear(eye, body) : true), T);
    if (dist >= 0) {
      const alert = this.state === 'investigate' || this.state === 'search' || this.state === 'follow' ? T.alert : 1;
      const close = dist <= T.lantern ? 3 : 1;
      this.notice = Math.min(1, this.notice + (dt / L.notice) * alert * close);
      this.lastSeen = this.time;
      this.memory = { x: pl.x, y: pl.y, z: pl.z, t: this.time, kind: 'seen' };
      if (this.notice >= 1) { if (this.state !== 'follow') this._set('follow'); this.lostT = 0; }
      else if (this.state === 'patrol' || this.state === 'return') { this.heardLevel = Math.max(this.heardLevel, 0.3); this._set('listen'); }
    } else this.notice = Math.max(0, this.notice - T.forget * dt);
    // Hearing: what you do right now, and the one-off sounds since the last listen
    const sounds = noises.slice();
    const reach = movementNoise(pl, T);
    if (reach > 0) sounds.push({ reach, x: pl.x, y: pl.y, z: pl.z });
    let best = 0, where = null;
    for (const s of sounds) {
      const dist2 = Math.hypot(s.x - this.pos.x, s.y - this.pos.y, s.z - this.pos.z);
      if (dist2 > s.reach * L.hearing) continue;                      // too far even with no walls
      const walls = senses.walls ? senses.walls(eye, { x: s.x, y: s.y + 0.5, z: s.z }) : 0;
      const h = heard(s.reach, dist2, walls, L, T);
      if (h > best) { best = h; where = s; }
    }
    if (best > 0 && this.state !== 'follow') {
      this.events.push({ type: 'heard', level: best });
      this.memory = { x: where.x, y: where.y, z: where.z, t: this.time, kind: 'heard' };
      if (this.state === 'patrol' || this.state === 'return') {
        this.heardLevel = best;
        this._set(best >= T.loud ? 'investigate' : 'listen');
        if (this.state === 'investigate') this._planTo(this.memory, senses);
      } else if (this.state === 'listen') {
        this.heardLevel = Math.max(this.heardLevel, best);
        if (this.heardLevel >= T.loud) { this._set('investigate'); this._planTo(this.memory, senses); }
      } else if (this.state === 'investigate' || this.state === 'search') {
        // a new sound while he is already looking: he goes to it, and his patience starts again
        this.searchT = 0;
        if (this.state === 'search') this._set('investigate');
        this._planTo(this.memory, senses);
      }
    }
  }

  // ---- decisions -----------------------------------------------------------------------------
  _think(dt, senses) {
    const T = this.T, L = this.L, pl = senses.player;
    switch (this.state) {
      case 'patrol': {
        if (this.waitT > 0) { this.waitT -= dt; this.speed = 0; break; }
        if (!this.path.length) {
          const n = this.nav.loop[this.loopIndex];
          if (d2(this.pos, n) <= T.arrive) {
            // reached the next point of the round: stand there a while if it says so
            this.events.push({ type: 'arrive', id: n.id });
            this.loopIndex = (this.loopIndex + 1) % this.nav.loop.length;
            if (n.wait > 0) { this.waitT = n.wait; this.speed = 0; break; }
          }
          this._planTo(this.nav.loop[this.loopIndex], senses);
        }
        this.speed = L.walk;
        break;
      }
      case 'listen': {
        this.speed = 0; this.path = [];
        if (this.memory) this._face(this.memory);
        if (this.stateT >= L.listen) {
          if (this.heardLevel >= T.shrug || this.notice > 0.3) { this._set('investigate'); this._planTo(this.memory, senses); }
          else this._set('return');
        }
        break;
      }
      case 'investigate': {
        this.speed = L.hurry;
        if (!this.memory) { this._set('return'); break; }
        if (!this.path.length) {
          // arrived (or got as near as he can): open the locker he saw you step into, or look round
          if (this.openLocker && pl && pl.hidden && d2(this.pos, this.openLocker) <= T.catchDistance + 0.9) {
            this.events.push({ type: 'openLocker', spot: this.openLocker });
            this.openLocker = null;
            this._catch();
            break;
          }
          this.openLocker = null;
          this._set('search');
        } else if (this.openLocker) this.speed = L.follow;
        break;
      }
      case 'search': {
        this.searchT += dt;
        if (this.searchT >= L.search) { this.events.push({ type: 'gaveUp' }); this._set('return'); break; }
        this.speed = L.walk;
        if (this.waitT > 0) {
          // standing still, the lantern up, looking left and right
          this.waitT -= dt; this.speed = 0; this.lookYaw = Math.sin(this.time * 0.9) * 0.9;
          if (this.waitT <= 0) this._nextSpot = true;
          break;
        }
        this.lookYaw *= 0.9;
        if (!this.path.length) {
          // arrived somewhere: look round a moment; after that, on to another place near where
          // he heard or saw you
          const pause = () => T.lookPause[0] + this.rnd() * (T.lookPause[1] - T.lookPause[0]);
          if (!this._nextSpot) { this.waitT = pause(); this.speed = 0; break; }
          this._nextSpot = false;
          const near = [...this.nav.nodes.values()].filter((n) => this.memory && d2(n, this.memory) <= T.wanderRadius && d2(n, this.pos) > 1);
          const pick = near.length ? near[Math.floor(this.rnd() * near.length)] : null;
          if (pick) this._planTo(pick, senses); else this.waitT = pause();
        }
        break;
      }
      case 'follow': {
        this.speed = L.follow;
        const seen = this.lastSeen >= this.time - this.T.senseEvery * 1.5;
        if (seen && pl) {
          this.lostT = 0;
          // re-plan now and then, or when you moved away from where he is heading
          this.replanT -= dt;
          if (this.replanT <= 0 || !this.pathGoal || d2(this.pathGoal, pl) > 1) { this._planTo({ x: pl.x, y: pl.y, z: pl.z }, senses); this.replanT = 0.6; }
          const dist = d2(this.pos, pl);
          if (!this.reaches && !this.path.length) this._face(pl);
          if (dist <= T.catchDistance && Math.abs(pl.y - this.pos.y) <= T.catchHeight && !pl.hidden && !pl.submerged) { this._catch(); break; }
        } else {
          this.lostT += dt;
          if (this.lostT >= L.loseSight) { this._set('investigate'); this._planTo(this.memory, senses); }
        }
        break;
      }
      case 'escort': this.speed = 0; this.path = []; break;
      case 'return': {
        this.speed = L.walk;
        if (!this.path.length) {
          // the nearest point of his round, then on with the round from there
          const n = this.nav.loop.reduce((a, b) => (d3(b, this.pos) < d3(a, this.pos) ? b : a));
          if (d2(this.pos, n) <= T.arrive) { this.loopIndex = this.nav.loop.indexOf(n); this._set('patrol'); break; }
          this._planTo(n, senses);
        }
        break;
      }
      default: break;
    }
  }

  _catch() { this.speed = 0; this.path = []; this._set('escort'); this.events.push({ type: 'caught' }); }

  _set(to) {
    if (this.state === to) return;
    const from = this.state;
    this.state = to; this.stateT = 0; this.waitT = 0; this._nextSpot = false; this.lookYaw = 0;
    if (to === 'listen' || to === 'search' || to === 'patrol' || to === 'return') this.path = [];
    if (to === 'search') this.searchT = 0;               // his patience starts when he starts looking
    if (to === 'patrol' || to === 'return') this.heardLevel = 0;
    this.events.push({ type: 'state', from, to });
    this.log.push({ t: +this.time.toFixed(2), from, to });
    if (this.log.length > 60) this.log.shift();
  }

  _face(p) { this._yawGoal = Math.atan2(-(p.x - this.pos.x), -(p.z - this.pos.z)); this._turnTo = true; }

  // Plans a walk to p: straight when it is near and nothing is in the way, otherwise along the
  // route points. If p itself cannot be reached (deep water, a gallery above), he goes to the
  // nearest point he can, and `reaches` says so.
  _planTo(p, senses) {
    if (!p) { this.path = []; return; }
    const T = this.T, canWalk = senses.canWalk || (() => true);
    const goal = { x: p.x, y: p.y, z: p.z };
    this.pathGoal = goal;
    const direct = d2(this.pos, goal);
    if (direct <= T.arrive) { this.path = []; this.reaches = true; return; }
    if (direct <= T.directMax && canWalk(this.pos, goal)) { this.path = [goal]; this.reaches = true; return; }
    const starts = nearestNodes(this.nav, this.pos, 4).filter((n) => canWalk(this.pos, n));
    const start = starts[0] || nearestNodes(this.nav, this.pos, 1)[0];
    const ends = nearestNodes(this.nav, goal, 4);
    const end = ends.find((n) => d2(n, goal) <= T.approachMax && canWalk(n, goal));
    // far from every route point, but in the open: straight there after all
    if (!end && canWalk(this.pos, goal)) { this.path = [goal]; this.reaches = true; return; }
    const last = end || ends[0];
    const nodes = findPath(this.nav, start, last) || [start];
    const pts = nodes.map((n) => ({ x: n.x, y: n.y, z: n.z, id: n.id }));
    // skip a first point that lies behind him on the way to the second one
    if (pts.length > 1 && d2(this.pos, pts[1]) < d2(pts[0], pts[1]) && canWalk(this.pos, pts[1])) pts.shift();
    if (end) pts.push(goal);
    this.reaches = !!end;
    this.path = pts;
  }

  _walk(dt, senses) {
    const T = this.T;
    this.moving = false;
    if (this.speed > 0 && this.path.length) {
      // (a few points may be passed in one frame; the guard ends the loop even when rounding
      // leaves a crumb of distance that never quite reaches zero)
      let budget = this.speed * dt, guard = 8;
      while (budget > 1e-6 && this.path.length && guard-- > 0) {
        const t = this.path[0], dx = t.x - this.pos.x, dz = t.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d <= Math.max(T.arrive * 0.5, 1e-4)) { this.path.shift(); continue; }
        this._yawGoal = Math.atan2(-dx, -dz); this._turnTo = true;
        const k = Math.min(1, budget / d);
        this.pos.x += dx * k; this.pos.z += dz * k; this.pos.y += (t.y - this.pos.y) * k;
        budget -= d * k; this.moving = true;
        if (k >= 1) this.path.shift();
      }
    }
    if (this._turnTo) {
      let a = this._yawGoal - this.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      this.yaw += a * (1 - Math.exp(-T.turnRate * dt));
    }
  }
}
