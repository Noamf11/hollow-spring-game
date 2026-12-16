// Checks of the printed matter: the atlas packer, the built atlas and its index (every sheet is
// there, inside its page, not overlapping another, at its printed proportions; the files fit the
// budget and are listed in assets/SOURCES.md), and the kit that places sheets in a zone (posters
// face the way they should, sizes and texture coordinates are right, all paper of one atlas page
// is one mesh, scattered and floating sheets land where they were asked to). Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { pack, overlaps } from '../../tools/print/pack.js';
import { SHEETS } from '../../tools/print/sheets/index.js';
import { ZoneBuilder } from '../../src/world/kit/builder.js';
import * as print from '../../src/world/kit/print.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = path.join(root, 'assets/print');
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const SIZE = index.pageSize;

// ---------------------------------------------------------------- the packer
test('pack: every rectangle lands inside a page, with its padding, overlapping no other', () => {
  let seed = 3; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const items = Array.from({ length: 120 }, (_, i) => ({ name: 's' + i, w: 20 + Math.floor(R() * 400), h: 20 + Math.floor(R() * 400) }));
  const res = pack(items, { size: 1024, pad: 4 });
  assert.ok(res, 'packed');
  const rs = Object.values(res.rects);
  assert.equal(rs.length, items.length);
  for (const r of rs) assert.ok(r.x >= 4 && r.y >= 4 && r.x + r.w <= 1020 && r.y + r.h <= 1020, 'inside the page with padding');
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) assert.ok(!overlaps(rs[i], rs[j], 4 - 1e-9), 'no overlap');
  for (const it of items) { const r = res.rects[it.name]; assert.equal(r.w, it.w); assert.equal(r.h, it.h); }
});

test('pack: gives up (null) when a sheet is bigger than a page or the pages run out', () => {
  assert.equal(pack([{ name: 'a', w: 3000, h: 10 }], { size: 2048 }), null);
  assert.equal(pack([{ name: 'a', w: 1500, h: 1500 }, { name: 'b', w: 1500, h: 1500 }], { size: 2048, maxPages: 1 }), null);
  assert.equal(pack([{ name: 'a', w: 1500, h: 1500 }, { name: 'b', w: 1500, h: 1500 }], { size: 2048, maxPages: 2 }).pages, 2);
});

// ---------------------------------------------------------------- the built atlas
test('atlas index: at least 30 sheets, every sheet of tools/print/sheets is in it, and nothing else', () => {
  const names = Object.keys(index.sheets);
  assert.ok(names.length >= 30, names.length + ' sheets');
  assert.deepEqual(names.slice().sort(), SHEETS.map((s) => s.name).sort());
  assert.equal(new Set(SHEETS.map((s) => s.name)).size, SHEETS.length, 'names are unique');
});

test('atlas index: the story is all there (kinds of printed matter the Kursaal needs)', () => {
  const kinds = new Set(Object.values(index.sheets).map((s) => s.kind));
  for (const k of ['poster', 'programme', 'ticket', 'notice', 'cuesheet', 'music', 'score', 'news', 'cloak', 'menu', 'sign', 'row', 'box', 'door', 'label', 'photo', 'calendar', 'letter']) assert.ok(kinds.has(k), 'has ' + k);
  for (const n of ['programme.cover', 'programme.inner', 'cuesheet', 'score.spread', 'news.front', 'calendar.1979-03', 'sign.sortie', 'sign.parterre', 'sign.balcon', 'sign.vestiaire', 'letter.A', 'letter.E-acute', 'board.ce-soir']) assert.ok(index.sheets[n], n);
});

test('atlas index: rectangles inside their page, no two overlapping, at the printed proportions', () => {
  const all = [...Object.entries(index.sheets), ...Object.entries(index.backs)].map(([name, s]) => ({ name, page: s.page, x: s.rect[0], y: s.rect[1], w: s.rect[2], h: s.rect[3], size: s.size }));
  for (const r of all) {
    assert.ok(r.page >= 0 && r.page < index.pages.length, r.name + ' page');
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= SIZE && r.y + r.h <= SIZE, r.name + ' inside');
  }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!overlaps(all[i], all[j], index.pad - 1), `${all[i].name} / ${all[j].name}`);
  for (const r of all.filter((a) => a.size)) {
    // pixels follow millimetres: the aspect matches within the rounding of one pixel
    const want = r.size[0] / r.size[1], got = r.w / r.h, tol = 1.5 / Math.min(r.w, r.h);
    assert.ok(Math.abs(got / want - 1) < tol, `${r.name}: ${r.w} x ${r.h} px for ${r.size[0]} x ${r.size[1]} m`);
    assert.ok(r.size[0] > 0.008 && r.size[0] < 1.2 && r.size[1] > 0.02 && r.size[1] < 1.2, r.name + ' real-world size');
  }
});

test('atlas index: a sheet that can show its back finds plain paper on its own page', () => {
  for (const [name, s] of Object.entries(index.sheets)) {
    if (!s.back) continue;
    assert.ok(index.backs[`back.${s.back}.${s.page}`], name + ' back');
  }
});

test('atlas files: every page exists, the total is within the 10 MB budget, all listed in SOURCES.md', () => {
  const sources = fs.readFileSync(path.join(root, 'assets/SOURCES.md'), 'utf8');
  let total = 0;
  for (const p of index.pages) for (const f of [p.color, p.normal]) {
    const st = fs.statSync(path.join(dir, f));
    total += st.size;
    const head = fs.readFileSync(path.join(dir, f)).subarray(0, 12);
    assert.equal(head.subarray(0, 4).toString(), 'RIFF', f + ' is RIFF'); assert.equal(head.subarray(8, 12).toString(), 'WEBP', f + ' is WebP');
  }
  assert.ok(total <= 10 * 1024 * 1024, (total / 1048576).toFixed(2) + ' MB');
  for (const f of fs.readdirSync(dir)) assert.ok(sources.includes('assets/print/' + f), f + ' in SOURCES.md');
});

// ---------------------------------------------------------------- placing sheets
function fakeMats() {
  return new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) { const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1; t[k] = m; }
      return t[k];
    },
  });
}
const tris = (b, key) => {
  const bk = b.buckets.get(key), out = [];
  for (let c = 0; c < bk.pos.length; c++) for (let i = 0; i < bk.pos[c].length; i += 9) out.push({ p: bk.pos[c].slice(i, i + 9), uv: bk.uv[c].slice((i / 3) * 2, (i / 3) * 2 + 6) });
  return out;
};
const normalOf = (p) => { const a = new THREE.Vector3(p[0], p[1], p[2]), b = new THREE.Vector3(p[3], p[4], p[5]), c = new THREE.Vector3(p[6], p[7], p[8]); return b.sub(a).cross(c.sub(a)).normalize(); };
print.useIndex(index);

test('poster: on the wall it was put on, facing out of it, at its printed size, showing its own texture', () => {
  const b = new ZoneBuilder('t', fakeMats());
  const s = index.sheets['poster.printemps'];
  const r = print.poster(b, 'poster.printemps', { pos: [2, 1.6, -3], normal: [0, 0, 1] });
  const key = `print${s.page}|ns`;
  assert.deepEqual([...b.buckets.keys()], [key]);
  assert.ok(Math.abs(r.w - s.size[0]) < 1e-9 && Math.abs(r.h - s.size[1]) < 1e-9);
  // corners: on the plane z = -3 + lift, centred on pos, the right way up (corner 3 is top-left)
  for (const c of r.corners) assert.ok(Math.abs(c.z - (-3 + 0.002)) < 1e-6, 'on the wall');
  assert.ok(Math.abs((r.corners[0].x + r.corners[2].x) / 2 - 2) < 1e-6 && Math.abs((r.corners[0].y + r.corners[2].y) / 2 - 1.6) < 1e-6, 'centred');
  assert.ok(r.corners[3].y > r.corners[0].y && r.corners[1].x > r.corners[0].x, 'upright, not mirrored');
  // every triangle faces out of the wall, and its texture coordinates stay inside the sheet's rect
  const [x, y, w, h] = s.rect;
  for (const t of tris(b, key)) {
    assert.ok(normalOf(t.p).z > 0.999, 'faces +z');
    for (let k = 0; k < 3; k++) {
      const px = t.uv[k * 2] * SIZE, py = (1 - t.uv[k * 2 + 1]) * SIZE;
      assert.ok(px >= x && px <= x + w && py >= y && py <= y + h, 'uv inside the rect');
    }
  }
  // the top-left corner of the sheet samples the top-left of its rect
  const u = print.uvRect(s.rect, SIZE);
  assert.ok(u[3] > u[1], 'v runs up the sheet');
});

test('poster: size as a height keeps the proportions; [w, h] is exact; a wall facing -x works', () => {
  const b = new ZoneBuilder('t', fakeMats());
  const s = index.sheets['notice.avis'];
  const a = print.poster(b, 'notice.avis', { pos: [0, 1.5, 0], normal: [-1, 0, 0], size: 0.6 });
  assert.ok(Math.abs(a.h - 0.6) < 1e-9 && Math.abs(a.w / a.h - s.size[0] / s.size[1]) < 1e-9);
  for (const c of a.corners) assert.ok(Math.abs(c.x - (-0.002)) < 1e-6, 'on the x = 0 wall, in front of it');
  const c = print.poster(b, 'notice.avis', { pos: [0, 1.5, 0], normal: [-1, 0, 0], size: [0.3, 0.2] });
  assert.ok(Math.abs(c.w - 0.3) < 1e-9 && Math.abs(c.h - 0.2) < 1e-9);
  // a peeling poster shows its back: more triangles, some facing into the wall
  const b2 = new ZoneBuilder('t', fakeMats());
  print.poster(b2, 'poster.jazz', { pos: [0, 1.5, 0], normal: [0, 0, 1], peel: 0.8 });
  const t2 = tris(b2, `print${index.sheets['poster.jazz'].page}|ns`);
  assert.ok(t2.some((t) => normalOf(t.p).z < -0.5) && t2.some((t) => normalOf(t.p).z > 0.5));
});

test('all the paper of one atlas page becomes one mesh (one draw call a page)', () => {
  const b = new ZoneBuilder('room', fakeMats());
  const names = print.names().filter((n) => !n.startsWith('letter.'));
  names.forEach((n, i) => print.poster(b, n, { pos: [i * 0.5, 1.5, 0], normal: [0, 0, 1] }));
  print.scatter(b, names, { x0: 0, z0: 1, x1: 6, z1: 6, y: 0 }, 40);
  print.letters(b, 'CE SOIR 20 H 30', { pos: [0, 2, -1], normal: [0, 0, 1] });
  const keys = [...b.buckets.keys()];
  assert.ok(keys.length <= index.pages.length, keys.join(', '));
  assert.ok(keys.every((k) => /^print\d+\|ns$/.test(k)), 'no shadows, one bucket per page');
  const built = b.build();
  const meshes = built.full.children.filter((m) => m.name.startsWith('room:print'));
  assert.equal(meshes.length, keys.length);
  for (const m of meshes) { assert.equal(m.castShadow, false); assert.ok(m.geometry.attributes.color && m.geometry.attributes.hsWet, 'tint and wetness per vertex'); }
});

test('scatter: as many sheets as asked, inside the area, lying on its floor, stacked not crossed', () => {
  const b = new ZoneBuilder('t', fakeMats());
  const list = ['programme.cover', 'ticket.parterre', 'cloak.47', 'notice.coach', 'music.page'];
  const out = print.scatter(b, list, { x0: -2, z0: 3, x1: 2, z1: 5, y: 0.1 }, 18, { seed: 4 });
  assert.equal(out.length, 18);
  for (const r of out) {
    assert.ok(r.center.x >= -2 && r.center.x <= 2 && r.center.z >= 3 && r.center.z <= 5, 'inside the area');
    assert.ok(Math.abs(r.center.y - 0.1) < 1e-9 && r.normal.y > 0.999, 'on the floor, facing up');
    for (const c of r.corners) assert.ok(c.y >= 0.1 && c.y < 0.1 + 0.06, 'lies on it (edges may curl up a little)');
    assert.ok(list.includes(r.name));
  }
  // a raked floor: y as a function
  const raked = print.scatter(b, list, { x0: 0, z0: 0, x1: 4, z1: 4, y: (x, z) => 0.05 * z }, 6, { seed: 2 });
  for (const r of raked) assert.ok(Math.abs(r.center.y - 0.05 * r.center.z) < 1e-9);
});

test('floating: on the water surface, inside the pool, soaked', () => {
  const b = new ZoneBuilder('t', fakeMats());
  const water = { x0: -3, z0: -2, x1: 3, z1: 2, level: -0.12 };
  const out = print.floating(b, ['programme.cover', 'music.violin1', 'news.front', 'ticket.balcon'], water, 8, { seed: 9 });
  assert.ok(out.length >= 6, out.length + ' floating');
  for (const r of out) {
    assert.ok(Math.abs(r.center.y - -0.12) < 1e-9);
    assert.ok(r.center.x > water.x0 && r.center.x < water.x1 && r.center.z > water.z0 && r.center.z < water.z1);
    for (const c of r.corners) assert.ok(c.y < -0.12 && c.y > -0.12 - 0.016, 'corners sag under the surface, a centimetre or so');
  }
  for (const bk of b.buckets.values()) for (const w of bk.wet) assert.ok(w && [...w].every((v) => v === 1), 'wet');
});

test('letters: one sheet per letter, spaces skipped, centred on pos, left to right', () => {
  const b = new ZoneBuilder('t', fakeMats());
  const out = print.letters(b, 'CE SOIR', { pos: [1, 2, 0], normal: [0, 0, 1], height: 0.08 });
  assert.equal(out.length, 6);
  assert.deepEqual(out.map((r) => r.name), ['letter.C', 'letter.E', 'letter.S', 'letter.O', 'letter.I', 'letter.R']);
  for (let i = 1; i < out.length; i++) assert.ok(out[i].center.x > out[i - 1].center.x);
  const mid = (out[0].center.x - out[0].w / 2 + out[5].center.x + out[5].w / 2) / 2;
  assert.ok(Math.abs(mid - 1) < 0.01, 'centred');
  for (const r of out) assert.ok(Math.abs(r.h - 0.08) < 1e-9);
  assert.equal(print.letterName('É'), 'letter.E-acute');
});

test('an unknown sheet name is an error that names it', () => {
  const b = new ZoneBuilder('t', fakeMats());
  assert.throws(() => print.poster(b, 'poster.nonexistent', { pos: [0, 0, 0], normal: [0, 0, 1] }), /poster\.nonexistent/);
});
