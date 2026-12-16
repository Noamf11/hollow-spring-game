// Checks of the CC0 models (assets/models, made by tools/cc0/models.py) and of the kit that
// places them (src/world/kit/models.js): the index tells the truth about every file, each file is
// what the hosted page can load (WebP, quantized, nothing outside itself), the physics shapes fit
// their models, the whole set stays in budget, and copies are instanced. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { FEEL, unpackGLB, useIndex, useTemplate, templateFrom, physicsOf, findPart, partOffset, ModelSet } from '../../src/world/kit/models.js';
import { ZoneBuilder } from '../../src/world/kit/builder.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(root, 'assets/models');
const INDEX = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'));
const ENTRIES = Object.entries(INDEX).filter(([k]) => k !== '_about');
const BUDGET = 16e6;   // bytes, every model together (the hosted page carries them all)

// the GLB's own bytes, out of the packed JSON the page ships (see unpackGLB in models.js)
const glbBytes = (file) => Buffer.from(unpackGLB(JSON.parse(fs.readFileSync(file, 'utf8'))));
function glbJson(file) {
  const b = glbBytes(file);
  assert.equal(b.toString('latin1', 0, 4), 'glTF', `${file}: not a GLB`);
  assert.equal(b.readUInt32LE(4), 2);
  assert.equal(b.readUInt32LE(8), b.length, `${file}: length in header`);
  const n = b.readUInt32LE(12);
  assert.equal(b.toString('latin1', 16, 20), 'JSON');
  return JSON.parse(b.toString('utf8', 20, 20 + n));
}
const inBox = (p, min, max, tol) => p.every((v, i) => v >= min[i] - tol && v <= max[i] + tol);

test('the model index matches the files, and the files fit the budget', () => {
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.glb.json')).sort();
  assert.deepEqual(files, ENTRIES.map(([, e]) => e.file).sort(), 'a GLB without an index entry, or the other way round');
  assert.ok(ENTRIES.length >= 60, `only ${ENTRIES.length} models`);
  let total = 0;
  for (const [name, e] of ENTRIES) {
    assert.equal(e.file, name + '.glb.json');
    const bytes = glbBytes(path.join(DIR, e.file)).length;
    assert.equal(e.bytes, bytes, `${name}: index says ${e.bytes} bytes`);
    total += bytes;
    assert.ok(bytes < 1.2e6, `${name}: ${bytes} bytes is a lot for one thing`);
    assert.ok(FEEL[e.kind], `${name}: kind ${e.kind} has no friction / bounce in FEEL`);
    // from Poly Haven, or (a model made from a photo) the photo's own page, with where it is from
    if (e.source) { assert.match(e.page, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/); assert.ok(e.licence, `${name}: no licence`); }
    else assert.match(e.page, /^https:\/\/polyhaven\.com\/a\//);
  }
  assert.ok(total <= BUDGET, `models take ${(total / 1e6).toFixed(2)} MB (budget ${BUDGET / 1e6} MB)`);
});

test('every model file loads on the hosted page as it is: WebP, quantized, nothing outside itself', () => {
  for (const [name, e] of ENTRIES) {
    const j = glbJson(path.join(DIR, e.file));
    for (const im of j.images || []) {
      assert.equal(im.mimeType, 'image/webp', `${name}: picture not WebP`);
      assert.equal(im.uri, undefined, `${name}: picture outside the file`);
    }
    for (const bf of j.buffers || []) assert.equal(bf.uri, undefined, `${name}: data outside the file`);
    assert.ok((j.extensionsUsed || []).includes('KHR_mesh_quantization'), `${name}: not quantized`);
    // only extensions three.js reads without a decoder of its own
    for (const x of j.extensionsRequired || []) assert.ok(['KHR_mesh_quantization', 'EXT_texture_webp', 'KHR_texture_transform'].includes(x), `${name}: needs ${x}`);
    // the triangles the index promises, and how many draw calls one copy costs
    let tris = 0, draws = 0;
    for (const m of j.meshes) for (const p of m.primitives) { tris += j.accessors[p.indices].count / 3; draws++; }
    assert.equal(tris, e.tris, `${name}: triangles`);
    assert.equal(draws, e.draws, `${name}: draws`);
    // one thing: at most 16 000 triangles. A set (twenty books) may have more in all, as long as
    // each of its objects is light: a zone places them one by one, a few at a time.
    const each = e.parts ? e.tris / e.parts.length : e.tris;
    assert.ok(each <= (e.parts ? 4000 : 16000) && e.tris <= 24000, `${name}: ${e.tris} triangles`);
  }
});

test('every model stands on the floor, centred, at a believable size', () => {
  for (const [name, e] of ENTRIES) {
    assert.ok(Math.abs(e.min[1]) < 0.003, `${name}: lowest point at ${e.min[1]} m`);
    assert.ok(Math.abs(e.min[0] + e.max[0]) < 0.01 && Math.abs(e.min[2] + e.max[2]) < 0.01, `${name}: footprint not centred`);
    e.size.forEach((s, i) => assert.ok(Math.abs(s - (e.max[i] - e.min[i])) < 0.002, `${name}: size`));
    const big = Math.max(...e.size);
    const car = e.kind === 'car';      // the only things here longer than 3 m and heavier than 200 kg
    assert.ok(big > 0.04 && big < (car ? 5.6 : 3), `${name}: ${big} m across`);
    assert.ok(e.mass > 0 && e.mass < (car ? 2500 : 200), `${name}: mass ${e.mass}`);
    if (car) assert.ok(big > 3.2 && e.size[1] > 1.2 && e.size[1] < 2.4, `${name}: not the size of a car (${e.size})`);
  }
  // a few things whose size everyone knows
  const h = (n) => INDEX[n].size[1];
  assert.ok(h('dining_chair_02') > 0.75 && h('dining_chair_02') < 1.1);
  assert.ok(h('vintage_grandfather_clock_01') > 1.8 && h('vintage_grandfather_clock_01') < 2.4);
  assert.ok(h('wine_bottles_01') > 0.25 && h('wine_bottles_01') < 0.4);
});

test('physics shapes fit their models, and the objects of a set share out its mass', () => {
  const checkShape = (name, s, min, max) => {
    if (s.hull) {
      assert.ok(s.hull.length >= 12 && s.hull.length % 3 === 0, `${name}: hull points`);
      for (let i = 0; i < s.hull.length; i += 3) assert.ok(inBox(s.hull.slice(i, i + 3), min, max, 0.003), `${name}: hull point outside the model`);
      // and it reaches the model's extremes (a hull that hugs it)
      for (let a = 0; a < 3; a++) {
        const vs = s.hull.filter((_, i) => i % 3 === a);
        assert.ok(Math.min(...vs) - min[a] < 0.01 && max[a] - Math.max(...vs) < 0.01, `${name}: hull falls short on axis ${a}`);
      }
    } else {
      assert.equal(s.box.length, 3); assert.equal(s.at.length, 3);
      s.box.forEach((h, i) => { assert.ok(h > 0); assert.ok(Math.abs(s.at[i] - h - min[i]) < 0.002 && Math.abs(s.at[i] + h - max[i]) < 0.002, `${name}: box`); });
    }
  };
  for (const [name, e] of ENTRIES) {
    checkShape(name, e.physics, e.min, e.max);
    if (!e.parts) continue;
    assert.ok(e.parts.length >= 2, `${name}: a set of one`);
    let mass = 0;
    for (const p of e.parts) {
      assert.ok(Array.isArray(p.nodes) && p.nodes.length >= 1, `${name}/${p.name}: nodes`);
      assert.ok(inBox(p.min, e.min, e.max, 0.003) && inBox(p.max, e.min, e.max, 0.003), `${name}/${p.name}: outside its set`);
      checkShape(`${name}/${p.name}`, p.physics, p.min, p.max);
      mass += p.mass;
    }
    assert.ok(Math.abs(mass - e.mass) < 0.01 * e.mass + 0.01, `${name}: parts weigh ${mass}, the set ${e.mass}`);
  }
});

test('physicsOf: a shape in the frame the copy is placed with (an object of a set: its own footprint)', () => {
  useIndex(INDEX);
  const e = INDEX.wine_bottles_01;
  const whole = physicsOf(e);
  assert.equal(whole.name, 'wine_bottles_01'); assert.equal(whole.model, 'wine_bottles_01');
  assert.equal(whole.mass, e.mass);
  const [fr, re] = FEEL[e.kind];
  assert.equal(whole.friction, fr); assert.equal(whole.restitution, re);
  const p = findPart(e, 'champagne');
  assert.equal(findPart(e, p.name), p); assert.equal(findPart(e, e.parts.indexOf(p)), p);
  assert.throws(() => findPart(e, 'lemonade'), /no part called/);
  const d = physicsOf(e, 'champagne');
  assert.equal(d.mass, p.mass);
  const s = d.parts[0];
  const pts = s.hull ? Array.from({ length: s.hull.length / 3 }, (_, i) => s.hull.slice(i * 3, i * 3 + 3)) : [[s.at[0] - s.box[0], s.at[1] - s.box[1], s.at[2] - s.box[2]], [s.at[0] + s.box[0], s.at[1] + s.box[1], s.at[2] + s.box[2]]];
  const lo = [0, 1, 2].map((a) => Math.min(...pts.map((q) => q[a]))), hi = [0, 1, 2].map((a) => Math.max(...pts.map((q) => q[a])));
  assert.ok(Math.abs(lo[1]) < 0.005, 'a bottle stands on its own floor');
  assert.ok(Math.abs(lo[0] + hi[0]) < 0.01 && Math.abs(lo[2] + hi[2]) < 0.01, 'centred on its own footprint');
  assert.deepEqual(partOffset(p), [(p.min[0] + p.max[0]) / 2, p.min[1], (p.min[2] + p.max[2]) / 2]);
});

// ---------------------------------------------------------------- placing copies (no files, no GPU)

// A made-up set in the shape GLTFLoader gives: two objects at the top of the scene (one of two
// pieces), three materials, and the loader's map from objects back to glTF nodes.
function fakeSet() {
  const scene = new THREE.Group(), associations = new Map();
  const red = new THREE.MeshStandardMaterial({ name: 'red' }), blue = new THREE.MeshStandardMaterial({ name: 'blue' });
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 0.2).translate(0, 0.2, 0), red); a.position.x = -0.3;
  const b = new THREE.Group(); b.position.x = 0.3;
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(0, 0.1, 0), red);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1).translate(0, 0.25, 0), blue);
  b.add(b1, b2); scene.add(a, b);
  associations.set(a, { nodes: 0 }); associations.set(b, { nodes: 1 });
  const info = {
    file: 'fake_set.glb', id: 'fake_set', kind: 'bar', mass: 3, min: [-0.4, 0, -0.1], max: [0.4, 0.4, 0.1], size: [0.8, 0.4, 0.2],
    physics: { box: [0.4, 0.2, 0.1], at: [0, 0.2, 0] },
    parts: [
      { name: 'fake_set_tall', nodes: [0], min: [-0.4, 0, -0.1], max: [-0.2, 0.4, 0.1], mass: 2, physics: { box: [0.1, 0.2, 0.1], at: [-0.3, 0.2, 0] } },
      { name: 'fake_set_short', nodes: [1], min: [0.2, 0, -0.1], max: [0.4, 0.3, 0.1], mass: 1, physics: { hull: [0.2, 0, -0.1, 0.4, 0, -0.1, 0.3, 0.3, 0.1, 0.2, 0.2, 0.1] } },
    ],
  };
  return templateFrom('fake_set', info, { scene, parser: { associations } });
}
function fakeChair() {
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.5).translate(0, 0.45, 0), new THREE.MeshStandardMaterial()));
  const info = { file: 'fake_chair.glb', id: 'fake_chair', kind: 'chair', mass: 7, min: [-0.25, 0, -0.25], max: [0.25, 0.9, 0.25], size: [0.5, 0.9, 0.5], physics: { box: [0.25, 0.45, 0.25], at: [0, 0.45, 0] } };
  return templateFrom('fake_chair', info, { scene, parser: { associations: new Map() } });
}

test('templates: meshes know their object; a set is also joined per material; materials are patched', () => {
  const t = fakeSet();
  assert.equal(t.meshes.length, 3);
  assert.deepEqual(t.meshes.map((m) => m.part), ['fake_set_tall', 'fake_set_short', 'fake_set_short']);
  for (const m of t.meshes) assert.equal(typeof m.material.onBeforeCompile, 'function', 'through patchStandard');
  assert.equal(t.joined.length, 2, 'one piece per material');
  const red = t.joined.find((m) => m.material.name === 'red');
  red.geometry.computeBoundingBox();
  const bb = red.geometry.boundingBox;
  assert.ok(Math.abs(bb.min.x - -0.4) < 1e-6 && Math.abs(bb.max.x - 0.4) < 1e-6, 'both red pieces, where they sit in the file');
  assert.equal(fakeChair().joined, null, 'a single object needs no joining');
});

test('ModelSet: copies are instanced, objects of a set placed on their own footprint, bodies listed', () => {
  const T = { fake_set: fakeSet(), fake_chair: fakeChair() };
  useTemplate(T.fake_set); useTemplate(T.fake_chair);
  useIndex({ fake_set: T.fake_set.info, fake_chair: T.fake_chair.info });
  const set = new ModelSet({ name: 'room' });
  for (let i = 0; i < 5; i++) set.add('fake_chair', i, 0, -2, { rotY: i, solid: i === 0, loose: i > 0 });
  set.add('fake_set', 0, 1, 0, {});                                    // whole: from the joined pieces
  set.add('fake_set', 2, 1, 0, { part: 'short', loose: true });       // one object of it
  assert.deepEqual(set.names(), ['fake_chair', 'fake_set']);
  const group = set.build();
  const ims = group.children;
  assert.ok(ims.every((m) => m.isInstancedMesh));
  const chair = ims.filter((m) => m.name === 'room:fake_chair');
  assert.equal(chair.length, 1); assert.equal(chair[0].count, 5);
  // the set: 2 joined pieces for the whole copy + 2 meshes of its short object
  assert.equal(ims.filter((m) => m.name === 'room:fake_set').length, 4);
  assert.deepEqual(set.stats(), { copies: 7, models: 2, draws: 5, tris: set.tris });
  assert.equal(set.tris, 5 * 12 + 3 * 12 + 2 * 12);
  // the short object stands with its own footprint's middle at (2, 1, 0)
  const short = set.slots[6].map((s) => s.mesh);
  assert.equal(short.length, 2);
  const bb = new THREE.Box3();
  for (const m of short) { const mx = new THREE.Matrix4(); m.getMatrixAt(0, mx); const g = m.geometry.clone().applyMatrix4(mx); g.computeBoundingBox(); bb.union(g.boundingBox); }
  assert.ok(Math.abs((bb.min.x + bb.max.x) / 2 - 2) < 1e-6 && Math.abs(bb.min.y - 1) < 1e-6 && Math.abs(bb.max.y - 1.3) < 1e-6, `short object at ${bb.min.toArray()} .. ${bb.max.toArray()}`);
  // bodies: the loose copies, with their place, turn, shape and feel
  const bodies = set.bodies();
  assert.equal(bodies.length, 5);
  const b6 = bodies.find((x) => x.i === 6);
  assert.equal(b6.name, 'fake_set_short'); assert.equal(b6.mass, 1);
  assert.deepEqual(b6.position.toArray(), [2, 1, 0]);
  assert.ok(b6.parts[0].hull);
  const b1 = bodies.find((x) => x.i === 1);
  assert.ok(Math.abs(new THREE.Euler().setFromQuaternion(b1.quaternion).y - 1) < 1e-6);
  assert.deepEqual(b1.parts[0], { box: [0.25, 0.45, 0.25], at: [0, 0.45, 0] });
  // the physics moves copy 6: its two meshes follow
  set.move(6, new THREE.Vector3(5, 0, 5), new THREE.Quaternion());
  const p = new THREE.Vector3(), mx = new THREE.Matrix4();
  for (const m of short) { m.getMatrixAt(0, mx); p.setFromMatrixPosition(mx); assert.ok(Math.abs(p.x - 5) < 0.31 && Math.abs(p.z - 5) < 1e-6); }
  // solid copies become collision triangles: one box
  const tri = set.solidTriangles();
  assert.equal(tri.length, 1); assert.equal(tri[0].length, 36 * 3);
  const ys = tri[0].filter((_, i) => i % 3 === 1);
  assert.ok(Math.abs(Math.min(...ys)) < 1e-6); assert.ok(Math.abs(Math.max(...ys) - 0.9) < 1e-6);
  assert.throws(() => set.add('fake_chair', 0, 0, 0), /after build/);
});

test('ModelSet.addTo: drawn with the zone, solid in its collision, listed for the physics', () => {
  const T = { fake_chair: fakeChair() };
  useTemplate(T.fake_chair); useIndex({ fake_chair: T.fake_chair.info });
  const mats = new Proxy({}, { get(t, k) { if (typeof k !== 'string') return undefined; if (!t[k]) { const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1; t[k] = m; } return t[k]; } });
  const b = new ZoneBuilder('z', mats);
  b.box(-5, -0.2, -5, 5, 0, 5, 'stone');
  const set = new ModelSet();
  set.add('fake_chair', 1, 0, 1, { solid: true, loose: true });
  set.addTo(b);
  const zone = b.build();
  assert.equal(zone.models.length, 1);
  assert.equal(zone.models[0].bodies().length, 1);
  assert.ok(zone.group.getObjectByName('models:fake_chair'));
  // the chair's box is in the zone's collision: a ray down onto it stops at its seat height
  const ray = new THREE.Ray(new THREE.Vector3(1, 3, 1), new THREE.Vector3(0, -1, 0));
  const hit = zone.bvh.raycastFirst(ray, THREE.DoubleSide);
  assert.ok(hit && Math.abs(hit.point.y - 0.9) < 1e-4, `hit at ${hit && hit.point.y}`);
});

test('every model has a line in assets/SOURCES.md', () => {
  const src = fs.readFileSync(path.join(root, 'assets/SOURCES.md'), 'utf8');
  for (const [, e] of ENTRIES) assert.ok(src.includes('`assets/models/' + e.file + '`'), `${e.file} missing from SOURCES.md`);
  assert.ok(src.includes('assets/models/index.json'), 'index.json missing from SOURCES.md');
});
