// raytrace/scene.js: turns what the game draws into something a path tracer can trace.
//
// The path tracer (three-gpu-pathtracer, see raytrace.js) only understands plain meshes with
// physically based materials, a few kinds of lights and one picture of the sky. The game draws
// with more than that: instanced meshes, shaders of our own (water, stained glass, sky), shader
// additions on every standard material (caustics, colored sunlight, bounce-light probes), and a
// fixed pool of lamp lights that is handed around. This file builds a stand-in for each of them,
// kept OUTSIDE the game's scene so nothing the player sees is touched:
//
//   meshes     every visible mesh of layer 0 (the world) and 3 (details) gets a "proxy" that
//              shares its geometry; instanced meshes get one proxy per instance
//   materials  each game material is copied into a MeshPhysicalMaterial, generically (color,
//              roughness, metalness, the maps, emissive). Our shader additions are left out: in a
//              traced picture the real thing (colored light through the window, real bounce
//              light) appears by itself, and fake caustics would only be wrong
//   water      each pool becomes a closed block of water (see waterBlock) that light really
//              refracts into, with the murk as color absorbed per metre
//   lights     the sun, the lamps that are on, the flashlight (see RTScene.lights)
//
// A material can say how it wants to be traced, for things this file cannot guess:
//   material.userData.rt = false             leave it out of the traced picture
//   material.userData.rt = { ...fields }     fields set on the traced copy, e.g. { transmission: 1 }
//
// No WebGL in here (Node unit tests build scenes from it); raytrace.js does the drawing.
import * as THREE from 'three';

// The layers the main pass draws (post.js): 0 the world, 3 details left out of the light probes.
export const RT_LAYER_MASK = (1 << 0) | (1 << 3);

// Fields copied from a game material to its traced copy (generic: whatever the material says).
const COPY = ['color', 'map', 'normalMap', 'normalScale', 'roughness', 'roughnessMap', 'metalness', 'metalnessMap',
  'emissive', 'emissiveIntensity', 'emissiveMap', 'alphaMap', 'alphaTest', 'transparent', 'opacity', 'side',
  'vertexColors', 'flatShading'];
// Only physical materials have these.
const COPY_PHYSICAL = ['transmission', 'transmissionMap', 'ior', 'thickness', 'attenuationColor', 'attenuationDistance',
  'clearcoat', 'clearcoatRoughness', 'clearcoatMap', 'clearcoatRoughnessMap', 'clearcoatNormalMap', 'clearcoatNormalScale',
  'sheen', 'sheenColor', 'sheenRoughness', 'sheenColorMap', 'sheenRoughnessMap',
  'specularIntensity', 'specularColor', 'specularIntensityMap', 'specularColorMap',
  'iridescence', 'iridescenceIOR', 'iridescenceMap', 'iridescenceThicknessMap'];

function copyField(dst, src, k) {
  const v = src[k];
  if (v === undefined) return;
  if (v && typeof v.copy === 'function' && !v.isTexture && dst[k] && typeof dst[k].copy === 'function') dst[k].copy(v);
  else dst[k] = v;
}

// Is this the stained-glass window shader (materials.js M.stained, cloned per window)?
const isStained = (m) => !!(m && m.isShaderMaterial && m.uniforms && m.uniforms.tStain && m.uniforms.uStyle && m.uniforms.uStainRegion);

// A traced copy of one game material, or null when it cannot be traced (it is then left out).
// `cache` keeps textures made here (stained glass) so a rebuild does not make new ones.
export function mapMaterial(src, cache = new Map()) {
  if (!src) return null;
  const ud = src.userData && src.userData.rt;
  if (ud === false) return null;
  let m = null;
  if (src.isMeshStandardMaterial) {
    m = new THREE.MeshPhysicalMaterial();
    for (const k of COPY) copyField(m, src, k);
    if (src.isMeshPhysicalMaterial) for (const k of COPY_PHYSICAL) copyField(m, src, k);
  } else if (src.isMeshLambertMaterial || src.isMeshPhongMaterial) {
    m = new THREE.MeshPhysicalMaterial({ roughness: src.isMeshPhongMaterial ? Math.sqrt(2 / (src.shininess + 2)) : 1, metalness: 0 });
    for (const k of ['color', 'map', 'normalMap', 'normalScale', 'emissive', 'emissiveIntensity', 'emissiveMap', 'alphaMap', 'alphaTest', 'transparent', 'opacity', 'side', 'vertexColors']) copyField(m, src, k);
  } else if (isStained(src)) {
    m = stainedGlass(src, cache);
  } else if (ud && typeof ud === 'object') {
    m = new THREE.MeshPhysicalMaterial();   // a shader of its own that described a stand-in
  }
  if (!m) return null;
  m.name = src.name;
  // three-gpu-pathtracer reads these two extra fields: castShadow false lets shadow rays pass
  // (lamp globes, whose light sits inside them), matte hides it from the camera.
  m.castShadow = true; m.matte = false;
  if (ud && typeof ud === 'object') Object.assign(m, ud);
  return m;
}

// Stained glass: the picture is a region of one shared atlas (uStainRegion), chosen by uStyle;
// the window's own uv run 0..1 across its box (see builder.js _glaze). A copy of the atlas
// texture moved and scaled onto that region gives the same picture with a plain material.
// The glass lets light through tinted by the picture (thin: no bending), and is rough, like
// real "cathedral" glass: it glows with the light behind it rather than showing the view. The
// sunlight that passes it arrives on the floor in the picture's colors: no trick needed.
function stainedGlass(src, cache) {
  const u = src.uniforms, tex = u.tStain.value;
  if (!tex) return null;
  const style = u.uStyle.value < 1.5 ? 0 : 1, Rv = u.uStainRegion.value, o = style * 4;
  // (the game's is one flat array, see vecs in materials.js; a list of Vector4s works too)
  const R = typeof Rv[0] === 'number' ? { x: Rv[o], y: Rv[o + 1], z: Rv[o + 2], w: Rv[o + 3] } : Rv[style];
  const key = tex.uuid + ':' + style + ':' + [R.x, R.y, R.z, R.w].join(',');
  let t = cache.get(key);
  if (!t) {
    t = tex.clone();
    t.offset.set(R.x, R.y); t.repeat.set(R.z - R.x, R.w - R.y);
    t.matrixAutoUpdate = true; t.updateMatrix();
    cache.set(key, t);
  }
  return new THREE.MeshPhysicalMaterial({ map: t, color: 0xffffff, roughness: 0.32, metalness: 0, transmission: 1, thickness: 0, ior: 1.5, side: THREE.DoubleSide });
}

// What about a material changes the traced picture: a short string, compared from frame to
// frame (any difference starts the picture over).
export function materialKey(m) {
  if (!m) return '-';
  if (isStained(m)) return 'stained:' + m.uuid + ':' + m.uniforms.uStyle.value + ':' + (m.uniforms.tStain.value ? m.uniforms.tStain.value.uuid : '');
  const c = (x) => (x && x.isColor ? x.getHexString() : '');
  const n = (x) => (typeof x === 'number' ? Math.round(x * 1000) : '');
  const t = (x) => (x ? x.uuid + '.' + x.version : '');
  return [m.uuid, c(m.color), c(m.emissive), n(m.emissiveIntensity), n(m.roughness), n(m.metalness), n(m.opacity),
    m.transparent ? 1 : 0, m.side, t(m.map), t(m.normalMap), t(m.emissiveMap), n(m.transmission), n(m.ior)].join('|');
}

// ---- water ------------------------------------------------------------------------------------

// A pool as a closed block of water: the room above the floor and below the water level, inside
// the pool's rectangle (bodies.js), pulled in by `inset` metres from walls and floor so it never
// touches the tiles (two surfaces in the same place would flicker in the trace).
//
// The block's outline seen from the side (along the slope) is the quad A-B-C-D:
//
//        D ________ C        water level
//         |        |
//         A\______ |         sloped floor
//                 \B
//
// When the floor rises out of the water at one end, the quad becomes a triangle (two of its
// corners meet). The block always has the same 12 triangles, so a new water level only moves
// corners: the path tracer then refits its search tree instead of rebuilding it.
//
// Two meshes' worth of triangles: `top` (2, the water surface: it bends light, IOR 1.33, with
// ripples) and `sides` (10, the sides and bottom: they only hold the water in, see
// waterMaterials). Two separate geometries, because the path tracer gives each mesh exactly one
// material (a mesh with several materials would shift every material after it).
export const WATER_TRIS = 12;
export function waterBlock(body, { inset = 0.004, tile = 12, target = null } = {}) {
  const geo = target || { top: newWaterGeometry(2), sides: newWaterGeometry(WATER_TRIS - 2) };
  const tops = geo.top.attributes, sides = geo.sides.attributes;
  const s = body.slope, axisX = s ? s.axis === 'x' : false;
  // s runs along the slope (or x when flat), w across it
  const sa = (axisX || !s ? body.x0 : body.z0) + inset, sb = (axisX || !s ? body.x1 : body.z1) - inset;
  const wa = (axisX || !s ? body.z0 : body.x0) + inset, wb = (axisX || !s ? body.z1 : body.x1) - inset;
  const fa0 = s ? s.y0 : body.floorY, fb0 = s ? s.y1 : body.floorY;
  // floor height at the inset ends (the slope runs over the whole body length)
  const span = (axisX || !s ? body.x1 - body.x0 : body.z1 - body.z0) || 1;
  const fAt = (v) => fa0 + (fb0 - fa0) * ((v - (axisX || !s ? body.x0 : body.z0)) / span) + inset;
  const L = body.level;
  let A = [sa, fAt(sa)], B = [sb, fAt(sb)], C = [sb, L], D = [sa, L];
  if (A[1] >= L && B[1] >= L) { A = [sa, L]; B = [sa, L]; C = [sa, L]; D = [sa, L]; }   // dry: nothing
  else if (B[1] >= L) { const sc = sa + (L - A[1]) / (B[1] - A[1]) * (sb - sa); B = [sc, L]; C = [sc, L]; }
  else if (A[1] >= L) { const sc = sa + (L - A[1]) / (B[1] - A[1]) * (sb - sa); A = [sc, L]; D = [sc, L]; }
  // back to x, y, z
  const P = (q, w) => (axisX || !s ? [q[0], q[1], w] : [w, q[1], q[0]]);
  const a0 = P(A, wa), b0 = P(B, wa), c0 = P(C, wa), d0 = P(D, wa), a1 = P(A, wb), b1 = P(B, wb), c1 = P(C, wb), d1 = P(D, wb);
  const cx = (sa + sb) / 2, cy = (Math.min(A[1], B[1]) + L) / 2, cw = (wa + wb) / 2, center = P([cx, cy], cw);
  let o = 0, ou = 0, pos = tops.position.array, uv = tops.uv.array;
  const tri = (p, q, r, top) => {
    // wind each triangle so it faces out of the block (its normal points away from the middle)
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (p[0] + q[0] + r[0]) / 3 - center[0], my = (p[1] + q[1] + r[1]) / 3 - center[1], mz = (p[2] + q[2] + r[2]) / 3 - center[2];
    const list = nx * mx + ny * my + nz * mz < 0 ? [p, r, q] : [p, q, r];
    for (const v of list) {
      pos[o++] = v[0]; pos[o++] = v[1]; pos[o++] = v[2];
      // the surface's ripple map is laid out in world metres (one tile every `tile` metres)
      uv[ou++] = top ? v[0] / tile : 0; uv[ou++] = top ? -v[2] / tile : 0;
    }
  };
  const quad = (p, q, r, t, top = false) => { tri(p, q, r, top); tri(p, r, t, top); };
  quad(d0, c0, c1, d1, true);           // top: the water surface
  o = 0; ou = 0; pos = sides.position.array; uv = sides.uv.array;
  quad(a0, b0, b1, a1);                 // floor
  quad(b0, c0, c1, b1);                 // end b
  quad(a0, d0, d1, a1);                 // end a
  quad(a0, b0, c0, d0);                 // side at wa
  quad(a1, b1, c1, d1);                 // side at wb
  for (const g of [geo.top, geo.sides]) {
    g.attributes.position.needsUpdate = true; g.attributes.uv.needsUpdate = true;
    g.computeVertexNormals();           // (not indexed: one flat normal per triangle)
    g.computeBoundingBox(); g.computeBoundingSphere();
  }
  return geo;
}

function newWaterGeometry(tris) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris * 9), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(tris * 6), 2));
  return g;
}

// One group of a mesh with several materials, as a geometry of its own (it shares the mesh's
// vertices; only the list of triangles is its own).
function groupGeometry(geo, group) {
  const g = new THREE.BufferGeometry();
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  const n = geo.index ? geo.index.count : geo.attributes.position.count;
  const start = Math.max(0, group.start), end = Math.min(n, start + group.count);
  const idx = new Uint32Array(Math.max(0, end - start));
  for (let i = start; i < end; i++) idx[i - start] = geo.index ? geo.index.getX(i) : i;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// The two materials of a water block. absorb = how much of red, green and blue each metre of
// water takes out (the same numbers the drawn water uses: water.js _look). In the path tracer
// a transmissive material's attenuation color is "what is left after attenuationDistance", so
// one metre: exp(-absorb).
//   top    the surface: bends light (IOR 1.33), reflects the room (Fresnel), ripples
//   sides  hold the water in without bending light: IOR 1 (the walls are tiles really, a
//          different material each; the block is a hair smaller than the pool, and an IOR of
//          1.33 there would turn the thin gap into a mirror)
export function waterMaterials(absorb, normalMap = null, { roughness = 0.03, mats = null } = {}) {
  const [top, side] = mats || [new THREE.MeshPhysicalMaterial(), new THREE.MeshPhysicalMaterial()];
  const att = new THREE.Color(Math.exp(-absorb[0]), Math.exp(-absorb[1]), Math.exp(-absorb[2]));
  for (const m of [top, side]) {
    m.color.setRGB(1, 1, 1); m.metalness = 0; m.transmission = 1; m.thickness = 1;
    m.attenuationColor.copy(att); m.attenuationDistance = 1;
    m.side = THREE.DoubleSide; m.castShadow = true; m.matte = false;
  }
  top.name = 'rt-water'; top.ior = 1.33; top.roughness = roughness; top.normalMap = normalMap; top.normalScale.set(1, 1);
  side.name = 'rt-water-side'; side.ior = 1.0; side.roughness = 0; side.normalMap = null;
  return [top, side];
}

// A tangent-space normal map of gentle ripples, from the water's own slope picture (water/
// textures.js: red = slope along x, green = along z, -1..1 as 0..255). Three sizes of it are
// layered like the drawn water does (surface.js waveSlope), at sizes that fit a whole number of
// times into one tile, so the tile repeats without a seam. `amp` = steepest slope.
export function rippleNormalData(slopeData, slopeSize, size = 256, amp = 0.05) {
  const out = new Uint8Array(size * size * 4);
  const read = (u, v, c) => {
    // bilinear, wrapping
    const x = (u - Math.floor(u)) * slopeSize - 0.5, y = (v - Math.floor(v)) * slopeSize - 0.5;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const at = (xx, yy) => slopeData[(((yy % slopeSize) + slopeSize) % slopeSize * slopeSize + ((xx % slopeSize) + slopeSize) % slopeSize) * 4 + c] / 127.5 - 1;
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  };
  const layers = [[1, 0.55, 0, 0], [3, 0.32, 0.37, 0.71], [6, 0.2, 0.13, 0.29]];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let sx = 0, sz = 0;
    for (const [k, w, ox, oy] of layers) { const u = i / size * k + ox, v = j / size * k + oy; sx += read(u, v, 0) * w; sz += read(u, v, 1) * w; }
    sx *= amp; sz *= amp;
    const len = Math.hypot(sx, sz, 1), p = (j * size + i) * 4;
    out[p] = Math.round((-sx / len * 0.5 + 0.5) * 255);
    out[p + 1] = Math.round((sz / len * 0.5 + 0.5) * 255);   // +v runs toward -z (see the uv in waterBlock)
    out[p + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
    out[p + 3] = 255;
  }
  return out;
}

// ---- the whole scene --------------------------------------------------------------------------

// What changed since the last sync. Each kind costs differently: geometry (BVH rebuild, seconds
// on big scenes), transforms (BVH refit), materials, lights, sky (a new environment picture).
export const CHANGE = { GEOMETRY: 1, TRANSFORM: 2, MATERIAL: 4, LIGHTS: 8, SKY: 16 };

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _c = new THREE.Color();
// A thing that moves in more than this many frames in a row is "restless" (leaves drifting on
// the water, a hanging lamp swaying): its movement no longer restarts the traced picture, which
// keeps it where it was at the start. Once it has been still for SETTLE frames, it counts again.
const RESTLESS = 20, SETTLE = 60;
// Lamps that are on cast real light in the traced picture, the nearest and brightest first. Every
// light the tracer knows costs a little on every pixel, so far, dim ones are left to their glow.
export const RT_MAX_LAMPS = 24;

export class RTScene {
  // game: the parts of the Game this reads (scene, env, world, water, lamps, player, mats).
  constructor(game, { rippleMap = null } = {}) {
    this.game = game;
    this.root = new THREE.Group(); this.root.name = 'rt-root';
    this.root.matrixAutoUpdate = false;
    this.entries = [];             // { src, proxies, xf, vis, matKey, still, restless }
    this.waters = [];              // { body, proxy, geo, mats, key }
    this.mapped = new Map();       // game material -> traced copy
    this.texCache = new Map();
    this.tinted = new Map();       // traced copy + instance color -> tinted copy
    this.rippleMap = rippleMap;
    this.lights = [];
    this.structure = '';
    this.lampOf = new Map();       // lamp globe mesh -> its lamp
    this._lampMats = new Map();    // lamp -> its glowing traced copy
    this._offLamp = new Map();     // traced globe material -> its copy that lets light through
    this._skyKey = ''; this._lightKey = '';
  }

  // ---- collecting -------------------------------------------------------------------------------
  // The meshes to trace: drawn by the main pass, with a material we can copy. A hidden group
  // (a zone far away) is left out; a hidden MESH is kept, shrunk to nothing (see _place), because
  // single things come and go during play (a token picked up, the stream while a pool fills) and
  // each of them would otherwise cost a full rebuild of the search tree.
  sources() {
    const g = this.game, out = [], skip = new Set();
    if (g.env && g.env.sky) skip.add(g.env.sky);
    if (g.world && g.world.zones) for (const z of g.world.zones.values()) if (z.proxy) skip.add(z.proxy);
    const walk = (o) => {
      if (skip.has(o) || (!o.visible && !o.isMesh)) return;
      if (o.isMesh && this._traceable(o)) out.push(o);
      for (const c of o.children) walk(c);
    };
    walk(g.scene);
    return out;
  }

  _traceable(o) {
    const p = o.geometry && o.geometry.attributes && o.geometry.attributes.position;
    if (!p || p.count < 3) return false;
    if ((o.layers.mask & RT_LAYER_MASK) === 0) return false;
    if (o.isInstancedMesh && o.count === 0) return false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    return mats.some((m) => this._map(m));
  }

  _map(m) {
    if (!m) return null;
    if (!this.mapped.has(m)) this.mapped.set(m, mapMaterial(m, this.texCache));
    return this.mapped.get(m);
  }

  // The lamp (lamps.js) a mesh is the globe of, if any.
  _indexLamps() {
    this.lampOf.clear();
    const lamps = (this.game.world && this.game.world.lamps) || [];
    for (const l of lamps) if (l.mesh) this.lampOf.set(l.mesh, l);
  }

  // A key that changes whenever the set of traced meshes changes (one appears, one goes away).
  structureKey(list = this.sources()) {
    const bodies = (this.game.water && this.game.water.bodies) || [];
    return list.map((o) => o.uuid + (o.isInstancedMesh ? ':' + o.count : '')).join(',') + '|' + bodies.length;
  }

  // Did a mesh appear or go away since the build? (A walk over the whole scene: the controller
  // asks only a few times a second.)
  structureChanged() { return this.structureKey() !== this.structure; }

  // ---- building -----------------------------------------------------------------------------------
  // Makes the proxies from scratch (the path tracer will then rebuild its search tree).
  build() {
    const list = this.sources();
    this._indexLamps();
    for (const c of [...this.root.children]) this.root.remove(c);
    this.entries = [];
    for (const src of list) {
      const e = { src, proxies: [], xf: new Float64Array(16), ver: -1, vis: true, matKey: '', still: 0, moving: 0, restless: false };
      const n = src.isInstancedMesh ? src.count : 1;
      // a mesh with several materials: one proxy per group (see groupGeometry)
      const parts = Array.isArray(src.material) ? partsOf(src) : [{ geo: withRGBA(src.geometry), slot: -1 }];
      for (let i = 0; i < n; i++) for (const part of parts) {
        const p = new THREE.Mesh(part.geo, null);
        p.matrixAutoUpdate = false; p.matrixWorldAutoUpdate = false;
        p.name = src.name + (src.isInstancedMesh ? '#' + i : '') + (part.slot >= 0 ? '/' + part.slot : '');
        p.userData.instance = i; p.userData.slot = part.slot;
        this.root.add(p); e.proxies.push(p);
      }
      this.entries.push(e);
      this._place(e); this._dress(e);
    }
    this._buildWater();
    this.structure = this.structureKey(list);
    this._skyKey = this.skyKey(); this._lightKey = this.lightKey();
    return this;
  }

  // Puts an entry's proxies where its mesh is now (hidden ones shrink to nothing: keeping them in
  // the list means showing them again is a cheap refit, not a rebuild).
  _place(e) {
    const src = e.src, vis = visibleNow(src);
    src.matrixWorld.elements.forEach((v, i) => { e.xf[i] = v; });
    e.ver = src.isInstancedMesh ? src.instanceMatrix.version : 0;
    e.vis = vis;
    e.proxies.forEach((p) => {
      const i = p.userData.instance;
      if (!vis) p.matrixWorld.copy(ZERO);
      else if (src.isInstancedMesh) { src.getMatrixAt(i, _m); p.matrixWorld.multiplyMatrices(src.matrixWorld, _m); }
      else p.matrixWorld.copy(src.matrixWorld);
      p.matrix.copy(p.matrixWorld);
    });
  }

  // Gives an entry's proxies their traced materials.
  _dress(e) {
    const src = e.src, lamp = this.lampOf.get(src);
    e.matKey = this._matKeyOf(e);
    e.proxies.forEach((p) => {
      const i = p.userData.instance, slot = p.userData.slot;
      const gm = slot >= 0 ? src.material[slot] : src.material;
      let m = this._map(gm) || this._nothing();
      if (lamp) m = this._lampMaterial(lamp, m);
      else if (src.isInstancedMesh && src.instanceColor) { src.getColorAt(i, _c); m = this._tint(m, _c); }
      p.material = m;
    });
  }

  _matKeyOf(e, memo = null) {
    const src = e.src, lamp = this.lampOf.get(src);
    // a lamp's globe: its steady level, not the flicker of a tired bulb (lamps.js `shown`)
    if (lamp) return 'lamp:' + Math.round((lamp.level || 0) * 100);
    const key = (m) => { if (!memo) return materialKey(m); let k = memo.get(m); if (k === undefined) { k = materialKey(m); memo.set(m, k); } return k; };
    const k = Array.isArray(src.material) ? src.material.map(key).join(';') : key(src.material);
    return src.isInstancedMesh && src.instanceColor ? k + ':' + src.instanceColor.version : k;
  }

  // A material for a slot whose game material cannot be traced: invisible to every ray.
  _nothing() {
    if (!this._none) { this._none = new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0 }); this._none.name = 'rt-none'; this._none.castShadow = false; }
    return this._none;
  }

  // The globe of a lamp that is on glows; the light itself is a point light inside it (see
  // lights()), so the globe must not stop that light's shadow rays.
  _lampMaterial(lamp, base) {
    const level = lamp.level || 0;
    let src = level > 0.001 && lamp.onMat ? lamp.onMat : (lamp.baseMat || lamp.mesh.material);
    let m = this._map(src) || base;
    if (level > 0.001) {
      let own = this._lampMats.get(lamp);
      if (!own) { own = m.clone(); own.castShadow = false; this._lampMats.set(lamp, own); }
      own.copy(m); own.castShadow = false; own.matte = false;
      const glow = this.game.mats && this.game.mats.lampOn ? this.game.mats.lampOn.emissiveIntensity : 9;
      own.emissiveIntensity = glow * level;
      return own;
    }
    if (m.castShadow) {
      let off = this._offLamp.get(m);
      if (!off) { off = m.clone(); off.castShadow = false; off.matte = false; this._offLamp.set(m, off); }
      m = off;
    }
    return m;
  }

  _tint(m, color) {
    // a few hundred colors at most: rounded to 5 bits per channel
    const k = m.uuid + ':' + ((Math.round(color.r * 31) << 10) | (Math.round(color.g * 31) << 5) | Math.round(color.b * 31));
    let t = this.tinted.get(k);
    if (!t) { t = m.clone(); t.castShadow = m.castShadow; t.matte = m.matte; t.color.multiply(_c.setRGB(Math.round(color.r * 31) / 31, Math.round(color.g * 31) / 31, Math.round(color.b * 31) / 31)); this.tinted.set(k, t); }
    return t;
  }

  _buildWater() {
    for (const w of this.waters) for (const p of w.proxies) this.root.remove(p);
    this.waters = [];
    const water = this.game.water;
    if (!water || !water.bodies) return;
    for (const body of water.bodies) {
      const geo = waterBlock(body);
      const mats = waterMaterials(absorbOf(water, body), this.rippleMap, { roughness: 0.03 });
      const proxies = [new THREE.Mesh(geo.top, mats[0]), new THREE.Mesh(geo.sides, mats[1])];
      proxies.forEach((p, i) => { p.name = 'rt-water:' + body.id + (i ? ':sides' : ''); p.matrixAutoUpdate = false; p.matrixWorldAutoUpdate = false; this.root.add(p); });
      const w = { body, proxies, geo, mats, key: '' };
      this._placeWater(w);
      this.waters.push(w);
    }
  }

  _waterKey(w) {
    const b = w.body;
    return [Math.round(b.level * 1000), Math.round((b.murk || 0) * 1000), b.warm ? 1 : 0, waterShown(b) ? 1 : 0].join(',');
  }

  _placeWater(w) {
    const b = w.body;
    w.key = this._waterKey(w);
    waterBlock(b, { target: w.geo });
    waterMaterials(absorbOf(this.game.water, b), this.rippleMap, { mats: w.mats });
    for (const p of w.proxies) { p.matrixWorld.copy(waterShown(b) ? _m.identity() : ZERO); p.matrix.copy(p.matrixWorld); }
  }

  // ---- watching for change ----------------------------------------------------------------------
  // Cheap, every frame while the traced picture is wanted: what changed since it was started?
  // Restless things (see RESTLESS) do not count while they keep moving.
  check() {
    let ch = 0;
    const memo = this._memo || (this._memo = new Map()); memo.clear();   // one key per material per frame
    for (const e of this.entries) {
      const moved = this._moved(e);
      if (moved) { e.moving++; e.still = 0; if (e.moving >= RESTLESS) e.restless = true; }
      else { e.moving = 0; e.still++; if (e.restless && e.still >= SETTLE) e.restless = false; }
      if (moved && !e.restless) ch |= CHANGE.TRANSFORM;
      // a restless thing that settled somewhere else than where the picture has it
      if (!e.restless && !moved && e.still === SETTLE && this._differs(e)) ch |= CHANGE.TRANSFORM;
      if (this._matKeyOf(e, memo) !== e.matKey) ch |= CHANGE.MATERIAL;
    }
    for (const w of this.waters) {
      const k = this._waterKey(w);
      if (k !== w.key) {
        const [a, b] = [k.split(','), w.key.split(',')];
        if (a[0] !== b[0] || a[3] !== b[3]) ch |= CHANGE.TRANSFORM;
        if (a[1] !== b[1] || a[2] !== b[2]) ch |= CHANGE.MATERIAL;
      }
    }
    if (this.lightKey() !== this._lightKey) ch |= CHANGE.LIGHTS;
    if (this.skyKey() !== this._skyKey) ch |= CHANGE.SKY | CHANGE.LIGHTS;
    return ch;
  }

  // Did the mesh move (or show / hide) since the last frame? (Compared with what was seen last
  // frame, kept in e.seen, so "moving" means moving now, not "different from the picture".)
  _moved(e) {
    const src = e.src, el = src.matrixWorld.elements;
    if (!e.seen) { e.seen = new Float64Array(16); e.seenVer = e.ver; e.seenVis = e.vis; el.forEach((v, i) => { e.seen[i] = e.xf[i]; }); }
    let moved = false;
    for (let i = 0; i < 16; i++) if (Math.abs(el[i] - e.seen[i]) > 1e-5) { moved = true; break; }
    const ver = src.isInstancedMesh ? src.instanceMatrix.version : 0, vis = visibleNow(src);
    if (ver !== e.seenVer || vis !== e.seenVis) moved = true;
    if (moved) { for (let i = 0; i < 16; i++) e.seen[i] = el[i]; e.seenVer = ver; e.seenVis = vis; }
    return moved;
  }

  // Is the mesh somewhere else than its proxies?
  _differs(e) {
    const el = e.src.matrixWorld.elements;
    for (let i = 0; i < 16; i++) if (Math.abs(el[i] - e.xf[i]) > 1e-5) return true;
    return (e.src.isInstancedMesh ? e.src.instanceMatrix.version : 0) !== e.ver || visibleNow(e.src) !== e.vis;
  }

  // Brings the proxies up to date. Returns the CHANGE flags of what was really changed.
  // A new set of meshes means a full rebuild (`GEOMETRY`); otherwise only what differs.
  sync() {
    const list = this.sources();
    if (this.structureKey(list) !== this.structure) { this.build(); return CHANGE.GEOMETRY | CHANGE.MATERIAL | CHANGE.LIGHTS | CHANGE.SKY; }
    let ch = 0;
    for (const e of this.entries) {
      if (this._differs(e)) { this._place(e); ch |= CHANGE.TRANSFORM; }
      if (this._matKeyOf(e) !== e.matKey) { this._refreshMaterials(e); ch |= CHANGE.MATERIAL; }
    }
    for (const w of this.waters) if (this._waterKey(w) !== w.key) { this._placeWater(w); ch |= CHANGE.TRANSFORM | CHANGE.MATERIAL; }
    const lk = this.lightKey(), sk = this.skyKey();
    if (lk !== this._lightKey) { this._lightKey = lk; ch |= CHANGE.LIGHTS; }
    if (sk !== this._skyKey) { this._skyKey = sk; ch |= CHANGE.SKY | CHANGE.LIGHTS; }
    return ch;
  }

  _refreshMaterials(e) {
    const mats = Array.isArray(e.src.material) ? e.src.material : [e.src.material];
    for (const m of mats) {
      if (!m || !this.mapped.has(m)) continue;
      const fresh = mapMaterial(m, this.texCache), old = this.mapped.get(m);
      // copy into the traced material already in use, so every proxy sharing it follows
      if (old && fresh) { old.copy(fresh); old.castShadow = fresh.castShadow; old.matte = fresh.matte; }
      else this.mapped.set(m, fresh);
    }
    // tinted copies were made from the old values
    this.tinted.clear();
    this._dress(e);
  }

  // All traced materials in use (for the path tracer's material table).
  materials() {
    const set = new Set();
    this.root.traverse((o) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) set.add(m); });
    return [...set];
  }

  // ---- lights and sky -----------------------------------------------------------------------------
  // The sky picture depends on the time of day only (and the sky's own brightness knob).
  skyKey() {
    const env = this.game.env;
    if (!env) return '';
    const u = env.sky && env.sky.material && env.sky.material.uniforms;
    return [Math.round((env.time || 0) * 1e4), u && u.uSkyGain ? Math.round(u.uSkyGain.value * 1000) : 1000].join(',');
  }

  // The lamps to light the traced picture with: on, in a shown zone, the strongest (as seen from
  // `from`) first, at most RT_MAX_LAMPS.
  litLamps(from) {
    const lamps = (this.game.world && this.game.world.lamps) || [];
    const on = lamps.filter((l) => (l.level || 0) > 0.001 && l.mesh && visibleNow(l.mesh));
    const score = (l) => (l.level * (l.power || 34)) / (1 + (from ? l.pos.distanceToSquared(from) : 0) / (Math.pow(l.range || 16, 2) * 0.25));
    return on.sort((a, b) => score(b) - score(a)).slice(0, RT_MAX_LAMPS);
  }

  lightKey() {
    const g = this.game, env = g.env, parts = [];
    if (env && env.sun) parts.push(env.sun.color.getHexString(), Math.round(env.sun.intensity * 1000), ...env.sunDir.toArray().map((v) => Math.round(v * 1e4)));
    for (const l of (g.world && g.world.lamps) || []) if ((l.level || 0) > 0.001 && l.mesh && visibleNow(l.mesh)) parts.push('L' + Math.round(l.level * 100) + '@' + l.pos.toArray().map((v) => Math.round(v * 100)).join('/'));
    // the flashlight: on or off and how bright (not where it points: it sways in the hand all
    // the time, and the picture keeps the moment it started)
    const f = g.player && g.player.flashlight;
    if (f && f.light && f.light.intensity > 0.01) parts.push('F' + f.light.intensity.toPrecision(2));
    return parts.join(',');
  }

  // Fresh light objects for the traced picture (not in any scene: the path tracer only reads
  // their color, intensity, position and direction). `from` = the camera position.
  makeLights(from) {
    const g = this.game, env = g.env, out = [];
    if (env && env.sun && env.sun.intensity > 0) {
      // the sun is far: only its direction matters (toward the light = env.sunDir)
      const s = new THREE.DirectionalLight(env.sun.color, env.sun.intensity);
      s.name = 'rt-sun'; s.position.copy(env.sunDir).multiplyScalar(100); s.target.position.set(0, 0, 0);
      s.updateMatrixWorld(); s.target.updateMatrixWorld();
      out.push(s);
    }
    for (const l of this.litLamps(from)) {
      const p = new THREE.PointLight(l.color, (l.power || 34) * l.level, l.range || 16, 2);
      p.name = 'rt-lamp'; p.position.copy(l.pos); p.updateMatrixWorld();
      out.push(p);
    }
    const f = g.player && g.player.flashlight, L = f && f.light;
    if (L && L.intensity > 0.01) {
      // the flashlight as it points right now (it sways a little in the hand: the picture keeps
      // the moment it started)
      L.updateWorldMatrix(true, false); L.target.updateWorldMatrix(true, false);
      const s = new THREE.SpotLight(L.color, L.intensity, L.distance, L.angle, L.penumbra, L.decay);
      s.name = 'rt-flashlight';
      L.getWorldPosition(s.position); L.target.getWorldPosition(s.target.position);
      s.updateMatrixWorld(); s.target.updateMatrixWorld();
      out.push(s);
    }
    this.lights = out;
    return out;
  }
}

// Shown right now: it and every parent visible, and it is still in a scene.
export function visibleNow(o) {
  let p = o;
  for (; p; p = p.parent) { if (!p.visible) return false; if (!p.parent) return !!p.isScene; }
  return false;
}

function waterShown(b) {
  if (b.level <= (b.emptyLevel ?? -Infinity) + 1e-4) return false;
  const z = b.zoneObj;
  return !(z && z.group && !visibleNow(z.group));
}

// The water's absorb colors (per metre) right now. water.js keeps them on the body (b._absorb)
// and recomputes them with _look(); without a water system (tests) clear water is assumed.
function absorbOf(water, b) {
  if (water && typeof water._look === 'function') water._look(b);
  return b._absorb && b._absorb.some((v) => v > 0) ? b._absorb : [0.46, 0.11, 0.085];
}

// The groups of a mesh with several materials, each as its own geometry (made once per mesh).
const _parts = new WeakMap();
function partsOf(mesh) {
  const geo = mesh.geometry;
  let p = _parts.get(geo);
  if (!p) {
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    p = groups.map((gr) => ({ geo: withRGBA(groupGeometry(geo, gr)), slot: gr.materialIndex }));
    _parts.set(geo, p);
  }
  return p;
}

// Vertex colors as four numbers (red, green, blue, 1). The path tracer merges every mesh into one
// geometry, and gives the meshes without colors four-number white ones; its merge then copies a
// three-number color wrongly, leaving it black. Whether that hits depends on which mesh it
// happens to sort first, so a floor with vertex colors came out black in one build and right in
// the next. A copy of the colors (made once per geometry, redone if they are changed) avoids it.
const _rgba = new WeakMap();
export function withRGBA(geo) {
  const c = geo.attributes.color;
  if (!c || c.itemSize === 4) return geo;
  let e = _rgba.get(geo);
  if (!e) {
    const g = new THREE.BufferGeometry();
    for (const k in geo.attributes) if (k !== 'color') g.setAttribute(k, geo.attributes[k]);
    if (geo.index) g.setIndex(geo.index);
    for (const gr of geo.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c.count * 4), 4));
    e = { g, ver: -1 };
    _rgba.set(geo, e);
  }
  if (e.ver !== c.version) {
    const a = e.g.attributes.color.array;
    for (let i = 0; i < c.count; i++) { a[i * 4] = c.getX(i); a[i * 4 + 1] = c.getY(i); a[i * 4 + 2] = c.getZ(i); a[i * 4 + 3] = 1; }
    e.g.attributes.color.needsUpdate = true;
    e.ver = c.version;
  }
  return e.g;
}
