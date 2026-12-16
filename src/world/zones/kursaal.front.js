// The Kursaal's front of house: the steps up from the street, the portico on its four columns,
// the facade with three pairs of doors (the middle pair ajar), the vestibule of the 1958 refit
// (terrazzo with a compass rose, the glass-and-brass ticket kiosk, poster cases, the programme
// rack, the "Ce soir" board), and the grand foyer of 1912: eight green marble columns, the mirror
// wall on the east, the imperial staircase up the middle to the landing and on to the balcony
// gallery that runs round three sides, three chandelier points (the middle one fell), the
// cloakroom, the bar, the place of the piano, and puddles by the auditorium doors.
//
// Every number comes from kursaal.layout.js (K); what is derived here is derived from it. The
// other half (the auditorium, kursaal.hall.js) owns the wall at z -87..-86 and everything north
// of it; this half only dresses that wall's foyer face.
//
// The things left lying about (coats, glasses, the piano under its sheet, papers) come from
// another builder; FRONT_PLACES says where they go.
import * as THREE from 'three';
import { K, doorRect } from './kursaal.layout.js';
import { PROFILES, wallFace, coffers, spans, fanlight, circleOutline, consoleBracket } from '../kit/ornament.js';
import { lathe, archPoints } from '../kit/geom.js';
import { closedDoor } from '../kit/props.js';
import { flight, balustrade, plaque, solidHex } from './kursaal.front.parts.js';
import { lyre, mask, crest, cartouche, patera, garlandGeometry } from './kursaal.front.relief.js';
import { chandelier, fallenChandelier, wallLight, lantern } from './kursaal.front.lights.js';
import { kiosk, posterCase, programmeRack, letterBoard, counter, hookRails, printPanel, localFrame } from './kursaal.front.furniture.js';

// ---------------------------------------------------------------- derived from the layout
const T = K.wall, OUT = T / 2;                     // walls stand on the room edges, half in each
const FY = K.foyer, VE = K.vestibule, PO = K.portico, ST = K.steps;
const GY = FY.balconyY, LAND = FY.stairLanding;
const Y0 = K.street.y;                              // the street: walls start down there outside
// inner faces of the rooms
const VI = { x0: VE.x0 + OUT, x1: VE.x1 - OUT, z0: VE.z0 + OUT, z1: VE.z1 - OUT };      // vestibule
const IN = { x0: FY.x0 + OUT, x1: FY.x1 - OUT, z0: FY.z0, z1: FY.z1 - OUT };             // foyer (north: the hall's wall face)
const XE = VE.x1 + OUT;                             // outer face of the vestibule's side walls
const GX = FY.x1 - FY.balconyDepth;                 // the side galleries' fronts at x = ±GX
const GZ = FY.z0 + FY.balconyDepth;                 // the north gallery's front
// the imperial stair: one flight up the middle to the landing against the north wall, then two
// flights turning back to the gallery level, arriving on a bridge across the foyer
const STAIR = {
  run: 0.3, w: 4.4, n: 16, landD: 2.4,              // central flight: 16 risers of 0.1625
  w2: 2.3, n2: 18, x2: 4.15,                         // return flights: 18 risers of 0.161, centred at x = ±4.15
};
STAIR.landZ = IN.z0 + STAIR.landD;                  // the landing's front edge
STAIR.foot = STAIR.landZ + STAIR.n * STAIR.run;     // the central flight's foot
STAIR.landX = STAIR.x2 + STAIR.w2 / 2;              // the landing's half width
STAIR.top = STAIR.landZ + STAIR.n2 * STAIR.run;     // where the return flights arrive
const BRIDGE = { z0: STAIR.top, z1: STAIR.top + 2.2 };
BRIDGE.zc = (BRIDGE.z0 + BRIDGE.z1) / 2;
const COL_Y = 4.2;                                   // the columns carry the bridge and the galleries
const COLS = [[-3.6, BRIDGE.zc], [3.6, BRIDGE.zc], [-GX, BRIDGE.zc], [GX, BRIDGE.zc], [-GX, GZ], [GX, GZ], [-GX, -73.0], [GX, -73.0]];
// the side walls are cut into four bays: windows on the west (the evening sun), mirrors on the east
const BAYS = 4, BAY = (IN.z1 - IN.z0) / BAYS;
const bayC = (i) => IN.z0 + BAY * (i + 0.5), bayL = (i) => IN.z0 + BAY * i;
const WIN = { w: 2.0, sill: 6.3, h: 2.4, rise: 1.0 };
const FRIEZE = 9.9, CORNICE = 10.4, CEIL = FY.h;
// the arches from the vestibule into the foyer (in line with the doors), the south windows
const ARCHES = [{ x: -4.2, w: 2.2, h: 2.9, rise: 1.1 }, { x: 0, w: 2.6, h: 3.0, rise: 1.3 }, { x: 4.2, w: 2.2, h: 2.9, rise: 1.1 }];
const SWIN = [{ x: -10.35, w: 1.5, sill: 6.5, h: 1.8, rise: 0.75 }, { x: -4.6, w: 1.8, sill: 6.6, h: 1.6, rise: 0.9 }, { x: 4.6, w: 1.8, sill: 6.6, h: 1.6, rise: 0.9 }, { x: 10.35, w: 1.5, sill: 6.5, h: 1.8, rise: 0.75 }];
const FAN = 0.55;                                    // the fanlights over the front doors
// coffers of the foyer ceiling: 9 x 5; the chandeliers hang in the row nearest the entrance
const CF = { nx: 9, nz: 5 };
const cofX = (i) => IN.x0 + ((IN.x1 - IN.x0) / CF.nx) * (i + 0.5), cofZ = (k) => IN.z0 + ((IN.z1 - IN.z0) / CF.nz) * (k + 0.5);
const CHANDELIERS = [[cofX(2), cofZ(4)], [cofX(4), cofZ(4)], [cofX(6), cofZ(4)]];   // the middle one fell
const PUDDLES = { z1: IN.z0 + 3.6 };                // the wet strip along the north wall
const BAR = { z0: -82.0, z1: -76.3 };               // the cloakroom and bar counters, under the side galleries

// Where the other builders put things (the props, the story): positions in world metres.
export const FRONT_PLACES = {
  piano: { pos: [-6.9, 0.12, -80.6], rotY: 0.6, note: 'the dais of the grand piano' },
  cloakroom: { top: [-10.62, 1.05, -82.0, -10.0, -77.1], hooks: [-11.7, -82.25, -76.2] },
  bar: { top: [10.0, 1.05, -82.0, 10.62, -77.1], backBar: [11.25, 0.97, -82.2, 11.7, -76.2] },
  galleryBar: { top: [10.65, GY + 1.05, -75.4, 11.15, -73.6] },
  kiosk: { pos: [-6.0, 0, -69.0], rotY: Math.PI / 2, drawer: [-5.15, 0.88, -69.0] },
  fallenChandelier: { pos: [CHANDELIERS[1][0] + 0.4, 0, CHANDELIERS[1][1] - 0.3] },
};

// A small seeded random generator, so the wear lands in the same places every time.
// Does a wall stain centred at s, w wide, keep clear of every opening [a, c] (and its trim)?
// A stain laid across a doorway hangs in the air there.
const clearOf = (gaps, s, w, m = 0.25) => gaps.every(([a, c]) => s + w / 2 < a - m || s - w / 2 > c + m);
const ARCH_GAPS = () => ARCHES.map((a) => [a.x - a.w / 2, a.x + a.w / 2]);

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const R4 = (a, c, d, e) => [[a, c], [d, c], [d, e], [a, e]];
// the outline of an arched opening on a face: [s, y] points, anticlockwise seen from the room
const archOutline = (c, w, y0, h, rise, n = 18) => [[c - w / 2, y0], [c + w / 2, y0], ...archPoints(c, y0 + h, w / 2, rise, n, 0, Math.PI)];

// A swag of fruit and leaves hung on a face: its two ends at pos ± span / 2 (pos = the middle of
// the line between them), facing along n.
function garland(b, span, sag, pos, n, { mat = 'stone', r = 0.065 } = {}) {
  const geo = b.cached(`kfGarland|${span}|${sag}|${r}|${b.detail}`, () => garlandGeometry(span, sag, r, b.detail ? {} : { rings: 16, seg: 6 }));
  const N = new THREE.Vector3(...n).normalize(), up = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3().crossVectors(up, N).normalize();
  b.inst(geo, mat, new THREE.Matrix4().makeBasis(X, up, N).setPosition(pos[0], pos[1], pos[2]), { shadow: false });
}
// a relief plaque on a wallFace at (s, y)
const onFace = (W, s, y, d = 0.004) => { const p = W.P(s, y, d); return [p.x, p.y, p.z]; };
const nOf = (W) => [W.n.x, 0, W.n.z];

// The foot and head of a wall, the same in every room: a marble dado with framed panels, a
// skirting and a dado rail; above it, optionally, a crown moulding under the ceiling.
function finish(W, s0, s1, gaps, { y = 0, dado = 1.05, crown = null, dadoMat = 'plinthMarble' } = {}) {
  for (const [a, c] of spans(s0, s1, gaps)) {
    W.quad(a, y, c, y + dado, 0.012, dadoMat, { proxy: true });
    W.moulding(PROFILES.skirting, a, c, y, 'stone');
    W.moulding(PROFILES.string, a, c, y + dado, 'stone');
    const n = Math.max(1, Math.round((c - a) / 1.2));
    if (c - a > 0.7) for (let i = 0; i < n; i++) {
      const p0 = a + ((c - a) * i) / n + 0.09, p1 = a + ((c - a) * (i + 1)) / n - 0.09;
      W.frame(PROFILES.string.map(([u, v]) => [u * 0.5, v * 0.5]), p0, y + 0.26, p1, y + dado - 0.12, 'stone', { d: 0.012, shadow: false });
    }
  }
  if (crown != null) W.moulding(PROFILES.crown, s0 - 0.15, s1 + 0.15, crown - 0.19, 'stuccoCeiling');
}
// Framed panels of wall between y0 and y1 over the spans left between gaps: a moulding round
// each, the field optionally of another material (damask).
function panels(W, s0, s1, gaps, y0, y1, { field = null, frameMat = 'giltLeaf', inset = 0.14, d = 0.01 } = {}) {
  for (const [a, c] of spans(s0, s1, gaps)) {
    if (c - a < 0.5) continue;
    if (field) W.quad(a + inset, y0, c - inset, y1, d, field, { proxy: true });
    W.frame(PROFILES.string, a + inset, y0, c - inset, y1, frameMat, { d, shadow: false });
  }
}

export function buildFront(b) {
  // Each area is its own region (see ZoneBuilder.region), so that what cannot be seen from where
  // the camera is need not be drawn (the rooms and doorways are in kursaal.js).
  b.region = 'street';
  frontStreet(b);
  frontPortico(b);
  b.region = 'vestibule';
  frontVestibule(b);
  b.region = 'foyerShell';   // the foyer's walls and roof, also seen from the street
  foyerShell(b);
  b.region = 'foyer';
  foyerFloor(b);
  foyerStair(b);
  foyerGalleries(b);
  foyerWalls(b);
  foyerFurniture(b);
  foyerLights(b);
  foyerWear(b);
  b.region = null;
  frontSetup(b);
  standInForTheHall(b);
}

// ---------------------------------------------------------------- 1. the street and the steps
function frontStreet(b) {
  const y = Y0, z1 = K.street.z + 10, z0 = FY.z0;
  // the ground round the front. The forecourt ends at the old curb and a row of bollards; the
  // town square (zone `town`, town.square.js) begins there, and builds the gardens' railings along
  // its sides, so no invisible wall keeps you in any more.
  b.rect(-16, z0, 16, z1, y, 'cobbleSet', { wet: 0.2 });
  b.solid(-16.6, y - 0.6, z0, 16.6, y, z1);
  b.box(-16, y, z1 - 0.32, 16, y + 0.12, z1 - 0.02, 'stepStone', { collide: false, bevel: 0.02 });       // kerb
  const bollard = b.cached('kfBollard', () => lathe([[0.13, 0], [0.13, 0.08], [0.1, 0.13], [0.085, 0.6], [0.11, 0.66], [0.11, 0.72], [0.07, 0.8], [0.04, 0.86], [0, 0.88]], 12));
  for (let x = -13; x <= 13.01; x += 2.6) b.inst(bollard, 'ironRusty', new THREE.Matrix4().makeTranslation(x, y, z1 - 1.1), { collide: true });
  // the five steps up to the portico, 14 m wide, between two cheek blocks carrying urns
  b.stairs({ x: (ST.x0 + ST.x1) / 2, y, z: ST.z1, dir: '-z', steps: ST.n, rise: ST.rise, run: ST.going, w: ST.x1 - ST.x0, mat: 'stepStone' });
  const urn = b.cached('kfUrn', () => lathe([[0.2, 0], [0.2, 0.07], [0.13, 0.11], [0.1, 0.2], [0.17, 0.3], [0.3, 0.48], [0.34, 0.6], [0.3, 0.7], [0.34, 0.74], [0.34, 0.79], [0.27, 0.8], [0, 0.78]], 18));
  for (const s of [-1, 1]) {
    const xa = s * ST.x1, xb = s * (ST.x1 + 0.8);
    b.box(xa, y, ST.z0, xb, 0.3, ST.z1 + 0.05, 'ashlar');
    b.box(xa - s * 0.04, 0.3, ST.z0 - 0.04, xb + s * 0.04, 0.42, ST.z1 + 0.09, 'stepStone', { collide: false, bevel: 0.02 });
    b.inst(urn, 'stone', new THREE.Matrix4().makeTranslation(s * (ST.x1 + 0.4), 0.42, (ST.z0 + ST.z1) / 2), { collide: false });
  }
  // moss in the joints of the steps, leaves blown against the risers
  const rnd = rng(11);
  for (let i = 0; i < ST.n; i++) {
    const top = y + (i + 1) * ST.rise, zc = ST.z1 - (i + 0.5) * ST.going;
    for (let k = 0; k < 4; k++) {
      const x = (rnd() - 0.5) * 13, cell = rnd() < 0.5 ? [2, 0] : [3, 0];
      b.decal([x, top, zc], [0, 1, 0], 0.8 + rnd() * 1.2, ST.going * 0.9, cell, { rot: rnd() < 0.5 ? 0 : Math.PI });
    }
  }
  for (let k = 0; k < 10; k++) b.decal([(rnd() - 0.5) * 26, y, z1 - 1.5 - rnd() * 6], [0, 1, 0], 1.5 + rnd() * 2, 1.5 + rnd() * 2, rnd() < 0.4 ? [0, 0] : [3, 0], { rot: rnd() * 6 });
}

// ---------------------------------------------------------------- 1. the portico and the facade
function frontPortico(b) {
  const zf = PO.z0 + OUT;           // the facade's face
  const zc = PO.z1 - 0.6;           // the column line
  const H = 6.3;                     // the columns; the entablature stands on them
  const zb0 = zc - 0.45, zb1 = zc + 0.5;
  // floor: big stone slabs on a plinth; its front edge is the top step
  b.box(-XE, Y0, PO.z0, XE, 0, PO.z1 - 0.02, 'stepStone', { bevel: 0.02 });
  // corner piers and the four columns
  for (const s of [-1, 1]) b.box(s * 6.55, 0, zc - 0.4, s * XE, H, zc + 0.4, 'ashlar');
  for (const x of PO.columns) b.column(x, zc, 0, H, { r: 0.36, mat: 'stone', trim: 'stone', style: 'leaf' });
  // entablature: architrave, frieze (the name goes there, printed later), cornice with dentils
  b.box(-XE, H, zb0, XE, H + 0.45, zb1 - 0.04, 'stone', { collide: false });
  b.box(-XE, H + 0.45, zb0, XE, H + 0.82, zb1 - 0.1, 'stone', { collide: false });
  for (const s of [-1, 1]) b.box(s * 6.6, H, zf, s * XE, H + 0.82, zb0, 'stone', { collide: false });
  const dent = { at: 0.08, size: [0.07, 0.09, 0.08], gap: 0.16, height: 0.09 };
  wallFace(b, 'x', zb1 - 0.04, 1).moulding(PROFILES.string, -XE - 0.05, XE + 0.05, H + 0.36, 'stone');
  wallFace(b, 'x', zb1 - 0.1, 1).moulding(PROFILES.cornice, -XE - 0.32, XE + 0.32, H + 0.82, 'stone', { dentils: dent });
  for (const s of [-1, 1]) wallFace(b, 'z', s * XE, s).moulding(PROFILES.cornice, zb1 + 0.22, zf, H + 0.82, 'stone', { dentils: dent });
  printPanel(b, 'portico:inscription', 'inscription', [0, H + 0.635, zb1 - 0.094], [0, 0, 1], 5.2, 0.3);
  for (const x of [-6.9, -5.7, -4.5, -3.3, 3.3, 4.5, 5.7, 6.9]) plaque(b, 'patera', patera, 0.28, 0.28, [x, H + 0.635, zb1 - 0.1], [0, 0, 1], { mat: 'stone', depth: 0.06, res: 20 });
  // coffered ceiling, and the roof over it
  coffers(b, { x0: -6.6, x1: 6.6, z0: zf, z1: zb0, y: H + 0.8, nx: 6, nz: 1, beam: 0.2, depth: 0.18, frameMat: 'stone', panelMat: 'coffer', bossMat: 'giltLeaf' });
  const yr = H + 0.82 + 0.37;
  b.box(-XE, H + 0.8, zf, XE, yr, zb1 - 0.1, 'concrete', { collide: false });
  // parapet: a stone balustrade round the roof, a block in the middle with the town's crest
  for (const [a, c] of [[-XE + 0.3, -2.75], [2.75, XE - 0.3]]) balustrade(b, [[a, yr, zb1 - 0.4], [c, yr, zb1 - 0.4]], { h: 0.9, mat: 'stone', plinthMat: 'stone', solid: false, pitch: 0.24 });
  for (const s of [-1, 1]) balustrade(b, [[s * (XE - 0.3), yr, zb1 - 0.4], [s * (XE - 0.3), yr, zf + 0.3]], { h: 0.9, mat: 'stone', plinthMat: 'stone', solid: false, pitch: 0.24 });
  const urn = b.cached('kfUrn', () => null);
  for (const s of [-1, 1]) b.inst(urn, 'stone', new THREE.Matrix4().makeScale(0.8, 0.8, 0.8).setPosition(s * (XE - 0.3), yr + 1.01, zb1 - 0.4));
  b.box(-2.75, yr, zb1 - 0.75, 2.75, yr + 1.9, zb1 - 0.12, 'ashlar', { collide: false });
  wallFace(b, 'x', zb1 - 0.12, 1).moulding(PROFILES.crown, -2.95, 2.95, yr + 1.71, 'stone');
  plaque(b, 'crestCartouche', cartouche(crest, 0.62), 1.8, 1.7, [0, yr + 0.9, zb1 - 0.118], [0, 0, 1], { mat: 'stone', depth: 0.13, res: 60 });
  for (const s of [-1, 1]) garland(b, 0.9, 0.22, [s * 1.55, yr + 1.45, zb1 - 0.118], [0, 0, 1], { mat: 'stone' });

  // the facade: an outer leaf of dressed stone and an inner leaf of plaster, cut by three doors
  // with fanlights
  const ops = VE.doors.map((d) => ({ c: d.x, w: d.w, h: d.h, arch: true, rise: FAN }));
  b.wallX({ z: zf - 0.125, x0: -XE, x1: XE, y0: 0, y1: 9.4, t: 0.25, mat: 'ashlar', openings: ops, trim: { faces: [1], mat: 'stone', sill: false } });
  b.region = 'vestibule';   // the inner leaf and the doors are seen from inside
  b.wallX({ z: PO.z0 - 0.125, x0: -XE, x1: XE, y0: 0, y1: 6.0, t: 0.35, mat: 'plasterCream', openings: ops, trim: { faces: [-1], mat: 'stone', sill: false } });
  for (const d of VE.doors) {
    fanlight(b, 'x', PO.z0, d.x, d.h, d.w / 2, FAN);
    b.box(d.x - d.w / 2, d.h - 0.06, PO.z0 - 0.07, d.x + d.w / 2, d.h + 0.02, PO.z0 + 0.07, 'oakDoor', { collide: false });
    doorPair(b, d, PO.z0);
  }
  b.region = 'street';
  const W = wallFace(b, 'x', zf, 1);
  for (const x of [-6.2, -2.2, 2.2, 6.2]) W.pilaster(x, 0, H, { w: 0.6, d: 0.1, mat: 'stone', cap: 'stone', flutes: 3 });
  W.box(-6.6, H - 0.02, 6.6, H + 0.8, 0, 0.03, 'stone');
  W.moulding(PROFILES.string, -6.6, 6.6, H - 0.06, 'stone');
  for (const [a, c] of spans(-XE, XE, VE.doors.map((d) => [d.x - d.w / 2 - 0.25, d.x + d.w / 2 + 0.25]))) W.box(a, 0, c, 0.4, 0, 0.05, 'stepStone');
  // over the doors: a lyre in a cartouche over the middle, the two masks over the sides
  plaque(b, 'lyreCartouche', cartouche(lyre, 0.6), 1.1, 1.0, onFace(W, 0, 4.95), [0, 0, 1], { mat: 'stone', depth: 0.09, res: 48 });
  plaque(b, 'maskTragic', mask(false), 0.6, 0.72, onFace(W, -4.2, 4.6), [0, 0, 1], { mat: 'stone', depth: 0.07, res: 36 });
  plaque(b, 'maskComic', mask(true), 0.6, 0.72, onFace(W, 4.2, 4.6), [0, 0, 1], { mat: 'stone', depth: 0.07, res: 36 });
  for (const x of [-1.25, 1.25]) garland(b, 1.15, 0.26, onFace(W, x, 5.95), [0, 0, 1], { mat: 'stone' });
  for (const x of [-4.95, -3.45, 3.45, 4.95]) garland(b, 1.4, 0.3, onFace(W, x, 5.95), [0, 0, 1], { mat: 'stone' });
  // 1958 lanterns on the pilasters beside the middle door
  for (const s of [-1, 1]) lantern(b, s * 2.2, 3.5, zf + 0.1, 0, 1, { id: s < 0 ? 'lanternW' : 'lanternE' });
  // weather: rain blown in on the floor, leaves against the doors, damp and runs on the stone
  const rnd = rng(23);
  for (const [x, z, w, h] of [[-3.1, -63.2, 2.4, 1.6], [4.6, -64.6, 1.8, 1.3], [-6.0, -64.9, 1.4, 1.2]]) b.decal([x, 0, z], [0, 1, 0], w, h, [0, 0], { rot: rnd() * 6 });
  for (const [x, z] of [[-1.6, -65.4], [0.9, -65.3], [-4.9, -65.4], [6.3, -65.2], [-6.6, -62.9], [3.4, -65.4]]) b.decal([x, 0, z], [0, 1, 0], 1.2, 0.8, [3, 0], { rot: rnd() * 0.6 - 0.3 });
  b.decal([0, 0, -63.7], [0, 1, 0], 2.0, 3.6, [1, 0]);
  for (const x of [-6.3, -2.15, 2.15, 6.2]) W.decal(x, 0.55, 1.2, 1.1, [1, 1], { d: 0.004 });   // on the piers between the doors
  for (const x of [-4.6, -0.8, 3.0, 6.0]) W.decal(x, H - 0.7, 0.9, 1.4, [0, 1], { d: 0.035 });
}

// A pair of front doors in the opening d (K.vestibule.doors), hinged at the jambs. The leaves of
// the ajar pair stand open into the vestibule: the left one wide, the right one a crack.
function doorPair(b, d, z) {
  const lw = d.w / 2 - 0.006, h = d.h - 0.06;
  const [a, c] = d.ajar ? [1.25, 0.22] : [0, 0];
  doorLeaf(b, d.x - d.w / 2 + 0.003, z, lw, h, a, 1);
  doorLeaf(b, d.x + d.w / 2 - 0.003, z, lw, h, c, -1);
}
// One leaf, hinged at (hx, hz), reaching `dir` (+1 = east) when shut, swung `a` radians into the
// building. Oak, glazed above the lock rail, with brass push and kick plates on both faces.
function doorLeaf(b, hx, hz, w, h, a, dir) {
  const rot = dir > 0 ? a : Math.PI - a;
  const box = localFrame(b, hx, 0, hz, rot);
  const t = 0.03, sw = 0.12, g0 = 1.16, g1 = h - 0.16;
  box(0, 0.01, -t, sw, h, t, 'oakDoor');
  box(w - sw, 0.01, -t, w, h, t, 'oakDoor');
  box(sw, 0.01, -t, w - sw, 0.3, t, 'oakDoor');
  box(sw, 1.0, -t, w - sw, g0, t, 'oakDoor');
  box(sw, g1, -t, w - sw, h, t, 'oakDoor');
  box(sw, 0.3, -0.016, w - sw, 1.0, 0.016, 'oakDoor', { bevel: 0 });
  box(sw + 0.06, 0.36, -0.024, w - sw - 0.06, 0.94, 0.024, 'oakDoor', { bevel: 0.015 });
  box(sw, g0, -0.004, w - sw, g1, 0.004, 'glass', { bevel: 0 });
  box(w / 2 - 0.015, g0, -0.012, w / 2 + 0.015, g1, 0.012, 'oakDoor', { bevel: 0 });
  const yb = g0 + (g1 - g0) * 0.62;
  box(sw, yb - 0.015, -0.012, w - sw, yb + 0.015, 0.012, 'oakDoor', { bevel: 0 });
  for (const f of [-1, 1]) {
    box(w - 0.27, 1.05, f * t, w - 0.15, 1.5, f * (t + 0.005), 'brass58', { bevel: 0.002 });
    box(0.03, 0.03, f * t, w - 0.03, 0.24, f * (t + 0.004), 'brass58', { bevel: 0.002 });
  }
  // one solid slab for the whole leaf
  const c = [[0, 0, -t], [w, 0, -t], [w, 0, t], [0, 0, t]];
  solidHex(b, [...c.map(([x, , zz]) => box.at(x, 0, zz)), ...c.map(([x, , zz]) => box.at(x, h, zz))]);
}

// ---------------------------------------------------------------- 1. the vestibule (1958)
function frontVestibule(b) {
  b.solid(-XE, Y0, VE.z0, XE, 0, VE.z1);
  // side walls: plaster inside, dressed stone outside
  for (const s of [-1, 1]) {
    b.wallZ({ x: s * VE.x1, z0: VI.z0, z1: VI.z1, y0: 0, y1: 6.0, t: T, mat: 'plasterCream' });
    const Wo = wallFace(b, 'z', s * XE, s);
    Wo.quad(VI.z0, Y0, PO.z0 + OUT, 6.0, 0.006, 'ashlar', { proxy: true, shadow: true });
    Wo.box(VI.z0, Y0, PO.z0 + OUT, 0, 0, 0.07, 'stepStone');
    Wo.moulding(PROFILES.crown, VI.z0, PO.z0 + OUT + 0.19, 5.81, 'stone');
  }
  // ceiling: coffers of the 1912 room, kept by the 1958 refit; the flat roof above
  coffers(b, { x0: VI.x0, x1: VI.x1, z0: VI.z0, z1: VI.z1, y: VE.h, nx: 5, nz: 2, beam: 0.18, depth: 0.16, frameMat: 'stuccoCeiling', panelMat: 'coffer', bossMat: 'giltLeaf' });
  b.box(-XE, VE.h, VI.z0, XE, VE.h + 0.6, VI.z1, 'stuccoCeiling', { collide: false, bevel: 0 });
  b.box(-XE, VE.h + 0.6, VI.z0, XE, 6.0, PO.z0 + 0.05, 'concrete', { collide: false, bevel: 0 });
  compassRose(b, 0, (VI.z0 + VI.z1) / 2, VI.x0, VI.z0, VI.x1, VI.z1);
  // the faces: dado, panels, crown moulding
  const Ws = wallFace(b, 'x', VI.z1, -1), Wn = wallFace(b, 'x', VI.z0, 1), Ww = wallFace(b, 'z', VI.x0, 1), We = wallFace(b, 'z', VI.x1, -1);
  const doorGaps = VE.doors.map((d) => [d.x - d.w / 2 - 0.25, d.x + d.w / 2 + 0.25]);
  const archGaps = ARCHES.map((a) => [a.x - a.w / 2 - 0.3, a.x + a.w / 2 + 0.3]);
  finish(Ws, VI.x0, VI.x1, doorGaps, { crown: VE.h });
  finish(Wn, VI.x0, VI.x1, archGaps, { crown: VE.h });
  finish(Ww, VI.z0, VI.z1, [], { crown: VE.h });
  finish(We, VI.z0, VI.z1, [], { crown: VE.h });
  panels(Ws, VI.x0, VI.x1, doorGaps, 2.45, 4.3, { frameMat: 'stone' });
  panels(Wn, VI.x0, VI.x1, archGaps, 3.1, 4.3, { frameMat: 'stone' });
  panels(Ww, VI.z0, VI.z1, [], 2.65, 4.3, { frameMat: 'stone' });
  panels(We, VI.z0, VI.z1, [], 2.65, 4.3, { frameMat: 'stone' });
  // the 1958 furniture: kiosk on the west, programmes on the east, the board by the middle arch
  kiosk(b, 'kiosk', FRONT_PLACES.kiosk.pos[0], FRONT_PLACES.kiosk.pos[2], 0, FRONT_PLACES.kiosk.rotY);
  programmeRack(b, 'programmes', VI.x1 - 0.45, -69.0, 0, -Math.PI / 2);
  letterBoard(b, 'ceSoir', 2.2, VI.z0 + 0.6, 0, 0);
  // poster cases: two each side of the doors, two on each side wall, three between the arches
  let n = 0;
  const poster = (W, s, w = 0.75, h = 1.05) => posterCase(b, 'poster:vestibule:' + (++n), onFace(W, s, 1.6, 0), nOf(W), w, h);
  poster(Ws, -2.15); poster(Ws, 2.15); poster(Ws, -6.08, 0.62, 0.92); poster(Ws, 6.08, 0.62, 0.92);
  poster(Ww, -70.85); poster(Ww, -67.15);
  poster(We, -70.8); poster(We, -67.2);
  poster(Wn, -2.2, 0.7, 1.0); poster(Wn, -6.1, 0.6, 0.9); poster(Wn, 6.1, 0.6, 0.9);
  // brass wall lights
  wallLight(b, ...onFace(Ws, -2.15, 2.75, 0), 0, -1, { id: 'vestibuleSW' });
  wallLight(b, ...onFace(Ws, 2.15, 2.75, 0), 0, -1, { id: 'vestibuleSE' });
  wallLight(b, ...onFace(Wn, -6.1, 2.75, 0), 0, 1, { id: 'vestibuleNW' });
  wallLight(b, ...onFace(Wn, 6.1, 2.75, 0), 0, 1, { id: 'vestibuleNE' });
  // a fire bucket rail and a radiator under the east posters (the 1958 heating), pipes to it
  const rad = (W, s, w) => { for (let i = 0; i < Math.round(w / 0.07); i++) W.box(s - w / 2 + i * 0.07, 0.14, s - w / 2 + i * 0.07 + 0.05, 0.86, 0.03, 0.2, 'ironRusty', { bevel: 0.01, shadow: false }); W.box(s - w / 2 - 0.05, 0.1, s + w / 2 + 0.05, 0.14, 0.06, 0.17, 'ironRusty', { bevel: 0 }); };
  rad(We, -69.0 + 1.0, 0.9);
  We.box(-68.54, 0.12, -68.5, 2.6, 0.04, 0.08, 'ironRusty', { bevel: 0 });
  // wear: the walking line from the door, leaves blown in through the ajar pair, damp
  b.decal([-0.2, 0, -68.6], [0, 1, 0], 1.9, 5.0, [1, 0]);
  const rnd = rng(31);
  for (let k = 0; k < 9; k++) b.decal([-0.6 + (rnd() - 0.5) * 2.6, 0, VI.z1 - 0.4 - rnd() * 2.2], [0, 1, 0], 0.6 + rnd() * 0.8, 0.5 + rnd() * 0.6, [3, 0], { rot: rnd() * 6 });
  for (const [W, a, c, gaps] of [[Ww, VI.z0, VI.z1, []], [We, VI.z0, VI.z1, []], [Wn, VI.x0, VI.x1, ARCH_GAPS()]]) for (let s = a + 0.8; s < c - 0.5; s += 1.9 + rnd()) {
    const y = 0.6 + rnd() * 0.2, w = 1.4 + rnd();
    if (clearOf(gaps, s, w)) W.decal(s, y, w, 1.0, [1, 1], { d: 0.014 });
  }
  for (const s of [-2.1, 2.1]) Wn.decal(s, 4.3, 0.8, 1.2, [0, 1], { d: 0.004 });   // between the arches
  b.decal([VI.x1 - 0.9, 0, -68.2], [0, 1, 0], 1.0, 0.8, [3, 1]);
}

// The 1958 terrazzo: a dark margin, a brass strip, a warm field, and in the middle a compass rose
// in a brass ring (north points at the auditorium), its points in two tones so they look folded.
function compassRose(b, cx, cz, x0, z0, x1, z1) {
  const m = 'terrazzo58';
  const tint = { margin: [0.52, 0.48, 0.44], field: [1.0, 0.95, 0.88], band: [0.95, 0.55, 0.38], ground: [1.2, 1.16, 1.06], dark: [0.42, 0.4, 0.38], light: [1.15, 1.1, 1.0], green: [0.55, 0.7, 0.6] };
  // wet by the doors: rain blown in through the ajar pair dries out going in
  const wet = (x, z) => Math.max(0, Math.min(1, (z - (z1 - 2.2)) / 2.2)) * (1 - Math.min(1, Math.abs(x) / 3)) * 0.8;
  const i1 = 0.42, i2 = 0.45, rr = 2.1;
  b.patch(R4(x0, z0, x1, z1), 0, m, { holes: [R4(x0 + i1, z0 + i1, x1 - i1, z1 - i1)], tint: tint.margin, wet });
  b.patch(R4(x0 + i1, z0 + i1, x1 - i1, z1 - i1), 0, 'brass58', { holes: [R4(x0 + i2, z0 + i2, x1 - i2, z1 - i2)] });
  b.patch(R4(x0 + i2, z0 + i2, x1 - i2, z1 - i2), 0, m, { holes: [circleOutline(cx, cz, rr, 48)], tint: tint.field, wet });
  b.patch(circleOutline(cx, cz, rr, 48), 0, 'brass58', { holes: [circleOutline(cx, cz, rr - 0.06, 48)] });
  b.patch(circleOutline(cx, cz, rr - 0.06, 48), 0, m, { holes: [circleOutline(cx, cz, rr - 0.24, 48)], tint: tint.band });
  // the rose: 16 corners, long points to the four winds, short ones between, valleys between
  const pt = (j) => { const a = (j / 16) * Math.PI * 2, r = j % 4 === 0 ? 1.78 : j % 2 === 0 ? 1.18 : 0.34; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; };
  const rose = Array.from({ length: 16 }, (_, j) => pt(j));
  b.patch(circleOutline(cx, cz, rr - 0.24, 48), 0, m, { holes: [rose], tint: tint.ground });
  for (let j = 0; j < 16; j += 2) {
    const long = j % 4 === 0;
    b.patch([[cx, cz], pt(j + 15), pt(j)], 0, m, { tint: long ? tint.dark : tint.green });
    b.patch([[cx, cz], pt(j), pt(j + 1)], 0, m, { tint: long ? tint.light : tint.ground.map((v) => v * 0.8) });
  }
  b.patch(circleOutline(cx, cz, 0.16, 20), 0.002, 'brass58');
  // a brass fleur at the north point, outside the ring
  b.patch([[cx, cz - rr - 0.42], [cx + 0.14, cz - rr - 0.1], [cx, cz - rr - 0.16], [cx - 0.14, cz - rr - 0.1]], 0, 'brass58');
}

// ---------------------------------------------------------------- 2. the foyer: walls, galleries, ceiling
function foyerShell(b) {
  // the south wall, shared with the vestibule: three arches down below, windows up above
  b.wallX({
    z: VE.z0, x0: FY.x0 - OUT, x1: FY.x1 + OUT, y0: Y0, y1: CEIL + 1.0, t: T, mat: 'plasterCream',
    openings: [
      ...ARCHES.map((a) => ({ c: a.x, w: a.w, sill: -Y0, h: a.h, arch: true, rise: a.rise, trim: { sill: false } })),
      ...SWIN.map((w) => ({ c: w.x, w: w.w, sill: w.sill - Y0, h: w.h, arch: true, rise: w.rise, fill: 'window' })),
    ],
    trim: { faces: [1, -1], mat: 'stone' },
  });
  for (const a of ARCHES) b.rect(a.x - a.w / 2, VE.z0 - OUT, a.x + a.w / 2, VE.z0 + OUT, 0.003, 'borderMarble');   // thresholds
  // outside, the south face shows above the vestibule's roof and beyond its sides
  wallFace(b, 'x', VE.z0 + OUT, 1).poly([[-FY.x1 - OUT, Y0], [-XE, Y0], [-XE, 6.0], [XE, 6.0], [XE, Y0], [FY.x1 + OUT, Y0], [FY.x1 + OUT, CEIL + 1.0], [-FY.x1 - OUT, CEIL + 1.0]], 0.006, 'ashlar',
    { shadow: true, holes: SWIN.map((w) => archOutline(w.x, w.w, w.sill, w.h, w.rise)) });
  // the side walls: windows to the west, blind on the east (the mirrors), a door to the offices
  for (const s of [-1, 1]) {
    const wins = s < 0 ? Array.from({ length: BAYS }, (_, i) => ({ c: bayC(i), w: WIN.w, sill: WIN.sill - Y0, h: WIN.h, arch: true, rise: WIN.rise, fill: 'window' })) : [];
    b.wallZ({ x: s * FY.x1, z0: FY.z0, z1: IN.z1, y0: Y0, y1: CEIL + 1.0, t: T, mat: 'plasterCream', openings: [...wins, { c: IN.z0 + 1.6, w: 1.3, sill: -Y0, h: 2.5, trim: { sill: false } }], trim: { faces: [1, -1], mat: 'stone' } });
    closedDoor(b, 'z', s * FY.x1, IN.z0 + 1.6, 1.3, 2.5, 0, { mat: 'oakDoor', arch: false });
    wallFace(b, 'z', s * (FY.x1 + OUT), s).poly([[FY.z0, Y0], [VE.z0 + OUT, Y0], [VE.z0 + OUT, CEIL + 1.0], [FY.z0, CEIL + 1.0]], 0.006, 'ashlar',
      { shadow: true, holes: s < 0 ? Array.from({ length: BAYS }, (_, i) => archOutline(bayC(i), WIN.w, WIN.sill, WIN.h, WIN.rise)) : [] });
    wallFace(b, 'z', s * (FY.x1 + OUT), s).moulding(PROFILES.cornice, VE.z0 + OUT + 0.3, FY.z0, CEIL + 0.2, 'stone');
    wallFace(b, 'z', s * (FY.x1 + OUT), s).box(FY.z0, Y0, VE.z0 + OUT, 0, 0, 0.07, 'stepStone');
  }
  wallFace(b, 'x', VE.z0 + OUT, 1).moulding(PROFILES.cornice, -FY.x1 - OUT - 0.3, FY.x1 + OUT + 0.3, CEIL + 0.2, 'stone');
  for (const s of [-1, 1]) wallFace(b, 'x', VE.z0 + OUT, 1).box(s * XE, Y0, s * (FY.x1 + OUT), 0, 0, 0.07, 'stepStone');
  // the coffered ceiling, one coffer lost to the damp (its laths show), and the roof
  coffers(b, { x0: IN.x0, x1: IN.x1, z0: IN.z0, z1: IN.z1, y: CEIL, nx: CF.nx, nz: CF.nz, beam: 0.24, depth: 0.22, frameMat: 'stuccoCeiling', panelMat: 'coffer', bossMat: 'giltLeaf', skip: (i, k) => i === 6 && k === 1 });
  {
    const cw = (IN.x1 - IN.x0) / CF.nx, cd = (IN.z1 - IN.z0) / CF.nz, cx = cofX(6), cz = cofZ(1);
    b.box(cx - cw / 2, CEIL - 0.004, cz - cd / 2, cx + cw / 2, CEIL + 0.05, cz + cd / 2, 'oakDoor', { collide: false, bevel: 0 });
  }
  b.box(FY.x0 - OUT, CEIL, IN.z0, FY.x1 + OUT, CEIL + 0.6, IN.z1 + T, 'concrete', { collide: false, bevel: 0 });
  // the floor's bed (you walk on it; the marble is laid on top, see foyerFloor)
  b.solid(FY.x0, Y0, FY.z0, FY.x1, 0, FY.z1);
}

// ---------------------------------------------------------------- 2. the foyer floor and the puddles
// Black and white marble squares in a border of darker marble. Along the north wall, by the
// auditorium doors, water has come under the doors for years: the floor there has settled a
// little, unevenly, and a few centimetres of water stand in the hollows. The floor is drawn as a
// gently warped sheet; the water is one flat surface just below the old floor level, so it shows
// only where the floor dips under it. (You walk on the flat floor: a few centimetres do not
// matter to feet.)
function foyerFloor(b) {
  const B = 0.9, x0 = IN.x0, x1 = IN.x1, z0 = IN.z0, z1 = IN.z1, zw = PUDDLES.z1;
  const level = -0.006;
  const hollows = [[-8.0, -85.0, 1.7, 0.04], [8.3, -84.6, 2.0, 0.045], [-10.6, -83.9, 1.0, 0.03], [6.4, -83.2, 1.0, 0.03], [-6.4, -83.5, 0.8, 0.025], [10.9, -85.4, 0.8, 0.035], [-11.0, -85.6, 0.6, 0.03], [2.0, -83.0, 0.7, 0.02]];
  const fade = (z) => { const t = Math.max(0, Math.min(1, (zw - z) / 1.6)); return t * t * (3 - 2 * t); };
  const hgt = (x, z) => {
    let h = 0.008 + 0.009 * Math.sin(x * 1.7 + z * 0.9) + 0.006 * Math.sin(x * 3.1 - z * 2.3 + 1.3) + 0.004 * Math.sin(x * 5.3 + z * 4.1);
    for (const [hx, hz, r, d] of hollows) h -= d * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (r * r));
    return h * fade(z);
  };
  // the warped strip along the north wall, in 0.3 m cells, each cell marble or border by where it lies
  const step = 0.3, nx = Math.round((x1 - x0) / step), nz = Math.round((zw - z0) / step);
  const buf = { foyerMarble: { p: [], n: [], w: [] }, borderMarble: { p: [], n: [], w: [] } };
  const vtx = (x, z, o) => {
    const h = hgt(x, z), e = 0.05, gx = (hgt(x + e, z) - hgt(x - e, z)) / (2 * e), gz = (hgt(x, z + e) - hgt(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
    o.p.push(x, h, z); o.n.push(-gx / l, 1 / l, -gz / l);
    o.w.push(Math.max(0, Math.min(1, 0.35 + (level + 0.004 - h) * 40)) * (0.4 + 0.6 * fade(z)));
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const xa = x0 + i * step, xb = xa + step, za = z0 + j * step, zb = za + step, xm = (xa + xb) / 2, zm = (za + zb) / 2;
    const border = xm < x0 + B || xm > x1 - B || zm < z0 + B;
    const o = buf[border ? 'borderMarble' : 'foyerMarble'];
    // wound to face up: (xa, za) -> (xa, zb) -> (xb, zb)
    for (const [x, z] of [[xa, za], [xa, zb], [xb, zb], [xa, za], [xb, zb], [xb, za]]) vtx(x, z, o);
  }
  for (const [mat, o] of Object.entries(buf)) {
    const pos = new Float32Array(o.p), nor = new Float32Array(o.n);
    // (texture laid in world metres from above, like the flat floor next to it)
    b.addArrays(pos, nor, mat, null, [1, 1], true, true, null, new Float32Array(o.w));
  }
  // the rest: flat
  b.rect(x0 + B, zw, x1 - B, z1 - B, 0, 'foyerMarble', { wet: (x, z) => Math.max(0, (zw + 1.5 - z) / 1.5) * 0.3 });
  for (const s of [-1, 1]) b.rect(s < 0 ? x0 : x1 - B, zw, s < 0 ? x0 + B : x1, z1 - B, 0, 'borderMarble');
  b.rect(x0, z1 - B, x1, z1, 0, 'borderMarble');
  b.water({ id: 'foyerPuddles', x0, z0, x1, z1: zw, floorY: level - 0.04, level, fullLevel: level, emptyLevel: level - 0.045, caustics: 0, murk: 0.2, leaves: 10 });
}

// ---------------------------------------------------------------- 2. the imperial staircase
function foyerStair(b) {
  const S = STAIR;
  // the landing: a block of marble against the north wall, panelled on its open sides
  b.box(-S.landX, -0.06, IN.z0, S.landX, LAND - 0.004, S.landZ, 'plinthMarble', { bevel: 0 });
  b.rect(-S.landX, IN.z0, S.landX, S.landZ, LAND, 'foyerMarble');
  b.rect(-1.2, IN.z0 + 0.4, 1.2, S.landZ, LAND + 0.006, 'carpetRunner');
  for (const s of [-1, 1]) {
    b.rect(s * S.x2 - 0.65, IN.z0 + 0.4, s * S.x2 + 0.65, S.landZ - 0.0, LAND + 0.006, 'carpetRunner');
    b.rect(Math.min(s * 1.2, s * (S.x2 - 0.65)), IN.z0 + 0.4, Math.max(s * 1.2, s * (S.x2 - 0.65)), IN.z0 + 1.7, LAND + 0.006, 'carpetRunner');
    const Wl = wallFace(b, 'z', s * S.landX, s);
    Wl.box(IN.z0, -0.06, S.landZ, 0.25, 0, 0.03, 'stone');
    for (const [a, c] of [[IN.z0 + 0.15, IN.z0 + 1.2], [IN.z0 + 1.3, S.landZ - 0.15]]) Wl.frame(PROFILES.string, a, 0.45, c, LAND - 0.35, 'stone', { shadow: false });
    Wl.moulding(PROFILES.string, IN.z0, S.landZ + 0.08, LAND - 0.2, 'stone');
  }
  const Wf = wallFace(b, 'x', S.landZ, 1);
  for (const s of [-1, 1]) Wf.frame(PROFILES.string, s * (S.w / 2 + 1.0), 0.45, s * (S.landX - 0.15), LAND - 0.65, 'stone', { shadow: false });
  // the central flight
  const cf = flight(b, { x: 0, y: 0, z: S.foot, dir: '-z', steps: S.n, rise: LAND / S.n, run: S.run, w: S.w, mat: 'marble', stringMat: 'plinthMarble', runner: { w: 2.4, mat: 'carpetRunner' } });
  for (const side of [-1, 1]) balustrade(b, cf.edge(side), { posts: true });
  // the two return flights, hanging on their strings from the landing to the bridge
  for (const s of [-1, 1]) {
    const rf = flight(b, { x: s * S.x2, y: LAND, z: S.landZ, dir: '+z', steps: S.n2, rise: (GY - LAND) / S.n2, run: S.run, w: S.w2, mat: 'marble', stringMat: 'plinthMarble', flying: true, runner: { w: 1.3, mat: 'carpetRunner' } });
    for (const side of [-1, 1]) balustrade(b, rf.edge(side), { posts: true });
    // the landing's edges: beside the flights, and over the drop at its sides
    balustrade(b, [[s * (S.w / 2), LAND, S.landZ - 0.08], [s * (S.x2 - S.w2 / 2), LAND, S.landZ - 0.08]], { posts: true });
    balustrade(b, [[s * (S.landX - 0.08), LAND, IN.z0 + 0.12], [s * (S.landX - 0.08), LAND, S.landZ]], { posts: true });
  }
  // the newels at the foot carry torcheres: bronze standards with five opal globes
  const torch = b.cached('kfTorchere', torchereParts);
  for (const s of [-1, 1]) {
    const x = s * (S.w / 2 - 0.11), z = S.foot + 0.3;
    b.box(x - 0.27, 0, z - 0.3, x + 0.27, 1.12, z + 0.3, 'plinthMarble', { bevel: 0.02 });
    b.box(x - 0.31, 1.12, z - 0.34, x + 0.31, 1.2, z + 0.34, 'marble', { bevel: 0.02, collide: false });
    b.box(x - 0.31, 0, z - 0.34, x + 0.31, 0.16, z + 0.34, 'marble', { bevel: 0.02, collide: false });
    const M = new THREE.Matrix4().makeTranslation(x, 1.2, z);
    b.inst(torch.metal, 'giltLeaf', M, { shadow: true });
    b.lamp(x, 1.2 + 1.55, z, { group: 'chandeliers', id: s < 0 ? 'torchereW' : 'torchereE', glow: torch.globes.clone().applyMatrix4(M), cord: false, power: 26, range: 12, color: 0xffd6a4 });
    b.solid(x - 0.27, 1.2, z - 0.3, x + 0.27, 3.0, z + 0.3);
  }
}
// a torchere: a fluted bronze standard on a tripod foot, and five globes (local, foot at 0)
function torchereParts() {
  const metal = lathe([[0.2, 0], [0.2, 0.04], [0.12, 0.1], [0.06, 0.22], [0.045, 0.3], [0.04, 1.1], [0.06, 1.16], [0.04, 1.22], [0.035, 1.4], [0.07, 1.45], [0.12, 1.47], [0.05, 1.5], [0, 1.5]], 12);
  const globes = [];
  const g = new THREE.SphereGeometry(0.085, 14, 10);
  globes.push(g.clone().translate(0, 1.64, 0));
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; globes.push(g.clone().translate(Math.cos(a) * 0.2, 1.53, Math.sin(a) * 0.2)); }
  const merged = new THREE.BufferGeometry();
  const parts = globes.map((q) => q.toNonIndexed());
  const n = parts.reduce((a, q) => a + q.attributes.position.count, 0);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
  let o = 0; for (const q of parts) { P.set(q.attributes.position.array, o * 3); N.set(q.attributes.normal.array, o * 3); U.set(q.attributes.uv.array, o * 2); o += q.attributes.position.count; }
  merged.setAttribute('position', new THREE.BufferAttribute(P, 3)); merged.setAttribute('normal', new THREE.BufferAttribute(N, 3)); merged.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  return { metal, globes: merged };
}

// ---------------------------------------------------------------- 2. columns, galleries and the bridge
function foyerGalleries(b) {
  // eight columns of green scagliola with gilt capitals on marble pedestals
  for (const [x, z] of COLS) {
    b.column(x, z, -0.03, COL_Y + 0.03, { r: 0.3, mat: 'verdeMarble', trim: 'giltLeaf', pedestal: 0.75, tile: 'plinthMarble', style: 'leaf' });
    if (Math.abs(x) === GX) b.box(x - 0.36, COL_Y, z - 0.36, x + 0.36, GY - 0.5, z + 0.36, 'plasterCream', { collide: false });
  }
  // the bridge across the foyer at gallery level: a beam cut into three flat arches between the
  // columns, carrying the floor the return flights arrive on
  b.wallX({ z: BRIDGE.zc, x0: -GX, x1: GX, y0: COL_Y, y1: GY - 0.12, t: BRIDGE.z1 - BRIDGE.z0, mat: 'plasterCream',
    openings: [{ c: 0, w: 6.6, h: 0, arch: true, rise: 0.75 }, { c: -6.3, w: 4.6, h: 0, arch: true, rise: 0.55 }, { c: 6.3, w: 4.6, h: 0, arch: true, rise: 0.55 }],
    trim: { faces: [1, -1], mat: 'giltLeaf', profile: PROFILES.archivolt } });
  b.slab(-GX, BRIDGE.z0, GX, BRIDGE.z1, GY, 0.12, { mat: 'plasterCream' });
  // the galleries round three sides
  for (const s of [-1, 1]) b.slab(Math.min(s * GX, s * IN.x1), IN.z0, Math.max(s * GX, s * IN.x1), IN.z1, GY, 0.5, { mat: 'plasterCream' });
  b.slab(-GX, IN.z0, GX, GZ, GY, 0.5, { mat: 'plasterCream' });
  // their floors: parquet, a red runner down the middle
  for (const s of [-1, 1]) {
    b.rect(Math.min(s * GX, s * IN.x1), IN.z0, Math.max(s * GX, s * IN.x1), IN.z1, GY, 'oakParquet');
    b.rect(Math.min(s * 9.75, s * 10.95), GZ - 0.9, Math.max(s * 9.75, s * 10.95), IN.z1 - 0.6, GY + 0.006, 'carpetRunner');
  }
  b.rect(-GX, IN.z0, GX, GZ, GY, 'oakParquet');
  b.rect(-10.95, IN.z0 + 0.8, 10.95, GZ - 0.9, GY + 0.006, 'carpetRunner');
  b.rect(-GX, BRIDGE.z0, GX, BRIDGE.z1, GY, 'oakParquet');
  b.rect(-9.75, BRIDGE.zc - 0.55, 9.75, BRIDGE.zc + 0.55, GY + 0.006, 'carpetRunner');
  // gilt balustrades along every edge (the ones on the stair are in foyerStair)
  const S = STAIR, at = 0.07;
  const run = (pts) => balustrade(b, pts.map(([x, z]) => [x, GY, z]), { posts: true });
  const seg = (a, c, k, axis) => { const n = Math.max(1, Math.round(Math.abs(c - a) / 3)); const pts = []; for (let i = 0; i <= n; i++) { const v = a + ((c - a) * i) / n; pts.push(axis === 'x' ? [v, k] : [k, v]); } run(pts); };
  for (const s of [-1, 1]) {
    seg(GZ, BRIDGE.z0, s * (GX - at), 'z');
    seg(BRIDGE.z1, IN.z1 - 0.1, s * (GX - at), 'z');
    seg(s * GX, s * S.landX, BRIDGE.z0 + at, 'x');
  }
  seg(-(S.x2 - S.w2 / 2), S.x2 - S.w2 / 2, BRIDGE.z0 + at, 'x');
  seg(-GX, GX, BRIDGE.z1 - at, 'x');
  seg(-GX, GX, GZ - at, 'x');
  // soffits under the galleries: coffers; the fronts: a fascia with a gilt bead and paterae
  for (const s of [-1, 1]) {
    coffers(b, { x0: Math.min(s * GX, s * IN.x1), x1: Math.max(s * GX, s * IN.x1), z0: IN.z0, z1: IN.z1, y: GY - 0.5, nx: 1, nz: 5, beam: 0.2, depth: 0.14, frameMat: 'stuccoCeiling', panelMat: 'coffer', bossMat: 'giltLeaf' });
    const F = wallFace(b, 'z', s * GX, -s);
    for (const [a, c] of [[IN.z0, BRIDGE.z0], [BRIDGE.z1, IN.z1]]) {
      F.moulding(PROFILES.string, Math.max(a, GZ - 0.1), c, GY - 0.54, 'giltLeaf');
      for (let z = Math.max(a, GZ) + 0.7; z < c - 0.4; z += 1.4) plaque(b, 'patera', patera, 0.28, 0.28, onFace(F, z, GY - 0.25, 0.002), nOf(F), { mat: 'giltLeaf', depth: 0.06, res: 20 });
    }
  }
  coffers(b, { x0: -GX, x1: GX, z0: IN.z0, z1: GZ, y: GY - 0.5, nx: 6, nz: 1, beam: 0.2, depth: 0.14, frameMat: 'stuccoCeiling', panelMat: 'coffer', bossMat: 'giltLeaf' });
  for (const [z, f] of [[GZ, 1], [BRIDGE.z1, 1], [BRIDGE.z0, -1]]) {
    const F = wallFace(b, 'x', z, f), lo = z === GZ ? GY - 0.54 : GY - 0.16;
    F.moulding(PROFILES.string, -GX, GX, lo, 'giltLeaf');
    if (z === GZ) for (let x = -GX + 0.8; x < GX - 0.4; x += 1.5) plaque(b, 'patera', patera, 0.28, 0.28, onFace(F, x, GY - 0.25, 0.002), nOf(F), { mat: 'giltLeaf', depth: 0.06, res: 20 });
  }
  // masks on the bridge's keystones, garlands in its spandrels
  for (const f of [-1, 1]) {
    const F = wallFace(b, 'x', f > 0 ? BRIDGE.z1 : BRIDGE.z0, f);
    for (const x of [-4.95, -1.8, 1.8, 4.95]) garland(b, 1.1, 0.22, onFace(F, x, GY - 0.22), nOf(F), { mat: 'giltLeaf', r: 0.05 });
  }
}

// ---------------------------------------------------------------- 2. the foyer's wall faces
function foyerWalls(b) {
  const Ww = wallFace(b, 'z', IN.x0, 1), We = wallFace(b, 'z', IN.x1, -1), Ws = wallFace(b, 'x', IN.z1, -1), Wn = wallFace(b, 'x', IN.z0, 1);
  const office = [[IN.z0 + 1.6 - 0.95, IN.z0 + 1.6 + 0.95]];
  const dent = { at: 0.08, size: [0.07, 0.09, 0.08], gap: 0.15, height: 0.09 };
  const pil = [bayL(1), bayL(2), bayL(3)];
  // ---- down below, under the galleries: marble dado, red damask in gilt frames, pilasters
  for (const W of [Ww, We]) {
    finish(W, IN.z0, IN.z1, office, { crown: GY - 0.5 });
    for (const z of pil) W.pilaster(z, 0, GY - 0.55, { w: 0.5, d: 0.08, mat: 'plasterCream', cap: 'giltLeaf', flutes: 3, capH: 0.3 });
    // (on the east the back bar and its mirrors take the middle of the wall)
    const bar = W === We ? [[BAR.z0 - 0.3, BAR.z1 + 0.3]] : [];
    panels(W, IN.z0, IN.z1, [...office, ...bar, ...pil.map((z) => [z - 0.3, z + 0.3])], 1.3, 4.1, { field: 'damaskWall' });
  }
  const archGaps = ARCHES.map((a) => [a.x - a.w / 2 - 0.3, a.x + a.w / 2 + 0.3]);
  finish(Ws, IN.x0, IN.x1, archGaps, {});
  panels(Ws, IN.x0, IN.x1, [...archGaps, [-GX - 0.3, -GX + 0.3], [GX - 0.3, GX + 0.3]], 1.3, 4.1, { field: 'damaskWall' });
  // the north wall (the auditorium's): architraves round its doors, dado, damask beside the landing
  const sd = K.WALL.stallsDoors.map((d) => doorRect(d, IN.z0)), cd = K.WALL.circleDoors.map((d) => doorRect(d, IN.z0));
  const doorGaps = sd.map((r) => [r.x0 - 0.3, r.x1 + 0.3]);
  for (const [a, c] of [[IN.x0, -STAIR.landX], [STAIR.landX, IN.x1]]) finish(Wn, a, c, doorGaps, {});
  finish(Wn, -STAIR.landX, STAIR.landX, [], { y: LAND, dado: 0.9 });
  panels(Wn, -STAIR.landX, STAIR.landX, [[-0.9, 0.9]], LAND + 1.15, GY - 1.0, { field: 'damaskWall' });
  for (const r of [...sd, ...cd]) {
    const P = (x, y) => Wn.P(x, y, 0);
    b.sweep(PROFILES.architrave, [P(r.x0, r.y0), P(r.x0, r.y1), P(r.x1, r.y1), P(r.x1, r.y0)], 'stone', { up: new THREE.Vector3(0, 0, 1), flip: false });
    Wn.moulding(PROFILES.crown, r.x0 - 0.38, r.x1 + 0.38, r.y1 + 0.26, 'stone');
    Wn.box(r.x0 - 0.25, r.y1 + 0.24, r.x1 + 0.25, r.y1 + 0.27, 0, 0.05, 'stone');
  }
  for (const [i, r] of sd.entries()) plaque(b, i ? 'maskComic' : 'maskTragic', mask(!!i), 0.6, 0.72, onFace(Wn, (r.x0 + r.x1) / 2, r.y1 + 0.95), [0, 0, 1], { mat: 'giltLeaf', depth: 0.07, res: 36 });
  for (const r of cd) plaque(b, 'lyre', lyre, 0.7, 0.8, onFace(Wn, (r.x0 + r.x1) / 2, r.y1 + 0.95), [0, 0, 1], { mat: 'giltLeaf', depth: 0.06, res: 36 });
  // the town's crest over the landing, high up, gilded: the first thing you see coming in
  plaque(b, 'crestBig', cartouche(crest, 0.62), 2.6, 2.6, onFace(Wn, 0, 7.9), [0, 0, 1], { mat: 'giltLeaf', depth: 0.16, res: 72 });
  for (const s of [-1, 1]) garland(b, 1.5, 0.4, onFace(Wn, s * 2.35, 8.9), [0, 0, 1], { mat: 'giltLeaf' });
  plaque(b, 'lyreCartouche', cartouche(lyre, 0.6), 1.1, 1.0, onFace(Wn, 0, LAND + 1.55), [0, 0, 1], { mat: 'giltLeaf', depth: 0.08, res: 48 });
  // north gallery under the crest: consoles carry it on the wall
  const con = b.cached('kfConsole', () => consoleBracket(0.34, 0.46, 0.16));
  for (let x = -GX + 1.0; x < GX - 0.5; x += 2.0) if (Math.abs(x) > 0.5) b.inst(con, 'stuccoCeiling', new THREE.Matrix4().makeTranslation(x, GY - 0.5, IN.z0), { shadow: false });
  // ---- up above, round the galleries: dado, pilasters, windows (west), mirrors (east)
  for (const W of [Ww, We]) {
    finish(W, IN.z0, IN.z1, [], { y: GY, dado: 0.9 });
    for (const z of [IN.z0 + 0.4, ...pil, IN.z1 - 0.4]) W.pilaster(z, GY, FRIEZE, { w: 0.55, d: 0.09, mat: 'plasterCream', cap: 'giltLeaf', flutes: 3 });
  }
  finish(Wn, IN.x0, IN.x1, cd.map((r) => [r.x0 - 0.3, r.x1 + 0.3]), { y: GY, dado: 0.9 });
  finish(Ws, IN.x0, -GX + 0.1, [], { y: GY, dado: 0.9 }); finish(Ws, GX - 0.1, IN.x1, [], { y: GY, dado: 0.9 });
  Ws.moulding(PROFILES.string, -GX, GX, GY, 'stone');
  for (const x of [-7.4, -2.6, 2.6, 7.4]) Ws.pilaster(x, GY, FRIEZE, { w: 0.55, d: 0.09, mat: 'plasterCream', cap: 'giltLeaf', flutes: 3 });
  // the mirrors, in gilt frames and stone architraves, facing the windows across the foyer
  const rnd = rng(77);
  for (let i = 0; i < BAYS; i++) {
    const pts = archOutline(bayC(i), WIN.w, WIN.sill, WIN.h, WIN.rise);
    We.poly(pts, 0.02, 'mirrorGlass');
    We.outline(PROFILES.string, pts, 'giltLeaf', { d: 0.02, shadow: false });
    b._trim('z', FY.x1, T, Y0, { c: bayC(i), w: WIN.w, sill: WIN.sill - Y0, h: WIN.h, arch: true, rise: WIN.rise }, { faces: [-1], mat: 'stone' });
    // where damp got behind the glass the silver has gone grey
    for (let k = 0; k < 3; k++) {
      const s0 = bayC(i) + (rnd() - 0.5) * (WIN.w - 0.5), y0 = WIN.sill + 0.15 + rnd() * (k ? 2.6 : 0.3), r = 0.08 + rnd() * 0.2;
      We.poly(Array.from({ length: 9 }, (_, j) => { const a = (j / 9) * Math.PI * 2, rr = r * (0.6 + 0.5 * rnd()); return [s0 + Math.cos(a) * rr * 1.3, y0 + Math.sin(a) * rr]; }), 0.022, 'mirrorFoxed');
    }
  }
  // friezes and the cornice under the ceiling, all round
  for (const [W, a, c] of [[Ww, IN.z0, IN.z1], [We, IN.z0, IN.z1], [Ws, IN.x0, IN.x1], [Wn, IN.x0, IN.x1]]) {
    W.box(a, FRIEZE, c, CORNICE, 0, 0.03, 'plasterCream', { proxy: true });
    W.moulding(PROFILES.string, a - 0.06, c + 0.06, FRIEZE - 0.05, 'giltLeaf');
    W.moulding(PROFILES.cornice, a - 0.32, c + 0.32, CORNICE, 'stuccoCeiling', { dentils: dent });
  }
  for (const W of [Ww, We]) for (let i = 0; i < BAYS; i++) {
    plaque(b, i % 2 ? 'maskComic' : 'maskTragic', mask(!!(i % 2)), 0.42, 0.46, onFace(W, bayC(i), (FRIEZE + CORNICE) / 2, 0.03), nOf(W), { mat: 'giltLeaf', depth: 0.05, res: 30 });
    for (const sd2 of [-1, 1]) garland(b, 1.1, 0.16, onFace(W, bayC(i) + sd2 * 0.95, CORNICE - 0.06, 0.03), nOf(W), { mat: 'giltLeaf', r: 0.045 });
  }
  for (const W of [Ws, Wn]) for (let x = -10.5; x <= 10.51; x += 3.0) plaque(b, 'patera', patera, 0.34, 0.34, onFace(W, x, (FRIEZE + CORNICE) / 2, 0.03), nOf(W), { mat: 'giltLeaf', depth: 0.06, res: 20 });
  // the clock over the middle arch, stopped; a lyre and garlands over it
  printPanel(b, 'foyer:clock', 'clock', onFace(Ws, 0, 6.95, 0.06), nOf(Ws), 1.3, 1.3, { round: true });
  const ring = b.cached('kfClockRing', () => new THREE.TorusGeometry(0.7, 0.06, 8, 40));
  b.inst(ring, 'giltLeaf', new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)).setPosition(...onFace(Ws, 0, 6.95, 0.06)), { shadow: true });
  Ws.box(-0.75, 6.2, 0.75, 7.7, 0, 0.05, 'plasterCream');
  plaque(b, 'lyreCartouche', cartouche(lyre, 0.6), 1.1, 1.0, onFace(Ws, 0, 8.55), nOf(Ws), { mat: 'giltLeaf', depth: 0.08, res: 48 });
  for (const s of [-1, 1]) garland(b, 1.4, 0.32, onFace(Ws, s * 1.55, 8.9), nOf(Ws), { mat: 'giltLeaf' });
}

// ---------------------------------------------------------------- 2. counters, cases, the piano's place
function foyerFurniture(b) {
  // the cloakroom (west): a long oak counter, the numbered hooks behind it
  counter(b, -10.0, BAR.z0, BAR.z1, 0, 1, { top: 'marble' });
  hookRails(b, IN.x0, BAR.z0 - 0.25, bayL(2) - 0.35, 1, 0);
  hookRails(b, IN.x0, bayL(2) + 0.35, BAR.z1 + 0.1, 1, 0);
  printPanel(b, 'foyer:cloakroomSign', 'sign', [IN.x0 + 0.016, 2.75, (bayL(1) + bayL(2)) / 2], [1, 0, 0], 1.4, 0.32);
  // the bar (east): counter, back bar with mirror panels and glass shelves
  counter(b, 10.0, BAR.z0, BAR.z1, 0, -1, { top: 'marble' });
  const We = wallFace(b, 'z', IN.x1, -1), bz0 = BAR.z0 - 0.2, bz1 = BAR.z1 + 0.1, pil = bayL(2);
  We.box(bz0, 0, bz1, 0.92, 0, 0.45, 'oakDoor', { collide: true });
  We.box(bz0 - 0.05, 0.92, bz1 + 0.05, 0.97, 0, 0.5, 'marble', { bevel: 0.01 });
  // two mirror panels either side of the pilaster, glass shelves on brass uprights
  for (const [a, c] of [[bz0 + 0.1, pil - 0.3], [pil + 0.3, bz1 - 0.1]]) {
    We.quad(a, 1.2, c, 2.9, 0.03, 'mirrorGlass');
    We.frame(PROFILES.string, a, 1.2, c, 2.9, 'brass58', { d: 0.03, shadow: false });
    for (const y of [1.45, 1.95, 2.45]) We.box(a, y, c, y + 0.018, 0.03, 0.28, 'glass', { bevel: 0 });
    for (const z of [a, c]) We.box(z - 0.02, 1.2, z + 0.02, 2.95, 0.03, 0.3, 'brass58', { bevel: 0.003 });
  }
  We.box(bz0 - 0.1, 2.95, bz1 + 0.1, 3.12, 0, 0.36, 'oakDoor', { bevel: 0.01 });
  printPanel(b, 'foyer:barSign', 'sign', [IN.x1 - 0.365, 3.03, (bz0 + bz1) / 2], [-1, 0, 0], 2.4, 0.14);
  // the small bar on the east gallery, by the window onto the square (the bay's mirror behind it)
  counter(b, FRONT_PLACES.galleryBar.top[0], -75.4, -73.0, GY, -1, { top: 'marble', d: 0.5, flap: 0.6 });
  We.box(-75.3, GY + 1.5, -73.1, GY + 1.52, 0.03, 0.25, 'glass', { bevel: 0 });
  // the dais where the grand piano stands (the piano is another builder's), brass-edged
  const [px, py, pz] = FRONT_PLACES.piano.pos;
  // (square, so the parquet lies in straight courses; a round top smeared it into a gold disc)
  b.box(px - 1.3, 0, pz - 1.1, px + 1.3, py, pz + 1.1, 'oakParquet', { bevel: 0.01 });
  b.box(px - 1.32, py - 0.035, pz - 1.12, px + 1.32, py - 0.008, pz + 1.12, 'brass58', { collide: false, shadow: false });
  // a showcase of photographs of the great nights on the west wall, by the stair
  posterCase(b, 'poster:foyer:1', onFace(wallFace(b, 'x', STAIR.landZ, 1), -STAIR.w / 2 - 0.52, 1.45, 0), [0, 0, 1], 0.5, 0.7);
  posterCase(b, 'poster:foyer:2', onFace(wallFace(b, 'x', STAIR.landZ, 1), STAIR.w / 2 + 0.52, 1.45, 0), [0, 0, 1], 0.5, 0.7);
}

// ---------------------------------------------------------------- 2. the lights
function foyerLights(b) {
  // three chandeliers in the row over the entrance; the middle one fell (its crystal and its
  // frame are all over the floor)
  chandelier(b, CHANDELIERS[0][0], CEIL - 0.012, CHANDELIERS[0][1], { id: 'chandelierW', chain: 1.5 });
  chandelier(b, CHANDELIERS[2][0], CEIL - 0.012, CHANDELIERS[2][1], { id: 'chandelierE', chain: 1.5 });
  fallenChandelier(b, CHANDELIERS[1][0], CEIL - 0.012, CHANDELIERS[1][1], 0);
  // 1958 brass wall lights: under the galleries, by the arches, over the landing, round the galleries
  const Ww = wallFace(b, 'z', IN.x0, 1), We = wallFace(b, 'z', IN.x1, -1), Ws = wallFace(b, 'x', IN.z1, -1), Wn = wallFace(b, 'x', IN.z0, 1);
  const put = (W, s, y, id, d = 0.08) => wallLight(b, ...onFace(W, s, y, d), W.n.x, W.n.z, { id });
  put(Ww, bayL(1), 2.6, 'foyerW1'); put(Ww, bayL(3), 2.6, 'foyerW2');
  put(We, bayL(1), 3.2, 'foyerE1'); put(We, bayL(3), 3.2, 'foyerE2');
  put(Ws, -2.2, 2.7, 'foyerS1', 0.012); put(Ws, 2.2, 2.7, 'foyerS2', 0.012);
  put(Wn, -3.0, LAND + 1.45, 'landingW', 0.012); put(Wn, 3.0, LAND + 1.45, 'landingE', 0.012);
  for (const [i, z] of [bayL(1), bayL(2), bayL(3)].entries()) { put(Ww, z, GY + 2.0, 'galleryW' + (i + 1), 0.09); put(We, z, GY + 2.0, 'galleryE' + (i + 1), 0.09); }
}

// ---------------------------------------------------------------- 2. wear
function foyerWear(b) {
  const rnd = rng(1979);
  const Ww = wallFace(b, 'z', IN.x0, 1), We = wallFace(b, 'z', IN.x1, -1), Ws = wallFace(b, 'x', IN.z1, -1), Wn = wallFace(b, 'x', IN.z0, 1);
  // the walking line from the middle arch to the stair, round the fallen chandelier
  b.decal([-1.1, 0, -74.6], [0, 1, 0], 1.6, 3.6, [1, 0], { rot: 0.15 });
  b.decal([-0.4, 0, -77.4], [0, 1, 0], 1.8, 2.6, [1, 0], { rot: -0.4 });
  // damp rising at the foot of the walls, worst on the north side by the water
  // (not across the doorways and arches, nor behind the stair's landing)
  const office = [[IN.z0 + 1.6 - 0.65, IN.z0 + 1.6 + 0.65]];
  const north = [...K.WALL.stallsDoors.map((d) => [d.x - d.w / 2, d.x + d.w / 2]), [-STAIR.landX, STAIR.landX]];
  for (const [W, a, c, k, gaps] of [[Ww, IN.z0, IN.z1, 1, office], [We, IN.z0, IN.z1, 1, office], [Wn, IN.x0, IN.x1, 1.6, north], [Ws, IN.x0, IN.x1, 0.7, ARCH_GAPS()]]) {
    for (let s = a + 0.7; s < c - 0.6; s += 1.8 + rnd() * 1.4) { const w = 1.5 + rnd(); if (clearOf(gaps, s, w)) W.decal(s, 0.7 * k, w, 1.2 * k, [1, 1], { d: 0.014 }); }
  }
  // runs of stain under the windows and down from the cornice
  for (let i = 0; i < BAYS; i++) {
    Ww.decal(bayC(i) + (rnd() - 0.5) * 0.6, WIN.sill - 0.9, 0.9, 1.6, [0, 1], { d: 0.004 });
    Ww.decal(bayC(i) + 1.3, CORNICE - 1.0, 0.7, 1.8, [0, 1], { d: 0.004 });
    We.decal(bayC(i) - 1.3, CORNICE - 1.1, 0.7, 1.9, [0, 1], { d: 0.004 });
  }
  for (const x of [-8.6, -6.1, 6.0, 8.8, 1.9]) Ws.decal(x, CORNICE - 1.0, 0.8, 1.8, [0, 1], { d: 0.004 });
  // soot above the wall lights
  for (const [W, s, y] of [[Ww, bayL(1), 3.1], [Ww, bayL(3), 3.1], [Ws, -2.2, 3.2], [Ws, 2.2, 3.2]]) W.decal(s, y + 0.5, 0.6, 0.9, [2, 1], { d: 0.004 });
  // the lost coffer: its plaster lies on the gallery below it
  b.decal([cofX(6), GY, cofZ(1)], [0, 1, 0], 2.0, 1.6, [3, 1], { rot: 0.4 });
  b.decal([cofX(6) - 0.6, 0, cofZ(1) + 0.9], [0, 1, 0], 1.6, 1.2, [3, 1], { rot: 1.2 });
  // leaves blown in: in the corners, against the stair, on the water
  for (let k = 0; k < 18; k++) {
    const corner = k % 6;
    const [x, z] = corner === 0 ? [IN.x0 + 0.5 + rnd(), IN.z1 - 0.4 - rnd()] : corner === 1 ? [IN.x1 - 0.5 - rnd(), IN.z1 - 0.4 - rnd()] : corner === 2 ? [(rnd() - 0.5) * 4, STAIR.foot + 0.3 + rnd() * 0.5]
      : corner === 3 ? [-7 - rnd() * 4, IN.z0 + 0.5 + rnd() * 2.5] : corner === 4 ? [7 + rnd() * 4, IN.z0 + 0.5 + rnd() * 2.5] : [(rnd() - 0.5) * 3, IN.z1 - 0.5 - rnd() * 1.5];
    b.decal([x, 0, z], [0, 1, 0], 0.5 + rnd() * 0.8, 0.4 + rnd() * 0.6, [3, 0], { rot: rnd() * 6 });
  }
  // dust on the galleries, scuffs on the stair carpet
  for (const s of [-1, 1]) for (let z = IN.z0 + 1.5; z < IN.z1 - 1; z += 3.2) b.decal([s * (GX + 1.35), GY + 0.007, z + rnd()], [0, 1, 0], 1.4, 2.2, [1, 0], { rot: rnd() * 0.4 });
}

// ---------------------------------------------------------------- bookmarks, light probes, spawn
function frontSetup(b) {
  b.spawns.start = { pos: [...K.start.pos], yaw: K.start.yaw };
  b.marks.portico = { pos: [3.5, Y0 + 1.62, -57.5], look: [-0.5, 3.6, PO.z0] };
  b.marks.vestibule = { pos: [3.1, 1.62, VI.z1 - 0.55], look: [-4.6, 1.3, -70.3] };
  b.marks.foyer = { pos: [-6.4, 1.62, IN.z1 - 0.9], look: [2.2, 4.4, -82.5] };
  b.marks.stair = { pos: [-7.6, GY + 1.62, BRIDGE.zc + 0.3], look: [2.5, 3.2, -82.5] };
  b.marks.doors = { pos: [6.9, 1.62, -74.4], look: [7.7, 3.1, IN.z0] };
  // where this half's air is, for bounced light, and where its reflection photo is taken (the
  // hall's builder widens both to the whole Kursaal)
  b.gi = { min: [FY.x0 - OUT, Y0, IN.z0], max: [FY.x1 + OUT, CEIL, K.street.z + 3], res: [10, 5, 12] };
  b.env = { pos: [0, 3.0, -79.5], min: [IN.x0, 0, IN.z0], max: [IN.x1, CEIL, IN.z1] };
}

// ---------------------------------------------------------------- scaffolding for the other half
// Until the auditorium is built (kursaal.hall.js is still empty), the foyer would end in the
// open air. So: if nothing at all is added to the zone after the front, a plain stand-in of the
// auditorium's south wall goes up at build time, its doors blind. The moment the other half adds
// anything, the stand-in is not built.
function standInForTheHall(b) {
  const sig = () => {
    let n = b.col.length * 7 + b.extras.length * 13 + b.lamps.length * 17 + b.waters.length * 19;
    for (const e of b.buckets.values()) n += e.pos.length;
    for (const e of b.insts.values()) n += e.matrices.length * 3;
    return n;
  };
  const mine = sig(), build = b.build.bind(b);
  b.build = () => {
    if (sig() === mine) {
      const W = K.WALL, doors = [...W.stallsDoors, ...W.circleDoors];
      b.wallX({ z: (W.z0 + W.z1) / 2, x0: -16, x1: 16, y0: Y0, y1: W.top, t: W.z1 - W.z0, mat: 'ashlar', openings: doors.map((d) => ({ c: d.x, w: d.w, sill: (d.sill ?? 0) - Y0, h: d.h })) });
      for (const d of doors) {
        const r = doorRect(d, W.z0);
        b.box(r.x0, r.y0, W.z0, r.x1, r.y1, W.z0 + 0.12, 'black', { bevel: 0 });
      }
      b.solid(-16.6, Y0, W.z0 - 0.6, 16.6, Y0 + 4, W.z0);
    }
    return build();
  };
}
