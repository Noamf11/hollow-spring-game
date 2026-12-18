// Exports one zone for baking: its still geometry (with the lightmap places), its lights and its
// sun, from the game itself running in a headless browser, so the bake sees exactly what the game
// builds.   node tools/export-zone.js [--zone greatHall] [--port 8171] [--out tools/bake/cache]
//           [--time 2 --as townDusk]   the lights at another time of day, written as if it were
//           another zone (tools/bake/cache/townDusk), so its bake keeps its own cache; then
//           tools/bake/dusk.py adds that bake to the zone's own as its dusk layers.
//
// Writes <out>/<zone>/scene.glb (glTF: the meshes, colour pictures, lightmap places as the second
// set of texture coordinates) and <out>/<zone>/scene.json (what each mesh is, the lamps, the sun
// at the zone's bake time, the photographed sky as the game draws it then, the probe grid, the
// camera bookmarks, the lightmap pages and their fingerprint). tools/bake/bake.py reads both.
//
// Mesh kinds in scene.json:
//   lm        takes baked light: baked into lightmap page `page` (its second uv set)
//   occluder  blocks and bounces light but is not baked (repeated pieces, leaves): lit in the
//             game by the probe grid
//   glass, paintedGlass, stained   let sun and sky through (clear, chalky, coloured)
//   decal     a thin patch lying on a surface: baked, but invisible to all other rays (the decal
//             material, and any material with userData.bakeDecal)
// A bakeDecal material that also has userData.lightmap = false (the town's tram rails and their
// band) is left out altogether: it neither takes the bake's light nor blocks it.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const zone = arg('zone', 'greatHall'), port = Number(arg('port', 8171));
const out = path.resolve(root, arg('out', 'tools/bake/cache'), arg('as', zone));
const timeArg = arg('time', null), timeOverride = timeArg === null ? null : Number(timeArg);
if (timeArg !== null && !Number.isFinite(timeOverride)) throw new Error('--time takes a number (0 golden hour .. 4 night)');
fs.mkdirSync(out, { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t)) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const fail = (msg) => { console.log('FAILED: ' + msg); for (const l of logs.slice(0, 40)) console.log(l.slice(0, 600)); browser.close(); server.kill(); process.exit(1); };

// medium quality: 512-pixel colour pictures, enough for the reference render
await page.goto(`http://127.0.0.1:${port}/?test=1&gi=0&lm=0&q=medium&w=320&h=180`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });
if (!(await page.evaluate(() => window.__game.ready))) fail('the game did not start');

const info = await page.evaluate(async ([zoneName, timeOverride]) => {
  const THREE = await import('three');
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const G = window.__game.game;
  // a district of the Deep is streamed in only when you swim near it: build it now
  if (!G.world.zones.get(zoneName) && G.deep) G.deep.load(zoneName);
  const z = G.world.zones.get(zoneName);
  if (!z) throw new Error('no zone ' + zoneName);
  z.group.updateMatrixWorld(true);
  const lin = (c) => [c.r, c.g, c.b];
  // the average colour of a material's picture times its colour, linear (what bounces light)
  const albedoCache = new Map();
  const albedo = (m) => {
    if (albedoCache.has(m)) return albedoCache.get(m);
    let r = 1, g = 1, b = 1;
    const img = m.map && m.map.image;
    if (img && img.data && img.data.length) {
      let sr = 0, sg = 0, sb = 0, n = 0;
      const d = img.data, step = Math.max(4, Math.floor(d.length / 4 / 65536) * 4);
      const toLin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      for (let i = 0; i < d.length; i += step) { sr += toLin(d[i]); sg += toLin(d[i + 1]); sb += toLin(d[i + 2]); n++; }
      r = sr / n; g = sg / n; b = sb / n;
    }
    const c = m.color || new THREE.Color(1, 1, 1);
    const a = [r * c.r, g * c.g, b * c.b];
    albedoCache.set(m, a);
    return a;
  };
  // A plain copy of the material for the file: colour picture, colour, roughness, metalness.
  const matCache = new Map();
  const plain = (m, name) => {
    const key = (m && m.uuid) + '|' + name;
    if (matCache.has(key)) return matCache.get(key);
    const p = new THREE.MeshStandardMaterial({ color: m && m.color ? m.color.clone() : 0xffffff, roughness: m && m.roughness !== undefined ? m.roughness : 1, metalness: m && m.metalness !== undefined ? m.metalness : 0, vertexColors: !!(m && m.vertexColors) });
    if (m && m.map && m.map.image && m.map.image.data) p.map = m.map;
    p.name = name; p.side = THREE.DoubleSide;
    matCache.set(key, p);
    return p;
  };
  const scene = new THREE.Scene(), meshes = [];
  let k = 0;
  const add = (geo, material, kind, extra = {}) => {
    if (!geo.attributes.position) throw new Error('no positions in ' + (extra.from || kind));
    // only what the bake needs (some effects carry attributes of their own that mean nothing there)
    for (const a of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'uv1', 'color'].includes(a)) geo.deleteAttribute(a);
    const name = 'm' + (k++);
    const mesh = new THREE.Mesh(geo, plain(material, extra.matName || material.name || 'mat'));
    mesh.name = name; scene.add(mesh);
    // In the Deep, glowing surfaces (bulbs, neon, lit windows) light the bake too, in the lamps layer
    const emit = z.deep && material.emissive && material.emissive.getHex() ? lin(material.emissive).map((v) => v * (material.emissiveIntensity ?? 1)) : undefined;
    meshes.push(Object.assign({ name, kind, material: material.name, albedo: albedo(material), roughness: material.roughness ?? 1, metalness: material.metalness ?? 0, tris: geo.attributes.position.count / 3, colors: !!geo.attributes.color, emit }, extra));
  };
  // a subset of a non-indexed geometry: the triangles for which keep(t) is true
  const subset = (g, keep, uvFromLm = false, pageOf = null) => {
    const n = g.attributes.position.count / 3, take = [];
    for (let t = 0; t < n; t++) if (keep(t)) take.push(t);
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv', 'color']) {
      const a = g.attributes[name]; if (!a) continue;
      const s = a.itemSize, arr = new Float32Array(take.length * 3 * s);
      take.forEach((t, i) => arr.set(a.array.subarray(t * 3 * s, t * 3 * s + 3 * s), i * 3 * s));
      out.setAttribute(name, new THREE.BufferAttribute(arr, s));
    }
    if (uvFromLm) {
      const a = g.attributes.hsLm, arr = new Float32Array(take.length * 6);
      take.forEach((t, i) => { for (let v = 0; v < 3; v++) { const j = (t * 3 + v) * 3; arr[(i * 3 + v) * 2] = a.array[j] - pageOf; arr[(i * 3 + v) * 2 + 1] = a.array[j + 1]; } });
      out.setAttribute('uv1', new THREE.BufferAttribute(arr, 2));
    }
    return out;
  };
  const kindOf = (m) => m.name === 'glass' ? 'glass' : m.name === 'paintedGlass' ? 'paintedGlass' : m.name === 'decal' ? 'decal' : 'occluder';
  // (a district of the Deep is made of cells, each with its own still meshes)
  const still = z.deep ? z.cells.flatMap((c) => (c.group.getObjectByName('full') || c.group).children) : z.full.children;
  const placed = (m) => !m.matrixWorld.equals(new THREE.Matrix4());
  for (const m of still) {
    if (!m.isMesh) continue;
    if (m.isInstancedMesh) {
      // every copy written out in place: they block and bounce light like everything else
      const g0 = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, parts = [], M = new THREE.Matrix4();
      for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); if (placed(m)) M.premultiply(m.matrixWorld); const g = g0.clone(); g.applyMatrix4(M); parts.push(g); }
      const n = parts.reduce((s, p) => s + p.attributes.position.count, 0), geo = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const s = name === 'uv' ? 2 : 3, arr = new Float32Array(n * s); let o = 0;
        for (const p of parts) { if (p.attributes[name]) arr.set(p.attributes[name].array, o); o += p.attributes.position.count * s; }
        geo.setAttribute(name, new THREE.BufferAttribute(arr, s));
      }
      add(geo, m.material, 'occluder', { instanced: true, from: m.name });
      continue;
    }
    const g = m.geometry, lm = g.attributes.hsLm;
    if (!lm && m.material.userData.bakeDecal) continue;
    if (lm) {
      const pages = new Set(), n = g.attributes.position.count / 3, pg = new Int32Array(n);
      for (let t = 0; t < n; t++) { pg[t] = Math.floor(lm.array[t * 9]); pages.add(pg[t]); }
      for (const p of [...pages].sort((a, b) => a - b)) add(subset(g, (t) => pg[t] === p, true, p), m.material, m.material.name === 'decal' || m.material.userData.bakeDecal ? 'decal' : 'lm', { page: p, from: m.name });
    } else {
      const geo = subset(g, () => true);
      if (placed(m)) geo.applyMatrix4(m.matrixWorld);
      add(geo, m.material, kindOf(m.material), { from: m.name });
    }
  }
  // separate objects of the zone: stained windows (coloured glass); lamp globes are left out (the
  // lamps' light starts inside them)
  const lampMeshes = new Set(); for (const l of z.lamps) { lampMeshes.add(l.mesh); for (const g of l.meshes || []) lampMeshes.add(g); }
  for (const e of z.group.children) {
    if (!e.isMesh || e.isInstancedMesh || lampMeshes.has(e) || !e.geometry.attributes.position) continue;
    // steam over warm water is a see-through sheet in the game: in the bake it would be a solid
    // lid over the basin and its rim (the Lyre Fountain's rim came out black)
    if (/^steam:/.test(e.name || '') || e.userData.shadowChunk) continue;
    const g = (e.geometry.index ? e.geometry.toNonIndexed() : e.geometry.clone()).applyMatrix4(e.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    const isStain = e.material && e.material.name === 'stained';
    const mat = isStain ? Object.assign(new THREE.MeshStandardMaterial({ color: 0x6a5a48 }), { name: 'stained' }) : e.material;
    add(g, mat, isStain ? 'stained' : kindOf(mat), { from: e.name || 'extra' });
  }
  // the lights at the zone's bake time (b.bake.time, default 0 = golden hour)
  const env = G.env, keep = env.time, t = timeOverride ?? ((z.bake && z.bake.time) || 0);
  env.apply(t);
  const o = env.sample(t);
  // (no sun reaches the Deep)
  const sun = { dir: env.sunDir.toArray(), color: lin(env.sun.color), intensity: z.deep ? 0 : env.sun.intensity, elevation: o.elev, turn: o.turn, turbidity: o.turb, isMoon: env.isMoon };
  const fill = { color: lin(env.fill.color), intensity: o.fillI, ground: lin(env.fill.groundColor) };
  // The photographed sky exactly as the game draws it at that time (skydome.js): which picture(s),
  // how far each is turned and how bright, the haze below the horizon. The bake lights the zone
  // with this same sky (tools/bake/skyhdr.py), so the shadows take the colour of the sky you see.
  let sky = null;
  const dome = env.dome && env.dome.ready ? env.dome : null;
  if (dome && !z.deep) {
    const u = dome.material.uniforms;
    const pic = (tex, turn, gain) => {
      const [name, s] = Object.entries(dome.skies).find(([, x]) => x.equirect === tex);
      return { name, turn, gain, range: s.info.range, sunU: s.info.sunU, size: s.info.size, hdr: s.info.hdr };
    };
    sky = { a: pic(u.tSkyA.value, u.uRotA.value, u.uGainA.value), mix: u.uMix.value,
      ground: u.uGround.value.toArray(), skyGain: u.uSkyGain.value };
    if (u.uMix.value > 0.001) sky.b = pic(u.tSkyB.value, u.uRotB.value, u.uGainB.value);
  }
  env.apply(keep);
  const lamps = z.lamps.map((l) => ({
    pos: l.pos.toArray(), color: lin(l.color), power: l.power, range: l.range, group: l.group,
    // a lamp with several globes (a chandelier) shines from each of them
    globes: (l.meshes || []).map((m) => m.getWorldPosition(new THREE.Vector3()).toArray()),
    radius: l.meshes ? 0.12 : (l.mesh.geometry.boundingSphere || (l.mesh.geometry.computeBoundingSphere(), l.mesh.geometry.boundingSphere)).radius * 0.8,
  }));
  const exporter = new GLTFExporter();
  const glb = await exporter.parseAsync(scene, { binary: true, onlyVisible: false });
  window.__exportGLB = new Uint8Array(glb);
  return {
    zone: zoneName, glbBytes: glb.byteLength, meshes, lamps, sun, fill, sky, bakeTime: t,
    // (b.bake.glass in the zone file: the share of the sky's light the grimy glass lets in)
    bakeGlass: z.bake && z.bake.glass != null ? z.bake.glass : 1,
    gi: z.deep ? z.probeGrid : z.gi, env: z.env, marks: z.marks,
    // the Deep: under water, baked into its probe grid only (see tools/bake/bake.py, water_world)
    underwater: !!z.deep, water: z.bakeWater || null, probeKey: z.probeKey || null, fov: G.settings.fov, lightmap: z.lightmap, bounds: [z.bounds.min.toArray(), z.bounds.max.toArray()],
    exposure: o.exp, quality: G.Q.name,
    waters: z.waters.map((w) => ({ id: w.id, x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1, level: w.level })),
  };
}, [zone, timeOverride]).catch((e) => fail(String(e && e.stack || e)));

// move the binary file over in pieces (a single huge string can break the browser connection)
const chunks = [], step = 4 << 20;
for (let o = 0; o < info.glbBytes; o += step) {
  const b64 = await page.evaluate(([a, b]) => { const s = window.__exportGLB.subarray(a, b); let bin = ''; for (let i = 0; i < s.length; i += 32768) bin += String.fromCharCode.apply(null, s.subarray(i, i + 32768)); return btoa(bin); }, [o, Math.min(info.glbBytes, o + step)]);
  chunks.push(Buffer.from(b64, 'base64'));
}
fs.writeFileSync(path.join(out, 'scene.glb'), Buffer.concat(chunks));
fs.writeFileSync(path.join(out, 'scene.json'), JSON.stringify(info, null, 1));
const kinds = {}; for (const m of info.meshes) kinds[m.kind] = (kinds[m.kind] || 0) + m.tris;
console.log(`${zone}: ${info.meshes.length} meshes (${Object.entries(kinds).map(([k, v]) => `${k} ${v} tris`).join(', ')}), ${info.lamps.length} lamps, ${(info.glbBytes / 1048576).toFixed(1)} MB, lightmap ${JSON.stringify(info.lightmap)}`);
console.log('wrote', path.relative(root, out) + '/scene.glb and scene.json');
const bad = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]'));
for (const l of bad) console.log(l.slice(0, 600));
await browser.close(); server.kill();
process.exit(bad.length ? 1 : 0);
