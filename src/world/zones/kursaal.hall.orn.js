// kursaal.hall.orn.js: the hall's own ornament and fixed furniture, as shapes (BufferGeometry)
// made once and placed many times (instanced by the builder).
//
// Style: the Kursaal is Belle Epoque, our own take on it: gilded plaster shields (cartouches) held
// by scrolls, garlands of laurel hung between them, and the town's crest, a spring rising from a
// rock between the arms of a lyre. All in plaster, gilded and rubbed; nothing copied.
// Every shape is built standing at the origin, facing +z (toward the viewer), unless said otherwise.
import * as THREE from 'three';
import { lathe, leaf, bentBar, curve2d, boxUV, merge, placed, sweep } from '../kit/geom.js';
import { boxArrays } from '../kit/builder.js';

const ext = (shape, depth, bevel = 0.01, curve = 8) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: curve });
const ellipseShape = (rx, ry, n = 24) => { const s = new THREE.Shape(); s.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false); return s; };
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
const plainBox = (x0, y0, z0, x1, y1, z1, bev = 0) => {
  const a = boxArrays(x0, y0, z0, x1, y1, z1, bev), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(a.nor, 3));
  return boxUV(g);
};

// A cartouche: an oval shield with a raised rim, held in a frame of scrolls that curl out at the
// sides, a shell-like crown of leaves on top and a drop below. w x h overall.
// (detail 0: plainer, with fewer sides to the rim, scrolls and leaves; there are some fifty)
export function cartouche(w = 0.62, h = 0.78, detail = 1) {
  const parts = [], f = (full, plain) => (detail ? full : plain);
  const shield = ext(ellipseShape(w * 0.3, h * 0.34, f(16, 10)), 0.03, 0, 6);
  parts.push(placed(nonIdx(shield), { pos: [0, 0, 0.02] }));
  // the rim: a fat ring round the shield
  parts.push(placed(nonIdx(new THREE.TorusGeometry(1, 0.035, f(4, 3), f(20, 12))), { pos: [0, 0, 0.05], scale: [w * 0.33, h * 0.37, 1] }));
  // scrolls: C-curves at each side ending in curls
  for (const sx of [-1, 1]) {
    const pts = curve2d([[sx * w * 0.3, h * 0.38], [sx * w * 0.46, h * 0.2], [sx * w * 0.42, -h * 0.05], [sx * w * 0.5, -h * 0.25], [sx * w * 0.42, -h * 0.36], [sx * w * 0.36, -h * 0.29]], f(9, 6));
    parts.push(placed(bentBar(pts, 0.05, 0.05), { pos: [0, 0, 0.03] }));
    const curl = [], nc = f(5, 3); for (let i = 0; i <= nc; i++) { const a = (i / nc) * Math.PI * 1.6; curl.push([sx * (w * 0.4 + Math.cos(a) * 0.04), h * 0.36 + Math.sin(a) * 0.04]); }
    parts.push(placed(bentBar(curl, 0.035, 0.035), { pos: [0, 0, 0.03] }));
  }
  // crown: a fan of leaves above the shield, and a bud on top
  const lf = leaf(h * 0.26, 0.1, { curl: 0.5, lean: 0.1, rows: f(3, 2) });
  for (let i = -1; i <= 1; i++) parts.push(placed(lf, { pos: [i * 0.06, h * 0.34, 0.03], rot: [0.15, 0, -i * 0.55] }));
  parts.push(placed(nonIdx(new THREE.SphereGeometry(0.04, 6, 4)), { pos: [0, h * 0.58, 0.05] }));
  // drop: a small pendant of leaves below
  const ld = leaf(h * 0.22, 0.08, { curl: 0.4, lean: 0.1, rows: f(3, 2) });
  for (const sx of [-1, 1]) parts.push(placed(ld, { pos: [sx * 0.02, -h * 0.34, 0.03], rot: [0, 0, Math.PI + sx * 0.35] }));
  return merge(parts.map(nonIdx));
}

// A laurel garland hung between two points (x = -half .. +half, sagging `sag` below y = 0):
// a rope of leaves (a bumpy tube) with a rosette at each end. Built along z = 0.
// (detail 0: half as many rings and four sides instead of six)
export function garland(half = 1.0, sag = 0.28, r = 0.05, detail = 1) {
  const pts = [], T = detail ? 24 : 12, R = detail ? 6 : 4;
  for (let i = 0; i <= 16; i++) { const t = i / 16, x = -half + 2 * half * t; pts.push(new THREE.Vector3(x, -sag * Math.sin(Math.PI * t), 0)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.TubeGeometry(curve, T, r, R, false);
  // bumps: the leaves, every few centimetres along the rope
  const pos = tube.attributes.position, nor = tube.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const seg = Math.floor(i / (R + 1)), k = 1 + 0.35 * Math.sin(seg * 2.1 * 24 / T) * Math.cos((i % (R + 1)) * 1.7 * 6 / R);
    const c = curve.getPointAt(Math.min(1, seg / T));
    pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * k, c.y + (pos.getY(i) - c.y) * k, c.z + (pos.getZ(i) - c.z) * k);
  }
  tube.computeVertexNormals();
  const ros = lathe([[0, 0.03], [0.05, 0.025], [0.075, 0.01], [0.06, -0.005], [0, -0.01]].reverse(), detail ? 10 : 6, { rMod: (th) => 1 + 0.2 * Math.cos(th * 5) });
  const parts = [nonIdx(tube)];
  for (const sx of [-1, 1]) parts.push(placed(ros, { pos: [sx * half, 0, 0.02], rot: [Math.PI / 2, 0, 0] }));
  return merge(parts);
}

// The town's crest: a spring rising from a rock between the two arms of a lyre, strings drawn
// across, in an oval frame with a ribbon below. About 2.6 m tall. Returns { gilt, stone }:
// the frame, lyre and water in gold; the field behind them in plaster.
export function crest() {
  const gilt = [], stone = [];
  // the field: a slightly domed oval
  stone.push(placed(nonIdx(ext(ellipseShape(0.95, 1.2), 0.05, 0.03, 12)), { pos: [0, 0, 0] }));
  // frame: two rings and a band of beads
  gilt.push(placed(nonIdx(new THREE.TorusGeometry(1, 0.06, 6, 40)), { pos: [0, 0, 0.08], scale: [1.02, 1.27, 1] }));
  gilt.push(placed(nonIdx(new THREE.TorusGeometry(1, 0.035, 5, 40)), { pos: [0, 0, 0.1], scale: [0.88, 1.12, 1] }));
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; gilt.push(placed(nonIdx(new THREE.SphereGeometry(0.03, 6, 4)), { pos: [Math.cos(a) * 1.12, Math.sin(a) * 1.42, 0.06] })); }
  // the lyre: two arms rising from a bowl, curling outward at the top, a crossbar
  for (const sx of [-1, 1]) {
    const arm = curve2d([[sx * 0.16, -0.62], [sx * 0.42, -0.45], [sx * 0.5, -0.1], [sx * 0.36, 0.25], [sx * 0.42, 0.55], [sx * 0.6, 0.66], [sx * 0.66, 0.52], [sx * 0.56, 0.48]], 18);
    gilt.push(placed(bentBar(arm, 0.07, 0.06), { pos: [0, 0, 0.12] }));
  }
  gilt.push(placed(bentBar(curve2d([[-0.2, -0.64], [0, -0.72], [0.2, -0.64]], 8), 0.08, 0.06), { pos: [0, 0, 0.12] }));
  gilt.push(plainBox(-0.42, 0.5, 0.09, 0.42, 0.56, 0.15));
  for (let i = -2; i <= 2; i++) gilt.push(plainBox(i * 0.075 - 0.008, -0.6, 0.1, i * 0.075 + 0.008, 0.5, 0.115));   // strings
  // the spring: a rock at the foot and a jet rising and falling back in two curves
  stone.push(placed(nonIdx(new THREE.DodecahedronGeometry(0.2, 0)), { pos: [0, -0.86, 0.12], scale: [1.3, 0.7, 0.6] }));
  gilt.push(placed(bentBar(curve2d([[0, -0.75], [0.02, -0.3], [0, 0.2], [0.02, 0.42]], 10), 0.06, 0.05), { pos: [0, 0, 0.2] }));
  for (const sx of [-1, 1]) gilt.push(placed(bentBar(curve2d([[0, 0.38], [sx * 0.14, 0.46], [sx * 0.26, 0.3], [sx * 0.3, -0.05], [sx * 0.24, -0.35]], 12), 0.04, 0.04), { pos: [0, 0, 0.2] }));
  for (let i = 0; i < 7; i++) { const a = -0.6 + i * 0.2; gilt.push(placed(nonIdx(new THREE.SphereGeometry(0.025, 6, 4)), { pos: [Math.sin(a) * 0.3, -0.42 + Math.cos(a) * 0.05, 0.2] })); }
  // a ribbon below, with its ends flying
  gilt.push(placed(bentBar(curve2d([[-0.9, -1.25], [-0.5, -1.42], [0, -1.34], [0.5, -1.42], [0.9, -1.25]], 16), 0.16, 0.03), { pos: [0, 0, 0.1] }));
  for (const sx of [-1, 1]) gilt.push(placed(bentBar(curve2d([[sx * 0.9, -1.25], [sx * 1.1, -1.35], [sx * 1.18, -1.55]], 6), 0.14, 0.03), { pos: [0, 0, 0.08] }));
  // leaves sprouting from the frame's top: a crown
  const lf = leaf(0.45, 0.16, { curl: 0.7, lean: 0.2, rows: 4 });
  for (let i = -3; i <= 3; i++) gilt.push(placed(lf, { pos: [i * 0.08, 1.38, 0.08], rot: [0.1, 0, -i * 0.3] }));
  return { gilt: merge(gilt.map(nonIdx)), stone: merge(stone.map(nonIdx)) };
}

// A theatre seat, facing -z, standing on y = 0, 0.54 m from one standard to the next. Parts:
//   standard: the cast-iron side (foot, leg curving up, armrest), at x = -0.27 (the right-hand
//             one is the next seat's left one; a row adds one more at its end)
//   seat:     the velvet cushion        back: the velvet back, leaning a little
//   frame:    the timber shell of the back (behind the velvet)
export function seatParts(detail = 1) {
  const s = new THREE.Shape();
  // side view of the standard in (z, y): foot plate, a leg curving up to the armrest
  s.moveTo(-0.24, 0); s.lineTo(0.3, 0); s.lineTo(0.3, 0.03); s.lineTo(0.2, 0.05);
  s.quadraticCurveTo(0.12, 0.25, 0.2, 0.62); s.lineTo(0.22, 0.66); s.lineTo(-0.2, 0.66); s.quadraticCurveTo(-0.26, 0.64, -0.22, 0.6);
  s.lineTo(-0.1, 0.6); s.quadraticCurveTo(0.0, 0.3, -0.18, 0.04); s.lineTo(-0.24, 0.03); s.closePath();
  // (plainer: the curves of the leg in one straight piece each, and no rounded edge on the back;
  // there are some 1300 seats)
  const std = nonIdx(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false, curveSegments: detail ? 2 : 1 }));
  // drawn in (z, y) with the extrusion along x: turn it so the drawing's x becomes z
  std.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0))).translate(-0.27 + 0.02, 0, 0);
  boxUV(std);
  const seat = plainBox(-0.245, 0.38, -0.2, 0.245, 0.47, 0.2);
  // the back: a slab leaning back 12 degrees, its foot just behind the seat
  const back = plainBox(-0.235, 0, -0.035, 0.235, 0.5, 0.035, detail ? 0.02 : 0);
  const lean = new THREE.Matrix4().makeRotationX(-0.21).setPosition(0, 0.46, 0.24);
  back.applyMatrix4(lean);
  const frame = plainBox(-0.25, 0, 0.035, 0.25, 0.53, 0.06).applyMatrix4(lean);
  return { standard: std, seat, back, frame };
}

// A gilded rosette for spandrels and ceilings, facing -y (hung under a ceiling).
export const bigRosette = (r = 0.35) => lathe([[0, 0], [r * 0.95, -0.02], [r, -0.05], [r * 0.75, -0.08], [r * 0.45, -0.1], [r * 0.25, -0.15], [0, -0.17]].reverse(), 20,
  { rMod: (th, j) => 1 + 0.12 * Math.cos(th * 8) * (j > 1 && j < 6 ? 1 : 0) });

// A sweep helper for straight runs (in world space): a profile pulled from a to b, its `a`
// direction toward `side` (unit vector), up = `up`.
export function straight(profile, a, b2, up) {
  return sweep(profile, [new THREE.Vector3(...a), new THREE.Vector3(...b2)], { up: new THREE.Vector3(...up), caps: true });
}
