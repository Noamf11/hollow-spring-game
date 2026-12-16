// The Kursaal's dressing (src/world/zones/kursaal.dress*.js), built in Node with stand-in models
// (boxes of each model's real size, from assets/models/index.json) and the printed matter's index
// (no pictures): every thing rests on something (a floor, a counter, a desk, the water), nothing is
// inside a wall, the things the story and the puzzle may point at have their ids, each area is
// switched off where it cannot be seen, and the dressing leaves the walked routes open.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import * as models from '../../src/world/kit/models.js';
import * as print from '../../src/world/kit/print.js';
import { buildKursaal } from '../../src/world/zones/kursaal.js';
import { DRESS_MODELS, AREAS, useDressingIndex } from '../../src/world/zones/kursaal.dress.js';
import { K } from '../../src/world/zones/kursaal.layout.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const json = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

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
    set(t, k, v) { t[k] = v; return true; },
  });
}

// stand-ins: each model (and each of its parts) is a box of its real size, so placements,
// heights and the invisible solid boxes are what the game gets
const INDEX = json('assets/models/index.json');
models.useIndex(INDEX);
for (const name of DRESS_MODELS) {
  const info = INDEX[name], mat = new THREE.MeshStandardMaterial();
  const parts = info.parts && info.parts.length ? info.parts : [{ name: null, min: info.min, max: info.max }];
  const meshes = parts.map((p) => ({
    geometry: new THREE.BoxGeometry(p.max[0] - p.min[0], p.max[1] - p.min[1], p.max[2] - p.min[2])
      .translate((p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2, (p.min[2] + p.max[2]) / 2),
    material: mat, matrix: new THREE.Matrix4(), part: p.name,
  }));
  models.useTemplate({ name, info, meshes, joined: null });
}
print.useIndex(json('assets/print/index.json'));
await useDressingIndex();

const bare = buildKursaal(fakeMats(), { dress: false });
const zone = buildKursaal(fakeMats());
const D = zone.dress;

// What the architecture's surfaces look like (counter tops, ledges, desks are drawn a little above
// their collision boxes): one BVH over its drawn triangles.
function drawnBVH(group) {
  const pos = [];
  group.updateMatrixWorld(true);
  const add = (g, M) => {
    const p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count, v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(M); pos.push(v.x, v.y, v.z); }
  };
  group.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (o.isInstancedMesh) {
      const M = new THREE.Matrix4(), W = new THREE.Matrix4();
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); add(o.geometry, W.multiplyMatrices(o.matrixWorld, M)); }
    } else add(o.geometry, o.matrixWorld);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new MeshBVH(g);
}
const drawn = drawnBVH(bare.group);
const ray = new THREE.Ray();
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function down(bvh, x, y, z) {
  ray.origin.set(x, y, z); ray.direction.set(0, -1, 0);
  const h = bvh.raycastFirst(ray, THREE.DoubleSide);
  return h ? h.point.y : null;
}
// Is p inside the drawn architecture (a wall, a column, a counter's body)? Rays out in six
// directions: from inside a wall, they meet its faces from behind. (The drawn walls, not the
// collision: a counter's collision box is coarser than the counter, and a ticket on its ledge or
// coins in its drawer are inside that box but not inside the counter.)
const DIRS = [V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1), V(0, 1, 0), V(0, -1, 0)];
function inside(p) {
  let behind = 0;
  for (const d of DIRS) {
    ray.origin.copy(p); ray.direction.copy(d);
    const h = drawn.raycastFirst(ray, THREE.DoubleSide);
    if (h && h.face.normal.dot(d) > 0.05) behind++;
  }
  return behind >= 5;
}

test('dress: a full evening left behind, in every part of the building', () => {
  assert.ok(D && D.things.length >= 350, `${D && D.things.length} things`);
  const by = {};
  for (const t of D.things) by[t.area] = (by[t.area] || 0) + 1;
  for (const a of Object.keys(AREAS)) assert.ok(by[a] >= 3, `${a}: ${by[a] || 0} things`);
  // the rooms the brief names: foyer (with the vestibule), bar, cloakroom, stalls and boxes, the
  // stage and the pit, the stage manager's box, the wings
  const near = (x0, x1, z0, z1, y0 = -9, y1 = 40) => D.things.filter((t) => t.pos[0] >= x0 && t.pos[0] <= x1 && t.pos[2] >= z0 && t.pos[2] <= z1 && t.pos[1] >= y0 && t.pos[1] <= y1).length;
  const rooms = {
    vestibule: near(-12, 12, -72, -56), bar: near(8, 12, -86, -72, -1, 3), cloakroom: near(-12, -9, -86, -72, -1, 3),
    stalls: near(-12, 12, -113, -87, -1, 0.5), boxes: near(-12, 12, -113, -103, 5, 12), stage: near(-8.4, 8.4, -125, -114, 0.5, 2),
    pit: near(-7, 7, -113, -109, -5, -0.3), smBox: near(-13.5, -10.5, -116, -114, 0.5, 4), wings: near(-14, -8.4, -128, -116, 0.5, 12) + near(8.4, 14, -128, -116, 0.5, 12),
  };
  for (const [room, n] of Object.entries(rooms)) assert.ok(n >= 3, `${room}: ${n} things`);
});

test('dress: the things the story and the puzzle may point at have ids', () => {
  const need = ['radio', 'cueSheet', 'cueBook', 'smClock', 'smCalendar', 'smThermos', 'smCup', 'deskLamp', 'smCoat',
    'foyerClock', 'ceSoirBoard', 'posterPrintemps', 'fallenPoster', 'kioskTicket', 'porticoLetters',
    'espresso', 'iceBucket', 'barMenu', 'cloakCoat', 'cloakHat', 'cloakTicket47', 'ticketBowl', 'suitcase', 'piano',
    'conductorScore', 'conductorDesk', 'podium', 'baton', 'leaderChair', 'harp', 'doubleBass', 'timpaniL', 'timpaniR',
    'lifebuoy', 'celloCase', 'floatingChair', 'boxCoat', 'operaGlasses', 'circleCoat', 'boothNewspaper',
    'callBoard', 'noticeSourdine', 'propsTable', 'crateOrgan', 'leakBucket', 'wingLadder', 'flyThermos', 'cafeTable1'];
  for (const id of need) assert.ok(D.ids[id], 'id ' + id);
  for (const [id, t] of Object.entries(D.ids)) {
    assert.equal(t.id, id);
    assert.ok(t.pos.every(Number.isFinite), id);
  }
  // the clocks are all stopped at the same minute, 21:47 (the hands are made for it)
  assert.ok(D.ids.smClock.kind === 'clockHands' && D.ids.foyerClock.kind === 'clockHands');
});

test('dress: everything rests on a floor, a surface, another thing or the water', () => {
  const ok = new Set(['floor', 'surface', 'prop', 'water', 'wall', 'hook']);
  const bad = [];
  const dressDrawn = drawnBVH(new THREE.Group().add(...Object.values(D.areas).flat().map((o) => o.clone())));
  for (const t of D.things) {
    assert.ok(ok.has(t.on), `${t.kind}: on ${t.on}`);
    const [x, y, z] = t.pos;
    if (t.on === 'floor' || t.on === 'surface') {
      // the floor below, as walked on (collision) or as drawn (counter tops, desk tops)
      const c = down(bare.bvh, x, y + 0.03, z), v = down(drawn, x, y + 0.03, z);
      const gap = Math.min(c === null ? 9 : Math.abs(c - y), v === null ? 9 : Math.abs(v - y));
      if (gap > 0.025) bad.push(`${t.kind} ${t.id || ''} at ${t.pos.map((a) => a.toFixed(2))}: ${gap.toFixed(3)} m off (${t.on})`);
    } else if (t.on === 'prop') {
      // on another piece of the dressing (a glass on a cafe table, a crate on a crate)
      const v = down(dressDrawn, x, y + 0.03, z), a = down(drawn, x, y + 0.03, z);
      const gap = Math.min(v === null ? 9 : Math.abs(v - y), a === null ? 9 : Math.abs(a - y));
      if (gap > 0.04) bad.push(`${t.kind} ${t.id || ''} at ${t.pos.map((a2) => a2.toFixed(2))}: ${gap.toFixed(3)} m off (prop)`);
    } else if (t.on === 'water') {
      const w = zone.waters.find((w2) => x >= w2.x0 - 0.01 && x <= w2.x1 + 0.01 && z >= w2.z0 - 0.01 && z <= w2.z1 + 0.01) || zone.waters[0];
      const level = w.level ?? w.y;
      if (!(Math.abs(y - level) < 0.5)) bad.push(`${t.kind} ${t.id || ''}: ${y.toFixed(2)} not at the water's level ${level}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('dress: nothing is inside a wall (its middle, and the corners of what stands on a floor)', () => {
  const bad = [];
  for (const t of D.things) {
    const [x, y, z] = t.pos, [w, h, d] = t.size;
    const lift = t.on === 'wall' ? 0 : Math.min(h / 2, 0.05) + 0.01;
    const pts = [V(x, y + lift, z)];
    if (t.walls && (t.on === 'floor' || t.on === 'surface')) {
      // the footprint's corners (a little in from them), half way up
      const c = Math.cos(t.rotY), s = Math.sin(t.rotY);
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const lx = a * w * 0.4, lz = b * d * 0.4;
        pts.push(V(x + lx * c + lz * s, y + Math.min(h / 2, 0.5), z - lx * s + lz * c));
      }
    }
    for (const p of pts) if (inside(p)) { bad.push(`${t.kind} ${t.id || ''} at ${p.toArray().map((a) => a.toFixed(2))}`); break; }
  }
  assert.deepEqual(bad, []);
});

test('dress: posters fill the printed-matter panels; a filled blank panel is hidden', () => {
  const panels = [];
  zone.group.traverse((o) => { if (o.userData.print) panels.push(o); });
  const filled = panels.filter((p) => p.userData.print.filled);
  assert.ok(filled.length >= 10, `${filled.length} of ${panels.length} panels filled`);
  // (a few stay as the backing of what fills them: the board behind its letters, the clock's dial)
  for (const p of filled) assert.equal(p.visible, !!p.userData.print.backing, p.userData.print.id);
});

test('dress: each area is drawn only where it can be seen from', () => {
  const at = (x, y, z) => { for (const u of zone.updaters) u(0.016, 0, { camera: { position: V(x, y, z) } }); };
  const shown = (a) => D.areas[a].every((o) => o.visible);
  const hidden = (a) => D.areas[a].every((o) => !o.visible);
  for (const a of Object.keys(AREAS)) assert.ok(D.areas[a] && D.areas[a].length, 'area ' + a);
  at(0, 1.62, -78);                         // in the foyer
  assert.ok(shown('foyer') && hidden('hall') && hidden('backstage') && hidden('booth'));
  at(0, 2.6, -118);                         // on the stage
  assert.ok(hidden('foyer') && shown('hall') && shown('backstage'));
  at(-12, 2.2, -115);                       // in the stage manager's box
  assert.ok(shown('backstage') && hidden('foyer') && hidden('booth'));
  at(1.2, 14.2, -88.2);                     // in the projection booth: the foyer is behind its wall
  assert.ok(shown('booth') && shown('hall') && hidden('foyer'));
});

test('dress: what it adds to a view stays small (draw calls, by area)', () => {
  // meshes of the dressing visible from each bookmark (main pass) and those also drawn into the
  // sun's shadow map; the browser count (tools/shots.js) is the real measure, this keeps it honest
  for (const [name, m] of Object.entries(zone.marks)) {
    const p = V(...m.pos);
    let draws = 0;
    for (const [a, list] of Object.entries(D.areas)) {
      if (!AREAS[a](p)) continue;
      for (const o of list) o.traverse((x) => { if (x.isMesh) draws += x.castShadow ? 2 : 1; });
    }
    assert.ok(draws <= 40, `${name}: ${draws} draw calls`);
  }
});

test('dress: the walked routes stay open (no dressing in the way)', () => {
  const GY = K.foyer.balconyY, LAND = K.foyer.stairLanding;
  const routes = [
    // front of house (tests/e2e/kursaal.front.js)
    [[-0.35, -63.0, 1.5], [-0.35, -67.6, 1.5], [0, -71.0, 1.5], [0, -72.6, 1.5], [-1.4, -73.2, 1.5], [-1.4, -75.6, 1.5], [0, -77.6, 1.5], [0, -82.0, 1.5]],
    [[-4.15, -77.2, GY + 1.5], [-10.3, -77.2, GY + 1.5], [-10.3, -84.6, GY + 1.5]],
    // the stalls door, the side aisle, the rostra, the stage and the wing (tests/e2e/kursaal.hall.js)
    [[-8.0, -84.5, 1.5], [-7.8, -89.0, 1.5], [-7.75, -97.0, 1.5], [-7.75, -108.4, 1.5], [-4.7, -108.45, 1.5], [-5.5, -111.0, 1.5]],
    [[-5.6, -112.6, 3], [-8.6, -122.5, 3], [-11.8, -124.8, 3], [-13.45, -124.75, 3]],
    // the catwalk and the east fly galleries
    [[-12.4, -115.5, 9.5], [12.5, -115.5, 9.5]],
    [[13.45, -116.2, 15.5], [13.45, -123.3, 15.5]],
    [[12.55, -123.4, 15.5], [12.55, -114.5, 23.5], [8.0, -114.5, 23.5]],
  ];
  const near = (bvh, p) => { const h = bvh.closestPointToPoint(p, {}, 0, 1); return h ? h.distance : 9; };
  const bad = [];
  for (const r of routes) for (let i = 0; i + 1 < r.length; i++) {
    const [ax, az, ah] = r[i], [bx, bz, bh] = r[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
    for (let k = 0; k <= n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, from = ah + (bh - ah) * k / n;
      const y = down(bare.bvh, x, from, z);
      if (y === null) continue;
      for (const up of [0.4, 0.9, 1.4]) {
        const p = V(x, y + up, z), dd = near(zone.bvh, p), db = near(bare.bvh, p);
        if (dd < 0.32 && dd < db - 1e-3) { bad.push(`(${x.toFixed(2)}, ${(y + up).toFixed(2)}, ${z.toFixed(2)}): ${dd.toFixed(2)} m from dressing`); break; }
      }
    }
  }
  assert.deepEqual(bad.slice(0, 12), []);
});

test('dress: the dressing is in its own meshes, apart from the architecture', () => {
  // (a mesh of the dressing never holds architecture, so switching an area off hides only things)
  let n = 0;
  zone.full.traverse((o) => {
    if (!o.isMesh) return;
    const r = o.userData.region;
    if (r && r.startsWith('dress:')) n++;
  });
  assert.ok(n >= 12, `${n} dressing meshes`);
  assert.ok(zone.tris > bare.tris, 'the dressing adds triangles');
  // the architecture's own collision is unchanged except for the solid boxes of the big things
  assert.ok(zone.colGeo.attributes.position.count >= bare.colGeo.attributes.position.count);
});
