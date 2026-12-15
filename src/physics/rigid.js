// rigid.js: real rigid-body physics, with the Rapier engine doing the hard part.
//
// A "rigid body" is a thing that keeps its shape: a chair, a crate, a bottle, a ball. Each one has
// a mass, a speed and a spin. Every step the engine lets gravity pull on them, finds where they
// touch the room or each other, and pushes them apart just enough, with friction and a bounce.
// Stacks, tipping over, rolling and sliding all come out of that, without special rules.
//
// What this file adds to the engine:
//   - fixed steps: the engine always moves the world by the same small time (TUNING.physics.step),
//     however fast or slow the screen is drawn. The picture shows a blend of the last two steps,
//     so a 144 Hz screen still sees smooth motion and the physics gives the same answer on every
//     computer (tests rely on that);
//   - floating: things in water are lifted by the water they push aside, slowed by it, and
//     carried by its current and a faint draft; ripples rock them;
//   - holding: a thing in the player's hands is steered toward the hands by setting its speed,
//     so it still bumps into walls and other things instead of passing through them;
//   - air: light flat things (paper) are pushed by the air depending on how they face it, so a
//     page flutters down and a gust slides it along the floor (see aero.js);
//   - a budget of things that may move at once (the farthest are put to rest);
//   - sounds and splashes: a sudden change of speed is a knock, entering water is a splash.
//
// Rapier arrives as WebAssembly (compiled code that runs next to JavaScript). If a page forbids
// that, loadRapier() says so instead of throwing, and the game falls back to its own simpler
// ball physics (see dynamics.js).
import * as THREE from 'three';
import { TUNING } from '../tuning.js';
import { partsOf, kindOf, partVolume, proxyTriangles, boundingRadius, floatPoints, FLOAT_STRIDE } from './shapes.js';
import { plateForce, pressureOffset, floorLift } from './aero.js';

// Loads and starts the engine. Never throws: { R: the engine or null, error: why not }.
// `load` replaces the import (tests use it to make loading fail on purpose).
export async function loadRapier({ disable = false, load = null } = {}) {
  if (disable) return { R: null, error: 'switched off (physics=0 in the address)' };
  try {
    const mod = load ? await load() : await import('@dimforge/rapier3d-compat');
    const R = mod && (mod.default || mod);
    await R.init();
    // A tiny world, stepped once: proof that the compiled engine really runs on this page.
    const w = new R.World({ x: 0, y: -1, z: 0 }); w.step(); w.free();
    return { R, error: null };
  } catch (e) {
    return { R: null, error: String((e && e.message) || e) };
  }
}

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _com = new THREE.Vector3(), _q = new THREE.Quaternion(), _sp = new THREE.Vector3();
const _air = [0, 0, 0], _f = [0, 0, 0], _o = [0, 0, 0];
const NO_HOOKS = {};

// One thing in the physics world. The game reads `pos` and `quat` (where to draw it, blended
// between steps), `vel`, `held`, `asleep`, `inWater`; everything else is for this file.
export class Thing {
  constructor(world, rb, def, info) {
    this.rigid = true;
    this.world = world; this.rb = rb; this.def = def;
    this.id = def.id || null;
    this.mass = info.mass; this.volume = info.volume;
    this.density = info.mass / Math.max(1e-6, info.volume) / world.T.waterDensity;   // compared with water: < 1 floats
    this.tris = info.tris; this.radius = def.boundRadius ?? boundingRadius(info.tris);
    this.float = info.float;
    this.ball = info.ball;              // a single sphere (rolls; kicked like a ball)
    this.sound = def.sound || null;
    this.upright = !!def.upright;
    this.gravityScale = info.gravityScale;
    this.angDamp = info.angDamp; this._damp = info.angDamp;
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion();      // drawn here
    this.cur = new THREE.Vector3(); this.curQ = new THREE.Quaternion();      // after the last step
    this.prev = new THREE.Vector3(); this.prevQ = new THREE.Quaternion();    // after the step before
    this.vel = new THREE.Vector3(); this.spin = new THREE.Vector3();
    this.v0 = new THREE.Vector3();      // speed just before a step (for knocks)
    rb.translation(this.cur); rb.rotation(this.curQ);
    this.prev.copy(this.cur); this.prevQ.copy(this.curQ); this.pos.copy(this.cur); this.quat.copy(this.curQ);
    this.home = def.home || this.cur.toArray();
    this.held = false; this.asleep = false; this.parked = false; this.enabled = true;
    this.inWater = 0; this.wet = false; this.dryAt = -1e9;
    this.impactCool = 0;
    this.version = 0;                   // goes up every step it moved (proxies follow it)
    this.target = new THREE.Vector3(); this.targetQ = new THREE.Quaternion(); this.hasTargetQ = false;
    this.holdRate = world.T.holdRate;
    this.phase = info.phase;            // where it is in the slow wander of the draft
    this.aero = def.aero || null;       // a flat light thing the air pushes (see aero.js)
  }
  wake() { this.rb.wakeUp(); this.asleep = false; this.parked = false; }
}

export class RigidWorld {
  constructor(R, T = TUNING.physics) {
    this.R = R; this.T = T;
    this.world = new R.World({ x: 0, y: -T.gravity, z: 0 });
    this.world.timestep = T.step;
    this.things = [];
    this.statics = new Map();         // key -> collider (the rooms' walls and floors)
    this.acc = 0; this.alpha = 0; this.time = 0; this.steps = 0;
    this._budgetT = 0;
    this._wq = { id: null, surfaceY: 0, floorY: 0, depth: 0, warm: false, current: [0, 0] };   // filled by water.queryInto
    // Rapier's friendly calls (applyImpulse, setLinvel...) build a small vector in the engine's
    // memory on every call and free it again. Dozens of things, sixty steps a second: thousands
    // of throwaway objects a second for the browser to clean up, which shows as stutter. These
    // two vectors are reused instead, through the lower-level calls the friendly ones make. If a
    // later engine version renamed those, `raw` stays false and the friendly calls are used.
    try { this._rv = R.VectorOps.intoRaw({ x: 0, y: 0, z: 0 }); this._rp = R.VectorOps.intoRaw({ x: 0, y: 0, z: 0 }); } catch (e) { this._rv = null; }
    this.raw = false;
    this._ground = null;
    this._seed = 1;
  }

  // ---- the room ------------------------------------------------------------------------------
  // A zone's walls and floors as one fixed triangle mesh. positions: x, y, z per corner (three
  // per triangle unless `index` lists the corners).
  addStatic(key, positions, index = null) {
    this.removeStatic(key);
    const R = this.R;
    let idx = index;
    if (!idx) { idx = new Uint32Array(positions.length / 3); for (let i = 0; i < idx.length; i++) idx[i] = i; }
    else if (!(idx instanceof Uint32Array)) idx = Uint32Array.from(idx);
    // Our collision triangles are not all wound the same way, so they must count from both
    // sides. Fixing "internal edges" stops a rolling bottle from catching on the seam between
    // two floor triangles that lie flat side by side.
    const F = R.TriMeshFlags || {};
    const flags = F.FIX_INTERNAL_EDGES_TWO_SIDED ?? 0;
    const desc = R.ColliderDesc.trimesh(positions instanceof Float32Array ? positions : Float32Array.from(positions), idx, flags)
      .setFriction(this.T.roomFriction).setRestitution(0);
    const c = this.world.createCollider(desc);
    this.statics.set(key, c);
    return c;
  }
  removeStatic(key) { const c = this.statics.get(key); if (c) { this.world.removeCollider(c, false); this.statics.delete(key); } }

  // ---- things --------------------------------------------------------------------------------
  // def: { parts or shape (see shapes.js), pos: [x, y, z], rot: [x, y, z, w], mass (kg) or
  //   density (kg per cubic metre), volume (water pushed aside when fully under; default: the
  //   parts' own), friction, restitution, gravity (m/s², default TUNING.physics.gravity),
  //   linearDamping (air), angularDamping, upright (never turns), ccd, sound, id,
  //   aero: { area (m²), chord (m), cn, ct, lift, spinDrag } for a flat light thing (paper) the
  //   air pushes depending on how it faces it (see aero.js); shove: its share of a walk-into }
  add(def) {
    const R = this.R, T = this.T, parts = partsOf(def);
    const pos = def.pos || [0, 0, 0], rot = def.rot || [0, 0, 0, 1];
    const gravityScale = (def.gravity ?? T.gravity) / T.gravity;
    const angDamp = def.angularDamping ?? T.spinDrag;
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(pos[0], pos[1], pos[2]).setRotation({ x: rot[0], y: rot[1], z: rot[2], w: rot[3] })
      .setLinearDamping(def.linearDamping ?? T.airDrag).setAngularDamping(angDamp)
      .setGravityScale(gravityScale)
      // Continuous collision: between two steps a fast throw sweeps its whole path, so it hits a
      // thin wall instead of appearing on the far side of it. Cheap unless the thing is fast.
      .setCcdEnabled(def.ccd ?? true);
    // A sheet of paper is thinner than the distance it falls in one step: the hard sweep above
    // misses the floor now and then (a page at its steady sinking speed went straight through).
    // "Soft" prediction finds the floor a few centimetres ahead instead and slows the page onto it.
    if (def.aero && desc.setSoftCcdPrediction) desc.setSoftCcdPrediction(0.05);
    if (def.upright) desc.lockRotations();
    const rb = this.world.createRigidBody(desc);
    // Mass: parts with their own mass keep it; the rest is shared by volume (uniform material).
    const vols = parts.map((p) => (kindOf(p) === 'hull' ? null : partVolume(p)));
    const colliders = parts.map((p) => this._collider(p, def));
    for (let i = 0; i < parts.length; i++) if (vols[i] === null) vols[i] = this._volumeOf(colliders[i], parts[i]);
    const shapeVol = vols.reduce((s, v) => s + v, 0);
    const mass = def.mass ?? (def.density ?? 500) * shapeVol;
    const fixed = parts.reduce((s, p) => s + (p.mass || 0), 0), freeVol = parts.reduce((s, p, i) => s + (p.mass ? 0 : vols[i]), 0);
    colliders.forEach((cd, i) => {
      const m = parts[i].mass ?? (freeVol > 0 ? Math.max(0, mass - fixed) * (vols[i] / freeVol) : 0);
      cd.setMass(Math.max(1e-4, m));
      this.world.createCollider(cd, rb);
    });
    const volume = def.volume ?? shapeVol;
    // Float points carry the water each part pushes aside; scaled so they add up to `volume`.
    const fp = floatPoints(parts, T.floatCell, vols), k = volume / Math.max(1e-9, shapeVol);
    for (let i = 3; i < fp.length; i += FLOAT_STRIDE) fp[i] *= k;
    const tris = proxyTriangles(parts);
    const ball = parts.length === 1 && kindOf(parts[0]) === 'sphere' && !parts[0].at;
    const info = { mass: rb.mass(), volume, tris, float: fp, gravityScale, angDamp, ball, phase: (this._seed++ * 2.399) % (Math.PI * 2) };
    const t = new Thing(this, rb, def, info);
    this.things.push(t);
    return t;
  }

  _collider(p, def) {
    const R = this.R; let cd;
    switch (kindOf(p)) {
      case 'box': cd = R.ColliderDesc.cuboid(p.box[0], p.box[1], p.box[2]); break;
      case 'sphere': cd = R.ColliderDesc.ball(p.sphere); break;
      case 'capsule': cd = R.ColliderDesc.capsule(p.capsule[0], p.capsule[1]); break;
      case 'cylinder': cd = R.ColliderDesc.cylinder(p.cylinder[0], p.cylinder[1]); break;
      default: cd = R.ColliderDesc.convexHull(p.hull instanceof Float32Array ? p.hull : Float32Array.from(p.hull));
        if (!cd) throw new Error('a hull needs at least four points that are not all flat');
    }
    if (p.at) cd.setTranslation(p.at[0], p.at[1], p.at[2]);
    if (p.rot) cd.setRotation({ x: p.rot[0], y: p.rot[1], z: p.rot[2], w: p.rot[3] });
    cd.setFriction(p.friction ?? def.friction ?? this.T.friction).setRestitution(p.restitution ?? def.restitution ?? this.T.restitution);
    // A ball's bounce is its own: the floor's "no bounce" must not halve it.
    if (def.restitution !== undefined && this.R.CoefficientCombineRule) cd.setRestitutionCombineRule(this.R.CoefficientCombineRule.Max);
    return cd;
  }
  // A hull's volume, from the engine (measured once, with a throwaway collider).
  _volumeOf(desc, p) {
    try { const c = this.world.createCollider(desc); const v = c.volume(); this.world.removeCollider(c, false); return v; }
    catch (e) { return partVolume(p); }
  }

  remove(t) {
    const i = this.things.indexOf(t); if (i < 0) return;
    this.things.splice(i, 1);
    this.world.removeRigidBody(t.rb);
  }

  // A door on hinges, or a lid: the thing turns about `axis` through the world point `anchor`.
  // min/max: how far it may turn (radians from where it is now); friction: how stiffly it turns.
  hinge(t, anchor, axis, { min = null, max = null, friction = 0 } = {}) {
    const R = this.R;
    if (!this._ground) this._ground = this.world.createRigidBody(R.RigidBodyDesc.fixed());
    // the anchor as the thing sees it (in its own frame)
    _p.set(anchor[0], anchor[1], anchor[2]).sub(t.cur).applyQuaternion(_q.copy(t.curQ).invert());
    _d.set(axis[0], axis[1], axis[2]).normalize();
    const ax = { x: _d.x, y: _d.y, z: _d.z };
    // (the axis is given in both frames: the thing must be unturned, or turned about this axis)
    const params = R.JointData.revolute({ x: anchor[0], y: anchor[1], z: anchor[2] }, { x: _p.x, y: _p.y, z: _p.z }, ax);
    const j = this.world.createImpulseJoint(params, this._ground, t.rb, true);
    if (min !== null && max !== null && j.setLimits) j.setLimits(min, max);
    if (friction > 0 && j.configureMotorVelocity) j.configureMotorVelocity(0, friction);
    t.hinged = true;
    return j;
  }

  // ---- pushing things around (no new objects: see _rv above) -----------------------------------
  setVelocity(t, x, y, z) { const rb = t.rb, rs = rb.rawSet; if (this._rv && rs && rs.rbSetLinvel) { const v = this._rv; v.x = x; v.y = y; v.z = z; rs.rbSetLinvel(rb.handle, v, true); this.raw = true; } else rb.setLinvel({ x, y, z }, true); }
  setSpin(t, x, y, z) { const rb = t.rb, rs = rb.rawSet; if (this._rv && rs && rs.rbSetAngvel) { const v = this._rv; v.x = x; v.y = y; v.z = z; rs.rbSetAngvel(rb.handle, v, true); } else rb.setAngvel({ x, y, z }, true); }
  impulse(t, x, y, z, wake = true) { const rb = t.rb, rs = rb.rawSet; if (this._rv && rs && rs.rbApplyImpulse) { const v = this._rv; v.x = x; v.y = y; v.z = z; rs.rbApplyImpulse(rb.handle, v, wake); this.raw = true; } else rb.applyImpulse({ x, y, z }, wake); }
  torque(t, x, y, z, wake = true) { const rb = t.rb, rs = rb.rawSet; if (this._rv && rs && rs.rbApplyTorqueImpulse) { const v = this._rv; v.x = x; v.y = y; v.z = z; rs.rbApplyTorqueImpulse(rb.handle, v, wake); } else rb.applyTorqueImpulse({ x, y, z }, wake); }
  // An impulse at a point: a push off-centre also turns the thing (a chair hit at the back tips).
  impulseAt(t, x, y, z, px, py, pz) {
    const rb = t.rb, rs = rb.rawSet;
    if (this._rv && rs && rs.rbApplyImpulseAtPoint) { const v = this._rv, p = this._rp; v.x = x; v.y = y; v.z = z; p.x = px; p.y = py; p.z = pz; rs.rbApplyImpulseAtPoint(rb.handle, v, p, true); }
    else rb.applyImpulseAtPoint({ x, y, z }, { x: px, y: py, z: pz }, true);
    t.asleep = false; t.parked = false;
  }
  // Put a thing somewhere at once (loading a save, a lost thing put back), still and awake.
  place(t, pos, rot = null) {
    const rb = t.rb;
    rb.setTranslation({ x: pos[0], y: pos[1], z: pos[2] }, true);
    if (rot) rb.setRotation({ x: rot[0], y: rot[1], z: rot[2], w: rot[3] }, true);
    this.setVelocity(t, 0, 0, 0); this.setSpin(t, 0, 0, 0);
    rb.translation(t.cur); rb.rotation(t.curQ);
    t.prev.copy(t.cur); t.prevQ.copy(t.curQ); t.pos.copy(t.cur); t.quat.copy(t.curQ);
    t.vel.set(0, 0, 0); t.spin.set(0, 0, 0); t.version++;
  }
  // Switch a thing off (its zone is far away) or on again. Off, it neither moves nor is touched.
  setEnabled(t, on) { if (t.enabled === on) return; t.enabled = on; t.rb.setEnabled(on); }

  // ---- holding ---------------------------------------------------------------------------------
  // In the hands a thing does not fall; each step its speed is set to close part of the gap to
  // the hands (see setHoldTarget). Being a real body, it still stops at walls.
  hold(t, on) {
    t.held = on; t.hasTargetQ = false;
    t.rb.setGravityScale(on ? 0 : t.gravityScale, true);
    if (on) { t.wake(); t.target.copy(t.cur); t.holdRate = this.T.holdRate / (1 + t.mass * this.T.carryHeavy); t.rb.linvel(t.vel); }
  }
  // Where the hands are; quat (optional): how the thing should be turned (else it turns slowly).
  setHoldTarget(t, pos, quat = null) {
    t.target.copy(pos);
    if (quat) { t.targetQ.copy(quat); t.hasTargetQ = true; } else t.hasTargetQ = false;
  }
  // Let go with this speed (and spin).
  release(t, vx, vy, vz, sx = 0, sy = 0, sz = 0) {
    this.hold(t, false);
    this.setVelocity(t, vx, vy, vz); this.setSpin(t, sx, sy, sz);
    t.vel.set(vx, vy, vz); t.v0.copy(t.vel);
    t.wake();
  }

  // ---- time ----------------------------------------------------------------------------------
  // Moves the world on by dt seconds, in fixed steps. env: { water (see water.js: query or
  // queryInto, and wavesAt), hooks: { onImpact(thing, speed), onSplash(thing, x, y, z, strength) },
  // eye: Vector3 (for the budget: far things rest first), air: { velocityAt(x, y, z, out) } (see
  // src/engine/air.js; without it the air is still) }. Returns the number of steps taken.
  step(dt, env = NO_HOOKS) {
    const T = this.T;
    env = env || NO_HOOKS;
    this.acc += dt;
    // A long stall (a hidden tab, a slow load) is not caught up step by step: the world just
    // goes on from where it was.
    if (this.acc > T.step * T.maxSteps) this.acc = T.step * T.maxSteps;
    let n = 0;
    while (this.acc >= T.step - 1e-9) { this.acc -= T.step; this._fixed(T.step, env); n++; }
    this.alpha = Math.min(1, Math.max(0, this.acc / T.step));
    const a = this.alpha;
    for (let i = 0; i < this.things.length; i++) {
      const t = this.things[i];
      if (t.asleep) {
        // at rest it is drawn exactly where it stopped (once; after that nothing changes)
        if (!t._blended) { t.pos.copy(t.cur); t.quat.copy(t.curQ); t._blended = true; }
        continue;
      }
      t.pos.lerpVectors(t.prev, t.cur, a); t.quat.slerpQuaternions(t.prevQ, t.curQ, a);
      t._blended = false;
    }
    this._budgetT -= dt;
    if (this._budgetT <= 0) { this._budgetT = 0.25; this._budget(env); }
    return n;
  }

  // Lets the world run for a while at once, quietly (no knocks, no splashes): at loading, so
  // things placed by hand settle on their legs and floats find their depth before anyone looks.
  settle(seconds, env = NO_HOOKS) {
    const quiet = { water: env.water || null, hooks: NO_HOOKS, eye: null };
    const n = Math.round(seconds / this.T.step);
    for (let i = 0; i < n; i++) this._fixed(this.T.step, quiet);
    for (const t of this.things) {
      t.prev.copy(t.cur); t.prevQ.copy(t.curQ); t.pos.copy(t.cur); t.quat.copy(t.curQ);
      t._blended = t.asleep; t.impactCool = 0;
      if (t.inWater > 0) t.dryAt = -1e9;   // (already floating: no splash for being in the water)
    }
  }

  _fixed(h, env) {
    const T = this.T, water = env.water || null, hooks = env.hooks || NO_HOOKS;
    const list = this.things;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t.enabled) continue;
      t.asleep = t.rb.isSleeping();
      if (t.held) this._drive(t, h);
      else if (!t.asleep && water) this._float(t, h, water, hooks);
      if (t.aero && !t.held && !t.asleep && !t.inWater) this._aero(t, h, env.air);
      if (!t.asleep) t.rb.linvel(t.v0);
    }
    this.world.step();
    this.time += h; this.steps++;
    const g = T.gravity * h;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t.enabled) continue;
      if (t.impactCool > 0) t.impactCool -= h;
      const sleeping = t.rb.isSleeping();
      if (t.asleep && sleeping) continue;         // asleep before and after: nothing moved
      t.prev.copy(t.cur); t.prevQ.copy(t.curQ);
      t.rb.translation(t.cur); t.rb.rotation(t.curQ);
      t.rb.linvel(t.vel); t.rb.angvel(t.spin);
      t.version++; t._blended = false;
      t.asleep = sleeping;
      if (sleeping) { t.vel.set(0, 0, 0); t.spin.set(0, 0, 0); continue; }
      // A knock: the speed changed more than gravity (and the water) could change it in one step.
      const dx = t.vel.x - t.v0.x, dy = t.vel.y - (t.v0.y - g * (t.held ? 0 : t.gravityScale)), dz = t.vel.z - t.v0.z;
      const knock = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (knock > T.impactSpeed && t.impactCool <= 0 && hooks.onImpact) { t.impactCool = T.impactGap; hooks.onImpact(t, knock); }
      // fell out of the world (through a gap): put it back where it started
      if (t.cur.y < T.lostBelow) this.place(t, t.home);
    }
  }

  // Steer a held thing toward the hands: the speed it should have closes part of the gap each
  // step, and the arms push it toward that speed, but only as hard as arms can (TUNING.physics.
  // holdForce). A bottle follows the hands at once; a crate lags a little, and pressed against
  // another crate it rests on it instead of shoving it across the floor.
  _drive(t, h) {
    const T = this.T;
    let vx = (t.target.x - t.cur.x) * t.holdRate, vy = (t.target.y - t.cur.y) * t.holdRate, vz = (t.target.z - t.cur.z) * t.holdRate;
    const s = Math.hypot(vx, vy, vz);
    if (s > T.holdSpeed) { const k = T.holdSpeed / s; vx *= k; vy *= k; vz *= k; }
    let jx = (vx - t.vel.x) * t.mass, jy = (vy - t.vel.y) * t.mass, jz = (vz - t.vel.z) * t.mass;
    const j = Math.hypot(jx, jy, jz), max = T.holdForce * h;
    if (j > max) { const k = max / j; jx *= k; jy *= k; jz *= k; }
    this.impulse(t, jx, jy, jz);
    if (t.upright) return;
    if (t.hasTargetQ) {
      // turn toward the wanted orientation: the rotation still missing, as an axis and an angle
      _q.copy(t.curQ).invert().premultiply(t.targetQ);
      if (_q.w < 0) { _q.x = -_q.x; _q.y = -_q.y; _q.z = -_q.z; _q.w = -_q.w; }
      const sinH = Math.hypot(_q.x, _q.y, _q.z);
      if (sinH < 1e-6) { this.setSpin(t, 0, 0, 0); return; }
      const angle = 2 * Math.atan2(sinH, _q.w), k = (angle * T.holdTurn) / sinH;
      this.setSpin(t, _q.x * k, _q.y * k, _q.z * k);
    } else this.setSpin(t, 0, T.holdSpin, 0);   // a ball turns slowly in the hands, so it reads as a thing
  }

  // Water: lift, drag, current, draft and ripples (see the top of this file and shapes.js).
  _float(t, h, water, hooks) {
    const T = this.T, c = t.cur;
    const q = water.queryInto ? water.queryInto(c.x, c.y, c.z, this._wq) : water.query(c.x, c.y, c.z);
    if (!q || c.y - t.radius > q.surfaceY + 0.06) { if (t.inWater) this._dry(t); return; }
    let level = q.surfaceY, sx = 0, sz = 0;
    if (water.wavesAt) { const w = water.wavesAt(q.id, c.x, c.z); if (w) { level += w[0]; sx = w[1]; sz = w[2]; } }
    t.rb.worldCom(_com);
    const qx = t.curQ.x, qy = t.curQ.y, qz = t.curQ.z, qw = t.curQ.w;
    // The thing's own axes seen from above: how much of each points up (the second row of its
    // turn as a matrix). A cell's height in the world comes from these.
    const r0 = Math.abs(2 * (qx * qy + qz * qw)), r1 = Math.abs(1 - 2 * (qx * qx + qz * qz)), r2 = Math.abs(2 * (qy * qz - qx * qw));
    const g = T.gravity * t.gravityScale, rho = T.waterDensity;
    let lift = 0, sub = 0, tx = 0, tz = 0;
    const F = t.float;
    for (let i = 0; i < F.length; i += FLOAT_STRIDE) {
      // the point turned with the thing (three.js's applyQuaternion written out, so nothing is made)
      const px = F[i], py = F[i + 1], pz = F[i + 2];
      const ax = 2 * (qy * pz - qz * py), ay = 2 * (qz * px - qx * pz), az = 2 * (qx * py - qy * px);
      const wx = px + qw * ax + qy * az - qz * ay + c.x;
      const wy = py + qw * ay + qz * ax - qx * az + c.y;
      const wz = pz + qw * az + qx * ay - qy * ax + c.z;
      const s = level + sx * (wx - c.x) + sz * (wz - c.z);
      const hh = Math.max(0.004, r0 * F[i + 4] + r1 * F[i + 5] + r2 * F[i + 6]);
      let f = (s - (wy - hh)) / (2 * hh);
      if (f <= 0) continue;
      if (f > 1) f = 1;
      const v = F[i + 3] * f, L = rho * g * v;
      sub += v; lift += L;
      // the lift pushes up at this point: about the middle of the mass, that turns the thing
      tx += -(wz - _com.z) * L; tz += (wx - _com.x) * L;
    }
    const frac = Math.min(1, sub / Math.max(1e-9, t.volume));
    if (frac <= 0) { if (t.inWater) this._dry(t); return; }
    if (!t.wet) {
      t.wet = true;
      // (a thing bobbing back in after a moment in the air does not splash again)
      const vy = t.vel.y;
      if (vy < -T.splashSpeed && this.time - t.dryAt > 0.4 && hooks.onSplash) hooks.onSplash(t, c.x, level, c.z, Math.min(1, Math.max(0.1, -vy / 6)));
    }
    t.inWater = frac;
    // Drag: water slows the thing toward the water's own motion: its current, plus (at the
    // surface) the faint draft that makes floating things wander, minus the ripples' push.
    let cx = q.current ? q.current[0] : 0, cz = q.current ? q.current[1] : 0;
    const floating = frac < 0.98;
    if (floating) {
      const ph = t.phase, tm = this.time;
      cx += T.draft * (0.67 * Math.sin(tm * 0.07 + c.z * 0.35 + ph) + 0.33 * Math.sin(tm * 0.13 + c.x * 0.9)) - sx * T.rippleShove;
      cz += T.draft * (0.67 * Math.cos(tm * 0.05 + c.x * 0.4 + ph * 0.7) + 0.33 * Math.sin(tm * 0.11 + c.z * 0.8)) - sz * T.rippleShove;
    }
    const m = t.mass, v = t.vel;   // (the speed after the last step: a step late is fine for water)
    // A body moving in water has to move some water with it: it acts heavier than it is (the
    // "added mass"). Without this a cork crate let go deep down would shoot out of the pool like
    // a rocket; with it, it rises briskly and breaks the surface with a small hop.
    const me = m + T.addedMass * rho * sub, share = m / me;
    // Drag: water slows the thing toward the water's own motion (its current, plus at the surface
    // the faint draft that makes floating things wander, minus the ripples' push). A gentle part
    // that grows with speed, and a part that grows with the square of it (pushing water aside),
    // over the area the thing shows the water (from its volume under: a crate shows about 0.2 m²).
    let rx = v.x - cx, ry = v.y, rz = v.z - cz;
    const rel = Math.sqrt(rx * rx + ry * ry + rz * rz), area = Math.pow(sub, 2 / 3);
    const kq = Math.min(0.9, (0.5 * rho * T.waterDragQuad * area * rel * h) / me);
    const k = 1 - Math.exp(-T.waterDrag * frac * h) * (1 - kq);
    // A thing riding the surface also loses its bobbing to the waves it makes, however little of
    // it is under: without this a light float would bounce on the water like a ball on a floor.
    const ky = floating ? 1 - Math.exp(-(T.waterDrag * frac + T.surfaceDrag) * h) * (1 - kq) : k;
    // Lift less weight, shared with the water moved along; the engine adds the weight itself.
    const jy = (lift - m * g) * h * share + m * g * h;
    // Something lighter than water keeps moving as long as it floats (the draft is always there);
    // something heavy only gets pushed while it is awake anyway, so it can come to rest on the
    // bottom and sleep.
    const wake = t.density < 1;
    // A float turns slowly as it drifts, each one its own way and now and then the other way
    // (the draft and the current are never quite even across it). Set before the push below,
    // which may turn it too. Read from the engine: a kick this frame has already turned it.
    if (floating && wake) {
      // each float keeps its own way round (from its phase) and only its speed comes and goes,
      // so it never just sits still for a minute while the sum of two waves passes through zero
      const way = Math.sin(t.phase * 7.3) < 0 ? -1 : 1;
      const want = way * T.floatTurn * (0.6 + 0.4 * Math.sin(this.time * 0.05 + t.phase * 2.1));
      t.rb.angvel(_sp);
      this.setSpin(t, _sp.x, _sp.y + (want - _sp.y) * Math.min(1, T.floatTurnRate * h), _sp.z);
    }
    this.impulse(t, -rx * k * m, jy - ry * ky * m, -rz * k * m, wake);
    this.torque(t, tx * h * share, 0, tz * h * share, wake);
    // turning is slowed by the water too (set only when it changes, so the call is rare)
    const want = t.angDamp + T.waterSpin * frac;
    if (Math.abs(want - t._damp) > 0.05) { t._damp = want; t.rb.setAngularDamping(want); }
  }
  // Air on a flat light thing (see aero.js): the push of the air moving past it, at the centre
  // of pressure (which turns it: the flutter), a lift at the edge a gust arrives at while it
  // lies on a floor, and the air holding back its tumbling.
  _aero(t, h, air) {
    const a = t.aero, T = this.T, c = t.cur, q = t.curQ, v = t.vel;
    if (air) air.velocityAt(c.x, c.y, c.z, _air); else _air[0] = _air[1] = _air[2] = 0;
    const ux = _air[0] - v.x, uy = _air[1] - v.y, uz = _air[2] - v.z;
    const u = Math.sqrt(ux * ux + uy * uy + uz * uz);
    // tumbling slows in air (with the square of the spin; never faster than paperSpin)
    t.rb.angvel(_sp);
    const s = _sp.length();
    if (s > 0.5) { const k = Math.min(1 / (1 + (a.spinDrag ?? 0.3) * s * h), T.paperSpin / s); this.setSpin(t, _sp.x * k, _sp.y * k, _sp.z * k); }
    if (u < 0.02) return;
    // the sheet's face points along its own +y, turned with it
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const nx = 2 * (qx * qy - qw * qz), ny = 1 - 2 * (qx * qx + qz * qz), nz = 2 * (qy * qz + qw * qx);
    const sq = plateForce(ux, uy, uz, nx, ny, nz, a.area, a.cn ?? 1.2, a.ct ?? 0.04, _f);
    pressureOffset(ux, uy, uz, nx, ny, nz, a.chord, sq, _o);
    // One step of air may slow the sheet to the air's own speed, never past it (a tiny mass and
    // a big face would otherwise bounce back and forth between steps).
    let fx = _f[0], fy = _f[1], fz = _f[2];
    const dv = (Math.sqrt(fx * fx + fy * fy + fz * fz) * h) / t.mass;
    if (dv > 0.8 * u) { const k = (0.8 * u) / dv; fx *= k; fy *= k; fz *= k; }
    this.impulseAt(t, fx * h, fy * h, fz * h, c.x + _o[0], c.y + _o[1], c.z + _o[2]);
    // lying on a floor: lifted at the edge the air comes from
    const uh = Math.hypot(ux, uz);
    const L = uh > 0.3 ? Math.min(floorLift(uh, ny, v.y, a.area, a.lift ?? 0.35), t.mass * T.gravity * 1.5) : 0;
    if (L > 0) { const e = (-0.45 * a.chord) / uh; this.impulseAt(t, 0, L * h, 0, c.x + ux * e, c.y, c.z + uz * e); }
  }

  _dry(t) { t.inWater = 0; if (t.wet) { t.wet = false; t.dryAt = this.time; } if (t._damp !== t.angDamp) { t._damp = t.angDamp; t.rb.setAngularDamping(t.angDamp); } }

  // At most T.maxAwake things move at once: the ones farthest from the eye are put to rest
  // ("parked", frozen where they are). While there is room in the budget, parked things near the
  // eye again move on from where they stopped, and resting things that would float and now have
  // water round them (the pool filled) are woken.
  _budget(env) {
    const T = this.T, eye = env.eye, water = env.water;
    let awake = 0;
    for (const t of this.things) if (t.enabled && (!t.asleep || t.held)) awake++;
    for (const t of this.things) {
      if (awake >= T.maxAwake) break;
      if (!t.enabled || !t.asleep || t.held) continue;
      if (t.parked) {
        if (eye && t.cur.distanceToSquared(eye) < T.unparkDistance ** 2) { t.wake(); awake++; }
        continue;
      }
      // a page at rest wakes when the air round it moves (a gust, someone hurrying past)
      if (t.aero && env.air) {
        const w = env.air.velocityAt(t.cur.x, t.cur.y, t.cur.z, _air);
        if (w[0] * w[0] + w[1] * w[1] + w[2] * w[2] > T.paperWake * T.paperWake) { t.wake(); awake++; continue; }
      }
      if (water && t.density < 1) {
        const q = water.queryInto ? water.queryInto(t.cur.x, t.cur.y, t.cur.z, this._wq) : water.query(t.cur.x, t.cur.y, t.cur.z);
        if (q && q.surfaceY > t.cur.y - t.radius * 0.5) { t.wake(); awake++; }
      }
    }
    while (awake > T.maxAwake) {
      let far = null, best = -1;
      for (const t of this.things) {
        if (!t.enabled || t.asleep || t.held) continue;
        const d = eye ? t.cur.distanceToSquared(eye) : 0;
        if (d > best && d > T.keepAwake ** 2) { best = d; far = t; }
      }
      if (!far) break;
      far.rb.sleep(); far.asleep = true; far.parked = true; far.vel.set(0, 0, 0); far.spin.set(0, 0, 0);
      awake--;
    }
    this.awake = awake;
  }

  // How many things are moving now (for tests and the budget).
  countAwake() { let n = 0; for (const t of this.things) if (t.enabled && (t.held || !t.rb.isSleeping())) n++; return n; }
}
