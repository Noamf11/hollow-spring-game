// kursaal.hall.stage.js: the stage behind the arch (docs/kursaal.md section 4 and the stage level
// of section 5): the boards, the wings with their flats and black masking, the stage manager's box
// at stage right (west), the organ on the back wall with its console at stage left (east), the
// work lights, and the iron fire curtain, half lowered: a separate part that can move
// (b.parts.fireCurtain, see the bottom of this file).
// The story's loose things (chairs, music stands, the podium, the harp, the radio...) come later
// from the play file; this is the architecture and the fixed furniture.
import * as THREE from 'three';
import { ZoneBuilder } from '../kit/builder.js';
import { wallFace, PROFILES } from '../kit/ornament.js';
import { lathe, boxUV } from '../kit/geom.js';
import { H } from './kursaal.hall.plan.js';
import { Tris, dice } from './kursaal.hall.geom.js';
import { cartouche, garland } from './kursaal.hall.orn.js';

const UP = new THREE.Vector3(0, 1, 0);
const S = H.stage, Y = S.y;                       // stage floor at +0.6
export const STAGE = { x0: -14, x1: 14, z0: -128, z1: H.prosc.z - H.prosc.t };   // boards, wall to wall
export const SM = { x0: H.sm.x0, x1: H.sm.x1, z0: H.sm.z0, z1: STAGE.z1 };       // the box stands against the arch wall

export function buildStage(b) {
  const rnd = dice(2147);
  boards(b, rnd);
  wings(b, rnd);
  smBox(b);
  organ(b, rnd);
  console_(b);
  workLights(b);
  fireCurtain(b);
}

// ---------------------------------------------------------------- the boards
// Timber stage boards on a deep slab. The water has got under them at the front: a band of planks
// has warped and lifted, some stand proud of the rest, puddles lie in the hollows.
function boards(b, rnd) {
  b.box(STAGE.x0, Y - 0.4, STAGE.z0, STAGE.x1, Y, STAGE.z1, 'stageBoards', { bevel: 0 });
  // under the arch: the boards run on to the edge of the stage (the lip), over the wall's top
  const w = H.prosc.w / 2;
  b.box(-w, Y - 0.12, STAGE.z1, w, Y, H.prosc.z + 0.04, 'stageBoards', { bevel: 0.01 });
  // the lip: a rounded nosing in dark timber along the edge over the water
  b.sweep([[0, -0.12], [0.03, -0.12], [0.05, -0.08], [0.055, -0.03], [0.04, 0.0], [0, 0.005]], [new THREE.Vector3(w, Y, H.prosc.z + 0.04), new THREE.Vector3(-w, Y, H.prosc.z + 0.04)], 'planksDark', { up: UP, caps: true });
  // warped planks: lifted at one end, twisted, a few loose ones lying across others
  const plank = b.cached('plank', () => boxUV(new THREE.BoxGeometry(0.14, 0.028, 2.6).toNonIndexed()));
  for (let i = 0; i < 46; i++) {
    const x = -9 + rnd() * 18, z = STAGE.z1 - 0.9 - rnd() * (i < 30 ? 3.5 : 10);
    const lift = rnd() < 0.3 ? 0.04 + rnd() * 0.06 : 0.008;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((rnd() - 0.5) * 0.06, (rnd() < 0.15 ? rnd() : 0) + (rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.08));
    m.setPosition(Math.round(x / 0.14) * 0.14, Y + lift, z);
    b.inst(plank, 'stageBoards', m, { shadow: false });
  }
  // puddles and dust
  for (let i = 0; i < 9; i++) b.decal([-6 + rnd() * 12, Y + 0.002, STAGE.z1 - 0.4 - rnd() * 2.5], [0, 1, 0], 0.8 + rnd() * 1.4, 0.6 + rnd(), [0, 0], { rot: rnd() * 6 });
  for (let i = 0; i < 10; i++) b.decal([-12 + rnd() * 24, Y + 0.002, STAGE.z0 + 1 + rnd() * 11], [0, 1, 0], 2 + rnd() * 2, 1.5 + rnd() * 2, [3, 0], { rot: rnd() * 6 });
  // the arch wall's stage face: bare brick and old paint
  const F = wallFace(b, 'x', STAGE.z1, -1);
  F.decal(-11.5, 4, 3, 5, [1, 1]); F.decal(11.5, 3, 3, 4, [1, 1]);
}

// ---------------------------------------------------------------- wings
// Flats (timber frames with painted canvas) stacked against the side walls, black masking legs
// hanging either side of the acting area and borders across the top, a call board by the
// stage manager's box.
function wings(b, rnd) {
  const flatCanvas = b.cached('flatCanvas', () => boxUV(new THREE.BoxGeometry(1.8, 6.0, 0.03).translate(0, 3.0, 0).toNonIndexed()));
  const flatFrame = b.cached('flatFrame', () => {
    const parts = [];
    const bx = (x0, y0, x1, y1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.07).translate((x0 + x1) / 2, (y0 + y1) / 2, -0.05).toNonIndexed();
    parts.push(bx(-0.9, 0, -0.82, 6), bx(0.82, 0, 0.9, 6), bx(-0.9, 0, 0.9, 0.08), bx(-0.9, 5.92, 0.9, 6), bx(-0.9, 2.0, 0.9, 2.07), bx(-0.9, 4.0, 0.9, 4.07));
    const brace = new THREE.BoxGeometry(0.06, 2.3, 0.05).rotateZ(0.75).translate(0, 1.0, -0.05).toNonIndexed();
    parts.push(brace);
    let n = 0; for (const p of parts) n += p.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
    for (const p of parts) { P.set(p.attributes.position.array, o * 3); N.set(p.attributes.normal.array, o * 3); o += p.attributes.position.count; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    return boxUV(g);
  });
  const flat = (x, z, rotY, lean) => {
    const m = new THREE.Matrix4().makeRotationY(rotY).multiply(new THREE.Matrix4().makeRotationX(-lean)).setPosition(x, Y, z);
    b.inst(flatCanvas, 'paintPeeling', m, { shadow: true });
    b.inst(flatFrame, 'planksDark', m, { shadow: false });
    // a box around the flat for collision (you cannot walk through scenery)
  };
  // stacks against the west and east walls, leaning back; and two standing as wing pieces
  for (const sx of [-1, 1]) {
    // (kept upstage of the wing ladder's foot at z -124)
    for (let i = 0; i < 4; i++) flat(sx * (13.05 - i * 0.12), -127.0 + i * 0.2, sx < 0 ? Math.PI / 2 : -Math.PI / 2, 0.13 - i * 0.015);
    b.solid(sx < 0 ? -14 : 12.55, Y, -128, sx < 0 ? -12.55 : 14, Y + 5.8, -125.3);
  }
  flat(-10.4, -119.8, Math.PI / 2 + 0.25, 0);
  flat(10.6, -121.6, -Math.PI / 2 - 0.3, 0);
  b.solid(-10.75, Y, -120.8, -10.05, Y + 6, -118.8); b.solid(10.25, Y, -122.6, 10.95, Y + 6, -120.6);
  // masking: black legs in folds either side, and borders across the top
  const leg = b.cached('maskLeg', () => {
    const sh = new THREE.Shape(); const n = 8, w = 2.4;
    sh.moveTo(-w / 2, 0);
    for (let i = 0; i <= n * 2; i++) sh.lineTo(-w / 2 + (i / (n * 2)) * w, Math.sin((i / 2) * Math.PI) * 0.07);
    for (let i = n * 2; i >= 0; i--) sh.lineTo(-w / 2 + (i / (n * 2)) * w, Math.sin((i / 2) * Math.PI) * 0.07 + 0.02);
    return new THREE.ExtrudeGeometry(sh, { depth: 9.4, bevelEnabled: false, steps: 1 }).rotateX(-Math.PI / 2);
  });
  for (const z of [-117.6, -121.8, -125.4]) {
    for (const sx of [-1, 1]) b.inst(leg, 'black', new THREE.Matrix4().makeTranslation(sx * 8.4, Y + 0.05, z), { shadow: true });
    b.box(-10, 9.4, z - 0.04, 10, 10.8, z + 0.04, 'black', { collide: false, bevel: 0 });
    b.cyl(-10.2, 10.78, z, 0.03, 0.04, 'ironRusty', { collide: false });
  }
  // the call board on the wing wall north of the stage manager's box, with a lamp over it
  const CB = wallFace(b, 'z', STAGE.x0, 1);
  CB.box(-118.9, 1.3, -117.3, 2.3, 0, 0.04, 'planksDark');
  CB.quad(-118.84, 1.36, -117.36, 2.24, 0.042, 'fabric', { proxy: false });
  CB.sconce(-118.1, 2.55, 0.02, { group: 'workLights', id: 'callBoard', power: 8, range: 5 });
  // brick walls of the wings: damp and soot
  for (const sx of [-1, 1]) { const Wf = wallFace(b, 'z', sx * 14, -sx); Wf.decal(-120, 1.2, 4, 1.6, [1, 1]); Wf.decal(-125, 6, 2.5, 6, [0, 1]); }
}

// ---------------------------------------------------------------- the stage manager's box
// A timber booth at stage right, against the arch wall: a window onto the stage, a door from the
// wing, a sloping prompt desk under the window, the cue-light panel, a shelf, a stool, a clock, the
// fuse cabinet on the back wall (where the fuse for the work lights goes), and a lamp.
function smBox(b) {
  const { x0, x1, z0, z1 } = SM, top = Y + 2.6, t = 0.1;
  b.wallZ({ x: x1 - t / 2, z0, z1, y0: Y, y1: top, t, mat: 'planksDark', openings: [{ c: (z0 + z1) / 2, w: 1.5, sill: 1.05, h: 0.85, fill: 'window' }], glassOpts: { nx: 3, ny: 1 } });
  b.wallZ({ x: x0 + t / 2, z0, z1, y0: Y, y1: top, t, mat: 'planksDark' });
  // (the door is far enough west of the desk for a person to get past it: kursaal.play.js's
  // fuse is in here)
  b.wallX({ z: z0 + t / 2, x0, x1, y0: Y, y1: top, t, mat: 'planksDark', openings: [{ c: x1 - 1.05, w: 0.85, h: 2.05 }] });
  b.box(x0 - 0.05, top, z0 - 0.05, x1 + 0.05, top + 0.12, z1, 'planksDark', { bevel: 0.01 });
  // inside: wallpaper above a timber dado
  const inner = [wallFace(b, 'z', x0 + t, 1), wallFace(b, 'x', z1, -1)];
  inner[0].quad(z1, Y + 0.9, z0 + t, top - 0.02, 0.003, 'wallpaper', { proxy: true });
  inner[1].quad(x0 + t, Y + 0.9, x1 - t, top - 0.02, 0.003, 'wallpaper', { proxy: true });
  inner[1].quad(x0 + t, Y, x1 - t, Y + 0.9, 0.006, 'planksDark');
  wallFace(b, 'x', z0 + t, 1).quad(x0 + t, Y + 0.9, x1 - 1.55, top - 0.02, 0.003, 'wallpaper', { proxy: true });
  // the prompt desk: a sloping top on a cabinet under the window
  b.box(x1 - t - 0.55, Y, z0 + t + 0.1, x1 - t, Y + 0.78, z1 - 0.1, 'planksDark', { bevel: 0.01 });
  b.obox(x1 - t - 0.3, Y + 0.84, (z0 + z1) / 2, 0.62, 0.04, 1.7, 0, 'planksDark', { collide: false });
  // cue-light panel beside the window: six bulbs in a black plate, with switches
  const P = wallFace(b, 'x', z1, -1);
  P.box(x1 - 0.75, Y + 1.25, x1 - t - 0.05, Y + 1.75, 0, 0.04, 'black');
  for (let i = 0; i < 6; i++) b.sphere(x1 - 0.67 + (i % 3) * 0.17, Y + 1.62 - Math.floor(i / 3) * 0.2, z1 - 0.06, 0.03, 'porcelain', { seg: 8 });
  // the clock (stopped), over the desk
  b.shape(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 24).rotateX(Math.PI / 2), 'porcelain', { pos: [x0 + 1.4, Y + 2.15, z1 - 0.03], proxy: false });
  b.shape(new THREE.TorusGeometry(0.17, 0.018, 6, 24), 'brassWorn', { pos: [x0 + 1.4, Y + 2.15, z1 - 0.03], proxy: false, uv: 'box' });
  // the fuse cabinet on the west wall: an iron box with a lever
  b.box(x0 + t, Y + 1.45, -115.4, x0 + t + 0.2, Y + 2.15, -114.75, 'ironRusty', { collide: false, bevel: 0.015 });
  // (its open door, the fuse holders and the main switch beside it move: kursaal.play.js builds them)
  // a shelf on the north wall, a stool
  b.box(x0 + t, Y + 1.7, z0 + t, x0 + 1.2, Y + 1.74, z0 + t + 0.28, 'planksDark', { collide: false, bevel: 0.005 });
  b.cyl(x1 - 0.95, Y, -114.9, 0.17, 0.62, 'planksDark', { seg: 14, collide: false });
  // the fittings of a working room: a speaking tube to the fly gallery beside the window, three
  // bell pushes on a brass plate by the desk, the cue panel's conduit up the wall and along under
  // the ceiling, a cast-iron radiator under the shelf, a coat rail with hooks by the door
  const nm = { collide: false, shadow: false };
  b.cyl(x1 - t - 0.05, Y + 1.32, z0 + 0.32, 0.018, top - Y - 1.32, 'brassWorn', { seg: 8, ...nm });
  b.cyl(x1 - t - 0.05, Y + 1.18, z0 + 0.32, 0.018, 0.14, 'brassWorn', { seg: 12, rTop: 0.016, ...nm });
  b.shape(new THREE.CylinderGeometry(0.05, 0.02, 0.1, 14).rotateZ(Math.PI / 2), 'brassWorn', { pos: [x1 - t - 0.1, Y + 1.2, z0 + 0.32], proxy: false, shadow: false });
  b.box(x1 - t - 0.012, Y + 1.0, z1 - 0.52, x1 - t, Y + 1.24, z1 - 0.34, 'brassWorn', { collide: false, bevel: 0.004, shadow: false });
  for (let i = 0; i < 3; i++) b.sphere(x1 - t - 0.02, Y + 1.19 - i * 0.07, z1 - 0.43, 0.014, 'porcelain', { seg: 8, shadow: false });
  b.cyl(x1 - 0.45, Y + 1.75, z1 - 0.035, 0.012, top - Y - 1.95, 'ironRusty', { seg: 6, ...nm });
  b.box(x0 + t, top - 0.22, z1 - 0.05, x1 - t, top - 0.19, z1 - 0.02, 'ironRusty', { collide: false, bevel: 0, shadow: false });
  for (let i = 0; i < 9; i++) b.box(x0 + t + 0.12 + i * 0.085, Y + 0.14, z0 + t + 0.04, x0 + t + 0.18 + i * 0.085, Y + 0.74, z0 + t + 0.17, 'ironRusty', { collide: false, bevel: 0.012 });
  b.box(x0 + t + 0.1, Y + 0.1, z0 + t + 0.08, x0 + t + 0.88, Y + 0.16, z0 + t + 0.13, 'ironRusty', { collide: false, bevel: 0.005, shadow: false });
  b.box(x0 + t, Y + 1.72, z1 - 1.05, x0 + t + 0.025, Y + 1.82, z1 - 0.25, 'planksDark', { collide: false, bevel: 0.004, shadow: false });
  for (let i = 0; i < 4; i++) b.shape(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5).rotateZ(Math.PI / 2 - 0.4), 'brassWorn', { pos: [x0 + t + 0.07, Y + 1.79, z1 - 0.95 + i * 0.2], proxy: false, shadow: false });
  // the lamp under the ceiling (one of the work lights: on with them)
  b.lamp((x0 + x1) / 2, top, (z0 + z1) / 2, { drop: 0.35, r: 0.1, group: 'workLights', id: 'smLamp', power: 10, range: 6 });
  b.decal([x0 + 1.2, Y + 0.002, (z0 + z1) / 2], [0, 1, 0], 1.6, 1.4, [3, 0], { rot: 0.7 });
}

// ---------------------------------------------------------------- the organ
// The water organ on the back wall: a timber case 12 m wide and 9 m tall, a lower case with panels,
// above it a central tower, two flats and two side towers of brass pipes, with gilt carving where
// the pipes end, and rows of square timber pipes behind them. Only the case and the pipes are
// built here; its sound and the console's key come with the play file.
export const ORGAN = { x0: -6, x1: 6, z: -127.85, impost: Y + 2.4, top: Y + 9.0, console: [7.2, -122.6] };

function organ(b, rnd) {
  const O = ORGAN, zf = O.z + 1.35;    // the case's front face
  // lower case (impost)
  b.box(O.x0, Y, O.z, O.x1, O.impost, zf, 'planksDark', { bevel: 0.01 });
  const F = wallFace(b, 'x', zf, 1);
  for (let i = 0; i < 6; i++) { const s0 = O.x0 + 0.25 + i * 1.95; F.frame(PROFILES.string, s0, Y + 0.4, s0 + 1.7, O.impost - 0.45, 'goldWorn', { d: 0, shadow: false }); }
  F.moulding(PROFILES.cornice, O.x0 - 0.2, O.x1 + 0.2, O.impost - 0.37, 'planksDark');
  F.moulding(PROFILES.string, O.x0, O.x1, Y + 0.02, 'planksDark');
  // the fields of pipes: [x0, x1, highest pipe, lowest pipe, how many, shape]
  const fields = [
    { x0: -1.5, x1: 1.5, hi: 6.2, lo: 4.4, n: 9, kind: 'mitre' },
    { x0: -4.5, x1: -1.8, hi: 3.9, lo: 2.4, n: 11, kind: 'up' },
    { x0: 1.8, x1: 4.5, hi: 3.9, lo: 2.4, n: 11, kind: 'down' },
    { x0: -5.95, x1: -4.75, hi: 5.0, lo: 4.0, n: 5, kind: 'mitre' },
    { x0: 4.75, x1: 5.95, hi: 5.0, lo: 4.0, n: 5, kind: 'mitre' },
  ];
  const body = b.cached('pipeBody', () => new THREE.CylinderGeometry(1, 1, 1, 14, 1, true).translate(0, 0.5, 0).toNonIndexed());
  const foot = b.cached('pipeFoot', () => new THREE.CylinderGeometry(1, 0.22, 2.2, 14, 1, false).translate(0, 1.1, 0).toNonIndexed());
  const mouth = b.cached('pipeMouth', () => new THREE.BoxGeometry(1.1, 0.9, 0.2).translate(0, 0.45, 0.9).toNonIndexed());
  const cg = b.cached('cartouche|' + b.detail, () => cartouche(0.6, 0.7, b.detail)), gg = b.cached('garland|' + b.detail, () => garland(0.72, 0.2, 0.045, b.detail));
  for (const f of fields) {
    const pitch = (f.x1 - f.x0) / f.n, r = Math.min(0.13, pitch * 0.42);
    let tallest = 0;
    for (let i = 0; i < f.n; i++) {
      const t = f.n > 1 ? i / (f.n - 1) : 0.5;
      const k = f.kind === 'mitre' ? 1 - Math.abs(t - 0.5) * 2 : f.kind === 'up' ? t : 1 - t;
      const L = f.lo + (f.hi - f.lo) * k, x = f.x0 + pitch * (i + 0.5), zp = zf - 0.35;
      const fy = O.impost + 0.02, footH = r * 2.2;
      b.inst(foot, 'brassWorn', new THREE.Matrix4().makeScale(r, r, r).setPosition(x, fy, zp), { shadow: false });
      b.inst(body, 'brassWorn', new THREE.Matrix4().makeScale(r, L - footH, r).setPosition(x, fy + footH, zp), { shadow: true });
      b.inst(mouth, 'black', new THREE.Matrix4().makeScale(r, r, r).setPosition(x, fy + footH + 0.02, zp), { shadow: false });
      tallest = Math.max(tallest, L);
    }
    // the case round the field: posts at the sides, a cornice and carving on top
    const yTop = O.impost + tallest + 0.35;
    for (const x of [f.x0 - 0.08, f.x1 + 0.08]) b.box(x - 0.08, O.impost, O.z + 0.2, x + 0.08, yTop, zf - 0.1, 'planksDark', { bevel: 0.01 });
    b.box(f.x0 - 0.16, yTop, O.z + 0.2, f.x1 + 0.16, yTop + 0.3, zf - 0.05, 'planksDark', { bevel: 0.01 });
    b.sweep(scaled(PROFILES.crown, 1.2), [new THREE.Vector3(f.x0 - 0.16, yTop + 0.3, zf - 0.05), new THREE.Vector3(f.x1 + 0.16, yTop + 0.3, zf - 0.05)], 'goldWorn', { up: UP, caps: true });
    b.inst(cg, 'goldWorn', new THREE.Matrix4().makeScale(1.2, 1.2, 1.2).setPosition((f.x0 + f.x1) / 2, yTop + 0.85, zf - 0.08), { shadow: false });
    // pipe shades: carving hung where the pipes end (the gap between pipe tops and the cornice)
    const span = (f.x1 - f.x0) / 2;
    b.inst(gg, 'goldWorn', new THREE.Matrix4().makeScale(span / 0.72, 1.4, 1.6).setPosition((f.x0 + f.x1) / 2, yTop - 0.05, zf - 0.2), { shadow: false });
  }
  // square timber pipes behind, rising above the flats
  const wp = b.cached('woodPipe', () => boxUV(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed()));
  for (let i = 0; i < 22; i++) {
    const x = -5.2 + i * 0.5, L = 3.2 + Math.abs(Math.sin(i * 0.9)) * 2.2 + (Math.abs(x) < 2 ? 1.6 : 0);
    b.inst(wp, 'planksDark', new THREE.Matrix4().makeScale(0.22, L, 0.22).setPosition(x, O.impost, O.z + 0.35), { shadow: true });
  }
  // the case's back and sides (closed, so nothing shows through), and its crown over the tower
  b.box(O.x0 - 0.1, O.impost, O.z, O.x1 + 0.1, O.top + 0.4, O.z + 0.18, 'planksDark', { bevel: 0 });
  b.inst(cg, 'goldWorn', new THREE.Matrix4().makeScale(2.0, 2.0, 2.0).setPosition(0, O.top + 0.9, zf - 0.1), { shadow: false });
  // grime and drips down the case
  for (let i = 0; i < 5; i++) b.decal([O.x0 + 1 + i * 2.5, Y + 1.0, zf + 0.005], [0, 0, 1], 1.4, 1.2, [1, 1], { up: [0, 1, 0] });
}

const scaled = (p, k) => p.map(([a, y]) => [a * k, y * k]);

// The console at stage left: a timber desk with three keyboards, stop knobs on both jambs, a music
// desk, a pedal board and a bench. The player stands at its bench facing the organ (north).
function console_(b) {
  const [cx, cz] = ORGAN.console, w = 1.7, y = Y;
  b.box(cx - w / 2, y, cz - 0.55, cx + w / 2, y + 0.72, cz + 0.05, 'planksDark', { bevel: 0.01 });         // base
  b.box(cx - w / 2, y, cz - 0.75, cx + w / 2, y + 1.45, cz - 0.55, 'planksDark', { bevel: 0.01 });          // back board
  for (const sx of [-1, 1]) b.box(cx + sx * (w / 2) - (sx > 0 ? 0.18 : 0), y + 0.72, cz - 0.6, cx + sx * (w / 2) + (sx > 0 ? 0 : 0.18), y + 1.3, cz - 0.05, 'planksDark', { bevel: 0.01 });
  // three manuals, stepped back and up
  const key = b.cached('blackKey', () => boxUV(new THREE.BoxGeometry(0.014, 0.012, 0.09).toNonIndexed()));
  for (let m = 0; m < 3; m++) {
    const yk = y + 0.78 + m * 0.1, zk = cz - 0.12 - m * 0.13, x0 = cx - w / 2 + 0.2, x1 = cx + w / 2 - 0.2;
    b.box(x0, yk, zk - 0.12, x1, yk + 0.02, zk + 0.04, 'marbleWhite', { collide: false, bevel: 0.003 });
    b.box(x0 - 0.02, yk - 0.05, zk - 0.14, x1 + 0.02, yk, zk + 0.05, 'black', { collide: false, bevel: 0.004 });
    for (let i = 0; i < 61; i++) { if ([1, 3, 6, 8, 10].includes(i % 12)) b.inst(key, 'black', new THREE.Matrix4().makeTranslation(x0 + (i + 0.5) * ((x1 - x0) / 61), yk + 0.027, zk - 0.05), { shadow: false }); }
  }
  // stop knobs on the jambs, in rows
  const knob = b.cached('stopKnob', () => lathe([[0, 0], [0.012, 0], [0.012, 0.03], [0.022, 0.035], [0.022, 0.05], [0, 0.055]], 10).rotateX(Math.PI / 2));
  for (const sx of [-1, 1]) for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) {
    b.inst(knob, 'porcelain', new THREE.Matrix4().makeTranslation(cx + sx * (w / 2 - 0.06 - c * 0.07), y + 0.85 + r * 0.11, cz - 0.04), { shadow: false });
  }
  // music desk
  b.obox(cx, y + 1.2, cz - 0.5, 0.9, 0.38, 0.03, 0, 'planksDark', { collide: false });
  // pedal board, fanning out under the base
  for (let i = 0; i < 16; i++) b.obox(cx - 0.6 + i * 0.08, y + 0.06, cz + 0.25, 0.04, 0.05, 0.6, (i - 7.5) * 0.012, i % 3 === 1 ? 'black' : 'planksDark', { collide: false, bevel: 0.004 });
  // the bench
  b.box(cx - 0.6, y + 0.52, cz + 0.45, cx + 0.6, y + 0.58, cz + 0.8, 'planksDark', { bevel: 0.01 });
  for (const sx of [-1, 1]) b.box(cx + sx * 0.55 - 0.03, y, cz + 0.45, cx + sx * 0.55 + 0.03, y + 0.52, cz + 0.8, 'planksDark', { collide: false });
}

// ---------------------------------------------------------------- work lights
// Bare lamps hung from the catwalk and the battens over the stage, and one in each wing. Off at
// the start; switching them on (after the fuse) is part of the story.
function workLights(b) {
  const L = [[-5, 9.5, -118.6], [5, 9.5, -118.6], [-5, 11, -123.2], [5, 11, -123.2], [-12, 7.6, -121], [12, 7.6, -121]];
  L.forEach(([x, y, z], i) => b.lamp(x, y, z, { drop: 1.6, r: 0.13, group: 'workLights', id: `work${i + 1}`, power: 40, range: 18, color: 0xffe0b0 }));
}

// ---------------------------------------------------------------- the fire curtain
// An iron curtain just behind the arch, 14.4 m wide and 11 m tall, painted on its house side (the
// paint has blistered), stiffened by ribs on the back. Down, it closes the arch; at the start it
// hangs half lowered. Built on its own so it can move: b.parts.fireCurtain.setLevel(k, seconds),
// k = 0 down, 1 up (out of sight in the fly tower). The winch that raises it is the play file's.
export const FIRE = { x0: -7.2, x1: 7.2, z: STAGE.z1 - 0.12, h: 11.0, travel: 10.3, start: 0.48 };

function fireCurtain(b) {
  const c = new ZoneBuilder(b.name, b.mats), F = FIRE, z = F.z;
  c.box(F.x0, 0, z - 0.04, F.x1, F.h, z + 0.04, 'ironRusty', { collide: false, bevel: 0 });
  c.box(F.x0 + 0.05, 0.05, z + 0.04, F.x1 - 0.05, F.h - 0.05, z + 0.05, 'paintPeeling', { collide: false, bevel: 0 });
  // a painted border and a panel on the house side
  const Wf = wallFace(c, 'x', z + 0.05, 1);
  Wf.frame(PROFILES.string, F.x0 + 0.5, 0.6, F.x1 - 0.5, F.h - 0.6, 'goldWorn', { d: 0, shadow: false });
  Wf.decal(0, 2.0, 12, 3.5, [1, 1]); Wf.decal(-3, 7, 3, 5, [0, 1]); Wf.decal(4, 6.5, 2.5, 4, [0, 1]);
  // ribs on the back, and a heavy bottom bar
  for (let y = 1.2; y < F.h; y += 1.6) c.box(F.x0, y, z - 0.16, F.x1, y + 0.14, z - 0.04, 'ironRusty', { collide: false, bevel: 0.01 });
  c.box(F.x0 - 0.05, 0, z - 0.12, F.x1 + 0.05, 0.25, z + 0.09, 'ironRusty', { collide: false, bevel: 0.015 });
  const zc = c.build();
  const group = new THREE.Group(); group.name = 'kursaal:fireCurtain';
  group.add(zc.full);
  b.extras.push(group);
  const lower = Y;    // its foot when down
  const mover = {
    id: 'fireCurtain', object: group, level: F.start, anim: null,
    // k: 0 = down (closed), 1 = up. seconds: how long the move takes (0: at once)
    setLevel(k, seconds = 0) {
      k = Math.min(1, Math.max(0, k));
      if (!(seconds > 0)) { this.level = k; this.anim = null; this.apply(); return; }
      this.anim = { from: this.level, to: k, t: 0, dur: seconds };
    },
    apply() { group.position.y = lower + this.level * F.travel; group.updateMatrixWorld(true); },
  };
  mover.apply();
  b.updaters.push((dt) => {
    const a = mover.anim; if (!a) return;
    a.t = Math.min(a.dur, a.t + dt); const s = a.t / a.dur, e = s * s * (3 - 2 * s);
    mover.level = a.from + (a.to - a.from) * e; mover.apply();
    if (a.t >= a.dur) mover.anim = null;
  });
  b.parts.fireCurtain = mover;
}
