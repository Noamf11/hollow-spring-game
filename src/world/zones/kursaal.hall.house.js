// kursaal.hall.house.js: the auditorium itself. Side walls, the raked stalls floor under the water,
// the orchestra pit, the dress and upper circles with their gilded fronts, the stage boxes, the
// coffered ceiling round the oval laylight, the chandelier and the proscenium arch.
// Numbers: kursaal.hall.plan.js (H) and kursaal.layout.js (K). Seats: kursaal.hall.seats.js.
import * as THREE from 'three';
import { ZoneBuilder } from '../kit/builder.js';
import { wallFace, PROFILES, coffers } from '../kit/ornament.js';
import { lathe, archPoints } from '../kit/geom.js';
import { H, stallsY, bandY, bandsToTop } from './kursaal.hall.plan.js';
import { horseshoe, offset, along, Tris, strip, band, path3, dice } from './kursaal.hall.geom.js';
import { cartouche, garland, crest, bigRosette } from './kursaal.hall.orn.js';

const UP = new THREE.Vector3(0, 1, 0);
const rotY = (th, x, y, z) => new THREE.Matrix4().makeRotationY(th).setPosition(x, y, z);
const scaled = (p, k) => p.map(([a, y]) => [a * k, y * k]);

// Box heights: dress-level boxes stand on the dress walkway level, the upper ones on the upper.
export const BOX_LEVELS = [{ y: H.dress.top, ceil: H.upper.yf - H.upper.soffit - 0.1 }, { y: H.upper.top, ceil: 13.0 }];
export const BOX_Z = H.boxes.z;   // partitions between the boxes, from the circles to the arch

export function buildHouse(b) {
  const rnd = dice(1912);
  shell(b, rnd);
  boardedWindows(b, rnd);
  stallsFloor(b);
  pit(b, rnd);
  circle(b, H.dress, rnd);
  circle(b, H.upper, rnd);
  boxes(b, rnd);
  ceiling(b, rnd);
  proscenium(b);
  chandelier(b);
  wear(b, rnd);
}

// ---------------------------------------------------------------- side walls
// The walls are straight (x = -12 and 12); the horseshoe is drawn by the circle fronts in front of
// them. Openings: a door at the back of each circle into the side corridor, a door at the back of
// every box, and three arched windows high up, above the corridor roofs, that catch the low sun.
function shell(b, rnd) {
  const y0 = -2.6, [x0, z0, x1, z1] = H.rect, t = 0.5;
  const corr = (lv) => ({ c: -88.3, w: 1.1, sill: lv - y0, h: 2.3 });
  const boxDoors = (lv) => [0, 1, 2].map((i) => ({ c: (BOX_Z[i] + BOX_Z[i + 1]) / 2, w: 0.9, sill: lv - y0, h: 2.2 }));
  const windows = [-91.5, -97.5, -103.5].map((c) => ({ c, w: 2.2, sill: 13.0 - y0, h: 0.7, arch: true, rise: 1.1, fill: 'window' }));
  for (const sx of [-1, 1]) {
    const x = sx * (x1 + t / 2);
    b.wallZ({ x, z0, z1, y0, y1: 17.5, t, mat: 'plasterPainted', glassOpts: { nx: 3, ny: 2 },
      openings: [corr(H.dress.top), corr(H.upper.top), ...boxDoors(BOX_LEVELS[0].y), ...boxDoors(BOX_LEVELS[1].y), ...windows] });
    const F = wallFace(b, 'z', sx * x1, -sx);
    // Under the dress circle: dark panelling to 1.1 m above the raked floor, damask above it in
    // gilt frames between pilasters, up to the circle's soffit.
    const top = H.dress.yf - H.dress.soffit;
    const pil = [-89.6, -93.9, -98.2, -102.5, -106.8];
    for (const z of pil) F.pilaster(z, stallsY(z) - 0.1, top - 0.02, { w: 0.5, d: 0.09, mat: 'stucco', cap: 'goldWorn', flutes: 3 });
    for (let i = 0; i < pil.length - 1; i++) {
      const s0 = pil[i] - 0.32, s1 = pil[i + 1] + 0.32;        // (s runs toward -z: s0 > s1)
      const ya = stallsY(s0) + 1.15, yb = stallsY(s1) + 1.15;
      // the damask field, its foot following the rake
      dField(b, sx * x1 - sx * 0.012, s0, s1, ya, yb, top - 0.25, sx);
      F.frame(PROFILES.string, s1 + 0.12, Math.max(ya, yb) + 0.1, s0 - 0.12, top - 0.38, 'goldWorn', { d: 0.012, shadow: false });
      F.sconce((s0 + s1) / 2, 2.4, 0.02, { group: 'wallLights', id: `wall${sx < 0 ? 'W' : 'E'}${i}` });
    }
    rakedDado(b, sx * x1, z1 - 0.6, H.pit.z1 + 0.2, -sx);
    // Between the circles and above the upper circle: cream walls, gilt frames, a frieze.
    const mid0 = H.dress.top + 0.5, mid1 = H.upper.yf - H.upper.soffit - 0.3;
    F.frame(PROFILES.string, -105.8, mid0, -90.8, mid1, 'goldWorn', { d: 0.01, shadow: false });
    F.moulding(PROFILES.crown, z0 + 0.1, z1 - 0.1, 14.7, 'goldWorn', { caps: false });
  }
}

// A damask panel on a side wall whose foot runs along the rake (two heights at its two ends).
function dField(b, x, s0, s1, ya, yb, yTop, sx) {
  const T = new Tris(), n = [-sx, 0, 0];
  T.quad([x, ya, s0], [x, yb, s1], [x, yTop, s1], [x, yTop, s0], n);
  T.add(b, 'damask', { proxy: true, shadow: false });
}

// Dark timber panelling along a side wall, its top 1.15 m above the raked floor, with a gilt rail.
function rakedDado(b, x, za, zb, f) {
  const T = new Tris(), xx = x + f * 0.03, n = [f, 0, 0];
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const s0 = za + ((zb - za) * i) / steps, s1 = za + ((zb - za) * (i + 1)) / steps;
    T.quad([xx, stallsY(s0) - 0.2, s0], [xx, stallsY(s1) - 0.2, s1], [xx, stallsY(s1) + 1.1, s1], [xx, stallsY(s0) + 1.1, s0], n);
    // the thickness of the panelling at its top
    T.quad([x, stallsY(s0) + 1.1, s0], [x, stallsY(s1) + 1.1, s1], [xx, stallsY(s1) + 1.1, s1], [xx, stallsY(s0) + 1.1, s0], [0, 1, 0]);
  }
  T.add(b, 'planksDark', { proxy: true, shadow: false });
  const rail = [new THREE.Vector3(xx, stallsY(za) + 1.08, za), new THREE.Vector3(xx, stallsY(zb) + 1.08, zb)];
  b.sweep(scaled(PROFILES.string, 0.8), rail, 'goldWorn', { up: UP, flip: (f > 0) === (zb < za), caps: true, shadow: false });
}

// ---------------------------------------------------------------- the stalls floor
// Timber on joists, raked toward the stage, everywhere under water. Collision follows it exactly.
function stallsFloor(b) {
  const [x0, , x1, z1] = H.rect, s = H.stalls, P = H.pit;
  const T = new Tris();
  // level strip behind the last row, then the rake, then level again beside the pit
  T.quad([x0, s.y0, z1], [x1, s.y0, z1], [x1, s.y0, s.z0], [x0, s.y0, s.z0], [0, 1, 0]);
  T.quad([x0, s.y0, s.z0], [x1, s.y0, s.z0], [x1, s.y1, s.z1], [x0, s.y1, s.z1]);
  T.quad([x0, s.y1, s.z1], [P.x0, s.y1, s.z1], [P.x0, s.y1, P.z0], [x0, s.y1, P.z0], [0, 1, 0]);
  T.quad([P.x1, s.y1, s.z1], [x1, s.y1, s.z1], [x1, s.y1, P.z0], [P.x1, s.y1, P.z0], [0, 1, 0]);
  T.add(b, 'planksDark', { solid: true });
  // Carpet runners down the three aisles (worn through in places: the boards show).
  const C = new Tris();
  for (const [a, c] of [[-0.55, 0.55], [-8.5, -7.5], [7.5, 8.5]]) {
    C.quad([a, s.y0 + 0.012, s.z0 - 0.4], [c, s.y0 + 0.012, s.z0 - 0.4], [c, s.y1 + 0.012, s.z1 + 0.3], [a, s.y1 + 0.012, s.z1 + 0.3]);
  }
  C.add(b, 'carpet', { shadow: false });
}

// ---------------------------------------------------------------- the orchestra pit
// 14 x 4 m, its floor 2 m below the front of the stalls. Panelled walls, a brass rail on a low
// parapet (a stretch of it has given way and lies on the pit floor), and at stage right a stack
// of rostra pushed in after the last concert: the only way up from the water onto the stage.
function pit(b, rnd) {
  const P = H.pit, s = H.stalls;
  b.box(P.x0, P.floor - 0.4, P.z0, P.x1, P.floor, P.z1, 'planksDark', { bevel: 0 });
  // walls: toward the audience and the two sides, from the pit floor to the stalls floor, then
  // a parapet 0.35 high carrying the rail
  // (the parapet is low: a swimmer floats over it, 0.2 m clear; only the rail stops them)
  const py = s.y1 + 0.2;
  b.box(P.x0 - 0.25, P.floor - 0.4, P.z1, P.x1 + 0.25, py, P.z1 + 0.25, 'planksDark', { bevel: 0.01 });
  for (const sx of [-1, 1]) {
    const xa = sx < 0 ? P.x0 - 0.25 : P.x1, xb = sx < 0 ? P.x0 : P.x1 + 0.25;
    b.box(xa, P.floor - 0.4, P.z0, xb, py, P.z1, 'planksDark', { bevel: 0.01 });
  }
  // a gilt moulding along the parapet's face toward the pit
  b.sweep(scaled(PROFILES.crown, 0.7), [new THREE.Vector3(P.x1, py - 0.13, P.z1), new THREE.Vector3(P.x0, py - 0.13, P.z1)], 'goldWorn', { up: UP, caps: true, shadow: false });
  // The brass rail on the parapet: whole on the right, broken off on the left.
  const ry = py, rz = P.z1 + 0.12;
  b.rail([[P.x1 - 0.1, P.z0 + 0.3], [P.x1 - 0.1, rz], [-2.9, rz]], ry, { h: 0.75, mat: 'brassWorn' });
  b.rail([[-6.4, rz], [P.x0 + 0.1, rz], [P.x0 + 0.1, P.z0 + 0.3]], ry, { h: 0.75, mat: 'brassWorn' });
  // the fallen stretch: two lengths of handrail and some posts on the pit floor
  const hr = b.cached('pitRailBar', () => new THREE.CylinderGeometry(0.03, 0.03, 1.7, 8).rotateZ(Math.PI / 2));
  b.inst(hr, 'brassWorn', rotY(0.3, -4.4, P.floor + 0.05, -110.0));
  b.inst(hr, 'brassWorn', new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.4, -0.5, 0.35)).setPosition(-5.2, P.floor + 0.45, -109.6));
  for (let i = 0; i < 3; i++) b.obox(-5.6 + i * 0.7, P.floor + 0.04, -110.6 + rnd() * 0.5, 0.05, 0.05, 0.75, rnd() * 3, 'brassWorn', { collide: false, bevel: 0.01 });
  // The rostra: three stage platforms on top of each other, the top one 0.7 m under the water,
  // a swimmer can pull up onto it, and from it onto the stage (see the e2e test kursaal.hall.js).
  const rs = [
    { x0: -6.95, x1: -4.35, z0: P.z0, z1: -111.1, y: -2.95, r: 0.0 },
    { x0: -6.8, x1: -4.5, z0: P.z0, z1: -111.4, y: -1.95, r: 0.0 },
    { x0: -6.7, x1: -4.65, z0: P.z0, z1: -111.6, y: -0.95, r: 0.0 },
  ];
  let yb = P.floor;
  for (const r of rs) {
    b.box(r.x0, yb, r.z0, r.x1, r.y - 0.06, r.z1, 'planksDark', { bevel: 0.015 });
    b.box(r.x0 - 0.03, r.y - 0.06, r.z0, r.x1 + 0.03, r.y, r.z1 + 0.03, 'stageBoards', { bevel: 0.01 });
    yb = r.y;
  }
  // the stage's front wall seen from the pit: panelled, with a gilt lip at the top
  b.box(P.x0, P.floor, P.z0 - 0.02, P.x1, H.stage.y - 0.1, P.z0 + 0.03, 'planksDark', { collide: false, bevel: 0 });
}

// ---------------------------------------------------------------- the circles
// One horseshoe line per circle (its front edge, seen from above). Behind it the rows step up in
// bands toward the walls until they reach the walkway level, where the doors are. The front is a
// parapet: cream plaster with gilt mouldings, a cartouche every few metres and laurel garlands
// between them, a red velvet roll on top. Underneath, the soffit is flat plaster.
export function circleLines(c) {
  const F = horseshoe(c), nb = bandsToTop(c), lines = [];
  for (let k = 0; k <= nb; k++) lines.push(offset(F, k * c.band, H.rect));
  return { F, nb, lines, wall: offset(F, 40, H.rect) };
}

function circle(b, c, rnd) {
  const { F, nb, lines, wall } = circleLines(c);
  const ys = c.yf - c.soffit, ytop = c.yf + 0.8;
  // treads (carpet) and risers (plaster), all solid
  const tread = new Tris(), riser = new Tris();
  for (let k = 0; k <= nb; k++) strip(tread, lines[k], k < nb ? lines[k + 1] : wall, bandY(c, k));
  for (let k = 1; k <= nb; k++) band(riser, lines[k], bandY(c, k - 1), bandY(c, k), -1);
  tread.add(b, 'carpet', { solid: true });
  riser.add(b, 'stucco', { solid: true, shadow: false });
  // the soffit underneath, and its thickness behind the front
  const sof = new Tris();
  strip(sof, F, wall, ys, ys, -1);
  sof.add(b, 'stucco', { solid: false });
  // the parapet: a front face, a top with a velvet roll, a back face toward the seats
  const P0 = offset(F, -0.22);
  const face = new Tris(), back = new Tris(), top = new Tris(), under = new Tris();
  band(face, P0, ys, ytop, -1); band(back, F, c.yf, ytop, 1);
  strip(top, P0, F, ytop); strip(under, P0, F, ys, ys, -1);
  face.add(b, 'stucco', { solid: true }); back.add(b, 'damask', { solid: true, shadow: false });
  top.add(b, 'velvetDeep', { shadow: false }); under.add(b, 'stucco', { shadow: false });
  // the velvet roll along the top, and gilt mouldings along the face
  const roll = [[0.0, 0], [0.11, 0], [0.14, 0.04], [0.13, 0.08], [0.08, 0.11], [0.0, 0.11]];
  b.sweep(roll.map(([a, y]) => [a - 0.02, y]), path3(P0, ytop), 'velvetDeep', { up: UP, caps: true, shadow: false });
  b.sweep(PROFILES.crown, path3(P0, ytop - 0.2), 'goldWorn', { up: UP, caps: true });
  b.sweep(scaled(PROFILES.archivolt, 0.5), path3(P0, ys + 0.02), 'goldWorn', { up: UP, caps: true, shadow: false });
  b.sweep(PROFILES.string, path3(P0, c.yf - 0.1), 'goldWorn', { up: UP, caps: true, shadow: false });
  // cartouches every 2.3 m along the face, garlands between
  // (cartouches and garlands have one shape at every quality: they are merged into the baked light,
  // and a bake only fits the shape it was made for)
  const cg = b.cached('cartouche|0', () => cartouche(0.6, 0.7, 0)), gg = b.cached('garland|0', () => garland(0.72, 0.2, 0.045, 0));
  const pts = along(P0, 2.3, { start: 1.0 }).pts;
  const ym = (ys + c.yf - 0.1) / 2 + 0.05;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], th = Math.atan2(-p.nx, -p.nz);
    b.inst(cg, 'goldWorn', rotY(th, p.x - p.nx * 0.01, ym, p.z - p.nz * 0.01), { shadow: false });
    if (i < pts.length - 1) {
      const q = pts[i + 1], mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, mnx = (p.nx + q.nx) / 2, mnz = (p.nz + q.nz) / 2;
      const th2 = Math.atan2(q.x - p.x, q.z - p.z) - Math.PI / 2;
      b.inst(gg, 'goldWorn', rotY(th2, mx - mnx * 0.03, ym + 0.28, mz - mnz * 0.03), { shadow: false });
    }
    // a crack or a lost piece of plaster here and there
    if (rnd() < 0.35) b.decal([p.x - p.nx * 0.235 + p.tx * 1.1, ym + (rnd() - 0.5) * 0.5, p.z - p.nz * 0.235 + p.tz * 1.1], [-p.nx, 0, -p.nz], 0.5 + rnd() * 0.4, 0.4 + rnd() * 0.3, [3, 1], { up: [0, 1, 0], rot: rnd() * 6 });
    if (rnd() < 0.5) b.decal([p.x - p.nx * 0.235 + p.tx * 0.5, ys + 0.45, p.z - p.nz * 0.235 + p.tz * 0.5], [-p.nx, 0, -p.nz], 0.6, 0.9, [0, 1], { up: [0, 1, 0] });
  }
  // soffit lights: small glass globes along the soffit (the circle's own wall lights)
  const lp = along(offset(F, 0.6), 4.6, { start: 2.0 }).pts;
  lp.forEach((p, i) => { if (i % 2 === 0) b.lamp(p.x, ys, p.z, { drop: 0.18, r: 0.11, group: 'wallLights', id: `soffit${c === H.dress ? 'D' : 'U'}${i}`, power: 10, range: 7 }); });
}

// ---------------------------------------------------------------- stage boxes
// Three boxes a side on each circle level, between the end of the circle and the arch. Each has a
// parapet like the circles', a pelmet of red velvet with a gold fringe, and curtains tied back at
// both sides of its opening; one curtain (east, upper level, middle box) has torn away.
function boxes(b, rnd) {
  const xf = H.boxes.x, x1 = H.rect[2], zA = BOX_Z[0], zB = H.prosc.z;
  const cg = b.cached('cartouche|0', () => cartouche(0.6, 0.7, 0));
  for (const sx of [-1, 1]) for (const [li, L] of BOX_LEVELS.entries()) {
    const xa = sx * xf, xw = sx * x1, lo = Math.min(xa, xw), hi = Math.max(xa, xw);
    // floor (carpet on a slab) and ceiling
    b.slab(lo, zB, hi, zA, L.y, 0.35, { mat: 'stucco' });
    b.rect(lo, zB, hi, zA, L.y, 'carpet');
    b.box(lo, L.ceil, zB, hi, L.ceil + 0.3, zA, 'stucco', { collide: false, bevel: 0 });
    // partitions (damask on both faces) from the parapet line to the wall
    for (const z of BOX_Z) {
      const za = z === BOX_Z[3] ? zB : z - 0.06, zb = z === BOX_Z[3] ? z + 0.06 : z + 0.06;
      b.box(lo, L.y, za, hi, L.ceil, zb, 'damask', { bevel: 0.01 });
    }
    // the back wall of each box, damask; a gilt column at each partition front
    const F = wallFace(b, 'z', xw, -sx);
    F.quad(zB, L.y, zA, L.ceil, 0.006, 'damask', { proxy: true });
    // parapet and its velvet top
    const pa = xa - sx * 0.2;
    b.box(Math.min(pa, xa), L.y - 0.35, zB, Math.max(pa, xa), L.y + 0.8, zA, 'stucco', { bevel: 0.01 });
    b.box(Math.min(pa, xa) - 0.03, L.y + 0.8, zB, Math.max(pa, xa) + 0.03, L.y + 0.9, zA, 'velvetDeep', { collide: false, bevel: 0.03, shadow: false });
    const PF = wallFace(b, 'z', pa, -sx);
    PF.moulding(PROFILES.crown, zB, zA, L.y + 0.58, 'goldWorn', { caps: true });
    PF.moulding(scaled(PROFILES.archivolt, 0.5), zB, zA, L.y - 0.33, 'goldWorn', { caps: true });
    const rails = [];
    for (let i = 0; i < 3; i++) {
      const zc = (BOX_Z[i] + BOX_Z[i + 1]) / 2;
      b.inst(cg, 'goldWorn', rotY(sx < 0 ? Math.PI / 2 : -Math.PI / 2, pa - sx * 0.01, L.y + 0.22, zc), { shadow: false });
      // pelmet across the top of the opening, with a gold fringe
      b.box(Math.min(xa, xa - sx * 0.25), L.ceil - 0.55, BOX_Z[i + 1] + 0.06, Math.max(xa, xa - sx * 0.25), L.ceil, BOX_Z[i] - 0.06, 'velvetDeep', { collide: false, bevel: 0.04 });
      b.box(Math.min(xa, xa - sx * 0.27), L.ceil - 0.62, BOX_Z[i + 1] + 0.06, Math.max(xa, xa - sx * 0.27), L.ceil - 0.55, BOX_Z[i] - 0.06, 'goldWorn', { collide: false, bevel: 0.01, shadow: false });
      // curtains: a pair, tied back at both sides of the opening (hung below, with the others)
      rails.push({ za: BOX_Z[i] - 0.12, zb: BOX_Z[i + 1] + 0.12, torn: sx > 0 && li === 1 && i === 1 });
    }
    curtains(b, xa + sx * 0.08, L.y, L.ceil - 0.08, rails, sx, { seed: 1 + li * 3 + (sx > 0 ? 7 : 0), id: `boxCurtains${sx < 0 ? 'W' : 'E'}${li}` });
    for (const z of BOX_Z) b.cyl(xa - sx * 0.1, L.y + 0.9, z, 0.09, L.ceil - L.y - 1.45, 'goldWorn', { seg: 12, collide: false });
  }
}

// The velvet curtains of a row of three boxes: on rails at x (za to zb each), just inside the
// boxes behind their pelmets, from y1 down to the box floor y0, drawn to the sides and tied back.
// Real cloth (b.cloth, docs/motion.md), the whole row as one cloth (one draw call): it stirs in
// the hall's air and parts round you when you walk through an opening. torn: in that opening the
// half toward zb has torn away and hangs as a short ragged strip; the other half is still tied.
function curtains(b, x, y0, y1, rails, sx, { seed = 1, id } = {}) {
  const velvet = { material: 'velvetDeep', density: 0.9, front: [-sx, 0], floor: y0, shadow: false };
  const drop = y1 - y0 - 0.03, P = (z) => [x, y1, z];
  b.cloth({ id, kind: 'curtain', rails: rails.map((r) => (r.torn ? [P(r.za), P((r.za + r.zb) / 2), 1] : [P(r.za), P(r.zb)])), gather: 'a',
    size: [0, drop], open: 0.5, tie: { height: 0.36 }, seed, ...velvet });
  for (const r of rails.filter((r) => r.torn)) {
    b.cloth({ id: id + 'Torn', kind: 'drape', pin: [P((r.za + r.zb) / 2), P(r.zb)], size: [Math.abs(r.zb - r.za) / 2, drop * 0.42], torn: 0.9, seed: seed + 11, ...velvet, density: 0.7 });
  }
}

// ---------------------------------------------------------------- boarded windows
// The six arched windows high in the side walls were boarded up from inside when the hall closed.
// Boards have rotted, slipped or fallen since: the low sun now comes in as thin blades of light
// through the gaps, not as three broad beams (which, in 25 m of dusty air, read as a white fog).
// [z of the window, boards from the sill up: 0 = gone, 1 = in place, 2 = hanging by one nail]
const BOARDS = [[-91.5, [1, 1, 0, 1, 1, 1, 1]], [-97.5, [1, 2, 1, 1, 0, 1, 1]], [-103.5, [1, 1, 1, 0, 1, 1, 2]]];
function boardedWindows(b, rnd) {
  const sill = 13.0, bh = 0.2, gap = 0.06, w = 2.2;
  for (const sx of [-1, 1]) {
    const x = sx * (H.rect[2] - 0.04);
    for (const [zc, rows] of BOARDS) {
      // two battens up the sides of the opening, nailed into the reveal
      for (const dz of [-1, 1]) b.box(x - 0.025, sill - 0.1, zc + dz * (w / 2 + 0.02) - 0.05, x + 0.025, sill + 1.95, zc + dz * (w / 2 + 0.02) + 0.05, 'planksDark', { collide: false, bevel: 0.005 });
      rows.forEach((k, i) => {
        if (!k) return;
        const y = sill + i * (bh + gap) + bh / 2, len = w + 0.3 - (i > 4 ? (i - 4) * 0.5 : 0), dz = (rnd() - 0.5) * 0.12;
        const tilt = k === 2 ? sx * (0.5 + rnd() * 0.4) : (rnd() - 0.5) * 0.04;
        // a board on edge across the opening: obox is turned about y only, so lay it in the
        // window's plane first and tilt it there
        const g = new THREE.BoxGeometry(0.03, bh, len).rotateX(tilt).translate(x - sx * 0.02, y - (k === 2 ? 0.25 : 0), zc + dz + (k === 2 ? sx * 0.3 : 0));
        b.add(g, 'planksDark', { collide: false, proxy: false });
      });
    }
  }
}

// ---------------------------------------------------------------- ceiling
// The walls stop at 15.2; a coved cornice curves in to the flat ceiling at 17. Coffers fill the
// flat round a rectangular surround that holds the oval laylight (10 x 7 m of glass in an iron
// frame, several panes gone, ivy coming through). Above it a light well rises to a glazed lantern.
function ceiling(b, rnd) {
  const [x0, z0, x1, z1] = H.rect, cy = H.cove, Y = H.ceiling, r = Y - cy;
  // the cove: a quarter round from the wall face up and in, all the way round
  const cove = [];
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; cove.push([r - r * Math.cos(a), r * Math.sin(a)]); }
  const ring = [[x0, cy, z1], [x1, cy, z1], [x1, cy, z0], [x0, cy, z0]].map((p) => new THREE.Vector3(...p));
  b.sweep(cove, ring, 'stucco', { up: UP, closed: true, proxy: true });
  b.sweep(PROFILES.cornice, ring.map((v) => v.clone().setY(cy - 0.37)), 'goldWorn', { up: UP, closed: true });
  b.sweep(scaled(PROFILES.string, 1.4), ring.map((v) => v.clone().setY(cy + 0.6)), 'goldWorn', { up: UP, closed: true, shadow: false });
  // the ceiling slab above everything (it keeps the sun out), with the light well open
  const S = { x0: -6.8, x1: 6.8, z0: -103.8, z1: -94.2 }, L = H.laylight;
  b.floor(x0 - 0.5, z0, x1 + 0.5, z1, Y + 0.5, 'stucco', { t: 0.5, hole: [-5.4, L.cz - 3.9, 5.4, L.cz + 3.9] });
  // coffers in four fields round the surround
  const fx0 = x0 + r, fx1 = x1 - r, fz0 = z0 + r, fz1 = z1 - r;
  const opt = { y: Y, beam: 0.26, depth: 0.3, frameMat: 'stucco', panelMat: 'coffer', bossMat: 'goldWorn' };
  coffers(b, { ...opt, x0: fx0, x1: fx1, z0: fz0, z1: S.z0, nx: 8, nz: 3 });
  coffers(b, { ...opt, x0: fx0, x1: fx1, z0: S.z1, z1: fz1, nx: 8, nz: 2 });
  coffers(b, { ...opt, x0: fx0, x1: S.x0, z0: S.z0, z1: S.z1, nx: 1, nz: 4 });
  coffers(b, { ...opt, x0: S.x1, x1: fx1, z0: S.z0, z1: S.z1, nx: 1, nz: 4 });
  // the flat round the coffers' fields (between them and the cove)
  const flat = new Tris();
  const rectRing = (a, c) => { flat.quad([a[0], Y, a[1]], [c[0], Y, a[1]], [c[0], Y, c[1]], [a[0], Y, c[1]], [0, -1, 0]); };
  rectRing([x0 + r - 0.01, z0 + r - 0.01], [x1 - r + 0.01, fz0]); rectRing([x0 + r - 0.01, fz1], [x1 - r + 0.01, z1 - r + 0.01]);
  flat.add(b, 'stucco', { shadow: false });
  // the surround: a flat panel with the oval cut out, gilt mouldings round both
  const sh = new THREE.Shape([[S.x0, S.z0], [S.x1, S.z0], [S.x1, S.z1], [S.x0, S.z1]].map(([x, z]) => new THREE.Vector2(x, z)));
  const hole = new THREE.Path(); hole.absellipse(L.cx, L.cz, L.rx, L.rz, 0, Math.PI * 2, false, 0); sh.holes.push(hole);
  const sg = new THREE.ShapeGeometry(sh, 32).rotateX(Math.PI / 2).translate(0, Y - 0.04, 0);
  b.add(sg, 'stucco', { collide: false });
  const oval = []; for (let i = 0; i < 72; i++) { const a = -(i / 72) * Math.PI * 2; oval.push(new THREE.Vector3(L.cx + Math.cos(a) * L.rx, Y - 0.04, L.cz + Math.sin(a) * L.rz)); }
  const DOWN = new THREE.Vector3(0, -1, 0);
  b.sweep(scaled(PROFILES.archivolt, 1.3), oval, 'goldWorn', { up: DOWN, closed: true });
  b.sweep(scaled(PROFILES.archivolt, 1.0), [[S.x0, S.z0], [S.x0, S.z1], [S.x1, S.z1], [S.x1, S.z0]].map(([x, z]) => new THREE.Vector3(x, Y - 0.04, z)), 'goldWorn', { up: DOWN, closed: true, flip: true });
  const ros = b.cached('ceilRosette', () => bigRosette(0.2));
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; b.inst(ros, 'goldWorn', new THREE.Matrix4().makeTranslation(L.cx + Math.cos(a) * (L.rx + 0.62), Y - 0.04, L.cz + Math.sin(a) * (L.rz + 0.62)), { shadow: false }); }
  for (const [x, z] of [[S.x0 + 0.55, S.z0 + 0.55], [S.x1 - 0.55, S.z0 + 0.55], [S.x0 + 0.55, S.z1 - 0.55], [S.x1 - 0.55, S.z1 - 0.55]]) b.inst(b.cached('ceilRosetteBig', () => bigRosette(0.42)), 'goldWorn', new THREE.Matrix4().makeTranslation(x, Y - 0.04, z), { shadow: false });
  laylight(b, rnd);
}

// The laylight: iron ribs from the middle out, two iron rings, glass panes between. Some panes are
// broken (gone, or a shard left in the corner). Ivy has come down through the holes from the well.
function laylight(b, rnd) {
  const L = H.laylight, Y = H.ceiling + 0.05, nr = 20, rings = [0.38, 0.72, 1.0];
  const glass = new Tris(), iron = new Tris();
  const P = (a, k) => [L.cx + Math.cos(a) * L.rx * k, Y, L.cz + Math.sin(a) * L.rz * k];
  const broken = new Set();
  for (let i = 0; i < 9; i++) broken.add(Math.floor(rnd() * nr * 3));
  for (let i = 0; i < nr; i++) {
    const a0 = (i / nr) * Math.PI * 2, a1 = ((i + 1) / nr) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      if (broken.has(k * nr + i)) {
        // a shard left in the corner of a broken pane
        if (rnd() < 0.5) { const r0 = k ? rings[k - 1] : 0.02; glass.tri(P(a0, r0 + 0.01), P(a0, rings[k]), P(a0 + (a1 - a0) * 0.4, rings[k] * 0.95), [0, -1, 0]); }
        continue;
      }
      const r0 = k ? rings[k - 1] : 0;
      if (k === 0) glass.tri(P(a0, 0), P(a1, rings[0]), P(a0, rings[0]), [0, -1, 0]);
      else glass.quad(P(a0, r0), P(a1, r0), P(a1, rings[k]), P(a0, rings[k]), [0, -1, 0]);
    }
    // the rib under this edge
    const e = P(a0, 1.0), c = [L.cx, Y, L.cz], ux = e[0] - c[0], uz = e[2] - c[2], ul = Math.hypot(ux, uz), px = (-uz / ul) * 0.03, pz = (ux / ul) * 0.03;
    iron.quad([c[0] - px, Y - 0.12, c[2] - pz], [e[0] - px, Y - 0.12, e[2] - pz], [e[0] + px, Y - 0.12, e[2] + pz], [c[0] + px, Y - 0.12, c[2] + pz], [0, -1, 0]);
    iron.quad([c[0] - px, Y - 0.12, c[2] - pz], [e[0] - px, Y - 0.12, e[2] - pz], [e[0] - px, Y, e[2] - pz], [c[0] - px, Y, c[2] - pz]);
    iron.quad([c[0] + px, Y - 0.12, c[2] + pz], [e[0] + px, Y - 0.12, e[2] + pz], [e[0] + px, Y, e[2] + pz], [c[0] + px, Y, c[2] + pz]);
  }
  glass.add(b, 'glassLaylight', { proxy: false, shadow: true });
  iron.add(b, 'ironRusty', { proxy: false, shadow: false });
  for (const k of rings.slice(0, 2)) {
    const ringPts = []; for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; ringPts.push(new THREE.Vector3(L.cx + Math.cos(a) * L.rx * k, Y - 0.06, L.cz + Math.sin(a) * L.rz * k)); }
    b.sweep([[-0.035, -0.06], [0.035, -0.06], [0.035, 0.06], [-0.035, 0.06], [-0.035, -0.06]], ringPts, 'ironRusty', { up: UP, caps: false, shadow: false });
  }
  // a boss in the middle, where the chandelier's chain is fixed
  b.shape(lathe([[0, 0], [0.32, -0.02], [0.3, -0.12], [0.18, -0.22], [0.06, -0.3], [0, -0.34]].reverse(), 20), 'goldWorn', { pos: [L.cx, Y - 0.05, L.cz], proxy: false });
  // the light well above: plain walls up to a glazed lantern roof
  const wx = 5.4, wz0 = L.cz - 3.9, wz1 = L.cz + 3.9, top = H.ceiling + 2.6;
  b.box(-wx - 0.3, H.ceiling + 0.5, wz0 - 0.3, wx + 0.3, top, wz0, 'plasterDamaged', { collide: false, bevel: 0 });
  b.box(-wx - 0.3, H.ceiling + 0.5, wz1, wx + 0.3, top, wz1 + 0.3, 'plasterDamaged', { collide: false, bevel: 0 });
  b.box(-wx - 0.3, H.ceiling + 0.5, wz0, -wx, top, wz1, 'plasterDamaged', { collide: false, bevel: 0 });
  b.box(wx, H.ceiling + 0.5, wz0, wx + 0.3, top, wz1, 'plasterDamaged', { collide: false, bevel: 0 });
  // the lantern: a ridge of glass on iron glazing bars (a few panes out here too: the rain comes in)
  const lant = new Tris(), bars = new Tris();
  for (let i = 0; i < 8; i++) {
    const za = wz0 + ((wz1 - wz0) * i) / 8, zb = wz0 + ((wz1 - wz0) * (i + 1)) / 8;
    for (const sx of [-1, 1]) {
      if (!(i === 3 && sx < 0) && !(i === 6 && sx > 0)) lant.quad([sx * wx, top, za], [0, top + 1.6, za], [0, top + 1.6, zb], [sx * wx, top, zb]);
      bars.quad([sx * wx, top - 0.02, za - 0.03], [0, top + 1.58, za - 0.03], [0, top + 1.58, za + 0.03], [sx * wx, top - 0.02, za + 0.03]);
    }
  }
  lant.add(b, 'glass', { proxy: false, shadow: false }); bars.add(b, 'ironRusty', { proxy: false, shadow: false });
  // ivy: long trails hanging through the broken panes, and a mat of it over the surround's edge
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2, k = 0.5 + rnd() * 0.5;
    const x = L.cx + Math.cos(a) * L.rx * k, z = L.cz + Math.sin(a) * L.rz * k, len = 1.2 + rnd() * 2.6;
    b.decal([x, Y - len / 2, z], [Math.cos(a + 1.6), 0, Math.sin(a + 1.6)], 0.9 + rnd() * 0.6, len, [rnd() < 0.5 ? 0 : 1, 0], { mat: 'ivy', grid: [0.5, 0.5], up: [0, 1, 0] });
  }
}

// ---------------------------------------------------------------- the proscenium
// The wall between house and stage (z -114..-113), 13 x 10 m opening with a flat arch. On the
// house side: a gilt archivolt round the opening, giant pilasters, an entablature, and in the
// middle over the arch the town's crest. Velvet house curtains are tied back inside the arch.
function proscenium(b) {
  const p = H.prosc, zf = p.z, zc = p.z - p.t / 2, w = p.w / 2, ys = H.stage.y;
  b.wallX({ z: zc, x0: -15, x1: 15, y0: ys, y1: 24.5, t: p.t, mat: 'plasterPainted', openings: [{ c: 0, w: p.w, h: p.spring - ys, arch: true, rise: p.h + ys - p.spring }] });
  // below the stage: the wall stops short of the stage level under the arch, where the boards run
  // on to the lip (kursaal.hall.stage.js)
  b.box(-15, H.pit.floor - 0.4, zf - p.t, -w, ys, zf, 'plasterDamaged', { bevel: 0 });
  b.box(w, H.pit.floor - 0.4, zf - p.t, 15, ys, zf, 'plasterDamaged', { bevel: 0 });
  b.box(-w, H.pit.floor - 0.4, zf - p.t, w, ys - 0.12, zf, 'plasterDamaged', { bevel: 0 });
  // the gilt frame round the opening (on the house face)
  const path = [new THREE.Vector3(-w, ys, zf), ...archPoints(0, p.spring, w, p.h + ys - p.spring, 28).map(([x, y]) => new THREE.Vector3(x, y, zf)), new THREE.Vector3(w, ys, zf)];
  path.splice(1, 0, new THREE.Vector3(-w, p.spring, zf)); path.splice(path.length - 1, 0, new THREE.Vector3(w, p.spring, zf));
  b.sweep(scaled(PROFILES.archivolt, 3.0), dedupe(path), 'goldWorn', { up: new THREE.Vector3(0, 0, 1), caps: true });
  // giant pilasters either side, standing in the water on the stalls floor
  const F = wallFace(b, 'x', zf, 1);
  for (const sx of [-1, 1]) F.pilaster(sx * 8.1, H.stalls.y1, 12.4, { w: 1.1, d: 0.18, mat: 'stucco', cap: 'goldWorn', flutes: 5, capH: 0.7, baseH: 0.5 });
  // entablature: a frieze and a deep cornice over the pilasters
  F.box(-9.2, 12.4, 9.2, 13.4, 0, 0.3, 'stucco', { bevel: 0.02 });
  F.moulding(scaled(PROFILES.string, 2.0), -9.2, 9.2, 12.4, 'goldWorn');
  F.moulding(PROFILES.cornice, -9.4, 9.4, 13.4, 'goldWorn', { dentils: { at: 0.08, gap: 0.16 } });
  // above it, up to the cove: cream panels in gilt frames
  for (const [s0, s1] of [[-11.6, -4.0], [-3.4, 3.4], [4.0, 11.6]]) F.frame(PROFILES.string, s0, 14.0, s1, 14.6, 'goldWorn', { d: 0.01, shadow: false });
  // the crest, over the crown of the arch, in front of the frieze
  const cr = crest();
  const cm = new THREE.Matrix4().makeScale(1.05, 1.05, 1.05).setPosition(0, 12.5, zf + 0.34);
  b.add(cr.gilt.clone().applyMatrix4(cm), 'goldWorn', { collide: false, proxy: false, uv: 'box' });
  b.add(cr.stone.clone().applyMatrix4(cm), 'stucco', { collide: false, proxy: false });
  // spandrels: a big rosette and a garland each side of the arch
  const ros = b.cached('ceilRosetteBig', () => bigRosette(0.42)), gg = b.cached('garlandBig|0', () => garland(1.2, 0.35, 0.07, 0));
  for (const sx of [-1, 1]) {
    b.inst(ros, 'goldWorn', new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(sx * 6.9, 11.2, zf + 0.02), { shadow: false });
    b.inst(gg, 'goldWorn', new THREE.Matrix4().makeTranslation(sx * 4.4, 11.9, zf + 0.1), { shadow: false });
  }
  // the house curtains: red velvet, drawn to the sides and tied back, under a deep pelmet with a
  // gold fringe. Real cloth (b.cloth, docs/motion.md): the draught down the fly tower stirs them and
  // they part round you on the stage. They hang just upstage of the iron fire curtain; the plane
  // they may not cross (wall) keeps them off it when it comes down or goes up. Two halves, each
  // gathered to its own side: each is simulated only when you are near that side.
  for (const sx of [-1, 1]) {
    b.cloth({ id: `houseCurtain${sx < 0 ? 'W' : 'E'}`, kind: 'curtain', panels: 1, gather: 'a', material: 'velvetDeep', density: 1.0, bend: 0.3, spacing: [0.34, 0.5],
      pin: [[sx * w, p.spring + 0.2, zf - 0.42], [0, p.spring + 0.2, zf - 0.42]], size: [w, p.spring + 0.2 - ys - 0.03],
      front: [0, -1], wall: true, floor: ys, open: 0.86, tie: { height: 0.4, radius: 0.16 }, seed: sx < 0 ? 1912 : 1979, shadow: false });
  }
  b.box(-w - 0.1, p.spring - 0.2, zf - 0.7, w + 0.1, p.spring + 1.3, zf - 0.45, 'velvetDeep', { collide: false, bevel: 0.05 });
  b.box(-w - 0.1, p.spring - 0.32, zf - 0.72, w + 0.1, p.spring - 0.2, zf - 0.43, 'goldWorn', { collide: false, bevel: 0.01, shadow: false });
  // swags along the pelmet's lower edge
  const swag = b.cached('swag|0', () => garland(0.9, 0.35, 0.09, 0));
  for (let i = -3; i <= 3; i++) b.inst(swag, 'velvetDeep', new THREE.Matrix4().makeTranslation(i * 1.8, p.spring - 0.25, zf - 0.4), { shadow: false });
}

function dedupe(pts) { return pts.filter((p, i) => i === 0 || p.distanceToSquared(pts[i - 1]) > 1e-6); }

// ---------------------------------------------------------------- the chandelier
// 3 m across, three tiers of brass rings with arms, glass drops, a crown. Built in a builder of its
// own so it can hang from the boss and swing (b.hang, docs/motion.md).
function chandelier(b) {
  const L = H.laylight, top = H.ceiling - 0.4, drop = 5.2, cy = top - drop;
  const c = new ZoneBuilder(b.name, b.mats);
  // the chain from the boss to the crown: brass, in the chandelier's own builder, so it swings
  // with it and adds no draw call of its own
  c.cyl(0, 1.2, 0, 0.025, top - cy - 1.2, 'brassWorn', { seg: 6, collide: false });
  const lat = (pts, seg = 16) => lathe(pts, seg);
  // the body: a turned brass stem with bulbs and a crown of leaves at the top
  c.shape(lat([[0, 1.25], [0.06, 1.25], [0.16, 1.05], [0.1, 0.9], [0.07, 0.6], [0.14, 0.42], [0.1, 0.2], [0.05, 0.0], [0.12, -0.25], [0.18, -0.5], [0.08, -0.75], [0, -0.85]]), 'brassWorn', { pos: [0, 0, 0], proxy: false });
  const tiers = [{ r: 1.5, y: -0.4, n: 16 }, { r: 1.05, y: 0.15, n: 12 }, { r: 0.6, y: 0.7, n: 8 }];
  const globe = [];
  const drops = new THREE.OctahedronGeometry(0.035, 0).scale(1, 2.2, 1);
  for (const t of tiers) {
    c.shape(new THREE.TorusGeometry(t.r, 0.035, 6, 48).rotateX(Math.PI / 2), 'brassWorn', { pos: [0, t.y, 0], proxy: false, uv: 'box' });
    for (let i = 0; i < t.n; i++) {
      const a = (i / t.n) * Math.PI * 2, x = Math.cos(a) * t.r, z = Math.sin(a) * t.r;
      // an S-shaped arm from the stem to the ring, a cup and a candle bulb on the ring
      c.shape(new THREE.CylinderGeometry(0.012, 0.012, t.r, 5).rotateZ(Math.PI / 2).translate(t.r / 2, 0, 0).rotateY(-a), 'brassWorn', { pos: [0, t.y - 0.05, 0], proxy: false, shadow: false });
      c.shape(new THREE.CylinderGeometry(0.05, 0.03, 0.06, 8), 'brassWorn', { pos: [x, t.y + 0.06, z], proxy: false, shadow: false });
      globe.push(new THREE.SphereGeometry(0.06, 8, 6).scale(1, 1.4, 1).translate(x, t.y + 0.16, z));
      // strings of glass drops hanging from the ring
      for (let j = 0; j < 3; j++) c.shape(drops.clone(), 'glass', { pos: [Math.cos(a + 0.12) * t.r, t.y - 0.1 - j * 0.1, Math.sin(a + 0.12) * t.r], proxy: false, shadow: false });
    }
  }
  // festoons of drops between the tiers
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    for (let j = 0; j < 5; j++) { const t = j / 4, r = 1.5 - t * 0.9; c.shape(drops.clone(), 'glass', { pos: [Math.cos(a) * r, -0.3 + t * 1.0 - Math.sin(t * Math.PI) * 0.15, Math.sin(a) * r], proxy: false, shadow: false }); }
  }
  const zc = c.build();
  const pivot = new THREE.Group(); pivot.name = 'kursaal:chandelier';
  pivot.position.set(L.cx, cy + 1.2, L.cz);
  zc.full.position.set(0, -1.2, 0);
  pivot.add(zc.full);
  // the bulbs: one mesh (one draw), registered as the chandelier's lamp: unlit at the start
  const bulbs = new THREE.Mesh(mergeGeos(globe), b.mats.lampOff);
  bulbs.position.set(0, -1.2, 0);
  pivot.add(bulbs);
  b.extras.push(pivot);
  bulbs.name = 'lamp:chandelier';      // (every lamp's glass is named after its id, as the kit names them)
  const lamp = { pos: new THREE.Vector3(L.cx, cy, L.cz), mesh: bulbs, color: new THREE.Color(0xffd29a), power: 120, range: 30, group: 'chandelier', id: 'chandelier', on: false, level: 0 };
  b.lamps.push(lamp);
  // It hangs free from the boss: the air of the hall keeps it barely moving, a ball thrown into
  // its tiers sets it swinging slowly (it is three metres across and weighs a few hundred kilos),
  // and its light swings with it (docs/motion.md).
  b.hang({ id: 'chandelier', kind: 'chandelier', mass: 300, anchor: [L.cx, top, L.cz], length: drop, mesh: pivot, lamps: [lamp], hit: [[L.cx, cy, L.cz, 1.5]] });
  b.parts.chandelier = { object: pivot };
}

function mergeGeos(list) {
  let n = 0; const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of parts) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.computeBoundingSphere();
  return out;
}

// ---------------------------------------------------------------- wear
// The water line: a dark band of damp just above the water on every wall, moss in the corners,
// streaks running down from the cornices and the circle fronts.
function wear(b, rnd) {
  const [x0, z0, x1, z1] = H.rect, wl = H.water;
  for (const sx of [-1, 1]) for (let z = z1 - 1.5; z > z0 + 0.5; z -= 2.4) {
    b.decal([sx * (x1 - 0.035), wl + 0.45, z], [-sx, 0, 0], 2.6, 1.0, [1, 1], { up: [0, 1, 0] });
    if (rnd() < 0.3) b.decal([sx * (x1 - 0.036), wl + 0.12, z + 0.6], [-sx, 0, 0], 1.2, 0.35, [2, 0], { up: [0, 1, 0] });
  }
  for (let x = x0 + 1.5; x < x1; x += 2.4) b.decal([x, wl + 0.45, z1 - 0.005], [0, 0, -1], 2.6, 1.0, [1, 1], { up: [0, 1, 0] });
  for (let x = -11.5; x <= 11.5; x += 2.3) if (Math.abs(x) > 6.8 || rnd() < 0.3) b.decal([x, wl + 0.4, H.prosc.z + 0.005], [0, 0, 1], 2.4, 0.9, [1, 1], { up: [0, 1, 0] });
  // streaks from the cove down the side walls
  for (let i = 0; i < 10; i++) { const sx = rnd() < 0.5 ? -1 : 1, z = z1 - 2 - rnd() * 22; b.decal([sx * (x1 - 0.03), 13.5, z], [-sx, 0, 0], 0.8, 3.0, [0, 1], { up: [0, 1, 0] }); }
}
