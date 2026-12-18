// Checks of the baked light at run time (src/engine/rgbm.js, lightmaps.js, gi.js setBaked):
// the 8-bit encoding gives back what was baked, a bake for other geometry is refused (the zone
// keeps the live bounce light, with one warning), a matching bake is loaded into one texture,
// and baked probes land where three.js's probe grid reads them. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { rgbmEncode, rgbmDecode } from '../../src/engine/rgbm.js';
import { Lightmaps, checkManifest, layerWeights, lampLevel, LM_LOADED, LM_SLOTS, decodeProbes, zoneLayers, duskShare } from '../../src/engine/lightmaps.js';
import fs from 'node:fs';
import { GU } from '../../src/engine/materials.js';
import { GI } from '../../src/engine/gi.js';
import { probeGrid, probeKey } from '../../src/world/zones/deep.sets.js';

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

test('RGBM: encode then decode gives the light back (bright and very dark)', () => {
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  const range = 4;
  let worst = 0;
  for (let i = 0; i < 4000; i++) {
    const s = i < 2000 ? range : 0.01;            // half bright, half in a dark corner
    const c = [rnd() * s, rnd() * s, rnd() * s];
    const { rgb, m } = rgbmEncode(c, range);
    assert.ok(rgb.every((v) => Number.isInteger(v) && v >= 0 && v <= 255) && m >= 1 && m <= 255);
    const d = rgbmDecode(rgb, m, range);
    worst = Math.max(worst, Math.abs(lum(d) - lum(c)) / Math.max(lum(c), range * 1e-3));
  }
  assert.ok(worst < 0.03, `worst relative error ${worst}`);
  assert.deepEqual(rgbmDecode(rgbmEncode([0, 0, 0], range).rgb, rgbmEncode([0, 0, 0], range).m, range), [0, 0, 0]);
});

test('RGBM: the game reads the files exactly as tools/bake/encode.py wrote them', () => {
  // values printed by encode.py (rgbm_encode / rgbm_decode) for the same inputs, range 4
  const cases = [
    [[0.5, 0.25, 0.01], [253, 179, 36], 91, [0.50144482, 0.25100833, 0.01015283]],
    [[3.9, 0, 1e-4], [255, 0, 1], 252, [3.90643597, 0, 6.0076e-5]],
    [[10, 5, 1], [255, 255, 128], 255, [4, 4, 1.00785863]],      // brighter than the range: kept at the range
  ];
  for (const [c, rgb, m, back] of cases) {
    const e = rgbmEncode(c, 4);
    assert.deepEqual(e.rgb, rgb); assert.equal(e.m, m);
    rgbmDecode(rgb, m, 4).forEach((v, k) => assert.ok(Math.abs(v - back[k]) < 1e-6 * Math.max(1, back[k]) + 1e-9, `${v} vs ${back[k]}`));
  }
});

// a zone with 2 lightmap pages of 4 x 4 texels, and the bake that fits it
function fakeZone(name, hash = 'abc12345') {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  geo.setAttribute('hsLm', new THREE.BufferAttribute(new Float32Array([0.2, 0.2, 1, 1.5, 0.2, 1, 1.5, 0.6, 1]), 3));
  const full = new THREE.Group(); full.add(new THREE.Mesh(geo));
  return { name, full, lightmap: { pages: 2, size: 4, hash }, lamps: [{ group: 'main', power: 30, on: true }, { group: 'main', power: 10, on: false }] };
}
function fakeManifest(hash = 'abc12345') {
  const files = [0, 1].map((p) => ({ rgb: `x-${p}.webp`, m: `x-${p}.m.webp` }));
  return {
    version: 1, zone: 'z', hash, size: 4, pages: 2, pad: 2, density: 10, encoding: 'rgbm-sqrt-split',
    layers: [{ name: 'sun', range: 2, files }, { name: 'sky', range: 1, files }, { name: 'lamps', range: 8, files, groups: ['main'] }],
    bake: { sun: { color: [1, 0.8, 0.5], intensity: 9 }, fill: { color: [0.6, 0.7, 1], intensity: 0.5 } },
    probes: { file: 'probes.bin', min: [0, 0, 0], max: [2, 2, 3], res: [2, 2, 3] },
  };
}
function fakeGame(extra = {}) {
  const calls = { setBaked: 0, mix: [] };
  const game = {
    test: true, lmWanted: true, Q: { lm: 1 },
    env: { sun: { color: new THREE.Color(1, 0.8, 0.5), intensity: 9 }, cur: { fill: [0.6, 0.7, 1], fillI: 0.5 } },
    gi: { setBaked: () => { calls.setBaked++; }, mixBaked: (n, w) => calls.mix.push(w) },
    ...extra,
  };
  return { game, calls };
}

test('a bake for other geometry is refused: the zone keeps the live bounce light, one warning', async () => {
  assert.equal(checkManifest(fakeManifest(), fakeZone('a')), null);
  assert.match(checkManifest(fakeManifest('ffff0000'), fakeZone('a')), /other geometry/);
  assert.match(checkManifest(null, fakeZone('a')), /no baked light/);
  assert.match(checkManifest({ ...fakeManifest(), pages: 3 }, fakeZone('a')), /page count/);
  assert.match(checkManifest({ ...fakeManifest(), layers: fakeManifest().layers.slice(0, 2) }, fakeZone('a')), /missing: lamps/);

  GU.uLmOn.value = 0;
  const warnings = [];
  const { game } = fakeGame();
  const lm = new Lightmaps(game, { fetchJSON: async () => fakeManifest('ffff0000'), warn: (t) => warnings.push(t), loadPixels: async () => { throw new Error('must not load pictures'); } });
  const a = fakeZone('a'), b = fakeZone('b');
  assert.equal(await lm.load([a, b]), false);
  assert.equal(lm.active, false);
  assert.equal(GU.uLmOn.value, 0);
  assert.equal(warnings.length, 1, 'one warning for the whole game, not one per zone');
  assert.match(warnings[0], /live bounce light/);
  // the surfaces are not marked as baked, so the shader ignores the lightmap for them
  assert.equal(a.full.children[0].geometry.attributes.hsLm.array[2], 1);
  // a missing bake (404) is refused the same way
  const lm2 = new Lightmaps(fakeGame().game, { fetchJSON: async () => null, warn: (t) => warnings.push(t) });
  assert.equal(await lm2.load([fakeZone('c')]), false);
  // outside test mode nothing is printed
  const quiet = [];
  const lm3 = new Lightmaps(fakeGame({ test: false }).game, { fetchJSON: async () => null, warn: (t) => quiet.push(t) });
  await lm3.load([fakeZone('d')]);
  assert.equal(quiet.length, 0);
});

test('a matching bake is loaded: one texture, surfaces marked, layer weights set, probes handed to gi', async () => {
  const pix = (v) => ({ width: 4, height: 4, data: new Uint8ClampedArray(64).fill(v) });
  const loaded = [];
  const { game, calls } = fakeGame();
  const lm = new Lightmaps(game, {
    fetchJSON: async () => fakeManifest(),
    fetchBin: async () => new Float32Array(3 * 12 * 27).fill(0.5),
    loadPixels: async (url) => { loaded.push(url.split('/').pop()); return pix(url.endsWith('.m.webp') ? 200 : 100); },
  });
  const z = fakeZone('a');
  assert.equal(await lm.load([z]), true);
  assert.equal(lm.active, true); assert.equal(GU.uLmOn.value, 1);
  assert.equal(loaded.length, 2 * 3 * 2, 'colour and M picture for each page of each layer');
  const t = lm.texture;
  assert.equal(t.image.depth, 6, '2 pages x 3 layers'); assert.equal(t.image.width, 4);
  assert.deepEqual([...t.image.data.slice(0, 4)], [100, 100, 100, 200], 'colour in rgb, M in alpha');
  const a = z.full.children[0].geometry.attributes.hsLm.array;
  assert.equal(a[2], LM_LOADED); assert.equal(a[0], Math.fround(0.2), 'page and place untouched');
  // weights: today's sun and sky equal the bake's -> 1; lamps: 30 of 40 power on -> 0.75
  const w = calls.mix[0];
  w[0].forEach((v) => assert.ok(Math.abs(v - 1) < 1e-9)); w[1].forEach((v) => assert.ok(Math.abs(v - 1) < 1e-9));
  assert.equal(w[2][0], 0.75);
  assert.ok(Math.abs(GU.uLmW.value[2].x - 0.75 * 8 * Math.PI) < 1e-9, 'lamps weight times range times pi');
  assert.equal(calls.setBaked, 1);
  // nothing changed: no new work; a lamp switched off: the lamp layer follows
  lm.update(); assert.equal(calls.mix.length, 1);
  z.lamps[0].shown = 0; lm.update();
  assert.equal(calls.mix.length, 2); assert.equal(calls.mix[1][2][0], 0);
  GU.uLmOn.value = 0;
});

test('lamp level and layer weights', () => {
  assert.equal(lampLevel([{ group: 'a', power: 10, shown: 1 }, { group: 'b', power: 30, shown: 0.5 }]), 25 / 40);
  assert.equal(lampLevel([{ group: 'a', power: 10, shown: 1 }, { group: 'b', power: 30, shown: 0.5 }], ['b']), 0.5);
  assert.equal(lampLevel([]), 0);
  const w = layerWeights(fakeManifest(), { sun: [1, 0.8, 0.5], sunI: 4.5, fill: [0.6, 0.7, 1], fillI: 1, lamps: 0.2 });
  w[0].forEach((v) => assert.ok(Math.abs(v - 0.5) < 1e-9));
  w[1].forEach((v) => assert.ok(Math.abs(v - 2) < 1e-9));
  assert.deepEqual(w[2], [0.2, 0.2, 0.2]);
});

// the same bake with the dusk pair added (tools/bake/dusk.py): the dusk sun is redder and weaker
function duskManifest() {
  const m = fakeManifest(), files = [0, 1].map((p) => ({ rgb: `d-${p}.webp`, m: `d-${p}.m.webp` }));
  m.layers.push({ name: 'sunDusk', range: 1, files }, { name: 'skyDusk', range: 0.5, files });
  m.bakeDusk = { time: 2, sun: { color: [1, 0.5, 0.2], intensity: 5 }, fill: { color: [0.55, 0.6, 0.95], intensity: 0.3 } };
  return m;
}

test('dusk: the golden and dusk layers cross-fade with the clock, and a zone baked at dusk packs 5 layers', async () => {
  assert.deepEqual(zoneLayers(fakeManifest()), ['sun', 'sky', 'lamps']);
  assert.deepEqual(zoneLayers(duskManifest()), ['sun', 'sky', 'lamps', 'sunDusk', 'skyDusk']);
  // half a pair, or no record of the dusk light, is not used
  const half = duskManifest(); half.layers.pop();
  assert.deepEqual(zoneLayers(half), ['sun', 'sky', 'lamps']);
  const noRecord = duskManifest(); delete noRecord.bakeDusk;
  assert.deepEqual(zoneLayers(noRecord), ['sun', 'sky', 'lamps']);
  assert.equal(duskShare(0), 0); assert.equal(duskShare(0.2), 0); assert.equal(duskShare(1), 0.5); assert.equal(duskShare(1.8), 1); assert.equal(duskShare(3), 1);
  // golden hour: only the golden pair (the dusk pair weighs exactly 0, so the shader skips it)
  const gold = layerWeights(duskManifest(), { sun: [1, 0.8, 0.5], sunI: 9, fill: [0.6, 0.7, 1], fillI: 0.5, lamps: 0, time: 0 });
  assert.equal(gold.length, 5);
  gold[0].forEach((v) => assert.ok(Math.abs(v - 1) < 1e-9)); assert.deepEqual(gold[3], [0, 0, 0]); assert.deepEqual(gold[4], [0, 0, 0]);
  // at the dusk bake's own time and light: only the dusk pair, each at 1
  const dusk = layerWeights(duskManifest(), { sun: [1, 0.5, 0.2], sunI: 5, fill: [0.55, 0.6, 0.95], fillI: 0.3, lamps: 0, time: 2 });
  assert.deepEqual(dusk[0], [0, 0, 0]); assert.deepEqual(dusk[1], [0, 0, 0]);
  dusk[3].forEach((v) => assert.ok(Math.abs(v - 1) < 1e-9)); dusk[4].forEach((v) => assert.ok(Math.abs(v - 1) < 1e-9));
  // halfway: half of each
  const mid = layerWeights(duskManifest(), { sun: [1, 0.5, 0.2], sunI: 5, fill: [0.55, 0.6, 0.95], fillI: 0.3, lamps: 0, time: 1 });
  mid[3].forEach((v) => assert.ok(Math.abs(v - 0.5) < 1e-9));

  // loading: 2 pages x 5 layers in the texture; the shader is told 5 layers for this zone
  const pix = (v) => ({ width: 4, height: 4, data: new Uint8ClampedArray(64).fill(v) });
  const { game, calls } = fakeGame();
  game.env.time = 0;
  const lm = new Lightmaps(game, {
    fetchJSON: async () => duskManifest(),
    fetchBin: async () => new Float32Array(5 * 12 * 27).fill(0.5),
    loadPixels: async (url) => pix(url.includes('/d-') ? 50 : 100),
  });
  assert.equal(await lm.load([fakeZone('a')]), true);
  assert.equal(lm.texture.image.depth, 10, '2 pages x 5 layers');
  // page 0: layers 0..4, then page 1: layers 5..9; the dusk pair are layers 3 and 4 of each page
  const at = (layer) => lm.texture.image.data[layer * 4 * 4 * 4];
  assert.deepEqual([0, 1, 2, 3, 4, 5, 8].map(at), [100, 100, 100, 50, 50, 100, 50]);
  assert.equal(GU.uLmN.value[0], 5);
  assert.equal(calls.mix[0].length, 5, 'the probes get 5 weights');
  assert.equal(GU.uLmW.value[3].x, 0, 'dusk sun weight 0 at golden hour');
  assert.ok(GU.uLmW.value[0].x > 0);
  assert.equal(LM_SLOTS, 5);
  GU.uLmOn.value = 0; GU.uLmN.value[0] = 3;
});

test('the Deep: a district is baked into its probe grid only, loaded as it streams in and dropped as it goes', async () => {
  // the grid: about 6 m apart across, 4 m up; a huge district gets a coarser one, capped
  const g = probeGrid({ x0: -42, x1: 42, y0: -46, y1: -12, z0: -240, z1: -98 });
  assert.deepEqual(g.res, [14, 9, 24]);
  const big = probeGrid({ x0: -300, x1: 300, y0: -92, y1: -12, z0: -420, z1: -372 });
  assert.ok(big.res[0] * big.res[1] * big.res[2] <= 9000, JSON.stringify(big.res));
  // the key follows the lamps, not the level of detail
  const lamp = (x) => ({ pos: new THREE.Vector3(x, -20, -100), power: 10 });
  const zone = { name: 'deep.test', cells: [1, 2], lamps: [lamp(1), lamp(2)], probeGrid: { min: [0, 0, 0], max: [2, 2, 3], res: [2, 2, 3] } };
  zone.probeKey = probeKey(zone);
  assert.equal(probeKey({ ...zone, lamps: [lamp(1), lamp(2)] }), zone.probeKey);
  assert.notEqual(probeKey({ ...zone, lamps: [lamp(1), lamp(3)] }), zone.probeKey);
  const man = { version: 1, encoding: 'probes-only', probeKey: zone.probeKey, probes: { file: 'probes.json', min: [0, 0, 0], max: [2, 2, 3], res: [2, 2, 3], layers: ['sky', 'lamps'] } };
  const urls = [], set = [], mixed = [], removed = [];
  const game = { test: true, lmWanted: true, Q: { lm: 1 }, world: { zones: new Map([['deep.test', zone]]) },
    gi: { on: true, setBaked: (z, p) => set.push([z.name, p.data.length]), mixBaked: (n, w) => mixed.push(w), removeZone: (n) => removed.push(n) } };
  const warnings = [];
  const lm = new Lightmaps(game, { fetchJSON: async (u) => { urls.push(u); return man; }, fetchBin: async () => new Float32Array(2 * 12 * 27).fill(1), warn: (t) => warnings.push(t) });
  const p = lm.loadProbes(zone, { sky: 0.2, lamps: 1 });
  await lm.settled();
  assert.equal(await p, true);
  assert.match(urls[0], /lightmaps\/deep_test\/lightmap\.json$/, 'a dot in the name becomes _ in the folder');
  assert.deepEqual(set, [['deep.test', 2 * 12 * 27]]);
  assert.deepEqual(mixed[0], [[0.2, 0.2, 0.2], [1, 1, 1]]);
  assert.ok(lm.probeZones.has('deep.test'));
  lm.dropProbes(zone);
  assert.deepEqual(removed, ['deep.test']); assert.ok(!lm.probeZones.has('deep.test'));
  // a bake for other lamps is refused, with one warning
  const lm2 = new Lightmaps(game, { fetchJSON: async () => ({ ...man, probeKey: 'ffffffff' }), warn: (t) => warnings.push(t) });
  assert.equal(await lm2.loadProbes(zone, { sky: 1, lamps: 1 }), false);
  assert.match(warnings[0], /other lamps/);
});

test('baked probes go where three.js reads them (7 sub-volumes, one spare slice each side)', () => {
  const scene = new THREE.Scene();
  const gi = new GI({ Q: { gi: 0 }, lmWanted: true, scene });
  assert.equal(gi.dummies.length, 2);
  assert.ok(gi.dummies.every((d) => d.texture), 'dummies count as grids from the start');
  const [nx, ny, nz] = [2, 2, 3], count = nx * ny * nz;
  // layer 0 only: probe p, coefficient k, channel c = p * 100 + k * 3 + c
  const data = new Float32Array(2 * count * 27);
  for (let p = 0; p < count; p++) for (let k = 0; k < 27; k++) data[p * 27 + k] = p * 100 + k;
  gi.setBaked({ name: 'z' }, { min: [0, 0, 0], max: [2, 2, 3], res: [nx, ny, nz], data });
  gi.mixBaked('z', [[1, 1, 1], [0, 0, 0]]);
  const e = gi.grids.get('z'), out = e.grid.texture.image.data;
  assert.equal(e.grid.texture.image.depth, 7 * (nz + 2));
  const texel = (x, y, slice) => [...out.slice((x + y * nx + slice * nx * ny) * 4, (x + y * nx + slice * nx * ny) * 4 + 4)];
  // probe (1, 0, 2): index 1 + 0 + 2 * 4 = 9; sub-volume 3 holds coefficients 12..15 (c4.rgb, c5.r)
  assert.deepEqual(texel(1, 0, 3 * (nz + 2) + 1 + 2), [912, 913, 914, 915]);
  // the spare slices copy the first and last real ones
  assert.deepEqual(texel(1, 0, 3 * (nz + 2) + nz + 1), [912, 913, 914, 915]);
  assert.deepEqual(texel(0, 1, 0), [200, 201, 202, 203]);
  // the last sub-volume holds c8 and a zero
  assert.deepEqual(texel(0, 0, 6 * (nz + 2) + 1), [24, 25, 26, 0]);
  // a fixed zone is never re-rendered
  gi.request('z'); assert.equal(gi.pending.size, 0);
  assert.equal(e.grid.boundingBox.max.z, 3);
});

test('probe numbers stored as base64 JSON come back bit for bit, and the hall\'s file is whole', () => {
  // the page host serves no .bin files, so bakes write the float32 bytes as base64 in JSON
  const f = new Float32Array([0, -0, 1.5, -2.25e-7, 3.4e38, 1 / 3, NaN]);
  const b64 = Buffer.from(f.buffer).toString('base64');
  const back = decodeProbes({ data: b64, count: f.length });
  assert.deepEqual(new Uint8Array(back.buffer), new Uint8Array(f.buffer));
  assert.throws(() => decodeProbes({ data: b64, count: 3 }), /the file says 3/);
  const dir = new URL('../../assets/lightmaps/greatHall/', import.meta.url);
  const man = JSON.parse(fs.readFileSync(new URL('lightmap.json', dir)));
  assert.equal(man.probes.file, 'probes.json');
  const pr = decodeProbes(JSON.parse(fs.readFileSync(new URL(man.probes.file, dir))));
  const [x, y, z] = man.probes.res;
  assert.equal(pr.length, man.probes.layers.length * x * y * z * 27);
  assert.ok(pr.every(Number.isFinite), 'every baked probe number is a real number');
});

// The medium preset loads the pages at 0.75 size. Each new pixel must hold the light of the place
// it covers (the old loop copied whole pixels only and so read the top-left three quarters of
// every page: every surface got the light of a point a quarter of the way toward the corner).
test('a page shrunk to 0.75 keeps each patch of light where it was', async () => {
  const { packSlot, axisTaps } = await import('../../src/engine/lightmaps.js');
  // the weights of each new pixel add up to one and cover the old row exactly once
  const T = axisTaps(2048, 1536), cover = new Float64Array(2048);
  for (const t of T) { let sum = 0; for (let k = 0; k < t.length; k += 2) { sum += t[k + 1]; cover[t[k]] += t[k + 1] * (2048 / 1536); } assert.ok(Math.abs(sum - 1) < 1e-9); }
  for (const v of cover) assert.ok(Math.abs(v - 1) < 1e-9);
  // a page that is dark except a bright square at (1600..1700, 400..500): after shrinking, the
  // bright square is at three quarters of those places, and the old top-left crop would miss it
  const size = 2048, c = new Uint8ClampedArray(size * size * 4), m = new Uint8ClampedArray(size * size * 4);
  for (let y = 400; y < 500; y++) for (let x = 1600; x < 1700; x++) { const i = (y * size + x) * 4; c[i] = c[i + 1] = c[i + 2] = 200; m[i] = 250; }
  const n = 1536, out = new Uint8Array(n * n * 4);
  packSlot(out, 0, c, m, size, size / n);
  const at = (x, y) => out[(y * n + x) * 4 + 3];
  assert.equal(at(1237, 337), 250);                 // the middle of the square, 0.75 x (1650, 450)
  assert.equal(at(1650 * 0.75 | 0, 200), 0);        // above it: dark
  assert.equal(at(1199, 299), 0);                   // just outside its top-left corner (1200, 300)
  assert.ok(at(1200, 300) > 240 && at(1274, 374) > 240);
});
