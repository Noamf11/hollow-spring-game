// Rue Tiède, the street behind the baths (zone `street`, docs/town.md section 5).
//
// A 16 m canyon between the baths' street front (built by the `baths` zone) and the south row of
// shops and the Hôtel des Cures. It is level at its west end, where the fire brigade fenced it off
// in 1979, and falls 1 in 17 from x 12 to the railway viaduct at x 48, into the cold flood that
// never went down: dry to about x 20, half a metre at x 28, deep enough to swim at x 44, up to
// the arch under the viaduct. The laundry footbridge crosses it at x -21..-18, broken in the
// middle; the pharmacy on the corner of the side lane can be entered; everything else is shut,
// shutters down since 18:30 on Friday 23 March 1979.
//
// Every meeting point comes from town.layout.js (T). This zone owns the south row's fronts (the
// walls themselves, z 48.6..49.2, with the hotel's: the hotel zone only dresses their inner face),
// the street floor between the two rows, the bridge, the marquee, the balcony and the viaduct.
//
// Cells (docs/town.md section 8): b.region 'low' holds everything below 4 m, 'high' the facades
// above, the roofs, the bridge's girders and the viaduct's top.
//
// Ids: lamps of groups `brackets` (bracketN1..N3, bracketS1..S3), `marquee` (marquee1..4) and
// `cross` (the pharmacy's neon cross); water `street.flood`; marks below (MARKS.street).
import * as THREE from 'three';
import { ZoneBuilder } from '../kit/builder.js';
import { PROFILES } from '../kit/ornament.js';
import * as wear from '../kit/wear.js';
import * as print from '../kit/print.js';
import { T } from './town.layout.js';
import { PAINT, southFace, windowSet, shutterState, shopfront, dressFacade, roof, lettering, boxOf } from './street.parts.js';
import { buildHotelFront } from './street.hotel.js';
import { buildStreetCars, COVERED } from './street.cars.js';
import { isLoaded } from '../kit/models.js';
import { rng } from '../../util.js';

const S = T.street, H = T.hotel, PH = T.pharmacy, BR = T.roofs.bridge;
const FZ = S.z1;                       // 48.6: the south row's fronts
const WALL = 0.6;
const WATER = T.y.coldWater;           // -1.35
// The ground: level to x 12, then down 1 in 17 (the sidewalk reaches -3.0 at x 48).
const FALL = (S.bottom.y - T.y.street) / (S.bottom.x - S.slopeFrom);     // per metre, negative
export const walkY = (x) => T.y.street + Math.max(0, x - S.slopeFrom) * FALL;   // sidewalks
export const roadY = (x) => walkY(x) - (T.y.street - S.roadY);                  // the roadway, 15 cm lower
const X0 = S.x0, X1 = 52;              // the street runs on under the viaduct to x 52

// The south row, west to east (docs/town.md): x range, eaves, floor heights above the ground
// floor, plaster, the shop and its paint. The hotel (x -30..-6) is built by street.hotel.js.
const ROW = [
  { id: 'barber', x0: -36, x1: -30, eaves: 9.0, floors: [4.8, 3.6], plaster: PAINT.sage, name: 'COIFFEUR', paint: PAINT.navy, door: 'left', shutter: 'down', sub: 'HOMMES' },
  { id: 'confectioner', x0: -6, x1: 0, eaves: 15, floors: [4.6, 3.8, 3.6], plaster: PAINT.rose, name: 'CONFISERIE', paint: PAINT.oxblood, door: 'left', shutter: 'up', sub: 'FERMÉ', display: 'eggs' },
  { id: 'music', x0: 0, x1: 6, eaves: 15, floors: [4.6, 3.8, 3.6], plaster: PAINT.ochre, name: 'MUSIQUE', paint: PAINT.green, door: 'right', shutter: 'up', sub: 'PARTITIONS', display: 'music' },
  { id: 'hatter', x0: 20, x1: 28, eaves: 14.5, floors: [4.6, 3.8, 3.6], plaster: PAINT.buff, name: 'CHAPELLERIE', paint: PAINT.black, door: 'left', shutter: 'up', display: 'hats' },
  { id: 'photographer', x0: 28, x1: 36, eaves: 14.5, floors: [4.6, 3.8, 3.6], plaster: PAINT.grey, name: 'PHOTOGRAPHIE', paint: PAINT.brown, door: 'right', shutter: 'half', display: 'portraits' },
  { id: 'souvenirs', x0: 36, x1: 44, eaves: 14.5, floors: [4.6, 3.8, 3.6], plaster: PAINT.cream, name: 'SOUVENIRS', paint: PAINT.blue, door: 'right', shutter: 'up', sub: 'CARTES POSTALES', display: 'postcards', flooded: true },
];

export function buildStreet(mats) {
  const b = new ZoneBuilder('street', mats);
  const R = rng(4108);
  b.region = 'low';
  ground(b, R);
  westEnd(b, R);
  b.region = null;
  for (const h of ROW) house(b, h, R);
  pharmacy(b, R);
  sideLane(b, R);
  buildHotelFront(b, { FZ, walkY, R });
  b.region = 'high';
  bridge(b, R);
  viaduct(b, R);
  b.region = 'low';
  lamps(b);
  things(b, R);
  buildStreetCars(b, { roadY });      // real cars, where their models are loaded (street.cars.js)
  b.region = null;

  // The cold flood: dark, still and mirror-like, with leaves and one floating hat; no steam.
  // It runs from where the roadway dips under it (x 17) to the arch, into the flooded shops.
  const flood = { id: 'street.flood', x0: 16.8, z0: S.z0, x1: X1, z1: FZ + 3.6, floorY: roadY(48), level: WATER, fullLevel: WATER, emptyLevel: roadY(48) - 0.2,
    caustics: 0.15, murk: 0.7, leaves: 34, slope: { axis: 'x', y0: roadY(S.slopeFrom), y1: roadY(48), from: S.slopeFrom, to: 48 } };
  b.water(flood);
  // the old flood's tide mark, 0.45 m above the water, on everything down at the east end
  wear.tideLine(b, WATER + 0.45, { box: [14, S.z0 - 1, X1, FZ + 4], reach: 0.7, strength: 0.9, salt: 0.5 });
  wear.dust(b, 0.45);
  if (print.loaded()) print.floating(b, ['news.front', 'programme.cover', 'poster.printemps'], { x0: 24, z0: 37, x1: 46, z1: 45, level: WATER }, 6, { seed: 41 });

  // Bounced light and the reflection photo: the whole canyon, up to the bridge's roof.
  b.gi = { min: [X0, -3.5, S.z0 - 0.5], max: [X1, 12, FZ + 1], res: [16, 4, 4] };
  b.env = { pos: [8, 1.2, 40.6], min: [X0, -3.5, S.z0], max: [X1, 18, FZ] };
  b.bake = { times: { golden: 0, dusk: 2 } };

  // Where tests and the debug camera start: on the north sidewalk by the baths' door.
  b.spawns.start = { pos: [3.0, T.y.street + 0.05, 36.4], yaw: Math.PI / 2 };
  b.spawns.bridge = { pos: [-19.5, BR.floor + 0.05, 46.6], yaw: Math.PI };
  b.spawns.hotelFront = { pos: [-18, T.y.street + 0.05, 44.8], yaw: Math.PI };
  b.spawns.flood = { pos: [26.0, walkY(26) + 0.05, 46.6], yaw: -Math.PI / 2 };
  // Bookmarks (docs/town.md "Bookmarks"; MARKS.street in town.layout.js).
  const E = 1.62;
  Object.assign(b.marks, {
    street: { pos: [10.5, walkY(10.5) + E, 40.4], look: [-24, 3.2, 41.6] },
    bridge: { pos: [-20.85, 6.8 + E, 40.0], look: [-36, 4.2, 41.2] },
    bridgeDown: { pos: [-20.85, 6.8 + E, 40.6], look: [-18.5, -0.9, 43.2] },
    bathFront: { pos: [0.6, T.y.street + E, 35.2], look: [0.2, 1.8, 30.0] },
    hotelFront: { pos: [-15.6, T.y.street + E, 46.2], look: [-19.4, 1.4, 48.7] },
    pharmacy: { pos: [10.4, T.y.street + E, 46.4], look: [11.6, 0.8, 49.6] },
    flood: { pos: [24.5, WATER + 0.35, 41.0], look: [50, -0.5, 40.6] },
    side: { pos: [-33.0, T.y.street + E, 40.0], look: [10, 2.2, 42.0] },
  });

  const zone = b.build();
  zone.title = 'Rue Tiède';
  zone.areas = T.areas.street;
  zone.parts = b.parts || {};
  return zone;
}

// ---------------------------------------------------------------- the ground
// Sidewalks of granite flags, curbs, the roadway of setts; a quad per piece between x stations,
// so the slope is exact (the ground is straight between them).
function ground(b, R) {
  const xs = [X0, -24, -12, 0, S.slopeFrom, 24, 36, 48, X1];
  const wetAt = (y) => Math.max(0, Math.min(1, (WATER + 0.35 - y) / 0.35));
  const strip = (z0, z1, yfn, mat, { collide = true } = {}) => {
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i], c = xs[i + 1], ya = yfn(a), yc = yfn(c);
      const P = [a, ya, z0, a, ya, z1, c, yc, z1, a, ya, z0, c, yc, z1, c, yc, z0];
      const n = new THREE.Vector3(ya - yc, c - a, 0).normalize();
      const N = []; for (let k = 0; k < 6; k++) N.push(n.x, n.y, n.z);
      const W = new Float32Array([wetAt(ya), wetAt(ya), wetAt(yc), wetAt(ya), wetAt(yc), wetAt(yc)]);
      b.addArrays(new Float32Array(P), new Float32Array(N), mat, null, [1, 1], true, true, null, W);
      if (collide) b.col.push(new Float32Array(P));
    }
  };
  const [n0, n1] = S.sidewalkN, [s0, s1] = S.sidewalkS;
  strip(n0, n1, walkY, 'paving');
  strip(s0, s1, walkY, 'paving');
  strip(n1, s0, roadY, 'setts');
  // curbs: granite blocks, 0.15 high, 0.3 wide, the street's two long edges
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], c = xs[i + 1];
    for (const [z0, z1] of [[n1 - 0.3, n1], [s0, s0 + 0.3]]) {
      const g = curbPiece(a, c, z0, z1, (x) => walkY(x) + 0.005, roadY);
      b.add(g, 'curbStone', { collide: true });
    }
  }
  // a gutter of darker setts along each curb, where water and leaves gather
  wear.walk(b, [[X0 + 1, 34.3], [14, 34.3]], walkY(0) + 0.002, { width: 1.1, seed: 5 });
  wear.walk(b, [[X0 + 1, 46.9], [16, 46.9]], walkY(0) + 0.002, { width: 1.2, seed: 6 });
  // under the ground: a deep box, so nothing is seen below the slope's edges
  b.box(X0, -4.2, S.z0, X1, -3.4, FZ, 'concrete', { collide: false });
  // coal hatches along the north sidewalk, drains at the curbs, manhole covers in the roadway
  for (const x of [-27, -15.5, -8, 6.5, 13.5]) {
    const y = walkY(x);
    b.box(x - 0.42, y - 0.01, 33.0, x + 0.42, y + 0.012, 33.62, 'ironGreen', { collide: false, bevel: 0.004 });
    b.box(x - 0.36, y + 0.012, 33.08, x + 0.36, y + 0.016, 33.54, 'ironRusty', { collide: false, bevel: 0 });
  }
  for (const x of [-30, -16, -2, 10]) for (const z of [35.75, 45.45]) {
    const y = roadY(x);
    b.box(x - 0.3, y - 0.01, z - 0.18, x + 0.3, y + 0.008, z + 0.18, 'ironRusty', { collide: false, bevel: 0 });
  }
  for (const x of [-22, 4]) b.cyl(x, roadY(x) - 0.02, 40.6, 0.33, 0.03, 'ironRusty', { seg: 20, collide: false });
  // leaves blown against the curbs and the house fronts, and grime at the foot of the fronts
  for (let i = 0; i < 26; i++) {
    const x = X0 + 1 + R() * (S.slopeFrom + 6 - X0), z = [35.4, 45.8, 48.35, 32.9][i % 4] + (R() - 0.5) * 0.3;
    const y = (i % 4 === 0 || i % 4 === 1) && z < 45.7 && z > 35.5 ? roadY(x) : walkY(x);
    wear.decal(b, [x, y + 0.004, z], [0, 1, 0], 0.7 + R() * 0.9, 0.3 + R() * 0.3, 'blotch', { rot: R() * 0.4, tint: [0.75, 0.58, 0.32] });
  }
  wear.floor(b, [X0 + 1, S.sidewalkS[0] + 0.4, S.slopeFrom, FZ - 0.2], walkY(0) + 0.003, { count: 8, seed: 31 });
  wear.floor(b, [X0 + 1, S.z0 + 0.3, S.slopeFrom, S.sidewalkN[1] - 0.3], walkY(0) + 0.003, { count: 8, seed: 33 });
}

// One straight piece of curb from x a to c, z0..z1: top at top(x), its road face down to road(x).
function curbPiece(a, c, z0, z1, top, road) {
  const ta = top(a), tc = top(c), ra = road(a) - 0.1, rc = road(c) - 0.1;
  const P = [];
  const q = (p0, p1, p2, p3) => P.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  q([a, ta, z0], [a, ta, z1], [c, tc, z1], [c, tc, z0]);                       // top
  q([a, ra, z0], [a, ta, z0], [c, tc, z0], [c, rc, z0]);                       // north face
  q([a, ra, z1], [c, rc, z1], [c, tc, z1], [a, ta, z1]);                       // south face
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- the west end
// The fire brigade's corrugated fence across the street at x -36: 3.2 m of iron sheets on posts,
// a thin top you cannot climb; sawhorses saying ROUTE BARRÉE and a wall of sandbags.
function westEnd(b, R) {
  const x = S.fence, y = T.y.street - 0.15;
  for (let z = S.z0; z < FZ - 0.05; z += 0.86) {
    const z1 = Math.min(FZ, z + 0.9), lean = (R() - 0.5) * 0.04, h = 3.15 + R() * 0.1;
    b.shape(new THREE.BoxGeometry(0.02, h, z1 - z), 'fenceIron', { pos: [x - 0.05 + lean, y + h / 2, (z + z1) / 2], rot: [0, 0, lean * 0.5], proxy: true });
  }
  for (let z = S.z0 + 0.1; z < FZ; z += 2.6) b.box(x + 0.0, y, z - 0.05, x + 0.1, y + 3.25, z + 0.05, 'ironRusty', { collide: false });
  for (const yy of [0.5, 2.7]) b.box(x + 0.02, y + yy, S.z0, x + 0.09, y + yy + 0.08, FZ, 'ironRusty', { collide: false, bevel: 0 });
  b.solid(x - 0.1, y - 1, S.z0, x + 0.1, y + 3.3, FZ);
  // a closure notice wired to the fence
  if (print.loaded()) print.poster(b, 'notice.avis', { pos: [x + 0.075, T.y.street + 1.6, 40.2], normal: [1, 0, 0], peel: 0.3, seed: 3 });
  // sawhorses: two trestles and a striped board, the board lettered
  for (const [cz, rot] of [[38.6, 0.05], [42.4, -0.08]]) {
    const cx = x + 1.6, ry = roadY(cx);
    for (const s of [-0.7, 0.7]) {
      const zz = cz + s;
      b.shape(new THREE.BoxGeometry(0.05, 1.05, 0.05), 'wood', { pos: [cx - 0.2, ry + 0.5, zz], rot: [0, 0, 0.25] });
      b.shape(new THREE.BoxGeometry(0.05, 1.05, 0.05), 'wood', { pos: [cx + 0.2, ry + 0.5, zz], rot: [0, 0, -0.25] });
    }
    b.obox(cx, ry + 0.98, cz, 0.05, 0.25, 1.9, rot, 'enamel', { collide: false });
    b.solid(cx - 0.3, ry, cz - 1.0, cx + 0.3, ry + 1.1, cz + 1.0);
    if (print.loaded()) lettering(b, 'ROUTE BARRÉE', { pos: [cx + 0.03, ry + 0.98, cz], normal: [1, 0, 0], height: 0.11, tint: [0.75, 0.12, 0.08], seed: cz | 0 });
  }
  // sandbags against the fence foot: a low wall of lumpy sacks
  const sack = b.cached('sack', () => { const g = new THREE.SphereGeometry(0.3, 10, 6); g.scale(1, 0.38, 0.62); return g; });
  for (let row = 0; row < 3; row++) for (let z = S.z0 + 0.4 + row * 0.25; z < FZ - 0.3; z += 0.62) {
    const cx = x + 0.4 + row * 0.04, cy = y + 0.11 + row * 0.2 + (R() - 0.5) * 0.02;
    b.inst(sack, 'sacking', new THREE.Matrix4().makeRotationY(Math.PI / 2 + (R() - 0.5) * 0.3).setPosition(cx, cy + (row === 0 ? 0 : 0), z), { shadow: row > 0 });
  }
  b.solid(x, y, S.z0, x + 0.75, y + 0.65, FZ);
}

// ---------------------------------------------------------------- a house of the south row
function house(b, h, R) {
  const F = southFace(b, FZ);
  const gy = walkY((h.x0 + h.x1) / 2);                    // its sidewalk, in the middle of its front
  const low = walkY(h.x1), base = low - 0.4;
  const floor = gy + 0.15;
  const fl = [floor];
  for (let i = 0; i < h.floors.length; i++) fl.push(fl[i] + h.floors[i]);
  const eaves = h.eaves;
  // the wall itself: the shop opening below, windows above (three bays, or two on narrow fronts)
  const w = h.x1 - h.x0, bays = w > 7 ? 3 : 2, bay = w / bays;
  const openings = [{ c: (h.x0 + h.x1) / 2, w: w - 0.7, h: 3.5 + (floor - base), trim: false }];
  const wins = [];
  for (let f = 1; f < fl.length; f++) for (let i = 0; i < bays; i++) {
    const c = h.x0 + bay * (i + 0.5), sill = fl[f] + 0.85, wh = f === 1 ? 2.15 : f === fl.length - 1 ? 1.75 : 1.95;
    if (sill + wh > eaves - 0.4) continue;
    openings.push({ c, w: 1.12, sill: sill - base, h: wh });
    wins.push({ c, y0: sill, h: wh, f });
  }
  b.region = 'low';
  b.wallX({ z: FZ + WALL / 2, x0: h.x0, x1: h.x1, y0: base, y1: eaves + 0.05, t: WALL, mat: 'housePlaster', openings, trim: { faces: [-1], mat: 'dressStone' } });
  // (the wall's colour: its tint is set on the merged geometry below, see tintLast)
  tintLast(b, 'housePlaster', h.plaster);
  b.region = null;
  // the upper floors' windows, a third with balconettes of bottle-green iron
  for (const wv of wins) {
    b.region = wv.y0 > T.cellSplitY ? 'high' : 'low';
    windowSet(b, F, { c: wv.c, y0: wv.y0, w: 1.12, h: wv.h, shutters: shutterState(R), shutterPaint: [PAINT.green, PAINT.grey, PAINT.blue, PAINT.cream2][Math.floor(R() * 4)], seed: Math.floor(R() * 1e6), open: R() < 0.08 });
    if (wv.f === 1 && R() < 0.5) {
      const p0 = F.P(wv.c - 0.75, wv.y0, 0), p1 = F.P(wv.c + 0.75, wv.y0, 0.32);
      b.box(Math.min(p0.x, p1.x), wv.y0 - 0.12, Math.min(p0.z, p1.z), Math.max(p0.x, p1.x), wv.y0, Math.max(p0.z, p1.z), 'dressStone', { collide: false });
      b.rail([[wv.c - 0.72, FZ - 0.3], [wv.c + 0.72, FZ - 0.3]], wv.y0, { h: 0.9, mat: 'ironGreen', ornate: false, solid: false });
    }
  }
  b.region = 'high';
  dressFacade(b, F, { s0: h.x0, s1: h.x1, base: base + 0.02, plinthY: gy + 0.5, floors: fl.slice(1).filter((y) => y < eaves - 1), eaves, pipes: [h.x1 - 0.25] });
  // the ground-floor dressings are below 4 m: put the plinth in the low cell by laying it again? no:
  // a facade's dressings stay together in the high cell, the plinth is drawn from afar anyway.
  roof(b, { x0: h.x0, x1: h.x1, z: FZ, eaves: eaves + 0.37, rise: 3.6, run: 6.5, chimneys: [h.x0 + 1.2 + R() * (w - 2.4)], R });
  // drip stains under every sill and down from the gutter at the downpipe
  const edges = wins.map((wv) => wear.edge([wv.c - 0.62, wv.y0 - 0.25, FZ - 0.01], [wv.c + 0.62, wv.y0 - 0.25, FZ - 0.01], [0, 0, -1]));
  wear.streaksUnder(b, edges, { kinds: { drips: 2, wash: 1 }, len: [0.6, 1.5], width: [0.3, 0.7], every: 0.7, seed: Math.floor(R() * 1000) });
  wear.streaksUnder(b, [wear.edge([h.x0 + 0.2, eaves - 0.05, FZ - 0.01], [h.x1 - 0.2, eaves - 0.05, FZ - 0.01], [0, 0, -1])], { kinds: { drips: 1, algae: 1 }, len: [1.2, 3.2], width: [0.4, 1.0], every: 1.1, seed: Math.floor(R() * 1000) });
  b.region = 'low';
  // the shopfront, its name and its display of March 1979
  shopfront(b, F, { s0: h.x0, s1: h.x1, y0: gy, floor, h: 4.3, open: 3.5, name: h.name, paint: h.paint, door: h.door, shutter: h.shutter, sub: h.sub || '', seed: Math.floor(R() * 1000),
    display: h.display ? (bb, box) => display(bb, h.display, box, R) : null });
  // grime at the foot, damp rising, cracks; the flood's line on the drowned fronts
  const wallDesc = { axis: 'x', at: FZ + WALL / 2, t: WALL, face: -1, s0: h.x0, s1: h.x1, y0: base, y1: eaves };
  wear.damp(b, wallDesc, { count: 2, size: [0.6, 1.4], rising: true, seed: Math.floor(R() * 1000) });
  wear.cracks(b, wallDesc, { count: 2, band: [floor + 4.5, floor + 7], seed: Math.floor(R() * 1000) });
  b.region = null;
  // side walls where the neighbour is lower (the lane, the end of the row): plain, stained
  if (h.x0 === 20) sideWall(b, 20, FZ, 58, walkY(20) - 0.5, eaves, h.plaster, +1, R);
  if (h.x1 === 44) sideWall(b, 44, FZ, 64, walkY(44) - 0.5, eaves, h.plaster, -1, R);
  if (h.x0 === -36) sideWall(b, -36, FZ, 64, T.y.street - 0.4, eaves, h.plaster, +1, R);
}

// The last piece added to a material's bucket gets this tint (the kit's wall takes none itself).
function tintLast(b, mat, tint) {
  const key = b._key(mat, true), bk = b.buckets.get(key);
  if (bk) bk.col[bk.col.length - 1] = tint;
}

// A plain gable wall on x = x, from z0 to z1, its outside looking along -dir (dir +1: the wall's
// outside faces -x, i.e. it is the west wall of a building to its east).
function sideWall(b, x, z0, z1, y0, y1, tint, dir, R) {
  const t = 0.5, xc = x + (dir * t) / 2;
  b.region = 'high';
  b.wallZ({ x: xc, z0, z1, y0, y1, t, mat: 'housePlaster', openings: [{ c: z0 + 3.2, w: 0.9, sill: y1 - y0 - 4.2, h: 1.4 }] });
  tintLast(b, 'housePlaster', tint.map((k) => k * 0.9));
  b.region = null;
}

// ---------------------------------------------------------------- window displays of March 1979
function display(b, kind, box, R) {
  const { x0, x1, y, z0, z1 } = box, w = x1 - x0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (kind === 'eggs') {
    // chocolate eggs on stands, gone white with bloom, in a fan of paper ribbon
    for (let i = 0; i < 9; i++) {
      const x = x0 + 0.2 + (i / 8) * (w - 0.4), z = cz + (R() - 0.5) * 0.4, r = 0.06 + R() * 0.05;
      b.cyl(x, y, z, 0.05, 0.08 + (i % 3) * 0.12, 'brass', { seg: 8, collide: false });
      const g = new THREE.SphereGeometry(r, 12, 8); g.scale(0.8, 1.05, 0.8);
      b.shape(g, 'display', { pos: [x, y + 0.08 + (i % 3) * 0.12 + r, z], tint: [0.95, 0.85, 0.75], proxy: false });
    }
    b.box(cx - 0.6, y, z1 - 0.25, cx + 0.6, y + 0.35, z1 - 0.05, 'display', { collide: false, tint: [1.3, 0.6, 0.6] });
  } else if (kind === 'music') {
    // the season's sheet music fanned on easels, a violin case open below
    if (print.loaded()) for (let i = 0; i < 4; i++) {
      const x = x0 + 0.35 + i * ((w - 0.7) / 3);
      b.shape(new THREE.BoxGeometry(0.03, 0.5, 0.03), 'wood', { pos: [x, y + 0.25, cz + 0.12], rot: [0.25, 0, 0] });
      print.poster(b, ['music.violin1', 'music.page', 'music.cello', 'music.oboe'][i], { pos: [x, y + 0.42, cz - 0.02], normal: [0, 0.25, -1], size: 0.32 });
    }
    b.box(cx - 0.45, y, z0 + 0.05, cx + 0.35, y + 0.1, z0 + 0.3, 'display', { collide: false, tint: [0.4, 0.3, 0.25] });
  } else if (kind === 'hats') {
    // hats on stands: felt and straw, faded on the sunward side
    for (let i = 0; i < 6; i++) {
      const x = x0 + 0.3 + (i / 5) * (w - 0.6), z = cz + ((i % 2) - 0.5) * 0.35, hy = y + 0.3 + (i % 2) * 0.15;
      b.cyl(x, y, z, 0.012, hy - y, 'brass', { seg: 6, collide: false });
      const col = [[0.5, 0.42, 0.36], [1.6, 1.4, 1.0], [0.35, 0.35, 0.38], [0.9, 0.6, 0.45]][i % 4];
      b.cyl(x, hy, z, 0.17, 0.012, 'display', { seg: 16, collide: false });
      b.shape(new THREE.CylinderGeometry(0.085, 0.1, 0.12, 14), 'display', { pos: [x, hy + 0.07, z], tint: col, proxy: false });
    }
  } else if (kind === 'portraits') {
    // portraits in frames, faded to blue
    if (print.loaded()) for (let i = 0; i < 5; i++) {
      const x = x0 + 0.3 + (i / 4) * (w - 0.6), py = y + 0.35 + (i % 2) * 0.45;
      print.poster(b, ['photo.founder', 'photo.snapshot1977', 'photo.orchestra1958', 'photo.facade1912', 'photo.postcard'][i], { pos: [x, py, z1 - 0.06], normal: [0, 0, -1], size: 0.32, tint: [0.7, 0.85, 1.15] });
    }
  } else if (kind === 'postcards') {
    if (print.loaded()) for (let i = 0; i < 8; i++) print.poster(b, 'photo.postcard', { pos: [x0 + 0.25 + (i % 4) * ((w - 0.5) / 3), y + 0.35 + Math.floor(i / 4) * 0.4, z1 - 0.06], normal: [0, 0, -1], size: 0.16, rot: (R() - 0.5) * 0.2 });
  }
}

// ---------------------------------------------------------------- the pharmacy
// Pharmacie de la Source, on the corner of the side lane: a small room you can walk into through
// its ajar door at x 7.6. Floor y -0.75; the room is x 6.6..15.4, z 49.2..54.4.
function pharmacy(b, R) {
  const F = southFace(b, FZ), x0 = PH.x0, x1 = PH.x1, fy = PH.y, gy = walkY(PH.door), base = walkY(x1) - 0.4, eaves = 12;
  const fl = [fy, fy + 4.6, fy + 8.4];
  const openings = [{ c: PH.door, w: 1.2, h: fy - base + 2.75, trim: false }, { c: 12.3, w: 5.6, sill: fy + 0.6 - base, h: 2.6, trim: false }];
  const wins = [];
  for (let f = 1; f < 3; f++) for (const c of [7.7, 11, 14.3]) { wins.push({ c, y0: fl[f] + 0.85, h: f === 1 ? 2.1 : 1.9 }); openings.push({ c, w: 1.12, sill: fl[f] + 0.85 - base, h: f === 1 ? 2.1 : 1.9 }); }
  b.region = 'low';
  b.wallX({ z: FZ + WALL / 2, x0, x1, y0: base, y1: eaves, t: WALL, mat: 'housePlaster', openings, trim: { faces: [-1], mat: 'dressStone' } });
  tintLast(b, 'housePlaster', PAINT.cream);
  // east wall on the lane (with a window), west party wall, back wall, floor and ceiling
  b.wallZ({ x: x1 - WALL / 2, z0: FZ, z1: PH.z1, y0: walkY(x1) - 1, y1: eaves, t: WALL, mat: 'housePlaster', openings: [{ c: 52.3, w: 1.0, sill: fy + 1.2 - (walkY(x1) - 1), h: 1.6 }], trim: { faces: [1], mat: 'dressStone' } });
  tintLast(b, 'housePlaster', PAINT.cream);
  b.wallZ({ x: x0 + 0.3, z0: FZ, z1: PH.z1, y0: fy - 0.5, y1: fy + 4.4, t: 0.6, mat: 'tilesDirty' });
  b.wallX({ z: PH.z1 - 0.3, x0, x1, y0: fy - 0.5, y1: fy + 4.4, t: 0.6, mat: 'tilesDirty' });
  b.floor(x0, FZ, x1, PH.z1, fy, 'tilesDirty', { t: 0.5 });
  b.box(x0, fy + 4.3, FZ + 0.6, x1, fy + 4.6, PH.z1, 'stucco', { collide: false });
  b.region = null;
  for (const wv of wins) { b.region = 'high'; windowSet(b, F, { c: wv.c, y0: wv.y0, w: 1.12, h: wv.h, shutters: shutterState(R), shutterPaint: PAINT.green, seed: Math.floor(R() * 1e6) }); }
  b.region = 'high';
  dressFacade(b, F, { s0: x0, s1: x1, base: base + 0.02, plinthY: gy + 0.5, floors: [fl[1], fl[2]], eaves, pipes: [x0 + 0.25] });
  roof(b, { x0, x1, z: FZ, eaves: eaves + 0.37, rise: 3.2, run: 6.4, chimneys: [9.5], R });
  b.region = 'low';
  // the shopfront: green-painted, the window to the east of the door, the name in gilt
  const tint = PAINT.green;
  F.box(x0, fy + 3.4, x1, fy + 4.2, 0, 0.18, 'shopWood', { tint });
  F.box(x0 + 0.15, fy + 3.5, x1 - 0.15, fy + 4.1, 0.18, 0.2, 'enamel', { tint: [0.05, 0.12, 0.08] });
  lettering(b, 'PHARMACIE DE LA SOURCE', { pos: F.P((x0 + x1) / 2, fy + 3.8, 0.205).toArray(), normal: [0, 0, -1], height: 0.26, seed: 77 });
  for (const s of [x0 + 0.02, 9.2, x1 - 0.36]) F.box(s, gy - 0.1, s + 0.34, fy + 3.4, 0, 0.12, 'shopWood', { tint });
  F.box(9.5, gy - 0.1, 15.1, fy + 0.6, -0.05, 0.08, 'shopWood', { tint });
  F.box(9.5, fy + 2.55, 15.1, fy + 3.2, -0.1, 0.06, 'shopWood', { tint });
  const gp = F.P(12.3, fy + 1.6, -0.05);
  b.shape(new THREE.PlaneGeometry(5.6, 2.0), 'glass', { pos: [gp.x, gp.y, gp.z], uv: 'keep', proxy: false, shadow: false });
  b.solid(9.5, fy, FZ - 0.05, 15.1, fy + 2.6, FZ + 0.05);
  // the step up to the door, the threshold
  b.box(PH.door - 0.7, walkY(PH.door) - 0.1, FZ - 0.35, PH.door + 0.7, fy, FZ + 0.6, 'dressStone');
  // the door, ajar: hinged on its west jamb, swung 70 degrees into the shop
  const hx = PH.door - 0.6, hz = FZ + 0.35, a = 1.2;
  b.obox(hx + Math.cos(a) * 0.58, fy + 1.37, hz + Math.sin(a) * 0.58, 1.14, 2.7, 0.05, -a, 'shopWood', { collide: true });
  // inside: the counter, the wall of drawers and jars, the duty board, a calendar
  b.box(9.2, fy, 51.6, 14.4, fy + 1.0, 52.3, 'shopWood', { tint: [1.4, 1.1, 0.9] });
  b.box(9.15, fy + 1.0, 51.55, 14.45, fy + 1.05, 52.35, 'marbleWhite');
  b.box(7.0, fy, PH.z1 - 1.0, 15.2, fy + 3.2, PH.z1 - 0.6, 'shopWood', { tint: [1.3, 1.0, 0.8] });
  for (let row = 0; row < 6; row++) for (let i = 0; i < 18; i++) {
    const x = 7.2 + i * 0.44, yy = fy + 0.15 + row * 0.5;
    if (row < 3) b.box(x, yy, PH.z1 - 1.02, x + 0.4, yy + 0.44, PH.z1 - 1.0, 'shopWood', { collide: false, tint: [1.1, 0.85, 0.7] });
    else if (R() < 0.8) b.cyl(x + 0.2, yy + 0.02, PH.z1 - 1.15, 0.08, 0.22 + R() * 0.08, 'porcelain', { seg: 10, collide: false });
  }
  for (let row = 3; row < 6; row++) b.box(7.0, fy + 0.13 + row * 0.5, PH.z1 - 1.3, 15.2, fy + 0.17 + row * 0.5, PH.z1 - 1.0, 'shopWood', { collide: false, tint: [1.3, 1.0, 0.8] });
  if (print.loaded()) {
    print.poster(b, 'calendar.1979-03', { pos: [x0 + 0.62, fy + 1.7, 51.0], normal: [1, 0, 0] });
    print.poster(b, 'notice.rota', { pos: [x0 + 0.62, fy + 1.6, 52.6], normal: [1, 0, 0], peel: 0.2 });
    print.scatter(b, ['news.back', 'programme.cover'], { x0: 7.2, z0: FZ + 0.8, x1: 14, z1: 51.2, y: fy }, 4, { seed: 9 });
    lettering(b, 'SERVICE DE NUIT  23 MARS', { pos: [x0 + 0.63, fy + 2.3, 52.6], normal: [1, 0, 0], height: 0.05, tint: [2.2, 2.1, 1.8], seed: 23 });
  }
  wear.corners(b, { x0: x0 + 0.6, z0: FZ + 0.6, x1: x1 - 0.6, z1: PH.z1 - 0.6, y0: fy, y1: fy + 4.3 }, { gaps: [{ side: '-z', s0: PH.door - 0.6, s1: PH.door + 0.6 }], seed: 51 });
  // a pharmacy lamp: a hanging globe (lamp group `cross` with the neon cross: one switch)
  b.lamp(12, fy + 4.3, 52.0, { drop: 1.0, r: 0.16, group: 'cross', id: 'pharmacyGlobe', power: 10, range: 7, color: 0xfff0d8 });
  // the green neon cross on its bracket over the door
  const [cx, cy, cz] = PH.cross;
  b.box(cx - 0.06, cy - 0.06, FZ - 0.6, cx + 0.06, cy + 0.06, FZ, 'ironGreen', { collide: false });
  const bar = (w, h) => new THREE.BoxGeometry(w, h, 0.1);
  const merged = mergeTwo([bar(0.9, 0.3), bar(0.3, 0.9)]).translate(cx, cy, cz);
  b.lamp(cx, cy, cz, { group: 'cross', id: 'cross', glow: merged, cord: false, power: 8, range: 9, color: 0x3cff7a });
  b.box(cx - 0.5, cy - 0.5, cz + 0.06, cx + 0.5, cy + 0.5, cz + 0.12, 'enamel', { collide: false, tint: [0.1, 0.12, 0.1] });
  b.region = null;
}
function mergeTwo(geos) {
  const P = [], N = [];
  for (const g of geos) { const q = g.toNonIndexed(); P.push(...q.attributes.position.array); N.push(...q.attributes.normal.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return out;
}

// ---------------------------------------------------------------- the side lane, x 16..20
// Blocked by water and a fallen wall at z 58; the golden-hour sun reaches the flood through it.
function sideLane(b, R) {
  const [l0, l1] = S.sideLane, y = walkY(l1) - 0.3;
  b.region = 'low';
  b.box(l0, y - 0.5, FZ, l1, roadY(l1) - 0.25, 58, 'setts');
  // the fallen wall: a stump and a slope of bricks and stones down into the water
  b.box(l0, y, 58, l1, y + 1.2 + R() * 0.3, 58.6, 'brickRed');
  for (let i = 0; i < 26; i++) {
    const x = l0 + 0.2 + R() * (l1 - l0 - 0.4), z = 55.2 + R() * 2.7, s = 0.15 + R() * 0.25;
    b.obox(x, y + 0.2 + (z - 55) * 0.25, z, s * 1.6, s, s, R() * 3, R() < 0.6 ? 'brickRed' : 'dressStone', { collide: false });
  }
  b.solid(l0, y, 55.5, l1, y + 1.6, 58.6);
  b.region = null;
  // the lane's water: part of the flood (its rectangle reaches z 52.2); further in, its own sheet
  b.water({ id: 'street.lane', x0: l0, z0: FZ + 3.6, x1: l1, z1: 58, floorY: y - 0.2, level: WATER, fullLevel: WATER, emptyLevel: y - 0.3, caustics: 0.3, murk: 0.75, leaves: 6 });
}

// ---------------------------------------------------------------- the laundry footbridge
// x -21..-18 over the street, floor 4.4, roof of riveted iron plate 6.8, glazed sides between two
// lattice girders. Its middle (z 38..43) has fallen: the floor sags in a V and is broken through
// at the bottom, the roof plates are gone, but the girders' top flanges still span.
function bridge(b, R) {
  const { x0, x1, floor, roof: top, collapsed: [c0, c1], girders, flange, hatch } = BR;
  const z0 = S.z0, z1 = FZ;
  // the girders: top flange (walkable, 0.30 wide), bottom chord, posts and lattice diagonals
  for (const gx of girders) {
    b.box(gx - flange / 2, top - 0.12, z0, gx + flange / 2, top, z1, 'ironGreen', { bevel: 0.01 });
    b.box(gx - 0.04, top - 0.42, z0, gx + 0.04, top - 0.12, z1, 'ironGreen', { collide: false });
    b.box(gx - 0.12, floor - 0.42, z0, gx + 0.12, floor - 0.3, z1, 'ironGreen', { collide: false });
    b.box(gx - 0.04, floor - 0.3, z0, gx + 0.04, floor + 0.05, z1, 'ironGreen', { collide: false });
    const bay = 1.6, n = Math.round((z1 - z0) / bay), bh = top - 0.42 - (floor + 0.05);
    for (let i = 0; i <= n; i++) {
      const z = z0 + (i * (z1 - z0)) / n;
      b.box(gx - 0.06, floor + 0.05, z - 0.05, gx + 0.06, top - 0.42, z + 0.05, 'ironGreen', { collide: false });
      if (i < n) {
        const len = Math.hypot(bay, bh), ang = Math.atan2(bay, bh);
        for (const s of [1, -1]) b.shape(new THREE.BoxGeometry(0.03, len, 0.08), 'ironGreen', { pos: [gx, floor + 0.05 + bh / 2, z + bay / 2], rot: [s * ang, 0, 0], proxy: false, shadow: true });
      }
    }
    // rivet heads along the flange (small bumps that catch the low sun)
    for (let z = z0 + 0.1; z < z1; z += 0.25) b.box(gx - 0.12, top, z - 0.015, gx - 0.09, top + 0.012, z + 0.015, 'ironGreen', { collide: false, bevel: 0 });
  }
  // the roof plates on the sound ends, with the hatch near the hotel; the floor of planks
  const ends = [[z0, c0], [c1, z1]];
  for (const [a, c] of ends) {
    if (c > hatch.z) {
      const h0 = hatch.z - hatch.w / 2, h1 = hatch.z + hatch.w / 2, hx0 = (x0 + x1) / 2 - hatch.w / 2, hx1 = hx0 + hatch.w;
      b.box(x0 - 0.05, top, a, x1 + 0.05, top + 0.04, h0, 'ironRusty');
      b.box(x0 - 0.05, top, h1, x1 + 0.05, top + 0.04, c, 'ironRusty');
      b.box(x0 - 0.05, top, h0, hx0, top + 0.04, h1, 'ironRusty');
      b.box(hx1, top, h0, x1 + 0.05, top + 0.04, h1, 'ironRusty');
      // the hatch's lid, thrown back open on its hinges
      b.box(hx1, top + 0.04, h0, hx1 + 0.04, top + 0.84, h1, 'ironRusty', { collide: false });
    } else b.box(x0 - 0.05, top, a, x1 + 0.05, top + 0.04, c, 'ironRusty');
    // plank floor on cross beams, walkable
    b.box(girders[0] + 0.06, floor - 0.06, a, girders[1] - 0.06, floor, c, 'planksDark');
    b.box(x0, floor - 0.32, a, x1, floor - 0.06, c, 'ironGreen', { collide: false });
  }
  // the fallen middle: the floor hangs in a V from both ends, broken through at the bottom
  const mid = (c0 + c1) / 2, sag = 1.7;
  for (const [a, c, dir] of [[c0, mid - 0.55, 1], [c1, mid + 0.55, -1]]) {
    const len = Math.hypot(c - a, sag * ((c - a) / (mid - c0))), ang = Math.atan2(sag * Math.abs(c - a) / (mid - c0), Math.abs(c - a));
    const zm = (a + c) / 2, ym = floor - (sag * Math.abs(c - a) / (mid - c0)) / 2 - 0.03;
    b.shape(new THREE.BoxGeometry(girders[1] - girders[0] - 0.16, 0.06, len), 'planksDark', { pos: [(girders[0] + girders[1]) / 2, ym, zm], rot: [dir * ang, 0, 0.06 * dir], collide: true });
  }
  // broken planks dangling, and a few roof plates fallen onto the sagging floor
  for (let i = 0; i < 6; i++) b.shape(new THREE.BoxGeometry(0.18, 0.03, 0.9 + R() * 0.8), 'planksDark', { pos: [-20.6 + R() * 2.2, floor - 1.6 - R() * 0.6, mid + (R() - 0.5) * 1.2], rot: [1.1 + R() * 0.5, R(), 0.2], proxy: false });
  b.shape(new THREE.BoxGeometry(1.4, 0.03, 1.1), 'ironRusty', { pos: [-19.6, floor - 0.6, c0 + 1.2], rot: [-0.55, 0.2, 0.1], proxy: false });
  // glazed sides on the sound ends: glass in the girders' planes, a pane or two broken
  for (const [a, c] of ends) for (const gx of girders) {
    for (let z = a + 0.8; z < c - 0.4; z += 1.6) {
      if (R() < 0.25) continue;
      const g = new THREE.PlaneGeometry(1.5, top - 0.5 - floor - 0.15);
      b.shape(g, 'glass', { pos: [gx, floor + 0.15 + (top - 0.5 - floor - 0.15) / 2, z], rot: [0, Math.PI / 2, 0], uv: 'keep', proxy: false, shadow: false });
    }
    b.solid(gx - 0.05, floor, a, gx + 0.05, top - 0.42, c);
  }
  // the door into the hotel at its south end is in the hotel's front (street.hotel.js)
  // the crate under the hatch (street.play.js: a loose 15 kg crate) and the token on the girder
  // (street.play.js) need nothing here.
}

// ---------------------------------------------------------------- the railway viaduct, x 48..52
// The street's east end: a stone viaduct across it, the flood running in under its arch up to
// the springing. Beyond is dark water; an invisible wall a metre in keeps swimmers here.
function viaduct(b, R) {
  const vx0 = 48, vx1 = 52, deck = 9.2, spring = WATER + 0.3, rise = 6.2, half = (FZ - S.z0) / 2 - 0.6, zc = (S.z0 + FZ) / 2;
  const sh = new THREE.Shape();
  sh.moveTo(S.z0 - 4, -4); sh.lineTo(FZ + 4, -4); sh.lineTo(FZ + 4, deck); sh.lineTo(S.z0 - 4, deck); sh.closePath();
  const hole = new THREE.Path();
  hole.moveTo(zc - half, -4); hole.lineTo(zc + half, -4); hole.lineTo(zc + half, spring);
  hole.absellipse(zc, spring, half, rise, 0, Math.PI, false); hole.lineTo(zc - half, -4);
  sh.holes.push(hole);
  for (const [xa, mat] of [[vx0, 'dressStone']]) {
    const g = new THREE.ExtrudeGeometry(sh, { depth: vx1 - vx0, bevelEnabled: false, curveSegments: 24 });
    g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(xa + (vx1 - vx0), 0, 0));
    b.add(g, mat);
  }
  // the parapet and the iron railing of the line above
  b.box(vx0 - 0.25, deck, S.z0 - 4, vx1 + 0.25, deck + 0.35, FZ + 4, 'dressStone', { collide: false });
  b.box(vx0 - 0.1, deck + 0.35, S.z0 - 4, vx0 + 0.1, deck + 1.2, FZ + 4, 'ironGreen', { collide: false });
  // the dark beyond the arch, and the wall that keeps swimmers in the street
  b.box(vx1 + 0.2, -4, S.z0 - 2, vx1 + 0.4, deck, FZ + 2, 'roomDark', { collide: false, tint: [0.15, 0.17, 0.16] });
  b.solid(vx0 + 1.0, -4, S.z0, vx0 + 1.2, deck, FZ);
  // the abutments' ends, closing the corners between the rows and the viaduct
  b.box(44, walkY(44) - 0.5, FZ, vx0, deck, FZ + 6, 'dressStone');
  b.box(44, walkY(44) - 0.5, S.z0 - 6, vx0, deck, S.z0, 'dressStone');
  for (let i = 0; i < 6; i++) wear.decal(b, [vx0 - 0.005, WATER + 0.3 + R() * 2.5, S.z0 + 1 + R() * (FZ - S.z0 - 2)], [-1, 0, 0], 0.8 + R(), 1.4 + R() * 1.5, R() < 0.5 ? 'algae' : 'drips', { tint: [0.9, 1.0, 0.85] });
}

// ---------------------------------------------------------------- lamps
// Six swan-neck brackets at 4.0 m (group `brackets`), the marquee's four globes (`marquee`, in
// street.hotel.js), the pharmacy's neon cross (`cross`, above).
function lamps(b) {
  const arm = b.cached('swanNeck', () => {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector3(0, 0.55 * Math.sin(t * Math.PI * 0.9) - 0.15 * t, 0.95 * t)); }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.025, 6, false);
  });
  const L = [['N1', -30, S.z0, 1], ['N2', -5, S.z0, 1], ['N3', 15, S.z0, 1], ['S1', -26, FZ, -1], ['S2', -1, FZ, -1], ['S3', 24, FZ, -1]];
  for (const [id, x, z, dir] of L) {
    const y = 4.0;
    b.box(x - 0.1, y - 0.35, dir > 0 ? z : z - 0.04, x + 0.1, y + 0.15, dir > 0 ? z + 0.04 : z, 'ironGreen', { collide: false });
    const M = new THREE.Matrix4().makeRotationY(dir > 0 ? 0 : Math.PI).setPosition(x, y - 0.2, z);
    b.inst(arm, 'ironGreen', M, { shadow: true });
    const hz = z + dir * 0.95, hy = y - 0.2 - 0.15;
    // the lantern: a cap and a glass globe hanging from the end of the arm
    b.cyl(x, hy - 0.06, hz, 0.11, 0.08, 'ironGreen', { seg: 10, collide: false, rTop: 0.04 });
    b.lamp(x, hy - 0.06, hz, { drop: 0.04, r: 0.13, group: 'brackets', id: 'bracket' + id, power: 26, range: 15, color: 0xffd49a, cord: false });
  }
}

// ---------------------------------------------------------------- things in the street
function things(b, R) {
  // a covered car at the curb in front of the pharmacy: the shape of a 1950s saloon under a tarpaulin
  // (a stand-in: where the photo-scanned one is loaded, street.cars.js parks that one here)
  if (!isLoaded('covered_car')) {
    const [cx, cz] = [COVERED.x, COVERED.z], y = roadY(cx);
    const g = new THREE.BoxGeometry(4.4, 1.0, 1.75, 16, 4, 6);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), yy = p.getY(i), z = p.getZ(i);
      // the cabin rises in the middle, the bonnet and boot fall away, the sheet sags at the sides
      const cab = Math.max(0, 1 - Math.abs(x + 0.1) / 1.3);
      const top = yy > 0 ? 0.35 * Math.pow(cab, 0.7) - 0.12 * Math.pow(Math.abs(x) / 2.2, 3) : 0;
      const pinch = yy > 0 ? 1 - 0.18 * cab : 1;
      p.setXYZ(i, x, yy + top + 0.03 * Math.sin(x * 7 + z * 5), z * pinch * (1 + 0.04 * Math.sin(x * 3)));
    }
    g.computeVertexNormals();
    b.shape(g, 'sacking', { pos: [cx, y + 0.72, cz], rot: [0, 0.04, 0], collide: false });
    for (const [dx, dz] of [[-1.35, -0.8], [1.3, -0.8], [-1.35, 0.8], [1.3, 0.8]]) b.shape(new THREE.CylinderGeometry(0.31, 0.31, 0.18, 14), 'black', { pos: [cx + dx, y + 0.31, cz + dz], rot: [Math.PI / 2, 0, 0] });
    b.solid(cx - 2.2, y, cz - 0.88, cx + 2.2, y + 1.45, cz + 0.88);
  }
  // the fire hydrant at (-2, 46.0) with its hose laid east along the gutter into the water
  {
    const [hx, hz] = [-2, 46.0], y = walkY(hx);
    b.cyl(hx, y, hz, 0.13, 0.62, 'ironRusty', { seg: 14 });
    b.cyl(hx, y + 0.62, hz, 0.15, 0.1, 'ironRusty', { seg: 14, rTop: 0.08 });
    b.shape(new THREE.CylinderGeometry(0.05, 0.05, 0.36, 10), 'brass', { pos: [hx, y + 0.42, hz], rot: [0, 0, Math.PI / 2], collide: false });
    const pts = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40, x = hx + 0.2 + t * 21, z = 45.5 + Math.sin(t * 9) * 0.12 + (t < 0.05 ? (0.05 - t) * 6 : 0); pts.push(new THREE.Vector3(x, Math.max(roadY(x), WATER - 0.6) + 0.045, z)); }
    pts[0].set(hx + 0.18, y + 0.42, hz);
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.04, 7, false), 'sacking', { collide: false, proxy: false });
  }
  // the lifebuoy post at (24, 46.0)
  {
    const y = walkY(24);
    b.box(23.92, y, 45.92, 24.08, y + 1.9, 46.08, 'shopWood', { tint: PAINT.oxblood });
    b.box(23.8, y + 1.9, 45.9, 24.2, y + 1.98, 46.1, 'shopWood', { tint: PAINT.oxblood, collide: false });
    b.shape(new THREE.TorusGeometry(0.3, 0.065, 10, 24), 'rubberRed', { pos: [24, y + 1.4, 45.86], collide: false });
  }
  // the delivery handcart with crates of bottled spring water, by the confectioner's
  {
    const [x, z] = [-3.6, 46.6], y = walkY(x);
    b.obox(x, y + 0.55, z, 1.5, 0.06, 0.8, 0.2, 'wood');
    for (const s of [-1, 1]) b.shape(new THREE.TorusGeometry(0.33, 0.035, 8, 20), 'ironRusty', { pos: [x - 0.1, y + 0.33, z + s * 0.47], rot: [0, 0.2, 0] });
    b.shape(new THREE.BoxGeometry(0.04, 0.04, 1.7), 'wood', { pos: [x + 0.95, y + 0.75, z], rot: [0, 0.2, 0.3], collide: false });
    b.solid(x - 0.8, y, z - 0.5, x + 0.8, y + 1.1, z + 0.5);
  }
  // left behind: bottles, a dropped program, a glove, newspapers; every ten metres of sidewalk
  if (print.loaded()) {
    print.scatter(b, ['news.front', 'news.back', 'programme.cover', 'ticket.parterre', 'programme.inner'], { x0: X0 + 1, z0: S.sidewalkS[0] + 0.4, x1: 16, z1: FZ - 0.3, y: walkY(0) + 0.001 }, 9, { seed: 61, drift: [0, 1] });
    print.scatter(b, ['news.front', 'ticket.balcon', 'programme.back'], { x0: X0 + 1, z0: S.z0 + 0.3, x1: 16, z1: S.sidewalkN[1] - 0.4, y: walkY(0) + 0.001 }, 7, { seed: 63, drift: [0, -1] });
    // the season's posters on the hoarding of the fence and the hotel's events board
    print.poster(b, 'poster.printemps', { pos: [S.fence + 0.08, T.y.street + 1.7, 36.2], normal: [1, 0, 0], peel: 0.4, corner: 2, seed: 7 });
    print.poster(b, 'poster.season', { pos: [S.fence + 0.08, T.y.street + 1.8, 44.8], normal: [1, 0, 0], bulge: 0.8, seed: 9 });
  }
  const bottle = b.cached('bottle', () => new THREE.CylinderGeometry(0.035, 0.038, 0.3, 8));
  for (let i = 0; i < 14; i++) {
    const x = X0 + 2 + R() * 46, z = R() < 0.5 ? S.sidewalkS[0] + 0.3 + R() * 2.5 : S.z0 + 0.3 + R() * 2.6, y = walkY(x);
    if (y < WATER) continue;
    const up = R() < 0.4;
    b.inst(bottle, 'glass', new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(up ? 0 : Math.PI / 2, R() * 6, 0)).setPosition(x, y + (up ? 0.15 : 0.038), z), { shadow: false });
  }
}
