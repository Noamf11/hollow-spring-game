// Checks of the wear kit (src/world/kit/wear.js, textures/wearSheet.js, the shader's settings):
// that every stain lands where it was asked for, faces out of its surface, stays off doorways,
// costs one draw call, and comes out the same for the same seed. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ZoneBuilder } from '../../src/world/kit/builder.js';
import * as wear from '../../src/world/kit/wear.js';
import { paintWearSheetSync, cellRect, CELL, STRIP, WEAR_GRID } from '../../src/engine/textures/wearSheet.js';
import { GU, setWear } from '../../src/engine/materials.js';

const SHEET = paintWearSheetSync(128);       // small: the tests check places, not pictures

function fakeMats() {
  const mats = new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) { const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1; t[k] = m; }
      return t[k];
    },
  });
  wear.installWear(mats, SHEET);
  return mats;
}
const builder = () => new ZoneBuilder('test', fakeMats());

// The wear cards of a builder: one entry per triangle { a, b, c (Vector3), n (its normal), uv }.
function cards(b) {
  const bk = b.buckets.get('wear|ns');
  if (!bk) return [];
  const out = [];
  bk.pos.forEach((pos, k) => {
    const nor = bk.nor[k];
    for (let i = 0; i < pos.length; i += 9) {
      const a = new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]), c = new THREE.Vector3(pos[i + 3], pos[i + 4], pos[i + 5]), d = new THREE.Vector3(pos[i + 6], pos[i + 7], pos[i + 8]);
      const geo = c.clone().sub(a).cross(d.clone().sub(a)).normalize();     // the side it is seen from
      out.push({ a, b: c, c: d, n: new THREE.Vector3(nor[i], nor[i + 1], nor[i + 2]), geo });
    }
  });
  return out;
}
const pts = (cs) => cs.flatMap((t) => [t.a, t.b, t.c]);

test('the wear sheet: every picture has paint, the strips repeat seamlessly, cells stay apart', () => {
  const { size, color } = SHEET, cell = size / WEAR_GRID;
  for (const [name, [cu, cv]] of Object.entries(CELL)) {
    let alpha = 0;
    for (let y = cv * cell; y < (cv + 1) * cell; y++) for (let x = cu * cell; x < (cu + 1) * cell; x++) alpha += color[(y * size + x) * 4 + 3];
    assert.ok(alpha > cell * cell * 4, `${name} is (nearly) empty`);
    const r = cellRect(name);
    assert.ok(r[0] >= cu / WEAR_GRID && r[2] <= (cu + 1) / WEAR_GRID && r[1] >= cv / WEAR_GRID && r[3] <= (cv + 1) / WEAR_GRID, `${name} uv outside its cell`);
  }
  // a strip is laid end to end: its left and right edges (inside the padding) must match
  for (const name of STRIP) {
    const [u0, v0, u1, v1] = cellRect(name).map((v) => v * size);
    let diff = 0, n = 0;
    for (let y = Math.ceil(v0); y < Math.floor(v1); y++) {
      const L = (y * size + Math.round(u0)) * 4, R = (y * size + Math.round(u1) - 1) * 4;
      diff += Math.abs(color[L + 3] - color[R + 3]); n++;
    }
    assert.ok(diff / n < 40, `${name}: its two ends differ by ${(diff / n).toFixed(1)} (of 255)`);
  }
  assert.throws(() => cellRect('nope'));
});

test('corners: grime runs along every wall except the gaps, and faces into the room', () => {
  const b = builder();
  const room = { x0: 0, z0: -4, x1: 6, z1: 0, y0: 0, y1: 3 };
  wear.corners(b, room, { gaps: [{ side: '-z', s0: 2, s1: 3.5 }], seed: 1 });
  const cs = cards(b);
  assert.ok(cs.length > 20);
  for (const t of cs) {
    for (const p of [t.a, t.b, t.c]) {
      assert.ok(p.x > -0.01 && p.x < 6.01 && p.z > -4.01 && p.z < 0.01 && p.y > -0.01 && p.y < 3.01, `card corner outside the room: ${p.toArray()}`);
    }
    // seen from inside: a card on a wall looks away from it, a card on the floor looks up
    const mid = t.a.clone().add(t.b).add(t.c).divideScalar(3);
    assert.ok(t.geo.dot(t.n) > 0.99, 'winding and normal disagree');
    if (t.n.y > 0.9) assert.ok(Math.abs(mid.y - room.y0) < 0.01, 'floor card not on the floor');
    else {
      const toCentre = new THREE.Vector3(3 - mid.x, 0, -2 - mid.z).normalize();
      assert.ok(t.n.dot(toCentre) > 0, `wall card at ${mid.toArray()} faces ${t.n.toArray()}`);
    }
  }
  // nothing on the north wall's foot inside the doorway (x 2 .. 3.5)
  const inDoor = cs.filter((t) => t.n.z > 0.9 && [t.a, t.b, t.c].some((p) => p.x > 2.05 && p.x < 3.45 && p.y < 0.5));
  assert.equal(inDoor.length, 0);
  // and something on either side of it
  assert.ok(cs.some((t) => t.n.z > 0.9 && t.a.x < 2 && t.a.y < 0.5));
  assert.ok(cs.some((t) => t.n.z > 0.9 && t.a.x > 3.5 && t.a.y < 0.5));
});

test('streaks hang below their edge, within it, on its face', () => {
  const b = builder();
  const wall = { axis: 'x', at: -5, t: 0.4, face: 1, s0: 0, s1: 8, y0: 0, y1: 4 };
  const e = wear.under(wall, 2, 4, 2.5);
  assert.deepEqual(e.n, [0, 0, 1]);
  assert.ok(Math.abs(e.a[2] - -4.8) < 1e-9, 'the edge lies on the wall face');
  const n = wear.streaksUnder(b, [e], { kinds: { drips: 2, rust: 1 }, len: [0.5, 1], width: [0.2, 0.5], wash: true, seed: 3 });
  assert.ok(n >= 3);
  for (const p of pts(cards(b))) {
    assert.ok(p.y <= 2.52 && p.y > 2.5 - 1.2, `streak corner at height ${p.y}`);
    assert.ok(p.x > 2 - 0.1 && p.x < 4 + 0.1, `streak corner at x ${p.x}`);
    assert.ok(Math.abs(p.z - (-4.8 + 0.004)) < 1e-4, 'lifted a few millimetres off the wall');
  }
  for (const t of cards(b)) assert.ok(t.geo.z > 0.99, 'streak faces out of the wall');
});

test('cracks: on the wall in the band asked for; fallen bits on the floor in front of them', () => {
  const b = builder();
  const wall = { axis: 'z', at: 10, t: 0.5, face: -1, s0: -6, s1: 0, y0: 0.2, y1: 4 };    // face at x = 9.75, looking -x
  const placed = wear.cracks(b, wall, { count: 6, loss: 1, band: [1, 2.5], seed: 9 });
  assert.equal(placed.length, 6);
  for (const c of placed) {
    assert.ok(c.y >= 1 && c.y <= 2.5 && c.s >= -6 && c.s <= 0 && c.falls);
  }
  const wallCards = cards(b).filter((t) => t.n.x < -0.9);
  assert.ok(wallCards.length >= 12);
  for (const p of pts(wallCards)) assert.ok(Math.abs(p.x - (9.75 - 0.004)) < 1e-4);
  // the debris: instanced chunks on the floor (y0 = 0.2), in front of the wall (x < 9.75), close to it
  const chunks = [...b.insts.values()].filter((e) => e.mat === 'plaster');
  const all = chunks.flatMap((e) => e.matrices);
  assert.ok(all.length >= 6 * 8);
  const p = new THREE.Vector3();
  for (const m of all) {
    p.setFromMatrixPosition(m);
    assert.ok(p.x < 9.75 && p.x > 9.75 - 0.75, `chunk at x ${p.x}`);
    assert.ok(p.y > 0.2 && p.y < 0.24, `chunk at height ${p.y}`);
  }
  // and the pale dust under them lies on the floor, facing up
  assert.ok(cards(b).some((t) => t.n.y > 0.99 && Math.abs(t.a.y - 0.204) < 1e-3));
});

test('the same seed gives the same wear; another seed another', () => {
  const run = (seed) => {
    const b = builder();
    const wall = { from: [0, 0], to: [5, 0], n: [0, 1], y0: 0, y1: 3 };
    wear.cracks(b, wall, { count: 3, seed }); wear.damp(b, wall, { seed }); wear.moss(b, wall, { y: 0.5, seed });
    return pts(cards(b)).map((v) => v.toArray().map((x) => x.toFixed(5)).join()).join(';');
  };
  assert.equal(run(4), run(4));
  assert.notEqual(run(4), run(5));
});

test('walking lines lie on the floor along the path, facing up', () => {
  const b = builder();
  const path = [[0, 0], [0, -6], [3, -9]];
  wear.walk(b, path, 0.5, { width: 0.8 });
  const cs = cards(b);
  assert.ok(cs.length >= 2 * 6);
  for (const t of cs) {
    assert.ok(t.geo.y > 0.99);
    for (const p of [t.a, t.b, t.c]) {
      assert.ok(Math.abs(p.y - 0.504) < 1e-4);
      // within half the width of one of the two legs
      const d1 = Math.abs(p.x) <= 0.41 && p.z <= 0.01 && p.z >= -6.01;
      const A = new THREE.Vector2(0, -6), B = new THREE.Vector2(3, -9), P = new THREE.Vector2(p.x, p.z);
      const u = B.clone().sub(A), tt = THREE.MathUtils.clamp(P.clone().sub(A).dot(u) / u.lengthSq(), 0, 1);
      const d2 = A.clone().addScaledVector(u, tt).distanceTo(P) <= 0.41;
      assert.ok(d1 || d2, `walking line corner off the path: ${p.toArray()}`);
    }
  }
});

test('a decal by hand: its size, its place, facing the way asked', () => {
  const b = builder();
  wear.decal(b, [1, 2, 3], [0, 0, -1], 0.8, 0.4, 'ring');
  const cs = cards(b);
  assert.equal(cs.length, 2);
  const P = pts(cs), xs = P.map((p) => p.x), ys = P.map((p) => p.y);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 0.8) < 1e-6 && Math.abs(Math.max(...ys) - Math.min(...ys) - 0.4) < 1e-6);
  for (const t of cs) assert.ok(t.geo.z < -0.99);
  assert.deepEqual(wear.summary(b).decals, { ring: 1 });
  assert.throws(() => wear.decal(b, [0, 0, 0], [0, 1, 0], 1, 1, 'nope'));
});

test('flood lines, dust and algae: at most four lines, and the shader gets them', () => {
  const b = builder();
  wear.dust(b, 0.7); wear.algae(b, 0.5);
  wear.tideLine(b, 1.1, { box: [0, -5, 10, 0], reach: 0.4 });
  for (let i = 0; i < 3; i++) wear.tideLine(b, 2 + i);
  assert.throws(() => wear.tideLine(b, 9), /at most 4/);
  const s = wear.summary(b);
  assert.equal(s.tides, 4); assert.equal(s.dust, 0.7); assert.equal(s.algae, 0.5);
  const zone = b.build();
  assert.equal(zone.wear, b.wear);
  setWear(zone.wear);
  assert.deepEqual(GU.uWear.value.toArray(), [0.7, 0.5, 0, 0]);
  assert.deepEqual(GU.uTideA.v[0].toArray(), [0, -5, 10, 0]);
  assert.deepEqual(GU.uTideB.v[0].toArray(), [1.1, 0.4, 1, 0.8].map(Math.fround));   // 32-bit, like the GPU's
  assert.equal(GU.uTideB.v[3].x, 4);
  // a zone without wear switches it all off
  setWear(null);
  assert.deepEqual(GU.uWear.value.toArray(), [0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) assert.equal(GU.uTideB.v[i].z, 0);
});

test('all the decals of a zone are one mesh: one draw call, no shadow, not a floor for footsteps', () => {
  const b = builder();
  const wall = { axis: 'x', at: -3, t: 0.4, face: 1, s0: 0, s1: 6, y0: 0, y1: 3 };
  wear.corners(b, { x0: 0, z0: -2.8, x1: 6, z1: 0, y0: 0, y1: 3 });
  wear.cracks(b, wall, { count: 4 }); wear.damp(b, wall); wear.moss(b, wall, { y: 0.4 });
  wear.streaksUnder(b, [wear.under(wall, 1, 5, 2)]); wear.floor(b, [1, -2, 5, -0.5], 0);
  const zone = b.build();
  const meshes = []; zone.full.traverse((o) => { if (o.isMesh && o.material === b.mats.wear) meshes.push(o); });
  assert.equal(meshes.length, 1);
  const m = meshes[0];
  assert.equal(m.name, 'test:wear');
  assert.equal(m.castShadow, false);
  assert.equal(m.userData.decal, true);
  assert.ok(m.geometry.attributes.color, 'tints ride on vertex colours');
  assert.ok(m.material.transparent && !m.material.depthWrite && m.material.polygonOffset);
  // every decal kind used here was counted
  const s = wear.summary(b).decals;
  for (const k of ['base', 'edge', 'blotch', 'damp', 'moss', 'drips']) assert.ok(s[k] > 0, k);
});
