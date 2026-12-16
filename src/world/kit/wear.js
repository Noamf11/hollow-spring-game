// Wear: what 67 years of neglect and one flood did to a building, laid on by code.
//
// Two kinds, both cheap to draw:
//  1. Painted by the shader on every standard material (materials.js, WEAR), no geometry at all:
//       wear.dust(b, 0.6)                    dust on every face that looks up
//       wear.tideLine(b, 1.1, { box })       an old flood line: crisp mark, stain below, salt above
//       wear.algae(b, 1)                     slime where the pools' water meets walls
//     A zone keeps these in b.wear; the world switches them on when you enter the zone.
//  2. Decals: thin cards with pictures from ONE painted sheet (textures/wearSheet.js), lifted a few
//     millimetres off the surface. They all go into the builder's 'wear' bucket, so however many a
//     zone has, they are one mesh and one draw call. Fallen plaster is a few instanced shapes.
//       wear.corners(b, room)                grime at the foot of the walls, dirt along the floor's
//                                            edge, shade down the corners and under the ceiling
//       wear.streaksUnder(b, edges)          drips, wash stains, rust or algae runs under ledges
//       wear.cracks(b, wall)                 cracks, spalled and fallen plaster, debris beneath
//       wear.damp(b, wall)                   damp patches with salt bloom, mould round them
//       wear.moss(b, wall, { y })            moss and mould along a water line
//       wear.walk(b, points, y)              worn walking lines on a floor
//       wear.floor(b, rect, y)               dried puddle rings and dirt on a floor
//       wear.decal(b, pos, nrm, w, h, kind)  one picture, placed by hand
//
// Walls are given the way the builder makes them:
//   { axis: 'x', at: z, t, face: +1 | -1, s0, s1, y0, y1 }  a wall from b.wallX (along x, at z = at);
//                                                           face +1 is its side toward +z
//   { axis: 'z', at: x, t, face, s0, s1, y0, y1 }           a wall from b.wallZ (along z, at x = at)
//   { from: [x, z], to: [x, z], n: [nx, nz], y0, y1 }       any upright face, n = the way it looks
// Positions along a wall (s): for the builder's walls, the x (axis 'x') or z (axis 'z') where the
// point is, like s0 and s1; for { from, to } walls, metres from `from`.
// Every function takes a seed, so the same call always gives the same wear.
import * as THREE from 'three';
import { patchStandard } from '../../engine/materials.js';
import { paintWearSheet, paintWearSheetSync, wearTextures, cellRect, CELL, STRIP } from '../../engine/textures/wearSheet.js';
import { boxUV } from './geom.js';
import { rng } from '../../util.js';

export const KINDS = Object.keys(CELL);
// Colours the grey pictures are multiplied by (vertex colour). Above 1 makes a picture paler.
export const TINT = {
  grime: [1, 1, 1], soot: [0.6, 0.58, 0.55], rust: [1.15, 0.95, 0.85], algae: [0.95, 1.05, 0.9],
  moss: [1, 1, 1], plasterDust: [2.7, 2.6, 2.4], silt: [1.25, 1.15, 0.95], damp: [1, 1, 1],
};
const LIFT = 0.004;           // how far a decal floats off its surface (no flicker; polygonOffset does the rest)
const STRIP_LEN = 1.25;       // strips are laid in pieces about this long (the pattern repeats each piece)
const MAX_TIDES = 4;          // the shader has room for four flood lines per zone

// ---------------------------------------------------------------- the material

// Makes the 'wear' material (once per material set) from the painted sheet. Call it while loading
// (it paints for a second or so and yields to the page); a zone that uses wear before that gets a
// smaller sheet painted on the spot.
export async function prepareWear(mats, { size = 1024, anisotropy = 4, onProgress = null } = {}) {
  if (mats.wear) return mats.wear;
  return installWear(mats, await paintWearSheet(size, { onProgress }), anisotropy);
}
export function installWear(mats, sheet, anisotropy = 4) {
  const t = wearTextures(sheet, anisotropy);
  const m = new THREE.MeshStandardMaterial({
    map: t.map, normalMap: t.normalMap, roughnessMap: t.ormMap, roughness: 1, metalness: 0,
    transparent: true, depthWrite: false, vertexColors: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  m.name = 'wear';
  m.userData.texScale = 1;      // its uv are places in the sheet, not metres
  m.userData.wear = 0.35;       // (dust settles on a stain as on the wall, a little less: it is already dirt)
  mats.wear = patchStandard(m);
  return m;
}
function ensure(b) {
  // (`in` keeps a test's stand-in material set from inventing one)
  if (!('wear' in b.mats) || !b.mats.wear) installWear(b.mats, paintWearSheetSync(512));
}

// ---------------------------------------------------------------- shader wear (the zone's settings)

function def(b) {
  if (!b.wear) b.wear = { dust: 0, dustTint: null, algae: 0, tides: [] };
  return b.wear;
}
// Dust on every face that looks up, in this zone. amount 0..1 (0.5: an abandoned room; 1: a loft).
export function dust(b, amount = 0.55, { tint = null } = {}) {
  const w = def(b); w.dust = amount; if (tint) w.dustTint = tint;
  return w;
}
// A film of algae where the zone's pools meet walls and things standing in them.
export function algae(b, amount = 1) { const w = def(b); w.algae = amount; return w; }
// An old flood line at height y. box: [x0, z0, x1, z1] where it is (default everywhere in the zone);
// reach: how far below the line the stain shows (m); strength 0..1; salt 0..1: the white crust above.
export function tideLine(b, y, { box = null, reach = 0.6, strength = 1, salt = 0.8 } = {}) {
  const w = def(b);
  if (w.tides.length >= MAX_TIDES) throw new Error(`a zone can have at most ${MAX_TIDES} flood lines`);
  const t = { y, box: box || [-1e4, -1e4, 1e4, 1e4], reach, strength, salt };
  w.tides.push(t);
  return t;
}
// How much of the shader's wear a material takes (1 = all; glass less; a polished brass rail that
// people still touch, 0.3). Shared by every zone that uses the material.
export function share(mats, name, k) { if (mats[name]) mats[name].userData.wear = k; }

// ---------------------------------------------------------------- geometry helpers

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// A wall face as an origin, the direction along it, the way it looks, and its extent.
export function face(w) {
  if (w.axis === 'x' || w.axis === 'z') {
    const off = (w.face || 1) * (w.t || 0) / 2;
    if (w.axis === 'x') return { o: V(0, 0, w.at + off), u: V(1, 0, 0), n: V(0, 0, w.face || 1), s0: w.s0, s1: w.s1, y0: w.y0, y1: w.y1 };
    return { o: V(w.at + off, 0, 0), u: V(0, 0, 1), n: V(w.face || 1, 0, 0), s0: w.s0, s1: w.s1, y0: w.y0, y1: w.y1 };
  }
  if (w.from && w.to) {
    const a = V(w.from[0], 0, w.from[1]), c = V(w.to[0], 0, w.to[1]);
    const u = c.clone().sub(a), len = u.length(); u.normalize();
    const n = w.n ? V(w.n[0], 0, w.n[1]).normalize() : V(-u.z, 0, u.x);
    return { o: a, u, n, s0: 0, s1: len, y0: w.y0, y1: w.y1 };
  }
  if (w.o && w.u && w.n) return w;   // already a face
  throw new Error('a wall needs { axis, at, s0, s1, y0, y1 } or { from, to, n, y0, y1 }');
}
// The world point at (s along, y up) on a face, d metres in front of it.
export function onFace(F, s, y, d = 0) { return F.o.clone().addScaledVector(F.u, s).setY(y).addScaledVector(F.n, d); }

// One card: centre C, the picture's x and y directions (unit, in the surface), its size in metres,
// which picture, a tint. Cards are seen from one side only, the side x cross y points to; facing
// (a direction) mirrors the picture if needed so that it faces that way.
function card(b, C, ax, ay, w, h, kind, tint = null, { u0 = 0, u1 = 1, flipU = false, facing = null } = {}) {
  ensure(b);
  const r = cellRect(kind);
  if (facing && V(0, 0, 0).crossVectors(ax, ay).dot(facing) < 0) ax = ax.clone().negate();
  const N = V(0, 0, 0).crossVectors(ax, ay).normalize();
  const P = [], NN = [], UV = [];
  const corner = (s, t) => C.clone().addScaledVector(ax, (s - 0.5) * w).addScaledVector(ay, (t - 0.5) * h).addScaledVector(N, LIFT);
  const q = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
  const us = [u0, u1, u1, u0].map((u) => (flipU ? 1 - u : u));
  const uv = [[us[0], 0], [us[1], 0], [us[2], 1], [us[3], 1]].map(([s, t]) => [r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t]);
  for (const k of [0, 1, 2, 0, 2, 3]) { P.push(q[k].x, q[k].y, q[k].z); NN.push(N.x, N.y, N.z); UV.push(uv[k][0], uv[k][1]); }
  b.addArrays(new Float32Array(P), new Float32Array(NN), 'wear', new Float32Array(UV), [1, 1], false, false, tint);
  (b.wearCount = b.wearCount || {})[kind] = (b.wearCount[kind] || 0) + 1;
  return q;
}
const jitter = (R, t, k = 0.12) => { const f = 1 + (R() - 0.5) * 2 * k; return [t[0] * f, t[1] * f, t[2] * f]; };
const pickW = (R, items) => {
  // items: { name: weight }
  let sum = 0; for (const k in items) sum += items[k];
  let x = R() * sum;
  for (const k in items) { x -= items[k]; if (x <= 0) return k; }
  return Object.keys(items)[0];
};
const rangeOf = (R, r) => (Array.isArray(r) ? r[0] + (r[1] - r[0]) * R() : r);

// A strip of a repeating picture along a line, cut in pieces that join without a seam.
// from, to: ends of the line (Vector3); across: the picture's y direction (unit, in the surface);
// width: how far it reaches across, starting AT the line (offset: shift across).
// normal: the way the strip must face (the line is walked the other way round if needed).
function strip(b, kind, from, to, across, width, tint, R, { offset = 0, normal = null } = {}) {
  let dir = to.clone().sub(from);
  const len = dir.length();
  if (len < 0.05) return 0;
  dir.normalize();
  if (normal && V(0, 0, 0).crossVectors(dir, across).dot(normal) < 0) { from = to; dir = dir.negate(); }
  const n = Math.max(1, Math.round(len / STRIP_LEN)), piece = len / n;
  for (let i = 0; i < n; i++) {
    const C = from.clone().addScaledVector(dir, (i + 0.5) * piece).addScaledVector(across, offset + width / 2);
    card(b, C, dir, across, piece, width, kind, R ? jitter(R, tint, 0.1) : tint);
  }
  return n;
}

// ---------------------------------------------------------------- decals

// One picture by hand: pos its centre, nrm the surface's normal, w x h metres, kind (see KINDS).
// rot turns it about the normal; up says which way is up on a wall (default: world up, or -z on floors).
export function decal(b, pos, nrm, w, h, kind, { rot = 0, up = null, tint = null } = {}) {
  const N = V(...nrm).normalize();
  const U0 = up ? V(...up) : Math.abs(N.y) > 0.9 ? V(0, 0, -1) : UP.clone();
  const X = V(0, 0, 0).crossVectors(U0, N).normalize(), Y = V(0, 0, 0).crossVectors(N, X).normalize();
  const c = Math.cos(rot), s = Math.sin(rot);
  const ax = X.clone().multiplyScalar(c).addScaledVector(Y, s), ay = Y.clone().multiplyScalar(c).addScaledVector(X, -s);
  return card(b, V(...pos), ax, ay, w, h, kind, tint);
}

// Grime round a room: at the foot of every wall, along the floor's edge, down the four corners,
// under the ceiling, and a drift of dirt on the floor in each corner.
//   room: { x0, z0, x1, z1, y0, y1 } (the inside faces of the walls; floor y0, ceiling y1)
//   gaps: [{ side: '-z' | '+z' | '-x' | '+x', s0, s1 }] where there is no wall (a doorway, an arch)
//   base: height of the grime on the walls; floor: width of the dirt on the floor; corner: width of
//   the shade down each corner; ceiling: height of the shade under the ceiling (0: none)
export function corners(b, room, { gaps = [], sides = ['-z', '+z', '-x', '+x'], base = 0.32, floor = 0.42, corner = 0.5, ceiling = 0.4, tint = TINT.grime, seed = 7 } = {}) {
  const R = rng(seed);
  const { x0, z0, x1, z1, y0, y1 } = room;
  const S = {
    '-z': { a: V(x0, 0, z0), c: V(x1, 0, z0), n: V(0, 0, 1), s0: x0, s1: x1 },
    '+z': { a: V(x0, 0, z1), c: V(x1, 0, z1), n: V(0, 0, -1), s0: x0, s1: x1 },
    '-x': { a: V(x0, 0, z0), c: V(x0, 0, z1), n: V(1, 0, 0), s0: z0, s1: z1 },
    '+x': { a: V(x1, 0, z0), c: V(x1, 0, z1), n: V(-1, 0, 0), s0: z0, s1: z1 },
  };
  let pieces = 0;
  for (const side of sides) {
    const sd = S[side];
    // the stretches of this side that are wall (the side minus its gaps)
    const cut = gaps.filter((g) => g.side === side).map((g) => [Math.min(g.s0, g.s1), Math.max(g.s0, g.s1)]).sort((p, q) => p[0] - q[0]);
    const runs = []; let s = sd.s0;
    for (const [g0, g1] of cut) { if (g0 > s) runs.push([s, g0]); s = Math.max(s, g1); }
    if (s < sd.s1) runs.push([s, sd.s1]);
    const along = sd.c.clone().sub(sd.a).normalize();
    for (const [r0, r1] of runs) {
      const p0 = sd.a.clone().addScaledVector(along, r0 - sd.s0), p1 = sd.a.clone().addScaledVector(along, r1 - sd.s0);
      // the foot of the wall: the picture's bottom (darkest) edge on the floor
      if (base > 0) pieces += strip(b, 'base', p0.clone().setY(y0), p1.clone().setY(y0), UP, base, tint, R, { normal: sd.n });
      // the floor's edge: the picture's top edge (its dirtiest) against the wall
      if (floor > 0) {
        const inward = sd.n.clone();
        pieces += strip(b, 'edge', p1.clone().setY(y0).addScaledVector(inward, floor), p0.clone().setY(y0).addScaledVector(inward, floor), inward.clone().negate(), floor, tint, R, { normal: UP });
      }
      // under the ceiling: smoke and dust darkened the top of the wall
      if (ceiling > 0) pieces += strip(b, 'base', p1.clone().setY(y1), p0.clone().setY(y1), UP.clone().negate(), ceiling, jitter(R, tint, 0.15), R, { normal: sd.n });
    }
  }
  // down the corners: on each of the two walls that meet, darkest at the corner line
  const cornerList = [
    [x0, z0, '-z', '-x'], [x1, z0, '-z', '+x'], [x0, z1, '+z', '-x'], [x1, z1, '+z', '+x'],
  ];
  const inGap = (side, s) => gaps.some((g) => g.side === side && s > Math.min(g.s0, g.s1) - 0.05 && s < Math.max(g.s0, g.s1) + 0.05);
  for (const [cx, cz, sa, sb] of cornerList) {
    if (!sides.includes(sa) || !sides.includes(sb)) continue;
    if (inGap(sa, cx) || inGap(sb, cz)) continue;
    for (const side of [sa, sb]) {
      const sd = S[side];
      // along the wall, away from the corner
      const away = side === sa ? V(cx === x0 ? 1 : -1, 0, 0) : V(0, 0, cz === z0 ? 1 : -1);
      if (corner > 0) {
        // the strip runs up the corner; its picture's y (the dark-to-light direction) points away from it
        pieces += strip(b, 'base', V(cx, y0, cz), V(cx, y1, cz), away, corner, tint, R, { normal: sd.n });
      }
    }
    // a drift of dirt on the floor in the corner (the picture fades out well inside its square,
    // so the square can sit right in the corner without reaching under the walls)
    const d = 0.45 + 0.35 * R();
    card(b, V(cx + (cx === x0 ? 1 : -1) * d * 0.5, y0, cz + (cz === z0 ? 1 : -1) * d * 0.5), V(1, 0, 0), V(0, 0, -1), d, d, 'blotch', jitter(R, tint, 0.15));
    pieces++;
  }
  return pieces;
}

// An edge a stain hangs from: the line from a to b ([x, y, z]), on a face that looks along n.
export function edge(a, c, n) { return { a, b: c, n }; }
// The edge under a window sill or a ledge on a wall: s0..s1 along the wall, at height y.
export function under(wall, s0, s1, y) {
  const F = face(wall), p = onFace(F, s0, y), q = onFace(F, s1, y);
  return { a: [p.x, p.y, p.z], b: [q.x, q.y, q.z], n: [F.n.x, F.n.y, F.n.z] };
}

// Streaks hanging from edges: under window sills, cornices, balcony fronts, gutters.
//   kinds: which pictures and how often, e.g. { drips: 3, algae: 1 } (drips, wash, rust, algae)
//   len: [min, max] metres down; width: [min, max] metres across; every: one streak per this many
//   metres of edge (on average); wash: true adds one broad wash stain under the whole edge
export function streaksUnder(b, edges, { kinds = { drips: 1 }, len = [0.5, 1.6], width = [0.25, 0.7], every = 0.55, wash = false, tint = null, seed = 11 } = {}) {
  const R = rng(seed);
  let n = 0;
  for (const e of edges) {
    const A = V(...e.a), B = V(...e.b), N = V(...e.n).normalize();
    const dir = B.clone().sub(A), L = dir.length();
    if (L < 0.02) continue;
    dir.normalize();
    // the picture's x must run so that x cross y (= down the wall... up) faces out of the wall
    const ax = V(0, 0, 0).crossVectors(UP, N).normalize();
    if (wash) {
      const h = rangeOf(R, len) * 1.1, w = L + 0.12;
      const C = A.clone().add(B).multiplyScalar(0.5).addScaledVector(UP, -h / 2 + 0.01);
      card(b, C, ax, UP, w, h, 'wash', tint ? jitter(R, tint) : jitter(R, TINT.grime));
      n++;
    }
    let s = R() * every * 0.6;
    while (s < L) {
      const kind = pickW(R, kinds);
      const w = Math.min(rangeOf(R, width), L * 0.9), h = rangeOf(R, len);
      const sc = Math.min(Math.max(s, w / 2), L - w / 2);
      const C = A.clone().addScaledVector(dir, sc).addScaledVector(UP, -h / 2 + 0.006);
      const t = tint || (kind === 'rust' ? TINT.rust : kind === 'algae' ? TINT.algae : TINT.grime);
      card(b, C, ax, UP, w, h, kind, jitter(R, t, 0.15), { flipU: R() < 0.5 });
      n++;
      s += every * (0.5 + R());
    }
  }
  return n;
}

// Fallen plaster: a few flat chunks and flakes on the floor in front of a wall, and the pale dust
// they made. Instanced: every chunk of the zone is one of four shapes, drawn together.
function chunkGeos(b) {
  return b.cached('wear:chunks', () => {
    const out = [];
    for (let k = 0; k < 4; k++) {
      const R = rng(900 + k);
      const g = new THREE.IcosahedronGeometry(1, k === 3 ? 1 : 0);   // (already one corner per triangle)
      const p = g.attributes.position;
      // squash into a slab (plaster breaks off in flat pieces) and knock the corners about
      const seen = new Map();
      for (let i = 0; i < p.count; i++) {
        const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
        if (!seen.has(key)) seen.set(key, [0.7 + 0.5 * R(), 0.7 + 0.5 * R()]);
        const [a, c] = seen.get(key);
        p.setXYZ(i, p.getX(i) * a, p.getY(i) * (k === 2 ? 0.18 : 0.38) * c, p.getZ(i) * a * (0.8 + 0.3 * k / 3));
      }
      g.computeVertexNormals();
      boxUV(g);
      out.push(g);
    }
    return out;
  });
}
function debris(b, F, s, y0, spread, R, { mat, count = 10 } = {}) {
  const geos = chunkGeos(b), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < count; i++) {
    const out = 0.04 + Math.pow(R(), 1.6) * 0.55;               // most pieces land close to the wall
    const along = s + (R() - 0.5) * spread * (0.6 + out);
    const size = 0.012 + Math.pow(R(), 2.2) * 0.06;
    const P = onFace(F, along, y0, out);
    const g = geos[Math.floor(R() * geos.length)];
    e.set((R() - 0.5) * 0.5, R() * Math.PI * 2, (R() - 0.5) * 0.5);
    q.setFromEuler(e);
    m.compose(P.setY(y0 + size * 0.25), q, V(size, size, size));
    b.inst(g, mat, m, { shadow: size > 0.03 });
  }
  // the dust of it, pale on the floor
  const d = spread * 0.9 + 0.3, C = onFace(F, s, y0, 0.25);
  card(b, C, F.u.clone(), F.n.clone().negate(), d, 0.55, 'blotch', jitter(R, TINT.plasterDust, 0.08), { facing: UP });
}

// Cracks on a wall; some have shed their plaster, which lies on the floor beneath.
//   count; size: [min, max] metres; loss: share of cracks that lost plaster; at: [[s, y], ...] to
//   place them yourself; band: [ymin, ymax] heights to keep them in; debris: the material of the
//   fallen bits (default the builder's 'plaster' or 'stone'); floor: where the bits land (default y0)
export function cracks(b, wall, { count = 3, size = [0.35, 0.95], loss = 0.45, at = null, band = null, debris: dmat = null, floor = null, seed = 13 } = {}) {
  const R = rng(seed), F = face(wall);
  const mat = dmat || (b.mats.plaster ? 'plaster' : 'stone');
  const y0 = floor ?? F.y0, [ya, yb] = band || [F.y0 + 0.4, Math.min(F.y1 - 0.3, F.y0 + 3.2)];
  const placed = [];
  const n = at ? at.length : count;
  for (let i = 0; i < n; i++) {
    const sz = rangeOf(R, size);
    const s = at ? at[i][0] : F.s0 + sz / 2 + R() * Math.max(0, F.s1 - F.s0 - sz);
    const y = at ? at[i][1] : ya + R() * Math.max(0, yb - ya);
    const falls = R() < loss;
    const kind = falls ? (R() < 0.55 ? 'spall' : 'loss') : (R() < 0.75 ? 'crack' : 'craze');
    const w = kind === 'loss' ? sz * 0.8 : sz, h = kind === 'loss' ? sz * 0.6 : sz;
    const rot = (R() - 0.5) * 1.0;
    const c = Math.cos(rot), sn = Math.sin(rot);
    const ax = F.u.clone().multiplyScalar(c).addScaledVector(UP, sn), ay = UP.clone().multiplyScalar(c).addScaledVector(F.u, -sn);
    // keep x cross y facing out of the wall
    if (V(0, 0, 0).crossVectors(ax, ay).dot(F.n) < 0) ax.negate();
    card(b, onFace(F, s, y), ax, ay, w, h, kind, jitter(R, TINT.grime, 0.1));
    if (falls) debris(b, F, s, y0, w, R, { mat, count: kind === 'loss' ? 14 : 8 });
    placed.push({ s, y, kind, w, h, falls });
  }
  return placed;
}

// Damp patches with a white crust of salt, low on a wall (rising damp) or wherever `at` says,
// some with black mould growing in them.
export function damp(b, wall, { count = 2, size = [0.6, 1.5], rising = true, mould = 0.5, at = null, seed = 17 } = {}) {
  const R = rng(seed), F = face(wall), out = [];
  const n = at ? at.length : count;
  for (let i = 0; i < n; i++) {
    const sz = rangeOf(R, size);
    const s = at ? at[i][0] : F.s0 + sz / 2 + R() * Math.max(0, F.s1 - F.s0 - sz);
    const y = at ? at[i][1] : rising ? F.y0 + sz * (0.3 + 0.25 * R()) : F.y0 + 0.5 + R() * Math.max(0, F.y1 - F.y0 - 1);
    const ax = V(0, 0, 0).crossVectors(UP, F.n).normalize();
    card(b, onFace(F, s, y), ax, UP, sz * (1.1 + 0.4 * R()), sz, 'damp', jitter(R, TINT.damp, 0.12), { flipU: R() < 0.5 });
    if (R() < mould) card(b, onFace(F, s + (R() - 0.5) * sz * 0.4, y + sz * 0.15), ax, UP, sz * 0.6, sz * 0.55, 'mould', jitter(R, TINT.grime, 0.1));
    out.push({ s, y, size: sz });
  }
  return out;
}

// Moss and mould along a water line at height y on a wall (they grow where it stays damp: just
// above the water, and thickest in the corners).
export function moss(b, wall, { y, count = 6, size = [0.25, 0.8], mould = 0.35, seed = 19 } = {}) {
  const R = rng(seed), F = face(wall), ax = V(0, 0, 0).crossVectors(UP, F.n).normalize();
  for (let i = 0; i < count; i++) {
    const sz = rangeOf(R, size);
    const end = R() < 0.4;                                       // corners first
    const s = end ? (R() < 0.5 ? F.s0 + sz * 0.4 : F.s1 - sz * 0.4) : F.s0 + R() * (F.s1 - F.s0);
    const kind = R() < mould ? 'mould' : 'moss';
    card(b, onFace(F, s, y + sz * (0.12 + 0.25 * R())), ax, UP, sz * (1.2 + 0.6 * R()), sz, kind, jitter(R, kind === 'moss' ? TINT.moss : TINT.grime, 0.15));
  }
  // and a dark wet band right at the line, the whole length
  return strip(b, 'base', onFace(F, F.s0, y - 0.04), onFace(F, F.s1, y - 0.04), UP, 0.22, TINT.algae, R, { normal: F.n });
}

// Worn walking lines along a path on a floor at height y: points [[x, z], ...].
export function walk(b, points, y, { width = 0.85, tint = TINT.grime, seed = 23 } = {}) {
  const R = rng(seed);
  let n = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const A = V(points[i][0], y, points[i][1]), B = V(points[i + 1][0], y, points[i + 1][1]);
    const dir = B.clone().sub(A).normalize();
    // across: to the left of the way walked, so that (along x across) faces up
    const across = V(0, 0, 0).crossVectors(UP, dir).normalize();
    n += strip(b, 'walk', A, B, across, width, tint, R, { offset: -width / 2 });
  }
  return n;
}

// Dried puddle rings, silt and dirt scattered over a floor area rect [x0, z0, x1, z1] at height y.
export function floor(b, rect, y, { count = 6, kinds = { ring: 2, blotch: 3, damp: 0 }, size = [0.5, 1.4], tint = null, seed = 29 } = {}) {
  const R = rng(seed), [x0, z0, x1, z1] = rect;
  for (let i = 0; i < count; i++) {
    const kind = pickW(R, kinds), sz = rangeOf(R, size);
    const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0), a = R() * Math.PI * 2;
    card(b, V(x, y, z), V(Math.cos(a), 0, Math.sin(a)), V(Math.sin(a), 0, -Math.cos(a)), sz, sz * (0.75 + 0.4 * R()), kind,
      jitter(R, tint || (kind === 'ring' ? TINT.silt : TINT.grime), 0.15));
  }
  return count;
}

// What a zone's wear amounts to (for tests and the report): decals by picture, flood lines, dust.
export function summary(b) {
  return { decals: Object.assign({}, b.wearCount || {}), tides: (b.wear?.tides || []).length, dust: b.wear?.dust || 0, algae: b.wear?.algae || 0 };
}
