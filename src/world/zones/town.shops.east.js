// The east side of the square (docs/town.md, "The east side" and "Pâtisserie Lamourette"): a row
// of four-floor houses in the Great Hall's shade at golden hour, x 34..48, eaves at y 15. From the
// north: the tobacconist and newsagent (shuttered), Maison Ravoux, antiques bought and sold (closed,
// its window still full: the kind of dealer who buys what divers bring up), and Pâtisserie
// Lamourette, whose warm window is the brightest thing on this side. Behind the pâtisserie: the
// yard off the east road, the outside stair up the back wall (its third step broken, hanging from
// one bracket, the two below it rotted away: the fourth, 0.72 m up, is the first you can stand
// on), and Théo's kitchen upstairs with page 4 of the Sigh framed above the old range.
import * as THREE from 'three';
import { T } from './town.layout.js';
import { PROFILES, cornice } from '../kit/ornament.js';
import { lathe } from '../kit/geom.js';
import { TINTS } from './town.shops.mats.js';
import { face, P, fbox, wall, surround, houseWindow, downpipe, gutter, rng, range, kettle, mug, flowers, radio, bicycle, signLetters, cyl, ball, stain, drips, wallFoot, printed } from './town.shops.parts.js';

const Y = T.y.street, FL = Y + 0.012;
const E = T.eastRow, PT = T.patisserie;
// floors: the shop 4.5 m, then 3.8, 3.6, 3.4; the cornice to the eaves at 15
const FLOORS = [Y, PT.flat, PT.flat + 3.8, PT.flat + 3.8 + 3.6, PT.flat + 3.8 + 3.6 + 3.4];   // -0.9, 3.6, 7.4, 11.0, 14.4
const EAVES = E.eaves;
const HOUSES = [
  { id: 'tobacconist', z0: -50, z1: -46, x1: 48, tint: TINTS.ochre, shutter: TINTS.shutterGreen, wins: [-49.0, -47.0], name: 'TABAC  JOURNAUX', seed: 11 },
  { id: 'antiques', z0: -46, z1: -42, x1: 48, tint: TINTS.rose, shutter: TINTS.shutterGrey, wins: [-45.0, -43.0], name: 'ANTIQUITÉS  ACHAT - VENTE', seed: 23 },
  { id: 'patisserie', z0: PT.z0, z1: PT.z1, x1: PT.x1, tint: TINTS.sage, shutter: TINTS.shutterBrown, wins: [-40.8, -38.5, -36.2], seed: 37 },
];
// shutter states round the row: 40 % open, 40 % closed, 10 % hanging, 10 % gone (and one window
// in ten stands open)
const STATES = ['open', 'closed', 'open', 'closed', 'hanging', 'open', 'closed', 'gone', 'open', 'closed'];

export function buildEastRow(b) {
  const R = rng(5);
  let k = 0;
  for (const H of HOUSES) house(b, H, () => STATES[k++ % STATES.length], R);
  roofs(b);
  patisserieShop(b);
  yard(b);
  backStair(b);
  kitchen(b);
}

// One house front on the square (face x = 34, looking west) and its side and back walls.
function house(b, H, nextState, R) {
  const F = face('z', E.x0, -1), t = 0.5;
  // the front, storey by storey: ground floor in 'low', the rest in 'high'
  const isP = H.id === 'patisserie';
  b.region = 'low';
  // the ground floor wall: the shopfront opening (pâtisserie: built in patisserieShop)
  const shopOpen = { c: (H.z0 + H.z1) / 2, w: H.z1 - H.z0 - 0.9, h: 3.55 };
  wall(b, F, H.z0, H.z1, Y, FLOORS[1], t, 'tsPlasterOld', [shopOpen], { tint: H.tint });
  fbox(b, F, H.z0, H.z1, Y, Y + 0.45, -0.02, 0.06, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.015 });     // plinth
  if (H.id === 'tobacconist') shutteredShop(b, F, H, shopOpen, t);
  if (H.id === 'antiques') antiquesShop(b, F, H, shopOpen);
  b.region = 'high';
  for (let f = 1; f <= 3; f++) {
    const y0 = FLOORS[f], y1 = FLOORS[f + 1];
    const win = (c) => (f === 1 ? { c, w: 1.1, sill: 0.05, h: 2.45 } : f === 2 ? { c, w: 1.1, sill: 0.9, h: 1.95 } : { c, w: 1.0, sill: 0.9, h: 1.6 });
    const ops = H.wins.map(win);
    wall(b, F, H.z0, H.z1, y0, y1, t, 'tsPlaster', ops, { tint: H.tint });
    for (const o of ops) {
      let st = nextState();
      if (R() < 0.1) st = 'ajar';
      houseWindow(b, F, o, y0, { depth: t, shutters: st, shutterTint: H.shutter, curtain: [TINTS.curtainCream, TINTS.curtainRed, TINTS.curtainGreen, TINTS.curtainBlue][Math.floor(R() * 4)], seed: Math.floor(R() * 1000) });
      surround(b, F, o, y0, { mat: 'tsStone', scale: f === 1 ? 0.8 : 0.65, key: f === 1 });
      // a balconette on the first floor's French windows
      if (f === 1) balconette(b, F, o, y0);
      drips(b, F, o.c - o.w / 2 - 0.1, o.c + o.w / 2 + 0.1, y0 + o.sill - (f === 1 ? 0.15 : 0.06), { seed: Math.round(o.c * 7) + f, every: 0.45 });   // rain off the sill
    }
    // string course at each floor
    fbox(b, F, H.z0, H.z1, y0 - 0.12, y0 + 0.06, 0, 0.1, 'tsStone', { tint: TINTS.stone, bevel: 0.02, collide: false });
    drips(b, F, H.z0, H.z1, y0 - 0.12, { seed: H.seed + f * 3, every: 0.9, kinds: { drips: 2, wash: 2 } });
  }
  drips(b, F, H.z0, H.z1, EAVES - 0.45, { seed: H.seed + 17, every: 0.6, len: [0.8, 2.2], kinds: { drips: 3, wash: 2 } });
  b.region = 'low';
  wallFoot(b, F, H.z0, H.z1, Y, { seed: H.seed });
  b.region = 'high';
  wall(b, F, H.z0, H.z1, FLOORS[4], EAVES, t, 'tsPlaster', [], { tint: H.tint });
  cornice(b, { axis: 'z', face: E.x0, f: -1, s0: H.z0, s1: H.z1, y: EAVES - 0.42, profile: PROFILES.cornice.map(([a, c]) => [a * 1.15, c * 1.15]), mat: 'tsStone' });
  gutter(b, F, H.z0, H.z1, EAVES + 0.02);
  downpipe(b, F, H.z0 + 0.25, Y, EAVES);
  // side and back walls: plain, a few small windows, all in 'high' except the ground floor
  const sideN = H.id === 'tobacconist', sideS = isP;
  if (sideN) {
    const FN = face('x', H.z0, -1);
    b.region = 'low'; wall(b, FN, E.x0, H.x1, Y, FLOORS[1], t, 'tsPlasterOld', [], { tint: H.tint });
    b.region = 'high';
    const ops = [{ c: 38, w: 0.9, sill: 0.9, h: 1.5 }, { c: 44, w: 0.9, sill: 0.9, h: 1.5 }];
    for (let f = 1; f <= 3; f++) {
      wall(b, FN, E.x0, H.x1, FLOORS[f], FLOORS[f + 1], t, 'tsPlaster', ops, { tint: H.tint });
      for (const o of ops) { houseWindow(b, FN, o, FLOORS[f], { depth: t, shutters: nextState(), shutterTint: H.shutter, seed: f * 7 + o.c }); surround(b, FN, o, FLOORS[f], { mat: 'tsStone', scale: 0.55 }); }
    }
    wall(b, FN, E.x0, H.x1, FLOORS[4], EAVES, t, 'tsPlaster', [], { tint: H.tint });
  }
  // backs: the tobacconist's and the antique dealer's at x 48 (seen from the yard and the east road)
  if (!isP) {
    const FB = face('z', H.x1, 1);
    b.region = 'low'; wall(b, FB, H.z0, H.z1, Y, FLOORS[1], t, 'tsPlasterOld', [{ c: (H.z0 + H.z1) / 2, w: 0.9, sill: 1.2, h: 1.2 }], { tint: H.tint });
    houseWindow(b, FB, { c: (H.z0 + H.z1) / 2, w: 0.9, sill: 1.2, h: 1.2 }, Y, { depth: t, shutters: 'closed', shutterTint: H.shutter, seed: H.seed });
    b.region = 'high';
    for (let f = 1; f <= 3; f++) {
      const o = { c: (H.z0 + H.z1) / 2, w: 0.9, sill: 0.9, h: 1.5 };
      wall(b, FB, H.z0, H.z1, FLOORS[f], FLOORS[f + 1], t, 'tsPlaster', [o], { tint: H.tint });
      houseWindow(b, FB, o, FLOORS[f], { depth: t, shutters: nextState(), shutterTint: H.shutter, seed: H.seed + f });
    }
    wall(b, FB, H.z0, H.z1, FLOORS[4], EAVES, t, 'tsPlaster', [], { tint: H.tint });
    gutter(b, FB, H.z0, H.z1, EAVES + 0.02);
  }
  // the antique dealer's south wall over the yard (x 42..48): the landing of the stair leans on it
  if (H.id === 'antiques') {
    const FS = face('x', H.z1, 1);
    b.region = 'low'; wall(b, FS, PT.x1, H.x1, Y, FLOORS[1], t, 'tsPlasterOld', [], { tint: H.tint });
    b.region = 'high';
    for (let f = 1; f <= 3; f++) wall(b, FS, PT.x1, H.x1, FLOORS[f], FLOORS[f + 1], t, 'tsPlaster', f === 2 ? [{ c: 45.5, w: 0.9, sill: 0.9, h: 1.5 }] : [], { tint: H.tint });
    houseWindow(b, FS, { c: 45.5, w: 0.9, sill: 0.9, h: 1.5 }, FLOORS[2], { depth: t, shutters: 'hanging', shutterTint: H.shutter, seed: 99 });
    wall(b, FS, PT.x1, H.x1, FLOORS[4], EAVES, t, 'tsPlaster', [], { tint: H.tint });
  }
  b.region = 'low';
}

// A shop closed since 1979: the iron roll shutter pulled down to the stall riser, its fascia with
// the faded name, the shutter box over it. The tobacconist's red "carotte" sign juts out.
function shutteredShop(b, F, H, o, t) {
  const s0 = o.c - o.w / 2, s1 = o.c + o.w / 2, y1 = Y + o.h;
  // the opening's reveal (the wall is t deep): the shutter runs in it, 0.15 m in from the face
  const fasc0 = Y + 2.75;
  // the shutter: a corrugated face of slats (ribs as thin boxes)
  fbox(b, F, s0, s1, Y + 0.05, fasc0, -0.2, -0.16, 'tsMetal', { tint: [0.62, 0.62, 0.6], bevel: 0 });
  for (let y = Y + 0.12; y < fasc0 - 0.04; y += 0.09) fbox(b, F, s0, s1, y, y + 0.03, -0.16, -0.14, 'tsMetal', { tint: [0.55, 0.55, 0.53], bevel: 0, collide: false, shadow: false });
  fbox(b, F, s0, s1, Y + 0.02, Y + 0.08, -0.2, -0.12, 'tsMetal', { tint: [0.3, 0.3, 0.3], bevel: 0, collide: false });     // the bottom rail and its padlock
  fbox(b, F, o.c - 0.05, o.c + 0.05, Y + 0.05, Y + 0.16, -0.13, -0.09, 'brassWorn', { bevel: 0, collide: false });
  // fascia and shutter box
  fbox(b, F, s0 - 0.2, s1 + 0.2, fasc0, y1, -0.1, 0.12, 'tsWood', { tint: H.id === 'tobacconist' ? [0.3, 0.12, 0.1] : [0.3, 0.36, 0.32], bevel: 0.015 });
  fbox(b, F, s0 - 0.25, s1 + 0.25, y1, y1 + 0.1, -0.1, 0.18, 'tsWood', { tint: [0.25, 0.22, 0.2], bevel: 0.01, collide: false });
  for (const s of [s0 - 0.3, s1 + 0.05]) fbox(b, F, s, s + 0.25, Y, y1, -0.05, 0.1, 'tsWood', { tint: [0.3, 0.28, 0.25], bevel: 0.015 });   // pilasters
  signLetters(b, F, H.name, o.c, (fasc0 + y1) / 2 - 0.12, { height: 0.26, d: 0.125 });
  if (H.id === 'tobacconist') {
    // the "carotte": a red lozenge on a bracket over the door
    const C0 = P(F, s1 - 0.25, y1 + 0.55, 0.55);
    b.box(...P(F, s1 - 0.27, y1 + 0.5, 0.0), ...P(F, s1 - 0.23, y1 + 0.54, 0.75), 'tsMetal', { tint: TINTS.iron, collide: false, bevel: 0 });
    const g = new THREE.OctahedronGeometry(0.32, 0).scale(0.22, 1.0, 1.0);
    b.shape(g, 'tsGloss', { pos: [C0[0], C0[1], C0[2]], rot: [0, 0, 0], tint: [0.62, 0.08, 0.06] });
  }
  b.solid(...P(F, s0, Y, -t), ...P(F, s1, y1, -0.14));
  // bills pasted on the shutter since it came down
  printed(b, 'poster.cloture', { pos: P(F, o.c - 0.6, Y + 1.45, -0.135), normal: [-1, 0, 0], size: [0.4, 0.6], peel: 0.35, corner: 1, seed: 8 });
  printed(b, 'poster.requiem', { pos: P(F, o.c + 0.4, Y + 1.35, -0.135), normal: [-1, 0, 0], size: [0.4, 0.6], peel: 0.6, corner: 3, seed: 9 });
}

// Maison Ravoux, antiques bought and sold: a dark-green shopfront, closed (a card on the door, the
// lamp off), its two windows still crowded behind dusty glass. What it shows is what a salvage
// diver brings up: a brass diving helmet, cups and medals, a gramophone, a clock, a candelabrum.
function antiquesShop(b, F, H, o) {
  const s0 = o.c - o.w / 2, s1 = o.c + o.w / 2, top = Y + 2.75, door = o.c, R = rng(41);
  const green = [0.16, 0.26, 0.21], gold = [1.25, 0.95, 0.5];
  // pilasters, fascia and its cornice, the stall risers
  for (const s of [s0 - 0.3, s1 + 0.05]) fbox(b, F, s, s + 0.25, Y, o.h + Y, -0.05, 0.1, 'tsWood', { tint: green, bevel: 0.015 });
  fbox(b, F, s0 - 0.25, s1 + 0.25, top, Y + o.h, -0.1, 0.1, 'tsWood', { tint: green, bevel: 0.015 });
  fbox(b, F, s0 - 0.35, s1 + 0.35, Y + o.h, Y + o.h + 0.12, -0.1, 0.2, 'tsWood', { tint: [0.12, 0.18, 0.15], bevel: 0.01, collide: false });
  signLetters(b, F, H.name, o.c, (top + Y + o.h) / 2 - 0.13, { height: 0.24, d: 0.105, tint: gold });
  const panes = [[s0, door - 0.55], [door + 0.55, s1]];
  for (const [a, c] of panes) {
    fbox(b, F, a, c, Y, Y + 0.6, -0.2, 0.04, 'tsWood', { tint: green, bevel: 0.01 });
    fbox(b, F, a, c, Y + 0.6, Y + 0.66, -0.2, 0.07, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.01, collide: false });
    for (const s of [a, (a + c) / 2 - 0.025, c - 0.05]) fbox(b, F, s, s + 0.05, Y + 0.66, top, -0.18, -0.1, 'tsWood', { tint: green, bevel: 0, collide: false });
    fbox(b, F, a, c, Y + 2.2, Y + 2.25, -0.18, -0.1, 'tsWood', { tint: green, bevel: 0, collide: false });
    const g = new THREE.PlaneGeometry(c - a, top - Y - 0.66);
    b.shape(g, 'glass', { pos: P(F, (a + c) / 2, (Y + 0.66 + top) / 2, -0.14), rot: [0, -Math.PI / 2, 0], uv: 'keep', collide: false, proxy: false });
    b.solid(...P(F, a, Y, -0.2), ...P(F, c, top, -0.1));
    // the display: a stepped platform under green baize, and on it the things
    fbox(b, F, a + 0.05, c - 0.05, Y + 0.6, Y + 0.64, -1.0, -0.2, 'tsCloth', { tint: [0.2, 0.32, 0.22], bevel: 0, collide: false });
    fbox(b, F, a + 0.05, c - 0.05, Y + 0.64, Y + 0.84, -1.0, -0.62, 'tsCloth', { tint: [0.2, 0.32, 0.22], bevel: 0.01, collide: false });
  }
  // the door: recessed, glazed, shut; the card hangs inside the glass
  fbox(b, F, door - 0.55, door + 0.55, Y, Y + 0.03, -0.75, 0.0, 'tsStone', { tint: TINTS.stoneDark, bevel: 0, collide: false });
  fbox(b, F, door - 0.55, door - 0.5, Y, top, -0.75, -0.2, 'tsWood', { tint: green, bevel: 0 });
  fbox(b, F, door + 0.5, door + 0.55, Y, top, -0.75, -0.2, 'tsWood', { tint: green, bevel: 0 });
  fbox(b, F, door - 0.5, door + 0.5, Y, Y + 2.3, -0.75, -0.7, 'tsWood', { tint: green, bevel: 0.01 });
  b.shape(new THREE.PlaneGeometry(0.6, 1.1), 'glass', { pos: P(F, door, Y + 1.55, -0.695), rot: [0, -Math.PI / 2, 0], uv: 'keep', collide: false, proxy: false });
  fbox(b, F, door - 0.12, door + 0.12, Y + 1.38, Y + 1.52, -0.71, -0.705, 'tsPaper', { tint: [1.05, 1.0, 0.88], bevel: 0, collide: false, shadow: false });
  signLetters(b, F, 'FERMÉ', door, Y + 1.45, { height: 0.04, d: -0.7, spacing: 0.08, tint: [0.25, 0.08, 0.06] });
  fbox(b, F, door + 0.36, door + 0.42, Y + 1.0, Y + 1.06, -0.7, -0.66, 'brassWorn', { bevel: 0, collide: false });
  fbox(b, F, door - 0.55, door + 0.55, Y + 2.3, top, -0.75, -0.2, 'tsWood', { tint: green, bevel: 0, collide: false });
  b.solid(...P(F, door - 0.55, Y, -0.8), ...P(F, door + 0.55, top, -0.7));
  // the dim shop behind: its floor, a back wall of shelves with dark shapes on them
  fbox(b, F, s0, s1, Y - 0.2, FL, -3.2, -0.2, 'tsFloor', { tint: [0.55, 0.42, 0.32], bevel: 0, collide: false });
  fbox(b, F, s0, s1, Y, Y + 3.3, -3.3, -3.2, 'tsPlasterOld', { tint: [0.45, 0.38, 0.3], bevel: 0, collide: false });
  for (const sd of [s0 - 0.05, s1]) fbox(b, F, sd, sd + 0.05, Y, Y + 3.3, -3.3, -0.2, 'tsPlasterOld', { tint: [0.45, 0.38, 0.3], bevel: 0, collide: false });
  fbox(b, F, s0, s1, Y + 3.25, Y + 3.3, -3.3, -0.2, 'tsPlasterOld', { tint: [0.4, 0.35, 0.3], bevel: 0, collide: false });
  for (const y of [Y + 0.9, Y + 1.5, Y + 2.1]) {
    fbox(b, F, s0 + 0.1, s1 - 0.1, y, y + 0.03, -3.2, -2.85, 'tsWood', { tint: TINTS.walnut, bevel: 0, collide: false, shadow: false });
    for (let k = 0; k < 7; k++) { const sc = s0 + 0.3 + k * ((s1 - s0 - 0.6) / 6), h = 0.12 + R() * 0.3; fbox(b, F, sc - 0.08, sc + 0.08, y + 0.03, y + 0.03 + h, -3.15, -2.95, 'tsGloss', { tint: [0.3 + R() * 0.3, 0.25 + R() * 0.2, 0.2], bevel: 0.01, collide: false, shadow: false }); }
  }
  // a grandfather clock and a gilt mirror against the back wall, seen past the displays
  fbox(b, F, o.c - 1.3, o.c - 0.85, Y, Y + 2.1, -3.2, -2.85, 'tsWood', { tint: TINTS.walnut, bevel: 0.015, collide: false });
  const cf = P(F, o.c - 1.075, Y + 1.75, -2.84);
  b.add(new THREE.CircleGeometry(0.15, 20).rotateY(-Math.PI / 2).translate(...cf), 'tsGloss', { tint: TINTS.ivory, collide: false, proxy: false });
  fbox(b, F, o.c + 0.7, o.c + 1.4, Y + 1.0, Y + 2.2, -3.2, -3.16, 'goldWorn', { bevel: 0.01, collide: false });
  fbox(b, F, o.c + 0.78, o.c + 1.32, Y + 1.08, Y + 2.12, -3.16, -3.15, b.mats.mirrorFoxed ? 'mirrorFoxed' : 'tsGloss', { bevel: 0, collide: false, tint: [0.55, 0.55, 0.5] });
  // ---- the north window: the diving helmet, a trophy cup, medals on velvet
  const [a0, c0] = panes[0], [a1, c1] = panes[1];
  const helm = P(F, (a0 + c0) / 2 - 0.1, Y + 0.84, -0.8);
  divingHelmet(b, helm[0], helm[1], helm[2]);
  trophy(b, ...P(F, a0 + 0.3, Y + 0.64, -0.45), 0.42);
  trophy(b, ...P(F, c0 - 0.25, Y + 0.84, -0.82), 0.3);
  const tray = P(F, (a0 + c0) / 2 + 0.25, Y + 0.64, -0.42);
  b.box(tray[0] - 0.16, tray[1], tray[2] - 0.22, tray[0] + 0.16, tray[1] + 0.03, tray[2] + 0.22, 'tsCloth', { tint: [0.45, 0.08, 0.1], bevel: 0.01, collide: false });
  for (let k = 0; k < 6; k++) cyl(b, tray[0] - 0.08 + (k % 2) * 0.16, tray[1] + 0.03, tray[2] - 0.15 + Math.floor(k / 2) * 0.15, 0.03, 0.006, k % 3 ? 'brassWorn' : 'goldWorn', { seg: 12, collide: false });
  // ---- the south window: a gramophone, a candelabrum, a mantel clock, a violin case
  const gp = P(F, (a1 + c1) / 2, Y + 0.84, -0.8);
  gramophone(b, gp[0], gp[1], gp[2]);
  const cd = P(F, a1 + 0.3, Y + 0.64, -0.45);
  b.add(lathe([[0, 0], [0.09, 0], [0.08, 0.02], [0.02, 0.05], [0.025, 0.2], [0.015, 0.35], [0.03, 0.38], [0, 0.4]], 10).translate(...cd), 'brassWorn', { collide: false, proxy: false });
  for (const dz of [-0.12, 0.12]) { b.add(new THREE.TorusGeometry(0.12, 0.008, 4, 10, Math.PI).rotateY(Math.PI / 2).translate(cd[0], cd[1] + 0.3, cd[2] + dz * 0), 'brassWorn', { collide: false, proxy: false }); cyl(b, cd[0], cd[1] + 0.3, cd[2] + dz, 0.012, 0.14, 'tsGloss', { seg: 6, collide: false, tint: TINTS.ivory }); }
  const mc = P(F, c1 - 0.3, Y + 0.64, -0.45);
  b.box(mc[0] - 0.08, mc[1], mc[2] - 0.14, mc[0] + 0.08, mc[1] + 0.26, mc[2] + 0.14, 'tsWood', { tint: TINTS.walnut, bevel: 0.015, collide: false });
  b.add(new THREE.CircleGeometry(0.075, 16).rotateY(-Math.PI / 2).translate(mc[0] - 0.081, mc[1] + 0.15, mc[2]), 'tsGloss', { tint: TINTS.ivory, collide: false, proxy: false });
  b.obox(...P(F, (a1 + c1) / 2 + 0.2, Y + 0.7, -0.35), 0.24, 0.1, 0.75, 0.3, 'tsWood', { collide: false });
  // old photographs and a programme propped among them
  const ph = P(F, c0 - 0.3, Y + 0.84 + 0.13, -0.95);
  printed(b, 'photo.facade1912', { pos: ph, normal: [-0.95, 0, 0.3], size: [0.3, 0.24], seed: 6 });
  printed(b, 'programme.cover', { pos: P(F, a1 + 0.55, Y + 0.64 + 0.105, -0.5), normal: [-0.9, 0.2, -0.3], size: [0.148, 0.21], seed: 7 });
  printed(b, 'photo.orchestra1958', { pos: P(F, c1 - 0.45, Y + 0.84 + 0.1, -0.95), normal: [-0.95, 0, -0.25], size: [0.24, 0.18], seed: 8 });
  // price tags on strings, and the dust on the glass's inside
  for (let k = 0; k < 6; k++) { const pa = k < 3 ? a0 : a1, pc = k < 3 ? c0 : c1; fbox(b, F, pa + 0.2 + R() * (pc - pa - 0.4), 0, Y + 0.66, Y + 0.665, -0.35 - R() * 0.5, -0.3, 'tsPaper', { tint: [1.05, 1.0, 0.9], bevel: 0, collide: false, shadow: false }); }
}
// A copper and brass diving helmet of the old kind: the bonnet with three round ports, the corselet
// it bolts onto, the air fitting at the back.
function divingHelmet(b, x, y, z) {
  b.add(lathe([[0.0, 0], [0.24, 0.0], [0.25, 0.03], [0.2, 0.1], [0.16, 0.14], [0.0, 0.14]], 14).translate(x, y, z), 'brassWorn', { collide: false, proxy: false });       // corselet
  ball(b, x, y + 0.3, z, 0.17, 'brassWorn', { seg: 16 });
  for (const [ax, az] of [[-1, 0], [0, -1], [0, 1]]) {
    const cx = x + ax * 0.16, cz = z + az * 0.16, cy = y + 0.3;
    const rot = ax ? [0, Math.PI / 2, 0] : [0, 0, 0];
    b.shape(new THREE.TorusGeometry(0.055, 0.014, 6, 16), 'brassWorn', { pos: [cx, cy, cz], rot, collide: false, proxy: false });
    b.shape(new THREE.CircleGeometry(0.05, 14), 'glass', { pos: [cx + ax * 0.005, cy, cz + az * 0.005], rot: ax ? [0, -Math.PI / 2 * ax, 0] : [0, az > 0 ? 0 : Math.PI, 0], uv: 'keep', collide: false, proxy: false });
  }
  cyl(b, x + 0.14, y + 0.38, z, 0.025, 0.08, 'brassWorn', { seg: 8, collide: false });
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; ball(b, x + Math.cos(a) * 0.2, y + 0.12, z + Math.sin(a) * 0.2, 0.012, 'tsMetal', { seg: 6, tint: TINTS.iron }); }
}
// a trophy cup on its plinth (h: total height)
function trophy(b, x, y, z, h) {
  const k = h / 0.4;
  b.box(x - 0.06 * k, y, z - 0.06 * k, x + 0.06 * k, y + 0.07 * k, z + 0.06 * k, 'tsWood', { tint: [0.12, 0.08, 0.06], bevel: 0.006, collide: false });
  b.add(lathe([[0, 0], [0.04, 0], [0.012, 0.05], [0.01, 0.12], [0.03, 0.15], [0.075, 0.22], [0.085, 0.33], [0.078, 0.33], [0.07, 0.24], [0, 0.2]].map(([r, yy]) => [r * k, yy * k]), 14).translate(x, y + 0.07 * k, z), 'goldWorn', { collide: false, proxy: false });
  for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.035 * k, 0.006 * k, 4, 10, Math.PI).rotateZ(-Math.PI / 2 * s).translate(x, y + 0.34 * k, z + s * 0.085 * k).rotateY(0), 'goldWorn', { collide: false, proxy: false });
}
// a horn gramophone: the walnut case, the turntable, the arm and the flared brass horn
function gramophone(b, x, y, z) {
  b.box(x - 0.17, y, z - 0.17, x + 0.17, y + 0.16, z + 0.17, 'tsWood', { tint: TINTS.walnut, bevel: 0.012, collide: false });
  cyl(b, x, y + 0.16, z, 0.14, 0.012, 'tsGloss', { seg: 20, collide: false, tint: [0.05, 0.05, 0.05] });
  const horn = lathe([[0.012, 0], [0.02, 0.12], [0.045, 0.24], [0.1, 0.34], [0.2, 0.4], [0.24, 0.41]], 16);
  horn.rotateZ(-1.1).translate(x - 0.02, y + 0.24, z);
  b.add(horn, 'brassWorn', { collide: false, proxy: false });
  cyl(b, x + 0.1, y + 0.16, z + 0.1, 0.012, 0.1, 'brassWorn', { seg: 6, collide: false });
}

// A French window's balconette: a stone slab and a 1.0 m iron railing of bars and a rail.
function balconette(b, F, o, y0) {
  const s0 = o.c - o.w / 2 - 0.2, s1 = o.c + o.w / 2 + 0.2, y = y0 + o.sill;
  fbox(b, F, s0, s1, y - 0.15, y, 0, 0.45, 'tsStone', { tint: TINTS.stone, bevel: 0.02, collide: false });
  fbox(b, F, s0, s1, y + 0.95, y + 1.0, 0.38, 0.43, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false });
  fbox(b, F, s0, s1, y + 0.08, y + 0.11, 0.38, 0.43, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false });
  for (let s = s0 + 0.06; s < s1 - 0.03; s += 0.12) fbox(b, F, s - 0.01, s + 0.01, y, y + 0.96, 0.395, 0.415, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false, shadow: false });
  for (const s of [s0, s1 - 0.04]) fbox(b, F, s, s + 0.04, y, y + 1.0, 0.0, 0.43, 'tsMetal', { tint: TINTS.bottleGreen, bevel: 0, collide: false, shadow: false });
}

// The roofs: red tiles pitched to a ridge along the row, chimneys on the party walls.
function roofs(b) {
  b.region = 'high';
  const R = rng(17);
  const roof = (x0, x1, z0, z1, rise) => {
    const xm = (x0 + x1) / 2, yr = EAVES + rise, ov = 0.35;
    for (const [xa, xb] of [[x0 - ov, xm], [x1 + ov, xm]]) {
      const ya = EAVES - ov * (rise / ((x1 - x0) / 2)), g = new THREE.BufferGeometry();
      const p = [xa, ya, z0 - 0.3, xb, yr, z0 - 0.3, xb, yr, z1 + 0.3, xa, ya, z0 - 0.3, xb, yr, z1 + 0.3, xa, ya, z1 + 0.3];
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
      if (g.attributes.normal.array[1] < 0) { const q = p.slice(); for (let i = 0; i < q.length; i += 9) for (let k = 0; k < 3; k++) { const tt = q[i + 3 + k]; q[i + 3 + k] = q[i + 6 + k]; q[i + 6 + k] = tt; } g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.computeVertexNormals(); }
      b.add(g, 'roofTiles', { collide: true });
      // the underside of the eaves (seen from the square)
      b.add(g.clone().translate(0, -0.12, 0).scale(1, 1, 1), 'tsWood', { collide: false, tint: [0.45, 0.4, 0.35], proxy: false });
    }
    // the gable ends: triangles of plaster
    for (const z of [z0, z1]) {
      const s = new THREE.Shape([new THREE.Vector2(x0, EAVES), new THREE.Vector2(x1, EAVES), new THREE.Vector2(xm, yr)]);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false }).translate(0, 0, z === z0 ? z0 : z1 - 0.4);
      b.add(g, 'tsPlaster', { tint: TINTS.ochre, collide: false });
    }
    b.box(x0 - 0.05, yr - 0.08, z0 - 0.35, x1 - (x1 - x0) / 2 + 0.12, yr + 0.12, z1 + 0.35, 'roofTiles', { collide: false, bevel: 0.03 });   // ridge tiles
    return yr;
  };
  roof(E.x0, 48, -50, -42, 4.5);
  roof(E.x0, PT.x1, PT.z0, PT.z1, 3.0);
  // chimney stacks on the party walls, with their pots; a 1970s TV aerial on one
  for (const [x, z, h] of [[39, -46, 5.6], [44, -46, 5.0], [38, -42, 4.6], [36, -35.6, 3.6]]) {
    b.box(x - 0.45, EAVES, z - 0.3, x + 0.45, EAVES + h, z + 0.3, 'tsPlaster', { tint: [0.75, 0.62, 0.5], bevel: 0.02, collide: false });
    b.box(x - 0.52, EAVES + h, z - 0.36, x + 0.52, EAVES + h + 0.12, z + 0.36, 'tsStone', { tint: TINTS.stoneDark, collide: false });
    for (const dx of [-0.22, 0.22]) cyl(b, x + dx, EAVES + h + 0.12, z, 0.1, 0.45 + R() * 0.2, 'tsPlasterOld', { seg: 8, collide: false, tint: [0.75, 0.45, 0.32] });
  }
  cyl(b, 39.3, EAVES + 5.7, -46, 0.02, 2.4, 'tsMetal', { seg: 5, collide: false, tint: TINTS.iron });
  for (let i = 0; i < 5; i++) b.box(39.3 - 0.5 + i * 0.06, EAVES + 7.6 - i * 0.05, -46.01, 39.3 - 0.48 + i * 0.06, EAVES + 7.62 - i * 0.05, -45.99, 'tsMetal', { collide: false, tint: TINTS.iron, bevel: 0 });
  b.box(38.8, EAVES + 7.62, -46.02, 39.9, EAVES + 7.66, -45.98, 'tsMetal', { collide: false, tint: TINTS.iron, bevel: 0 });
  b.region = 'low';
}

// Pâtisserie Lamourette: a front of green glazed tiles with gold letters, the big window of cakes,
// the door where Théo leans, a striped awning; inside, the counter and its glass case, shelves of
// boxes, the bakehouse behind (x 40..42) with its oven and flour sacks. Clean and lit.
function patisserieShop(b) {
  b.region = 'low';
  const F = face('z', E.x0, -1), door = PT.door[2], z0 = PT.z0, z1 = PT.z1;
  const tile = TINTS.tileGreen;
  // tile pilasters and stall riser, gold-lettered fascia, cornice
  for (const [a, c] of [[z0, z0 + 0.45], [z1 - 0.45, z1]]) fbox(b, F, a, c, Y, Y + 3.55, -0.02, 0.1, 'tsTile', { tint: tile, bevel: 0.012 });
  fbox(b, F, z0 + 0.45, z1 - 0.45, Y + 2.85, Y + 3.45, -0.05, 0.1, 'tsTile', { tint: [0.18, 0.4, 0.3], bevel: 0.012, collide: false });
  fbox(b, F, z0, z1, Y + 3.45, Y + 3.58, -0.02, 0.18, 'tsStone', { tint: TINTS.stone, bevel: 0.015, collide: false });
  signLetters(b, F, 'PÂTISSERIE LAMOURETTE', (z0 + z1) / 2, Y + 3.15, { height: 0.26, d: 0.105 });
  const wins = [[z0 + 0.45, door - 0.65], [door + 0.65, z1 - 0.45]];
  for (const [a, c] of wins) {
    fbox(b, F, a, c, Y, Y + 0.7, -0.15, 0.05, 'tsTile', { tint: tile, bevel: 0.01 });
    fbox(b, F, a, c, Y + 0.7, Y + 0.78, -0.15, 0.08, 'tsStone', { tint: TINTS.stone, bevel: 0.01, collide: false });
    const g = new THREE.PlaneGeometry(c - a, 2.0);
    b.shape(g, 'glass', { pos: P(F, (a + c) / 2, Y + 1.78, -0.1), rot: [0, -Math.PI / 2, 0], uv: 'keep', collide: false, proxy: false });
    for (const s of [a, c - 0.06]) fbox(b, F, s, s + 0.06, Y + 0.78, Y + 2.85, -0.14, -0.04, 'tsWood', { tint: TINTS.shopGreen, bevel: 0, collide: false });
    fbox(b, F, a, c, Y + 2.3, Y + 2.36, -0.14, -0.06, 'tsWood', { tint: TINTS.shopGreen, bevel: 0, collide: false });
    b.solid(...P(F, a, Y, -0.15), ...P(F, c, Y + 2.85, -0.05));
    // the display: tiered stands of cakes behind the glass
    windowDisplay(b, F, a, c);
  }
  // the door frame (the door stands open: Théo leans in it)
  for (const s of [door - 0.65, door + 0.55]) fbox(b, F, s, s + 0.1, Y, Y + 2.85, -0.15, 0.02, 'tsWood', { tint: TINTS.shopGreen, bevel: 0.01 });
  fbox(b, F, door - 0.55, door + 0.55, Y + 2.5, Y + 2.85, -0.15, 0.02, 'tsWood', { tint: TINTS.shopGreen, bevel: 0.01, collide: false });
  fbox(b, F, door - 0.55, door + 0.55, Y, Y + 0.04, -0.3, 0.1, 'tsStone', { tint: TINTS.stoneDark, bevel: 0, collide: false });   // the step, floury
  b.box(E.x0 + 0.1, Y, door + 0.55, E.x0 + 0.15, Y + 2.48, door + 0.55 + 0.9, 'tsWood', { tint: TINTS.shopGreen, collide: false });   // the leaf, swung in
  // the awning: green and cream canvas on its iron arms, out over the windows
  const aw0 = Y + 3.0, aw1 = Y + 2.35, out = 1.5;
  const strip = (a, c, tint) => {
    const g = new THREE.BufferGeometry(), A = P(F, a, aw0, 0.05), B = P(F, c, aw0, 0.05), C = P(F, c, aw1, out), D = P(F, a, aw1, out);
    g.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...C, ...B, ...A, ...D, ...C], 3)); g.computeVertexNormals();
    if (g.attributes.normal.array[1] < 0) g.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...B, ...C, ...A, ...C, ...D], 3));
    g.computeVertexNormals();
    b.add(g, 'tsCloth', { tint, collide: false, proxy: false });
    const g2 = g.clone(); const p = g2.attributes.position.array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const tt = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = tt; }
    g2.computeVertexNormals(); b.add(g2, 'tsCloth', { tint: tint.map((v) => v * 0.7), collide: false, proxy: false });
    fbox(b, F, a, c, aw1 - 0.22, aw1, out - 0.01, out + 0.01, 'tsCloth', { tint, collide: false, bevel: 0 });    // the valance
  };
  const n = 12;
  for (let i = 0; i < n; i++) { const a = z0 + 0.3 + ((z1 - z0 - 0.6) * i) / n, c = z0 + 0.3 + ((z1 - z0 - 0.6) * (i + 1)) / n; strip(a, c, i % 2 ? [1.25, 1.18, 1.0] : [0.32, 0.55, 0.4]); }
  for (const s of [z0 + 0.35, z1 - 0.35]) b.box(...P(F, s - 0.015, aw1 - 0.02, 0), ...P(F, s + 0.015, aw0, out), 'tsMetal', { collide: false, tint: TINTS.bottleGreen, bevel: 0 });
  // inside: floor, walls, ceiling
  const ix0 = E.x0 + 0.1, ix1 = 39.85, iz0 = z0 + 0.25, iz1 = z1 - 0.25;
  b.box(E.x0 - 0.2, Y - 0.3, z0, PT.x1, FL, z1, 'tsTile', { tint: TINTS.tileCream, bevel: 0 });
  b.box(E.x0, 3.25, z0, PT.x1, 3.3, z1, 'tsPlasterOld', { collide: false, bevel: 0, tint: [1.05, 1.0, 0.92] });
  wall(b, face('x', iz0, 1), ix0, PT.x1, Y, 3.6, 0.25, 'tsPlaster', [], { tint: TINTS.cream });       // (inside faces of the party walls)
  wall(b, face('x', iz1, -1), ix0, PT.x1, Y, 3.6, 0.25, 'tsPlaster', [], { tint: TINTS.cream });
  // the bakehouse partition with its doorway, and the bakehouse itself
  wall(b, face('z', ix1, -1), iz0, iz1, Y, 3.25, 0.15, 'tsTile', [{ c: -36.4, w: 0.9, h: 2.2 }], { tint: TINTS.tileWhite });
  // the counter: a glass case on a wooden base, the till, the scales, the cake boxes
  b.box(37.4, FL, -41.2, 38.0, FL + 0.85, -36.6, 'tsWood', { tint: TINTS.oak, bevel: 0.015 });
  b.box(37.35, FL + 0.85, -41.25, 38.05, FL + 0.9, -36.55, 'tsStone', { tint: [1.08, 1.06, 1.02], bevel: 0.01, collide: false });
  b.box(37.4, FL + 0.9, -41.2, 37.98, FL + 1.25, -38.8, 'glass', { collide: false, bevel: 0 });
  for (let i = 0; i < 5; i++) cake(b, 37.7, FL + 0.9, -41.0 + i * 0.45, i);
  b.box(37.5, FL + 0.9, -37.6, 37.9, FL + 1.12, -37.2, 'tsGloss', { tint: [0.55, 0.45, 0.35], collide: false, bevel: 0.01 });   // the till
  radio(b, 39.55, FL + 1.55, -40.6, -Math.PI / 2, [0.55, 0.2, 0.15]);
  flowers(b, 37.7, FL + 0.9, -36.85, { seed: 21, head: [1.2, 0.4, 0.45] });
  // shelves on the back wall: cake boxes tied with ribbon, bread
  for (const y of [FL + 1.0, FL + 1.5, FL + 2.0]) {
    b.box(39.4, y, -41.6, 39.85, y + 0.03, -38.6, 'tsWood', { tint: TINTS.oak, bevel: 0, collide: false });
    for (let i = 0; i < 4; i++) b.box(39.45, y + 0.03, -41.5 + i * 0.7, 39.8, y + 0.2, -41.15 + i * 0.7, 'tsPaper', { tint: [1.1, 1.0, 0.95], collide: false, bevel: 0.005 });
  }
  // the bakehouse: the brick oven, a kneading trough, flour sacks
  b.box(40.2, FL, -41.7, 41.6, FL + 1.6, -39.8, 'tsPlasterOld', { tint: [0.6, 0.35, 0.25], bevel: 0.03 });
  b.box(40.2, FL + 0.7, -40.9, 40.22, FL + 1.1, -40.5, 'tsMetal', { tint: [0.2, 0.2, 0.2], collide: false, bevel: 0 });
  for (let i = 0; i < 3; i++) b.box(40.3 + (i % 2) * 0.1, FL + i * 0.22, -36.2 - i * 0.04, 40.85 + (i % 2) * 0.1, FL + 0.22 + i * 0.22, -35.6 - i * 0.04, 'tsCloth', { tint: [1.3, 1.25, 1.1], collide: i === 0, bevel: 0.04 });
  b.lamp(36.5, 3.25, -38.5, { drop: 0.55, r: 0.14, group: 'shops', id: 'patisserie', power: 16, range: 8, color: 0xffc27a });
  // flour on the step and a cake-box tower by the door: Théo's place
  stain(b, [E.x0 - 0.35, Y + 0.002, door], [0, 1, 0], 0.9, 0.6, 'blotch', { tint: [2.6, 2.5, 2.3] });   // flour
}
function windowDisplay(b, F, a, c) {
  const R = rng(Math.round(a * 10));
  fbox(b, F, a + 0.05, c - 0.05, Y + 0.78, Y + 0.82, -0.75, -0.15, 'tsCloth', { tint: [1.25, 1.2, 1.1], collide: false, bevel: 0 });
  const n = Math.max(1, Math.floor((c - a) / 0.5));
  for (let i = 0; i < n; i++) {
    const s = a + ((c - a) * (i + 0.5)) / n, tier = i % 2 ? 0.3 : 0;
    const p = P(F, s, Y + 0.82, -0.45);
    if (tier) cyl(b, p[0], p[1], p[2], 0.03, tier, 'tsGloss', { seg: 8, collide: false, tint: [1.1, 1.05, 1.0] });
    cyl(b, p[0], p[1] + tier, p[2], 0.17, 0.015, 'tsGloss', { seg: 16, collide: false, tint: [1.1, 1.05, 1.0] });
    cake(b, p[0], p[1] + tier + 0.015, p[2], Math.floor(R() * 5));
  }
}
// a cake: a round layered cake (bains-de-mousse: pale mousse, a glaze, a berry on top)
function cake(b, x, y, z, kind) {
  const tints = [[1.2, 0.95, 0.75], [0.55, 0.3, 0.2], [1.25, 0.85, 0.85], [1.2, 1.15, 0.95], [0.95, 0.65, 0.35]];
  const r = 0.1 + (kind % 3) * 0.02, h = 0.07 + (kind % 2) * 0.03;
  cyl(b, x, y, z, r, h, 'tsGloss', { seg: 14, collide: false, tint: tints[kind % 5] });
  cyl(b, x, y + h, z, r * 0.98, 0.012, 'tsGloss', { seg: 14, collide: false, tint: kind % 2 ? [0.3, 0.12, 0.08] : [1.3, 1.25, 1.15] });
  ball(b, x, y + h + 0.025, z, 0.018, 'tsGloss', { seg: 6, tint: [0.7, 0.05, 0.08] });
}

// The yard behind the pâtisserie: walls, the gate off the east road (one leaf standing open), the
// flags, Théo's bicycle, flour sacks, bread trays drying, a washing line.
function yard(b) {
  b.region = 'low';
  const Yd = PT.yard, R = rng(29);
  b.box(Yd.x0, Y - 0.3, Yd.z0, Yd.x1, Y + 0.01, Yd.z1, 'tsLead', { tint: [0.85, 0.8, 0.72], bevel: 0 });
  const H = 2.4;
  const FSo = face('x', Yd.z1, 1), FE = face('z', Yd.x1, 1), FNo = face('x', Yd.z0, -1);
  const gate = { c: Yd.gate[0], w: 1.7, h: 2.1 };
  wall(b, FSo, Yd.x0, Yd.x1, Y, Y + H, 0.3, 'tsPlasterOld', [gate], { tint: TINTS.ochre });
  wall(b, FE, Yd.z0, Yd.z1, Y, Y + H, 0.3, 'tsPlasterOld', [], { tint: TINTS.ochre });
  wall(b, FNo, 48, Yd.x1, Y, Y + H, 0.3, 'tsPlasterOld', [], { tint: TINTS.ochre });
  // copings
  b.box(Yd.x0, Y + H, Yd.z1 - 0.34, Yd.x1 + 0.04, Y + H + 0.08, Yd.z1 + 0.04, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.01 });
  b.box(Yd.x1 - 0.34, Y + H, Yd.z0, Yd.x1 + 0.04, Y + H + 0.08, Yd.z1, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.01 });
  // the gate: two planked leaves; the west one shut, the east one standing open into the yard
  const g0 = gate.c - gate.w / 2, g1 = gate.c + gate.w / 2, lw = gate.w / 2;
  b.box(g0, Y + 0.05, Yd.z1 - 0.2, g0 + lw, Y + 2.0, Yd.z1 - 0.16, 'tsWood', { tint: TINTS.shutterGreen });
  b.box(g1 - 0.05, Y + 0.05, Yd.z1 - 0.2 - lw, g1 - 0.01, Y + 2.0, Yd.z1 - 0.2, 'tsWood', { tint: TINTS.shutterGreen });
  for (const y of [Y + 0.3, Y + 1.7]) b.box(g0 + 0.05, y, Yd.z1 - 0.24, g0 + lw - 0.05, y + 0.1, Yd.z1 - 0.2, 'tsWood', { tint: TINTS.shutterGreen, collide: false, bevel: 0 });
  // Théo's things: bicycle on the east wall, sacks, bread trays, a bin, plants
  bicycle(b, Yd.x1 - 0.45, Y, -38.4, 0, 1, { tint: [0.55, 0.1, 0.08], lean: -0.12 });
  for (let i = 0; i < 6; i++) b.box(48.4 + (i % 3) * 0.55, Y + Math.floor(i / 3) * 0.25, -41.7, 48.9 + (i % 3) * 0.55, Y + 0.25 + Math.floor(i / 3) * 0.25, -41.3, 'tsCloth', { tint: [1.3, 1.25, 1.1], bevel: 0.05 });
  for (let i = 0; i < 4; i++) b.box(46.6, Y + 0.02 + i * 0.12, -41.75, 47.6, Y + 0.04 + i * 0.12, -41.25, 'tsWood', { tint: TINTS.pine, collide: i === 0, bevel: 0 });
  cyl(b, 44.2, Y, -41.5, 0.28, 0.75, 'tsMetal', { seg: 12, tint: [0.5, 0.5, 0.48] });
  for (const [x, z] of [[49.4, -35.8], [44.0, -35.6]]) { cyl(b, x, Y, z, 0.2, 0.34, 'tsPlasterOld', { seg: 12, tint: [0.7, 0.4, 0.3] }); ball(b, x, Y + 0.5, z, 0.25, 'leaf', { seg: 8 }); }
  cyl(b, 49.6, Y, -41.6, 0.025, 2.1, 'tsMetal', { seg: 5, tint: TINTS.iron, collide: false });
  cyl(b, 43.2, Y, -35.4, 0.025, 2.1, 'tsMetal', { seg: 5, tint: TINTS.iron, collide: false });
  const line = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(49.6, Y + 2.05, -41.6), new THREE.Vector3(46.4, Y + 1.85, -38.5), new THREE.Vector3(43.2, Y + 2.05, -35.4)]), 10, 0.004, 3);
  b.add(line, 'tsGloss', { tint: [0.9, 0.9, 0.9], collide: false, proxy: false });
  // what was left on the line: a linen sheet folded over it, a faded blue tea towel, a vest and a
  // floor cloth, each hanging from the line where it sags, gone stiff and limp with years of
  // weather. (Flat white squares read as blank paper from the yard.)
  const lineAt = (t) => { const a = Math.min(t, 1 - t) * 2; return [49.6 - t * 6.4, Y + 1.85 + 0.2 * (1 - a) ** 2, -41.6 + t * 6.2]; };
  const ITEMS = [
    { t: 0.22, w: 0.9, h: 0.95, tint: [0.86, 0.83, 0.74], sag: 0.06, curl: 0.05 },   // linen sheet, folded over the line
    { t: 0.41, w: 0.48, h: 0.62, tint: [0.44, 0.52, 0.64], sag: 0.03, curl: 0.03, stripe: [0.7, 0.32, 0.28] },   // tea towel, a red stripe
    { t: 0.56, w: 0.46, h: 0.66, tint: [0.78, 0.76, 0.7], sag: 0.04, curl: 0.06, vest: true },   // a vest by its shoulders
    { t: 0.7, w: 0.4, h: 0.4, tint: [0.5, 0.45, 0.38], sag: 0.02, curl: 0.08 },    // a grey floor cloth
  ];
  const L = Math.hypot(6.4, 6.2), ux = -6.4 / L, uz = 6.2 / L, px = -uz, pz = ux;   // along the line, and across it
  const ang = Math.atan2(uz, ux);
  for (const it of ITEMS) {
    const [cx, cy, cz] = lineAt(it.t), nx = 14, ny = 10;
    const pt = (i, j) => {
      const u = i / nx - 0.5, v = j / ny;   // u across the cloth, v from the line (0) down to the hem (1)
      const narrow = it.vest && v > 0.12 ? 0.78 : 1;   // a vest: the arm holes taken in below the straps
      const droop = it.sag * (1 - (2 * u) ** 2) * v + 0.02 * Math.sin(u * 9 + it.t * 30) * v;
      const out = it.curl * v * v * Math.sin(u * 5 + it.t * 17) + 0.015 * Math.sin(v * 7 + u * 4);
      return [cx + ux * u * it.w * narrow + px * out, cy - v * it.h - droop, cz + uz * u * it.w * narrow + pz * out];
    };
    // one band of rows (j0..j1) of the cloth, both sides: a cloth has two, the kit draws one per face
    const band = (j0, j1, tint) => {
      for (const side of [0, 1]) {
        const pos = [], uv = [];
        for (let i = 0; i < nx; i++) for (let j = j0; j < j1; j++) {
          const q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)], quv = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
          for (const k of side ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { pos.push(...q[k]); uv.push(quv[k][0] / nx * it.w, quv[k][1] / ny * it.h); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
        b.add(g, 'tsCloth', { tint: side ? tint.map((c) => c * 0.88) : tint, uv: 'keep', collide: false, proxy: false });
      }
    };
    if (it.stripe) { band(0, 8, it.tint); band(8, 9, it.stripe); band(9, ny, it.tint); } else band(0, ny, it.tint);
    // two wooden pegs on the line
    for (const k of [-0.42, 0.42]) b.obox(cx + ux * k * it.w, cy + 0.01, cz + uz * k * it.w, 0.018, 0.08, 0.018, -ang, 'tsWood', { tint: [0.62, 0.54, 0.42], collide: false, bevel: 0, shadow: false });
  }
  void R;
}

// The outside stair (town.backStair): iron stringers bolted to the back wall, 25 timber treads,
// the landing at the flat's door. Treads 1 and 2 have rotted away; tread 3 hangs from its wall
// bracket. You walk on an invisible ramp from tread 4 up (as on every stair in the game), and
// tread 4 itself is a flat block: the ledge you pull yourself onto.
export const STAIR = (() => {
  const S = PT.stair, steps = [];
  for (let i = 1; i <= S.risers; i++) {
    const zf = S.zFoot - (i - 1) * S.going;              // the riser's line (the tread's front)
    steps.push({ i, y: Y + i * S.rise, z0: zf - S.going, z1: zf });
  }
  return { ...S, steps };
})();
function backStair(b) {
  b.region = 'low';
  const S = STAIR, x0 = S.x0, x1 = S.x1, land = S.landing;
  const steps = S.steps.slice(0, S.risers - 1);           // the 25th riser arrives at the landing
  // stringers: two iron channels from the yard to the landing (decoration: the treads are what you
  // stand on). The outer one stops above the rotten treads; the wall one runs to the ground.
  const sl = (S.rise / S.going), zTop = land.z1, yTop = land.y;
  const stringer = (x, zFrom) => {
    const yFrom = yTop - (zFrom - zTop) * sl, L = Math.hypot(zFrom - zTop, yTop - yFrom);
    const g = new THREE.BoxGeometry(0.06, 0.22, L).rotateX(Math.atan2(yTop - yFrom, zFrom - zTop)).translate(x, (yFrom + yTop) / 2 - 0.16, (zFrom + zTop) / 2);
    b.add(g, 'tsMetal', { tint: TINTS.bottleGreen, collide: false });
  };
  stringer(x0 + 0.06, S.zFoot + 0.05);
  stringer(x1 - 0.03, S.steps[3].z1 + 0.2);
  // treads
  steps.forEach((s) => {
    if (s.i <= 2) {
      // rotted away: only a stump of the bracket on the wall
      b.box(x0, s.y - 0.1, s.z0 + 0.05, x0 + 0.08, s.y - 0.04, s.z0 + 0.15, 'tsMetal', { tint: [0.35, 0.22, 0.15], collide: false, bevel: 0 });
      return;
    }
    if (s.i === 3) {
      // broken: hangs from its wall bracket, the outer end down at a steep angle
      const g = new THREE.BoxGeometry(x1 - x0 - 0.05, 0.045, S.going + 0.03).translate((x1 - x0) / 2, -0.02, 0);
      g.rotateZ(-0.95); g.rotateY(0.12); g.translate(x0 + 0.04, s.y - 0.02, (s.z0 + s.z1) / 2);
      b.add(g, 'tsWood', { tint: [0.55, 0.45, 0.35], collide: false });
      b.box(x0, s.y - 0.1, s.z0 + 0.05, x0 + 0.1, s.y - 0.03, s.z0 + 0.15, 'tsMetal', { tint: [0.35, 0.22, 0.15], collide: false, bevel: 0 });
      return;
    }
    b.box(x0 + 0.02, s.y - 0.045, s.z0 - 0.02, x1 - 0.01, s.y, s.z1, 'tsWood', { tint: s.i === 4 ? [0.62, 0.52, 0.42] : [0.72, 0.62, 0.5], collide: false, bevel: 0.008 });
    b.box(x0, s.y - 0.1, s.z0 + 0.03, x0 + 0.08, s.y - 0.045, s.z1 - 0.03, 'tsMetal', { tint: TINTS.bottleGreen, collide: false, bevel: 0 });
  });
  // the landing, its railing, the posts and handrail of the flight
  b.box(x0, land.y - 0.12, land.z0, x1, land.y, land.z1, 'tsWood', { tint: [0.72, 0.62, 0.5], bevel: 0.008 });
  b.box(x1 - 0.06, land.y - 0.4, land.z0 + 0.1, x1 - 0.02, land.y - 0.12, land.z1 - 0.1, 'tsMetal', { tint: TINTS.bottleGreen, collide: false, bevel: 0 });
  const rail = [];
  for (const s of steps) if (s.i >= 4 && (s.i - 4) % 3 === 0) rail.push(s);
  for (const s of rail) b.box(x1 - 0.05, s.y, (s.z0 + s.z1) / 2 - 0.02, x1 - 0.01, s.y + 0.9, (s.z0 + s.z1) / 2 + 0.02, 'tsMetal', { tint: TINTS.bottleGreen, collide: false, bevel: 0 });
  for (const z of [land.z0 + 0.05, land.z1 - 0.05]) b.box(x1 - 0.05, land.y, z - 0.02, x1 - 0.01, land.y + 1.0, z + 0.02, 'tsMetal', { tint: TINTS.bottleGreen, collide: false, bevel: 0 });
  // handrail: a bar along the slope and along the landing
  const s4 = steps[3], ya = s4.y + 0.9, za = (s4.z0 + s4.z1) / 2, yb = land.y + 0.95, zb = land.z1;
  const L = Math.hypot(za - zb, yb - ya);
  b.add(new THREE.BoxGeometry(0.04, 0.04, L).rotateX(Math.atan2(yb - ya, za - zb)).translate(x1 - 0.03, (ya + yb) / 2, (za + zb) / 2), 'tsMetal', { tint: TINTS.bottleGreen, collide: false });
  b.box(x1 - 0.05, land.y + 0.98, land.z0, x1 - 0.01, land.y + 1.02, land.z1, 'tsMetal', { tint: TINTS.bottleGreen, collide: false, bevel: 0 });
  // ---- what you collide with
  // tread 4: a flat block, its top 0.72 m over the yard (the mantle). It reaches a little under
  // tread 5 (0.34 m deep in all): pulling up, you need room to stand before the slope begins.
  const s4b = S.steps[3], zT = s4b.z1 - 0.34;
  b.solid(x0, s4b.y - 0.12, zT, x1, s4b.y, s4b.z1);
  // from there, a ramp up to the landing's edge
  const ramp = (a0, a1, b0, b1) => { const p = []; const tri = (u, v, w) => p.push(...u, ...v, ...w); tri(a0, a1, b1); tri(a0, b1, b0); return new Float32Array(p); };
  const A0 = [x0, s4b.y, zT], A1 = [x1, s4b.y, zT], B0 = [x0, land.y, land.z1], B1 = [x1, land.y, land.z1];
  b.col.push(ramp(A0, A1, B0, B1));
  // the underside, so you cannot stand inside the flight from below
  b.col.push(ramp([x0, s4b.y - 0.12, zT], [x1, s4b.y - 0.12, zT], [x0, land.y - 0.12, land.z1], [x1, land.y - 0.12, land.z1]));
  // the outer railing is solid (a wall to the handrail's height along the flight and the landing)
  const wallAlong = (ax, ay, az, bx, by, bz, h) => { const p = []; const q = (u, v, w) => p.push(...u, ...v, ...w); const a = [ax, ay, az], bb = [bx, by, bz], c = [bx, by + h, bz], d = [ax, ay + h, az]; q(a, bb, c); q(a, c, d); b.col.push(new Float32Array(p)); };
  wallAlong(x1, s4b.y, zT, x1, land.y, land.z1, 0.95);
  wallAlong(x1, land.y, land.z1, x1, land.y, land.z0, 1.0);
}

// Théo's kitchen in the flat above the shop (floor y 3.6): the old enamel range on the back wall
// with page 4 of the Sigh framed above it (the frame itself is town.shops.play.js's, so it can be
// taken down), the table under its oilcloth, the sink by the window onto the east road, the back
// door onto the landing. Present-day and tidy.
function kitchen(b) {
  b.region = 'high';
  const y = PT.flat, top = y + 3.5, R = rng(43);
  const xw = 38.6, xb = PT.backDoor[0], zN = PT.z0 + 0.12, zS = PT.z1 - 0.25;
  const tWall = 0.3;
  // the back wall (x 41.7..42) with the back door and a window; the south wall (z -35) with a window
  const FB = face('z', xb, 1);
  const bdoor = { c: PT.backDoor[2] + 0.05, w: 0.8, h: 2.2 }, bwin = { c: -36.2, w: 0.9, sill: 0.95, h: 1.4 };
  wall(b, FB, PT.z0, PT.z1, y, FLOORS[2], tWall, 'tsPlaster', [bdoor, bwin], { tint: TINTS.sage });
  houseWindow(b, FB, bwin, y, { depth: tWall, shutters: 'open', shutterTint: TINTS.shutterBrown, room: false, seed: 61 });
  // the back door stands open onto the landing
  // (hinged on the south jamb, swung in flat against the kitchen side of the wall's reveal)
  b.box(xb - tWall - 0.78, y + 0.01, bdoor.c + bdoor.w / 2 - 0.045, xb - tWall, y + 2.18, bdoor.c + bdoor.w / 2 - 0.005, 'tsWood', { tint: TINTS.shutterBrown, collide: false });
  b.box(xb - tWall - 0.74, y + 1.0, bdoor.c + bdoor.w / 2 - 0.08, xb - tWall - 0.68, y + 1.05, bdoor.c + bdoor.w / 2 - 0.045, 'brassWorn', { collide: false, bevel: 0 });
  for (let f = 2; f <= 3; f++) wall(b, FB, PT.z0, PT.z1, FLOORS[f], FLOORS[f + 1], tWall, 'tsPlaster', [{ c: -38.5, w: 0.9, sill: 0.9, h: 1.5 }], { tint: TINTS.sage });
  for (let f = 2; f <= 3; f++) houseWindow(b, FB, { c: -38.5, w: 0.9, sill: 0.9, h: 1.5 }, FLOORS[f], { depth: tWall, shutters: f === 2 ? 'closed' : 'open', shutterTint: TINTS.shutterBrown, seed: 70 + f });
  wall(b, FB, PT.z0, PT.z1, FLOORS[4], EAVES, tWall, 'tsPlaster', [], { tint: TINTS.sage });
  gutter(b, FB, PT.z0, PT.z1, EAVES + 0.02);
  downpipe(b, FB, PT.z1 - 0.3, Y, EAVES);
  // the ground floor of the back wall (the bakehouse's), with a small barred window
  b.region = 'low';
  wall(b, FB, PT.z0, PT.z1, Y, y, tWall, 'tsPlasterOld', [{ c: -38.8, w: 0.8, sill: 1.3, h: 1.0 }], { tint: TINTS.sage });
  houseWindow(b, FB, { c: -38.8, w: 0.8, sill: 1.3, h: 1.0 }, Y, { depth: tWall, shutters: 'none', room: false, seed: 5 });
  b.region = 'high';
  // the south wall over the east road: shop floor (the bakehouse window), the kitchen's window, above
  const FS = face('x', PT.z1, 1);
  const kwin = { c: 40.3, w: 1.0, sill: 0.95, h: 1.5 };
  b.region = 'low';
  wall(b, FS, E.x0, PT.x1, Y, y, 0.5, 'tsPlasterOld', [{ c: 41.0, w: 0.9, sill: 1.2, h: 1.3 }], { tint: TINTS.sage });
  houseWindow(b, FS, { c: 41.0, w: 0.9, sill: 1.2, h: 1.3 }, Y, { depth: 0.5, shutters: 'none', room: false, seed: 6 });
  b.region = 'high';
  wall(b, FS, E.x0, PT.x1, y, FLOORS[2], 0.5, 'tsPlaster', [kwin, { c: 36.0, w: 1.0, sill: 0.95, h: 1.9 }], { tint: TINTS.sage });
  houseWindow(b, FS, kwin, y, { depth: 0.5, shutters: 'open', shutterTint: TINTS.shutterBrown, room: false, seed: 81, curtain: TINTS.curtainCream });
  houseWindow(b, FS, { c: 36.0, w: 1.0, sill: 0.95, h: 1.9 }, y, { depth: 0.5, shutters: 'closed', shutterTint: TINTS.shutterBrown, seed: 82 });
  for (const o of [kwin, { c: 36.0, w: 1.0, sill: 0.95, h: 1.9 }]) surround(b, FS, o, y, { mat: 'tsStone', scale: 0.6 });
  for (let f = 2; f <= 3; f++) {
    const ops = [{ c: 36.0, w: 1.0, sill: 0.9, h: 1.7 }, { c: 40.3, w: 1.0, sill: 0.9, h: 1.7 }];
    wall(b, FS, E.x0, PT.x1, FLOORS[f], FLOORS[f + 1], 0.5, 'tsPlaster', ops, { tint: TINTS.sage });
    for (const o of ops) { houseWindow(b, FS, o, FLOORS[f], { depth: 0.5, shutters: R() < 0.5 ? 'open' : 'closed', shutterTint: TINTS.shutterBrown, seed: 90 + f + o.c }); surround(b, FS, o, FLOORS[f], { mat: 'tsStone', scale: 0.6 }); }
  }
  wall(b, FS, E.x0, PT.x1, FLOORS[4], EAVES, 0.5, 'tsPlaster', [], { tint: TINTS.sage });
  cornice(b, { axis: 'x', face: PT.z1, f: 1, s0: E.x0, s1: PT.x1, y: EAVES - 0.42, profile: PROFILES.cornice.map(([a, c]) => [a * 1.15, c * 1.15]), mat: 'tsStone' });
  for (let f = 1; f <= 3; f++) b.box(E.x0, FLOORS[f] - 0.12, PT.z1, PT.x1, FLOORS[f] + 0.06, PT.z1 + 0.1, 'tsStone', { collide: false, bevel: 0.02 });
  // the kitchen: floor, ceiling, the partition (a closed door to the front room), the party wall
  b.box(xw, y - 0.35, zN - 0.25, xb, y, zS + 0.25, 'tsFloor', { tint: [0.95, 0.75, 0.55], bevel: 0 });
  b.box(E.x0, y - 0.35, PT.z0, xw, y - 0.01, PT.z1, 'tsPlasterOld', { tint: [0.8, 0.8, 0.8], bevel: 0, collide: true });     // the floor over the shop (front room, not entered)
  b.box(xw, top, zN, xb, top + 0.05, zS, 'tsPlasterOld', { collide: false, bevel: 0, tint: [1.0, 0.98, 0.92] });
  const FW = face('z', xw, -1);
  wall(b, FW, zN, zS, y, top, 0.12, 'tsPlaster', [{ c: -36.4, w: 0.85, h: 2.1 }], { tint: [1.0, 0.92, 0.75] });
  b.box(xw - 0.06, y, -36.4 - 0.42, xw - 0.02, y + 2.08, -36.4 + 0.42, 'tsWood', { tint: [0.9, 0.85, 0.75] });   // that door, shut
  b.box(xw - 0.1, y + 1.0, -36.4 + 0.3, xw - 0.06, y + 1.05, -36.4 + 0.36, 'brassWorn', { collide: false, bevel: 0 });
  wall(b, face('x', zN, 1), xw, xb - tWall, y, top, 0.12, 'tsPlaster', [], { tint: [1.0, 0.92, 0.75] });
  // wallpaper above a tiled splashback round the range
  b.box(xb - tWall - 0.02, y + 0.9, -38.8, xb - tWall, y + 1.6, -37.2, 'tsTile', { tint: TINTS.tileWhite, collide: false, bevel: 0 });
  // the range, back to the wall, under the framed page
  range(b, xb - tWall - 0.3, y, -38.0, -1, 0, { w: 1.05 });
  // the table and two chairs, the oilcloth, Théo's things
  b.box(39.3, y, -39.6, 40.5, y + 0.75, -38.4, 'tsWood', { tint: TINTS.pine, bevel: 0.01 });
  b.box(39.25, y + 0.75, -39.65, 40.55, y + 0.77, -38.35, 'tsCloth', { tint: [1.1, 0.55, 0.45], collide: false, bevel: 0 });
  for (const [cx, cz] of [[38.95, -39.0], [40.85, -39.1]]) {
    b.box(cx - 0.2, y + 0.44, cz - 0.2, cx + 0.2, y + 0.48, cz + 0.2, 'tsWood', { tint: TINTS.pine, collide: false });
    for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [0.17, 0.17], [-0.17, 0.17]]) b.box(cx + lx - 0.02, y, cz + lz - 0.02, cx + lx + 0.02, y + 0.44, cz + lz + 0.02, 'tsWood', { tint: TINTS.pine, collide: false, bevel: 0 });
    const bx = cx < 40 ? cx - 0.2 : cx + 0.18;
    b.box(bx, y + 0.48, cz - 0.2, bx + 0.02, y + 0.95, cz + 0.2, 'tsWood', { tint: TINTS.pine, collide: false, bevel: 0 });
  }
  kettle(b, xb - tWall - 0.55, y + 0.94, -37.75);
  mug(b, 39.6, y + 0.77, -39.2, [0.3, 0.45, 0.7]); mug(b, 40.1, y + 0.77, -38.7, [0.9, 0.85, 0.7]);
  flowers(b, 39.9, y + 0.77, -39.0, { seed: 33, head: [1.1, 0.95, 0.3] });
  radio(b, 39.0, y + 1.6, zN + 0.1, 0, [0.2, 0.35, 0.5]);
  b.box(38.7, y + 1.55, zN, 39.9, y + 1.58, zN + 0.25, 'tsWood', { tint: TINTS.pine, collide: false, bevel: 0 });   // a shelf on the party wall
  // the sink and its cupboard under the window, a dresser by the partition
  b.box(39.9, y, zS - 0.6, 41.3, y + 0.88, zS, 'tsWood', { tint: [0.85, 0.82, 0.72], bevel: 0.01 });
  b.box(40.1, y + 0.88, zS - 0.55, 40.9, y + 0.92, zS - 0.05, 'tsStone', { tint: [1.08, 1.06, 1.02], collide: false });
  b.box(38.7, y, zN + 0.05, 39.25, y + 2.0, zN + 1.3, 'tsWood', { tint: [0.6, 0.72, 0.68], bevel: 0.012 });
  for (let i = 0; i < 4; i++) cyl(b, 38.98, y + 1.15, zN + 0.25 + i * 0.27, 0.1, 0.01, 'tsGloss', { seg: 12, collide: false, tint: [1.05, 1.02, 0.95] });
  b.lamp(40.0, top, -38.4, { drop: 0.7, r: 0.15, group: 'shops', id: 'kitchen', power: 12, range: 7, color: 0xffc98a });
  printed(b, 'photo.postcard', { pos: [39.5, y + 1.55, zN + 0.005], normal: [0, 0, 1], size: [0.14, 0.09], seed: 12 });
  printed(b, 'photo.snapshot1977', { pos: [39.72, y + 1.5, zN + 0.005], normal: [0, 0, 1], size: [0.127, 0.089], seed: 13 });
  // the flat's floor over the bakehouse and the landing's threshold
  b.box(xb - tWall, y - 0.02, bdoor.c - bdoor.w / 2, xb + 0.02, y, bdoor.c + bdoor.w / 2, 'tsStone', { tint: TINTS.stoneDark, bevel: 0 });
  b.region = 'low';
}
