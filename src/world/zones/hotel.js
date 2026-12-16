// Zone `hotel`: the Hôtel des Cures (docs/town.md section 6), 1911. Shut on 31 March 1979
// ("fermeture provisoire") and never opened again.
//
// The rooms behind the brick front that street.hotel.js builds (the street zone owns the front
// wall, so the hotel and the street are drawn together; this zone lines its inner face):
//   - the lobby, a 1911 atrium: marble floor at y -0.6, open in the middle (x -24..-12, z 52..63.4)
//     to a glass ceiling at y 9.0;
//   - a gallery at y 4.4 on three sides (front z 49.2..52, west x -26.6..-24, east x -12..-6.6),
//     reached by the stair along the west wall (two flights of 15 risers, half landing at y 1.9);
//     the bridge door (x -19.5) and the balcony's French window (x -14) open off its front part;
//   - the porter's lodge, a glazed mahogany booth just inside the entrance, west of the drum: the
//     key board (48 hooks, three keys left) and the register open at its last page;
//   - the reception desk along z 57 with the pigeonholes, the electric clock stopped at 21:47 and
//     above them the photograph of the Kursaal's opening night;
//   - the lounge in the east under the gallery: armchairs, sofas, the television, the newspaper
//     rack (23 March), dead palms, the grandfather clock that ran on until 04:10;
//   - the elevator's iron cage in the south-east corner, its car stuck between floors with its
//     floor at y 0.2: drop onto its roof from the gallery and in through the roof hatch.
// The revolving door's wings, the luggage cart wedged in the drum and the floor bolt move:
// hotel.play.js.
//
// Ids: lamps group `lobby` (chandeliers 'chandelierN', 'chandelierS', sconces 'sconce1'..'sconce8')
// and group `lodge` ('lodgeLamp'); marks lobby, lodge, gallery, elevator, bridgeDoor (MARKS.hotel).
import * as THREE from 'three';
import { ZoneBuilder } from '../kit/builder.js';
import * as wear from '../kit/wear.js';
import * as print from '../kit/print.js';
import { ModelSet, isLoaded } from '../kit/models.js';
import { T } from './town.layout.js';
import { HOTEL_WINDOWS } from './street.hotel.js';
import { lettering } from './street.parts.js';
import { rng } from '../../util.js';

const H = T.hotel, D = T.doors;
const L = H.lobby, G = H.gallery, CEIL = 8.2, GLASS = H.glass;
const X0 = H.x0 + H.wall, X1 = H.x1 - H.wall, Z0 = H.z0 + H.wall, Z1 = H.z1 - H.wall;   // -29.4..-6.6, 49.2..63.4
const ATR = { x0: -24, x1: -12, z0: 52, z1: Z1 };                    // the atrium's open middle
export const LODGE = { x0: X0, x1: -25.6, z0: Z0, z1: 52.8, door: 51.5 };
export const DESK = { x0: -21, x1: -15, z: 57 };
export const ELEVATOR = H.elevator;                                  // x -9..-6.6, z 60.4..63.4, car 0.2..2.5
export const STAIR = { a: -27.3, b: -28.7, z0: 54.6, z1: 58.8, landing: L + 2.5, rise: 2.5 / 15, run: 0.28 };
// where the play file puts its things (the register, the photograph, the bolt, the cart)
export const HOTEL_PLACES = {
  register: [-29.0, L + 0.84, 51.0],
  photo: [-18, L + 3.75, 59.36],
  bolt: [H.revolvingDoor.x + 0.62, L, D.hotelFront.z + 0.92],    // at the foot of the south-east wing's outer stile
  cart: [H.revolvingDoor.x - 0.25, L, 49.75],
};

export function buildHotel(mats) {
  const b = new ZoneBuilder('hotel', mats);
  const R = rng(1911);
  // (one region: from the lobby every part of the atrium is in view, so splitting the meshes
  // by height would only add draw calls)
  shell(b, R);
  lodge(b, R);
  reception(b, R);
  lounge(b, R);
  // suitcases left by the drum: the departures of 31 March (the cart's load is hotel.play.js's)
  for (const [x, z, w, h, d, r] of [[-21.2, 50.1, 0.7, 0.24, 0.46, 0.3], [-21.1, 50.0, 0.62, 0.22, 0.4, 0.1], [-20.5, 50.6, 0.5, 0.36, 0.2, 1.2]]) {
    const y = x === -21.1 ? L + 0.24 : L;
    b.obox(x, y + h / 2, z, w, h, d, r, 'display', { collide: false });
  }
  b.solid(-21.6, L, 49.7, -20.2, L + 0.5, 50.9);
  galleries(b, R);
  stair(b, R);
  elevator(b, R);
  roof(b, R);
  lamps(b);
  furniture(b, R);
  dressing(b, R);

  b.gi = { min: [H.x0, L - 0.2, H.z0], max: [H.x1, GLASS + 0.3, H.z1], res: [8, 4, 6] };
  b.env = { pos: [-18, 1.4, 55.0], min: [X0, L, Z0], max: [X1, GLASS, Z1] };
  b.bake = { times: { golden: 0, dusk: 2 }, glass: 0.35 };

  const E = 1.62;
  b.spawns.start = { pos: [-18, L + 0.05, 51.6], yaw: Math.PI };            // just inside the drum
  b.spawns.bridgeDoor = { pos: [-19.5, G + 0.05, 50.4], yaw: Math.PI };     // in through the bridge door
  b.spawns.elevatorRoof = { pos: [-7.8, ELEVATOR.roof + 0.05, 61.0], yaw: Math.PI };
  Object.assign(b.marks, {
    lobby: { pos: [-18.4, L + E, 50.4], look: [-18, 2.6, 62.0] },
    lodge: { pos: [-25.0, L + E, 53.6], look: [-29.0, L + 0.9, 50.4] },
    gallery: { pos: [-11.0, G + E, 50.6], look: [-26, 2.0, 61.5] },
    elevator: { pos: [-11.2, L + E, 58.6], look: [-7.8, 0.6, 62.0] },
    bridgeDoor: { pos: [-19.3, G + E, 51.6], look: [-19.5, G + 1.2, 48.6] },
  });

  const zone = b.build();
  zone.title = 'the Hôtel des Cures';
  zone.areas = T.areas.hotel;
  return zone;
}

// ---------------------------------------------------------------- walls, floor, inner face of the front
function shell(b, R) {
  // side and back walls (the front is the street zone's), up past the gallery ceiling
  b.wallZ({ x: H.x0 + H.wall / 2, z0: H.z0, z1: H.z1, y0: L - 0.4, y1: GLASS + 0.6, t: H.wall, mat: 'plasterPainted' });
  b.wallZ({ x: H.x1 - H.wall / 2, z0: H.z0, z1: H.z1, y0: L - 0.4, y1: GLASS + 0.6, t: H.wall, mat: 'plasterPainted' });
  b.wallX({ z: H.z1 - H.wall / 2, x0: H.x0, x1: H.x1, y0: L - 0.4, y1: GLASS + 0.6, t: H.wall, mat: 'plasterPainted' });
  // the marble floor, with a border of darker slabs round the atrium
  b.box(X0, L - 0.4, Z0, X1, L, Z1, 'marbleFloor', { bevel: 0 });
  b.ring(ATR.x0 + 0.4, ATR.z0 + 0.4, ATR.x1 - 0.4, ATR.z1 - 0.4, 0.4, L + 0.002, 'marbleWhite', { tint: [0.55, 0.5, 0.45] });
  // the front wall's inner face: plaster over the street's stone and brick, with the same openings
  const rd = H.revolvingDoor;
  const open = [{ c: rd.x, w: 2.5, h: 2.75, trim: false }];
  for (const c of HOTEL_WINDOWS.ground) open.push({ c, w: 1.5, sill: 0.55, h: 2.5, arch: true, rise: 0.75 });
  open.push({ c: D.bridgeDoor.x, w: D.bridgeDoor.w, sill: G - L, h: D.bridgeDoor.h, trim: false });
  open.push({ c: D.balconyWindow.x, w: D.balconyWindow.w, sill: G - L, h: D.balconyWindow.h, trim: false });
  for (const c of HOTEL_WINDOWS.gallery) open.push({ c, w: 1.2, sill: G - L + 0.95, h: 2.2 });
  b.wallX({ z: Z0 + 0.015, x0: X0, x1: X1, y0: L, y1: CEIL, t: 0.03, mat: 'plasterPainted', openings: open, trim: { faces: [1], mat: 'seatWood' } });
  // a walnut dado on the side and back walls, a skirting all round
  const dado = (x0, z0, x1, z1) => b.box(x0, L, z0, x1, L + 1.15, z1, 'seatWood', { collide: false });
  dado(X0, 52.8, X0 + 0.03, 54.6); dado(X1 - 0.03, Z0, X1, Z1); dado(-26.6, Z1 - 0.03, X1, Z1);
  for (const [x0, z0, x1, z1] of [[X0 + 0.03, Z0 + 0.03, X1 - 0.03, Z0 + 0.05]]) b.box(x0, L, z0, x1, L + 0.18, z1, 'seatWood', { collide: false });
  // damask panels between walnut pilasters on the atrium's back wall, behind the reception
  for (let x = ATR.x0 + 0.6, i = 0; x < ATR.x1 - 1; x += 2.3, i++) {
    b.box(x, L + 1.3, Z1 - 0.025, x + 1.8, L + 4.4, Z1 - 0.005, 'damask', { collide: false });
    b.box(x - 0.25, L, Z1 - 0.12, x - 0.05, GLASS - 0.4, Z1, 'seatWood', { collide: false });
  }
  // the gallery ceiling's cornice round the atrium
  for (const [x0, z0, x1, z1] of [[ATR.x0 - 0.1, ATR.z0 - 0.1, ATR.x1 + 0.1, ATR.z0 + 0.05], [ATR.x0 - 0.1, ATR.z0, ATR.x0 + 0.05, ATR.z1], [ATR.x1 - 0.05, ATR.z0, ATR.x1 + 0.1, ATR.z1]]) {
    b.box(x0, CEIL - 0.25, z0, x1, CEIL, z1, 'stucco', { collide: false });
    b.box(x0, G - 0.55, z0, x1, G - 0.35, z1, 'goldWorn', { collide: false });
  }
}

// ---------------------------------------------------------------- the porter's lodge
function lodge(b, R) {
  const { x0, x1, z0, z1, door } = LODGE, top = L + 2.6;
  // east and south sides: mahogany below, glass above, a cornice; the door on the east side
  const side = (axis, at, s0, s1, gaps) => {
    const cuts = [s0, ...gaps.flat(), s1];
    for (let i = 0; i < cuts.length; i += 2) {
      const a = cuts[i], c = cuts[i + 1];
      if (c - a < 0.02) continue;
      const box = (y0, y1, mat, o) => (axis === 'x' ? b.box(a, y0, at - 0.03, c, y1, at + 0.03, mat, o) : b.box(at - 0.03, y0, a, at + 0.03, y1, c, mat, o));
      box(L, L + 1.0, 'seatWood');
      box(L + 1.0, L + 1.06, 'seatWood', { collide: false });
      const g = axis === 'x' ? new THREE.PlaneGeometry(c - a, 1.45) : new THREE.PlaneGeometry(c - a, 1.45).rotateY(Math.PI / 2);
      b.shape(g, 'glass', { pos: axis === 'x' ? [(a + c) / 2, L + 1.8, at] : [at, L + 1.8, (a + c) / 2], uv: 'keep', proxy: false, shadow: false });
      if (axis === 'x') b.solid(a, L, at - 0.03, c, top, at + 0.03); else b.solid(at - 0.03, L, a, at + 0.03, top, c);
    }
  };
  side('z', x1, z0, z1, [[door - 0.42, door + 0.42]]);
  side('x', z1, x0, x1, []);
  // mullions (the loop above drew whole spans; these are the thin bars)
  for (let z = z0 + 0.6; z < z1 - 0.2; z += 0.6) if (Math.abs(z - door) > 0.5) b.box(x1 - 0.035, L + 1.0, z - 0.02, x1 + 0.035, top, z + 0.02, 'seatWood', { collide: false });
  for (let x = x0 + 0.6; x < x1 - 0.2; x += 0.6) b.box(x - 0.02, L + 1.0, z1 - 0.035, x + 0.02, top, z1 + 0.035, 'seatWood', { collide: false });
  b.box(x0, top - 0.06, z0, x1 + 0.08, top + 0.12, z1 + 0.08, 'seatWood');                   // its roof and cornice
  b.box(x1 - 0.06, L, door - 0.45, x1 + 0.06, top, door - 0.4, 'seatWood');                  // door posts
  b.box(x1 - 0.06, L, door + 0.4, x1 + 0.06, top, door + 0.45, 'seatWood');
  // the door stands open into the lobby
  b.obox(x1 + 0.38, L + 1.0, door + 0.4 + 0.03, 0.8, 2.0, 0.04, -Math.PI / 2 + 0.25, 'seatWood');
  // the desk along the west wall, the chair, the key board, the register (hotel.play.js reads it)
  b.box(x0, L + 0.74, 49.5, x0 + 0.7, L + 0.8, 52.5, 'seatWood');
  b.box(x0, L, 49.5, x0 + 0.66, L + 0.74, 49.56, 'seatWood');
  b.box(x0, L, 52.44, x0 + 0.66, L + 0.74, 52.5, 'seatWood');
  b.box(x0 + 0.62, L + 0.1, 49.5, x0 + 0.66, L + 0.74, 52.5, 'seatWood', { collide: false });
  // the open register: two pages, a ribbon, a pen across it
  const [rx, ry, rz] = [-29.0, L + 0.8, 51.0];
  b.obox(rx, ry + 0.012, rz - 0.17, 0.3, 0.024, 0.33, 0.04, 'seatWood', { collide: false });
  b.obox(rx, ry + 0.012, rz + 0.17, 0.3, 0.024, 0.33, -0.04, 'seatWood', { collide: false });
  b.shape(new THREE.PlaneGeometry(0.28, 0.31).rotateX(-Math.PI / 2), 'enamel', { pos: [rx, ry + 0.026, rz - 0.165], tint: [0.86, 0.82, 0.7], collide: false, proxy: false });
  b.shape(new THREE.PlaneGeometry(0.28, 0.31).rotateX(-Math.PI / 2), 'enamel', { pos: [rx, ry + 0.026, rz + 0.165], tint: [0.84, 0.8, 0.68], collide: false, proxy: false });
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) b.box(rx - 0.11, ry + 0.027, rz + s * 0.165 - 0.13 + i * 0.022, rx - 0.11 + 0.08 + R() * 0.14, ry + 0.0275, rz + s * 0.165 - 0.127 + i * 0.022, 'black', { collide: false });
  b.shape(new THREE.CylinderGeometry(0.005, 0.005, 0.15, 6), 'black', { pos: [rx + 0.05, ry + 0.032, rz + 0.1], rot: [Math.PI / 2, 0, 0.6], collide: false, proxy: false });
  // the key board on the west wall: 48 hooks in six rows; three keys still hang
  const kb = { z: 50.75, y: L + 1.75 };
  b.box(x0, kb.y - 0.4, kb.z - 0.6, x0 + 0.03, kb.y + 0.4, kb.z + 0.6, 'seatWood', { collide: false });
  const hook = b.cached('hotelHook', () => new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6).rotateZ(Math.PI / 2));
  const tag = b.cached('hotelKeyTag', () => new THREE.CylinderGeometry(0.022, 0.022, 0.07, 10).rotateX(Math.PI / 2));
  const keys = new Set([5, 22, 41]);
  for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) {
    const i = r * 8 + c, y = kb.y + 0.3 - r * 0.12, z = kb.z - 0.49 + c * 0.14;
    b.inst(hook, 'brassWorn', new THREE.Matrix4().makeTranslation(x0 + 0.055, y, z), {});
    if (keys.has(i)) b.inst(tag, 'brassWorn', new THREE.Matrix4().makeRotationX(0.15).setPosition(x0 + 0.075, y - 0.07, z), {});
  }
  // the card tucked in the board's frame: "clés remises au Garage du Parc, 1981"
  b.box(x0 + 0.031, kb.y - 0.37, kb.z + 0.2, x0 + 0.034, kb.y - 0.27, kb.z + 0.48, 'enamel', { tint: [0.9, 0.88, 0.8], collide: false });
  if (print.loaded()) {
    lettering(b, 'CLÉS', { pos: [x0 + 0.036, kb.y - 0.31, kb.z + 0.34], normal: [1, 0, 0], height: 0.025, tint: [0.15, 0.15, 0.2], seed: 81 });
    print.poster(b, 'calendar.1979-03', { pos: [x0 + 0.01, L + 1.5, 52.45], normal: [1, 0, 0], size: 0.3, peel: 0.2, seed: 82 });
  }
  // the lodge's sign over the door
  b.box(x1 + 0.03, top - 0.42, door - 0.4, x1 + 0.06, top - 0.18, door + 0.4, 'enamel', { tint: [0.1, 0.09, 0.08], collide: false });
  lettering(b, 'CONCIERGE', { pos: [x1 + 0.065, top - 0.3, door], normal: [1, 0, 0], height: 0.1, seed: 83 });
}

// ---------------------------------------------------------------- the reception desk
function reception(b, R) {
  const { x0, x1, z } = DESK;
  // the counter, its front panelled, its marble top; a gap at the east end to walk behind
  b.box(x0, L, z - 0.4, x1 - 0.9, L + 1.08, z + 0.2, 'seatWood');
  b.box(x0 - 0.04, L + 1.08, z - 0.46, x1 - 0.86, L + 1.13, z + 0.24, 'marbleWhite');
  for (let x = x0 + 0.5; x < x1 - 1; x += 0.8) b.box(x - 0.3, L + 0.2, z - 0.43, x + 0.3, L + 0.9, z - 0.4, 'seatWood', { collide: false });
  b.box(x0 - 0.05, L, z - 0.45, x1 - 0.85, L + 0.12, z + 0.25, 'black', { collide: false });
  // the bell and a fan of brochures on the counter
  b.cyl(-17.2, L + 1.13, z - 0.2, 0.045, 0.012, 'brassWorn', { seg: 14, collide: false });
  b.sphere(-17.2, L + 1.15, z - 0.2, 0.035, 'brassWorn', { seg: 12 });
  // the screen wall behind: pigeonholes, the clock, the photograph
  const sz = 59.5;
  b.box(x0 - 0.5, L, sz, x1 + 0.5, G, sz + 0.3, 'seatWood');
  b.box(x0 - 0.6, G - 0.05, sz - 0.08, x1 + 0.6, G + 0.15, sz + 0.35, 'seatWood', { collide: false });
  b.box(-20, L + 1.15, sz - 0.02, -16, L + 2.4, sz, 'roomDark', { tint: [0.25, 0.2, 0.16], collide: false });
  const vbar = b.cached('pigeonV', () => new THREE.BoxGeometry(0.02, 1.25, 0.3));
  const hbar = b.cached('pigeonH', () => new THREE.BoxGeometry(4.0, 0.02, 0.3));
  for (let i = 0; i <= 16; i++) b.inst(vbar, 'seatWood', new THREE.Matrix4().makeTranslation(-20 + i * 0.25, L + 1.775, sz - 0.15), {});
  for (let j = 0; j <= 6; j++) b.inst(hbar, 'seatWood', new THREE.Matrix4().makeTranslation(-18, L + 1.15 + j * 0.208, sz - 0.15), {});
  // letters never collected, in one hole in four
  const env = b.cached('envelope', () => new THREE.BoxGeometry(0.16, 0.11, 0.004));
  for (let i = 0; i < 16; i++) for (let j = 0; j < 6; j++) if (R() < 0.25) b.inst(env, 'plasterPainted', new THREE.Matrix4().makeRotationX(-1.2 - R() * 0.3).setPosition(-19.875 + i * 0.25, L + 1.2 + j * 0.208, sz - 0.12), {});
  // the electric clock: stopped at 21:47, when the current went
  const cy = L + 2.62, cz = sz - 0.04;
  b.cyl(-18, cy - 0.21, cz, 0.21, 0.42, 'brassWorn', { seg: 24, collide: false });
  b.shape(new THREE.CircleGeometry(0.19, 28), 'enamel', { pos: [-18, cy, cz - 0.215], rot: [0, Math.PI, 0], tint: [0.92, 0.9, 0.84], collide: false, proxy: false });
  const hand = (len, wdt, ang) => b.shape(new THREE.BoxGeometry(wdt, len, 0.004).translate(0, len / 2, 0), 'black', { pos: [-18, cy, cz - 0.222], rot: [0, 0, -ang], collide: false, proxy: false });
  hand(0.11, 0.014, ((21 % 12) + 47 / 60) / 12 * Math.PI * 2);
  hand(0.16, 0.009, 47 / 60 * Math.PI * 2);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.box(-18 + Math.sin(a) * 0.165 - 0.006, cy + Math.cos(a) * 0.165 - 0.006, cz - 0.22, -18 + Math.sin(a) * 0.165 + 0.006, cy + Math.cos(a) * 0.165 + 0.006, cz - 0.216, 'black', { collide: false }); }
  // the photograph of the Kursaal's opening night in its gilt frame (hotel.photo)
  const [px, py] = [HOTEL_PLACES.photo[0], HOTEL_PLACES.photo[1]];
  b.box(px - 1.02, py - 0.72, sz - 0.07, px + 1.02, py + 0.72, sz, 'goldWorn', { collide: false });
  b.box(px - 0.94, py - 0.64, sz - 0.075, px + 0.94, py + 0.64, sz - 0.07, 'enamel', { tint: [0.16, 0.14, 0.12], collide: false });
  if (print.loaded()) print.poster(b, 'photo.facade1912', { pos: [px, py, sz - 0.076], normal: [0, 0, -1], size: 1.7, seed: 91 });
  lettering(b, 'RÉCEPTION', { pos: [-18, G - 0.25, sz - 0.085], normal: [0, 0, -1], height: 0.16, seed: 92 });
}

// ---------------------------------------------------------------- the lounge
function lounge(b, R) {
  // a worn rug, the television on its stand, the newspaper rack, two dead palms in brass pots
  b.rect(-12.6, 51.2, -7.6, 56.8, L + 0.006, 'carpet', { tint: [0.7, 0.55, 0.5] });
  const [tx, tz] = [-7.25, 50.4];
  b.box(tx - 0.4, L, tz - 0.3, tx + 0.4, L + 0.62, tz + 0.3, 'seatWood');
  b.obox(tx, L + 0.62 + 0.28, tz, 0.72, 0.56, 0.5, Math.PI / 2 - 0.5, 'black');
  b.shape(new THREE.PlaneGeometry(0.5, 0.38), 'glass', { pos: [tx - 0.22, L + 0.92, tz + 0.12], rot: [0, -Math.PI / 2 - 0.5, 0], uv: 'keep', proxy: false, shadow: false });
  // the rack: three rods with the papers of 23 March folded over them
  const [nx, nz] = [-13.6, 50.0];
  b.box(nx - 0.45, L, nz - 0.2, nx - 0.41, L + 1.4, nz + 0.2, 'seatWood');
  b.box(nx + 0.41, L, nz - 0.2, nx + 0.45, L + 1.4, nz + 0.2, 'seatWood');
  for (let i = 0; i < 3; i++) {
    b.box(nx - 0.45, L + 0.6 + i * 0.3, nz - 0.01, nx + 0.45, L + 0.62 + i * 0.3, nz + 0.01, 'brassWorn', { collide: false });
    if (print.loaded()) print.poster(b, i === 1 ? 'news.back' : 'news.front', { pos: [nx, L + 0.45 + i * 0.3, nz - 0.02], normal: [0, 0, -1], size: 0.38, rot: (R() - 0.5) * 0.06, seed: 100 + i });
  }
  for (const [x, z] of [[-13.2, 59.2], [-7.3, 59.2], [-24.6, 51.0]]) palm(b, x, z, R);
}
function palm(b, x, z, R) {
  b.cyl(x, L, z, 0.28, 0.55, 'brassWorn', { seg: 16, rTop: 0.33 });
  b.cyl(x, L + 0.5, z, 0.3, 0.03, 'soil', { seg: 16, collide: false });
  b.cyl(x, L + 0.5, z, 0.04, 1.5, 'planksDark', { seg: 7, collide: false, rTop: 0.03 });
  // fronds dried brown, hanging down
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + R(), droop = 0.6 + R() * 0.9;
    const g = new THREE.PlaneGeometry(0.14, 0.95, 1, 4).translate(0, 0.475, 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const t = p.getY(k) / 0.95; p.setZ(k, -t * t * 0.5 * droop); p.setX(k, p.getX(k) * (1 - t * 0.7)); }
    g.computeVertexNormals();
    b.shape(g, 'planksDark', { pos: [x, L + 1.95, z], rot: [droop, a, 0], collide: false, proxy: false, shadow: true });
  }
}

// ---------------------------------------------------------------- the gallery, its rails and columns
function galleries(b, R) {
  const t = 0.35;
  const slab = (x0, z0, x1, z1) => { b.slab(x0, z0, x1, z1, G, t, { mat: 'stucco' }); b.rect(x0, z0, x1, z1, G, 'parquet'); };
  slab(X0, Z0, X1, ATR.z0);                 // front, to the bridge door and the balcony
  slab(X0, ATR.z0, ATR.x0, STAIR.z0);       // the stair head
  slab(-26.6, STAIR.z0, ATR.x0, Z1);        // west, beside the stair well
  slab(ATR.x1, ATR.z0, X1, ELEVATOR.z0);    // east, over the lounge
  slab(ATR.x1, ELEVATOR.z0, ELEVATOR.x0, Z1);   // beside the elevator's cage
  // a red runner along the front gallery from the stair head to the bridge door
  b.rect(-28.6, 50.1, -9.0, 50.9, G + 0.004, 'carpet');
  // brass railings round the atrium and the stair well
  b.rail([[ATR.x0 + 0.03, Z1 - 0.03], [ATR.x0 + 0.03, ATR.z0 + 0.03], [ATR.x1 - 0.03, ATR.z0 + 0.03], [ATR.x1 - 0.03, Z1 - 0.03]], G, { mat: 'brassWorn' });
  b.rail([[-28.0, STAIR.z0 + 0.03], [-26.63, STAIR.z0 + 0.03], [-26.63, Z1 - 0.03]], G, { mat: 'brassWorn' });
  // marble columns under the gallery's edge, gilt capitals
  const h = G - t - L;
  for (const [x, z] of [[ATR.x0, ATR.z0], [ATR.x1, ATR.z0], [ATR.x0, 57.7], [ATR.x1, 57.7], [ATR.x0, Z1 - 0.3], [ATR.x1, Z1 - 0.3]]) {
    b.column(x, z, L, h, { r: 0.24, mat: 'marbleWhite', trim: 'goldWorn', tile: 'goldWorn' });
  }
  // ceiling over the galleries, and the soffit under them
  b.box(X0, CEIL, Z0, X1, CEIL + 0.3, ATR.z0, 'stucco');
  b.box(X0, CEIL, ATR.z0, ATR.x0, CEIL + 0.3, Z1, 'stucco');
  b.box(ATR.x1, CEIL, ATR.z0, X1, CEIL + 0.3, Z1, 'stucco');
  // the bridge door, ajar into the gallery; the balcony's French window, one leaf open, one broken
  const bd = D.bridgeDoor, hx = bd.x - bd.w / 2, th = 1.2;
  b.obox(hx + Math.cos(th) * 0.33, G + 1.12, Z0 + 0.05 + Math.sin(th) * 0.33, 0.66, 2.24, 0.05, -th, 'seatWood');
  b.obox(bd.x + bd.w / 2 - Math.cos(0.3) * 0.33, G + 1.12, Z0 + 0.05 + Math.sin(0.3) * 0.33, 0.66, 2.24, 0.05, 0.3, 'seatWood');
  const bw = D.balconyWindow, wx = bw.x - bw.w / 2;
  for (const [cx, rot] of [[wx + Math.cos(1.3) * 0.33, -1.3]]) {
    b.obox(cx, G + 1.3, Z0 + 0.05 + Math.sin(1.3) * 0.33, 0.66, 2.55, 0.05, rot, 'shopWood', { collide: false });
  }
  b.solid(wx - 0.05, G, Z0, wx + 0.12, G + 2.6, Z0 + 0.75);
  // the broken leaf lies on the gallery floor, its glass in pieces round it
  b.obox(-13.4, G + 0.04, 50.6, 0.66, 0.05, 2.5, 0.4, 'shopWood', { collide: false });
  for (let i = 0; i < 30; i++) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.05 + R() * 0.1, 0, R() * 0.05, R() * 0.05, 0, 0.05 + R() * 0.1], 3));
    g.computeVertexNormals();
    b.shape(g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)), 'glass', { pos: [-14 + (R() - 0.5) * 2, G + 0.006, 50.4 + R() * 1.2], rot: [0, R() * 6, 0], uv: 'keep', proxy: false, shadow: false });
  }
}

// ---------------------------------------------------------------- the stair
function stair(b, R) {
  const s = STAIR;
  b.stairs({ x: s.a, y: L, z: s.z0, dir: '+z', steps: 15, rise: s.rise, run: s.run, w: 1.4, mat: 'marbleWhite' });
  b.box(X0, L, s.z1, -26.6, s.landing, Z1, 'marbleWhite', { bevel: 0.01 });
  b.stairs({ x: s.b, y: s.landing, z: s.z1, dir: '-z', steps: 15, rise: s.rise, run: s.run, w: 1.4, mat: 'marbleWhite' });
  b.box(X0, L, s.z0, -28.0, s.landing, s.z1, 'seatWood');                          // the cupboard under the upper flight
  b.rect(-28.0, s.z1 + 0.2, -26.8, Z1 - 0.2, s.landing + 0.004, 'carpet');
  // rails: the lower flight's open side and the landing's, the upper flight's inner side
  b.rail([[-26.63, L, s.z0 + 0.05], [-26.63, s.landing, s.z1], [-26.63, s.landing, Z1 - 0.03]], 0, { mat: 'brassWorn', newel: true });
  b.rail([[-28.0, G, s.z0 + 0.05], [-28.0, s.landing, s.z1]], 0, { mat: 'brassWorn' });
  // above the gallery the stair went on up; the ceiling over it came down: laths, plaster, a beam
  b.obox(-28.0, 6.6, 57.5, 2.6, 0.12, 4.4, 0.0, 'plasterDamaged', { collide: false });
  b.shape(new THREE.BoxGeometry(2.7, 0.16, 4.6), 'plasterDamaged', { pos: [-28.0, 6.3, 58.4], rot: [-0.45, 0.05, 0.08], collide: false });
  b.shape(new THREE.BoxGeometry(0.2, 0.25, 5.2), 'planksDark', { pos: [-27.0, 5.9, 58.6], rot: [-0.5, 0.02, 0], collide: false });
  const lump = b.cached('plasterLump', () => new THREE.DodecahedronGeometry(0.08, 0));
  for (let i = 0; i < 40; i++) {
    const onLanding = i < 22;
    const x = onLanding ? -29.2 + R() * 2.4 : -28.6 + R() * 2.0, z = onLanding ? s.z1 + 0.2 + R() * 4.2 : 52.4 + R() * 2.0;
    const y = onLanding ? s.landing : G;
    b.inst(lump, 'plasterDamaged', new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(R() * 3, R() * 3, R() * 3)).scale(new THREE.Vector3(1 + R() * 2, 0.5 + R(), 1 + R() * 2)).setPosition(x, y + 0.03, z), {});
  }
}

// ---------------------------------------------------------------- the elevator
function elevator(b, R) {
  const E = ELEVATOR, top = CEIL;
  // the iron cage: bars on its west and north faces; on the north face at the gallery the gate
  // is folded back (the way in from above)
  const bar = b.cached('cageBar', () => new THREE.BoxGeometry(0.022, 1, 0.022));
  const bars = (x0, z0, x1, z1, y0, y1) => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.11);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      b.inst(bar, 'ironRusty', new THREE.Matrix4().makeScale(1, y1 - y0, 1).setPosition(x0 + (x1 - x0) * t, (y0 + y1) / 2, z0 + (z1 - z0) * t), {});
    }
    for (let y = y0; y <= y1 + 0.01; y += 1.1) b.box(Math.min(x0, x1) - 0.02, y - 0.03, Math.min(z0, z1) - 0.02, Math.max(x0, x1) + 0.02, y + 0.03, Math.max(z0, z1) + 0.02, 'ironRusty', { collide: false });
    b.solid(Math.min(x0, x1) - 0.02, y0, Math.min(z0, z1) - 0.02, Math.max(x0, x1) + 0.02, y1, Math.max(z0, z1) + 0.02);
  };
  bars(E.x0, E.z0, E.x0, Z1, L, top);
  bars(E.x0, E.z0, X1, E.z0, L, G - 0.35);       // the lobby's gate: jammed shut
  bars(E.x0, E.z0, X1, E.z0, G + 2.3, top);
  // the gallery's gate, folded back against the cage's corner
  for (let i = 0; i < 6; i++) b.box(E.x0 + 0.02 + i * 0.03, G, E.z0 - 0.04, E.x0 + 0.035 + i * 0.03, G + 2.25, E.z0 + 0.04, 'ironRusty', { collide: false });
  b.box(E.x0 - 0.05, G + 2.25, E.z0 - 0.06, X1, G + 2.35, E.z0 + 0.06, 'ironRusty', { collide: false });
  // the car: walnut panels, a brass grille; floor at 0.2, roof at 2.5 with an open hatch
  const c = { x0: E.x0 + 0.1, x1: X1 - 0.05, z0: E.z0 + 0.1, z1: Z1 - 0.05 };
  b.box(c.x0, E.floor - 0.45, c.z0, c.x1, E.floor, c.z1, 'ironRusty');
  b.rect(c.x0 + 0.05, c.z0 + 0.05, c.x1 - 0.05, c.z1 - 0.05, E.floor + 0.003, 'carpet', { tint: [0.6, 0.35, 0.3] });
  const wallH = E.roof - 0.08 - E.floor;
  b.box(c.x0, E.floor, c.z0 + 0.05, c.x0 + 0.05, E.roof - 0.08, c.z1, 'seatWood');               // west
  b.box(c.x1 - 0.05, E.floor, c.z0 + 0.05, c.x1, E.roof - 0.08, c.z1, 'seatWood');               // east
  b.box(c.x0, E.floor, c.z1 - 0.05, c.x1, E.roof - 0.08, c.z1, 'seatWood');                      // back
  b.box(c.x0 + 0.06, E.floor + 1.5, c.z1 - 0.06, c.x1 - 0.06, E.floor + 2.0, c.z1 - 0.05, 'goldWorn', { collide: false });
  // its front: a scissor gate, half drawn and jammed
  const lat = b.cached('scissor', () => new THREE.BoxGeometry(0.018, wallH * 1.03, 0.012));
  for (let i = 0; i < 14; i++) for (const s of [-1, 1]) {
    const x = c.x0 + 0.12 + i * 0.11;
    b.inst(lat, 'brassWorn', new THREE.Matrix4().makeRotationZ(s * 0.12).setPosition(x, E.floor + wallH / 2, c.z0 + 0.02), {});
  }
  b.solid(c.x0, E.floor, c.z0 - 0.01, c.x1, E.roof - 0.08, c.z0 + 0.05);
  // the roof, with its hatch (0.7 m square) open
  const hz = 61.45, hz1 = 62.35, hx = -8.25, hx1 = -7.35;     // 0.9 m: you fit through
  for (const [a, d, e, f] of [[c.x0, c.z0, c.x1, hz], [c.x0, hz1, c.x1, c.z1], [c.x0, hz, hx, hz1], [hx1, hz, c.x1, hz1]]) b.box(a, E.roof - 0.08, d, e, E.roof, f, 'ironRusty');
  b.obox((hx + hx1) / 2, E.roof + 0.35, hz - 0.05, 0.9, 0.7, 0.03, 0, 'ironRusty', { collide: false });
  // a lamp bowl in the car's ceiling (dark), the cables and the counterweight's rails
  b.sphere(-7.6, E.roof - 0.12, 62.6, 0.08, 'porcelain', { seg: 10 });
  for (const dx of [-0.12, 0.12]) b.cyl(-7.8 + dx, E.roof, 61.0, 0.012, top - E.roof, 'ironRusty', { seg: 6, collide: false });
  // the floor indicator over the lobby gate, its needle between 0 and 1
  b.box(-8.1, G - 0.33, E.z0 - 0.06, -7.5, G - 0.05, E.z0 - 0.03, 'brassWorn', { collide: false });
  b.box(-7.81, G - 0.3, E.z0 - 0.07, -7.79, G - 0.12, E.z0 - 0.065, 'black', { collide: false });
  if (print.loaded()) print.poster(b, 'notice.fire', { pos: [E.x0 - 0.03, L + 1.5, 61.2], normal: [-1, 0, 0], size: 0.32, seed: 7 });
}

// ---------------------------------------------------------------- the glass ceiling
function roof(b, R) {
  const { x0, x1, z0, z1 } = ATR, nx = 10, nz = 6, dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
  // a shallow ridge along x: panes rise 0.6 m to the middle
  const yAt = (z) => GLASS + 0.6 * (1 - Math.abs((z - (z0 + z1) / 2) / ((z1 - z0) / 2)));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (R() < 0.08) continue;           // a pane gone: the sky
    const a = x0 + i * dx, c = a + dx, d = z0 + j * dz, e = d + dz;
    const p = [[a, yAt(d), d], [c, yAt(d), d], [c, yAt(e), e], [a, yAt(d), d], [c, yAt(e), e], [a, yAt(e), e]];
    // wound to face down (seen from the lobby)
    const pos = new Float32Array([...p[0], ...p[2], ...p[1], ...p[3], ...p[5], ...p[4]]);
    const n = new THREE.Vector3(0, -1, 0), nor = new Float32Array(18); for (let k = 0; k < 6; k++) nor.set([n.x, n.y, n.z], k * 3);
    const uv = new Float32Array([0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1]);
    b.addArrays(pos, nor, 'glass', uv, [1, 1], false, false);
  }
  for (let i = 0; i <= nx; i++) { const x = x0 + i * dx; b.box(x - 0.03, GLASS - 0.12, z0, x + 0.03, GLASS + 0.62, z1, 'ironRusty', { collide: false }); }
  for (let j = 0; j <= nz; j++) { const z = z0 + j * dz; b.box(x0, yAt(z) - 0.1, z - 0.03, x1, yAt(z), z + 0.03, 'ironRusty', { collide: false }); }
  // the frieze between the gallery ceiling and the glass
  b.box(x0, CEIL + 0.3, z0 - 0.3, x1, GLASS, z0, 'stucco', { collide: false });
  b.box(x0 - 0.3, CEIL + 0.3, z0, x0, GLASS, z1, 'stucco', { collide: false });
  b.box(x1, CEIL + 0.3, z0, x1 + 0.3, GLASS, z1, 'stucco', { collide: false });
}

// ---------------------------------------------------------------- lamps (groups `lobby`, `lodge`)
function lamps(b) {
  b.lamp(-18, GLASS, 55.2, { drop: 2.6, r: 0.34, group: 'lobby', id: 'chandelierN', power: 40, range: 18 });
  b.lamp(-18, GLASS, 60.4, { drop: 2.6, r: 0.34, group: 'lobby', id: 'chandelierS', power: 40, range: 18 });
  const S = [[-24.8, 2.3, Z0 + 0.06, 0, 1], [-21.0, 2.3, Z0 + 0.06, 0, 1], [-15.0, 2.3, Z0 + 0.06, 0, 1], [-10.6, 2.3, Z0 + 0.06, 0, 1],
    [X1 - 0.06, 2.3, 53.2, -1, 0], [X1 - 0.06, 2.3, 57.0, -1, 0], [-21.6, 2.6, Z1 - 0.06, 0, -1], [-14.4, 2.6, Z1 - 0.06, 0, -1]];
  S.forEach(([x, y, z, nx, nz], i) => b.sconce(x, y, z, nx, nz, { group: 'lobby', id: 'sconce' + (i + 1), power: 10, range: 7 }));
  b.lamp(-29.0, L + 1.22, 49.85, { drop: 0.05, r: 0.07, group: 'lodge', id: 'lodgeLamp', power: 5, range: 4, cord: false, color: 0xffd9a0 });
}

// ---------------------------------------------------------------- furniture (CC0 models, if loaded)
const MODELS = ['armchair_01', 'sofa_01', 'sofa_02', 'vintage_grandfather_clock_01', 'side_table_tall_01', 'desk_lamp_arm_01', 'painted_wooden_chair_01', 'vintage_cabinet_01', 'brass_vase_01'];
export const HOTEL_MODELS = MODELS;
function furniture(b, R) {
  if (!MODELS.every(isLoaded)) return;
  const s = new ModelSet({ name: 'hotel' });
  // the lounge: two groups round low tables, the sofas facing the television
  s.add('armchair_01', -11.2, L, 52.6, { rotY: 2.6, solid: true });
  s.add('armchair_01', -9.0, L, 52.3, { rotY: -2.4, solid: true });
  s.add('armchair_01', -11.4, L, 55.6, { rotY: 0.9, solid: true });
  s.add('armchair_01', -9.4, L, 56.4, { rotY: -0.3, solid: true });
  s.add('sofa_01', -7.4, L, 54.0, { rotY: -Math.PI / 2, solid: true });
  s.add('sofa_02', -13.4, L, 54.0, { rotY: Math.PI / 2 + 0.06, solid: true });
  s.add('side_table_tall_01', -10.2, L, 54.2, { solid: true });
  s.add('vintage_grandfather_clock_01', X1 - 0.25, L, 58.2, { rotY: -Math.PI / 2, solid: true });
  s.add('vintage_cabinet_01', -12.0 + 1.1, L, Z1 - 0.4, { rotY: Math.PI, solid: true });
  s.add('brass_vase_01', -21.6, L + 1.13, 56.8, {});
  // the lodge: the porter's chair and his desk lamp
  s.add('painted_wooden_chair_01', -28.4, L, 51.2, { rotY: -Math.PI / 2 + 0.3, solid: true });
  s.add('desk_lamp_arm_01', -29.05, L + 0.8, 49.85, { rotY: Math.PI / 2 });
  s.addTo(b);
}

// ---------------------------------------------------------------- dust, damp, letters on the floor
function dressing(b, R) {
  wear.dust(b, 0.6);
  wear.corners(b, { x0: X0, z0: Z0, x1: X1, z1: Z1, y0: L, y1: G - 0.35 }, { gaps: [{ side: '-z', s0: -19.3, s1: -16.7 }], seed: 121 });
  wear.damp(b, { axis: 'z', at: H.x1 - H.wall / 2, t: H.wall, face: -1, s0: Z0, s1: Z1, y0: L, y1: CEIL }, { count: 3, size: [0.8, 1.8], seed: 123 });
  wear.damp(b, { axis: 'x', at: H.z1 - H.wall / 2, t: H.wall, face: -1, s0: X0, s1: X1, y0: L, y1: CEIL }, { count: 2, size: [1.0, 2.0], rising: false, seed: 125 });
  wear.cracks(b, { axis: 'z', at: H.x0 + H.wall / 2, t: H.wall, face: 1, s0: Z0, s1: Z1, y0: L, y1: CEIL }, { count: 3, seed: 127 });
  wear.floor(b, [X0 + 0.3, Z0 + 0.3, X1 - 0.3, Z1 - 0.3], L, { count: 26, seed: 129 });
  // a trail worn in the dust: the drum, the desk, the lodge, the stair
  wear.walk(b, [[-18, 50.0], [-18, 55.6], [-22.5, 55.2], [-25.0, 51.5], [-27.3, 54.2]], L, { width: 1.0, seed: 131 });
  if (print.loaded()) {
    print.scatter(b, ['news.front', 'news.back', 'programme.cover', 'ticket.parterre'], { x0: -23, z0: 50.0, x1: -13, z1: 56.0, y: L + 0.001 }, 8, { seed: 133 });
    print.scatter(b, ['news.back', 'notice.avis'], { x0: -12.4, z0: 50.0, x1: -7.2, z1: 58.0, y: L + 0.007 }, 4, { seed: 135 });
    print.poster(b, 'notice.avis', { pos: [LODGE.x1 + 0.035, L + 1.75, 50.2], normal: [1, 0, 0], size: 0.3, peel: 0.3, seed: 137 });
    print.poster(b, 'menu.bar', { pos: [X1 - 0.02, L + 1.6, 51.2], normal: [-1, 0, 0], size: 0.34, seed: 139 });
  }
}
