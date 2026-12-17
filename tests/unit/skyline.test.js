// Checks of the town's backdrop (src/world/zones/town.skyline.js): the far houses stand clear of
// every place the player can walk, the hills stay low where the sun sets, and the whole backdrop
// stays cheap to draw. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { skylinePlan, skylineGeometry, hillHeight, farPlan } from '../../src/world/zones/town.skyline.js';
import { T } from '../../src/world/zones/town.layout.js';

// every corner of a house's footprint (front line at x, z; depth d away from the quarter)
const corners = (h) => {
  const hw = h.w / 2;
  return [[-hw, 0], [hw, 0], [hw, h.d], [-hw, h.d]].map(([s, t]) => [h.x + h.ux * s - h.nx * t, h.z + h.uz * s - h.nz * t]);
};
const boxes = Object.values(T.areas).flatMap((v) => (Array.isArray(v[0]) ? v : [v]));

test('the backdrop houses stand at least 8 m from every walkable area', () => {
  const houses = skylinePlan();
  assert.ok(houses.length > 80, `only ${houses.length} houses`);
  for (const h of houses) for (const [x, z] of corners(h)) for (const b of boxes) {
    const dx = Math.max(b[0] - x, 0, x - b[3]), dz = Math.max(b[2] - z, 0, z - b[5]);
    assert.ok(Math.hypot(dx, dz) >= 8, `house at ${h.x.toFixed(1)}, ${h.z.toFixed(1)} is ${Math.hypot(dx, dz).toFixed(1)} m from area ${b}`);
  }
});

test('the far town stays outside the rows and inside the hills', () => {
  const far = farPlan();
  assert.ok(far.length > 300);
  for (const b of far) {
    const r = Math.hypot(b.x, b.z + 40);
    assert.ok(r <= 400, 'past the foot of the hills');
    assert.ok(!(Math.abs(b.x) < 128 + b.w / 2 && b.z - b.d / 2 < 140 && b.z + b.d / 2 > -190), `block at ${b.x}, ${b.z} inside the rows`);
  }
});

test('the hills stay under 1.6 degrees along the sun\'s path and rise elsewhere', () => {
  for (let a = 0; a <= 0.75; a += 0.01) assert.ok(hillHeight(a) <= 1.6 + 1e-9, `${hillHeight(a)} at ${a}`);
  let hi = 0; for (let a = 1.5; a < 5.5; a += 0.05) hi = Math.max(hi, hillHeight(a));
  assert.ok(hi > 3, 'the hills elsewhere are visible');
});

test('the backdrop is under 40 000 triangles, every wall facing out', () => {
  const g = skylineGeometry();
  const tris = g.walls.attributes.position.count / 3 + g.roofs.attributes.position.count / 3 + g.far.attributes.position.count / 3 + g.hills.index.count / 3;
  assert.ok(tris < 40000, `${tris} triangles`);
  // each triangle's winding agrees with its normal (else it is culled from the outside)
  for (const geo of [g.walls, g.roofs, g.far]) {
    const p = geo.attributes.position.array, n = geo.attributes.normal.array;
    for (let i = 0; i < p.length; i += 9) {
      const e1 = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]], e2 = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
      const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const area = Math.hypot(...c);
      if (area < 1e-6) continue;
      assert.ok(c[0] * n[i] + c[1] * n[i + 1] + c[2] * n[i + 2] > 0, `triangle ${i / 9} faces in`);
    }
  }
});
