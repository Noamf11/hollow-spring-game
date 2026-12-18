// deep.dress.js: what makes a district of the Deep a place and not a diagram: the lit things to
// steer by, and the things lying about at eye level.
//
// Why: under water you see 20-35 m, and in the dark you see only what glows or what your lamp
// touches. A district built of big plain shapes reads, down there, as a flat fog with a few dim
// boxes in it. What the eye catches and remembers are lights (a marquee's bulbs, a name in neon,
// a lit window, a chandelier still burning) and, close by, things: a toppled seat, a costume
// heap, a sheet of music drifting at head height, silt banked against a wall, a crust of pale
// growth on every ledge. This file is that kit, and each district's dressing made of it.
//
//   lit landmarks   sign (words in neon tubes or in bulbs), marquee (canopy, soffit, bulbs,
//                   lettered board), chandelier (lit, with a real lamp), bulbFrame (a proscenium
//                   or door outlined in bulbs), morris (a poster column with a lamp on top),
//                   strand (a sagging string of bulbs)
//   eye level       debris (toppled seats, costumes, broken lamp posts, papers, models), drift
//                   (silt banked along a wall, pale growth on it), floaters (sheets hanging in the
//                   water), bills (posters on a wall)
//   districts       dressOpera, dressCabaret, ... one per district, called by its builder just
//                   before it finishes (they only add pieces; the builders own the architecture)
//
// The cost of it, per view: everything here merges into the cells' own meshes (one draw call per
// material per cell), the glowing materials are four, the paper is one atlas page per cell, and
// the models are a handful of kinds (each one instanced: one draw call per kind and material).
// Light: the bulbs and tubes glow by themselves (the bloom gives them their halo in the water);
// only a few lamps a district are real lights, from the fixed pool (engine/lamps.js).
//
// Printed sheets and models need their files loaded (print.load, loadModels): main.js does that
// before the Deep is made. In Node (the unit tests) they are not, and the dressing leaves them out.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchStandard } from '../../engine/materials.js';
import { loadSurface, photoMaterial } from '../../engine/textures/photo.js';
import { isLoaded, ModelSet } from '../kit/models.js';
import * as print from '../kit/print.js';
import { rng } from '../../util.js';
import { DEEP, operaFloorAt } from './deep.layout.js';
import { seatGeos, streetLamp } from './deep.sets.js';

const TAU = Math.PI * 2;

// The CC0 models the Deep's dressing uses (assets/models; loaded by main.js before the Deep).
export const DEEP_MODELS = [
  'painted_wooden_chair_01', 'painted_wooden_chair_02', 'dining_chair_02', 'round_wooden_table_02', 'metal_stool_01',
  'wooden_crate_01', 'wooden_crate_02', 'vintage_suitcase', 'wine_barrel_01', 'vintage_grandfather_clock_01',
  'standing_chalkboard_01', 'megaphone_01', 'rubber_boots', 'wooden_bucket_01', 'lifebuoy',
];

// ---------------------------------------------------------------- materials
// The Deep's own glowing surfaces (only made once; the game's materials object keeps them).
//   winLit / winDim   a window lit from inside, warm (curtains and bars in front of it are geometry)
//   signGlow          a marquee's soffit and lettered board, a lit door: warm white
//   neonRed, neonBlue, neonPink, neonGreen   tubes of coloured gas, bright enough to bloom
//   growth            the pale crust things grow down here (tinted per piece)
export function deepMaterials(mats) {
  const add = (name, o, vc = false) => {
    if (mats[name]) return;
    const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.5, metalness: 0, vertexColors: vc }, o));
    m.name = name; m.userData.lightmap = false; m.userData.texScale = 1;
    mats[name] = patchStandard(m);
  };
  add('winLit', { color: 0x140d08, emissive: 0xff9548, emissiveIntensity: 1.2, roughness: 0.3 });
  add('winDim', { color: 0x0e0a08, emissive: 0xd8823e, emissiveIntensity: 0.55, roughness: 0.3 });
  add('signGlow', { color: 0xfff2dc, emissive: 0xffd7a0, emissiveIntensity: 0.9, roughness: 0.4 });
  add('neonRed', { color: 0xff3040, emissive: 0xff2234, emissiveIntensity: 5 });
  add('neonBlue', { color: 0x40a0ff, emissive: 0x3a86ff, emissiveIntensity: 5 });
  add('neonPink', { color: 0xff60c8, emissive: 0xff44b8, emissiveIntensity: 5 });
  add('neonGreen', { color: 0x60ffb0, emissive: 0x30f090, emissiveIntensity: 4 });
  add('growth', { color: 0xffffff, roughness: 1 }, true);
}

// The drowned city's buildings on photographed surfaces (CC0, assets/surfaces), as the town and the
// hall are: the same pictures the town already loads (one copy in video memory), tinted for
// eighty years under water: render gone grey-green, stucco cornices dulled, brass and gilt gone
// dark, red plush nearly black. The districts keep asking for 'plaster', 'stone' and so on;
// deepMats hands them these in place of the painted ones, which stay as they are for the hall.
//   [the name asked for, the Deep's material, surface, colour (linear: what the photo's average
//    becomes, divided by it), photoMaterial options]
const DEEP_PHOTO = [
  ['plaster', 'deepPlaster', 'plaster_damaged', [0.30, 0.28, 0.24], { macro: 1.0, wet: true }],
  ['stone', 'deepStone', 'stucco', [0.42, 0.40, 0.36], { macro: 0.8 }],             // cornices, pilasters, sills
  ['wood', 'deepWood', 'wood_peeling', [0.13, 0.11, 0.085], { macro: 0.8 }],        // painted scenery boards, peeling
  ['marble', 'deepMarble', 'marble_white', [0.40, 0.37, 0.30], { macro: 0.8, wet: true }],
  ['iron', 'deepIron', 'iron_rusty', [0.33, 0.23, 0.11], { metal: true, metalness: 0.35, macro: 0.8 }],
  ['brass', 'deepBrass', 'gold_worn', [0.45, 0.40, 0.22], { metal: true, roughness: 1.2, macro: 0.6 }],   // tarnished
  ['gilt', 'deepGilt', 'gold_worn', [0.70, 0.55, 0.25], { metal: true, roughness: 1.1, macro: 0.5 }],
  ['velvet', 'deepVelvet', 'velvet', [0.12, 0.012, 0.02], { macro: 0.6 }],
];
const PHOTO_MEAN = {   // each photo's average colour (linear), measured from its albedo.webp
  plaster_damaged: [0.302, 0.233, 0.176], stucco: [0.68, 0.652, 0.629], wood_peeling: [0.075, 0.061, 0.045],
  marble_white: [0.441, 0.34, 0.194], iron_rusty: [0.414, 0.289, 0.136], gold_worn: [0.992, 0.774, 0.337], velvet: [0.423, 0.027, 0.063],
};
export async function deepPhotoMaterials(mats, { anisotropy = 4 } = {}) {
  const todo = DEEP_PHOTO.filter((d) => !mats[d[1]]);
  const names = [...new Set(todo.map((d) => d[2]))];
  const sets = await Promise.all(names.map((n) => loadSurface(n, { anisotropy }).catch(() => null)));
  const by = Object.fromEntries(names.map((n, i) => [n, sets[i]]));
  for (const [, name, surface, want, opts] of todo) {
    if (!by[surface]) continue;   // (the painted material stays in use)
    const m0 = PHOTO_MEAN[surface], color = new THREE.Color().setRGB(want[0] / m0[0], want[1] / m0[1], want[2] / m0[2], THREE.LinearSRGBColorSpace);
    mats[name] = photoMaterial(name, by[surface], Object.assign({ color }, opts));
  }
}
// The materials the Deep's districts are built with: the game's own, with the photographed ones
// above in place of the painted ones of the same name.
const deepSets = new WeakMap();
export function deepMats(mats) {
  let d = deepSets.get(mats);
  if (!d) {
    d = Object.create(mats);
    for (const [asked, name] of DEEP_PHOTO) if (mats[name]) d[asked] = mats[name];
    deepSets.set(mats, d);
  }
  return d;
}

// ---------------------------------------------------------------- lettering
// Capitals as strokes on a grid 1 wide and 1.4 tall (y up): neon is bent glass tube along these
// lines, bulb letters are bulbs set along them.
const O_ = [[0.2, 0], [0, 0.2], [0, 1.2], [0.2, 1.4], [0.8, 1.4], [1, 1.2], [1, 0.2], [0.8, 0], [0.2, 0]];
const P_ = [[0, 0], [0, 1.4], [0.8, 1.4], [1, 1.2], [1, 0.9], [0.8, 0.7], [0, 0.7]];
const GLYPHS = {
  A: [[[0, 0], [0, 1], [0.5, 1.4], [1, 1], [1, 0]], [[0, 0.65], [1, 0.65]]],
  B: [[[0, 0], [0, 1.4], [0.75, 1.4], [0.95, 1.2], [0.95, 0.9], [0.75, 0.72], [0, 0.72]], [[0.75, 0.72], [1, 0.5], [1, 0.2], [0.8, 0], [0, 0]]],
  C: [[[1, 1.2], [0.8, 1.4], [0.2, 1.4], [0, 1.2], [0, 0.2], [0.2, 0], [0.8, 0], [1, 0.2]]],
  D: [[[0, 0], [0, 1.4], [0.65, 1.4], [1, 1.05], [1, 0.35], [0.65, 0], [0, 0]]],
  E: [[[1, 1.4], [0, 1.4], [0, 0], [1, 0]], [[0, 0.72], [0.75, 0.72]]],
  F: [[[1, 1.4], [0, 1.4], [0, 0]], [[0, 0.72], [0.75, 0.72]]],
  G: [[[1, 1.2], [0.8, 1.4], [0.2, 1.4], [0, 1.2], [0, 0.2], [0.2, 0], [0.8, 0], [1, 0.2], [1, 0.62], [0.5, 0.62]]],
  H: [[[0, 0], [0, 1.4]], [[1, 0], [1, 1.4]], [[0, 0.72], [1, 0.72]]],
  I: [[[0.5, 0], [0.5, 1.4]], [[0.2, 0], [0.8, 0]], [[0.2, 1.4], [0.8, 1.4]]],
  J: [[[1, 1.4], [1, 0.2], [0.8, 0], [0.2, 0], [0, 0.2]]],
  K: [[[0, 0], [0, 1.4]], [[1, 1.4], [0, 0.55]], [[0.32, 0.82], [1, 0]]],
  L: [[[0, 1.4], [0, 0], [1, 0]]],
  M: [[[0, 0], [0, 1.4], [0.5, 0.7], [1, 1.4], [1, 0]]],
  N: [[[0, 0], [0, 1.4], [1, 0], [1, 1.4]]],
  O: [O_],
  P: [P_],
  Q: [O_, [[0.6, 0.3], [1.05, -0.12]]],
  R: [P_, [[0.45, 0.7], [1, 0]]],
  S: [[[1, 1.2], [0.8, 1.4], [0.2, 1.4], [0, 1.2], [0, 0.92], [0.2, 0.72], [0.8, 0.72], [1, 0.5], [1, 0.2], [0.8, 0], [0.2, 0], [0, 0.2]]],
  T: [[[0, 1.4], [1, 1.4]], [[0.5, 1.4], [0.5, 0]]],
  U: [[[0, 1.4], [0, 0.2], [0.2, 0], [0.8, 0], [1, 0.2], [1, 1.4]]],
  V: [[[0, 1.4], [0.5, 0], [1, 1.4]]],
  W: [[[0, 1.4], [0.25, 0], [0.5, 0.8], [0.75, 0], [1, 1.4]]],
  X: [[[0, 0], [1, 1.4]], [[0, 1.4], [1, 0]]],
  Y: [[[0, 1.4], [0.5, 0.72], [1, 1.4]], [[0.5, 0.72], [0.5, 0]]],
  Z: [[[0, 1.4], [1, 1.4], [0, 0], [1, 0]]],
  '0': [O_, [[0.15, 0.15], [0.85, 1.25]]],
  '1': [[[0.25, 1.1], [0.55, 1.4], [0.55, 0]], [[0.2, 0], [0.9, 0]]],
  '2': [[[0, 1.2], [0.2, 1.4], [0.8, 1.4], [1, 1.2], [1, 0.9], [0, 0], [1, 0]]],
  '3': [[[0, 1.2], [0.2, 1.4], [0.8, 1.4], [1, 1.2], [1, 0.92], [0.8, 0.72], [0.35, 0.72]], [[0.8, 0.72], [1, 0.5], [1, 0.2], [0.8, 0], [0.2, 0], [0, 0.2]]],
  '4': [[[0.75, 0], [0.75, 1.4], [0, 0.45], [1, 0.45]]],
  '5': [[[1, 1.4], [0.05, 1.4], [0, 0.78], [0.75, 0.82], [1, 0.6], [1, 0.2], [0.8, 0], [0.2, 0], [0, 0.2]]],
  '6': [[[0.95, 1.25], [0.75, 1.4], [0.2, 1.4], [0, 1.2], [0, 0.2], [0.2, 0], [0.8, 0], [1, 0.2], [1, 0.55], [0.8, 0.75], [0.2, 0.75], [0, 0.55]]],
  '7': [[[0, 1.4], [1, 1.4], [0.35, 0]]],
  '8': [[[0.2, 0.72], [0, 0.92], [0, 1.2], [0.2, 1.4], [0.8, 1.4], [1, 1.2], [1, 0.92], [0.8, 0.72], [0.2, 0.72], [0, 0.5], [0, 0.2], [0.2, 0], [0.8, 0], [1, 0.2], [1, 0.5], [0.8, 0.72]]],
  '9': [[[1, 0.9], [0.8, 0.7], [0.2, 0.7], [0, 0.9], [0, 1.2], [0.2, 1.4], [0.8, 1.4], [1, 1.2], [1, 0.2], [0.8, 0], [0.1, 0]]],
  '-': [[[0.15, 0.7], [0.85, 0.7]]],
  '*': [[[0.5, 0.2], [0.5, 1.2]], [[0.07, 0.45], [0.93, 0.95]], [[0.07, 0.95], [0.93, 0.45]]],
};
// accents: a little stroke over the letter
const ACCENT = { 'É': 'E', 'È': 'E', 'Â': 'A' };

// The strokes of a line of text, in metres: letters h tall, centred on x = 0, y from 0 to h.
function textStrokes(text, h) {
  const s = h / 1.4, adv = 1.45, out = [];
  const chars = [...text.toUpperCase()];
  const width = chars.length * adv - 0.45;
  chars.forEach((ch, i) => {
    const base = ACCENT[ch] || ch, g = GLYPHS[base];
    const x0 = (i * adv - width / 2) * s;
    if (g) for (const line of g) out.push(line.map(([x, y]) => [x0 + x * s, y * s]));
    if (ACCENT[ch]) out.push([[x0 + 0.35 * s, 1.62 * s], [x0 + 0.72 * s, 1.86 * s]]);
  });
  return { strokes: out, width: width * s };
}

// Sign space to world: (u along the sign, to the right as you face it; v up; w out of it).
// n: the way the sign faces, (nx, nz).
function frame(x, y, z, nx, nz) {
  return (u, v, w = 0) => [x + u * nz + w * nx, y + v, z - u * nx + w * nz];
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _qq = new THREE.Quaternion();
// A tube (a cylinder) between two world points.
function tube(p, q, r, seg = 5) {
  _a.set(...p); _b.set(...q); _d.subVectors(_b, _a);
  const len = _d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, true);
  _qq.setFromUnitVectors(_up, _d.normalize());
  g.applyQuaternion(_qq); g.translate((_a.x + _b.x) / 2, (_a.y + _b.y) / 2, (_a.z + _b.z) / 2);
  return g;
}
function merged(list) {
  if (!list.length) return null;
  const flat = list.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; });
  return mergeGeometries(flat, false);
}
// Many small bulbs as one piece (a bulb is a little ball; a few of them dead, unlit brass).
// (each cell gets the bulbs standing in it: a long string does not stretch one cell's bounds)
export function bulbs(C, pts, { r = 0.07, dead = 0.1, seed = 1 } = {}) {
  if (!pts.length) return;
  const R = rng(seed), cells = new Map();
  for (const p of pts) {
    const b = C.at(p[0], p[2]);
    if (!cells.has(b)) cells.set(b, { lit: [], off: [] });
    cells.get(b)[R() < dead ? 'off' : 'lit'].push(p);
  }
  for (const [b, { lit, off }] of cells) {
    if (lit.length) b.add(dots(lit, r), 'bulb', { collide: false, shadow: false, proxy: false });
    if (off.length) b.add(dots(off, r), 'brass', { collide: false, shadow: false, proxy: false });
  }
}
// Little balls at many points as one geometry, written straight from one template (fast: a
// district has thousands of bulbs and is built a few milliseconds a frame).
const BALL = new THREE.IcosahedronGeometry(1, 1);
function dots(pts, r) {
  const tp = BALL.attributes.position.array, tn = BALL.attributes.normal.array, k = tp.length;
  const pos = new Float32Array(k * pts.length), nor = new Float32Array(k * pts.length);
  pts.forEach((p, j) => {
    const o = j * k;
    for (let i = 0; i < k; i += 3) { pos[o + i] = p[0] + tp[i] * r; pos[o + i + 1] = p[1] + tp[i + 1] * r; pos[o + i + 2] = p[2] + tp[i + 2] * r; }
    nor.set(tn, o);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}
// Tubes along a polyline of world points, each piece in its own cell.
function wire(C, pts, r, mat) {
  const cells = new Map();
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], cb = C.at((a[0] + b[0]) / 2, (a[2] + b[2]) / 2);
    if (!cells.has(cb)) cells.set(cb, []);
    cells.get(cb).push(tube(a, b, r, 3));
  }
  for (const [cb, list] of cells) cb.add(merged(list), mat, { collide: false, shadow: false, proxy: false });
}
// Pieces [x, z, geometry] merged per cell (a long heap does not stretch one cell's bounds).
function perCell(C, items, mat, o = {}) {
  const cells = new Map();
  for (const [x, z, g] of items) { const b = C.at(x, z); if (!cells.has(b)) cells.set(b, []); cells.get(b).push(g); }
  for (const [b, list] of cells) b.add(merged(list), mat, Object.assign({ collide: false, shadow: false, proxy: false }, o));
}
// print.scatter over an area, cell by cell (each cell gets its own share of the sheets).
function scatterCells(C, sheets, area, count, o) {
  const S = C.size, A = (area.x1 - area.x0) * (area.z1 - area.z0);
  for (let x = Math.floor(area.x0 / S) * S; x < area.x1; x += S) for (let z = Math.floor(area.z0 / S) * S; z < area.z1; z += S) {
    const a = { x0: Math.max(x, area.x0), x1: Math.min(x + S, area.x1), z0: Math.max(z, area.z0), z1: Math.min(z + S, area.z1), y: area.y };
    const n = Math.round(count * ((a.x1 - a.x0) * (a.z1 - a.z0)) / A);
    if (n > 0 && a.x1 - a.x0 > 0.5 && a.z1 - a.z0 > 0.5) print.scatter(C.at((a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2), sheets, a, n, Object.assign({}, o, { seed: o.seed + x * 7 + z }));
  }
}
// Points every `step` metres along polylines (world points).
function along(lines, step) {
  const out = [];
  for (const L of lines) for (let i = 0; i < L.length - 1; i++) {
    const a = L[i], b = L[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(len / step));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) { const t = k / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}

// A word on the city: neon tubes (style 'neon', mat one of the neon colours) or bulbs (style
// 'bulbs'), on a dark board or bare. (x, y, z): the middle of the bottom of the lettering; it
// faces (nx, nz). vertical: the letters stacked one above the other (a blade sign), y the top.
export function sign(C, text, { x, y, z, nx = 0, nz = 1, h = 1, style = 'neon', mat = 'neonRed', board = true, boardMat = 'black', vertical = false, step = 0.22, seed = 1, dead = 0.08 } = {}) {
  const P = frame(x, y, z, nx, nz);
  let lines = [], W, H;
  if (vertical) {
    const chars = [...text]; H = chars.length * h * 1.3;
    chars.forEach((ch, i) => { const { strokes } = textStrokes(ch, h); for (const L of strokes) lines.push(L.map(([u, v]) => [u, v - (i + 1) * h * 1.3])); });
    W = h * 1.1;
  } else { const t = textStrokes(text, h); lines = t.strokes; W = t.width; H = h; }
  const world = lines.map((L) => L.map(([u, v]) => P(u, v, 0.12)));
  if (style === 'neon') {
    const g = merged(world.flatMap((L) => L.slice(1).map((q, i) => tube(L[i], q, Math.max(0.025, h * 0.035)))));
    C.at(x, z).add(g, mat, { collide: false, shadow: false, proxy: false });
    // the tubes' little standoffs: (bright gas, dark glass ends)
  } else bulbs(C, along(world, step), { r: Math.min(0.09, h * 0.06), dead, seed });
  if (board) {
    const v0 = vertical ? -H - h * 0.4 : -h * 0.35, v1 = vertical ? h * 0.3 : h * 1.4;
    const c = P(0, (v0 + v1) / 2, 0.04), yaw = Math.atan2(nx, nz);
    C.obox(c[0], c[1], c[2], W + h * 0.8, v1 - v0, 0.08, yaw, boardMat, { collide: false, bevel: 0 });
  }
  return { width: W, height: H };
}

// A row of bulbs outlining a rectangle in a wall's plane (a proscenium, a door, a sign's edge):
// centre (x, y, z) of the rectangle's bottom edge, w wide, h tall, facing (nx, nz).
export function bulbFrame(C, { x, y, z, nx = 0, nz = 1, w, h, step = 0.45, out = 0.1, bottom = false, seed = 3, dead = 0.12, r = 0.07 }) {
  const P = frame(x, y, z, nx, nz), u = w / 2;
  const lines = [[P(-u, 0, out), P(-u, h, out), P(u, h, out), P(u, 0, out)]];
  if (bottom) lines.push([P(u, 0, out), P(-u, 0, out)]);
  bulbs(C, along(lines, step), { r, dead, seed });
}

// A string of bulbs sagging between two points.
export function strand(C, p, q, { sag = 0.8, step = 0.7, r = 0.06, seed = 5, dead = 0.15, wire: withWire = true } = {}) {
  const n = Math.max(2, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / step)), pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - Math.sin(t * Math.PI) * sag, p[2] + (q[2] - p[2]) * t]); }
  if (withWire) wire(C, pts, 0.008, 'black');
  bulbs(C, pts.slice(1, -1).map(([a, b, c]) => [a, b - 0.09, c]), { r, dead, seed });
}

// A marquee over a door: (x, y, z) the middle of where its canopy meets the wall, y its
// underside; it sticks out d metres toward (nx, nz). A lit soffit under it, bulbs round its
// edge, a lettered board on top, and one real lamp under it, so the doorway is lit for real.
export function marquee(C, { x, y, z, nx = 0, nz = 1, w = 8, d = 3, text = null, textMat = 'neonRed', board = 'black', lamp = true, power = 12, range = 12, color = 0xffc890, seed = 11 }) {
  const P = frame(x, y, z, nx, nz), yaw = Math.atan2(nx, nz), c = P(0, 0.3, d / 2);
  C.obox(c[0], c[1], c[2], w, 0.6, d, yaw, 'brass', { collide: false });
  const s = P(0, -0.02, d / 2);
  C.obox(s[0], s[1], s[2], w - 0.4, 0.05, d - 0.4, yaw, 'signGlow', { collide: false, bevel: 0 });
  // bulbs in two rows along the fascia and down its sides
  const rows = [];
  for (const v of [0.12, 0.48]) rows.push([P(-w / 2, v, 0.05), P(-w / 2, v, d + 0.05), P(w / 2, v, d + 0.05), P(w / 2, v, 0.05)]);
  bulbs(C, along(rows, 0.42), { r: 0.065, dead: 0.12, seed });
  // tie rods up to the wall
  for (const u of [-w * 0.38, w * 0.38]) C.at(x, z).add(tube(P(u, 0.6, d - 0.2), P(u, 2.6, 0.05), 0.03, 4), 'iron', { collide: false, shadow: false, proxy: false });
  if (text) {
    // the board on top: its name in coloured neon on black (colour carries further in the water
    // than white does, and tells one club from the next)
    const b = P(0, 1.15, d - 0.1);
    C.obox(b[0], b[1], b[2], w * 0.9, 1.1, 0.12, yaw, board, { collide: false, bevel: 0 });
    sign(C, text, { x: b[0], y: y + 0.82, z: b[2], nx, nz, h: 0.62, style: 'neon', mat: textMat, board: false, seed: seed + 1 });
  }
  if (lamp) { const l = P(0, -0.05, d * 0.55); C.lamp(l[0], l[1], l[2], { drop: 0.15, r: 0.13, power, range, color, group: 'marquee' }); }
}

// A chandelier still burning: tiers of brass rings with candle bulbs, crystal drops, a real lamp
// at its heart. (x, y, z): where its chain is fixed; it hangs `drop` metres below.
export function chandelier(C, x, y, z, { r = 1.1, drop = 1.6, tiers = 2, power = 14, range = 14, color = 0xffd2a0, group = 'chandelier', seed = 4, tilt = 0 } = {}) {
  const yb = y - drop, parts = [], pts = [];
  parts.push(tube([x, y, z], [x, yb + 0.3, z], 0.025, 4));
  for (let t = 0; t < tiers; t++) {
    const rr = r * (1 - t * 0.38), yy = yb + t * 0.42, n = Math.round(8 + rr * 5);
    parts.push(new THREE.TorusGeometry(rr, 0.035, 4, 28).rotateX(Math.PI / 2).translate(x, yy, z));
    for (let k = 0; k < n; k++) { const a = (k / n) * TAU + t * 0.3, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr; pts.push([px, yy + 0.16 + Math.sin(a * 3) * tilt, pz]); parts.push(tube([px, yy, pz], [px, yy + 0.12, pz], 0.018, 4)); }
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; parts.push(tube([x, yb + 0.25, z], [x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr], 0.02, 4)); }
  }
  parts.push(new THREE.SphereGeometry(0.16, 8, 6).translate(x, yb - 0.05, z));
  C.at(x, z).add(merged(parts), 'gilt', { collide: false, shadow: false, proxy: false });
  bulbs(C, pts, { r: 0.045, dead: 0.15, seed });
  const drops = [];
  for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; drops.push(new THREE.OctahedronGeometry(0.06, 0).scale(1, 2.4, 1).translate(x + Math.cos(a) * r, yb - 0.18, z + Math.sin(a) * r)); }
  C.at(x, z).add(merged(drops), 'glass', { collide: false, shadow: false, proxy: false });
  return C.lamp(x, yb + 0.12, z, { drop: 0.02, r: 0.1, power, range, color, group, cord: false });
}

// A poster column (a Morris column): a drum of bills under a little dome, a lamp on top.
export function morris(C, x, y, z, { r = 0.75, h = 3.2, bills = ['bill.1912', 'bill.1925', 'poster.bal', 'poster.jazz', 'bill.1913', 'poster.recital'], power = 9, range = 10, seed = 9 } = {}) {
  C.cyl(x, y, z, r + 0.08, 0.35, 'iron', { seg: 16 });
  C.cyl(x, y + 0.35, z, r, h - 0.35, 'black', { seg: 16 });
  C.cyl(x, y + h, z, r + 0.14, 0.18, 'iron', { seg: 16, collide: false });
  C.at(x, z).shape(new THREE.SphereGeometry(r + 0.08, 14, 5, 0, TAU, 0, Math.PI / 2), 'iron', { pos: [x, y + h + 0.18, z] });
  C.cyl(x, y + h + 0.9, z, 0.05, 0.5, 'iron', { seg: 6, collide: false });
  if (print.loaded()) {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + seed, nx = Math.sin(a), nz = Math.cos(a), name = bills[i % bills.length];
      print.poster(C.at(x, z), name, { pos: [x + nx * (r + 0.005), y + 0.5 + h * 0.45, z + nz * (r + 0.005)], normal: [nx, 0, nz], size: Math.min(h * 0.62, 1.4), rot: (i % 3 - 1) * 0.03, peel: i % 2 ? 0.4 : 0, seed: seed + i, tint: [0.7, 0.72, 0.7] });
    }
  }
  return C.lamp(x, y + h + 1.65, z, { drop: 0.15, r: 0.18, power, range, color: 0xffd4a0, group: 'street' });
}

// ---------------------------------------------------------------- eye level
// Models are kept per cell and added to it at the end (dressed()).
function model(C, name, x, y, z, opts = {}) {
  if (!isLoaded(name)) return;
  const b = C.at(x, z);
  if (!b._deepSet) { b._deepSet = new ModelSet({ name: 'deep' }); (C._deepSets = C._deepSets || []).push(b); }
  b._deepSet.add(name, x, y, z, opts);
}
// Call once, just before C.finish(): puts each cell's models into it.
export function dressed(C) {
  for (const b of C._deepSets || []) { b._deepSet.addTo(b); b._deepSet = null; }
  C._deepSets = null;
}

const COSTUME = [[0.42, 0.06, 0.08], [0.12, 0.16, 0.32], [0.5, 0.44, 0.3], [0.16, 0.3, 0.2], [0.45, 0.32, 0.4], [0.6, 0.58, 0.52]];
const PAPERS = ['music.page', 'bill.1912', 'bill.1925', 'notice.avis', 'poster.bal', 'menu.bar', 'bill.1913'];

// What lies about on a floor: toppled seats, costumes, a broken lamp post, crates and cases,
// papers. Keeps out of boxes [x0, z0, x1, z1]; floorAt(x, z) for a floor that is not level.
export function debris(C, { x0, x1, z0, z1, y, n = 20, seed = 1, avoid = [], floorAt = null, seats = 1, costumes = 1, posts = 0.3, boxes = 1, papers = 14, chairs = 1, sheets = PAPERS }) {
  const R = rng(seed), S = seatGeos();
  const free = (x, z) => !avoid.some(([a, b, c, d]) => x > a && x < c && z > b && z < d);
  const fy = (x, z) => (floorAt ? floorAt(x, z) : y);
  const W = seats + costumes + posts + boxes + chairs;
  for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
    const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0);
    if (!free(x, z)) continue;
    i++;
    const yy = fy(x, z), k = R() * W, yaw = R() * TAU;
    if (k < seats) {
      // a theatre seat torn out of its row, on its back or its side
      const back = R() < 0.5;
      C.put(S.velvet, 'velvet', x, yy + (back ? 0.35 : 0.3), z, { yaw, tilt: back ? -1.45 : 0.2, roll: back ? 0 : 1.5 });
      C.put(S.frame, 'iron', x, yy + (back ? 0.35 : 0.3), z, { yaw, tilt: back ? -1.45 : 0.2, roll: back ? 0 : 1.5 });
    } else if (k < seats + costumes) {
      // a costume: a gown or a cloak in a heap, a hat or a bodice nearby
      const tint = COSTUME[Math.floor(R() * COSTUME.length)], s = 0.7 + R() * 0.6;
      C.at(x, z).shape(new THREE.ConeGeometry(0.55 * s, 1.3 * s, 9, 1, true).rotateZ(Math.PI / 2 - 0.15).scale(1, 0.35, 1), 'canvas', { pos: [x, yy + 0.16 * s, z], rot: [0, yaw, 0], tint, proxy: false, shadow: false });
      C.at(x, z).shape(new THREE.SphereGeometry(0.3 * s, 8, 5).scale(1.3, 0.3, 1), 'canvas', { pos: [x + Math.cos(yaw) * 0.5 * s, yy + 0.07, z - Math.sin(yaw) * 0.5 * s], tint: tint.map((v) => v * 0.8), proxy: false, shadow: false });
      if (R() < 0.4) C.cyl(x - Math.cos(yaw) * 0.9, yy, z + Math.sin(yaw) * 0.9, 0.17, 0.14, 'black', { seg: 10, collide: false, rTop: 0.14 });
    } else if (k < seats + costumes + posts) {
      // a lamp post broken off and lying, its lantern smashed
      const L = 3.2 + R() * 1.2, ca = Math.cos(yaw), sa = Math.sin(yaw);
      C.at(x, z).add(tube([x, yy + 0.1, z], [x + ca * L, yy + 0.12, z + sa * L], 0.08, 6), 'iron', { collide: false, shadow: false, proxy: false });
      C.cyl(x, yy, z, 0.2, 0.5, 'iron', { seg: 8, rTop: 0.1 });
      C.at(x, z).shape(new THREE.CylinderGeometry(0.12, 0.2, 0.42, 6, 1, true), 'iron', { pos: [x + ca * (L + 0.2), yy + 0.2, z + sa * (L + 0.2)], rot: [1.4, yaw, 0], proxy: false, shadow: false });
    } else if (k < seats + costumes + posts + boxes) {
      const m = ['wooden_crate_01', 'wooden_crate_02', 'vintage_suitcase', 'wine_barrel_01', 'wooden_bucket_01', 'rubber_boots', 'megaphone_01'][Math.floor(R() * 7)];
      if (isLoaded(m)) model(C, m, x, yy, z, { rot: [R() < 0.3 ? 1.4 : 0, yaw, R() < 0.3 ? 0.3 : 0] });
      else C.obox(x, yy + 0.25, z, 0.8, 0.5, 0.5, yaw, 'wood', { collide: false });
    } else {
      const m = ['painted_wooden_chair_01', 'painted_wooden_chair_02', 'dining_chair_02', 'metal_stool_01', 'round_wooden_table_02'][Math.floor(R() * 5)];
      const lying = R() < 0.6;
      if (isLoaded(m)) model(C, m, x, yy + (lying ? 0.2 : 0), z, { rot: lying ? [R() < 0.5 ? 1.5 : -1.5, yaw, 0] : [0, yaw, 0.04] });
    }
  }
  // papers: programmes, bills, sheets of music, soaked and settled
  if (papers && print.loaded()) {
    const area = { x0, z0, x1, z1, y: y + 0.004 };
    if (!floorAt) scatterCells(C, sheets, area, papers, { seed, avoid, wet: 0.7, tint: [0.62, 0.66, 0.62], drift: [0, 1] });
    else for (let i = 0; i < papers; i++) {
      const px = x0 + R() * (x1 - x0), pz = z0 + R() * (z1 - z0);
      if (!free(px, pz)) continue;
      print.paper(C.at(px, pz), sheets[Math.floor(R() * sheets.length)], { pos: [px, fy(px, pz) + 0.004, pz], yaw: R() * TAU, bend: 0.02, wet: 0.7, tint: [0.62, 0.66, 0.62], seed: i });
    }
  }
}

// The floor itself, between the things lying on it: low mounds of silt (some darker, where it
// settled thick), masonry the city has shed (blocks off a cornice, crusted with pale growth), and
// the drums of a fallen column. Why: a plaza of level silt under the water's haze reads as one
// pale sheet, the brightest thing in the picture; a real seabed is never level, and a drowned
// city drops its stone onto its squares. It all merges into the cells' meshes (the cells already
// draw silt and stone, so no new draw calls), about 60 triangles a mound; no colliders: nothing
// here is tall enough to stop a swimmer. Keeps out of boxes [x0, z0, x1, z1] (paths, stages).
const MOUND_TINTS = [[0.5, 0.48, 0.43], [0.7, 0.67, 0.61], [0.95, 0.92, 0.85], [0.38, 0.36, 0.33]];
// unit mound: height (1 - r^2)^2 over radius 0..1, flat at the rim and at the top
const MOUND = new THREE.LatheGeometry([1, 0.8, 0.6, 0.4, 0.2, 0].map((r) => new THREE.Vector2(r, (1 - r * r) ** 2)), 10);
export function seabed(C, { x0, x1, z0, z1, y, seed = 1, avoid = [], mounds = 1, rubble = 1, drums = 1, stone = 'stone' }) {
  const R = rng(seed), A = (x1 - x0) * (z1 - z0);
  const free = (x, z, m) => !avoid.some(([a, b, c, d]) => x > a - m && x < c + m && z > b - m && z < d + m);
  const spot = (m) => { for (let k = 0; k < 8; k++) { const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0); if (free(x, z, m)) return [x, z]; } return null; };
  const byTint = MOUND_TINTS.map(() => []);
  for (let i = 0, n = Math.round((A / 90) * mounds); i < n; i++) {
    const p = spot(1); if (!p) continue;
    const [x, z] = p, rx = 1.2 + R() * 3.8, rz = 1.2 + R() * 3.8, h = 0.15 + R() * 0.4;
    // a smooth bump that leaves the floor flat (a squashed half ball meets it at a right angle:
    // seen across the haze its rim showed as a hard ring, like a lily pad)
    byTint[Math.floor(R() * MOUND_TINTS.length)].push([x, z, MOUND.clone().scale(rx, h, rz).rotateY(R() * TAU).translate(x, y - 0.02, z)]);
  }
  byTint.forEach((list, i) => perCell(C, list, 'silt', { tint: MOUND_TINTS[i] }));
  const blocks = [], knobs = [];
  for (let i = 0, n = Math.round((A / 420) * rubble); i < n; i++) {
    const p = spot(2); if (!p) continue;
    const [x, z] = p, k = 3 + Math.floor(R() * 5), yaw = R() * TAU;
    for (let j = 0; j < k; j++) {
      const w = 0.4 + R() * 1.3, h = 0.22 + R() * 0.45, d = 0.3 + R() * 0.6, px = x + (R() - 0.5) * 2.6, pz = z + (R() - 0.5) * 2.6;
      // the later blocks fell on the earlier ones
      const py = y + h * 0.3 + (j >= k / 2 ? h * 0.55 : 0);
      blocks.push([px, pz, new THREE.BoxGeometry(w, h, d).rotateZ((R() - 0.5) * 0.5).rotateX((R() - 0.5) * 0.4).rotateY(yaw + (R() - 0.5) * 1.4).translate(px, py, pz)]);
      if (R() < 0.5) for (let q = 0; q < 3; q++) knobs.push([px, pz, new THREE.IcosahedronGeometry(0.05 + R() * 0.08, 0).scale(1, 0.6 + R(), 1).translate(px + (R() - 0.5) * w * 0.8, py + h * 0.45, pz + (R() - 0.5) * d * 0.8)]);
    }
  }
  for (let i = 0, n = Math.round((A / 700) * drums); i < n; i++) {
    const p = spot(3); if (!p) continue;
    // a column that fell in one piece and broke into its drums, in a line
    const [x, z] = p, r = 0.35 + R() * 0.25, yaw = R() * TAU, k = 1 + Math.floor(R() * 3), ca = Math.cos(yaw), sa = Math.sin(yaw);
    for (let j = 0; j < k; j++) {
      const L = r * (1.6 + R() * 1.2), t = j * (L + 0.15 + R() * 0.4), px = x + ca * t, pz = z - sa * t;
      blocks.push([px, pz, new THREE.CylinderGeometry(r, r, L, 12).rotateZ(Math.PI / 2).rotateY(yaw + (R() - 0.5) * 0.25).translate(px, y + r * 0.78, pz)]);
    }
  }
  perCell(C, blocks, stone, { tint: [0.78, 0.8, 0.76] });
  if (knobs.length) perCell(C, knobs, 'growth', { tint: [0.62, 0.55, 0.5] });
}

// Silt banked against the foot of a wall from a to b ([x, y, z] on the floor), the wall on the
// side `side` (+1: left of a->b as seen from above... any: the heap leans on the line), and pale
// growth crusting it.
export function drift(C, a, b, { seed = 2, h = 0.5, growth = 0.5 } = {}) {
  const R = rng(seed), len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / 1.6)), yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
  const parts = [], crust = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, y = a[1] + (b[1] - a[1]) * t;
    const s = 0.8 + R() * 0.8;
    parts.push([x, z, new THREE.SphereGeometry(1, 8, 4, 0, TAU, 0, Math.PI / 2).scale(0.9 * s, h * s, 1.5 * s).rotateY(yaw).translate(x, y - 0.05, z)]);
    if (R() < growth) for (let k = 0; k < 4; k++) crust.push([x, z, new THREE.IcosahedronGeometry(0.08 + R() * 0.1, 0).scale(1, 0.6 + R(), 1).translate(x + (R() - 0.5) * 1.4, y + h * s * 0.7 + R() * 0.1, z + (R() - 0.5) * 1.4)]);
  }
  perCell(C, parts, 'silt');
  if (crust.length) perCell(C, crust, 'growth', { tint: [0.62, 0.55, 0.5] });
}

// Pale growth along an edge (a sill, a ledge, a rail): little knobs and fronds.
export function crust(C, a, b, { seed = 3, every = 0.5, tint = [0.6, 0.56, 0.48] } = {}) {
  const R = rng(seed), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(len / every)), parts = [];
  for (let i = 0; i < n; i++) {
    const t = R(), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
    if (R() < 0.6) parts.push([x, z, new THREE.IcosahedronGeometry(0.05 + R() * 0.08, 0).scale(1, 0.5 + R() * 0.8, 1).translate(x, y + 0.03, z)]);
    else parts.push([x, z, tube([x, y, z], [x + (R() - 0.5) * 0.2, y + 0.15 + R() * 0.3, z + (R() - 0.5) * 0.2], 0.015, 3)]);
  }
  perCell(C, parts, 'growth', { tint });
}

// Sheets hanging in the water, as if they had stopped mid-fall: programmes and music drifting at
// head height round a place. Static (the water down here does not move).
export function floaters(C, cx, cy, cz, { n = 8, r = 6, h = 2.5, seed = 7, sheets = ['music.page', 'bill.1925', 'menu.bar', 'bill.1912'] } = {}) {
  if (!print.loaded()) return;
  const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, d = r * Math.sqrt(R()), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, y = cy + R() * h;
    const nx = R() - 0.5, ny = 0.4 + R(), nz = R() - 0.5, L = Math.hypot(nx, ny, nz);
    const name = sheets[i % sheets.length];
    if (!print.info(name)) continue;
    print.paper(C.at(x, z), name, { pos: [x, y, z], normal: [nx / L, ny / L, nz / L], yaw: R() * TAU, bend: 0.04, curl: R() < 0.5 ? 'u' : 'roll', wet: 0.8, tint: [0.6, 0.64, 0.62], seed: seed + i, back: true });
  }
}

// Bills pasted on a wall: along the wall from a to b (floor points), facing (nx, nz).
export function bills(C, a, b, { nx, nz, every = 2.2, y = 1.6, seed = 4, sheets = ['bill.1912', 'bill.1913', 'bill.1925', 'poster.bal', 'poster.jazz', 'poster.recital', 'poster.season'] } = {}) {
  if (!print.loaded()) return;
  const R = rng(seed), len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.floor(len / every));
  for (let i = 0; i < n; i++) {
    if (R() < 0.25) continue;
    const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, yy = a[1] + (b[1] - a[1]) * t;
    print.poster(C.at(x, z), sheets[Math.floor(R() * sheets.length)], { pos: [x + nx * 0.02, yy + y + (R() - 0.5) * 0.3, z + nz * 0.02], normal: [nx, 0, nz], rot: (R() - 0.5) * 0.08, peel: R() < 0.4 ? 0.5 : 0, corner: Math.floor(R() * 4), seed: seed + i, tint: [0.66, 0.68, 0.64] });
  }
}

// ---------------------------------------------------------------- the districts

// The opera palace: the name over the street, the palace door's marquee, lamps in the loges,
// chandeliers over the Arrival, and the street's floor strewn with what the audience dropped.
export function* dressOpera(C) {
  const D = DEEP.districts.opera, St = D.street, A = D.arrival, B = D.boxesEast, fl = (z) => operaFloorAt(z); yield;
  // OPÉRA in bulbs, high on the palace front, seen from the Arrival up the street
  // (in front of the palace's columns, whose faces stand 1.5 m out from its wall)
  sign(C, 'OPÉRA', { x: St.x0 + 1.75, y: -29.5, z: -134, nx: 1, nz: 0, h: 2.1, style: 'bulbs', step: 0.24, board: true, seed: 101 }); yield;
  bulbFrame(C, { x: St.x0 + 1.8, y: -30.3, z: -134, nx: 1, nz: 0, w: 12.6, h: 4, step: 0.5, seed: 102 }); yield;
  // the palace door's marquee (the door: z -149..-143 on the palace front)
  marquee(C, { x: St.x0 + 0.5, y: fl(-146) + 7.3, z: -146, nx: 1, nz: 0, w: 6, d: 3.4, text: 'CE SOIR', textMat: 'neonRed', power: 12, range: 12, seed: 103 }); yield;
  // lamps on the loge fronts: little shaded lamps, one bay in two, the lower tiers
  {
    const pts = [];
    for (let t = 0; t < 6; t++) for (let z = St.z0 + 1.3; z < St.z1 - 1; z += B.bayW * 2) {
      if (t < 2 && z > -143.5 && z < -136.5) continue;
      if (((t * 7 + Math.round(z)) % 5) === 0) continue;
      pts.push([B.x + 0.1, B.y0 + t * B.tierH + 1.2, z + (t % 2) * B.bayW]);
    }
    bulbs(C, pts, { r: 0.08, dead: 0.2, seed: 104 });
  }
  // two chandeliers in the Arrival, hanging from its rock ceiling either side of the shaft
  chandelier(C, -10, -30.6, -110, { r: 1.2, drop: 2.2, power: 12, range: 13 }); yield;
  chandelier(C, 10.5, -30.6, -113, { r: 1, drop: 2.6, tiers: 2, power: 10, range: 12, seed: 7, tilt: 0.08 }); yield;
  // the Arrival's floor and walls: what the audience left, silt against the walls
  debris(C, { x0: A.x0 + 0.5, x1: A.x1 - 0.5, z0: A.z0 + 0.5, z1: A.z1 - 0.5, y: A.floor, n: 14, seed: 105, avoid: [[-12.6, -120, 12.6, -111], [3.5, -119, 9, -113]], papers: 22 }); yield;
  seabed(C, { x0: A.x0 + 1, x1: A.x1 - 1, z0: A.z0 + 1, z1: A.z1 - 1, y: A.floor, seed: 106, rubble: 0.6, drums: 0.5, avoid: [[-12.6, -120, 12.6, -111], [3.5, -119, 9, -113]] }); yield;
  drift(C, [A.x0, A.floor, A.z0 + 1], [A.x0, A.floor, A.z1 - 1], { seed: 106 }); yield;
  drift(C, [A.x1, A.floor, A.z1 - 1], [A.x1, A.floor, A.z0 + 1], { seed: 107 }); yield;
  drift(C, [-13.5, A.floor, -101], [-4, A.floor, -101], { seed: 108 }); yield;
  // the street: seats torn out, papers, a costume or two from the flats
  debris(C, { x0: -8, x1: 8, z0: -200, z1: -122.5, y: 0, floorAt: (x, z) => fl(z), n: 26, seed: 109, posts: 0.2, avoid: [[-8, -199, 8, -172], [-8, -170, 8, -160]], papers: 26 }); yield;
  drift(C, [St.x0 + 0.3, fl(-124), -124], [St.x0 + 0.3, fl(-200), -200], { seed: 110, h: 0.6 }); yield;
  for (let z = -128; z > -200; z -= 14.4) crust(C, [St.x0 + 0.1, fl(z) + 1.2, z - 0.9], [St.x0 + 1.9, fl(z) + 1.2, z + 0.9], { seed: Math.round(-z) }); yield;
  bills(C, [St.x0 + 0.05, fl(-124), -124], [St.x0 + 0.05, fl(-142), -142], { nx: 1, nz: 0, seed: 111 }); yield;
  floaters(C, 0, A.floor + 1.2, -112, { n: 10, r: 8, h: 3, seed: 112 }); yield;
  floaters(C, 0, fl(-160) + 1, -160, { n: 8, r: 7, h: 4, seed: 113 }); yield;
}

// The cabaret: its name in neon over the dome's door, marquees on the clubs round the square, a
// poster column, café tables thrown over, lit windows above.
export function* dressCabaret(C) {
  const F = DEEP.districts.cabaret.floor, cx = 100, cz = -165; yield;
  // its name stands on the ring of columns that carries the dome, facing the way in
  for (const s of [-1, 1]) C.cyl(cx - 13, F + 14, cz + s * 5, 0.08, 3.4, 'iron', { seg: 6, collide: false }); yield;
  sign(C, 'CABARET', { x: cx - 13.1, y: F + 15.2, z: cz, nx: -1, nz: 0, h: 1.5, style: 'neon', mat: 'neonPink', seed: 201 }); yield;
  sign(C, '* BAL *', { x: cx - 13.1, y: F + 11.4, z: cz, nx: -1, nz: 0, h: 0.8, style: 'neon', mat: 'neonBlue', board: false, seed: 202 }); yield;
  // the clubs' doors: marquees with their names (the old bulb rows above stay as they were)
  marquee(C, { x: 56.05, y: F + 3.1, z: -180, nx: 1, nz: 0, w: 6, d: 2.4, text: 'JAZZ', textMat: 'neonBlue', power: 10, range: 11, seed: 203 }); yield;
  marquee(C, { x: 56.05, y: F + 3.1, z: -136, nx: 1, nz: 0, w: 5, d: 2.2, text: 'BAR', textMat: 'neonGreen', lamp: false, seed: 204 }); yield;
  marquee(C, { x: 80, y: F + 3, z: -199.95, nx: 0, nz: 1, w: 7, d: 2.6, text: 'DANCING', textMat: 'neonPink', power: 10, range: 11, seed: 205 }); yield;
  marquee(C, { x: 118, y: F + 3, z: -126.05, nx: 0, nz: -1, w: 6, d: 2.4, text: 'TANGO', textMat: 'neonRed', lamp: false, seed: 206 }); yield;
  morris(C, 70, F, -158, { seed: 207 }); yield;
  // strings of bulbs across the square, lamp to lamp, from the arch to the dome
  strand(C, [64, F + 4.6, -146], [76, F + 6.6, -150], { sag: 0.7, seed: 208 }); yield;
  strand(C, [64, F + 4.6, -170], [76, F + 6.6, -150], { sag: 0.7, seed: 209 }); yield;
  strand(C, [76, F + 6.6, -150], [87, F + 9, -160], { sag: 1, seed: 210 }); yield;
  strand(C, [82, F + 4.6, -131], [88, F + 8, -158], { sag: 1, seed: 211 }); yield;
  // the café tables in front of the clubs: thrown over, chairs scattered, papers
  for (const [x, z, s] of [[62, -178, 1], [64, -138, 2], [70, -192, 3], [112, -131, 4]]) debris(C, { x0: x - 4, x1: x + 4, z0: z - 4, z1: z + 4, y: F, n: 7, seed: 220 + s, seats: 0, costumes: 0.4, posts: 0, boxes: 0.5, chairs: 3, papers: 6, sheets: ['menu.bar', 'bill.1925', 'poster.jazz', 'music.page'] }); yield;
  debris(C, { x0: 60, x1: 98, z0: -196, z1: -130, y: F, n: 34, seed: 230, avoid: [[72, -157, 80, -143]], papers: 26 }); yield;
  seabed(C, { x0: 60, x1: 98, z0: -196, z1: -130, y: F, seed: 231, avoid: [[72, -157, 80, -143]] }); yield;
  for (const [a, b] of [[[56.4, F, -199], [56.4, F, -159]], [[56.4, F, -145], [56.4, F, -127]], [[58, F, -200.2], [138, F, -200.2]], [[58, F, -125.8], [138, F, -125.8]]]) drift(C, a, b, { seed: Math.round(a[2] + b[0]) }); yield;
  bills(C, [56.5, F, -150], [56.5, F, -158], { nx: 1, nz: 0, seed: 240 }); yield;
  floaters(C, 72, F + 1.4, -152, { n: 10, r: 9, h: 3, seed: 241, sheets: ['music.page', 'menu.bar', 'bill.1925', 'music.cello'] }); yield;
}

// The marionette quarter: lamps over the steps, the theatre's name and its proscenium in bulbs,
// strands over the booths, toys and puppets' clothes on the cobbles.
export function* dressMarionette(C) {
  const F = DEEP.districts.marionette.floor; yield;
  // on the theatre's lintel (its front face at z 55.3), and round its opening
  sign(C, 'MARIONNETTES', { x: 0, y: F + 9.75, z: 55.3, nx: 0, nz: -1, h: 0.85, style: 'bulbs', step: 0.17, board: false, seed: 301 }); yield;
  bulbFrame(C, { x: 0, y: F + 1.2, z: 55.3, nx: 0, nz: -1, w: 12.5, h: 8.1, step: 0.45, seed: 302 }); yield;
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) strand(C, [s * 22, F + 4.3, 8 + i * 12 - 2], [s * 22, F + 4.3, 8 + i * 12 + 2], { sag: 0.3, step: 0.5, seed: 310 + i + s * 10 }); yield;
  strand(C, [-10, F + 4.7, 4], [10, F + 4.7, 4], { sag: 1.4, seed: 320 }); strand(C, [-10, F + 4.7, 36], [10, F + 4.7, 36], { sag: 1.4, seed: 321 }); yield;
  strand(C, [-10, F + 4.7, 4], [-10, F + 4.7, 36], { sag: 1.6, seed: 322 }); strand(C, [10, F + 4.7, 4], [10, F + 4.7, 36], { sag: 1.6, seed: 323 }); yield;
  // the steps up from the Arrival: a lantern at every landing, bills on the blind walls
  for (const z of [-84, -64, -44, -20]) { const y = z < -40 ? -37 + ((z + 80) / 40) * 2 : -35; bulbs(C, [[-3.2, y + 2.4, z], [3.2, y + 2.4, z]], { r: 0.09, dead: 0, seed: z }); }
  bills(C, [3.45, -37.5, -96], [3.45, -35, -12], { nx: -1, nz: 0, every: 3.2, y: 1.7, seed: 330 }); yield;
  bills(C, [-3.45, -37.5, -90], [-3.45, -35, -16], { nx: 1, nz: 0, every: 3.6, y: 1.7, seed: 331 }); yield;
  morris(C, -14, F, 20, { seed: 332, bills: ['bill.1912', 'bill.1913', 'poster.noel', 'poster.recital'] }); yield;
  debris(C, { x0: -18, x1: 18, z0: -1, z1: 42, y: F, n: 34, seed: 333, posts: 0.2, papers: 22, avoid: [[-6.5, 43, 6.5, 52]] }); yield;
  seabed(C, { x0: -38, x1: 38, z0: 0, z1: 54, y: F, seed: 335, avoid: [[-7, 42, 7, 57], [-25, 4, -19, 50], [19, 4, 25, 50], [-15.5, 18.5, -12.5, 21.5]] }); yield;
  debris(C, { x0: -3, x1: 3, z0: -96, z1: -40, y: 0, floorAt: (x, z) => (z < -80 ? -38 + ((z + 100) / 20) : z < -40 ? -37 + ((z + 80) / 40) * 2 : -35), n: 8, seed: 334, seats: 0, posts: 0, papers: 10 }); yield;
  for (const s of [-1, 1]) drift(C, [s * 3.3, -37, -96], [s * 3.3, -35, -42], { seed: 340 + s, h: 0.35 }); yield;
  floaters(C, 0, F + 1.2, 20, { n: 10, r: 10, h: 3, seed: 341 }); yield;
}

// The Crossing: each avenue's mouth framed in bulbs with the name of where it goes, footlights on
// the singers' plinths, the plaza strewn with what the benches dropped.
export function* dressCrossing(C) {
  const D = DEEP.districts.crossing, F = D.floor, { x: cx, z: cz, r: rr } = D.centre; yield;
  const mouths = [[0, -240, 0, 'OPÉRA'], [-28, -275, Math.PI / 2, 'VARIÉTÉS'], [0, -302, 0, 'LA DESCENTE'], [20, -296, 0.8, 'ROCK'], [-20, -296, -0.8, 'CIRQUE']]; yield;
  mouths.forEach(([x, z, yaw, name], i) => {
    // the side of the proscenium that faces the plaza's middle
    let nx = Math.sin(yaw), nz = Math.cos(yaw);
    if ((cx - x) * nx + (cz - z) * nz < 0) { nx = -nx; nz = -nz; }
    const px = x + nx * 0.9, pz = z + nz * 0.9;      // the proscenium's face toward the plaza
    bulbFrame(C, { x: px, y: F, z: pz, nx, nz, w: 14.6, h: 10, step: 0.55, seed: 401 + i });
    // the name on the lintel (F + 10 .. 11.2)
    sign(C, name, { x: px, y: F + 10.15, z: pz, nx, nz, h: 0.85, style: 'neon', mat: ['neonRed', 'neonPink', 'neonBlue', 'neonRed', 'neonGreen'][i], board: false, seed: 410 + i });
  }); yield;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.5, x = cx + Math.cos(a) * (rr + 1.5), z = cz + Math.sin(a) * (rr + 1.5), nx = -Math.cos(a), nz = -Math.sin(a);
    bulbs(C, [-1.4, -0.7, 0, 0.7, 1.4].map((u) => [x + nx * 1.85 + u * nz, F + 1.05, z + nz * 1.85 - u * nx]), { r: 0.09, dead: 0.1, seed: 420 + i });
  }
  debris(C, { x0: cx - 26, x1: cx + 26, z0: cz - 26, z1: cz + 26, y: F, n: 44, seed: 430, avoid: [[cx - 17.5, cz - 17.5, cx + 17.5, cz + 17.5]], papers: 34 }); yield;
  seabed(C, { x0: cx - 28, x1: cx + 28, z0: cz - 28, z1: cz + 28, y: F, seed: 432, avoid: [[cx - 18, cz - 18, cx + 18, cz + 18]] }); yield;
  floaters(C, cx, F + 1, cz - 18, { n: 12, r: 12, h: 4, seed: 431 }); yield;
}

// The variety theatre: VARIÉTÉS down the blade sign, the canopy's lettered board, lit lobby
// doors, the side street's shops with their neon.
export function* dressVariety(C) {
  const F = DEEP.districts.variety.floor, Z1 = -212; yield;
  sign(C, 'VARIÉTÉS', { x: -125, y: F + 23.4, z: Z1 + 1.7, nx: 0, nz: 1, h: 1.35, style: 'bulbs', step: 0.2, vertical: true, board: false, seed: 501 }); yield;
  const b = [-125, F + 6.9, Z1 + 6.9]; yield;
  C.box(-133, F + 6.2, Z1 + 6.86, -117, F + 7.8, Z1 + 7.06, 'signGlow', { collide: false, bevel: 0 }); yield;
  sign(C, 'CE SOIR GALA', { x: b[0], y: F + 6.55, z: Z1 + 7.1, nx: 0, nz: 1, h: 0.75, style: 'neon', mat: 'black', board: false, seed: 502 }); yield;
  C.box(-129, F + 0.3, Z1 + 0.31, -121, F + 4.6, Z1 + 0.36, 'winLit', { collide: false, bevel: 0 });   // the lobby doors, lit behind their glass
  for (const x of [-127, -125, -123]) C.box(x - 0.06, F + 0.3, Z1 + 0.36, x + 0.06, F + 4.6, Z1 + 0.42, 'brass', { collide: false, bevel: 0 }); yield;
  // poster cases either side of the doors
  if (print.loaded()) for (const [x, n] of [[-133, 'bill.1958'], [-131, 'poster.cine'], [-119, 'poster.operette'], [-117, 'bill.1958']]) {
    C.box(x - 0.6, F + 1, Z1 + 0.3, x + 0.6, F + 2.8, Z1 + 0.42, 'brass', { collide: false, bevel: 0 });
    print.poster(C.at(x, Z1), n, { pos: [x, F + 1.9, Z1 + 0.43], normal: [0, 0, 1], size: 1.5, seed: x });
  }
  // shops: names in neon over the side street's doors
  for (const [x, z, nx, nz, t, m] of [[-70, -289.95, 0, 1, 'TABAC', 'neonRed'], [-52, -289.95, 0, 1, 'CAFÉ', 'neonGreen'], [-97.95, -228, 1, 0, 'HÔTEL', 'neonBlue'], [-84.05, -222, -1, 0, 'BAR', 'neonPink']]) {
    sign(C, t.replace('Ô', 'O'), { x, y: F + 4.9, z, nx, nz, h: 0.7, style: 'neon', mat: m, seed: Math.round(x) });
  }
  morris(C, -112, F, -200, { seed: 503, bills: ['bill.1925', 'poster.bal', 'poster.jazz', 'poster.season'] }); yield;
  debris(C, { x0: -150, x1: -96, z0: -210, z1: -201, y: F, n: 14, seed: 504, papers: 20 }); yield;
  debris(C, { x0: -96, x1: -46, z0: -288, z1: -246, y: F, n: 20, seed: 505, posts: 0.5, papers: 18, avoid: [[-96, -270, -46, -258]] }); yield;
  seabed(C, { x0: -96, x1: -46, z0: -288, z1: -246, y: F, seed: 507, avoid: [[-96, -270, -46, -258]] }); yield;
  debris(C, { x0: -137, x1: -113, z0: -235.6, z1: -224.6, y: F, n: 8, seed: 506, seats: 2, boxes: 0.3, chairs: 0, papers: 16, avoid: [[-126.2, -236, -123.8, -224]] }); yield;
  for (const [a, b2] of [[[-150, F, -211.6], [-100, F, -211.6]], [[-104, F, -290.4], [-44, F, -290.4]], [[-86, F, -244.4], [-44, F, -244.4]]]) drift(C, a, b2, { seed: Math.round(-a[0] - a[2]) }); yield;
  floaters(C, -125, F + 1.2, -204, { n: 10, r: 9, h: 3.5, seed: 507, sheets: ['bill.1958', 'programme.cover', 'music.page', 'poster.cine'].filter((s) => !print.loaded() || print.info(s)) }); yield;
}

// The rock stage: its name in red over the stage, coloured lamps on the truss, the field strewn
// with bottles, flyers and lost shoes.
export function* dressRock(C) {
  const F = DEEP.districts.rock.floor, SX = 152; yield;
  // on top of the proscenium (its face at z -321.4, its top at F + 18.4)
  sign(C, 'ROCK', { x: SX, y: F + 18.9, z: -321.6, nx: 0, nz: 1, h: 3, style: 'neon', mat: 'neonRed', seed: 601 }); yield;
  sign(C, '1974', { x: SX, y: F + 23.4, z: -321.6, nx: 0, nz: 1, h: 1.2, style: 'bulbs', board: false, seed: 602 }); yield;
  // gels: coloured lamps along the front truss (glass tinted red, blue, green over the bulbs)
  const gel = ['neonRed', 'neonBlue', 'neonGreen', 'neonPink']; yield;
  for (let i = 0; i < 13; i++) { const x = SX - 18 + i * 3; C.at(x, -308).add(new THREE.CircleGeometry(0.2, 10).rotateX(0.6).translate(x, F + 13.05, -307.6), gel[i % 4], { collide: false, shadow: false, proxy: false }); }
  // a wall of light behind the band: the backdrop's frame in bulbs (behind the amplifiers)
  bulbFrame(C, { x: SX, y: F + 2.6, z: -339.5, nx: 0, nz: 1, w: 30, h: 10.5, step: 0.6, seed: 603 }); yield;
  debris(C, { x0: SX - 30, x1: SX + 30, z0: -320, z1: -297, y: F, n: 30, seed: 605, seats: 0, costumes: 1.5, posts: 0.2, boxes: 1, chairs: 0.3, papers: 30, sheets: ['bill.1958', 'poster.jazz', 'ticket.balcon', 'poster.season'].filter((s) => !print.loaded() || print.info(s)) }); yield;
  seabed(C, { x0: SX - 30, x1: SX + 30, z0: -320, z1: -297, y: F, seed: 607, rubble: 0.5, drums: 0.3 }); yield;
  debris(C, { x0: 95, x1: 130, z0: -300, z1: -290, y: F, n: 10, seed: 606, seats: 0, papers: 8 }); yield;
  floaters(C, SX, F + 1.6, -306, { n: 10, r: 12, h: 4, seed: 607, sheets: ['bill.1958', 'poster.jazz', 'programme.cover'] }); yield;
}

// The big top: CIRQUE in bulbs over the entrance, strings of bulbs from the poles to the eaves
// inside and along the way in outside, sawdust and props on the ground.
export function* dressCircus(C) {
  const F = DEEP.districts.circus.floor, cx = -170, cz = -336, TR = 44, WH = 7, PEAK = -27; yield;
  // the entrance on the east side: an arch of bulbs, the name over it
  sign(C, 'CIRQUE', { x: cx + TR + 1.8, y: F + 8.2, z: cz, nx: 1, nz: 0, h: 1.8, style: 'bulbs', step: 0.22, seed: 701 }); yield;
  bulbFrame(C, { x: cx + TR + 1.6, y: F, z: cz, nx: 1, nz: 0, w: 8, h: 7.6, step: 0.45, seed: 702 }); yield;
  for (const s of [-1, 1]) {
    C.cyl(cx + TR + 1.6, F, cz + s * 4.2, 0.18, 8, 'brass', { seg: 8 });
    C.cyl(cx + TR + 16, F, cz + s * 12, 0.12, 5, 'brass', { seg: 8 });
    strand(C, [cx + TR + 1.6, F + 8, cz + s * 4.2], [cx + TR + 16, F + 5, cz + s * 12], { sag: 1.2, seed: 703 + s });
  }
  // inside: strands from the king poles' tops down to the eaves, all round
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + 0.1, top = [cx + (Math.cos(a) > 0 ? 12 : -12), PEAK - 2.5, cz];
    strand(C, top, [cx + Math.cos(a) * (TR - 1), F + WH - 0.4, cz + Math.sin(a) * (TR - 1)], { sag: 2.5, step: 1.4, r: 0.08, seed: 710 + i, dead: 0.2 });
  }
  chandelier(C, cx, F + 22, cz, { r: 2.2, drop: 1, tiers: 2, power: 18, range: 22, color: 0xffc080, group: 'bigTop', seed: 720 }); yield;
  // the ring's edge lit like a stage
  bulbs(C, Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * TAU; return [cx + Math.cos(a) * 9.35, F + 2.1, cz + Math.sin(a) * 9.35]; }), { r: 0.07, dead: 0.15, seed: 721 }); yield;
  debris(C, { x0: cx - 14, x1: cx + 14, z0: cz - 14, z1: cz + 14, y: F, n: 14, seed: 722, avoid: [[cx - 9.6, cz - 9.6, cx + 9.6, cz + 9.6]], seats: 0.3, costumes: 2, posts: 0, chairs: 0.6, papers: 14, sheets: ['bill.1925', 'poster.bal', 'programme.cover'] }); yield;
  debris(C, { x0: -140, x1: -112, z0: -350, z1: -296, y: F, n: 18, seed: 723, posts: 0.5, papers: 16, avoid: [[-124, -322, -112, -314]] }); yield;
  seabed(C, { x0: -140, x1: -112, z0: -350, z1: -296, y: F, seed: 724, avoid: [[-124, -322, -112, -314]] }); yield;
  floaters(C, cx + 30, F + 1.5, cz, { n: 10, r: 12, h: 4, seed: 724 }); yield;
}

// Where the border lights of the cliffs hang (the left end of each row; the skyline draws their
// far glow too, deep.skyline.js): every flat a row, now and then, 36-52 m up.
export function cliffLights() {
  const R = rng(803), F = DEEP.districts.cliffs.floor, out = [];
  for (let rank = 0; rank < 3; rank++) for (let x = -120; x < 120; x += 24) {
    const y = F - 2 + 40 + R() * 14 - rank * 6;
    if (R() < 0.35 || (rank < 2 && Math.abs(x + 12) < 22)) continue;
    out.push([x, y, -417 + rank * 12 + 0.4]);
  }
  return out;
}

// The backdrop cliffs: the first stage framed in bulbs, border lights along the flats' battens
// high up (the cliffs' crests as lines of lights in the murk), lanterns down the Descent.
export function* dressCliffs(C) {
  const F = DEEP.districts.cliffs.floor, s = DEEP.lastFind.stage; yield;
  bulbFrame(C, { x: 0, y: s.y1, z: s.z1 - 1, nx: 0, nz: 1, w: 18.4, h: 9.6, step: 0.5, seed: 801 }); yield;
  sign(C, '1912', { x: 0, y: s.y1 + 10.6, z: s.z0 + 2.2, nx: 0, nz: 1, h: 1.4, style: 'bulbs', board: false, seed: 802 }); yield;
  // border lights: a row of bulbs on a flat now and then, high up
  for (const [x, y, z] of cliffLights()) bulbs(C, along([[[x, y, z], [x + 14, y + 0.3, z]]], 0.7), { r: 0.1, dead: 0.25, seed: Math.round(x - y) }); yield;
  // lamps down the last of the Descent, on the causeway's edges
  for (const [z, s] of [[-379, -1], [-387, 1], [-393, -1]]) streetLamp(C, s * 7.4, -78 - 10 * ((-372 - z) / 23), z, { power: 10, range: 12, color: 0xffd0a0 }); yield;
  debris(C, { x0: -16, x1: 16, z0: -394, z1: -374, y: F, n: 14, seed: 804, posts: 0.6, papers: 14, avoid: [[-1, -389, 1, -387]] }); yield;
  seabed(C, { x0: -16, x1: 16, z0: -394, z1: -374, y: F, seed: 805, drums: 2, avoid: [[-1.5, -389.5, 1.5, -386.5]] }); yield;
  floaters(C, 0, F + 1.2, -392, { n: 12, r: 8, h: 4, seed: 805, sheets: ['music.page', 'bill.1912', 'bill.1913'] }); yield;
}
