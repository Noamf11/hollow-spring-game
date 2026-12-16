// Motion: moves the cloth and the hanging things of every drawn zone (made by b.cloth and b.hang,
// src/world/kit/moving.js), in the zone's wind (zone.wind, src/engine/wind.js), against the player
// and thrown things. How a zone uses them: docs/motion.md.
//
// Cloth costs real work only where you can see it closely: the few cloths nearest the eyes and in
// view (TUNING.motion.clothSim for this quality, within clothNear metres) are simulated; every
// other cloth sways in its vertex shader, from the same wind, at no cost to the processor. When a
// cloth comes near, its simulation starts from exactly where the shader had drawn it; when it goes
// out of reach, it eases from its last simulated shape into the sway over a second. A cloth that
// is being drawn open, or that someone or something is pushing, is simulated whatever its distance.
// Hanging things are cheap (a few numbers each): every one within hangNear metres moves.
//
// CONTRACT:
//   new Motion(game); motion.addZone(zone); motion.update(dt)   (after play.update: balls have moved)
//   motion.cloth(id) / motion.hanging(id)   find one by its id ('greatHall.entranceCurtain')
//   motion.ms                               JavaScript time of the last update (ms; tests report it)
//   motion.simulated                        how many cloths were simulated in the last update
import * as THREE from 'three';
import { Hanging } from '../physics/hanging.js';
import { swayOffset } from '../physics/cloth.js';
import { TUNING } from '../tuning.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Sphere(), _f = new THREE.Frustum(), _m = new THREE.Matrix4();
const _w = { x: 0, y: 0, z: 0 }, _o = [0, 0, 0], _vel = [0, 0, 0];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class Motion {
  constructor(game) {
    this.game = game;
    this.cloths = []; this.hangs = [];
    this.ms = 0; this.simulated = 0;
    this._acc = 0;
    this._bodies = [];                // the player and moving things, rebuilt each frame (objects reused)
    this._pool = [];
    this.sway = swayOffset;           // the shader's sway in JavaScript (tests compare with it)
  }

  addZone(zone) {
    for (const c of zone.cloths || []) {
      c.zone = zone;
      // hang still for a moment, quietly: the folds settle under their own weight, and that
      // shape is where the shader's sway starts from
      const sim = c.sim, env = { gravity: TUNING.motion.gravity, time: 0 };
      for (let i = 0; i < 150; i++) { env.time = i / 60; sim.step(1 / 60, env); }
      sim.rest.set(sim.pos);
      const rest = c.geometry.attributes.hsRest, rn = c.geometry.attributes.hsRestN;
      for (let i = 0; i < sim.n; i++) { rest.array[i * 4] = sim.pos[i * 3]; rest.array[i * 4 + 1] = sim.pos[i * 3 + 1]; rest.array[i * 4 + 2] = sim.pos[i * 3 + 2]; }
      rn.array.set(sim.nor); rest.needsUpdate = rn.needsUpdate = true;
      c.geometry.attributes.position.needsUpdate = c.geometry.attributes.normal.needsUpdate = true;
      c.blend = 1; c.material.userData.uClothK.value.w = 1;
      this.cloths.push(c);
    }
    for (const d of zone.hangs || []) {
      const h = new Hanging({ anchor: d.anchor, length: d.length, mass: d.mass, kind: d.kind, links: d.links, settle: d.settle, area: d.area });
      h.def = d; h.zone = zone; h.object = d.object; h.id = d.id;
      // where its lamps' lights hang at rest (they swing about the anchor with it)
      h.lamps = d.lamps.map((l) => ({ l, rest: l.pos.clone() }));
      h.hit = d.hit; h._turn = [0, 0, 0, 1]; h._dir = 0; h._creakAt = -10;
      this.hangs.push(h);
    }
    this._makeRopes(zone, this.hangs.filter((h) => h.zone === zone && h.def.rope));
  }

  cloth(id) { return this.cloths.find((c) => c.clothId === id) || null; }
  hanging(id) { return this.hangs.find((h) => h.id === id) || null; }

  update(dt) {
    const t0 = performance.now(), g = this.game, T = TUNING.motion;
    if (!this._compiled) this._precompile();
    if (!g.camera || !dt) return;
    const time = g.time, cam = g.camera.position;
    this._gather();
    // fixed steps for the simulations (the picture is drawn at whatever rate the screen runs)
    this._acc = Math.min(this._acc + dt, T.clothStep * T.clothMaxSteps);
    let steps = 0; while (this._acc >= T.clothStep) { this._acc -= T.clothStep; steps++; }
    const h = T.clothStep;
    // ---- cloth: who is simulated
    _m.multiplyMatrices(g.camera.projectionMatrix, g.camera.matrixWorldInverse); _f.setFromProjectionMatrix(_m);
    const cand = [];
    for (const c of this.cloths) {
      if (!c.zone.group.visible) { c.want = -1; continue; }
      _s.copy(c.geometry.boundingSphere);
      const d = Math.max(0, _s.center.distanceTo(cam) - _s.radius);
      const near = d < (c.simulated ? T.clothFar : T.clothNear) && _f.intersectsSphere(_s);
      const touched = this._near(c);
      // a cloth being drawn or touched is simulated first, then the nearest in view
      c.want = c.moving || touched ? -0.5 : near ? d : -1;
      if (c.want !== -1) cand.push(c);
    }
    cand.sort((a, b) => a.want - b.want);
    const max = T.clothSim[g.Q && g.Q.name] ?? T.clothSim.medium;
    for (let i = 0; i < cand.length; i++) cand[i].want = i < max ? 1 : -1;
    let sims = 0;
    for (const c of this.cloths) {
      const u = c.material.userData;
      if (c.want === 1) {
        if (!c.simulated) this._startSim(c, time);
        sims++;
        this._drawRail(c, dt);
        let moved = false;
        for (let s = 0; s < steps; s++) moved = c.sim.step(h, this._clothEnv(c, time - (steps - 1 - s) * h)) || moved;
        if (moved) { c.geometry.attributes.position.needsUpdate = true; c.geometry.attributes.normal.needsUpdate = true; this._updateBound(c); }
        this._clothHits(c);
        u.uClothK.value.w = 0; c.blend = 0;
      } else {
        if (c.simulated) c.simulated = false;
        if (c.moving) this._drawRail(c, dt);
        c.blend = Math.min(1, c.blend + dt / T.clothBlend);
        u.uClothK.value.w = c.blend;
      }
      // the shader's wind and clock (also while simulated: it eases back into the sway from them)
      this._swayWind(c, u.uClothW.value);
      u.uClothK.value.z = time;
    }
    this.simulated = sims;
    // ---- hanging things
    for (const hg of this.hangs) {
      if (!hg.zone.group.visible || hg.def.anchor && cam.distanceToSquared(_v.fromArray(hg.def.anchor)) > T.hangNear * T.hangNear) continue;
      this._hangHits(hg);
      const wind = hg.zone.wind, windAt = wind ? (x, y, z, o) => { _v.set(x, y, z); return wind.at(_v, o); } : null;
      let moved = false;
      for (let s = 0; s < steps; s++) moved = hg.step(h, windAt) || moved;
      if (moved || hg._shown !== false) this._placeHang(hg, time, !moved);
    }
    const ms = performance.now() - t0;
    this.ms = this.ms ? this.ms * 0.9 + ms * 0.1 : ms; this.lastMs = ms;
  }

  // ---- cloth helpers ---------------------------------------------------------------------------
  // The wind for the shader: the part that meets the cloth face-on, plus a little of the rest.
  _swayWind(c, out) {
    const w = c.zone.wind; if (!w) { out.set(0, 0, 0); return; }
    w.at(c.geometry.boundingSphere.center, _w);
    const n = c.normal, dn = _w.x * n[0] + _w.z * n[2];
    out.set(n[0] * dn + 0.25 * (_w.x - n[0] * dn), 0, n[2] * dn + 0.25 * (_w.z - n[2] * dn));
  }
  // Start simulating exactly where the picture has it now: the sway (and the last simulated shape,
  // if it was still easing between the two).
  _startSim(c, time) {
    const sim = c.sim, rest = c.geometry.attributes.hsRest.array, W = c.material.userData.uClothW.value, k = c.material.userData.uClothK.value;
    const K = { lean: k.x, flutter: k.y, time }, b = c.blend;
    sim.startFrom((i, out, dts) => {
      K.time = time + dts;
      swayOffset(rest[i * 4], rest[i * 4 + 2], rest[i * 4 + 3], W, K, out);
      if (b < 1) for (let j = 0; j < 3; j++) out[j] = (sim.pos[i * 3 + j] - sim.rest[i * 3 + j]) * (1 - b) + out[j] * b;
    });
    c.simulated = true;
    c.geometry.attributes.position.needsUpdate = c.geometry.attributes.normal.needsUpdate = true;
    sim.normals();
  }
  // A curtain being drawn: its rail rings slide toward where they are wanted.
  _drawRail(c, dt) {
    if (!c.moving) return;
    const step = (TUNING.motion.clothOpenSpeed * dt) / Math.max(0.5, c.railLength * 0.5);
    c.openNow = c.openTo > c.openNow ? Math.min(c.openTo, c.openNow + step) : Math.max(c.openTo, c.openNow - step);
    c.sim.open(c.openNow);
  }
  _updateBound(c) {
    const B = c.sim.bounds, s = c.geometry.boundingSphere;
    s.center.set((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, (B.z0 + B.z1) / 2);
    s.radius = Math.hypot(B.x1 - B.x0, B.y1 - B.y0, B.z1 - B.z0) / 2 + 0.5;
  }
  _clothEnv(c, time) {
    const w = c.zone.wind, e = c._env || (c._env = { gravity: TUNING.motion.gravity, time: 0, windAt: null, bodies: null });
    e.time = time; e.bodies = this._bodies;
    e.windAt = w ? (c._wa || (c._wa = (x, y, z, o) => { _v.set(x, y, z); return w.at(_v, o); })) : null;
    return e;
  }
  // Is a body touching (or about to touch) this cloth?
  _near(c) {
    const B = c.sim.bounds;
    for (const b of this._bodies) {
      const r = b.r + 0.3;
      const x = b.kind === 'capsule' ? b.ax : b.x1, y0 = b.kind === 'capsule' ? b.ay : b.y1, y1 = b.kind === 'capsule' ? b.by : b.y1, z = b.kind === 'capsule' ? b.az : b.z1;
      if (x + r >= B.x0 && x - r <= B.x1 && z + r >= B.z0 && z - r <= B.z1 && y1 + r >= B.y0 && y0 - r <= B.y1) return true;
    }
    return false;
  }
  // After a step: a ball loses what it gave the cloth; a push you hear.
  _clothHits(c) {
    const g = this.game, T = TUNING.motion;
    for (const b of this._bodies) {
      if (b.kind !== 'sphere' || !b.hit || (b.hit.x === 0 && b.hit.y === 0 && b.hit.z === 0)) continue;
      // never more than turning it to a stop (the cloth gives way, it does not throw it back)
      const v = b.vel, m = b.mass, jx = b.hit.x, jy = b.hit.y, jz = b.hit.z;
      const k = Math.min(1, (m * Math.hypot(v.x, v.y, v.z)) / Math.max(1e-6, Math.hypot(jx, jy, jz)));
      if (b.thing && g.physics && g.physics.rigid) g.physics.rigid.impulse(b.thing, jx * k, jy * k, jz * k);
      else if (b.body) { b.body.vel.x += (jx * k) / m; b.body.vel.y += (jy * k) / m; b.body.vel.z += (jz * k) / m; }
      b.hit.x = b.hit.y = b.hit.z = 0;
    }
    const sim = c.sim;
    if (sim.contact > T.clothRustle && g.time - (c._rustleAt || -9) > 0.45 && g.audio) {
      c._rustleAt = g.time;
      const B = sim.bounds;
      g.audio.play('clothRustle', { pos: [(B.x0 + B.x1) / 2, Math.min(B.y1, g.camera.position.y), (B.z0 + B.z1) / 2], volume: clamp(sim.contact / (T.clothRustle * 8), 0.2, 1), heavy: c.sim.density > 0.45 });
    }
  }

  // ---- the player and moving things, as the cloth and the hanging things see them -------------
  _gather() {
    const g = this.game, list = this._bodies; list.length = 0;
    let k = 0;
    const take = () => this._pool[k] || (this._pool[k] = { hit: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } });
    const P = g.player;
    if (P && (g.started || g.test) && !g.freeCam && P.motor) {
      const f = P.position, r = TUNING.player.radius, hgt = P.motor.height || TUNING.player.height, v = P.velocity;
      const b = take(); k++;
      b.kind = 'capsule'; b.r = r; b.ax = b.bx = f.x; b.az = b.bz = f.z; b.ay = f.y + r; b.by = f.y + hgt - r;
      b.vx = v.x; b.vz = v.z; b.vel.x = v.x; b.vel.y = v.y; b.vel.z = v.z; b.thing = null; b.body = null; b.mass = TUNING.physics.playerMass;
      list.push(b);
    }
    const ph = g.physics;
    if (ph && ph.on && ph.rigid) {
      for (const t of ph.rigid.things) {
        if (!t.enabled || t.held || t.asleep) continue;
        const s2 = t.vel.lengthSq(); if (s2 < 0.04) continue;      // only things on the move
        const b = take(); k++;
        b.kind = 'sphere'; b.r = Math.min(t.radius, 0.45); b.mass = t.mass; b.thing = t; b.body = null;
        b.x0 = t.prev.x; b.y0 = t.prev.y; b.z0 = t.prev.z; b.x1 = t.cur.x; b.y1 = t.cur.y; b.z1 = t.cur.z;
        b.vel.x = t.vel.x; b.vel.y = t.vel.y; b.vel.z = t.vel.z; b.hit.x = b.hit.y = b.hit.z = 0;
        list.push(b);
      }
    }
    const bodies = g.play && g.play.bodies ? g.play.bodies.list : [];
    for (const o of bodies) {
      if (o.held || o.asleep || o.vel.lengthSq() < 0.04) continue;
      const r = o.radius || 0.15, b = take(); k++;
      b.kind = 'sphere'; b.r = r; b.mass = o.mass || (4 / 3) * Math.PI * r * r * r * 1000 * (o.density || 0.5); b.thing = null; b.body = o;
      const dt = TUNING.motion.clothStep;
      b.x1 = o.pos.x; b.y1 = o.pos.y; b.z1 = o.pos.z; b.x0 = o.pos.x - o.vel.x * dt; b.y0 = o.pos.y - o.vel.y * dt; b.z0 = o.pos.z - o.vel.z * dt;
      b.vel.x = o.vel.x; b.vel.y = o.vel.y; b.vel.z = o.vel.z; b.hit.x = b.hit.y = b.hit.z = 0;
      list.push(b);
    }
  }

  // ---- hanging things ----------------------------------------------------------------------------
  // A ball or the player meeting one of its hit spheres (where they are as it swings now).
  _hangHits(hg) {
    if (!this._bodies.length) return;
    const g = this.game, q = hg._turn, a = hg.def.anchor, e = TUNING.motion.hangBounce;
    _q.set(q[0], q[1], q[2], q[3]);
    hg.velocity(_vel);
    for (const s of hg.hit) {
      _v.set(s[0] - a[0], s[1] - a[1], s[2] - a[2]).applyQuaternion(_q);
      const cx = _v.x + a[0], cy = _v.y + a[1], cz = _v.z + a[2];
      for (const b of this._bodies) {
        let px, py, pz;
        if (b.kind === 'capsule') { px = b.ax; pz = b.az; py = clamp(cy, b.ay, b.by); } else { px = b.x1; py = b.y1; pz = b.z1; }
        let nx = px - cx, ny = py - cy, nz = pz - cz;
        const d = Math.hypot(nx, ny, nz), R = s[3] + b.r;
        if (d >= R || d < 1e-6) continue;
        nx /= d; ny /= d; nz /= d;
        // how fast they come together along the line between them
        const vn = (b.vel.x - _vel[0]) * nx + (b.vel.y - _vel[1]) * ny + (b.vel.z - _vel[2]) * nz;
        if (vn >= 0) continue;
        const mb = b.mass, mh = hg.mass, J = (-(1 + e) * vn) / (1 / mb + 1 / mh);
        hg.push(-J * nx, -J * ny, -J * nz);
        if (b.thing && g.physics && g.physics.rigid) g.physics.rigid.impulse(b.thing, J * nx, J * ny, J * nz);
        else if (b.body) { b.body.vel.x += (J * nx) / mb; b.body.vel.y += (J * ny) / mb; b.body.vel.z += (J * nz) / mb; }
        b.vel.x += (J * nx) / mb; b.vel.y += (J * ny) / mb; b.vel.z += (J * nz) / mb;
        if (g.audio && b.kind === 'sphere') g.audio.play('bounce', { pos: [cx, cy, cz], volume: clamp(-vn / 10, 0.1, 0.6) });
        hg.hits = (hg.hits || 0) + 1;
      }
    }
  }
  // Turn the thing (and its lamps' lights) to where the cord points now; creak at a turn.
  _placeHang(hg, time, still) {
    const a = hg.def.anchor, o = hg.object, q = hg.turn(hg._turn);
    _q.set(q[0], q[1], q[2], q[3]);
    if (hg.rope) this._shapeRope(hg);
    else if (o) {
      // a turn about the anchor: position = a - turn(a), so every child keeps its place at rest
      o.quaternion.copy(_q);
      _v.set(a[0], a[1], a[2]).applyQuaternion(_q);
      o.position.set(a[0] - _v.x, a[1] - _v.y, a[2] - _v.z);
      o.updateMatrixWorld(true);
    }
    for (const { l, rest } of hg.lamps) l.pos.copy(rest).sub(_v.set(a[0], a[1], a[2])).applyQuaternion(_q).add(_v.set(a[0], a[1], a[2]));
    hg._shown = !still;
    // creak: at each turning point of a swing wide enough (the cord or chain rubbing at its hook)
    const T = TUNING.motion, off = hg.offset();
    hg.velocity(_vel); hg.end(_o);
    const out = (_o[0] - a[0]) * _vel[0] + (_o[2] - a[2]) * _vel[2];
    const dir = out > 0 ? 1 : -1;
    if (hg._dir === 1 && dir === -1 && off > T.hangCreak && time - hg._creakAt > 0.6 && this.game.audio) {
      hg._creakAt = time;
      this.game.audio.play('swingCreak', { pos: a, volume: clamp(off / (T.hangCreak * 6), 0.15, 1), chain: hg.kind === 'chandelier' || hg.kind === 'sandbag' });
    }
    hg._dir = dir;
  }

  // Ropes are drawn as thin tubes through their weights (rebuilt only while they move): all of a
  // zone's ropes of one material in ONE mesh, so a fly tower full of lines costs one draw call.
  _makeRopes(zone, list) {
    const sides = 6, byMat = new Map();
    for (const h of list) { const k = h.def.rope.material; if (!byMat.has(k)) byMat.set(k, []); byMat.get(k).push(h); }
    for (const [mat, hs] of byMat) {
      const nv = hs.reduce((s, h) => s + h.n * sides, 0), idx = [], geo = new THREE.BufferGeometry();
      let v0 = 0;
      for (const h of hs) {
        for (let i = 0; i < h.n - 1; i++) for (let s = 0; s < sides; s++) {
          const a = v0 + i * sides + s, b = v0 + i * sides + ((s + 1) % sides), c = a + sides, e = b + sides;
          idx.push(a, c, b, b, c, e);
        }
        h.rope = { v0, sides, r: h.def.rope.radius, rest: h.def.meshes.map((m) => ({ m, p: m.position.clone(), q: m.quaternion.clone() })) };
        v0 += h.n * sides;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
      geo.setIndex(idx);
      // a rope can only ever be within its length of its anchor: those spheres together are the
      // bounds, so ropes out of view cost no draw call
      const box = new THREE.Box3();
      for (const h of hs) box.union(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...h.def.anchor), new THREE.Vector3(1, 1, 1).multiplyScalar(2 * h.length + 1)));
      geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(geo, this.game.mats[mat]);
      mesh.name = `${zone.name}:${mat}`; mesh.castShadow = false;
      zone.group.getObjectByName('motion').add(mesh);
      for (const h of hs) { h.rope.mesh = mesh; this._shapeRope(h); }
    }
  }
  _shapeRope(hg) {
    const R = hg.rope, n = hg.n, p = hg.pos, P = R.mesh.geometry.attributes.position.array, N = R.mesh.geometry.attributes.normal.array;
    for (let i = 0; i < n; i++) {
      const j = Math.min(i, n - 2), dx = p[j * 3 + 3] - p[j * 3], dy = p[j * 3 + 4] - p[j * 3 + 1], dz = p[j * 3 + 5] - p[j * 3 + 2];
      const l = Math.hypot(dx, dy, dz) || 1, tx = dx / l, ty = dy / l, tz = dz / l;
      // two directions across the rope
      let ux = -tz, uz = tx, uy = 0; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      for (let s = 0; s < R.sides; s++) {
        const a = (s / R.sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), o = (R.v0 + i * R.sides + s) * 3;
        const nx = ux * c + vx * sn, ny = uy * c + vy * sn, nz = uz * c + vz * sn;
        N[o] = nx; N[o + 1] = ny; N[o + 2] = nz;
        P[o] = p[i * 3] + nx * R.r; P[o + 1] = p[i * 3 + 1] + ny * R.r; P[o + 2] = p[i * 3 + 2] + nz * R.r;
      }
    }
    R.mesh.geometry.attributes.position.needsUpdate = R.mesh.geometry.attributes.normal.needsUpdate = true;
    // what hangs at its end follows the last weight, turned like the last link
    const e = (n - 1) * 3, q = hg.turn(hg._turn), a0 = hg.def.anchor;
    _q.set(q[0], q[1], q[2], q[3]);
    for (const { m, p: rp, q: rq } of R.rest) {
      _v.set(rp.x - a0[0], rp.y - (a0[1] - hg.length), rp.z - a0[2]).applyQuaternion(_q);
      m.position.set(p[e] + _v.x, p[e + 1] + _v.y, p[e + 2] + _v.z);
      m.quaternion.copy(_q).multiply(rq); m.updateMatrixWorld(true);
    }
  }

  // Every moving thing's shader is built while loading, not when it first comes into view (a cloth,
  // a chandelier's crystal drawn on its own instead of instanced, a rope): each zone's group of
  // moving things is compiled as it is.
  _precompile() {
    const g = this.game;
    if (this._compiled || !g.renderer || !g.camera || !g.scene) return;
    this._compiled = true;
    const groups = new Set();
    for (const x of [...this.cloths, ...this.hangs]) { const m = x.zone.group.getObjectByName('motion'); if (m) groups.add(m); }
    if (!groups.size) return;
    const r = g.renderer, prev = r.getRenderTarget(), post = g.post;
    const rt = post && post._rt ? post._rt(4, 4, { depth: true }) : null;
    try { if (rt) r.setRenderTarget(rt); for (const m of groups) r.compile(m, g.camera, g.scene); } catch (e) { /* only a speed-up */ }
    r.setRenderTarget(prev);
    if (rt) rt.dispose();
  }
}
