// The print kit's test room (see scene.html). Built with the real construction kit
// (ZoneBuilder), the real print kit (src/world/kit/print.js) and photo surfaces, lit by the HDR
// golden-hour sky and a low sun. window.scene: { ready, views, shot(view) -> PNG data URL,
// info() -> { calls, tris, sheets } }.
import * as THREE from 'three';
import { ZoneBuilder } from '../../src/world/kit/builder.js';
import { GU, patchStandard } from '../../src/engine/materials.js';
import { noiseData } from '../../src/engine/textures/ornate.js';
import { loadSurfaces, photoMaterial, loadSky } from '../../src/engine/textures/photo.js';
import * as print from '../../src/world/kit/print.js';

const params = new URLSearchParams(location.search);
const Q = params.get('q') || 'ultra', W = Number(params.get('w') || 1280), H = Number(params.get('h') || 720);
const state = (window.scene = { ready: false, error: null });

try {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(W, H); r.setPixelRatio(1);
  r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.1;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  document.body.appendChild(r.domElement);
  const scene = new THREE.Scene();
  const nz = new THREE.DataTexture(noiseData(256), 256, 256, THREE.RGBAFormat);
  nz.wrapS = nz.wrapT = THREE.RepeatWrapping; nz.needsUpdate = true; GU.tHsNoise.value = nz;

  const sky = await loadSky(r, 'golden_hour');
  scene.background = sky.equirect; scene.environment = sky.env; scene.environmentIntensity = 0.3;   // indoors: the sky only through the window
  const T = await loadSurfaces(['plaster_painted', 'parquet', 'velvet', 'tiles_dirty', 'planks_dark', 'paint_peeling']);
  const mats = {
    wall: photoMaterial('wall', T.plaster_painted, { color: 0xe8d6b8 }),
    lowWall: photoMaterial('lowWall', T.paint_peeling, { color: 0xc8b69a }),
    floor: photoMaterial('floor', T.parquet, { roughness: 0.8 }),
    seat: photoMaterial('seat', T.velvet, { color: 0x9a2028 }),
    tiles: photoMaterial('tiles', T.tiles_dirty, {}),
    board: photoMaterial('board', T.planks_dark, { color: 0x8a6a4a }),
    crate: photoMaterial('crate', T.planks_dark, { color: 0xffffff }),     // paler deal, so a black stencil shows on it
    felt: patchStandard(new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 })),
    brass: patchStandard(new THREE.MeshStandardMaterial({ color: 0xc9a050, roughness: 0.35, metalness: 1 })),
  };
  for (const m of Object.values(mats)) if (m.userData.texScale === undefined) m.userData.texScale = 1;
  await print.load({ quality: Q, anisotropy: Q === 'ultra' ? 16 : 8 });

  const b = new ZoneBuilder('printTest', mats);
  // ---- the room: a floor, a back wall with a dado, a side wall, a sunken pool
  b.box(-6, -0.3, -3, 1.4, 0, 4, 'floor', { bevel: 0 });
  b.box(1.4, -0.3, -3, 6.5, 0, -1.2, 'floor', { bevel: 0 });
  b.box(-6, 0, -3.3, 6.5, 3.6, -3, 'wall', { bevel: 0 });
  b.box(-6, 0, -2.99, 6.5, 0.95, -2.97, 'lowWall', { bevel: 0, collide: false });
  b.box(-6, 0.95, -2.99, 6.5, 1.0, -2.94, 'board', { bevel: 0.01, collide: false });   // dado rail
  b.box(-6.3, 0, -3.3, -6, 3.6, 4, 'wall', { bevel: 0 });
  b.box(-6.3, 3.6, -3.3, 6.8, 3.9, 4.4, 'wall', { bevel: 0 });                // ceiling
  b.box(-6.3, -1, 4.1, 6.8, 3.6, 4.4, 'wall', { bevel: 0 });                  // front wall (behind the cameras)
  // the east wall with a tall window: the low sun comes in through it in one warm patch
  b.box(6.5, -1, -3.3, 6.8, 3.6, 0.4, 'wall', { bevel: 0 }); b.box(6.5, -1, 2.6, 6.8, 3.6, 4.1, 'wall', { bevel: 0 });
  b.box(6.5, -1, 0.4, 6.8, 0.9, 2.6, 'wall', { bevel: 0 }); b.box(6.5, 3.1, 0.4, 6.8, 3.6, 2.6, 'wall', { bevel: 0 });
  // the pool: tiled walls round water at -0.12
  b.box(1.4, -1.0, -1.2, 6.5, -0.7, 4, 'tiles', { bevel: 0 });
  b.box(1.4, -0.7, -1.2, 1.55, 0, 4, 'tiles', { bevel: 0.01 });
  const water = { x0: 1.55, z0: -1.2, x1: 6.5, z1: 4, level: -0.12 };
  const wmat = new THREE.MeshStandardMaterial({ color: 0x1a2619, roughness: 0.04, metalness: 0.15, envMapIntensity: 1.4 });
  const wplane = new THREE.Mesh(new THREE.PlaneGeometry(water.x1 - water.x0, water.z1 - water.z0), wmat);
  wplane.rotation.x = -Math.PI / 2; wplane.position.set((water.x0 + water.x1) / 2, water.level, (water.z0 + water.z1) / 2); wplane.receiveShadow = true;
  scene.add(wplane);
  // a stalls seat (velvet box) to lay a programme on
  b.box(-1.5, 0, 1.0, -0.98, 0.42, 1.52, 'seat', { bevel: 0.03 });
  b.box(-1.5, 0.42, 1.48, -0.98, 0.95, 1.6, 'seat', { bevel: 0.03 });

  // ---- posters along the back wall at eye level (z = -2.94 is the wall face below the rail)
  const wallZ = -3.0, Nw = [0, 0, 1];
  const row = [
    ['poster.printemps', -5.1, 1.82, {}], ['poster.season', -4.25, 1.75, { rot: 0.012 }], ['poster.jazz', -3.6, 1.72, { peel: 0.6, corner: 1, seed: 2 }],
    ['poster.recital', -2.95, 1.76, { rot: -0.01 }], ['poster.noel', -2.28, 1.74, { bulge: 1 }], ['bill.1912', -1.45, 1.9, { rot: 0.02 }],
    ['poster.requiem', -0.6, 1.74, {}], ['poster.bal', 0.06, 1.75, { peel: 0.4, corner: 2, seed: 4 }], ['poster.trio', 0.72, 1.72, {}],
    ['bill.1958', 1.4, 1.75, { rot: -0.015 }], ['poster.cine', 2.08, 1.72, {}], ['poster.operette', 2.76, 1.74, { peel: 0.5, corner: 0 }],
    ['bill.1913', 3.55, 1.92, {}], ['poster.cloture', 4.35, 1.74, {}], ['bill.1925', 5.05, 1.74, { rot: 0.01 }], ['poster.theDansant', 5.7, 1.62, {}],
  ];
  const has = (n) => !!print.info(n);
  for (const [name, x, y, o] of row) if (has(name)) print.poster(b, name, { pos: [x, y, wallZ], normal: Nw, ...o });

  // ---- the call board and the letter board on the side wall (x = -6 faces +x)
  const Ns = [1, 0, 0];
  b.box(-6.0, 1.05, -2.2, -5.97, 2.15, -0.6, 'board', { bevel: 0.01, collide: false });
  const notices = ['notice.avis', 'notice.rota', 'notice.rehearsals', 'notice.fire', 'notice.sourdine', 'cuesheet', 'calendar.1979-03'];
  notices.filter(has).forEach((n, i) => print.poster(b, n, { pos: [-5.965, 1.62 + (i % 2 ? -0.22 : 0.18), -2.0 + (i * 0.22) + 0.12], normal: Ns, size: n === 'calendar.1979-03' ? 0.42 : undefined, rot: (i % 3 - 1) * 0.03, peel: i === 2 ? 0.5 : 0, corner: 1 }));
  // the "Ce soir" board (its own sheet: frame, header and ribbed felt) with letters pressed in;
  // the R of PRINTEMPS fell off long ago
  if (has('board.ce-soir')) print.poster(b, 'board.ce-soir', { pos: [-5.97, 1.62, 0.75], normal: Ns, lift: 0.004 });
  if (has('letter.C')) print.letters(b, 'CE SOIR 20 H 30\nCONCERT DE P INTEMPS\nORCHESTRE DU KURSAAL', { pos: [-5.96, 1.71, 0.75], normal: Ns, height: 0.042, lead: 1.75, seed: 5 });
  // photographs in the foyer (the frames are another kit's job: here a plain dark moulding)
  for (const [n, z, y] of [['photo.facade1912', 2.2, 1.65], ['photo.founder', 3.15, 1.65]]) {
    if (!has(n)) continue;
    const s2 = print.info(n);
    b.box(-6.0, y - s2.size[1] / 2 - 0.03, z - s2.size[0] / 2 - 0.03, -5.96, y + s2.size[1] / 2 + 0.03, z + s2.size[0] / 2 + 0.03, 'board', { bevel: 0.008, collide: false });
    print.poster(b, n, { pos: [-5.958, y, z], normal: Ns, lift: 0.001 });
  }
  // signs above the doors
  for (const [n, x] of [['sign.parterre', -3.9], ['sign.balcon', -0.4], ['sign.vestiaire', 3.2], ['sign.sortie', 5.6]]) if (has(n)) print.poster(b, n, { pos: [x, 2.85, wallZ], normal: Nw, lift: 0.003 });
  // the row letter on the seat's end, a box plate and a door plate by the board
  if (has('row.F')) print.poster(b, 'row.F', { pos: [-1.501, 0.32, 1.26], normal: [-1, 0, 0], lift: 0.001 });
  if (has('box.4')) print.poster(b, 'box.4', { pos: [-5.97, 2.25, -1.4], normal: Ns, lift: 0.002 });
  if (has('door.3')) print.poster(b, 'door.3', { pos: [-5.97, 1.62, 1.55], normal: Ns, lift: 0.002 });

  // ---- paper on the floor: scattered by rule, drifting towards the back wall; one programme
  // placed by hand on the seat, a newspaper folded open by the seat
  const loose = ['programme.cover', 'programme.inner', 'programme.back', 'ticket.parterre', 'ticket.balcon', 'ticket.loge', 'cloak.117', 'cloak.47', 'cloak.208', 'music.violin1', 'music.cello', 'music.page', 'menu.bar', 'notice.coach', 'photo.postcard'].filter(has);
  if (loose.length) print.scatter(b, loose, { x0: -5.6, z0: -2.7, x1: 1.0, z1: 3.2, y: 0 }, 30, { drift: [0, -1], avoid: [[-1.7, 0.8, -0.8, 1.8], [-5, 2.2, -4, 2.95], [0.45, 0.25, 0.95, 0.75]], seed: 11 });
  if (has('programme.cover')) print.paper(b, 'programme.cover', { pos: [-1.24, 0.425, 1.2], yaw: 0.35, bend: 0.01, curl: 'roll' });
  if (has('news.front')) print.paper(b, 'news.front', { pos: [-0.3, 0, 1.9], yaw: -0.5, bend: 0.03, curl: 'tent' });
  if (has('news.back')) print.paper(b, 'news.back', { pos: [-3.4, 0, 2.9], yaw: 2.3, bend: 0.02, curl: 'wave' });
  // the conductor's stand at the pool's edge, the score open on it at bar 147
  b.box(0.55, 0, 0.35, 0.85, 0.12, 0.65, 'board', { bevel: 0.01 });
  b.cyl(0.7, 0.12, 0.5, 0.018, 0.92, 'brass', { seg: 10 });
  const tilt = 0.5, sN = [0, Math.cos(tilt), Math.sin(tilt)], sU = [0, Math.sin(tilt), -Math.cos(tilt)];
  b.shape(new THREE.BoxGeometry(0.6, 0.012, 0.42), 'board', { pos: [0.7, 1.1, 0.5], rot: [tilt, 0, 0] });
  if (has('score.spread')) print.poster(b, 'score.spread', { pos: [0.7, 1.1 + 0.006 * Math.cos(tilt), 0.5 + 0.006 * Math.sin(tilt)], normal: sN, up: sU, lift: 0.002, bulge: 0.6 });
  // a crate from the store, labels pasted and a stencil sprayed on its front
  b.box(-4.9, 0, 2.3, -4.1, 0.55, 2.85, 'crate', { bevel: 0.01 });
  for (const [n, x, y] of [['crate.organ', -4.72, 0.4], ['crate.fragile', -4.28, 0.38], ['crate.rail', -4.5, 0.42]]) if (has(n)) print.poster(b, n, { pos: [x, y, 2.85], normal: [0, 0, 1], lift: 0.001, rot: (x * 7) % 0.06 });
  if (has('crate.stencil')) print.poster(b, 'crate.stencil', { pos: [-4.5, 0.12, 2.85], normal: [0, 0, 1], size: [0.5, 0.167], lift: 0.0008 });
  // ---- sheets floating on the pool
  const floaters = ['music.violin1', 'music.cello', 'music.oboe', 'music.page', 'programme.cover', 'programme.inner', 'ticket.parterre', 'news.back', 'photo.snapshot1977'].filter(has);
  if (floaters.length) print.floating(b, floaters, water, 14, { seed: 3 });

  const zone = b.build();
  scene.add(zone.group);
  zone.group.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; } });

  const sun = new THREE.DirectionalLight(0xffc68a, 4.5);
  sun.position.set(14, 5, 3.5); sun.target.position.set(-1, 0.5, 0.5);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 40 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const fill = new THREE.PointLight(0xffd2a0, 9, 10, 1.6); fill.position.set(-3, 3.2, 0.5); scene.add(fill);
  const fill2 = new THREE.PointLight(0xffd2a0, 5, 8, 1.6); fill2.position.set(2.5, 3.2, 1.5); scene.add(fill2);
  // the bounce light off the floor patch the sun makes (the game bakes this; here one soft light)
  const hemi = new THREE.HemisphereLight(0xe8d8c0, 0x6a5038, 0.35); scene.add(hemi);

  const cam = new THREE.PerspectiveCamera(74, W / H, 0.05, 100);
  const views = {
    wall: [[-0.6, 1.62, 2.6], [-0.6, 1.5, -3]],
    poster: [[-5.1, 1.7, -1.95], [-5.1, 1.7, -3]],          // 1 m from the last night's poster
    posters2: [[2.3, 1.62, -1.6], [2.6, 1.6, -3]],
    floor: [[-2.0, 1.62, 2.6], [-2.4, 0, -0.6]],
    seat: [[-1.3, 1.3, 0.25], [-1.24, 0.42, 1.2]],                // standing in the row in front, looking back at the seat
    water: [[1.2, 1.62, 3.6], [3.8, -0.1, 0.8]],
    board: [[-4.75, 1.62, 0.75], [-6, 1.6, 0.75]],          // 1.2 m from the letter board
    callboard: [[-4.9, 1.62, -1.2], [-6, 1.6, -1.4]],
    score: [[0.7, 1.58, 1.02], [0.7, 1.08, 0.48]],             // over the conductor's shoulder, 0.7 m from the page
    crate: [[-4.5, 1.2, 3.8], [-4.5, 0.25, 2.85]],
  };
  state.views = Object.keys(views);
  state.shot = (v) => {
    const [p, t] = views[v]; cam.position.set(...p); cam.lookAt(...t); cam.updateMatrixWorld();
    r.info.autoReset = false; r.info.reset(); r.render(scene, cam);
    state.last = { calls: r.info.render.calls, tris: r.info.render.triangles };
    return r.domElement.toDataURL('image/png');
  };
  state.info = () => ({ ...state.last, sheets: print.names().length, printMeshes: zone.full.children.filter((o) => o.name.startsWith('printTest:print')).map((o) => ({ name: o.name, tris: o.geometry.attributes.position.count / 3 })) });
  state.ready = true;
} catch (e) { state.error = String(e.stack || e); console.error(e); }
