// The roofs of the baths (src/world/zones/baths.js), built in Node with stand-in materials, and
// walked with the real movement code (player/motor.js): from the colonnade's roof walk (another
// zone's, stood in here by one solid box) up onto the steam wing's parapet, across the roof to
// the broken dome (token t4) and the water tank (token t5), along the flashing ledge past the
// collapsed bay, up onto the boiler house and out through the parapet gate above the street.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ZoneBuilder } from '../../src/world/kit/builder.js';
import { buildBaths } from '../../src/world/zones/baths.js';
import { buildBathsEntrance } from '../../src/world/zones/bathsEntrance.js';
import { T, MARKS } from '../../src/world/zones/town.layout.js';
import { Motor } from '../../src/player/motor.js';

function fakeMats() {
  return new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) {
        const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1;
        m.vertexColors = /errazzo/.test(k); m.userData.wet = /errazzo|Cobble/.test(k);
        t[k] = m;
      }
      return t[k];
    },
  });
}

const mats = fakeMats();
const zone = buildBaths(mats);
const hall = buildBathsEntrance(mats);
// the colonnade's roof walk (built by the town zone) and Rue Tiède's sidewalk (the street zone):
// solid slabs at their heights
const stub = (() => {
  const b = new ZoneBuilder('stub', mats), W = T.roofs.colonnadeWalk;
  b.solid(W.x0, W.y - 0.4, -32, W.x1, W.y, W.z1);
  b.solid(-12, T.y.street - 0.4, T.street.sidewalkN[0], 12, T.y.street, T.street.sidewalkN[1] + 2);
  return b.build();
})();
const S = T.roofs.steamWing, BH = T.roofs.boilerHouse;

function motor(extra = []) { return new Motor({ colliders: () => [zone.bvh, ...extra] }); }
function settle(m, n = 20) { for (let i = 0; i < n; i++) m.step(1 / 60, {}); }
// Walks toward each [x, z, y?] in turn; fails if stuck for two seconds or at the wrong height.
function walk(m, route, label) {
  for (const [x, z, y] of route) {
    let best = Infinity, still = 0;
    for (let i = 0; i < 60 * 40; i++) {
      const dx = x - m.position.x, dz = z - m.position.z, d = Math.hypot(dx, dz);
      if (d < 0.15) break;
      m.yaw = Math.atan2(-dx, -dz);
      m.step(1 / 60, { forward: Math.min(1, d * 2 + 0.2) });
      if (d < best - 0.01) { best = d; still = 0; } else if (++still > 120) assert.fail(`${label}: stuck at ${fmt(m)} on the way to ${x}, ${z}`);
    }
    if (y !== undefined) assert.ok(Math.abs(m.position.y - y) < 0.12, `${label}: at ${x}, ${z} the feet are at ${m.position.y.toFixed(2)}, want ${y}`);
  }
}
const fmt = (m) => `${m.position.x.toFixed(2)}, ${m.position.y.toFixed(2)}, ${m.position.z.toFixed(2)}`;
// Faces (dx, dz), walks into the edge and presses jump: the motor mantles. Waits until it stands.
function mantle(m, dx, dz, wantY, label) {
  m.yaw = Math.atan2(-dx, -dz);
  for (let i = 0; i < 30; i++) m.step(1 / 60, { forward: 1 });
  let climbed = false;
  for (let i = 0; i < 240; i++) {
    const press = i % 20 === 0 && m.state !== 'climb';
    m.step(1 / 60, { forward: 1, jump: press, jumpPressed: press });
    if (m.state === 'climb') climbed = true;
    if (climbed && m.state === 'walk') break;
  }
  settle(m);
  assert.ok(climbed, `${label}: no climb at ${fmt(m)}`);
  assert.ok(Math.abs(m.position.y - wantY) < 0.12, `${label}: climbed to ${m.position.y.toFixed(2)}, want ${wantY}`);
}
const near = (m, p, r) => Math.hypot(m.position.x - p[0], m.position.z - p[2]) < r && m.position.y - 0.1 < p[1] && m.position.y + m.height > p[1];

test('baths: bookmarks, spawns, areas and neighbours from the town layout', () => {
  for (const name of MARKS.baths) {
    const m = zone.marks[name];
    assert.ok(m && m.pos.length === 3 && m.look.every(Number.isFinite), name);
  }
  for (const name of MARKS.bathsEntrance) assert.ok(hall.marks[name], name);
  assert.deepEqual(zone.neighbors, T.neighbors.baths);
  assert.deepEqual(hall.neighbors, T.neighbors.bathsEntrance);
  assert.deepEqual(zone.areas, T.areas.baths);
  assert.ok(zone.gi && zone.gi.res.length === 3 && hall.gi && hall.gi.res.length === 3);
});

test('baths: up from the colonnade roof walk onto the steam wing and across to the dome (t4)', () => {
  const m = motor([stub.bvh]);
  m.teleport(-35.0, T.roofs.colonnadeWalk.y + 0.05, -23.6, Math.PI); settle(m);
  assert.ok(Math.abs(m.position.y - T.roofs.colonnadeWalk.y) < 0.05, 'stands on the roof walk');
  mantle(m, 0, 1, S.coping, 'onto the north parapet');
  walk(m, [[-35.0, -21.2, S.y], [-33.2, -19.0], [-33.2, -4.0, S.y], [-23.5, -4.0, S.y], [-23.6, 0.0, S.y]], 'over the roof');
  assert.ok(near(m, T.tokens.t4.pos, 0.3 + 0.35), `t4 within reach from ${fmt(m)}`);
});

test('baths: the tank lid (t5) is one mantle from the roof', () => {
  const m = motor();
  m.teleport(-31.4, S.y + 0.05, 14.0, -Math.PI / 2); settle(m);
  assert.ok(Math.abs(m.position.y - S.y) < 0.06, `on the roof (${fmt(m)})`);
  mantle(m, -1, 0, S.tank.lid, 'onto the tank lid');
  walk(m, [[-34.0, 14.0, S.tank.lid]], 'to the middle of the lid');
  assert.ok(near(m, T.tokens.t5.pos, 0.3 + 0.35), `t5 within reach from ${fmt(m)}`);
});

test('baths: past the collapsed bay on the flashing ledge, up onto the boiler house, out at the gate', () => {
  const m = motor();
  m.teleport(-18.2, S.y + 0.05, 2.0, Math.PI); settle(m);
  walk(m, [[-16.98, 3.0], [-16.98, 9.6, S.ledge.y], [-18.0, 10.4, S.y], [-19.5, 21.7, S.y]], 'along the ledge');
  mantle(m, 0, 1, BH.coping, 'onto the boiler house coping');
  walk(m, [[-19.5, 24.2, BH.y], [-18.6, 25.2], [-18.6, 30.6, BH.y], [-19.5, 31.4], [-19.5, 32.9]], 'over the boiler house roof');
  assert.ok(m.position.z > 32.4 && m.position.y > BH.y - 0.15, `through the gate (${fmt(m)})`);
});

test('baths: the west coping is the other way past the bay; the bay is a trough you climb out of', () => {
  const m = motor();
  m.teleport(-36.6, S.y + 0.05, 2.5, Math.PI); settle(m);
  mantle(m, -1, 0, S.coping, 'onto the west coping');
  walk(m, [[-37.78, 3.0], [-37.78, 9.5]], 'along the coping');
  // and from the bottom of the trough, back out onto the roof
  const t = motor();
  t.teleport(-35.0, S.y - S.collapsed.depth + 0.3, 6.25, Math.PI); settle(t, 60);
  assert.ok(t.position.y < S.y - 1.0, `in the trough (${fmt(t)})`);
  mantle(t, 0, 1, S.y, 'out of the trough');
});

test('bathsEntrance: from the street up the steps, through the street door and the hall to the south door', () => {
  const m = new Motor({ colliders: () => [zone.bvh, hall.bvh, stub.bvh] });
  m.teleport(0, T.y.street + 0.05, 36.0, 0); settle(m);
  walk(m, [[0, 33.2, T.y.floor], [0, 31.0, T.y.floor], [-1.75, 29.0], [-1.75, 25.6], [0, 23.4, T.y.floor], [0, 22.0, T.y.floor]], 'in');
  assert.ok(m.position.z < 22.4, `reached the Great Hall's south door (${fmt(m)})`);
});

test('baths: a sensible size', () => {
  assert.ok(zone.tris > 30000 && zone.tris < 400000, `${zone.tris} triangles`);
  assert.ok(hall.tris > 10000 && hall.tris < 300000, `${hall.tris} triangles`);
});
