// gi.js: bounced light ("global illumination").
//
// In a real room, light does not stop where it first lands. A sunlit patch of floor glows and
// lights the ceiling; the ceiling lights the far wall, and so on. That is why shadows indoors
// are dim rather than black. Games usually pre-compute this for hours and store it. We cannot:
// our world changes (lamps switch on, the sun sets, pools fill).
//
// So each zone gets a 3D grid of "light probes". A probe is a point in the air that looks
// around in all six directions (a tiny 8x8 pixel picture each way) and remembers how much
// light arrives from where. Surfaces then ask the nearest probes "how bright is it around
// here?". Baking the probes a second time, while surfaces are already lit by the first
// answer, adds the second bounce. three.js ships the probe grid; this file decides where the
// grids go and when they are re-baked, a few probes per frame so the game never freezes.
//
// A zone with baked light (lightmaps.js) gets its probes from the offline bake instead: they are
// never rendered here, only mixed from their light layers (sun bounce, sky, lamps) whenever a
// layer's strength changes (setBaked / mixBaked below).
import * as THREE from 'three';
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';

// Out of the box a surface only uses a grid if it lies inside the grid's box. Our grids stop
// below roofs and vaults (probes above a roof would be outdoors and leak daylight down the
// walls), so let surfaces up to 8 m above or below still use the nearest layer of probes.
let chunkPatched = false;
function patchChunk() {
  if (chunkPatched) return; chunkPatched = true;
  const k = 'lightprobes_pars_fragment', a = 'vec3 margin = spacing * 0.01;';
  if (THREE.ShaderChunk[k] && THREE.ShaderChunk[k].includes(a)) THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(a, 'vec3 margin = vec3( spacing.x * 0.01, 8.0, spacing.z * 0.01 );');
  else console.warn('Hollow Spring: probe grid shader changed, vertical margin not applied');
}

export class GI {
  // slots: how many grids light the scene at once. Kept constant (see AGENTS.md).
  constructor(game, slots = 2) {
    patchChunk();
    this.game = game; this.slots = slots;
    this.grids = new Map();      // zone name -> { grid, baked, total }
    this.dummies = [];
    this.job = null;             // the re-bake in progress: { name, pass, next, passes }
    this.pending = new Set();    // zones waiting for a re-bake
    this.enabled = game.Q.gi > 0;     // live bounce light (rendered probes)
    // grids at all: live ones, or baked ones loaded from a zone's lightmap folder
    this.on = this.enabled || game.lmWanted === true;
    this.skyGain = 0.6;          // see env.js: dirty glass between the sky and the room
    this.bounces = game.giBounces ?? 2;   // extra passes after the direct one
    if (!this.on) return;
    for (let i = 0; i < slots; i++) {
      const d = new LightProbeGridWebGL(1, 1, 1, 1, 1, 1);
      d.position.set(0, -5000 - i * 10, 0); d.name = 'gi-dummy' + i; d.layers.enableAll();   // see onAllLayers in post.js
      // a black texture from the start (the live bake replaces it, if there is one): a grid only
      // counts once it has a texture, and the number of grids must never change (see AGENTS.md)
      d.texture = blackAtlas();
      game.scene.add(d); this.dummies.push(d);
    }
    if (!this.enabled) this.dummiesBaked = true;
  }

  // A zone file says where its air is:  b.gi = { min: [x,y,z], max: [x,y,z], res: [nx,ny,nz] }
  addZone(zone) {
    if (!this.enabled || !zone.gi) return;
    this._makeGrid(zone.name, zone.gi);
  }

  _makeGrid(name, { min, max, res }) {
    const old = this.grids.get(name);
    if (old) this.game.scene.remove(old.grid);
    const grid = new LightProbeGridWebGL(max[0] - min[0], max[1] - min[1], max[2] - min[2], res[0], res[1], res[2]);
    grid.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    grid.name = 'gi-' + name; grid.visible = false; grid.layers.enableAll();   // see onAllLayers in post.js
    this.game.scene.add(grid); grid.updateMatrixWorld(true); grid.updateBoundingBox();
    const e = { grid, baked: false, total: res[0] * res[1] * res[2] };
    this.grids.set(name, e);
    return e;
  }

  // A zone streamed out (the Deep's districts): its grid goes, and with it its picture.
  removeZone(name) {
    const e = this.grids.get(name);
    if (!e) return;
    this.game.scene.remove(e.grid);
    if (e.grid.texture && e.grid.texture.dispose) e.grid.texture.dispose();
    this.grids.delete(name); this.pending.delete(name);
  }

  // Baked probes for a zone (from lightmaps.js): probes = { min, max, res, data }, where data holds
  // per light layer, per probe (x fastest, then y, then z), 9 coefficients of r, g, b.
  // Call while loading, before anything is drawn (it may replace the zone's live grid).
  setBaked(zone, probes) {
    if (!this.on) return;
    const e = this._makeGrid(zone.name, probes);
    const [nx, ny, nz] = probes.res, depth = 7 * (nz + 2);
    const tex = new THREE.Data3DTexture(new Float32Array(nx * ny * depth * 4), nx, ny, depth);
    tex.format = THREE.RGBAFormat; tex.type = THREE.FloatType;
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    e.grid.texture = tex;
    e.baked = true; e.fixed = true;
    e.layers = probes.data; e.res = probes.res;
    this.pending.delete(zone.name);
  }

  // Adds up a baked zone's probe layers with these weights ([r,g,b] per layer) into its grid.
  // The layout is three.js's own (LightProbeGridWebGL): 7 sub-volumes stacked along z, each with
  // one copied slice before and after it; sub-volume j holds coefficients 4j..4j+3 of the 27.
  mixBaked(name, w) {
    const e = this.grids.get(name);
    if (!e || !e.fixed) return;
    const [nx, ny, nz] = e.res, count = nx * ny * nz, L = w.length, src = e.layers, out = e.grid.texture.image.data;
    const f = new Float32Array(28);
    for (let p = 0; p < count; p++) {
      for (let k = 0; k < 27; k++) {
        const c = k % 3;
        let v = 0;
        for (let l = 0; l < L; l++) v += w[l][c] * src[(l * count + p) * 27 + k];
        f[k] = v;
      }
      const ix = p % nx, iy = Math.floor(p / nx) % ny, iz = Math.floor(p / (nx * ny));
      for (let j = 0; j < 7; j++) {
        const base = j * (nz + 2);
        const put = (slice) => { const o = (ix + iy * nx + slice * nx * ny) * 4; out[o] = f[4 * j]; out[o + 1] = f[4 * j + 1]; out[o + 2] = f[4 * j + 2]; out[o + 3] = f[4 * j + 3]; };
        put(base + 1 + iz);
        if (iz === 0) put(base);
        if (iz === nz - 1) put(base + nz + 1);
      }
    }
    e.grid.texture.needsUpdate = true;
  }

  // Which zones' grids light the scene right now (current zone first, then neighbors).
  setActive(names) {
    if (!this.on) return;
    const want = names.map((n) => this.grids.get(n)).filter((g) => g && g.baked).slice(0, this.slots);
    for (const g of this.grids.values()) g.grid.visible = want.includes(g);
    this.dummies.forEach((d, i) => { d.visible = i < this.slots - want.length; });
    want.forEach((g, i) => { g.grid.priority = want.length - i; });
  }

  // Things that must not be in a probe's view: the sun's disc (its light is already counted as
  // direct light), stars, the flashlight.
  _withBakeState(fn) {
    const g = this.game, sky = g.env.sky.material.uniforms.showSunDisc, disc = sky.value, stars = g.env.stars.visible;
    const spot = g.player && g.player.flashlight ? g.player.flashlight.light : null, si = spot ? spot.intensity : 0;
    sky.value = 0; g.env.stars.visible = false; if (spot) spot.intensity = 0;
    const gain = g.env.sky.material.uniforms.uSkyGain, gv = gain.value; gain.value = this.skyGain;
    // Probes look at the simplified copy of every zone: same walls and colors, a fraction of the triangles.
    const zones = [...g.world.zones.values()];
    for (const z of zones) { z.full.visible = false; z.proxy.visible = true; }
    try { fn(); } finally {
      for (const z of zones) { z.full.visible = true; z.proxy.visible = false; }
      sky.value = disc; gain.value = gv; g.env.stars.visible = stars; if (spot) spot.intensity = si;
    }
  }

  _bake(entry, opts) {
    const g = this.game, t0 = performance.now();
    this._withBakeState(() => entry.grid.bake(g.renderer, g.scene, Object.assign({ cubemapSize: 8, near: 0.08, far: 300 }, opts)));
    g.renderer.shadowMap.needsUpdate = true;
    // how long one probe takes on this computer (smoothed), so later batches fit the time given
    const n = opts.count || 0;
    if (n > 0) { const per = (performance.now() - t0) / n; this.msPerProbe = this.msPerProbe ? this.msPerProbe * 0.8 + per * 0.2 : per; }
  }

  // Bakes a zone completely, like bakeNow, but in slices of about `sliceMs` with a pause for the
  // browser after each: a big zone (the Kursaal has thousands of probes) takes many seconds, and
  // done in one go the page would hang (and the loading bar stand still) the whole time.
  async bakeSpread(name, { sliceMs = 50, onProgress = null } = {}) {
    const e = this.grids.get(name); if (!e || e.fixed || !this.enabled) return;
    if (!this.dummiesBaked) { for (const d of this.dummies) this._withBakeState(() => d.bake(this.game.renderer, this.game.scene, { cubemapSize: 8, far: 1 })); this.dummiesBaked = true; }
    const passes = this.bounces + 1;
    for (let pass = 0; pass < passes; pass++) {
      for (let next = 0; next < e.total;) {
        const t0 = performance.now();
        while (next < e.total && performance.now() - t0 < sliceMs) {
          // a few probes at a time: as many as fit in what is left of the slice, at least one
          const left = sliceMs - (performance.now() - t0), count = this.msPerProbe ? Math.max(1, Math.min(e.total - next, Math.floor(left / this.msPerProbe))) : 1;
          this._bake(e, { start: next, count, pass });
          next += count;
        }
        if (onProgress) onProgress((pass * e.total + next) / (passes * e.total));
        await pause();
      }
    }
    e.baked = true;
    if (this.job && this.job.name === name) this.job = null;
    this.pending.delete(name);
  }

  // One pass over the whole grid, a few hundred probes at a time, waiting for the graphics driver
  // to finish each lot before asking for the next. Asked for in one go, the many small cube
  // pictures of a big zone (the Kursaal: 2592 probes, 6 pictures each) pile up in the driver
  // before any of them is drawn: a software renderer peaked at 6.9 GB that way, 6.0 GB in lots.
  _bakeInLots(e, pass, lot = 256) {
    const gl = this.game.renderer.getContext();
    for (let s = 0; s < e.total; s += lot) { this._bake(e, { start: s, count: Math.min(lot, e.total - s), pass }); gl.finish(); }
  }

  // Bake a whole zone at once (used while loading, behind the loading screen).
  bakeNow(name, bounces = this.bounces) {
    const e = this.grids.get(name); if (!e || e.fixed || !this.enabled) return;
    if (!this.dummiesBaked) { for (const d of this.dummies) this._withBakeState(() => d.bake(this.game.renderer, this.game.scene, { cubemapSize: 8, far: 1 })); this.dummiesBaked = true; }
    for (let p = 0; p <= bounces; p++) this._bakeInLots(e, p);
    e.baked = true;
    if (this.job && this.job.name === name) this.job = null;
    this.pending.delete(name);
  }

  // Ask for a gentle re-bake of a zone over the next seconds (after a lamp, the sun or a pool changed).
  request(name) { const e = this.grids.get(name); if (this.enabled && e && !e.fixed) this.pending.add(name); }
  get busy() { return !!this.job || this.pending.size > 0; }

  // Called every frame: bakes a few probes of the current job.
  update() {
    if (!this.enabled) return;
    if (!this.job) {
      const cur = this.game.world.current ? this.game.world.current.name : null;
      const name = this.pending.has(cur) ? cur : this.pending.values().next().value;
      if (!name) return;
      this.pending.delete(name);
      const e = this.grids.get(name);
      if (!e.baked) { this.bakeNow(name); return; }
      this.job = { name, pass: 0, next: 0, passes: this.bounces + 1 };
    }
    const j = this.job, e = this.grids.get(j.name);
    // As many probes as fit in a small share of the frame (Q.giMs milliseconds; giPerFrame at
    // most), never fewer than one. A fixed count would cost a big room's frame far more than a
    // small one's: every probe draws its whole surroundings six times.
    const Q = this.game.Q, fit = this.msPerProbe ? Math.floor((Q.giMs || 2) / this.msPerProbe) : 1;
    const count = Math.min(Math.max(1, Math.min(Q.giPerFrame, fit)), e.total - j.next);
    this._bake(e, { start: j.next, count, pass: j.pass });
    j.next += count;
    if (j.next >= e.total) { j.next = 0; j.pass++; if (j.pass >= j.passes) { this.job = null; this.game.events.emit('gi-done', j.name); } }
  }
}

// A moment for the browser (a timer, not the next frame: a page loading in a hidden tab gets no
// frames at all, but its timers still run).
const pause = () => new Promise((r) => setTimeout(r, 0));

// A probe-grid texture of zeros: a grid that adds no light.
function blackAtlas() {
  const t = new THREE.Data3DTexture(new Float32Array(7 * 3 * 4), 1, 1, 7 * 3);
  t.format = THREE.RGBAFormat; t.type = THREE.FloatType; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
