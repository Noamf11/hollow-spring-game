// kursaal.hall.fly.js: the fly tower over the stage, 24 m high (docs/kursaal.md section 5).
// Brick walls with high windows, two fly galleries a side (y 8 and 14), a catwalk across the
// stage at 8, the grid at 22 (slats you can see through), ropes from the pin rail, counterweights
// running in their tracks, battens with borders and old lanterns, smoke vents in the roof.
//
// The climbing route (the e2e test tests/e2e/kursaal.hall.js walks it with real keys):
//   wing ladder   a steep iron stair along the west wall, from the stage (z -124) up to the
//                 west gallery at 8 (arriving at z -116.6, downstage)
//   catwalk       across the stage at 8, from the west gallery to the east gallery
//   stair 1       on the outer half of the east gallery, from 8 at z -116.6 upstage to 14
//   stair 2       on the inner half of the east gallery at 14, from z -123 downstage to the grid
//   grid          at 22; you come up through a hole in it at its downstage end
// The stairs are steep (45 degrees, still walkable: see tuning.js slopeLimitY) with open treads;
// you walk on an invisible ramp, with an invisible wall each side so you cannot step off.
import * as THREE from 'three';
import { boxUV, lathe } from '../kit/geom.js';
import { wallFace } from '../kit/ornament.js';
import { H } from './kursaal.hall.plan.js';
import { Tris, dice } from './kursaal.hall.geom.js';
import { STAGE } from './kursaal.hall.stage.js';

const T = H.fly, Y = H.stage.y;
const G1 = T.galleries[0], G2 = T.galleries[1], GRID = T.grid;
const ZB = STAGE.z1;                                   // the downstage end: the arch wall's back face (-114)
// The route's numbers, shared with the e2e test.
export const FLY = {
  ladder: { x0: -13.9, x1: -13.0, zFoot: -124.0, zTop: -116.6, y0: Y, y1: G1 },
  catwalk: { x0: -12, x1: 12, z0: -116, z1: -115, y: G1 },
  stair1: { x0: 13.0, x1: 13.9, zFoot: -116.6, zTop: -122.6, y0: G1, y1: G2 },
  stair2: { x0: 12.1, x1: 13.0, zFoot: -123.0, zTop: -115.0, y0: G2, y1: GRID },
  gallery: { w: 2 },
};

export function buildFly(b) {
  const rnd = dice(1924);
  walls(b);
  galleries(b);
  catwalk(b);
  for (const s of [FLY.ladder, FLY.stair1, FLY.stair2]) ironStair(b, s);
  grid(b, rnd);
  rigging(b, rnd);
}

// ---------------------------------------------------------------- walls and roof
function walls(b) {
  const x0 = T.x0, x1 = T.x1, z0 = T.z0, top = T.h + 0.5, y0 = Y - 0.4;
  const win = (c) => ({ c, w: 1.4, sill: 17.2 - y0, h: 1.6, arch: true, rise: 0.7, fill: 'window' });
  b.wallZ({ x: x0 - 0.3, z0: z0 - 0.6, z1: ZB, y0, y1: top, t: 0.6, mat: 'plasterDamaged', openings: [win(-118.5), win(-122), win(-125.5)], glassOpts: { nx: 2, ny: 3 } });
  b.wallZ({ x: x1 + 0.3, z0: z0 - 0.6, z1: ZB, y0, y1: top, t: 0.6, mat: 'plasterDamaged', openings: [win(-118.5), win(-122), win(-125.5)], glassOpts: { nx: 2, ny: 3 } });
  b.wallX({ z: z0 - 0.3, x0: x0 - 0.6, x1: x1 + 0.6, y0, y1: top, t: 0.6, mat: 'plasterDamaged' });
  // the roof, with two smoke vents (their louvres stand half open)
  b.floor(x0 - 0.6, z0 - 0.6, x1 + 0.6, ZB, top, 'concreteOld', { t: 0.5, hole: [-2.2, -122.4, 2.2, -119.6] });
  for (let i = 0; i < 7; i++) b.obox(0, T.h + 0.2, -122.2 + i * 0.4, 4.4, 0.03, 0.34, 0, 'ironRusty', { collide: false });
  for (let i = 0; i < 7; i++) b.box(-2.2, T.h + 0.5, -122.4 + i * 0.47, 2.2, T.h + 0.52, -122.37 + i * 0.47, 'ironRusty', { collide: false, bevel: 0 });
  // the wind over the roof pushes down through the half-open louvres in gusts, and stirs the
  // ropes hanging under them (docs/motion.md)
  b.draft({ id: 'smokeVents', at: [0, T.h - 0.3, -121], dir: [0, -1, 0], strength: 0.6, radius: 1.8, reach: 16, gust: 1.4 });
  // damp and soot on the brick
  for (const sx of [-1, 1]) {
    const F = wallFace(b, 'z', sx * x1, -sx);
    F.decal(-121, 21, 6, 4, [2, 1]); F.decal(-118.5, 15.5, 1.2, 3.2, [0, 1]); F.decal(-125.5, 15.2, 1.2, 3.0, [0, 1]);
  }
}

// ---------------------------------------------------------------- galleries
// Timber decks on iron beams along both side walls, iron rails on their open edge, brackets under
// them. Holes are left where a stair comes up through a deck.
function galleries(b) {
  const w = FLY.gallery.w;
  const holes = {
    [`-1|${G1}`]: [FLY.ladder.x0 - 0.05, -121.2, FLY.ladder.x1, FLY.ladder.zTop],
    [`1|${G2}`]: [FLY.stair1.x0, -FLY.stair1.y1 * 0 + FLY.stair1.zTop - 0.05, FLY.stair1.x1 + 0.05, -117.4],
  };
  for (const sx of [-1, 1]) for (const y of [G1, G2]) {
    const xa = sx < 0 ? T.x0 : T.x1 - w, xb = sx < 0 ? T.x0 + w : T.x1;
    const hole = holes[`${sx}|${y}`] || null;
    b.floor(xa, T.z0, xb, ZB, y, 'planksDark', { t: 0.1, hole });
    // the iron edge beam and brackets to the wall
    const xe = sx < 0 ? xb : xa;
    b.box(xe - 0.06, y - 0.32, T.z0, xe + 0.06, y - 0.1, ZB, 'ironRusty', { collide: false, bevel: 0 });
    for (let z = T.z0 + 1; z < ZB; z += 2.5) {
      const wx = sx * (T.x1 - 0.05);
      b.obox((wx + xe) / 2, y - 0.75, z, Math.abs(wx - xe) * 1.4, 0.08, 0.08, 0, 'ironRusty', { collide: false });
    }
    // rail along the open edge (an opening at the catwalk on gallery 1)
    const gaps = y === G1 ? [[FLY.catwalk.z0 - 0.02, FLY.catwalk.z1 + 0.02]] : [];
    ironRail(b, 'z', xe - sx * 0.04, T.z0 + 0.1, ZB - 0.1, y, gaps);
  }
  // the pin rail: a heavy timber beam on the west gallery 1 with belaying pins in two rows
  const px = T.x0 + w - 0.25;
  b.box(px - 0.12, G1 + 0.75, -127.4, px + 0.12, G1 + 0.98, -117.3, 'planksDark', { bevel: 0.01 });
  for (let z = -127.2; z < -117.4; z += 0.32) b.cyl(px, G1 + 0.62, z, 0.022, 0.5, 'planksDark', { seg: 6, collide: false, shadow: false });
  b.solid(px - 0.12, G1, -127.4, px + 0.12, G1 + 1.0, -117.3);
}

// A plain iron rail along x or z at deck height y: posts every 1.5 m, a top rail and a mid rail.
// Solid (an invisible wall 1.05 m high) except where `gaps` [[s0, s1]] are left open.
function ironRail(b, axis, at, s0, s1, y, gaps = []) {
  const spans = []; let a = s0;
  for (const [g0, g1] of gaps.slice().sort((p, q) => p[0] - q[0])) { if (g0 > a) spans.push([a, g0]); a = Math.max(a, g1); }
  if (s1 > a) spans.push([a, s1]);
  const P = (s, yy) => (axis === 'x' ? [s, yy, at] : [at, yy, s]);
  for (const [p0, p1] of spans) {
    const n = Math.max(1, Math.round((p1 - p0) / 1.5));
    for (let i = 0; i <= n; i++) { const p = P(p0 + ((p1 - p0) * i) / n, y); b.cyl(p[0], y, p[2], 0.022, 1.05, 'ironRusty', { seg: 6, collide: false, shadow: false }); }
    for (const yy of [y + 1.03, y + 0.55]) {
      const A = P(p0, yy), B = P(p1, yy);
      b.box(Math.min(A[0], B[0]) - 0.02, yy - 0.02, Math.min(A[2], B[2]) - 0.02, Math.max(A[0], B[0]) + 0.02, yy + 0.02, Math.max(A[2], B[2]) + 0.02, 'ironRusty', { collide: false, bevel: 0, shadow: false });
    }
    const A = P(p0, y), B = P(p1, y + 1.05);
    b.solid(Math.min(A[0], B[0]) - 0.03, y, Math.min(A[2], B[2]) - 0.03, Math.max(A[0], B[0]) + 0.03, y + 1.05, Math.max(A[2], B[2]) + 0.03);
  }
}

// ---------------------------------------------------------------- catwalk
function catwalk(b) {
  const C = FLY.catwalk;
  b.box(C.x0 - 0.02, C.y - 0.06, C.z0, C.x1 + 0.02, C.y, C.z1, 'planksDark', { bevel: 0.005 });
  for (const z of [C.z0, C.z1]) b.box(C.x0, C.y - 0.28, z - 0.05, C.x1, C.y - 0.06, z + 0.05, 'ironRusty', { collide: false, bevel: 0 });
  ironRail(b, 'x', C.z0 + 0.04, C.x0, C.x1, C.y);
  ironRail(b, 'x', C.z1 - 0.04, C.x0, C.x1, C.y);
  // hung from the grid on iron rods
  for (let x = -9; x <= 9; x += 4.5) for (const z of [C.z0, C.z1]) b.cyl(x, C.y + 1.05, z, 0.014, GRID - C.y - 1.05, 'ironRusty', { seg: 5, collide: false, shadow: false });
}

// ---------------------------------------------------------------- steep iron stairs
// A stair along z on the strip x0..x1, from (zFoot, y0) to (zTop, y1). Open treads on two
// stringers, a handrail each side. You walk on a ramp; invisible walls keep you on it.
function ironStair(b, s) {
  const dir = Math.sign(s.zTop - s.zFoot), L = Math.abs(s.zTop - s.zFoot), rise = s.y1 - s.y0;
  const n = Math.round(rise / 0.2), run = L / n, rs = rise / n;
  for (let i = 1; i <= n; i++) {
    const zc = s.zFoot + dir * (i - 0.5) * run, yt = s.y0 + i * rs;
    b.box(s.x0 + 0.04, yt - 0.03, zc - run / 2 - 0.03, s.x1 - 0.04, yt, zc + run / 2 + 0.03, 'ironRusty', { collide: false, bevel: 0.004, shadow: false });
  }
  // stringers: sloping plates down both sides
  const St = new Tris();
  for (const x of [s.x0, s.x1]) {
    for (const xx of [x - 0.02, x + 0.02]) {
      const a = [xx, s.y0 - 0.25, s.zFoot], c = [xx, s.y1 - 0.25, s.zTop], d = [xx, s.y1 + 0.05, s.zTop], e = [xx, s.y0 + 0.05, s.zFoot];
      St.quad(a, c, d, e, [xx < x ? -1 : 1, 0, 0]);
    }
  }
  St.add(b, 'ironRusty', { proxy: false });
  // handrails: a round bar each side at 0.9, on a few posts
  for (const x of [s.x0, s.x1]) {
    const A = new THREE.Vector3(x, s.y0 + 0.95, s.zFoot), B = new THREE.Vector3(x, s.y1 + 0.95, s.zTop);
    const len = A.distanceTo(B), mid = A.clone().add(B).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(UPV, B.clone().sub(A).normalize());
    b.shape(new THREE.CylinderGeometry(0.022, 0.022, len, 6), 'ironRusty', { pos: [mid.x, mid.y, mid.z], rot: new THREE.Euler().setFromQuaternion(q).toArray().slice(0, 3), proxy: false, shadow: false });
    for (let i = 0; i <= 4; i++) { const t = i / 4; b.cyl(x, s.y0 + rise * t, s.zFoot + dir * L * t, 0.018, 0.95, 'ironRusty', { seg: 5, collide: false, shadow: false }); }
  }
  // the ramp you walk on, its underside, and a wall each side
  const v = (x, y, z) => [x, y, z];
  const R = [];
  const tri = (p, q, r) => R.push(...p, ...q, ...r);
  const a0 = v(s.x0, s.y0, s.zFoot), a1 = v(s.x1, s.y0, s.zFoot), b0 = v(s.x0, s.y1, s.zTop), b1 = v(s.x1, s.y1, s.zTop);
  tri(a0, a1, b1); tri(a0, b1, b0);
  for (const x of [s.x0, s.x1]) {
    const p = v(x, s.y0, s.zFoot), q = v(x, s.y1, s.zTop), pu = v(x, s.y0 + 1.1, s.zFoot), qu = v(x, s.y1 + 1.1, s.zTop);
    tri(p, q, qu); tri(p, qu, pu);
  }
  b.col.push(new Float32Array(R));
}
const UPV = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- the grid
// Steel beams across the tower every 2 m, timber slats on them with gaps between (you see the
// stage through them), loft blocks over each batten line. You walk on an invisible floor at 22,
// open over stair 2 where you come up.
function grid(b, rnd) {
  const x0 = T.x0, x1 = T.x1, z0 = T.z0, z1 = ZB;
  for (let x = x0 + 1; x < x1; x += 2) b.box(x - 0.08, GRID - 0.42, z0, x + 0.08, GRID - 0.08, z1, 'ironRusty', { collide: false, bevel: 0 });
  const slat = b.cached('gridSlat', () => boxUV(new THREE.BoxGeometry(0.09, 0.08, 1).translate(0, -0.04, 0.5).toNonIndexed()));
  const S2 = FLY.stair2, hole = [S2.x0 - 0.05, -119.2, S2.x1 + 0.02, S2.zTop + 0.06];
  for (let x = x0 + 0.08; x < x1 - 0.05; x += 0.24) {   // gaps of 15 cm: you see down through them
    const inHole = x > hole[0] - 0.05 && x < hole[2] + 0.05;
    const runs = inHole ? [[z0, hole[1]], [hole[3], z1]] : [[z0, z1]];
    for (const [za, zb] of runs) b.inst(slat, 'planksDark', new THREE.Matrix4().makeScale(1, 1, zb - za).setPosition(x, GRID, za), { shadow: false });
  }
  // the floor you walk on (invisible), round the hole
  const parts = [[x0, z0, x1, hole[1]], [x0, hole[3], x1, z1], [x0, hole[1], hole[0], hole[3]], [hole[2], hole[1], x1, hole[3]]];
  for (const [a, c, d, e] of parts) if (d - a > 0.01 && e - c > 0.01) b.solid(a, GRID - 0.1, c, d, GRID, e);
  // a low rail round the hole, so you do not step back into it by mistake
  ironRail(b, 'x', hole[1] - 0.03, hole[0], hole[2], GRID);
  ironRail(b, 'z', hole[0] - 0.03, hole[1], hole[3] - 0.9, GRID);
  // loft blocks (pulleys) on the grid over each batten line, and head blocks over the pin rail
  const sheave = b.cached('sheave', () => new THREE.CylinderGeometry(0.16, 0.16, 0.08, 14).rotateZ(Math.PI / 2).toNonIndexed());
  for (const z of BATTENS.map((t) => t.z)) for (const x of [-8, -2, 4, 9]) b.inst(sheave, 'ironRusty', new THREE.Matrix4().makeTranslation(x, GRID + 0.17, z), { shadow: false });
  for (const z of BATTENS.map((t) => t.z)) b.inst(sheave, 'ironRusty', new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x0 + 2.3, GRID + 0.2, z), { shadow: false });
}

// Battens: pipes across the stage on lines from the grid; some carry a black border, one carries
// old lanterns. [z, height]
const BATTENS = [{ z: -117.6, y: 11.6 }, { z: -119.4, y: 13.2 }, { z: -121.2, y: 12.0 }, { z: -123.0, y: 14.4 }, { z: -124.8, y: 12.8 }, { z: -126.6, y: 15.2 }];

// ---------------------------------------------------------------- rigging
function rigging(b, rnd) {
  const lan = b.cached('lantern', () => lathe([[0, -0.2], [0.12, -0.2], [0.16, -0.12], [0.17, 0.12], [0.14, 0.22], [0.06, 0.24], [0, 0.26]], 12).rotateX(Math.PI / 2 - 0.5));
  BATTENS.forEach((t, i) => {
    b.shape(new THREE.CylinderGeometry(0.03, 0.03, 20.4, 8).rotateZ(Math.PI / 2), 'ironRusty', { pos: [0, t.y, t.z], proxy: false, shadow: false });
    for (const x of [-8, -2, 4, 9]) b.cyl(x, t.y, t.z, 0.008, GRID - t.y, 'fabric', { seg: 3, collide: false, shadow: false });
    if (i % 2 === 0) b.box(-10.2, t.y - 1.3, t.z - 0.03, 10.2, t.y - 0.02, t.z + 0.03, 'black', { collide: false, bevel: 0 });
    if (i === 1) for (let k = 0; k < 8; k++) b.inst(lan, 'black', new THREE.Matrix4().makeTranslation(-7 + k * 2, t.y - 0.3, t.z), { shadow: false });
  });
  // ropes from the pin rail straight up to the head blocks on the grid
  const px = T.x0 + FLY.gallery.w - 0.25;
  for (let z = -127.2; z < -117.4; z += 0.32) b.cyl(px + 0.04, G1 + 0.9, z, 0.012, GRID - G1 - 0.9, 'fabric', { seg: 4, collide: false, shadow: false });
  // a few coils hanging off the pins, and slack lines in loops
  for (let i = 0; i < 6; i++) b.shape(new THREE.TorusGeometry(0.22, 0.03, 5, 16), 'fabric', { pos: [px + 0.08, G1 + 0.4, -126.5 + i * 1.6], rot: [0, Math.PI / 2, 0], proxy: false, shadow: false });
  // Lines nobody tied off: hanging free from the grid between the battens, some with a sandbag
  // still on the end. They swing (b.hang, docs/motion.md): in the draught from the vents, when
  // a ball hits them, a sandbag slowly and heavily. [x, z, how high the end hangs over the stage]
  for (const [i, [x, z, end]] of [[-1.5, -120.3, 2.0], [1.0, -122.1, 4.5], [-5.0, -118.5, 1.6]].entries()) {
    b.hang({ id: `flyRope${i + 1}`, kind: 'rope', anchor: [x, GRID - 0.1, z], length: GRID - 0.1 - Y - end, ropeRadius: 0.012, radius: 0.3 });
  }
  const bag = b.cached('sandbag', () => lathe([[0, -0.62], [0.1, -0.6], [0.15, -0.5], [0.16, -0.3], [0.14, -0.14], [0.08, -0.05], [0.03, 0], [0, 0]], 10));
  for (const [i, [x, z, y]] of [[6.5, -118.5, G1 + 1.0], [-6.5, -123.9, Y + 2.6]].entries()) {
    const m = new THREE.Mesh(bag, b.mats.fabric);
    m.position.set(x, y, z); m.castShadow = false; m.receiveShadow = true; m.name = `${b.name}:fabric`;
    b.hang({ id: `sandbag${i + 1}`, kind: 'sandbag', anchor: [x, GRID - 0.1, z], length: GRID - 0.1 - y, mesh: m, ropeRadius: 0.012, radius: 0.22 });
  }
  // counterweights on the east wall at stage level: tracks, arbors with weights, the lock rail
  const cx = T.x1 - 0.35;
  for (let z = -127; z <= -118.5; z += 0.85) {
    b.box(cx - 0.03, Y, z - 0.03, cx + 0.03, G1 - 0.35, z + 0.03, 'ironRusty', { collide: false, bevel: 0, shadow: false });
    const h = 1.2 + rnd() * 4.8;
    b.box(cx - 0.17, Y + h, z + 0.1, cx + 0.17, Y + h + 0.5 + rnd() * 0.8, z + 0.65, 'ironRusty', { collide: false, bevel: 0.01 });
    b.cyl(cx, Y + h + 1.2, z + 0.38, 0.008, GRID - Y - h - 1.2, 'ironRusty', { seg: 3, collide: false, shadow: false });
  }
  b.box(cx - 0.4, Y + 1.0, -127.2, cx - 0.2, Y + 1.15, -118.3, 'planksDark', { bevel: 0.01 });
  b.solid(cx - 0.45, Y, -127.3, T.x1, Y + 2.2, -118.2);
}
