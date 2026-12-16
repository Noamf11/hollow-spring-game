// kursaal.dress.stage.js: the stage at 21:47. The orchestra sat in arcs round the conductor's
// podium for the second half; when the water came the players stood up and went, so the chairs
// are pushed back or turned, two are over, two stands fell; the parts are still on the stands and
// some slid to the floor. The score lies open on the conductor's desk at the bar where they
// stopped, the baton across it. The harp is under its cover (it was not played after the
// interval), the double bass lies on its side where its player put it down, the timpani stand
// at the back. In the pit below, under the water, the chairs and stands of the pit band.
// The wings: the props table, crates, a broom, a bucket under the leak, a bench; the call board
// with its notices; the stage manager's box with the radio, the cue sheet and cue book, the
// thermos and its cup, the lamp, the calendar at March 1979, the clock at 21:47, a coat on its
// hook; up on the fly gallery a thermos and a coil of rope.
import * as THREE from 'three';
import { STAGE, SM } from './kursaal.hall.stage.js';
import { H } from './kursaal.hall.plan.js';
import { musicStand, conductorDesk, timpani, doubleBass, coveredHarp, hangingCoat, cupSaucer, clockHands, baton, pencil, tin, ropeCoil, radio, flask, deskLamp, cueBook, binder, rng } from './kursaal.dress.kit.js';
import { fallen, faceMatrix } from './kursaal.dress.front.js';

const Y = H.stage.y;
// the conductor's podium (its middle): just behind the line of the fire curtain
export const PODIUM = { x: 0.8, z: -114.95, w: 1.0, h: 0.2 };

export function dressStage(d) {
  d.in('hall');
  const R = rng(1979);
  orchestra(d, R);
  pit(d, R);
  // the wings and the stage manager's box: one area (seen from the same places, and sharing
  // their materials keeps them to a few draw calls)
  d.in('backstage');
  wingWest(d, R);
  wingEast(d, R);
  smBox(d, R);
}

// ---------------------------------------------------------------- the orchestra
function orchestra(d, R) {
  const P = PODIUM, top = Y + P.h;
  // the podium and the conductor's desk on it, the score open, the baton
  d.put({ seatWood: new THREE.BoxGeometry(P.w, P.h, P.w).translate(0, P.h / 2, 0).toNonIndexed() }, [P.x, Y, P.z, 0]);
  d.solid(P.x - P.w / 2, Y, P.z - P.w / 2, P.x + P.w / 2, top, P.z + P.w / 2);
  d.note('podium', [P.x, Y, P.z], { id: 'podium', size: [P.w, P.h, P.w] });
  const cd = conductorDesk(), Md = new THREE.Matrix4().makeRotationY(0).setPosition(P.x, top, P.z - 0.3);
  d.put(cd.parts, Md);
  d.note('conductorDesk', [P.x, top, P.z - 0.3], { id: 'conductorDesk', on: 'prop', size: [0.66, 1.2, 0.5] });
  const c = cd.desk.centre.clone().applyMatrix4(Md);
  d.poster('score.spread', c.toArray(), cd.desk.n.toArray(), { up: cd.desk.up.toArray(), lift: 0.002, bulge: 0.4, seed: 47, id: 'conductorScore' });
  const lip = cd.desk.lip.clone().applyMatrix4(Md);
  d.put(baton(), [lip.x + 0.05, lip.y + 0.012, lip.z + 0.01, 0.05]);
  d.note('baton', lip.toArray(), { id: 'baton', on: 'prop', walls: false });

  // three arcs of chairs facing the podium, the stands in front of them
  const arcs = [{ r: 2.0, a: [-60, -30, 0, 30, 60], stand: 1.38 }, { r: 3.3, a: [-66, -44, -22, 0, 22, 44, 66], stand: 2.7 }, { r: 4.5, a: [-40, 40], stand: 3.9 }];
  const parts = ['music.violin1', 'music.violin1', 'music.page', 'music.cello', 'music.oboe', 'music.page'];
  let k = 0;
  arcs.forEach((arc, ai) => arc.a.forEach((deg, i) => {
    const a = (deg * Math.PI) / 180, sa = Math.sin(a), ca = Math.cos(a);
    const x = P.x + arc.r * sa, z = P.z - arc.r * ca;
    // pushed back as the player stood: a little further out, turned
    const push = 0.05 + R() * 0.3, turn = (R() - 0.5) * 0.9;
    const cx = x + sa * push, cz = z - ca * push;
    if (k === 6) fallen(d, 'painted_wooden_chair_02', cx + sa * 0.3, cz - ca * 0.3, -a + 0.3, 'back', { from: Y + 1, loose: true, id: 'chairOver' });
    else if (k === 13) fallen(d, 'painted_wooden_chair_02', cx, cz, -a + 1.2, 'side', { from: Y + 1, loose: true });
    else d.model('painted_wooden_chair_02', cx, null, cz, { rotY: -a + turn, from: Y + 1, loose: true, id: k === 0 ? 'leaderChair' : null });
    // the stand in front, its part on it (or fallen, the part beside it)
    const sr = arc.stand, sx = P.x + sr * Math.sin(a + 0.04), sz = P.z - sr * Math.cos(a + 0.04), sy = d.floor(sx, sz, Y + 1);
    const st = musicStand(), rot = Math.PI - a + (R() - 0.5) * 0.2, name = parts[k % parts.length];
    if (k === 3 || k === 10) {
      // knocked over toward the podium: lying on the boards, its desk face down
      const M = new THREE.Matrix4().makeRotationY(rot + 0.4).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.08)).premultiply(new THREE.Matrix4().makeTranslation(sx, sy + 0.012, sz));
      d.put(st.parts, M);
      d.note('stand', [sx, sy, sz], { on: 'floor', walls: false });
      d.paper(name, sx + 0.5 * Math.sin(a + 1), null, sz + 0.5 * Math.cos(a + 1), { yaw: R() * 6, curl: 'u', bend: 0.02, from: Y + 1, res: 4 });
    } else {
      const M = new THREE.Matrix4().makeRotationY(rot).setPosition(sx, sy, sz);
      d.put(st.parts, M);
      d.note('stand', [sx, sy, sz], { on: 'floor', size: [0.55, 1.3, 0.55] });
      const dc = st.desk.centre.clone().applyMatrix4(M), dn = st.desk.n.clone().transformDirection(M), du = st.desk.up.clone().transformDirection(M);
      d.poster(name, dc.toArray(), dn.toArray(), { up: du.toArray(), size: 0.3, lift: 0.002, bulge: 0.5, seed: k });
    }
    k++;
  }));

  // the instruments put down: the harp under its cover, the double bass on its side, the timpani
  const hy = d.floor(5.6, -116.4, Y + 1);
  d.put(coveredHarp(), [5.6, hy, -116.4, -0.5]);
  d.solid(5.25, hy, -116.8, 5.95, hy + 1.85, -116.0);
  d.note('harp', [5.6, hy, -116.4], { id: 'harp', size: [0.6, 1.9, 0.75], rotY: -0.5 });
  const by = d.floor(4.9, -119.3, Y + 1);
  d.put(doubleBass(), [4.9, by, -119.3, 0.5]);
  d.note('doubleBass', [4.9, by, -119.3], { id: 'doubleBass', size: [2.0, 0.75, 0.3], rotY: 0.5, walls: false });
  for (const [x, z, r, id] of [[-0.25, -120.1, 0.34, 'timpaniL'], [1.05, -120.35, 0.31, 'timpaniR']]) {
    const ty = d.floor(x, z, Y + 1);
    d.put(timpani(r), [x, ty, z, R() * 6]);
    d.note('timpani', [x, ty, z], { id, size: [2 * r, 0.75, 2 * r] });
    d.solid(x - r, ty, z - r, x + r, ty + 0.72, z + r);
  }
  // parts that slid off the stands and a page or two more, over the boards
  d.scatter(['music.page', 'music.violin1', 'music.cello', 'music.oboe', 'programme.cover'], { x0: -3.2, z0: -120.6, x1: 6.4, z1: -114.5 }, 14,
    { seed: 88, from: Y + 1, avoid: [[P.x - 0.6, P.z - 0.6, P.x + 0.6, P.z + 0.6], [-0.7, -120.6, 1.5, -119.7], [4.9, -117.0, 6.2, -115.8]] });
}

// ---------------------------------------------------------------- the pit, under the water
function pit(d, R) {
  const from = H.pit.floor + 1;
  const chairs = [[-3.0, -110.9, 2.7, 'up'], [-1.8, -112.1, 0.4, 'back'], [1.6, -111.9, 1.0, 'side']];
  for (const [x, z, yaw, how] of chairs) {
    if (how === 'up') d.model('painted_wooden_chair_02', x, null, z, { rotY: yaw, from, loose: true });
    else fallen(d, 'painted_wooden_chair_02', x, z, yaw, how, { from, loose: true });
  }
  const st = musicStand();
  for (const [x, z, rot, over] of [[-2.5, -111.75, 0.3, false], [-0.6, -111.4, 2.0, true], [1.2, -110.2, 3.1, false]]) {
    const y = d.floor(x, z, from);
    const M = over ? new THREE.Matrix4().makeRotationY(rot).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.08)).premultiply(new THREE.Matrix4().makeTranslation(x, y + 0.012, z)) : new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z);
    d.put(st.parts, M);
    d.note('stand', [x, y, z], { on: 'floor', walls: false });
  }
  const ty = d.floor(-3.6, -112.25, from);
  d.put(timpani(0.31), [-3.6, ty, -112.25, 1.1]);
  d.note('timpani', [-3.6, ty, -112.25], { id: 'pitTimpani', size: [0.62, 0.75, 0.62] });
  d.scatter(['music.page', 'music.violin1', 'music.oboe', 'programme.inner'], { x0: -4.0, z0: -112.8, x1: 3.2, z1: -109.3 }, 9, { seed: 99, from, wet: 1, avoid: [[-4.0, -112.7, -3.2, -111.8]] });
}

// ---------------------------------------------------------------- the wings
// Stage right (west), between the stage manager's box, the fly ladder and the flats: the props
// table, crates, the broom against the box, a bucket under the leak; the call board; up on the
// fly gallery, a thermos and a coil of rope by the pin rail.
function wingWest(d, R) {
  const from = Y + 1;
  const tx = -12.0, tz = -121.9;
  d.model('woodentable_01', tx, null, tz, { rotY: Math.PI / 2, from, solid: true, id: 'propsTable' });
  const ty = d.floor(tx, tz, from) + 0.55;
  d.put(cupSaucer(), [tx + 0.1, ty, tz - 0.55, 0.4]); d.note('cup', [tx + 0.1, ty, tz - 0.55], { on: 'prop' });
  d.put(tin(), [tx - 0.08, ty, tz + 0.5, 0.2]); d.note('tin', [tx - 0.08, ty, tz + 0.5], { on: 'prop' });
  d.put(pencil(), [tx + 0.15, ty, tz + 0.1, 1.2]);
  d.paper('news.back', tx - 0.05, ty, tz - 0.1, { yaw: 1.7, curl: 'tent', bend: 0.025, size: [0.36, 0.5], on: 'prop', res: 4 });
  for (let i = 0; i < 3; i++) d.paper('programme.cover', tx + 0.12, ty + i * 0.0015, tz + 0.45 + i * 0.01, { yaw: 1.5 + i * 0.05, curl: 'flat', bend: 0, back: false, on: 'prop', res: 1 });
  // crates against the masking, one on top of the other, their labels toward the stage
  const c2 = Math.PI / 2 + 0.1, c1 = Math.PI / 2 + 0.15, fy = d.floor(-10.2, -126.3, from), cy = fy + 0.464;
  d.model('wooden_crate_02', -10.2, fy, -126.3, { rotY: c2, solid: true, id: 'crateOrgan' });
  d.model('wooden_crate_01', -10.25, cy, -126.25, { rotY: c1, on: 'prop', solid: true });
  // (each label on the end that faces +x: the model's +z face, half its depth out)
  d.poster('crate.organ', [-10.2 + Math.sin(c2) * 0.585, fy + 0.23, -126.3 + Math.cos(c2) * 0.585], [Math.sin(c2), 0, Math.cos(c2)], { rot: 0.05 });
  d.poster('crate.fragile', [-10.25 + Math.sin(c1) * 0.206, cy + 0.175, -126.25 + Math.cos(c1) * 0.206], [Math.sin(c1), 0, Math.cos(c1)], {});
  // the broom leaning on the stage manager's box, a bucket under the drip from the fly tower
  d.model('wooden_broom', -12.75, null, SM.z0 - 0.3, { rot: [0.2, 0, 0], from, on: 'wall' });
  d.model('wooden_bucket_01', -10.0, null, -122.4, { rotY: 1, from, loose: true, id: 'leakBucket' });
  // the call board: what the company needed to know that week
  const bx = STAGE.x0 + 0.044, n = [1, 0, 0];
  const pins = [['notice.rehearsals', -118.56, 1.95, 0.03], ['notice.coach', -118.58, 1.6, -0.04], ['notice.rota', -118.04, 2.05, 0.02], ['notice.sourdine', -117.6, 2.1, -0.06, 'noticeSourdine'],
    ['notice.fire', -117.66, 1.66, 0.01], ['photo.snapshot1977', -118.1, 1.65, 0.08]];
  for (const [name, z, y, rot, id] of pins) d.poster(name, [bx, y, z], n, { rot, peel: name === 'notice.coach' ? 0.3 : 0, corner: 1, seed: 7, id: id || null });
  d.note('callBoard', [bx, 1.8, -118.1], { id: 'callBoard', on: 'wall', walls: false });
  // the fly gallery (first, west): a thermos and a coil of rope, out of the ladder's way
  const gy = d.floor(-13.5, -123.4, 9);
  d.model('plastic_thermos', -13.55, gy, -123.4, { rotY: 0.4, id: 'flyThermos', loose: true });
  d.put(ropeCoil(), [-13.35, d.floor(-13.35, -124.4, 9), -124.4, 0]);
  d.note('rope', [-13.35, gy, -124.4], { on: 'floor', size: [0.36, 0.1, 0.36] });
}

// Stage left (east): the bench the players sat on before going on, a ladder, crates.
function wingEast(d, R) {
  const from = Y + 1;
  d.model('painted_wooden_sofa', 13.55, null, -118.6, { rotY: -Math.PI / 2, from, solid: true, id: 'wingBench' });
  const sy = d.floor(13.55, -118.6, from);
  d.paper('programme.cover', 13.4, sy + 0.45, -119.2, { yaw: 0.3, curl: 'u', bend: 0.01, on: 'prop', res: 3 });
  d.put(cupSaucer(false), [12.95, sy, -117.7, 0.3]); d.note('cup', [12.95, sy, -117.7], { on: 'floor' });
  d.model('wooden_ladder_02', 11.6, null, -124.4, { rotY: 0.3, from, solid: true, id: 'wingLadder' });
  d.model('wooden_crate_01', 13.3, null, -116.5, { rotY: Math.PI / 2 + 0.05, from, solid: true });
  d.model('wooden_crate_01', 13.28, d.floor(13.3, -116.5, from) + 0.35, -116.52, { rotY: Math.PI / 2 - 0.08, on: 'prop', solid: true });
  d.scatter(['programme.cover', 'music.page'], { x0: 9.4, z0: -121, x1: 12.6, z1: -115.2 }, 4, { seed: 71, from, avoid: [[10.1, -122.8, 11.1, -120.4]] });
}

// ---------------------------------------------------------------- the stage manager's box
function smBox(d, R) {
  const { x0, x1, z0, z1 } = SM, t = 0.1;
  const deskY = Y + 0.86, dx = x1 - t - 0.3;       // the prompt desk's top (kursaal.hall.stage.js)
  // the clock over the desk, stopped at 21:47
  const cz = z1 - 0.03 - 0.02 - 0.003;
  d.put(clockHands(0.15), faceMatrix(new THREE.Vector3(x0 + 1.4, Y + 2.15, cz), new THREE.Vector3(0, 0, -1)));
  d.note('clockHands', [x0 + 1.4, Y + 2.15, cz], { id: 'smClock', on: 'wall', walls: false });
  // on the desk: the cue sheet with a pencil, the cue book, the radio, the thermos and its cup, the lamp
  d.paper('cuesheet', dx - 0.03, deskY, -115.02, { yaw: -Math.PI / 2 + 0.06, curl: 'flat', bend: 0.002, on: 'surface', id: 'cueSheet', res: 2 });
  d.put(pencil(), [dx + 0.02, deskY + 0.002, -114.86, 0.5]);
  // (made here rather than loaded: the box is small and seen with the whole stage through its
  // window, and these share the few materials of its other things, so they cost no draw calls)
  const on = (parts, x, z, rotY, id, kind, size) => { d.put(parts, [x, deskY, z, rotY]); d.note(kind, [x, deskY, z], { id, on: 'surface', size }); };
  on(cueBook(), dx - 0.02, -115.45, -Math.PI / 2, 'cueBook', 'cueBook', [0.5, 0.03, 0.31]);
  on(radio(), dx + 0.12, -115.74, -Math.PI / 2 + 0.35, 'radio', 'radio', [0.27, 0.16, 0.075]);
  on(flask(), dx + 0.16, -114.32, 0.6, 'smThermos', 'thermos', [0.09, 0.32, 0.09]);
  on(cupSaucer(false), dx - 0.08, -114.42, 2.5, 'smCup', 'cup', [0.09, 0.07, 0.09]);
  on(deskLamp(), dx + 0.22, -114.78, -Math.PI / 2, 'deskLamp', 'lamp', [0.15, 0.6, 0.35]);
  // the calendar on the wall, still at March 1979; a coat on the rail by the door
  d.poster('calendar.1979-03', [x0 + t + 0.002, Y + 1.15, -115.66], [1, 0, 0], { rot: 0.02, id: 'smCalendar' });
  d.put(hangingCoat(0.95, 3), [x0 + t + 0.07, Y + 1.77, z1 - 0.35, Math.PI / 2]);
  d.note('coat', [x0 + t + 0.07, Y + 1.77, z1 - 0.35], { id: 'smCoat', on: 'hook', size: [0.5, 0.95, 0.25], walls: false });
  // on the shelf: older prompt books, a tin of spare bulbs and fuse wire
  const shelfY = Y + 1.74;
  d.put(binder(0.05), [x0 + t + 0.42, shelfY, z0 + t + 0.155, 0.05]); d.put(binder(0.04), [x0 + t + 0.43, shelfY + 0.05, z0 + t + 0.15, -0.08]);
  d.note('binders', [x0 + t + 0.42, shelfY, z0 + t + 0.155], { on: 'surface', size: [0.29, 0.09, 0.31] });
  d.put(tin(0.18, 0.09, 0.12), [x0 + t + 0.92, shelfY, z0 + t + 0.14, 0.1]);
  d.note('tin', [x0 + t + 0.92, shelfY, z0 + t + 0.14], { id: 'smTin', on: 'surface' });
  // a page of the cue sheet's carbon copy, dropped by the stool
  d.paper('cuesheet', x1 - 1.35, null, -115.35, { yaw: 2.2, curl: 'corner', bend: 0.012, from: Y + 0.5, res: 3 });
  void R; void z0;
}
