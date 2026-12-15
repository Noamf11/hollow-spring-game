import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Bodies } from '../../src/play/bodies.js';

// A 20 x 20 m floor at y = 0 with a wall at x = 3 (both as one collision mesh, like a zone's).
function room() {
  const floor = new THREE.BoxGeometry(20, 1, 20).translate(0, -0.5, 0);
  const wall = new THREE.BoxGeometry(0.4, 4, 20).translate(3.2, 2, 0);
  const pos = [...floor.toNonIndexed().attributes.position.array, ...wall.toNonIndexed().attributes.position.array];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return [new MeshBVH(g)];
}
const run = (bodies, cols, seconds, water = null, hooks) => { for (let t = 0; t < seconds; t += 1 / 60) bodies.update(1 / 60, cols, water, hooks); };

test('a dropped ball comes to rest on the floor, not in it', () => {
  const B = new Bodies(), cols = room();
  const b = B.add({ pos: [0, 2, 0], radius: 0.2 });
  let impacts = 0;
  run(B, cols, 4, null, { onImpact: () => impacts++ });
  assert.ok(Math.abs(b.pos.y - 0.2) < 0.01, 'rests at its radius, y = ' + b.pos.y);
  assert.ok(b.vel.length() < 0.05);
  assert.ok(impacts >= 1, 'hit the floor at least once');
});

test('a bouncy ball bounces, a dead one does not', () => {
  const peak = (bounce) => {
    const B = new Bodies(), cols = room(), b = B.add({ pos: [0, 2, 0], radius: 0.2, bounce, airDrag: 0 });
    let hitFloor = false, best = 0;
    for (let t = 0; t < 3; t += 1 / 60) { B.update(1 / 60, cols); if (b.pos.y < 0.21) hitFloor = true; else if (hitFloor) best = Math.max(best, b.pos.y); }
    return best;
  };
  const high = peak(0.8), low = peak(0.0);
  assert.ok(high > 1.0, 'bouncy ball rises again: ' + high);
  assert.ok(low < 0.25, 'dead ball stays down: ' + low);
});

test('a fast ball cannot pass through a wall', () => {
  const B = new Bodies(), cols = room();
  const b = B.add({ pos: [0, 1, 0], radius: 0.11 });
  b.vel.set(30, 0, 0);
  run(B, cols, 1);
  assert.ok(b.pos.x < 3.0 - 0.1, 'stays on this side, x = ' + b.pos.x);
});

test('a beach ball floats, a heavy ball sinks', () => {
  const water = { query: (x, y, z) => (y < 1.5 ? { id: 'w', surfaceY: 1, floorY: 0, depth: 1 - y, warm: false } : null) };
  const B = new Bodies(), cols = room();
  const light = B.add({ pos: [-2, 1.4, 0], radius: 0.25, density: 0.08 });
  const heavy = B.add({ pos: [2, 1.4, 0], radius: 0.12, density: 2.5 });
  let splashes = 0;
  run(B, cols, 6, water, { onSplash: () => splashes++ });
  assert.ok(light.pos.y > 1.0 && light.pos.y < 1.25, 'beach ball floats high on the surface: ' + light.pos.y);
  assert.ok(Math.abs(heavy.pos.y - 0.12) < 0.02, 'heavy ball lies on the bottom: ' + heavy.pos.y);
  assert.ok(splashes >= 2);
});

test('walking into a ball kicks it away', () => {
  const B = new Bodies(), cols = room();
  const b = B.add({ pos: [0.4, 0.2, 0], radius: 0.2 });
  run(B, cols, 1.5);
  assert.ok(b.asleep, 'resting ball sleeps');
  B.kick(new THREE.Vector3(0, 0, 0), new THREE.Vector3(3, 0, 0));
  assert.ok(!b.asleep);
  run(B, cols, 0.5);
  assert.ok(b.pos.x > 1.0, 'rolled away: ' + b.pos.x);
});
