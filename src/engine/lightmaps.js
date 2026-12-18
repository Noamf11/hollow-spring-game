// lightmaps.js: baked light. Loads what tools/bake/bake.py ray-traced for a zone and hands it to
// every surface.
//
// The light that bounces around a hall (sunlight off the floor onto the ceiling, sky light
// through the glass, lamp light pooling under the arcades) is far too much work to trace while
// you play. So it is traced once, offline, with Blender's path tracer, and stored in pictures:
// for every few centimetres of every still surface, how much light arrives there. Each surface
// knows its place in those pictures (its 'hsLm' coordinates, given out by the kit while it
// builds the zone: src/world/kit/lightmapUV.js).
//
// The light is stored in three LAYERS, so each can still change while you play:
//   sun    sunlight after at least one bounce (the direct sun stays live, with sharp shadows)
//   sky    sky light through the windows and the glass vault, direct and bounced
//   lamps  all of the zone's lamps, direct and bounced, at full power
// The game adds them up:  light = sun * sunTint + sky * skyTint + lamps * lampLevel
// so lamps fade in and out with their switch, and a later mood (evening, storm) can tint the
// sun and sky layers without baking again.
//
// Things that move (balls, the player's things) and small repeated props are not in the
// pictures: they take their light from a grid of baked light probes (see gi.js, setBaked).
//
// A zone's pictures only fit the exact geometry they were baked for. The kit computes a
// fingerprint ("hash") of the geometry and its lightmap places; lightmap.json carries the
// fingerprint of the bake. If they differ (someone moved a wall and did not bake again), the
// zone falls back to the live bounce light of gi.js, with one warning in test mode.
import * as THREE from 'three';
import { GU } from './materials.js';
import { RGBM_ENCODING } from './rgbm.js';

// The probe numbers of a bake as written by tools/bake/encode.py: little-endian float32 bytes,
// base64 in a JSON file. Returns them bit for bit as a Float32Array.
export function decodeProbes(j) {
  if (!j || typeof j.data !== 'string') throw new Error('probes: no data');
  const bin = atob(j.data), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  if (u8.length % 4) throw new Error(`probes: ${u8.length} bytes is not whole numbers`);
  const f = new Float32Array(u8.buffer);
  if (j.count != null && f.length !== j.count) throw new Error(`probes: ${f.length} numbers, the file says ${j.count}`);
  return f;
}

export const LM_LAYERS = ['sun', 'sky', 'lamps'];
// A zone baked at dusk too (docs/town.md, section 9; tools/bake/dusk.py) has these two more: its
// sun and sky layers as they fall at dusk. They are cross-faded with the golden pair as the clock runs.
export const LM_DUSK = ['sunDusk', 'skyDusk'];
export const LM_SLOTS = LM_LAYERS.length + LM_DUSK.length;   // layer weights per zone slot in the shader

// The layers this bake has, in the order its pages are packed: the dusk pair only if complete.
export function zoneLayers(man) {
  const names = new Set((man.layers || []).map((l) => l.name));
  return man.bakeDusk && LM_DUSK.every((n) => names.has(n)) ? [...LM_LAYERS, ...LM_DUSK] : LM_LAYERS;
}

// How far dusk has come, 0 (golden hour, time 0.2 or less) to 1 (time 1.8 on; the dusk bake is at 2).
export function duskShare(time) {
  const x = Math.min(1, Math.max(0, ((time || 0) - 0.2) / 1.6));
  return x * x * (3 - 2 * x);
}
export const LM_MAX_ZONES = 8;       // zones whose baked light can be loaded at once (shader arrays, materials.js)
export const LM_LOADED = 4096;       // hsLm.z of a surface whose zone's baked light is loaded: 4096 + zone slot

// Is this bake right for this zone? Returns null if yes, else the reason in plain words.
export function checkManifest(man, zone) {
  const want = zone && zone.lightmap;
  if (!want) return 'the zone has no lightmap places';
  if (!man) return 'no baked light found (bake it: see AGENTS.md, "Baked light")';
  if (man.version !== 1 || man.encoding !== RGBM_ENCODING) return `unknown lightmap format (${man.encoding})`;
  if (man.hash !== want.hash) return `the baked light is for other geometry (bake ${man.hash}, zone now ${want.hash}): bake again`;
  if (man.pages !== want.pages || man.size !== want.size) return `page count or size differs (bake ${man.pages} x ${man.size}, zone ${want.pages} x ${want.size})`;
  const names = (man.layers || []).map((l) => l.name);
  const miss = LM_LAYERS.filter((n) => !names.includes(n));
  if (miss.length) return `light layer missing: ${miss.join(', ')}`;
  return null;
}

// How much each layer counts right now. Returns [[r,g,b] per layer], in the order of zoneLayers(man).
//   sun:   today's sun colour and strength, relative to the sun at the bake
//   sky:   today's sky light, relative to the sky at the bake
//   lamps: how far the zone's lamps are on, weighted by power (0 = all off, 1 = all on)
//   sunDusk, skyDusk (if baked): the same against the dusk bake's sun and sky, times duskShare(now.time);
//          the golden pair then counts 1 - duskShare
export function layerWeights(man, now) {
  const ratio = (c, i, b) => [0, 1, 2].map((k) => (c[k] * i) / Math.max(1e-6, b.color[k] * b.intensity));
  const w = [ratio(now.sun, now.sunI, man.bake.sun), ratio(now.fill, now.fillI, man.bake.fill), [now.lamps, now.lamps, now.lamps]];
  if (zoneLayers(man).length === LM_LAYERS.length) return w;
  const k = duskShare(now.time), times = (v, f) => v.map((x) => x * f);
  return [times(w[0], 1 - k), times(w[1], 1 - k), w[2],
    times(ratio(now.sun, now.sunI, man.bakeDusk.sun), k), times(ratio(now.fill, now.fillI, man.bakeDusk.fill), k)];
}

// Power-weighted share of the lamps that is lit (their `shown` level, see lamps.js).
export function lampLevel(lamps, groups) {
  let on = 0, all = 0;
  for (const l of lamps) {
    if (groups && !groups.includes(l.group)) continue;
    all += l.power; on += l.power * (l.shown ?? (l.on ? 1 : 0));
  }
  return all > 0 ? on / all : 0;
}

export class Lightmaps {
  // opts (for tests): fetchJSON(url), fetchBin(url), loadPixels(url) -> {width, height, data}, warn(text)
  constructor(game, opts = {}) {
    this.game = game;
    this.enabled = game.lmWanted !== false;
    this.zones = new Map();          // zone name -> { zone, man, slot, base, probes }
    this.active = false;             // true once at least one zone has baked light
    this.warned = false;
    this.texture = null;
    this.opts = opts;
    this.scale = game.Q && game.Q.lm ? game.Q.lm : 1;   // 0.5: half-size pages (low quality, a quarter of the memory)
    this._w = [];                    // last weights per zone, to skip work when nothing changed
    this.probeZones = new Set();     // the Deep's districts whose baked probe grid is in use
    this.pending = new Set();        // their loads under way (settled() waits for them)
  }

  // The Deep's districts are baked into their probe grid only, no pages: the water's light from
  // the surface ('sky') and every lamp and glowing bulb, neon tube and lit window ('lamps'), seen
  // through the water. They are streamed in and out as you swim, so this runs then, not at the
  // start. weights: { sky, lamps } how much each layer counts (deep.js). The Deep's light never
  // changes (its lamps never went out), so the grid is mixed once.
  loadProbes(zone, weights) {
    const p = this._loadProbes(zone, weights).catch((e) => { this._warn(`${zone.name}: ${e && e.message || e}`); return false; });
    this.pending.add(p); p.finally(() => this.pending.delete(p));
    return p;
  }

  async _loadProbes(zone, weights) {
    const gi = this.game.gi;
    if (!this.enabled || !zone.probeGrid || !gi || !gi.on) return false;
    let man = null;
    try { man = await this._json(this._url(zone.name, 'lightmap.json')); } catch (e) { man = null; }
    if (!man || man.encoding !== 'probes-only' || !man.probes) { this._warn(`${zone.name}: no baked light found (bake it: see AGENTS.md, "Baked light")`); return false; }
    if (man.probeKey !== zone.probeKey) { this._warn(`${zone.name}: the baked light is for other lamps (bake ${man.probeKey}, zone now ${zone.probeKey}): bake again`); return false; }
    const pr = man.probes, count = pr.res[0] * pr.res[1] * pr.res[2];
    const raw = await this._bin(this._url(zone.name, pr.file));
    if (raw.length !== pr.layers.length * count * 27) throw new Error(`${pr.file}: ${raw.length} numbers, expected ${pr.layers.length * count * 27}`);
    if (!this.game.world.zones.has(zone.name)) return false;    // streamed out again meanwhile
    gi.setBaked(zone, { min: pr.min, max: pr.max, res: pr.res, data: raw });
    gi.mixBaked(zone.name, pr.layers.map((n) => { const w = weights[n] ?? 0; return [w, w, w]; }));
    this.probeZones.add(zone.name);
    return true;
  }

  dropProbes(zone) {
    if (this.probeZones.delete(zone.name) && this.game.gi) this.game.gi.removeZone(zone.name);
  }

  // Resolves once every district's baked light that was asked for is in (tests and pictures).
  settled() { return Promise.all([...this.pending]); }

  _warn(text) {
    // one warning, in test mode only: a player cannot do anything about it, a developer can
    if (this.warned || !this.game.test) return;
    this.warned = true;
    (this.opts.warn || console.warn)(`Hollow Spring: baked light not used, live bounce light instead. ${text}`);
  }

  // (a district of the Deep, 'deep.opera', keeps its bake in assets/lightmaps/deep_opera/)
  _url(zoneName, file) { return new URL(`../../assets/lightmaps/${zoneName.replace(/\./g, '_')}/${file}`, import.meta.url).href; }

  async _json(url) {
    if (this.opts.fetchJSON) return this.opts.fetchJSON(url);
    const r = await fetch(url);
    if (!r.ok) return null;
    return r.json();
  }

  async _bin(url) {
    if (this.opts.fetchBin) return this.opts.fetchBin(url);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    // Bakes store the probe numbers as base64 in JSON (the page host serves no .bin files);
    // an older bake may still have the raw .bin file.
    if (/\.json$/.test(url)) return decodeProbes(await r.json());
    return new Float32Array(await r.arrayBuffer());
  }

  // The pixels of one picture, exactly as stored: no colour management, no alpha games.
  async _pixels(url) {
    if (this.opts.loadPixels) return this.opts.loadPixels(url);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height);
    bmp.close && bmp.close();
    return { width: d.width, height: d.height, data: d.data };
  }

  // Loads the baked light of these zones (all at once: they share one texture). Zones without a
  // matching bake keep the live bounce light. Call while loading, before anything is drawn.
  async load(zones) {
    if (!this.enabled) return false;
    const ok = [];
    for (const zone of zones) {
      if (!zone.lightmap || ok.length >= LM_MAX_ZONES) continue;
      let man = null;
      try { man = await this._json(this._url(zone.name, 'lightmap.json')); } catch (e) { man = null; }
      const why = checkManifest(man, zone);
      if (why) { this._warn(`${zone.name}: ${why}`); continue; }
      ok.push({ zone, man });
    }
    if (!ok.length) return false;
    try {
      await this._build(ok);
    } catch (e) {
      this._warn(`could not read the pictures: ${e && e.message || e}`);
      return false;
    }
    return true;
  }

  async _build(list) {
    const size = list[0].man.size;
    if (list.some((z) => z.man.size !== size)) throw new Error('zones baked with different page sizes');
    const n = Math.max(1, Math.round(size * this.scale)), step = size / n;
    // Each zone's pages hold its layers one after another (3, or 5 with the dusk pair); z.base is
    // where the zone starts, counted in texture layers.
    let layers = 0;
    list.forEach((z, i) => { z.names = zoneLayers(z.man); z.slot = i; z.base = layers; layers += z.man.pages * z.names.length; });
    const data = new Uint8Array(n * n * 4 * layers);
    for (const z of list) {
      const L = z.names.length;
      for (let li = 0; li < L; li++) {
        const layer = z.man.layers.find((l) => l.name === z.names[li]);
        for (let p = 0; p < z.man.pages; p++) {
          const f = layer.files[p];
          const [c, m] = await Promise.all([this._pixels(this._url(z.zone.name, f.rgb)), this._pixels(this._url(z.zone.name, f.m))]);
          if (c.width !== size || c.height !== size || m.width !== size || m.height !== size) throw new Error(`${f.rgb}: wrong size`);
          packSlot(data, (z.base + p * L + li) * n * n * 4, c.data, m.data, size, step);
        }
      }
      if (z.man.probes) {
        const pr = z.man.probes, count = pr.res[0] * pr.res[1] * pr.res[2];
        const raw = await this._bin(this._url(z.zone.name, pr.file));
        if (raw.length !== L * count * 27) throw new Error(`${pr.file}: ${raw.length} numbers, expected ${L * count * 27}`);
        z.probes = { min: pr.min, max: pr.max, res: pr.res, data: raw };
      }
    }
    const t = new THREE.DataArrayTexture(data, n, n, layers);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.minFilter = t.magFilter = THREE.LinearFilter;   // no mipmaps: every texel belongs to one chart, smaller copies would mix charts
    t.generateMipmaps = false; t.flipY = false; t.premultiplyAlpha = false; t.unpackAlignment = 4;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.NoColorSpace;                 // numbers, not colours to convert
    t.needsUpdate = true;
    // once the graphics card has its copy, our copy (about 100 MB for a big zone) can go
    t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };
    this.texture = t;
    GU.tHsLm.value = t;
    for (const z of list) {
      this.zones.set(z.zone.name, z);
      GU.uLmBase.value[z.slot] = z.base; GU.uLmN.value[z.slot] = z.names.length;
      // mark the zone's lightmapped surfaces as loaded (and which zone they belong to)
      z.zone.full.traverse((o) => {
        const a = o.geometry && o.geometry.attributes.hsLm;
        if (!a) return;
        for (let i = 2; i < a.array.length; i += 3) a.array[i] = LM_LOADED + z.slot;
        a.needsUpdate = true;
      });
      if (z.probes && this.game.gi) this.game.gi.setBaked(z.zone, z.probes);
    }
    GU.uLmOn.value = 1;
    this.active = true;
    this.update(true);
  }

  // Every frame: how strong each layer is right now (sun and sky from env.js, lamps from lamps.js).
  update(force = false) {
    if (!this.active) return;
    const env = this.game.env, cur = env.cur;
    const now = { sun: [env.sun.color.r, env.sun.color.g, env.sun.color.b], sunI: env.sun.intensity, fill: cur.fill, fillI: cur.fillI, lamps: 0, time: env.time };
    for (const z of this.zones.values()) {
      now.lamps = lampLevel(z.zone.lamps || [], z.man.layers.find((l) => l.name === 'lamps').groups);
      const w = layerWeights(z.man, now);
      const prev = this._w[z.slot];
      if (!force && prev && w.every((c, i) => c.every((v, k) => Math.abs(v - prev[i][k]) <= 1e-3 * Math.max(1e-3, prev[i][k])))) continue;
      this._w[z.slot] = w;
      // the shader gets weight * range * pi (pi: the bake stores light per unit angle, the shader wants all the light arriving)
      z.names.forEach((name, li) => {
        const r = z.man.layers.find((l) => l.name === name).range * Math.PI;
        GU.uLmW.value[z.slot * LM_SLOTS + li].set(w[li][0] * r, w[li][1] * r, w[li][2] * r);
      });
      if (z.probes && this.game.gi) this.game.gi.mixBaked(z.zone.name, w);
    }
  }
}

// One page of one layer into the texture: colour from the colour picture, M (from the second,
// grey picture) into alpha. With step 2 (half size), each texel is the average of four.
export function packSlot(out, off, c, m, size, step) {
  if (step === 1) {
    for (let i = 0, n = size * size * 4; i < n; i += 4) {
      out[off + i] = c[i]; out[off + i + 1] = c[i + 1]; out[off + i + 2] = c[i + 2]; out[off + i + 3] = m[i];
    }
    return;
  }
  // A smaller page: each new pixel is the average of the old pixels it covers, weighted by how
  // much of each it covers (at 0.75 size a new pixel covers 1 1/3 old ones each way; before, the
  // loop took whole old pixels only, so the medium preset read the top-left three quarters of
  // every page, stretched: light from the wrong places all over every zone). Two passes, across
  // then down. Averaging RGBM texels directly is slightly wrong in bright/dark mixes, but the
  // texels of a block almost always belong to the same smooth patch of light.
  const n = Math.round(size / step), T = axisTaps(size, n);
  if (!_tmp || _tmp.length < size * n * 4) _tmp = new Float32Array(size * n * 4);
  const tmp = _tmp;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < n; x++) {
      const t = T[x]; let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < t.length; k += 2) { const i = (row + t[k]) * 4, w = t[k + 1]; r += c[i] * w; g += c[i + 1] * w; b += c[i + 2] * w; a += m[i] * w; }
      const o = (y * n + x) * 4; tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b; tmp[o + 3] = a;
    }
  }
  for (let y = 0; y < n; y++) {
    const t = T[y];
    for (let x = 0; x < n; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < t.length; k += 2) { const i = (t[k] * n + x) * 4, w = t[k + 1]; r += tmp[i] * w; g += tmp[i + 1] * w; b += tmp[i + 2] * w; a += tmp[i + 3] * w; }
      const o = off + (y * n + x) * 4; out[o] = r + 0.5; out[o + 1] = g + 0.5; out[o + 2] = b + 0.5; out[o + 3] = a + 0.5;
    }
  }
}
let _tmp = null;

// For each of n new pixels along one side of a page `size` pixels long: the old pixels it covers
// and how much of it each one makes up, as a flat list [old, weight, old, weight, ...].
export function axisTaps(size, n) {
  const step = size / n, taps = [];
  for (let i = 0; i < n; i++) {
    const a = i * step, b = a + step, t = [];
    for (let s = Math.floor(a); s < b - 1e-9; s++) { const w = Math.min(b, s + 1) - Math.max(a, s); if (w > 1e-9) t.push(s, w / step); }
    taps.push(t);
  }
  return taps;
}
