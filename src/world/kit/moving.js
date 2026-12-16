// The kit's moving things: cloth (b.cloth) and hanging things (b.hang). They are made here, while
// a zone is built, and moved by src/engine/motion.js while it is played. How a zone uses them:
// docs/motion.md.
//
// They are NOT merged into the zone's big meshes: they move, so they cannot keep baked light (they
// are lit like the zone's loose props, by the probe grid and the live lights), and adding them
// leaves the zone's baked light valid. A lamp or chandelier that was built into the merged meshes
// (its cord, its brass) is lifted out at build time: its triangles are copied into a mesh of its
// own that can swing, and folded to a single point in the merged mesh, which keeps every other
// triangle, its baked light and the bake's fingerprint as they were (see builder.js build()).
import * as THREE from 'three';
import { clothGrid, ClothSim } from '../../physics/cloth.js';
import { patchStandard, withSway } from '../../engine/materials.js';
import { TUNING } from '../../tuning.js';

// How each kind of cloth hangs, when the zone does not say. density: kg per m² (velvet is heavy and
// falls in deep soft folds; canvas is lighter and stiffer). fullness: fabric per metre of rail.
// spacing: weights across and down the fabric (m): finer is smoother and costs more.
const KINDS = {
  curtain: { panels: 2, fullness: 1.45, density: 0.55, bend: 0.2, spacing: [0.16, 0.2], pins: 'all', flutter: 0.03 },
  banner: { panels: 1, fullness: 1.06, density: 0.35, bend: 0.5, spacing: [0.2, 0.2], pins: 'all', flutter: 0.06 },
  drape: { panels: 1, fullness: 1.0, density: 0.4, bend: 0.15, spacing: [0.2, 0.2], pins: 'ends', flutter: 0.04 },
};

// A cloth's mesh: one draw call. Its geometry is in world coordinates; its weights live in `sim`.
export class ClothMesh extends THREE.Mesh {
  constructor(geo, mat, sim, info) {
    super(geo, mat);
    this.isCloth = true;
    this.sim = sim;
    Object.assign(this, info);
    this.openTo = info.openAt || 0; this.openNow = this.openTo;
    this.blend = 1;              // 0: drawn as the simulation has it, 1: swaying in the shader
    this.simulated = false;
  }
  // Draw it open (t = 1: gathered at the sides) or closed (0), over a moment (puzzles: curtain.open(1)).
  open(t = 1) { this.openTo = Math.min(1, Math.max(0, t)); if (this.openTo !== this.openNow) this.sim.wake(); return this; }
  close() { return this.open(0); }
  get openness() { return this.openNow; }
  get moving() { return this.openTo !== this.openNow; }
}

// b.cloth({ id, kind, pin, size, material, color, tie, torn, ... }): see docs/motion.md.
//   pin: [[x, y, z], [x, y, z]] the rail (its two ends; the cloth hangs below it)
//   rails: instead of pin, several rails hung as one cloth: [[a, b], [a, b, panels], ...]
//   size: [width, drop] (width only needed when pin is a single point: the middle of the rail,
//     with `along` its direction); front: [x, z] the room side, where the folds bulge first
//   tie: { height: share of the drop from the bottom, radius } a tie-back at each outer end
//   torn: 0..1 a ragged bottom edge; floor: y it may lie on; wall: true = it hangs against the
//   wall behind its rail (it cannot swing into it); open: 0..1 drawn at the start
//   rod: a material name: also draw the rail as a thin rod of that material
export function makeCloth(b, o) {
  const K = Object.assign({}, KINDS[o.kind || 'curtain'], o);
  // rails: several openings hung as ONE cloth (one draw call), e.g. a row of boxes in a theatre:
  // [[a, b], [a, b, panels], ...]; each rail gets the kind's panels (1: gathered to its a end)
  const rails = o.rails || [o.pin];
  let a = rails[0][0], e = rails[rails.length - 1][1];
  if (!o.rails && (!e || typeof a === 'number')) {
    const c = typeof a === 'number' ? o.pin : a, al = o.along || [1, 0, 0], w = o.size[0] / 2;
    a = [c[0] - al[0] * w, c[1] - al[1] * w, c[2] - al[2] * w]; e = [c[0] + al[0] * w, c[1] + al[1] * w, c[2] + al[2] * w];
    rails[0] = [a, e];
  }
  const drop = o.size ? o.size[1] : o.drop;
  const front = o.front || null;
  const panels = [];
  for (const [ra, re, rn] of rails) {
    const n = Math.max(1, rn || K.panels);
    for (let i = 0; i < n; i++) {
      const f0 = i / n, f1 = (i + 1) / n, P = (f) => [ra[0] + (re[0] - ra[0]) * f, ra[1] + (re[1] - ra[1]) * f, ra[2] + (re[2] - ra[2]) * f];
      // a pair parts in the middle: each half gathers to its own outer end
      const gather = n === 1 ? (o.gather || null) : i === 0 ? 'a' : i === n - 1 ? 'b' : null;
      panels.push({ a: P(f0), b: P(f1), height: drop, gather, front });
    }
  }
  const grid = clothGrid({ panels, spacing: K.spacing, fullness: K.fullness, pins: K.pins, torn: o.torn || 0, seed: o.seed || 1, foldColumns: K.foldColumns || 4 });
  // tie-backs: a hook a little out from each outer end, holding the panel's row at that height
  const ties = [];
  if (o.tie) {
    grid.grids.forEach((g, gi) => {
      if (!g.gather) return;
      const end = g.gather === 'a' ? [g.ax, g.ay, g.az] : [g.bx, g.by, g.bz];
      const h = o.tie.height ?? 0.38, row = 1 - h;
      ties.push({ grid: gi, at: [end[0] + g.fx * 0.06, end[1] - drop * row, end[2] + g.fz * 0.06], row, radius: o.tie.radius ?? 0.1 });
    });
  }
  let wall = null;
  if (o.wall) {
    const g = grid.grids[0];
    wall = { n: [g.fx, 0, g.fz], d: g.fx * a[0] + g.fz * a[2] - (g.amp || 0) - 0.03 };
  }
  const sim = new ClothSim(grid, { density: K.density, bend: K.bend, floor: o.floor ?? null, wall, ties });
  if (o.open) sim.open(o.open);

  // the mesh: positions and normals are the simulation's own arrays (nothing copied each frame)
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(sim.pos, 3), nor = new THREE.BufferAttribute(sim.nor, 3);
  pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos); geo.setAttribute('normal', nor);
  const base = b.mats[o.material || 'fabric'];
  if (!base) throw new Error(`unknown material "${o.material}"`);
  const ts = 1 / (base.userData.texScale || 1), uv = grid.uv.slice();
  for (let i = 0; i < uv.length; i++) uv[i] *= ts;
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // where each weight hangs when still (the shader sways it from there) and how far below the rail
  const rest = new Float32Array(grid.n * 4), restN = new Float32Array(grid.n * 3);
  for (let i = 0; i < grid.n; i++) { rest.set(sim.pos.subarray(i * 3, i * 3 + 3), i * 4); rest[i * 4 + 3] = grid.depth[i]; }
  restN.set(sim.nor);
  geo.setAttribute('hsRest', new THREE.BufferAttribute(rest, 4));
  geo.setAttribute('hsRestN', new THREE.BufferAttribute(restN, 3));
  geo.setIndex(new THREE.BufferAttribute(grid.tris, 1));
  // the bounds include room for it to blow about
  geo.computeBoundingSphere(); geo.boundingSphere.radius += Math.max(0.5, drop * 0.4);

  const mat = clothMaterial(base, o.color);
  // the shader's sway: how far it leans per (m/s)² of wind met face-on, how much it flutters
  mat.userData.uClothK.value.set((0.5 * TUNING.motion.airDensity * TUNING.motion.clothDrag) / (K.density * TUNING.motion.gravity), K.flutter, 0, 1);
  const id = o.id ? `${b.name}.${o.id}` : `${b.name}.cloth${b.cloths.length}`;
  const g0 = grid.grids[0];
  const mesh = new ClothMesh(geo, mat, sim, { clothId: id, kind: o.kind || 'curtain', normal: [g0.fx, 0, g0.fz], railLength: Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]), openAt: o.open || 0 });
  mesh.name = `${b.name}:cloth:${id}`;
  mesh.castShadow = o.shadow !== false; mesh.receiveShadow = true;
  mesh.frustumCulled = true;
  b.cloths.push(mesh);
  if (o.rod) {
    // the rail itself: a thin rod past both ends, with a knob on each
    const len = mesh.railLength + 0.16, r = o.rodRadius || 0.016;
    let rg = new THREE.CylinderGeometry(r, r, len, 8).rotateZ(Math.PI / 2);
    for (const s of [-1, 1]) rg = mergeTwo(rg, new THREE.SphereGeometry(r * 2.2, 8, 6).translate(s * len / 2, 0, 0));
    const rod = new THREE.Mesh(rg, b.mats[o.rod]);
    rod.position.set((a[0] + e[0]) / 2, (a[1] + e[1]) / 2 + 0.02, (a[2] + e[2]) / 2);
    rod.rotation.y = -Math.atan2(e[2] - a[2], e[0] - a[0]);
    rod.castShadow = false; rod.receiveShadow = true; rod.name = `${b.name}:${o.rod}`;
    rod.updateMatrixWorld(true);
    mesh.rod = rod;
  }
  return mesh;
}

// Two geometries made one (both non-indexed, position/normal/uv).
function mergeTwo(g1, g2) {
  const a = g1.index ? g1.toNonIndexed() : g1, c = g2.index ? g2.toNonIndexed() : g2, out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) {
    const x = a.attributes[k], y = c.attributes[k], arr = new Float32Array(x.array.length + y.array.length);
    arr.set(x.array); arr.set(y.array, x.array.length);
    out.setAttribute(k, new THREE.BufferAttribute(arr, x.itemSize));
  }
  return out;
}

// A cloth's material: a copy of the zone's material (through patchStandard, like every standard
// material), seen from both sides, with the sway added to its vertex shader. Every cloth gets its
// own copy (its own wind and blend), but all copies of one material share one shader program.
export function clothMaterial(base, color = null) {
  const m = base.clone();
  m.side = THREE.DoubleSide;
  // a plain material gets the look of old woven cloth: threads, and the blotches of years of damp
  if (!m.map) { m.map = weave(); m.roughness = Math.max(m.roughness, 0.85); }
  if (color !== null && color !== undefined) m.color.set(color);
  m.name = base.name;
  m.userData = Object.assign({}, base.userData, { lightmap: false, cloth: true });
  patchStandard(m);
  return withSway(m);
}

// Old woven cloth, painted in code (so Node can build zones too): a fine weave of light and dark
// threads, and soft blotches where it faded in the sun or was stained by damp. One metre square
// (cloth uv are in metres), one copy shared by every cloth.
let WEAVE = null;
function weave() {
  if (WEAVE) return WEAVE;
  const N = 256, d = new Uint8Array(N * N * 4);
  const h = (x, y) => { let v = Math.imul(x * 374761393 + y * 668265263, 1274126177) >>> 0; v = Math.imul(v ^ (v >>> 13), 1103515245) >>> 0; return (v & 0xffff) / 65536; };
  // smooth noise that repeats every N pixels (cells of `c` pixels)
  const noise = (x, y, c) => {
    const m = N / c, X = Math.floor(x / c), Y = Math.floor(y / c), fx = x / c - X, fy = y / c - Y;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), H = (i, j) => h(((i % m) + m) % m + c * 131, ((j % m) + m) % m + c * 71);
    return (H(X, Y) * (1 - u) + H(X + 1, Y) * u) * (1 - v) + (H(X, Y + 1) * (1 - u) + H(X + 1, Y + 1) * u) * v;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const thread = ((x >> 1) + (y >> 1)) & 1 ? 0.93 : 1.0;                  // over and under
    const slub = 0.94 + 0.06 * h(x >> 1, y * 7);                             // uneven threads
    const blot = 0.82 + 0.18 * (0.6 * noise(x, y, 64) + 0.4 * noise(x, y, 16));   // fading and stains
    const v = Math.round(255 * Math.min(1, thread * slub * blot)), o = (y * N + x) * 4;
    d[o] = v; d[o + 1] = Math.round(v * 0.985); d[o + 2] = Math.round(v * 0.96); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return (WEAVE = t);
}

// ---------------------------------------------------------------------------------------------
// b.hang({ id, anchor, length, mass, kind, mesh, parts, lamps, hit }): see docs/motion.md.
//   anchor: where it hangs from; length: down to its centre of mass; kind: chandelier, lamp, rope,
//   sandbag (how it swings, src/physics/hanging.js HANG_KINDS); mesh: an Object3D or a list of
//   them, placed in the zone as they hang at rest (they are turned about the anchor as it swings;
//   for a rope or sandbag, `mesh` is what hangs at the rope's end); parts: pieces built into the
//   merged meshes while b.capture() ran (they are lifted out to swing with it); lamps: lamps
//   registered by b.lamp() that hang from it (their light follows the swing); hit: spheres
//   [[x, y, z, r], ...] a ball or the player meets it by (default: one round its end).
export function makeHang(b, o) {
  const def = Object.assign({ kind: 'lamp', mass: undefined, parts: [], lamps: [], meshes: [] }, o);
  def.id = o.id ? `${b.name}.${o.id}` : `${b.name}.hang${b.hangs.length}`;
  def.meshes = o.mesh ? (Array.isArray(o.mesh) ? o.mesh : [o.mesh]) : [];
  if (!def.hit) {
    const e = [o.anchor[0], o.anchor[1] - o.length, o.anchor[2]];
    def.hit = [[e[0], e[1], e[2], o.radius || 0.25]];
  }
  if (def.kind === 'rope' || def.kind === 'sandbag') def.rope = { radius: o.ropeRadius || 0.014, material: o.ropeMaterial || 'fabric' };
  b.hangs.push(def);
  return def;
}
