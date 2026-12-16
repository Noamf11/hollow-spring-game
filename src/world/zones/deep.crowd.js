// deep.crowd.js: the frozen audiences, alive just enough to be wrong.
//
// A district's people are drawn as instances, one InstancedMesh per kind per cell (deep.sets.js),
// in a coarse copy (about 500 triangles: hundreds of them are in view). Three things happen here,
// for the cost of a few hundred numbers a frame and no new draw calls beyond one per kind nearby:
//   - every figure gets its own colour of cloth from its kind's palette (hsInst.rgb, read by the
//     figure material, withFigure in src/engine/materials.js);
//   - the nearest figures in view (within NEAR metres) are hidden in their coarse mesh and drawn
//     from a finer copy instead (one pool per kind, shared by the whole district);
//   - some of them are watchers: their heads turn to follow you (hsInst.w, the head's turn), quickly
//     while you are not looking, slowly while they are only at the dim edge of your view, and not at
//     all while your lamp is on them;
//   - and the lamp leaving any of them is their chance: a moment after it has gone they have turned
//     a little in their seats toward you (a few degrees each time, never far). Light them again and
//     they are as still as before; only not quite where they were.
// Their slow drift (the water rocking them, a rare small jerk of the head) is all in the shader.
// The hunting anomaly 'risen' (src/actors/anomalies.js) uses three more things here: turn(eye)
// makes every head in reach come round to you at once, seen or not, and turn(null) lets them drift
// back while you are not looking; take(eye, ok) picks one seated figure to stand up (hidden in the
// crowd while it is up); give(r) puts it back in its seat.
import * as THREE from 'three';

const NEAR = 5.5;        // metres: closer than this, a figure in view is drawn finely
const POOL = 18;         // fine copies per kind at once
const MAX_NEAR = 40;     // fine copies in all (about 3 300 triangles each: the budget is 600 000 a view)
const WATCH = 0.14;      // share of a watching kind that turns to follow you
const TURN_MAX = 2.3;    // radians: a little further than a neck should go
const TURN_RATE = 3.5;   // how fast an unseen head comes round (1/s)
const ALL_REACH = 16;    // metres: the heads that turn as one when the risen comes
const ALL_RATE = 5;      // ...and how fast (1/s): about half a second, all together
const BACK_RATE = 0.5;   // afterwards they drift back, unseen, over a few seconds
const SLOW_RATE = 0.3;   // a watcher in view but out of the lamp turns this slowly (1/s): you can catch it
const LAMP_CONE = 0.42;  // radians: the helmet lamp's beam, near enough (TUNING.water.lamp)
const LAMP_REACH = 13;   // metres: past this the lamp lights nothing much
const SHIFT = 0.1;       // radians a figure turns in its seat after the lamp has left it...
const SHIFT_MAX = 0.4;   // ...at most this far from how it sat
const SHIFT_AFTER = 0.6; // seconds after the lamp has gone

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _v = new THREE.Vector3();
const _pm = new THREE.Matrix4(), _fr = new THREE.Frustum(), _sp = new THREE.Sphere(), _fw = new THREE.Vector3(), _ry = new THREE.Matrix4();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const hash = (x, z, k = 0) => { const h = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return h - Math.floor(h); };

// zone: a district just built (Cells.finish); mat: the figure material; kit: { near(kind) -> geo,
// tints(kind) -> [[r, g, b], ...], watches(kind) -> bool, pivot(kind) -> [x, y, z] }.
export function crowd(zone, mat, kit) {
  const recs = [], watchers = [], pools = new Map();
  for (const cell of zone.cells) cell.group.traverse((o) => {
    if (!o.isInstancedMesh || o.material !== mat) return;
    const kind = o.geometry.userData.figure; if (!kind) return;
    const n = o.count, inst = new Float32Array(n * 4), pal = kit.tints(kind), watches = kit.watches(kind);
    const pv = o.geometry.attributes.hsPivot, piv = pv ? [pv.getX(0), pv.getY(0), pv.getZ(0)] : [0, 1.4, 0];
    for (let i = 0; i < n; i++) {
      o.getMatrixAt(i, _m); _p.setFromMatrixPosition(_m);
      const c = pal[Math.floor(hash(_p.x, _p.z) * pal.length) % pal.length];
      inst[i * 4] = c[0]; inst[i * 4 + 1] = c[1]; inst[i * 4 + 2] = c[2];
      const head = new THREE.Vector3(...piv).applyMatrix4(_m);
      const r = { mesh: o, i, cell, kind, m: _m.clone(), x: _p.x, y: _p.y, z: _p.z, head, piv, yaw: 0, near: false };
      recs.push(r);
      if (watches && hash(_p.x, _p.z, 1) < WATCH) { r.inv = _m.clone().invert(); r.watch = true; watchers.push(r); }
    }
    o.geometry.setAttribute('hsInst', new THREE.InstancedBufferAttribute(inst, 4));
    if (!pools.has(kind)) {
      // the fine copy shares the kind's arrays; only its per-figure numbers are its own
      const src = kit.near(kind), g = new THREE.BufferGeometry();
      for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
      g.setAttribute('hsInst', new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4));
      const pool = new THREE.InstancedMesh(g, mat, POOL);
      pool.count = 0; pool.visible = false; pool.frustumCulled = false; pool.castShadow = pool.receiveShadow = false;
      pool.name = `${zone.name}:near:${kind}`;
      zone.group.add(pool);
      pools.set(kind, { mesh: pool, list: [] });
    }
  });
  if (!recs.length) return null;
  const state = { recs, watchers, pools, near: 0, acc: 1, last: new THREE.Vector3(Infinity, 0, 0), turned: 0, all: null, back: [] };
  zone.crowd = state;

  const dirty = new Set();
  const setInst = (r, k, v) => { const a = r.mesh.geometry.attributes.hsInst; a.array[r.i * 4 + k] = v; dirty.add(a); };
  zone.updaters.push((dt, time, game) => {
    const cam = game && game.camera; if (!cam) return;
    _fr.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const e = cam.position, fl = game.player && game.player.flashlight, lampOn = !!(fl && fl.on && fl.level > 0.5);
    cam.getWorldDirection(_fw);
    // in the beam: near enough and close to where you look (the lamp sits at your eye)
    const lit = (p) => { if (!lampOn) return false; _v.subVectors(p, e); const d = _v.length(); return d < LAMP_REACH && _v.dot(_fw) > d * Math.cos(LAMP_CONE); };
    // 1. the watchers: an unseen head comes round toward you; one at the edge of your view creeps
    // round; one in the lamp holds still
    let turned = 0;
    for (const r of watchers) {
      if (!r.cell.group.visible) continue;
      const dx = e.x - r.head.x, dz = e.z - r.head.z;
      if (dx * dx + dz * dz > 18 * 18) continue;
      _sp.center.copy(r.head); _sp.radius = 0.3;
      let rate = TURN_RATE;
      if (_fr.intersectsSphere(_sp)) { if (Math.abs(r.yaw) > 0.3) turned++; if (lit(r.head)) continue; rate = SLOW_RATE; }
      const want = faceYaw(r, e);
      const next = r.yaw + (want - r.yaw) * (1 - Math.exp(-rate * dt));
      if (Math.abs(next - r.yaw) > 1e-4) { r.yaw = next; setInst(r, 3, next); }
    }
    state.turned = turned;
    // 1b. the risen's tell: every head in reach comes round together, seen or not; afterwards the
    // ones that are not watchers drift back to the stage, but only while you are not looking
    if (state.all) {
      for (const r of recs) {
        if (!r.cell.group.visible || r.taken === true) continue;
        const dx = e.x - r.head.x, dz = e.z - r.head.z;
        if (dx * dx + dz * dz > ALL_REACH * ALL_REACH) continue;
        const want = faceYaw(r, e);
        const next = r.yaw + (want - r.yaw) * (1 - Math.exp(-ALL_RATE * dt));
        if (Math.abs(next - r.yaw) > 1e-4) { r.yaw = next; setInst(r, 3, next); if (!r.all) { r.all = true; state.back.push(r); } }
      }
    } else if (state.back.length) {
      for (let i = state.back.length - 1; i >= 0; i--) {
        const r = state.back[i];
        if (r.watch) { r.all = false; state.back.splice(i, 1); continue; }   // a watcher keeps watching
        _sp.center.copy(r.head); _sp.radius = 0.3;
        if (_fr.intersectsSphere(_sp)) continue;
        const next = r.yaw * Math.exp(-BACK_RATE * dt);
        r.yaw = Math.abs(next) < 0.01 ? 0 : next; setInst(r, 3, r.yaw);
        if (!r.yaw) { r.all = false; state.back.splice(i, 1); }
      }
    }
    // 1c. the lamp has left them: a moment later, they have turned a little toward you
    for (const r of recs) {
      if (r.taken || !r.cell.group.visible) continue;
      const dx = e.x - r.x, dz = e.z - r.z;
      if (dx * dx + dz * dz > LAMP_REACH * LAMP_REACH) { r.lit = false; continue; }
      _v.set(r.x, r.y + 0.9, r.z);
      const now = lit(_v);
      if (now) { r.lit = true; r.shiftAt = 0; continue; }
      if (r.lit) { r.lit = false; r.shiftAt = time + SHIFT_AFTER; }
      if (r.shiftAt && time >= r.shiftAt) { r.shiftAt = 0; shift(r, e); }
    }
    // 2. the fine copies, re-chosen a few times a second or when you have moved
    state.acc += dt;
    if (state.acc > 0.25 || e.distanceToSquared(state.last) > 0.04) { state.acc = 0; state.last.copy(e); choose(e); }
    for (const P of pools.values()) {
      if (!P.list.length) continue;
      const a = P.mesh.geometry.attributes.hsInst;
      P.list.forEach((r, j) => { a.array[j * 4 + 3] = r.yaw; });
      a.needsUpdate = true;
    }
    for (const a of dirty) a.needsUpdate = true;
    dirty.clear();
  });

  const cand = [];
  function choose(e) {
    cand.length = 0;
    for (const r of recs) {
      if (!r.cell.group.visible || r.taken === true) continue;
      const d2 = (r.x - e.x) ** 2 + (r.y + 1 - e.y) ** 2 + (r.z - e.z) ** 2;
      if (d2 > NEAR * NEAR) continue;
      _sp.center.set(r.x, r.y + 0.9, r.z); _sp.radius = 1.1;
      if (!_fr.intersectsSphere(_sp)) continue;
      r.d2 = d2; cand.push(r);
    }
    cand.sort((a, b) => a.d2 - b.d2);
    for (const P of pools.values()) P.list.length = 0;
    let n = 0;
    for (const r of cand) {
      if (n >= MAX_NEAR) break;
      const P = pools.get(r.kind); if (P.list.length >= POOL) continue;
      P.list.push(r); r.pick = true; n++;
    }
    for (const r of recs) {
      const want = !!r.pick; r.pick = false;
      if (want === r.near) continue;
      r.near = want;
      r.mesh.setMatrixAt(r.i, want || r.taken === true ? ZERO : r.m);
      r.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const P of pools.values()) {
      const pm = P.mesh, a = pm.geometry.attributes.hsInst;
      P.list.forEach((r, j) => {
        pm.setMatrixAt(j, r.m);
        const s = r.mesh.geometry.attributes.hsInst.array;
        for (let k = 0; k < 4; k++) a.array[j * 4 + k] = s[r.i * 4 + k];
      });
      pm.count = P.list.length; pm.visible = pm.count > 0;
      pm.instanceMatrix.needsUpdate = true; a.needsUpdate = true;
    }
    state.near = n;
  }
  // A figure turned a little in its place toward the eye (about its own origin, under the seat's edge).
  function shift(r, e) {
    if (!r.m0) { r.m0 = r.m.clone(); r.body = 0; }
    const want = faceYaw(r, e) * 0.5;
    const next = Math.max(-SHIFT_MAX, Math.min(SHIFT_MAX, r.body + Math.max(-SHIFT, Math.min(SHIFT, want))));
    if (Math.abs(next - r.body) < 0.01) return;
    r.body = next;
    r.m.copy(r.m0).multiply(_ry.makeRotationY(next));
    r.inv = r.m.clone().invert();
    r.head.set(...r.piv).applyMatrix4(r.m);
    if (!r.near) { r.mesh.setMatrixAt(r.i, r.m); r.mesh.instanceMatrix.needsUpdate = true; }
    else state.acc = 1;   // its fine copy takes the new place at the next choice
  }

  // the head's turn (radians, in the figure's own space) that would face it toward the eye
  function faceYaw(r, e) {
    if (!r.inv) r.inv = r.m.clone().invert();
    _v.copy(e).applyMatrix4(r.inv);
    return Math.max(-TURN_MAX, Math.min(TURN_MAX, Math.atan2(-(_v.x - r.piv[0]), -(_v.z - r.piv[2]))));
  }

  state.turn = (eye) => { state.all = eye ? true : null; };
  // One seated figure between `min` and `max` metres from the eye that `ok(rec)` accepts (in sight,
  // say), nearest to `prefer` metres first. It stays drawn where it sits until hide(r).
  state.take = (eye, { min = 3.5, max = 13, prefer = 7, ok = () => true } = {}) => {
    const list = [];
    for (const r of recs) {
      if (!r.cell.group.visible || r.taken || !/^seated/.test(r.kind)) continue;
      const d = Math.hypot(r.head.x - eye.x, r.head.y - eye.y, r.head.z - eye.z);
      if (d >= min && d <= max) list.push([Math.abs(d - prefer), r]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (const [, r] of list) if (ok(r)) { r.taken = 'held'; return r; }
    return null;
  };
  // it stands up: gone from its seat (and from the fine copies) until given back
  state.hide = (r) => { r.taken = true; r.mesh.setMatrixAt(r.i, ZERO); r.mesh.instanceMatrix.needsUpdate = true; state.acc = 1; };
  state.give = (r) => {
    if (!r || !r.taken) return;
    r.taken = false; r.near = false;
    r.mesh.setMatrixAt(r.i, r.m); r.mesh.instanceMatrix.needsUpdate = true; state.acc = 1;
  };
  // its own colour of cloth, for the copy that stands up
  state.tintOf = (r) => { const a = r.mesh.geometry.attributes.hsInst.array; return [a[r.i * 4], a[r.i * 4 + 1], a[r.i * 4 + 2]]; };
  return state;
}
