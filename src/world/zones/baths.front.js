// The baths seen from Rue Tiède and from the square's east side (zone `baths`):
//   - the street front of the entrance block, x -10.3..10.3 on the street at z 32.6: two floors
//     and an attic, cornice at 12.0, "GRANDS BAINS" in bronze letters (the last S hangs from one
//     pin), green-glazed tile panels, the open street door with its transom, the landing, the five
//     steps and the oak towel hatch at counter height;
//   - the entrance block's outer walls above the neighbouring roofs and its flat roof at 12.4 with
//     the glass lantern over the dome's oculus;
//   - the offices on the street, x 10.3..40, shuttered on the ground floor (P4 goes inside);
//   - the 1958 wave hall, x 16.6..40, z -22.6..22.6: concrete frame, strip windows, a glass
//     roof from eaves at 9.0 to a ridge at 13 (P4 goes inside); and the strip of the Great
//     Hall's east wall that shows above it.
// Only the outer half of the entrance block's walls is here (the street face is z 32.3..32.6);
// the inner half and everything inside is bathsEntrance.js, which is drawn when you stand in the
// street or inside. The two halves never overlap, so nothing flickers.
import * as THREE from 'three';
import { wallFace, PROFILES } from '../kit/ornament.js';
import * as wear from '../kit/wear.js';
import { T } from './town.layout.js';
import { facade, darkBehind, coping, leadRolls } from './baths.kit.js';

const Y0 = T.y.street, F0 = T.y.floor, FR = T.bathsFront, EB = T.entranceHall, ST = T.street;
const ZF = FR.z - 0.15, TF = 0.3;       // the street front's outer half: z 32.3..32.6
const ROOF = 12.4;                       // the entrance block's flat roof
// the ground-floor windows of the street front (the towel hatch takes the place of the fourth);
// bathsEntrance.js cuts the same openings in its half of the wall
export const GROUND_WINDOWS = [-8.3, -6.0, 8.3];
const OFF = { x0: 10.3, x1: 40, z0: 22.6, z1: 32.6, eaves: 10.0 };
const WAVE = { x0: 16.6, x1: 40, z0: -22.6, z1: 22.6, eaves: 9.0, ridge: 13.0 };
// Rue Tiède falls east of x 12 towards the viaduct (x 48, y -3.0)
export const streetY = (x) => (x <= ST.slopeFrom ? Y0 : Y0 + ((x - ST.slopeFrom) / (ST.bottom.x - ST.slopeFrom)) * (ST.bottom.y - Y0));

export function buildStreetFront(b, rnd) {
  streetFront(b, rnd);
  entranceBlock(b, rnd);
  offices(b, rnd);
  waveHall(b, rnd);
}

// ------------------------------------------------------------------ the street front
function streetFront(b, rnd) {
  const x0 = FR.x0, x1 = FR.x1, top = FR.cornice + 0.6;
  const win = (c, y, w, h, rise) => ({ c, w, y, h, arch: rise > 0, rise, fill: 'window' });
  const ops = [
    // the street door (open: its leaves are bathsEntrance's) and the transom over it
    { c: 0, w: 2.4, y: F0, h: 3.4, trim: { faces: [1], mat: 'bathDress', profile: PROFILES.architrave, sill: false } },
    { c: 0, w: 2.4, y: 3.56, h: 0.42, fill: 'window', trim: false },
    // ground floor: the cloakroom's and the waiting room's windows
    ...GROUND_WINDOWS.map((c) => win(c, 0.9, 1.4, 2.2, 0.5)),
    // the towel hatch (counter height from the sidewalk): its oak shutter is closed
    { c: (FR.towelHatch.x0 + FR.towelHatch.x1) / 2, w: FR.towelHatch.x1 - FR.towelHatch.x0, y: F0, h: 0.38, trim: false },
    // first floor over the side bays, attic windows
    win(-7.2, 5.4, 1.6, 2.0, 0.6), win(7.2, 5.4, 1.6, 2.0, 0.6),
    win(-7.2, 9.55, 1.1, 1.0, 0), win(-2.6, 9.55, 1.1, 1.0, 0), win(2.6, 9.55, 1.1, 1.0, 0), win(7.2, 9.55, 1.1, 1.0, 0),
  ];
  facade(b, { axis: 'x', at: ZF, s0: x0, s1: x1, y0: Y0, y1: top, t: TF, mat: 'bathStone', openings: ops, face: 1 });
  // the rooms behind the upper windows are not built (P4): their dark just inside the glass, in
  // front of bathsEntrance's half of the wall
  b.region = 'high';
  for (const o of ops) if (o.y > 5) darkBehind(b, 'x', ZF, o.c, o.w, o.y, o.h + (o.rise || 0), 1, 0.27);
  const F = wallFace(b, 'x', ZF + TF / 2, 1);
  // a rusticated plinth up to the landing, pilasters at the bay lines and the corners
  b.region = 'low';
  F.box(x0, Y0, x1, F0 - 0.02, 0, 0.1, 'bathDress', { collide: true });
  for (let y = Y0 + 0.3; y < F0; y += 0.3) F.box(x0, y - 0.012, x1, y + 0.012, 0.1, 0.112, 'bathDark');
  for (const s of [-10.0, -3.25, 3.25, 10.0]) F.box(s - 0.32, F0, s + 0.32, 4.0, 0, 0.12, 'bathDress');
  b.region = 'high';
  for (const s of [-10.0, -3.25, 3.25, 10.0]) F.box(s - 0.32, 4.0, s + 0.32, FR.cornice - 0.2, 0, 0.12, 'bathDress');
  F.moulding(PROFILES.string, x0, x1, 4.35, 'bathDress');
  F.moulding(PROFILES.string, x0, x1, 8.75, 'bathDress');
  F.moulding(PROFILES.cornice, x0 - 0.2, x1 + 0.2, FR.cornice, 'bathDress');
  coping(b, 'x', ZF - TF / 2, ZF + TF / 2, x0 - 0.05, x1 + 0.05, top + 0.1, { th: 0.12 });
  // the name on its frieze over the door, in bronze, and the hanging S
  F.box(-5.2, 4.55, 5.2, 5.25, 0, 0.05, 'bathDress');
  bronzeName(b, 'GRANDS BAINS', 0, 4.65, ZF + TF / 2 + 0.06, 0.5);
  // green-glazed tile panels: flanking the door, and three blind arches in the centre bay above
  b.region = 'low';
  for (const s of [-2.05, 2.05]) tilePanel(b, F, s, 0.25, 1.1, 2.9);
  b.region = 'high';
  for (const s of [-2.25, 0, 2.25]) archPanel(b, F, s, 5.6, 1.7, 1.9, 0.85);
  // the transom's fanlight bars and the door's lintel stone
  b.region = 'low';
  F.box(-1.36, 3.4, 1.36, 3.56, 0, 0.06, 'bathDress');
  for (const s of [-0.8, -0.4, 0, 0.4, 0.8]) b.box(s - 0.015, 3.56, ZF + 0.02, s + 0.015, 3.98, ZF + 0.05, 'bathIron', { collide: false, bevel: 0, shadow: false });
  // the towel hatch's oak shutter, its iron hinges and a little hood over it
  const hx = (FR.towelHatch.x0 + FR.towelHatch.x1) / 2;
  b.box(FR.towelHatch.x0, F0, ZF + 0.02, FR.towelHatch.x1, F0 + 0.38, ZF + 0.1, 'bathBoards', { bevel: 0.006 });
  for (const y of [F0 + 0.07, F0 + 0.31]) b.box(FR.towelHatch.x0 + 0.02, y - 0.012, ZF + 0.1, FR.towelHatch.x0 + 0.22, y + 0.012, ZF + 0.11, 'bathIron', { collide: false, bevel: 0 });
  F.box(hx - 0.36, F0 + 0.38, hx + 0.36, F0 + 0.46, 0, 0.16, 'bathDress');
  F.box(hx - 0.3, F0 - 0.08, hx + 0.3, F0, 0, 0.22, 'bathDress', { collide: true });          // the counter ledge
  landingAndSteps(b, rnd);
  // wear: rain from the cornice and the string courses, soot over the door, damp at the plinth
  const wall = { axis: 'x', at: ZF, t: TF, face: 1, s0: x0, s1: x1, y0: Y0, y1: top };
  b.region = 'high';
  wear.streaksUnder(b, [wear.under(wall, x0, x1, FR.cornice - 0.3), wear.under(wall, x0, x1, 8.7)], { kinds: { drips: 3, wash: 2, algae: 1 }, every: 0.7, len: [0.6, 2.2], wash: true, seed: 81 });
  wear.streaksUnder(b, [-7.2, 7.2].map((c) => wear.under(wall, c - 0.8, c + 0.8, 5.35)), { kinds: { drips: 2, rust: 1 }, len: [0.4, 1.1], seed: 82 });
  b.region = 'low';
  wear.streaksUnder(b, GROUND_WINDOWS.map((c) => wear.under(wall, c - 0.7, c + 0.7, 0.85)), { kinds: { drips: 2, algae: 1 }, len: [0.3, 0.8], seed: 83 });
  wear.damp(b, wall, { count: 5, size: [0.9, 1.6], seed: 84 });
  wear.decal(b, [0, 3.9, ZF + TF / 2 + 0.065], [0, 0, 1], 3.2, 0.7, 'blotch', { tint: wear.TINT.soot });
  b.region = 'high';
}

// Bronze letters from strokes: each letter is a few straight bars along a polyline drawn in a
// box 0.6 wide and 1 high (the 1898 sign-maker's plain block capitals).
const GLYPHS = {
  G: [[[0.56, 0.8], [0.45, 0.97], [0.25, 0.98], [0.08, 0.86], [0.02, 0.62], [0.02, 0.38], [0.08, 0.14], [0.25, 0.02], [0.45, 0.03], [0.58, 0.15], [0.58, 0.45]], [[0.58, 0.45], [0.34, 0.45]]],
  R: [[[0.06, 0], [0.06, 1], [0.38, 1], [0.52, 0.93], [0.56, 0.78], [0.52, 0.62], [0.38, 0.55], [0.06, 0.55]], [[0.3, 0.55], [0.58, 0]]],
  A: [[[0.0, 0], [0.3, 1], [0.6, 0]], [[0.11, 0.34], [0.49, 0.34]]],
  N: [[[0.06, 0], [0.06, 1], [0.54, 0], [0.54, 1]]],
  D: [[[0.06, 0], [0.06, 1], [0.3, 1], [0.48, 0.9], [0.57, 0.7], [0.57, 0.3], [0.48, 0.1], [0.3, 0], [0.06, 0]]],
  S: [[[0.55, 0.84], [0.42, 0.98], [0.18, 0.98], [0.04, 0.85], [0.05, 0.66], [0.2, 0.55], [0.42, 0.46], [0.56, 0.33], [0.56, 0.15], [0.42, 0.02], [0.16, 0.02], [0.02, 0.16]]],
  B: [[[0.06, 0], [0.06, 1], [0.36, 1], [0.5, 0.92], [0.53, 0.78], [0.48, 0.6], [0.36, 0.54], [0.06, 0.54]], [[0.36, 0.54], [0.52, 0.46], [0.57, 0.28], [0.52, 0.1], [0.38, 0], [0.06, 0]]],
  I: [[[0.1, 0], [0.1, 1]]],
};
const GW = { I: 0.2 };
function bronzeName(b, text, cx, y, z, h) {
  const st = 0.11 * h, gap = 0.28 * h, space = 0.5 * h;
  const width = [...text].reduce((a, c) => a + (c === ' ' ? space : (GW[c] ?? 0.6) * h + gap), -gap);
  let x = cx - width / 2;
  const geos = [], last = text.lastIndexOf('S');
  [...text].forEach((c, i) => {
    if (c === ' ') { x += space; return; }
    const w = (GW[c] ?? 0.6) * h;
    // the last S lost its top pins and hangs from the bottom one, turned a quarter
    const m = new THREE.Matrix4();
    if (i === last) m.makeTranslation(x + w * 0.1, y + 0.02 * h, z).multiply(new THREE.Matrix4().makeRotationZ(-1.75)).multiply(new THREE.Matrix4().makeTranslation(-w * 0.1, -0.02 * h, 0));
    else m.makeTranslation(x, y, z);
    for (const line of GLYPHS[c] || []) for (let k = 0; k < line.length - 1; k++) {
      const [ax, ay] = line[k], [bx, by] = line[k + 1];
      const dx = (bx - ax) * h, dy = (by - ay) * h, len = Math.hypot(dx, dy) + st * 0.9;
      const g = new THREE.BoxGeometry(len, st, 0.035);
      g.rotateZ(Math.atan2(dy, dx)).translate((ax + bx) / 2 * h, (ay + by) / 2 * h, 0).applyMatrix4(m);
      geos.push(g);
    }
    // a clean ghost where the hanging S used to sit, and verdigris runs under every letter
    if (i === last) wear.decal(b, [x + w / 2, y + h / 2, z - 0.055], [0, 0, 1], w * 1.2, h * 1.15, 'blotch', { tint: wear.TINT.plasterDust });
    wear.decal(b, [x + w / 2, y - 0.25, z - 0.056], [0, 0, 1], w * 0.8, 0.5, 'drips', { tint: wear.TINT.algae });
    x += w + gap;
  });
  for (const g of geos) b.add(g, 'bathBronze', { collide: false, proxy: false, shadow: true });
}

// A recessed panel of green-glazed tiles with a stone frame.
function tilePanel(b, F, s, y, w, h) {
  F.box(s - w / 2 - 0.08, y - 0.08, s + w / 2 + 0.08, y + h + 0.08, 0, 0.05, 'bathDress');
  F.box(s - w / 2, y, s + w / 2, y + h, 0.05, 0.052, 'bathTiles');
}
function archPanel(b, F, s, y, w, h, rise) {
  // the tiles in a round-headed blind arch, the arch's ring in dressed stone
  F.box(s - w / 2, y, s + w / 2, y + h, 0, 0.02, 'bathTiles');
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI - (Math.PI * i) / n, a1 = Math.PI - (Math.PI * (i + 1)) / n;
    const ya = y + h + Math.sin(a0) * rise, yb = y + h + Math.sin(a1) * rise;
    const xa = s + Math.cos(a0) * w / 2, xb = s + Math.cos(a1) * w / 2;
    F.box(Math.min(xa, xb), y + h, Math.max(xa, xb), Math.min(ya, yb), 0, 0.02, 'bathTiles');
  }
  for (const sx of [-1, 1]) F.box(s + sx * (w / 2) - 0.09, y - 0.1, s + sx * (w / 2) + 0.09, y + h, 0, 0.07, 'bathDress');
  F.box(s - w / 2 - 0.15, y - 0.2, s + w / 2 + 0.15, y - 0.06, 0, 0.1, 'bathDress');
}

// The landing in front of the street door and the five steps down to the sidewalk (solid: the
// way in from Rue Tiède).
function landingAndSteps(b, rnd) {
  b.region = 'low';
  const S = FR.steps, z0 = FR.landing[0], z1 = FR.landing[1];
  b.box(S.x0, Y0, z0, S.x1, F0, z1, 'bathDress', { bevel: 0.02 });
  for (let i = 1; i <= S.n; i++) {
    const za = z1 + (i - 1) * S.going, top = F0 - i * S.rise;
    if (top <= Y0 + 1e-6) break;
    b.box(S.x0, Y0, za, S.x1, top, za + S.going + 0.02, 'bathDress', { bevel: 0.015 });
  }
  // the steps' cheeks, worn treads, a dropped tram ticket's worth of grime
  for (const x of [S.x0 - 0.4, S.x1]) b.box(x, Y0, z0, x + 0.4, F0 + 0.1, z1 + 0.3, 'bathDress', { bevel: 0.02 });
  wear.floor(b, [S.x0, z0, S.x1, z1], F0, { kinds: { walk: 2, ring: 1, edge: 2 }, seed: 85 });
  for (let i = 0; i < 6; i++) wear.decal(b, [S.x0 + 1 + rnd() * 8, F0 - 0.18 * (1 + Math.floor(rnd() * 4)) + 0.002, z1 + 0.15 + Math.floor(rnd() * 4) * S.going], [0, 1, 0], 0.6, 0.25, 'edge', { tint: wear.TINT.grime });
}

// ------------------------------------------------------------------ the entrance block above the roofs
function entranceBlock(b, rnd) {
  b.region = 'high';
  const x0 = EB.x0, x1 = EB.x1, z0 = EB.z0, z1 = EB.z1, t = 0.3;
  // west: above the boiler house's roof (6.8); east: above the offices (10.0). Outer halves only.
  facade(b, { axis: 'z', at: x0 + t / 2, s0: z0, s1: ZF - TF / 2, y0: T.roofs.boilerHouse.y - 0.4, y1: ROOF + 0.5, t, mat: 'bathStone', face: -1,
    openings: [{ c: 25.6, w: 1.0, y: 8.4, h: 1.5, arch: true, rise: 0.4, fill: 'window' }, { c: 29.4, w: 1.0, y: 8.4, h: 1.5, arch: true, rise: 0.4, fill: 'window' }] });
  for (const c of [25.6, 29.4]) darkBehind(b, 'z', x0 + t / 2, c, 1.0, 8.4, 1.9, -1, 0.27);
  facade(b, { axis: 'z', at: x1 - t / 2, s0: z0, s1: ZF - TF / 2, y0: OFF.eaves - 0.4, y1: ROOF + 0.5, t, mat: 'bathStone', face: 1 });
  const W = wallFace(b, 'z', x0, -1);
  W.moulding(PROFILES.cornice, z0, ZF + TF / 2, FR.cornice, 'bathDress');
  W.moulding(PROFILES.string, z0, ZF + TF / 2, 7.4, 'bathDress');
  wallFace(b, 'z', x1, 1).moulding(PROFILES.cornice, z0, ZF + TF / 2, FR.cornice, 'bathDress');
  for (const [x, a, c] of [[x0, -1, 0], [x1, 1, 0]]) coping(b, 'z', x - a * t, x + a * 0.03, z0, ZF - TF / 2, ROOF + 0.6, { th: 0.12, out: a });
  // the flat roof: lead on boards, a lantern of glass over the dome's oculus, a gutter, a hatch
  const ox = 0, oz = (EB.room[2] + EB.room[3]) / 2, oh = 1.25;
  const slab = [[x0 + t, z0, ox - oh, ZF - TF / 2], [ox + oh, z0, x1 - t, ZF - TF / 2], [ox - oh, z0, ox + oh, oz - oh], [ox - oh, oz + oh, ox + oh, ZF - TF / 2]];
  for (const [a, c, d, e] of slab) b.box(a, ROOF - 0.25, c, d, ROOF, e, 'bathLead', { bevel: 0 });
  leadRolls(b, x0 + t, z0, x1 - t, ZF - TF / 2, ROOF, { every: 0.8, along: 'z', skip: [[ox - oh, oz - oh, ox + oh, oz + oh]] });
  lantern(b, ox, ROOF, oz, 0.95);
  b.box(x0 + 1.0, ROOF, z1 - 2.6, x0 + 1.8, ROOF + 0.12, z1 - 1.8, 'bathBoards', { bevel: 0.01 });   // roof hatch, nailed shut
  wear.floor(b, [x0 + t, z0, x1 - t, ZF - TF / 2], ROOF, { kinds: { damp: 2, moss: 1, blotch: 2 }, seed: 86 });
  const wall = { axis: 'z', at: x0 + t / 2, t, face: -1, s0: z0, s1: ZF, y0: 6.4, y1: ROOF + 0.5 };
  wear.streaksUnder(b, [wear.under(wall, z0, ZF, FR.cornice - 0.2)], { kinds: { drips: 3, wash: 1 }, every: 0.8, len: [0.6, 2.4], seed: 87 });
  wear.moss(b, wall, { y: T.roofs.boilerHouse.y + 0.1, count: 6, seed: 88 });
}

// An octagonal glass lantern on a stone kerb over the oculus, a lead cap and a finial.
function lantern(b, x, y, z, r) {
  const n = 8, kerbH = 0.35, glassH = 0.6;
  b.add(new THREE.CylinderGeometry(r + 0.18, r + 0.22, kerbH, n, 1, true).rotateY(Math.PI / n).translate(x, y + kerbH / 2, z), 'bathDress', { collide: false });
  b.add(new THREE.CylinderGeometry(r + 0.1, r + 0.1, 0.06, n).rotateY(Math.PI / n).translate(x, y + kerbH + 0.03, z), 'bathDress', { collide: false });
  b.add(new THREE.CylinderGeometry(r, r, glassH, n, 1, true).rotateY(Math.PI / n).translate(x, y + kerbH + 0.06 + glassH / 2, z), 'glass', { collide: false, shadow: false });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    b.box(x + Math.sin(a) * r - 0.025, y + kerbH + 0.06, z + Math.cos(a) * r - 0.025, x + Math.sin(a) * r + 0.025, y + kerbH + 0.06 + glassH, z + Math.cos(a) * r + 0.025, 'bathIron', { collide: false, bevel: 0 });
  }
  b.add(new THREE.ConeGeometry(r + 0.12, 0.5, n).rotateY(Math.PI / n).translate(x, y + kerbH + 0.06 + glassH + 0.25, z), 'bathLead', { collide: false });
  b.add(new THREE.SphereGeometry(0.07, 8, 6).translate(x, y + kerbH + glassH + 0.62, z), 'bathBronze', { collide: false, proxy: false });
  b.solid(x - r - 0.2, y, z - r - 0.2, x + r + 0.2, y + kerbH + glassH + 0.4, z + r + 0.2);
}

// ------------------------------------------------------------------ the offices on the street
function offices(b, rnd) {
  const z = ZF, x0 = OFF.x0, x1 = OFF.x1, top = OFF.eaves + 0.6, low = streetY(x1) - 0.2;
  const ops = [];
  const cols = [];
  for (let c = 12.4; c < x1 - 1; c += 3.1) cols.push(c);
  for (const c of cols) {
    const g = streetY(c) + 0.95;
    ops.push({ c, w: 1.3, y: g, h: 2.3, arch: false, shut: true });
    ops.push({ c, w: 1.3, y: 4.6, h: 2.1, arch: false, fill: 'window' });
    ops.push({ c, w: 1.3, y: 7.5, h: 1.8, arch: false, fill: 'window' });
  }
  facade(b, { axis: 'x', at: z, s0: x0, s1: x1, y0: low, y1: top, t: TF, mat: 'bathRender', openings: ops.map((o) => { const r = Object.assign({}, o); delete r.shut; return r; }), face: 1 });
  b.region = 'high';
  for (const o of ops) if (o.fill) darkBehind(b, 'x', z, o.c, o.w, o.y, o.h, 1, 0.4);
  // ground floor: closed shutters of grey boards behind iron bars, a door at the west end
  b.region = 'low';
  for (const o of ops) if (o.shut) {
    b.box(o.c - o.w / 2, o.y, z - 0.1, o.c + o.w / 2, o.y + o.h, z + 0.08, 'bathBoards', { bevel: 0.005 });
    for (let i = 1; i < 5; i++) { const xx = o.c - o.w / 2 + (o.w * i) / 5; b.box(xx - 0.012, o.y, z + 0.1, xx + 0.012, o.y + o.h, z + 0.124, 'bathIron', { collide: false, bevel: 0 }); }
    b.box(o.c - o.w / 2 - 0.08, o.y - 0.12, z + 0.15, o.c + o.w / 2 + 0.08, o.y, z + 0.28, 'bathDress', { collide: false, bevel: 0.01 });
  }
  const F = wallFace(b, 'x', z + TF / 2, 1);
  F.box(x0, low, x1, Y0 + 0.5, 0, 0.06, 'bathDress');
  b.region = 'high';
  F.moulding(PROFILES.string, x0, x1, 4.3, 'bathDress');
  F.moulding(PROFILES.cornice, x0, x1, OFF.eaves, 'bathDress');
  coping(b, 'x', z - TF / 2, z + TF / 2, x0, x1, top + 0.08, { th: 0.1 });
  // roof (flat, lead) and the east gable end in brick
  b.box(x0, OFF.eaves - 0.2, OFF.z0, x1, OFF.eaves, z - TF / 2, 'bathLead', { bevel: 0 });
  b.box(x1, low, OFF.z0, x1 + 0.4, top, FR.z, 'bathBrick', { bevel: 0 });
  coping(b, 'z', x1, x1 + 0.4, OFF.z0, FR.z, top + 0.08, { th: 0.1 });
  const wall = { axis: 'x', at: z, t: TF, face: 1, s0: x0, s1: x1, y0: low, y1: top };
  wear.streaksUnder(b, [wear.under(wall, x0, x1, OFF.eaves - 0.15)], { kinds: { drips: 3, wash: 2, rust: 1 }, every: 0.6, len: [0.8, 3.0], wash: true, seed: 91 });
  b.region = 'low';
  wear.damp(b, wall, { count: 8, size: [1.0, 2.0], seed: 92 });
  b.region = 'high';
}

// ------------------------------------------------------------------ the 1958 wave hall
function waveHall(b, rnd) {
  b.region = 'high';
  const { x0, x1, z0, z1, eaves, ridge } = WAVE, xm = (x0 + x1) / 2;
  // north face on the square: concrete frame, a band of strip windows, a glazed gable
  const strip = [];
  for (let c = x0 + 1.95; c < x1 - 1; c += 3.9) strip.push({ c, w: 3.3, y: 5.2, h: 2.6, arch: false, fill: 'window' });
  const low = [{ c: xm, w: 3.0, y: Y0, h: 3.0 }, { c: x0 + 3.9, w: 1.2, y: 0.6, h: 1.0, fill: 'window' }, { c: x1 - 3.9, w: 1.2, y: 0.6, h: 1.0, fill: 'window' }];
  facade(b, { axis: 'x', at: z0 + 0.15, s0: x0 + 0.1, s1: x1, y0: Y0, y1: eaves, t: 0.3, mat: 'bathRender58', openings: [...low, ...strip], face: -1, trim: false });
  for (const o of strip) darkBehind(b, 'x', z0 + 0.15, o.c, o.w, o.y, o.h, -1, 0.6);
  darkBehind(b, 'x', z0 + 0.15, x0 + 3.9, 1.2, 0.6, 1.0, -1, 0.5);
  darkBehind(b, 'x', z0 + 0.15, x1 - 3.9, 1.2, 0.6, 1.0, -1, 0.5);
  // the double door, chained (P4)
  b.region = 'low';
  for (const sx of [-1, 1]) b.box(xm + (sx < 0 ? -1.5 : 0.01), Y0, z0 + 0.1, xm + (sx < 0 ? -0.01 : 1.5), Y0 + 3.0, z0 + 0.16, 'bathIron', { bevel: 0.01 });
  b.box(xm - 0.25, Y0 + 1.1, z0 + 0.06, xm + 0.25, Y0 + 1.16, z0 + 0.1, 'bathBlack', { collide: false, bevel: 0 });
  const F = wallFace(b, 'x', z0, -1);
  for (let s = x0 + 0.1; s <= x1 + 0.01; s += 3.9) {
    b.region = 'low'; F.box(s - 0.2, Y0, s + 0.2, 4.0, 0, 0.12, 'bathRender58');
    b.region = 'high'; F.box(s - 0.2, 4.0, s + 0.2, eaves, 0, 0.12, 'bathRender58');
  }
  F.box(x0 + 0.1, 4.75, x1, 5.05, 0, 0.16, 'bathRender58');
  F.box(x0 + 0.1, eaves - 0.35, x1, eaves, 0, 0.18, 'bathRender58');
  // the glazed gable triangle over the eaves, in concrete mullions
  gableGlass(b, x0 + 0.1, x1, z0 + 0.1, eaves, ridge);
  // east face, plain brick to the eaves; the glass roof; the dark inside under it
  b.box(x1 - 0.3, Y0, z0, x1, eaves, z1, 'bathBrick', { bevel: 0 });
  glassRoof(b, x0, x1, z0, z1, eaves, ridge, rnd);
  b.add(new THREE.PlaneGeometry(x1 - x0 - 0.4, z1 - z0 - 0.4).rotateX(-Math.PI / 2).translate(xm, eaves - 0.6, 0), 'bathDark', { collide: false, proxy: false, shadow: false });
  // the Great Hall's east wall above the wave hall's roof where it meets it
  b.box(T.greatHall.x1 + 0.012, eaves, z0, T.greatHall.x1 + 0.06, TOP_HALL + 0.4, z1, 'bathStone', { bevel: 0 });
  wallFace(b, 'z', T.greatHall.x1 + 0.06, 1).moulding(PROFILES.cornice, z0, z1, TOP_HALL + 0.03, 'bathDress');
  const wall = { axis: 'x', at: z0 + 0.15, t: 0.3, face: -1, s0: x0, s1: x1, y0: Y0, y1: eaves };
  wear.streaksUnder(b, [wear.under(wall, x0, x1, eaves - 0.35), wear.under(wall, x0, x1, 4.75)], { kinds: { drips: 3, rust: 2, wash: 1 }, every: 0.5, len: [0.8, 3.2], wash: true, seed: 95 });
  b.region = 'low';
  wear.damp(b, wall, { count: 6, size: [1.2, 2.2], seed: 96 });
  b.region = 'high';
}
const TOP_HALL = 10.0;

function gableGlass(b, xa, xb, z, y0, y1) {
  const xm = (xa + xb) / 2, half = (xb - xa) / 2;
  const s = new THREE.Shape(); s.moveTo(xa, y0); s.lineTo(xb, y0); s.lineTo(xm, y1); s.closePath();
  const g = new THREE.ShapeGeometry(s).translate(0, 0, z - 0.04);
  b.add(g, 'glass', { collide: false, shadow: false });
  b.add(new THREE.ShapeGeometry(s).translate(0, 0, z + 0.3), 'bathDark', { collide: false, proxy: false, shadow: false });
  for (let x = xa + 1.95; x < xb; x += 1.95) {
    const h = y1 - y0 - (Math.abs(x - xm) / half) * (y1 - y0);
    if (h > 0.1) b.box(x - 0.05, y0, z - 0.12, x + 0.05, y0 + h, z, 'bathRender58', { collide: false, bevel: 0 });
  }
  // the raking edges
  const L = Math.hypot(half, y1 - y0), a = Math.atan2(y1 - y0, half);
  for (const sx of [-1, 1]) {
    const g2 = new THREE.BoxGeometry(L, 0.3, 0.35).rotateZ(sx < 0 ? a : -a).translate(xm + (sx * half) / 2, (y0 + y1) / 2, z - 0.05);
    b.add(g2, 'bathRender58', { collide: false });
  }
  b.solid(xa, y0, z - 0.1, xb, y0 + 0.2, z + 0.1);
}

function glassRoof(b, x0, x1, z0, z1, y0, y1, rnd) {
  const xm = (x0 + x1) / 2, half = (x1 - x0) / 2, bay = 2.6;
  const pos = [], nor = [], uv = [];
  for (const sx of [-1, 1]) {
    const xe = sx < 0 ? x0 : x1, n = new THREE.Vector3(sx * (y1 - y0), half, 0).normalize();
    for (let z = z0; z < z1 - 1e-3; z += bay) {
      const zb = Math.min(z1, z + bay);
      for (let k = 0; k < 4; k++) {
        if (rnd() < 0.12) continue;                        // a pane gone
        const ta = k / 4, tb = (k + 1) / 4;
        const P = (t, zz) => [xe + (xm - xe) * t, y0 + (y1 - y0) * t, zz];
        const q = [P(ta, z), P(tb, z), P(tb, zb), P(ta, zb)];
        const tri = sx < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        for (const i of tri) { pos.push(...q[i]); nor.push(n.x, n.y, n.z); uv.push(q[i][2], (i === 1 || i === 2) ? 1 : 0); }
      }
      // the iron glazing bar up the slope
      b.box(Math.min(xe, xm), y0, z - 0.03, Math.max(xe, xm), y0 + 0.001, z + 0.03, 'bathIron', { collide: false, bevel: 0, shadow: false });
      const L = Math.hypot(half, y1 - y0), g = new THREE.BoxGeometry(L, 0.08, 0.06).rotateZ(sx * -Math.atan2(y1 - y0, half)).translate((xe + xm) / 2, (y0 + y1) / 2 + 0.05, z);
      b.add(g, 'bathIron', { collide: false, shadow: false });
    }
  }
  b.addArrays(new Float32Array(pos), new Float32Array(nor), 'glass', new Float32Array(uv), [1, 1], false, false);
  b.box(xm - 0.15, y1 - 0.05, z0, xm + 0.15, y1 + 0.15, z1, 'bathIron', { collide: false, bevel: 0.01 });
  b.box(x0, y0 - 0.2, z0, x0 + 0.4, y0 + 0.05, z1, 'bathLead', { bevel: 0 });
  b.box(x1 - 0.4, y0 - 0.2, z0, x1, y0 + 0.05, z1, 'bathLead', { bevel: 0 });
  // solid: the two slopes, so nothing falls into the hall
  const c = [];
  for (const sx of [-1, 1]) {
    const xe = sx < 0 ? x0 : x1;
    c.push(xe, y0, z0, xm, y1, z0, xm, y1, z1, xe, y0, z0, xm, y1, z1, xe, y0, z1);
  }
  b.col.push(new Float32Array(c));
}
