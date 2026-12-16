// kursaal.hall.back.js: the upper floors behind the auditorium walls (docs/kursaal.md section 6).
// A corridor runs along each side of the auditorium, between its wall (x = +-12) and the outside
// wall (x = +-15), on the dress-circle level (5.5) and the upper-circle level (10), with doors
// to the boxes. In the east corridor the back stair climbs from 5.5 to 10; at the top of the upper
// circle a short stair leads to the projection booth, where an old follow-spot still stands.
import * as THREE from 'three';
import { wallFace, PROFILES } from '../kit/ornament.js';
import { lathe } from '../kit/geom.js';
import { H } from './kursaal.hall.plan.js';
import { dice } from './kursaal.hall.geom.js';

const D = H.dress.top, U = H.upper.top;                  // 5.5 and 10
const CX0 = 12.5, CX1 = 14.5, Z0 = H.prosc.z, Z1 = H.back; // corridor between the walls
const ROOF = 12.6;
export const BACKSTAIR = { x: 14.0, w: 1.0, z0: -89.0, steps: 26, run: 0.29 };
export const BOOTH = { x0: -2.5, x1: 2.5, z0: -89.4, z1: Z1, y: 12.6, top: 15.0 };

export function buildBack(b) {
  const rnd = dice(1956), region = b.region;
  for (const sx of [-1, 1]) corridor(b, sx, rnd);
  backStair(b);
  // the booth hangs inside the auditorium, so it is seen from there (kursaal.js rooms())
  b.region = 'booth';
  booth(b);
  b.region = region;
}

// ---------------------------------------------------------------- corridors
function corridor(b, sx, rnd) {
  const lo = sx < 0 ? -CX1 : CX0, hi = sx < 0 ? -CX0 : CX1;
  const xo = sx * 15;
  // the outer wall, with a window on each level (onto the side streets)
  const win = (lv) => [-93, -104].map((c) => ({ c, w: 1.1, sill: lv + 0.9 + 2.6, h: 1.5, arch: true, rise: 0.55, fill: 'window' }));
  // (a part of its own: it is also seen from the street beside the foyer, the rest of the corridor
  // only from inside or through the box doors)
  const region = b.region; b.region = 'backOuter';
  b.wallZ({ x: xo - sx * 0.25, z0: Z0, z1: Z1, y0: -2.6, y1: ROOF + 0.3, t: 0.5, mat: 'plasterDamaged', openings: [...win(D), ...win(U)], glassOpts: { nx: 2, ny: 3 } });
  b.region = region;
  // floors: dress level everywhere; upper level with the stairwell left open in the east
  b.floor(lo, Z0, hi, Z1, D, 'parquet', { t: 0.3 });
  const hole = sx > 0 ? [BACKSTAIR.x - BACKSTAIR.w / 2, BACKSTAIR.z0 - BACKSTAIR.steps * BACKSTAIR.run - 0.05, CX1, BACKSTAIR.z0 + 0.1] : null;
  b.floor(lo, Z0, hi, Z1, U, 'parquet', { t: 0.3, hole });
  b.box(lo - 0.5, ROOF, Z0, hi + 0.5, ROOF + 0.3, Z1, 'concreteOld', { bevel: 0 });
  // the corridors' walls: wallpaper above a dado, a picture rail, damp
  for (const lv of [D, U]) {
    for (const [face, f] of [[sx * CX0, sx], [sx * CX1, -sx]]) {
      const F = wallFace(b, 'z', face, f);
      F.quad(Z0, lv + 0.95, Z1, lv + (lv === D ? U - D - 0.3 : ROOF - U), 0.004, 'wallpaper', { proxy: true });
      F.quad(Z0, lv, Z1, lv + 0.95, 0.006, 'planksDark');
      F.moulding(PROFILES.string, Z0, Z1, lv + 0.93, 'planksDark', { caps: false });
      F.moulding(PROFILES.skirting, Z0, Z1, lv, 'planksDark', { caps: false });
      for (let i = 0; i < 3; i++) F.decal(Z1 - 4 - rnd() * 20, lv + 0.6, 2.4, 1.2, [1, 1]);
    }
    // a lamp every few metres down the corridor
    for (let z = Z1 - 4; z > Z0 + 2; z -= 8) b.lamp(sx * (CX0 + CX1) / 2, lv + (lv === D ? U - D - 0.3 : ROOF - U), z, { drop: 0.5, r: 0.12, group: 'wallLights', id: `corr${sx < 0 ? 'W' : 'E'}${lv === D ? 'D' : 'U'}${Math.round(-z)}`, power: 12, range: 8 });
    // a runner down the middle
    b.rect(sx * CX0 + sx * 0.5, Z0 + 0.3, sx * CX1 - sx * 0.5, Z1 - 0.3, lv + 0.004, 'carpet');
  }
  // the ends of the corridors (toward the stage) are closed; the box doors are in the auditorium
  // wall (see kursaal.hall.house.js), framed here on the corridor side
  for (const lv of [D, U]) for (const zc of [-88.3, ...[0, 1, 2].map((i) => (H.boxes.z[i] + H.boxes.z[i + 1]) / 2)]) {
    const W = zc === -88.3 ? 1.1 : 0.9, Hh = zc === -88.3 ? 2.3 : 2.2;
    const F = wallFace(b, 'z', sx * CX0, sx);
    F.frame(PROFILES.architrave, zc - W / 2 - 0.2, lv, zc + W / 2 + 0.2, lv + Hh + 0.2, 'planksDark', { d: 0, shadow: false });
  }
}

// ---------------------------------------------------------------- the back stair
// In the east corridor's outer half: 26 steps straight up from 5.5 (by the dress-circle door) to
// 10, walking north; you come back south along the inner half to the upper-circle door.
function backStair(b) {
  const S = BACKSTAIR, rise = (U - D) / S.steps;
  b.stairs({ x: S.x, y: D, z: S.z0, dir: '-z', steps: S.steps, rise, run: S.run, w: S.w, mat: 'marbleWhite' });
  const zTop = S.z0 - S.steps * S.run;
  // a brass handrail on the open (inner) side, and a rail round the stairwell up on the 10 level
  b.rail([[S.x - S.w / 2, D, S.z0], [S.x - S.w / 2, U, zTop]], 0, { h: 0.95, mat: 'brassWorn', ornate: false });
  b.rail([[S.x - S.w / 2 - 0.02, S.z0 + 0.1], [S.x - S.w / 2 - 0.02, zTop + 0.6]], U, { h: 0.95, mat: 'brassWorn', ornate: false });
}

// ---------------------------------------------------------------- the projection booth
// A small room hung under the ceiling at the back of the upper circle, over the walkway, its floor
// at 12.6. Two ports look at the stage. Reached by a short stair along the back wall from the
// upper walkway. Inside: an old follow-spot (an arc lamp on a tripod), a bench, a film bin.
function booth(b) {
  const B = BOOTH, t = 0.12;
  b.box(B.x0 - 0.1, B.y - 0.3, B.z0 - 0.1, B.x1 + 0.1, B.y, B.z1, 'stucco', { bevel: 0 });
  b.rect(B.x0, B.z0, B.x1, B.z1, B.y + 0.003, 'planksDark');
  b.wallX({ z: B.z0 + t / 2, x0: B.x0, x1: B.x1, y0: B.y, y1: B.top, t, mat: 'plasterPainted',
    openings: [{ c: -1.0, w: 0.5, sill: 1.15, h: 0.4 }, { c: 1.0, w: 0.5, sill: 1.15, h: 0.4 }] });
  b.wallZ({ x: B.x0 + t / 2, z0: B.z0, z1: B.z1, y0: B.y, y1: B.top, t, mat: 'plasterPainted' });
  b.wallZ({ x: B.x1 - t / 2, z0: B.z0, z1: B.z1, y0: B.y, y1: B.top, t, mat: 'plasterPainted', openings: [{ c: -87.6, w: 0.8, h: 2.0 }] });
  b.box(B.x0 - 0.1, B.top, B.z0 - 0.1, B.x1 + 0.1, B.top + 0.15, B.z1, 'stucco', { collide: false, bevel: 0 });
  // the booth's front, seen from the hall: a gilt moulding along its foot and its top
  const F = wallFace(b, 'x', B.z0 - 0.1, -1);
  F.moulding(PROFILES.crown, B.x0 - 0.1, B.x1 + 0.1, B.top - 0.2, 'goldWorn');
  F.moulding(PROFILES.string, B.x0 - 0.1, B.x1 + 0.1, B.y - 0.32, 'goldWorn');
  // inside: wallpaper and soot
  const I = wallFace(b, 'x', B.z0 + t, 1);
  I.decal(0, B.y + 2.0, 3.5, 1.4, [2, 1]);
  // the stair up from the walkway: along the back wall, climbing west to a landing at the door
  const steps = 15, rise = (B.y - U) / steps, run = 0.29, xFoot = B.x1 + 0.6 + steps * run;
  b.stairs({ x: xFoot, y: U, z: Z1 - 0.55, dir: '-x', steps, rise, run, w: 1.0, mat: 'marbleWhite' });
  b.box(B.x1, U, Z1 - 1.05, B.x1 + 0.62, B.y, Z1, 'marbleWhite', { bevel: 0.01 });
  b.rail([[xFoot, U, Z1 - 1.05], [B.x1 + 0.6, B.y, Z1 - 1.05], [B.x1 + 0.05, B.y, Z1 - 1.05]], 0, { h: 0.95, mat: 'brassWorn', ornate: false });
  // the follow-spot: a long iron barrel with a lens, on a tripod, aimed through the west port
  const barrel = lathe([[0, -0.55], [0.17, -0.55], [0.2, -0.45], [0.2, 0.35], [0.16, 0.45], [0.16, 0.6], [0, 0.6]], 16).rotateX(Math.PI / 2);
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.08, 0.12, 0)).setPosition(-1.0, B.y + 1.38, B.z0 + 0.9);
  b.add(barrel.clone().applyMatrix4(m), 'black', { collide: false, proxy: false });
  b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 16).rotateX(Math.PI / 2).translate(0, 0, -0.61).applyMatrix4(m), 'glass', { collide: false, proxy: false });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const leg = new THREE.CylinderGeometry(0.018, 0.018, 1.35, 6).rotateZ(0.32).rotateY(a).translate(-1.0 + Math.cos(a) * 0.2, B.y + 0.62, B.z0 + 0.9 + Math.sin(a) * 0.2);
    b.add(leg, 'ironRusty', { collide: false, proxy: false, shadow: false });
  }
  b.solid(-1.3, B.y, B.z0 + 0.6, -0.7, B.y + 1.5, B.z0 + 1.2);
  // a bench and a film bin
  b.box(0.6, B.y, B.z1 - 0.5, 2.2, B.y + 0.45, B.z1 - 0.1, 'planksDark', { bevel: 0.01 });
  b.cyl(1.6, B.y, B.z0 + 0.6, 0.25, 0.6, 'ironRusty', { seg: 14, collide: false });
  // the rewind bench along the west wall: a timber top on four legs, two rewind arms with their
  // spools, a shelf of film cans over it
  const nm = { collide: false, shadow: false }, bx = B.x0 + t, by = B.y;
  b.box(bx, by + 0.78, B.z0 + 0.35, bx + 0.6, by + 0.83, B.z1 - 0.35, 'planksDark', { bevel: 0.01 });
  for (const lx of [bx + 0.06, bx + 0.54]) for (const lz of [B.z0 + 0.42, B.z1 - 0.42]) b.cyl(lx, by, lz, 0.025, 0.78, 'planksDark', { seg: 6, ...nm });
  for (const rz of [B.z0 + 0.75, B.z1 - 0.75]) {
    b.box(bx + 0.27, by + 0.83, rz - 0.04, bx + 0.33, by + 1.05, rz + 0.04, 'ironRusty', { collide: false, bevel: 0.005, shadow: false });
    b.shape(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 22).rotateZ(Math.PI / 2), 'ironRusty', { pos: [bx + 0.36, by + 1.08, rz], proxy: false, shadow: false });
  }
  b.box(bx, by + 1.62, B.z0 + 0.3, bx + 0.32, by + 1.65, B.z1 - 0.3, 'planksDark', { collide: false, bevel: 0.005 });
  const can = b.cached('filmCan', () => new THREE.CylinderGeometry(0.17, 0.17, 0.035, 18).toNonIndexed());
  for (let s = 0; s < 4; s++) for (let k = 0; k < 2 + (s * 3) % 4; k++) b.inst(can, 'ironRusty', new THREE.Matrix4().makeRotationY(s + k).setPosition(bx + 0.16, by + 1.67 + k * 0.037, B.z0 + 0.55 + s * 0.42), { shadow: false });
  // the switch panel by the door: a slate plate with three knife switches, its conduit up to the
  // ceiling and along it to the lamp
  b.box(B.x1 - 1.45, by + 1.25, B.z1 - 0.04, B.x1 - 0.85, by + 1.85, B.z1, 'black', { collide: false, bevel: 0.006 });
  for (let i = 0; i < 3; i++) b.shape(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 5).rotateX(0.5), 'brassWorn', { pos: [B.x1 - 1.3 + i * 0.15, by + 1.55, B.z1 - 0.08], proxy: false, shadow: false });
  b.cyl(B.x1 - 1.15, by + 1.85, B.z1 - 0.03, 0.012, B.top - by - 1.95, 'ironRusty', { seg: 6, ...nm });
  b.box(-0.02, B.top - 0.08, (B.z0 + B.z1) / 2, B.x1 - 1.13, B.top - 0.05, B.z1 - 0.01, 'ironRusty', { collide: false, bevel: 0, shadow: false });
  // a plain chair by the follow-spot
  b.box(-0.45, by + 0.44, B.z0 + 1.05, 0.0, by + 0.48, B.z0 + 1.5, 'planksDark', { collide: false, bevel: 0.008 });
  for (const lx of [-0.42, -0.03]) for (const lz of [B.z0 + 1.08, B.z0 + 1.47]) b.cyl(lx, by, lz, 0.016, lz > B.z0 + 1.3 ? 0.95 : 0.44, 'planksDark', { seg: 6, ...nm });
  b.box(-0.45, by + 0.78, B.z0 + 1.45, 0.0, by + 0.92, B.z0 + 1.49, 'planksDark', { collide: false, bevel: 0.006 });
  b.lamp(0, B.top, (B.z0 + B.z1) / 2, { drop: 0.4, r: 0.1, group: 'wallLights', id: 'booth', power: 8, range: 5 });
}
