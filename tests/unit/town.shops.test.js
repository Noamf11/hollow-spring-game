// The shops round the town square (src/world/zones/town.shops*.js), built in Node with stand-in
// materials on a bare floor: the bookmarks, lamps and piano benches are there with their names,
// the hiding places are clear for their lockers, and the real movement code (player/motor.js)
// walks the story's ways in: into Pianos Bressolier and its back room to the third bench, and
// from the east road through the yard gate, up the broken stair (pulling up onto the fourth step,
// the first that holds) to the landing and into Théo's kitchen.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ZoneBuilder } from '../../src/world/kit/builder.js';
import { buildShops, SHOP_PLACES } from '../../src/world/zones/town.shops.js';
import { STAIR } from '../../src/world/zones/town.shops.east.js';
import { SHOP_HIDES } from '../../src/world/zones/town.shops.play.js';
import { T } from '../../src/world/zones/town.layout.js';
import { Motor } from '../../src/player/motor.js';

function fakeMats() {
  return new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) { const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1; t[k] = m; }
      return t[k];
    },
  });
}

const Y = T.y.street;
const b = new ZoneBuilder('town', fakeMats());
b.box(-60, Y - 0.3, -50, 52, Y, -22.6, 'cobbles', { bevel: 0 });     // the square's floor (town.js lays the real one)
buildShops(b);
const zone = b.build();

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
    if (y !== undefined) assert.ok(Math.abs(m.position.y - y) < 0.12, `${label}: at ${x}, ${z} the feet are at ${m.position.y.toFixed(2)}, want ${y}`);
  }
}
const motorAt = (x, y, z, yaw = 0) => { const m = new Motor({ colliders: () => [zone.bvh] }); m.teleport(x, y + 0.05, z, yaw); for (let i = 0; i < 20; i++) m.step(1 / 60, {}); return m; };

test('shops: the bookmarks of the brief and the townsfolk places', () => {
  for (const name of ['pianoShop', 'backRoom', 'rueDuParc', 'garage', 'patisserie', 'backStair', 'upstairs', 'colonnade', 'cafe', 'colonnadeRoof']) {
    const m = zone.marks[name];
    assert.ok(m && m.pos.length === 3 && m.look.length === 3 && [...m.pos, ...m.look].every(Number.isFinite), name);
  }
  for (const [k, p] of Object.entries({ lucienne: T.people.lucienne, theo: T.people.theo, odette: T.people.odette })) {
    const s = zone.spawns['npc.' + k];
    assert.ok(s, k);
    const want = p.pos || p;
    assert.deepEqual(s.pos.map((v) => Math.round(v * 10) / 10), want.map((v) => Math.round(v * 10) / 10), k);
  }
});

test('shops: lamps have ids and groups; the colonnade has ten lanterns', () => {
  const ids = zone.lamps.map((l) => l.id);
  assert.ok(ids.every(Boolean) && new Set(ids).size === ids.length, 'ids unique');
  const g = (n) => zone.lamps.filter((l) => l.group === n).map((l) => l.id);
  assert.equal(g('colonnade').length, 10);
  assert.deepEqual(g('shops').sort(), ['backRoom', 'kitchen', 'patisserie', 'pianoShop']);
  assert.deepEqual(g('garage'), ['garage']);
});

test('shops: six piano benches, the third from the door is town.pianoBench where the brief puts it', () => {
  const B = SHOP_PLACES.benches;
  assert.equal(B.length, 6);
  const ids = B.map((x) => x.id);
  assert.equal(new Set(ids).size, 6);
  const page = B.find((x) => x.id === T.backRoom.bench.id);
  assert.ok(page, 'town.pianoBench');
  assert.ok(Math.abs(page.pos[0] - T.backRoom.bench.pos[0]) < 0.01 && Math.abs(page.pos[2] - T.backRoom.bench.pos[2]) < 0.01);
  assert.equal(T.backRoom.bench.flag, 'town.score3');
  assert.equal(T.patisserie.framedPage.flag, 'town.score4');
});

test('shops: the hiding places are clear for their lockers (nothing solid where they stand)', () => {
  const pos = zone.colGeo.attributes.position.array, tri = new THREE.Triangle(), a = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  for (const h of SHOP_HIDES) {
    // the locker: 0.56 wide, 0.5 deep, 1.98 high, a little shrunk so touching a wall is fine
    const box = new THREE.Box3(new THREE.Vector3(-0.25, 0.05, -0.22), new THREE.Vector3(0.25, 1.9, 0.22));
    box.applyMatrix4(new THREE.Matrix4().makeRotationY(h.yaw).setPosition(...h.pos));
    let hits = 0;
    for (let i = 0; i < pos.length; i += 9) {
      a.fromArray(pos, i); c.fromArray(pos, i + 3); d.fromArray(pos, i + 6); tri.set(a, c, d);
      if (box.intersectsTriangle(tri)) hits++;
    }
    assert.equal(hits, 0, `${h.id}: ${hits} solid triangles where the locker goes`);
    // and you can stand in front of its door
    const f = [-Math.sin(h.yaw), 0, -Math.cos(h.yaw)];
    const m = motorAt(h.pos[0] + f[0] * 0.75, h.pos[1], h.pos[2] + f[2] * 0.75);
    assert.ok(m.grounded && Math.abs(m.position.y - h.pos[1]) < 0.1, `${h.id}: standing in front at y ${m.position.y.toFixed(2)}`);
  }
});

test('shops: from the colonnade into Pianos Bressolier, through to the back room and the third bench', () => {
  const m = motorAt(-33.0, Y, -41.8, Math.PI / 2);
  walk(m, [[-34.4, -41.8, Y], [-35.8, -41.6], [-37.1, -40.5], [-38.7, -40.2], [-39.2, -40.85], [-42.8, -40.85, Y + 0.012]], 'to the bench');
});

test('shops: the broken stair: steps 1 to 3 do not hold; pull up onto the fourth, climb to the landing and into the kitchen', () => {
  const S = STAIR, s4 = S.steps[3];
  assert.ok(Math.abs(s4.y - Y - 0.72) < 0.01, 'the fourth step is 0.72 m up');
  const m = motorAt(46.3, Y, -33.9, 0);
  walk(m, [[46.3, -34.6, Y], [46.3, -36.4, Y], [43.4, -36.2, Y], [42.5, -35.45, Y]], 'through the yard gate');
  // walk north into the stair: the rotten steps give nothing to stand on, the fourth stops you
  m.yaw = 0;
  for (let i = 0; i < 90; i++) m.step(1 / 60, { forward: 1 });
  assert.ok(Math.abs(m.position.y - Y) < 0.05, `still on the yard floor (y ${m.position.y.toFixed(2)})`);
  assert.ok(m.position.z > s4.z1 - 0.05, `stopped at the fourth step (z ${m.position.z.toFixed(2)})`);
  // jump: you pull yourself up onto it
  m.step(1 / 60, { forward: 1, jump: true, jumpPressed: true });
  let climbed = false;
  for (let i = 0; i < 120; i++) { m.step(1 / 60, { forward: 1, jump: true }); if (m.state === 'climb') climbed = true; }
  assert.ok(climbed, 'a climb happened');
  assert.ok(m.position.y > s4.y - 0.05, `up on the stair (y ${m.position.y.toFixed(2)})`);
  const L = S.landing, D = T.patisserie.backDoor;
  walk(m, [[42.5, (L.z0 + L.z1) / 2 + 0.05, L.y], [41.3, D[2] + 0.05, L.y], [40.5, -38.0, L.y]], 'up to the kitchen');
  // the framed page hangs above the range, at eye height and in reach
  const FP = T.patisserie.framedPage.pos;
  const eye = new THREE.Vector3(m.position.x, m.position.y + 1.62, m.position.z);
  assert.ok(eye.distanceTo(new THREE.Vector3(...FP)) < 1.9, 'the framed page is within reach');
});

test('shops: Rue du Parc: from the colonnade to Odette by the pump', () => {
  const m = motorAt(-35.0, Y, -36.3, Math.PI / 2);
  walk(m, [[-36.4, -37.3], [-39.0, -37.3], [-42.0, -36.4], [-46.0, -35.6], [-46.5, -35.0]], 'down the street');
  assert.ok(Math.abs(m.position.y - Y) < 0.15, `on the forecourt (y ${m.position.y.toFixed(2)})`);
  // the park railing keeps you out of the park
  const r = motorAt(-50.0, Y, -38.4, 0);
  for (let i = 0; i < 240; i++) r.step(1 / 60, { forward: 1, jump: i % 30 === 0, jumpPressed: i % 30 === 0 });
  assert.ok(r.position.z > T.rueDuParc.z0 - 0.05 && r.position.y > Y - 0.2, `still on the street (${r.position.z.toFixed(2)}, ${r.position.y.toFixed(2)})`);
});

test('shops: a sensible size', () => {
  assert.ok(zone.tris > 30000 && zone.tris < 400000, `${zone.tris} triangles`);
});
