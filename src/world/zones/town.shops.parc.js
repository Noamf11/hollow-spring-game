// Rue du Parc and what stands on it (docs/town.md, "Rue du Parc"): the street leaving the square
// west through the colonnade's bays 5 and 6, the park railing on its north side with the overgrown
// park 2 m below, the chained park gates at its west end, and the Garage du Parc on its south side
// with the old petrol pump on its forecourt, where Odette stands. Also the newspaper kiosk in the
// square (its door is the Attendant's hiding place, see town.shops.play.js).
import * as THREE from 'three';
import { T } from './town.layout.js';
import { lathe } from '../kit/geom.js';
import { TINTS } from './town.shops.mats.js';
import { face, P, fbox, wall, houseWindow, downpipe, gutter, rng, petrolPump, bicycle, kettle, mug, radio, signLetters, cyl, ball, stain, drips, wallFoot, printed } from './town.shops.parts.js';

const Y = T.y.street, YP = T.y.park, FL = Y + 0.012;
const R_ = T.rueDuParc, G = T.garage;
// The street's cross-section, north to south: the 1.2 m sidewalk over the park wall, the cobbled
// roadway 0.12 m lower, then the garage's forecourt (a wider sidewalk: the pump stands on it).
const ZN = R_.z0, ZN1 = R_.z0 + R_.sidewalk, ZS0 = -35.2, ZS = R_.z1;
const ROAD = Y - 0.12;

export function buildParc(b) {
  b.region = 'low';
  street(b);
  park(b);
  gates(b);
  garage(b);
  kiosk(b);
}

// ---------------------------------------------------------------- the street
function street(b) {
  const x0 = R_.x0, x1 = R_.x1;
  // the roadway: cobbles, rising to the square's level in the colonnade's mouth (x -39.6..-38)
  const xr = -39.6;
  b.box(x0 - 8, ROAD - 0.3, ZN1, xr, ROAD, ZS0, 'cobbles', { bevel: 0 });
  const ramp = new THREE.BufferGeometry();
  const q = [[xr, ROAD, ZN1], [x1, Y, ZN1], [x1, Y, ZS0], [xr, ROAD, ZS0]];
  ramp.setAttribute('position', new THREE.Float32BufferAttribute([...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]], 3));
  ramp.computeVertexNormals();
  if (ramp.attributes.normal.array[1] < 0) { ramp.setAttribute('position', new THREE.Float32BufferAttribute([...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]], 3)); ramp.computeVertexNormals(); }
  b.add(ramp, 'cobbles');
  // the sidewalks: concrete slabs with stone curbs
  b.box(x0, Y - 0.3, ZN + 0.3, x1, Y, ZN1 - 0.14, 'tsLead', { tint: [0.9, 0.87, 0.82], bevel: 0 });
  b.box(x0, ROAD - 0.1, ZN1 - 0.14, xr, Y, ZN1, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.02 });
  b.box(-52, Y - 0.3, ZS0 + 0.14, x1, Y, ZS, 'tsLead', { tint: [0.86, 0.84, 0.8], bevel: 0 });   // the forecourt
  b.box(x0, Y - 0.3, ZS0 + 0.14, -52, Y, ZS, 'tsLead', { tint: [0.9, 0.87, 0.82], bevel: 0 });
  b.box(x0, ROAD - 0.1, ZS0, xr, Y, ZS0 + 0.14, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.02 });
  // the curbs dip where the forecourt meets the road (the garage's car entrance)
  // slab joints and the oil stains on the forecourt
  {
    for (const [x, z, s] of [[-45.2, -34.4, 1.2], [-47.0, -33.9, 0.8], [-43.5, -34.9, 0.6]]) stain(b, [x, Y, z], [0, 1, 0], s, s * 0.8, 'blotch', { rot: x, tint: [0.45, 0.42, 0.4] });
    for (let x = x0 + 1; x < x1 - 1; x += 1.25) for (const z of [-37.1, -35.9]) stain(b, [x, ROAD, z], [0, 1, 0], 1.25, 0.5, 'walk', { up: [1, 0, 0], tint: [0.8, 0.75, 0.7] });   // wheel wear
  }
  // the street sign on the colonnade's back corner, enamel blue
  b.box(-38.36, Y + 2.7, -39.4, -38.33, Y + 3.0, -38.6, 'tsGloss', { tint: [0.12, 0.2, 0.45], collide: false, bevel: 0 });
  b.box(-38.37, Y + 2.72, -39.38, -38.36, Y + 2.98, -38.62, 'tsGloss', { tint: [1.1, 1.1, 1.05], collide: false, bevel: 0 });
  signLetters(b, face('z', -38.37, -1), 'RUE DU PARC', -39.0, Y + 2.85, { height: 0.12, d: 0.002, spacing: 0.06 });
  // street furniture: a bollard pair at the garage entrance, a drain, a bench by the railing, a
  // lamp post, and what people dropped
  for (const x of [-47.0, -43.0]) { cyl(b, x, Y, ZS0 + 0.35, 0.09, 0.85, 'tsMetal', { seg: 10, tint: TINTS.bottleGreen }); ball(b, x, Y + 0.87, ZS0 + 0.35, 0.1, 'tsMetal', { seg: 8, tint: TINTS.bottleGreen }); }
  b.box(-53.4, ROAD - 0.02, ZN1 + 0.05, -52.6, ROAD + 0.005, ZN1 + 0.4, 'tsMetal', { tint: [0.3, 0.3, 0.3], collide: false, bevel: 0 });   // drain
  bench(b, -50.5, ZN + 0.65);
  lampPost(b, -55.2, ZN1 - 0.4);
  lampPost(b, -41.2, ZS - 0.4);
  litter(b);
}

function bench(b, x, z) {
  // a slatted park bench, its back to the railing
  for (const dx of [-0.75, 0.75]) {
    b.box(x + dx - 0.04, Y, z - 0.22, x + dx + 0.04, Y + 0.44, z + 0.22, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0.01, collide: false });
    b.box(x + dx - 0.04, Y + 0.44, z - 0.3, x + dx + 0.04, Y + 0.9, z - 0.22, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0.01, collide: false });
  }
  for (let i = 0; i < 4; i++) b.box(x - 0.95, Y + 0.42, z - 0.2 + i * 0.11, x + 0.95, Y + 0.45, z - 0.12 + i * 0.11, 'tsWood', { tint: [0.7, 0.55, 0.4], bevel: 0.005, collide: false });
  for (let i = 0; i < 3; i++) b.box(x - 0.95, Y + 0.55 + i * 0.11, z - 0.3, x + 0.95, Y + 0.63 + i * 0.11, z - 0.27, 'tsWood', { tint: [0.7, 0.55, 0.4], bevel: 0.005, collide: false });
  b.solid(x - 0.95, Y, z - 0.3, x + 0.95, Y + 0.45, z + 0.22);
}
function lampPost(b, x, z) {
  cyl(b, x, Y, z, 0.11, 0.5, 'tsMetal', { seg: 10, tint: TINTS.bottleGreen, rTop: 0.07 });
  cyl(b, x, Y + 0.5, z, 0.055, 3.3, 'tsMetal', { seg: 8, tint: TINTS.bottleGreen, rTop: 0.04, collide: false });
  b.add(lathe([[0, 0.0], [0.12, 0.02], [0.2, 0.3], [0.24, 0.34], [0.05, 0.5], [0, 0.52]], 6).translate(x, Y + 3.8, z), 'tsMetal', { tint: TINTS.bottleGreen, collide: false, proxy: false });
  b.add(new THREE.CylinderGeometry(0.19, 0.1, 0.28, 6).translate(x, Y + 3.95, z), 'glass', { collide: false, proxy: false });
}
// what people dropped on the sidewalks (at least four things every 10 m)
function litter(b) {
  const R = rng(51);
  const things = [[-56.8, -38.5, 'bottle'], [-54.1, -34.1, 'paper'], [-52.6, -38.4, 'glove'], [-50.9, -33.9, 'crate'], [-49.2, -38.6, 'paper'],
    [-47.6, -33.8, 'bottle'], [-44.6, -38.2, 'hat'], [-42.3, -34.0, 'paper'], [-40.6, -38.6, 'bottle'], [-39.6, -33.9, 'program']];
  for (const [x, z, k] of things) {
    const y = Y;
    if (k === 'bottle') b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 8).rotateZ(Math.PI / 2).rotateY(R() * 6).translate(x, y + 0.035, z), 'glass', { collide: false, proxy: false });
    if (k === 'paper' || k === 'program') b.box(x - 0.15, y, z - 0.11, x + 0.15, y + 0.006, z + 0.11, 'tsPaper', { tint: k === 'paper' ? [0.85, 0.82, 0.72] : [0.75, 0.35, 0.3], collide: false, bevel: 0, shadow: false });
    if (k === 'glove') b.box(x - 0.1, y, z - 0.05, x + 0.1, y + 0.025, z + 0.05, 'tsCloth', { tint: [0.35, 0.22, 0.15], collide: false, bevel: 0.01, shadow: false });
    if (k === 'crate') { b.box(x - 0.3, y, z - 0.2, x + 0.3, y + 0.3, z + 0.2, 'tsWood', { tint: TINTS.pine, bevel: 0.01 }); }
    if (k === 'hat') cyl(b, x, y, z, 0.17, 0.02, 'tsCloth', { seg: 12, collide: false, tint: [0.3, 0.28, 0.25] }), cyl(b, x, y + 0.02, z, 0.1, 0.1, 'tsCloth', { seg: 12, collide: false, tint: [0.3, 0.28, 0.25] });
  }
  // plane leaves drifted against the curbs (decal patches) and the railing's foot
  for (let x = R_.x0 + 1; x < R_.x1 - 1; x += 1.3) { stain(b, [x, ROAD, ZN1 + 0.2], [0, 1, 0], 1.3, 0.4, 'edge', { up: [1, 0, 0], tint: [1.0, 0.8, 0.55] }); stain(b, [x + 0.6, Y, ZS0 + 0.35], [0, 1, 0], 1.3, 0.4, 'edge', { up: [-1, 0, 0], tint: [0.95, 0.78, 0.55] }); }
}

// ---------------------------------------------------------------- the park
// 2 m below the street: an overgrown wood behind the retaining wall, seen through the railing.
function park(b) {
  const R = rng(61);
  // the retaining wall under the north sidewalk, and its coping with the railing on top
  b.box(R_.x0, YP, ZN - 0.05, -44, Y - 0.02, ZN + 0.3, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.02 });
  b.box(R_.x0, Y - 0.02, ZN - 0.08, -44, Y + 0.18, ZN + 0.3, 'tsStone', { tint: TINTS.stone, bevel: 0.02 });
  railing(b, R_.x0 + 0.3, -44.0, ZN + 0.1, Y + 0.18, 1.25);
  // the colonnade's back is on a retaining wall too, behind the café
  b.box(-38.4, YP, -50, -37.98, Y - 0.05, T.cafe.z1, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.02 });
  // the park floor: earth, moss and leaves, from the wall to the edge of the zone
  b.box(-74, YP - 0.3, -54, -38.3, YP, ZN, 'moss', { bevel: 0 });
  b.box(-74, Y - 0.3, ZN, R_.x0, Y, ZS, 'moss', { bevel: 0 });          // the avenue beyond the gates
  // trees: plane trunks and their crowns, undergrowth along the wall
  const trees = [[-47.5, -42.0], [-53.0, -45.5], [-60.5, -42.5], [-57.0, -49.5], [-66.0, -46.5], [-44.6, -48.4], [-63.0, -37.0], [-70.0, -35.5], [-67.5, -41.0]];
  for (const [x, z] of trees) {
    const y0 = z > ZN ? Y : YP, h = 7 + R() * 4, r = 0.18 + R() * 0.12;
    cyl(b, x, y0, z, r, h, 'tsWood', { seg: 9, rTop: r * 0.6, tint: [0.62, 0.58, 0.5] });
    leaves(b, x, y0 + h - 0.3, z, 3.2 + R() * 1.0, 2.0, 70, R);
    // two or three limbs out into the crown
    for (let k = 0; k < 3; k++) { const a = R() * 6.28; b.add(new THREE.CylinderGeometry(r * 0.25, r * 0.4, 3.0, 5).translate(0, 1.5, 0).rotateZ(0.7).rotateY(a).translate(x, y0 + h * 0.65, z), 'tsWood', { tint: [0.62, 0.58, 0.5], collide: false, proxy: false }); }
  }
  // undergrowth: low leafy mounds, a fallen bench, the old path's edging stones
  for (let i = 0; i < 26; i++) {
    const x = -72 + R() * 28, z = -53 + R() * 13.5;
    if (x > -44.5 && z > -44.6) continue;                    // under the back room
    leaves(b, x, YP + 0.5, z, 1.0 + R() * 0.6, 0.6, 10, R);
  }
  for (let i = 0; i < 12; i++) leaves(b, -73 + R() * 15, Y + 0.6, ZN + 0.6 + R() * 4.6, 1.1 + R() * 0.8, 0.8, 12, R);
  for (let x = -70; x < -46; x += 0.7) b.box(x, YP, -43.0, x + 0.6, YP + 0.12, -42.85, 'tsStone', { tint: TINTS.stoneDark, collide: false, bevel: 0.02, shadow: false });
  b.obox(-51.5, YP + 0.2, -47.2, 1.8, 0.08, 0.45, 0.4, 'tsWood', { collide: false });
}

// A crown of leaves: cards of the ivy sheet turned every way in an ellipsoid (one draw call for
// every leaf in the zone; the picture's see-through part is cut away, so they need no sorting).
// Falls back to nothing when the sheet is not loaded (a unit test's stand-in set has it anyway).
function leaves(b, x, y, z, r, ry, n, R) {
  if (!b.mats.ivy) return;
  for (let i = 0; i < n; i++) {
    const u = R() * 6.28, v = Math.acos(2 * R() - 1), k = Math.cbrt(R());
    const px = x + Math.sin(v) * Math.cos(u) * r * k, py = y + Math.cos(v) * ry * k, pz = z + Math.sin(v) * Math.sin(u) * r * k;
    const nx = R() - 0.5, ny = (R() - 0.5) * 1.2, nz = R() - 0.5, s = 0.9 + R() * 0.8;
    b.decal([px, py, pz], [nx, ny, nz], s, s, [Math.floor(R() * 2), Math.floor(R() * 2)], { mat: 'ivy', grid: [0.5, 0.5], rot: R() * 6.28, lift: 0 });
  }
}

// An iron railing with spear tops, from x0 to x1 along z, standing on y. Solid up to well above
// what you can climb, so the park stays scenery.
function railing(b, x0, x1, z, y, h) {
  const R = rng(Math.round(-x0 * 10));
  b.box(x0, y + 0.08, z - 0.02, x1, y + 0.12, z + 0.02, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false });
  b.box(x0, y + h - 0.16, z - 0.02, x1, y + h - 0.12, z + 0.02, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false });
  const spear = b.cached('ts.spear', () => new THREE.ConeGeometry(0.025, 0.12, 4).toNonIndexed());
  for (let x = x0 + 0.06; x < x1 - 0.03; x += 0.13) {
    const lean = R() < 0.06 ? (R() - 0.5) * 0.12 : 0;        // one bar in sixteen knocked out of true
    const g = new THREE.BoxGeometry(0.018, h, 0.018).translate(0, h / 2, 0).rotateX(lean).translate(x, y, z);
    b.add(g, 'tsMetal', { tint: TINTS.bottleGreen, collide: false, proxy: false, shadow: true });
    b.add(spear.clone().translate(x, y + h + 0.06 + 0, z + lean * h), 'tsMetal', { tint: TINTS.bottleGreen, collide: false, proxy: false, shadow: false });
  }
  for (let x = x0; x <= x1; x += 2.4) b.box(x - 0.035, y, z - 0.035, x + 0.035, y + h + 0.05, z + 0.035, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0.005, collide: false });
  b.solid(x0, y, z - 0.05, x1, Y + 3.2, z + 0.05);
}

// ---------------------------------------------------------------- the park gates (x -58)
function gates(b) {
  const x = R_.x0, z0 = ZN, z1 = ZS;
  // two stone piers with caps and urns, the gates between them, the chain round the meeting stiles
  for (const z of [z0 + 0.35, z1 - 0.35]) {
    b.box(x - 0.35, Y, z - 0.35, x + 0.35, Y + 2.6, z + 0.35, 'tsStone', { tint: TINTS.stone, bevel: 0.03 });
    b.box(x - 0.45, Y + 2.6, z - 0.45, x + 0.45, Y + 2.78, z + 0.45, 'tsStone', { tint: TINTS.stone, bevel: 0.03, collide: false });
    b.add(lathe([[0, 0], [0.18, 0], [0.12, 0.1], [0.26, 0.3], [0.2, 0.45], [0.08, 0.5], [0.1, 0.56], [0, 0.6]], 12).translate(x, Y + 2.78, z), 'tsStone', { tint: TINTS.stoneDark, collide: false, proxy: false });
  }
  const g0 = z0 + 0.7, g1 = z1 - 0.7, gm = (g0 + g1) / 2;
  for (const [a, c] of [[g0, gm], [gm, g1]]) {
    b.box(x - 0.03, Y + 0.1, a, x + 0.03, Y + 0.18, c, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false });
    b.box(x - 0.03, Y + 1.9, a, x + 0.03, Y + 1.98, c, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false });
    for (const s of [a, c - 0.06]) b.box(x - 0.03, Y + 0.05, s, x + 0.03, Y + 2.25, s + 0.06, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false });
    for (let s = a + 0.12; s < c - 0.06; s += 0.12) {
      const top = Y + 2.05 + 0.25 * Math.sin(((s - a) / (c - a)) * Math.PI);    // the arched top
      b.box(x - 0.012, Y + 0.1, s - 0.012, x + 0.012, top, s + 0.012, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false, shadow: true });
      b.add(new THREE.ConeGeometry(0.025, 0.12, 4).translate(x, top + 0.06, s), 'tsMetal', { tint: TINTS.bottleGreen, collide: false, proxy: false, shadow: false });
    }
  }
  // the chain and padlock
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    b.add(new THREE.TorusGeometry(0.025, 0.006, 4, 8).rotateY(i % 2 ? Math.PI / 2 : 0).translate(x + Math.cos(a) * 0.08, Y + 1.1 + Math.sin(a) * 0.22, gm), 'tsMetal', { tint: [0.45, 0.3, 0.2], collide: false, proxy: false, shadow: false });
  }
  b.box(x - 0.06, Y + 0.78, gm - 0.04, x + 0.06, Y + 0.88, gm + 0.04, 'brassWorn', { collide: false, bevel: 0.01 });
  b.solid(x - 0.1, Y, z0, x + 0.1, Y + 3.2, z1);
  // the garden wall from the gates to the garage, on the south side
  const FW = face('x', ZS, -1);
  wall(b, FW, R_.x0 - 0.35, -52, Y, Y + 2.3, 0.4, 'tsPlasterOld', [], { tint: [0.95, 0.85, 0.7] });
  b.box(R_.x0 - 0.35, Y + 2.3, ZS - 0.05, -52, Y + 2.4, ZS + 0.45, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.015 });
  b.solid(R_.x0, Y, ZS, -52, Y + 3.2, ZS + 0.4);
  // bills pasted over each other on the wall, the old ones torn
  for (const [x, nm, pe, sz] of [[-57.2, 'poster.bal', 0.15, [0.4, 0.6]], [-56.75, 'bill.1925', 0.45, [0.4, 0.6]], [-55.1, 'poster.operette', 0.3, [0.4, 0.6]], [-54.6, 'notice.avis', 0.6, [0.21, 0.297]]])
    printed(b, nm, { pos: [x, Y + 1.5 + (x % 1) * 0.1, ZS - 0.012], normal: [0, 0, -1], size: sz, peel: pe, corner: Math.round(-x) & 3, seed: Math.round(-x * 10) });
  wallFoot(b, FW, R_.x0 - 0.35, -52, Y, { seed: 9 });
  if (b.mats.ivy) for (const s of [-56.4, -53.6]) b.decal(P(FW, s, Y + 1.1, 0.01), [0, 0, -1], 1.6, 2.0, [0, 0], { mat: 'ivy', grid: [0.5, 0.5], up: [0, 1, 0] });
}

// ---------------------------------------------------------------- the Garage du Parc
// One floor of rendered concrete with a flat roof at y 4.5; the 3.5 m workshop door stands open
// (Odette's garage is open on Rue du Parc), the office window beside it, a side door. Inside, a
// workshop: the bench and its vice, the key cabinet, bicycles on the wall, a lawnmower in pieces,
// a car under a sheet, her father's 1958 drawings of Bouchon pinned up.
function garage(b) {
  const F = face('x', G.z0, -1), t = 0.3, top = G.roof, x0 = G.x0, x1 = G.x1, z0 = G.z0, z1 = G.z1;
  const door = { c: G.door.x, w: G.door.w, h: 3.3 }, office = { c: -49.6, w: 2.0, sill: 0.95, h: 1.5 }, side = { c: -40.6, w: 0.95, h: 2.25 };
  const tint = [0.92, 0.88, 0.8];
  wall(b, F, x0, x1, Y, top, t, 'tsLead', [door, office, side], { tint });
  // the plinth, the painted band of the name, the coping
  fbox(b, F, x0, x1, Y, Y + 0.35, -0.02, 0.04, 'tsLead', { tint: [0.6, 0.6, 0.58], bevel: 0.01 });
  fbox(b, F, x0 + 0.2, x1 - 0.2, Y + 3.55, Y + 4.25, -0.01, 0.015, 'tsPlaster', { tint: [0.95, 0.82, 0.5], bevel: 0, collide: false });
  signLetters(b, F, 'GARAGE DU PARC - TOUTES MARQUES', (x0 + x1) / 2, Y + 3.9, { height: 0.34, d: 0.03, spacing: 0.08 });
  fbox(b, F, x0 - 0.05, x1 + 0.05, top - 0.05, top + 0.25, -0.06, 0.12, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.015, collide: false });
  // the workshop door: its steel frame, the sliding leaf pushed aside behind the wall
  for (const s of [door.c - door.w / 2 - 0.12, door.c + door.w / 2]) fbox(b, F, s, s + 0.12, Y, Y + door.h, -0.02, 0.05, 'tsMetal', { tint: [0.3, 0.32, 0.3], bevel: 0 });
  fbox(b, F, door.c - door.w / 2 - 0.12, door.c + door.w / 2 + 0.12, Y + door.h, Y + door.h + 0.15, -0.02, 0.05, 'tsMetal', { tint: [0.3, 0.32, 0.3], bevel: 0, collide: false });
  fbox(b, F, door.c + door.w / 2 + 0.05, door.c + door.w / 2 + 0.05 + door.w * 0.6, Y + 0.02, Y + door.h - 0.05, -t - 0.12, -t - 0.06, 'tsMetal', { tint: [0.42, 0.5, 0.55], bevel: 0 });
  fbox(b, F, door.c - door.w / 2 - 0.3, door.c + door.w / 2 + 2.4, Y + door.h + 0.05, Y + door.h + 0.1, -t - 0.13, -t - 0.05, 'tsMetal', { tint: TINTS.iron, bevel: 0, collide: false });   // the track
  // the office window (an old steel frame, paper notices taped inside) and the side door
  houseWindow(b, F, office, Y, { depth: t, shutters: 'none', frameTint: [0.42, 0.5, 0.55], room: true, seed: 71 });
  fbox(b, F, side.c - side.w / 2, side.c + side.w / 2, Y, Y + side.h, -0.2, -0.16, 'tsWood', { tint: [0.42, 0.5, 0.55] });
  fbox(b, F, side.c - 0.3, side.c + 0.3, Y + 1.3, Y + 2.0, -0.165, -0.155, 'glass', { collide: false, bevel: 0 });
  // the garage's west, east and back walls; the east one is the colonnade's back in bays 7 to 10,
  // with the 1958 advertisement painted on it
  wall(b, face('z', x0, -1), z0, z1, Y, top, t, 'tsLead', [{ c: -28.5, w: 1.0, sill: 1.6, h: 0.9 }], { tint });
  wall(b, face('z', x1, 1), z0, z1, Y, top, t, 'tsLead', [], { tint });
  wall(b, face('x', z1, 1), x0, x1, Y, top, t, 'tsLead', [{ c: -40.5, w: 0.95, h: 2.2 }], { tint });
  advert(b);
  wallFoot(b, F, x0, x1, Y, { seed: 21, doors: [door, side] });
  printed(b, 'notice.avis', { pos: P(F, side.c, Y + 1.0, -0.155), normal: [0, 0, -1], size: [0.21, 0.297], peel: 0.2, seed: 5 });
  // the roof: a concrete slab, tarred, with its parapet, a skylight, a vent and a downpipe
  b.box(x0, top - 0.3, z0, x1, top, z1, 'tsLead', { tint: [0.55, 0.53, 0.5], bevel: 0 });
  b.box(-47, top, -30.5, -44, top + 0.35, -27.5, 'tsMetal', { tint: [0.4, 0.42, 0.4], bevel: 0.02 });
  b.box(-46.9, top + 0.35, -30.4, -44.1, top + 0.37, -27.6, 'glass', { collide: false, bevel: 0 });
  cyl(b, -41.0, top, -26.0, 0.15, 0.8, 'tsMetal', { seg: 10, tint: TINTS.zinc });
  gutter(b, F, x0, x1, top + 0.02);
  downpipe(b, F, x0 + 0.25, Y, top);
  // inside: floor, ceiling, the steel beams, the walls' inner skin
  const ix0 = x0 + t, ix1 = x1 - t, iz0 = z0 + t, iz1 = z1 - t;
  b.box(ix0, Y - 0.3, iz0 - t, ix1, FL, iz1, 'tsLead', { tint: [0.78, 0.76, 0.72], bevel: 0 });
  b.box(ix0, top - 0.35, iz0, ix1, top - 0.3, iz1, 'tsPlasterOld', { tint: [0.75, 0.75, 0.72], bevel: 0, collide: false });
  for (let x = ix0 + 2.2; x < ix1 - 1; x += 3.4) {
    b.box(x - 0.08, top - 0.65, iz0, x + 0.08, top - 0.62, iz1, 'tsMetal', { tint: [0.35, 0.37, 0.36], bevel: 0, collide: false });
    b.box(x - 0.01, top - 0.62, iz0, x + 0.01, top - 0.38, iz1, 'tsMetal', { tint: [0.35, 0.37, 0.36], bevel: 0, collide: false });
    b.box(x - 0.08, top - 0.38, iz0, x + 0.08, top - 0.35, iz1, 'tsMetal', { tint: [0.35, 0.37, 0.36], bevel: 0, collide: false });
  }
  // oil on the floor where cars stood
  for (const [x, z] of [[-45, -30.5], [-43.4, -28.2], [-46.6, -26.6]]) stain(b, [x, FL, z], [0, 1, 0], 1.3, 1.0, 'blotch', { rot: x, tint: [0.4, 0.38, 0.36] });
  workshop(b, ix0, ix1, iz0, iz1);
  // the pump on the forecourt, facing the street
  const globe = petrolPump(b, G.pump[0], Y, G.pump[2], 0, -1);
  ball(b, globe.x, globe.y, globe.z, 0.15, 'tsGloss', { seg: 14, tint: TINTS.ivory });                  // the white glass globe
  b.add(new THREE.CylinderGeometry(0.152, 0.152, 0.03, 14).translate(globe.x, globe.y, globe.z), 'tsGloss', { tint: TINTS.pumpRed, collide: false, proxy: false });   // its red band
  b.lamp(-45.0, top - 0.35, -29.5, { drop: 0.9, r: 0.2, group: 'garage', id: 'garage', power: 22, range: 11, color: 0xffd9a8 });
}

// The 1958 advertisement on the garage's east wall, faded to pastel, seen from the colonnade:
// a cream ground, a red disc with a tyre in it, a blue band for the name, the corners flaking.
function advert(b) {
  const F = face('z', G.x1, 1), s0 = -32.9, s1 = -24.6, y0 = Y + 0.9, y1 = Y + 3.3;
  fbox(b, F, s0, s1, y0, y1, 0.0, 0.006, 'tsPlasterOld', { tint: [1.05, 0.95, 0.75], bevel: 0, collide: false });
  fbox(b, F, s0 + 0.15, s1 - 0.15, y0 + 0.15, y0 + 0.65, 0.006, 0.01, 'tsPlasterOld', { tint: [0.45, 0.58, 0.75], bevel: 0, collide: false });
  const c = P(F, s0 + 1.7, y0 + 1.5, 0.012);
  const disc = new THREE.CircleGeometry(0.75, 24).rotateY(Math.PI / 2).translate(...c);
  b.add(disc, 'tsPlasterOld', { tint: [0.85, 0.35, 0.28], collide: false, proxy: false });
  const tyre = new THREE.RingGeometry(0.32, 0.55, 24).rotateY(Math.PI / 2).translate(c[0] + 0.004, c[1], c[2]);
  b.add(tyre, 'tsPlasterOld', { tint: [0.25, 0.25, 0.27], collide: false, proxy: false });
  fbox(b, F, s0 + 3.0, s1 - 0.4, y0 + 1.1, y0 + 1.2, 0.006, 0.01, 'tsPlasterOld', { tint: [0.85, 0.35, 0.28], bevel: 0, collide: false });
  signLetters(b, F, 'PNEUS VALOUR', (s0 + s1) / 2 + 1.2, y0 + 1.6, { height: 0.38, d: 0.012, spacing: 0.05 });
  signLetters(b, F, 'HUILE MOTRIX', (s0 + s1) / 2, y0 + 0.4, { height: 0.26, d: 0.012, spacing: 0.05 });
  // the paint has flaked away in patches, the plaster showing
  for (const [s, y, k] of [[s0 + 0.4, y1 - 0.3, 'loss'], [s1 - 0.6, y0 + 0.3, 'spall'], [s1 - 2.0, y1 - 0.4, 'loss'], [s0 + 2.6, y0 + 0.2, 'craze']]) stain(b, P(F, s, y, 0.014), [1, 0, 0], 0.9, 0.7, k, { up: [0, 1, 0] });
}

// The workshop's contents (present-day: Odette works here).
function workshop(b, ix0, ix1, iz0, iz1) {
  const R = rng(83);
  // the office in the north-west corner: a glazed partition, a desk, the telephone, the job tickets
  const ox1 = -47.6, oz1 = -30.2;
  b.box(ox1 - 0.08, FL, iz0, ox1, FL + 1.0, oz1, 'tsWood', { tint: [0.55, 0.6, 0.62] });
  b.box(ox1 - 0.08, FL, oz1 - 0.08, ix0 + 1.0, FL + 1.0, oz1, 'tsWood', { tint: [0.55, 0.6, 0.62] });
  b.box(ox1 - 0.06, FL + 1.0, iz0, ox1 - 0.02, FL + 2.3, oz1, 'glass', { collide: false, bevel: 0 });
  b.box(ox1 - 0.06, FL + 1.0, oz1 - 0.06, ix0 + 1.0, FL + 2.3, oz1 - 0.02, 'glass', { collide: false, bevel: 0 });
  b.solid(ox1 - 0.08, FL + 1.0, iz0, ox1, FL + 2.3, oz1);
  b.solid(ox1 - 0.08, FL + 1.0, oz1 - 0.08, ix0 + 1.0, FL + 2.3, oz1);
  b.box(ox1 - 0.08, FL + 2.3, iz0, ox1, FL + 2.38, oz1, 'tsWood', { tint: [0.55, 0.6, 0.62], collide: false });
  b.box(ox1 - 0.08, FL + 2.3, oz1 - 0.08, ix0, FL + 2.38, oz1, 'tsWood', { tint: [0.55, 0.6, 0.62], collide: false });
  b.box(-50.9, FL, -33.0, -49.0, FL + 0.74, -32.3, 'tsMetal', { tint: [0.45, 0.52, 0.5], bevel: 0.01 });     // the steel desk
  b.box(-50.9, FL + 0.74, -33.0, -49.0, FL + 0.76, -32.3, 'tsGloss', { tint: [0.35, 0.3, 0.25], collide: false, bevel: 0 });
  b.box(-50.5, FL + 0.76, -32.9, -50.25, FL + 0.84, -32.7, 'tsGloss', { tint: [0.1, 0.1, 0.1], collide: false, bevel: 0.01 });   // telephone
  for (let i = 0; i < 6; i++) b.box(-49.9 + i * 0.12, FL + 0.76, -32.75 + (i % 2) * 0.05, -49.8 + i * 0.12, FL + 0.77, -32.6 + (i % 2) * 0.05, 'tsPaper', { tint: [1.1, 1.05, 0.9], collide: false, bevel: 0, shadow: false });
  cyl(b, -49.3, FL + 0.76, -32.5, 0.004, 0.16, 'tsMetal', { seg: 4, collide: false, tint: TINTS.iron });   // the ticket spike
  for (let i = 0; i < 5; i++) b.box(-49.36, FL + 0.78 + i * 0.012, -32.56, -49.24, FL + 0.785 + i * 0.012, -32.44, 'tsPaper', { tint: [1.15, 1.1, 0.95], collide: false, bevel: 0, shadow: false });
  mug(b, -49.6, FL + 0.76, -32.45, [0.85, 0.2, 0.15]);
  radio(b, -50.6, FL + 0.76, -32.45, 0.3, [0.3, 0.32, 0.35]);
  b.box(-51.4, FL, -31.4, -50.9, FL + 0.45, -30.9, 'tsWood', { tint: [0.4, 0.3, 0.25], bevel: 0.01, collide: false });   // her stool
  printed(b, 'calendar.1979-03', { pos: [-51.68, FL + 1.55, -33.24 + 0.02], normal: [0, 0, 1], size: [0.24, 0.34], seed: 3 });
  printed(b, 'photo.orchestra1958', { pos: [-51.68 + 0.13, FL + 1.0, -31.0], normal: [1, 0, 0], size: [0.24, 0.18], seed: 4 });
  // the key cabinet on the office wall: hundreds of labelled keys, a door standing open
  const kx = -51.68, kz0 = -32.6, kz1 = -31.3, ky0 = FL + 1.2, ky1 = FL + 2.2;
  b.box(kx - 0.02, ky0, kz0, kx + 0.12, ky1, kz1, 'tsMetal', { tint: [0.55, 0.6, 0.55], bevel: 0.005 });
  b.box(kx + 0.12, ky0, kz1, kx + 0.12 + (kz1 - kz0) * 0.9, ky1, kz1 + 0.02, 'tsMetal', { tint: [0.55, 0.6, 0.55], bevel: 0.005, collide: false });
  const tags = new THREE.BoxGeometry(0.004, 0.04, 0.022), parts = [];
  for (let r = 0; r < 11; r++) for (let k = 0; k < 14; k++) {
    if (R() < 0.08) continue;                    // a few hooks empty
    parts.push(tags.clone().translate(kx + 0.125, ky0 + 0.08 + r * 0.082, kz0 + 0.07 + k * 0.083 + (R() - 0.5) * 0.01));
  }
  for (const g of parts) b.add(g, 'tsPaper', { tint: [1.1, 1.0, 0.8], collide: false, proxy: false, shadow: false });
  // the workbench along the back wall: vice, tools on a pegboard, a vise-held part
  const bz = iz1 - 0.7;
  b.box(-45.5, FL, bz, -40.5, FL + 0.9, iz1, 'tsWood', { tint: [0.65, 0.5, 0.38], bevel: 0.01 });
  b.box(-45.5, FL + 0.9, bz, -40.5, FL + 0.95, iz1, 'tsWood', { tint: [0.5, 0.4, 0.3], bevel: 0.01, collide: false });
  b.box(-45.2, FL + 0.95, bz + 0.02, -44.9, FL + 1.12, bz + 0.18, 'tsMetal', { tint: [0.25, 0.32, 0.45], bevel: 0.01, collide: false });   // vice
  b.box(-45.5, FL + 1.1, iz1 - 0.04, -40.5, FL + 2.1, iz1 - 0.01, 'tsWood', { tint: [0.75, 0.62, 0.48], bevel: 0, collide: false });   // pegboard
  for (let i = 0; i < 18; i++) {
    const x = -45.3 + (i % 9) * 0.55 + R() * 0.1, y = FL + 1.3 + Math.floor(i / 9) * 0.45;
    b.box(x, y - 0.12 - R() * 0.1, iz1 - 0.06, x + 0.03 + R() * 0.03, y + 0.1, iz1 - 0.04, 'tsMetal', { tint: R() < 0.3 ? [0.6, 0.15, 0.1] : [0.6, 0.6, 0.6], bevel: 0, collide: false, shadow: false });
  }
  // the drawings of Bouchon pinned above the bench (pale sheets with their drawn lines)
  for (let i = 0; i < 4; i++) {
    const x = -44.8 + i * 1.15, y = FL + 2.45 + (i % 2) * 0.1;
    b.box(x, y, iz1 - 0.02, x + 0.84, y + 0.6, iz1 - 0.012, 'tsPaper', { tint: [1.08, 1.02, 0.85], bevel: 0, collide: false, shadow: false });
    for (let k = 0; k < 4; k++) b.box(x + 0.1 + R() * 0.2, y + 0.12 + k * 0.11, iz1 - 0.025, x + 0.4 + R() * 0.3, y + 0.125 + k * 0.11, iz1 - 0.02, 'tsPaper', { tint: [0.25, 0.3, 0.5], bevel: 0, collide: false, shadow: false });
  }
  // bicycles hanging on the west wall, one leaning
  bicycle(b, ix0 + 0.15, FL, -28.2, 0, 1, { tint: [0.2, 0.35, 0.25], lean: -0.15 });
  bicycle(b, ix0 + 0.15, FL, -26.3, 0, 1, { tint: [0.55, 0.45, 0.15], lean: -0.15 });
  bicycle(b, -47.6, FL, -29.4, 1, 0.2, { tint: [0.6, 0.1, 0.08], lean: 0.18 });    // Odette's own, by the door
  // the lawnmower in pieces on a sheet of cardboard
  b.box(-43.6, FL, -31.6, -42.2, FL + 0.005, -30.6, 'tsWood', { tint: [0.7, 0.55, 0.4], bevel: 0, collide: false, shadow: false });
  b.box(-43.4, FL, -31.4, -42.9, FL + 0.18, -30.9, 'tsMetal', { tint: [0.25, 0.45, 0.3], bevel: 0.03 });
  for (const [x, z] of [[-42.6, -31.3], [-42.5, -30.85], [-42.75, -31.0]]) b.add(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 12).translate(x, FL + 0.02, z), 'tsGloss', { tint: [0.1, 0.1, 0.1], collide: false, proxy: false });
  b.box(-43.1, FL + 0.18, -31.25, -42.85, FL + 0.38, -31.0, 'tsMetal', { tint: [0.5, 0.5, 0.5], bevel: 0.01, collide: false });
  b.add(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 5).rotateZ(1.3).translate(-43.0, FL + 0.08, -30.7), 'tsMetal', { tint: TINTS.iron, collide: false, proxy: false });
  // a car under a dust sheet (the hotel's, since 1981)
  carUnderSheet(b, -44.2, -27.4);
  // oil drums, tyres, jerrycans, a compressor by the east wall
  for (const [x, z, t] of [[-39.0, -32.4, [0.2, 0.3, 0.45]], [-39.0, -31.7, [0.55, 0.15, 0.1]], [-39.7, -32.3, [0.2, 0.3, 0.45]]]) cyl(b, x, FL, z, 0.29, 0.88, 'tsMetal', { seg: 14, tint: t });
  for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(0.3, 0.1, 6, 16).rotateX(Math.PI / 2).translate(-39.0, FL + 0.1 + i * 0.2, -29.6), 'tsGloss', { tint: [0.08, 0.08, 0.08], collide: i === 0, proxy: false });
  for (let i = 0; i < 3; i++) b.box(-39.35 + i * 0.0, FL, -28.4 + i * 0.4, -38.9, FL + 0.45, -28.1 + i * 0.4, 'tsMetal', { tint: i === 1 ? [0.3, 0.45, 0.3] : [0.6, 0.15, 0.1], bevel: 0.02 });
  b.box(-39.6, FL, -26.8, -38.8, FL + 0.6, -25.8, 'tsMetal', { tint: [0.6, 0.2, 0.15], bevel: 0.03 });
  cyl(b, -39.2, FL + 0.6, -26.3, 0.22, 0.6, 'tsMetal', { seg: 12, tint: [0.6, 0.2, 0.15] });
  // a kettle and mugs on a crate by the office: her tea
  b.box(-47.1, FL, -32.8, -46.6, FL + 0.45, -32.3, 'tsWood', { tint: TINTS.pine, bevel: 0.01 });
  kettle(b, -46.85, FL + 0.45, -32.6);
  mug(b, -46.7, FL + 0.45, -32.4, [0.3, 0.5, 0.75]);
  // a ladder against the back wall
  for (const x of [-47.2, -46.8]) b.add(new THREE.BoxGeometry(0.05, 3.2, 0.03).rotateX(-0.2).translate(x, FL + 1.55, iz1 - 0.35), 'tsWood', { tint: TINTS.pine, collide: false, proxy: false });
  for (let i = 0; i < 9; i++) b.add(new THREE.BoxGeometry(0.4, 0.03, 0.03).translate(-47.0, FL + 0.25 + i * 0.33, iz1 - 0.35 - 0.2 + i * 0.065), 'tsWood', { tint: TINTS.pine, collide: false, proxy: false });
}
function carUnderSheet(b, x, z) {
  // a rounded body as a squashed, bevelled box with a cab on top, the sheet's hem near the floor
  const body = new THREE.BoxGeometry(1.7, 0.75, 4.1, 4, 2, 6), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i), Yv = p.getY(i), Z = p.getZ(i);
    const k = 1 - 0.12 * Math.pow(Math.abs(Z) / 2.05, 4) - 0.1 * Math.pow(Math.abs(X) / 0.85, 4);
    p.setXYZ(i, X * k, Yv, Z * (1 - 0.04 * (Yv + 0.375)));
  }
  body.computeVertexNormals();
  b.add(body.translate(x, FL + 0.42 + 0.375, z), 'tsCloth', { tint: [0.95, 0.9, 0.78], collide: true });
  const cab = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.78, 0.5, 1.2).translate(x, FL + 1.17, z + 0.2);
  b.add(cab, 'tsCloth', { tint: [0.95, 0.9, 0.78], collide: false, proxy: false });
  for (const [dx, dz] of [[-0.72, -1.3], [0.72, -1.3], [-0.72, 1.3], [0.72, 1.3]]) b.add(new THREE.CylinderGeometry(0.3, 0.3, 0.18, 14).rotateZ(Math.PI / 2).translate(x + dx, FL + 0.3, z + dz), 'tsGloss', { tint: [0.06, 0.06, 0.06], collide: false, proxy: false });
}

// ---------------------------------------------------------------- the newspaper kiosk
// Hexagonal, iron and wood, shuttered since 1979 under an ogee roof; the morning paper of 24 March
// still tied up in bundles at its door. The door (on the south facet) is a cupboard you can hide
// in: the locker itself is put there by town.shops.play.js.
function kiosk(b) {
  const [cx, cz] = T.kiosk.c, Rr = 1.5, ap = Rr * Math.cos(Math.PI / 6);   // apothem 1.3: the south facet at z -34.7
  const yb = Y + 0.04, yTop = Y + 2.55;
  // the plinth
  // (a thin stone base: the locker in the door stands on the paving, its legs hidden by the base)
  b.add(new THREE.CylinderGeometry(Rr + 0.08, Rr + 0.12, 0.04, 6).rotateY(Math.PI / 6).translate(cx, Y + 0.02, cz), 'tsStone', { tint: TINTS.stoneDark });
  // the facets: wooden panels below, closed shutters above, a frieze for the name
  const tint = [0.25, 0.4, 0.33];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 3;               // the facet's outward direction (i = 0: south, +z)
    const nx = Math.cos(a), nz = Math.sin(a), w = Rr;           // a hexagon's side = its radius
    const put = (g, d = 0) => g.rotateY(-a + Math.PI / 2).translate(cx + nx * (ap + d), 0, cz + nz * (ap + d));
    if (i === 0) {
      // the door: the facet is open where the locker stands (0.62 m wide), framed
      for (const s of [-1, 1]) b.add(put(new THREE.BoxGeometry(0.42, yTop - yb, 0.08).translate(s * (w / 2 - 0.21), (yb + yTop) / 2, -0.04)), 'tsWood', { tint });
      b.add(put(new THREE.BoxGeometry(0.66, yTop - (Y + 2.08), 0.08).translate(0, (Y + 2.08 + yTop) / 2, -0.04)), 'tsWood', { tint });
      continue;
    }
    b.add(put(new THREE.BoxGeometry(w, 1.0, 0.08).translate(0, yb + 0.5, -0.04)), 'tsWood', { tint });
    b.add(put(new THREE.BoxGeometry(w - 0.24, 0.7, 0.02).translate(0, yb + 0.5, 0.01)), 'tsWood', { tint: tint.map((v) => v * 1.15), collide: false, proxy: false });
    // the shutters: vertical boards, closed
    for (let k = 0; k < 6; k++) b.add(put(new THREE.BoxGeometry(w / 6 - 0.015, 1.15, 0.03).translate(-w / 2 + (k + 0.5) * (w / 6), yb + 1.0 + 0.6, -0.02)), 'tsWood', { tint: [0.4, 0.5, 0.42], collide: false, proxy: false });
    b.add(put(new THREE.BoxGeometry(w, 1.25, 0.06).translate(0, yb + 1.0 + 0.62, -0.08)), 'tsWood', { tint: [0.2, 0.18, 0.15] });
    // a poster pasted on three of the facets
    if (i % 2) {
      const k = (i - 1) / 2, along = [Math.sin(a), 0, -Math.cos(a)];
      const at = [cx + nx * (ap + 0.012) + along[0] * 0.08 * (i - 3), yb + 1.62, cz + nz * (ap + 0.012) + along[2] * 0.08 * (i - 3)];
      if (!printed(b, ['poster.jazz', 'bill.1958', 'poster.cine'][k], { pos: at, normal: [nx, 0, nz], size: [0.46, 0.69], peel: 0.25 + 0.2 * k, corner: k, seed: 31 + k }))
        b.add(put(new THREE.BoxGeometry(0.6, 0.85, 0.004).translate(0.1 * (i - 3), yb + 1.65, 0.015)), 'tsPaper', { tint: [[1.0, 0.85, 0.6], [0.85, 0.9, 1.0], [1.05, 1.0, 0.9]][k], collide: false, proxy: false, shadow: false });
    }
    if (i === 3) printed(b, 'news.front', { pos: [cx + nx * (ap + 0.024), yb + 0.55, cz + nz * (ap + 0.024)], normal: [nx, 0, nz], size: [0.38, 0.54], peel: 0.4, corner: 2, seed: 77 });
  }
  // the frieze and the ogee roof, a finial on top
  b.add(new THREE.CylinderGeometry(Rr + 0.08, Rr + 0.02, 0.35, 6, 1, true).rotateY(Math.PI / 6).translate(cx, yTop + 0.1, cz), 'tsWood', { tint: [0.2, 0.32, 0.26], collide: false });
  const roof = lathe([[0, 1.25], [0.08, 1.2], [0.12, 1.0], [0.4, 0.62], [1.0, 0.32], [1.6, 0.2], [1.85, 0.1], [1.85, 0.0], [0, 0.0]], 6).rotateY(Math.PI / 6).translate(cx, yTop + 0.27, cz);
  b.add(roof, 'tsLead', { tint: [0.55, 0.7, 0.62], collide: true });
  b.add(lathe([[0, 0], [0.06, 0.0], [0.04, 0.12], [0.1, 0.22], [0.0, 0.42]], 8).translate(cx, yTop + 1.52, cz), 'tsMetal', { tint: TINTS.bottleGreen, collide: false, proxy: false });
  // the name on the frieze, south and north
  signLetters(b, face('x', cz + Rr * Math.cos(Math.PI / 6) + 0.09, 1), 'JOURNAUX', cx, yTop + 0.1, { height: 0.18, d: 0.0, spacing: 0.04 });
  // the solid body for the player (a hexagonal prism without its south door)
  b.solid(cx - ap, Y, cz - ap + 0.05, cx + ap, yTop + 0.3, cz + ap - 0.6);
  // the morning paper of 24 March 1979: bundles tied with string, one split open, pages blown about
  const R = rng(97);
  for (const [x, z, n] of [[cx - 1.05, cz + ap + 0.35, 3], [cx + 1.0, cz + ap + 0.4, 2], [cx + 1.2, cz + ap - 0.2, 1]]) {
    for (let k = 0; k < n; k++) {
      const r = (R() - 0.5) * 0.4;
      b.obox(x, Y + 0.12 + k * 0.24, z, 0.44, 0.24, 0.32, r, 'tsPaper', { collide: k === 0 });
      if (k === n - 1) printed(b, k % 2 ? 'news.back' : 'news.front', { lying: true, pos: [x, Y + 0.245 + k * 0.24, z], yaw: r + Math.PI / 2, size: [0.3, 0.42], bend: 0.004, curl: 'flat', back: false });
    }
  }
  for (let i = 0; i < 5; i++) {
    const x = cx - 2.2 + R() * 4.4, z = cz + ap + 0.8 + R() * 1.6;
    if (!printed(b, i % 2 ? 'news.back' : 'news.front', { lying: true, pos: [x, Y, z], yaw: R() * 6.28, size: [0.38, 0.54], bend: 0.02, curl: i % 2 ? 'corner' : 'u', seed: 40 + i }))
      b.box(x, Y + 0.001, z, x + 0.4, Y + 0.004, z + 0.3, 'tsPaper', { tint: [0.8, 0.78, 0.7], collide: false, bevel: 0, shadow: false });
  }
}
