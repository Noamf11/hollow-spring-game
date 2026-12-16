// street.parts.js: the pieces Rue Tiède's facades are made of, shared by street.js (the south
// row's fronts, the hotel's brick front) and hotel.js.
//
// Every facade here is a face of a wall made with the kit (wallFace in kit/ornament.js): s runs
// along the wall, y is height, d is out of the wall toward the street. The south row's fronts
// all stand on z = 48.6 and look north (face -1 of a wall along x).
//
// What makes an old facade read as real at eye level, and what these functions add:
//   - a window is never a hole: architrave and sill (the kit's trim), a painted casement with
//     glazing bars, glass, and behind it a room: dark, a little lighter at the top, curtains;
//   - shutters, in the brief's mix: 40 % open flat on the wall, 40 % closed, 10 % hanging from
//     one hinge, 10 % gone (only the pins left);
//   - a shopfront stands proud of the wall: pilasters, a fascia with its name, a stall riser
//     under the window, a recessed door, a display 1 m deep behind the glass, and the iron roll
//     shutter that came down at 18:30 on 23 March 1979.
import * as THREE from 'three';
import { wallFace, PROFILES } from '../kit/ornament.js';
import * as print from '../kit/print.js';
import { rng } from '../../util.js';

// Colours (vertex tints: they multiply the photo). Plaster per house; paint per shopfront.
export const PAINT = {
  ochre: [1.0, 0.82, 0.58], rose: [1.0, 0.76, 0.7], sage: [0.8, 0.88, 0.74], cream: [1.0, 0.94, 0.82],
  grey: [0.82, 0.8, 0.76], buff: [0.96, 0.86, 0.7],
  // shopfront paints (on dark peeling wood: the photo is already dark green-black)
  green: [0.75, 1.0, 0.82], oxblood: [1.25, 0.6, 0.55], navy: [0.7, 0.8, 1.1], black: [0.6, 0.6, 0.6],
  cream2: [2.2, 2.0, 1.7], white: [2.6, 2.5, 2.3], brown: [1.2, 0.95, 0.75], blue: [0.9, 1.2, 1.5],
};
const GOLD = [1.0, 0.78, 0.42];

// A face of the south row: the plane z = at, looking north toward the street.
export const southFace = (b, at = 48.6) => wallFace(b, 'x', at, -1);

// ---------------------------------------------------------------- lettering
// Gilt letters on a fascia or a plate: the print kit's letter sheets (the "Ce soir" board's),
// each placed as a small poster and tinted gold, so a whole sign costs no draw call of its own
// (all paper of one atlas page is one mesh). Without the print atlas (Node tests) nothing is laid.
export function lettering(b, text, { pos, normal = [0, 0, -1], height = 0.22, spacing = 0.1, tint = GOLD, seed = 3 } = {}) {
  if (!print.loaded()) return [];
  const R = rng(seed), N = new THREE.Vector3(...normal).normalize(), up = new THREE.Vector3(0, 1, 0);
  const X = new THREE.Vector3().crossVectors(up, N).normalize();
  // the sign painter's letter sheets have É only; other accents lose theirs (Ô -> O)
  const chars = [...String(text).toUpperCase()].map((c) => (c === 'É' ? c : c.normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
  const sizeOf = (c) => { const s = print.info(print.letterName(c)); return s ? (s.size[0] / s.size[1]) * height : height * 0.5; };
  const widths = chars.map((c) => (c === ' ' ? height * 0.45 : sizeOf(c)));
  const total = widths.reduce((a, w) => a + w + height * spacing, 0) - height * spacing;
  let cx = -total / 2;
  const out = [];
  chars.forEach((c, i) => {
    const w = widths[i];
    if (c !== ' ' && print.info(print.letterName(c))) {
      const p = new THREE.Vector3(...pos).addScaledVector(X, cx + w / 2).addScaledVector(up, (R() - 0.5) * height * 0.03);
      // one letter in twenty has lost its gilt (or fallen): left out
      if (R() > 0.05) out.push(print.poster(b, print.letterName(c), { pos: p.toArray(), normal: N.toArray(), size: [w, height], rot: (R() - 0.5) * 0.02, tint, lift: 0.003 }));
    }
    cx += w + height * spacing;
  });
  return out;
}

// ---------------------------------------------------------------- windows
// The things behind and in a window opening cut in a wall face F (the opening itself is cut by
// the wall's `openings`, its architrave and sill by the kit's trim). c: middle along the wall,
// y0: the sill, w x h. room: true puts a dark room behind (not where a real room of the game
// lies behind the glass). t: the wall's thickness. State of its shutters: 'open' | 'closed' |
// 'hanging' | 'gone' | 'none'. paint: the casement's and shutters' tint. seed: the room's look.
export function windowSet(b, F, { c, y0, w, h, t = 0.6, room = true, shutters = 'none', paint = PAINT.cream2, shutterPaint = PAINT.green, seed = 1, open = false, curtain = true, broken = false }) {
  const R = rng(seed * 7919 + 17);
  const glassD = -t * 0.45;            // the glass sits in the reveal, nearer the room (d negative: into the wall)
  // casement frame and glazing bars (painted timber)
  const fw = 0.055;
  F.box(c - w / 2, y0, c - w / 2 + fw, y0 + h, glassD - 0.03, glassD + 0.03, 'shopWood', { tint: paint });
  F.box(c + w / 2 - fw, y0, c + w / 2, y0 + h, glassD - 0.03, glassD + 0.03, 'shopWood', { tint: paint });
  F.box(c - w / 2, y0, c + w / 2, y0 + 0.07, glassD - 0.04, glassD + 0.04, 'shopWood', { tint: paint });
  F.box(c - w / 2, y0 + h - fw, c + w / 2, y0 + h, glassD - 0.03, glassD + 0.03, 'shopWood', { tint: paint });
  if (!open) {
    F.box(c - 0.02, y0, c + 0.02, y0 + h, glassD - 0.025, glassD + 0.025, 'shopWood', { tint: paint });
    for (const k of [0.36, 0.68]) F.box(c - w / 2, y0 + h * k - 0.015, c + w / 2, y0 + h * k + 0.015, glassD - 0.02, glassD + 0.02, 'shopWood', { tint: paint });
    if (!broken) glassPane(b, F, c, y0 + 0.07, w - 2 * fw, h - fw - 0.07, glassD);
    else {   // one pane of glass left of six
      glassPane(b, F, c - w / 4, y0 + 0.07, w / 2 - fw, h * 0.3, glassD);
    }
  } else {
    // one leaf swung into the room: its edge shows in the opening
    const p = F.P(c - w / 2 + 0.05, y0, glassD - 0.05);
    b.obox(p.x + (w / 4) * 0.5, y0 + h / 2, p.z + (F.f < 0 ? 1 : -1) * w * 0.2, 0.05, h - 0.05, w / 2, 0.9, 'shopWood', { collide: false });
  }
  if (room) {
    // the room: a dark card a metre inside, lighter at the top where the ceiling meets the sky
    const back = -t - 0.9, ww = w + 1.4, top = y0 + h + 0.5, bot = y0 - 0.9;
    const tone = 0.7 + R() * 0.6, warm = R() < 0.2 ? [1.25, 1.0, 0.8] : [1, 1, 1];
    F.box(c - ww / 2, bot, c + ww / 2, top, back - 0.02, back, 'roomDark', { tint: warm.map((k) => k * tone) });
    // a pale ceiling line and a door frame or a wardrobe, so the dark has a shape
    F.box(c - ww / 2, top - 0.25, c + ww / 2, top, back, -t - 0.1, 'roomDark', { tint: [2.2 * tone, 2.0 * tone, 1.8 * tone] });
    if (R() < 0.6) { const s = c + (R() - 0.5) * w; F.box(s - 0.35, bot, s + 0.35, bot + 1.9 + R() * 0.3, back + 0.02, back + 0.45, 'roomDark', { tint: [0.55, 0.5, 0.45] }); }
    if (curtain && R() < 0.75) {
      // curtains: lace or cotton, drawn back to the sides or half across
      const col = [[2.4, 2.3, 2.0], [2.0, 1.7, 1.4], [1.6, 1.9, 1.6], [2.2, 1.6, 1.5]][Math.floor(R() * 4)];
      const cw = w * (0.25 + R() * 0.25), d = glassD - 0.12;
      F.box(c - w / 2, y0 - 0.05, c - w / 2 + cw, y0 + h, d - 0.015, d, 'curtain', { tint: col, shadow: false });
      if (R() < 0.8) F.box(c + w / 2 - cw * (0.7 + R() * 0.6), y0 - 0.05, c + w / 2, y0 + h, d - 0.015, d, 'curtain', { tint: col, shadow: false });
    }
  }
  if (shutters !== 'none') shutterPair(b, F, { c, y0, w, h, state: shutters, paint: shutterPaint, R });
}

function glassPane(b, F, c, y0, w, h, d) {
  const p = F.P(c, y0 + h / 2, d);
  b.shape(new THREE.PlaneGeometry(w, h), 'glass', { pos: [p.x, p.y, p.z], rot: [0, F.axis === 'x' ? 0 : Math.PI / 2, 0], uv: 'keep', proxy: false, shadow: false });
}

// Louvred shutters on the face, either side of the opening.
function shutterPair(b, F, { c, y0, w, h, state, paint, R }) {
  const lw = w / 2 + 0.03, th = 0.04;
  const leaf = (s0, s1, d0, opts = {}) => {
    F.box(s0, y0, s1, y0 + h, d0, d0 + th, 'shopWood', Object.assign({ tint: paint }, opts));
    // louvres: thin rails catching the light
    for (let k = 1; k < 6; k++) F.box(s0 + 0.04, y0 + (h * k) / 6 - 0.012, s1 - 0.04, y0 + (h * k) / 6 + 0.012, d0 + th, d0 + th + 0.012, 'shopWood', { tint: paint });
  };
  if (state === 'open') { leaf(c - w / 2 - 0.1 - lw, c - w / 2 - 0.1, 0.0); leaf(c + w / 2 + 0.1, c + w / 2 + 0.1 + lw, 0.0); }
  else if (state === 'closed') { leaf(c - w / 2, c, 0.005); leaf(c, c + w / 2, 0.005); }
  else if (state === 'hanging') {
    leaf(c - w / 2 - 0.1 - lw, c - w / 2 - 0.1, 0.0);
    // the other hangs from its top hinge, swung out and twisted
    const p = F.P(c + w / 2 + 0.1 + lw / 2, y0 + h / 2 - 0.15, 0.18);
    b.shape(new THREE.BoxGeometry(lw, h, th), 'shopWood', { pos: [p.x, p.y, p.z], rot: [0.25, 0.45, -0.22], tint: paint });
  } else {
    // gone: only the iron hinge pins remain
    for (const s of [c - w / 2 - 0.06, c + w / 2 + 0.06]) for (const y of [y0 + 0.2, y0 + h - 0.2]) F.box(s - 0.02, y - 0.02, s + 0.02, y + 0.02, 0, 0.05, 'ironGreen', {});
  }
}

// Picks a shutter state the way the brief says they fall: 40 / 40 / 10 / 10.
export function shutterState(R) { const r = R(); return r < 0.4 ? 'open' : r < 0.8 ? 'closed' : r < 0.9 ? 'hanging' : 'gone'; }

// ---------------------------------------------------------------- shopfronts
// A shopfront on face F between s0 and s1, its sidewalk at y0, h tall (to the top of the
// fascia). The wall must have an opening from s0 + 0.35 to s1 - 0.35, `open` high, for it.
//   name: the fascia's lettering; paint: its tint; door: 'left' | 'right' (which side the door is);
//   shutter: 'down' | 'half' | 'up' (the roll shutter); display(b, box): fills the window display,
//   box = { x0, x1, y, z0, z1 } in world metres; floor: the shop's floor height.
export function shopfront(b, F, { s0, s1, y0, floor = y0 + 0.15, h = 4.4, open = 3.5, name = '', paint = PAINT.green, door = 'right', shutter = 'down', display = null, seed = 1, sub = '' }) {
  const ps = 0.34;                        // pilaster width
  const o0 = s0 + 0.35, o1 = s1 - 0.35;   // the opening in the wall
  const dw = 1.1;                         // door width
  const ds0 = door === 'right' ? o1 - dw : o0, ds1 = ds0 + dw;
  const w0 = door === 'right' ? o0 : ds1, w1 = door === 'right' ? ds0 : o1;   // the display window
  const riser = floor + 0.55, win = floor + open - 0.6;    // stall riser top, transom
  const tint = paint;
  // pilasters with a plinth block and a console bracket under the fascia's ends
  for (const s of [s0 + 0.02, s1 - ps - 0.02]) {
    F.box(s, y0 - 0.1, s + ps, y0 + h - 0.75, 0, 0.12, 'shopWood', { tint });
    F.box(s - 0.03, y0 - 0.1, s + ps + 0.03, y0 + 0.4, 0, 0.16, 'dressStone');
    F.box(s - 0.02, y0 + h - 1.15, s + ps + 0.02, y0 + h - 0.75, 0, 0.22, 'shopWood', { tint, bevel: 0.03 });
  }
  // the fascia: a deep board under a little cornice, the name in gilt
  const fy0 = y0 + h - 0.75, fy1 = y0 + h;
  F.box(s0, fy0, s1, fy1, 0, 0.18, 'shopWood', { tint });
  F.moulding(PROFILES.string, s0 - 0.05, s1 + 0.05, fy1, 'shopWood', { tint });
  F.box(s0 + 0.12, fy0 + 0.1, s1 - 0.12, fy1 - 0.1, 0.18, 0.2, 'enamel', { tint: [0.06, 0.07, 0.065] });
  if (name) { const p = F.P((s0 + s1) / 2, (fy0 + fy1) / 2, 0.205); lettering(b, name, { pos: p.toArray(), normal: F.n.toArray(), height: 0.3, seed }); }
  // the opening's surround: stall riser, mullions, transom, the window's glass
  F.box(w0, y0 - 0.1, w1, riser, -0.05, 0.08, 'shopWood', { tint });
  F.box(w0, riser - 0.04, w1, riser + 0.06, -0.08, 0.12, 'shopWood', { tint, bevel: 0.02 });
  F.box(o0, win, o1, win + 0.1, -0.1, 0.06, 'shopWood', { tint });
  F.box(o0, win + 0.1, o1, floor + open, -0.3, -0.25, 'roomDark', { tint: [0.6, 0.55, 0.5] });
  if (w1 - w0 > 2.2) { const m = (w0 + w1) / 2; F.box(m - 0.04, riser, m + 0.04, win, -0.06, 0.04, 'shopWood', { tint }); }
  F.box(door === 'right' ? w1 - 0.06 : w0, riser, door === 'right' ? w1 : w0 + 0.06, win, -0.08, 0.06, 'shopWood', { tint });
  glassPane(b, F, (w0 + w1) / 2, riser + 0.06, w1 - w0, win - riser - 0.06, -0.02);
  // the transom light over the door and window (dusty glass)
  glassPane(b, F, (o0 + o1) / 2, win + 0.1, o1 - o0, floor + open - win - 0.1, -0.2);
  // the display box behind the glass, a metre deep: floor, back, sides, top
  const back = -1.15;
  F.box(w0, y0 - 0.1, w1, riser, -0.05, back, 'roomDark', { tint: [0.5, 0.45, 0.4] });
  F.box(w0, riser, w1, riser + 0.02, -0.06, back, 'display', { tint: [0.9, 0.8, 0.7] });
  F.box(w0, riser, w1, win, back, back - 0.05, 'shopWood', { tint: tint.map((k) => k * 0.7) });
  for (const s of [w0, w1]) F.box(s - 0.03, riser, s + 0.03, win, -0.06, back, 'shopWood', { tint });
  b.solid(...boxOf(F, w0, y0 - 0.1, w1, win, 0.08, -0.06));
  if (display) {
    const a = F.P(w0 + 0.1, riser + 0.02, -0.15), c = F.P(w1 - 0.1, riser + 0.02, back + 0.08);
    display(b, { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), y: riser + 0.02, z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z), seed });
  }
  // the door: recessed in the reveal, panelled below, glazed above, a brass handle
  const dd = -0.45;
  F.box(ds0, floor, ds1, floor + 0.02, 0, dd, 'dressStone');                 // the step / threshold
  if (floor > y0 + 0.02) F.box(ds0, y0 - 0.1, ds1, floor, 0, 0.25, 'dressStone');
  F.box(ds0 + 0.04, floor, ds1 - 0.04, win, dd - 0.05, dd, 'shopWood', { tint });
  F.box(ds0 + 0.14, floor + 1.15, ds1 - 0.14, win - 0.14, dd + 0.002, dd + 0.004, 'roomDark', { tint: [0.35, 0.32, 0.3] });
  glassPane(b, F, (ds0 + ds1) / 2, floor + 1.15, dw - 0.3, win - floor - 1.29, dd + 0.012);
  const hp = F.P(door === 'right' ? ds0 + 0.12 : ds1 - 0.12, floor + 1.05, dd + 0.05);
  b.cyl(hp.x, hp.y - 0.02, hp.z, 0.018, 0.12, 'brass', { seg: 8, collide: false });
  b.solid(...boxOf(F, ds0, floor, ds1, win, dd, dd - 0.06));
  if (sub) { const p = F.P((ds0 + ds1) / 2, floor + 1.7, dd + 0.015); lettering(b, sub, { pos: p.toArray(), normal: F.n.toArray(), height: 0.07, tint: [1.6, 1.5, 1.3], seed: seed + 5 }); }
  // the roll shutter: its box under the fascia always; the curtain of slats down, half, or up
  F.box(o0 - 0.05, win + 0.12, o1 + 0.05, fy0, 0.02, 0.2, 'rollShutter', { bevel: 0.03 });
  const sTop = win + 0.12, sBot = shutter === 'down' ? y0 - 0.02 : shutter === 'half' ? floor + 1.55 : sTop - 0.15;
  F.box(o0, sBot, o1, sTop, 0.03, 0.08, 'rollShutter', { bevel: 0 });
  F.box(o0, sBot - 0.05, o1, sBot + 0.03, 0.02, 0.1, 'ironGreen', { bevel: 0.01 });   // the bottom bar, with its lock
  for (const s of [o0 - 0.04, o1]) F.box(s, y0, s + 0.04, sTop, 0.02, 0.11, 'ironGreen', {});   // the guide channels
  if (shutter === 'down') b.solid(...boxOf(F, o0, y0 - 0.1, o1, sTop, 0.1, 0.02));
  return { door: [ds0, ds1], window: [w0, w1], floor, top: win };
}

// [x0, y0, z0, x1, y1, z1] of a block on face F (for b.solid)
export function boxOf(F, s0, y0, s1, y1, d0, d1) {
  const a = F.P(s0, y0, d0), c = F.P(s1, y1, d1);
  return [Math.min(a.x, c.x), y0, Math.min(a.z, c.z), Math.max(a.x, c.x), y1, Math.max(a.z, c.z)];
}

// ---------------------------------------------------------------- the rest of a facade
// Plinth, string courses, cornice, gutter and downpipes on face F between s0 and s1.
//   plinthY: the top of the plinth; floors: heights of the string courses; eaves: the cornice's
//   foot; pipes: where downpipes run (s values). mat: the dressings' material.
export function dressFacade(b, F, { s0, s1, base, plinthY, floors = [], eaves, pipes = [], mat = 'dressStone', tint = null, cornice = PROFILES.cornice }) {
  F.box(s0, base, s1, plinthY, 0, 0.07, mat, { tint });
  F.moulding(PROFILES.string, s0, s1, plinthY, mat, { tint });
  for (const y of floors) F.box(s0, y - 0.08, s1, y + 0.12, 0, 0.09, mat, { tint });
  F.moulding(cornice, s0 - 0.02, s1 + 0.02, eaves, mat, { tint });
  // the gutter: a half-round zinc channel on the cornice, a downpipe with its hopper head
  const gy = eaves + 0.38;
  const g0 = F.P(s0, gy, 0.42), g1 = F.P(s1, gy, 0.42);
  b.shape(new THREE.CylinderGeometry(0.075, 0.075, Math.abs(s1 - s0), 10, 1, true, 0, Math.PI), 'zinc', { pos: [(g0.x + g1.x) / 2, gy, (g0.z + g1.z) / 2], rot: [Math.PI, 0, Math.PI / 2], uv: 'keep', proxy: false });
  for (const s of pipes) {
    const p = F.P(s, 0, 0.1);
    b.cyl(p.x, base, p.z, 0.05, gy - base, 'zinc', { seg: 10, collide: false });
    b.box(p.x - 0.11, gy - 0.35, p.z - 0.11, p.x + 0.11, gy - 0.05, p.z + 0.11, 'zinc', { collide: false });
    // the shoe at the foot, and the stain the overflowing pipe drew down the wall beside it
    b.box(p.x - 0.07, base, p.z - 0.07, p.x + 0.07, base + 0.12, p.z + 0.07, 'zinc', { collide: false });
  }
}

// A pitched roof over a building of the south row: from the eaves at the facade up to a ridge
// `run` metres back, then down again. Slates, a ridge capping and a chimney or two.
export function roof(b, { x0, x1, z, eaves, rise = 4.0, run = 7.0, chimneys = [], R }) {
  const zr = z + run, top = eaves + rise;
  const quad = (a, c, d, e, mat) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...c, ...d, ...a, ...d, ...e], 3));
    g.computeVertexNormals();
    b.add(g, mat, { collide: true });
  };
  // front slope (faces north and up) and back slope; the overhang starts 0.45 out over the cornice
  quad([x0, eaves + 0.3, z - 0.45], [x0, top, zr], [x1, top, zr], [x1, eaves + 0.3, z - 0.45], 'slate');
  quad([x1, eaves + 0.3, zr + run], [x1, top, zr], [x0, top, zr], [x0, eaves + 0.3, zr + run], 'slate');
  b.box(x0, top - 0.06, zr - 0.12, x1, top + 0.1, zr + 0.12, 'zinc', { collide: false });
  for (const x of chimneys) {
    const cz = zr + 0.6, h = 1.8 + R() * 0.6;
    b.box(x - 0.45, top - 1.0, cz - 0.35, x + 0.45, top + h, cz + 0.35, 'brickRed');
    b.box(x - 0.5, top + h, cz - 0.4, x + 0.5, top + h + 0.12, cz + 0.4, 'dressStone', { collide: false });
    for (let i = 0; i < 2 + Math.floor(R() * 2); i++) b.cyl(x - 0.25 + i * 0.25, top + h + 0.12, cz, 0.08, 0.4 + R() * 0.2, 'brickRed', { seg: 8, collide: false, rTop: 0.07 });
  }
  return top;
}
