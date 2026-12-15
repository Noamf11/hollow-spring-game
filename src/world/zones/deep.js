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
import { buildShaft, buildOpera } from './deep.opera.js';
import { buildCabaret, buildMarionette } from './deep.sets.js';

// The districts that exist so far, by zone id. The rest of the plan (deep.layout.js) waits.
export const DEEP_BUILDERS = { 'deep.shaft': buildShaft, 'deep.opera': buildOpera, 'deep.cabaret': buildCabaret, 'deep.marionette': buildMarionette };

// In the Deep's water: inside its bounds, under the rock (y -12), or inside the shaft that comes
// down through it. (Between districts, along the avenues, it is water too.)
export function inDeepWater(x, y, z, L = DEEP) {
  return inBox(L.bounds, x, y, z) && y < L.shaft.breach.y && (y < L.top || inBox(L.shaft.area, x, y, z));
}

// How far the eye adapts down here (post.js automatic exposure: at most this many times brighter).
// fog: share of the water's colour (DEEP.water.colour) the far water is drawn with. The post pass
// lifts the fog toward the surface side (up to 1.6 times) and the eye then adapts up to evMax
// times; without this the far water would glow teal instead of closing in, dark.
export const DEEP_EYE = { evMax: 4, fog: 0.3 };

export class Deep {
  constructor(game) {
    this.game = game;
    const S = DEEP.stream;
    this.streamer = new Streamer({ load: S.load, unload: S.unload, linger: S.linger, sliceMs: S.sliceMs });
    this.loaded = [];
    for (const e of deepZones()) {
      const build = DEEP_BUILDERS[e.zone];
      if (build) this.streamer.register(e.zone, { area: e.area, build: () => build(game.mats), onLoad: (z) => this._load(z), onUnload: (z) => this._unload(z) });
    }
    this.music = new DeepMusic(game);
    for (const s of DEEP.stages) this.music.addStage(s);
    this.inside = false; this._saved = null; this.drawn = 0;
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
    for (const l of zone.lamps) l.on = true;     // the drowned city's lamps never went out
    g.world.add(zone);
    if (g.lamps) g.lamps.addZone(zone);
    this.loaded.push(zone.name);
    zone.neighbors = this.loaded;                // (one shared list: see the top of this file)
    const cur = g.world.current;
    zone.group.visible = !!(cur && cur.deep);
    if (cur && cur.deep) g.world.refreshColliders();
  }

  _unload(zone) {
    const g = this.game;
    if (g.lamps) g.lamps.removeZone(zone);
    g.world.remove(zone.name);
    this.loaded.splice(this.loaded.indexOf(zone.name), 1);
    zone.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const c of zone.cells) if (c.colGeo) c.colGeo.dispose();
    if (!g.world.current) g.world.setCurrent(this.loaded.find((n) => g.world.zones.has(n)) || 'greatHall');
  }

  // Going under: the helmet lamp on, the room's reflection photo (of a sunny hall) put away.
  _enter() {
    const g = this.game, mats = g.mats;
    this._saved = { envDiffuse: GU.uEnvDiffuse.value, env: new Map(), evMax: g.post ? g.post.fx.evMax : null, lamp: g.player && g.player.flashlight ? g.player.flashlight.on : false };
    for (const m of Object.values(mats)) if (m && m.envMapIntensity !== undefined) { this._saved.env.set(m, m.envMapIntensity); m.envMapIntensity = 0.04 * m.envMapIntensity; }
    if (g.player && g.player.flashlight) g.player.flashlight.toggle(true);
    // the halls up in the town are not seen from down here (the rock is between)
    for (const z of g.world.zones.values()) if (!z.deep) z.group.visible = false;
  }

  _leave() {
    const g = this.game, s = this._saved;
    if (s) {
      GU.uEnvDiffuse.value = s.envDiffuse;
      if (g.post && s.evMax !== null) g.post.fx.evMax = s.evMax;
      for (const [m, v] of s.env) m.envMapIntensity = v;
      if (g.player && g.player.flashlight) g.player.flashlight.toggle(s.lamp);
    }
    this._saved = null;
    if (g.env) g.env.apply(g.env.time);
    // back up: the town's current zone again, drawn as before (setCurrent shows it and its neighbours)
    const back = g.world.current && !g.world.current.deep ? g.world.current.name : 'greatHall';
    g.world.current = null; g.world.setCurrent(back);
  }

  // Every frame down here: no sun, almost no sky, the dark water closing in at 20-35 m.
  _dark() {
    const g = this.game, env = g.env, W = DEEP.water;
    if (env) {
      env.sun.intensity = 0;
      env.fill.intensity = 0.025; env.fill.color.setRGB(0.3, 0.55, 0.6); env.fill.groundColor.setRGB(0.05, 0.06, 0.05);
    }
    GU.uEnvDiffuse.value = 0;
    const fx = g.post && g.post.fx;
    if (fx) {
      // The eye may adapt a little to the dark, not all the way: the Deep must stay dark, with
      // the lamps and the helmet lamp's beam the brightest things in it.
      fx.evMax = DEEP_EYE.evMax;
      fx.underwater = 1; fx.waterLevel = W.surface;
      fx.waterFogColor.setRGB(W.colour[0], W.colour[1], W.colour[2]).multiplyScalar(DEEP_EYE.fog); fx.waterFogDensity = W.density;
    }
  }

  stats() {
    const s = this.streamer.stats, building = [...this.streamer.entries.values()].filter((e) => e.st === 'building' || e.st === 'queued').map((e) => e.name);
    let cells = 0; for (const n of this.loaded) { const z = this.game.world.zones.get(n); if (z) cells += z.cells.length; }
    return { loaded: [...this.loaded], building, sliceMs: +s.sliceMs.toFixed(2), maxSliceMs: +s.maxSliceMs.toFixed(2), loads: s.loads, unloads: s.unloads, cells, drawn: this.drawn, inside: this.inside, log: s.log.slice(-20) };
  }
}
