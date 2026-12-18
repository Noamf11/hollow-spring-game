// ZoneBuilder: the construction kit every room is made with.
// A room file calls things like b.box(...), b.wallX(...), b.column(...). The builder collects
// all triangles, sorts them by material, and at the end glues each material's triangles into
// ONE mesh (drawing few big meshes is much faster than drawing thousands of small ones).
// It also collects a simplified copy of the solid shapes for collision.
//
// Three more ways to keep a richly detailed room cheap to draw:
//   shadow: false   small ornament (dentils, leaves, rosettes) goes into a second mesh per
//                   material that casts no shadow, so the sun's shadow pass skips it
//   b.inst(...)     a piece repeated many times (a capital, a railing panel, a bracket) is
//                   stored once and drawn as one InstancedMesh, wherever it stands
//   proxy           only big surfaces go into the simplified copy the light probes look at
//
// Contract used by the zone files (all optional extras keep the old calls working):
//   wallX / wallZ({ ..., openings: [{ c, w, sill, h, arch, rise, fill, style, inside }], trim })
//     rise   = height of the arch above its springing (default w / 2, a round arch; lower = flatter)
//     inside = which face looks into the room for a stained window (+1 / -1 along the wall normal)
//     trim   = { faces: [+1, -1], mat, profile, sill, key }: mouldings round every opening
//   column(x, z, y0, h, { r, mat, trim, pedestal, abacus, style })
//     with a pedestal, the column is solid as a square box the size of the pedestal
//   rail(points, y, { h, mat, closed, solid, ornate, newel })   newel: a big post at the first point
//   stairs({ x, y, z, dir, steps, rise, run, w, mat, nosing, curtail, solid })  returns the newel's foot or null
//   patch(outline, y, mat, { holes, tint, wet })   wet: a number, per-corner array, or (x, z) => number
//   slab(x0, z0, x1, z1, y, t, { hole, mat })      a solid floor slab, its top laid with patches
//   Merged meshes are named '<zone>:<material>' (userData.noShadow, userData.decal say more);
//   instanced meshes are named the same way (isInstancedMesh tells them apart).
//   lamp(x, y, z, { drop, r, color, power, range, group, id, glow, cord })   hanging globe, registered lamp
//   sconce(x, y, z, nx, nz, { group, power, range, color, id })  wall lamp facing (nx, nz), registered
//   inst(geo, mat, matrix, { shadow, collide, colGeo, proxyGeo })
//   decal(pos, nrm, w, h, cell, { rot, up })                    a patch of dirt, moss, wear, water
//   b.lightmap = { density, ... }   this zone's lightmap settings (defaults: TUNING.lightmap)
//
// Baked light: build() gives every merged mesh a second set of texture coordinates, 'hsLm'
// (page + u, v, 1), its private place in the zone's lightmap pages (see lightmapUV.js). A
// material can opt out (userData.lightmap = false: glass, leaves) or ask for fewer pixels per
// metre (userData.lmScale: hidden foundations). Instanced pieces have no such place: they take
// their light from the probe grid, unless they are big enough to be merged (TUNING.lightmap.mergeArea).
//   region = 'name'   (optional) what is added from now on goes into meshes of its own, so a big
//                     zone's far parts can be skipped when they are out of view (see build)
//   cell(id, box, regions, { shadows })  a room: which regions are seen from inside its box
//   portal(a, b, quad)                    a doorway between two rooms (engine/cells.js decides,
//                                         each frame, which regions the camera can see)
//   detail = 0 | 1    how finely zones model small repeated pieces (set from the quality preset)
//   lamp / sconce also take { id }: a name for one lamp, so a prompt or a puzzle can point at it
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { sweep, archPoints, boxUV } from './geom.js';
import { columnParts, railPanel, PROFILES, sconceParts } from './ornament.js';
import { lightmapUV, fingerprint, fingerprintText } from './lightmapUV.js';
import { TUNING } from '../../tuning.js';
import { Wind } from '../../engine/wind.js';
import { makeCloth, makeHang } from './moving.js';

const NO_SHADOW = new Set(['glass', 'decal', 'wear']);
const DECAL_MATS = new Set(['decal', 'ivy', 'wear']);   // (wear: the stains and cracks of kit/wear.js)
const _m = new THREE.Matrix4();

// Triangles of a box, optionally with chamfered ("beveled") edges. Real objects never have
// perfectly sharp edges; the thin bevel catches a line of light and makes boxes look solid.
function boxArrays(x0, y0, z0, x1, y1, z1, b) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  const hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2;
  const P = [], N = [];
  const tri = (a, c, d) => {
    let ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = a[0] + c[0] + d[0], my = a[1] + c[1] + d[1], mz = a[2] + c[2] + d[2];
    if (nx * mx + ny * my + nz * mz < 0) { const t = c; c = d; d = t; nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    P.push(a[0] + cx, a[1] + cy, a[2] + cz, c[0] + cx, c[1] + cy, c[2] + cz, d[0] + cx, d[1] + cy, d[2] + cz);
    N.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  };
  const quad = (a, c, d, e) => { tri(a, c, d); tri(a, d, e); };
  if (b <= 0) {
    const p = (i, j, k) => [i * hx, j * hy, k * hz];
    for (const i of [-1, 1]) quad(p(i, -1, -1), p(i, 1, -1), p(i, 1, 1), p(i, -1, 1));
    for (const j of [-1, 1]) quad(p(-1, j, -1), p(1, j, -1), p(1, j, 1), p(-1, j, 1));
    for (const k of [-1, 1]) quad(p(-1, -1, k), p(1, -1, k), p(1, 1, k), p(-1, 1, k));
  } else {
    const px = (i, j, k) => [i * hx, j * (hy - b), k * (hz - b)];
    const py = (i, j, k) => [i * (hx - b), j * hy, k * (hz - b)];
    const pz = (i, j, k) => [i * (hx - b), j * (hy - b), k * hz];
    const S = [-1, 1];
    for (const i of S) quad(px(i, -1, -1), px(i, 1, -1), px(i, 1, 1), px(i, -1, 1));
    for (const j of S) quad(py(-1, j, -1), py(1, j, -1), py(1, j, 1), py(-1, j, 1));
    for (const k of S) quad(pz(-1, -1, k), pz(1, -1, k), pz(1, 1, k), pz(-1, 1, k));
    for (const i of S) for (const j of S) quad(px(i, j, -1), px(i, j, 1), py(i, j, 1), py(i, j, -1));
    for (const i of S) for (const k of S) quad(px(i, -1, k), px(i, 1, k), pz(i, 1, k), pz(i, -1, k));
    for (const j of S) for (const k of S) quad(py(-1, j, k), py(1, j, k), pz(1, j, k), pz(-1, j, k));
    for (const i of S) for (const j of S) for (const k of S) tri(px(i, j, k), py(i, j, k), pz(i, j, k));
  }
  return { pos: new Float32Array(P), nor: new Float32Array(N) };
}
export { boxArrays };

// Is a piece big enough to matter for bounced light? (A railing bar is not; a wall panel is.)
const bigDims = (a, b, c) => { const d = [Math.abs(a), Math.abs(b), Math.abs(c)].sort((p, q) => q - p); return d[0] * d[1] >= 0.15; };
function bigEnough(pos) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return bigDims(x1 - x0, y1 - y0, z1 - z0);
}

// Which triangles of a merged mesh belong to small pieces (a baluster, a boss, a window bar: the
// same size rule as the proxies, bigDims), one byte a triangle; null when none do. The shadow
// stand-ins leave those out where shadows are kept plain (engine/cells.js, at low and medium):
// their shadows are a few texels of the sun's map, and their triangles were a third of its work.
function smallTris(parts) {
  let n = 0; for (const p of parts) n += p.length / 9;
  const out = new Uint8Array(n); let o = 0, any = false;
  for (const p of parts) { const k = p.length / 9; if (!bigEnough(p)) { out.fill(1, o, o + k); any = true; } o += k; }
  return any ? out : null;
}

// Unit vectors for the four compass directions a stair or prop can face.
const DIRS = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };

export class ZoneBuilder {
  constructor(name, mats) {
    this.name = name; this.mats = mats;
    this.buckets = new Map();   // material name (+ '|ns' for no shadow) -> { pos:[], nor:[], uv:[], col:[] }
    this.pbuckets = new Map();  // the same for the simplified copy the light probes look at (see gi.js)
    this.insts = new Map();     // repeated pieces: key -> { geo, mat, shadow, matrices: [] }
    this.col = [];              // collision triangles (Float32Array chunks)
    this.extras = [];           // separate objects (lamps, special panes)
    this.lamps = []; this.waters = []; this.stains = []; this.interact = []; this.bodies = [];
    this.spawns = {}; this.marks = {}; this.updaters = [];
    this.wear = null;           // shader wear: dust, algae, old flood lines (see wear.js)
    this.drafts = [];           // where air comes in (see draft() and src/engine/wind.js)
    this.ladders = [];          // ladders the player can climb (see ladder() and src/player/motor.js)
    this.cloths = []; this.hangs = [];   // things that move (see kit/moving.js, docs/motion.md)
    this._capture = null;       // pieces being collected by capture()
    this.gi = null;             // where this zone's air is, for bounced light (see gi.js)
    this.env = null;            // where its reflection photo is taken (see envprobe.js)
    this._cache = new Map();    // shared geometry for repeated pieces (columns, panels)
    this.lightmap = Object.assign({}, TUNING.lightmap);   // a zone may change these (see lightmapUV.js)
    // Which part of the zone is being built (null = one part). Each part's triangles are merged
    // into meshes of their own: a big zone then costs only what is in view, at the price of a few
    // more draw calls. Small zones leave it alone.
    this.region = null;
    // How finely small repeated pieces (balusters, seat standards) are modelled: 1 in full, 0
    // plainer, with fewer facets, for slower machines. Only pieces drawn many times as instances
    // change: those take their light from the probe grid, so a lightmap bake still fits.
    this.detail = 1;
    // Separate objects (lamps, models, moving parts) belong to the part being built when they are
    // added, like everything else, so they are skipped with it (see engine/cells.js).
    const push = this.extras.push.bind(this.extras);
    this.extras.push = (...items) => { for (const e of items) if (e.userData.region === undefined) e.userData.region = this.region; return push(...items); };
    // The rooms of the zone and the doorways between them, for drawing only what can be seen
    // from where the camera stands (see cell() and portal() below, and engine/cells.js).
    this.cells = []; this.portals = [];
    this.outside = null;   // the cell that stands for everywhere outside all cells (see engine/cells.js)
  }

  // A room of the zone: a box [x0, y0, z0, x1, y1, z1] (the first cell whose box holds the camera
  // is its room), the parts (regions) seen in it, and optionally the parts whose shadows can fall
  // in it (the rest are not even drawn into the sun's shadow while the camera is here).
  cell(id, box, regions, { shadows = null } = {}) { this.cells.push({ id, box, regions, shadows }); return this; }
  // A doorway (or window, or arch) between two rooms: four corners [x, y, z] of a flat opening.
  portal(a, b, quad) { this.portals.push({ a, b, quad }); return this; }
  // the key of a merged mesh: material, '|ns' when it casts no shadow, '#region' when set
  _key(mat, shadow) { return (shadow ? mat : mat + '|ns') + (this.region ? '#' + this.region : ''); }

  // ---- low level: add triangles ---------------------------------------------------------
  // uv 'box': texture coordinates come from world position (so tiles line up across pieces).
  // uv 'keep': use the geometry's own coordinates, scaled by uvMul [u, v].
  // proxy: also put it into the simplified copy for light probes (small things are left out anyway).
  // shadow: false = drawn, but casts no shadow (small ornament). tint: [r, g, b] multiplies the
  // texture (one material, many colors: the terrazzo floor's inlays).
  // wet: 0..1 for the whole piece, or one number per corner (a Float32Array): how soaked the floor
  // is (see materials.js withMacro; only materials made with wet: true use it).
  add(geo, mat, { uv = 'box', uvMul = [1, 1], collide = true, colGeo = null, proxy = true, shadow = true, tint = null, wet = null } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    this.addArrays(g.attributes.position.array, g.attributes.normal.array, mat, uv === 'keep' ? g.attributes.uv.array : null, uvMul, proxy && bigEnough(g.attributes.position.array), shadow, tint, wet);
    if (collide) {
      const c = colGeo ? (colGeo.index ? colGeo.toNonIndexed() : colGeo).attributes.position.array : g.attributes.position.array;
      this.col.push(new Float32Array(c));
    }
    return this;
  }

  addArrays(pos, nor, mat, srcUv = null, uvMul = [1, 1], proxy = true, shadow = true, tint = null, wet = null) {
    const uv = this._uv(pos, mat, srcUv, uvMul);
    this._push(this.buckets, this._key(mat, shadow), pos, nor, uv, tint, wet);
    if (proxy) this._push(this.pbuckets, mat, pos, nor, uv, tint, wet);
  }
  _push(map, key, pos, nor, uv, tint = null, wet = null) {
    let b = map.get(key);
    if (!b) map.set(key, (b = { pos: [], nor: [], uv: [], col: [], wet: [] }));
    b.pos.push(pos); b.nor.push(nor); b.uv.push(uv); b.col.push(tint); b.wet.push(wet);
    if (this._capture && map === this.buckets) this._capture.push({ key, i: b.pos.length - 1 });
  }

  // The pieces added to the merged meshes while fn runs, so they can be lifted out later to move
  // on their own (a lamp's cord and cap that swing with it: see hang() and build()).
  capture(fn) {
    const outer = this._capture, list = (this._capture = []);
    try { fn(); } finally { this._capture = outer; }
    if (outer) outer.push(...list);
    return list;
  }
  _uv(pos, mat, srcUv, uvMul) {
    if (!this.mats[mat]) throw new Error(`unknown material "${mat}"`);
    const n = pos.length / 3, uv = new Float32Array(n * 2);
    const s = 1 / (this.mats[mat].userData.texScale || 1);
    if (srcUv) {
      for (let i = 0; i < n; i++) { uv[i * 2] = srcUv[i * 2] * uvMul[0] * s; uv[i * 2 + 1] = srcUv[i * 2 + 1] * uvMul[1] * s; }
    } else {
      // Box projection, one triangle at a time: look along the axis the triangle faces most.
      for (let t = 0; t < n; t += 3) {
        const i = t * 3;
        const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2];
        const vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2];
        const ax = Math.abs(uy * vz - uz * vy), ay = Math.abs(uz * vx - ux * vz), az = Math.abs(ux * vy - uy * vx);
        for (let k = 0; k < 3; k++) {
          const p = (t + k) * 3, q = (t + k) * 2;
          if (ay >= ax && ay >= az) { uv[q] = pos[p] * s; uv[q + 1] = pos[p + 2] * s; }
          else if (ax >= az) { uv[q] = pos[p + 2] * s; uv[q + 1] = pos[p + 1] * s; }
          else { uv[q] = pos[p] * s; uv[q + 1] = pos[p + 1] * s; }
        }
      }
    }
    return uv;
  }

  // ---- repeated pieces (InstancedMesh) ------------------------------------------------------
  // geo is in its own coordinates (uv in metres, or made by boxUV); matrix places one copy.
  // The same geo object + material always ends up in the same InstancedMesh.
  inst(geo, mat, matrix, { shadow = true, collide = false, colGeo = null, proxyGeo = null } = {}) {
    if (!this.mats[mat]) throw new Error(`unknown material "${mat}"`);
    if (!geo.userData.hsId) geo.userData.hsId = THREE.MathUtils.generateUUID();
    const key = geo.userData.hsId + '|' + mat + (shadow ? '' : '|ns') + (this.region ? '#' + this.region : '');
    let e = this.insts.get(key);
    if (!e) {
      // scale the geometry's own uv (metres) by the material's texture size, once
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (!g.attributes.uv) boxUV(g); if (!g.attributes.normal) g.computeVertexNormals();
      const s = 1 / (this.mats[mat].userData.texScale || 1), uv = g.attributes.uv.array;
      for (let i = 0; i < uv.length; i++) uv[i] *= s;
      this.insts.set(key, (e = { geo: g, mat, shadow, matrices: [] }));
    }
    e.matrices.push(matrix.clone());
    if (this._capture) this._capture.push({ inst: key, i: e.matrices.length - 1 });
    if (collide) { const c = (colGeo || geo).clone().applyMatrix4(matrix); this.col.push(new Float32Array((c.index ? c.toNonIndexed() : c).attributes.position.array)); }
    if (proxyGeo) { const p = proxyGeo.clone().applyMatrix4(matrix); const q = p.index ? p.toNonIndexed() : p; if (!q.attributes.normal) q.computeVertexNormals(); this._push(this.pbuckets, mat, q.attributes.position.array, q.attributes.normal.array, this._uv(q.attributes.position.array, mat, null, [1, 1])); }
    return this;
  }
  // A geometry made once per builder for a given key (repeated columns share one).
  cached(key, make) { if (!this._cache.has(key)) this._cache.set(key, make()); return this._cache.get(key); }

  // ---- boxes ----------------------------------------------------------------------------
  box(x0, y0, z0, x1, y1, z1, mat, { bevel, collide = true, shadow = true, tint = null, proxy = true } = {}) {
    if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0]; if (z1 < z0) [z0, z1] = [z1, z0];
    const minDim = Math.min(x1 - x0, y1 - y0, z1 - z0);
    const b = bevel === undefined ? (minDim >= 0.1 ? 0.012 : 0) : bevel;
    const a = boxArrays(x0, y0, z0, x1, y1, z1, Math.min(b, minDim * 0.3));
    const plain = b > 0 ? boxArrays(x0, y0, z0, x1, y1, z1, 0) : a;   // without bevels: for collision and probes
    this.addArrays(a.pos, a.nor, mat, null, [1, 1], false, shadow, tint);
    if (proxy && bigDims(x1 - x0, y1 - y0, z1 - z0)) this._push(this.pbuckets, mat, plain.pos, plain.nor, this._uv(plain.pos, mat, null, [1, 1]), tint);
    if (collide) this.col.push(plain.pos);
    return this;
  }
  // Invisible solid box (for glass panes, simplified collision of detailed props).
  solid(x0, y0, z0, x1, y1, z1) { this.col.push(boxArrays(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), 0).pos); return this; }

  // A box turned around the vertical axis (for furniture standing at an angle).
  obox(cx, cy, cz, sx, sy, sz, rotY, mat, { collide = true, bevel = 0.01, shadow = true, tint = null } = {}) {
    const a = boxArrays(-sx / 2, -sy / 2, -sz / 2, sx / 2, sy / 2, sz / 2, Math.min(bevel, Math.min(sx, sy, sz) * 0.3));
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const rot = (arr, move) => { for (let i = 0; i < arr.length; i += 3) { const x = arr[i], z = arr[i + 2]; arr[i] = x * c + z * s + (move ? cx : 0); arr[i + 2] = -x * s + z * c + (move ? cz : 0); if (move) arr[i + 1] += cy; } };
    rot(a.pos, true); rot(a.nor, false);
    this.addArrays(a.pos, a.nor, mat, null, [1, 1], false, shadow, tint);
    if (collide || bigDims(sx, sy, sz)) {
      const k = boxArrays(-sx / 2, -sy / 2, -sz / 2, sx / 2, sy / 2, sz / 2, 0); rot(k.pos, true); rot(k.nor, false);
      if (bigDims(sx, sy, sz)) this._push(this.pbuckets, mat, k.pos, k.nor, this._uv(k.pos, mat, null, [1, 1]));
      if (collide) this.col.push(k.pos);
    }
    return this;
  }

  // ---- round things -----------------------------------------------------------------------
  cyl(x, y0, z, r, h, mat, { seg = 20, rTop, collide = true, open = false, shadow = true } = {}) {
    const rt = rTop === undefined ? r : rTop;
    const g = new THREE.CylinderGeometry(rt, r, h, seg, 1, open).translate(x, y0 + h / 2, z);
    const low = new THREE.CylinderGeometry(rt, r, h, 8, 1, open).translate(x, y0 + h / 2, z);   // 8-sided stand-in
    this.add(g, mat, { uv: 'keep', uvMul: [Math.PI * 2 * Math.max(r, rt), h], collide, colGeo: collide ? low : null, proxy: false, shadow });
    if (Math.max(r, rt) >= 0.12 && h >= 0.3) { const l = low.toNonIndexed(); this._push(this.pbuckets, mat, l.attributes.position.array, l.attributes.normal.array, this._uv(l.attributes.position.array, mat, l.attributes.uv.array, [Math.PI * 2 * Math.max(r, rt), h])); }
    return this;
  }
  sphere(x, y, z, r, mat, { collide = false, seg = 16, shadow = true } = {}) {
    this.add(new THREE.SphereGeometry(r, seg, Math.max(8, seg / 2)).translate(x, y, z), mat, { uv: 'keep', uvMul: [Math.PI * 2 * r, Math.PI * r], collide, proxy: r >= 0.5, shadow });
    return this;
  }
  // Any three.js geometry, placed with a position / rotation.
  shape(geo, mat, { pos = [0, 0, 0], rot = [0, 0, 0], collide = false, uv = 'box', uvMul, proxy = true, shadow = true, tint = null } = {}) {
    _m.makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])).setPosition(pos[0], pos[1], pos[2]);
    this.add(geo.clone().applyMatrix4(_m), mat, { collide, uv, uvMul, proxy, shadow, tint });
    return this;
  }
  // A profile pulled along a path (see geom.js sweep): cornices, frames, rails.
  sweep(profile, path, mat, { up, closed = false, flip = false, caps, collide = false, proxy = false, shadow = true, uv = 'keep' } = {}) {
    const g = sweep(profile, path, { up, closed, flip, caps: caps ?? !closed });
    return this.add(g, mat, { uv, collide, proxy, shadow });
  }

  // A column: pedestal, turned base, fluted shaft, leafy capital, abacus (see ornament.js).
  // All columns of one size share their shapes and are drawn as instances. Solid for the player
  // (an eight-sided stand-in); the leaves and rings are not.
  column(x, z, y0, h, { r = 0.42, mat = 'marble', trim = 'gilt', pedestal = 0, abacus, style = 'leaf', tile = 'eosin', rot = 0 } = {}) {
    const key = `col|${r}|${h}|${mat}|${trim}|${pedestal}|${abacus}|${style}|${tile}`;
    const parts = this.cached(key, () => columnParts({ r, h, pedestal, abacus: abacus ?? r * 1.35, style }));
    const M = new THREE.Matrix4().makeRotationY(rot).setPosition(x, y0, z);
    const matOf = { body: mat, trim, tile, stone: 'stone' };
    for (const [k, g] of Object.entries(parts.geos)) if (g) this.inst(g, matOf[k] || mat, M, { shadow: k !== 'trim' });
    // collision: an eight-sided prism the width of the shaft, a box round pedestal and abacus
    const low = new THREE.CylinderGeometry(r * 1.02, r * 1.05, h, 8).translate(x, y0 + h / 2, z);
    this.col.push(new Float32Array(low.toNonIndexed().attributes.position.array));
    if (pedestal > 0) { const pw = parts.pedHalf; this.solid(x - pw, y0, z - pw, x + pw, y0 + pedestal, z + pw); }
    // probes: the plain stand-in is enough for bounced light
    const lp = new THREE.CylinderGeometry(r, r * 1.1, h, 8, 1).translate(x, y0 + h / 2, z).toNonIndexed();
    this._push(this.pbuckets, mat, lp.attributes.position.array, lp.attributes.normal.array, this._uv(lp.attributes.position.array, mat, null, [1, 1]));
    return this;
  }

  // ---- walls with door and window openings --------------------------------------------
  // A wall along X (at a fixed z) or along Z (at a fixed x). openings: [{ c, w, sill, h, arch, fill }]
  //   c = center along the wall, w = width, sill = height of the bottom edge above the wall base,
  //   h = height of the straight part, arch = true adds an arched top (rise: its height),
  //   fill = 'window' | 'stained' | 'open' (default 'open')
  wallX({ z, x0, x1, y0, y1, t = 0.5, mat, openings = [], glassOpts, trim = null }) { return this._wall('x', z, x0, x1, y0, y1, t, mat, openings, glassOpts, trim); }
  wallZ({ x, z0, z1, y0, y1, t = 0.5, mat, openings = [], glassOpts, trim = null }) { return this._wall('z', x, z0, z1, y0, y1, t, mat, openings, glassOpts, trim); }

  _wall(axis, at, s0, s1, y0, y1, t, mat, openings, glassOpts = {}, trim = null) {
    const ops = openings.slice().sort((a, b) => a.c - b.c);
    const rise = (o) => (o.rise === undefined ? o.w / 2 : o.rise);
    const shape = new THREE.Shape();
    shape.moveTo(s0, y0);
    for (const o of ops) if (!o.sill) {           // doors: notch the bottom edge
      shape.lineTo(o.c - o.w / 2, y0); shape.lineTo(o.c - o.w / 2, y0 + o.h);
      if (o.arch) shape.absellipse(o.c, y0 + o.h, o.w / 2, rise(o), Math.PI, 0, true); else shape.lineTo(o.c + o.w / 2, y0 + o.h);
      shape.lineTo(o.c + o.w / 2, y0);
    }
    shape.lineTo(s1, y0); shape.lineTo(s1, y1); shape.lineTo(s0, y1); shape.closePath();
    for (const o of ops) if (o.sill) {            // windows: holes
      const p = new THREE.Path(), b = y0 + o.sill;
      p.moveTo(o.c - o.w / 2, b); p.lineTo(o.c + o.w / 2, b); p.lineTo(o.c + o.w / 2, b + o.h);
      if (o.arch) p.absellipse(o.c, b + o.h, o.w / 2, rise(o), 0, Math.PI, false); else p.lineTo(o.c - o.w / 2, b + o.h);
      p.closePath(); shape.holes.push(p);
    }
    const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 14 });
    // Map the flat drawing (s, y, depth) into the world.
    const M = axis === 'x'
      ? new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)).setPosition(0, 0, at - t / 2)
      : new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(at + t / 2, 0, 0);
    g.applyMatrix4(M);
    this.add(g, mat);
    for (const o of ops) if (o.fill && o.fill !== 'open') this._glaze(axis, at, y0, o, glassOpts);
    // an opening may bring its own trim settings (a door frame here, an archivolt there)
    for (const o of ops) {
      const tr = o.trim === false ? null : o.trim && typeof o.trim === 'object' ? Object.assign({}, trim || {}, o.trim) : trim;
      if (tr) this._trim(axis, at, t, y0, o, tr);
    }
    return this;
  }

  // Mouldings round an opening on the chosen faces: an architrave up the jambs and round the
  // arch (on an arcade, only round the arch), a keystone at the crown, and under a window a
  // projecting sill. Decoration only: none of it is solid, so nothing changes where you can walk.
  _trim(axis, at, t, y0, o, { faces = [1], mat = 'stone', profile = PROFILES.architrave, sill = true, key = true, jambs = true } = {}) {
    const b = y0 + (o.sill || 0), rise = o.rise === undefined ? o.w / 2 : o.rise, hw = o.w / 2;
    const arcade = !o.sill && o.h < 0.1;           // an arch on columns: no jambs to frame
    const pts2 = [];
    if (!arcade && jambs) pts2.push([o.c - hw, b]);
    if (o.arch) pts2.push(...archPoints(o.c, b + o.h, hw, rise, Math.max(10, Math.round(o.w * 3.2))));
    else pts2.push([o.c - hw, b + o.h], [o.c + hw, b + o.h]);
    if (!arcade && jambs) pts2.push([o.c + hw, b]);
    const width = Math.max(...profile.map((p) => p[0]));
    for (const f of faces) {
      const d = (f * t) / 2;
      const P = (s, y, dd = 0) => (axis === 'x' ? new THREE.Vector3(s, y, at + d + f * dd) : new THREE.Vector3(at + d + f * dd, y, s));
      const up = axis === 'x' ? new THREE.Vector3(0, 0, f) : new THREE.Vector3(f, 0, 0);
      const flip = axis === 'x' ? f < 0 : f > 0;     // so the moulding lies outside the opening (see geom.js)
      // pull the path a hair into the opening so the moulding covers the wall's edge
      const path = pts2.map(([s, y]) => P(s, y));
      this.sweep(profile, path, mat, { up, flip, shadow: true });
      if (key && o.arch) {
        // a keystone: a tapered block standing proud at the crown
        const kh = width + 0.16, kw0 = 0.2 + o.w * 0.02, kw1 = kw0 * 1.45, cy = b + o.h + rise;
        const s = new THREE.Shape(); s.moveTo(-kw0 / 2, -0.04); s.lineTo(kw0 / 2, -0.04); s.lineTo(kw1 / 2, kh); s.lineTo(-kw1 / 2, kh); s.closePath();
        const kg = new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 });
        const m = axis === 'x'     // (bases kept right-handed, so the block is not turned inside out)
          ? new THREE.Matrix4().makeBasis(new THREE.Vector3(f, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, f)).setPosition(o.c, cy, at + d)
          : new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -f), new THREE.Vector3(0, 1, 0), new THREE.Vector3(f, 0, 0)).setPosition(at + d, cy, o.c);
        this.add(kg.applyMatrix4(m), mat, { collide: false, proxy: false });
      }
      if (sill && o.sill) {
        // projecting sill: its top is level with the bottom of the opening (things can lie on it)
        const sw = hw + width + 0.08, a = P(o.c - sw, b - 0.13, 0), c = P(o.c + sw, b, 0.16);
        this.box(Math.min(a.x, c.x), a.y, Math.min(a.z, c.z), Math.max(a.x, c.x), c.y, Math.max(a.z, c.z), mat, { collide: false, bevel: 0.02 });
        const a2 = P(o.c - sw + 0.04, b - 0.24, 0), c2 = P(o.c + sw - 0.04, b - 0.13, 0.08);
        this.box(Math.min(a2.x, c2.x), a2.y, Math.min(a2.z, c2.z), Math.max(a2.x, c2.x), c2.y, Math.max(a2.z, c2.z), mat, { collide: false, bevel: 0.015 });
      }
    }
  }

  // Fills an opening with glass and an iron frame.
  _glaze(axis, at, y0, o, { frame = 'iron', nx = 2, ny = 3, bar = 0.05 } = {}) {
    const b = y0 + (o.sill || 0), r = o.w / 2, rise = o.rise === undefined ? r : o.rise, top = b + o.h + (o.arch ? rise : 0);
    const P = (s, y, d = 0) => (axis === 'x' ? [s, y, at + d] : [at + d, y, s]);
    const rotY = axis === 'x' ? 0 : -Math.PI / 2;
    const bx = (sa, ya, sb, yb, mat, depth = bar) => {
      const a = P(sa, ya, -depth / 2), c = P(sb, yb, depth / 2);
      this.box(a[0], a[1], a[2], c[0], c[1], c[2], mat, { collide: false, bevel: 0, shadow: depth > 0.03 });
    };
    if (o.fill === 'stained') {
      // The pane is the exact shape of the opening, its texture coordinates spanning the window's
      // box. It faces into the room (`inside`), so the design reads the right way round from in
      // here, and the vector U (the window's "right" as seen from inside) is shared with the
      // light: the colored sunlight on the floor is the same picture, not a mirror image.
      const inside = o.inside || 1;
      const sm = this.mats.stained.clone(); sm.uniforms = Object.assign({}, this.mats.stained.uniforms, { uStyle: { value: o.style || 1 } });
      const s = new THREE.Shape(); s.moveTo(-r, -(top - b) / 2); s.lineTo(r, -(top - b) / 2); s.lineTo(r, -(top - b) / 2 + o.h);
      if (o.arch) s.absellipse(0, -(top - b) / 2 + o.h, r, rise, 0, Math.PI, false); else s.lineTo(-r, -(top - b) / 2 + o.h);
      s.closePath();
      const geo = new THREE.ShapeGeometry(s, 32);
      const uv = geo.attributes.uv, pa = geo.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pa.getX(i) / (2 * r) + 0.5, pa.getY(i) / (top - b) + 0.5);
      const mesh = new THREE.Mesh(geo, sm);
      const c = P(o.c, (b + top) / 2); mesh.position.set(c[0], c[1], c[2]);
      // the shape faces +z; turn it so it faces into the room
      mesh.rotation.y = axis === 'x' ? (inside > 0 ? 0 : Math.PI) : (inside > 0 ? Math.PI / 2 : -Math.PI / 2);
      mesh.updateMatrixWorld(true);
      mesh.onBeforeRender = (renderer, scene) => {
        // the sun shines on the outside of the glass: the window glows with what it lets through
        const sun = this._sunRef || (this._sunRef = scene.getObjectByName('sun'));
        if (sun) sm.uniforms.uSun.value.copy(sun.color).multiplyScalar(sun.intensity);
      };
      sm.uniforms.uSun = { value: new THREE.Color(0, 0, 0) };
      sm.uniforms.uOut = { value: new THREE.Vector3(0, 0, -1).applyQuaternion(mesh.quaternion) };   // toward the outside
      this.extras.push(mesh);
      const U = new THREE.Vector3(r, 0, 0).applyQuaternion(mesh.quaternion);
      this.stains.push({ P: new THREE.Vector3(c[0], c[1], c[2]), U, V: new THREE.Vector3(0, (top - b) / 2, 0), style: o.style || 1 });
      // big windows hang on thin iron saddle bars; the lead lines are in the picture itself
      for (let j = 1; j <= 3; j++) { const y = b + (o.h * j) / 3.2; bx(o.c - r, y - 0.012, o.c + r, y + 0.012, frame, 0.03); }
    } else {
      const pane = new THREE.PlaneGeometry(o.w, o.h).translate(o.c, b + o.h / 2, 0);
      this.shape(pane, 'glass', { pos: axis === 'x' ? [0, 0, at] : [at, 0, 0], rot: [0, axis === 'x' ? 0 : -Math.PI / 2, 0], uv: 'keep' });
      if (o.arch) {
        const top2 = new THREE.Shape(); top2.moveTo(o.c + r, b + o.h); top2.absellipse(o.c, b + o.h, r, rise, 0, Math.PI, false); top2.closePath();
        const tg = new THREE.ShapeGeometry(top2, 16), tu = tg.attributes.uv, tp = tg.attributes.position;
        for (let i = 0; i < tu.count; i++) tu.setXY(i, tp.getX(i) - o.c, tp.getY(i) - b);
        this.shape(tg, 'glass', { pos: axis === 'x' ? [0, 0, at] : [at, 0, 0], rot: [0, axis === 'x' ? 0 : -Math.PI / 2, 0], uv: 'keep' });
      }
      // frame and bars
      bx(o.c - r, b, o.c - r + bar, b + o.h, frame); bx(o.c + r - bar, b, o.c + r, b + o.h, frame);
      bx(o.c - r, b, o.c + r, b + bar, frame); bx(o.c - r, b + o.h - bar / 2, o.c + r, b + o.h + bar / 2, frame);
      for (let i = 1; i <= nx; i++) { const s = o.c - r + (o.w * i) / (nx + 1); bx(s - bar / 2, b, s + bar / 2, o.arch ? b + o.h + rise * Math.sqrt(Math.max(0, 1 - ((s - o.c) / r) ** 2)) : b + o.h, frame, bar * 0.8); }
      for (let j = 1; j <= ny; j++) { const y = b + (o.h * j) / (ny + 1); bx(o.c - r, y - bar / 2, o.c + r, y + bar / 2, frame, bar * 0.8); }
      if (o.arch) {
        // the curved frame: a thin bar swept round the arch
        const prof = [[0, -bar * 0.5], [bar, -bar * 0.5], [bar, bar * 0.5], [0, bar * 0.5]];
        const path = archPoints(o.c, b + o.h, r - bar, rise - bar, 18).map(([s, y]) => new THREE.Vector3(...P(s, y)));
        this.sweep(prof, path, frame, { up: axis === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), flip: axis !== 'x', closed: false, caps: false });
      }
    }
    // the pane is solid
    const a = P(o.c - r, b, -0.04), c2 = P(o.c + r, top, 0.04);
    this.solid(a[0], a[1], a[2], c2[0], c2[1], c2[2]);
  }

  // Floor slab with an optional rectangular hole (for a pool or a stairwell).
  floor(x0, z0, x1, z1, y, mat, { t = 0.4, hole = null, bevel = 0, tint = null } = {}) {
    if (!hole) return this.box(x0, y - t, z0, x1, y, z1, mat, { bevel, tint });
    const [hx0, hz0, hx1, hz1] = hole;
    if (hz0 > z0) this.box(x0, y - t, z0, x1, y, hz0, mat, { bevel, tint });
    if (hz1 < z1) this.box(x0, y - t, hz1, x1, y, z1, mat, { bevel, tint });
    if (hx0 > x0) this.box(x0, y - t, hz0, hx0, y, hz1, mat, { bevel, tint });
    if (hx1 < x1) this.box(hx1, y - t, hz0, x1, y, hz1, mat, { bevel, tint });
    return this;
  }

  // A flat horizontal patch of floor (any outline, with holes), facing up at height y. For inlaid
  // floors: lay the patches side by side, each with its own tint; they never overlap, so there is
  // no flicker where they meet. outline / holes: lists of [x, z].
  // wet may also be a function (x, z) => 0..1, read at every corner: a patch that dries out
  // with the distance from a pool.
  patch(outline, y, mat, { holes = [], tint = null, uv = 'box', wet = null, proxy = true } = {}) {
    const s = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
    let g = new THREE.ShapeGeometry(s, 24).rotateX(-Math.PI / 2).translate(0, y, 0);
    if (typeof wet === 'function') {
      g = g.toNonIndexed();
      const p = g.attributes.position, w = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) w[i] = wet(p.getX(i), p.getZ(i));
      wet = w;
    }
    return this.add(g, mat, { collide: false, proxy, tint, uv, wet });
  }
  // A rectangle of floor at height y: [x0, z0, x1, z1]. (The simplest patch.)
  rect(x0, z0, x1, z1, y, mat, opts = {}) { return this.patch([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y, mat, opts); }

  // A floor slab (a gallery, a bridge): a stone box you see from below and from the side, t
  // thick, its top at y, solid for walking. Its visible top stops 4 mm short of y, so the floor
  // laid on it (patches at y) never flickers against it. hole: [x0, z0, x1, z1] left open (a
  // stairwell).
  slab(x0, z0, x1, z1, y, t, { hole = null, mat = 'stone' } = {}) {
    const parts = hole ? [[x0, z0, x1, hole[1]], [x0, hole[3], x1, z1], [x0, hole[1], hole[0], hole[3]], [hole[2], hole[1], x1, hole[3]]] : [[x0, z0, x1, z1]];
    for (const [a, c, d, e] of parts) if (d - a > 0.01 && e - c > 0.01) {
      this.box(a, y - t, c, d, y - 0.004, e, mat, { collide: false, bevel: 0 });
      this.solid(a, y - t, c, d, y, e);
    }
    return this;
  }

  // A band of floor running round a rectangle (x0, z0)-(x1, z1), `w` wide, outside it: four
  // pieces with mitred corners, like a border of stone or mosaic laid round a pool.
  //   wet: [inside, outside], how soaked each edge is (the middle is in between)
  //   along: the texture runs along the band (u = metres along / alongScale, v = 0 inside .. 1
  //   outside), for patterned bands such as a running wave; otherwise it is laid in world space.
  //   y may also be a function (x, z) => height: a band laid on a sloping floor (the pool's).
  ring(x0, z0, x1, z1, w, y, mat, { tint = null, wet = null, along = false, alongScale = 1, proxy = true } = {}) {
    const Y = typeof y === 'function' ? y : () => y;
    const I = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], O = [[x0 - w, z0 - w], [x1 + w, z0 - w], [x1 + w, z1 + w], [x0 - w, z1 + w]];
    let run = 0;
    for (let k = 0; k < 4; k++) {
      const a = I[k], b = I[(k + 1) % 4], c = O[(k + 1) % 4], d = O[k];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // corners: inner a, inner b, outer c, outer d. u along the inner edge, the outer corners
      // stick out by w on each side (the mitre)
      const P = [a, b, c, d], U = [[run, 0], [run + len, 0], [run + len + w, 1], [run - w, 1]].map(([u, v]) => [u / alongScale, v]);
      const Wt = wet ? [wet[0], wet[0], wet[1], wet[1]] : null;
      const pos = [], nor = [], uv = [], wv = [];
      for (const [i, j, l] of [[0, 1, 2], [0, 2, 3]]) {
        // wound so the face looks up
        const tri = (P[j][0] - P[i][0]) * (P[l][1] - P[i][1]) - (P[j][1] - P[i][1]) * (P[l][0] - P[i][0]) < 0 ? [i, j, l] : [i, l, j];
        const v = tri.map((t) => new THREE.Vector3(P[t][0], Y(P[t][0], P[t][1]), P[t][1]));
        const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).normalize();
        tri.forEach((t, q) => { pos.push(v[q].x, v[q].y, v[q].z); nor.push(n.x, n.y, n.z); uv.push(U[t][0], U[t][1]); if (Wt) wv.push(Wt[t]); });
      }
      this.addArrays(new Float32Array(pos), new Float32Array(nor), mat, along ? new Float32Array(uv) : null, [1, 1], proxy, true, tint, Wt ? new Float32Array(wv) : null);
      run += len;
    }
    return this;
  }

  // Stairs climbing in direction dir from (x, y, z), which is the middle of the bottom edge.
  // You see steps; you walk on an invisible ramp (so the camera does not bump on every step).
  // curtail: +1 / -1 = the bottom step curls out round the foot of the rail on that side (+1 is
  // the right-hand side going up), a rounded step the newel post stands on. Returns where the
  // newel goes: [x, y, z] (its foot), or null without a curtail.
  // solid: the flight as ONE piece with the stair's own outline (each riser and tread a face that
  // nothing covers). The stacked blocks otherwise used hide most of every riser inside the step in
  // front of it, and the baked light, a few pixels per metre, mixes that hidden dark into the
  // visible strip: the risers come out nearly black. Zones baked before this keep the blocks.
  // landing (solid only): the top tread goes on that many metres further, as the landing.
  stairs({ x, y, z, dir, steps, rise = 0.17, run = 0.29, w = 2, mat, nosing = true, curtail = 0, solid = false, landing = 0 }) {
    const [fx, fz] = DIRS[dir], rx = -fz, rz = fx;
    const P = (s, off) => [x + fx * s + rx * off, z + fz * s + rz * off];
    let newelAt = null;
    if (solid) {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      const end = steps * run + 0.02 + landing;
      for (let i = 0; i < steps; i++) { sh.lineTo(i * run, (i + 1) * rise); sh.lineTo(i === steps - 1 ? end : (i + 1) * run, (i + 1) * rise); }
      sh.lineTo(end, 0);
      const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
      // shape (along, up), extruded across: along -> the stair's direction, up -> y, across -> its right
      g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(fx, 0, fz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(rx, 0, rz)).setPosition(x - rx * w / 2, y, z - rz * w / 2));
      this.add(g, mat, { collide: false });
    }
    if (curtail) {
      const c = P(0.17, curtail * (w / 2 - 0.02)), rc = 0.3;
      this.cyl(c[0], y, c[1], rc, rise, mat, { seg: 24 });
      this.cyl(c[0], y + rise - 0.035, c[1], rc + 0.025, 0.039, mat, { seg: 24, collide: false, shadow: false });   // its rounded nose
      newelAt = [c[0], y + rise, c[1]];
    }
    for (let i = 0; i < steps; i++) {
      const a = P(i * run, -w / 2), c = P((i + 1) * run + 0.02, w / 2);
      if (!solid) this.box(a[0], y, a[1], c[0], y + (i + 1) * rise, c[1], mat, { collide: false, bevel: 0.01 });
      if (nosing) {   // a rounded nose on each tread: the line of light that makes a stair read
        const n0 = P(i * run - 0.025, -w / 2), n1 = P(i * run + 0.03, w / 2);
        this.box(n0[0], y + (i + 1) * rise - 0.035, n0[1], n1[0], y + (i + 1) * rise + 0.004, n1[1], mat, { collide: false, bevel: 0.012, shadow: false });
      }
    }
    const L = steps * run, H = steps * rise;
    const a0 = P(0, -w / 2), a1 = P(0, w / 2), b0 = P(L, -w / 2), b1 = P(L, w / 2);
    const v = (p, yy) => [p[0], yy, p[1]];
    const T = [];
    const tri = (p, q, r) => T.push(...p, ...q, ...r);
    tri(v(a0, y), v(a1, y), v(b1, y + H)); tri(v(a0, y), v(b1, y + H), v(b0, y + H));       // ramp
    tri(v(b0, y + H), v(b1, y + H), v(b1, y)); tri(v(b0, y + H), v(b1, y), v(b0, y));       // back
    tri(v(a0, y), v(b0, y + H), v(b0, y)); tri(v(a1, y), v(b1, y), v(b1, y + H));           // sides
    this.col.push(new Float32Array(T));
    return newelAt;
  }

  // A railing along a list of [x, z] points at height y. Brass in the art nouveau manner: a
  // rounded handrail, turned posts with a ball on top, and between them panels of bars bent into
  // whiplash curves and lily buds (one panel shape, drawn as instances; see ornament.js railPanel).
  // solid: an invisible wall the height of the rail, so you cannot fall through the curls.
  // The points may also be [x, y, z] (a stair rail that climbs).
  // newel: true starts the rail at a big turned post (the foot of a grand stair), which the
  // handrail runs into.
  // The curled panels and the thin posts cast no shadow (hundreds of thin bars, drawn a second
  // time for the sun's shadow, would cost more than the faint lace of shadow is worth); the
  // handrail does.
  rail(points, y, { h = 1.0, mat = 'brass', closed = false, solid = true, ornate = true, newel = false } = {}) {
    const n = points.length;
    const p3 = points.map((p) => (p.length === 3 ? [p[0], p[1], p[2]] : [p[0], y, p[1]]));
    const panel = ornate ? this.cached(`railPanel|${h}`, () => railPanel(h)) : null;
    const hand = PROFILES.handrail;
    if (newel) {
      const [nx, ny, nz] = p3[0];
      this.inst(this.cached('newel|' + h, () => railPanel.newel(h)), mat, new THREE.Matrix4().makeTranslation(nx, ny, nz), { shadow: true });
      this.solid(nx - 0.08, ny, nz - 0.08, nx + 0.08, ny + h + 0.2, nz + 0.08);
    }
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [ax, ay, az] = p3[i], [bx, by, bz] = p3[(i + 1) % n];
      const len = Math.hypot(bx - ax, bz - az), rot = Math.atan2(-(bz - az), bx - ax);
      if (len < 0.05) continue;
      const slope = (by - ay) / len;
      // handrail and bottom bar
      const hp = [new THREE.Vector3(ax, ay + h, az), new THREE.Vector3(bx, by + h, bz)];
      this.sweep(hand, hp, mat, { up: new THREE.Vector3(0, 1, 0), caps: true });
      const bp = [new THREE.Vector3(ax, ay + 0.09, az), new THREE.Vector3(bx, by + 0.09, bz)];
      this.sweep([[-0.008, -0.012], [0.008, -0.012], [0.008, 0.012], [-0.008, 0.012]], bp, mat, { up: new THREE.Vector3(0, 1, 0), caps: true, shadow: true });
      // posts, panels between them
      const posts = Math.max(1, Math.round(len / 1.6));
      for (let p = 0; p <= posts; p++) {
        const t = p / posts, px = ax + (bx - ax) * t, py = ay + (by - ay) * t, pz = az + (bz - az) * t;
        if ((p > 0 || i === 0) && !(newel && i === 0 && p === 0)) this.inst(this.cached('railPost|' + h, () => railPanel.post(h)), mat, new THREE.Matrix4().makeRotationY(rot).setPosition(px, py, pz), { shadow: false });
      }
      if (panel) {
        const per = Math.max(1, Math.round(len / 0.78)), stretch = len / per / 0.78;
        // On a stair the panel leans with the slope: its bars stay upright while its top and
        // bottom follow the handrail (a shear). The shear is built into the shape itself, one
        // cached shape per slope: the placement of each copy may only turn and stretch it, because
        // the graphics card works out a copy's lighting from its placement and would light sheared
        // bars as if they faced the wrong way.
        const s = Math.round(slope * stretch * 1000) / 1000;
        const geo = s ? this.cached(`railPanel|${h}|${s}`, () => {
          const g = panel.clone(); g.userData = {};    // (a new shape: it must not share the panel's instance key)
          return g.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, s, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
        }) : panel;
        for (let k = 0; k < per; k++) {
          const t = (k + 0.5) / per, px = ax + (bx - ax) * t, py = ay + (by - ay) * t, pz = az + (bz - az) * t;
          const m = new THREE.Matrix4().makeRotationY(rot).multiply(new THREE.Matrix4().makeScale(stretch, 1, 1)).setPosition(px, py, pz);
          this.inst(geo, mat, m, { shadow: false });
        }
      } else {
        const bars = Math.round(len / 0.16);
        for (let p = 1; p < bars; p++) { const t = p / bars; this.obox(ax + (bx - ax) * t, ay + (by - ay) * t + 0.1 + (h * 0.42) / 2, az + (bz - az) * t, 0.014, h * 0.42, 0.014, rot, mat, { collide: false, bevel: 0 }); }
      }
      if (solid) {
        const cx = (ax + bx) / 2, cz = (az + bz) / 2;
        const k = boxArrays(-len / 2, 0, -0.04, len / 2, h + 0.03, 0.04, 0).pos; const c = Math.cos(rot), s = Math.sin(rot);
        for (let q = 0; q < k.length; q += 3) { const X = k[q], Z = k[q + 2]; k[q] = X * c + Z * s + cx; k[q + 2] = -X * s + Z * c + cz; k[q + 1] += ay + (X / len + 0.5) * (by - ay); }
        this.col.push(k);
      }
    }
    return this;
  }

  // Registers a lamp with the lighting system (src/engine/lamps.js switches it). `mesh` is the
  // glass that glows when on. Every lamp of the kit goes through here, so they all behave alike.
  // id: a name for this one lamp, so a prompt or a puzzle can say "lamp chandelierW".
  _lamp(mesh, pos, { color = 0xffc98a, power = 34, range = 16, group = 'main', id = null } = {}) {
    mesh.userData.detail = true;
    if (id) mesh.name = 'lamp:' + id;
    this.extras.push(mesh);
    this.lamps.push({ id, pos: pos.clone(), mesh, color: new THREE.Color(color), power, range, group, on: false, level: 0 });
    return this;
  }

  // A hanging globe lamp. Registered so the lighting system can switch it on later.
  // glow: instead of the globe, any shape (in world coordinates) that glows when the lamp is on:
  // the candle bulbs of a chandelier, the glass of a wall light. The light then sits at (x, y, z)
  // itself, and cord: false leaves out the cord and the cap (the fitting brings its own).
  // swing: { id, mass, ... } (or true): it hangs free and swings when knocked or in a draft, its
  // light going with it (see hang()). With glow, give swing its anchor and length too.
  lamp(x, y, z, { drop = 1.4, r = 0.24, color = 0xffc98a, power = 34, range = 16, group = 'main', id = null, glow = null, cord = true, swing = null } = {}) {
    // (captured, so a swinging lamp's cord and cap can be lifted out of the merged geometry)
    const parts = this.capture(() => {
      if (!cord) return;
      this.cyl(x, y - drop, z, 0.012, drop, 'brass', { seg: 5, collide: false, shadow: false });
      this.cyl(x, y - drop - 0.07, z, 0.11, 0.09, 'brass', { seg: 12, collide: false, rTop: 0.04 });
    });
    // (plain globes of one size share their shape, so the lamp system can draw them together)
    const mesh = new THREE.Mesh(glow || this.cached('lampGlobe:' + r, () => new THREE.SphereGeometry(r, 20, 14)), this.mats.lampOff);
    if (!glow) mesh.position.set(x, y - drop - 0.07 - r * 0.9, z);
    const at = glow ? new THREE.Vector3(x, y, z) : mesh.position;
    this._lamp(mesh, at, { color, power, range, group, id });
    if (swing) {
      const gy = at.y;
      this.hang(Object.assign({ anchor: [x, y, z], length: y - gy, kind: 'lamp', parts, mesh, lamps: [this.lamps[this.lamps.length - 1]], hit: [[x, gy, z, r + 0.02]] }, swing === true ? {} : swing));
    }
    return this;
  }

  // Cloth: a curtain, banner or drape that moves in the wind and when pushed (kit/moving.js).
  // Returns its mesh (one draw call); mesh.open(t) draws a curtain open or closed.
  cloth(opts) { return makeCloth(this, opts); }
  // Something hanging that swings (kit/moving.js, src/physics/hanging.js). Returns its record.
  hang(opts) { return makeHang(this, opts); }

  // A draft: air coming in through an opening (an old door that does not close tight, a broken
  // pane, a shutter's slats). at: the opening's middle; dir: where the air goes; strength: its speed
  // at the opening (m/s); radius: half the opening's width; reach: how far into the room it is
  // felt (m). The zone's wind (zone.wind, src/engine/wind.js) is made from these. id: so a puzzle
  // can shut it (zone.wind.set(id, 0)).
  // A climbable ladder (only where to climb; its look is built apart, e.g. poolLadder in props.js):
  // the rungs' plane passes through x, z; (nx, nz) points from it to where the climber hangs;
  // y0 its foot, y1 the floor at its head; w half its width.
  ladder({ id = null, x, z, y0, y1, nx, nz, w = 0.25 }) {
    this.ladders.push({ id: id ? `${this.name}.${id}` : null, x, z, y0, y1, nx, nz, w });
    return this;
  }

  draft({ id, at, dir, strength = 1, radius = 0.6, reach = 8, gust = 1 }) {
    this.drafts.push({ id: id ? `${this.name}.${id}` : null, at, dir, strength, radius, reach, gust });
    return this;
  }

  // A wall lamp: a brass back plate, a curved arm and a tulip-shaped glass shade, on the wall at
  // (x, y, z) facing the room along (nx, nz). Registered like the hanging lamps (same group,
  // same switch), only a little weaker: it lights the wall it hangs on and the floor below.
  sconce(x, y, z, nx, nz, { color = 0xffc58a, power = 16, range = 9, group = 'main', id = null } = {}) {
    const parts = this.cached('sconce', () => sconceParts());
    const rot = Math.atan2(nx, nz);
    const M = new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z);
    this.inst(parts.metal, 'brass', M, { shadow: false });   // (flat on a wall: its shadow would hardly show)
    const mesh = new THREE.Mesh(parts.shade, this.mats.lampOff);
    mesh.position.set(x, y, z); mesh.rotation.y = rot; mesh.updateMatrixWorld(true);
    const glow = parts.lightAt.clone().applyMatrix4(M);
    return this._lamp(mesh, glow, { color, power, range, group, id });
  }

  // A decal: a thin patch laid on a surface (dirt, moss, wear, a puddle, a stain). pos = its
  // center, nrm = the surface normal, w x h its size, cell = which picture of the decal sheet
  // [column, row] (see textures/ornate.js), rot = turn about the normal, up = what "up" is for
  // a patch on a wall (stains run down). Decals cast no shadow and are not solid.
  // mat / grid: the same card can carry another sheet (ivy: mat 'ivy', grid [0.5, 0.5]).
  decal(pos, nrm, w, h, cell, { rot = 0, up = null, lift = 0.004, mat = 'decal', grid = DECAL_CELL } = {}) {
    const N = new THREE.Vector3(...nrm).normalize();
    const U0 = up ? new THREE.Vector3(...up) : Math.abs(N.y) > 0.9 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    const X = new THREE.Vector3().crossVectors(U0, N).normalize(), Y = new THREE.Vector3().crossVectors(N, X).normalize();
    const c = Math.cos(rot), s = Math.sin(rot);
    const ax = X.clone().multiplyScalar(c).addScaledVector(Y, s), ay = Y.clone().multiplyScalar(c).addScaledVector(X, -s);
    const C = new THREE.Vector3(...pos).addScaledVector(N, lift);
    const corner = (u, v) => C.clone().addScaledVector(ax, (u - 0.5) * w).addScaledVector(ay, (v - 0.5) * h);
    const q = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    const [cu, cv] = cell, cs = grid, uvs = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => [(cu + 0.02 + u * 0.96) * cs[0], (cv + 0.02 + v * 0.96) * cs[1]]);
    const P = [], NN = [], UV = [];
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) for (const t of [i, j, k]) { P.push(q[t].x, q[t].y, q[t].z); NN.push(N.x, N.y, N.z); UV.push(uvs[t][0], uvs[t][1]); }
    if (!this.mats[mat]) throw new Error(`unknown material "${mat}"`);
    this._push(this.buckets, this._key(mat, false), new Float32Array(P), new Float32Array(NN), new Float32Array(UV));
    return this;
  }

  // Registers a body of water. The water system builds the surface and handles swimming.
  water(def) { this.waters.push(def); return this; }

  // ---- finish -----------------------------------------------------------------------------
  build() {
    // group = everything of this zone. Inside it: `full` is what the player sees, `proxy` is the
    // simplified copy that only the light probes see (swapped in while they bake).
    const group = new THREE.Group(); group.name = this.name;
    const full = new THREE.Group(), proxy = new THREE.Group(); full.name = 'full'; proxy.name = 'proxy'; proxy.visible = false;
    group.add(full, proxy);
    const cat = (chunks, size) => { let n = 0; for (const c of chunks) n += c.length; const out = new Float32Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return new THREE.BufferAttribute(out, size); };
    const colors = (b) => {
      // vertex tints: white where a piece has none, so untinted pieces keep the texture's color
      const parts = b.pos.map((p, i) => { const n = p.length / 3, c = new Float32Array(n * 3), t = b.col[i] || [1, 1, 1]; for (let k = 0; k < n; k++) { c[k * 3] = t[0]; c[k * 3 + 1] = t[1]; c[k * 3 + 2] = t[2]; } return c; });
      return cat(parts, 3);
    };
    const wets = (b) => {
      // per-corner wetness: dry (0) where a piece has none
      const parts = b.pos.map((p, i) => { const n = p.length / 3, w = b.wet[i]; if (w && w.length) return w; const c = new Float32Array(n); if (w) c.fill(w); return c; });
      return cat(parts, 1);
    };
    // Big repeated pieces (column shafts, capitals) are drawn merged with the rest, so each copy
    // gets its own baked light (an instance shares one shape, so it cannot have its own pixels).
    // A hanging thing's instanced pieces (a chandelier's arms, chain links, crystal drops) leave
    // their instanced meshes before those are made: they swing with it, in its own meshes.
    for (const h of this.hangs) h._inst = this._takeInstances(h.parts);
    for (const [key, e] of this.insts) {
      if (e.matrices.includes(null)) e.matrices = e.matrices.filter(Boolean);
      if (!e.matrices.length) this.insts.delete(key);
    }
    const merged = new Set();
    if (this.lightmap && this.lightmap.mergeArea > 0) {
      for (const [key, e] of this.insts) {
        if (this.mats[e.mat].userData.lightmap === false || surfaceArea(e.geo.attributes.position.array) < this.lightmap.mergeArea) continue;
        merged.add(key);
        for (const m of e.matrices) {
          const g = e.geo.clone(); g.applyMatrix4(m);   // (turns the normals with it)
          const region = key.split('#')[1];   // (a merged copy stays in its own part of the zone)
          this._push(this.buckets, (e.shadow ? e.mat : e.mat + '|ns') + (region ? '#' + region : ''), g.attributes.position.array, g.attributes.normal.array, g.attributes.uv.array);
        }
      }
    }
    const lm = this._lightmapUV();
    const meshOfKey = new Map();
    const fill = (buckets, parent) => {
      let t = 0;
      for (const [key, b] of buckets) {
        const [base, region] = key.split('#'), [mat, flag] = base.split('|');
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', cat(b.pos, 3)); geo.setAttribute('normal', cat(b.nor, 3)); geo.setAttribute('uv', cat(b.uv, 2));
        if (parent === full && lm && lm.uv.has(key)) geo.setAttribute('hsLm', new THREE.BufferAttribute(lm.uv.get(key), 3));
        if (parent === full) { const sm = smallTris(b.pos); if (sm) geo.userData.smallTris = sm; }
        if (this.mats[mat].vertexColors) geo.setAttribute('color', colors(b));
        if (this.mats[mat].userData.wet) geo.setAttribute('hsWet', wets(b));
        geo.computeBoundingSphere(); geo.computeBoundingBox();
        t += geo.attributes.position.count / 3;
        const mesh = new THREE.Mesh(geo, this.mats[mat]);
        // The name is always '<zone>:<material>' (the footstep sound reads the material from it,
        // see player/surface.js); whether the mesh casts a shadow is kept in userData instead.
        // Decals and ivy are thin cards lying ON a surface: the surface below decides the sound.
        mesh.name = `${this.name}:${mat}`;
        mesh.userData.noShadow = flag === 'ns';
        mesh.userData.region = region || null;
        mesh.userData.decal = DECAL_MATS.has(mat);
        mesh.castShadow = flag !== 'ns' && !NO_SHADOW.has(mat); mesh.receiveShadow = true;
        if (mat === 'glass') mesh.renderOrder = 5;
        if (mat === 'decal' || mat === 'wear') mesh.renderOrder = 1;
        if (parent === full) meshOfKey.set(key, mesh);
        parent.add(mesh);
      }
      return t;
    };
    let tris = fill(this.buckets, full);
    const proxyTris = fill(this.pbuckets, proxy);
    for (const [key, e] of this.insts) {
      if (merged.has(key)) continue;
      const im = new THREE.InstancedMesh(e.geo, this.mats[e.mat], e.matrices.length);
      im.userData.region = key.split('#')[1] || null;
      e.matrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      // (named like the merged meshes; isInstancedMesh tells them apart, see player/surface.js)
      im.castShadow = e.shadow; im.receiveShadow = true; im.name = `${this.name}:${e.mat}`;
      full.add(im);
      tris += (e.geo.attributes.position.count / 3) * e.matrices.length;
    }
    // Things that move: in a group of their own (the bake leaves them out: they are not still)
    const motion = new THREE.Group(); motion.name = 'motion'; group.add(motion);
    for (const h of this.hangs) motion.add(this._liftOut(h, meshOfKey));
    for (const c of this.cloths) { motion.add(c); if (c.rod) motion.add(c.rod); }
    for (const e of this.extras) {
      if (e.userData.detail) e.layers.set(3);
      group.add(e);
      // (the meshes inside a separate object belong to its part of the zone)
      if (e.userData.region) e.traverse((o) => { if (o.isMesh && o.userData.region === undefined) o.userData.region = e.userData.region; });
    }
    let n = 0; for (const c of this.col) n += c.length;
    const cp = new Float32Array(n); let o = 0; for (const c of this.col) { cp.set(c, o); o += c.length; }
    const colGeo = new THREE.BufferGeometry(); colGeo.setAttribute('position', new THREE.BufferAttribute(cp, 3));
    const bvh = new MeshBVH(colGeo);
    colGeo.boundsTree = bvh;
    const bounds = new THREE.Box3().setFromBufferAttribute(colGeo.attributes.position);
    return {
      name: this.name, group, full, proxy, colGeo, bvh, bounds, tris, proxyTris,
      lamps: this.lamps, waters: this.waters, stains: this.stains, interact: this.interact,
      bodies: this.bodies, spawns: this.spawns, marks: this.marks, updaters: this.updaters, neighbors: [], gi: this.gi, env: this.env,
      cells: this.cells, portals: this.portals, outside: this.outside || null, minRect: this.minRect || null,
      lightmap: lm ? lm.info : null, bake: this.bake || {},
      wear: this.wear, models: this.models || [],   // CC0 model sets placed with kit/models.js (loose ones go to the physics)
      wind: new Wind({ drafts: this.drafts }), cloths: this.cloths, hangs: this.hangs, ladders: this.ladders,
    };
  }

  // A hanging thing's group: its own meshes, and copies of the pieces it had in the merged meshes
  // (capture()), whose triangles there are folded to one point: they no longer show, while the
  // merged mesh keeps its size, its baked light and the bake's fingerprint (computed before this).
  // The instanced pieces captured for a hanging thing, taken out of their instanced meshes (their
  // matrix is set to null; build() drops those) and placed as copies, gathered per material.
  _takeInstances(parts) {
    const byMat = new Map();
    for (const c of parts) {
      if (!c.inst) continue;
      const e = this.insts.get(c.inst), m = e && e.matrices[c.i];
      if (!m) continue;
      const g = e.geo.clone().applyMatrix4(m);    // (turns the normals with it)
      if (!byMat.has(e.mat)) byMat.set(e.mat, []);
      byMat.get(e.mat).push(g);
      e.matrices[c.i] = null;
    }
    return byMat;
  }

  _liftOut(h, meshOfKey) {
    const hg = new THREE.Group(); hg.name = `hang:${h.id}`;
    // (one mesh per material: pieces that cast a shadow and pieces that do not go together, as
    // a swinging thing casts none: its still shadow is in the baked light)
    const byMat = new Map();
    for (const c of h.parts) {
      if (c.inst) continue;     // (instanced pieces: see _takeInstances)
      const mat = c.key.split('#')[0].split('|')[0];
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat).push(c);
    }
    for (const [, list] of byMat) {
      const pieces = [];
      for (const c of list) {
        const merged = meshOfKey.get(c.key), bk = this.buckets.get(c.key);
        if (!merged || !bk) continue;
        let s0 = 0; for (let i = 0; i < c.i; i++) s0 += bk.pos[i].length / 3;
        pieces.push({ src: merged.geometry, s0, n: bk.pos[c.i].length / 3, mat: merged.material, name: merged.name });
      }
      if (!pieces.length) continue;
      const count = pieces.reduce((s, p) => s + p.n, 0), geo = new THREE.BufferGeometry();
      for (const name of Object.keys(pieces[0].src.attributes)) {
        if (name === 'hsLm') continue;     // (no baked light for a thing that moves)
        const k = pieces[0].src.attributes[name].itemSize, out = new Float32Array(count * k);
        let o = 0; for (const p of pieces) { out.set(p.src.attributes[name].array.subarray(p.s0 * k, (p.s0 + p.n) * k), o); o += p.n * k; }
        geo.setAttribute(name, new THREE.BufferAttribute(out, k));
      }
      for (const p of pieces) {
        const P = p.src.attributes.position.array;
        for (let i = 1; i < p.n; i++) { P[(p.s0 + i) * 3] = P[p.s0 * 3]; P[(p.s0 + i) * 3 + 1] = P[p.s0 * 3 + 1]; P[(p.s0 + i) * 3 + 2] = P[p.s0 * 3 + 2]; }
      }
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, pieces[0].mat);
      m.name = pieces[0].name.replace('|ns', ''); m.castShadow = false; m.receiveShadow = true;
      hg.add(m);
    }
    for (const [mat, geos] of h._inst || []) {
      const geo = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const k = geos[0].attributes[name].itemSize, out = new Float32Array(geos.reduce((n, g) => n + g.attributes[name].array.length, 0));
        let o = 0; for (const g of geos) { out.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
        geo.setAttribute(name, new THREE.BufferAttribute(out, k));
      }
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, this.mats[mat]);
      m.name = `${this.name}:${mat}`; m.castShadow = false; m.receiveShadow = true;
      hg.add(m);
    }
    for (const m of h.meshes) { hg.add(m); m.userData.swings = true; }   // (swings: the lamp system follows it, see lamps.js _batch)
    h.object = hg;
    return hg;
  }

  // Lightmap places for every merged mesh whose material takes baked light, packed together for
  // the whole zone. Also a fingerprint of everything the baked light depends on in this file
  // (shapes, places, lamps): the bake writes it next to the pictures, and the game only uses
  // pictures whose fingerprint matches (see src/engine/lightmaps.js).
  _lightmapUV() {
    const L = this.lightmap;
    if (!L || !(L.density > 0)) return null;
    const keys = [], pieces = [];
    for (const [key, b] of this.buckets) {
      const m = this.mats[key.split('#')[0].split('|')[0]];   // key: material, '|ns', '#region'
      if (m.userData.lightmap === false) continue;
      keys.push(key);
      const scale = L.density * (m.userData.lmScale ?? 1);
      for (const p of b.pos) pieces.push({ pos: p, scale });
    }
    if (!pieces.length) return null;
    const r = lightmapUV(pieces, L);
    const uv = new Map();
    let k = 0, h = 0x811c9dc5;
    for (const key of keys) {
      const parts = this.buckets.get(key).pos.map(() => r.uv[k++]);
      let n = 0; for (const p of parts) n += p.length;
      const out = new Float32Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
      uv.set(key, out);
      h = fingerprintText(h, key);
      for (const p of this.buckets.get(key).pos) h = fingerprint(h, p, 1e-4);
      h = fingerprint(h, out, 1 / (L.size * 16));
    }
    for (const l of this.lamps) {
      h = fingerprintText(h, `${l.group}|${l.color.getHexString()}|${l.power}`);
      h = fingerprint(h, [l.pos.x, l.pos.y, l.pos.z], 1e-3);
      for (const m of l.meshes || []) h = fingerprint(h, [m.position.x, m.position.y, m.position.z], 1e-3);
    }
    return { uv, info: { pages: r.pages, size: L.size, density: L.density, pad: L.pad, charts: r.charts, used: r.used, hash: h.toString(16).padStart(8, '0') } };
  }
}

// Total area of a list of triangles (9 numbers each), in square metres.
export function surfaceArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i += 9) {
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
    a += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return a;
}

// The decal sheet is a grid of pictures: 4 across, 2 down (see textures/ornate.js `decal`).
export const DECAL_CELL = [0.25, 0.5];
