// Parts the buildings round the square are made of (town.shops.js): walls with their openings,
// house windows with their surrounds and shutters, shopfronts, downpipes, and the furniture that
// is built by code (pianos and their benches, the enamel range, the petrol pump, a bicycle).
//
// Everything works on a FACE: one side of a building, a vertical plane. axis 'x' is a face that
// runs along x (the plane z = at), axis 'z' one that runs along z (the plane x = at); n = +1 / -1
// is the way it looks out. Positions on a face are (s, y, d): s along it (the world x or z), y
// up, d out of the face toward the street (negative d goes into the wall).
import * as THREE from 'three';
import { PROFILES, bevelBox } from '../kit/ornament.js';
import { lathe, sweep, boxUV, merge, placed } from '../kit/geom.js';
import { TINTS } from './town.shops.mats.js';
import * as print from '../kit/print.js';
import * as wear from '../kit/wear.js';

export const face = (axis, at, n) => ({ axis, at, n });
export const P = (F, s, y, d = 0) => (F.axis === 'x' ? [s, y, F.at + F.n * d] : [F.at + F.n * d, y, s]);
export const V3 = (F, s, y, d = 0) => new THREE.Vector3(...P(F, s, y, d));
export const normalOf = (F) => (F.axis === 'x' ? [0, 0, F.n] : [F.n, 0, 0]);
// the horizontal direction along the face that runs from s0 to s1 (as a world vector)
const alongOf = (F) => (F.axis === 'x' ? [1, 0, 0] : [0, 0, 1]);

// A box given on a face: s0..s1 along, y0..y1 up, d0..d1 out of the face.
export function fbox(b, F, s0, s1, y0, y1, d0, d1, mat, opts = {}) {
  const a = P(F, s0, y0, d0), c = P(F, s1, y1, d1);
  b.box(a[0], a[1], a[2], c[0], c[1], c[2], mat, opts);
}

// A small seeded random generator (the same wear and the same open shutters on every load).
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// b.cyl and b.sphere take no tint (their material's colour is used as it is): these do, for the
// tinted shop materials.
export function cyl(b, x, y0, z, r, h, mat, { seg = 16, rTop, collide = true, shadow = true, tint = null } = {}) {
  const rt = rTop === undefined ? r : rTop;
  const g = new THREE.CylinderGeometry(rt, r, h, seg, 1).translate(x, y0 + h / 2, z);
  b.add(g, mat, { uv: 'keep', uvMul: [Math.PI * 2 * Math.max(r, rt), h], collide, colGeo: collide ? new THREE.CylinderGeometry(rt, r, h, 8, 1).translate(x, y0 + h / 2, z) : null, proxy: false, shadow, tint });
}
export function ball(b, x, y, z, r, mat, { seg = 12, tint = null, shadow = true } = {}) {
  b.add(new THREE.SphereGeometry(r, seg, Math.max(6, seg / 2)).translate(x, y, z), mat, { uv: 'keep', uvMul: [Math.PI * 2 * r, Math.PI * r], collide: false, proxy: false, shadow, tint });
}

// Wear (src/world/kit/wear.js): one picture of the painted wear sheet (kinds: drips, wash, rust,
// algae, crack, spall, craze, loss, damp, mould, moss, ring, base, edge, walk, blotch). All of
// the zone's wear is one mesh and one draw call.
export function stain(b, pos, nrm, w, h, kind, { rot = 0, up = null, tint = null } = {}) {
  return wear.decal(b, pos, nrm, w, h, kind, { rot, up, tint });
}
// Rain run off a ledge on face F (a sill, a cornice, a string course), from s0 to s1 at height y.
export function drips(b, F, s0, s1, y, { d = 0.01, kinds = { drips: 3, wash: 1 }, len = [0.4, 1.3], every = 0.7, tint = null, seed = 11 } = {}) {
  return wear.streaksUnder(b, [{ a: P(F, s0, y, d), b: P(F, s1, y, d), n: normalOf(F) }], { kinds, len, every, tint, seed });
}
// The foot of an outside wall: splashed grime along the ground and rising damp here and there.
export function wallFoot(b, F, s0, s1, y, { seed = 5, damp = true, doors = [] } = {}) {
  const R = rng(seed), N = normalOf(F);
  // (nothing in a doorway: doors are the wall's openings without a sill)
  const open = (s, r) => doors.some((o) => !o.sill && Math.abs(s - o.c) < o.w / 2 + r);
  for (let s = s0 + 0.6; s < s1 - 0.3; s += 1.2) if (!open(s, 0.55)) stain(b, P(F, s, y + 0.2, 0.01), N, 1.25, 0.42, 'base', { up: [0, 1, 0], tint: [0.9, 0.85, 0.8] });
  if (damp) for (let k = 0; k < Math.max(1, Math.floor((s1 - s0) / 4)); k++) { const s = s0 + 0.6 + R() * Math.max(0.1, s1 - s0 - 1.2), w = 0.7 + R() * 0.9; if (!open(s, w / 2)) stain(b, P(F, s, y + w * 0.4, 0.012), N, w, w * 0.8, 'damp', { up: [0, 1, 0] }); }
}

// ---------------------------------------------------------------- walls
// A wall on face F, from s0 to s1 and y0 to y1, t thick, its outer face ON the face plane (it
// goes into the building). openings: [{ c, w, sill, h }] (sill 0 or missing: a door, cut from the
// bottom edge). Solid for the player. tint: its colour (the material must take colours).
export function wall(b, F, s0, s1, y0, y1, t, mat, openings = [], { tint = null, collide = true } = {}) {
  if (s1 < s0) [s0, s1] = [s1, s0];
  const ops = openings.slice().sort((p, q) => p.c - q.c);
  const shape = new THREE.Shape();
  shape.moveTo(s0, y0);
  for (const o of ops) if (!o.sill) {
    shape.lineTo(o.c - o.w / 2, y0); shape.lineTo(o.c - o.w / 2, y0 + o.h);
    if (o.arch) shape.absellipse(o.c, y0 + o.h, o.w / 2, o.rise ?? o.w / 2, Math.PI, 0, true); else shape.lineTo(o.c + o.w / 2, y0 + o.h);
    shape.lineTo(o.c + o.w / 2, y0);
  }
  shape.lineTo(s1, y0); shape.lineTo(s1, y1); shape.lineTo(s0, y1); shape.closePath();
  for (const o of ops) if (o.sill) {
    const p = new THREE.Path(), y = y0 + o.sill;
    p.moveTo(o.c - o.w / 2, y); p.lineTo(o.c + o.w / 2, y); p.lineTo(o.c + o.w / 2, y + o.h);
    if (o.arch) p.absellipse(o.c, y + o.h, o.w / 2, o.rise ?? o.w / 2, 0, Math.PI, false); else p.lineTo(o.c - o.w / 2, y + o.h);
    p.closePath(); shape.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 10 });
  // the drawing's x is s, its y is y, its depth runs from the face into the building
  const M = F.axis === 'x'
    ? new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -F.n)).setPosition(0, 0, F.at)
    : new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-F.n, 0, 0)).setPosition(F.at, 0, 0);
  g.applyMatrix4(M);
  // (a mirrored basis turns the triangles inside out: put them right again)
  if (M.determinant() < 0) flipWinding(g);
  b.add(g, mat, { tint, collide });
  return g;
}
function flipWinding(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  const p = ng.attributes.position.array, n = ng.attributes.normal ? ng.attributes.normal.array : null;
  for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; if (n) { const u = n[i + 3 + k]; n[i + 3 + k] = n[i + 6 + k]; n[i + 6 + k] = u; } }
  if (ng !== g) { g.setIndex(null); g.setAttribute('position', ng.attributes.position); if (n) g.setAttribute('normal', ng.attributes.normal); if (ng.attributes.uv) g.setAttribute('uv', ng.attributes.uv); }
}

// The lining of an opening: the reveals (jambs and head) the depth of the wall, so a window
// never shows the wall's raw edge. The extruded wall already has them; this adds a sill board.
// A moulded surround round an opening on face F: architrave up the jambs and over the head,
// a projecting sill with its drip under it. Decoration (not solid).
export function surround(b, F, o, y0, { mat = 'tsStone', tint = null, sill = true, profile = PROFILES.architrave, scale = 0.7, key = false } = {}) {
  const yb = y0 + (o.sill || 0), hw = o.w / 2;
  const prof = profile.map(([a, c]) => [a * scale, c * scale]);
  const pts = [V3(F, o.c - hw, yb), V3(F, o.c - hw, yb + o.h), V3(F, o.c + hw, yb + o.h), V3(F, o.c + hw, yb)];
  if (!o.sill) pts[0].y = pts[3].y = y0;
  const up = new THREE.Vector3(...normalOf(F));
  // the profile must lie outside the opening: which side that is depends on how the path turns
  const flip = (F.axis === 'x' ? F.n < 0 : F.n > 0);
  b.add(sweep(prof, pts, { up, flip, caps: true }), mat, { collide: false, proxy: false, tint });
  const width = Math.max(...prof.map((p) => p[0]));
  if (key) fbox(b, F, o.c - 0.11, o.c + 0.11, yb + o.h - 0.04, yb + o.h + width + 0.1, 0, 0.09, mat, { collide: false, tint });
  if (sill && o.sill) {
    const sw = hw + width + 0.06;
    fbox(b, F, o.c - sw, o.c + sw, yb - 0.1, yb, -0.05, 0.13, mat, { collide: false, tint, bevel: 0.015 });
    fbox(b, F, o.c - sw + 0.05, o.c + sw - 0.05, yb - 0.2, yb - 0.1, 0, 0.06, mat, { collide: false, tint, bevel: 0.01 });
  }
  return width;
}

// ---------------------------------------------------------------- house windows
// A casement window in an opening of a wall `depth` thick on face F: the frame and glazing bars set
// back in the reveal, the room behind it (a dark back and a pair of curtains, half drawn), and
// its shutters: 'open' (folded back against the wall), 'closed', 'hanging' (one leaf off its top
// hinge), 'gone' (only the hinge pins), 'ajar' (open window: the casements swung in).
export function houseWindow(b, F, o, y0, { depth = 0.5, shutters = 'open', shutterTint = TINTS.shutterGreen, frameTint = TINTS.shopCream,
  curtain = TINTS.curtainCream, room = true, seed = 1, setback = 0.12, shutterMat = 'tsWood' } = {}) {
  const R = rng(seed), yb = y0 + o.sill, hw = o.w / 2, top = yb + o.h;
  const d = -setback;                        // the frame stands this far into the reveal
  const fw = 0.06, fd = 0.07;
  const ajar = shutters === 'ajar';
  // frame: two jambs, head, sill board, a mullion and a transom
  fbox(b, F, o.c - hw, o.c - hw + fw, yb, top, d - fd, d, 'tsWood', { collide: false, tint: frameTint, bevel: 0 });
  fbox(b, F, o.c + hw - fw, o.c + hw, yb, top, d - fd, d, 'tsWood', { collide: false, tint: frameTint, bevel: 0 });
  fbox(b, F, o.c - hw, o.c + hw, top - fw, top, d - fd, d, 'tsWood', { collide: false, tint: frameTint, bevel: 0 });
  fbox(b, F, o.c - hw, o.c + hw, yb, yb + 0.08, d - fd, d + 0.03, 'tsWood', { collide: false, tint: frameTint, bevel: 0 });
  const tr = yb + o.h * 0.74;
  fbox(b, F, o.c - hw, o.c + hw, tr - 0.03, tr + 0.03, d - fd, d, 'tsWood', { collide: false, tint: frameTint, bevel: 0 });
  if (!ajar) {
    fbox(b, F, o.c - 0.03, o.c + 0.03, yb, tr, d - fd, d, 'tsWood', { collide: false, tint: frameTint, bevel: 0 });
    // glazing bars: three panes a leaf
    for (const k of [1, 2]) { const y = yb + ((tr - yb) * k) / 3; fbox(b, F, o.c - hw, o.c + hw, y - 0.012, y + 0.012, d - fd * 0.6, d - fd * 0.2, 'tsWood', { collide: false, tint: frameTint, bevel: 0 }); }
    pane(b, F, o.c, yb, o.w, o.h, d - fd / 2);
  } else {
    // the two casements stand open into the room
    pane(b, F, o.c, tr, o.w, top - tr, d - fd / 2);
    for (const side of [-1, 1]) {
      const hx = o.c + side * (hw - 0.03), lw = hw - 0.03, ang = side * 1.25;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      // a leaf turned about its hinge (vertical, at the jamb), into the room
      const C = P(F, hx, (yb + tr) / 2, d - fd - 0.02);
      const al = alongOf(F), nn = normalOf(F);
      const dir = [-side * al[0] * ca - nn[0] * Math.abs(sa), 0, -side * al[2] * ca - nn[2] * Math.abs(sa)];
      const g = new THREE.BoxGeometry(lw, tr - yb, 0.05);
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dir[2], dir[0])).setPosition(C[0] + dir[0] * lw / 2, C[1], C[2] + dir[2] * lw / 2);
      b.add(g.applyMatrix4(m), 'tsWood', { collide: false, tint: frameTint, proxy: false });
    }
  }
  b.solid(...P(F, o.c - hw, yb, d - fd), ...P(F, o.c + hw, top, d));
  // the room behind: a dark back wall 0.9 m in, and the curtains
  if (room) {
    const rd = -depth - 0.9;
    fbox(b, F, o.c - hw - 0.3, o.c + hw + 0.3, yb - 0.4, top + 0.3, rd - 0.02, rd, 'tsPlasterOld', { collide: false, tint: TINTS.roomDark, bevel: 0, proxy: false });
    const cw = hw * (0.35 + R() * 0.4);
    for (const side of [-1, 1]) {
      const c0 = side < 0 ? o.c - hw - 0.05 : o.c + hw + 0.05 - cw * (0.7 + R() * 0.5);
      const c1 = side < 0 ? o.c - hw - 0.05 + cw * (0.7 + R() * 0.5) : o.c + hw + 0.05;
      folds(b, F, c0, c1, yb - 0.05, top + 0.05, d - fd - 0.12, curtain);
    }
  }
  // the shutters: two louvred leaves, each half the opening wide
  const lw = hw + 0.02;
  if (shutters === 'open') for (const side of [-1, 1]) leaf(b, F, o.c + side * (hw + 0.07 + lw / 2), yb, top, 0.03, lw, shutterTint, 0, shutterMat);
  else if (shutters === 'closed') for (const side of [-1, 1]) leaf(b, F, o.c + side * lw / 2, yb, top, 0.035, lw, shutterTint, 0, shutterMat);
  else if (shutters === 'hanging') {
    leaf(b, F, o.c - hw - 0.07 - lw / 2, yb, top, 0.03, lw, shutterTint, 0, shutterMat);
    // the other hangs from its bottom hinge only, swung out and down at an angle
    leaf(b, F, o.c + hw + 0.07 + lw / 2 - 0.12, yb - 0.35, top - 0.35, 0.12, lw, shutterTint, -0.32, shutterMat);
  }
  if (shutters !== 'ajar') for (const side of [-1, 1]) for (const y of [yb + 0.25, top - 0.25]) fbox(b, F, o.c + side * (hw + 0.02) - 0.012, o.c + side * (hw + 0.02) + 0.012, y - 0.02, y + 0.02, 0, 0.05, 'tsMetal', { collide: false, tint: TINTS.iron, bevel: 0 });
}
// one glass pane on face F (not solid; the frame's solid closes it)
function pane(b, F, c, y0, w, h, d) {
  const g = new THREE.PlaneGeometry(w, h).translate(0, y0 + h / 2, 0);
  const rot = F.axis === 'x' ? (F.n > 0 ? 0 : Math.PI) : (F.n > 0 ? Math.PI / 2 : -Math.PI / 2);
  const C = P(F, c, 0, d);
  b.shape(g, 'glass', { pos: [C[0], 0, C[2]], rot: [0, rot, 0], uv: 'keep', collide: false, proxy: false });
}
// a curtain: a strip of folds (a zigzag in plan), s0..s1, y0..y1, at depth d on face F
function folds(b, F, s0, s1, y0, y1, d, tint) {
  const n = Math.max(3, Math.round((s1 - s0) / 0.09)), pos = [], nor = [], uv = [];
  const pt = (i, y) => P(F, s0 + ((s1 - s0) * i) / n, y, d - (i % 2 ? 0.05 : 0));
  for (let i = 0; i < n; i++) {
    const a = pt(i, y0), c = pt(i + 1, y0), e = pt(i + 1, y1), f = pt(i, y1);
    for (const q of [a, c, e, a, e, f]) pos.push(...q);
    for (let k = 0; k < 6; k++) nor.push(...normalOf(F));
    const u0 = (i / n) * (s1 - s0), u1 = ((i + 1) / n) * (s1 - s0);
    uv.push(u0, y0, u1, y0, u1, y1, u0, y0, u1, y1, u0, y1);
  }
  b.addArrays(new Float32Array(pos), new Float32Array(nor), 'tsCloth', new Float32Array(uv), [1, 1], false, false, tint);
  // (seen from the street only; the back is never seen)
}
// one louvred shutter leaf centred at s, from y0 to y1, standing d out of the face, w wide; tilt
// turns it about the face normal (a leaf off one hinge)
function leaf(b, F, s, y0, y1, d, w, tint, tilt = 0, mat = 'tsWood') {
  const h = y1 - y0, key = `tsLeaf|${w.toFixed(2)}|${h.toFixed(2)}`;
  const geo = b.cached(key, () => {
    const parts = [];
    const add = (x0, y0_, z0, x1, y1_, z1) => parts.push(boxUV(new THREE.BoxGeometry(x1 - x0, y1_ - y0_, z1 - z0).translate((x0 + x1) / 2, (y0_ + y1_) / 2, (z0 + z1) / 2).toNonIndexed()));
    add(-w / 2, 0, -0.015, -w / 2 + 0.06, h, 0.015); add(w / 2 - 0.06, 0, -0.015, w / 2, h, 0.015);
    add(-w / 2, 0, -0.015, w / 2, 0.08, 0.015); add(-w / 2, h - 0.08, -0.015, w / 2, h, 0.015); add(-w / 2, h * 0.48, -0.015, w / 2, h * 0.48 + 0.07, 0.015);
    // louvres: thin slats leaning out, every 6 cm
    const n = Math.floor((h - 0.25) / 0.06);
    for (let i = 0; i < n; i++) {
      const y = 0.1 + i * 0.06; if (Math.abs(y - h * 0.5) < 0.06) continue;
      const g = new THREE.BoxGeometry(w - 0.1, 0.045, 0.008).toNonIndexed(); g.rotateX(-0.6); g.translate(0, y + 0.02, 0);
      parts.push(boxUV(g));
    }
    // a flat back panel so the leaf reads solid from an angle
    add(-w / 2 + 0.05, 0.05, -0.012, w / 2 - 0.05, h - 0.05, -0.008);
    return merge(parts);
  });
  const C = P(F, s, y0, d), rotY = F.axis === 'x' ? (F.n > 0 ? 0 : Math.PI) : (F.n > 0 ? Math.PI / 2 : -Math.PI / 2);
  const m = new THREE.Matrix4().makeRotationY(rotY).multiply(new THREE.Matrix4().makeRotationZ(tilt)).setPosition(C[0], C[1], C[2]);
  b.add(geo.clone().applyMatrix4(m), mat, { collide: false, tint, uv: 'keep', proxy: false });
}

// ---------------------------------------------------------------- rain water
// A cast-iron downpipe on face F at s, from the gutter at y1 down to y0, with its hopper head,
// brackets and the shoe at the foot; and the stain it leaves down the wall beside it.
export function downpipe(b, F, s, y0, y1, { tint = TINTS.bottleGreen, stain = true } = {}) {
  const C = P(F, s, 0, 0.09);
  cyl(b, C[0], y0 + 0.15, C[2], 0.045, y1 - y0 - 0.45, 'tsMetal', { seg: 8, collide: false, shadow: true });
  const H = P(F, s, y1 - 0.3, 0.1);
  b.box(H[0] - 0.12, y1 - 0.32, H[2] - 0.12, H[0] + 0.12, y1 - 0.06, H[2] + 0.12, 'tsMetal', { collide: false, tint });
  for (let y = y0 + 1.2; y < y1 - 0.5; y += 1.8) fbox(b, F, s - 0.07, s + 0.07, y, y + 0.05, 0, 0.12, 'tsMetal', { collide: false, tint: TINTS.iron, bevel: 0 });
  // the shoe turns out at the foot, over a drain
  fbox(b, F, s - 0.05, s + 0.05, y0 + 0.04, y0 + 0.16, 0, 0.26, 'tsMetal', { collide: false, tint, bevel: 0 });
  if (stain) wear.decal(b, P(F, s + 0.2, y0 + (y1 - y0) * 0.45, 0), normalOf(F), 0.45, (y1 - y0) * 0.8, 'rust', { up: [0, 1, 0], tint: wear.TINT.rust });
}
// A half-round gutter along face F at height y, s0..s1.
export function gutter(b, F, s0, s1, y, { tint = TINTS.zinc } = {}) {
  const a = V3(F, s0, y, 0.12), c = V3(F, s1, y, 0.12);
  const prof = [[-0.1, 0.06], [-0.09, 0], [-0.06, -0.06], [0, -0.08], [0.06, -0.06], [0.09, 0], [0.1, 0.06], [0.11, 0.06]];
  b.add(sweep(prof, [a, c], { up: new THREE.Vector3(0, 1, 0), caps: true }), 'tsMetal', { collide: false, proxy: false, tint });
}

// ---------------------------------------------------------------- pianos (built by code)
// An upright piano standing with its back to a wall, its keyboard facing (fx, fz), centred at
// (x, z) on the floor y. tint: the case (black lacquer or walnut).
export function uprightPiano(b, x, y, z, fx, fz, { tint = TINTS.lacquer, mat = 'tsGloss', lidOpen = false } = {}) {
  const W = 1.46, D = 0.6, H = 1.28, rot = Math.atan2(fx, fz);
  const L = (lx, ly, lz) => [x + lx * Math.cos(rot) + lz * Math.sin(rot), y + ly, z - lx * Math.sin(rot) + lz * Math.cos(rot)];
  const box = (x0, y0, z0, x1, y1, z1, m = mat, t = tint, solid = false) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    g.rotateY(rot); g.translate(x, y, z);
    b.add(g, m, { collide: solid, tint: t, proxy: false });
  };
  // body (local: x across, z toward the player, back at z = -D/2)
  box(-W / 2, 0.06, -D / 2, W / 2, H, D / 2 - 0.3, mat, tint, true);
  box(-W / 2 - 0.02, H, -D / 2 - 0.01, W / 2 + 0.02, H + 0.03, D / 2 - 0.27);
  box(-W / 2, 0.06, D / 2 - 0.3, -W / 2 + 0.06, 0.78, D / 2);           // cheeks
  box(W / 2 - 0.06, 0.06, D / 2 - 0.3, W / 2, 0.78, D / 2);
  box(-W / 2 + 0.06, 0.66, D / 2 - 0.3, W / 2 - 0.06, 0.71, D / 2);      // key bed
  box(-W / 2 + 0.06, 0.71, D / 2 - 0.3, W / 2 - 0.06, 0.73, D / 2 - 0.03, 'tsGloss', TINTS.ivory);   // white keys
  for (let i = 0; i < 36; i++) {                                         // black keys, in groups of 2 and 3
    const oct = Math.floor(i / 5), k = i % 5, off = [0.5, 1.5, 3.5, 4.5, 5.5][k];
    const kx = -W / 2 + 0.1 + (oct * 7 + off) * 0.0182;
    if (kx > W / 2 - 0.1) break;
    box(kx - 0.0045, 0.73, D / 2 - 0.3, kx + 0.0045, 0.745, D / 2 - 0.13, 'tsGloss', [0.02, 0.02, 0.02]);
  }
  box(-W / 2 + 0.06, 0.73, D / 2 - 0.3, W / 2 - 0.06, 0.84, D / 2 - 0.27);  // fallboard rail
  if (!lidOpen) box(-W / 2 + 0.06, 0.73, D / 2 - 0.27, W / 2 - 0.06, 0.77, D / 2 - 0.02);  // fallboard closed over the keys
  box(-W / 2 + 0.12, 0.86, D / 2 - 0.3, W / 2 - 0.12, 1.2, D / 2 - 0.27);   // upper panel
  box(-W / 2 + 0.1, 0.06, D / 2 - 0.3, W / 2 - 0.1, 0.6, D / 2 - 0.28);    // lower panel
  box(-0.12, 0.02, D / 2 - 0.29, 0.12, 0.06, D / 2 - 0.2, 'brassWorn', [1, 1, 1]);   // pedals
  box(-W / 2 + 0.02, 0, -D / 2 + 0.02, -W / 2 + 0.08, 0.06, D / 2 - 0.02);   // toe blocks
  box(W / 2 - 0.08, 0, -D / 2 + 0.02, W / 2 - 0.02, 0.06, D / 2 - 0.02);
  return L;
}
// A baby grand: its curved case (an extruded outline), three legs, the keyboard at the front,
// the lid propped open on its stick. Keyboard facing (fx, fz).
export function grandPiano(b, x, y, z, fx, fz, { tint = TINTS.lacquer } = {}) {
  const rot = Math.atan2(fx, fz);
  const s = new THREE.Shape();
  // outline seen from above (local x across, z toward the keyboard = +z); 1.48 wide, 1.6 long
  s.moveTo(-0.74, 0.0); s.lineTo(0.74, 0.0); s.lineTo(0.74, -0.55);
  s.bezierCurveTo(0.74, -0.95, 0.35, -0.9, 0.22, -1.25);
  s.bezierCurveTo(0.12, -1.5, 0.0, -1.62, -0.25, -1.62);
  s.bezierCurveTo(-0.6, -1.62, -0.74, -1.35, -0.74, -1.0); s.closePath();
  const place = (g) => { g.rotateY(rot); g.translate(x, y, z); return g; };
  const caseG = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 10 }).rotateX(Math.PI / 2).translate(0, 0.98, 0);
  b.add(place(caseG), 'tsGloss', { tint, proxy: false, collide: true });
  // the lid, propped at 40 degrees on the long (right) side
  const lid = new THREE.ShapeGeometry(s, 10).rotateX(Math.PI / 2);
  const lm = new THREE.Matrix4().makeTranslation(-0.74, 0.985, 0).multiply(new THREE.Matrix4().makeRotationZ(0.7)).multiply(new THREE.Matrix4().makeTranslation(0.74, 0, 0));
  lid.applyMatrix4(lm); b.add(place(lid), 'tsGloss', { tint, proxy: false, collide: false });
  const lid2 = lid.clone(); flipWinding(lid2); b.add(lid2, 'tsGloss', { tint, proxy: false, collide: false });
  // legs and the keyboard
  for (const [lx, lz] of [[-0.62, -0.12], [0.62, -0.12], [-0.25, -1.45]]) b.add(place(new THREE.CylinderGeometry(0.05, 0.035, 0.68, 8).translate(lx, 0.34, lz)), 'tsGloss', { tint, proxy: false, collide: false });
  b.add(place(new THREE.BoxGeometry(1.46, 0.1, 0.28).translate(0, 0.74, 0.14)), 'tsGloss', { tint, proxy: false, collide: false });
  b.add(place(new THREE.BoxGeometry(1.22, 0.02, 0.15).translate(0, 0.8, 0.18)), 'tsGloss', { tint: TINTS.ivory, proxy: false, collide: false });
  b.add(place(new THREE.BoxGeometry(0.05, 0.11, 0.26).translate(-0.71, 0.82, 0.14)), 'tsGloss', { tint, proxy: false, collide: false });
  b.add(place(new THREE.BoxGeometry(0.05, 0.11, 0.26).translate(0.71, 0.82, 0.14)), 'tsGloss', { tint, proxy: false, collide: false });
  b.add(place(new THREE.BoxGeometry(0.7, 0.24, 0.02).translate(0, 1.1, -0.06).rotateX(-0.25)), 'tsGloss', { tint, proxy: false, collide: false });   // music desk
  b.add(place(new THREE.BoxGeometry(0.16, 0.36, 0.05).translate(0, 0.2, -0.3)), 'tsGloss', { tint, proxy: false, collide: false });                  // pedal lyre
  b.add(place(new THREE.BoxGeometry(0.2, 0.025, 0.08).translate(0, 0.03, -0.28)), 'brassWorn', { proxy: false, collide: false });
}
// A piano bench: four turned legs, an apron, the seat (a box with a lid in play: the lid is not
// built here, so it can open). Centred at (x, z), its long side facing (fx, fz). Returns where its
// lid goes: { pos: [x, y, z] (the lid's centre, on top of the box), rotY, w, d }.
export const BENCH = { w: 0.76, d: 0.36, h: 0.5, box: 0.12, lid: 0.04 };
export function pianoBench(b, x, y, z, rotY, { tint = TINTS.lacquer, mat = 'tsGloss' } = {}) {
  const { w, d, h, box: bh, lid } = BENCH;
  const put = (g) => { g.rotateY(rotY); g.translate(x, y, z); return g; };
  for (const [lx, lz] of [[-w / 2 + 0.05, -d / 2 + 0.05], [w / 2 - 0.05, -d / 2 + 0.05], [w / 2 - 0.05, d / 2 - 0.05], [-w / 2 + 0.05, d / 2 - 0.05]])
    b.add(put(lathe([[0.022, 0], [0.026, 0.05], [0.02, 0.15], [0.026, 0.25], [0.03, 0.3], [0.03, h - bh - lid], [0, h - bh - lid]], 8).translate(lx, 0, lz)), mat, { tint, proxy: false, collide: false });
  // the box under the seat: four thin sides and a bottom, open on top (the page lies in it)
  const t = 0.018, y0 = h - bh - lid, y1 = h - lid;
  const side = (a0, a1, c0, c1) => b.add(put(new THREE.BoxGeometry(a1 - a0, y1 - y0, c1 - c0).translate((a0 + a1) / 2, (y0 + y1) / 2, (c0 + c1) / 2)), mat, { tint, proxy: false, collide: false });
  side(-w / 2, w / 2, -d / 2, -d / 2 + t); side(-w / 2, w / 2, d / 2 - t, d / 2); side(-w / 2, -w / 2 + t, -d / 2, d / 2); side(w / 2 - t, w / 2, -d / 2, d / 2);
  b.add(put(new THREE.BoxGeometry(w - 2 * t, 0.012, d - 2 * t).translate(0, y0 + 0.006, 0)), 'tsFloor', { tint: TINTS.walnut, proxy: false, collide: false });
  // solid as a box (you bump into it, it is too low to stand on usefully)
  const c = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0); put(c);
  b.col.push(new Float32Array(c.toNonIndexed().attributes.position.array));
  return { pos: [x, y + y1, z], rotY, w, d, t: lid };
}

// ---------------------------------------------------------------- the kitchen range
// An old cast-iron and cream-enamel kitchen range: oven doors, a hotplate, the stovepipe up into
// the wall. Back against a wall, facing (fx, fz). w across.
export function range(b, x, y, z, fx, fz, { w = 1.0 } = {}) {
  const rot = Math.atan2(fx, fz);
  const put = (g) => { g.rotateY(rot); g.translate(x, y, z); return g; };
  const D = 0.6;
  b.add(put(new THREE.BoxGeometry(w, 0.82, D).translate(0, 0.47, 0)), 'tsGloss', { tint: TINTS.enamel, collide: true, proxy: false });
  b.add(put(new THREE.BoxGeometry(w + 0.04, 0.04, D + 0.03).translate(0, 0.9, 0.0)), 'tsMetal', { tint: [0.3, 0.3, 0.3], collide: false, proxy: false });
  b.add(put(new THREE.BoxGeometry(w - 0.1, 0.06, 0.03).translate(0, 0.06, D / 2 - 0.02)), 'tsMetal', { tint: [0.25, 0.25, 0.25], collide: false, proxy: false });
  for (const [ox, ow] of [[-w / 4, w / 2 - 0.08], [w / 4, w / 2 - 0.08]]) {
    b.add(put(new THREE.BoxGeometry(ow, 0.42, 0.025).translate(ox, 0.42, D / 2 + 0.01)), 'tsGloss', { tint: [0.85, 0.8, 0.7], collide: false, proxy: false });
    b.add(put(new THREE.BoxGeometry(ow * 0.6, 0.025, 0.03).translate(ox, 0.6, D / 2 + 0.035)), 'brassWorn', { collide: false, proxy: false });
  }
  for (const ox of [-0.25, 0, 0.25]) b.add(put(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 8).rotateX(Math.PI / 2).translate(ox, 0.8, D / 2 + 0.02)), 'tsGloss', { tint: TINTS.lacquer, collide: false, proxy: false });
  for (const [ox, oz] of [[-0.22, -0.05], [0.22, -0.05]]) b.add(put(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 14).translate(ox, 0.93, oz)), 'tsMetal', { tint: [0.22, 0.22, 0.22], collide: false, proxy: false });
  b.add(put(new THREE.BoxGeometry(w, 0.3, 0.06).translate(0, 1.07, -D / 2 + 0.03)), 'tsGloss', { tint: TINTS.enamel, collide: false, proxy: false });   // splashback
  b.add(put(new THREE.CylinderGeometry(0.065, 0.065, 0.55, 10).translate(w / 2 - 0.15, 1.2, -D / 2 + 0.1)), 'tsMetal', { tint: [0.2, 0.2, 0.2], collide: false, proxy: false });   // stovepipe
}

// ---------------------------------------------------------------- the petrol pump
// A 1950s roadside pump: a rounded red cabinet on a plinth, the dial face, a white glass globe on
// top, the hose looped onto its hook. Facing (fx, fz). Returns the globe's centre.
export function petrolPump(b, x, y, z, fx, fz) {
  const rot = Math.atan2(fx, fz);
  const put = (g) => { g.rotateY(rot); g.translate(x, y, z); return g; };
  b.add(put(new THREE.BoxGeometry(0.62, 0.12, 0.5).translate(0, 0.06, 0)), 'tsStone', { tint: TINTS.stoneDark, collide: true });
  b.add(put(bevelBox(0.46, 1.55, 0.36, 0.06).translate(0, 0.12 + 0.775, 0)), 'tsGloss', { tint: TINTS.pumpRed, collide: true, proxy: false });
  b.add(put(lathe([[0.2, 0], [0.22, 0.04], [0.2, 0.08], [0.0, 0.08]], 16).translate(0, 1.67, 0)), 'tsGloss', { tint: TINTS.pumpRed, collide: false, proxy: false });
  b.add(put(new THREE.CylinderGeometry(0.14, 0.14, 0.01, 20).rotateX(Math.PI / 2).translate(0, 1.2, 0.185)), 'tsGloss', { tint: TINTS.ivory, collide: false, proxy: false });   // dial
  b.add(put(new THREE.TorusGeometry(0.145, 0.012, 6, 20).translate(0, 1.2, 0.19)), 'brassWorn', { collide: false, proxy: false });
  b.add(put(new THREE.BoxGeometry(0.3, 0.16, 0.01).translate(0, 0.72, 0.185)), 'tsGloss', { tint: TINTS.ivory, collide: false, proxy: false });   // the price plate
  b.add(put(new THREE.BoxGeometry(0.06, 0.2, 0.08).translate(0.27, 1.05, 0)), 'tsMetal', { tint: TINTS.iron, collide: false, proxy: false });     // nozzle hook
  b.add(put(new THREE.BoxGeometry(0.05, 0.04, 0.22).translate(0.29, 1.12, 0.06)), 'brassWorn', { collide: false, proxy: false });              // nozzle
  // the hose: a loop from the side down and back up to the nozzle
  const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector3(0.24 + 0.08 * Math.sin(t * Math.PI), 0.95 - 0.7 * Math.sin(t * Math.PI), -0.08 + 0.18 * t)); }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.018, 6);
  b.add(put(tube), 'tsGloss', { tint: [0.05, 0.05, 0.05], collide: false, proxy: false, uv: 'box' });
  const G = new THREE.Vector3(0, 1.88, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot).add(new THREE.Vector3(x, y, z));
  return G;
}

// ---------------------------------------------------------------- a bicycle (Lucienne's, Odette's)
// Leaning on a wall: two wheels (tori with spokes as a disc), the frame tubes, saddle and bars.
// Along (ax, az), leaning `lean` radians toward the wall.
export function bicycle(b, x, y, z, ax, az, { tint = [0.12, 0.25, 0.42], lean = 0.12 } = {}) {
  const rot = Math.atan2(-az, ax);
  const parts = [];
  const tube = (p, q, r = 0.014) => { const a = new THREE.Vector3(...p), c = new THREE.Vector3(...q), L = a.distanceTo(c); const g = new THREE.CylinderGeometry(r, r, L, 6).translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize())); g.translate(a.x, a.y, a.z); parts.push(g.toNonIndexed()); };
  for (const wx of [-0.52, 0.52]) { const g = new THREE.TorusGeometry(0.33, 0.018, 6, 28).translate(wx, 0.35, 0).toNonIndexed(); parts.push(g); }
  tube([-0.52, 0.35, 0], [-0.05, 0.35, 0]); tube([-0.05, 0.35, 0], [-0.15, 0.85, 0]); tube([-0.52, 0.35, 0], [-0.15, 0.85, 0]);
  tube([-0.05, 0.35, 0], [0.38, 0.8, 0]); tube([-0.15, 0.82, 0], [0.38, 0.8, 0]); tube([0.38, 0.8, 0], [0.52, 0.35, 0]); tube([0.38, 0.8, 0], [0.36, 0.98, 0]);
  tube([0.36, 0.98, -0.25], [0.36, 0.98, 0.25], 0.012); tube([-0.15, 0.85, 0], [-0.17, 0.95, 0]);
  parts.push(new THREE.BoxGeometry(0.24, 0.05, 0.12).translate(-0.18, 0.97, 0).toNonIndexed());
  const g = merge(parts.map((p) => { p.deleteAttribute('uv'); return p; }));
  g.rotateX(lean); g.rotateY(rot); g.translate(x, y, z);
  b.add(g, 'tsGloss', { tint, collide: false, proxy: false });
}

// ---------------------------------------------------------------- a kettle, a mug, a vase of flowers
export function kettle(b, x, y, z, { tint = [0.75, 0.75, 0.74] } = {}) {
  b.add(lathe([[0.0, 0], [0.09, 0], [0.1, 0.03], [0.1, 0.13], [0.08, 0.17], [0.03, 0.19], [0.02, 0.2], [0, 0.21]], 14).translate(x, y, z), 'tsGloss', { tint, collide: false, proxy: false });
  b.add(new THREE.TorusGeometry(0.06, 0.01, 5, 12, Math.PI).translate(x, y + 0.2, z), 'tsGloss', { tint: [0.05, 0.05, 0.05], collide: false, proxy: false });
  b.add(new THREE.CylinderGeometry(0.012, 0.022, 0.12, 6).rotateZ(-0.9).translate(x + 0.12, y + 0.12, z), 'tsGloss', { tint, collide: false, proxy: false });
}
export function mug(b, x, y, z, tint = [0.9, 0.88, 0.82]) {
  b.add(lathe([[0, 0], [0.04, 0], [0.042, 0.09], [0.038, 0.09], [0.036, 0.01], [0, 0.01]], 10).translate(x, y, z), 'tsGloss', { tint, collide: false, proxy: false });
}
// fresh flowers in a jar: a glass-ish jar and a bunch of coloured heads on stems
export function flowers(b, x, y, z, { seed = 3, head = [1.1, 0.75, 0.2] } = {}) {
  const R = rng(seed);
  b.add(lathe([[0, 0], [0.055, 0], [0.06, 0.04], [0.05, 0.16], [0.045, 0.18], [0, 0.18]], 10).translate(x, y, z), 'tsGloss', { tint: [0.55, 0.62, 0.6], collide: false, proxy: false });
  for (let i = 0; i < 9; i++) {
    const a = R() * 6.28, r = 0.03 + R() * 0.06, h = 0.3 + R() * 0.12;
    const tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
    b.add(new THREE.CylinderGeometry(0.004, 0.004, h, 3).translate(0, h / 2, 0).rotateZ((tx - x) * 2).rotateX((tz - z) * 2).translate(x, y + 0.02, z), 'tsGloss', { tint: [0.15, 0.32, 0.12], collide: false, proxy: false });
    const hc = i % 3 === 0 ? [1.2, 1.15, 1.05] : head;
    b.add(new THREE.IcosahedronGeometry(0.03 + R() * 0.015, 0).translate(tx + (tx - x) * 1.4, y + h, tz + (tz - z) * 1.4), 'tsGloss', { tint: hc, collide: false, proxy: false });
  }
}
// a radio of the 1980s on a shelf (a box with a dial window and a handle)
export function radio(b, x, y, z, rotY, tint = [0.15, 0.14, 0.13]) {
  const put = (g) => { g.rotateY(rotY); g.translate(x, y, z); return g; };
  b.add(put(bevelBox(0.34, 0.18, 0.1, 0.012).translate(0, 0.09, 0)), 'tsGloss', { tint, collide: false, proxy: false });
  b.add(put(new THREE.BoxGeometry(0.22, 0.05, 0.01).translate(-0.03, 0.13, 0.051)), 'tsGloss', { tint: [0.9, 0.8, 0.55], collide: false, proxy: false });
  b.add(put(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 12).rotateX(Math.PI / 2).translate(0.11, 0.07, 0.052)), 'tsGloss', { tint: [0.4, 0.4, 0.4], collide: false, proxy: false });
  b.add(put(new THREE.CylinderGeometry(0.006, 0.006, 0.4, 4).rotateZ(0.5).translate(0.2, 0.33, -0.02)), 'tsMetal', { tint: [0.9, 0.9, 0.9], collide: false, proxy: false });
}
// a hanging lantern for the colonnade: a hexagonal iron cage with glass, on a short chain. Returns
// the glow shape (in world coordinates) for b.lamp({ glow }).
export function lanternGlow(x, y, z) {
  return new THREE.CylinderGeometry(0.11, 0.08, 0.3, 6).translate(x, y, z);
}
export function lanternCage(b, x, y, z) {
  b.add(lathe([[0, 0.24], [0.17, 0.2], [0.15, 0.17], [0.13, 0.17], [0.13, 0.15], [0.0, 0.15]], 6).translate(x, y, z), 'tsMetal', { tint: TINTS.bottleGreen, collide: false, proxy: false });
  b.add(lathe([[0, -0.21], [0.1, -0.21], [0.1, -0.17], [0.0, -0.17]], 6).translate(x, y, z), 'tsMetal', { tint: TINTS.bottleGreen, collide: false, proxy: false });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.add(new THREE.BoxGeometry(0.012, 0.34, 0.012).translate(x + Math.cos(a) * 0.12, y, z + Math.sin(a) * 0.12), 'tsMetal', { tint: TINTS.bottleGreen, collide: false, proxy: false }); }
  b.add(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 4).translate(x, y + 0.39, z), 'tsMetal', { tint: TINTS.iron, collide: false, proxy: false });
}

// Shop signs, letter by letter, in the kit's printed letters (src/world/kit/print.js): each one a
// cut-out sheet of the atlas, tinted (gold leaf on the shops' fascias, paint on the garage). The
// sheets are only there once prepareShops() has loaded them; until then a sign is left out
// rather than failing. Letters the atlas lacks: Â is drawn as A (its accent long gone), others
// leave a gap, like a letter that fell off.
const SIGN_SUBST = { 'Â': 'A', 'À': 'A', 'È': 'E', 'Ê': 'E', 'Ô': 'O', 'Ç': 'C' };
export function signLetters(b, F, text, s, y, { height = 0.22, d = 0.085, spacing = 0.1, tint = [1.25, 0.95, 0.5] } = {}) {
  if (!print.loaded() || !b.mats.print0) return [];
  const N = F.axis === 'x' ? [0, 0, F.n] : [F.n, 0, 0];
  // the face's "along" direction as seen from the street, so the text reads left to right
  const X = F.axis === 'x' ? [F.n, 0, 0] : [0, 0, -F.n];
  const chars = [...String(text).toUpperCase()].map((c) => SIGN_SUBST[c] || c);
  const sizeOf = (c) => { const i = print.info(print.letterName(c)); return i ? (i.size[0] / i.size[1]) * height : height * 0.55; };
  const widths = chars.map(sizeOf), gap = height * spacing;
  const total = widths.reduce((a, w) => a + w + gap, 0) - gap;
  let cx = -total / 2;
  const out = [], C = P(F, s, y, d);
  chars.forEach((c, i) => {
    const w = widths[i], name = print.letterName(c);
    if (c !== ' ' && print.info(name)) {
      const k = cx + w / 2;
      out.push(print.poster(b, name, { pos: [C[0] + X[0] * k, C[1], C[2] + X[2] * k], normal: N, up: [0, 1, 0], size: [w, height], tint, lift: 0.001 }));
    }
    cx += w + gap;
  });
  return out;
}

// A printed sheet from the kit's atlas (posters, bills, notices, newspapers, photographs), pasted
// on a wall or lying down; left out (returns false) when the sheets are not loaded.
export function printed(b, name, opts) {
  if (!print.loaded() || !b.mats.print0 || !print.info(name)) return false;
  if (opts.lying) print.paper(b, name, opts); else print.poster(b, name, opts);
  return true;
}
