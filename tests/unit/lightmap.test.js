// Checks of the lightmap places (src/world/kit/lightmapUV.js): charts never overlap, every
// chart keeps its margin, the same zone always gets the same places, and a box is split into
// its faces. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { chartPiece, packRects, lightmapUV } from '../../src/world/kit/lightmapUV.js';
import { boxArrays, ZoneBuilder } from '../../src/world/kit/builder.js';
import { buildGreatHall } from '../../src/world/zones/greatHall.js';
import { buildKursaal } from '../../src/world/zones/kursaal.js';

function fakeMats() {
  return new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) {
        const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1;
        m.vertexColors = k === 'terrazzo'; m.userData.wet = k === 'terrazzo';
        if (['glass', 'ivy', 'leaf', 'leafDry', 'paintedGlass'].includes(k)) m.userData.lightmap = false;
        t[k] = m;
      }
      return t[k];
    },
  });
}

// rects with margins must not overlap and must stay inside their page
function assertPacked(rects, at, size, pad) {
  const boxes = rects.map((r, i) => ({ p: at[i][0], x0: at[i][1], y0: at[i][2], x1: at[i][1] + Math.min(size, r[0] + 2 * pad), y1: at[i][2] + Math.min(size, r[1] + 2 * pad) }));
  for (const b of boxes) assert.ok(b.x0 >= 0 && b.y0 >= 0 && b.x1 <= size && b.y1 <= size, 'inside its page');
  // sweep per page: sort by x, compare with the ones still open
  const byPage = new Map();
  for (const b of boxes) { if (!byPage.has(b.p)) byPage.set(b.p, []); byPage.get(b.p).push(b); }
  for (const list of byPage.values()) {
    list.sort((a, b) => a.x0 - b.x0);
    const open = [];
    for (const b of list) {
      for (let i = open.length - 1; i >= 0; i--) if (open[i].x1 <= b.x0) open.splice(i, 1);
      for (const o of open) assert.ok(o.y1 <= b.y0 || b.y1 <= o.y0, `charts overlap on page ${b.p}`);
      open.push(b);
    }
  }
}

test('packing: no two charts (with their margins) overlap, and all stay on their page', () => {
  let s = 7; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const rects = Array.from({ length: 3000 }, () => [1 + Math.floor(R() * R() * 120), 1 + Math.floor(R() * R() * 90)]);
  rects.push([500, 3], [3, 400], [250, 250]);
  const { at, pages } = packRects(rects, 512, 2);
  assert.ok(pages >= 2, 'needed more than one page');
  assertPacked(rects, at, 512, 2);
});

test('packing is the same every time (and does not depend on anything but the list)', () => {
  const rects = Array.from({ length: 500 }, (_, i) => [1 + (i * 37) % 61, 1 + (i * 53) % 47]);
  const a = packRects(rects, 256, 2), b = packRects(rects.map((r) => r.slice()), 256, 2);
  assert.deepEqual(a.at, b.at);
});

test('a bevelled box becomes six charts, laid flat at the right size', () => {
  const box = boxArrays(0, 0, 0, 2, 1, 0.5, 0.02);
  const c = chartPiece(box.pos, 10);
  assert.equal(c.sizes.length, 6, 'one chart per face, the bevels joined to them');
  const areas = c.sizes.map(([w, h]) => w * h).sort((a, b) => b - a);
  assert.ok(areas[0] >= 200 && areas[0] <= 231, `the 2 x 1 m face is about 20 x 10 pixels (got ${areas[0]})`);
  // every vertex lies on its chart: 0 .. size
  for (let v = 0; v < c.loc.length / 2; v++) {
    const [w, h] = c.sizes[c.tri[(v / 3) | 0]];
    assert.ok(c.loc[v * 2] >= -1e-4 && c.loc[v * 2] <= w + 1e-4 && c.loc[v * 2 + 1] >= -1e-4 && c.loc[v * 2 + 1] <= h + 1e-4);
  }
});

test('each chart keeps its margin: no corner comes closer than pad pixels to another chart', () => {
  const pieces = [];
  for (let i = 0; i < 60; i++) pieces.push({ pos: boxArrays(i, 0, 0, i + 0.3 + (i % 7) * 0.4, 0.2 + (i % 5) * 0.3, 0.5, i % 2 ? 0.01 : 0).pos, scale: 10 });
  const size = 128, pad = 2, r = lightmapUV(pieces, { size, pad });
  assertPacked(r.rects, r.at, size, pad);
  // every vertex sits inside its own chart's inner box (margin excluded)
  let k = 0;
  for (const p of pieces) {
    const c = chartPiece(p.pos, p.scale), uv = r.uv[pieces.indexOf(p)];
    for (let v = 0; v < uv.length / 3; v++) {
      const ci = k + c.tri[(v / 3) | 0], [pg, x, y] = r.at[ci], [w, h] = r.rects[ci];
      const page = Math.floor(uv[v * 3]), px = (uv[v * 3] - page) * size, py = uv[v * 3 + 1] * size;
      assert.equal(page, pg);
      assert.ok(px >= x + pad - 1e-3 && px <= x + pad + w + 1e-3 && py >= y + pad - 1e-3 && py <= y + pad + h + 1e-3, 'vertex inside its chart, margin kept clear');
      assert.equal(uv[v * 3 + 2], 1);
    }
    k += c.sizes.length;
  }
});

// The Kursaal is built finer at high and ultra (Q.detail) than at low and medium. Whatever is merged
// into the baked light must have the same shape at both, or the one bake (made at medium) does not
// fit and the zone falls back to the live bounce light at high and ultra.
test('the Kursaal has the same lightmap fingerprint at every level of detail', () => {
  const a = buildKursaal(fakeMats(), { detail: 0 }), b = buildKursaal(fakeMats(), { detail: 1 });
  assert.ok(a.lightmap && a.lightmap.pages >= 1);
  assert.equal(a.lightmap.charts, b.lightmap.charts);
  assert.equal(a.lightmap.hash, b.lightmap.hash);
});

test('the Great Hall gets the same lightmap places and fingerprint on every build', () => {
  const a = buildGreatHall(fakeMats()), b = buildGreatHall(fakeMats());
  assert.ok(a.lightmap && a.lightmap.pages >= 1 && a.lightmap.charts > 1000);
  assert.equal(a.lightmap.hash, b.lightmap.hash);
  const la = a.full.children.filter((m) => m.geometry.attributes.hsLm), lb = b.full.children.filter((m) => m.geometry.attributes.hsLm);
  assert.ok(la.length > 10, 'most merged meshes have lightmap places');
  assert.deepEqual(Array.from(la[3].geometry.attributes.hsLm.array.slice(0, 300)), Array.from(lb[3].geometry.attributes.hsLm.array.slice(0, 300)));
  // glass takes no baked light; instanced pieces neither
  for (const m of a.full.children) {
    if (m.material.userData.lightmap === false || m.isInstancedMesh) assert.ok(!m.geometry.attributes.hsLm || m.isInstancedMesh, `${m.name} has no lightmap places`);
  }
});

test('moving one box changes the fingerprint (the old baked light no longer fits)', () => {
  const make = (x) => { const b = new ZoneBuilder('t', fakeMats()); b.box(x, 0, 0, x + 1, 1, 1, 'stone'); b.box(3, 0, 0, 4, 2, 1, 'plaster'); return b.build().lightmap.hash; };
  assert.equal(make(0), make(0));
  assert.notEqual(make(0), make(0.01));
});
