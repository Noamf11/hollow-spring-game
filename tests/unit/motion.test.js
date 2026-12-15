// Things that answer the player (docs/motion-b.md): the shove rule (src/physics/push.js), paper in
// the air (src/physics/aero.js, applied in rigid.js), the rings on the water and the pool's slow
// swirl (src/engine/water.js, water/bodies.js), and the stirred air (src/engine/air.js).
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { shove, lean } from '../../src/physics/push.js';
import { plateForce, pressureOffset, floorLift, AIR_DENSITY } from '../../src/physics/aero.js';
import { loadRapier, RigidWorld } from '../../src/physics/rigid.js';
import { sheet, hat, bottle, musicStand, umbrella, chair } from '../../src/world/kit/loose.js';
import { makeBody, currentAt } from '../../src/engine/water/bodies.js';
import { Water } from '../../src/engine/water.js';
import { Air, PUFFS } from '../../src/engine/air.js';
import { TUNING } from '../../src/tuning.js';

const P = TUNING.physics, mp = P.playerMass, walk = TUNING.player.walkSpeed, dt = 1 / 60;
const rigidOf = (desc) => { const { pieces, name, height, ...rigid } = desc; return rigid; };
const still = { velocityAt: (x, y, z, o) => { o[0] = o[1] = o[2] = 0; return o; } };

// ---- the shove rule ---------------------------------------------------------------------------
test('shove: a light thing takes the speed you bring, shared by mass; nothing when you move away', () => {
  assert.equal(shove(-1, 4, mp, 0.2, false, 10), 0);
  assert.equal(shove(0, 4, mp, 0.2, false, 10), 0);
  // the speed it leaves with: (1 + bounce) x your speed x your share of the pair's mass
  const dv = (m) => shove(walk, m, mp, P.pushBounce, false, 1e9) / m;
  assert.ok(Math.abs(dv(0.5) - walk * 1.2 * mp / (mp + 0.5)) < 1e-9);
  assert.ok(dv(0.5) > dv(4) && dv(4) > dv(11), 'the heavier, the slower it leaves');
  assert.ok(dv(0.5) > walk && dv(0.5) < walk * 1.25, 'a bottle leaves a little faster than you walk');
  // a page's gentler share
  assert.ok(Math.abs(shove(walk, 0.006, mp, 0.2, false, 1e9, 0.5) - 0.5 * shove(walk, 0.006, mp, 0.2, false, 1e9)) < 1e-12);
  // pushing (touching the frame before): only as hard as legs push in a frame
  assert.equal(shove(walk, 4, mp, 0.2, true, P.pushForce * dt), Math.min(shove(walk, 4, mp, 0.2, false, 1e9), P.pushForce * dt));
});

test('lean: a bump barely moves a heavy thing; leaning longer pushes harder, up to what legs can do', () => {
  const crate = 11, table = 35;
  assert.equal(lean(walk, 0, crate, mp, 0, P, dt), 0, 'the first moment of contact moves nothing');
  const early = lean(walk, 0, crate, mp, 0.15, P, dt), later = lean(walk, 0, crate, mp, 0.6, P, dt), full = lean(walk, 0, crate, mp, 5, P, dt);
  assert.ok(early < later && later < full, `${early} < ${later} < ${full}`);
  assert.ok(full <= P.pushForce * dt + 1e-12);
  // in a quarter second of bumping, the push stays below the crate's grip on the floor (it does not slide)
  const grip = 0.75 * crate * P.gravity * dt;
  assert.ok(lean(walk, 0, crate, mp, 0.25, P, dt) < grip, 'a quarter-second bump does not overcome friction');
  // it never pushes faster than a 70 kg person can shove that mass
  const target = (Math.min(walk, P.pushSpeed) * mp) / (mp + table);
  assert.equal(lean(walk, target, table, mp, 5, P, dt), 0);
  assert.ok(target < (Math.min(walk, P.pushSpeed) * mp) / (mp + crate), 'a table is shoved slower than a crate');
});

const { R } = await loadRapier();
function floorWorld() {
  const W = new RigidWorld(R);
  const g = new THREE.BoxGeometry(40, 1, 40, 5, 1, 5).translate(0, -0.5, 0).toNonIndexed();
  W.addStatic('floor', g.attributes.position.array);
  return W;
}
const up = (t) => 1 - 2 * (t.curQ.x * t.curQ.x + t.curQ.z * t.curQ.z);

test('the new loose things stand, lie and rest where they are put', () => {
  for (const [d, rot] of [[musicStand(), null], [hat(), null], [umbrella(), null], [sheet('music'), null], [sheet('programme'), null]]) {
    const W = floorWorld();
    const t = W.add(Object.assign(rigidOf(d), { pos: [0, d.height + 0.001, 0], rot }));
    for (let i = 0; i < 180; i++) W.step(dt, { air: still });
    assert.ok(Math.abs(t.cur.y - d.height) < 0.01 && up(t) > 0.99 && t.asleep, `${d.name}: y ${t.cur.y.toFixed(3)} up ${up(t).toFixed(3)} asleep ${t.asleep}`);
  }
});

// ---- paper in the air -------------------------------------------------------------------------
test('paper drag: square on it is a parachute, edge on a knife; the push acts toward the leading edge', () => {
  const f = [0, 0, 0];
  // air rising through a flat sheet (it falls) at 1 m/s: 0.5 rho cn A u², straight up
  const sq = plateForce(0, 1, 0, 0, 1, 0, 0.07, 1.2, 0.04, f);
  assert.equal(sq, 1);
  assert.ok(Math.abs(f[1] - 0.5 * AIR_DENSITY * 1.2 * 0.07) < 1e-9 && f[0] === 0 && f[2] === 0);
  // the same air along its face barely pushes
  const edge = [0, 0, 0]; plateForce(1, 0, 0, 0, 1, 0, 0.07, 1.2, 0.04, edge);
  assert.ok(Math.abs(edge[0]) < f[1] * 0.05 && edge[1] === 0);
  // a tilted sheet falling is pushed sideways as well as up: it glides
  const n = new THREE.Vector3(0.3, 1, 0).normalize(), g = [0, 0, 0];
  plateForce(0, 1.5, 0, n.x, n.y, n.z, 0.07, 1.2, 0.04, g);
  assert.ok(g[1] > 0 && g[0] > 0.1 * g[1], `glides sideways: ${g.map((v) => v.toFixed(3))}`);
  // centre of pressure: toward the edge the air arrives at, a quarter chord at a shallow angle,
  // the middle when the air meets it square on
  const o = [0, 0, 0];
  pressureOffset(-1, 0.05, 0, 0, 1, 0, 0.3, 0.05, o);   // the sheet moves +x: the air arrives at its +x edge
  assert.ok(o[0] > 0.06 && o[0] < 0.076, `leading edge offset ${o[0].toFixed(3)}`);
  pressureOffset(0, 1, 0, 0, 1, 0, 0.3, 1, o);
  assert.equal(Math.hypot(...o), 0);
  // a gust over a sheet lying flat lifts it; over one standing on edge, or one already falling, not
  assert.ok(floorLift(4, 1, 0, 0.07, 0.4) > 0.006 * P.gravity, 'a 4 m/s gust can lift a page');
  assert.equal(floorLift(4, 0.5, 0, 0.07, 0.4), 0);
  assert.equal(floorLift(4, 1, -1, 0.07, 0.4), 0);
});

test('paper flutters: dropped from 2 m it falls much slower than a bottle and drifts sideways; a gust slides it', () => {
  const drop = (d, rot) => {
    const W = floorWorld();
    const t = W.add(Object.assign(rigidOf(d), { pos: [0, 2, 0], rot }));
    let land = null, side = 0;
    for (let i = 0; i < 600 && land === null; i++) {
      W.step(dt, { air: still });
      side = Math.max(side, Math.hypot(t.cur.x, t.cur.z));
      if (t.cur.y < 0.2) land = (i + 1) * dt;      // (its middle 20 cm above the floor: landing)
    }
    return { land, side, t };
  };
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0.3, 0.2)).toArray();
  const page = drop(sheet('music'), tilt), ball = drop(bottle(), tilt);
  assert.ok(page.land > 1.5 * ball.land, `page ${page.land.toFixed(2)} s, bottle ${ball.land.toFixed(2)} s`);
  assert.ok(page.side > 0.15, `drifted ${page.side.toFixed(2)} m sideways`);
  // and never through the floor, however it lands (soft prediction, see rigid.js add())
  for (let k = 0; k < 12; k++) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(k * 0.27, k * 1.3, k * 0.11)).toArray();
    const r = drop(k % 2 ? sheet('music') : sheet('programme'), q);
    for (let i = 0; i < 120; i++) r.t.world.step(dt, { air: still });
    assert.ok(r.t.cur.y > 0, `sheet ${k} rests on the floor: y ${r.t.cur.y.toFixed(4)}`);
  }
  // a page at rest on the floor: still air leaves it asleep; a 4 m/s gust wakes it and slides it
  const W = floorWorld(), d = sheet('music');
  const t = W.add(Object.assign(rigidOf(d), { pos: [0, d.height + 0.0005, 0] }));
  for (let i = 0; i < 120; i++) W.step(dt, { air: still });
  assert.ok(t.asleep, 'resting page sleeps');
  const gust = { velocityAt: (x, y, z, o) => { o[0] = 4; o[1] = 0; o[2] = 0; return o; } };
  for (let i = 0; i < 120; i++) W.step(dt, { air: gust });
  assert.ok(t.cur.x > 0.3, `the gust slid it ${t.cur.x.toFixed(2)} m`);
});

// ---- water ------------------------------------------------------------------------------------
const POOL = { id: 'p', x0: -6, z0: -13, x1: 6, z1: 13, floorY: -2.4, level: -0.6, fullLevel: -0.13, emptyLevel: -2.5, caustics: 1 };
function fakeWater(audio = null) {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, 3000);
  camera.position.set(0, 1.0, 11);
  const game = { camera, world: { lamps: [] }, env: null, post: null, player: null, audio };
  const water = new Water(game);
  water.addZone({ name: 'z', group: { visible: true, add() {} }, waters: [Object.assign({}, POOL)] });
  water.update(dt);
  return water;
}

test('ripples: a ring spreads outward at its speed, fades with age and distance, and laps at the edge', () => {
  const played = [];
  const w = fakeWater({ play: (name, o) => played.push([name, o.pos.x, o.pos.z, o.volume]) });
  w.ripple(0, 11, 0.3, -0.004);                 // 2 m from the south edge (z = 13)
  const where = () => { let best = 0, at = 0; for (let d = 0.05; d < 6; d += 0.02) { const h = Math.abs(w.wavesAt('p', d, 11)[0] - 0.0015 * Math.sin(w.time * 0.9 + d * 1.3 + 11 * 0.7)); if (h > best) { best = h; at = d; } } return [at, best]; };
  for (let i = 0; i < 30; i++) w.update(dt);
  const [r1, h1] = where();
  for (let i = 0; i < 60; i++) w.update(dt);
  const [r2, h2] = where();
  assert.ok(r2 > r1 + 0.6 && r2 < r1 + 1.4, `the ring moved out ${r1.toFixed(2)} -> ${r2.toFixed(2)} m in 1 s`);
  assert.ok(h2 < h1, `and got lower ${h1.toFixed(5)} -> ${h2.toFixed(5)} m`);
  // it reached the south edge after about 2 s: one soft lap there
  for (let i = 0; i < 60; i++) w.update(dt);
  const laps = played.filter((p) => p[0] === 'waterLap');
  assert.equal(laps.length, 1, JSON.stringify(played));
  assert.ok(Math.abs(laps[0][2] - 13) < 1e-9 && Math.abs(laps[0][1]) < 1e-9, 'at the nearest edge');
  // a tiny ring far from the camera makes no sound
  w.ripple(0, -11, 0.1, -0.0006);
  for (let i = 0; i < 180; i++) w.update(dt);
  assert.equal(played.filter((p) => p[0] === 'waterLap').length, 1);
});

test('swirl: a pool can turn slowly round its middle, fastest half-way out, still at the middle and the walls', () => {
  const b = makeBody(Object.assign({}, POOL, { swirl: 0.03 })), o = [0, 0];
  assert.deepEqual(currentAt(b, 0, 0, o), [0, 0]);
  currentAt(b, 3.5, 0, o);                       // east of the middle: flowing south (clockwise from above)
  assert.ok(o[1] > 0.025 && Math.abs(o[0]) < 1e-9, `east ${o}`);
  currentAt(b, -3.5, 0, o);
  assert.ok(o[1] < -0.025, `west ${o}`);
  currentAt(b, 0, 7.5, o);                       // south: flowing west
  assert.ok(o[0] < -0.025, `south ${o}`);
  currentAt(b, 5.99, 0, o);
  assert.ok(Math.abs(o[1]) < 0.002, 'still at the wall');
  // with a current too: both
  const c = makeBody(Object.assign({}, POOL, { swirl: 0.03, current: [0.01, 0] }));
  assert.ok(Math.abs(currentAt(c, 0, 0, o)[0] - 0.01) < 1e-12);
  // without a swirl nothing changes
  assert.deepEqual(currentAt(makeBody(POOL), 3, 3, o), [0, 0]);
});

test('floats turn gently, each its own way, and a pushed float leaves rings', async () => {
  const { Dynamics } = await import('../../src/physics/dynamics.js');
  const W = new RigidWorld(R);
  const g = new THREE.BoxGeometry(40, 1, 40).translate(0, -3.5, 0).toNonIndexed();
  W.addStatic('floor', g.attributes.position.array);
  const pool = { queryInto(x, y, z, out) { out.id = 'p'; out.surfaceY = 0; out.floorY = -3; out.depth = -y; out.warm = false; out.current[0] = 0; out.current[1] = 0; return out; } };
  const P2 = Object.assign(rigidOf(chair()), { pos: [0, 0.1, 0] });
  const a = W.add(P2), b = W.add(Object.assign({}, P2, { pos: [3, 0.1, 0] }));
  const yaw = (t) => Math.atan2(2 * (t.curQ.w * t.curQ.y + t.curQ.x * t.curQ.z), 1 - 2 * (t.curQ.y * t.curQ.y + t.curQ.z * t.curQ.z));
  for (let i = 0; i < 180; i++) W.step(dt, { water: pool });
  const a0 = yaw(a), b0 = yaw(b);
  for (let i = 0; i < 1200; i++) W.step(dt, { water: pool });
  const da = yaw(a) - a0, db = yaw(b) - b0;
  assert.ok(Math.abs(da) > 0.05 && Math.abs(da) < 1.6, `turned ${da.toFixed(2)} rad in 20 s`);
  assert.ok(Math.abs(da - db) > 0.02, 'each its own way');
  // a float pushed along leaves rings (Dynamics hands them to water.ripple)
  const rings = [];
  const game = { world: null, camera: null, water: Object.assign({ ripple: (x, z, r, h) => rings.push(h) }, pool) };
  const D = new Dynamics(game); await D.init();
  D.addSolid('floor', new THREE.BoxGeometry(40, 1, 40).translate(0, -3.5, 0));
  const f = D.add(Object.assign(rigidOf(chair()), { pos: [0, 0.1, 0] }));
  for (let i = 0; i < 120; i++) D.step(dt);
  const quiet = rings.length;
  D.rigid.setVelocity(f, 1.5, 0, 0);
  for (let i = 0; i < 30; i++) D.step(dt);
  assert.equal(quiet, 0, 'a float at rest leaves no rings');
  assert.ok(rings.length >= 2 && rings.every((h) => h < 0), `pushed along: ${rings.length} rings`);
});

// ---- the air ----------------------------------------------------------------------------------
test('air: a walker pushes puffs along; the dust near them moves and rolls, far dust does not; they settle', () => {
  const player = { position: new THREE.Vector3(0, 0, 0), enabled: true };
  const game = { player, camera: new THREE.PerspectiveCamera(), freeCam: false, world: null };
  const air = new Air(game), o = [0, 0, 0], v = [0, 0, 0];
  air.update(dt);
  assert.equal(air.puffs.filter((p) => p.on).length, 0, 'standing still stirs nothing');
  for (let i = 0; i < 60; i++) { player.position.x += walk * dt; air.update(dt); }
  const n = air.puffs.filter((p) => p.on).length;
  assert.ok(n >= 3 && n <= PUFFS, `${n} puffs in 1 s of walking`);
  // a speck a little behind the walker's chest has been carried along the walk
  air.offsetAt(walk - 0.8, 1.0, 0.1, o);
  assert.ok(o[0] > 0.05, `carried ${o.map((x) => x.toFixed(3))}`);
  assert.ok(Math.abs(o[1]) + Math.abs(o[2]) > 0.005, 'and rolled');
  air.offsetAt(walk, 6, 5, o);
  assert.equal(Math.hypot(...o), 0, 'dust 5 m away is untouched');
  assert.ok(air.velocityAt(walk - 0.3, 1.0, 0, v)[0] > 0.3, 'the air there moves along');
  // standing still, the puffs settle and then are gone: the dust is the room's again
  for (let i = 0; i < Math.ceil(TUNING.air.life / dt) + 2; i++) air.update(dt);
  air.offsetAt(walk - 0.8, 1.0, 0.1, o);
  assert.equal(Math.hypot(...o), 0);
  assert.equal(air.puffs.filter((p) => p.on).length, 0);
  // a knock on the floor squeezes air outward
  air.knock(new THREE.Vector3(2, 0.1, 2), 5, 0.2);
  for (let i = 0; i < 20; i++) air.update(dt);
  air.offsetAt(2.4, 0.1, 2, o);
  assert.ok(o[0] > 0.01, `pushed out ${o[0].toFixed(3)}`);
  // the wind (when there is one) carries the dust and is the air's motion everywhere
  game.world = { windAt: (p, out) => { out.x = 1; out.y = 0; out.z = 0; return out; } };
  const x0 = air.windOff.x;
  for (let i = 0; i < 60; i++) air.update(dt);
  assert.ok(Math.abs(air.windOff.x - x0 - TUNING.air.dustWind) < 1e-6);
  assert.ok(Math.abs(air.velocityAt(-9, 9, 9, v)[0] - 1) < 1e-9);
  assert.ok(air.cost < 1, `update took ${air.cost.toFixed(3)} ms`);
});
