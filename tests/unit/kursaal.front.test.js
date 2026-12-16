// The Kursaal's front of house (src/world/zones/kursaal.front.js), built in Node with stand-in
// materials: its bookmarks, lamps, printed-matter panels and water are there with their names,
// and the real movement code (player/motor.js) can walk it: up the steps, through the gap of the
// ajar door, round the fallen chandelier, up the imperial stair to the gallery and back down.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ZoneBuilder } from '../../src/world/kit/builder.js';
import { buildKursaal } from '../../src/world/zones/kursaal.js';
import { buildFront, FRONT_PLACES } from '../../src/world/zones/kursaal.front.js';
import { K } from '../../src/world/zones/kursaal.layout.js';
import { Motor } from '../../src/player/motor.js';

function fakeMats() {
  const wet = new Set(['terrazzo', 'terrazzo58', 'foyerMarble', 'borderMarble', 'cobbleSet']);
  return new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) {
        const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1;
        m.vertexColors = k.startsWith('terrazzo'); m.userData.wet = wet.has(k);
        t[k] = m;
      }
      return t[k];
    },
  });
}

const zone = buildKursaal(fakeMats());

test('front: the five bookmarks of the brief, the start, light probes and the reflection box', () => {
  for (const name of ['portico', 'vestibule', 'foyer', 'stair', 'doors']) {
    const m = zone.marks[name];
    assert.ok(m && m.pos.length === 3 && m.look.length === 3, name);
    assert.ok(m.pos.every(Number.isFinite) && m.look.every(Number.isFinite), name);
  }
  assert.deepEqual(zone.spawns.start.pos, K.start.pos);
  assert.ok(zone.gi && zone.gi.res.length === 3);
  assert.ok(zone.env && zone.env.min[0] < zone.env.max[0]);
});

test('front: lamps have ids and groups; two chandeliers hang, the middle one does not', () => {
  const ids = zone.lamps.map((l) => l.id);
  assert.ok(ids.every(Boolean), 'every lamp has an id');
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  const ch = zone.lamps.filter((l) => l.group === 'chandeliers').map((l) => l.id);
  assert.ok(ch.includes('chandelierW') && ch.includes('chandelierE'));
  assert.ok(!ch.some((id) => /chandelierM|middle/.test(id)), 'the fallen one is not a lamp');
  assert.ok(zone.lamps.filter((l) => l.group === 'wallLights').length >= 16);
  for (const l of zone.lamps) assert.equal(l.mesh.name, 'lamp:' + l.id);
});

test('front: printed matter has named blank panels to be filled later', () => {
  const panels = [];
  zone.group.traverse((o) => { if (o.userData.print) panels.push(o); });
  assert.ok(panels.length >= 18, `${panels.length} panels`);
  const ids = panels.map((p) => p.userData.print.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of panels) {
    assert.equal(p.name, 'print:' + p.userData.print.id);
    assert.ok(p.userData.print.w > 0 && p.userData.print.h > 0 && p.userData.print.kind);
  }
  assert.ok(ids.filter((id) => id.startsWith('poster:vestibule:')).length >= 8);
  assert.ok(ids.includes('ceSoir') && ids.includes('portico:inscription') && ids.includes('foyer:clock'));
});

test('front: puddles by the auditorium doors are a named body of water a few centimetres deep', () => {
  const w = zone.waters.find((x) => x.id === 'foyerPuddles');
  assert.ok(w);
  assert.ok(w.level - w.floorY > 0.02 && w.level - w.floorY < 0.1);
  assert.ok(w.z0 >= K.foyer.z0 - 1e-6 && w.z1 < K.foyer.z0 + 5);
});

test('front: while the auditorium is empty a stand-in wall closes the foyer; once it is built, not', () => {
  const ray = new THREE.Ray(new THREE.Vector3(0, 4.0, -84.0), new THREE.Vector3(0, 0, -1));
  const hit = zone.bvh.raycastFirst(ray, THREE.DoubleSide, 0, 5);
  assert.ok(hit && Math.abs(hit.point.z - K.WALL.z1) < 0.02, 'stand-in wall at the auditorium wall face');
  const b = new ZoneBuilder('kursaal', fakeMats());
  buildFront(b);
  b.box(-1, 20, -100, 1, 21, -99, 'stone');      // the other half adds anything at all
  const z2 = b.build();
  assert.equal(z2.bvh.raycastFirst(ray, THREE.DoubleSide, 0, 5), null);
});

test('front: things for the props builder have places', () => {
  for (const k of ['piano', 'cloakroom', 'bar', 'galleryBar', 'kiosk', 'fallenChandelier']) assert.ok(FRONT_PLACES[k], k);
});

// Walks the real movement code along a route of [x, z] points, steering toward each in turn.
// Fails if the body gets stuck (no progress for two seconds) or ends at the wrong height.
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

test('front: walk from the street through the ajar door, up the imperial stair to the gallery, and back', () => {
  const m = new Motor({ colliders: () => [zone.bvh] });
  m.teleport(-0.35, K.street.y + 0.05, -56, 0);
  for (let i = 0; i < 10; i++) m.step(1 / 60, {});
  const GY = K.foyer.balconyY, LAND = K.foyer.stairLanding;
  const up = [
    [-0.35, -59.6, K.street.y], [-0.35, -63.0, 0],             // up the steps onto the portico
    [-0.35, -67.6, 0],                                         // through the ajar pair
    [0, -71.0], [0, -72.6, 0],                                 // the middle arch into the foyer
    [-1.4, -73.2], [-1.4, -75.6], [0, -77.6, 0],               // round the fallen chandelier
    [0, -84.6, LAND],                                          // up the central flight to the landing
    [-4.15, -84.6, LAND],                                      // to the foot of the west return flight
    [-4.15, -77.2, GY],                                        // up it to the bridge
    [-10.3, -77.2, GY], [-10.3, -84.6, GY],                    // along the west gallery to the north
  ];
  walk(m, up, 'up');
  const down = [[-10.3, -77.2, GY], [-4.15, -77.2, GY], [-4.15, -84.6, LAND], [0, -84.6, LAND], [0, -78.0, 0], [-1.4, -75.6], [-1.4, -73.2], [0, -72.6, 0], [0, -69.0, 0]];
  walk(m, down, 'down');
});

test('front: the closed side doors and the walls keep you in; the windows are not holes', () => {
  // walking straight at a closed door pair from the portico stops at the door
  const m = new Motor({ colliders: () => [zone.bvh] });
  m.teleport(-4.2, 0.05, -63.5, 0);
  for (let i = 0; i < 240; i++) m.step(1 / 60, { forward: 1 });
  assert.ok(m.position.z > -66.0 + 0.2, `stopped at the door (z ${m.position.z.toFixed(2)})`);
  // from the west gallery, walking west into the wall under a window, you stay inside
  const g = new Motor({ colliders: () => [zone.bvh] });
  g.teleport(-10.0, K.foyer.balconyY + 0.05, -80.86, -Math.PI / 2);
  for (let i = 0; i < 240; i++) g.step(1 / 60, { forward: 1 });
  assert.ok(g.position.x > -11.7 && g.position.y > K.foyer.balconyY - 0.1);
});

test('front: a sensible size (triangles of the whole front, before culling)', () => {
  assert.ok(zone.tris > 50000 && zone.tris < 1500000, `${zone.tris} triangles`);
});
