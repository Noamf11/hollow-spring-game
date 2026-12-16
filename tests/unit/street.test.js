// Rue Tiède (src/world/zones/street.js) built in Node with stand-in materials: its bookmarks,
// lamps and water have their names, the tokens' places from town.layout.js are on something,
// and the real movement code (player/motor.js) can walk it: down the sloping street into the
// flood, and from the bin onto the kiosk, the marquee and the hotel's balcony.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildStreet, walkY } from '../../src/world/zones/street.js';
import { T, MARKS } from '../../src/world/zones/town.layout.js';
import { Motor } from '../../src/player/motor.js';

function fakeMats() {
  const tinted = new Set(['housePlaster', 'shopWood', 'display', 'roomDark', 'enamel', 'curtain']);
  return new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) {
        const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1;
        m.vertexColors = tinted.has(k); m.userData.wet = k === 'paving' || k === 'setts';
        t[k] = m;
      }
      return t[k];
    },
  });
}

const zone = buildStreet(fakeMats());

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
// the height of the first thing under (x, z) from above
function groundAt(x, z, from = 30) {
  const ray = new THREE.Ray(new THREE.Vector3(x, from, z), new THREE.Vector3(0, -1, 0));
  const hit = zone.bvh.raycastFirst(ray, THREE.DoubleSide);
  return hit ? hit.point.y : null;
}

test('street: the bookmarks of town.layout.js, a start, light probes and the reflection box', () => {
  for (const name of MARKS.street) {
    const m = zone.marks[name];
    assert.ok(m && m.pos.length === 3 && m.look.length === 3, name);
    assert.ok(m.pos.every(Number.isFinite) && m.look.every(Number.isFinite), name);
  }
  assert.ok(zone.spawns.start);
  assert.ok(zone.gi && zone.gi.res.length === 3);
  assert.ok(zone.env && zone.env.min[0] < zone.env.max[0]);
  assert.equal(zone.title, 'Rue Tiède');
  assert.deepEqual(zone.areas, T.areas.street);
});

test('street: lamps have ids and groups, the flood is the water system', () => {
  const ids = zone.lamps.map((l) => l.id);
  assert.ok(ids.every(Boolean), 'every lamp has an id');
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const g of ['brackets', 'marquee', 'cross']) assert.ok(zone.lamps.some((l) => l.group === g), g);
  const flood = zone.waters.find((w) => w.id === 'street.flood');
  assert.ok(flood && flood.level === T.y.coldWater);
});

test('street: the pavement slopes down to the east, the road 15 cm below it', () => {
  assert.ok(Math.abs(groundAt(0, 34) - walkY(0)) < 0.05, `north pavement at x 0: ${groundAt(0, 34)}`);
  assert.ok(Math.abs(groundAt(30, 47) - walkY(30)) < 0.05, `south pavement at x 30: ${groundAt(30, 47)}`);
  assert.ok(Math.abs(groundAt(0, 40) - (walkY(0) - 0.15)) < 0.05, `road at x 0: ${groundAt(0, 40)}`);
});

test('street: token places stand on something (t6 on the west girder, t8 under the flood)', () => {
  const t6 = T.tokens.t6, t8 = T.tokens.t8;
  const g6 = groundAt(t6.pos[0], t6.pos[2], 7.5);
  assert.ok(g6 !== null && Math.abs(g6 - T.roofs.bridge.roof) < 0.1, `girder top ${g6}`);
  const g8 = groundAt(t8.pos[0], t8.pos[2], 0);
  assert.ok(g8 !== null && g8 < T.y.coldWater - 0.6, `t8's floor ${g8} is about a metre under water`);
});

test('street: walk from the start down the street to the flooded end', () => {
  const m = new Motor({ colliders: () => [zone.bvh] });
  const s = zone.spawns.start.pos;
  m.teleport(s[0], s[1] + 0.05, s[2], 0);
  for (let i = 0; i < 10; i++) m.step(1 / 60, {});
  walk(m, [[-10, 36], [-25, 40], [-12, 47], [-6, 44], [8, 42], [14, 41]], 'street');
  assert.ok(Math.abs(m.position.y - (walkY(14) - 0.15)) < 0.2, `on the road at x 14 (feet ${m.position.y.toFixed(2)})`);
});

test('street: the bin, the kiosk, the marquee and the balcony are a way up', () => {
  const H = T.hotel;
  assert.ok(Math.abs(groundAt(-23.8, 46.4, 1) - 0.0) < 0.05, 'the bin is 0.9 high');
  assert.ok(Math.abs(groundAt((H.phoneKiosk.x0 + H.phoneKiosk.x1) / 2, 46.4, 3) - H.phoneKiosk.roof) < 0.05, 'kiosk roof');
  assert.ok(Math.abs(groundAt(-21.5, 46.6, 4) - H.marquee.y) < 0.12, 'marquee roof');
  assert.ok(Math.abs(groundAt(-15.0, 48.2, 6) - H.balcony.y) < 0.05, 'balcony');
});

test('street: a sensible size (triangles before culling)', () => {
  assert.ok(zone.tris > 50000 && zone.tris < 2000000, `${zone.tris} triangles`);
});
