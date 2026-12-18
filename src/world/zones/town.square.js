// town.square.js: the square itself, "Place du Kursaal" (docs/town.md section 1). Everything here
// is built with the kit into zone `town`; town.js assembles the zone, town.play.js adds what you
// can do. Every number comes from town.layout.js (T), so the parts built by others meet these.
//
// What it tells, at eye level:
//   the paving of granite setts in fans, sunk into a warm, steaming low corner in the south-east;
//   the bandstand in the middle with Inès's music stand and violin case (the only present-day
//   things on the square), seven cast-iron benches round it;
//   the buvette, the glass spring pavilion by the Kursaal's steps, locked since 1979, its counter,
//   brass tap, 40 numbered cups, the loose grating, the hatch in the floor and its shaft;
//   the Lyre Fountain, overflowing for 47 years, its travertine skirt running over the tram rails
//   into the low corner;
//   tram no. 12, cream and oxblood, stranded at the stop with its doors open and the snapped wire
//   lying across its roof; the stop with its clock at 21:47;
//   the restoration scaffold in front of the café (the way up onto the roofs);
//   six plane trees 25 m tall, the lamp posts, the advertising column with the closure notice,
//   the transformer kiosk drowned at 21:47, drains and manholes, and what the audience dropped.
//
// Cells: b.region 'low' (below 4 m) and 'high' (roofs, domes, tree crowns): see town.js.
import * as THREE from 'three';
import { T } from './town.layout.js';
import { lathe, merge } from '../kit/geom.js';
import { rng, clamp, smoothstep } from '../../util.js';
import * as print from '../kit/print.js';
import { signUV } from './town.mats.js';

const Y = T.y.street;                 // -0.9: the paving
const UP = [0, 1, 0];
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const M4 = () => new THREE.Matrix4();
const at = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), ry), v3(s, s, s));

// The ground height of the square at (x, z): the paving, sunk in the low corner (to -1.30 at its
// deepest point, (22, -27)). Used by the paving, the rails and the things lying on the ground.
export function groundAt(x, z) {
  const L = T.lowCorner;
  if (x <= L.x0 || x >= L.x1 || z <= L.z0) return Y;
  const ex = Math.min(x - L.x0, L.x1 - x), ez = Math.min(z - L.z0, 40);
  const edge = smoothstep(0, 4.5, ex) * smoothstep(0, 4.5, ez);
  const d = Math.hypot((x - L.deep[0]) / 11, (z - L.deep[1]) / 7.5);
  const bowl = clamp(1 - d * d * 0.55, 0, 1);
  // (the fountain's basin stands on firm ground: the sinking stops 1 m short of its rim)
  const F = T.fountain, keep = smoothstep(F.r + F.rim + 0.3, F.r + F.rim + 2.5, Math.hypot(x - F.c[0], z - F.c[1]));
  return Y + (L.y - Y) * edge * keep * (0.35 + 0.65 * bowl);
}

export function buildSquare(b) {
  const rnd = rng(1912);
  ground(b, rnd);
  kursaalSide(b, rnd);
  perron(b);
  bandstand(b, rnd);
  buvette(b, rnd);
  fountain(b, rnd);
  tram(b, rnd);
  tramStop(b, rnd);
  overhead(b);
  scaffold(b, rnd);
  trees(b, rnd);
  lampPosts(b);
  furniture(b, rnd);
  litter(b, rnd);
  setup(b);
}

// ---------------------------------------------------------------- the paving and the low corner
function ground(b, rnd) {
  const P = T.paving, L = T.lowCorner, F = T.fountain, B = T.buvette;
  const circle = (cx, cz, r, n = 28) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cz - Math.sin(a) * r]; });
  // The square's paving: granite setts. The first 2 m by the Kursaal keep the forecourt's setts,
  // so the seam there is only the old curb. Holes: the fountain's basin, the buvette, the low corner.
  const holes = [circle(F.c[0], F.c[1], F.r + 0.02, 40), circle(B.c[0], B.c[1], B.r + 0.05, 32)];
  const wetAt = (x, z) => clamp(1 - Math.hypot(x - F.c[0], z - F.c[1]) / 9, 0, 1) * 0.6;
  // (the outline goes round the low corner, which is a dish of its own below; the fountain's
  // basin reaches into it, so the dish skips the basin's circle)
  const outline = [[P.x0, P.z0 + 2], [P.x1, P.z0 + 2], [P.x1, P.z1], [L.x1, P.z1], [L.x1, L.z0], [L.x0, L.z0], [L.x0, P.z1], [P.x0, P.z1]];
  const s = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  let g = new THREE.ShapeGeometry(s, 24).rotateX(-Math.PI / 2).translate(0, Y, 0).toNonIndexed();
  const wet = new Float32Array(g.attributes.position.count);
  for (let i = 0; i < wet.length; i++) wet[i] = wetAt(g.attributes.position.getX(i), g.attributes.position.getZ(i));
  b.add(g, 'sett', { collide: true, wet });
  b.rect(-16, P.z0, 16, P.z0 + 2, Y, 'cobbleSet', { wet: 0.15 });
  b.rect(P.x0, P.z0, -16, P.z0 + 2, Y, 'sett');
  b.rect(16, P.z0, P.x1, P.z0 + 2, Y, 'sett');
  // (not across the buvette's hatch: the shaft under it runs through this strip)
  { const H = T.buvette.hatch, hx0 = H.pos[0] - H.w / 2 - 0.05, hx1 = H.pos[0] + H.w / 2 + 0.05;
    b.solid(P.x0, Y - 0.5, P.z0, hx0, Y, P.z0 + 2); b.solid(hx1, Y - 0.5, P.z0, P.x1, Y, P.z0 + 2);
    b.solid(hx0, Y - 0.5, P.z0, hx1, Y, H.pos[2] - H.w / 2 - 0.05); b.solid(hx0, Y - 0.5, H.pos[2] + H.w / 2 + 0.05, hx1, Y, P.z0 + 2); }
  // The colonnade's walk, Rue du Parc and the yards are the shops' (town.shops.js); under them a
  // floor of last resort, so the square never ends in a fall to nothing.
  b.solid(-58, Y - 0.6, -50, P.x0, Y - 0.02, -22.6);

  // The low corner: the ground sank where the spring's water ran under it. A dish of the same
  // setts, wet and green, down to -1.30, holding warm water at -1.02.
  const nx = 48, nz = 23, gx = (L.x1 - L.x0) / nx, gz = (P.z1 - L.z0) / nz;
  const pos = [], wets = [];
  const hAt = (x, z) => groundAt(x, z);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x0 = L.x0 + i * gx, x1 = x0 + gx, z0 = L.z0 + j * gz, z1 = z0 + gz;
    if (Math.hypot(x0 + gx / 2 - F.c[0], z0 + gz / 2 - F.c[1]) < F.r + 0.25) continue;      // under the fountain's rim
    const q = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x, hAt(x, z), z]);
    for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(...q[k]); wets.push(clamp((Y - q[k][1]) / 0.12, 0, 1)); }
  }
  const dish = new THREE.BufferGeometry(); dish.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); dish.computeVertexNormals();
  b.add(dish, 'sett', { collide: true, wet: new Float32Array(wets) });
  b.water({ id: 'lowCorner', x0: L.x0 + 1, z0: F.c[1] + F.r + F.rim + 0.2, x1: L.x1 - 1, z1: P.z1 - 0.1, floorY: L.y, level: L.water, fullLevel: L.water,
    emptyLevel: L.y - 0.05, caustics: 0.9, warm: true, murk: 0.12, leaves: 26 });
  // green mats in the runnels, grass over the rest of the corner, moss along the dish's rim
  for (let k = 0; k < 40; k++) {
    const x = L.x0 + 1 + rnd() * (L.x1 - L.x0 - 2), z = L.z0 + 0.6 + rnd() * (P.z1 - L.z0 - 1);
    const y = hAt(x, z);
    if (y > L.water + 0.02) b.decal([x, y, z], UP, 0.6 + rnd() * 1.6, 0.6 + rnd() * 1.6, [2, 0], { rot: rnd() * 6 });
  }
  grassTufts(b, rnd, 90, (x, z) => hAt(x, z) > L.water + 0.01, [L.x0 + 0.3, L.z0 + 0.3, L.x1 - 0.3, P.z1 - 0.3], hAt);

  // Drains (iron gratings) and manhole covers with the town crest (a lyre), flush in the setts.
  const grate = b.cached('tDrain', () => merge([...Array.from({ length: 7 }, (_, i) => new THREE.BoxGeometry(0.03, 0.012, 0.36).translate(-0.18 + i * 0.06, 0.006, 0)), new THREE.BoxGeometry(0.42, 0.012, 0.03).translate(0, 0.006, -0.19), new THREE.BoxGeometry(0.42, 0.012, 0.03).translate(0, 0.006, 0.19)]));
  for (const [x, z] of [[-6, -29.5], [6, -29.5], [-20, -36], [9, -38], [33, -40], [-28, -26], [2, -49]]) {
    b.inst(grate, 'ironBlack', at(x, Y, z, rnd()), { shadow: false });
    b.decal([x, Y, z], UP, 1.0, 1.0, [1, 1], { rot: rnd() * 6 });           // the damp round it
  }
  const cover = b.cached('tManhole', () => { const g = new THREE.CylinderGeometry(0.33, 0.34, 0.025, 24); g.translate(0, 0.004, 0); return g; });
  const crest = b.cached('tManholeRing', () => new THREE.TorusGeometry(0.2, 0.018, 4, 24).rotateX(Math.PI / 2).translate(0, 0.02, 0));
  for (const [x, z] of [[-12, -44], [14, -32.2], [-2, -30.5], [28, -46.5], [-26, -40]]) {
    const y = groundAt(x, z);
    b.inst(cover, 'ironBlack', at(x, y, z), { shadow: false }); b.inst(crest, 'ironBlack', at(x, y, z), { shadow: false });
  }
  // Wear: the walking lines (Kursaal steps to the perron, round the bandstand), grime and leaves
  // in the corners, the damp round the fountain.
  for (let k = 0; k < 26; k++) {
    const t = rnd(), x = (rnd() - 0.5) * 3, z = -50 + t * 23;
    b.decal([x, Y, z], UP, 1.6 + rnd(), 1.8 + rnd() * 1.5, [1, 0], { rot: rnd() * 0.4 });
  }
  for (let k = 0; k < 34; k++) {
    const x = -31 + rnd() * 82, z = -49.5 + rnd() * 26;
    if (Math.hypot(x - F.c[0], z - F.c[1]) < 6 || Math.hypot(x - B.c[0], z - B.c[1]) < 4 || (x > L.x0 && z > L.z0)) continue;
    b.decal([x, Y, z], UP, 1.2 + rnd() * 2.5, 1.2 + rnd() * 2.5, rnd() < 0.55 ? [3, 0] : [1, 1], { rot: rnd() * 6 });
  }
}

// Little clumps of grass in the paving joints and over the low corner: two crossed cards each,
// drawn with the leaf picture's green (no shadow, not solid).
function grassTufts(b, rnd, n, ok, [x0, z0, x1, z1], hAt = () => Y) {
  const tuft = b.cached('tTuft', () => {
    const a = new THREE.PlaneGeometry(0.34, 0.2).translate(0, 0.1, 0), c = a.clone().rotateY(Math.PI / 2);
    return merge([a, c]);
  });
  for (let i = 0; i < n; i++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    if (!ok(x, z)) continue;
    b.inst(tuft, 'grass', at(x, hAt(x, z), z, rnd() * 3, 0.6 + rnd() * 0.9), { shadow: false });
  }
}

// ---------------------------------------------------------------- the Kursaal's side of the square
// The Kursaal's forecourt (kursaal.front.js) ends at z -50 with its curb and bollards: those stay.
// Beside it, the Kursaal gardens behind a stone plinth and a 1.9 m spear-top railing, with
// chained gates; overgrown, not to be entered.
function kursaalSide(b, rnd) {
  const G = T.gardens, z = T.forecourt.z;
  const runs = [
    [[-G.x, G.z1], [G.westTo, G.z1]], [[G.x, G.z1], [G.eastTo, G.z1]],          // along z -50
    [[-G.x, G.z0], [-G.x, G.z1]], [[G.x, G.z0], [G.x, G.z1]],                     // along x +-16.6
  ];
  // (830 of them: four-sided bars, open ends, a collar and a spearhead: 20 triangles each)
  const spear = b.cached('tSpear', () => merge([new THREE.CylinderGeometry(0.011, 0.011, G.h - 0.12, 4, 1, true).translate(0, (G.h - 0.12) / 2 + 0.12, 0),
    new THREE.ConeGeometry(0.03, 0.13, 4, 1, true).translate(0, G.h + 0.04, 0), new THREE.CylinderGeometry(0.02, 0.02, 0.05, 4, 1, true).translate(0, G.h - 0.04, 0)]));
  const post = b.cached('tRailPost', () => merge([new THREE.BoxGeometry(0.09, G.h + 0.1, 0.09).translate(0, (G.h + 0.1) / 2, 0), new THREE.SphereGeometry(0.07, 10, 6).translate(0, G.h + 0.16, 0)]));
  for (const [[ax, az], [cx, cz]] of runs) {
    const len = Math.hypot(cx - ax, cz - az), dx = (cx - ax) / len, dz = (cz - az) / len, rot = Math.atan2(-dz, dx);
    const px = -dz, pz = dx;
    // the plinth: 0.45 m of cream stone, a coping on it
    const mx = Math.min(ax, cx) - Math.abs(px) * 0.25, Mx = Math.max(ax, cx) + Math.abs(px) * 0.25;
    const mz = Math.min(az, cz) - Math.abs(pz) * 0.25, Mz = Math.max(az, cz) + Math.abs(pz) * 0.25;
    b.box(mx, Y, mz, Mx, Y + 0.42, Mz, 'sandstoneWorn', { bevel: 0.02 });
    b.box(mx - Math.abs(px) * 0.04, Y + 0.42, mz - Math.abs(pz) * 0.04, Mx + Math.abs(px) * 0.04, Y + 0.5, Mz + Math.abs(pz) * 0.04, 'sandstone', { bevel: 0.015, collide: false });
    b.solid(mx, Y, mz, Mx, Y + 0.5 + G.h, Mz);          // too high to climb (the gardens stay scenery)
    // bars every 12 cm, a post every 2.4 m, top and bottom rails
    const n = Math.floor(len / 0.12);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = ax + (cx - ax) * t, zz = az + (cz - az) * t;
      if (i % 20 === 0) b.inst(post, 'ironGreen', at(x, Y + 0.5, zz, rot));
      else b.inst(spear, 'ironGreen', at(x, Y + 0.5, zz, rot), { shadow: true });
    }
    for (const hy of [0.18, G.h - 0.15]) b.obox((ax + cx) / 2, Y + 0.5 + hy, (az + cz) / 2, len, 0.035, 0.03, rot, 'ironGreen', { collide: false, bevel: 0 });
    // the gardens behind: a dark wall of overgrown shrubs and young trees, only looked into
    for (let k = 0; k < len / 3; k++) {
      const t = (k + rnd() * 0.6) / (len / 3), x = ax + (cx - ax) * t, zz = az + (cz - az) * t;
      const side = (ax === cx ? (ax < 0 ? -1 : 1) : 0), back = ax === cx ? [side * (1.6 + rnd() * 2.5), 0] : [0, -(1.6 + rnd() * 2.5)];
      shrub(b, rnd, x + back[0], zz + back[1], 1.6 + rnd() * 2.2);
    }
  }
  // the chained gates: double leaves in the z -50 runs, a chain and padlock through them
  for (const gx of [-24, 25]) {
    for (const s of [-1, 1]) b.box(gx + s * 0.9 - 0.1, Y, z - 0.12, gx + s * 0.9 + 0.1, Y + 2.6, z + 0.12, 'sandstone', { bevel: 0.02 });
    b.sphere(gx - 0.9, Y + 2.75, z, 0.16, 'sandstone'); b.sphere(gx + 0.9, Y + 2.75, z, 0.16, 'sandstone');
    b.cyl(gx, Y + 1.0, z + 0.05, 0.05, 0.12, 'ironBlack', { seg: 8, collide: false });
  }
  // the Kursaal's street sign on the gate pier, and grass along the plinths
  sign(b, 'street', [-24.95, Y + 2.1, z + 0.13], [0, 0, 1], 0.9, 0.225);
  grassTufts(b, rnd, 60, () => true, [-32, -49.9, 34, -49.2]);
}

// A clump of overgrown garden shrub (buddleia, laurel, bramble): a few leaf cards round a centre.
function shrub(b, rnd, x, z, h) {
  const card = b.cached('tShrubCard', () => new THREE.PlaneGeometry(1.6, 1.4));
  for (let i = 0; i < 4; i++) {
    const m = M4().compose(v3(x + (rnd() - 0.5) * 0.8, Y + h * (0.35 + 0.5 * rnd()), z + (rnd() - 0.5) * 0.8),
      new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.6, rnd() * 3.14, (rnd() - 0.5) * 0.4)), v3(h * 0.7, h * 0.75, 1));
    b.inst(card, 'planeLeaves', m, { shadow: true });
  }
}

// ---------------------------------------------------------------- the perron at the north door
// In front of the Great Hall's north door: a stone landing at the dais's level (0.45) and eight
// steps down to the square. The door itself is the hall's (greatHall.play.js); the threshold under
// the door's sill, inside the wall's thickness, is laid here too.
function perron(b) {
  const P = T.perron, S = P.steps, W = 0.5, cap = 0.35;
  // The flight and the landing are one piece of stone (the stairs' "solid" outline), 0.5 m wider
  // each side than the walk, and the cheek walls stand ON that margin, following the steps. Built
  // as stacked boxes, every riser and the cheeks' inner faces were mostly hidden inside another
  // box, and the baked light (6 pixels a metre here) smeared that hidden black over the visible
  // strips: dark risers and a black cheek wall in the first view of the game.
  b.stairs({ x: 0, y: Y, z: S.z0, dir: '+z', steps: S.n, rise: S.rise, run: S.going, w: P.x1 - P.x0 + 2 * W, mat: 'sandstone',
    nosing: false, solid: true, landing: P.z1 - (S.z0 + S.n * S.going + 0.02) });
  b.solid(P.x0 - W, Y, P.z0, P.x1 + W, Y + S.n * S.rise, P.z1);
  b.box(-1.5, 0, -22.6, 1.5, P.y, -22.0, 'sandstone', { bevel: 0.01 });               // the threshold in the doorway
  // rounded noses between the cheeks (the line of light that makes a stair read)
  for (let i = 0; i < S.n; i++) {
    const zf = S.z0 + i * S.going, top = Y + (i + 1) * S.rise;
    b.box(P.x0, top - 0.035, zf - 0.025, P.x1, top + 0.004, zf + 0.03, 'sandstone', { collide: false, bevel: 0.012, shadow: false });
  }
  // the cheeks: their foot is the steps' outline, their top runs 0.35 m above the noses and then
  // level along the landing; a coping stone on top (the two perron lamps are in lampPosts)
  const zL = S.z0 + (S.n - 1) * S.going, yT = (z) => Y + S.rise + cap + (Math.min(z, zL) - S.z0) * (S.rise / S.going);
  const foot = [[S.z0, Y + S.rise]];
  for (let i = 1; i < S.n; i++) { const zr = S.z0 + i * S.going; foot.push([zr, Y + i * S.rise], [zr, Y + (i + 1) * S.rise]); }
  foot.push([P.z1, Y + S.n * S.rise]);
  const prism = (pts, x0, x1) => {   // an outline in (z, y), stood between x0 and x1
    const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
    return new THREE.ExtrudeGeometry(sh, { depth: x1 - x0, bevelEnabled: false })
      .applyMatrix4(new THREE.Matrix4().makeBasis(v3(0, 0, -1), v3(0, 1, 0), v3(1, 0, 0)).setPosition(x0, 0, 0));
  };
  const zc = S.z0 - 0.04, coping = [[zc, yT(S.z0) - 0.04 * (S.rise / S.going)], [zL, yT(zL)], [P.z1, yT(zL)], [P.z1, yT(zL) + 0.1], [zL, yT(zL) + 0.1], [zc, yT(S.z0) - 0.04 * (S.rise / S.going) + 0.1]];
  for (const s of [-1, 1]) {
    const xa = Math.min(s * P.x1, s * (P.x1 + W)), xb = Math.max(s * P.x1, s * (P.x1 + W));
    b.add(prism([...foot, [P.z1, yT(zL)], [zL, yT(zL)], [S.z0, yT(S.z0)]], xa, xb), 'sandstoneWorn');
    b.add(prism(coping, xa - 0.04, xb + 0.04), 'sandstone', { collide: false });
  }
  // leaves blown into the steps' corners, moss in the joints
  const rnd = rng(23);
  for (let i = 0; i < S.n; i++) for (const s of [-1, 1]) {
    const z = S.z0 + (i + 0.5) * S.going, top = Y + (i + 1) * S.rise;
    b.decal([s * (P.x1 - 0.4 - rnd() * 0.5), top, z], UP, 0.8, S.going * 0.9, rnd() < 0.5 ? [3, 0] : [2, 0], { rot: rnd() < 0.5 ? 0 : Math.PI });
  }
}

// ---------------------------------------------------------------- the bandstand
function bandstand(b, rnd) {
  const B = T.bandstand, [cx, cz] = B.c, ap = B.r, R8 = ap / Math.cos(Math.PI / 8), fl = B.floor;
  const oct = (r, y0, h, mat, opts = {}) => b.add(new THREE.CylinderGeometry(r, r, h, 8, 1, false, Math.PI / 8).translate(cx, y0 + h / 2, cz), mat, { uv: 'box', ...opts });
  // plinth of worn stone, a coping, the boards
  oct(R8, Y, fl - 0.08 - Y, 'sandstoneWorn');
  oct(R8 + 0.06, fl - 0.08, 0.06, 'sandstone', { collide: false });
  oct(R8 - 0.06, fl - 0.02, 0.02, 'boards', { collide: false });
  b.stairs({ x: cx, y: Y, z: B.steps.z1, dir: '-z', steps: B.steps.n, rise: B.steps.rise, run: B.steps.going, w: B.steps.x1 - B.steps.x0, mat: 'sandstone', solid: true });
  // panels in the plinth's faces: recessed, with a crest roundel; damp at the foot
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, nx = Math.sin(a), nz = Math.cos(a);
    if (k === 0) continue;                                  // the south face carries the steps
    b.decal([cx + nx * (ap + 0.01), Y + 0.35, cz + nz * (ap + 0.01)], [nx, 0, nz], 3.2, 0.7, [1, 1], { up: UP });
  }
  // eight cast-iron columns at the corners, with lace brackets under the eaves
  const colGeo = b.cached('tBandCol', () => lathe([[0.11, 0], [0.11, 0.08], [0.075, 0.14], [0.065, 0.3], [0.058, 3.0], [0.075, 3.08], [0.09, 3.22], [0.13, 3.3], [0.13, 3.36], [0, 3.36]], 12));
  const corners = Array.from({ length: 8 }, (_, k) => { const a = Math.PI / 8 + (k / 8) * Math.PI * 2; return [cx + Math.sin(a) * (R8 - 0.3), cz + Math.cos(a) * (R8 - 0.3)]; });
  for (const [x, z] of corners) { b.inst(colGeo, 'ironGreen', at(x, fl, z)); b.solid(x - 0.08, fl, z - 0.08, x + 0.08, fl + 3.3, z + 0.08); }
  // railing between the columns, open on the south over the steps; a frieze of lace at the top
  for (let k = 0; k < 8; k++) {
    const p = corners[k], q = corners[(k + 1) % 8], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), rot = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
    const south = mid[1] > cz + ap - 0.6;
    if (!south) b.rail([[p[0], fl, p[1]], [q[0], fl, q[1]]], fl, { h: 0.95, mat: 'ironGreen', ornate: true });
    // the frieze: a deep valance of pierced iron under the eaves, a bracket at each end
    b.obox(mid[0], fl + 3.25, mid[1], len, 0.06, 0.05, rot, 'ironGreen', { collide: false });
    b.obox(mid[0], fl + 3.02, mid[1], len, 0.03, 0.03, rot, 'ironGreen', { collide: false });
    const n = Math.round(len / 0.32);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
      b.inst(b.cached('tLace', () => new THREE.TorusGeometry(0.1, 0.012, 4, 10)), 'ironGreen', M4().compose(v3(x, fl + 3.13, z), new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), rot), v3(1, 1, 1)), { shadow: false });
    }
  }
  // The roof (cell `high`): wooden soffit (it throws sound back), a bell-shaped zinc roof on
  // eight ribs, a lantern and a finial. Eaves at 3.9, finial at 6.2.
  b.region = 'high';
  const ER = R8 + 0.45;
  b.add(lathe([[0, B.eaves - 0.12], [ER - 0.1, B.eaves - 0.12]], 8, { phi0: Math.PI / 8 }).translate(cx, 0, cz), 'soffit', { uv: 'box', collide: false });
  const prof = [[ER, B.eaves - 0.14], [ER, B.eaves], [ER - 0.25, B.eaves + 0.1], [ER * 0.72, B.eaves + 0.55], [ER * 0.45, B.eaves + 1.15], [ER * 0.22, B.eaves + 1.55], [0.42, B.eaves + 1.7], [0.42, B.eaves + 1.72]];
  b.add(lathe(prof, 8, { phi0: Math.PI / 8 }).translate(cx, 0, cz), 'zinc', { uv: 'box', collide: false });
  b.add(lathe([[0.42, B.eaves + 1.72], [0.36, B.eaves + 1.78], [0.3, B.eaves + 1.95], [0.24, B.eaves + 2.05], [0.08, B.eaves + 2.1], [0.05, B.finial - 0.25], [0.1, B.finial - 0.12], [0, B.finial]], 8).translate(cx, 0, cz), 'ironGreen', { uv: 'box', collide: false });
  // a gutter round the eaves, with moss and leaves in it
  b.add(lathe([[ER + 0.02, B.eaves - 0.16], [ER + 0.12, B.eaves - 0.14], [ER + 0.13, B.eaves - 0.02]], 8, { phi0: Math.PI / 8 }).translate(cx, 0, cz), 'zinc', { uv: 'box', collide: false });
  b.region = 'low';
  b.solid(cx - ER, B.eaves - 0.15, cz - ER, cx + ER, B.eaves + 0.6, cz + ER);   // (a rough roof, to stand on if you get up there)

  // Inès's corner: a music stand with her part (pencil marks), an open violin case on the boards,
  // a folding stool, a bottle of water. The only things on the square bought this century.
  const I = T.people.ines.pos;
  const sx = I[0] - 0.2, sz = I[2] - 0.75;
  b.cyl(sx, fl, sz, 0.012, 1.05, 'ironBlack', { seg: 6, collide: false });
  for (let k = 0; k < 3; k++) { const a = k * 2.09; b.obox(sx + Math.sin(a) * 0.17, fl + 0.12, sz + Math.cos(a) * 0.17, 0.012, 0.3, 0.012, a, 'ironBlack', { collide: false }); }
  b.add(new THREE.BoxGeometry(0.5, 0.36, 0.012).rotateX(-0.35).translate(sx, fl + 1.2, sz), 'ironBlack', { collide: false });
  print.poster(b, 'music.violin1', { pos: [sx, fl + 1.22, sz + 0.012], normal: [0, Math.sin(0.35), Math.cos(0.35)], up: [0, Math.cos(0.35), -Math.sin(0.35)], size: 0.3 });
  // the violin case: dark blue cloth over a moulded shell, lid open
  const cxv = I[0] + 0.9, czv = I[2] + 0.2;
  b.obox(cxv, fl + 0.05, czv, 0.8, 0.1, 0.26, 0.3, 'tramOxblood', { collide: false });
  b.obox(cxv - 0.04, fl + 0.2, czv - 0.15, 0.8, 0.02, 0.24, 0.3, 'tramOxblood', { collide: false });
  b.obox(cxv, fl + 0.09, czv, 0.72, 0.02, 0.2, 0.3, 'velvet', { collide: false });
  // a folding stool and a bottle of water
  b.obox(I[0] - 0.9, fl + 0.45, I[2] + 0.1, 0.34, 0.03, 0.3, 0.2, 'boards', { collide: false });
  for (const s of [-1, 1]) b.obox(I[0] - 0.9 + s * 0.12, fl + 0.22, I[2] + 0.1, 0.02, 0.45, 0.28, 0.2, 'ironBlack', { collide: false });
  b.cyl(I[0] - 0.75, fl, I[2] - 0.15, 0.035, 0.24, 'glass', { seg: 10, collide: false });

  // Seven cast-iron benches on a ring of 8.5 m, facing the bandstand (none on the south).
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2; if (k === 0) continue;     // k 0: due south, the steps
    const x = cx + Math.sin(a) * B.benches.r, z = cz + Math.cos(a) * B.benches.r;
    bench(b, x, z, a);
  }
}

// A cast-iron park bench, 1.8 m: scrolled iron ends, five oak slats on the seat, three on the
// back, facing (-sin yaw, -cos yaw) (toward the bandstand).
export function bench(b, x, z, yaw, { len = 1.8 } = {}) {
  const end = b.cached('tBenchEnd', () => merge([
    new THREE.BoxGeometry(0.05, 0.42, 0.06).translate(0, 0.21, -0.2), new THREE.BoxGeometry(0.05, 0.42, 0.06).translate(0, 0.21, 0.2),
    new THREE.BoxGeometry(0.05, 0.05, 0.5).translate(0, 0.42, 0), new THREE.BoxGeometry(0.05, 0.55, 0.06).rotateX(-0.25).translate(0, 0.7, 0.26),
    new THREE.TorusGeometry(0.08, 0.02, 5, 12, Math.PI).rotateY(Math.PI / 2).translate(0, 0.62, -0.18),
  ]));
  const q = new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), yaw);
  const X = v3(1, 0, 0).applyQuaternion(q), Z = v3(0, 0, 1).applyQuaternion(q);
  for (const s of [-1, 1]) b.inst(end, 'ironGreen', M4().compose(v3(x, Y, z).addScaledVector(X, s * (len / 2 - 0.1)), q, v3(1, 1, 1)));
  for (let i = 0; i < 5; i++) { const p = v3(x, Y + 0.45, z).addScaledVector(Z, -0.18 + i * 0.09); b.obox(p.x, p.y, p.z, len, 0.03, 0.07, yaw, 'boards', { collide: false, bevel: 0.008 }); }
  for (let i = 0; i < 3; i++) {
    const p = v3(x, Y + 0.62 + i * 0.12, z).addScaledVector(Z, 0.24 + i * 0.03);
    b.add(new THREE.BoxGeometry(len, 0.08, 0.025).rotateX(-0.25).applyQuaternion(q).translate(p.x, p.y, p.z), 'boards', { collide: false });
  }
  // solid as one block the size of the seat (to sit on, or to climb from)
  const c = v3(x, Y, z).addScaledVector(Z, 0.05);
  b.col.push(new Float32Array(new THREE.BoxGeometry(len, 0.47, 0.5).applyQuaternion(q).translate(c.x, Y + 0.235, c.z).toNonIndexed().attributes.position.array));
}

// ---------------------------------------------------------------- the buvette
function buvette(b, rnd) {
  const V = T.buvette, [cx, cz] = V.c, R = V.r, fl = V.floor, top = 2.75;
  const NC = 12, rc = R - 0.12;
  // plinth and floor: a ring of cream stone, the terrazzo floor inside with the hatch's hole
  b.add(new THREE.CylinderGeometry(R + 0.1, R + 0.15, fl - Y, 32, 1, true).translate(cx, (Y + fl) / 2, cz), 'sandstoneWorn', { uv: 'keep', uvMul: [Math.PI * 2 * R, fl - Y] });
  b.add(lathe([[R + 0.1, fl], [R - 0.1, fl + 0.02]], 32).translate(cx, 0, cz), 'sandstone', { collide: false });
  const H = V.hatch, hp = H.pos, hw = H.w / 2;
  const disc = Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return [cx + Math.cos(a) * (R - 0.1), cz - Math.sin(a) * (R - 0.1)]; });
  b.patch(disc, fl, 'terrazzoPhoto', { holes: [[[hp[0] - hw, hp[2] - hw], [hp[0] + hw, hp[2] - hw], [hp[0] + hw, hp[2] + hw], [hp[0] - hw, hp[2] + hw]].reverse()], wet: 0.1 });
  // the floor is solid in strips of 0.5 m that keep clear of the hatch (and inside the glass)
  for (let z0 = cz - R + 0.15; z0 < cz + R - 0.15; z0 += 0.5) {
    const z1 = Math.min(z0 + 0.5, cz + R - 0.15), zm = (z0 + z1) / 2, hx = Math.sqrt(Math.max(0.01, (R - 0.15) ** 2 - (zm - cz) ** 2));
    if (z1 > hp[2] - hw && z0 < hp[2] + hw) {
      b.solid(cx - hx, Y, z0, hp[0] - hw, fl, z1); b.solid(hp[0] + hw, Y, z0, cx + hx, fl, z1);
      if (z0 < hp[2] - hw) b.solid(hp[0] - hw, Y, z0, hp[0] + hw, fl, hp[2] - hw);
      if (z1 > hp[2] + hw) b.solid(hp[0] - hw, Y, hp[2] + hw, hp[0] + hw, fl, z1);
    } else b.solid(cx - hx, Y, z0, cx + hx, fl, z1);
  }
  b.stairs({ x: cx, y: Y, z: cz + R + 0.75, dir: '-z', steps: 2, rise: (fl - Y) / 2, run: 0.32, w: 1.8, mat: 'sandstone' });
  // twelve iron columns; between them glass, frosted below 1.2 m, clear above; the door's bay
  // (south) is left open for the doors (town.play.js swings them)
  const colGeo = b.cached('tBuvCol', () => lathe([[0.09, 0], [0.09, 0.1], [0.055, 0.16], [0.05, top - 0.25], [0.07, top - 0.12], [0.1, top], [0, top]], 10));
  const cols = Array.from({ length: NC }, (_, k) => { const a = (k + 0.5) / NC * Math.PI * 2; return [cx + Math.sin(a) * rc, cz + Math.cos(a) * rc, a]; });
  for (const [x, z] of cols) b.inst(colGeo, 'ironGreen', at(x, fl, z));
  for (let k = 0; k < NC; k++) {
    const [x0, z0] = cols[k], [x1, z1] = cols[(k + 1) % NC], mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const len = Math.hypot(x1 - x0, z1 - z0) - 0.1, rot = Math.atan2(-(z1 - z0), x1 - x0);
    const door = k === NC - 1;    // the bay facing +z (south): between the last column and the first
    b.obox(mx, fl + 0.04, mz, len + 0.1, 0.08, 0.1, rot, 'ironGreen', { collide: false });          // sill bar
    b.obox(mx, fl + V.frosted + 0.02, mz, len + 0.1, 0.05, 0.07, rot, 'ironGreen', { collide: false });
    b.obox(mx, top - 0.06, mz, len + 0.12, 0.12, 0.12, rot, 'ironGreen', { collide: false });       // top ring
    if (door) continue;
    b.add(new THREE.BoxGeometry(len, V.frosted - 0.05, 0.012).rotateY(rot).translate(mx, fl + 0.05 + (V.frosted - 0.05) / 2, mz), 'frosted', { collide: true, shadow: false, proxy: false });
    b.add(new THREE.BoxGeometry(len, top - V.frosted - 0.15, 0.01).rotateY(rot).translate(mx, fl + V.frosted + 0.05 + (top - V.frosted - 0.15) / 2, mz), 'glass', { collide: true, proxy: false });
    // a glazing bar down the middle, one across
    b.obox(mx, fl + (V.frosted + top) / 2, mz, 0.035, top - V.frosted, 0.05, rot, 'ironGreen', { collide: false, bevel: 0 });
  }
  // the fascia with the name in gilt, round the south half; the cornice over it
  const fasc = lathe([[R + 0.06, top], [R + 0.06, top + 0.36]], 32).translate(cx, fl, cz);
  b.add(fasc, 'ironGreen', { collide: false });
  b.add(lathe([[R + 0.06, top + 0.36], [R + 0.22, top + 0.42], [R + 0.22, top + 0.5], [R - 0.2, top + 0.52]], 32).translate(cx, fl, cz), 'sandstone', { collide: false });
  // the sign: a curved board over the door
  {
    const [u0, v0, u1, v1] = signUV('buvette'), n = 14, a0 = -0.62, a1 = 0.62, rr = R + 0.075, P = [], N = [], U = [];
    for (let i = 0; i < n; i++) {
      const aa = a0 + (a1 - a0) * (i / n), ab = a0 + (a1 - a0) * ((i + 1) / n), ua = u0 + (u1 - u0) * (i / n), ub = u0 + (u1 - u0) * ((i + 1) / n);
      const pa = [cx + Math.sin(aa) * rr, cz + Math.cos(aa) * rr], pb = [cx + Math.sin(ab) * rr, cz + Math.cos(ab) * rr];
      const y0 = fl + top + 0.03, y1 = fl + top + 0.33;
      const q = [[pa[0], y0, pa[1], ua, v0], [pb[0], y0, pb[1], ub, v0], [pb[0], y1, pb[1], ub, v1], [pa[0], y1, pa[1], ua, v1]];
      for (const k of [0, 1, 2, 0, 2, 3]) { P.push(q[k][0], q[k][1], q[k][2]); const am = (k === 1 || k === 2) ? ab : aa; N.push(Math.sin(am), 0, Math.cos(am)); U.push(q[k][3], q[k][4]); }
    }
    b.addArrays(new Float32Array(P), new Float32Array(N), 'townSigns', new Float32Array(U), [1, 1], false, false);
  }
  // Adèle's plaque on the pier beside the door
  sign(b, 'plaque', [V.plaque[0], V.plaque[1] + 0.35, V.plaque[2] + 0.11], [0, 0, 1], 0.5, 0.25);
  b.box(V.plaque[0] - 0.32, fl, V.plaque[2] - 0.1, V.plaque[0] + 0.32, fl + 1.0, V.plaque[2] + 0.1, 'sandstone', { bevel: 0.02 });
  b.decal([V.plaque[0], V.plaque[1] + 0.2, V.plaque[2] + 0.115], [0, 0, 1], 0.5, 0.7, [0, 1], { up: UP });     // pigeon streaks

  // The glass dome (cell `high`): twelve ribs, panes between them, a lantern and its cap.
  b.region = 'high';
  const dome = [[R + 0.04, fl + top + 0.5], [R * 0.93, fl + top + 1.05], [R * 0.78, fl + top + 1.6], [R * 0.55, fl + top + 2.05], [R * 0.3, fl + top + 2.3], [0.55, V.dome - 0.02]];
  b.add(lathe(dome, NC, { phi0: Math.PI / NC }).translate(cx, 0, cz), 'glass', { collide: false, proxy: false });
  for (let k = 0; k < NC; k++) {
    const a = (k + 0.5) / NC * Math.PI * 2, path = dome.map(([r, y]) => v3(cx + Math.sin(a) * (r + 0.03), y, cz + Math.cos(a) * (r + 0.03)));
    b.sweep([[-0.03, -0.03], [0.03, -0.03], [0.03, 0.04], [-0.03, 0.04]], path, 'ironGreen', { up: v3(Math.sin(a), 0, Math.cos(a)), caps: true });
  }
  b.add(new THREE.CylinderGeometry(0.55, 0.55, 0.7, 12, 1, true).translate(cx, V.dome + 0.33, cz), 'glass', { collide: false, proxy: false });
  b.add(lathe([[0.7, V.dome + 0.68], [0.5, V.dome + 0.9], [0.2, V.dome + 1.05], [0.06, V.lantern - 0.1], [0, V.lantern]], 12).translate(cx, 0, cz), 'zinc', { collide: false });
  b.region = 'low';
  b.solid(cx - R, fl + top, cz - R, cx + R, fl + top + 0.55, cz + R);   // (the cornice, if anyone climbs)

  // The counter: a marble drum on a stone base, the brass tap on its north side, a shallow basin
  // under it, a rack of 40 numbered porcelain cups round its rim (no. 23 holds a token).
  const C = V.counter, [ccx, ccz] = C.c;
  b.cyl(ccx, fl, ccz, C.r - 0.08, C.top - 0.05 - fl, 'sandstone', { seg: 28 });
  b.add(lathe([[C.r - 0.08, C.top - 0.06], [C.r + 0.02, C.top - 0.05], [C.r + 0.03, C.top - 0.01], [C.r, C.top], [0.32, C.top], [0.3, C.top - 0.07], [0, C.top - 0.07]], 32).translate(ccx, 0, ccz), 'marbleCounter', { collide: false });
  b.add(lathe([[0.3, C.top - 0.07], [0.32, C.top]], 24).translate(ccx, 0, ccz), 'marbleCounter', { collide: false });
  // the tap's pillar and the cup rail
  const tp = V.tap.pos;
  b.cyl(tp[0], C.top, tp[2] - 0.05, 0.035, 0.32, 'brassTap', { seg: 12, collide: false });
  b.add(lathe([[0.06, 0], [0.06, 0.02], [0.04, 0.05], [0, 0.06]], 12).translate(tp[0], C.top + 0.32, tp[2] - 0.05), 'brassTap', { collide: false });
  b.add(new THREE.TorusGeometry(C.r - 0.12, 0.008, 4, 48).rotateX(Math.PI / 2).translate(ccx, C.top + 0.09, ccz), 'brassTap', { collide: false });
  const cup = b.cached('tCup', () => lathe([[0.025, 0], [0.033, 0.005], [0.036, 0.04], [0.04, 0.07], [0.037, 0.07], [0.032, 0.045], [0.028, 0.008], [0, 0.006]], 12));
  for (let i = 0; i < 40; i++) {
    const a = Math.PI + 0.35 + (i / 39) * (Math.PI * 2 - 0.7);           // round the rim, leaving the tap's side free
    const r = C.r - 0.15;
    if (i === 23 - 1) continue;                                           // no. 23 stands apart (town.play.js)
    b.inst(cup, 'marbleCounter', at(ccx + Math.sin(a) * r, C.top, ccz + Math.cos(a) * r, a), { shadow: false });
  }
  // the grating at the counter's foot (north side): the dark behind it, its frame (the bars are
  // the play file's: they lift when the helper squeezes through)
  const gr = V.grating.pos, gw = V.grating.w, gh = V.grating.h;
  b.add(new THREE.PlaneGeometry(gw, gh).rotateY(Math.PI).translate(gr[0], gr[1], gr[2] - 0.012), 'voidDark', { collide: false, shadow: false });
  b.obox(gr[0], gr[1] + gh / 2 + 0.02, gr[2] - 0.015, gw + 0.08, 0.04, 0.02, 0, 'brassTap', { collide: false });
  b.obox(gr[0], gr[1] - gh / 2 - 0.0, gr[2] - 0.015, gw + 0.08, 0.04, 0.02, 0, 'brassTap', { collide: false });
  // the hatch's frame in the floor, and the shaft below: brick, a ladder, a landing 3 m down
  const sh = V.shaft.depth, y0 = fl - sh;
  b.box(hp[0] - hw - 0.05, fl - 0.04, hp[2] - hw - 0.05, hp[0] + hw + 0.05, fl + 0.005, hp[2] - hw, 'ironBlack', { collide: false });
  b.box(hp[0] - hw - 0.05, fl - 0.04, hp[2] + hw, hp[0] + hw + 0.05, fl + 0.005, hp[2] + hw + 0.05, 'ironBlack', { collide: false });
  for (const [ax, az, bx, bz] of [[hp[0] - hw - 0.3, hp[2] - hw - 0.3, hp[0] + hw + 0.3, hp[2] - hw], [hp[0] - hw - 0.3, hp[2] + hw, hp[0] + hw + 0.3, hp[2] + hw + 0.3],
    [hp[0] - hw - 0.3, hp[2] - hw, hp[0] - hw, hp[2] + hw], [hp[0] + hw, hp[2] - hw, hp[0] + hw + 0.3, hp[2] + hw]]) b.box(ax, y0, az, bx, fl - 0.04, bz, 'plasterDamaged');
  b.box(hp[0] - hw - 0.3, y0 - 0.3, hp[2] - hw - 1.6, hp[0] + hw + 0.3, y0, hp[2] + hw, 'concreteOld');       // the landing
  for (let i = 0; i < 10; i++) b.cyl(hp[0], y0 + 0.25 + i * 0.28, hp[2] - hw + 0.08, 0.014, 0.01, 'ironBlack', { seg: 4, collide: false });
  for (const s of [-1, 1]) b.box(hp[0] + s * 0.22 - 0.015, y0, hp[2] - hw + 0.05, hp[0] + s * 0.22 + 0.015, fl - 0.05, hp[2] - hw + 0.1, 'ironBlack', { collide: false });
  for (let i = 0; i < 10; i++) b.box(hp[0] - 0.22, y0 + 0.25 + i * 0.28, hp[2] - hw + 0.065, hp[0] + 0.22, y0 + 0.28 + i * 0.28, hp[2] - hw + 0.09, 'ironBlack', { collide: false });
  // and it can be climbed, both ways: 3 m is too high to pull yourself out of
  b.ladder({ id: 'hatchLadder', x: hp[0], z: hp[2] - hw + 0.08, y0, y1: fl, nx: 0, nz: 1, w: 0.22 });
  // dust and fallen leaves inside: it has been locked since 1979
  for (let k = 0; k < 10; k++) { const a = rnd() * 6.28, r = 1.2 + rnd() * 2; b.decal([cx + Math.sin(a) * r, fl, cz + Math.cos(a) * r], UP, 0.8 + rnd(), 0.8 + rnd(), rnd() < 0.5 ? [3, 0] : [1, 1], { rot: rnd() * 6 }); }
  // a stack of the 1979 programmes left on the counter, and a forgotten umbrella against it
  print.paper(b, 'programme.cover', { pos: [ccx - 0.55, C.top + 0.002, ccz + 0.3], yaw: 0.4, bend: 0.004 });
  b.cyl(ccx + 0.95, fl, ccz + 0.55, 0.035, 0.85, 'ironBlack', { seg: 8, collide: false, rTop: 0.015 });
}

// ---------------------------------------------------------------- the Lyre Fountain
function fountain(b, rnd) {
  const F = T.fountain, [cx, cz] = F.c, r = F.r, rr = r + F.rim;
  // the basin in one turned piece: outer face, moulded rim (good for sitting), inner wall, floor
  const prof = [[rr, Y - 0.02], [rr, F.rimTop - 0.12], [rr + 0.04, F.rimTop - 0.08], [rr + 0.03, F.rimTop - 0.02], [rr - 0.02, F.rimTop], [r + 0.04, F.rimTop],
    [r, F.rimTop - 0.04], [r, F.floor + 0.1], [r - 0.15, F.floor], [0.2, F.floor]];
  b.add(lathe(prof, 48).translate(cx, 0, cz), 'sandstoneBasin', { uv: 'box', collide: true, wet: 0.5 });
  b.water({ id: 'lyreBasin', x0: cx - r, z0: cz - r, x1: cx + r, z1: cz + r, round: true, floorY: F.floor, level: F.water, fullLevel: F.water, emptyLevel: F.floor - 0.05,
    caustics: 1, warm: true, murk: 0.42, leaves: 14, fountain: { x: cx, z: cz, r: 1.05, y: 0.25 } });
  // forty-seven years of green slime on the basin floor: the water reads as an old fountain's,
  // not a swimming pool's
  for (let k = 0; k < 16; k++) { const a = rnd() * 6.28, d = 1.4 + rnd() * (r - 1.6); b.decal([cx + Math.cos(a) * d, F.floor + 0.004, cz + Math.sin(a) * d], UP, 1.8 + rnd() * 1.6, 1.8 + rnd() * 1.6, [2, 0], { rot: rnd() * 6 }); }
  // old coins on the basin floor, and the travertine crust inside the rim
  const coin = b.cached('tCoin', () => new THREE.CylinderGeometry(0.012, 0.012, 0.002, 10));
  for (let i = 0; i < 70; i++) {
    const a = rnd() * 6.28, d = 1.6 + Math.sqrt(rnd()) * (r - 1.9);
    b.inst(coin, rnd() < 0.6 ? 'bronze' : 'brassTap', M4().compose(v3(cx + Math.cos(a) * d, F.floor + 0.002, cz + Math.sin(a) * d), new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3)), v3(1, 1, 1)), { shadow: false });
  }
  // the rock of tufa in the middle, lumpy, grown over with lime; three mouths pour from it
  // (tufa is pale and full of holes: only its foot, in the spray, is soaked dark; the pits and
  // ledges come from small bumps on top of the big lobes, so it does not read as one smooth blob)
  const rock = new THREE.IcosahedronGeometry(1.3, 4), p = rock.attributes.position, R2 = rng(5);
  const bumps = Array.from({ length: 9 }, () => [R2() * 6.28, (R2() - 0.3) * 1.2, 0.1 + R2() * 0.25]);
  const pits = Array.from({ length: 40 }, () => [R2() * 6.28, (R2() - 0.4) * 1.6, (R2() - 0.55) * 0.16]);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), zz = p.getZ(i), a = Math.atan2(zz, x);
    let k = 1; for (const [ba, by, bs] of bumps) k += bs * Math.exp(-((a - ba) ** 2 * 3 + (y / 1.3 - by) ** 2 * 4));
    for (const [ba, by, bs] of pits) { const da = Math.atan2(Math.sin(a - ba), Math.cos(a - ba)); k += bs * Math.exp(-(da * da * 40 + (y / 1.3 - by) ** 2 * 60)); }
    k += 0.035 * Math.sin(a * 13 + y * 9) * Math.sin(y * 17 - a * 5);
    p.setXYZ(i, x * k, y < 0 ? y * 0.6 : y * (0.75 + 0.1 * Math.sin(a * 3)), zz * k);
  }
  rock.computeVertexNormals();
  const rw = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) rw[i] = clamp(0.75 - (p.getY(i) + 0.2) * 0.9, 0.12, 0.75);
  b.add(rock.translate(cx, F.floor + 0.75, cz), 'tufa', { uv: 'box', collide: true, wet: rw });
  // the bronze lyre, the town's crest: two curved arms from a base, a yoke, seven strings
  const lyreY = F.floor + 1.8, top = F.lyreTop, s = (top - lyreY);
  const arm = (side) => new THREE.CatmullRomCurve3([v3(side * 0.08, 0, 0), v3(side * 0.45, s * 0.15, 0), v3(side * 0.62, s * 0.45, 0), v3(side * 0.38, s * 0.7, 0), v3(side * 0.5, s * 0.92, 0), v3(side * 0.72, s, 0)]);
  const parts = [new THREE.TubeGeometry(arm(-1), 24, 0.08, 10), new THREE.TubeGeometry(arm(1), 24, 0.08, 10),
    new THREE.CylinderGeometry(0.055, 0.055, 1.2, 8).rotateZ(Math.PI / 2).translate(0, s * 0.86, 0),
    new THREE.CylinderGeometry(0.22, 0.3, 0.16, 12).translate(0, 0.02, 0), new THREE.SphereGeometry(0.09, 10, 8).translate(-0.72, s, 0), new THREE.SphereGeometry(0.09, 10, 8).translate(0.72, s, 0)];
  for (let i = 0; i < 7; i++) { const x = -0.3 + i * 0.1; parts.push(new THREE.CylinderGeometry(0.009, 0.009, s * 0.74, 4).translate(x, 0.1 + s * 0.37, 0)); }
  // (it faces south-west, toward the way in from the Kursaal's steps and the café)
  b.add(merge(parts).rotateY(-0.6).translate(cx, lyreY, cz), 'bronze', { uv: 'box', collide: false });
  // lime streaks down the rock under the mouths
  // The travertine skirt: from the rim's south-east quarter, terraced lobes step down 12 m across
  // the rails into the low corner, each with a rimstone dam 5-15 cm high and warm water on it.
  const path = [[cx + 3.9, cz + 3.9], [cx + 4.6, cz + 5.4], [cx + 4.2, cz + 6.8], [cx + 3.2, cz + 8.0], [cx + 2.5, cz + 9.2], [cx + 1.8, cz + 10.6], [cx + 1.0, cz + 12.0], [cx + 0.2, cz + 13.2]];
  path.forEach(([x, z], i) => {
    const g = groundAt(x, z), level = Math.max(g + 0.06, Math.min(F.rimTop - 0.15 - i * 0.08, g + 0.3));   // terraces stepping down, never under the paving
    const w = 2.4 - i * 0.12 + rnd() * 0.5, d = 1.7 + rnd() * 0.5, dam = 0.05 + rnd() * 0.1;
    const seed = rnd() * 10;
    const rMod = (th) => 1 + 0.12 * Math.sin(th * 5 + seed) + 0.07 * Math.sin(th * 11 + seed * 2);
    const lobe = lathe([[1, g - 0.05 - level], [1.02, dam * 0.4], [1.0, dam], [0.95, dam + 0.01], [0.9, 0], [0.0, -0.01]], 28, { rMod });
    lobe.scale(w / 2, 1, d / 2).rotateY(Math.atan2(path[Math.min(i + 1, path.length - 1)][0] - x, path[Math.min(i + 1, path.length - 1)][1] - z || 1)).translate(x, level, z);
    b.add(lobe, 'travertine', { uv: 'box', collide: true, wet: 1 });
  });
  // where the skirt crosses the tram rails the rails disappear under the stone (see tram)
  // the damp, green-and-orange edges of the overflow
  for (let k = 0; k < 14; k++) { const t = rnd(), i = Math.floor(t * (path.length - 1)); const [x, z] = path[i]; b.decal([x + (rnd() - 0.5) * 3, groundAt(x, z) + 0.01, z + (rnd() - 0.5) * 2], UP, 1 + rnd() * 1.5, 1 + rnd() * 1.5, [2, 0], { rot: rnd() * 6 }); }
}

// ---------------------------------------------------------------- the tram and its track
function tram(b, rnd) {
  const TR = T.tram, C = TR.car, tz = TR.track.z;
  // The track: two grooved rails flush in a band of granite, from the buffer stop to the east
  // road, sinking with the ground into the low corner.
  for (const rz of TR.track.rails) {
    const seg = [];
    for (let x = TR.track.buffer; x <= 52; x += 1) seg.push(x);
    for (let i = 0; i < seg.length - 1; i++) {
      const xa = seg[i], xc = seg[i + 1], ya = groundAt(xa, rz), yc = groundAt(xc, rz);
      const P = [[xa, ya, rz], [xc, yc, rz]];
      b.add(railStrip(P, 0.06, 0.006), 'railIron', { collide: false, uv: 'box', shadow: false });
      b.add(railStrip(P, 0.5, 0.002), 'graniteBand', { collide: false, uv: 'box', shadow: false });
    }
  }
  // the buffer stop: two rails bent up, a sleeper beam, the red lamp gone
  const bx = TR.track.buffer;
  b.box(bx - 0.3, Y, tz - 1.0, bx, Y + 0.8, tz + 1.0, 'ironBlack', { bevel: 0.02 });
  b.box(bx - 0.05, Y + 0.45, tz - 0.9, bx + 0.12, Y + 0.75, tz + 0.9, 'boards', { bevel: 0.02 });

  // The car, no. 12 of 1958: oxblood below the waist rail, cream above, a band of windows, a
  // curved roof, a platform at each end. The north side's folding doors stand open.
  const x0 = C.x0, x1 = C.x1, z0 = C.z0, z1 = C.z1, fl = C.floor, roof = C.roof;
  const waist = fl + 0.95, win0 = fl + 1.0, win1 = fl + 1.85, cant = roof - 0.18;
  const doors = TR.car.doors, dw = 1.1;
  // underframe and bogies (in shadow under the car)
  b.box(x0 + 0.6, Y + 0.25, z0 + 0.25, x1 - 0.6, fl - 0.12, z1 - 0.25, 'ironBlack', { collide: true });
  for (const bxx of [x0 + 2.6, x1 - 2.6]) {
    b.box(bxx - 1.0, Y + 0.12, z0 + 0.35, bxx + 1.0, Y + 0.55, z1 - 0.35, 'ironBlack', { collide: false });
    for (const wx of [bxx - 0.65, bxx + 0.65]) for (const wz of TR.track.rails) b.add(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 16).rotateX(Math.PI / 2).translate(wx, Y + 0.34, wz), 'ironBlack', { collide: false });
  }
  // body sides: lower panels (oxblood), waist rail, window posts, letter board (cream)
  for (const [zf, n] of [[z0, -1], [z1, 1]]) {
    const runs = n < 0 ? [[x0 + 1.1, doors[0] - dw / 2], [doors[0] + dw / 2, doors[1] - dw / 2], [doors[1] + dw / 2, x1 - 1.1]] : [[x0 + 1.1, x1 - 1.1]];
    for (const [a, c] of runs) {
      b.box(a, fl - 0.1, zf - 0.03, c, waist, zf + 0.03, 'tramOxblood', { bevel: 0.01 });
      b.box(a, cant - 0.05, zf - 0.03, c, roof - 0.05, zf + 0.03, 'tramCream', { bevel: 0.01, collide: false });
      // window posts every 1.2 m and the glass between them
      const nw = Math.max(1, Math.round((c - a) / 1.2));
      for (let i = 0; i <= nw; i++) { const x = a + ((c - a) * i) / nw; b.box(x - 0.06, waist, zf - 0.035, x + 0.06, cant - 0.05, zf + 0.035, 'tramCream', { collide: false }); }
      b.box(a, waist - 0.02, zf - 0.04, c, waist + 0.05, zf + 0.04, 'tramCream', { collide: false });
      b.add(new THREE.BoxGeometry(c - a, cant - waist - 0.1, 0.008).translate((a + c) / 2, (waist + cant) / 2, zf), 'glass', { collide: false, proxy: false });
      b.solid(a, waist, zf - 0.03, c, roof, zf + 0.03);
    }
    // the platforms' end panels at each end of this side
    for (const [a, c] of [[x0, x0 + 1.1], [x1 - 1.1, x1]]) b.box(a, fl - 0.1, zf - 0.03, c, waist, zf + 0.03, 'tramOxblood', { bevel: 0.01 });
  }
  // the door openings on the north side: the folding leaves stand open against the posts, one
  // loose (it moves in the wind: town.play.js); the step below with a lost shoe on it
  for (const dx of doors) {
    for (const s of [-1, 1]) b.box(dx + s * (dw / 2 - 0.02) - 0.02, fl, z0 - 0.2, dx + s * (dw / 2 - 0.02) + 0.02, cant - 0.1, z0 + 0.02, 'tramCream', { collide: false });
    // two steps up to the floor (0.85 m above the paving: three rises of 0.28)
    b.box(dx - dw / 2, Y + 0.24, z0 - 0.5, dx + dw / 2, Y + 0.283, z0 - 0.25, 'ironBlack', { collide: true });
    b.box(dx - dw / 2, Y + 0.52, z0 - 0.25, dx + dw / 2, Y + 0.567, z0, 'ironBlack', { collide: true });
    b.decal([dx, Y + 0.568, z0 - 0.13], UP, dw * 0.9, 0.22, [1, 0]);
  }
  // a lady's shoe on the front step, left in the dark of 21:47
  b.obox(doors[0] + 0.18, Y + 0.6, z0 - 0.13, 0.24, 0.07, 0.08, 0.4, 'tramOxblood', { collide: false });
  b.obox(doors[0] + 0.26, Y + 0.62, z0 - 0.1, 0.02, 0.09, 0.02, 0.4, 'ironBlack', { collide: false });
  // the ends: curved dashes, three windows, the headlamp, the route board and the number
  for (const [xe, dir] of [[x0, -1], [x1, 1]]) {
    b.box(Math.min(xe, xe - dir * 0.05), fl - 0.1, z0, Math.max(xe, xe - dir * 0.05), waist, z1, 'tramOxblood', { bevel: 0.02 });
    b.box(Math.min(xe, xe - dir * 0.05), cant - 0.05, z0, Math.max(xe, xe - dir * 0.05), roof - 0.05, z1, 'tramCream', { collide: false });
    for (const zz of [z0 + 0.03, (z0 + z1) / 2 - 0.35, (z0 + z1) / 2 + 0.35, z1 - 0.03]) b.box(xe - 0.03, waist, zz - 0.05, xe + 0.03, cant - 0.05, zz + 0.05, 'tramCream', { collide: false });
    b.add(new THREE.BoxGeometry(0.008, cant - waist - 0.1, z1 - z0 - 0.1).translate(xe, (waist + cant) / 2, (z0 + z1) / 2), 'glass', { collide: false, proxy: false });
    b.solid(Math.min(xe, xe - dir * 0.06), fl, z0, Math.max(xe, xe - dir * 0.06), roof, z1);
    b.cyl(xe + dir * 0.03, waist - 0.35, (z0 + z1) / 2, 0.11, 0.02, 'brassTap', { seg: 12, collide: false });     // headlamp rim
    sign(b, 'route', [xe + dir * 0.012, roof - 0.12, (z0 + z1) / 2], [dir, 0, 0], 1.6, 0.4);
    sign(b, 'number', [xe + dir * 0.012, waist - 0.65, (z0 + z1) / 2 + 0.55], [dir, 0, 0], 0.3, 0.3);
  }
  sign(b, 'number', [(x0 + x1) / 2, waist - 0.45, z1 + 0.035], [0, 0, 1], 0.42, 0.42);
  sign(b, 'number', [(x0 + x1) / 2 + 2, waist - 0.45, z0 - 0.035], [0, 0, -1], 0.42, 0.42);
  // floor, roof (curved), clerestory
  b.box(x0, fl - 0.1, z0, x1, fl, z1, 'boards');
  const rw = (z1 - z0) / 2 + 0.06, roofArc = [];
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * Math.PI; roofArc.push([Math.sin(a) * rw, Math.cos(a) * 0.22]); }
  b.sweep(roofArc.map(([s, h]) => [s, h]), [v3(x0 - 0.15, roof - 0.05, (z0 + z1) / 2), v3(x1 + 0.15, roof - 0.05, (z0 + z1) / 2)], 'zinc', { up: v3(0, 1, 0), caps: false });
  b.solid(x0, roof - 0.05, z0, x1, roof + 0.18, z1);
  // the roof's trolley base and its pole, lying down along the roof
  const tb = [x1 - 1.5, roof + 0.17, (z0 + z1) / 2];
  b.box(tb[0] - 0.35, tb[1] - 0.02, tb[2] - 0.35, tb[0] + 0.35, tb[1] + 0.1, tb[2] + 0.35, 'ironBlack', { collide: true });
  b.add(new THREE.CylinderGeometry(0.03, 0.04, 5.6, 8).rotateZ(Math.PI / 2 - 0.06).translate(tb[0] - 2.8, tb[1] + 0.22, tb[2] + 0.12), 'ironBlack', { collide: false });
  // inside: slatted benches along the sides, grab rails, the controller at the west (front)
  for (const zz of [z0 + 0.35, z1 - 0.35]) {
    for (let x = x0 + 1.6; x < x1 - 1.5; x += 0.95) {
      if (zz < (z0 + z1) / 2 && doors.some((d) => Math.abs(x + 0.4 - d) < 0.9)) continue;
      b.box(x, fl, zz - 0.2, x + 0.85, fl + 0.43, zz + 0.2, 'boards', { bevel: 0.01 });
      b.box(x, fl + 0.43, zz + (zz < (z0 + z1) / 2 ? -0.22 : 0.18), x + 0.85, fl + 0.9, zz + (zz < (z0 + z1) / 2 ? -0.18 : 0.22), 'boards', { collide: false, bevel: 0.01 });
    }
  }
  b.cyl(x0 + 0.5, fl, (z0 + z1) / 2 + 0.4, 0.16, 1.0, 'tramOxblood', { seg: 12 });                         // the controller
  b.cyl(x0 + 0.5, fl + 1.0, (z0 + z1) / 2 + 0.4, 0.2, 0.05, 'brassTap', { seg: 14, collide: false });
  b.obox(x0 + 0.5, fl + 1.1, (z0 + z1) / 2 + 0.4, 0.22, 0.08, 0.2, 0.5, 'ironBlack', { collide: false });     // the driver's cap
  sign(b, 'closed', [x0 + 0.72, fl + 1.06, (z0 + z1) / 2 + 0.3], [0, 1, 0], 0.21, 0.105, { up: [1, 0, 0] });
  for (const zz of [z0 + 0.6, z1 - 0.6]) b.add(new THREE.CylinderGeometry(0.015, 0.015, x1 - x0 - 2.4, 6).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, cant - 0.15, zz), 'brassTap', { collide: false });
  // programmes on the seats and the floor, a glove, an umbrella on the back bench
  print.scatter(b, ['programme.cover', 'ticket.parterre', 'programme.inner'], { x0: x0 + 1.4, z0: z0 + 0.7, x1: x1 - 1.4, z1: z1 - 0.7, y: fl }, 7, { seed: 12 });
  b.obox(x1 - 2.2, fl + 0.46, z1 - 0.35, 0.18, 0.02, 0.09, 0.8, 'ironBlack', { collide: false });
  b.add(new THREE.CylinderGeometry(0.012, 0.04, 0.9, 8).rotateZ(1.35).translate(x1 - 3.4, fl + 0.5, z1 - 0.32), 'ironBlack', { collide: false });
  // dust and leaves on the floor inside, under the benches
  for (let k = 0; k < 6; k++) b.decal([x0 + 1.5 + rnd() * (x1 - x0 - 3), fl + 0.002, (z0 + z1) / 2 + (rnd() - 0.5) * 0.8], UP, 1.2, 0.8, rnd() < 0.5 ? [3, 0] : [1, 1], { rot: rnd() * 6 });
  b.decal([(x0 + x1) / 2, fl + 0.4, z1 + 0.04], [0, 0, 1], x1 - x0 - 1, 0.9, [1, 1], { up: UP });       // grime on the south side
}

// A flat strip of width w along a polyline of points [x, y, z], lifted by `lift`: rails, kerbs.
function railStrip(pts, w, lift) {
  const P = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay, az] = pts[i], [cx, cy, cz] = pts[i + 1], dx = cx - ax, dz = cz - az, l = Math.hypot(dx, dz) || 1, px = (-dz / l) * w / 2, pz = (dx / l) * w / 2;
    const q = [[ax - px, ay + lift, az - pz], [cx - px, cy + lift, cz - pz], [cx + px, cy + lift, cz + pz], [ax + px, ay + lift, az + pz]];
    for (const k of [0, 2, 1, 0, 3, 2]) P.push(...q[k]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- the tram stop "Kursaal"
function tramStop(b, rnd) {
  const S = T.tramStop, sh = S.shelter;
  // an iron shelter with a glass roof sloping to the back, a bench, the timetable frame
  for (const x of [sh.x0 + 0.1, (sh.x0 + sh.x1) / 2, sh.x1 - 0.1]) for (const z of [sh.z0 + 0.1, sh.z1 - 0.1]) b.cyl(x, Y, z, 0.05, sh.roof - Y, 'ironGreen', { seg: 8 });
  b.box(sh.x0, sh.roof, sh.z0, sh.x1, sh.roof + 0.08, sh.z1, 'ironGreen', { bevel: 0.01 });
  b.add(new THREE.BoxGeometry(sh.x1 - sh.x0 - 0.1, 0.01, sh.z1 - sh.z0 - 0.1).translate((sh.x0 + sh.x1) / 2, sh.roof + 0.09, (sh.z0 + sh.z1) / 2), 'glass', { collide: false, proxy: false });
  b.add(new THREE.BoxGeometry(sh.x1 - sh.x0 - 0.2, 1.6, 0.01).translate((sh.x0 + sh.x1) / 2, Y + 1.25, sh.z0 + 0.1), 'glass', { collide: true, proxy: false });
  b.box(sh.x0 + 0.3, Y + 0.42, sh.z0 + 0.2, sh.x1 - 0.3, Y + 0.47, sh.z0 + 0.55, 'boards', { bevel: 0.01 });
  for (const x of [sh.x0 + 0.5, sh.x1 - 0.5]) b.box(x - 0.03, Y, sh.z0 + 0.25, x + 0.03, Y + 0.42, sh.z0 + 0.5, 'ironGreen', { collide: false });
  sign(b, 'stop', [sh.x1 - 0.06, sh.roof + 0.45, (sh.z0 + sh.z1) / 2], [1, 0, 0], 0.7, 0.35);
  sign(b, 'stop', [sh.x1 - 0.07, sh.roof + 0.45, (sh.z0 + sh.z1) / 2], [-1, 0, 0], 0.7, 0.35);
  b.box(sh.x1 - 0.1, sh.roof + 0.08, (sh.z0 + sh.z1) / 2 - 0.04, sh.x1 - 0.03, sh.roof + 0.7, (sh.z0 + sh.z1) / 2 + 0.04, 'ironGreen', { collide: false });
  print.poster(b, 'poster.season', { pos: [(sh.x0 + sh.x1) / 2 + 1.4, Y + 1.4, sh.z0 + 0.115], normal: [0, 0, 1], size: 0.8, peel: 0.3, seed: 4 });
  print.poster(b, 'notice.avis', { pos: [(sh.x0 + sh.x1) / 2 - 1.2, Y + 1.5, sh.z0 + 0.115], normal: [0, 0, 1], size: 0.45, seed: 5 });
  // the post clock: a fluted iron post, a two-faced drum clock, stopped at 21:47
  const [kx, kz] = S.clock;
  b.cyl(kx, Y, kz, 0.09, 2.7, 'ironGreen', { seg: 10 });
  b.cyl(kx, Y, kz, 0.16, 0.35, 'ironGreen', { seg: 10, collide: false });
  b.add(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 20).rotateX(Math.PI / 2).translate(kx, Y + 2.95, kz), 'ironGreen', { collide: false });
  for (const s of [-1, 1]) sign(b, 'clock', [kx, Y + 2.95, kz + s * 0.081], [0, 0, s], 0.5, 0.5);
  b.cyl(kx, Y + 3.25, kz, 0.04, 0.2, 'ironGreen', { seg: 8, collide: false });
  // the trash can (its top at y 0.0: the first step up onto the shelter's roof)
  const [tx, tz] = S.trashCan;
  b.cyl(tx, Y, tz, 0.26, S.trashTop - Y - 0.03, 'ironGreen', { seg: 14 });
  b.cyl(tx, S.trashTop - 0.03, tz, 0.28, 0.03, 'ironGreen', { seg: 14 });
  print.paper(b, 'news.front', { pos: [tx + 0.05, S.trashTop + 0.001, tz], yaw: 1.2, bend: 0.02, curl: 'roll' });
  // leaves against the shelter's back glass
  for (let k = 0; k < 6; k++) b.decal([sh.x0 + rnd() * (sh.x1 - sh.x0), Y, sh.z0 + 0.15 + rnd() * 0.3], UP, 0.9, 0.5, [3, 0], { rot: rnd() * 0.5 });
}

// ---------------------------------------------------------------- the overhead line
// Masts on z -31.4, a bracket arm out over the track, the contact wire at 5.0 m. West of the mast
// at x -8 the wire snapped: it lies across the car's roof and coils on the paving.
function overhead(b) {
  const O = T.tram.masts, tz = T.tram.track.z, wy = O.wire;
  for (const x of O.x) {
    const g = groundAt(x, O.z);
    b.region = 'low'; b.cyl(x, g, O.z, 0.13, 3.0, 'ironGreen', { seg: 10, rTop: 0.11 });
    b.cyl(x, g, O.z, 0.2, 0.5, 'ironGreen', { seg: 10, collide: false, rTop: 0.16 });
    b.region = 'high';
    b.cyl(x, g + 3.0, O.z, 0.11, wy + 1.3 - g - 3.0, 'ironGreen', { seg: 10, rTop: 0.08, collide: false });
    b.add(new THREE.CylinderGeometry(0.035, 0.035, Math.abs(O.z - tz) + 0.4, 6).rotateX(Math.PI / 2).translate(x, wy + 0.55, (O.z + tz) / 2 + 0.2), 'ironGreen', { collide: false });
    b.add(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 5).rotateX(0.9).translate(x, wy + 0.95, O.z + 0.4), 'ironGreen', { collide: false });
    b.sphere(x, wy + 1.32, O.z, 0.09, 'ironGreen', { seg: 8 });
  }
  b.region = 'high';
  // the wire between the masts that still hold it, sagging a little
  const wire = (pts) => b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => v3(...p))), Math.max(8, pts.length * 6), 0.011, 4), 'ironBlack', { collide: false, uv: 'box' });
  for (let i = 1; i < O.x.length - 1; i++) { const a = O.x[i], c = O.x[i + 1]; wire([[a, wy, tz], [(a + c) / 2, wy - 0.18, tz], [c, wy, tz]]); }
  wire([[O.x[0], wy, tz], [(O.x[0] + O.x[1]) / 2, wy - 0.2, tz], [O.x[1], wy, tz]]);
  b.region = 'low';
  // the snapped end: down from the mast's arm, over the tram's roof, coiled on the paving
  const C = T.tram.car, roof = C.roof + 0.2;
  wire([[O.x[0], wy, tz], [O.x[0] - 1.2, wy - 1.5, tz + 0.1], [C.x1 + 0.3, roof + 0.3, tz + 0.3], [C.x1 - 2.5, roof, tz + 0.5], [C.x1 - 5.0, roof + 0.02, tz - 0.4],
    [C.x1 - 7.0, roof, tz + 0.95], [C.x1 - 7.6, roof - 1.2, C.z1 + 0.35], [C.x1 - 8.0, Y + 0.05, C.z1 + 1.1], [C.x1 - 7.0, Y + 0.03, C.z1 + 1.7], [C.x1 - 6.2, Y + 0.04, C.z1 + 1.1],
    [C.x1 - 6.8, Y + 0.03, C.z1 + 0.7], [C.x1 - 7.6, Y + 0.03, C.z1 + 1.3], [C.x1 - 6.6, Y + 0.03, C.z1 + 2.2]]);
}

// ---------------------------------------------------------------- the restoration scaffold
// In front of the café: tubes and clamps, two lifts of boards (0.9 and 2.7), the third reaching
// the colonnade's roof walk (4.6), where the balustrade was taken down. Each lift is a standing
// climb from the one below (docs/town.md section 4, steps 1-3).
function scaffold(b, rnd) {
  const S = T.scaffold, [l1, l2] = S.lifts;
  const xs = [S.x0 + 0.05, S.x1 - 0.05], zs = [S.z0 + 0.1, (S.z0 + S.z1) / 2, S.z1 - 0.1];
  const tube = (ax, ay, az, cx, cy, cz) => { const l = Math.hypot(cx - ax, cy - ay, cz - az); const g = new THREE.CylinderGeometry(0.024, 0.024, l, 6); g.translate(0, l / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), v3(cx - ax, cy - ay, cz - az).normalize())); g.translate(ax, ay, az); b.add(g, 'ironRusty', { collide: false, uv: 'box', proxy: false }); };
  for (const x of xs) for (const z of zs) { tube(x, Y, z, x, 5.6, z); b.box(x - 0.08, Y, z - 0.08, x + 0.08, Y + 0.01, z + 0.08, 'boards', { collide: false }); }
  for (const y of [l1, l2, T.colonnade.roof]) {
    for (const x of xs) tube(x, y - 0.05, S.z0, x, y - 0.05, S.z1);
    for (const z of zs) tube(S.x0, y - 0.05, z, S.x1, y - 0.05, z);
  }
  for (const y of [l1 + 1.0, l2 + 1.0]) tube(S.x1 - 0.05, y, S.z0, S.x1 - 0.05, y, S.z1);      // guard rails on the square side
  for (const x of xs) tube(x, Y + 0.2, S.z0, x, l2, S.z1);                                       // braces
  // the lifts: boards across the transoms (their tops at 0.9 and 2.7), toe boards. Lift 2 covers
  // only the north half, so on lift 1's south half there is head room to climb up onto it; from
  // lift 2 the colonnade's roof walk is a reach to the west (x -32).
  const half = S.z0 + 1.75;
  for (const [y, z0, z1] of [[l1, S.z0, S.z1], [l2, S.z0, half]]) {
    const n = Math.round((z1 - z0) / 0.7);
    for (let i = 0; i < n; i++) { const a = z0 + 0.02 + (i * (z1 - z0)) / n, c = z0 + ((i + 1) * (z1 - z0)) / n - 0.02; b.box(S.x0, y - 0.05, a, S.x1, y, c, 'boards', { bevel: 0.006 }); }
    b.box(S.x1 - 0.03, y, z0, S.x1, y + 0.15, z1, 'boards', { collide: false });
  }
  // a painted board: the restorer's name, and a tarpaulin hung over the north end
  sign(b, 'fermeture', [S.x1 + 0.03, l1 + 0.45, (S.z0 + S.z1) / 2], [1, 0, 0], 1.6, 0.8);
  b.add(new THREE.PlaneGeometry(1.8, 3.6, 4, 6).rotateY(Math.PI).translate((S.x0 + S.x1) / 2, Y + 2.6, S.z0 - 0.04), 'tramCream', { collide: false, uv: 'box' });
  // scaffold planks and a bucket left at its foot
  for (let i = 0; i < 3; i++) b.box(S.x1 + 0.3 + i * 0.05, Y + i * 0.05, S.z1 + 0.2, S.x1 + 0.55 + i * 0.05, Y + 0.05 + i * 0.05, S.z1 + 2.6, 'boards', { bevel: 0.005 });
  b.cyl(S.x1 + 0.7, Y, S.z0 + 0.6, 0.15, 0.3, 'ironRusty', { seg: 12, rTop: 0.17, collide: false, open: true });
}

// ---------------------------------------------------------------- the plane trees
// Six planes of 1912, 25 m tall now: a trunk of mottled bark, flaring at the foot where the roots
// lift the setts; big limbs from 5 m; the crown of leaf cards (cell `high`), first yellow leaves.
function trees(b, rnd) {
  for (const [x, z] of T.trees) {
    const R = rng(Math.round(x * 31 + z * 17)), h = 23 + R() * 3, lean = (R() - 0.5) * 0.04;
    // trunk: a lathe with a flared foot, tilted a touch
    const trunk = lathe([[0.85, -0.1], [0.62, 0.3], [0.5, 1.2], [0.46, 3.5], [0.42, 6.0], [0.33, 9.0], [0.2, 12.0], [0, 12.1]], 14,
      { rMod: (th) => 1 + 0.06 * Math.sin(th * 3 + x) + 0.04 * Math.sin(th * 7 + z) });
    trunk.rotateZ(lean).translate(x, Y, z);
    b.add(trunk, 'bark', { uv: 'box', collide: false });
    b.cyl(x, Y, z, 0.5, 3.0, 'bark', { seg: 8, collide: true, shadow: false });                 // what you bump into (hidden inside)
    // an iron tree grille round its foot, and the setts lifted by its roots
    b.add(new THREE.RingGeometry(0.9, 1.25, 16).rotateX(-Math.PI / 2).translate(x, Y + 0.012, z), 'ironBlack', { collide: false, uv: 'box' });
    b.decal([x, Y, z], UP, 3.2, 3.2, [3, 0], { rot: R() * 6 });
    // the crown: limbs from 5-12 m, leaf cards in clumps (cell `high`)
    b.region = 'high';
    const limbs = 5 + Math.floor(R() * 3), cards = [];
    for (let i = 0; i < limbs; i++) {
      const a = R() * 6.28, y0 = 5 + R() * 6, len = 4 + R() * 4, ex = x + Math.cos(a) * len * 0.8, ez = z + Math.sin(a) * len * 0.8, ey = Y + y0 + len * 0.7;
      const curve = new THREE.CatmullRomCurve3([v3(x, Y + y0, z), v3((x * 2 + ex) / 3, Y + y0 + len * 0.35, (z * 2 + ez) / 3), v3(ex, ey, ez)]);
      b.add(new THREE.TubeGeometry(curve, 6, 0.2 - i * 0.012, 6), 'bark', { collide: false, uv: 'box' });
      cards.push([ex, ey, ez]);
    }
    cards.push([x, Y + h - 3, z]);
    const card = b.cached('tLeafCard', () => new THREE.PlaneGeometry(3.6, 3.2));
    for (const [cx, cy, cz] of cards) for (let k = 0; k < 7; k++) {
      const m = M4().compose(v3(cx + (R() - 0.5) * 3.5, cy + (R() - 0.3) * 3.2, cz + (R() - 0.5) * 3.5),
        new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - 0.5) * 1.2, R() * 6.28, (R() - 0.5) * 0.8)), v3(1 + R() * 0.6, 1 + R() * 0.5, 1));
      b.inst(card, 'planeLeaves', m, { shadow: true });
    }
    for (let k = 0; k < 10; k++) {            // the crown's top and edges
      const a = R() * 6.28, d = 2 + R() * 5.5;
      const m = M4().compose(v3(x + Math.cos(a) * d, Y + 12 + R() * (h - 14), z + Math.sin(a) * d), new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - 0.5) * 1.4, R() * 6.28, 0)), v3(1.2, 1.1, 1));
      b.inst(card, 'planeLeaves', m, { shadow: true });
    }
    b.region = 'low';
    // fallen leaves under it: drifts against the grille and blown across the setts
    for (let k = 0; k < 6; k++) { const a = R() * 6.28, d = 1.5 + R() * 5; b.decal([x + Math.cos(a) * d, Y, z + Math.sin(a) * d], UP, 1.4 + R() * 1.5, 1.2 + R() * 1.2, [3, 0], { rot: R() * 6 }); }
  }
}

// ---------------------------------------------------------------- lamp posts (group `posts`)
// Eight 4.5 m cast-iron posts on a ring of 11 m round the bandstand, two by the perron. Electric
// bulbs since 1958 in the 1912 lanterns; off until the lamps come on at dusk (town.play.js).
function lampPosts(b) {
  const L = T.lamps.posts, [cx, cz] = T.bandstand.c;
  const post = b.cached('tLampPost', () => lathe([[0.2, 0], [0.2, 0.12], [0.15, 0.2], [0.13, 0.55], [0.09, 0.7], [0.075, 3.4], [0.1, 3.5], [0.06, 3.65], [0.06, 3.9], [0.11, 3.95], [0, 3.96]], 10));
  const cage = b.cached('tLampCage', () => merge([
    ...[0, 1, 2, 3].map((i) => new THREE.BoxGeometry(0.02, 0.5, 0.02).translate(Math.sin(i * 1.571 + 0.785) * 0.17, 0.25, Math.cos(i * 1.571 + 0.785) * 0.17)),
    new THREE.CylinderGeometry(0.05, 0.27, 0.22, 4, 1, false, Math.PI / 4).translate(0, 0.61, 0), new THREE.SphereGeometry(0.05, 6, 4).translate(0, 0.76, 0),
  ]));
  const spots = [];
  for (let k = 0; k < L.n; k++) { const a = Math.PI / 8 + (k / L.n) * Math.PI * 2; spots.push([cx + Math.sin(a) * L.r, cz + Math.cos(a) * L.r]); }
  spots.push(...L.perron);
  spots.forEach(([x, z], i) => {
    const base = groundAt(x, z);
    b.inst(post, 'ironGreen', at(x, base, z));
    b.solid(x - 0.14, base, z - 0.14, x + 0.14, base + 3.9, z + 0.14);
    b.region = 'high';
    b.inst(cage, 'ironGreen', at(x, base + 3.95, z), { shadow: false });
    b.region = 'low';
    const glow = new THREE.CylinderGeometry(0.16, 0.12, 0.45, 8, 1, false, Math.PI / 4).translate(x, base + 4.2, z);
    b.lamp(x, base + 4.2, z, { glow, cord: false, group: 'posts', id: 'post' + (i + 1), power: 26, range: 15, color: 0xffcf96 });
  });
}

// ---------------------------------------------------------------- street furniture
function furniture(b, rnd) {
  // The advertising column: posters of the 1978/79 season, and over them the closure notice
  // of 24 March 1979 (the notice is the newest thing on it, and already 47 years old).
  const A = T.advertisingColumn, [ax, az] = A.c, ar = A.d / 2;
  b.cyl(ax, Y, az, ar + 0.06, 0.35, 'ironGreen', { seg: 18 });
  b.cyl(ax, Y + 0.35, az, ar, A.h - 0.6, 'posterPaper', { seg: 18 });
  b.add(lathe([[ar + 0.04, 0], [ar + 0.12, 0.1], [ar + 0.12, 0.2], [ar * 0.7, 0.45], [0.12, 0.7], [0.05, 0.9], [0, 0.95]], 18).translate(ax, Y + A.h - 0.25, az), 'ironGreen', { collide: false });
  const posters = ['poster.season', 'poster.recital', 'poster.operette', 'poster.bal', 'poster.jazz', 'poster.trio', 'poster.requiem', 'poster.printemps'];
  posters.forEach((name, i) => {
    const a = (i / posters.length) * Math.PI * 2 + 0.2, n = [Math.sin(a), 0, Math.cos(a)];
    print.poster(b, name, { pos: [ax + n[0] * (ar + 0.004), Y + 1.65 + (i % 2) * 0.15, az + n[2] * (ar + 0.004)], normal: n, size: 1.0, peel: i % 3 === 0 ? 0.5 : 0, bulge: 0.6, seed: i + 1 });
  });
  print.poster(b, 'poster.cloture', { pos: [ax, Y + 1.6, az + ar + 0.03], normal: [0, 0, 1], size: 0.7, peel: 0.2, seed: 9 });
  // The transformer kiosk in the low corner's water: blown open at 21:47, scorched, a tide line.
  const [kx, kz] = T.transformer.c, g = groundAt(kx, kz);
  b.box(kx - 1.3, g - 0.1, kz - 1.0, kx + 1.3, g + 2.9, kz + 1.0, 'concreteOld', { bevel: 0.03 });
  b.box(kx - 1.45, g + 2.9, kz - 1.15, kx + 1.45, g + 3.1, kz + 1.15, 'sandstone', { bevel: 0.02 });
  b.box(kx - 0.5, g, kz - 1.06, kx + 0.5, g + 2.1, kz - 1.0, 'voidDark', { collide: false });   // the dark inside
  b.obox(kx - 0.95, g + 1.05, kz - 1.45, 0.06, 2.05, 0.95, 1.1, 'ironGreen', { collide: false });                       // the door, blown open
  b.decal([kx, g + 2.4, kz - 1.005], [0, 0, -1], 1.8, 1.3, [2, 1], { up: UP });                                          // scorch
  b.decal([kx, T.lowCorner.water + 0.45, kz - 1.005], [0, 0, -1], 2.6, 0.3, [1, 1], { up: UP });                         // tide line
  b.decal([kx + 1.305, g + 1.2, kz], [1, 0, 0], 1.8, 2, [1, 1], { up: UP });
  // a bench by the tram stop and one under the café's trees, facing the square
  bench(b, -12, -31.5, 0);
  bench(b, 3.5, -48.7, Math.PI);
  bench(b, -3.5, -48.7, Math.PI);
  // a bollard line along the tram stop's edge
  const boll = b.cached('tBollard', () => lathe([[0.12, 0], [0.12, 0.06], [0.09, 0.1], [0.08, 0.6], [0.1, 0.65], [0.1, 0.7], [0.05, 0.8], [0, 0.82]], 10));
  for (let x = -16; x <= 8; x += 3) b.inst(boll, 'ironGreen', at(x, Y, -31.0), { collide: true });
}

// ---------------------------------------------------------------- what the audience dropped
// The night of 23 March 1979: the audience waded out of the Kursaal and crossed the square in the
// dark toward the tram. Programmes, tickets and newspapers lie where they fell, pressed into the
// setts by 47 winters; a glove, an umbrella.
function litter(b, rnd) {
  const route = [[0, -50], [-2, -46], [-6, -40], [-10, -36], [-14, -32], [-18, -31]];
  const sheets = ['programme.cover', 'programme.inner', 'ticket.parterre', 'ticket.balcon', 'programme.back', 'news.front'];
  for (let i = 0; i < route.length - 1; i++) {
    const [ax, az] = route[i], [cx, cz] = route[i + 1];
    print.scatter(b, sheets, { x0: Math.min(ax, cx) - 2, z0: Math.min(az, cz) - 1, x1: Math.max(ax, cx) + 2, z1: Math.max(az, cz) + 1, y: Y }, 6, { seed: 30 + i, wet: 0.2 });
  }
  print.scatter(b, sheets, { x0: 6, z0: -45, x1: 20, z1: -38, y: Y }, 8, { seed: 51, wet: 0.2 });
  print.scatter(b, sheets, { x0: 26, z0: -48, x1: 33, z1: -40, y: Y }, 6, { seed: 52 });
  print.floating(b, ['programme.cover', 'ticket.parterre'], { x0: 14, z0: -30, x1: 30, z1: -24, level: T.lowCorner.water }, 6, { seed: 53 });
  // a glove by the bandstand's steps, an umbrella under a bench
  b.obox(1.6, Y + 0.012, -33.9, 0.2, 0.02, 0.1, 0.6, 'tramOxblood', { collide: false });
  b.add(new THREE.CylinderGeometry(0.012, 0.05, 0.85, 8).rotateZ(1.5).rotateY(0.4).translate(-6.3, Y + 0.05, -34.8), 'ironBlack', { collide: false });
}

// ---------------------------------------------------------------- the zone's settings
function setup(b) {
  // bounce light: the square's air (the grid stays under the roofs' height: above them is sky)
  b.gi = { min: [-38, -1.2, -50], max: [52, 8, -22.6], res: [18, 4, 7] };
  b.env = { pos: [4, 1.6, -38], min: [-38, -1.3, -50], max: [52, 20, -22.6] };
  b.bake = { times: { golden: 0, dusk: 2 }, time: 0, glass: 0.6 };
  b.lightmap.density = Math.min(b.lightmap.density || 8, 6);    // a big outdoor zone: 6 px/m (two pages; at 4 the rims and kerbs were 2 pixels tall)
  b.spawns.start = { pos: [0, T.perron.y + 0.05, -24.0], yaw: 0 };                // on the perron, facing the Kursaal
  b.spawns.kursaalSteps = { pos: [0, 0.05, -61.2], yaw: Math.PI };
  // A new game starts here (the story's first mission): on the street in front of the perron, Dutoit
  // and the van's open back doors ahead to the west.
  b.spawns.van = { pos: [-2.6, T.y.street + 0.05, -29.6], yaw: Math.atan2(5.0, -2.1) };
  // bookmarks (docs/town.md "Bookmarks"): pos, look
  const M = b.marks, E = 1.62;
  M.kursaalSteps = { pos: [1.5, 0 + E, -61.3], look: [4, -0.4, -36] };
  M.bandstand = { pos: [-1.4, T.bandstand.floor + E, -39.6], look: [1, 2.5, -60] };
  M.buvette = { pos: [13.6, Y + E, -40.6], look: [12.6, 0.4, -46.5] };
  M.buvetteInside = { pos: [14.6, T.buvette.floor + E, -44.4], look: [13.1, -0.25, -47.1] };
  M.fountain = { pos: [16.8, -0.45 + 1.55, -29.2], look: [22, 0.9, -36] };   // the Lyre Fountain from the south-west
  M.lowCorner = { pos: [15.5, -0.95 + E, -33.2], look: [26, -1.0, -27.5] };
  M.tram = { pos: [-23.0, Y + E, -31.6], look: [-12, 0.4, -29.2] };
  M.tramInside = { pos: [-24.4, T.tram.car.floor + E, -29.1], look: [-12, 0.7, -28.9] };
  M.colonnade = { pos: [-33.4, Y + E, -48.5], look: [-33.6, 0.6, -24] };
  M.cafe = { pos: [-16.0, Y + E, -45.5], look: [-36, 0.4, -47] };
  M.pianoShop = { pos: [-32.5, Y + E, -41.0], look: [-35.5, 0.6, -41.8] };
  M.backRoom = { pos: [-39.0, Y + E, -40.0], look: [-43.8, 0.2, -42.5] };
  M.rueDuParc = { pos: [-34.5, Y + E, -36.3], look: [-58, 0.6, -36.3] };
  M.garage = { pos: [-46.0, Y + E, -36.6], look: [-48.5, 0.2, -33.5] };
  M.patisserie = { pos: [30.0, Y + E, -38.8], look: [34.2, 0.6, -38.5] };
  M.backStair = { pos: [46.5, Y + E, -36.0], look: [42.5, 1.6, -39.0] };
  M.upstairs = { pos: [40.2, 3.6 + E, -39.6], look: [41.7, 5.0, -38.0] };
  M.northDoor = { pos: [0.4, T.perron.y + E, -24.2], look: [0, 3.5, -62] };
  M.colonnadeRoof = { pos: [-34.5, T.colonnade.roof + E, -45.0], look: [-31, 3.8, -48.5] };
  // the views to measure (tools/shots.js --zone town --marks all) and the ones the brief names
  M.square = { pos: [-8.5, Y + E, -28.2], look: [6, 1.6, -48] };
  // the company's van and the spot for the first air station by its open doors (docs/dive.md)
  M.van = { pos: [-2.6, Y + E, -29.6], look: [-8.5, -0.1, -25.6] };
  M.airStation1 = { pos: [-3.6, Y + E, -26.0], look: [T.van.station1.pos[0], T.van.station1.pos[1], T.van.station1.pos[2]] };
}

// A sign from the town's sign picture (town.mats.js SIGN_CELLS) as a flat card at pos, facing n.
export function sign(b, name, pos, n, w, h, { up = [0, 1, 0] } = {}) {
  const [u0, v0, u1, v1] = signUV(name);
  const N = v3(...n).normalize(), U = v3(...up), X = new THREE.Vector3().crossVectors(U, N).normalize(), Yv = new THREE.Vector3().crossVectors(N, X).normalize();
  const C = v3(...pos).addScaledVector(N, 0.004), c = (sx, sy) => C.clone().addScaledVector(X, sx * w / 2).addScaledVector(Yv, sy * h / 2);
  const q = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], P = [], NN = [], UV = [];
  for (const k of [0, 1, 2, 0, 2, 3]) { P.push(q[k].x, q[k].y, q[k].z); NN.push(N.x, N.y, N.z); UV.push(...uv[k]); }
  b.addArrays(new Float32Array(P), new Float32Array(NN), 'townSigns', new Float32Array(UV), [1, 1], false, false);
}
