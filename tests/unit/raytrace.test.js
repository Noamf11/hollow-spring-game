import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mapMaterial, materialKey, waterBlock, waterMaterials, rippleNormalData, RTScene, CHANGE, WATER_TRIS, RT_MAX_LAMPS, withRGBA } from '../../src/engine/raytrace/scene.js';
import { uniqueTextures } from '../../src/engine/raytrace.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const tex = () => new THREE.DataTexture(new Uint8Array(4), 1, 1);

// ---- materials ----------------------------------------------------------------------------------

test('a standard material is copied generically: color, roughness, metalness, maps, emissive', () => {
  const map = tex(), normalMap = tex(), roughnessMap = tex(), emissiveMap = tex();
  const src = new THREE.MeshStandardMaterial({ color: 0x804020, roughness: 0.42, metalness: 0.7, map, normalMap, roughnessMap,
    emissive: 0x112233, emissiveIntensity: 3, emissiveMap, side: THREE.DoubleSide, name: 'brass' });
  src.normalScale.set(0.5, -0.5);
  // a shader addition of our own (like patchStandard's): it must not reach the traced copy
  src.onBeforeCompile = () => {};
  const m = mapMaterial(src);
  assert.ok(m.isMeshPhysicalMaterial);
  assert.equal(m.color.getHex(), 0x804020);
  assert.equal(m.roughness, 0.42); assert.equal(m.metalness, 0.7);
  assert.equal(m.map, map); assert.equal(m.normalMap, normalMap); assert.equal(m.roughnessMap, roughnessMap);
  assert.equal(m.emissive.getHex(), 0x112233); assert.equal(m.emissiveIntensity, 3); assert.equal(m.emissiveMap, emissiveMap);
  assert.deepEqual(m.normalScale.toArray(), [0.5, -0.5]);
  assert.equal(m.side, THREE.DoubleSide); assert.equal(m.name, 'brass');
  assert.notEqual(m.onBeforeCompile, src.onBeforeCompile, 'custom shader code is dropped');
  assert.equal(m.castShadow, true); assert.equal(m.matte, false);
  // the copy owns its colors: changing the game material later does not change it by itself
  src.color.setHex(0xffffff);
  assert.equal(m.color.getHex(), 0x804020);
});

test('physical fields (glass) are copied; Lambert and Phong become rough physical materials', () => {
  const glass = mapMaterial(new THREE.MeshPhysicalMaterial({ transmission: 1, ior: 1.5, thickness: 0.01, roughness: 0.05 }));
  assert.equal(glass.transmission, 1); assert.equal(glass.ior, 1.5); assert.equal(glass.thickness, 0.01);
  const lam = mapMaterial(new THREE.MeshLambertMaterial({ color: 0x00ff00 }));
  assert.ok(lam.isMeshPhysicalMaterial); assert.equal(lam.roughness, 1); assert.equal(lam.color.getHex(), 0x00ff00);
  const shiny = mapMaterial(new THREE.MeshPhongMaterial({ shininess: 200 }));
  assert.ok(shiny.roughness < 0.2);
});

test('custom shaders are left out unless they describe a stand-in; userData.rt can switch a material off', () => {
  assert.equal(mapMaterial(new THREE.ShaderMaterial({ uniforms: {} })), null);
  assert.equal(mapMaterial(new THREE.MeshBasicMaterial()), null, 'unlit helpers are not part of the world');
  const off = new THREE.MeshStandardMaterial(); off.userData.rt = false;
  assert.equal(mapMaterial(off), null);
  const custom = new THREE.ShaderMaterial(); custom.userData.rt = { transmission: 1, roughness: 0.1 };
  const m = mapMaterial(custom);
  assert.ok(m.isMeshPhysicalMaterial); assert.equal(m.transmission, 1); assert.equal(m.roughness, 0.1);
  const tweak = new THREE.MeshStandardMaterial({ roughness: 0.8 }); tweak.userData.rt = { roughness: 0.2 };
  assert.equal(mapMaterial(tweak).roughness, 0.2, 'fields from userData.rt win');
});

test('stained glass becomes tinted, light-passing glass showing its region of the atlas', () => {
  const atlas = tex();
  const src = new THREE.ShaderMaterial({ uniforms: {
    tStain: { value: atlas }, uStyle: { value: 2 },
    uStainRegion: { value: [new THREE.Vector4(0, 0, 0.5, 1), new THREE.Vector4(0.5, 0.25, 1, 0.75)] },
  } });
  const cache = new Map();
  const m = mapMaterial(src, cache);
  assert.ok(m.isMeshPhysicalMaterial);
  assert.equal(m.transmission, 1); assert.equal(m.side, THREE.DoubleSide);
  assert.notEqual(m.map, atlas, 'a moved copy of the atlas, not the shared one');
  assert.equal(m.map.image, atlas.image);
  assert.deepEqual(m.map.offset.toArray(), [0.5, 0.25]); assert.deepEqual(m.map.repeat.toArray(), [0.5, 0.5]);
  assert.equal(mapMaterial(src, cache).map, m.map, 'the cache gives the same texture on a rebuild');
  assert.match(materialKey(src), /^stained:/);
});

test('materialKey changes with what changes the picture, and only then', () => {
  const m = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.5 });
  const k0 = materialKey(m);
  assert.equal(materialKey(m), k0);
  m.emissiveIntensity = 2; const k1 = materialKey(m); assert.notEqual(k1, k0);
  m.color.setHex(0x818181); assert.notEqual(materialKey(m), k1);
  m.needsUpdate = true; m.userData.foo = 1;
  const k2 = materialKey(m); assert.equal(materialKey(m), k2);
  const t = tex(); m.map = t; const k3 = materialKey(m); assert.notEqual(k3, k2);
  t.needsUpdate = true; assert.notEqual(materialKey(m), k3, 'a redrawn texture counts too');
});

test('uniqueTextures lists each picture once', () => {
  const a = tex(), b = tex();
  const m1 = new THREE.MeshPhysicalMaterial({ map: a, normalMap: b }), m2 = new THREE.MeshPhysicalMaterial({ map: a });
  const list = uniqueTextures([m1, m2, m1]);
  assert.equal(list.length, 2);
  assert.ok(list.includes(a) && list.includes(b));
});

// ---- the water stand-in -------------------------------------------------------------------------

const triangles = (g) => g.attributes.position.count / 3;
const ys = (g) => { const a = g.attributes.position.array, out = []; for (let i = 1; i < a.length; i += 3) out.push(a[i]); return out; };
const area = (g) => {
  const a = g.attributes.position.array, v = (i) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]);
  let s = 0;
  for (let i = 0; i < a.length; i += 9) s += v(i + 3).sub(v(i)).cross(v(i + 6).sub(v(i))).length() / 2;
  return s;
};

test('a flat pool is a closed block of 12 triangles: surface at the level, inside the walls', () => {
  const body = { x0: 0, x1: 4, z0: 0, z1: 2, floorY: -1, level: -0.2 };
  const { top, sides } = waterBlock(body, { inset: 0.01 });
  assert.equal(triangles(top) + triangles(sides), WATER_TRIS);
  assert.equal(triangles(top), 2);
  assert.ok(ys(top).every((y) => near(y, -0.2, 1e-6)), 'surface at the water level');
  assert.ok(near(area(top), 3.98 * 1.98, 1e-4), 'pulled in from the walls by the inset');
  const bb = sides.boundingBox;
  assert.ok(near(bb.min.y, -0.99, 1e-6) && near(bb.max.y, -0.2, 1e-6));
  assert.ok(bb.min.x > 0 && bb.max.x < 4 && bb.min.z > 0 && bb.max.z < 2, 'never touches the tiles');
  // every triangle faces out of the block: the surface's normals point up
  const n = top.attributes.normal.array;
  for (let i = 1; i < n.length; i += 3) assert.ok(n[i] > 0.99);
  // closed: the area of the sides and bottom adds up
  assert.ok(near(area(sides), 3.98 * 1.98 + 2 * (3.98 + 1.98) * 0.79, 1e-3));
});

test('a sloped pool is clipped where its floor rises out of the water; topology never changes', () => {
  const body = { x0: 0, x1: 10, z0: 0, z1: 2, floorY: -2, level: -0.5, slope: { axis: 'x', y0: -2, y1: 0 } };
  const geo = waterBlock(body, { inset: 0 });
  // floor at -2 + 0.2 x reaches the level -0.5 at x = 7.5
  const xs = []; const a = geo.top.attributes.position.array; for (let i = 0; i < a.length; i += 3) xs.push(a[i]);
  assert.ok(near(Math.max(...xs), 7.5, 1e-4), 'surface ends at the shore, x = ' + Math.max(...xs));
  const posTop = geo.top.attributes.position, posSides = geo.sides.attributes.position;
  // a new level only moves corners (so the path tracer refits rather than rebuilds)
  body.level = -1.5;
  const again = waterBlock(body, { inset: 0, target: geo });
  assert.equal(again.top, geo.top); assert.equal(geo.top.attributes.position, posTop); assert.equal(geo.sides.attributes.position, posSides);
  assert.equal(triangles(geo.top) + triangles(geo.sides), WATER_TRIS);
  const xs2 = []; for (let i = 0; i < a.length; i += 3) xs2.push(a[i]);
  assert.ok(near(Math.max(...xs2), 2.5, 1e-4));
  // dry: everything shrinks to nothing, still 12 triangles
  body.level = -3;
  waterBlock(body, { inset: 0, target: geo });
  assert.equal(area(geo.top) + area(geo.sides), 0);
  // a slope along z works the same way
  const bz = { x0: 0, x1: 2, z0: 0, z1: 10, floorY: -2, level: -0.5, slope: { axis: 'z', y0: 0, y1: -2 } };
  const gz = waterBlock(bz, { inset: 0 });
  const zs = []; const az = gz.top.attributes.position.array; for (let i = 2; i < az.length; i += 3) zs.push(az[i]);
  assert.ok(near(Math.min(...zs), 2.5, 1e-4) && near(Math.max(...zs), 10, 1e-4));
});

test('the water substitute: physical transmission, IOR 1.33, low roughness, ripples, murk as attenuation', () => {
  const ripples = tex();
  const absorb = [0.46, 0.11, 0.085];
  const [top, side] = waterMaterials(absorb, ripples);
  for (const m of [top, side]) {
    assert.ok(m.isMeshPhysicalMaterial);
    assert.equal(m.transmission, 1);
    assert.equal(m.attenuationDistance, 1);
    assert.ok(near(m.attenuationColor.r, Math.exp(-0.46)) && near(m.attenuationColor.g, Math.exp(-0.11)) && near(m.attenuationColor.b, Math.exp(-0.085)),
      'what is left of each color after one metre');
    assert.equal(m.side, THREE.DoubleSide);
  }
  assert.equal(top.ior, 1.33); assert.ok(top.roughness <= 0.05); assert.equal(top.normalMap, ripples);
  assert.equal(side.ior, 1, 'the sides only hold the water in');
  // murkier water: the same materials, updated in place
  const again = waterMaterials([2, 1, 0.5], ripples, { mats: [top, side] });
  assert.equal(again[0], top);
  assert.ok(near(top.attenuationColor.r, Math.exp(-2)));
});

test('the ripple normal map is a valid, gentle, seamless normal map', () => {
  const n = 16, slope = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = (j * n + i) * 4;
    slope[p] = Math.round((Math.sin(i / n * Math.PI * 2) * 0.5 + 0.5) * 255);
    slope[p + 1] = Math.round((Math.cos(j / n * Math.PI * 2) * 0.5 + 0.5) * 255);
    slope[p + 3] = 255;
  }
  const size = 32, d = rippleNormalData(slope, n, size, 0.05);
  assert.equal(d.length, size * size * 4);
  for (let p = 0; p < d.length; p += 4) {
    const x = d[p] / 127.5 - 1, y = d[p + 1] / 127.5 - 1, z = d[p + 2] / 127.5 - 1;
    assert.ok(z > 0.99, 'gentle: nearly straight up');
    assert.ok(near(Math.hypot(x, y, z), 1, 0.02));
  }
  // the left and right edges continue each other (no seam where the tile repeats)
  for (let j = 0; j < size; j++) {
    const l = d[(j * size) * 4], r = d[(j * size + size - 1) * 4];
    assert.ok(Math.abs(l - r) <= 3);
  }
});

// ---- the scene and what makes it start over ----------------------------------------------------

function world() {
  const scene = new THREE.Scene();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const stone = new THREE.MeshStandardMaterial({ name: 'stone', color: 0x888888 });
  const wall = new THREE.Mesh(box, stone); wall.name = 'wall';
  const crate = new THREE.Mesh(box, stone); crate.name = 'crate'; crate.position.set(2, 0, 0);
  const two = new THREE.Mesh(box.clone(), [stone, new THREE.MeshStandardMaterial({ name: 'tile' })]); two.name = 'two';
  two.geometry.clearGroups(); two.geometry.addGroup(0, 18, 0); two.geometry.addGroup(18, 18, 1);
  const leaves = new THREE.InstancedMesh(box, stone, 3); leaves.name = 'leaves';
  for (let i = 0; i < 3; i++) leaves.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i, 5, 0));
  const helper = new THREE.Mesh(box, new THREE.MeshBasicMaterial()); helper.name = 'helper';
  const detail = new THREE.Mesh(box, stone); detail.name = 'detail'; detail.layers.set(3);
  const probeOnly = new THREE.Mesh(box, stone); probeOnly.name = 'probeOnly'; probeOnly.layers.set(2);
  const globe = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ name: 'globeOff' })); globe.name = 'globe'; globe.position.set(0, 3, 0);
  const sky = new THREE.Mesh(box, stone); sky.name = 'sky';
  const far = new THREE.Group(); far.visible = false; far.add(new THREE.Mesh(box, stone));
  scene.add(wall, crate, two, leaves, helper, detail, probeOnly, globe, sky, far);
  scene.updateMatrixWorld(true);
  const lamp = { mesh: globe, level: 0, pos: new THREE.Vector3(0, 3, 0), color: new THREE.Color(1, 0.8, 0.6), power: 30, range: 12,
    onMat: new THREE.MeshStandardMaterial({ name: 'globeOn', emissive: 0xffffff }) };
  const env = { sky, time: 0.5, sun: new THREE.DirectionalLight(0xffeedd, 2), sunDir: new THREE.Vector3(0.3, 0.8, 0.2).normalize() };
  const body = { id: 'pool', x0: -3, x1: 3, z0: 2, z1: 6, floorY: -1, level: -0.1, murk: 0.2, warm: false, _absorb: [0.4, 0.1, 0.08] };
  const game = { scene, env, world: { zones: new Map(), lamps: [lamp] }, water: { bodies: [body] }, player: null, mats: { lampOn: { emissiveIntensity: 9 } } };
  return { game, scene, wall, crate, two, leaves, globe, lamp, body, stone, env };
}

const frames = (rts, n) => { let ch = 0; for (let i = 0; i < n; i++) ch |= rts.check(); return ch; };

test('the traced scene: one proxy per mesh, per instance and per material group; helpers, sky and other passes left out', () => {
  const W = world(), rts = new RTScene(W.game).build();
  const names = rts.root.children.map((p) => p.name).sort();
  assert.deepEqual(names, ['crate', 'detail', 'globe', 'leaves#0', 'leaves#1', 'leaves#2', 'rt-water:pool', 'rt-water:pool:sides', 'two/0', 'two/1', 'wall'].sort());
  const leaf = rts.root.children.find((p) => p.name === 'leaves#2');
  assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(leaf.matrixWorld).toArray(), [2, 5, 0]);
  // each part of a mesh with two materials gets its own material (the path tracer allows one per mesh)
  const p0 = rts.root.children.find((p) => p.name === 'two/0'), p1 = rts.root.children.find((p) => p.name === 'two/1');
  assert.equal(p0.material.name, 'stone'); assert.equal(p1.material.name, 'tile');
  assert.equal(p0.geometry.index.count, 18); assert.equal(p1.geometry.index.count, 18);
  // the same game material gives one traced material
  const wall = rts.root.children.find((p) => p.name === 'wall'), crate = rts.root.children.find((p) => p.name === 'crate');
  assert.equal(wall.material, crate.material);
  // the game's own objects are not touched
  assert.equal(W.wall.material, W.stone); assert.equal(W.wall.parent, W.scene);
  // the light of an unlit lamp's globe is not in the way of anything
  assert.equal(rts.root.children.find((p) => p.name === 'globe').material.castShadow, false);
});

test('nothing changed: nothing to do; a move restarts the picture without a rebuild', () => {
  const W = world(), rts = new RTScene(W.game).build();
  assert.equal(frames(rts, 5), 0);
  assert.equal(rts.sync(), 0);
  W.crate.position.x += 0.5; W.scene.updateMatrixWorld(true);
  const ch = rts.check();
  assert.equal(ch & CHANGE.TRANSFORM, CHANGE.TRANSFORM);
  assert.equal(ch & CHANGE.GEOMETRY, 0);
  const s = rts.sync();
  assert.equal(s, CHANGE.TRANSFORM, 'only the transform: the search tree is refitted, not rebuilt');
  const crate = rts.root.children.find((p) => p.name === 'crate');
  assert.ok(near(crate.matrixWorld.elements[12], 2.5));
  assert.equal(rts.sync(), 0);
});

test('a token picked up (hidden) shrinks to nothing: a refit, not a rebuild', () => {
  const W = world(), rts = new RTScene(W.game).build();
  W.crate.visible = false;
  assert.equal(rts.structureChanged(), false);
  assert.equal(rts.check() & CHANGE.TRANSFORM, CHANGE.TRANSFORM);
  assert.equal(rts.sync(), CHANGE.TRANSFORM);
  const crate = rts.root.children.find((p) => p.name === 'crate');
  assert.equal(crate.matrixWorld.determinant(), 0);
});

test('a new mesh, or a new instance count, means a rebuild', () => {
  const W = world(), rts = new RTScene(W.game).build();
  W.scene.add(new THREE.Mesh(new THREE.BoxGeometry(), W.stone)); W.scene.updateMatrixWorld(true);
  assert.equal(rts.structureChanged(), true);
  assert.equal(rts.sync() & CHANGE.GEOMETRY, CHANGE.GEOMETRY);
  assert.equal(rts.structureChanged(), false);
  W.leaves.count = 2;
  assert.equal(rts.structureChanged(), true);
  assert.equal(rts.sync() & CHANGE.GEOMETRY, CHANGE.GEOMETRY);
  assert.equal(rts.root.children.filter((p) => p.name.startsWith('leaves#')).length, 2);
});

test('a material change updates the traced copy in place', () => {
  const W = world(), rts = new RTScene(W.game).build();
  const wall = rts.root.children.find((p) => p.name === 'wall'), before = wall.material;
  W.stone.color.setHex(0x223344);
  assert.equal(rts.check() & CHANGE.MATERIAL, CHANGE.MATERIAL);
  assert.equal(rts.sync() & CHANGE.MATERIAL, CHANGE.MATERIAL);
  assert.equal(wall.material, before, 'the same traced material, so every proxy that shares it follows');
  assert.equal(wall.material.color.getHex(), 0x223344);
  assert.equal(rts.check(), 0);
});

test('switching a lamp on lights the picture: its globe glows and a light appears', () => {
  const W = world(), rts = new RTScene(W.game).build();
  assert.equal(rts.makeLights(new THREE.Vector3()).filter((l) => l.isPointLight).length, 0);
  W.lamp.level = 1;
  const ch = rts.check();
  assert.equal(ch & CHANGE.LIGHTS, CHANGE.LIGHTS);
  assert.equal(ch & CHANGE.MATERIAL, CHANGE.MATERIAL);
  assert.equal(ch & CHANGE.GEOMETRY, 0);
  rts.sync();
  const globe = rts.root.children.find((p) => p.name === 'globe');
  assert.equal(globe.material.emissiveIntensity, 9);
  assert.equal(globe.material.castShadow, false, 'the light inside it gets out');
  const lights = rts.makeLights(new THREE.Vector3());
  const lampLight = lights.find((l) => l.isPointLight);
  assert.ok(lampLight); assert.equal(lampLight.intensity, 30); assert.deepEqual(lampLight.position.toArray(), [0, 3, 0]);
  assert.ok(lights.find((l) => l.isDirectionalLight), 'and the sun');
  // dimming: a new level is a change too
  W.lamp.level = 0.5;
  assert.equal(rts.check() & CHANGE.LIGHTS, CHANGE.LIGHTS);
});

test('at most RT_MAX_LAMPS lamps, the strongest first', () => {
  const W = world();
  for (let i = 0; i < RT_MAX_LAMPS + 6; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); W.scene.add(m);
    W.game.world.lamps.push({ mesh: m, level: 1, pos: new THREE.Vector3(i * 3, 3, 0), color: new THREE.Color(1, 1, 1), power: 30, range: 12 });
  }
  const rts = new RTScene(W.game).build();
  const lit = rts.litLamps(new THREE.Vector3(0, 0, 0));
  assert.equal(lit.length, RT_MAX_LAMPS);
  assert.ok(lit[0].pos.x < lit[lit.length - 1].pos.x, 'nearest first');
});

test('the sun moving, or the sky changing, restarts the picture', () => {
  const W = world(), rts = new RTScene(W.game).build();
  W.env.sunDir.set(0, 1, 0);
  assert.equal(rts.check() & CHANGE.LIGHTS, CHANGE.LIGHTS);
  rts.sync();
  W.env.time = 0.6;
  assert.equal(rts.check() & CHANGE.SKY, CHANGE.SKY);
  assert.equal(rts.sync() & CHANGE.SKY, CHANGE.SKY);
  assert.equal(rts.check(), 0);
});

test('water: a new level moves the block (refit), new murk changes its material', () => {
  const W = world(), rts = new RTScene(W.game).build();
  W.body.level = -0.4;
  let ch = rts.check();
  assert.equal(ch & CHANGE.TRANSFORM, CHANGE.TRANSFORM); assert.equal(ch & (CHANGE.GEOMETRY | CHANGE.MATERIAL), 0);
  rts.sync();
  const top = rts.root.children.find((p) => p.name === 'rt-water:pool');
  assert.ok(near(top.geometry.boundingBox.max.y, -0.4, 1e-6));
  W.body.murk = 0.9;
  ch = rts.check();
  assert.equal(ch & CHANGE.MATERIAL, CHANGE.MATERIAL);
  // drained: the block disappears without a rebuild
  rts.sync();
  W.body.emptyLevel = -1; W.body.level = -1;
  assert.equal(rts.check() & CHANGE.TRANSFORM, CHANGE.TRANSFORM);
  assert.equal(rts.sync() & CHANGE.GEOMETRY, 0);
  assert.equal(top.matrixWorld.determinant(), 0);
});

test('restless things (drifting leaves) stop restarting the picture, and count again once settled', () => {
  const W = world(), rts = new RTScene(W.game).build();
  const m = new THREE.Matrix4();
  const drift = (t) => { for (let i = 0; i < 3; i++) W.leaves.setMatrixAt(i, m.makeTranslation(i + t * 0.01, 5, 0)); W.leaves.instanceMatrix.needsUpdate = true; };
  let restarts = 0;
  for (let f = 0; f < 120; f++) { drift(f); if (rts.check() & CHANGE.TRANSFORM) restarts++; }
  assert.ok(restarts <= 20, 'restarts while drifting: ' + restarts);
  // the drift stops; after a while the leaves are traced where they came to rest (once)
  let later = 0;
  for (let f = 0; f < 100; f++) if (rts.check() & CHANGE.TRANSFORM) later++;
  assert.equal(later, 1);
  rts.sync();
  assert.equal(frames(rts, 10), 0);
  // a single nudge after settling counts again at once
  drift(500);
  assert.equal(rts.check() & CHANGE.TRANSFORM, CHANGE.TRANSFORM);
});

test('vertex colors reach the path tracer as four numbers (its merge breaks three-number ones)', () => {
  const geo = new THREE.BoxGeometry().toNonIndexed();
  const n = geo.attributes.position.count, col = new Float32Array(n * 3).fill(0.5);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const g = withRGBA(geo);
  assert.notEqual(g, geo, 'a copy: the drawn geometry is not touched');
  assert.equal(geo.attributes.color.itemSize, 3);
  assert.equal(g.attributes.color.itemSize, 4);
  assert.deepEqual([...g.attributes.color.array.slice(0, 4)], [0.5, 0.5, 0.5, 1]);
  assert.equal(g.attributes.position, geo.attributes.position, 'the rest is shared, not copied');
  assert.equal(withRGBA(geo), g, 'made once');
  col.fill(0.25); geo.attributes.color.needsUpdate = true;
  assert.equal(withRGBA(geo).attributes.color.array[0], 0.25, 'and redone when the colors change');
  const plain = new THREE.BoxGeometry();
  assert.equal(withRGBA(plain), plain);
  // the scene uses it for its proxies
  const scene = new THREE.Scene(), m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true }));
  scene.add(m); scene.updateMatrixWorld(true);
  const rts = new RTScene({ scene, env: null, world: { zones: new Map(), lamps: [] }, water: null, player: null, mats: {} }).build();
  assert.equal(rts.root.children[0].geometry.attributes.color.itemSize, 4);
});

// ---- switching itself off, and back on ----------------------------------------------------------

test('after switching itself off (no graphics card), choosing ray tracing in Settings prepares afresh', async () => {
  const { RayTrace } = await import('../../src/engine/raytrace.js');
  const gl = { getExtension: () => null, getParameter: () => 'ANGLE (Google, Vulkan (SwiftShader Device))', RENDERER: 0 };
  const settings = { raytrace: 'still', rtAuto: true };
  const game = {
    settings, started: true, paused: false,
    renderer: { capabilities: { isWebGL2: true }, extensions: { get: () => ({}), has: () => true }, getContext: () => gl },
    applySettings(p) { Object.assign(settings, p); },
    ui: { toast() {}, hud: {} },
  };
  const rt = new RayTrace(game);
  await rt.prepare();
  assert.equal(settings.raytrace, 'off');
  assert.equal(settings.rtAuto, false);
  assert.equal(rt.state, 'idle');
  assert.equal(rt._ready, null, 'nothing kept from the attempt that was switched off');
  // the player turns it back on: the next prepare really starts (it gets as far as loading the library)
  settings.raytrace = 'still';
  const again = rt.prepare();
  assert.notEqual(rt.state, 'idle');
  await again.catch(() => {});
});
