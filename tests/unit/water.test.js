// The rules of water (run with: npm test). The pools here are copies of the great hall's two:
// a 12 x 26 m pool whose floor slopes from 2.4 m deep (north, z = -13) to 1.2 m (south, z = 13),
// and the small warm basin on the dais.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeBody, floorAt, isEmpty, setLevel, stepBody, queryBodies } from '../../src/engine/water/bodies.js';
import { Water } from '../../src/engine/water.js';
import { GU } from '../../src/engine/materials.js';

const POOL = { id: 'greatPool', x0: -6, z0: -13, x1: 6, z1: 13, floorY: -2.4, level: -1.15, fullLevel: -0.13, emptyLevel: -2.5, caustics: 1,
  slope: { axis: 'z', y0: -2.4, y1: -1.2 }, murk: 0.55 };
const BASIN = { id: 'hotBasin', x0: -2.9, z0: -20.7, x1: 2.9, z1: -17.2, floorY: 0.5, level: 0.62, fullLevel: 0.9, emptyLevel: 0.45, caustics: 0.6, warm: true };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// A game with just enough in it for the water's rules (no graphics card in Node).
function fakeGame() {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, 3000);
  camera.position.set(0, 1.62, 19);
  const zone = { name: 'greatHall', group: { visible: true, add() {} }, waters: [Object.assign({}, POOL), Object.assign({}, BASIN)] };
  return { game: { camera, world: { lamps: [] }, env: null, post: null, player: null, audio: null }, zone };
}

test('query: inside a pool gives its surface, outside gives null', () => {
  const bodies = [makeBody(POOL), makeBody(BASIN)];
  const q = queryBodies(bodies, 0, -2, 0);
  assert.equal(q.id, 'greatPool');
  assert.equal(q.surfaceY, -1.15);
  assert.ok(near(q.depth, -1.15 - -2), 'depth is surface minus y');
  assert.equal(q.warm, false);
  assert.deepEqual(q.current, [0, 0]);
  assert.ok(queryBodies(bodies, 0, 5, 0).depth < 0, 'above the surface the depth is negative');
  assert.equal(queryBodies(bodies, 6.01, -2, 0), null, 'just past the east wall');
  assert.equal(queryBodies(bodies, 0, -2, -13.5), null, 'north of the pool');
  assert.equal(queryBodies(bodies, 9, 0, 0), null, 'on the hall floor');
  const w = queryBodies(bodies, 1, 0.55, -19);
  assert.equal(w.id, 'hotBasin'); assert.equal(w.warm, true); assert.equal(w.floorY, 0.5);
});

test('query: the floor slopes from the deep north end to the shallow south end', () => {
  const b = makeBody(POOL);
  assert.ok(near(floorAt(b, 0, -13), -2.4));
  assert.ok(near(floorAt(b, 0, 13), -1.2));
  assert.ok(near(floorAt(b, 3, 0), -1.8));
  assert.ok(near(queryBodies([b], -5, -1.5, 6.5).floorY, -1.5));
  // a flat basin is flat everywhere
  const f = makeBody(BASIN);
  assert.equal(floorAt(f, -2, -20), 0.5); assert.equal(floorAt(f, 2.8, -17.3), 0.5);
});

test('query: an empty pool is no water at all', () => {
  const b = makeBody(POOL);
  setLevel(b, -50, 0);                     // asking for less than empty stops at empty
  assert.equal(b.level, POOL.emptyLevel);
  assert.ok(isEmpty(b));
  assert.equal(queryBodies([b], 0, -2.45, -12), null);
  setLevel(b, 50, 0);                      // and more than full stops at full
  assert.equal(b.level, POOL.fullLevel);
  assert.equal(queryBodies([b], 0, -1, 0).surfaceY, POOL.fullLevel);
});

test('level animation: eases from start to target in exactly the given time', () => {
  const b = makeBody(POOL);
  setLevel(b, -0.15, 4);
  assert.equal(b.level, -1.15, 'nothing moves before time passes');
  const dt = 1 / 60;
  for (let i = 0; i < 120; i++) stepBody(b, dt);      // 2 s: half the time
  assert.ok(near(b.level, -0.65, 1e-6), 'halfway at half time (the easing is symmetric): ' + b.level);
  stepBody(b, 1);                                      // 3 s
  assert.ok(b.level > -0.65 && b.level < -0.15);
  assert.ok(stepBody(b, 0.5), 'still moving at 3.5 s');
  stepBody(b, 0.5);                                    // 4 s
  assert.equal(b.level, -0.15);
  assert.equal(stepBody(b, 1), false, 'stopped');
  assert.equal(b.level, -0.15);
  // easing: slow start
  const c = makeBody(POOL); setLevel(c, -0.15, 4); stepBody(c, 0.4);
  assert.ok(c.level - -1.15 < (1 / 10) * 1.0, 'the first tenth of the time moves well under a tenth of the way');
});

test('Water class keeps the contract without a graphics card', () => {
  const { game, zone } = fakeGame();
  const water = new Water(game);
  water.addZone(zone);
  water.update(1 / 60);
  assert.equal(water.hasSurfaces, true);
  assert.equal(water.query(0, -2, 0).id, 'greatPool');
  assert.equal(water.query(20, 0, 0), null);
  // the caustics data for the shaders: both pools, nearest first, the rest zeroed
  const A = GU.uPoolA.v, B = GU.uPoolB.v;   // (stored as 32-bit floats, like the GPU's)
  assert.deepEqual([A[0].x, A[0].y, A[0].z, A[0].w], [-6, -13, 6, 13]);
  assert.equal(B[0].x, Math.fround(-1.15)); assert.ok(B[0].z > 0 && B[0].w > 0);
  assert.equal(A[1].x, Math.fround(-2.9));
  assert.equal(B[2].z + B[2].w + B[3].z + B[3].w, 0);
  // levels animate through update(dt), and an empty pool disappears from query and caustics
  water.setLevel('greatPool', -9, 2);
  for (let i = 0; i < 60; i++) water.update(1 / 60);
  assert.ok(water.getLevel('greatPool') < -1.15 && water.getLevel('greatPool') > -2.5);
  for (let i = 0; i < 61; i++) water.update(1 / 60);
  assert.equal(water.getLevel('greatPool'), -2.5);
  assert.equal(water.query(0, -2.45, -12), null);
  assert.deepEqual([A[0].x, A[0].y], [-2.9, -20.7].map(Math.fround), 'only the basin is left');
  water.splash(0, 0.62, -19, 1);           // no graphics card: must not throw
  water.setLevel('nope', 1, 1);            // unknown ids are ignored
  assert.equal(water.getLevel('nope'), null);
});

// The mirror is only worth a second picture of the room when the pool is on screen: screenRect
// says where the pool's rectangle shows up, or null when it does not.
test('screenRect finds the pool on screen, and nothing when it is behind you', async () => {
  const { screenRect } = await import('../../src/engine/water/mirror.js');
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, 3000);
  const rectOf = (pos, look) => {
    cam.position.set(...pos); cam.lookAt(...look); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const out = [0, 0, 0, 0];
    return screenRect(cam.matrixWorldInverse, cam.projectionMatrix, cam.near, -6, -13, 6, 13, -1.15, out);
  };
  // from the south end, looking down the pool: on screen, inside -1..1, wider than tall
  const r = rectOf([0, 1.62, 19], [0, -1, 0]);
  assert.ok(r, 'pool ahead is on screen');
  assert.ok(r[0] >= -1 && r[2] <= 1 && r[1] >= -1 && r[3] <= 1 && r[0] < r[2] && r[1] < r[3]);
  // the same spot, looking away from the pool: off screen
  assert.equal(rectOf([0, 1.62, 19], [0, 1.62, 40]), null);
  // looking straight up at the vault from beside the pool: off screen
  assert.equal(rectOf([0, 1.4, 4], [0, 12, 4.01]), null);
  // standing at the edge, the pool runs under your feet and behind you: still found, and
  // reaching the bottom of the screen
  const u = rectOf([0, 1.62, 13.3], [0, 0, 5]);
  assert.ok(u && u[1] === -1);
});

// The great pool starts half murky: the look must already be mostly the algae green, and it
// changes smoothly from clear (0) to murky (1).
test('murk turns the water green smoothly', () => {
  const water = new Water(fakeGame());
  const b = { warm: false, murk: 0, _absorb: null };
  const at = (m) => { b.murk = m; water._look(b); return { a: b._absorb.slice(), s: b._scatter.slice() }; };
  const clear = at(0), half = at(0.55), murky = at(1);
  assert.ok(clear.s[2] > clear.s[0], 'clear water sends back blue, not red');
  assert.ok(half.s[1] > half.s[2] && half.s[1] > half.s[0], 'half murky water glows green');
  assert.ok(half.a[1] < half.a[0] && half.a[1] < half.a[2], 'green gets through best');
  for (let i = 0; i < 3; i++) assert.ok(clear.a[i] <= half.a[i] && half.a[i] <= murky.a[i], 'more murk, more absorption');
  // through 1 m of half murky water (light goes down and back up, about 2 m) the floor still shows
  assert.ok(Math.exp(-(half.a[1] + 0.55 * 0.3) * 2) > 0.2);
});

// The flooded stalls of the Kursaal: one sheet of water over a raked floor that levels out at
// both ends, with the orchestra pit 2 m deeper than the floor around it.
test('query: a raked floor slopes only between from and to, and a pit is deeper', () => {
  const STALLS = { id: 'stalls', x0: -12, z0: -113, x1: 12, z1: -87, floorY: -2.2, level: -0.25, caustics: 0.6,
    slope: { axis: 'z', y0: -2.2, y1: -0.4, from: -109, to: -87.6 }, pits: [{ x0: -7, z0: -113, x1: 7, z1: -109, floorY: -4.2 }] };
  const b = makeBody(STALLS);
  assert.ok(near(floorAt(b, 0, -87.2), -0.4));                      // behind the last row: level
  assert.ok(Math.abs(floorAt(b, 3, -98.3) - -1.3) < 1e-9);          // half way down the rake
  assert.ok(near(floorAt(b, 10, -111), -2.2));                      // beside the pit: the front of the stalls
  assert.equal(floorAt(b, 0, -111), -4.2);                          // in the pit
  const q = queryBodies([b], 0, -3, -112);
  assert.equal(q.floorY, -4.2); assert.ok(Math.abs(q.depth - 2.75) < 1e-9);
  // an old definition without from / to still slopes over the whole pool
  const old = makeBody(POOL);
  assert.equal(floorAt(old, 0, -13), -2.4); assert.equal(floorAt(old, 0, 13), -1.2);
});
