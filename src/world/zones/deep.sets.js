// deep.sets.js: the set kit of the Deep (cells, frozen people, seats, stages) and its simpler
// districts (the cabaret, the marionette quarter). The opera palace, the way in, is in
// deep.opera.js; the streaming, water, light and music in deep.js; WHERE things are, in
// deep.layout.js.
//
// Why cells: a district is a hundred metres across, but in the water you see 30 m. Each district
// is built as square cells (DEEP.stream.cell metres), each its own few merged meshes, and deep.js
// only draws the cells within DEEP.stream.draw metres of the eye. So the cost of a view is the
// water's reach, not the district's size.
//
// Why generators: a district takes far longer to build than a frame lasts. Every builder here is
// a generator that yields between pieces, so the streamer (src/world/stream.js) can build it a few
// milliseconds a frame while the player swims.
//
// The people are frozen: whole audiences in their rows, performers mid-gesture. They are eerie
// (grey skin gone pale in the dark water, dark eyes, all turned the same way), never gory.
import * as THREE from 'three';
import { ZoneBuilder } from '../kit/builder.js';
import { boxUV } from '../kit/geom.js';
import { rng } from '../../util.js';
import { DEEP } from './deep.layout.js';
import { dressCabaret, dressMarionette, dressed } from './deep.dress.js';

// ---------------------------------------------------------------- cells
// A district under construction: one ZoneBuilder per cell, picked by where a piece stands.
export class Cells {
  constructor(name, mats, area, size = DEEP.stream.cell) {
    this.name = name; this.mats = mats; this.area = area; this.size = size;
    this.map = new Map();
    this.marks = {}; this.spawns = {}; this.updaters = []; this.stages = [];
  }
  at(x, z) {
    const i = Math.floor(x / this.size), k = Math.floor(z / this.size), key = i + ',' + k;
    let c = this.map.get(key);
    if (!c) {
      const b = new ZoneBuilder(this.name, this.mats);
      b.lightmap = null;   // no baked light down here: the Deep is lit by its lamps and the helmet lamp
      this.map.set(key, (c = { b, i, k }));
    }
    return c.b;
  }
  // The builder's calls, sent to the cell of the piece's middle.
  box(x0, y0, z0, x1, y1, z1, mat, o) { this.at((x0 + x1) / 2, (z0 + z1) / 2).box(x0, y0, z0, x1, y1, z1, mat, o); return this; }
  obox(cx, cy, cz, sx, sy, sz, rot, mat, o) { this.at(cx, cz).obox(cx, cy, cz, sx, sy, sz, rot, mat, o); return this; }
  cyl(x, y0, z, r, h, mat, o) { this.at(x, z).cyl(x, y0, z, r, h, mat, o); return this; }
  sphere(x, y, z, r, mat, o) { this.at(x, z).sphere(x, y, z, r, mat, o); return this; }
  shape(geo, mat, o) { this.at(o.pos[0], o.pos[2]).shape(geo, mat, o); return this; }
  lamp(x, y, z, o) { const b = this.at(x, z); b.lamp(x, y, z, o); return b.lamps[b.lamps.length - 1]; }
  sconce(x, y, z, nx, nz, o) { const b = this.at(x, z); b.sconce(x, y, z, nx, nz, o); return b.lamps[b.lamps.length - 1]; }
  // One copy of a repeated piece at (x, y, z), turned by yaw (0: facing -z, north), tipped
  // forward by `tilt` and sideways by `roll` (seats sunk crooked into the silt), scaled by `s`.
  put(geo, mat, x, y, z, { yaw = 0, tilt = 0, roll = 0, s = 1, collide = false } = {}) {
    _q.setFromEuler(_e.set(tilt, yaw, roll, 'YXZ'));
    _m.compose(_p.set(x, y, z), _q, _s.set(s, s, s));
    this.at(x, z).inst(geo, mat, _m, { shadow: false, collide });
    return this;
  }
  // A floor of silt: one slab per cell, so each cell's floor goes with it.
  silt(x0, x1, z0, z1, y, { mat = 'silt', t = 1 } = {}) {
    const S = this.size;
    for (let x = Math.floor(x0 / S) * S; x < x1; x += S) for (let z = Math.floor(z0 / S) * S; z < z1; z += S) {
      const a = Math.max(x, x0), b = Math.min(x + S, x1), c = Math.max(z, z0), d = Math.min(z + S, z1);
      if (b > a && d > c) this.box(a, y - t, c, b, y, d, mat, { bevel: 0 });
    }
    return this;
  }

  // Build every cell (a yield after each), then make them one zone. The zone has the fields the
  // world and the systems read (see ZoneBuilder.build), plus `cells` (deep.js draws only the near
  // ones) and `stages` (the music, src/audio/deepmusic.js).
  *finish() {
    const zone = {
      name: this.name, group: new THREE.Group(), full: new THREE.Group(), proxy: new THREE.Group(),
      bvh: null, extraColliders: [], movers: [], tris: 0, proxyTris: 0,
      bounds: new THREE.Box3(new THREE.Vector3(this.area.x0, this.area.y0, this.area.z0), new THREE.Vector3(this.area.x1, this.area.y1, this.area.z1)),
      lamps: [], waters: [], stains: [], interact: [], bodies: [], spawns: this.spawns, marks: this.marks,
      updaters: this.updaters, neighbors: [], gi: null, env: null, lightmap: null, bake: {}, wind: null,
      cloths: [], hangs: [], cells: [], stages: this.stages, deep: true,
    };
    zone.group.name = this.name; zone.proxy.visible = false;
    zone.group.add(zone.full, zone.proxy);
    for (const c of this.map.values()) {
      // (a cell with nothing solid still needs a collision tree: one tiny triangle box far below)
      if (!c.b.col.length) c.b.solid(c.i * this.size, -900, c.k * this.size, c.i * this.size + 0.01, -899.99, c.k * this.size + 0.01);
      const z = c.b.build();
      yield;
      // No sun reaches the Deep, so nothing here needs to be drawn into a shadow map.
      z.group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      z.group.name = `${this.name}:${c.i},${c.k}`;
      zone.group.add(z.group);
      zone.tris += z.tris; zone.lamps.push(...z.lamps);
      if (!zone.bvh) zone.bvh = z.bvh; else zone.extraColliders.push(z.bvh);
      z.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(z.group);
      zone.cells.push({ group: z.group, box, tris: z.tris, colGeo: z.colGeo });
    }
    return zone;
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

// ---------------------------------------------------------------- shapes with colours
// A piece of a figure: a primitive placed in the figure's own space, painted one colour.
function part(geo, col, pos, rot = [0, 0, 0], scale = [1, 1, 1]) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone());
  _m.compose(_p.set(pos[0], pos[1], pos[2]), _q.setFromEuler(_e.set(rot[0], rot[1], rot[2], 'XYZ')), _s.set(scale[0], scale[1], scale[2]));
  g.applyMatrix4(_m);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
// Glue coloured parts into one geometry (position, normal, colour; uv from a box projection).
function glue(parts) {
  const cat = (name, size) => { let n = 0; for (const g of parts) n += g.attributes[name].count * size; const out = new Float32Array(n); let o = 0; for (const g of parts) { out.set(g.attributes[name].array.subarray(0, g.attributes[name].count * size), o); o += g.attributes[name].count * size; } return new THREE.BufferAttribute(out, size); };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', cat('position', 3)); g.setAttribute('normal', cat('normal', 3)); g.setAttribute('color', cat('color', 3));
  return boxUV(g, 0.5);
}

// Colours of the drowned (linear, before the material's own white): skin gone grey-green, the
// clothes faded toward the silt. Kept dark: the helmet lamp finds them, the water keeps them.
const SKIN = [0.5, 0.53, 0.48], EYE = [0.015, 0.015, 0.02], HAIR = [0.06, 0.05, 0.045];
const CLOTH = {
  suit: [0.05, 0.05, 0.06], shirt: [0.55, 0.55, 0.5], gown: [0.32, 0.07, 0.09], gownBlue: [0.12, 0.15, 0.26],
  ivory: [0.62, 0.58, 0.48], uniform: [0.14, 0.1, 0.18], spangle: [0.55, 0.42, 0.18], wood: [0.28, 0.16, 0.08], gilt: [0.5, 0.38, 0.14],
};

const BOX = new THREE.BoxGeometry(1, 1, 1), BALL = new THREE.SphereGeometry(1, 10, 7), ROD = new THREE.CylinderGeometry(1, 1, 1, 7);

// The head: a skull-shaped ball, two dark eye hollows, hair or a hat. Faces -z.
function head(P, y, { tilt = 0, turn = 0, hat = false, hair = HAIR, z = 0 } = {}) {
  const r = 0.11;
  P.push(part(BALL, SKIN, [0, y, z], [tilt, turn, 0], [r, r * 1.18, r * 1.05]));
  for (const s of [-1, 1]) P.push(part(BOX, EYE, [s * 0.04 + Math.sin(turn) * -0.1, y + 0.02 - tilt * 0.08, z - 0.1 + tilt * 0.02], [tilt, turn, 0], [0.035, 0.022, 0.02]));
  if (hat) { P.push(part(ROD, CLOTH.suit, [0, y + 0.14, z], [tilt, 0, 0], [0.105, 0.14, 0.105])); P.push(part(ROD, CLOTH.suit, [0, y + 0.075, z], [tilt, 0, 0], [0.17, 0.012, 0.17])); }
  else P.push(part(BALL, hair, [0, y + 0.035, z + 0.02], [tilt, turn, 0], [r * 1.05, r * 1.05, r * 1.05]));
}

// Figures, in their own space: origin on the floor (seated: on the floor under the seat's front
// edge), facing -z. Each kind is one geometry, drawn instanced wherever it sits.
const FIGURES = {
  // in the audience: upright, hands in the lap, eyes on the stage
  seatedSuit(P) { seated(P, CLOTH.suit, CLOTH.shirt, { hat: false }); },
  seatedGown(P) { seated(P, CLOTH.gown, CLOTH.gown, { tilt: 0.25, turn: 0.15 }); },
  seatedBlue(P) { seated(P, CLOTH.gownBlue, CLOTH.ivory, { tilt: -0.1 }); },
  // head sunk on the chest, as if asleep; the only one that does not watch
  seatedBowed(P) { seated(P, CLOTH.suit, CLOTH.shirt, { tilt: 0.7, slump: 0.18 }); },
  // turned round in its seat, looking back at whoever swims in behind it
  seatedTurned(P) { seated(P, CLOTH.uniform, CLOTH.shirt, { turn: 2.4, twist: 0.5 }); },
  // performers
  soprano(P) {
    standing(P, CLOTH.ivory, { arms: 'raised', skirt: CLOTH.ivory, tilt: -0.35 });
  },
  chorus(P) { standing(P, CLOTH.uniform, { arms: 'front', skirt: CLOTH.uniform }); },
  dancer(P) { standing(P, CLOTH.spangle, { arms: 'out', kick: true, skirt: CLOTH.spangle, short: true }); },
  cellist(P) {
    seated(P, CLOTH.suit, CLOTH.shirt, { arms: 'play', tilt: 0.2 });
    P.push(part(BALL, CLOTH.wood, [0, 0.55, -0.32], [0.25, 0, 0], [0.2, 0.36, 0.1]));
    P.push(part(ROD, CLOTH.wood, [0, 1.0, -0.42], [0.25, 0, 0], [0.018, 0.5, 0.018]));
  },
  violinist(P) {
    seated(P, CLOTH.suit, CLOTH.shirt, { arms: 'violin', turn: -0.4, tilt: -0.15 });
    P.push(part(BALL, CLOTH.wood, [0.16, 1.2, -0.12], [0, 0.6, 0.4], [0.06, 0.03, 0.17]));
  },
  pianist(P) { seated(P, CLOTH.suit, CLOTH.shirt, { arms: 'play', tilt: 0.35 }); },
  // a marionette: stiff, too thin, its limbs hanging from strings it no longer needs
  puppet(P) { standing(P, CLOTH.gilt, { arms: 'out', skirt: CLOTH.gown, thin: true, tilt: 0.3 }); },
};

function seated(P, coat, shirt, { tilt = 0, turn = 0, twist = 0, slump = 0, hat = false, arms = 'lap' } = {}) {
  for (const s of [-1, 1]) {
    P.push(part(BOX, coat, [s * 0.1, 0.5, -0.2], [0, 0, 0], [0.14, 0.14, 0.46]));      // thighs
    P.push(part(BOX, coat, [s * 0.1, 0.24, -0.42], [0, 0, 0], [0.12, 0.48, 0.13]));    // shins
    P.push(part(BOX, CLOTH.suit, [s * 0.1, 0.03, -0.47], [0, 0, 0], [0.11, 0.06, 0.24]));   // shoes
  }
  P.push(part(BOX, coat, [0, 0.86 - slump * 0.3, 0.02 + slump * 0.3], [slump, twist, 0], [0.4, 0.6, 0.24]));   // torso
  P.push(part(BOX, shirt, [0, 0.98 - slump * 0.3, -0.105 + slump * 0.3], [slump, twist, 0], [0.12, 0.28, 0.02]));
  const ny = 1.25 - slump * 0.35, nz = 0.02 + slump * 0.45;
  P.push(part(ROD, SKIN, [0, ny - 0.05, nz], [0, 0, 0], [0.05, 0.12, 0.05]));
  head(P, ny + 0.09, { tilt, turn, hat, z: nz });
  for (const s of [-1, 1]) {
    if (arms === 'lap') {
      P.push(part(BOX, coat, [s * 0.25, 0.82, 0.0], [0.25, 0, 0], [0.1, 0.42, 0.12]));
      P.push(part(BOX, coat, [s * 0.18, 0.62, -0.2], [1.45, 0, 0], [0.09, 0.32, 0.1]));
      P.push(part(BALL, SKIN, [s * 0.13, 0.62, -0.38], [0, 0, 0], [0.05, 0.03, 0.07]));
    } else if (arms === 'play') {
      P.push(part(BOX, coat, [s * 0.25, 0.86, -0.08], [0.7, 0, 0], [0.1, 0.4, 0.12]));
      P.push(part(BOX, coat, [s * 0.15, 0.78, -0.36], [1.5, s * 0.4, 0], [0.09, 0.32, 0.1]));
    } else if (arms === 'violin') {
      P.push(part(BOX, coat, [s * 0.25, 1.0, -0.1], [s > 0 ? 1.2 : 0.9, 0, s * 0.5], [0.1, 0.4, 0.12]));
      P.push(part(BOX, coat, [s * 0.12, 1.16, -0.3], [1.6, s * 0.7, 0], [0.09, 0.32, 0.1]));
    }
  }
}

function standing(P, coat, { arms = 'down', kick = false, skirt = null, short = false, thin = false, tilt = 0 } = {}) {
  const w = thin ? 0.6 : 1;
  for (const s of [-1, 1]) {
    const k = kick && s > 0;
    P.push(part(BOX, k ? SKIN : CLOTH.suit, [s * 0.1, k ? 0.72 : 0.42, k ? -0.36 : 0], [k ? 1.25 : 0, 0, 0], [0.13 * w, 0.84, 0.15 * w]));
  }
  if (skirt) P.push(part(ROD, skirt, [0, short ? 0.82 : 0.5, 0], [0, 0, 0], [short ? 0.26 : 0.3, short ? 0.24 : 0.92, short ? 0.22 : 0.26]));
  P.push(part(BOX, coat, [0, 1.13, 0], [0, 0, 0], [0.38 * w, 0.6, 0.22 * w]));
  P.push(part(ROD, SKIN, [0, 1.48, 0], [0, 0, 0], [0.05, 0.12, 0.05]));
  head(P, 1.62, { tilt });
  for (const s of [-1, 1]) {
    if (arms === 'raised') {      // flung up and out, the last note held for a century
      P.push(part(BOX, coat, [s * 0.36, 1.52, -0.08], [0.4, 0, s * -2.3], [0.09, 0.62, 0.1]));
      P.push(part(BALL, SKIN, [s * 0.6, 1.76, -0.18], [0, 0, 0], [0.05, 0.07, 0.04]));
    } else if (arms === 'out') {
      P.push(part(BOX, thin ? SKIN : coat, [s * 0.45, 1.33, 0], [0, 0, s * -1.45], [0.08, 0.62 * w + 0.2, 0.09]));
    } else if (arms === 'front') {
      P.push(part(BOX, coat, [s * 0.24, 1.22, -0.2], [1.1, 0, 0], [0.09, 0.5, 0.1]));
    } else P.push(part(BOX, coat, [s * 0.26, 1.12, 0], [0, 0, 0], [0.09, 0.6, 0.1]));
  }
}

const _figs = new Map();
export function figureGeo(kind) {
  if (!_figs.has(kind)) { const P = []; FIGURES[kind](P); _figs.set(kind, glue(P)); }
  return _figs.get(kind);
}
export const FIGURE_KINDS = Object.keys(FIGURES);

// A theatre seat: velvet cushion and back (one geometry), iron standards (another). Origin on
// the floor under the front edge of the cushion, facing -z (the seated figures fit it).
const _seat = {};
export function seatGeos() {
  if (!_seat.velvet) {
    const g = (parts) => { const P = parts.map(([pos, sc, rot]) => part(BOX, [1, 1, 1], pos, rot || [0, 0, 0], sc)); return glue(P); };
    _seat.velvet = g([[[0, 0.42, 0.2], [0.5, 0.1, 0.44]], [[0, 0.78, 0.44], [0.5, 0.62, 0.08], [-0.12, 0, 0]]]);
    _seat.frame = g([[[-0.27, 0.42, 0.24], [0.04, 0.84, 0.5]], [[0.27, 0.42, 0.24], [0.04, 0.84, 0.5]]]);
  }
  return _seat;
}

// Rows of seats facing -z (north; `face` turns them) with the frozen audience in them. Every seat has someone in it
// unless `empty` says otherwise: the odd empty seat is worse than a full row.
// `sink`: how far the rows have settled into the silt, crooked (0 = upright on a floor).
export function audience(C, { x0, x1, z0, rows, y, face = 0, pitch = 0.95, gap = 0.56, aisle = null, skip = null, seed = 1, empty = 0.12, sink = 0, floorAt = null, kinds = ['seatedSuit', 'seatedGown', 'seatedSuit', 'seatedBlue', 'seatedBowed'] }) {
  const R = rng(seed), S = seatGeos();
  let n = 0;
  for (let r = 0; r < rows; r++) {
    const z = z0 + r * pitch;
    for (let x = x0; x <= x1 + 1e-6; x += gap) {
      if (aisle && Math.abs(x - aisle[0]) < aisle[1] / 2) continue;
      if (skip && skip(x, z)) continue;
      const yy = floorAt ? floorAt(z) : y;
      const tilt = sink ? (R() - 0.5) * sink : 0, roll = sink ? (R() - 0.5) * sink : 0, dy = sink ? -R() * sink * 0.5 : 0;
      C.put(S.velvet, 'velvet', x, yy + dy, z, { tilt, roll, yaw: face });
      C.put(S.frame, 'iron', x, yy + dy, z, { tilt, roll, yaw: face });
      if (R() < empty) continue;
      // one in forty has turned round to look behind
      const kind = R() < 0.025 ? 'seatedTurned' : kinds[Math.floor(R() * kinds.length)];
      C.put(figureGeo(kind), 'figure', x, yy + dy, z + 0.02, { tilt, roll, yaw: face + (R() - 0.5) * 0.08 });
      n++;
    }
  }
  return n;
}

// A stage: boards, a proscenium (two piers and a lintel), curtains drawn half open, footlights,
// and the performers on it. The stage opens toward `dir` (+1: toward +z, south; -1: north).
// (x, z): the middle of its front edge; floor: its boards' top; w, d: width and depth; h: the
// opening's height. Returns the middle of the stage, where its music comes from.
export function stage(C, { x, z, floor, w, d, h, dir = 1, curtain = [0.32, 0.05, 0.06], frame = 'gilt', lamps = 2, lampColor = 0xffb070, power = 26, backdrop = null, performers = [] }) {
  const back = z - dir * d, zf = Math.min(z, back), zb = Math.max(z, back);
  C.box(x - w / 2, floor - 1.2, zf, x + w / 2, floor, zb, 'wood');                            // the boards
  C.box(x - w / 2 - 0.3, floor - 1.2, z - 0.15, x + w / 2 + 0.3, floor + 0.12, z + 0.15, 'black');   // the apron's lip
  const pw = 1.6;
  for (const s of [-1, 1]) C.box(x + s * (w / 2 + pw / 2) - pw / 2, floor - 1.2, z - 0.6, x + s * (w / 2 + pw / 2) + pw / 2, floor + h, z + 0.6, 'plaster');
  C.box(x - w / 2 - pw, floor + h, z - 0.6, x + w / 2 + pw, floor + h + 2.4, z + 0.6, 'plaster');
  // gilt frame round the opening
  C.box(x - w / 2 - 0.25, floor + h - 0.05, z + dir * 0.62, x + w / 2 + 0.25, floor + h + 0.3, z + dir * 0.7, frame, { collide: false });
  for (const s of [-1, 1]) C.box(x + s * (w / 2 + 0.12) - 0.13, floor, z + dir * 0.62, x + s * (w / 2 + 0.12) + 0.13, floor + h, z + dir * 0.7, frame, { collide: false });
  // curtains: heavy folds, each side drawn back to a third of the opening
  const cz = z - dir * 0.8;
  const folds = 8, step = w / 3 / folds;
  for (const s of [-1, 1]) for (let i = 0; i < folds; i++) {
    const fx = x + s * (w / 2 - (i + 0.5) * step);
    C.at(fx, cz).cyl(fx, floor, cz + (i % 2) * 0.1 * dir, step * 0.62, h, 'velvet', { seg: 8, collide: false, rTop: step * 0.5 });
  }
  C.box(x - w / 2, floor + h - 1.6, cz - 0.15, x + w / 2, floor + h, cz + 0.15, 'velvet', { collide: false });   // the valance
  // side and back walls of the stage house
  for (const s of [-1, 1]) C.box(x + s * (w / 2 + 0.2) - 0.2, floor, zf, x + s * (w / 2 + 0.2) + 0.2, floor + h + 2.4, zb, 'plaster');
  if (backdrop) C.box(x - w / 2, floor, back - dir * 0.2, x + w / 2, floor + h + 2.4, back, 'canvas', { tint: backdrop, bevel: 0 });
  // footlights: a row of bulbs in a trough along the front, still glowing
  const fl = Math.max(4, Math.round(w / 0.9));
  C.box(x - w / 2 + 0.3, floor, z - dir * 0.45, x + w / 2 - 0.3, floor + 0.14, z - dir * 0.25, 'brass', { collide: false });
  for (let i = 0; i < fl; i++) { const bx = x - w / 2 + 0.6 + (i * (w - 1.2)) / (fl - 1); C.at(bx, z).sphere(bx, floor + 0.16, z - dir * 0.35, 0.05, 'bulb', { seg: 6 }); }
  const out = [];
  for (let i = 0; i < lamps; i++) {
    const lx = x + (lamps === 1 ? 0 : (i / (lamps - 1) - 0.5) * w * 0.6);
    out.push(C.lamp(lx, floor + Math.min(h, 7.5), z - dir * Math.min(d * 0.4, 8), { drop: 1.2, r: 0.16, color: lampColor, power, range: 13, group: 'stage' }));
  }
  for (const p of performers) C.put(figureGeo(p.kind), 'figure', x + p.x, floor + (p.y || 0), z - dir * p.d, { yaw: (dir > 0 ? Math.PI : 0) + (p.yaw || 0), s: p.s || 1 });
  return { pos: [x, floor + 1.6, z - dir * d * 0.45], lamps: out };
}

// A facade along x (face toward `face`: +1 east, -1 west) or along z: storeys of windows (dark
// hollows with a frame), a cornice, pilasters. Cheap: boxes only.
export function facade(C, { axis = 'z', at, s0, s1, y0, y1, face = 1, storey = 4.2, bay = 3.2, mat = 'plaster', trim = 'stone', glowP = 0, seed = 3, tint = null }) {
  const R = rng(seed), t = 0.6;
  // (in the face's own terms: a along it, b up, d out of it toward `face`)
  const o = (k) => at + face * k;
  const W = (a0, a1, b0, b1, d0, d1, m, opt) => { const lo = Math.min(o(d0), o(d1)), hi = Math.max(o(d0), o(d1)); return axis === 'z' ? C.box(lo, b0, a0, hi, b1, a1, m, opt) : C.box(a0, b0, lo, a1, b1, hi, m, opt); };
  // the wall, in pieces a cell wide so each cell keeps its own
  for (let s = s0; s < s1 - 0.01; s += 16) W(s, Math.min(s + 16, s1), y0, y1, -t, 0, mat, { tint });
  for (let y = y0 + storey; y < y1 - 1; y += storey) for (let s = s0; s < s1 - 0.01; s += 16) W(s, Math.min(s + 16, s1), y - 0.18, y + 0.12, 0, 0.22, trim, { collide: false });
  for (let s = s0; s < s1 - 0.01; s += 16) W(s, Math.min(s + 16, s1), y1 - 0.6, y1, 0, 0.5, trim, { collide: false });
  for (let a = s0 + bay / 2; a < s1 - 0.5; a += bay) {
    W(a - bay / 2 - 0.18, a - bay / 2 + 0.18, y0, y1 - 0.6, 0, 0.16, trim, { collide: false });   // pilaster
    for (let y = y0 + 1.2; y < y1 - 2.4; y += storey) {
      // a window still lit from inside (bright or dim), its bars and a curtain half across it
      const glow = R() < glowP;
      W(a - 0.6, a + 0.6, y, y + 2.2, 0.01, 0.03, glow ? (R() < 0.55 ? 'winLit' : 'winDim') : 'black', { collide: false, bevel: 0 });
      if (glow) {
        W(a - 0.04, a + 0.04, y, y + 2.2, 0.03, 0.07, 'black', { collide: false, bevel: 0 });
        W(a - 0.6, a + 0.6, y + 1.45, y + 1.52, 0.03, 0.07, 'black', { collide: false, bevel: 0 });
        const c = R() < 0.5 ? -1 : 1, cw = 0.2 + R() * 0.3;
        W(c < 0 ? a - 0.6 : a + 0.6 - cw, c < 0 ? a - 0.6 + cw : a + 0.6, y, y + 2.2, 0.035, 0.08, 'velvet', { collide: false, bevel: 0 });
      }
      W(a - 0.72, a + 0.72, y - 0.12, y, 0, 0.2, trim, { collide: false });                       // sill
      W(a - 0.72, a + 0.72, y + 2.2, y + 2.38, 0, 0.12, trim, { collide: false });                 // lintel
    }
  }
}

// A street lamp: an iron post with a lantern, still lit (one of the registered lamps).
export function streetLamp(C, x, y, z, { power = 14, range = 11, color = 0xffc07a } = {}) {
  C.cyl(x, y, z, 0.08, 4.2, 'iron', { seg: 8 });
  C.cyl(x, y, z, 0.2, 0.5, 'iron', { seg: 8, rTop: 0.1 });
  return C.lamp(x, y + 4.75, z, { drop: 0.25, r: 0.2, power, range, color, group: 'street' });
}

// Rubble and fallen things lying in the silt: broken flats, beams, a hat.
export function litter(C, R, x0, x1, z0, z1, y, n) {
  for (let i = 0; i < n; i++) {
    const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0), k = R();
    if (k < 0.4) C.obox(x, y + 0.1, z, 0.25 + R() * 2.5, 0.12, 0.2 + R() * 0.3, R() * 3, 'wood', { collide: false });
    else if (k < 0.7) C.obox(x, y + 0.1, z, 0.3 + R() * 0.6, 0.2 + R() * 0.3, 0.3 + R() * 0.6, R() * 3, 'silt', { collide: false });
    else C.obox(x, y + 0.03, z, 1 + R() * 2, 0.05, 0.6 + R() * 1.6, R() * 3, 'canvas', { collide: false });
  }
}

// ---------------------------------------------------------------- the cabaret, 1925
// A narrow lane falls from the opera's boxes east to a square of night-club fronts; at its east
// end the cabaret itself: a round room under a glass dome, little tables with their drinkers
// still at them, a line of dancers kicking on a small stage, a pianist bent over the keys.
export function* buildCabaret(mats) {
  const D = DEEP.districts.cabaret, A = D.area, C = new Cells(D.zone, mats, A), R = rng(1925), F = D.floor;
  // the lane from the opera (DEEP.avenues cabaretLane): a ramp of silt between leaning fronts
  const lane = DEEP.avenues.find((a) => a.id === 'cabaretLane');
  const [p0, p1, p2] = lane.path;
  for (let i = 0; i < 2; i++) {
    const a = [p0, p1][i], b = [p1, p2][i], n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 4);
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n, x = a[0] + (b[0] - a[0]) * (t0 + t1) / 2, z = a[2] + (b[2] - a[2]) * (t0 + t1) / 2, y = a[1] + (b[1] - a[1]) * (t0 + t1) / 2;
      C.obox(x, y - 0.5, z, 4.6, 1, lane.w + 2, Math.atan2(b[0] - a[0], b[2] - a[2]), 'silt', { bevel: 0 });
    }
  }
  yield;
  facade(C, { axis: 'x', at: -134, s0: 24, s1: 52, y0: -46, y1: -30, face: 1, storey: 3.4, bay: 2.8, glowP: 0.2, seed: 5, tint: [0.7, 0.62, 0.55] });
  facade(C, { axis: 'x', at: -162, s0: 24, s1: 52, y0: -48, y1: -32, face: -1, storey: 3.4, bay: 2.8, glowP: 0.12, seed: 6, tint: [0.55, 0.6, 0.62] });
  streetLamp(C, 32, -42.4, -142.6); streetLamp(C, 48, -45.6, -155);
  yield;
  // the square: silt, the club fronts round it, their signs
  C.silt(A.x0, A.x1, A.z0 + 20, A.z1 - 10, F, { t: 1.5 });
  yield;
  facade(C, { axis: 'z', at: 56, s0: -200, s1: -158, y0: F, y1: F + 14, face: 1, storey: 3.6, glowP: 0.3, seed: 7, tint: [0.62, 0.5, 0.42] });
  facade(C, { axis: 'z', at: 56, s0: -146, s1: -126, y0: F, y1: F + 12, face: 1, storey: 3.6, glowP: 0.3, seed: 8, tint: [0.5, 0.42, 0.5] });
  facade(C, { axis: 'x', at: -200, s0: 56, s1: 140, y0: F, y1: F + 16, face: 1, storey: 3.6, glowP: 0.25, seed: 9, tint: [0.45, 0.48, 0.55] });
  facade(C, { axis: 'x', at: -126, s0: 56, s1: 140, y0: F, y1: F + 12, face: -1, storey: 3.6, glowP: 0.25, seed: 10, tint: [0.6, 0.45, 0.4] });
  yield;
  // signs over the doors: bulbs in a frame, a few dead
  for (const [x, z, w] of [[57, -180, 6], [57, -136, 5], [80, -199.4, 7], [118, -126.6, 6]]) {
    const alongZ = x < 60;
    for (let i = 0; i < w * 3; i++) {
      if (R() < 0.2) continue;
      const a = (i / (w * 3) - 0.5) * w, bx = alongZ ? x + 0.25 : x + a, bz = alongZ ? z + a : z + (z < -160 ? 0.3 : -0.3);
      C.sphere(bx, F + 4.2 + (i % 2) * 0.5, bz, 0.06, 'bulb', { seg: 6 });
    }
  }
  yield;
  // the cabaret: a ring of iron columns round a dance floor, the glass dome over it
  const cx = 100, cz = -165, r = 13;
  C.box(cx - r, F, cz - r, cx + r, F + 0.25, cz + r, 'terrazzo', { tint: [0.5, 0.42, 0.36], bevel: 0 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    C.cyl(x, F, z, 0.22, 14, 'iron', { seg: 10 });
  }
  const ring = new THREE.TorusGeometry(r, 0.35, 6, 48).rotateX(Math.PI / 2);
  C.at(cx, cz).shape(ring, 'iron', { pos: [cx, F + 14, cz] });
  const dome = new THREE.SphereGeometry(r, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2.2);
  C.at(cx, cz).shape(dome, 'glass', { pos: [cx, F + 13.5, cz], proxy: false, shadow: false });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; C.at(cx, cz).shape(new THREE.TorusGeometry(r, 0.08, 4, 32, Math.PI / 2.2).rotateY(Math.PI / 2), 'iron', { pos: [cx, F + 13.5, cz], rot: [0, a, Math.PI / 2] }); }
  yield;
  // the little stage on the north side, the dancers' line on it, the pianist below
  stage(C, { x: cx, z: cz - 6, floor: F + 1, w: 9, d: 5, h: 5.2, dir: 1, curtain: [0.1, 0.1, 0.14], lamps: 2, power: 22, lampColor: 0xff9a7a, backdrop: [0.18, 0.16, 0.22],
    performers: [-3, -1.5, 0, 1.5, 3].map((px, i) => ({ kind: 'dancer', x: px, d: 2.2, yaw: (i - 2) * 0.06 })) });
  C.box(cx + 5, F, cz - 4.6, cx + 6.6, F + 1, cz - 3.1, 'black');                                  // the piano
  C.box(cx + 5, F + 1, cz - 4.6, cx + 6.6, F + 1.08, cz - 4.3, 'porcelain', { collide: false });   //   its keys
  C.put(figureGeo('pianist'), 'figure', cx + 5.8, F, cz - 2.6, { yaw: 0 });
  // tables round the dance floor, drinkers at them (all turned to the stage)
  for (let i = 0; i < 18; i++) {
    const a = Math.PI * (0.15 + (i / 17) * 0.7) + (R() - 0.5) * 0.1, d = 6 + (i % 3) * 2.2, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    C.cyl(x, F + 0.25, z, 0.05, 0.72, 'brass', { seg: 6, collide: false });
    C.cyl(x, F + 0.95, z, 0.42, 0.04, 'marble', { seg: 14 });
    if (R() < 0.7) C.cyl(x + 0.1, F + 0.99, z, 0.04, 0.14, 'glass', { seg: 6, collide: false });
    for (const s of [-1, 1]) {
      const fx = x + s * 0.6, fz = z + 0.35, yaw = Math.atan2(fx - cx, fz - (cz - 6)) - 0.0;
      const kinds = ['seatedSuit', 'seatedGown', 'seatedBlue', 'seatedBowed'];
      C.put(seatGeos().frame, 'iron', fx, F + 0.25, fz, { yaw });
      if (R() < 0.8) C.put(figureGeo(R() < 0.04 ? 'seatedTurned' : kinds[Math.floor(R() * kinds.length)]), 'figure', fx, F + 0.25, fz, { yaw });
    }
  }
  yield;
  litter(C, R, 60, 140, -195, -130, F, 40);
  // landmarks at the way in (the lit things to steer by: warm lamps, a glowing arch, lit windows)
  for (const [x, z, p] of [[64, -146, 16], [64, -170, 16], [82, -131, 14], [78, -196, 14]]) C.lamp(x, F + 5.2, z, { drop: 0.3, r: 0.2, power: p, range: 15, color: 0xffb070, group: 'street' });
  for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI; C.sphere(76, F + 0.5 + Math.sin(a) * 6.5, -150 + Math.cos(a) * 6.5, 0.1, R() > 0.12 ? 'bulb' : 'brass', { seg: 6 }); }
  for (const z of [-156.6, -143.4]) C.cyl(76, F, z, 0.14, 0.5, 'iron', { seg: 6, collide: false });
  for (const [x, z] of [[84, -126.4], [104, -126.4], [96, -199.6]]) for (let i = 0; i < 10; i++) C.sphere(x + i * 0.6 - 3, F + 3.4, z, 0.07, 'bulb', { seg: 6 });
  yield* dressCabaret(C); dressed(C);
  C.marks.arrival = { pos: [60, F + 1.7, -150], look: [100, F + 4, -163] };
  C.marks.lane = { pos: [24, -39.6, -141.5], look: [56, -46, -153] };
  C.marks.square = { pos: [66, -46.2, -150], look: [100, -46, -166] };
  C.marks.dancers = { pos: [cx - 3, F + 1.9, cz + 7], look: [cx, F + 2.2, cz - 8] };
  C.marks.tables = { pos: [cx + 9, F + 2.4, cz + 9], look: [cx - 2, F + 0.6, cz - 2] };
  return yield* C.finish();
}

// ---------------------------------------------------------------- the marionette quarter, 1908
// South of the Arrival, up a flight of worn steps: a little square of puppet booths, and at its
// end the great marionette theatre, whose puppets are as tall as people and still hang from a
// gantry over the stage. Benches for children in front, a few of them still occupied.
export function* buildMarionette(mats) {
  const D = DEEP.districts.marionette, A = D.area, C = new Cells(D.zone, mats, A), R = rng(1908), F = D.floor;
  // the steps up from the Arrival (DEEP.avenues marionetteSteps): flights and landings
  const steps = DEEP.avenues.find((a) => a.id === 'marionetteSteps').path;
  for (let i = 0; i < steps.length - 1; i++) {
    const a = steps[i], b = steps[i + 1], n = Math.max(1, Math.ceil(Math.abs(b[2] - a[2]) / 2));
    for (let k = 0; k < n; k++) {
      const z0 = a[2] + ((b[2] - a[2]) * k) / n, z1 = a[2] + ((b[2] - a[2]) * (k + 1)) / n, y = a[1] + ((b[1] - a[1]) * (k + 1)) / n;
      C.box(-3.5, y - 1.2, Math.min(z0, z1), 3.5, y, Math.max(z0, z1), 'stone', { bevel: 0.02 });
    }
    // walls either side of the stair: the backs of the stage houses, blind
    for (const s of [-1, 1]) for (let z = Math.min(a[2], b[2]); z < Math.max(a[2], b[2]); z += 16) C.box(s * 3.5 + (s > 0 ? 0 : -1), Math.min(a[1], b[1]) - 1, z, s * 3.5 + (s > 0 ? 1 : 0), Math.max(a[1], b[1]) + 9, Math.min(z + 16, Math.max(a[2], b[2])), 'plaster', { tint: null });
    yield;
  }
  for (let z = -92; z < -8; z += 14) { C.sconce(-3.4, -32.6 + (z > -60 ? 1.5 : 0), z, 1, 0, { power: 7, range: 8, group: 'street' }); }
  // the square: z 0..70, cobbles of silt
  C.silt(-40, 40, -2, 72, F, { t: 2 });
  yield;
  // puppet booths along both sides, facing the middle
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const z = 8 + i * 12, x = s * 22;
    // a booth: a painted box on legs with a little stage opening at the height of a child's eyes
    const xb = x + s * 1.5;
    C.box(xb - 1.5, F, z - 2.2, xb + 1.5, F + 4.2, z + 2.2, 'canvas', { tint: [[0.42, 0.18, 0.12], [0.2, 0.28, 0.4], [0.35, 0.3, 0.12], [0.22, 0.35, 0.22]][i] });
    C.box(x - s * 0.02 - 0.05, F + 1.5, z - 1.2, x - s * 0.02 + 0.05, F + 3, z + 1.2, 'black', { collide: false, bevel: 0 });
    C.box(x - 0.1, F + 3, z - 1.5, x + 0.1, F + 3.4, z + 1.5, 'gilt', { collide: false });
    for (let k = 0; k < 2; k++) {
      const pz = z - 0.5 + k, py = F + 1.6;
      C.put(figureGeo('puppet'), 'figure', x - s * 0.15, py, pz, { yaw: s * Math.PI / 2, s: 0.38 });
      for (const dx of [-0.2, 0.2]) C.cyl(x - s * 0.15, py + 0.65, pz + dx, 0.004, F + 3 - py - 0.65, 'black', { seg: 3, collide: false });
    }
    // a bench in front with a child-sized someone on it, now and then
    for (let k = -1; k <= 1; k++) {
      const bx = x - s * 5, bz = z + k * 0.8;
      C.put(seatGeos().frame, 'iron', bx, F, bz, { yaw: -s * Math.PI / 2 });
      if (R() < 0.35) C.put(figureGeo(R() < 0.5 ? 'seatedBlue' : 'seatedGown'), 'figure', bx, F, bz, { yaw: -s * Math.PI / 2, s: 0.68 });
    }
  }
  yield;
  // the great marionette theatre at the square's south end, opening north
  stage(C, { x: 0, z: 56, floor: F + 1.2, w: 12, d: 9, h: 8, dir: -1, curtain: [0.12, 0.2, 0.12], lamps: 2, power: 20, lampColor: 0xffd29a, backdrop: [0.3, 0.32, 0.4] });
  // the gantry and its giant puppets, life-size, hanging a hand's breadth above the boards
  C.box(-6.5, F + 8.6, 59, 6.5, F + 9, 61, 'wood', { collide: false });
  for (let i = 0; i < 5; i++) {
    const x = -4.4 + i * 2.2, z = 60 + (i % 2) * 0.6, y = F + 1.4;
    C.put(figureGeo('puppet'), 'figure', x, y, z, { yaw: (i - 2) * 0.12, s: 1.05 });
    for (const dx of [-0.45, 0, 0.45]) C.cyl(x + dx, y + 1.5, z, 0.008, F + 8.6 - y - 1.5, 'black', { seg: 3, collide: false });
  }
  yield;
  // rows of benches for the audience, half of them filled
  audience(C, { x0: -6, x1: 6, z0: 44, rows: 6, y: F, face: Math.PI, pitch: -1.1, gap: 0.6, aisle: [0, 1.2], seed: 31, empty: 0.5, kinds: ['seatedBlue', 'seatedGown', 'seatedSuit'] });
  litter(C, R, -30, 30, 0, 40, F, 24);
  for (const [x, z] of [[-10, 4], [10, 4], [-10, 36], [10, 36]]) streetLamp(C, x, F, z, { power: 10, range: 10, color: 0xffd8a0 });
  yield* dressMarionette(C); dressed(C);
  C.marks.arrival = { pos: [2.5, F + 1.7, 28], look: [-0.5, F + 5, 56] };
  C.marks.steps = { pos: [0, -36.2, -96], look: [0, -34, -60] };
  C.marks.square = { pos: [0, F + 1.7, 6], look: [0, F + 3, 50] };
  C.marks.puppets = { pos: [2, F + 2.2, 47], look: [-1, F + 3.4, 60] };
  return yield* C.finish();
}
