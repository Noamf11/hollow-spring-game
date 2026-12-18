// deep.js: the Deep while the game runs. Its districts come and go with the player (streaming),
// everything in it is under water, no daylight reaches it, and its performances play on.
//
// CONTRACT
//   game.deep = new Deep(game)       after the world, water, lamps and materials exist (main.js)
//   deep.update(dt)                  every frame, after env.update (it overrides the daylight)
//   deep.settle(x, y, z)             build and drop districts now, as if the player had waited
//                                    there (bookmarks, tests); deep.load(name) builds one now
//   deep.inside                      the camera is in the Deep's water
//   deep.loaded                      names of the districts built now
//   deep.streamer, deep.music        the streamer (src/world/stream.js), the music (src/audio/deepmusic.js)
//   deep.stats()                     { loaded, building, sliceMs, maxSliceMs, loads, unloads, cells, drawn, log }
//
// Why the districts are always all neighbours of each other: from inside one you can see into the
// next (the street opens into the cabaret lane, the Arrival onto the marionette steps), and the
// water, not walls, decides what is too far to see. What is drawn is decided per cell instead
// (deep.sets.js): only the cells within DEEP.stream.draw metres of the eye.
import { GU } from '../../engine/materials.js';
import { DEEP, deepZones, deepZoneAt, inBox, distToBox } from './deep.layout.js';
import { Streamer } from '../stream.js';
import { DeepMusic } from '../../audio/deepmusic.js';
import { Silt } from '../../engine/silt.js';
import { Skyline } from './deep.skyline.js';
import { deepMaterials, deepMats } from './deep.dress.js';
import { buildShaft, buildOpera } from './deep.opera.js';
import { buildCabaret, buildMarionette } from './deep.sets.js';
import { buildCrossing, buildVariety, buildRock, buildCircus, buildCliffs } from './deep.districts.js';

// The districts that exist so far, by zone id. The rest of the plan (deep.layout.js) waits.
export const DEEP_BUILDERS = { 'deep.shaft': buildShaft, 'deep.opera': buildOpera, 'deep.cabaret': buildCabaret, 'deep.marionette': buildMarionette,
  'deep.crossing': buildCrossing, 'deep.variety': buildVariety, 'deep.rock': buildRock, 'deep.circus': buildCircus, 'deep.cliffs': buildCliffs };

// In the Deep's water: inside its bounds, under the rock (y -12), or inside the shaft that comes
// down through it. (Between districts, along the avenues, it is water too.)
export function inDeepWater(x, y, z, L = DEEP) {
  return inBox(L.bounds, x, y, z) && y < L.shaft.breach.y && (y < L.top || inBox(L.shaft.area, x, y, z));
}

// How the drowned city looks (post.js reads these from fx while you are down here):
//   evMax   how far the eye adapts to the dark (automatic exposure: at most this many times brighter)
//   fog     share of the water's colour (DEEP.water.colour) the far water is drawn with
//   base, lift  the far water looking down (base) and how much lighter it is looking up (+ lift):
//           the light comes from the surface far overhead, so the water above is the lightest
//           thing there is, and below and level with you it closes in dark. (A flat haze of one
//           colour is what made the city read as a wall of fog.)
//   rays    faint shafts of that surface light seen looking up (stronger in the shallower districts)
//   sil, silK  big things stay darker than the open water behind them for longer than their own
//           colour lasts: the silhouettes of the theatres against the lighter water above
//   bloom, bloomFrom  lamps and bulbs glow with a halo in the water (from this brightness up:
//           lower than above water, where only the sun's glints should bloom)
//   fill    the water's own faint light on everything (a hemisphere light, murky green-grey from above)
//   silt    brightness of the floating specks in the water's own light (engine/silt.js)
export const DEEP_EYE = { evMax: 5, fog: 0.5, base: 0.12, lift: 1.4, rays: 0.9, sil: 0.6, silK: 0.01, bloom: 0.22, bloomFrom: 0.35, fill: 0.11, silt: 3 };
// A district with baked light (its probe grid: the water's light from above with its shadows, and
// every lamp and bulb shining on what is near it; see deep.sets.js): the live fill, which has no
// shadows, is turned down to this share there, and the baked layers count this much.
export const DEEP_BAKED = { fill: 0.35, sky: 0.2, lamps: 1 };

const DEEP_WEAR = { siltDark: 0.86, growth: 1, tides: [{ box: [DEEP.bounds.x0, DEEP.bounds.z0, DEEP.bounds.x1, DEEP.bounds.z1], y: -6, reach: 4, strength: 1, salt: 0 }] };

export class Deep {
  constructor(game) {
    this.game = game;
    const S = DEEP.stream;
    this.streamer = new Streamer({ load: S.load, unload: S.unload, linger: S.linger, sliceMs: S.sliceMs });
    this.loaded = [];
    for (const e of deepZones()) {
      const build = DEEP_BUILDERS[e.zone];
      if (build) this.streamer.register(e.zone, { area: e.area, build: () => build(deepMats(game.mats)), onLoad: (z) => this._load(z), onUnload: (z) => this._unload(z) });
    }
    this.music = new DeepMusic(game);
    for (const s of DEEP.stages) this.music.addStage(s);
    this.inside = false; this._saved = null; this.drawn = 0;
    // The specks in the water (drawn after the haze, each with its own: see engine/silt.js).
    // the Deep's own glowing surfaces (lit windows, neon, marquee boards: deep.dress.js)
    if (game.mats) deepMaterials(game.mats);
    this.silt = game.renderer ? new Silt(game) : null;
    // The city's skyline: the big masses of every district, as dark shapes only drawn beyond the
    // streamed cells' reach, so far theatres stand against the water above, and the far glow of
    // their lights (deep.skyline.js).
    this.skyline = game.renderer && game.scene ? new Skyline() : null;
    if (this.skyline) { this.skyline.mesh.visible = false; game.scene.add(this.skyline.mesh); }
    if (game.post && (this.silt || this.skyline)) {
      const prev = game.post.afterComp;
      game.post.afterComp = (r, target, depth, camera) => {
        if (prev) prev(r, target, depth, camera);
        if (this.skyline) this.skyline.draw(r, target, depth, camera);
        if (this.silt) this.silt.draw(r, target, depth, camera);
      };
    }
    // what the water answers down here: the surface far overhead, no current, and a diver
    // weighted to float level (see motor.js _swim)
    const q = { surfaceY: DEEP.water.surface, current: [0, 0], neutral: true, deep: true };
    if (game.water) game.water.extra = (x, y, z) => (inDeepWater(x, y, z) ? q : null);
  }

  load(name) { return this.streamer.loadNow(name); }

  settle(x, y, z) {
    for (const e of this.streamer.entries.values()) {
      const d = distToBox(e.area, x, y, z);
      if (d < this.streamer.load) this.streamer.loadNow(e.name);
      else if (d > this.streamer.unload) this.streamer.unloadNow(e.name);
    }
  }

  update(dt) {
    const g = this.game, c = g.camera.position, b = DEEP.shaft.breach;
    // Stream only once the player is at the breach or below it; up in the town, the districts
    // under it (the marionette quarter lies under the square) wait, and any left behind go.
    const near = c.y < b.y - 0.5 || Math.hypot(c.x - b.x, c.z - b.z) < 30;
    if (near) this.streamer.update(c.x, c.y, c.z, dt);
    else this.streamer.update(c.x, c.y + 1e4, c.z, dt);
    const inside = inDeepWater(c.x, c.y, c.z);
    if (inside) {
      const name = deepZoneAt(c.x, c.y, c.z);
      if (name && g.world.zones.has(name) && (!g.world.current || g.world.current.name !== name)) g.world.setCurrent(name);
      if (!this.inside) this._enter();
      this._dark();
    } else if (this.inside) this._leave();
    this.inside = inside;
    this._cull(c);
    this.music.update();
  }

  // Only the cells the water lets you see are drawn.
  _cull(c) {
    const W = this.game.world, far = DEEP.stream.draw;
    let n = 0;
    for (const name of this.loaded) {
      const z = W.zones.get(name);
      if (!z) continue;
      for (const cell of z.cells) { cell.group.visible = cell.box.distanceToPoint(c) < far; if (cell.group.visible) n++; }
    }
    this.drawn = n;
  }

  _load(zone) {
    const g = this.game;
    // Fifty years under water: everything is stained darker and silt has settled on whatever faces
    // up (the shaders' flood-line wear, with the line far above, in the shaft: engine/materials.js)
    if (!zone.wear) zone.wear = DEEP_WEAR;
    for (const l of zone.lamps) l.on = true;     // the drowned city's lamps never went out
    g.world.add(zone);
    if (g.lamps) g.lamps.addZone(zone);
    this.loaded.push(zone.name);
    // its baked light, once the file is in (the grids that light the scene are picked again then)
    if (g.lightmaps) g.lightmaps.loadProbes(zone, DEEP_BAKED).then((ok) => {
      const cur = g.world.current;
      if (ok && g.gi && cur && cur.deep) g.gi.setActive([cur.name, ...cur.neighbors]);
    });
    zone.neighbors = this.loaded;                // (one shared list: see the top of this file)
    const cur = g.world.current;
    zone.group.visible = !!(cur && cur.deep);
    if (cur && cur.deep) g.world.refreshColliders();
  }

  _unload(zone) {
    const g = this.game;
    if (g.lamps) g.lamps.removeZone(zone);
    if (g.lightmaps) g.lightmaps.dropProbes(zone);
    g.world.remove(zone.name);
    this.loaded.splice(this.loaded.indexOf(zone.name), 1);
    zone.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const c of zone.cells) if (c.colGeo) c.colGeo.dispose();
    if (!g.world.current) g.world.setCurrent(this.loaded.find((n) => g.world.zones.has(n)) || 'greatHall');
  }

  // Going under: the helmet lamp on, the room's reflection photo (of a sunny hall) put away.
  _enter() {
    const g = this.game, mats = g.mats;
    const fx = g.post ? g.post.fx : null;
    this._saved = { envDiffuse: GU.uEnvDiffuse.value, env: new Map(), evMax: fx ? fx.evMax : null, lamp: g.player && g.player.flashlight ? g.player.flashlight.on : false,
      fx: fx ? { bloom: fx.bloom, bloomThreshold: fx.bloomThreshold, waterFogBase: fx.waterFogBase, waterFogLift: fx.waterFogLift, waterRays: fx.waterRays, waterSil: fx.waterSil, waterSilK: fx.waterSilK } : null };
    for (const m of Object.values(mats)) if (m && m.envMapIntensity !== undefined) { this._saved.env.set(m, m.envMapIntensity); m.envMapIntensity = 0.04 * m.envMapIntensity; }
    if (g.player && g.player.flashlight) { g.player.flashlight.water = true; g.player.flashlight.toggle(true); }
    if (this.silt) this.silt.on = true;
    if (this.skyline) { this.skyline.mesh.visible = true; this.skyline.on = true; }
    // the halls up in the town are not seen from down here (the rock is between)
    for (const z of g.world.zones.values()) if (!z.deep) z.group.visible = false;
  }

  _leave() {
    const g = this.game, s = this._saved;
    if (s) {
      GU.uEnvDiffuse.value = s.envDiffuse;
      if (g.post && s.evMax !== null) g.post.fx.evMax = s.evMax;
      for (const [m, v] of s.env) m.envMapIntensity = v;
      if (g.player && g.player.flashlight) { g.player.flashlight.water = false; g.player.flashlight.toggle(s.lamp); }
      if (g.post && s.fx) Object.assign(g.post.fx, s.fx);
    }
    if (this.silt) this.silt.on = false;
    if (this.skyline) { this.skyline.mesh.visible = false; this.skyline.on = false; }
    this._saved = null;
    if (g.env) g.env.apply(g.env.time);
    // back up: the town's current zone again, drawn as before (setCurrent shows it and its neighbours)
    const back = g.world.current && !g.world.current.deep ? g.world.current.name : 'greatHall';
    g.world.current = null; g.world.setCurrent(back);
  }

  // Every frame down here: no sun, almost no sky, the dark water closing in at 20-35 m, lighter
  // overhead, the lamps glowing through it.
  _dark() {
    const g = this.game, env = g.env, W = DEEP.water, E = DEEP_EYE;
    if (env) {
      env.sun.intensity = 0;
      const cur = g.world.current, baked = !!(cur && g.lightmaps && g.lightmaps.probeZones.has(cur.name));
      env.fill.intensity = E.fill * (baked ? DEEP_BAKED.fill : 1); env.fill.color.setRGB(0.36, 0.44, 0.37); env.fill.groundColor.setRGB(0.06, 0.06, 0.05);
    }
    GU.uEnvDiffuse.value = 0;
    const fx = g.post && g.post.fx;
    if (fx) {
      // The eye may adapt a little to the dark, not all the way: the Deep must stay dark, with
      // the lamps and the helmet lamp's beam the brightest things in it.
      fx.evMax = E.evMax;
      fx.underwater = 1; fx.waterLevel = W.surface;
      fx.waterFogColor.setRGB(W.colour[0], W.colour[1], W.colour[2]).multiplyScalar(E.fog); fx.waterFogDensity = W.density;
      // the surface's light reaches the shallow districts (the marionettes, the opera) more than
      // the deep ones (the cliffs, 90 m down)
      const y = g.camera.position.y, shallow = Math.min(1, Math.max(0.25, (y + 95) / 60));
      fx.waterFogBase = E.base; fx.waterFogLift = E.lift * (0.6 + 0.4 * shallow); fx.waterRays = E.rays * shallow;
      fx.waterSil = E.sil; fx.waterSilK = E.silK; fx.bloom = E.bloom; fx.bloomThreshold = E.bloomFrom;
    }
    if (this.silt && fx) this.silt.update({ ambient: fx.waterFogColor, ambientK: E.silt, density: W.density });
    if (this.skyline && fx) this.skyline.update(g.camera, { density: W.density, height: g.post.targets?.comp?.height || 720 });
  }

  stats() {
    const s = this.streamer.stats, building = [...this.streamer.entries.values()].filter((e) => e.st === 'building' || e.st === 'queued').map((e) => e.name);
    let cells = 0; for (const n of this.loaded) { const z = this.game.world.zones.get(n); if (z) cells += z.cells.length; }
    return { loaded: [...this.loaded], building, sliceMs: +s.sliceMs.toFixed(2), maxSliceMs: +s.maxSliceMs.toFixed(2), loads: s.loads, unloads: s.unloads, cells, drawn: this.drawn, inside: this.inside, log: s.log.slice(-20) };
  }
}
