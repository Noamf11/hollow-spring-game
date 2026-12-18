// Printed matter: posters, programmes, tickets, notices, sheet music, newspapers, signs,
// photographs and the letters of the "Ce soir" board. Every sheet is drawn and aged by code at
// build time (tools/print/build.js) and packed into a few 2048 px atlas pages
// (assets/print/print<N>.webp: colour with torn-edge alpha; print<N>_n.webp: normal map with
// roughness in alpha). assets/print/index.json says where each sheet is and how big it was
// printed. docs/print.md lists the sheets and shows how to place them.
//
// Placing is cheap: every sheet becomes a few triangles in the zone's builder, in the bucket of
// its atlas page, so ALL the paper on one page is one mesh and one draw call, however many
// sheets there are. No shadows (a sheet is a millimetre thick), not solid, not seen by the light
// probes.
//
//   await print.load({ quality })                       once, before building the zone
//   print.poster(b, 'poster.printemps', { pos, normal, up, size, rot, peel, bulge })
//   print.paper(b, 'programme.cover', { pos, normal, yaw, bend, curl, wet })
//   print.scatter(b, ['programme.cover', 'ticket.parterre'], { x0, z0, x1, z1, y }, 20, { drift })
//   print.floating(b, ['music.violin1', 'programme.cover'], { x0, z0, x1, z1, level }, 12)
//   print.letters(b, 'CE SOIR', { pos, normal, up, height })
//
// pos is the centre of the sheet (on the wall, floor or water surface); normal is the way the
// surface faces; up is "up the sheet" for a poster (default world up). size: omitted = the
// printed size from the index; a number = the height in metres (width keeps the proportion);
// [w, h] = exactly that. Every function returns what it placed ([{ name, page, corners }]), so
// tests and debug views can find the sheets again.
import * as THREE from 'three';
import { patchStandard, withMacro } from '../../engine/materials.js';

const BASE = new URL('../../../assets/print/', import.meta.url).href;
let ATLAS = null;          // { index, mats: [material per page] }
let loading = null;

const matKey = (page) => 'print' + page;

// One material per atlas page. alphaTest cuts the torn edges and holes (no sorting needed);
// the roughness comes from the normal map's alpha (glossy photographs and enamel, matte paper);
// `wet` (per vertex, from the builder) darkens and glosses sheets lying in water or puddles,
// the same way it does for stone (materials.js withMacro).
function makeMaterial(page, color = null, normal = null) {
  const m = new THREE.MeshStandardMaterial({
    map: color, normalMap: normal, roughness: 1, metalness: 0,
    alphaTest: 0.5, vertexColors: true, side: THREE.FrontSide,
    // lie on walls and floors without flickering against them
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  });
  m.name = matKey(page);
  m.userData.texScale = 1;
  patchStandard(m);
  withMacro(m, 0.12, { wet: true });
  if (normal) {
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (shader, renderer) => {
      base(shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor *= texture2D( normalMap, vNormalMapUv ).a;');
    };
    m.customProgramCacheKey = () => 'hs-print-1';
  }
  return m;
}

// Loads the index and the atlas pages. quality: 'low' | 'medium' | 'high' | 'ultra'.
// Lower qualities keep the colour sharp (you read it) and shrink the normal maps (you only see
// their light): medium 1024 px normals, low 1024 px colour and 512 px normals.
export function load({ quality = 'high', anisotropy = 8, base = BASE } = {}) {
  if (loading) return loading;
  loading = (async () => {
    const index = await (await fetch(base + 'index.json')).json();
    const size = index.pageSize;
    const limit = { lowest: [1024, 512], low: [1024, 512], medium: [size, 1024], high: [size, size], ultra: [size, size] }[quality] || [size, size];
    const tex = (url, srgb, max) => new Promise((resolve, reject) => {
      new THREE.ImageLoader().load(url, (img) => {
        let src = img;
        if (max < img.width) {
          // smaller copy for slower machines (drawn once while loading)
          const c = document.createElement('canvas'); c.width = c.height = max;
          const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, max, max);
          src = c;
        }
        const t = new THREE.Texture(src);
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = anisotropy; t.needsUpdate = true;
        resolve(t);
      }, undefined, () => reject(new Error('could not load ' + url)));
    });
    const mats = await Promise.all(index.pages.map(async (p, i) => {
      const [c, n] = await Promise.all([tex(base + p.color, true, limit[0]), tex(base + p.normal, false, limit[1])]);
      return makeMaterial(i, c, n);
    }));
    ATLAS = { index, mats };
    return ATLAS;
  })();
  return loading;
}

// Uses an index without loading pictures (unit tests, tools): materials without textures.
export function useIndex(index) {
  ATLAS = { index, mats: index.pages.map((_, i) => makeMaterial(i)) };
  loading = Promise.resolve(ATLAS);
  return ATLAS;
}
export const loaded = () => !!ATLAS;
export const names = () => Object.keys(need().index.sheets);
export const info = (name) => need().index.sheets[name] || null;
export const materials = () => Object.fromEntries(need().mats.map((m, i) => [matKey(i), m]));

function need() {
  if (!ATLAS) throw new Error('print: call print.load() (or useIndex) before placing sheets');
  return ATLAS;
}
function sheet(name) {
  const s = need().index.sheets[name];
  if (!s) throw new Error(`print: no sheet called "${name}"`);
  return s;
}
// The builder draws with the materials it knows by name: add ours to its set once.
function attach(b) {
  need().mats.forEach((m, i) => { if (b.mats[matKey(i)] !== m) b.mats[matKey(i)] = m; });
}

// Texture coordinates of a rectangle of a page (half a pixel inside, so filtering never reads
// the neighbour). Returns [u0, v0, u1, v1] with v0 at the bottom of the sheet.
export function uvRect(rect, size) {
  const [x, y, w, h] = rect, e = 0.5;
  return [(x + e) / size, 1 - (y + h - e) / size, (x + w - e) / size, 1 - (y + e) / size];
}
function sizeOf(s, size) {
  if (Array.isArray(size)) return size;
  if (typeof size === 'number') return [size * (s.size[0] / s.size[1]), size];
  return s.size;
}
function backOf(s) {
  const idx = need().index;
  return idx.backs[`back.${s.back || s.paper}.${s.page}`] || Object.values(idx.backs).find((b) => b.page === s.page) || null;
}

// A small seeded random generator, so placements are the same on every load.
function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
// A frame on a surface: X along the sheet's width, Y up the sheet, N out of the surface.
function frameOf(normal, up, rot = 0) {
  const N = V(normal).normalize();
  let U = up ? V(up) : Math.abs(N.y) > 0.9 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  U.addScaledVector(N, -U.dot(N));
  if (U.lengthSq() < 1e-8) U = Math.abs(N.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  U.normalize();
  let X = new THREE.Vector3().crossVectors(U, N).normalize(), Y = U;
  if (rot) { const q = new THREE.Quaternion().setFromAxisAngle(N, rot); X.applyQuaternion(q); Y = Y.clone().applyQuaternion(q); }
  return { X, Y, N };
}

// Builds a sheet as a grid of nx x ny cells, displaced along N by z(s, t) metres (s, t in 0..1,
// t up the sheet). Front faces show the sheet; with `back`, the back faces show plain paper.
// Adds the triangles to the builder in the bucket of the sheet's page.
function emit(b, name, s, { C, X, Y, N, w, h, nx = 1, ny = 1, z = null, tint = null, wet = 0, back = false }) {
  const idx = need().index, size = idx.pageSize;
  const [u0, v0, u1, v1] = uvRect(s.rect, size);
  const bk = back ? backOf(s) : null, bu = bk ? uvRect(bk.rect, size) : null;
  const P = (i, j) => {
    const si = i / nx, tj = j / ny;
    const d = z ? z(si, tj) : 0;
    return new THREE.Vector3().copy(C).addScaledVector(X, (si - 0.5) * w).addScaledVector(Y, (tj - 0.5) * h).addScaledVector(N, d);
  };
  const grid = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) grid.push(P(i, j));
  // vertex normals from the bent surface (central differences on the grid)
  const at = (i, j) => grid[Math.max(0, Math.min(ny, j)) * (nx + 1) + Math.max(0, Math.min(nx, i))];
  const nrm = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const du = new THREE.Vector3().subVectors(at(i + 1, j), at(i - 1, j)), dv = new THREE.Vector3().subVectors(at(i, j + 1), at(i, j - 1));
    const n = new THREE.Vector3().crossVectors(du, dv).normalize();
    if (n.dot(N) < 0) n.negate();
    nrm.push(n.lengthSq() ? n : N.clone());
  }
  const pos = [], nor = [], uv = [], bpos = [], bnor = [], buv = [];
  const wetArr = [];
  const push = (arrP, arrN, arrU, k, uvv, flip) => { const p = grid[k], n = nrm[k]; arrP.push(p.x, p.y, p.z); arrN.push(flip ? -n.x : n.x, flip ? -n.y : n.y, flip ? -n.z : n.z); arrU.push(uvv[0], uvv[1]); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k00 = j * (nx + 1) + i, k10 = k00 + 1, k01 = k00 + nx + 1, k11 = k01 + 1;
    const uvf = (k) => { const ii = k % (nx + 1), jj = Math.floor(k / (nx + 1)); return [u0 + (u1 - u0) * (ii / nx), v0 + (v1 - v0) * (jj / ny)]; };
    for (const k of [k00, k10, k11, k00, k11, k01]) { push(pos, nor, uv, k, uvf(k), false); wetArr.push(typeof wet === 'function' ? wet(grid[k]) : wet); }
    if (bu) {
      // the back: wound the other way, plain paper (mirrored, as the back of a sheet is)
      const uvb = (k) => { const ii = k % (nx + 1), jj = Math.floor(k / (nx + 1)); return [bu[2] - (bu[2] - bu[0]) * (ii / nx), bu[1] + (bu[3] - bu[1]) * (jj / ny)]; };
      for (const k of [k00, k11, k10, k00, k01, k11]) push(bpos, bnor, buv, k, uvb(k), true);
    }
  }
  attach(b);
  const key = matKey(s.page), wetF = new Float32Array(wetArr);
  b.addArrays(new Float32Array(pos), new Float32Array(nor), key, new Float32Array(uv), [1, 1], false, false, tint, wet ? wetF : null);
  if (bpos.length) {
    // the back stays a little shaded and is never wet-looking on its own (it faces down)
    b.addArrays(new Float32Array(bpos), new Float32Array(bnor), key, new Float32Array(buv), [1, 1], false, false, tint ? tint.map((c) => c * 0.85) : [0.85, 0.85, 0.85], null);
  }
  const corners = [P(0, 0), P(nx, 0), P(nx, ny), P(0, ny)];
  return { name, page: s.page, corners, center: C.clone(), normal: N.clone(), w, h };
}

// ---------------------------------------------------------------- on walls
// A poster (or notice, sign, photograph) on a wall. lift: gap to the wall (metres). peel: 0..1
// lifts the corner `corner` (0 bottom-left, 1 bottom-right, 2 top-right, 3 top-left) off the
// wall, showing the paper's back; bulge: blisters where the paste let go.
export function poster(b, name, { pos, normal, up = [0, 1, 0], size, rot = 0, lift = 0.002, peel = 0, corner = 1, bulge = 0, tint = null, seed = 1 } = {}) {
  const s = sheet(name), [w, h] = sizeOf(s, size);
  const { X, Y, N } = frameOf(normal, up, rot);
  const C = V(pos);
  if (!peel && !bulge) return emit(b, name, s, { C: C.clone().addScaledVector(N, lift), X, Y, N, w, h, tint });
  const R = rng(seed + 11), ph = R() * 6.28;
  const cs = [[0, 0], [1, 0], [1, 1], [0, 1]][corner & 3];
  const reach = 0.35 + 0.25 * peel;
  const z = (si, tj) => {
    let d = lift;
    // a corner curling away from the wall: grows with the square of the distance into the corner
    const q = Math.max(0, 1 - Math.hypot(si - cs[0], tj - cs[1]) / reach);
    d += peel * q * q * Math.min(w, h) * 0.35;
    if (bulge) d += bulge * 0.006 * Math.max(0, Math.sin(si * 9 + ph) * Math.sin(tj * 7 + ph * 1.7)) * Math.sin(si * Math.PI) * Math.sin(tj * Math.PI);
    return d;
  };
  return emit(b, name, s, { C, X, Y, N, w, h, nx: 8, ny: 10, z, tint, back: peel > 0 });
}

// ---------------------------------------------------------------- lying down
// The shape of a loose sheet lying on a surface. bend: how high (metres) its edges lift.
const CURLS = {
  flat: () => 0,
  u: (s, t) => (2 * s - 1) ** 2,                                   // both long edges up
  roll: (s) => Math.max(0, s - 0.55) ** 2 / 0.2,                   // one edge rolls up
  corner: (s, t) => Math.max(0, s + t - 1.25) ** 2 / 0.56,          // one corner lifts
  wave: (s, t) => 0.5 + 0.5 * Math.sin(s * Math.PI * 2 + t * 1.3), // soft ripples (wet, dried)
  tent: (s) => 1 - Math.abs(2 * s - 1),                            // folded once, lying open
};
// res: cells per side of the bent sheet (8; a programme on the floor across the room needs fewer).
export function paper(b, name, { pos, normal = [0, 1, 0], yaw = 0, bend = 0.015, curl = 'u', size, wet = 0, tint = null, back = true, lift = 0.0015, seed = 1, res = 8 } = {}) {
  const s = sheet(name), [w, h] = sizeOf(s, size);
  const { X, Y, N } = frameOf(normal, null, yaw);
  const f = CURLS[curl] || CURLS.u, R = rng(seed + 3), wob = R() * 6.28;
  // a little unevenness everywhere: paper never lies perfectly flat
  const z = (si, tj) => lift + bend * f(si, tj) + 0.0015 * Math.sin(si * 5 + wob) * Math.sin(tj * 4 + wob * 1.3);
  return emit(b, name, s, { C: V(pos), X, Y, N, w, h, nx: res, ny: res, z, tint, wet, back });
}

// Sheets scattered over an area: { x0, z0, x1, z1, y } where y is a height or a function (x, z)
// of the floor (a raked floor). drift: [dx, dz] pushes them towards that side (papers blown
// against a wall). Overlapping sheets are stacked a little higher, never through each other.
// Options: seed, size (scale range [min, max]), bend [min, max], wet, tint, avoid: [[x0, z0, x1, z1]].
// avoid: rectangles [x0, z0, x1, z1], or functions (x, z) -> true where no sheet may land.
export function scatter(b, list, area, count, { seed = 7, drift = null, size = [0.92, 1.05], bend = [0.004, 0.03], wet = 0, tint = null, avoid = [], res = 8 } = {}) {
  const R = rng(seed), out = [], placed = [];
  const Y = typeof area.y === 'function' ? area.y : () => area.y ?? 0;
  const curls = ['u', 'u', 'roll', 'corner', 'flat', 'wave', 'tent'];
  for (let n = 0, tries = 0; n < count && tries < count * 30; tries++) {
    let fx = R(), fz = R();
    if (drift) { const p = Math.pow(R(), 0.45); if (drift[0]) fx = drift[0] > 0 ? p : 1 - p; if (drift[1]) fz = drift[1] > 0 ? p : 1 - p; }
    const x = area.x0 + (area.x1 - area.x0) * fx, z = area.z0 + (area.z1 - area.z0) * fz;
    if (avoid.some((a) => (typeof a === 'function' ? a(x, z) : x > a[0] && x < a[2] && z > a[1] && z < a[3]))) continue;
    const name = list[Math.floor(R() * list.length) % list.length], s = sheet(name);
    const k = size[0] + (size[1] - size[0]) * R(), [w, h] = [s.size[0] * k, s.size[1] * k];
    const r = Math.hypot(w, h) / 2;
    // stacking: each sheet it lies over lifts it 2 mm
    let layer = 0;
    for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < (p.r + r) * 0.8) layer++;
    if (layer > 2) continue;
    placed.push({ x, z, r });
    const pos = [x, Y(x, z), z];
    const sheet1 = paper(b, name, { pos, yaw: R() * Math.PI * 2, bend: bend[0] + (bend[1] - bend[0]) * R(), curl: curls[Math.floor(R() * curls.length)], size: [w, h], wet: typeof wet === 'function' ? wet(x, z) : wet, tint, lift: 0.0015 + layer * 0.002, seed: seed * 31 + n, res });
    out.push(sheet1); n++;
  }
  return out;
}

// Sheets floating on water: water = { x0, z0, x1, z1, level } (a b.water() definition works;
// `y` is accepted for the level too). They lie a few millimetres proud of the surface with their
// edges sagging into it, soaked dark and glossy. Options: seed, count via the 3rd argument,
// avoid, tint.
export function floating(b, list, water, count = 12, { seed = 5, avoid = [], tint = null, margin = 0.4 } = {}) {
  const R = rng(seed), out = [], level = water.level ?? water.y ?? 0, placed = [];
  for (let n = 0, tries = 0; n < count && tries < count * 30; tries++) {
    const x = water.x0 + margin + (water.x1 - water.x0 - 2 * margin) * R(), z = water.z0 + margin + (water.z1 - water.z0 - 2 * margin) * R();
    if (avoid.some((a) => x > a[0] && x < a[2] && z > a[1] && z < a[3])) continue;
    const name = list[Math.floor(R() * list.length) % list.length], s = sheet(name);
    const r = Math.hypot(s.size[0], s.size[1]) / 2;
    if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < (p.r + r) * 0.9)) continue;
    placed.push({ x, z, r });
    const { X, Y, N } = frameOf([0, 1, 0], null, R() * Math.PI * 2), ph = R() * 6.28, ph2 = R() * 6.28;
    // soggy: the middle floats, the edges sag under the surface, a slow ripple across it
    const z0 = (si, tj) => 0.0025 - 0.007 * ((2 * si - 1) ** 4 + (2 * tj - 1) ** 4) + 0.002 * Math.sin(si * 6 + ph) * Math.sin(tj * 5 + ph2);
    out.push(emit(b, name, s, { C: new THREE.Vector3(x, level, z), X, Y, N, w: s.size[0], h: s.size[1], nx: 6, ny: 6, z: z0, tint, wet: 1 }));
    n++;
  }
  return out;
}

// The "Ce soir" board: white letters pressed into the felt, a little crooked as letters on such
// boards always are. text may have several lines ('\n'); unknown characters leave a gap (a
// letter that fell off). height: of one letter (metres); pos: centre of the first line.
// tint: [r, g, b] colours the letters (gilt letters on a sign band, dark ones on a card).
export function letters(b, text, { pos, normal, up = [0, 1, 0], height = 0.06, spacing = 0.12, lead = 1.45, seed = 3, align = 'center', tint = null } = {}) {
  const R = rng(seed), idx = need().index, { X, Y, N } = frameOf(normal, up);
  const out = [];
  const lines = String(text).split('\n');
  lines.forEach((line, li) => {
    const chars = [...line.toUpperCase()];
    const widths = chars.map((c) => { const s = idx.sheets[letterName(c)]; return s ? (s.size[0] / s.size[1]) * height : height * 0.55; });
    const total = widths.reduce((a, w) => a + w + height * spacing, 0) - height * spacing;
    let cx = align === 'center' ? -total / 2 : 0;
    chars.forEach((c, i) => {
      const name = letterName(c), s = idx.sheets[name], w = widths[i];
      if (s && c !== ' ') {
        const C = V(pos).addScaledVector(X, cx + w / 2).addScaledVector(Y, -li * height * lead + (R() - 0.5) * height * 0.06).addScaledVector(N, 0.0015);
        const f = frameOf(N.toArray(), Y.toArray(), (R() - 0.5) * 0.07);
        out.push(emit(b, name, s, { C, X: f.X, Y: f.Y, N, w, h: height, tint }));
      }
      cx += w + height * spacing;
    });
  });
  return out;
}
const LETTER_NAMES = { "'": 'apos', '-': 'dash', '.': 'dot', ':': 'colon', '/': 'slash', 'É': 'E-acute', '&': 'amp', ',': 'comma' };
export function letterName(c) { return 'letter.' + (LETTER_NAMES[c] || c); }
