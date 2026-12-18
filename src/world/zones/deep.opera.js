// deep.opera.js: the way into the Deep and its first district.
//   deep.shaft  the understage under the Kursaal's orchestra pit: level after level of timber
//               floors with their trap openings lined up, a well of rock round them
//   deep.opera  the opera palace of 1912: the Arrival (stalls sunk crooked into the silt), the Opera
//               Street (the palace front on the west, its boxes stacked like flats on the east, an
//               audience in the street, the great chandelier fallen across it, painted flats) and
//               its stage, where the soprano still holds her last note
// Where everything is: deep.layout.js. The kit (cells, people, seats, stages): deep.sets.js.
import * as THREE from 'three';
import { rng } from '../../util.js';
import { DEEP, operaFloorAt } from './deep.layout.js';
import { Cells, audience, stage, facade, streetLamp, litter, figureGeo, figuresFirst } from './deep.sets.js';
import { dressOpera, dressed } from './deep.dress.js';

// ---------------------------------------------------------------- the shaft
export function* buildShaft(mats) {
  const S = DEEP.shaft, U = S.understage, C = new Cells(S.zone, mats, S.area), R = rng(14);
  const bx = S.breach.x, bz = S.breach.z, top = S.throat.y0;
  // the well: rough rock round the understage, from the foundations down to the mouth
  for (const [x0, x1, z0, z1] of [[-9.8, -9, -120.8, -101.2], [9, 9.8, -120.8, -101.2], [-9, 9, -120.8, -120], [-9, 9, -102, -101.2]]) C.box(x0, S.mouth.y, z0, x1, top, z1, 'silt', { bevel: 0 });
  // its roof: the Kursaal's foundations, with the throat through them
  const r = S.throat.r + 0.2;
  C.box(-9, top, -120, bx - r, top + 1.2, -102, 'concrete'); C.box(bx + r, top, -120, 9, top + 1.2, -102, 'concrete');
  C.box(bx - r, top, -120, bx + r, top + 1.2, bz - r, 'concrete'); C.box(bx - r, top, bz + r, bx + r, top + 1.2, -102, 'concrete');
  // the throat: broken rock and the ends of old piles, a ring up to the breach
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, x = bx + Math.cos(a) * (r + 0.35), z = bz + Math.sin(a) * (r + 0.35);
    C.obox(x, (top + S.throat.y1) / 2, z, 0.9 + R() * 0.4, S.throat.y1 - top, 1.7, -a, 'silt', { bevel: 0.05 });
  }
  yield;
  // the understage levels: boards on joists, a trap opening in each, posts between them
  const tw = U.trap.w / 2, td = U.trap.d / 2;
  U.levels.forEach((y, li) => {
    const y0 = y - U.t;
    C.box(U.x0, y0, U.z0, bx - tw, y, U.z1, 'wood'); C.box(bx + tw, y0, U.z0, U.x1, y, U.z1, 'wood');
    C.box(bx - tw, y0, U.z0, bx + tw, y, bz - td, 'wood'); C.box(bx - tw, y0, bz + td, bx + tw, y, U.z1, 'wood');
    for (let z = U.z0 + 0.6; z < U.z1; z += 1.4) if (Math.abs(z - bz) > td + 0.1) C.box(U.x0, y0 - 0.28, z - 0.09, U.x1, y0, z + 0.09, 'wood', { collide: false });
    for (const [x, z] of [[U.x0 + 0.3, U.z0 + 0.3], [U.x1 - 0.3, U.z0 + 0.3], [U.x0 + 0.3, U.z1 - 0.3], [U.x1 - 0.3, U.z1 - 0.3], [bx - tw - 0.3, bz - td - 0.3], [bx + tw + 0.3, bz + td + 0.3]]) C.box(x - 0.16, y, z - 0.16, x + 0.16, (U.levels[li - 1] ?? top) - U.t, z + 0.16, 'wood');
    // a trap machine on each level: a winding drum on its frame, its ropes down through the trap
    const dz = bz - td - 1.2;
    C.at(bx, dz).shape(new THREE.CylinderGeometry(0.35, 0.35, 2.4, 12).rotateZ(Math.PI / 2), 'wood', { pos: [bx + 2.6, y + 0.9, dz] });
    for (const s of [-1, 1]) C.box(bx + 2.6 + s * 1.3 - 0.08, y, dz - 0.4, bx + 2.6 + s * 1.3 + 0.08, y + 1.3, dz + 0.4, 'wood');
    for (const s of [-0.6, 0.6]) C.cyl(bx + 2.6 + s, y - 5 + 0.9, dz + 0.3, 0.02, 5, 'fabric', { seg: 4, collide: false });
    // boards broken off at the trap's edge, hanging down
    for (let k = 0; k < 3; k++) C.obox(bx - tw + 0.4 + R() * 3.4, y - 0.8, bz + td - 0.1, 0.22, 1.6, 0.04, R() * 0.3, 'wood', { collide: false });
  });
  yield;
  // sandbags still hanging on their lines, and a dead lamp; one work light still burns, dimly
  for (let i = 0; i < 5; i++) {
    const x = U.x0 + 1 + R() * 12, z = U.z0 + 1 + R() * 3, y = U.levels[Math.floor(R() * 3)] - U.t;
    C.cyl(x, y - 2.2, z, 0.01, 2.2, 'fabric', { seg: 3, collide: false });
    C.sphere(x, y - 2.45, z, 0.25, 'fabric', { seg: 8 });
  }
  const work = C.lamp(-5.2, U.levels[1] - U.t, -116.8, { drop: 0.6, r: 0.12, power: 7, range: 9, color: 0xffd09a, group: 'work' });
  work.tired = true;
  C.marks.trap = { pos: [0.6, -13.2, -109.6], look: [0, -31, -111.4] };
  C.marks.understage = { pos: [-5.4, U.levels[2] + 1.62, -116.4], look: [2.5, U.levels[2] + 0.4, -106.5] };
  return yield* C.finish();
}

// ---------------------------------------------------------------- the opera palace
export function* buildOpera(mats) {
  const D = DEEP.districts.opera, C = new Cells(D.zone, mats, D.area), R = rng(1912);
  const A = D.arrival, St = D.street, Sg = D.stage, B = D.boxesEast, top = St.wallTop;
  const fl = (z) => operaFloorAt(z);
  yield* figuresFirst(['seatedSuit', 'seatedGown', 'seatedBlue', 'seatedBowed', 'seatedTurned', 'standingBack', 'soprano', 'chorus', 'conductor', 'cellist', 'violinist']);

  // ---- the ground: the Arrival's silt, the street sloping north, the rock overhead
  C.silt(A.x0, A.x1, A.z0, A.z1, A.floor, { t: 2 });
  for (let z = St.z0; z < St.z1; z += 4) C.box(St.x0, fl(z + 2) - 2, z, B.x + B.depth, fl(z + 2), Math.min(z + 4, St.z1), 'silt', { bevel: 0 });
  // the Arrival's low ceiling, the underside of the understage's rock (the shaft's own zone fills its middle)
  const sa = DEEP.shaft.area;
  C.box(A.x0, -30.6, A.z0, A.x1, -29, sa.z0, 'silt', { bevel: 0 }); C.box(A.x0, -30.6, sa.z1, A.x1, -29, A.z1, 'silt', { bevel: 0 });
  C.box(A.x0, -30.6, sa.z0, sa.x0, -29, sa.z1, 'silt', { bevel: 0 }); C.box(sa.x1, -30.6, sa.z0, A.x1, -29, sa.z1, 'silt', { bevel: 0 });
  for (const s of [-1, 1]) C.box(s > 0 ? A.x1 : A.x0 - 1, A.floor - 2, A.z0, s > 0 ? A.x1 + 1 : A.x0, -29, A.z1, 'silt', { bevel: 0 });
  // the south wall, with a gap: the steps up to the marionette quarter
  C.box(A.x0, A.floor - 2, A.z1, -3.5, -29, A.z1 + 1, 'silt', { bevel: 0 }); C.box(3.5, A.floor - 2, A.z1, A.x1, -29, A.z1 + 1, 'silt', { bevel: 0 });
  C.box(-3.5, -33.2, A.z1, 3.5, -29, A.z1 + 1, 'silt', { bevel: 0 });
  // the north side beyond the street's width
  C.box(-14, A.floor - 2, -122.6, -9, top + 2, -121.8, 'silt', { bevel: 0 }); C.box(B.x + B.depth, A.floor - 2, -122.6, 14, top + 2, -121.8, 'silt', { bevel: 0 });
  C.box(-9, -30.6, -122.6, 9, top + 2, -121.8, 'silt', { bevel: 0 });
  for (let z = St.z0; z < St.z1; z += 16) C.box(-9.6, top, z, B.x + B.depth, top + 1.5, Math.min(z + 16, St.z1), 'silt', { bevel: 0 });
  yield;

  // ---- the palace front (west): giant columns, storeys of dark windows, a grand door to the foyer
  // (in three stretches, a yield between them: its lit windows make it a long piece of work)
  for (const [s0, s1, seed] of [[St.z0, St.z0 + 28.8, 12], [St.z0 + 28.8, St.z0 + 57.6, 13], [St.z0 + 57.6, St.z1, 14]]) {
    facade(C, { axis: 'z', at: St.x0, s0, s1, y0: St.floorN, y1: top, face: 1, storey: 4.6, bay: 3.6, glowP: 0.22, seed, tint: [0.62, 0.55, 0.48] });
    yield;
  }
  for (let z = St.z0 + 3.6; z < St.z1 - 2; z += 7.2) {
    const y = fl(z);
    C.box(St.x0, y, z - 0.9, St.x0 + 1.8, y + 1.2, z + 0.9, 'marble');                       // pedestal
    C.cyl(St.x0 + 0.9, y + 1.2, z, 0.62, 13.5, 'marble', { seg: 14, rTop: 0.54 });
    C.box(St.x0, y + 14.7, z - 0.9, St.x0 + 1.9, y + 15.4, z + 0.9, 'gilt', { collide: false });   // capital
  }
  for (let z = St.z0; z < St.z1; z += 16) C.box(St.x0, -23.4, z, St.x0 + 2.1, -22, Math.min(z + 16, St.z1), 'stone');   // entablature
  // the grand door (the foyer behind it: the dome's air, DIVE), shut, gilt
  C.box(St.x0 + 0.02, fl(-146), -148.4, St.x0 + 0.2, fl(-146) + 6.4, -143.6, 'black', { bevel: 0 });
  C.box(St.x0 + 0.2, fl(-146), -148.8, St.x0 + 0.5, fl(-146) + 6.9, -148.4, 'gilt'); C.box(St.x0 + 0.2, fl(-146), -143.6, St.x0 + 0.5, fl(-146) + 6.9, -143.2, 'gilt');
  C.box(St.x0 + 0.2, fl(-146) + 6.4, -148.8, St.x0 + 0.5, fl(-146) + 6.9, -143.2, 'gilt');
  C.box(St.x0, fl(-146) - 0.1, -149.2, St.x0 + 1.4, fl(-146) + 0.06, -142.8, 'marble');          // its threshold
  // playbills pasted on the front: the same night, over and over
  for (let z = -200; z < -126; z += 9.4) if (Math.abs(z + 146) > 4) C.box(St.x0 + 0.01, fl(z) + 1.4, z - 0.6, St.x0 + 0.05, fl(z) + 3.1, z + 0.6, 'canvas', { tint: [0.6, 0.52, 0.38], bevel: 0, collide: false });
  yield;

  // ---- the boxes (east): eight tiers of loges, bay after bay, stacked like flats
  // One loge is the same few shapes every time: drawn as copies (instances), a few per cell.
  const bw = B.bayW, bd = B.depth, th = B.tierH;
  const logeShell = new THREE.BoxGeometry(bd, 0.22, bw).translate(bd / 2, -0.11, bw / 2);                        // its floor
  const logeSide = new THREE.BoxGeometry(bd, th - 0.22, 0.12).translate(bd / 2, (th - 0.22) / 2, 0.06);          // the wall to the next loge
  const logeFront = new THREE.BoxGeometry(0.14, 0.95, bw).translate(0.07, 0.475, bw / 2);                        // the velvet-faced parapet
  const logeBack = new THREE.BoxGeometry(0.12, th - 0.22, bw).translate(bd - 0.06, (th - 0.22) / 2, bw / 2);     // its back, plush
  const logeRail = new THREE.BoxGeometry(0.24, 0.08, bw).translate(0.07, 0.99, bw / 2);                         // the gilt rail
  const gap = (z0, z1, t) => t < 2 && z1 > -143.5 && z0 < -136.5;   // the way through to the cabaret lane
  let nb = 0;
  for (let t = 0; t < B.tiers; t++) {
    const y = B.y0 + t * th;
    for (let z = St.z0; z < St.z1 - bw * 0.5; z += bw) {
      if (gap(z, z + bw, t)) continue;
      const put = (g, m, o) => C.put(g, m, B.x, y, z, o);
      put(logeShell, 'plaster', { collide: true }); put(logeSide, 'plaster', { collide: true });
      put(logeFront, 'velvet', { collide: true }); put(logeBack, 'velvet', { collide: true }); put(logeRail, 'gilt');
      nb++;
      // someone in about one loge in three, leaning toward the stage
      if (R() < 0.34) {
        const n = 1 + Math.floor(R() * 2);
        for (let k = 0; k < n; k++) {
          const fx = B.x + 0.75, fz = z + 0.7 + k * 1.1, yaw = Math.atan2(fx - 0, fz - (-212));
          C.put(figureGeo(['seatedSuit', 'seatedGown', 'seatedBlue', 'seatedBowed'][Math.floor(R() * 4)]), 'figure', fx, y, fz, { yaw });
        }
      } else if (R() < 0.14) {
        // or one standing at the parapet, turned from the stage to look down into the street
        C.put(figureGeo('standingBack'), 'figure', B.x + 0.5, y, z + bw * (0.3 + R() * 0.4), { yaw: Math.PI / 2 + (R() - 0.5) * 0.4 });
      }
      // the loge's little lamp, hung from its ceiling near the front and still lit in some: from the
      // street the tiers are a wall of dark boxes pricked with warm points, which is how you read
      // how high it goes. (Near the front, because from below the parapets hide the back walls.)
      if (R() < 0.4) {
        const lz = z + bw * (0.35 + R() * 0.3);
        C.cyl(B.x + 0.6, y + th - 0.48, lz, 0.008, 0.26, 'iron', { seg: 3, collide: false });
        C.sphere(B.x + 0.6, y + th - 0.55, lz, 0.08, 'bulb', { seg: 6 });
      }
    }
    if (t % 2 === 0) yield;
  }
  // the gap's own walls: the loges' cut ends, and a beam over the way through
  C.box(B.x, B.y0 + 2 * th - 0.4, -143.5, B.x + bd, B.y0 + 2 * th, -136.4, 'wood');
  // lamps on the loge fronts: a few sconces still burning, far apart
  for (const z of [-196, -170, -150, -128]) C.sconce(B.x - 0.02, B.y0 + 2 * th + 1.6, z, -1, 0, { power: 9, range: 10, color: 0xffb877 });
  yield;

  // ---- the Arrival: the stalls, sunk crooked into the silt, still full, facing the far stage
  const station = DEEP.airStations.find((s) => s.id === 'deep.station.arrival');
  audience(C, { x0: -12.5, x1: 12.5, z0: -119.5, rows: 8, y: A.floor, pitch: 1.0, gap: 0.56, aisle: [0, 4.2], seed: 3, empty: 0.3, sink: 0.42,
    skip: (x, z) => Math.hypot(x - station.x, z - station.z) < 1.6 });
  for (const [x, z] of [[-10, -104], [10, -104], [-10, -120.5]]) streetLamp(C, x, A.floor - 0.3, z, { power: 10, range: 10 });
  yield;

  // ---- the street's audience: rows down the canyon, facing the stage 60 m away
  audience(C, { x0: -7.6, x1: 7.6, z0: -172, rows: 9, y: 0, floorAt: (z) => fl(z), pitch: 0.95, aisle: [0, 1.4], seed: 5, empty: 0.14, sink: 0.12 });
  // one of them is not in her seat: standing in the aisle, her back to the street you come down
  C.put(figureGeo('standingBack'), 'figure', 0.08, fl(-168.4), -168.4, { yaw: 0.06 });
  yield;
  // the front stalls, nearest the pit: no one missing here
  audience(C, { x0: -7.6, x1: 7.6, z0: -198.2, rows: 4, y: 0, floorAt: (z) => fl(z), pitch: 0.95, aisle: [0, 1.4], seed: 6, empty: 0.02 });
  for (const z of [-182, -160, -134]) streetLamp(C, -7.2, fl(z), z, { power: 12, range: 11 });
  yield;

  // ---- the great chandelier, fallen across the street onto the back rows
  {
    const ch = D.chandelier, parts = [];
    const add = (g, m) => parts.push([g, m]);
    for (let i = 0; i < 5; i++) {
      const rr = ch.r * (1 - i * 0.17), hh = ch.h * (0.15 + i * 0.17);
      add(new THREE.TorusGeometry(rr, 0.1, 6, 36).rotateX(Math.PI / 2).translate(0, hh, 0), 'gilt');
      // crystal drops round each ring
      for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; add(new THREE.OctahedronGeometry(0.14, 0).scale(1, 2.2, 1).translate(Math.cos(a) * rr, hh - 0.35, Math.sin(a) * rr), 'glass'); }
    }
    add(new THREE.CylinderGeometry(0.22, 0.32, ch.h, 10).translate(0, ch.h / 2, 0), 'gilt');
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; add(new THREE.CylinderGeometry(0.05, 0.05, ch.r, 5).rotateZ(Math.PI / 2).translate(ch.r / 2, 0, 0).rotateY(a).translate(0, ch.h * 0.3, 0), 'brass'); }
    // lying on its side, crown toward the palace, its rim crushing the last rows
    const M = new THREE.Matrix4().makeRotationZ(Math.PI / 2 - 0.12).premultiply(new THREE.Matrix4().makeRotationY(ch.yaw)).premultiply(new THREE.Matrix4().makeTranslation(ch.x, ch.y + ch.r * 0.82, ch.z));
    for (const [g, m] of parts) { g.applyMatrix4(M); C.at(ch.x, ch.z).add(g, m, { collide: false }); }
    C.at(ch.x, ch.z).solid(ch.x - 3.4, ch.y, ch.z - 3.4, ch.x + 3.4, ch.y + 2.4, ch.z + 3.4);
    // three of its bulbs still glow; one real lamp, faint, inside the cage
    for (let k = 0; k < 3; k++) C.sphere(ch.x - 1 + k, ch.y + 1 + k * 0.6, ch.z + 1 - k, 0.07, 'bulb', { seg: 6 });
    const l = C.lamp(ch.x, ch.y + 2.6, ch.z, { drop: 0.2, r: 0.1, power: 6, range: 8, color: 0xffd6a0, group: 'chandelier' });
    l.tired = true;
  }
  yield;

  // ---- the painted flats: walls of canvas set across the street at odd angles, braced from behind
  const tints = [[0.28, 0.36, 0.42], [0.22, 0.3, 0.18], [0.45, 0.3, 0.32], [0.4, 0.36, 0.24]];
  for (let i = 0; i < 7; i++) {
    const z = D.flats.z0 + 1 + (i * (D.flats.z1 - D.flats.z0 - 2)) / 6, side = i % 2 ? 1 : -1, x = side * (3.4 + R() * 2.6), w = 3 + R() * 2.4, yaw = side * (0.25 + R() * 0.4);
    C.obox(x, fl(z) + 3.6, z, w, 7.2, 0.08, yaw, 'canvas', { bevel: 0, tint: tints[i % 4] });
    C.at(x, z).box(x - w * 0.45, fl(z) + 6.9, z - 0.03, x + w * 0.45, fl(z) + 7.2, z + 0.03, 'wood', { collide: false });
    C.obox(x + Math.cos(yaw) * 0, fl(z) + 2.6, z + 0.9, 0.1, 5.4, 0.1, yaw, 'wood', { collide: false });
  }
  // the prompter's box at the front of the stage: a hood over a hole in the boards, facing the stage
  // (a quarter sphere over the +z half: open toward the stage, its back to the stalls)
  C.box(-0.9, Sg.floor - 0.02, -204.6, 0.9, Sg.floor + 0.02, -203.8, 'black', { collide: false, bevel: 0 });
  C.at(0, -204.2).shape(new THREE.SphereGeometry(0.85, 14, 6, 0, Math.PI, 0, Math.PI / 2), 'brass', { pos: [0, Sg.floor, -204.3] });
  // trapdoors along the flats: dark squares in the floor
  for (const [x, z] of [[-4, -188], [4.5, -180], [-1, -178]]) C.box(x - 0.9, fl(z) - 0.02, z - 0.9, x + 0.9, fl(z) + 0.012, z + 0.9, 'black', { collide: false, bevel: 0 });
  litter(C, R, -8, 8, -200, -124, -39, 28);
  litter(C, R, -13, 13, -121, -101, A.floor, 10);
  yield;

  // ---- the orchestra pit, its players still at their stands
  const pz0 = Sg.z1, pz1 = Sg.z1 + 4.6, py = St.floorN - 1.5;
  C.box(-8, py - 0.5, pz0, 8, py, pz1, 'wood');
  C.box(-8.2, py, pz1, 8.2, St.floorN + 0.9, pz1 + 0.25, 'velvet');                             // the pit rail
  for (let i = 0; i < 12; i++) {
    const x = -7 + (i % 6) * 2.6 + (i > 5 ? 1.3 : 0), z = pz0 + 1.3 + (i > 5 ? 1.8 : 0);
    C.put(figureGeo(i % 3 === 0 ? 'cellist' : 'violinist'), 'figure', x, py, z, { yaw: Math.atan2(x, z - (Sg.z1 - 4)) * 0.3 });
    C.cyl(x + 0.3, py, z - 0.7, 0.02, 1.1, 'iron', { seg: 4, collide: false });                // a music stand
    C.obox(x + 0.3, py + 1.15, z - 0.72, 0.5, 0.36, 0.02, 0, 'canvas', { collide: false, bevel: 0 });
  }
  // the conductor on his box under the stage's lip, facing his players, the baton still up
  C.box(-0.5, py, pz0 + 0.2, 0.5, py + 0.25, pz0 + 1.0, 'wood');
  C.put(figureGeo('conductor'), 'figure', 0, py + 0.25, pz0 + 0.6, { yaw: Math.PI });
  yield;

  // ---- the stage: the soprano mid-aria, the chorus behind her, footlights still burning
  stage(C, { x: 0, z: Sg.z1, floor: Sg.floor, w: Sg.portal.w, d: Sg.z1 - Sg.z0, h: Sg.portal.h, dir: 1, lamps: 3, power: 30, lampColor: 0xffc890,
    performers: [{ kind: 'soprano', x: 0, d: 4.6 }, ...[-6, -4.3, -2.6, 2.6, 4.3, 6].map((x, i) => ({ kind: 'chorus', x, d: 9 + (i % 2) * 0.8, yaw: -x * 0.04 }))] });
  // the back of the stage is open: the city goes on north through it
  const ex = D.exitNorth;
  C.box(Sg.x0, Sg.floor, Sg.z0 - 0.5, ex.x - ex.w / 2, Sg.floor + Sg.portal.h + 9, Sg.z0, 'plaster');
  C.box(ex.x + ex.w / 2, Sg.floor, Sg.z0 - 0.5, Sg.x1, Sg.floor + Sg.portal.h + 9, Sg.z0, 'plaster');
  C.box(ex.x - ex.w / 2, Sg.floor + 11, Sg.z0 - 0.5, ex.x + ex.w / 2, Sg.floor + Sg.portal.h + 9, Sg.z0, 'plaster');
  C.box(Sg.x0, Sg.floor + Sg.portal.h + 9, Sg.z0, Sg.x1, Sg.floor + Sg.portal.h + 10, Sg.z1, 'silt', { bevel: 0 });   // the fly tower's roof
  // flown backdrops, high in the fly tower, on their lines
  for (const [z, tint] of [[-209.5, [0.3, 0.34, 0.44]], [-215, [0.38, 0.28, 0.22]], [-221, [0.22, 0.3, 0.26]]]) {
    C.box(-8.5, -24.5, z - 0.04, 8.5, -16.5, z + 0.04, 'canvas', { tint, bevel: 0, collide: false });
    C.box(-8.7, -16.6, z - 0.08, 8.7, -16.4, z + 0.08, 'wood', { collide: false });
    for (const x of [-6, 0, 6]) C.cyl(x, -16.4, z, 0.012, 2.4, 'fabric', { seg: 3, collide: false });
  }
  yield;

  yield* dressOpera(C); dressed(C);
  C.spawns.arrival = { pos: [0, A.floor + 0.05, -111], yaw: 0 };
  // (also where Choose a place puts you: looking up the Opera Street, its name, the lit loges)
  C.marks.arrival = { pos: [2.2, A.floor + 1.62, -109], look: [-1, A.floor + 3.4, -150] };
  C.marks.landing = { pos: [3.5, A.floor + 1.7, -104], look: [-1, A.floor + 0.8, -118] };
  C.marks.street = { pos: [2.5, fl(-126) + 3.2, -126], look: [0, fl(-170) + 2.5, -170] };
  C.marks.boxes = { pos: [-5.5, fl(-150) + 4, -150], look: [9.5, -30, -138] };
  C.marks.chandelier = { pos: [-4.5, fl(-150) + 2.2, -150], look: [D.chandelier.x, D.chandelier.y + 2, D.chandelier.z] };
  C.marks.stalls = { pos: [1.6, fl(-170) + 2.2, -170.5], look: [0, fl(-200) + 1.6, -200] };
  C.marks.aisle = { pos: [0.7, fl(-161.5) + 1.7, -161.5], look: [0, fl(-168.4) + 1.15, -168.4] };   // down the aisle, behind the one standing in it
  C.marks.rows = { pos: [3.4, fl(-174.6) + 1.75, -174.6], look: [-1, fl(-167) + 0.7, -167] };   // the street's audience, from the front
  C.marks.stage = { pos: [1.2, fl(-198) + 2.2, -197], look: [0, Sg.floor + 2.4, -212] };
  C.marks.soprano = { pos: [1.3, Sg.floor + 1.75, -205.2], look: [0, Sg.floor + 1.5, -209.5] };
  C.marks.faces = { pos: [1.9, fl(-198.9) + 1.25, -198.95], look: [4.2, fl(-197) + 1.0, -196.2] };   // the front row, face to face
  C.marks.conductor = { pos: [2.4, St.floorN + 0.9, -199.3], look: [0, py + 1.5, pz0 + 0.6] };
  C.marks.pit = { pos: [-6.5, St.floorN + 1.8, -198.6], look: [2, St.floorN - 1.2, -202.6] };
  return yield* C.finish();
}
