// The Deep's skyline (deep.skyline.js): the dark masses and far glows that stand for the districts
// beyond the streamed cells. They must stay inside the city and under its rock, be cheap, and
// only show where the real cells are not drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEEP, inBox } from '../../src/world/zones/deep.layout.js';
import { SKYLINE, Skyline } from '../../src/world/zones/deep.skyline.js';
import { cliffLights } from '../../src/world/zones/deep.dress.js';

const corners = (m) => {
  if (m.box) { const [x0, y0, z0, x1, y1, z1] = m.box; return [[x0, y0, z0], [x1, y1, z1]]; }
  if (m.obox) { const [x, y, z, sx, sy, sz] = m.obox, r = Math.hypot(sx, sz) / 2; return [[x - r, y - sy / 2, z - r], [x + r, y + sy / 2, z + r]]; }
  const [x, y0, z, r0, r1, h] = m.cyl, r = Math.max(r0, r1); return [[x - r, y0, z - r], [x + r, y0 + h, z + r]];
};

test('every mass stands inside the city, under its rock', () => {
  assert.ok(SKYLINE.masses.length > 40);
  for (const m of SKYLINE.masses) for (const p of corners(m)) {
    assert.ok(inBox(DEEP.bounds, ...p, 12), `mass at ${p.map((v) => v.toFixed(0))}`);
    assert.ok(p[1] <= DEEP.top + 0.01, `mass reaches ${p[1].toFixed(1)}`);
  }
});

test('glows are under water, sized, and coloured', () => {
  assert.ok(SKYLINE.glows.length > 100);
  for (const [x, y, z, r, col, k] of SKYLINE.glows) {
    assert.ok([x, y, z, r, k].every(Number.isFinite));
    assert.ok(y < DEEP.top && inBox(DEEP.bounds, x, y, z, 6), `glow at ${x.toFixed(0)}, ${y.toFixed(0)}, ${z.toFixed(0)}`);
    assert.ok(r > 0 && r < 10 && k > 0 && col > 0);
  }
  // the cliffs' border lights have their far glow
  assert.ok(cliffLights().length >= 6);
});

test('the masses only show past the streamed cells: their near distance is inside what the cells draw', () => {
  assert.ok(SKYLINE.near < DEEP.stream.draw && SKYLINE.near > DEEP.stream.draw - 12);
  assert.ok(SKYLINE.glowIn[0] < SKYLINE.glowIn[1] && SKYLINE.glowIn[1] <= DEEP.stream.draw);
});

test('one mesh, one point cloud, cheap', () => {
  const s = new Skyline();
  const tris = s.mesh.geometry.attributes.position.count / 3;
  assert.ok(tris < 20000, `${tris} triangles`);
  assert.equal(s.glows.geometry.attributes.position.count, SKYLINE.glows.length);
  assert.equal(s.mesh.material.userData.rt, false, 'not part of the ray-traced picture');
});
