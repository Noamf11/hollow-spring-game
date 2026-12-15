// The Deep's districts, built in Node: each builder is a generator that yields often (so the
// streamer can spread it over frames), makes cells no bigger than DEEP.stream.cell, keeps its
// bookmarks inside its own area, and stands its stage under the music's point in deep.layout.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DEEP, inBox } from '../../src/world/zones/deep.layout.js';
import { DEEP_BUILDERS, inDeepWater } from '../../src/world/zones/deep.js';
import { FIGURE_KINDS, figureGeo } from '../../src/world/zones/deep.sets.js';

const VC = new Set(['terrazzo', 'canvas', 'figure']);
function fakeMats() {
  return new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) { const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1; m.vertexColors = VC.has(k); t[k] = m; }
      return t[k];
    },
  });
}

const built = new Map();
function build(name) {
  if (built.has(name)) return built.get(name);
  const gen = DEEP_BUILDERS[name](fakeMats());
  let r = gen.next(), steps = 0, longest = 0;
  for (;;) { const t0 = performance.now(); r = gen.next(); longest = Math.max(longest, performance.now() - t0); steps++; if (r.done) break; }
  const out = { zone: r.value, steps, longest };
  built.set(name, out);
  return out;
}

test('every built district of the plan has a builder, and every builder a district', () => {
  const plan = Object.values(DEEP.districts).filter((d) => d.built).map((d) => d.zone).concat(DEEP.shaft.zone).sort();
  assert.deepEqual(Object.keys(DEEP_BUILDERS).sort(), plan);
});

for (const name of Object.keys(DEEP_BUILDERS)) {
  test(`${name}: built a slice at a time, into cells, with its bookmarks inside it`, () => {
    const { zone, steps } = build(name);
    assert.ok(steps >= 4, `yields between pieces (${steps} steps)`);
    assert.ok(zone.cells.length >= 1 && zone.bvh, 'cells and a collision tree');
    const area = name === 'deep.shaft' ? DEEP.shaft.area : Object.values(DEEP.districts).find((d) => d.zone === name).area;
    for (const c of zone.cells) {
      const s = c.box.getSize(new THREE.Vector3());
      // a cell's pieces may reach a little past its square (a facade, a curtain), never far
      assert.ok(s.x < DEEP.stream.cell + 24 && s.z < DEEP.stream.cell + 24, `cell ${c.group.name} is ${s.x.toFixed(0)} x ${s.z.toFixed(0)} m`);
      assert.ok(c.tris < 400000, `cell ${c.group.name}: ${c.tris} triangles`);
    }
    assert.ok(Object.keys(zone.marks).length >= 2, 'bookmarks');
    for (const [k, m] of Object.entries(zone.marks)) {
      assert.ok(inBox(area, ...m.pos, 6) || inDeepWater(...m.pos), `mark ${k} is in the district or its water`);
      assert.ok(inDeepWater(...m.pos), `mark ${k} is under water`);
    }
    // every lamp is a real registered lamp, so the fixed pool of lights can light it
    for (const l of zone.lamps) assert.ok(l.mesh && l.power > 0 && l.range > 0);
  });
}

test('the stages under the music: each built district has lamps near its music point', () => {
  for (const s of DEEP.stages) {
    const d = Object.values(DEEP.districts).find((x) => x.zone === s.id.split('.').slice(0, 2).join('.'));
    if (!d || !d.built) continue;
    const { zone } = build(d.zone);
    const near = zone.lamps.filter((l) => l.pos.distanceTo(new THREE.Vector3(...s.pos)) < 12);
    assert.ok(near.length >= 1, `${s.id}: a lamp over its stage`);
  }
});

test('the frozen people: every kind a closed little body, coloured, standing on its origin', () => {
  for (const k of FIGURE_KINDS) {
    const g = figureGeo(k);
    assert.ok(g.attributes.color && g.attributes.uv && g.attributes.position.count / 3 < 700, `${k}: ${g.attributes.position.count / 3} triangles`);
    g.computeBoundingBox();
    const b = g.boundingBox;
    assert.ok(b.min.y > -0.05 && b.max.y < 2.2 && b.max.y > 1.0, `${k} is person-sized (${b.min.y.toFixed(2)}..${b.max.y.toFixed(2)})`);
  }
});
