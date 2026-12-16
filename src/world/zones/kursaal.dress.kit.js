// kursaal.dress.kit.js: the tools the Kursaal's dressing is placed with, and the small things that
// are made by code rather than loaded (glasses, bottles, cups, music stands, the piano under its
// dust sheet, coats, the harp under its cover, the double bass, timpani, clock hands...).
//
// Everything made here is merged into the zone's meshes by material (one draw call per material
// per area, however many glasses there are), casts no collision (you walk through a wine glass's
// space only if you knock it, and these do not move) and is left out of the light probes' copy.
// The few big ones the player should bump into get an invisible box (d.solid).
//
// Each prop function returns its parts by material, in its own frame: origin the middle of its
// footprint on the floor, +y up, its front toward +z (the same frame the CC0 models use).
import * as THREE from 'three';
import { patchStandard } from '../../engine/materials.js';
import { lathe } from '../kit/geom.js';
import { ModelSet, isLoaded } from '../kit/models.js';
import * as print from '../kit/print.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- materials
// Cloth and dark bottle glass are not among the architecture's materials. Cloth is seen from both
// sides (a coat's lining, the inside of a dust sheet's hem), so it is drawn double-sided instead of
// being given a thickness.
export function dressMaterials(mats) {
  const add = (name, o, both = false) => {
    if (mats[name]) return;
    const m = new THREE.MeshStandardMaterial(o);
    m.name = name; m.userData.texScale = 1;
    if (both) m.side = THREE.DoubleSide;
    mats[name] = patchStandard(m);
  };
  add('clothWool', { color: 0x37322f, roughness: 0.97 }, true);      // coats, the hat: dark wool
  add('clothLinen', { color: 0xcdc3ad, roughness: 0.93 }, true);     // dust sheets, the harp's cover
  add('bottleGlass', { color: 0x1e3324, roughness: 0.1, envMapIntensity: 1.6 });
}

// the materials whose pieces cast shadows (see Dresser.put): the big soft shapes (coats, dust
// sheets) and the dark wood (the podium, the double bass). The music stands' thin black rods and
// the timpani's bowls would cost the sun's shadow pass more than their shadows show.
export const SHADOW = new Set(['clothWool', 'clothLinen', 'seatWood']);

// ---------------------------------------------------------------- finding floors
// Where is the floor under (x, z)? Answered from the zone's collision triangles as they are when
// the dressing starts (the architecture only), so a programme dropped on a raked floor, a step or
// a gallery lies on it exactly, wherever the architecture's builders put the surface.
class Floors {
  constructor(chunks, cell = 0.5) {
    this.cell = cell; this.grid = new Map();
    let n = 0; for (const c of chunks) n += c.length;
    const T = this.T = new Float32Array(n); let o = 0; for (const c of chunks) { T.set(c, o); o += c.length; }
    const k = (i, j) => i * 100003 + j;
    for (let t = 0; t < T.length; t += 9) {
      const ax = T[t], ay = T[t + 1], az = T[t + 2], bx = T[t + 3], by = T[t + 4], bz = T[t + 5], cx = T[t + 6], cy = T[t + 7], cz = T[t + 8];
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const l = Math.hypot(nx, ny, nz); if (!l || Math.abs(ny / l) < 0.3) continue;   // walls hold nothing up
      const i0 = Math.floor(Math.min(ax, bx, cx) / cell), i1 = Math.floor(Math.max(ax, bx, cx) / cell);
      const j0 = Math.floor(Math.min(az, bz, cz) / cell), j1 = Math.floor(Math.max(az, bz, cz) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = k(i, j); let a = this.grid.get(key); if (!a) this.grid.set(key, (a = [])); a.push(t); }
    }
    this.key = k;
  }
  // the highest supporting surface at (x, z) no higher than y (null if none down to yMin)
  below(x, z, y = 40, yMin = -20) {
    const list = this.grid.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (!list) return null;
    const T = this.T; let best = null;
    for (const t of list) {
      const ax = T[t], ay = T[t + 1], az = T[t + 2], bx = T[t + 3], by = T[t + 4], bz = T[t + 5], cx = T[t + 6], cy = T[t + 7], cz = T[t + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w2 = 1 - w0 - w1;
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
      const h = w0 * ay + w1 * by + w2 * cy;
      if (h <= y + 1e-4 && h >= yMin && (best === null || h > best)) best = h;
    }
    return best;
  }
}

// The architecture's small instanced things lying on a floor without collision (warped planks,
// fallen crystal, rubble): low (under 0.35 m), resting within 0.15 m of a floor and standing
// proud of it (boards that ARE the walked floor are not clutter). Each: its bounds on the plan
// [x0, z0, x1, z1], the floor it lies on, and its own frame (a plank lying across the stage at
// an angle covers much less than its bounds).
function clutterOf(b, floors) {
  const out = [], box = new THREE.Box3(), c = new THREE.Box3();
  for (const e of b.insts.values()) {
    if (!e.geo.boundingBox) e.geo.computeBoundingBox();
    box.copy(e.geo.boundingBox);
    if (box.max.y - box.min.y > 0.35) continue;
    for (const m of e.matrices) {
      c.copy(box).applyMatrix4(m);
      if (c.max.y - c.min.y > 0.35) continue;
      const x = (c.min.x + c.max.x) / 2, z = (c.min.z + c.max.z) / 2;
      // the floor under it (a tilted plank's low end dips below the boards' surface)
      const f = floors.below(x, z, c.max.y + 0.01);
      if (f === null || c.min.y - f > 0.15 || f >= c.max.y - 0.005) continue;
      out.push({ x0: c.min.x, z0: c.min.z, x1: c.max.x, z1: c.max.z, y: f, inv: m.clone().invert(), box: box.clone() });
    }
  }
  return out;
}

// ---------------------------------------------------------------- the dresser
// Places things area by area. An area is a part of the building seen together (the foyer, the
// hall, the wings, the stage manager's box...): its code-made props and its paper are merged into
// meshes of their own (builder region 'dress:<area>'), its models into one ModelSet, so the area
// can be switched off as a whole when the camera is somewhere it cannot be seen from.
// Every placed thing is noted (kind, where it rests, on what, its size) for the tests and for
// anyone looking for it; things the story or a puzzle may point at get an id.
export class Dresser {
  // index: the model index (assets/models/index.json), when the models were loaded
  constructor(b, modelNames = [], index = null) {
    this.b = b; this.things = []; this.ids = {}; this.sets = new Map(); this.area = null;
    this.floors = new Floors(b.col);
    this.clutter = clutterOf(b, this.floors);
    // Models and paper are drawn only when they were loaded before the build (the game does;
    // tests that build the zone without them still get everything else).
    this.withModels = !!index && modelNames.length > 0 && modelNames.every(isLoaded);
    this.withPaper = print.loaded();
    this.index = index;
  }
  in(area) { this.area = area; this.b.region = 'dress:' + area; return this; }
  end() { this.area = null; this.b.region = null; }

  // the floor height under (x, z), looked for from y down (throws if there is none: a thing
  // placed over nothing is a mistake in the dressing, not something to draw)
  floor(x, z, y = 40) {
    const h = this.floors.below(x, z, y);
    if (h === null) throw new Error(`dress: no floor under (${x.toFixed(2)}, ${z.toFixed(2)}) below ${y}`);
    return h;
  }
  // notes a placed thing. on: 'floor' (stands on what is below it), 'surface' (on a counter,
  // shelf or desk, top at pos y), 'prop' (on another dressing piece), 'water' (floats), 'wall'
  // (hangs on or leans against a wall), 'hook' (hangs from something). size [w, h, d], rotY.
  note(kind, pos, { id = null, on = 'floor', size = [0.1, 0.1, 0.1], rotY = 0, walls = true } = {}) {
    const t = { kind, id, area: this.area, pos: [pos[0], pos[1], pos[2]], on, size, rotY, walls };
    this.things.push(t);
    if (id) {
      if (this.ids[id]) throw new Error('dress: id used twice: ' + id);
      this.ids[id] = t;
    }
    return t;
  }

  // ---- code-made pieces
  // parts: { material: geometry } in the prop's own frame; M: a Matrix4, or [x, y, z, rotY].
  // Whether a piece casts a shadow is decided by its material (SHADOW), not piece by piece: each
  // material is then one mesh per area (a second, shadowless mesh of the same material would be
  // another draw call). Cloth and dark wood and paint cast; glass, china, paper and small metal
  // things do not (their shadows would hardly show).
  put(parts, M) {
    const m = Array.isArray(M) ? new THREE.Matrix4().makeRotationY(M[3] || 0).setPosition(M[0], M[1], M[2]) : M;
    for (const [mat, geo] of Object.entries(parts)) {
      if (!geo || !geo.isBufferGeometry) continue;
      const g = geo.clone().applyMatrix4(m);
      this.b.add(g, mat, { collide: false, proxy: false, shadow: SHADOW.has(mat), uv: g.attributes.uv ? 'keep' : 'box' });
    }
    return m;
  }
  solid(x0, y0, z0, x1, y1, z1) { this.b.solid(x0, y0, z0, x1, y1, z1); }

  // ---- models (CC0, kit/models.js)
  set() {
    if (!this.sets.has(this.area)) this.sets.set(this.area, new ModelSet({ name: 'dress:' + this.area }));
    return this.sets.get(this.area);
  }
  // A model standing at (x, y, z); y omitted: on the floor found below `from`. Noted with its size
  // and where it rests (restY: the floor under a model lying on its side, whose origin is lifted).
  model(name, x, y, z, { rotY = 0, rot = null, part = null, solid = false, loose = false, id = null, on, from = 40, walls, restY = null } = {}) {
    if (y === null || y === undefined) y = this.floor(x, z, from);
    const info = this.index ? this.index[name] : null;
    const size = info ? info.size : [0.3, 0.3, 0.3];
    this.note('model:' + name + (part ? '/' + part : ''), [x, restY ?? y, z], { id, on: on || 'floor', size, rotY: rot ? rot[1] : rotY, walls: walls ?? !rot });
    if (!this.withModels) return -1;
    return this.set().add(name, x, y, z, { rotY, rot, part, solid, loose });
  }
  modelMatrix(name, matrix, { id = null, on = 'floor', pos, loose = false } = {}) {
    const p = pos || new THREE.Vector3().setFromMatrixPosition(matrix).toArray();
    this.note('model:' + name, p, { id, on, size: this.index && this.index[name] ? this.index[name].size : [0.3, 0.3, 0.3], walls: false });
    if (!this.withModels) return -1;
    return this.set().addMatrix(name, matrix, { loose });
  }

  // ---- paper (kit/print.js)
  paper(name, x, y, z, opts = {}) {
    const { id = null, on = 'floor', from = 40 } = opts;
    if (y === null || y === undefined) { [x, z] = this.clear(x, z, from); y = this.floor(x, z, from); }
    this.note('paper:' + name, [x, y, z], { id, on, size: [0.2, 0.002, 0.2], walls: false });
    if (!this.withPaper) return null;
    return print.paper(this.b, name, Object.assign({ res: 4 }, opts, { pos: [x, y, z] }));
  }
  poster(name, pos, normal, opts = {}) {
    this.note('poster:' + name, pos, { id: opts.id || null, on: 'wall', size: [0.2, 0.2, 0.002], walls: false });
    if (!this.withPaper) return null;
    return print.poster(this.b, name, Object.assign({}, opts, { pos, normal }));
  }
  // Is (x, z) under or within r of a low drawn thing that has no collision (a warped plank, a
  // fallen crystal)? A sheet dropped there would go through it.
  cluttered(x, z, r = 0.15, from = 40) {
    const y = this.floors.below(x, z, from);
    if (y === null) return false;
    const p = new THREE.Vector3();
    return this.clutter.some((c) => {
      if (Math.abs(c.y - y) > 0.1 || x < c.x0 - r || x > c.x1 + r || z < c.z0 - r || z > c.z1 + r) return false;
      p.set(x, y, z).applyMatrix4(c.inv);   // in its own frame (its height there hardly matters)
      return p.x > c.box.min.x - r && p.x < c.box.max.x + r && p.z > c.box.min.z - r && p.z < c.box.max.z + r;
    });
  }
  // (x, z), or the nearest point out of the clutter (a short spiral round it)
  // (on the same floor, at most half a metre away)
  clear(x, z, from = 40, r = 0.12) {
    const y = this.floors.below(x, z, from);
    for (let k = 0; k < 40; k++) {
      const a = k * 2.4, d = 0.0125 * k, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      const py = this.floors.below(px, pz, from);
      if (py !== null && y !== null && Math.abs(py - y) < 0.01 && !this.cluttered(px, pz, r, from)) return [px, pz];
    }
    return [x, z];
  }
  // sheets scattered over an area of floor that may slope or step: each lands on the floor below
  scatter(list, area, count, opts = {}) {
    const from = opts.from ?? 40;
    if (!this.withPaper) { this.note('scatter', [area.x0, this.floor((area.x0 + area.x1) / 2, (area.z0 + area.z1) / 2, from), area.z0], { on: 'floor' }); return []; }
    const y = (x, z) => this.floors.below(x, z, from) ?? -99;
    const avoid = [...(opts.avoid || []), (x, z) => this.cluttered(x, z, 0.15, from)];
    const out = print.scatter(this.b, list, Object.assign({}, area, { y }), count, Object.assign({ res: 3 }, opts, { avoid }));
    for (const s of out) this.note('paper:' + s.name, s.center.toArray(), { on: 'floor', size: [0.2, 0.002, 0.2], walls: false });
    return out;
  }
  floating(list, water, count, opts = {}) {
    if (!this.withPaper) return [];
    const out = print.floating(this.b, list, water, count, opts);
    for (const s of out) this.note('paper:' + s.name, s.center.toArray(), { on: 'water', size: [0.2, 0.002, 0.2], walls: false });
    return out;
  }
  letters(text, opts) {
    if (!this.withPaper) return [];
    return print.letters(this.b, text, opts);
  }
}

// ---------------------------------------------------------------- small helpers
const mat4 = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
export { mat4 };
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z).toNonIndexed();
const cyl = (r, h, seg = 8, x = 0, y = 0, z = 0, rTop = r) => new THREE.CylinderGeometry(rTop, r, h, seg, 1).translate(x, y + h / 2, z).toNonIndexed();
const join = (list) => {
  const geos = list.filter(Boolean).map((g) => { const n = g.index ? g.toNonIndexed() : g; if (!n.attributes.uv) { const c = n.clone(); c.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return c; } return n; });
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0;
  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); U.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  return out;
};
export { join };
// a geometry moved by a matrix (a copy)
const moved = (g, M) => g.clone().applyMatrix4(M);
// A grid surface: f(u, v) -> Vector3, u in 0..1 across (nu cells), v in 0..1 along (nv cells).
// closed: u wraps round (a tube). Smooth normals from the grid.
function surface(nu, nv, f, { closed = false } = {}) {
  const cols = closed ? nu : nu + 1, P = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) P.push(f(i / nu, j / nv));
  const at = (i, j) => P[j * cols + (closed ? ((i % cols) + cols) % cols : Math.max(0, Math.min(nu, i)))];
  const pos = [], nor = [], uv = [];
  const nrm = (i, j) => {
    const du = new THREE.Vector3().subVectors(at(i + 1, j), at(i - 1, j)), dv = new THREE.Vector3().subVectors(at(i, Math.min(nv, j + 1)), at(i, Math.max(0, j - 1)));
    const n = new THREE.Vector3().crossVectors(du, dv); return n.lengthSq() > 1e-14 ? n.normalize() : new THREE.Vector3(0, 1, 0);
  };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const p = at(i + a, j + c), n = nrm(i + a, j + c);
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push((i + a) / nu, (j + c) / nv);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
export { surface };
// A smooth closed outline through control points (Catmull-Rom), n points.
function smoothLoop(ctrl, n) {
  const c = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => V3(x, 0, z)), true, 'centripetal');
  return c.getSpacedPoints(n).slice(0, n).map((p) => [p.x, p.z]);
}
// A small seeded random generator, so the dressing lands the same way every time.
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- the bar
// Glasses: thin open shells (the glass material is seen from both sides).
const shapes = new Map();
const once = (key, make) => { if (!shapes.has(key)) shapes.set(key, make()); return shapes.get(key); };
export const wineGlass = () => once('wine', () => ({ glass: lathe([[0, 0], [0.033, 0], [0.034, 0.004], [0.006, 0.01], [0.004, 0.085], [0.014, 0.096], [0.033, 0.12], [0.037, 0.16], [0.033, 0.195]], 10) }));
export const tumbler = () => once('tumbler', () => ({ glass: lathe([[0, 0], [0.03, 0], [0.034, 0.095]], 10) }));
export const coupe = () => once('coupe', () => ({ glass: lathe([[0, 0], [0.035, 0], [0.006, 0.008], [0.004, 0.09], [0.03, 0.1], [0.052, 0.122], [0.055, 0.128]], 12) }));
export const bottle = (h = 0.3) => once('bottle' + h, () => {
  const k = h / 0.3;
  return { bottleGlass: lathe([[0, 0], [0.036, 0], [0.037, 0.005], [0.037, 0.2 * k], [0.03, 0.235 * k], [0.015, 0.262 * k], [0.014, 0.29 * k], [0.016, 0.293 * k], [0.016, 0.3 * k], [0, 0.3 * k]], 10) };
});
// cup and saucer (the cup's handle a half ring)
export const cupSaucer = (saucer = true) => once('cup' + saucer, () => {
  const cup = lathe([[0, 0.008], [0.022, 0.008], [0.024, 0.012], [0.036, 0.036], [0.041, 0.066], [0.038, 0.067], [0.033, 0.038], [0, 0.016]], 12).translate(0, saucer ? 0.006 : -0.008, 0);
  const handle = new THREE.TorusGeometry(0.016, 0.0045, 5, 8, Math.PI).rotateZ(-Math.PI / 2).translate(0.04, saucer ? 0.046 : 0.032, 0).toNonIndexed();
  const sc = saucer ? lathe([[0, 0], [0.04, 0], [0.068, 0.012], [0.072, 0.016], [0.066, 0.016], [0.04, 0.009], [0, 0.009]], 14) : null;
  return { porcelain: join([cup, handle, sc]) };
});
export const ashtray = () => once('ashtray', () => ({ porcelain: lathe([[0, 0], [0.058, 0], [0.062, 0.024], [0.05, 0.026], [0.044, 0.01], [0, 0.01]], 12) }));
export const bowl = () => once('bowl', () => ({ porcelain: lathe([[0, 0], [0.05, 0], [0.09, 0.04], [0.112, 0.075], [0.106, 0.078], [0.086, 0.046], [0.045, 0.013], [0, 0.013]], 16) }));
// an ice bucket with two ring handles, a bottle's neck out of it
export const iceBucket = () => once('ice', () => {
  const pail = lathe([[0, 0], [0.08, 0], [0.1, 0.2], [0.106, 0.205], [0.1, 0.21], [0.094, 0.204], [0.075, 0.012], [0, 0.012]], 16);
  const rings = [-1, 1].map((s) => new THREE.TorusGeometry(0.026, 0.004, 5, 10).rotateY(Math.PI / 2).translate(s * 0.108, 0.17, 0).toNonIndexed());
  const b = bottle().bottleGlass.clone().applyMatrix4(mat4(0.02, 0.015, 0, 0, 0, -0.32));
  return { brass: join([pail, ...rings]), bottleGlass: b };
});
// The espresso machine of 1958: a brass body with a domed top on a black base, two group heads
// with their levers up, a drip tray. 0.56 wide, 0.62 tall.
export const espresso = () => once('espresso', () => {
  const body = new THREE.BoxGeometry(0.52, 0.3, 0.36, 2, 1, 2).translate(0, 0.27, 0).toNonIndexed();
  const dome = new THREE.CylinderGeometry(0.18, 0.18, 0.52, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(0, 0.42, 0).toNonIndexed();
  const eagle = lathe([[0, 0], [0.04, 0], [0.03, 0.04], [0.012, 0.07], [0.02, 0.09], [0, 0.1]], 8).translate(0, 0.59, 0);
  const tray = box(0.5, 0.02, 0.16, 0, 0.1, 0.22);
  const brass = join([body, dome, eagle, tray]);
  const base = box(0.56, 0.12, 0.42, 0, 0, 0.02);
  const parts = [base];
  for (const sx of [-0.13, 0.13]) {
    parts.push(cyl(0.045, 0.09, 10, sx, 0.2, 0.2), cyl(0.032, 0.04, 8, sx, 0.16, 0.2));
    // the lever, up (pulled down only while a coffee was made)
    parts.push(new THREE.CylinderGeometry(0.011, 0.014, 0.34, 6).translate(0, 0.17, 0).applyMatrix4(mat4(sx, 0.3, 0.22, -0.35, 0, 0)).toNonIndexed());
    parts.push(new THREE.SphereGeometry(0.025, 8, 6).applyMatrix4(mat4(sx, 0.3 + 0.32 * Math.cos(0.35), 0.22 - 0.32 * Math.sin(0.35))).toNonIndexed());
  }
  parts.push(new THREE.CylinderGeometry(0.007, 0.007, 0.2, 5).applyMatrix4(mat4(0.24, 0.24, 0.17, 0.3, 0, 0.2)).toNonIndexed());   // steam wand
  return { brass, black: join(parts) };
});

// ---------------------------------------------------------------- the orchestra
// A music stand: three legs, a shaft, a desk tilted back. Returns the desk's frame too (centre,
// the way it faces, up the desk) for the part lying on it. height: of the desk's lower edge.
export function musicStand(height = 0.95) {
  return once('stand' + height, () => {
    const parts = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6, r = 0.27;
      const leg = new THREE.CylinderGeometry(0.006, 0.006, Math.hypot(r, 0.33), 4).translate(0, Math.hypot(r, 0.33) / 2, 0);
      const ang = Math.atan2(r, 0.33);
      parts.push(leg.applyMatrix4(new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(Math.PI - ang)).setPosition(0, 0.33, 0)).toNonIndexed());
    }
    parts.push(cyl(0.012, 0.12, 6, 0, 0.27), cyl(0.008, height - 0.27, 6, 0, 0.3));
    const tilt = 0.42, W = 0.5, Hd = 0.34;
    const desk = box(W, Hd, 0.006, 0, 0, 0).applyMatrix4(mat4(0, height, 0, -tilt, 0, 0));
    const lip = box(W, 0.012, 0.04, 0, 0, 0.02).applyMatrix4(mat4(0, height, 0, -tilt, 0, 0));
    parts.push(desk, lip);
    // the desk's front face: tilted back by `tilt`, facing +z and a little up
    const n = V3(0, Math.sin(tilt), Math.cos(tilt)), up = V3(0, Math.cos(tilt), -Math.sin(tilt));
    const centre = V3(0, height, 0).addScaledVector(up, Hd / 2 + 0.01).addScaledVector(n, 0.006);
    return { parts: { black: join(parts) }, desk: { centre, n, up } };
  });
}
// The conductor's desk: a wooden stand, wider and steeper than the players', for the full score.
export function conductorDesk() {
  return once('cdesk', () => {
    const tilt = 0.5, W = 0.66, Hd = 0.46, h = 1.0;
    const wood = [box(0.42, 0.03, 0.42), box(0.06, h - 0.03, 0.06, 0, 0.03, 0),
      box(W, Hd, 0.02, 0, 0, 0).applyMatrix4(mat4(0, h, 0, -tilt, 0, 0)), box(W, 0.02, 0.06, 0, 0, 0.03).applyMatrix4(mat4(0, h, 0, -tilt, 0, 0))];
    const n = V3(0, Math.sin(tilt), Math.cos(tilt)), up = V3(0, Math.cos(tilt), -Math.sin(tilt));
    const centre = V3(0, h, 0).addScaledVector(up, Hd / 2 + 0.012).addScaledVector(n, 0.011);
    return { parts: { seatWood: join(wood) }, desk: { centre, n, up, lip: V3(0, h, 0).addScaledVector(n, 0.05).addScaledVector(up, 0.02) } };
  });
}
// A kettle drum: its bowl (copper, polished; the hall's worn brass is the nearest material), on three legs, its head of calfskin, the hoop and the tuning rods.
export const timpani = (r = 0.34) => once('timp' + r, () => {
  const bowl = lathe([[0, 0.3], [r * 0.35, 0.31], [r * 0.72, 0.38], [r * 0.93, 0.5], [r, 0.64], [r * 1.02, 0.7]], 18);
  const head = new THREE.CircleGeometry(r * 1.0, 18).rotateX(-Math.PI / 2).translate(0, 0.705, 0).toNonIndexed();
  const black = [new THREE.TorusGeometry(r * 1.03, 0.014, 5, 24).rotateX(Math.PI / 2).translate(0, 0.705, 0).toNonIndexed()];
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; black.push(cyl(0.007, 0.16, 4, Math.sin(a) * r * 1.06, 0.55, Math.cos(a) * r * 1.06)); }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const top = V3(Math.sin(a) * r * 0.6, 0.36, Math.cos(a) * r * 0.6), foot = V3(Math.sin(a) * r * 0.95, 0.03, Math.cos(a) * r * 0.95);
    const L = top.distanceTo(foot);
    const g = new THREE.CylinderGeometry(0.016, 0.016, L, 6).translate(0, L / 2, 0);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(...frameAlong(foot, top)).setPosition(foot.x, foot.y, foot.z));
    black.push(g.toNonIndexed(), new THREE.SphereGeometry(0.03, 6, 4).translate(foot.x, 0.03, foot.z).toNonIndexed());
  }
  black.push(box(0.12, 0.03, 0.22, 0, 0, r * 0.9));   // the pedal
  return { brassWorn: bowl, clothLinen: head, black: join(black) };
});
// three axes (x, y, z) with y along a -> b (for a cylinder drawn along y)
function frameAlong(a, b) {
  const y = new THREE.Vector3().subVectors(b, a).normalize();
  const x = Math.abs(y.y) < 0.9 ? new THREE.Vector3().crossVectors(y, V3(0, 1, 0)).normalize() : new THREE.Vector3().crossVectors(y, V3(1, 0, 0)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return [x, y, z];
}
// The double bass, lying on its side as a player leaves it: the rib on the floor, the strings
// facing +z. Its length runs along +x from the end pin (x = 0) to the scroll.
export const doubleBass = () => once('bass', () => {
  const L = 1.12, half = [[0, 0.1], [0.06, 0.27], [0.22, 0.34], [0.42, 0.3], [0.53, 0.2], [0.62, 0.21], [0.8, 0.26], [0.93, 0.2], [1, 0.07]];
  const curve = new THREE.CatmullRomCurve3(half.map(([t, w]) => V3(t * L, w, 0)), false, 'centripetal').getPoints(28);
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.1);
  for (const p of curve) sh.lineTo(p.x, p.y);
  for (let i = curve.length - 1; i >= 0; i--) sh.lineTo(curve[i].x, -curve[i].y);
  const body = new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.018, bevelSegments: 2, curveSegments: 4 });
  body.translate(0, 0, -0.08);
  // (in this frame x runs along the bass, y across its width, z out of its top: box() takes
  // width along x, height along y from its base y, depth along z)
  const neck = box(0.9, 0.05, 0.06, L + 0.42, -0.025, 0.07);
  const scroll = new THREE.CylinderGeometry(0.045, 0.045, 0.06, 10).rotateX(Math.PI / 2).translate(L + 0.9, 0, 0.07).toNonIndexed();
  const pegs = [0, 1].map((k) => cyl(0.008, 0.16, 4, L + 0.78 + k * 0.06, -0.08, 0.07));
  const finger = box(1.25, 0.07, 0.014, 1.35, -0.035, 0.108);
  const tail = box(0.26, 0.09, 0.012, 0.2, -0.045, 0.1);
  const bridge = box(0.02, 0.14, 0.12, 0.5, -0.07, 0.16);
  const pin = new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5).rotateZ(Math.PI / 2).translate(-0.06, 0, 0).toNonIndexed();
  // lying on its side: the outline stands upright, the lower rib on the floor, the strings to +z;
  // the middle of its whole length (end pin to scroll) at the origin
  const lie = new THREE.Matrix4().makeTranslation(-(L + 0.93) / 2, 0, 0);
  const wood = join([body, neck, scroll, ...pegs]).applyMatrix4(lie);
  const black = join([finger, tail, pin]).applyMatrix4(lie);
  const pale = bridge.applyMatrix4(lie);
  const lift = -Math.min(minY(wood), minY(black));
  for (const g of [wood, black, pale]) g.translate(0, lift, 0);
  return { seatWood: wood, black, clothLinen: pale };
});
function minY(g) { const p = g.attributes.position; let m = Infinity; for (let i = 0; i < p.count; i++) m = Math.min(m, p.getY(i)); return m; }
export { minY };
// The harp under its cover: a tall shrouded form, the cloth falling in folds to the floor.
export const coveredHarp = () => once('harp', () => {
  const H = 1.86;
  // half-width across (x), half-depth (z) and the middle's z, up the harp
  const sec = (v) => {
    const y = v * H;
    const hw = 0.27 - 0.1 * Math.sin(Math.min(1, v / 0.75) * Math.PI * 0.5) + 0.04 * Math.max(0, v - 0.8) / 0.2;
    const hd = 0.33 - 0.1 * Math.sin(v * Math.PI * 0.9) + 0.22 * Math.max(0, (v - 0.62) / 0.38) ** 1.5;
    const cz = -0.02 + 0.12 * Math.sin(v * Math.PI * 0.8) - 0.1 * Math.max(0, v - 0.7);
    return { y, hw, hd, cz };
  };
  const f = (u, v) => {
    const s = sec(v), a = u * Math.PI * 2;
    // a rounded box section; folds hang from the shoulders and deepen toward the hem
    const c = Math.cos(a), sn = Math.sin(a), k = 3.2;
    const sx = Math.sign(c) * Math.abs(c) ** (2 / k), sz = Math.sign(sn) * Math.abs(sn) ** (2 / k);
    const fold = 1 + (0.03 + 0.05 * (1 - v)) * Math.sin(a * 9 + v * 2.5) + (v < 0.12 ? 0.06 * (0.12 - v) / 0.12 : 0);
    const top = v > 0.97 ? Math.max(0, 1 - (v - 0.97) / 0.03 * 0.9) : 1;
    return V3(sx * s.hw * fold * top, s.y + (v > 0.97 ? 0.03 * (1 - top) : 0), s.cz + sz * s.hd * fold * top);
  };
  const cloth = surface(28, 14, (u, v) => f(u, v), { closed: true });
  // the cap: the cloth across the top of the neck
  const capC = sec(1);
  const cap = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2).toNonIndexed();
  const p = cap.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * capC.hw * 0.12, H + 0.03 - 0.0, capC.cz + p.getZ(i) * capC.hd * 0.12);
  return { clothLinen: join([cloth, cap]) };
});

// ---------------------------------------------------------------- cloth
// A coat on a hook: hangs from its loop, shoulders, a body widening a little to the hem, two
// sleeves. Its back is against the wall (-z). length: from the loop to the hem.
export const hangingCoat = (length = 1.05, seed = 1) => once('coat' + length + '|' + seed, () => {
  const R = rng(seed), ph = R() * 6;
  const f = (u, v) => {
    const a = u * Math.PI * 2, y = -v * length;
    const sh = Math.min(1, v / 0.1);                                  // from the loop out to the shoulders
    const w = (0.06 + 0.17 * Math.sin(sh * Math.PI / 2)) + 0.05 * Math.max(0, v - 0.2);
    const d = (0.03 + 0.07 * Math.sin(sh * Math.PI / 2)) + 0.02 * v;
    const fold = 1 + 0.06 * v * Math.sin(a * 7 + ph + v * 3);
    let z = Math.sin(a) * d * fold;
    z = Math.max(z, -0.06);                                           // pressed flat against the wall
    const hem = v > 0.98 ? 0.01 * Math.sin(a * 5 + ph) : 0;
    return V3(Math.cos(a) * w * fold, y + hem, z + 0.08);
  };
  const body = surface(22, 12, f, { closed: true });
  const sleeves = [-1, 1].map((s) => surface(8, 6, (u, v) => {
    const a = u * Math.PI * 2, r = 0.055 + 0.01 * v;
    return V3(s * (0.2 + 0.02 * v) + Math.cos(a) * r, -0.12 - v * 0.62 * length / 1.05, 0.1 + Math.sin(a) * r * 0.8 + 0.02 * v);
  }, { closed: true }));
  const collar = surface(10, 2, (u, v) => { const a = u * Math.PI * 2; return V3(Math.cos(a) * (0.07 + 0.03 * v), -0.03 - 0.07 * v, 0.07 + Math.sin(a) * (0.04 + 0.03 * v)); }, { closed: true });
  return { clothWool: join([body, ...sleeves, collar]) };
});
// Cloth thrown over an edge (a coat over a seat back, a parapet, a counter): in the edge's frame
// (x along the edge, y up, z: the far side), it rises from `front` metres below the edge on the
// near side (-z), over the edge, and falls `back` metres on the far side. depth: how thick what it
// lies over is (the cloth is lifted that much over the top).
export function drape({ width = 0.55, front = 0.4, back = 0.6, depth = 0.08, seed = 3, hemW = 0.62 } = {}) {
  const R = rng(seed), ph = R() * 6, ph2 = R() * 6;
  const total = front + depth + back;
  const f = (u, v) => {
    const s = v * total;   // distance along the cloth from the near hem
    let y, z;
    if (s < front) { y = -(front - s); z = -depth / 2 - 0.012; }
    else if (s < front + depth) { y = 0.012 + 0.006 * Math.sin(((s - front) / depth) * Math.PI); z = -depth / 2 + (s - front); }
    else { y = -(s - front - depth); z = depth / 2 + 0.012; }
    const hang = s < front ? (front - s) / front : s > front + depth ? (s - front - depth) / back : 0;
    const w = width + (hemW - width) * hang;
    const x = (u - 0.5) * w;
    const fold = 0.018 * hang * Math.sin(u * 14 + ph + hang * 2) + 0.01 * hang * Math.sin(u * 31 + ph2);
    const sign = s < front + depth / 2 ? -1 : 1;
    return V3(x, y - 0.012 * hang * Math.sin(u * 9 + ph2) ** 2, z + sign * Math.abs(fold));
  };
  return { clothWool: surface(10, 16, f) };
}
// A hat (a trilby): brim and crown, pinched at the top, a dark band.
export const hat = () => once('hat', () => {
  const g = lathe([[0, 0.112], [0.05, 0.125], [0.085, 0.114], [0.1, 0.09], [0.105, 0.013], [0.12, 0.012], [0.165, 0.008], [0.172, 0.012], [0.168, 0.004], [0, 0.0]].reverse(), 18, { rMod: (th) => 1 + 0.12 * Math.cos(th) ** 2 });
  const band = new THREE.CylinderGeometry(0.104, 0.106, 0.026, 18, 1, true).translate(0, 0.026, 0).toNonIndexed();
  band.applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 1.12));
  return { clothWool: g, black: band };
});
// A closed umbrella: the furled canopy round its shaft, a crook handle. Stands on its tip at the
// origin, up +y (lean it with the placing matrix).
export const umbrella = () => once('umbrella', () => {
  const canopy = lathe([[0, 0.04], [0.012, 0.06], [0.04, 0.42], [0.045, 0.6], [0.02, 0.7], [0.008, 0.74]], 10, { rMod: (th) => 1 + 0.25 * Math.cos(th * 8) ** 2 });
  const shaft = cyl(0.005, 0.9, 5, 0, 0);
  const crook = new THREE.TorusGeometry(0.045, 0.011, 5, 10, Math.PI).translate(-0.045, 0.9, 0).toNonIndexed();
  return { black: join([canopy, shaft, crook]) };
});
// A seat cushion that floated away: puffed in the middle, flattened by the water.
export const cushion = () => once('cushion', () => {
  const g = new THREE.BoxGeometry(0.46, 0.08, 0.4, 4, 1, 4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.23, y = p.getY(i) / 0.04, z = p.getZ(i) / 0.2;
    const puff = 1 - 0.55 * (x ** 4 + z ** 4) / 2;
    p.setXYZ(i, p.getX(i) * (1 - 0.04 * Math.abs(y)), y * 0.04 * puff, p.getZ(i) * (1 - 0.04 * Math.abs(y)));
  }
  g.computeVertexNormals();
  return { velvet: g.toNonIndexed() };
});

// ---------------------------------------------------------------- the piano under its dust sheet
// A baby grand (1.6 m) with its lid down, a linen sheet over it falling to a ragged hem a little
// above the floor; the turned legs on brass castors and the pedal lyre show below. Keyboard at +z.
export const PIANO = { L: 1.6, W: 1.42, top: 1.0, hem: 0.42 };
export const piano = () => once('piano', () => {
  const { W, top } = PIANO, hw = W / 2;
  // the case seen from above: straight bass side (-x), curved bentside (+x), round tail (-z)
  const ctrl = [[-hw, 0.55], [hw, 0.55], [hw, 0.15], [hw * 0.7, -0.3], [0.15, -0.7], [-0.1, -0.98], [-0.42, -1.05], [-hw, -0.9], [-hw, -0.2]];
  const loop = smoothLoop(ctrl, 64);
  // outward normals of the outline
  const out = loop.map((p, i) => {
    const a = loop[(i + loop.length - 1) % loop.length], b = loop[(i + 1) % loop.length];
    const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
    return [tz / l, -tx / l];
  });
  // (make sure "outward" points away from the middle)
  const cx = loop.reduce((s, p) => s + p[0], 0) / loop.length, cz = loop.reduce((s, p) => s + p[1], 0) / loop.length;
  const flip = ((loop[0][0] - cx) * out[0][0] + (loop[0][1] - cz) * out[0][1]) < 0 ? -1 : 1;
  const R = rng(58);
  const phs = Array.from({ length: 6 }, () => R() * 6);
  const n = loop.length;
  const skirt = surface(n, 8, (u, v) => {
    const i = Math.round(u * n) % n, [x, z] = loop[i], [nx, nz] = out[i].map((c) => c * flip);
    const s = u * Math.PI * 2;
    // the hem: lower at the corners where the cloth gathers, ragged, folds from the edge down
    const hem = PIANO.hem + 0.06 * Math.sin(s * 3 + phs[0]) + 0.04 * Math.sin(s * 7 + phs[1]) - (Math.abs(x) > hw * 0.9 && z > 0.4 ? 0.12 : 0);
    const y = top + 0.01 - v * (top + 0.01 - hem) - 0.03 * v * v;
    const fold = 0.012 + v * v * (0.04 + 0.03 * Math.sin(s * 23 + phs[2]) + 0.02 * Math.sin(s * 41 + phs[3]));
    const roll = v < 0.1 ? 0.01 * (1 - v / 0.1) : 0;   // the sheet rounds over the case's edge
    return V3(x + nx * (fold + roll), y, z + nz * (fold + roll));
  }, { closed: true });
  // the top: a fan from the middle to the edge, lifting a little over the music desk under it
  const topG = surface(n, 4, (u, v) => {
    const i = Math.round(u * n) % n, [x, z] = loop[i], [nx, nz] = out[i].map((c) => c * flip);
    const px = cx + (x + nx * 0.012 - cx) * v, pz = cz + (z + nz * 0.012 - cz) * v;
    const bump = 0.02 * Math.exp(-((px) ** 2 / 0.2 + (pz - 0.25) ** 2 / 0.02)) + 0.006 * Math.sin(px * 9 + phs[4]) * Math.sin(pz * 7 + phs[5]);
    return V3(px, top + 0.012 + bump * (1 - v * 0.6), pz);
  }, { closed: true });
  // the top faces up, the skirt outward (whichever way the outline runs)
  orient(topG, (p, nn) => nn.y);
  orient(skirt, (p, nn) => (p.x - cx) * nn.x + (p.z - cz) * nn.z);
  // the case's underside, dark, seen under the hem
  const sh = new THREE.Shape(loop.map(([x, z]) => new THREE.Vector2(x * 0.97, -z * 0.97)));
  const under = new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2).translate(0, 0.62, 0);
  const legs = [], brass = [];
  for (const [x, z] of [[-hw + 0.18, 0.4], [hw - 0.18, 0.4], [-0.25, -0.78]]) {
    legs.push(lathe([[0, 0.05], [0.04, 0.05], [0.055, 0.12], [0.045, 0.3], [0.06, 0.45], [0.075, 0.58], [0.08, 0.63], [0, 0.63]], 10).translate(x, 0, z));
    brass.push(lathe([[0, 0], [0.03, 0.005], [0.035, 0.03], [0.025, 0.05], [0, 0.05]], 8).translate(x, 0, z));
  }
  // the pedal lyre: two posts and the pedals
  legs.push(box(0.04, 0.55, 0.04, -0.08, 0.07, 0.25), box(0.04, 0.55, 0.04, 0.08, 0.07, 0.25), box(0.26, 0.07, 0.08, 0, 0.0, 0.25));
  for (const px of [-0.07, 0, 0.07]) brass.push(box(0.025, 0.012, 0.12, px, 0.05, 0.33));
  return { clothLinen: join([skirt, topG]), black: join([under, ...legs]), brass: join(brass), outline: loop };
});
// Turns a surface over if most of its normals point the wrong way (score(p, n) < 0 on the whole).
function orient(g, score) {
  const p = g.attributes.position, n = g.attributes.normal; let s = 0;
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { P.fromBufferAttribute(p, i); N.fromBufferAttribute(n, i); s += score(P, N); }
  if (s >= 0) return g;
  const a = p.array, b = n.array, u = g.attributes.uv.array;
  for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { let t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; t = b[i + 3 + k]; b[i + 3 + k] = b[i + 6 + k]; b[i + 6 + k] = t; }
  for (let i = 0; i < u.length; i += 6) for (let k = 0; k < 2; k++) { const t = u[i + 2 + k]; u[i + 2 + k] = u[i + 4 + k]; u[i + 4 + k] = t; }
  for (let i = 0; i < b.length; i++) b[i] = -b[i];
  return g;
}
// The piano's bench: a black top on four legs, 0.48 high.
export const pianoBench = () => once('bench', () => {
  const g = [box(0.76, 0.06, 0.36, 0, 0.44)];
  for (const [x, z] of [[-0.33, -0.14], [0.33, -0.14], [-0.33, 0.14], [0.33, 0.14]]) g.push(cyl(0.022, 0.44, 6, x, 0, z, 0.026));
  return { black: join(g) };
});

// ---------------------------------------------------------------- odds and ends
// The cello case of a player who left in a hurry: a hard case, its outline a cello's, latched.
export const celloCase = () => once('cello', () => {
  const L = 1.32, half = [[0, 0.08], [0.06, 0.2], [0.2, 0.24], [0.36, 0.2], [0.44, 0.17], [0.54, 0.2], [0.66, 0.17], [0.76, 0.1], [0.84, 0.085], [0.97, 0.08], [1, 0.05]];
  const curve = new THREE.CatmullRomCurve3(half.map(([t, w]) => V3(t * L, w, 0)), false, 'centripetal').getPoints(24);
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.08);
  for (const p of curve) sh.lineTo(p.x, p.y);
  for (let i = curve.length - 1; i >= 0; i--) sh.lineTo(curve[i].x, -curve[i].y);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 2, curveSegments: 3 });
  // lying flat: its length along x, the lid up
  g.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(-L / 2, 0.04, 0));
  // three latches on the side seam
  const wAt = (t) => { for (let i = 1; i < half.length; i++) if (half[i][0] >= t) { const [t0, w0] = half[i - 1], [t1, w1] = half[i]; return w0 + (w1 - w0) * (t - t0) / (t1 - t0); } return 0.05; };
  const latches = [0.22, 0.55, 0.9].map((t) => box(0.04, 0.03, 0.012, t * L - L / 2, 0.13, wAt(t) + 0.04));
  return { black: g, brassWorn: join(latches) };
});
// Clock hands at hh:mm on a face of radius r, lying in the face (xy), facing +z; with hour marks.
export function clockHands(r, hh = 21, mm = 47, { marks = true } = {}) {
  const parts = [];
  const hand = (len, w, ang, z) => box(w, len * 1.18, 0.003, 0, -len * 0.18, z).applyMatrix4(new THREE.Matrix4().makeRotationZ(-ang));
  const mAng = (mm / 60) * Math.PI * 2, hAng = (((hh % 12) + mm / 60) / 12) * Math.PI * 2;
  parts.push(hand(r * 0.55, r * 0.07, hAng, 0.002), hand(r * 0.82, r * 0.045, mAng, 0.006));
  parts.push(new THREE.CylinderGeometry(r * 0.06, r * 0.06, 0.006, 10).rotateX(Math.PI / 2).translate(0, 0, 0.008).toNonIndexed());
  if (marks) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, big = i % 3 === 0;
    parts.push(box(r * (big ? 0.06 : 0.035), r * (big ? 0.16 : 0.1), 0.002, 0, 0, 0.001).translate(0, r * (big ? 0.76 : 0.79), 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(-a)));
  }
  return { black: join(parts) };
}
// Opera glasses, left on a box's ledge.
export const operaGlasses = () => once('opera', () => ({
  black: join([...[-0.03, 0.03].map((x) => new THREE.CylinderGeometry(0.02, 0.024, 0.08, 10).rotateX(Math.PI / 2).translate(x, 0.024, 0).toNonIndexed()),
    box(0.04, 0.012, 0.012, 0, 0.034, 0.01), cyl(0.006, 0.03, 5, 0, 0.03, -0.03)]),
}));
// A coil of hemp rope on the floor of a fly gallery.
export const ropeCoil = () => once('rope', () => ({ fabric: join([0, 1, 2, 3].map((k) => new THREE.TorusGeometry(0.17 - k * 0.01, 0.016, 5, 18).rotateX(Math.PI / 2).translate(k * 0.01, 0.016 + k * 0.026, 0).toNonIndexed())) }));
// A pencil.
export const pencil = () => once('pencil', () => ({ iron: new THREE.CylinderGeometry(0.0035, 0.0035, 0.17, 6).rotateZ(Math.PI / 2).translate(0, 0.0035, 0).toNonIndexed() }));
// A baton (white, with a cork handle).
export const baton = () => once('baton', () => ({ clothLinen: join([new THREE.CylinderGeometry(0.0015, 0.0035, 0.38, 5).rotateZ(Math.PI / 2).translate(0.03, 0.004, 0).toNonIndexed(), new THREE.CylinderGeometry(0.008, 0.006, 0.07, 6).rotateZ(Math.PI / 2).translate(-0.19, 0.008, 0).toNonIndexed()]) }));
// A tin box (biscuits, fuses, chalk), its lid.
export const tin = (w = 0.2, h = 0.08, d = 0.14) => once('tin' + w + h + d, () => ({ iron: join([box(w, h, d), box(w + 0.006, 0.02, d + 0.006, 0, h - 0.012)]) }));

// ---------------------------------------------------------------- the stage manager's things
// A transistor radio of the 1970s: a black case, the speaker's grille, the tuning dial, two knobs,
// the aerial pulled out, a carrying strap's handle. 0.27 wide; front +z.
export const radio = () => once('radio', () => {
  const black = [box(0.27, 0.16, 0.075, 0, 0, 0)];
  const iron = [box(0.13, 0.11, 0.004, -0.06, 0.025, 0.039), cyl(0.012, 0.012, 8, 0.07, 0.04, 0.04).rotateX(0), cyl(0.012, 0.012, 8, 0.11, 0.04, 0.04)];
  iron[1] = new THREE.CylinderGeometry(0.012, 0.012, 0.014, 8).rotateX(Math.PI / 2).translate(0.07, 0.045, 0.044).toNonIndexed();
  iron[2] = new THREE.CylinderGeometry(0.012, 0.012, 0.014, 8).rotateX(Math.PI / 2).translate(0.11, 0.045, 0.044).toNonIndexed();
  iron.push(new THREE.CylinderGeometry(0.003, 0.004, 0.55, 4).translate(0, 0.275, 0).applyMatrix4(mat4(0.12, 0.16, -0.02, 0, 0, -0.5)).toNonIndexed());
  iron.push(new THREE.TorusGeometry(0.09, 0.006, 4, 12, Math.PI).translate(0, 0.16, 0).toNonIndexed());
  const dial = box(0.11, 0.035, 0.004, 0.085, 0.1, 0.039);
  return { black: join(black), iron: join(iron), porcelain: dial };
});
// A vacuum flask: a metal body, its cup for a lid.
export const flask = () => once('flask', () => ({
  iron: lathe([[0, 0], [0.042, 0], [0.045, 0.01], [0.045, 0.22], [0.038, 0.25], [0.03, 0.255], [0, 0.255]], 12),
  black: lathe([[0, 0.25], [0.034, 0.25], [0.036, 0.255], [0.04, 0.32], [0, 0.32]], 12),
}));
// A desk lamp with a jointed arm: a round foot, two arms, the shade pointing down at the desk in
// front (+z).
export const deskLamp = () => once('dlamp', () => {
  const foot = cyl(0.075, 0.025, 14, 0, 0, 0, 0.065);
  const j1 = V3(0, 0.03, 0), j2 = V3(0, 0.38, -0.12), j3 = V3(0, 0.55, 0.2);
  const arm = (a, b2) => { const L = a.distanceTo(b2); return new THREE.CylinderGeometry(0.008, 0.008, L, 5).translate(0, L / 2, 0).applyMatrix4(new THREE.Matrix4().makeBasis(...frameAlong(a, b2)).setPosition(a.x, a.y, a.z)).toNonIndexed(); };
  const shade = lathe([[0.012, 0.1], [0.03, 0.08], [0.075, 0], [0.072, -0.005], [0, -0.005]], 12).applyMatrix4(mat4(j3.x, j3.y - 0.02, j3.z + 0.05, 0.9, 0, 0));
  return { black: join([foot, shade]), iron: join([arm(j1, j2), arm(j2, j3), new THREE.SphereGeometry(0.014, 6, 4).translate(j2.x, j2.y, j2.z).toNonIndexed()]) };
});
// The cue book, open: two black boards with their pages, the rings between them.
export const cueBook = () => once('cuebook', () => ({
  black: join([box(0.24, 0.008, 0.31, -0.125, 0, 0), box(0.24, 0.008, 0.31, 0.125, 0, 0)]),
  porcelain: join([box(0.22, 0.012, 0.29, -0.122, 0.008, 0), box(0.22, 0.016, 0.29, 0.122, 0.008, 0)]),
  iron: join([-0.09, 0, 0.09].map((z) => new THREE.TorusGeometry(0.012, 0.0025, 4, 8).translate(0, 0.012, z).toNonIndexed())),
}));
// A closed binder lying flat (the older prompt books on the shelf).
export const binder = (t = 0.05) => once('binder' + t, () => ({ black: box(0.29, t, 0.31), porcelain: box(0.275, t - 0.01, 0.3, 0.008, 0.005, 0) }));
