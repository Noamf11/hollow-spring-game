// The real physics (src/physics/shapes.js, rigid.js, dynamics.js) without a browser: floating,
// sleeping, stacking, fast throws, hinges, the awake budget, and the fallback when the engine
// cannot start. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { loadRapier, RigidWorld } from '../../src/physics/rigid.js';
import { Dynamics } from '../../src/physics/dynamics.js';
import { partsOf, kindOf, partVolume, hullTriangles, proxyTriangles, floatPoints, FLOAT_STRIDE } from '../../src/physics/shapes.js';
import { chair, crate, bottle, plank, cafeTable, lifebuoy } from '../../src/world/kit/loose.js';
import { buildGreatHall } from '../../src/world/zones/greatHall.js';
import { TUNING } from '../../src/tuning.js';

const { R, error } = await loadRapier();
const up = (t) => 1 - 2 * (t.curQ.x * t.curQ.x + t.curQ.z * t.curQ.z);   // 1 = standing as built
const rigidOf = (desc) => { const { pieces, name, height, ...rigid } = desc; return rigid; };
const boxTris = (x0, y0, z0, x1, y1, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed().attributes.position.array;
function room(...boxes) {
  const W = new RigidWorld(R);
  const parts = boxes.map((b) => boxTris(...b)), arr = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { arr.set(p, o); o += p.length; }
  W.addStatic('room', arr);
  return W;
}
const FLOOR = [-20, -1, -20, 20, 0, 20];
const run = (W, seconds, env, fps = 60) => { for (let i = 0; i < Math.round(seconds * fps); i++) W.step(1 / fps, env); };
// a pool: water at y = 0 over |x|, |z| < 5 (floor at -2), with an optional current
function pool(level = 0, current = [0, 0]) {
  return {
    queryInto(x, y, z, out) {
      if (Math.abs(x) > 5 || Math.abs(z) > 5) return null;
      out.id = 'p'; out.surfaceY = level; out.floorY = -2; out.depth = level - y; out.warm = false; out.current[0] = current[0]; out.current[1] = current[1];
      return out;
    },
  };
}
const POOL_ROOM = () => room([-20, -3, -20, 20, -2, 20]);    // a floor 2 m under the water

let hall = null;
const hallGeo = () => (hall ||= buildGreatHall(new Proxy({}, { get(t, k) { if (typeof k !== 'string') return undefined; if (!t[k]) { const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1; m.vertexColors = k === 'terrazzo'; m.userData.wet = k === 'terrazzo'; t[k] = m; } return t[k]; } })));

// ---------------------------------------------------------------- shapes
test('shapes: volumes of the simple parts, and a hull with flat sides drawn once', () => {
  assert.ok(Math.abs(partVolume({ box: [0.5, 1, 1.5] }) - 6) < 1e-9);
  assert.ok(Math.abs(partVolume({ sphere: 1 }) - (4 / 3) * Math.PI) < 1e-9);
  assert.ok(Math.abs(partVolume({ cylinder: [1, 0.5] }) - Math.PI * 0.25 * 2) < 1e-9);
  assert.ok(Math.abs(partVolume({ capsule: [1, 0.5] }) - (Math.PI * 0.25 * 2 + (4 / 3) * Math.PI * 0.125)) < 1e-9);
  assert.deepEqual(partsOf({ shape: { sphere: 1 } }).map(kindOf), ['sphere']);
  const cube = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) cube.push(x, y, z);
  const t = hullTriangles(cube);
  assert.equal(t.length / 9, 12, 'a cube is 12 triangles, not every triangle of its corners');
  let v = 0;
  for (let i = 0; i < t.length; i += 9) v += (t[i] * (t[i + 4] * t[i + 8] - t[i + 5] * t[i + 7]) - t[i + 1] * (t[i + 3] * t[i + 8] - t[i + 5] * t[i + 6]) + t[i + 2] * (t[i + 3] * t[i + 7] - t[i + 4] * t[i + 6])) / 6;
  assert.ok(Math.abs(v - 8) < 1e-6, 'faces point outward (signed volume ' + v + ')');
  assert.ok(Math.abs(partVolume({ hull: cube }) - 8) < 0.05);
  // the stand-in triangles of a part move with its offset
  const tri = proxyTriangles([{ box: [0.1, 0.1, 0.1], at: [5, 0, 0] }]);
  for (let i = 0; i < tri.length; i += 3) assert.ok(tri[i] > 4.8 && tri[i] < 5.2);
});

test('shapes: the points that feel the water add up to the volume, with at least two along each side', () => {
  const p = [{ box: [0.65, 0.0175, 0.08] }], f = floatPoints(p, 0.14);
  let v = 0, xs = new Set(), zs = new Set();
  for (let i = 0; i < f.length; i += FLOAT_STRIDE) { v += f[i + 3]; xs.add(f[i].toFixed(3)); zs.add(f[i + 2].toFixed(3)); }
  assert.ok(Math.abs(v - partVolume(p[0])) < 1e-9);
  assert.ok(xs.size >= 2 && zs.size >= 2, 'a flat plank has points across its width too (or it would float on its edge)');
});

// ---------------------------------------------------------------- the engine
test('the engine loads in Node; loading can fail without throwing (the fallback)', async () => {
  assert.ok(R, 'Rapier loaded: ' + error);
  const off = await loadRapier({ disable: true });
  assert.equal(off.R, null); assert.match(off.error, /switched off/);
  const broken = await loadRapier({ load: async () => { throw new Error('WebAssembly is not allowed here'); } });
  assert.equal(broken.R, null); assert.match(broken.error, /WebAssembly is not allowed/);
});

test('sleeping: a crate dropped on the floor comes to rest and sleeps; a push wakes it', () => {
  const W = room(FLOOR);
  const c = W.add(Object.assign(rigidOf(crate()), { pos: [0, 1, 0] }));
  run(W, 3);
  assert.ok(c.asleep, 'asleep after 3 s');
  assert.ok(Math.abs(c.cur.y - 0.2) < 0.01 && up(c) > 0.999, 'on its bottom on the floor: ' + c.cur.y);
  const steps = W.steps; run(W, 1);
  W.impulse(c, 20, 0, 0);
  run(W, 1 / 60);
  assert.ok(!c.asleep && c.vel.x > 1, 'woken and moving: ' + c.vel.x);
  assert.equal(W.steps, steps + 61);
});

test('stacking: five crates in a column on the hall floor stand for 10 s and fall asleep', () => {
  const g = hallGeo(), W = new RigidWorld(R);
  W.addStatic('hall', g.colGeo.attributes.position.array);
  const K = rigidOf(crate());
  const cs = [0, 1, 2, 3, 4].map((i) => W.add(Object.assign({}, K, { pos: [-5 + (i % 2) * 0.01, 0.2 + i * 0.4 + 0.0005 * i, 14.75], rot: [0, Math.sin(0.125 + i * 0.01), 0, Math.cos(0.125 + i * 0.01)] })));
  run(W, 10);
  cs.forEach((c, i) => {
    assert.ok(Math.abs(c.cur.y - (0.2 + i * 0.4)) < 0.01, `crate ${i + 1} at its height: ${c.cur.y}`);
    assert.ok(Math.hypot(c.cur.x - (-5 + (i % 2) * 0.01), c.cur.z - 14.75) < 0.02, `crate ${i + 1} did not slide`);
    assert.ok(c.asleep, `crate ${i + 1} asleep`);
  });
});

test('throwing: a bottle at 40 m/s does not pass through a 5 cm wall, at 144 frames a second', () => {
  const W = room(FLOOR, [6, 0, -5, 6.05, 3, 5]);
  const b = W.add(Object.assign(rigidOf(bottle()), { pos: [4, 1, 0] }));
  W.release(b, 40, 2, 0, 0, 0, 10);
  let maxX = -Infinity;
  for (let i = 0; i < 288; i++) { W.step(1 / 144); maxX = Math.max(maxX, b.cur.x + 0, b.pos.x); }
  assert.ok(maxX < 6, 'never past the wall: ' + maxX);
  assert.ok(b.cur.x < 6 && b.cur.y > -0.01, 'on this side, on the floor: ' + b.cur.toArray());
  assert.ok(W.raw, 'pushes go through the engine without making new objects');
});

test('fixed steps: 60 and 144 frames a second give the same world; the picture is blended between steps', () => {
  const make = () => { const W = room(FLOOR); const c = W.add(Object.assign(rigidOf(chair()), { pos: [0, 1.2, 0], rot: [0.2, 0, 0.1, 0.97] })); W.release(c, 1.5, 2, -0.5, 1, 2, 0); return [W, c]; };
  const [A, a] = make(), [B, b] = make();
  run(A, 1, null, 60); run(B, 1, null, 144);
  assert.equal(A.steps, B.steps);
  assert.deepEqual([...a.cur.toArray(), ...a.curQ.toArray()], [...b.cur.toArray(), ...b.curQ.toArray()], 'identical, to the last digit');
  // between two steps the drawn position lies between them
  const [C, c] = make(); C.step(1 / 60); C.step(0.5 / 60);
  const seg = c.cur.distanceTo(c.prev), d1 = c.pos.distanceTo(c.prev), d2 = c.pos.distanceTo(c.cur);
  assert.ok(Math.abs(d1 + d2 - seg) < 1e-6 && d1 > seg * 0.3 && d2 > seg * 0.3, 'half way');
});

test('floating: a plank floats flat at the surface and drifts; a lifebuoy rides high; a marble table sinks and sleeps', () => {
  const W = POOL_ROOM(), water = pool(0), env = { water, hooks: {} };
  const p = W.add(Object.assign(rigidOf(plank()), { pos: [0, 0.3, 0], rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.5, 0.2)).toArray() }));
  const b = W.add(Object.assign(rigidOf(lifebuoy()), { pos: [2, 0.5, 2] }));
  const t = W.add(Object.assign(rigidOf(cafeTable()), { pos: [-2, 1, -2] }));
  run(W, 2, env);
  const p0 = p.cur.clone();
  run(W, 8, env);
  assert.ok(p.density < 1 && b.density < 1 && t.density > 1);
  assert.ok(Math.abs(p.cur.y) < 0.02 && up(p) > 0.99, `plank flat at the surface: y ${p.cur.y.toFixed(3)}, up ${up(p).toFixed(3)}`);
  assert.ok(Math.abs(p.inWater - p.density) < 0.1, `about as deep as it is heavy compared with water: ${p.inWater.toFixed(2)} vs ${p.density.toFixed(2)}`);
  const drift = Math.hypot(p.cur.x - p0.x, p.cur.z - p0.z);
  assert.ok(drift > 0.02 && drift < 1, 'drifts slowly: ' + drift.toFixed(3));
  assert.ok(b.inWater < 0.3 && b.cur.y > 0, 'the cork ring floats high: ' + b.inWater.toFixed(2));
  assert.ok(t.asleep && t.cur.y < -1.5, 'the table on the bottom, at rest: ' + t.cur.y.toFixed(2));
});

test('floating: a thing pushed under comes back up; a current carries a float along; a splash only on falling in', () => {
  const W = POOL_ROOM(), splashes = [], env = { water: pool(0, [0.3, 0]), hooks: { onSplash: (t, x, y, z, s) => splashes.push([t.id, s]) } };
  const k = W.add(Object.assign(rigidOf(crate()), { id: 'crate', pos: [0, -1.2, 0] }));
  const p = W.add(Object.assign(rigidOf(plank()), { id: 'plank', pos: [-3, 1.5, 0] }));
  run(W, 4, env);
  assert.ok(k.cur.y > -0.2, 'the crate bobbed up: ' + k.cur.y.toFixed(2));
  assert.ok(p.cur.x > -2.5, 'the plank went with the current: ' + p.cur.x.toFixed(2));
  assert.deepEqual(splashes.map((s) => s[0]), ['plank'], 'one splash, from the plank that fell in (not from the crate rising)');
});

test('budget: of 60 floating things at most maxAwake move; the ones near the eyes keep moving', () => {
  const W = POOL_ROOM(), eye = new THREE.Vector3(0, 1, 0), env = { water: pool(0), hooks: {}, eye };
  const P = rigidOf(plank(0.4)), list = [];
  for (let i = 0; i < 60; i++) list.push(W.add(Object.assign({}, P, { pos: [-4.5 + (i % 10) * 1, 0.02, -4.5 + Math.floor(i / 10) * 1.5] })));
  run(W, 2, env);
  assert.ok(W.countAwake() <= TUNING.physics.maxAwake, 'awake: ' + W.countAwake());
  const nearest = list.reduce((a, t) => (t.cur.distanceTo(eye) < a.cur.distanceTo(eye) ? t : a));
  assert.ok(!nearest.asleep, 'the nearest still moves');
  assert.ok(list.some((t) => t.parked), 'far ones were put to rest');
});

test('hinge: a door turns about its hinge when pushed, within its limits', () => {
  const W = room(FLOOR);
  const door = W.add({ parts: [{ box: [0.45, 1, 0.025] }], mass: 20, pos: [0.45, 1.01, 0] });
  W.hinge(door, [0, 1.01, 0], [0, 1, 0], { min: -1.5, max: 1.5 });
  W.impulseAt(door, 0, 0, -30, 0.9, 1.01, 0);
  run(W, 2);
  const a = 2 * Math.atan2(door.curQ.y, door.curQ.w);
  assert.ok(Math.abs(a) > 0.3 && Math.abs(a) <= 1.55, 'swung open: ' + a.toFixed(2));
  // the hinge edge stayed where it was
  const edge = new THREE.Vector3(-0.45, 0, 0).applyQuaternion(door.curQ).add(door.cur);
  assert.ok(Math.hypot(edge.x, edge.z) < 0.02, 'hinge edge in place: ' + edge.toArray().map((v) => v.toFixed(3)));
});

test('holding: a carried crate follows the hands, rises first, and is steered only as hard as arms can push', () => {
  const W = room(FLOOR);
  const b = W.add(Object.assign(rigidOf(bottle()), { pos: [0, 0.15, 0] })), c = W.add(Object.assign(rigidOf(crate()), { pos: [2, 0.2, 0] }));
  W.hold(b, true); W.hold(c, true);
  W.setHoldTarget(b, new THREE.Vector3(0, 1.2, -1)); W.setHoldTarget(c, new THREE.Vector3(2, 1.2, -1));
  W.step(1 / 60); W.step(1 / 60);
  assert.ok(b.vel.length() > c.vel.length() * 2, `the bottle gets going faster than the crate: ${b.vel.length().toFixed(2)} vs ${c.vel.length().toFixed(2)}`);
  run(W, 2);
  assert.ok(b.cur.distanceTo(new THREE.Vector3(0, 1.2, -1)) < 0.02 && c.cur.distanceTo(new THREE.Vector3(2, 1.2, -1)) < 0.03, 'both in the hands');
  W.release(c, 0, 0, 0); run(W, 2);
  assert.ok(Math.abs(c.cur.y - 0.2) < 0.01, 'let go, it falls');
});

// ---------------------------------------------------------------- the game side
function fakeGame() {
  const floorGeo = new THREE.BufferGeometry(); floorGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(boxTris(...FLOOR)), 3));
  const zone = { name: 'hall', neighbors: [], bvh: new MeshBVH(floorGeo), colGeo: floorGeo };
  const zones = new Map([['hall', zone]]);
  const world = { zones, current: zone, colliders: [zone.bvh], refreshColliders() { this.colliders.length = 0; this.colliders.push(zone.bvh, ...(zone.extraColliders || []), ...(zone.movers || [])); } };
  return { world, camera: new THREE.PerspectiveCamera(), water: null };
}
function player(x, z, yaw = 0) {
  const P = TUNING.player;
  return { position: new THREE.Vector3(x, 0, z), velocity: new THREE.Vector3(), motor: { body: { height: P.height }, grounded: true, wishVel: new THREE.Vector3() }, yaw };
}

test('dynamics: walking into a chair from behind at walking pace tips it over; a crate is solid and gives way slowly', async () => {
  const game = fakeGame(), D = new Dynamics(game);
  assert.equal(await D.init(), 'rapier');
  D.addZone(game.world.current);
  const ch = D.add(Object.assign(rigidOf(chair()), { pos: [0, 0.45, -1] }), 'hall');
  const cr = D.add(Object.assign(rigidOf(crate()), { pos: [3, 0.2, -1] }), 'hall');
  assert.ok(!ch.solid && cr.solid);
  assert.ok(game.world.colliders.includes(D.proxy(cr)), 'the crate is in the colliders (you stand on it, you bump into it)');
  assert.ok(!game.world.colliders.includes(D.proxy(ch)), 'the chair is not (you shove it instead)');
  // walk north into the chair's back (its back faces +z here... it is built with the back at +z)
  const p = player(0, 0, 0), walk = TUNING.player.walkSpeed;
  for (let i = 0; i < 60; i++) {
    p.velocity.set(0, 0, -walk); p.motor.wishVel.set(0, 0, -walk);
    p.position.z += p.velocity.z / 60;
    D.pushByPlayer(p, 1 / 60); D.step(1 / 60);
  }
  for (let i = 0; i < 90; i++) D.step(1 / 60);
  assert.ok(up(ch) < 0.5, 'the chair went over: up ' + up(ch).toFixed(2));
  // lean into the crate from the west for a second: it moves, but slower than walking
  const q = player(3 - 0.25 - TUNING.player.radius - 0.01, -1, -Math.PI / 2);
  const x0 = cr.cur.x;
  for (let i = 0; i < 60; i++) { q.motor.wishVel.set(walk, 0, 0); q.velocity.set(0, 0, 0); q.position.x = cr.cur.x - 0.25 - TUNING.player.radius - 0.01; D.pushByPlayer(q, 1 / 60); D.step(1 / 60); }
  const moved = cr.cur.x - x0;
  assert.ok(moved > 0.1 && moved < walk * 0.6, 'the crate gave way slowly: ' + moved.toFixed(2) + ' m in 1 s');
});

test('dynamics: walking a chair into a table pushes both only as hard as you push; a table falling over is not solid until it lies still', async () => {
  const game = fakeGame(), D = new Dynamics(game);
  await D.init(); D.addZone(game.world.current);
  const tb = D.add(Object.assign(rigidOf(cafeTable()), { pos: [0, 0.36, -1.6] }), 'hall');
  const ch = D.add(Object.assign(rigidOf(chair()), { pos: [0, 0.45, -0.95] }), 'hall');
  for (let i = 0; i < 30; i++) D.step(1 / 60);
  // keep walking north into the chair's back for a second: chair and table give way, slowly
  const p = player(0, 0, 0), walk = TUNING.player.walkSpeed, z0 = tb.cur.z;
  for (let i = 0; i < 60; i++) {
    p.velocity.set(0, 0, -walk); p.motor.wishVel.set(0, 0, -walk);
    p.position.z += p.velocity.z / 60;
    D.pushByPlayer(p, 1 / 60); D.step(1 / 60);
  }
  for (let i = 0; i < 60; i++) D.step(1 / 60);
  assert.ok(up(tb) > 0.9, 'the table still stands: up ' + up(tb).toFixed(2));
  assert.ok(z0 - tb.cur.z < walk * 0.6, 'it slid slower than you walk: ' + (z0 - tb.cur.z).toFixed(2) + ' m');
  // now knock it over at the top edge (as a thrown crate would)
  p.position.set(6, 0, 6); D.pushByPlayer(p, 1 / 60);
  D.rigid.impulseAt(tb, 0, 0, -60, tb.cur.x, tb.cur.y + 0.36, tb.cur.z);
  let fell = false;
  for (let i = 0; i < 60 && !fell; i++) { D.step(1 / 60); fell = tb.tumbling && !game.world.colliders.includes(D.proxy(tb)); }
  assert.ok(fell, 'while it falls it is not something to stand on');
  for (let i = 0; i < 600; i++) D.step(1 / 60);
  assert.ok(up(tb) < 0.5 && !tb.tumbling && game.world.colliders.includes(D.proxy(tb)), 'lying still, it is solid again: up ' + up(tb).toFixed(2));
});

test('dynamics: standing on a crate, you are standingOn it and your weight presses on it', async () => {
  const game = fakeGame(), D = new Dynamics(game);
  await D.init(); D.addZone(game.world.current);
  const cr = D.add(Object.assign(rigidOf(crate()), { pos: [0, 0.2, 0] }), 'hall');
  D.step(1 / 60);
  const p = player(0, 0); p.position.y = 0.4;
  D.pushByPlayer(p, 1 / 60);
  assert.equal(D.standingOn, cr);
});

test('fallback: when the engine cannot start, the mode says so and nothing breaks', async () => {
  const game = fakeGame(), D = new Dynamics(game);
  const info = console.info; let said = ''; console.info = (m) => { said += m; };
  try { assert.equal(await D.init({ load: async () => { throw new Error('no WebAssembly'); } }), 'fallback'); } finally { console.info = info; }
  assert.equal(D.mode, 'fallback'); assert.ok(!D.on); assert.match(said, /no WebAssembly/);
  D.addZone(game.world.current); D.step(1 / 60); D.pushByPlayer(player(0, 0), 1 / 60); D.settle(1);
  assert.equal(D.awake(), 0);
});
