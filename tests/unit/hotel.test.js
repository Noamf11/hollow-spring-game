// The Hôtel des Cures (src/world/zones/hotel.js) built in Node with stand-in materials: its
// bookmarks and lamps have their names, and the real movement code (player/motor.js) walks the
// way the side quest town.hotel takes: in at the bridge door, along the gallery, down the stair to
// the lobby; and from the east gallery down onto the elevator car's roof and in through its hatch.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildHotel, STAIR, ELEVATOR } from '../../src/world/zones/hotel.js';
import { T, MARKS } from '../../src/world/zones/town.layout.js';
import { Motor } from '../../src/player/motor.js';

function fakeMats() {
  const tinted = new Set(['housePlaster', 'shopWood', 'display', 'roomDark', 'enamel', 'curtain']);
  return new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) { const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1; m.vertexColors = tinted.has(k); t[k] = m; }
      return t[k];
    },
  });
}
const zone = buildHotel(fakeMats());
const L = T.hotel.lobby, G = T.hotel.gallery;

function walk(m, route, label) {
  for (const [x, z, y] of route) {
    let best = Infinity, still = 0;
    for (let i = 0; i < 60 * 30; i++) {
      const dx = x - m.position.x, dz = z - m.position.z, d = Math.hypot(dx, dz);
      if (d < 0.2) break;
      m.yaw = Math.atan2(-dx, -dz);
      m.step(1 / 60, { forward: 1 });
      if (d < best - 0.01) { best = d; still = 0; } else if (++still > 120) assert.fail(`${label}: stuck at ${m.position.x.toFixed(2)}, ${m.position.y.toFixed(2)}, ${m.position.z.toFixed(2)} on the way to ${x}, ${z}`);
    }
    if (y !== undefined) assert.ok(Math.abs(m.position.y - y) < 0.15, `${label}: at ${x}, ${z} the feet are at ${m.position.y.toFixed(2)}, want ${y}`);
  }
}

test('hotel: the bookmarks of town.layout.js, lamps with ids and groups, its area', () => {
  for (const name of MARKS.hotel) {
    const m = zone.marks[name];
    assert.ok(m && m.pos.every(Number.isFinite) && m.look.every(Number.isFinite), name);
  }
  const ids = zone.lamps.map((l) => l.id);
  assert.ok(ids.every(Boolean)); assert.equal(new Set(ids).size, ids.length);
  assert.equal(zone.lamps.filter((l) => l.group === 'lobby').length, 10, 'two chandeliers and eight sconces');
  assert.deepEqual(zone.lamps.filter((l) => l.group === 'lodge').map((l) => l.id), ['lodgeLamp']);
  assert.deepEqual(zone.areas, T.areas.hotel);
});

test('hotel: in at the bridge door, along the gallery, down both flights to the lobby', () => {
  const m = new Motor({ colliders: () => [zone.bvh] });
  const s = zone.spawns.bridgeDoor.pos;
  m.teleport(s[0], s[1], s[2], Math.PI);
  for (let i = 0; i < 10; i++) m.step(1 / 60, {});
  walk(m, [[-20.0, 51.0, G], [-27.0, 51.0, G], [-28.7, 53.6, G], [-28.7, 59.4, STAIR.landing], [-27.3, 59.6, STAIR.landing], [-27.3, 58.6], [-27.3, 54.0, L], [-25.0, 53.5, L], [-18.0, 55.5, L]], 'down');
});

test('hotel: from the east gallery onto the elevator car, in through the hatch, onto t7', () => {
  const m = new Motor({ colliders: () => [zone.bvh] });
  m.teleport(-7.8, G + 0.05, 58.5, Math.PI);
  for (let i = 0; i < 10; i++) m.step(1 / 60, {});
  walk(m, [[-7.8, 60.0, G], [-7.8, 60.7]], 'onto the roof');
  for (let i = 0; i < 90; i++) m.step(1 / 60, {});
  assert.ok(Math.abs(m.position.y - ELEVATOR.roof) < 0.15, `on the car's roof (${m.position.y.toFixed(2)})`);
  walk(m, [[-7.8, 61.9]], 'to the hatch');
  for (let i = 0; i < 90; i++) m.step(1 / 60, {});
  assert.ok(Math.abs(m.position.y - ELEVATOR.floor) < 0.15, `inside the car (${m.position.y.toFixed(2)})`);
  const t7 = T.tokens.t7.pos;
  assert.ok(Math.hypot(m.position.x - t7[0], m.position.z - t7[2]) < 0.6, 'beside token t7');
});

test('hotel: a sensible size', () => {
  assert.ok(zone.tris > 30000 && zone.tris < 1500000, `${zone.tris} triangles`);
});
