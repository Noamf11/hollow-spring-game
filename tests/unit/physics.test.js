// Collision of the player's capsule with the world (src/physics/). Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Body } from '../../src/physics/body.js';
import { pushOut, overlaps, capsuleAt, Contacts } from '../../src/physics/capsule.js';
import { findLedge } from '../../src/physics/ledge.js';
import { Motor } from '../../src/player/motor.js';
import { TUNING } from '../../src/tuning.js';

const P = TUNING.player;

// A little world made of boxes [x0, y0, z0, x1, y1, z1], plus optional raw triangles, as one BVH
// (like a zone's collision tree).
function world(boxes, tris = []) {
  const parts = boxes.map(([x0, y0, z0, x1, y1, z1]) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed().attributes.position.array);
  if (tris.length) parts.push(new Float32Array(tris));
  const n = parts.reduce((a, p) => a + p.length, 0), arr = new Float32Array(n);
  let o = 0; for (const p of parts) { arr.set(p, o); o += p.length; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  return new MeshBVH(g);
}
// A ramp rising toward -z from (x0..x1, y=0, z=z0) to (y=h, z=z1)
function ramp(x0, x1, z0, z1, h) { return [x0, 0, z0, x1, 0, z0, x1, h, z1, x0, 0, z0, x1, h, z1, x0, h, z1]; }

const FLOOR = [-30, -1, -30, 30, 0, 30];

test('pushOut lifts a capsule out of a floor and reports a floor contact', () => {
  const bvh = world([FLOOR]);
  const seg = capsuleAt(new THREE.Vector3(0, -0.1, 0), 0.3, 1.75);
  const c = new Contacts();
  pushOut([bvh], seg, 0.3, { vertical: true, contacts: c });
  assert.ok(Math.abs(seg.start.y - 0.3) < 1e-4, 'bottom sphere rests on the floor');
  assert.ok(c.hasGround());
  assert.equal(overlaps([bvh], seg, 0.3), false);
});

test('a capsule falling at max speed never passes through a floor (60, 30 and 20 fps)', () => {
  for (const thick of [1, 0.02]) {
    const bvh = world([[-5, -thick, -5, 5, 0, 5]]);
    for (const dt of [1 / 60, 1 / 30, 1 / 20]) {
      const m = new Motor({ colliders: () => [bvh] });
      m.teleport(0, 40, 0); m.velocity.y = -P.maxFallSpeed;
      let lowest = Infinity;
      for (let i = 0; i < 200; i++) { m.step(dt, {}); lowest = Math.min(lowest, m.position.y); }
      assert.ok(lowest > -1e-3, `floor ${thick} m thick, dt ${dt.toFixed(3)}: lowest feet ${lowest}`);
      assert.equal(m.grounded, true);
    }
  }
});

test('sliding along a wall keeps the motion that goes along it', () => {
  const bvh = world([FLOOR, [-10, 0, -2.3, 10, 3, -2]]);   // wall face at z = -2
  const b = new Body({ colliders: () => [bvh] });
  b.feet.set(0, 0, -1.6);
  b.move(1, 0, -1, { vertical: true });                       // diagonally into the wall
  assert.ok(b.feet.z >= -2 + 0.3 - 1e-3, `stays out of the wall (z ${b.feet.z})`);
  assert.ok(b.feet.x > 0.9, `slides along it (x ${b.feet.x})`);
});

test('walking up a 0.24 m step works, a 0.5 m step blocks, and the eye path has no jump bigger than the step', () => {
  const bvh = world([FLOOR, [-2, 0, -4, 2, 0.24, -3], [4, 0, -4, 8, 0.5, -3]]);
  const m = new Motor({ colliders: () => [bvh] });
  m.teleport(0, 0, -2, 0);
  let maxJump = 0, last = 0;
  for (let i = 0; i < 60 && m.position.z > -3.5; i++) { m.step(1 / 60, { forward: 1 }); maxJump = Math.max(maxJump, m.position.y - last); last = m.position.y; }
  assert.ok(Math.abs(m.position.y - 0.24) < 1e-3 && m.position.z <= -3.5, `on the step (${m.position.toArray()})`);
  assert.ok(maxJump < 0.2, `rolls up gradually (largest rise in one frame ${maxJump.toFixed(3)})`);
  const n = new Motor({ colliders: () => [bvh] });
  n.teleport(6, 0, -2, 0);
  for (let i = 0; i < 60; i++) n.step(1 / 60, { forward: 1 });
  assert.ok(n.position.y < 0.01 && n.position.z > -2.71, 'a knee-high block stops you');
});

test('standing on a 30 degree ramp does not slide; a 60 degree slope is not ground', () => {
  const bvh = world([FLOOR], [...ramp(-2, 2, 0, -3, 3 * Math.tan(30 * Math.PI / 180)), ...ramp(6, 10, 0, -2, 2 * Math.tan(60 * Math.PI / 180))]);
  const m = new Motor({ colliders: () => [bvh] });
  m.teleport(0, 1.2, -1.5, 0);
  for (let i = 0; i < 20; i++) m.step(1 / 60, {});
  const p0 = m.position.clone();
  for (let i = 0; i < 180; i++) m.step(1 / 60, {});
  assert.ok(m.grounded && p0.distanceTo(m.position) < 0.01, `stays put (moved ${p0.distanceTo(m.position).toFixed(4)} m)`);
  const s = new Motor({ colliders: () => [bvh] });
  s.teleport(8, 0, 0.5, 0);
  for (let i = 0; i < 90; i++) s.step(1 / 60, { forward: 1 });
  assert.ok(s.position.y < 0.5, `cannot walk up a 60 degree slope (feet at ${s.position.y.toFixed(2)})`);
});

test('head bump: jumping under a low ceiling stops the rise without sinking into it', () => {
  const bvh = world([FLOOR, [-3, 2.2, -3, 3, 2.5, 3]]);
  const m = new Motor({ colliders: () => [bvh] });
  m.teleport(0, 0, 0);
  m.step(1 / 60, { jump: true, jumpPressed: true });
  let top = 0;
  for (let i = 0; i < 60; i++) { m.step(1 / 60, { jump: true }); top = Math.max(top, m.position.y + m.height); }
  assert.ok(top <= 2.2 + 1e-3, `head stays below the ceiling (top ${top.toFixed(4)})`);
  assert.ok(m.grounded, 'and lands again');
});

test('crouching under a low ceiling: you stay crouched until there is room', () => {
  const bvh = world([FLOOR, [-1, 1.3, -6, 1, 1.6, -3]]);
  const m = new Motor({ colliders: () => [bvh] });
  m.teleport(0, 0, -1, 0);
  for (let i = 0; i < 30; i++) m.step(1 / 60, { crouch: true });
  assert.ok(m.crouched && m.height <= P.crouchHeight + 1e-6);
  for (let i = 0; i < 110; i++) m.step(1 / 60, { crouch: true, forward: 1 });  // crawl under
  assert.ok(m.position.z < -3.3, 'crawled under');
  for (let i = 0; i < 30; i++) m.step(1 / 60, {});                             // let go of crouch
  assert.ok(m.crouched && m.height < 1.3, `cannot stand up (height ${m.height})`);
  for (let i = 0; i < 150; i++) m.step(1 / 60, { forward: 1 });
  for (let i = 0; i < 30; i++) m.step(1 / 60, {});
  assert.ok(m.position.z < -6.3, `walked out from under (z ${m.position.z.toFixed(2)})`);
  assert.ok(!m.crouched && m.height === P.height, 'stands up once out');
});

test('findLedge sees a wide ledge, a narrow rim and a railing for what they are', () => {
  const bvh = world([FLOOR, [-2, 0, -3, 2, 1.2, -1],          // block: top 1.2 m, face at z = -1
    [5, 0, -1.35, 9, 0.55, -1],                                 // rim: 0.35 m deep
    [12, 0, -1.08, 16, 1.08, -1]]);                             // railing: 8 cm thick, 1.08 m high
  const o = { radius: 0.3, height: P.height, crouchHeight: P.crouchHeight, minH: P.mantleMin, maxH: P.mantleReach, reach: 0.8 };
  const N = new THREE.Vector3(0, 0, -1);
  const a = findLedge([bvh], new THREE.Vector3(0, 0, -0.7), N, o);
  assert.ok(a && a.kind === 'mantle' && Math.abs(a.top - 1.2) < 1e-3 && Math.abs(a.edge - 0.3) < 0.01 && a.stand && a.to.z < -1.3);
  const b = findLedge([bvh], new THREE.Vector3(7, 0, -0.7), N, o);
  assert.ok(b && b.kind === 'mantle' && Math.abs(b.to.z + 1.175) < 0.03, `stands on the middle of the rim (${b && b.to.z})`);
  const c = findLedge([bvh], new THREE.Vector3(14, 0, -0.7), N, o);
  assert.ok(c && c.kind === 'vault' && c.to.z < -1.3 && Math.abs(c.to.y) < 0.01, 'vaults over the railing to the floor behind');
  assert.equal(findLedge([bvh], new THREE.Vector3(0, 0, 3), N, o), null, 'nothing within reach');
});

test('hanging past an edge on one corner: you slip off instead of standing in the air', () => {
  const bvh = world([[-30, -2, -30, 30, -1, 30], [-2, -1, -2, 2, 0, 2]]);   // a 1 m block on a lower floor
  const m = new Motor({ colliders: () => [bvh] });
  m.teleport(2.27, 0.2, 0, 0);                  // center 27 cm past the block's east edge
  for (let i = 0; i < 90; i++) m.step(1 / 60, {});
  assert.ok(m.position.y < -0.9, `slipped down to the lower floor (feet at ${m.position.y.toFixed(2)})`);
  const n = new Motor({ colliders: () => [bvh] });
  n.teleport(2.1, 0.2, 0, 0);                   // center 10 cm past: the rounded foot still stands
  for (let i = 0; i < 90; i++) n.step(1 / 60, {});
  assert.ok(Math.abs(n.position.y) < 0.03 && n.grounded, `stands at the edge (feet at ${n.position.y.toFixed(3)})`);
});
