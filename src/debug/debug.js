// Debug tools. Tests (and curious players, from the browser console) reach the game through
// window.__game: move the camera to a bookmark, advance time by hand, take a picture.
import * as THREE from 'three';
import { raycast } from '../physics/capsule.js';
import { watchGpuMemory, gpuMemory } from './gpumem.js';

// In test mode, count the video memory the game asks for from the very first WebGL call (this
// module is loaded before the renderer is made).
if (typeof location !== 'undefined' && (new URLSearchParams(location.search).has('test') || location.hash === '#test')) watchGpuMemory();

// Readable names for the textures WebGL holds: the material and slot that uses each picture,
// and the render targets of the post effects, shadows, water and probes.
function textureNames(game) {
  const names = new Map(), props = game.renderer.properties;
  const name = (tex, label) => { if (!tex || !tex.isTexture) return; const p = props.get(tex); if (p && p.__webglTexture && !names.has(p.__webglTexture)) names.set(p.__webglTexture, label); };
  const seen = new Set();
  game.scene.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (seen.has(m)) continue; seen.add(m);
      for (const k in m) name(m[k], `${m.name || m.type}.${k}`);
      if (m.uniforms) for (const k in m.uniforms) name(m.uniforms[k] && m.uniforms[k].value, `${m.name || m.type}.${k}`);
    }
  });
  const rts = (owner, label) => { if (!owner) return; for (const k in owner) { const v = owner[k]; if (v && v.isRenderTarget) { name(v.texture, `${label}.${k}`); name(v.depthTexture, `${label}.${k}.depth`); } } };
  rts(game.post && game.post.targets, 'post'); rts(game.post, 'post'); rts(game.water, 'water'); rts(game.water && game.water.mirror, 'mirror'); rts(game.envProbe, 'envProbe');
  game.scene.traverse((o) => { if (o.isLight && o.shadow && o.shadow.map) name(o.shadow.map.texture, `${o.name || o.type}.shadow`); });
  if (game.scene.background && game.scene.background.isTexture) name(game.scene.background, 'background');
  if (game.scene.environment) name(game.scene.environment, 'environment');
  return names;
}

export function installDebug(game) {
  const api = {
    game,
    ready: false,
    errors: [],
    // Which physics runs: 'rapier' (the real engine), 'fallback' (the engine could not start on
    // this page: balls keep their simple physics, furniture stays put) or 'none' (still loading).
    get physics() { return game.physics ? game.physics.mode : 'none'; },
    // Advance the game by n frames of dt seconds each, then draw once.
    step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) game.update(dt); game.render(); return game.time; },
    // Draw and return the picture as a PNG data URL.
    shot(type = 'image/png', q) { game.render(); return game.canvas.toDataURL(type, q); },
    // Put the camera at a named bookmark of a zone (see b.marks in the zone files).
    mark(zoneName, markName) {
      const z = api._zone(zoneName); if (!z) throw new Error('no zone ' + zoneName);
      const m = z.marks[markName]; if (!m) throw new Error('no mark ' + markName);
      game.world.setCurrent(zoneName);
      api.look(m.pos, m.look, m.fov); game.post.snapAdapt = true;
      // [deep] a district's neighbours, built and dropped as if the player had swum there
      if (game.deep && z.deep) { game.deep.settle(m.pos[0], m.pos[1], m.pos[2]); game.world.setCurrent(zoneName); game.world.refreshColliders(); }
      return Object.keys(z.marks);
    },
    // Resolves when the baked light of every district streamed in so far is loaded.
    settled() { return game.lightmaps ? game.lightmaps.settled() : Promise.resolve(); },
    // A zone by name; a district of the Deep is built first if it is not there yet.
    _zone(name) {
      if (!game.world.zones.has(name) && game.deep && game.deep.streamer.entries.has(name)) game.deep.load(name);
      return game.world.zones.get(name);
    },
    look(pos, target, fov) {
      game.freeCam = true;
      game.camera.position.set(pos[0], pos[1], pos[2]);
      game.camera.up.set(0, 1, 0); game.camera.lookAt(target[0], target[1], target[2]);
      if (fov) { game.camera.fov = fov; game.camera.updateProjectionMatrix(); }
      game.camera.updateMatrixWorld(true);
      if (game.player) game.player.syncFromCamera();
    },
    // All painted textures side by side (color on top, bumps below), for checking them by eye.
    texSheet(cell = 256) {
      const names = Object.keys(game.tex), c = document.createElement('canvas');
      c.width = cell * names.length; c.height = cell * 2;
      const g = c.getContext('2d');
      names.forEach((n, i) => {
        for (const [row, key] of [[0, 'map'], [1, 'normalMap']]) {
          const im = game.tex[n][key].image, t = document.createElement('canvas'); t.width = im.width; t.height = im.height;
          t.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(im.data.buffer.slice(0)), im.width, im.height), 0, 0);
          g.drawImage(t, i * cell, row * cell, cell, cell);
        }
        g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(n, i * cell + 6, 18);
      });
      return c.toDataURL('image/png');
    },
    // Numbers about the current picture: share of very dark and very bright pixels, mean brightness.
    stats() {
      game.render();
      const c = document.createElement('canvas'); c.width = 192; c.height = 108;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(game.canvas, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height).data; let dark = 0, bright = 0, sum = 0; const n = d.length / 4, L = [];
      for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; if (l < 8) dark++; if (l > 250) bright++; sum += l; L.push([l, i]); }
      // warmth: red/blue ratio of the brightest fifth and of the darkest fifth (above black)
      L.sort((a, b) => a[0] - b[0]);
      const rb = (part) => { let r = 0, bl = 0; for (const [, i] of part) { r += d[i]; bl += d[i + 2]; } return +(r / Math.max(1, bl)).toFixed(2); };
      const lit = L.filter((e) => e[0] >= 8);
      return { dark: +(100 * dark / n).toFixed(1), bright: +(100 * bright / n).toFixed(1), mean: +(sum / n / 255).toFixed(3),
        warmHi: rb(lit.slice(Math.floor(lit.length * 0.8))), warmLo: rb(lit.slice(0, Math.floor(lit.length * 0.2))),
        // spread: how far apart the bright and dark fifths are (in stops); flat pictures have a small spread
        spread: +Math.log2(Math.max(1, lit[Math.floor(lit.length * 0.9)]?.[0] || 1) / Math.max(1, lit[Math.floor(lit.length * 0.1)]?.[0] || 1)).toFixed(2) };
    },
    // Paint every surface plain white, to see the light alone (on = true) or restore (on = false).
    lightingOnly(on = true) {
      for (const m of Object.values(game.mats)) {
        if (!m.isMeshStandardMaterial || m.name === 'glass') continue;
        if (on && !m.userData.saved) { m.userData.saved = { map: m.map, color: m.color.clone() }; m.map = null; m.color.setRGB(0.6, 0.6, 0.6); m.needsUpdate = true; }
        if (!on && m.userData.saved) { m.map = m.userData.saved.map; m.color.copy(m.userData.saved.color); delete m.userData.saved; m.needsUpdate = true; }
      }
    },
    // Show or hide the light probes as small balls (lit by the probe grid itself).
    showProbes(on = true) {
      const z = game.world.current, e = game.gi.grids.get(z.name);
      if (!e) return 0;
      if (!api._probeGroup) {
        const grp = new THREE.Group(), geo = new THREE.SphereGeometry(0.12, 12, 8), mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
        const g = e.grid, r = g.resolution, v = new THREE.Vector3();
        for (let iy = 0; iy < r.y; iy++) for (let iz = 0; iz < r.z; iz++) for (let ix = 0; ix < r.x; ix++) { g.getProbePosition(ix, iy, iz, v); const m = new THREE.Mesh(geo, mat); m.position.copy(v); grp.add(m); }
        game.scene.add(grp); api._probeGroup = grp;
      }
      api._probeGroup.visible = on;
      return api._probeGroup.children.length;
    },
    marks(zoneName) { return Object.keys(api._zone(zoneName).marks); },
    // [talk] The dialogue engine (src/game/dialogue.js): who is here, the talk going on, echoes.
    get dialogue() { return game.talk ? game.talk.engine : null; },
    // Townsfolk, lines and echoes added at run time (the format of src/game/dialogue/index.js);
    // the people appear within a quarter of a second of play.
    addCast(cast) { game.talk.add(cast); game.talk.update(0, false); return game.talk.engine.present(game.world.current.name).map((p) => p.id); },
    // [/talk]
    // ---- playing by script (tests) -------------------------------------------------------
    // Hand the camera to the player: no title screen, no pointer lock needed. Keys still held
    // from before (pressed while the debug camera was on) are let go, so nothing old carries over.
    play() {
      game.started = true; game.paused = false; game.freeCam = false;
      game.player.input.clear();
      game.player.enabled = true;
      if (game.camera.fov !== game.settings.fov) { game.camera.fov = game.settings.fov; game.camera.updateProjectionMatrix(); }
      return api.player();
    },
    // Press (down = true) or release a key, by KeyboardEvent.code ('KeyW', 'Space', 'ShiftLeft'...).
    // It acts on the next update, exactly like a real key. Like a real key, it only drives the body
    // after play(): while a debug camera is on (look(), mark()) the body does not run, so a key
    // only counts as HELD (what play.js reads to hold E on a valve). A press is not turned into
    // 'interact' then: send game.events.emit('interact') yourself, or call play() first.
    key(code, down = true) { game.player.input.key(code, !!down); },
    // Move the mouse by (dx, dy) pixels (as if pointer lock were on). Ignored under a debug camera.
    mouse(dx = 0, dy = 0) { game.player.input.mouse(dx, dy); },
    // Makes a zone current and puts the player at one of its spawns ('start' by default). A new
    // game starts in the Kursaal; tests about another zone (the great hall) go there first with this.
    go(zoneName, spawn = 'start') {
      const z = game.world.zones.get(zoneName); if (!z) throw new Error('no zone ' + zoneName);
      const s = z.spawns[spawn]; if (!s) throw new Error('no spawn ' + spawn + ' in ' + zoneName);
      game.world.setCurrent(zoneName);
      game.player.teleport(s.pos, s.yaw || 0, 0);
      return api.player();
    },
    // Put the player's feet at (x, y, z), looking along yaw (0 = north, PI/2 = west) and pitch.
    teleport(x, y, z, yaw = 0, pitch = 0) { game.player.teleport([x, y, z], yaw, pitch); return api.player(); },
    // The player's body right now (and the height of the floor straight below it, for tests: looked
    // for from just under the top of the head, so a body sunk deep into a floor still finds it).
    player() {
      const p = game.player, m = p.motor, f = api.floorAt(m.position.x, m.position.y + m.height - 0.05, m.position.z);
      const r = (v) => Math.round(v * 1000) / 1000;
      return { pos: [r(m.position.x), r(m.position.y), r(m.position.z)], vel: [r(m.velocity.x), r(m.velocity.y), r(m.velocity.z)],
        state: m.state, grounded: m.grounded, crouched: m.crouched, breath: r(m.breath), yaw: r(m.yaw), pitch: r(m.pitch),
        height: r(m.height), depth: Number.isFinite(m.depth) ? r(m.depth) : null, flashlight: p.flashlight.on,
        floor: f ? r(f.y) : null, floorNy: f ? r(f.ny) : null, embed: r(m.body.penetration()) };
    },
    // Height of the first collision surface straight below (x, y, z): { y, ny } or null.
    floorAt(x, y, z) {
      const h = raycast(game.world.colliders, new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0), 200);
      return h ? { y: h.point.y, ny: h.ny } : null;
    },
    setTime(t) { game.env.targetTime = t; game.env.apply(t); },
    // The ray-traced view of the current camera, now: traces `samples` samples per pixel at
    // `scale` of the picture's size, then keeps it on screen until the camera moves (or until
    // raytrace(false)). Resolves to numbers about it (time, triangles, materials, lights).
    async raytrace(opts = {}) {
      if (opts === false) { game.raytrace.release(); game.render(); return null; }
      const r = await game.raytrace.render(opts);
      game.render();
      return r;
    },
    rtInfo() {
      const t = game.raytrace;
      return { state: t.state, samples: t.samples, mix: t.mix, photo: t.photo, still: +t.still.toFixed(3), overlay: !!game.post.overlay,
        status: game.ui && game.ui.hud ? game.ui.hud.statusText : null, perFrame: t.perFrame, ...t.stats };
    },
    info() {
      const r = game.renderer.info;
      const z = game.world.current;
      return { zoneTris: z.tris, proxyTris: z.proxyTris, calls: r.render.calls, tris: r.render.triangles, programs: r.programs ? r.programs.length : 0, textures: r.memory.textures, geometries: r.memory.geometries, time: game.time, gpu: gpuMemory(textureNames(game)) };
    },
  };
  window.__game = api;
  window.addEventListener('error', (e) => api.errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', (e) => api.errors.push(String(e.reason && e.reason.stack || e.reason)));
  return api;
}
