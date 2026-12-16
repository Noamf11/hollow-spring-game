// Models: CC0 furniture and things people left behind (Poly Haven; assets/models, made while
// building by tools/cc0/models.py, listed in assets/SOURCES.md).
//
// Each model is one GLB: WebP textures, geometry joined per material, its origin the middle of its
// footprint on the floor, real size in metres. assets/models/index.json says what each one is
// without opening it: kind, size, triangles, mass, and a physics shape.
//
// How a zone uses them:
//   await loadModels(['armchair_01', 'wine_bottles_01'])     // while loading; each file once, ever
//   // then, in the zone's (synchronous) build:
//   const set = new ModelSet();
//   set.add('armchair_01', 3.2, 0, -4, { rotY: 0.4 });       // stands on the floor at (3.2, 0, -4)
//   set.add('wine_bottles_01', 1, 1.05, 2, { part: 'champagne' });   // one object of a set
//   set.addTo(b);              // into the zone: drawn, solid where asked, bodies listed
// Every copy of the same model is one InstancedMesh per material: forty chairs cost what one does.
//
// Physics: every model (and every object of a set) has a shape the physics engine understands,
// in the format of src/physics/shapes.js: { box: [half x, y, z], at: [x, y, z] } or { hull: [x, y,
// z, ...] } (the engine wraps a convex hull round the points), with a mass in kg. set.bodies()
// lists each copy with its place, its turn and that shape; set.move(i, position, quaternion)
// redraws copy i where the engine says it is.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchStandard } from '../../engine/materials.js';

const DIR = new URL('../../../assets/models/', import.meta.url).href;
let indexPromise = null, indexReady = null;
const templates = new Map();     // name -> Promise<template>
const ready = new Map();         // name -> template, once loaded (so zones can build synchronously)

// What a thing is made of decides how it slides and bounces when the physics moves it.
export const FEEL = {
  chair: [0.55, 0.15], sofa: [0.7, 0.05], stool: [0.55, 0.15], table: [0.55, 0.1], furniture: [0.6, 0.05],
  lamp: [0.4, 0.2], decor: [0.5, 0.2], bar: [0.35, 0.25], bucket: [0.45, 0.2], book: [0.6, 0.05], crate: [0.6, 0.1],
  ladder: [0.55, 0.1], luggage: [0.6, 0.1], radio: [0.5, 0.15], clock: [0.5, 0.15], thermos: [0.4, 0.3], vase: [0.4, 0.2],
  frame: [0.5, 0.1], tool: [0.5, 0.15], small: [0.5, 0.2], car: [0.8, 0.05],
};

export function modelIndex(fetchJson = null) {
  if (!indexPromise) {
    const get = fetchJson || ((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); }));
    indexPromise = get(DIR + 'index.json').then((j) => { delete j._about; indexReady = j; return j; });
  }
  return indexPromise;
}
// Tests (Node) hand the index in directly.
export function useIndex(index) { const j = Object.assign({}, index); delete j._about; indexReady = j; indexPromise = Promise.resolve(j); }
function idxNow() { if (!indexReady) throw new Error('the model index is not loaded yet (await loadModels or modelIndex first)'); return indexReady; }

// Names of every model of a kind ('chair', 'lamp', 'vase'...), or all of them.
export async function modelsOfKind(kind = null) {
  const idx = await modelIndex();
  return Object.keys(idx).filter((k) => !kind || idx[k].kind === kind);
}

// Which object of a set: by index, by its full node name, or by the end of it ('champagne').
export function findPart(info, part) {
  if (part === undefined || part === null) return null;
  const parts = info.parts || [];
  if (typeof part === 'number') { if (!parts[part]) throw new Error(`${info.file}: no part ${part}`); return parts[part]; }
  const p = parts.find((q) => q.name === part) || parts.find((q) => q.name.toLowerCase().endsWith(String(part).toLowerCase()));
  if (!p) throw new Error(`${info.file}: no part called ${part} (has ${parts.map((q) => q.name).join(', ') || 'none'})`);
  return p;
}

// Where an object of a set stands inside the set's file: the middle of its footprint. Placing
// the object puts that point where you ask for it.
export function partOffset(p) { return [(p.min[0] + p.max[0]) / 2, p.min[1], (p.min[2] + p.max[2]) / 2]; }

// The physics description of a model, or of one object of a set, in its own frame (origin: the
// middle of its footprint, on the floor; the same frame the drawing is placed with).
export function physicsOf(info, part = null) {
  const p = part ? findPart(info, part) : null;
  const src = p ? p.physics : info.physics;
  const o = p ? partOffset(p) : [0, 0, 0];
  let shape;
  if (src.hull) {
    const h = src.hull.slice();
    for (let i = 0; i < h.length; i += 3) { h[i] -= o[0]; h[i + 1] -= o[1]; h[i + 2] -= o[2]; }
    shape = { hull: h };
  } else {
    shape = { box: src.box.slice(), at: [src.at[0] - o[0], src.at[1] - o[1], src.at[2] - o[2]] };
  }
  const [friction, restitution] = FEEL[info.kind] || [0.5, 0.15];
  const min = p ? p.min : info.min, max = p ? p.max : info.max;
  return {
    name: p ? p.name : info.id, model: info.file.replace(/\.glb(\.json)?$/, ''), parts: [shape], mass: p ? p.mass : info.mass,
    friction, restitution, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  };
}

// ---------------------------------------------------------------- loading

// Fixes a loaded material for our renderer: through patchStandard like every other (light,
// caustics, wear), sharper textures at a glancing angle, and no transmission (real refraction
// needs a render pass of its own: glass here is simply see-through and shiny).
function prepareMaterial(m, anisotropy) {
  let mat = m;
  if (m.isMeshPhysicalMaterial && m.transmission > 0) {
    mat = new THREE.MeshStandardMaterial({
      name: m.name, color: m.color, map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap,
      roughness: Math.min(m.roughness, 0.15), metalness: m.metalness, transparent: true, opacity: 0.22 + 0.5 * (1 - m.transmission), depthWrite: false,
    });
    if (m.normalMap) mat.normalScale.copy(m.normalScale);
  }
  // Some sets mark the glass over a picture as blended but give it a fully opaque texture (their
  // glass was see-through only in the program they were made in): it would hide the picture
  // behind a dark pane. Such glass becomes a faint, clear, shiny sheet.
  if (mat.transparent && mat.opacity >= 0.95 && /glass/i.test(mat.name)) {
    mat.map = null; mat.color.setRGB(0.85, 0.88, 0.87); mat.opacity = 0.12; mat.roughness = 0.05; mat.metalness = 0; mat.depthWrite = false;
  }
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) if (mat[k]) mat[k].anisotropy = anisotropy;
  if (mat.transparent) mat.userData.wear = 0.3;
  return patchStandard(mat);
}

// A loaded model: its meshes (geometry, material, where it sits in the file), each marked with
// the object of the set it belongs to. index.json lists, per object, the glTF nodes at the top of
// the file that make it up (a suitcase: its body, lid, clasp and handle).
export function templateFrom(name, info, gltf, anisotropy = 4) {
  const meshes = [];
  gltf.scene.updateMatrixWorld(true);
  const partOfNode = new Map();
  for (const p of info.parts || []) for (const nd of p.nodes || [p.node]) partOfNode.set(nd, p.name);
  const rootOf = (o) => { while (o.parent && o.parent !== gltf.scene) o = o.parent; return o; };
  const nodeOf = (o) => gltf.parser?.associations?.get(o)?.nodes;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    meshes.push({ geometry: o.geometry, material: prepareMaterial(o.material, anisotropy), matrix: o.matrixWorld.clone(), part: partOfNode.get(nodeOf(rootOf(o))) ?? null });
  });
  return { name, info, meshes, joined: joinParts(meshes) };
}

// A set placed whole (all forty books of the encyclopedia, not one) would cost a draw call per
// object and material. Its objects are also joined per material, in the set's own frame, and a
// whole set is drawn from those: as many draw calls as it has materials.
function joinParts(meshes) {
  if (new Set(meshes.map((m) => m.part)).size < 2) return null;
  const byMat = new Map();
  for (const m of meshes) { if (!byMat.has(m.material)) byMat.set(m.material, []); byMat.get(m.material).push(m); }
  const out = [];
  for (const [material, list] of byMat) {
    if (list.length === 1) { out.push(list[0]); continue; }
    // (objects with different vertex layouts cannot be joined: those stay apart)
    const layout = (g) => Object.keys(g.attributes).sort().join() + (g.index ? '|i' : '');
    if (new Set(list.map((m) => layout(m.geometry))).size > 1) { out.push(...list); continue; }
    const merged = mergeGeometries(list.map((m) => plain(m.geometry).applyMatrix4(m.matrix)));
    out.push({ geometry: merged, material, matrix: new THREE.Matrix4(), part: null });
  }
  return out;
}
// A copy of a geometry in plain floats (the files store small integers, see tools/cc0/models.py),
// so that it can be moved and merged.
function plain(g) {
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) {
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
    out.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
  }
  if (g.index) out.setIndex(Array.from(g.index.array));
  return out;
}

// The page host serves no .glb files, so each model ships as JSON holding its GLB bytes in base64
// (tools/cc0/models.py writes it). This gives back the GLB's own bytes, unchanged.
export function unpackGLB(j) {
  if (!j || typeof j.data !== 'string') throw new Error('model: no data');
  const bin = atob(j.data), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  if (j.bytes != null && u8.length !== j.bytes) throw new Error(`model: ${u8.length} bytes, the file says ${j.bytes}`);
  return u8.buffer;
}
async function fetchGLB(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return /\.json$/.test(url) ? unpackGLB(await r.json()) : r.arrayBuffer();
}

// Loads models by name (from the index), each once however often it is asked for.
export async function loadModels(names, { anisotropy = 4 } = {}) {
  const idx = await modelIndex();
  const loader = new GLTFLoader();
  const out = {};
  await Promise.all(names.map(async (n) => {
    const info = idx[n];
    if (!info) throw new Error('no model called ' + n);
    if (!templates.has(n)) templates.set(n, fetchGLB(DIR + info.file).then((buf) => loader.parseAsync(buf, DIR)).then((g) => { const t = templateFrom(n, info, g, anisotropy); ready.set(n, t); return t; }));
    out[n] = await templates.get(n);
  }));
  return out;
}
// Tests hand in templates made by hand (templateFrom on a scene built in code: no files, no GPU).
export function useTemplate(t) { templates.set(t.name, Promise.resolve(t)); ready.set(t.name, t); }
export const isLoaded = (n) => ready.has(n);

// ---------------------------------------------------------------- placing

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _m = new THREE.Matrix4();

export class ModelSet {
  constructor({ name = 'models' } = {}) {
    this.name = name;
    this.items = [];         // { name, part, matrix, solid, loose, castShadow }
    this.meshes = null;      // after build: key -> InstancedMesh
    this.slots = [];         // per item: [{ mesh, index, local }]
  }

  // A copy of model `name` standing at (x, y, z): its footprint's middle there, on that floor.
  //   rotY: turn about the vertical (radians); rot: [x, y, z] Euler angles instead (a chair on its
  //   back); scale (1: real size, keep it so); part: one object of a set (index or name);
  //   solid: the player bumps into it (its box); loose: listed for the physics engine
  add(name, x, y, z, { rotY = 0, rot = null, scale = 1, part = null, solid = false, loose = false } = {}) {
    if (this.meshes) throw new Error('add() after build()');
    _e.set(rot ? rot[0] : 0, rot ? rot[1] : rotY, rot ? rot[2] : 0, 'YXZ');
    const matrix = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.setScalar(scale));
    this.items.push({ name, part, matrix, solid, loose });
    return this.items.length - 1;
  }
  // The same with a matrix of your own.
  addMatrix(name, matrix, opts = {}) { const i = this.add(name, 0, 0, 0, opts); this.items[i].matrix.copy(matrix); return i; }

  // The names of the models this set needs (to load them first).
  names() { return [...new Set(this.items.map((i) => i.name))]; }

  // Makes the InstancedMeshes (one per model, object of a set and material). The models must have
  // been loaded with loadModels.
  build() {
    const T = {};
    for (const n of this.names()) {
      if (!ready.has(n)) throw new Error(`model ${n} was not loaded (loadModels first)`);
      T[n] = ready.get(n);
    }
    return this.buildWith(T);
  }
  buildWith(T) {
    const groups = new Map();   // key -> { mesh template, matrices: [], items: [] }
    this.slots = this.items.map(() => []);
    this.items.forEach((it, i) => {
      const t = T[it.name], info = t.info;
      const p = it.part !== null && it.part !== undefined ? findPart(info, it.part) : null;
      // move the chosen object of a set so its own footprint's middle is the origin
      const shift = p ? new THREE.Matrix4().makeTranslation(...partOffset(p).map((v) => -v)) : null;
      const whole = !p && t.joined;
      (whole ? t.joined : t.meshes).forEach((m, k) => {
        if (p && m.part !== p.name) return;
        const key = `${it.name}|${whole ? 'j' : ''}${k}`;
        if (!groups.has(key)) groups.set(key, { m, info, matrices: [], refs: [] });
        const g = groups.get(key);
        const local = shift ? shift.clone().multiply(m.matrix) : m.matrix.clone();
        g.matrices.push(it.matrix.clone().multiply(local));
        g.refs.push([i, local]);
      });
    });
    const group = new THREE.Group(); group.name = this.name;
    this.meshes = new Map();
    let tris = 0;
    for (const [key, g] of groups) {
      const im = new THREE.InstancedMesh(g.m.geometry, g.m.material, g.matrices.length);
      g.matrices.forEach((mx, j) => im.setMatrixAt(j, mx));
      g.refs.forEach(([i, local], j) => this.slots[i].push({ mesh: im, index: j, local }));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      // small things cast no shadow: they would hardly show, and the shadow pass costs per triangle
      const s = g.info.size, big = Math.max(s[0], s[1], s[2]) > 0.25;
      im.castShadow = big; im.receiveShadow = true;
      im.name = `${this.name}:${key.split('|')[0]}`;
      im.userData.model = g.info.file;
      group.add(im);
      this.meshes.set(key, im);
      const idx = g.m.geometry.index;
      tris += ((idx ? idx.count : g.m.geometry.attributes.position.count) / 3) * g.matrices.length;
    }
    this.group = group;
    this.tris = tris;
    return group;
  }

  // Copy i drawn at a new place and turn (from the physics engine).
  move(i, position, quaternion) {
    _m.compose(position, quaternion, _s.setScalar(1));
    for (const s of this.slots[i]) {
      s.mesh.setMatrixAt(s.index, _m.clone().multiply(s.local));
      s.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Every copy marked loose, for the physics engine: { i, model, part, position, quaternion,
  // parts, mass, friction, restitution, size }.
  bodies(idx = idxNow()) {
    const out = [];
    this.items.forEach((it, i) => {
      if (!it.loose) return;
      const d = physicsOf(idx[it.name], it.part);
      const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
      it.matrix.decompose(position, quaternion, scale);
      out.push(Object.assign({ i, part: it.part, position, quaternion }, d));
    });
    return out;
  }

  // The box each solid copy fills, as triangles in the world (for the player's collision).
  solidTriangles(idx = idxNow()) {
    const chunks = [];
    for (const it of this.items) {
      if (!it.solid) continue;
      const info = idx[it.name], p = it.part !== null && it.part !== undefined ? findPart(info, it.part) : null;
      const min = p ? p.min : info.min, max = p ? p.max : info.max, o = p ? partOffset(p) : [0, 0, 0];
      const g = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]).toNonIndexed();
      g.translate((min[0] + max[0]) / 2 - o[0], (min[1] + max[1]) / 2 - o[1], (min[2] + max[2]) / 2 - o[2]);
      g.applyMatrix4(it.matrix);
      chunks.push(new Float32Array(g.attributes.position.array));
    }
    return chunks;
  }

  // Into a zone being built: drawn with it, solid copies added to its collision, loose copies
  // listed in b.models (the physics engine picks them up from there).
  addTo(b) {
    const group = this.build();
    b.extras.push(group);
    for (const c of this.solidTriangles()) b.col.push(c);
    (b.models = b.models || []).push(this);
    return group;
  }

  // copies, different models, draw calls (one per model and material), triangles drawn
  stats() { return { copies: this.items.length, models: this.names().length, draws: this.meshes ? this.meshes.size : 0, tris: this.tris || 0 }; }
}
