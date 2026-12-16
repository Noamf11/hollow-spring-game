// The Great Hall seen from outside (zone `baths`): its skin, not its rooms. The hall itself is
// greatHall.js and is only drawn when you are in it (or at its open north door); from the roofs
// and the street you see this wrap instead, a few centimetres outside the hall's own walls:
//   - the north gable on the square: a stone facing 8 cm proud of the wall, pilasters, a cornice
//     at 10.4, a coping at 14.9, a clock stopped at 21:47 and the north stained window;
//   - the west wall above the steam wing's roof, its seven upper windows dark behind grimy glass;
//   - the lead roofs over the galleries (y 10.4) with their gutters, and the glass barrel vault
//     (y 10.4..14.4) on its iron ribs, nine panes broken as inside. You can look at it from the
//     roofs; you cannot walk on it (it is solid and steep, and out of reach).
//   - the south gable above the entrance hall's block and the boiler house.
import * as THREE from 'three';
import { wallFace, PROFILES } from '../kit/ornament.js';
import * as wear from '../kit/wear.js';
import { T } from './town.layout.js';
import { facade, darkBehind, coping } from './baths.kit.js';

const Y0 = T.y.street;
const H = T.greatHall, S = T.roofs.steamWing, BH = T.roofs.boilerHouse;
// The hall's own numbers (greatHall.js): half-width 16 inside, walls 0.6, wall tops 10.4, the vault
// over the nave (half-width 9) rising 4 m, the gables to 14.9, the upper windows in seven bays.
const NAVE = 9, TOP = 10.0, GABLE = 14.9, BAYS = [-16.5, -11, -5.5, 0, 5.5, 11, 16.5];
const R = (NAVE * NAVE + 16) / 8, CY = TOP + 4 - R, HALF = Math.asin(NAVE / R);
const OUT = 0.012;             // the wrap stands this far outside the hall's own faces (no flicker)

export function buildHallWrap(b, rnd) {
  northGable(b, rnd);
  westWall(b, rnd);
  roofs(b, rnd);
  southGable(b, rnd);
}

// ------------------------------------------------------------------ north gable, on the square
function northGable(b, rnd) {
  const z = H.z0 - OUT - 0.04, t = 0.08, x0 = H.x0 - 0.08, x1 = H.x1 + 0.08;
  // openings: the north door (its sill is the dais, 0.45; the perron outside comes up to it) and
  // the stained window
  const door = { c: 0, w: 3.0, y: Y0, h: 2.6 + (T.y.dais - Y0), arch: true, rise: 1.5, trim: { faces: [-1], mat: 'bathDress', profile: PROFILES.archivolt, sill: false } };
  const win = { c: 0, w: 6.4, y: 7.2, h: 2.2, arch: true, rise: 3.2, trim: { faces: [-1], mat: 'bathDress', profile: PROFILES.archivolt } };
  facade(b, { axis: 'x', at: z, s0: x0, s1: x1, y0: Y0, y1: GABLE, t, mat: 'bathStone', openings: [door, win], face: -1, cut: 5.0 });
  // the stained window seen from outside: leaded glass, dark by day, glowing when the hall's lamps
  // are on (the kit's stained-glass shader, picture 2, facing the square)
  stainedOutside(b, 0, z - t / 2 - 0.02, 7.2, 6.4, 2.2, 3.2);
  const F = wallFace(b, 'x', z - t / 2, -1);
  b.region = 'low';
  F.box(x0, Y0, x1, T.y.floor + 0.05, 0, 0.08, 'bathDress', { collide: true });            // plinth
  for (const s of [-15.2, -9.0, -3.2, 3.2, 9.0, 15.2]) F.box(s - 0.45, Y0, s + 0.45, SPLIT_Y(), 0, 0.14, 'bathDress');
  b.region = 'high';
  for (const s of [-15.2, -9.0, -3.2, 3.2, 9.0, 15.2]) F.box(s - 0.45, SPLIT_Y(), s + 0.45, TOP + 0.1, 0, 0.14, 'bathDress');
  F.moulding(PROFILES.cornice, x0 - 0.15, x1 + 0.15, TOP + 0.03, 'bathDress');
  F.moulding(PROFILES.string, x0, x1, 4.6, 'bathDress');
  coping(b, 'x', z - t / 2 - 0.08, H.z0 + 0.6, x0 - 0.1, x1 + 0.1, GABLE + 0.12, { th: 0.2 });
  // the clock: stone surround, enamel face, black hands at 21:47
  clock(b, 0, 13.65, z - t / 2, 0.62);
  // rain and soot: the cornice weeps down the pilasters, damp at the foot
  const wall = { axis: 'x', at: z, t, face: -1, s0: x0, s1: x1, y0: Y0, y1: GABLE };
  wear.streaksUnder(b, [wear.under(wall, x0, x1, TOP)], { kinds: { drips: 3, wash: 2, algae: 1 }, len: [0.8, 2.6], every: 0.8, wash: true, seed: 71 });
  b.region = 'low';
  wear.damp(b, wall, { count: 4, size: [1.0, 1.8], seed: 72 });
  b.region = 'high';
}
const SPLIT_Y = () => T.cellSplitY;

function stainedOutside(b, c, z, sill, w, h, rise) {
  const sm = b.mats.stained; if (!sm || !sm.clone) return;
  const m = sm.clone(); m.uniforms = Object.assign({}, sm.uniforms, { uStyle: { value: 2 } });
  m.uniforms.uSun = { value: new THREE.Color(0, 0, 0) };
  const r = w / 2, top = sill + h + rise;
  const s = new THREE.Shape(); s.moveTo(-r, -(top - sill) / 2); s.lineTo(r, -(top - sill) / 2); s.lineTo(r, -(top - sill) / 2 + h);
  s.absellipse(0, -(top - sill) / 2 + h, r, rise, 0, Math.PI, false); s.closePath();
  const geo = new THREE.ShapeGeometry(s, 24), uv = geo.attributes.uv, pa = geo.attributes.position;
  // seen from outside the picture is mirrored (u runs the other way)
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 - pa.getX(i) / (2 * r), pa.getY(i) / (top - sill) + 0.5);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(c, (sill + top) / 2, z); mesh.rotation.y = Math.PI;      // facing -z, the square
  m.uniforms.uOut = { value: new THREE.Vector3(0, 0, 1) };
  mesh.name = 'baths:stainedNorth'; mesh.updateMatrixWorld(true);
  b.extras.push(mesh);
  // the saddle bars
  for (let j = 1; j <= 3; j++) { const y = sill + (h * j) / 3.2; b.box(c - r, y - 0.012, z - 0.03, c + r, y + 0.012, z + 0.01, 'bathIron', { collide: false, bevel: 0, shadow: false }); }
  b.solid(c - r, sill, z - 0.05, c + r, top, z + 0.05);
}

function clock(b, x, y, z, r) {
  const n = new THREE.Vector3(0, 0, -1);
  b.add(new THREE.CylinderGeometry(r + 0.16, r + 0.16, 0.12, 28).rotateX(Math.PI / 2).translate(x, y, z - 0.06), 'bathDress', { collide: false, proxy: false });
  b.add(new THREE.CircleGeometry(r, 28).rotateY(Math.PI).translate(x, y, z - 0.125), 'bathEnamel', { collide: false, proxy: false, shadow: false });
  // hour marks
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.obox(x + Math.sin(a) * r * 0.86, y + Math.cos(a) * r * 0.86, z - 0.128, 0.03, 0.09, 0.004, 0, 'bathBlack', { collide: false, bevel: 0 }); }
  // 21:47: the hour hand just short of ten, the minute hand at 47 minutes
  const hand = (ang, len, w) => {
    const g = new THREE.PlaneGeometry(w, len).translate(0, len / 2 - 0.05, 0).rotateZ(-ang).rotateY(Math.PI).translate(x, y, z - 0.135 - w * 0.01);
    b.add(g, 'bathBlack', { collide: false, proxy: false, shadow: false, uv: 'keep' });
  };
  hand(((9 + 47 / 60) / 12) * Math.PI * 2, r * 0.55, 0.06);
  hand((47 / 60) * Math.PI * 2, r * 0.82, 0.04);
  void n;
}

// ------------------------------------------------------------------ west wall above the steam wing
function westWall(b, rnd) {
  b.region = 'high';
  const x = H.x0 - OUT - 0.025, t = 0.05, y0 = S.y - 0.35, y1 = TOP + 0.4;
  const up = BAYS.map((c) => ({ c, w: 3.0, y: 5.9, h: 1.9, arch: true, rise: 1.5, fill: 'window' }));
  facade(b, { axis: 'z', at: x, s0: H.z0, s1: H.z1, y0, y1, t, mat: 'bathStone', openings: up, face: -1 });
  // behind the glass: the dark of the hall's west gallery (P2: no interior picture yet)
  for (const c of BAYS) darkBehind(b, 'z', x, c, 3.0, 5.9, 3.4, -1, 0.5);
  const F = wallFace(b, 'z', x - t / 2, -1);
  F.moulding(PROFILES.cornice, H.z0, H.z1, TOP + 0.03, 'bathDress');
  for (const c of [-19.25, -13.75, -8.25, -2.75, 2.75, 8.25, 13.75, 19.25]) F.box(c - 0.35, S.y, c + 0.35, TOP + 0.05, 0, 0.1, 'bathDress');
  const wall = { axis: 'z', at: x, t, face: -1, s0: H.z0, s1: H.z1, y0, y1 };
  wear.streaksUnder(b, BAYS.map((c) => wear.under(wall, c - 1.5, c + 1.5, 5.9)), { kinds: { drips: 3, algae: 1 }, len: [0.3, 0.6], seed: 73 });
  wear.streaksUnder(b, [wear.under(wall, H.z0, H.z1, TOP)], { kinds: { drips: 2, wash: 1 }, every: 0.9, len: [0.5, 1.5], seed: 74 });
  wear.moss(b, wall, { y: S.ledge.y + 0.15, count: 8, seed: 75 });
}

// ------------------------------------------------------------------ the roofs over the hall
function roofs(b, rnd) {
  b.region = 'high';
  const y = TOP + 0.4, z0 = H.z0 - OUT, z1 = H.z1 + OUT;
  for (const sx of [-1, 1]) {
    const xa = sx * (H.x1 + OUT), xb = sx * NAVE;
    // lead over the gallery roof, a little fall to the gutter at the vault's foot
    b.box(Math.min(xa, xb), y, z0, Math.max(xa, xb), y + 0.04, z1, 'bathLead', { bevel: 0 });
    // the outer cornice's top and the box gutter at the foot of the vault
    b.box(sx * (NAVE - 0.05), y, z0, sx * (NAVE + 0.35), y + 0.18, z1, 'bathLead', { bevel: 0.01 });
    // lead rolls across the gallery roofs
    for (let z = z0 + 1.1; z < z1; z += 1.375) b.box(Math.min(xa, xb), y + 0.04, z - 0.02, Math.max(xa, xb), y + 0.08, z + 0.02, 'bathLead', { collide: false, bevel: 0, shadow: false });
    // moss along the gutter
    for (let z = z0 + 2; z < z1 - 1; z += 4 + rnd() * 3) wear.decal(b, [sx * (NAVE + 0.6), y + 0.045, z], [0, 1, 0], 0.7, 1.6 + rnd(), 'moss', { rot: rnd() * 0.3 });
  }
  // the barrel vault: glass on iron ribs (I-beams at every bay line), a ridge capping, nine panes
  // gone (the same nine as seen from inside: greatHall.js `broken`)
  const Ro = R + 0.07, segs = 32, PANE = 1.375, L = 22;
  const broken = new Set(['0,5', '1,9', '1,22', '7,14', '6,18', '6,26', '3,28', '2,12', '5,7']);
  const purl = [-3, -2, -1, 0, 1, 2, 3].map((i) => (i / 3.5) * HALF), edges = [-HALF, ...purl, HALF];
  const pos = [], nor = [], uv = [];
  const vtx = (a, z) => { pos.push(Math.sin(a) * Ro, CY + Math.cos(a) * Ro, z); nor.push(Math.sin(a), Math.cos(a), 0); uv.push(a * Ro, z); };
  for (let s = 0; s < edges.length - 1; s++) for (let k = 0; k < segs; k++) {
    if (broken.has(s + ',' + k)) continue;
    const za = -L + k * PANE, zb = za + PANE;
    for (let q = 0; q < 2; q++) {
      const a0 = edges[s] + ((edges[s + 1] - edges[s]) * q) / 2, a1 = edges[s] + ((edges[s + 1] - edges[s]) * (q + 1)) / 2;
      vtx(a0, za); vtx(a0, zb); vtx(a1, zb); vtx(a0, za); vtx(a1, zb); vtx(a1, za);
    }
  }
  b.addArrays(new Float32Array(pos), new Float32Array(nor), 'glass', new Float32Array(uv), [1, 1], false, false);
  // ribs over the glass (T-bars seen from outside), the ridge, the gutters' end caps
  const tee = [[-0.035, 0], [0.035, 0], [0.035, 0.015], [0.008, 0.015], [0.008, 0.07], [-0.008, 0.07], [-0.008, 0.015], [-0.035, 0.015]];
  const arc = (z) => { const out = []; for (let i = 0; i <= 18; i++) { const a = -HALF + (2 * HALF * i) / 18; out.push(new THREE.Vector3(Math.sin(a) * Ro, CY + Math.cos(a) * Ro, z)); } return out; };
  for (const z of [-L, -19.25, -13.75, -8.25, -2.75, 2.75, 8.25, 13.75, 19.25, L]) b.sweep(tee, arc(z), 'bathIron', { up: new THREE.Vector3(0, 0, 1), shadow: true });
  for (const a of purl) b.box(Math.sin(a) * Ro - 0.025, CY + Math.cos(a) * Ro, -L, Math.sin(a) * Ro + 0.025, CY + Math.cos(a) * Ro + 0.05, L, 'bathIron', { collide: false, bevel: 0, shadow: false });
  b.box(-0.12, TOP + 4 + 0.05, -L - 0.1, 0.12, TOP + 4 + 0.16, L + 0.1, 'bathLead', { collide: false, bevel: 0.02 });
  // solid: the vault (low polygon), so nothing walks or falls through it
  const colP = [], cp = (a, z) => [Math.sin(a) * Ro, CY + Math.cos(a) * Ro, z];
  for (let i = 0; i < 10; i++) {
    const a0 = -HALF + (2 * HALF * i) / 10, a1 = -HALF + (2 * HALF * (i + 1)) / 10;
    colP.push(...cp(a0, -L), ...cp(a0, L), ...cp(a1, L), ...cp(a0, -L), ...cp(a1, L), ...cp(a1, -L));
  }
  b.col.push(new Float32Array(colP));
  // ivy hanging out of a broken pane, leaves on the glass in the valleys
  for (const key of ['0,5', '7,14', '6,26']) {
    const [s, k] = key.split(',').map(Number), a = (edges[s] + edges[s + 1]) / 2, z = -L + (k + 0.5) * PANE;
    wear.decal(b, [Math.sin(a) * (Ro + 0.01), CY + Math.cos(a) * (Ro + 0.01), z], [Math.sin(a), Math.cos(a), 0], 1.4, 1.2, 'blotch', { tint: wear.TINT.grime });
  }
  // end walls' tops: the gables carry on above the vault; their copings are built with the gables
}

// ------------------------------------------------------------------ south gable
// Above the entrance hall's block (roof 12.4) and the boiler house (roof 6.8): the top of the
// great south window shows over the entrance block, its outside face dark leaded glass.
function southGable(b, rnd) {
  b.region = 'high';
  const z = H.z1 + OUT + 0.04, t = 0.08, EB = T.entranceHall, top = 12.4;
  // west of the entrance block: from the boiler house's roof up
  b.box(H.x0 - 0.08, BH.y, z - t / 2, EB.x0, GABLE, z + t / 2, 'bathStone', { bevel: 0 });
  // over the entrance block, round the window's top (sill 6.0, 3.0 straight, a 4.3 m arch)
  b.wallX({ z, x0: EB.x0, x1: EB.x1, y0: top, y1: GABLE, t, mat: 'bathStone', openings: [{ c: 0, w: 2 * 4.3 * Math.sqrt(1 - ((top - 9) / 4.3) ** 2), sill: 0, h: 0, arch: true, rise: 13.3 - top }] });
  b.add(new THREE.PlaneGeometry(9, 1.2).translate(0, top + 0.6, z + 0.02), 'bathDark', { collide: false, proxy: false, shadow: false });
  // east of it, above the offices
  b.box(EB.x1, 12.6, z - t / 2, H.x1 + 0.08, GABLE, z + t / 2, 'bathStone', { bevel: 0 });
  coping(b, 'x', H.z1 - 0.6, z + t / 2 + 0.08, H.x0 - 0.18, H.x1 + 0.18, GABLE + 0.12, { th: 0.2 });
  const F = wallFace(b, 'x', z + t / 2, 1);
  F.moulding(PROFILES.cornice, H.x0 - 0.08, EB.x0, TOP + 0.03, 'bathDress');
  F.moulding(PROFILES.cornice, EB.x1, H.x1 + 0.08, TOP + 0.03 + 2.6, 'bathDress');
  const wall = { axis: 'x', at: z, t, face: 1, s0: H.x0, s1: H.x1, y0: BH.y, y1: GABLE };
  wear.streaksUnder(b, [wear.under(wall, H.x0, EB.x0, TOP)], { kinds: { drips: 2, wash: 1 }, every: 0.9, seed: 76 });
}
