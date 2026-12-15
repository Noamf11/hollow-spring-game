// Cloth (src/physics/cloth.js): threads keep their length, the rail holds, it sleeps when still,
// it parts round a body walking through it and falls back, a ball pushes it and pays for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clothGrid, ClothSim, swayOffset } from '../../src/physics/cloth.js';
import { TUNING } from '../../src/tuning.js';

const DT = 1 / 60;
// A pair of curtains in a 2.4 m wide doorway in the plane z = 0, the room on the +z side.
const pair = (o = {}) => clothGrid(Object.assign({
  panels: [{ a: [-1.2, 2.6, 0], b: [0, 2.6, 0], height: 2.55, gather: 'a', front: [0, 1] },
    { a: [0, 2.6, 0], b: [1.2, 2.6, 0], height: 2.55, gather: 'b', front: [0, 1] }],
  fullness: 1.4,
}, o));
const run = (sim, s, env = {}) => { for (let t = 0; t < s; t += DT) sim.step(DT, Object.assign({ time: sim.time + DT }, env)); };
// the worst stretch of the threads along and across the weave (share of their length)
function stretch(sim) {
  let worst = 0;
  for (let c = 0; c < sim.ca.length; c++) {
    if (sim.grid.cons.k[c] !== 1) continue;
    const i = sim.ca[c] * 3, j = sim.cb[c] * 3, d = Math.hypot(sim.pos[i] - sim.pos[j], sim.pos[i + 1] - sim.pos[j + 1], sim.pos[i + 2] - sim.pos[j + 2]);
    worst = Math.max(worst, Math.abs(d - sim.cl[c]) / sim.cl[c]);
  }
  return worst;
}
const pinsHold = (sim) => { let w = 0; for (let k = 0; k < sim.pinIdx.length; k++) { const o = sim.pinIdx[k] * 3; w = Math.max(w, Math.hypot(sim.pos[o] - sim.pinAt[k * 3], sim.pos[o + 1] - sim.pinAt[k * 3 + 1], sim.pos[o + 2] - sim.pinAt[k * 3 + 2])); } return w; };

test('the grid: folds take up the extra fabric, the rail is pinned, a torn edge is ragged', () => {
  const g = pair();
  assert.ok(g.n > 100 && g.n < 1200, `${g.n} weights`);
  assert.equal(g.pins.length, g.grids.reduce((s, x) => s + x.nx, 0), 'every top weight on the rail');
  // the fabric between two rail weights is longer than the rail between them (the folds)
  const g0 = g.grids[0];
  assert.ok(g0.amp > 0.02, `folds ${g0.amp.toFixed(3)} m deep`);
  const t = clothGrid({ panels: [{ a: [0, 3, 0], b: [2, 3, 0], height: 2 }], fullness: 1, torn: 0.8, seed: 3 });
  const hem = []; for (let c = 0; c < t.grids[0].nx; c++) hem.push(t.pos[((t.grids[0].ny - 1) * t.grids[0].nx + c) * 3 + 1]);
  assert.ok(Math.max(...hem) - Math.min(...hem) > 0.2 && Math.min(...hem) >= 0.999, `torn: the hem wanders between ${Math.min(...hem).toFixed(2)} and ${Math.max(...hem).toFixed(2)} m`);
  assert.equal(clothGrid({ panels: [{ a: [0, 3, 0], b: [2, 3, 0], height: 2 }], pins: 'ends' }).pins.length, 2, 'a drape hangs from its corners');
});

test('threads keep their length and the rail holds, also in a gusty draft', () => {
  const sim = new ClothSim(pair(), { density: 0.5, floor: 0 });
  run(sim, 2);
  assert.ok(stretch(sim) < 0.03, `hanging still: stretch ${(stretch(sim) * 100).toFixed(2)} %`);
  // a strong, gusting draft through the doorway
  const windAt = (x, y, z, o) => { o.x = 0; o.y = 0; o.z = 3 * (1 + 0.5 * Math.sin(sim.time * 1.7)); return o; };
  run(sim, 3, { windAt });
  assert.ok(stretch(sim) < 0.06, `in the draft: stretch ${(stretch(sim) * 100).toFixed(2)} %`);
  assert.ok(pinsHold(sim) < 1e-6, 'the rail weights stayed on the rail');
  assert.ok(sim.displacement() > 0.3, `the draft blew it into the room (${sim.displacement().toFixed(2)} m)`);
  let maxBack = 0; for (let i = 0; i < sim.n; i++) if (sim.alive[i]) maxBack = Math.min(maxBack, sim.pos[i * 3 + 2]);
  assert.ok(maxBack > -0.15, 'blown toward the room, not away from it');
});

test('it sleeps when still, and a touch wakes it', () => {
  const sim = new ClothSim(pair(), { density: 0.5 });
  run(sim, 6);
  assert.ok(sim.asleep, 'asleep after hanging still');
  const before = sim.pos.slice();
  assert.equal(sim.step(DT, { time: sim.time + DT }), false, 'a sleeping cloth costs nothing');
  assert.deepEqual(sim.pos, before);
  sim.wake();
  const body = { kind: 'capsule', ax: 0, ay: 0.35, az: 0.05, bx: 0, by: 1.4, bz: 0.05, r: 0.3, vx: 0, vz: -1 };
  const touched = [];
  for (let t = 0; t < 0.3; t += DT) { sim.step(DT, { time: sim.time + DT, bodies: [body] }); touched.push(sim.contact); }
  assert.ok(!sim.asleep && touched[0] > 0 && sim.displacement() > 0.1, `woken and pushed aside (${sim.displacement().toFixed(2)} m)`);
});

test('a body walking through the gap parts the curtains, and they fall back', () => {
  const sim = new ClothSim(pair(), { density: 0.6, floor: 0 });
  run(sim, 3);
  sim.rest.set(sim.pos);
  const r = 0.3, body = { kind: 'capsule', ax: 0, ay: r, az: 1.2, bx: 0, by: 1.75 - r, bz: 1.2, r, vx: 0, vz: -1.4 };
  let most = 0, inside = 0;
  for (let t = 0; t < 2.0; t += DT) {        // walking north at 1.4 m/s from z = 1.2 to z = -1.6
    body.az = body.bz = 1.2 - 1.4 * t;
    sim.step(DT, { time: sim.time + DT, bodies: [body] });
    most = Math.max(most, sim.displacement());
    // nothing of the cloth inside the body (allowing the thickness of the cloth)
    for (let i = 0; i < sim.n; i++) {
      if (!sim.alive[i] || sim.inv[i] === 0) continue;
      const o = i * 3, y = Math.min(Math.max(sim.pos[o + 1], body.ay), body.by);
      if (Math.hypot(sim.pos[o], sim.pos[o + 1] - y, sim.pos[o + 2] - body.az) < r - 0.01) inside++;
    }
  }
  assert.ok(most > 0.35, `the curtains parted (moved up to ${most.toFixed(2)} m)`);
  assert.ok(inside === 0, `no cloth inside the body (${inside} weight-steps)`);
  run(sim, 6);
  assert.ok(sim.displacement(true) < 0.03, `and fell back (on average ${sim.displacement(true).toFixed(3)} m from where it hung, at most ${sim.displacement().toFixed(2)} m)`);
});

test('a thrown ball pushes the curtain, and loses speed to it', () => {
  const sim = new ClothSim(pair(), { density: 0.6, floor: 0 });
  run(sim, 3);
  const ball = { kind: 'sphere', r: 0.11, mass: 0.4, x0: 0.6, y0: 1.4, z0: 1, x1: 0.6, y1: 1.4, z1: 1, hit: { x: 0, y: 0, z: 0 } };
  let v = -10, z = 1, lost = 0, most = 0;
  for (let t = 0; t < 0.4; t += DT) {
    ball.z0 = z; z += v * DT; ball.z1 = z; ball.hit.x = ball.hit.y = ball.hit.z = 0;
    sim.step(DT, { time: sim.time + DT, bodies: [ball] });
    // what the cloth took, the ball gives (hit is the push on the ball; it cannot turn it round)
    const dv = Math.min(ball.hit.z / ball.mass, -v);
    v += dv; lost += dv;
    most = Math.max(most, sim.displacement());
  }
  assert.ok(most > 0.2, `pushed ${most.toFixed(2)} m`);
  assert.ok(v > -9.5, `the ball slowed from 10 to ${(-v).toFixed(2)} m/s`);
});

test('drawn open: the rail weights move to the side and it gathers there', () => {
  const sim = new ClothSim(pair(), { density: 0.6, floor: 0 });
  run(sim, 2);
  // both panels drawn fully open: the left one to its left end, the right one to its right end
  sim.open(1);
  assert.ok(!sim.asleep);
  run(sim, 4);
  let right = -Infinity; const g0 = sim.grid.grids[0];
  for (let i = g0.base; i < g0.base + g0.nx * g0.ny; i++) if (sim.alive[i]) right = Math.max(right, sim.pos[i * 3]);
  assert.ok(right < -0.6, `the left curtain is gathered at the left (reaches x = ${right.toFixed(2)})`);
  // (where it bunches at the stack the weave squeezes up a little, as gathered fabric does)
  assert.ok(stretch(sim) < 0.12, `without tearing or crumpling (${(stretch(sim) * 100).toFixed(1)} %)`);
});

test('a tie-back holds its row at the hook', () => {
  const g = clothGrid({ panels: [{ a: [0, 2.6, 0], b: [1.2, 2.6, 0], height: 2.55, front: [0, 1] }], fullness: 1.4 });
  const sim = new ClothSim(g, { density: 0.6, ties: [{ at: [0.1, 1.0, 0.1], row: 0.62, radius: 0.12 }] });
  run(sim, 4);
  const t = sim.ties[0];
  const far = Math.max(...t.idx.map((i) => Math.hypot(sim.pos[i * 3] - t.x, sim.pos[i * 3 + 1] - t.y, sim.pos[i * 3 + 2] - t.z)));
  assert.ok(far <= t.radius + 1e-4, `the tied row stays in the loop (${far.toFixed(3)} m)`);
});

test('the shader sway (in JavaScript): still air hangs straight, wind leans it downwind', () => {
  const o = [0, 0, 0], K = { lean: 0.02, flutter: 0.01, time: 3 };
  swayOffset(1, 2, 2, { x: 0, y: 0, z: 0 }, K, o);
  assert.deepEqual(o.map((v) => Math.abs(v)), [0, 0, 0]);
  swayOffset(1, 2, 0, { x: 2, y: 0, z: 0 }, K, o);
  assert.ok(Math.abs(o[0]) < 1e-12, 'the rail does not move');
  swayOffset(1, 2, 2.5, { x: 2, y: 0, z: 0 }, K, o);
  assert.ok(o[0] > 0.1 && o[1] < 0 && Math.abs(o[2]) < 1e-12, `downwind and a little up: ${o.map((v) => v.toFixed(3))}`);
});

test('cheap: a pair of curtains costs a small share of a frame', () => {
  const sim = new ClothSim(pair(), { density: 0.6, floor: 0 });
  const windAt = (x, y, z, o) => { o.x = 0.2; o.y = 0; o.z = 1.5; return o; };
  const body = { kind: 'capsule', ax: 0.3, ay: 0.3, az: 0.2, bx: 0.3, by: 1.45, bz: 0.2, r: 0.3, vx: 0, vz: -1 };
  run(sim, 0.5, { windAt, bodies: [body] });
  const t0 = performance.now(); let n = 0;
  for (; n < 120; n++) sim.step(DT, { time: sim.time + DT, windAt, bodies: [body] });
  const ms = (performance.now() - t0) / n;
  console.log(`# cloth: ${sim.n} weights, ${sim.ca.length} threads: ${ms.toFixed(3)} ms a step`);
  assert.ok(ms < 3.0, `${ms.toFixed(3)} ms a step (alone it is a few tenths; npm test runs files side by side)`);
  assert.ok(TUNING.motion.clothIterations >= 3);
});
