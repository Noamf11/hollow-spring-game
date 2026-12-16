// The Hôtel des Cures seen from Rue Tiède (part of zone `street`; the rooms behind are zone
// `hotel`, hotel.js). 1911, red brick on a stone ground floor, five floors with a slate mansard,
// the glass marquee on two iron columns over the revolving door, the balcony with half its
// railing fallen, the telephone kiosk and the bin beside it.
//
// The way in for anyone who fell off the bridge (docs/town.md section 4): the bin (top y 0.0),
// the kiosk's roof (1.7), the marquee's glass roof (2.9; its edge 0.2 m from the kiosk), the
// balcony (4.4, where its railing has fallen), then the broken French window.
//
// The revolving door's drum, its wings and the cart jammed in it are hotel.play.js's (they move);
// the wall here only leaves the opening for them.
import * as THREE from 'three';
import { T } from './town.layout.js';
import { PAINT, southFace, windowSet, shutterState, dressFacade, lettering } from './street.parts.js';
import { PROFILES } from '../kit/ornament.js';
import * as wear from '../kit/wear.js';
import * as print from '../kit/print.js';

const H = T.hotel, BR = T.roofs.bridge, D = T.doors;
// floor levels: the lobby, the gallery (first floor), then 3.8, 3.6 and 3.4 m floors
export const HOTEL_FLOORS = [H.lobby, H.gallery, H.gallery + 3.8, H.gallery + 3.8 + 3.6, H.gallery + 3.8 + 3.6 + 3.4];
export const HOTEL_EAVES = 17.0, HOTEL_MANSARD = 20.5;
// the street front's windows, by floor (x of their middles)
export const HOTEL_WINDOWS = {
  ground: [-27.5, -23.6, -12.4, -8.6],                 // lodge, lobby west, lounge x2
  gallery: [-27.5, -24.0, -10.0, -7.8],                // onto the front gallery
  upper: [-28.0, -25.2, -22.4, -16.6, -11.0, -8.2],    // rooms above the atrium's glass
};

export function buildHotelFront(b, { FZ, walkY, R }) {
  const F = southFace(b, FZ), x0 = H.x0, x1 = H.x1, base = T.y.street - 0.45, gy = T.y.street;
  const [lobby, gal, f2, f3, f4] = HOTEL_FLOORS;
  const rd = H.revolvingDoor;
  // ---- the stone ground floor (to the gallery's floor), with the door and four tall windows
  b.region = 'low';
  const groundOpen = [{ c: rd.x, w: 2.5, h: lobby + 2.75 - base, trim: false }];
  for (const c of HOTEL_WINDOWS.ground) groundOpen.push({ c, w: 1.5, sill: lobby + 0.55 - base, h: 2.5, arch: true, rise: 0.75 });
  b.wallX({ z: FZ + 0.3, x0, x1, y0: base, y1: gal, t: 0.6, mat: 'dressStone', openings: groundOpen, trim: { faces: [-1], mat: 'dressStone', profile: PROFILES.archivolt } });
  for (const c of HOTEL_WINDOWS.ground) windowSet(b, F, { c, y0: lobby + 0.55, w: 1.5, h: 2.5, room: false, paint: PAINT.white, seed: c | 0 });
  // the door's surround: pilasters and an entablature lettered with the name
  for (const s of [rd.x - 1.6, rd.x + 1.25]) F.box(s, gy, s + 0.35, lobby + 3.3, 0, 0.14, 'dressStone');
  F.box(rd.x - 1.7, lobby + 2.75, rd.x + 1.7, lobby + 3.4, 0, 0.18, 'dressStone');
  lettering(b, 'HÔTEL DES CURES', { pos: F.P(rd.x, lobby + 3.07, 0.185).toArray(), normal: [0, 0, -1], height: 0.2, tint: [0.75, 0.55, 0.3], seed: 11 });
  F.box(rd.x - 1.3, lobby + 2.45, rd.x + 1.3, lobby + 2.75, -0.3, 0.05, 'brass');
  // the steps up to the drum: two of 0.15 (docs/town.md: the drum stands at y -0.6)
  b.box(rd.x - 1.6, gy - 0.3, FZ - 1.65, rd.x + 1.6, gy + 0.15, FZ - 1.3, 'dressStone');
  b.box(rd.x - 1.6, gy - 0.3, FZ - 1.3, rd.x + 1.6, lobby, FZ + 0.6, 'dressStone');
  b.box(rd.x - 1.15, lobby - 0.005, FZ - 1.15, rd.x + 1.15, lobby + 0.006, FZ + 0.6, 'brass', { collide: false });
  // ---- the brick upper floors: the bridge door and the balcony's French window at the gallery
  b.region = 'high';
  const up = [{ c: D.bridgeDoor.x, w: D.bridgeDoor.w, h: D.bridgeDoor.h }, { c: D.balconyWindow.x, w: D.balconyWindow.w, h: D.balconyWindow.h }];
  for (const c of HOTEL_WINDOWS.gallery) up.push({ c, w: 1.2, sill: 0.95, h: 2.2 });
  for (const [fy, wh] of [[f2, 2.1], [f3, 1.95]]) for (const c of HOTEL_WINDOWS.upper) up.push({ c, w: 1.2, sill: fy + 0.85 - gal, h: wh });
  b.wallX({ z: FZ + 0.3, x0, x1, y0: gal, y1: HOTEL_EAVES, t: 0.6, mat: 'brickRed', openings: up, trim: { faces: [-1], mat: 'dressStone' } });
  for (const c of HOTEL_WINDOWS.gallery) windowSet(b, F, { c, y0: gal + 0.95, w: 1.2, h: 2.2, room: false, shutters: 'none', paint: PAINT.white, seed: (c * 13) | 0 });
  for (const [fy, wh] of [[f2, 2.1], [f3, 1.95]]) for (const c of HOTEL_WINDOWS.upper) windowSet(b, F, { c, y0: fy + 0.85, w: 1.2, h: wh, shutters: shutterState(R), shutterPaint: PAINT.grey, paint: PAINT.white, seed: Math.floor(R() * 1e6), broken: R() < 0.12 });
  // quoins: stone blocks at both corners, long and short in turn
  for (const s of [x0, x1]) for (let y = gal, k = 0; y < HOTEL_EAVES - 0.3; y += 0.5, k++) {
    const w = k % 2 ? 0.45 : 0.75, a = s === x0 ? s : s - w, c = s === x0 ? s + w : s;
    F.box(a, y + 0.02, c, y + 0.48, 0, 0.04, 'dressStone');
  }
  dressFacade(b, F, { s0: x0, s1: x1, base: base + 0.02, plinthY: gy + 0.45, floors: [gal, f2, f3], eaves: HOTEL_EAVES, pipes: [x0 + 0.95, -16.0, x1 - 0.95] });
  // the mansard: steep slates from the cornice to y 20.5, dormers with a window each
  const mz0 = FZ - 0.35, my0 = HOTEL_EAVES + 0.37, mz1 = FZ + 1.6;
  const quad = (pts, mat) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.computeVertexNormals();
    b.add(g, mat);
  };
  quad([[x0, my0, mz0], [x0, HOTEL_MANSARD, mz1], [x1, HOTEL_MANSARD, mz1], [x0, my0, mz0], [x1, HOTEL_MANSARD, mz1], [x1, my0, mz0]], 'slate');
  // the flat zinc top covers only the front block's rooms (z to 52.4): behind it the atrium's glass
  b.box(x0, HOTEL_MANSARD - 0.1, mz1, x1, HOTEL_MANSARD + 0.05, 52.4, 'zinc');
  for (const s of [x0, x1]) b.box(s - (s === x0 ? 0.5 : 0), my0 - 4, FZ, s + (s === x1 ? 0.5 : 0), HOTEL_MANSARD + 0.05, 52.4, 'brickRed');
  for (const c of [-27, -22.5, -18, -13.5, -9]) {
    const dz = FZ + 0.35, dy = my0 + 0.3;
    b.box(c - 0.75, dy, dz - 0.25, c + 0.75, dy + 2.0, dz + 0.9, 'dressStone');
    b.box(c - 0.85, dy + 2.0, dz - 0.35, c + 0.85, dy + 2.25, dz + 0.9, 'zinc', { collide: false });
    const D2 = southFace(b, dz - 0.25);
    windowSet(b, D2, { c, y0: dy + 0.25, w: 0.8, h: 1.4, t: 0.25, shutters: 'none', paint: PAINT.white, seed: (c * 7) | 0 });
  }
  // chimney stacks at the ends
  for (const s of [x0 + 1.2, x1 - 1.2]) { b.box(s - 0.5, HOTEL_MANSARD, 54, s + 0.5, HOTEL_MANSARD + 2.2, 55.2, 'brickRed'); b.box(s - 0.6, HOTEL_MANSARD + 2.2, 53.9, s + 0.6, HOTEL_MANSARD + 2.35, 55.3, 'dressStone', { collide: false }); }
  // drips under the cornice and the sills; soot round the gallery windows
  const edges = HOTEL_WINDOWS.upper.map((c) => wear.edge([c - 0.7, f2 + 0.6, FZ - 0.01], [c + 0.7, f2 + 0.6, FZ - 0.01], [0, 0, -1]));
  wear.streaksUnder(b, edges, { kinds: { drips: 2, wash: 1 }, len: [0.8, 1.8], every: 0.8, seed: 501 });
  wear.streaksUnder(b, [wear.edge([x0 + 0.3, HOTEL_EAVES - 0.02, FZ - 0.01], [x1 - 0.3, HOTEL_EAVES - 0.02, FZ - 0.01], [0, 0, -1])], { kinds: { drips: 2, algae: 1 }, len: [1.5, 3.5], width: [0.4, 1.0], every: 1.4, seed: 503 });

  // ---- the balcony at the gallery level: a stone slab on brackets, the west half of its railing fallen
  b.region = 'high';
  const bc = H.balcony;
  b.box(bc.x0, bc.y - 0.18, bc.z0, bc.x1, bc.y, FZ, 'dressStone', { bevel: 0.02 });
  for (const x of [bc.x0 + 0.3, bc.x1 - 0.3]) b.box(x - 0.12, bc.y - 0.65, bc.z0 + 0.2, x + 0.12, bc.y - 0.18, FZ, 'dressStone', { collide: false });
  b.rail([[(bc.x0 + bc.x1) / 2, bc.z0 + 0.05], [bc.x1 - 0.05, bc.z0 + 0.05], [bc.x1 - 0.05, FZ]], bc.y, { h: 1.0, mat: 'ironGreen', ornate: false });
  // the fallen half lies on the marquee's glass, bent
  b.shape(new THREE.BoxGeometry(1.9, 0.05, 0.9), 'ironGreen', { pos: [-15.4, 2.95, 46.6], rot: [0.0, 0.25, 0.08], collide: false });
  for (let i = 0; i < 9; i++) b.shape(new THREE.BoxGeometry(0.02, 0.85, 0.02), 'ironGreen', { pos: [-16.2 + i * 0.2, 3.0, 46.6 + i * 0.05], rot: [1.45, 0.25, 0], collide: false, proxy: false });

  // ---- the marquee: glass on an iron frame, on two columns, four globes under it
  b.region = 'low';
  const mq = H.marquee, my = mq.y;
  for (const [cx, cz] of [[-21.6, 45.9], [-14.4, 45.9]]) {
    b.cyl(cx, gy, cz, 0.09, my - 0.15 - gy, 'ironGreen', { seg: 12 });
    b.cyl(cx, gy, cz, 0.16, 0.35, 'ironGreen', { seg: 12, collide: false });
    b.cyl(cx, my - 0.35, cz, 0.1, 0.25, 'ironGreen', { seg: 12, rTop: 0.2, collide: false });
  }
  b.box(mq.x0, my - 0.32, mq.z0 - 0.05, mq.x1, my - 0.05, mq.z0 + 0.06, 'ironGreen', { collide: false });
  for (const x of [mq.x0, mq.x1]) b.box(x - 0.05, my - 0.32, mq.z0, x + 0.06, my - 0.05, FZ, 'ironGreen', { collide: false });
  for (let x = mq.x0 + 1; x < mq.x1; x += 1) b.box(x - 0.03, my - 0.16, mq.z0, x + 0.03, my - 0.04, FZ, 'ironGreen', { collide: false });
  // the fretted zinc valance along the front edge
  for (let x = mq.x0; x < mq.x1 - 0.05; x += 0.2) b.box(x + 0.02, my - 0.5, mq.z0 - 0.07, x + 0.16, my - 0.32, mq.z0 - 0.05, 'zinc', { collide: false });
  // glass panes: one in five gone, the rest filmed with grime
  for (let x = mq.x0; x < mq.x1 - 0.1; x += 1) if (R() > 0.2) b.shape(new THREE.PlaneGeometry(0.96, FZ - mq.z0 - 0.1).rotateX(-Math.PI / 2), 'glass', { pos: [x + 0.5, my - 0.04, (mq.z0 + FZ) / 2], uv: 'keep', proxy: false, shadow: false });
  b.solid(mq.x0, my - 0.12, mq.z0, mq.x1, my - 0.03, FZ);
  // the name sign on the marquee's edge, its neon tubes broken
  b.box(-20.6, my - 0.05, mq.z0 - 0.02, -15.4, my + 0.55, mq.z0 + 0.06, 'enamel', { tint: [0.08, 0.08, 0.09], collide: false });
  lettering(b, 'HÔTEL DES CURES', { pos: [-18, my + 0.25, mq.z0 - 0.025], normal: [0, 0, -1], height: 0.3, tint: [1.4, 0.45, 0.4], seed: 13 });
  for (const [x, i] of [[-20.85, 1], [-19.3, 2], [-16.7, 3], [-15.15, 4]]) b.lamp(x, my - 0.15, 47.1, { drop: 0.35, r: 0.15, group: 'marquee', id: 'marquee' + i, power: 18, range: 10, color: 0xffd8a8 });
  // suitcases under the marquee, left on 31 March 1979 (the loose ones are hotel.play.js's)
  for (const [x, z, w, hh, d, rot] of [[-21.0, 47.9, 0.75, 0.5, 0.25, 0.1], [-20.9, 47.85, 0.65, 0.44, 0.22, -0.05], [-20.3, 48.15, 0.55, 0.38, 0.2, 0.3]]) {
    b.obox(x, gy + hh / 2 + (x === -20.9 ? 0.25 : 0), z, w, hh, d, rot, 'display', { collide: false });
  }
  b.solid(-21.4, gy, 47.6, -20.0, gy + 0.75, 48.4);
  // ---- the telephone kiosk and the bin: the first steps of the way up
  const pk = H.phoneKiosk;
  for (const [a, c] of [[pk.x0, pk.z0], [pk.x1 - 0.06, pk.z0], [pk.x0, pk.z1 - 0.06], [pk.x1 - 0.06, pk.z1 - 0.06]]) b.box(a, gy, c, a + 0.06, pk.roof - 0.1, c + 0.06, 'shopWood', { tint: PAINT.cream2 });
  b.box(pk.x0 - 0.04, pk.roof - 0.12, pk.z0 - 0.04, pk.x1 + 0.04, pk.roof, pk.z1 + 0.04, 'shopWood', { tint: PAINT.oxblood });
  b.box(pk.x0, gy, pk.z0, pk.x1, gy + 0.35, pk.z1, 'shopWood', { tint: PAINT.cream2, collide: false });
  for (const [g, pos, rot] of [[[pk.x1 - pk.x0 - 0.1, 1.15], [(pk.x0 + pk.x1) / 2, gy + 0.95, pk.z0 + 0.03], 0], [[pk.z1 - pk.z0 - 0.1, 1.15], [pk.x0 + 0.03, gy + 0.95, (pk.z0 + pk.z1) / 2], Math.PI / 2], [[pk.z1 - pk.z0 - 0.1, 1.15], [pk.x1 - 0.03, gy + 0.95, (pk.z0 + pk.z1) / 2], Math.PI / 2]]) {
    b.shape(new THREE.PlaneGeometry(g[0], g[1]), 'glass', { pos, rot: [0, rot, 0], uv: 'keep', proxy: false, shadow: false });
  }
  b.solid(pk.x0, gy, pk.z0, pk.x1, pk.roof, pk.z1);
  lettering(b, 'TÉLÉPHONE', { pos: [(pk.x0 + pk.x1) / 2, pk.roof - 0.06, pk.z0 - 0.045], normal: [0, 0, -1], height: 0.07, tint: [2.2, 2.1, 1.8], seed: 19 });
  // the bin's lid is at y 0.0: one climb (0.9) from the pavement, then 1.7 to the kiosk's roof
  b.cyl(-23.8, gy, 46.4, 0.27, 0.86, 'ironGreen', { seg: 14 });
  b.cyl(-23.8, gy + 0.86, 46.4, 0.29, 0.04, 'ironGreen', { seg: 14, collide: false });
  b.region = null;
  // where the hotel's events board and the old menu are posted beside the door
  if (print.loaded()) {
    print.poster(b, 'bill.1958', { pos: F.P(rd.x - 2.2, gy + 1.8, 0.01).toArray(), normal: [0, 0, -1], size: 0.55, peel: 0.3 });
    print.poster(b, 'menu.bar', { pos: F.P(rd.x + 2.15, gy + 1.7, 0.01).toArray(), normal: [0, 0, -1], size: 0.32 });
  }
}
