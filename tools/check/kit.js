// A test page for the wear kit and the CC0 models. Not part of the game and not published.
//   node tools/serve.js 8215   then   http://127.0.0.1:8215/tools/check/kit.html?q=high&w=1280&h=720
//   node tools/check/kit-shots.js --port 8215   takes the pictures (see there)
//
// It builds, with the same kit the zones use:
//   - a plastered room corner: a landing, an arched window, a flooded basin, every kind of wear
//     (flood lines, dust, algae, grime round the room, streaks under the sill and the cornice,
//     cracks with fallen plaster, damp with salt, moss at the water line, worn walking lines),
//     and a few models left behind in it;
//   - a showroom further east with every model of assets/models at its real size, in rows.
// It draws only when asked (window.__check.shot), so a test can photograph it bookmark by bookmark.
import * as THREE from 'three';
import { GU, patchStandard, setWear } from '../../src/engine/materials.js';
import { loadSurfaces, photoMaterial, loadSky } from '../../src/engine/textures/photo.js';
import { noiseData } from '../../src/engine/textures/ornate.js';
import { makeQuality } from '../../src/engine/quality.js';
import { ZoneBuilder } from '../../src/world/kit/builder.js';
import { wallFace, PROFILES } from '../../src/world/kit/ornament.js';
import * as wear from '../../src/world/kit/wear.js';
import { modelIndex, loadModels, ModelSet } from '../../src/world/kit/models.js';

const P = new URLSearchParams(location.search);
const Q = makeQuality(P.get('q') || 'high');
const W = Number(P.get('w') || 1280), H = Number(P.get('h') || 720);
const check = (window.__check = { ready: false, failed: null, marks: {}, info: {} });

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = Number(P.get('exposure') || 1);
renderer.info.autoReset = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(Number(P.get('fov') || 60), W / H, 0.03, 300);
scene.add(camera);

// Low warm sun from the south-east, as at golden hour; it follows the bookmark so its shadow map
// covers what the camera sees.
const SUN_DIR = new THREE.Vector3(0.55, 0.42, 0.72).normalize();
const sun = new THREE.DirectionalLight(0xffd2a0, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(Q.shadow, Q.shadow);
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 80 });
scene.add(sun, sun.target);
GU.uSunDirW.value.copy(SUN_DIR);

async function build() {
  const aniso = Math.min(Q.aniso, renderer.capabilities.getMaxAnisotropy());
  // the slow noise the materials vary themselves with (as textures/library.js makes it)
  const nz = new THREE.DataTexture(noiseData(256), 256, 256, THREE.RGBAFormat);
  nz.wrapS = nz.wrapT = THREE.RepeatWrapping; nz.generateMipmaps = true;
  nz.minFilter = THREE.LinearMipmapLinearFilter; nz.magFilter = THREE.LinearFilter; nz.needsUpdate = true;
  GU.tHsNoise.value = nz;

  const sky = await loadSky(renderer, 'golden_hour');
  scene.background = sky.equirect; scene.environment = sky.env;
  scene.environmentIntensity = Number(P.get('env') || 0.75);

  const S = await loadSurfaces(['plaster_painted', 'terrazzo', 'tiles_dirty', 'marble_white', 'iron_rusty', 'parquet', 'concrete_old'], { anisotropy: aniso });
  const mats = {
    plaster: photoMaterial('plaster_painted', S.plaster_painted, { macro: 0.5, color: 0xf0e6d6 }),
    terrazzo: photoMaterial('terrazzo', S.terrazzo, { macro: 0.4 }),
    tiles: photoMaterial('tiles_dirty', S.tiles_dirty, { macro: 0.4 }),
    stone: photoMaterial('marble_white', S.marble_white, { macro: 0.3 }),
    iron: photoMaterial('iron_rusty', S.iron_rusty, { metal: true }),
    parquet: photoMaterial('parquet', S.parquet, { macro: 0.4 }),
    concrete: photoMaterial('concrete_old', S.concrete_old, { macro: 0.5 }),
    glass: patchStandard(new THREE.MeshStandardMaterial({ color: 0x8f9a92, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false })),
  };
  mats.glass.name = 'glass'; mats.glass.userData.wear = 0.35;
  await wear.prepareWear(mats, { size: Q.tex >= 1024 ? 1024 : 512, anisotropy: aniso });

  // ?models=corner: only the few in the room (quicker, for looking at the wear)
  const idx = await modelIndex();
  const names = P.get('models') === 'corner' ? CORNER_MODELS : Object.keys(idx);
  await loadModels(names, { anisotropy: aniso });

  const b = new ZoneBuilder('kit', mats);
  room(b);
  const shown = P.get('models') === 'corner' ? {} : showroom(b, idx, names);

  const zone = b.build();
  scene.add(zone.group);
  setWear(zone.wear);
  zone.group.updateMatrixWorld(true);

  // the basin's water: a dark, still, nearly mirror-like sheet (the game's water.js does far more)
  const wm = patchStandard(new THREE.MeshStandardMaterial({ color: 0x1b261f, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.88, depthWrite: false }));
  wm.userData.wear = 0;          // nothing settles on water
  const water = new THREE.Mesh(new THREE.PlaneGeometry(5, 7).rotateX(-Math.PI / 2), wm);
  water.position.set(5.5, WATER, -3.5); water.renderOrder = 2;
  scene.add(water);

  check.info = { wear: wear.summary(b), models: names.length, sets: zone.models.map((s) => s.stats()), shown, zoneTris: zone.tris };
  check.zone = zone;
}

// ---------------------------------------------------------------- the room corner
const FLOOR = 0, BASIN = -1.3, WATER = -0.55, TOP = 4.6;
const CORNER_MODELS = ['wooden_crate_02', 'wooden_bucket_01', 'wine_bottles_01', 'painted_wooden_chair_01', 'vintage_suitcase', 'hanging_picture_frame_02', 'chandelier_01', 'ceramic_vase_02'];

function room(b) {
  // the landing (x 0..3) and the basin beside it (x 3..8), sunk 1.3 m, flooded to WATER
  b.box(0, -1.5, -7, 3, FLOOR - 0.004, 0, 'tiles');
  b.rect(0, -7, 3, 0, FLOOR, 'terrazzo');
  b.box(3, -1.7, -7, 8.4, BASIN, 0.4, 'tiles');
  b.box(8, BASIN, -7, 8.4, 0.1, 0.4, 'tiles');            // the basin's far rim
  b.box(3, BASIN, 0, 8, 0.1, 0.4, 'tiles');               // and its near one
  // walls: west (face at x = 0) and north (face at z = -7) with an arched window over the landing
  b.wallZ({ x: -0.2, z0: -7.4, z1: 0.4, y0: -1.7, y1: TOP, t: 0.4, mat: 'plaster' });
  b.wallX({ z: -7.2, x0: -0.4, x1: 8.4, y0: -1.7, y1: TOP, t: 0.4, mat: 'plaster',
    openings: [{ c: 1.6, w: 1.3, sill: 1.3 + 1.7, h: 1.45, arch: true, rise: 0.65, fill: 'window' }] });
  b.box(-0.4, TOP, -7.4, 8.4, TOP + 0.3, 0.4, 'plaster', { bevel: 0 });   // ceiling
  // a stone sill under the window, and a cornice round the top of both walls
  b.box(0.82, 1.22, -7.3, 2.38, 1.3, -6.88, 'stone', { collide: false });
  wallFace(b, 'x', -7, 1).moulding(PROFILES.crown, -0.0, 8.4, 4.12, 'stone');
  wallFace(b, 'z', 0, 1).moulding(PROFILES.crown, -7.0, 0.4, 4.12, 'stone');

  const westW = { axis: 'z', at: -0.2, t: 0.4, face: 1, s0: -7, s1: 0, y0: FLOOR, y1: TOP };
  const northL = { axis: 'x', at: -7.2, t: 0.4, face: 1, s0: 0, s1: 3, y0: FLOOR, y1: TOP };
  const northB = { axis: 'x', at: -7.2, t: 0.4, face: 1, s0: 3, s1: 8, y0: BASIN, y1: TOP };
  const landingEdge = { from: [3, -7], to: [3, 0], n: [1, 0], y0: BASIN, y1: FLOOR };

  // shader wear: dust everywhere, an old flood line, a fainter older one above it, algae at the water
  wear.dust(b, 0.6);
  wear.tideLine(b, 0.62, { box: [-1, -8, 9, 1], reach: 0.7, strength: 1, salt: 0.8 });
  wear.tideLine(b, 1.18, { box: [-1, -8, 9, 1], reach: 0.25, strength: 0.45, salt: 0.3 });
  wear.algae(b, 1);
  GU.uPoolA.value[0].set(3, -7, 8, 0);
  GU.uPoolB.value[0].set(WATER, BASIN, 0, 0);

  // decals
  wear.corners(b, { x0: 0, z0: -7, x1: 3, z1: 0, y0: FLOOR, y1: TOP }, { sides: ['-z', '-x'], seed: 3 });
  wear.streaksUnder(b, [wear.under(northL, 0.82, 2.38, 1.22)], { kinds: { drips: 3, rust: 1 }, len: [0.5, 1.1], wash: true, seed: 4 });
  wear.streaksUnder(b, [wear.under(northL, 0, 3, 4.12), wear.under(northB, 3, 8, 4.12), wear.under(westW, -7, 0, 4.12)],
    { kinds: { drips: 3, wash: 1 }, len: [0.4, 1.3], every: 0.8, seed: 5 });
  wear.cracks(b, westW, { at: [[-6.1, 1.9], [-3.2, 0.9], [-1.3, 2.6]], seed: 6, loss: 0.7 });
  wear.cracks(b, northL, { at: [[0.5, 2.2], [2.6, 0.55]], seed: 7, loss: 0.6 });
  wear.damp(b, westW, { count: 2, seed: 8 });
  wear.damp(b, northL, { at: [[2.7, 2.9]], rising: false, seed: 9 });
  wear.moss(b, northB, { y: WATER, count: 8, seed: 10 });
  wear.moss(b, landingEdge, { y: WATER, count: 5, seed: 11 });
  wear.walk(b, [[1.6, 0.2], [1.5, -3.2], [1.7, -6.2]], FLOOR, { seed: 12 });
  wear.floor(b, [0.3, -6.7, 2.8, -0.4], FLOOR, { count: 5, seed: 13 });

  // things left behind, at their real size
  const set = new ModelSet({ name: 'corner' });
  set.add('wooden_crate_02', 0.75, FLOOR, -6.25, { rotY: 0.25, solid: true });
  set.add('wooden_bucket_01', 1.75, FLOOR, -6.55, { rotY: 1.1, loose: true });
  set.add('wine_bottles_01', 0.7, 0.464, -6.2, { part: 'champagne', rotY: 0.4, loose: true });   // on the chest's lid
  set.add('painted_wooden_chair_01', 2.25, FLOOR, -4.6, { rotY: -0.7, loose: true });
  set.add('vintage_suitcase', 0.45, FLOOR, -3.6, { rotY: Math.PI / 2 + 0.1, loose: true });
  set.add('hanging_picture_frame_02', 0.11, FLOOR, -2.4, { rot: [-0.2, Math.PI / 2, 0] });
  set.add('chandelier_01', 5.5, TOP - 0.85, -3.8, {});
  set.add('ceramic_vase_02', 1.15, 1.3, -6.98, { rotY: 0.4 });
  set.addTo(b);
  check.marks.corner = { pos: [6.6, 1.9, 0.2], look: [0.6, 1.1, -6.4] };
  check.marks.base = { pos: [1.7, 1.05, -4.7], look: [0.15, 0.35, -6.9] };
  check.marks.window = { pos: [1.8, 1.45, -3.6], look: [1.6, 1.9, -7] };
  check.marks.water = { pos: [4.2, 0.6, -3.2], look: [6.2, -0.4, -7] };
  check.marks.west = { pos: [2.7, 1.62, -0.9], look: [0, 1.0, -3.2] };
  check.marks.floor = { pos: [2.6, 1.62, -0.2], look: [1.3, 0, -4.2] };
}

// ---------------------------------------------------------------- the showroom
// Every model in rows: hanging lamps from a beam, big furniture, the middle sizes on the floor,
// and the small things on long tables. Bookmarks every few metres along each row.
function showroom(b, idx, names) {
  const X0 = 20;
  const info = names.map((n) => ({ n, e: idx[n], w: idx[n].size[0], h: idx[n].size[1], d: idx[n].size[2] }));
  const hang = info.filter((m) => /chandelier|hanging/.test(m.n));
  const rest = info.filter((m) => !hang.includes(m));
  const small = rest.filter((m) => m.h < 0.4 && Math.max(m.w, m.d) < 0.75);
  const big = rest.filter((m) => !small.includes(m) && (m.h > 1.2 || m.w > 1.5));
  const mid = rest.filter((m) => !small.includes(m) && !big.includes(m));
  const rows = [
    { key: 'hang', list: hang, z: -27, gap: 0.6, seg: 4.2, cam: [3.4, 1.7], lookY: 2.3 },
    { key: 'big', list: big, z: -20, gap: 0.5, seg: 6.4, cam: [4.6, 1.7], lookY: 0.95 },
    { key: 'mid', list: mid, z: -12, gap: 0.35, seg: 4.2, cam: [3.0, 1.45], lookY: 0.5 },
    { key: 'small', list: small, z: -5, gap: 0.18, seg: 1.9, cam: [1.25, 1.3], lookY: 0.8, table: 0.75 },
  ];
  const set = new ModelSet({ name: 'showroom' });
  const shown = {};
  let xMax = X0;
  for (const r of rows) {
    r.list.sort((a, c) => a.e.kind.localeCompare(c.e.kind) || a.n.localeCompare(c.n));
    let x = X0 + 0.4;
    const places = [];
    for (const m of r.list) {
      const cx = x + m.w / 2;
      const y = r.key === 'hang' ? 3.3 - m.h : r.table || 0;
      set.add(m.n, cx, y, r.z, {});
      places.push([m.n, cx]);
      x += m.w + r.gap;
    }
    const x1 = x + 0.2;
    xMax = Math.max(xMax, x1);
    // a wall behind the row, and a table under the small things
    b.box(X0 - 0.5, 0, r.z - 1.1, x1 + 0.5, 3.6, r.z - 0.8, 'concrete', { bevel: 0 });
    if (r.table) b.box(X0, 0, r.z - 0.45, x1, r.table, r.z + 0.4, 'parquet', { bevel: 0.01 });
    if (r.key === 'hang') b.box(X0, 3.3, r.z - 0.06, x1, 3.42, r.z + 0.06, 'iron', { bevel: 0.005 });
    // bookmarks: one per stretch of `seg` metres
    const n = Math.max(1, Math.ceil((x1 - X0) / r.seg));
    const step = (x1 - X0) / n;
    for (let i = 0; i < n; i++) {
      const a = X0 + i * step, c = a + step, mx = (a + c) / 2;
      const name = `${r.key}${i + 1}`;
      check.marks[name] = { pos: [mx, r.cam[1], r.z + r.cam[0]], look: [mx, r.lookY, r.z] };
      shown[name] = places.filter(([, px]) => px >= a && px < c).map(([pn]) => pn);
    }
  }
  b.box(X0 - 1, -0.3, -30, xMax + 1, 0, 0, 'parquet', { bevel: 0 });
  set.addTo(b);
  return shown;
}

// ---------------------------------------------------------------- taking pictures

function go(name) {
  const m = check.marks[name];
  if (!m) throw new Error('no bookmark ' + name);
  camera.position.fromArray(m.pos);
  camera.lookAt(new THREE.Vector3().fromArray(m.look));
  const t = new THREE.Vector3().fromArray(m.look);
  sun.target.position.copy(t);
  sun.position.copy(t).addScaledVector(SUN_DIR, 40);
  sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  renderer.shadowMap.needsUpdate = true;
}
check.shot = (name) => {
  go(name);
  renderer.info.reset();
  renderer.render(scene, camera);
  const r = renderer.info.render;
  return { url: renderer.domElement.toDataURL('image/png'), calls: r.calls, tris: r.triangles, shown: check.info.shown[name] || null };
};

build().then(() => {
  // one draw first: every shader compiles here, not during the first picture
  go(Object.keys(check.marks)[0]);
  renderer.render(scene, camera);
  check.ready = true;
}).catch((e) => { check.failed = e.stack || String(e); console.error(e); });
