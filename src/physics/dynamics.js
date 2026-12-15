// dynamics.js: the game's side of the physics. The engine (rigid.js) knows bodies; this file
// knows the game: zones, the player, what is solid to walk into, and what happens when the
// engine cannot run on this page.
//
// CONTRACT (main.js and play.js rely on this):
//   new Dynamics(game)
//   await dynamics.init({ disable })   'rapier' or 'fallback'. Never throws. In fallback the game
//                                     keeps its own ball physics (src/play/bodies.js) and every
//                                     other thing is frozen where it stands (it still blocks you).
//   dynamics.mode                     'rapier' | 'fallback' (also window.__game.physics)
//   dynamics.on                       true when the engine runs
//   dynamics.addZone(zone)            the zone's walls and floors become solid for things
//   dynamics.addSolid(key, geometry)  one more fixed shape (a valve riser added by a play file)
//   dynamics.add(def, zoneName)       a thing (see rigid.js add() for def); returns it
//   dynamics.remove(thing)
//   dynamics.hold(thing, on) / dynamics.release(thing, vx, vy, vz, sx, sy, sz)   (carrying)
//   dynamics.pushByPlayer(player, dt) the player walks into things (see below)
//   dynamics.step(dt, hooks)          moves everything on; hooks: { onImpact, onSplash }
//   dynamics.settle(seconds)          at loading: lets things placed by hand come to rest, quietly
//   dynamics.proxy(thing)             a small collision mesh (MeshBVH) that follows the thing
//   dynamics.standingOn               the thing under the player's feet, or null
//
// The player is NOT a body in the engine: our own capsule (src/physics/capsule.js) moves the
// player, as before. Things meet the player in two ways:
//   - light things (lighter than TUNING.physics.solidMass: chairs, bottles, balls, planks) get a
//     shove when the player's body overlaps them, as in a real collision between a 70 kg person
//     and a 5 kg chair: the chair takes most of the speed and the player hardly slows. Shoved
//     high up, a chair tips over.
//   - heavy things (crates, tables) are solid: a small triangle mesh that follows each one is
//     added to the zone's colliders (zone.movers), so the capsule stops at them, climbs onto them
//     and stands on them like on a floor. Leaning into one pushes it, slowly, by how much heavier
//     it is than you; standing on one presses it down with your weight.
//   - a heavy thing that is falling over (turning fast, see TUNING.physics.tumbleSpin) is treated
//     like a light one until it lies still and you are clear of it: a floor that tips under you
//     would otherwise lift you up and carry you onto the fallen table.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { loadRapier, RigidWorld } from './rigid.js';
import { capsuleAt } from './capsule.js';
import { shove, lean } from './push.js';
import { TUNING } from '../tuning.js';

const _seg = new THREE.Line3(), _box = new THREE.Box3(), _triP = new THREE.Vector3(), _segP = new THREE.Vector3(), _com = new THREE.Vector3();
// The closest point between a segment and a collision mesh, found without making anything new:
// the search callbacks are made once and read the segment from these module variables.
const near = { seg: null, max: 0, d: Infinity, a: new THREE.Vector3(), b: new THREE.Vector3() };
const nearCast = {
  intersectsBounds: (box) => box.intersectsBox(_box),
  intersectsTriangle: (tri) => {
    const d = tri.closestPointToSegment(near.seg, _triP, _segP);
    if (d < near.d) { near.d = d; near.a.copy(_segP); near.b.copy(_triP); }
    return false;
  },
};
function closest(bvh, seg, max) {
  near.seg = seg; near.max = max; near.d = Infinity;
  _box.makeEmpty(); _box.expandByPoint(seg.start); _box.expandByPoint(seg.end); _box.expandByScalar(max);
  bvh.shapecast(nearCast);
  return near.d <= max;
}

export class Dynamics {
  constructor(game) {
    this.game = game;
    this.mode = 'none';
    this.error = null;
    this.rigid = null;
    this.standingOn = null;
    this._env = { water: null, hooks: null, eye: null };
    this._zone = null; this._near = new Set(); this._seen = false; this._frame = 0;
    this._solids = 0;
  }

  async init({ disable = false, load = null } = {}) {
    const { R, error } = await loadRapier({ disable, load });
    if (R) { this.rigid = new RigidWorld(R); this.mode = 'rapier'; }
    else {
      this.mode = 'fallback'; this.error = error;
      // Said once, quietly (not as a warning: the game still works, just with simpler physics).
      console.info(`Hollow Spring: physics engine not available here (${error}). Balls keep their simple physics; furniture stays where it stands.`);
    }
    return this.mode;
  }
  get on() { return this.mode === 'rapier'; }

  // ---- the room ------------------------------------------------------------------------------
  addZone(zone) {
    if (!this.on) return;
    this.addSolid(zone.name + ':room', zone.colGeo || zone.bvh.geometry);
    (zone.extraColliders || []).forEach((bvh, i) => this.addSolid(`${zone.name}:extra${i}`, bvh.geometry));
  }
  addSolid(key, geometry) {
    if (!this.on) return;
    const pos = geometry.attributes.position.array, idx = geometry.index ? geometry.index.array : null;
    this.rigid.addStatic(key || 'solid' + this._solids++, pos, idx);
  }

  // ---- things --------------------------------------------------------------------------------
  add(def, zone = null) {
    const t = this.rigid.add(def);
    t.zone = zone;
    t.solid = t.mass >= TUNING.physics.solidMass;
    t.size = Math.cbrt((3 * t.volume) / (4 * Math.PI));   // as big as a ball of its volume (for splashes)
    if (t.solid) this._mover(t, true);
    this._near.clear();       // (enable or disable it with its zone at the next step)
    return t;
  }
  remove(t) { this._mover(t, false); this.rigid.remove(t); if (this.standingOn === t) this.standingOn = null; }

  hold(t, on) {
    this.rigid.hold(t, on);
    if (t.solid) this._mover(t, !on);    // in the hands it is not something to walk into
  }
  release(t, vx, vy, vz, sx = 0, sy = 0, sz = 0) {
    this.rigid.release(t, vx, vy, vz, sx, sy, sz);
    t.tumbling = false;
    if (t.solid) this._mover(t, true);
  }

  // A small triangle mesh that follows the thing: what the player's capsule and the aiming rays
  // touch. Kept up to date lazily: only when asked for after the thing moved.
  proxy(t) {
    let p = t.proxy;
    if (!p) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(t.tris.length), 3));
      this._place(t, g.attributes.position.array);
      p = t.proxy = { geo: g, bvh: new MeshBVH(g), v: t.version };
      p.bvh.thing = t;
    } else if (p.v !== t.version) {
      this._place(t, p.geo.attributes.position.array);
      p.bvh.refit(); p.v = t.version;
    }
    return p.bvh;
  }
  _place(t, out) {
    const L = t.tris, q = t.curQ, c = t.cur;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    for (let i = 0; i < L.length; i += 3) {
      const px = L[i], py = L[i + 1], pz = L[i + 2];
      const ax = 2 * (qy * pz - qz * py), ay = 2 * (qz * px - qx * pz), az = 2 * (qx * py - qy * px);
      out[i] = px + qw * ax + qy * az - qz * ay + c.x;
      out[i + 1] = py + qw * ay + qz * ax - qx * az + c.y;
      out[i + 2] = pz + qw * az + qx * ay - qy * ax + c.z;
    }
  }
  // Solid things join their zone's colliders (zone.movers, read by world.refreshColliders()).
  _mover(t, on) {
    const w = this.game.world, z = w && w.zones ? w.zones.get(t.zone) : null;
    if (!z) return;
    const list = z.movers || (z.movers = []), bvh = this.proxy(t), i = list.indexOf(bvh);
    if (on && i < 0) list.push(bvh); else if (!on && i >= 0) list.splice(i, 1); else return;
    if (w.refreshColliders) w.refreshColliders();
  }

  // ---- each frame ----------------------------------------------------------------------------
  step(dt, hooks = null) {
    if (!this.on) return 0;
    const g = this.game, env = this._env;
    this._zones();
    env.water = g.water || null; env.hooks = hooks; env.eye = g.camera ? g.camera.position : null; env.air = g.air || null;
    const n = this.rigid.step(dt, env);
    this._after(dt);
    // the solid things' stand-ins go where the things went (the player walks against them next)
    const list = this.rigid.things, spin = TUNING.physics.tumbleSpin;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t.solid || t.held) continue;
      const s2 = t.spin.lengthSq();
      if (!t.tumbling && s2 > spin * spin) { t.tumbling = true; this._mover(t, false); }
      else if (t.tumbling && s2 < 0.09 * spin * spin && !this._touchesPlayer(t)) { t.tumbling = false; this._mover(t, true); }
      if (t.proxy && t.proxy.v !== t.version) this.proxy(t);
    }
    return n;
  }
  // What follows from motion, for the things moving now (a resting thing costs one test): rings
  // on the water behind a float that is pushed along or bobs hard, and the sounds of paper (a
  // slide over the floor, a flutter as it falls).
  _after(dt) {
    const g = this.game, w = g.water, a = g.audio, T = TUNING.physics, list = this.rigid.things;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.asleep || t.held || !t.enabled) continue;
      const v = t.vel, sp = Math.hypot(v.x, v.z);
      if (t.inWater > 0 && w && w.ripple) {
        const s = Math.max(sp, Math.abs(v.y) * 0.7);
        if (s > T.wakeSpeed) {
          t.wakeD = (t.wakeD || 0) + s * dt;
          if (t.wakeD > T.wakeStride) {
            t.wakeD = 0;
            // a little behind it; bigger things make bigger rings (t.size: as big as a ball of its volume)
            w.ripple(t.cur.x - v.x * 0.08, t.cur.z - v.z * 0.08, 0.1 + t.size * 1.6, -0.0022 * Math.min(s, 2) * Math.min(1.5, 0.3 + t.size * 5));
          }
        }
      }
      if (!t.aero || t.inWater || !a) continue;
      t.sndCool = (t.sndCool || 0) - dt;
      if (t.sndCool > 0) continue;
      const q = t.curQ, ny = Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)), spin = t.spin.length();
      if (ny > 0.9 && Math.abs(v.y) < 0.15 && sp > 0.35 && spin < 2.5) {
        a.play('paperSlide', { pos: t.pos, volume: Math.min(1, sp / 2.5) }); t.sndCool = 0.35;
      } else if (spin > 6 && v.y < -0.3) {
        a.play('paperFlutter', { pos: t.pos, volume: Math.min(1, spin / 15) }); t.sndCool = 0.6;
      }
    }
  }

  // Is the player's body (where pushByPlayer last saw it) inside or against this thing?
  _touchesPlayer(t) {
    if (!this._seen) return false;
    return closest(this.proxy(t), _seg, TUNING.player.radius + 0.02);
  }

  // At loading: let everything settle for a moment (see rigid.js settle()).
  settle(seconds = 1.5) {
    if (!this.on) return;
    this._zones();
    this.rigid.settle(seconds, { water: this.game.water || null });
    for (const t of this.rigid.things) if (t.solid && t.proxy && !t.held) this.proxy(t);
  }

  // Things of zones far away are switched off (they neither move nor cost anything).
  _zones() {
    const w = this.game.world, cur = w && w.current;
    if (!cur || cur === this._zone && this._near.size) return;
    this._zone = cur; this._near.clear(); this._near.add(cur.name);
    for (const n of cur.neighbors || []) this._near.add(n);
    for (const t of this.rigid.things) this.rigid.setEnabled(t, !t.zone || this._near.has(t.zone));
  }

  // The player's body meets the things (see the top of this file). player: { position (feet),
  // velocity, motor: { body: { height }, grounded, wishVel } }.
  pushByPlayer(player, dt) {
    if (!this.on || !player) return;
    const T = TUNING.physics, P = TUNING.player, m = player.motor || player;
    const feet = player.position, vp = player.velocity, r = P.radius;
    const h = m.body && m.body.height ? m.body.height : P.height;
    const wish = m.wishVel || vp, mp = T.playerMass, grounded = m.grounded !== false;
    capsuleAt(feet, r, h, _seg);
    this._seen = true; this._frame++;
    this.standingOn = null;
    const list = this.rigid.things;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.held || !t.enabled) continue;
      // anywhere near? (a cheap test before the exact one)
      const dx = t.cur.x - feet.x, dz = t.cur.z - feet.z, reach = r + t.radius + 0.06;
      if (dx * dx + dz * dz > reach * reach || t.cur.y + t.radius < feet.y - 0.06 || t.cur.y - t.radius > feet.y + h + 0.06) continue;
      if (!closest(this.proxy(t), _seg, r + 0.05)) continue;
      const d = near.d, b = near.b;
      // which way: from the player's spine to the thing, flattened (people push sideways)
      let nx = b.x - near.a.x, ny = b.y - near.a.y, nz = b.z - near.a.z;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-6) { nx /= len; ny /= len; nz /= len; } else { nx = dx; ny = 0; nz = dz; }
      let hl = Math.hypot(nx, nz);
      let hx = nx, hz = nz;
      if (hl < 0.2) { hx = dx; hz = dz; hl = Math.hypot(hx, hz); }
      if (hl < 1e-6) continue;
      hx /= hl; hz /= hl;
      if (!t.solid || t.tumbling) {
        if (d >= r) continue;
        const was = t.touched; t.touched = this._frame;
        // a collision between you and it, a little springy: it takes the speed you bring
        const vn = (vp.x - t.vel.x) * hx + (vp.z - t.vel.z) * hz;
        if (vn > 0) {
          const bounce = t.ball ? TUNING.bodies.kickPush - 1 : T.pushBounce;
          // The first touch is a knock and passes all of it. Touching again the next frame means
          // you are pushing it (into a table, say): then only as hard as legs and arms can push,
          // or a chair would ram whatever is behind it at full walking speed (see push.js).
          const J = shove(vn, t.mass, mp, bounce, was === this._frame - 1, T.pushForce * dt, t.def.shove ?? 1);
          // a ball you run into also hops a little (a light one more); a page lifts off the floor
          // at the edge your foot catches, as paper does
          const lift = t.ball ? Math.min(2.5, vn * TUNING.bodies.kickLift) * (t.density < 0.3 ? 1 : 0.3) * t.mass : 0;
          if (t.ball) this.rigid.impulse(t, hx * J, lift, hz * J);
          else this.rigid.impulseAt(t, hx * J, t.def.aero ? J * 0.35 : 0, hz * J, b.x, b.y, b.z);
          t.asleep = false;
          vp.x -= (hx * J) / mp; vp.z -= (hz * J) / mp;     // ...and you lose a little of yours
        }
        // pinned against a wall it cannot get away: then it holds you back like a wall would
        const depth = r - d;
        if (depth > T.softDepth) { feet.x -= hx * (depth - T.softDepth); feet.z -= hz * (depth - T.softDepth); }
        continue;
      }
      if (d > r + 0.04) continue;
      if (ny < -0.6) {
        // it is under your feet: you stand on it, and your weight presses on it
        if (grounded) this.standingOn = t;
        if (grounded && !t.asleep) this.rigid.impulseAt(t, 0, -mp * T.gravity * dt, 0, b.x, b.y, b.z);
        continue;
      }
      // leaning into it: shove it along, slower the heavier it is, and harder the longer you lean
      // (a bump barely moves a crate; see push.js)
      const wn = wish.x * hx + wish.z * hz;
      if (wn <= 0.05) { t.leanT = 0; continue; }
      t.leanT = t.leanF === this._frame - 1 ? (t.leanT || 0) + dt : 0; t.leanF = this._frame;
      const J = lean(wn, t.vel.x * hx + t.vel.z * hz, t.mass, mp, t.leanT, T, dt);
      if (J <= 0) continue;
      // Where the push goes in: a body leaning on a heavy thing presses along its whole side
      // (thighs, hips, hands), so the push goes through the thing's middle height (its centre
      // of mass) and slides it, the way you shove a crate or a table across a floor. Pushed only
      // at the top edge, a table would tip over toward you and you would climb onto it. Never
      // above the hips either.
      t.rb.worldCom(_com);
      const py = Math.min(b.y, _com.y, feet.y + 1.0);
      this.rigid.impulseAt(t, hx * J, 0, hz * J, b.x, py, b.z);
    }
  }

  // How many things move right now (tests; the budget keeps it at most TUNING.physics.maxAwake).
  awake() { return this.on ? this.rigid.countAwake() : 0; }
}
