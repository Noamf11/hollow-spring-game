// Sound: footsteps, the room's echo, the hall's quiet life, the music and every sound the play
// layer asks for. All made by code with Web Audio, except the hall music (assets/audio).
//
// CONTRACT:
//   new Audio(game)
//   audio.start()                called from a click (browsers only allow sound after one). Until
//                                then every call below does nothing, silently: tests and the title
//                                screen never make a sound or a warning.
//   audio.update(dt)             listener follows game.camera; ambience follows the zone
//   audio.footstep(surface, speed)   surface = material name under the player ('floorStone', 'tileTeal', 'wood', 'water'...)
//   audio.land(surface, impact)  after a jump or fall; impact 0..1
//   audio.splash(x, y, z, strength)  water entry / thrown object
//   audio.play(name, { pos, volume })  one-shot named sound (ui clicks, switches, valves)
//   audio.setUnderwater(on)      muffle everything
//   audio.volume                 0..1 master volume (settings)
// Added (backward compatible):
//   audio.setMusicLayer(n)       0 silence, 1 hall music, 2 + glassy bells (default), 3 + a warm drone
//   audio.started, audio.ctx     the AudioContext once start() has run (null before)
//   audio.engine                 the SoundEngine (src/audio/engine.js): the mix, the voices
//   footstep speed is in m/s (the player's horizontal speed): crouching is soft, sprinting loud.
//   footstep surface: a mesh's material name; marks on it ('inst:marble', 'stone|ns') are ignored.
//   play() names: click, ui, door, token, pickup, throw, bounce, bounceSoft, clank, creak, valve,
//     switch (the list is SOUNDS in src/audio/sounds.js). An unknown name warns once, then is quiet.
//   It listens to game.events: 'settings' (settings.volume and .music, 0..1), 'menu' (true/false,
//   or { open }) and 'pause' (true/false): music softens under a menu; 'zone': a new room's echo.
//   A zone may list smaller rooms in it (zones.js `rooms`: the Kursaal's foyer); standing in one,
//   the listener hears that room's echo.
//   It reads, when they exist: game.play.state.flag() (the pool filling: water pours at the spout),
//   game.play.tokens (which note a token rings), game.lamps.known (a faint hum near lit lamps),
//   game.water.query() and .bodies (where the water surface is; a running fountain trickles),
//   game.world.current (the room).
//   splash() with a strength under 0.08 is a single drop and plips like one. The water system
//   sends one for every drop it draws falling from the roof; while those come, the ambience
//   leaves out its own drips, so every drip heard has its ripple.
import { SoundEngine, toXYZ } from './engine.js';
import { SOUNDS, LOOPS } from './sounds.js';
import { Ambience } from './ambience.js';
import { Music } from './music.js';
import { zoneSound } from './zones.js';
// [attendant cues] the Attendant's and the lockers' sounds, made by code (cues.js): play() and
// loop() hand their names on (attendantStep, lanternCreak, hideBreath, lockerOpen, lockerClose;
// loop attendantDrone), and they go through the same mix (the sfx bus, so volume and the
// underwater muffle apply to them as to every other sound).
import { Cues } from './cues.js';

const AHEAD = 0.3;               // sounds are scheduled this far ahead (s): smooth even if a frame is late
const DROP = 0.08;               // a splash weaker than this is one drop
const DROPS_FOR = 20;            // after a drop from the water system, the ambience leaves drips to it this long (s)
const ROOM_CHECK = 0.2;          // how often (s) to look which of a zone's rooms the listener is in
// Lamp hum: how many lamps at once, how far it carries (m), how loud: at the edge of hearing, so
// it is noticed only standing right under a lamp in a quiet moment.
export const HUM = { voices: 3, reach: 9, level: 0.008 };
const warned = new Set();
const warnOnce = (text) => { if (!warned.has(text)) { warned.add(text); console.warn('sound: ' + text); } };

export class Audio {
  constructor(game) {
    this.game = game;
    this.ctx = null; this.engine = null; this.started = false;
    this._volume = game && game.settings && Number.isFinite(game.settings.volume) ? game.settings.volume : 0.8;
    this.underwater = false; this.menuOpen = false; this.paused = false; this.layer = 2;
    this.musicUrl = new URL('../../assets/audio/music_hall.mp3', import.meta.url).href;
    this.loops = new Map(); this.hums = null; this.lastDrop = -Infinity;
    // (its own level stays 1: the engine's mix already applies the volume)
    this.cues = new Cues(game, { volume: 1 });
    const ev = game && game.events;
    if (ev) {
      ev.on('settings', (s) => this._levels(s));
      ev.on('menu', (m) => { this.menuOpen = m && typeof m === 'object' ? !!m.open : !!m; this._menu(); });
      ev.on('pause', (on) => { this.paused = !!on; this._menu(); });
      ev.on('zone', (z) => { if (this.engine) this._enterZone(z); });
    }
    // A hidden tab makes no sound and uses no time (the browser would keep the music playing).
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx || !this.started) return;
        try { (document.hidden ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); } catch (e) { /* not supported */ }
      });
    }
  }

  get volume() { return this._volume; }
  set volume(v) { if (Number.isFinite(v)) { this._volume = v; if (this.engine) this.engine.setLevels({ volume: v }); } }

  // ---- start ----------------------------------------------------------------------------------
  // opts.context: use this context instead of making one (the unit tests pass a stand-in).
  start(opts = {}) {
    if (this.started) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return true; }
    const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
    if (!opts.context && !AC) return false;            // no Web Audio here: the game stays silent
    this.ctx = opts.context || new AC({ latencyHint: 'interactive' });
    if (this.ctx.state === 'suspended' && this.ctx.resume) this.ctx.resume().catch(() => {});
    this.engine = new SoundEngine(this.ctx, { seed: opts.seed });
    this.started = true;
    this.cues.start(this.ctx, this.engine.bus.sfx);
    const s = (this.game && this.game.settings) || {};
    this.engine.setLevels({ volume: this._volume, music: Number.isFinite(s.music) ? s.music : 0.6 });
    this._menu();
    if (this.underwater) this.setUnderwater(true);
    this.music = new Music(this.engine);
    this.music.setLayer(this.layer);
    this.music.start(this.engine.now + 0.1);
    // The room's echo takes a fifth of a second to work out, and the music file a moment to
    // load: both happen just after the click, so the click itself stays quick.
    const later = () => { this._enterZone(this.game && this.game.world ? this.game.world.current : null); if (opts.music !== false) this._loadMusic(); };
    if (opts.sync) later(); else setTimeout(later, 0);
    return true;
  }

  async _loadMusic() {
    try {
      const res = await fetch(this.musicUrl);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const bytes = await res.arrayBuffer();
      this.music.setBed(await decodeSmall(this.ctx, bytes));
    } catch (e) { warnOnce('the hall music could not be loaded (' + (e && e.message || e) + ')'); }
  }

  _enterZone(zone) {
    if (!this.engine || !zone || zone === this.zone) return;
    this.zone = zone;
    this.zs = zoneSound(zone);
    this.room = this._roomAt(this._ear());
    this.engine.setRoom(this.room ? this.room.acoustics : this.zs.acoustics);
    this.roomCheck = this.engine.now + ROOM_CHECK;
    this._prepareRooms();
    if (this.ambience) this.ambience.stop(2);
    for (const l of this.loops.values()) l.v.stop(1.5);
    this.loops.clear();
    this.ambience = new Ambience(this.engine, this.zs.ambience, this._waterEnv(zone));
    this.ambience.start(this.engine.now + 0.2);
  }

  // Which of the zone's rooms holds this point (null: the zone's own big room).
  _roomAt(p) {
    if (!p || !this.zs || !this.zs.rooms) return null;
    for (const r of this.zs.rooms) {
      const b = r.box;
      if (p[0] >= b[0] && p[0] <= b[3] && p[1] >= b[1] && p[1] <= b[4] && p[2] >= b[2] && p[2] <= b[5]) return r;
    }
    return null;
  }
  _ear() { const c = this.game && this.game.camera; return c ? [c.position.x, c.position.y, c.position.z] : null; }

  // Each of the zone's echoes takes a moment to work out: do them now, one at a time between
  // frames, so walking through a door later swaps the echo at once instead of stuttering.
  _prepareRooms() {
    const zs = this.zs, eng = this.engine;
    if (!zs.rooms || !zs.rooms.length) return;
    const todo = [zs.acoustics, ...zs.rooms.map((r) => r.acoustics)];
    const next = () => {
      if (this.zs !== zs || !todo.length) return;
      try { eng.prepareRoom(todo.shift()); } catch (e) { warnOnce('a room echo failed (' + (e && e.message || e) + ')'); return; }
      if (todo.length) setTimeout(next, 30);
    };
    setTimeout(next, 30);
  }

  // Where the water is, for drips and lapping: the water system knows the live surface; before it
  // does (or for a pool it does not draw), the zone's description of the pool.
  _waterEnv(zone) {
    const def = (id) => (zone.waters || []).find((w) => w.id === id);
    const water = this.game && this.game.water;
    return {
      rect: (id) => { const w = def(id); return w ? { x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1 } : null; },
      surfaceY: (id, x, z) => {
        try { const q = water && water.query ? water.query(x, -50, z) : null; if (q && (!q.id || q.id === id) && Number.isFinite(q.surfaceY)) return q.surfaceY; } catch (e) { /* fall back */ }
        const w = def(id); if (!w || !Number.isFinite(w.level)) return null;
        return w.level <= (w.floorY ?? -Infinity) + 0.02 ? null : w.level;
      },
      floorY: (id) => { const w = def(id); return w && Number.isFinite(w.floorY) ? w.floorY : null; },
      othersDrip: () => !!this.engine && this.engine.now - this.lastDrop < DROPS_FOR,
    };
  }

  // ---- every frame ----------------------------------------------------------------------------
  update(dt) {
    this.cues.update(dt);
    const eng = this.engine; if (!eng) return;
    const cam = this.game && this.game.camera;
    if (cam) {
      // the camera is a direct child of the scene: its own position and rotation are the world's
      const q = cam.quaternion, p = cam.position;
      eng.setListener([p.x, p.y, p.z], rotate(q, 0, 0, -1), rotate(q, 0, 1, 0));
    }
    const until = eng.now + AHEAD;
    if (this.ambience) this.ambience.schedule(until);
    if (this.music) this.music.schedule(until);
    this._placeLoops();
    this._lampHum(cam);
    if (this.zs && this.zs.rooms && eng.now >= this.roomCheck) {
      this.roomCheck = eng.now + ROOM_CHECK;
      const r = this._roomAt(this._ear());
      if (r !== this.room) { this.room = r; eng.setRoom(r ? r.acoustics : this.zs.acoustics); }
    }
    if (this.underwater) {
      if (!(this.bubbleNext > eng.now - 1)) this.bubbleNext = eng.now + 0.8;
      while (this.bubbleNext < until) { eng.play('bubbles', { at: this.bubbleNext, pan: (eng.R() - 0.5) * 1.2, volume: 0.6 + eng.R() * 0.4 }); this.bubbleNext += 1.5 + eng.R() * 3.5; }
    }
  }

  // Sounds tied to a place that run while the game's state says so (the spout while the pool fills).
  _placeLoops() {
    const zs = this.zs, eng = this.engine; if (!zs || !zs.loops.length) return;
    const st = this.game && this.game.play && this.game.play.state, W = this.game && this.game.water;
    const flag = (n) => { try { return st ? st.flag(n) : false; } catch (e) { return false; } };
    const water = {
      // a fountain runs while it is switched on and its pool is not empty
      fountain: (id) => { const b = W && W.bodies && W.bodies.find((x) => x.id === id); return !!(b && b.fountain && b.fountain.on && !(b.level <= b.emptyLevel + 1e-4)); },
    };
    for (const L of zs.loops) {
      let on = false; try { on = !!L.when(flag, water, this.game); } catch (e) { on = false; }
      let cur = this.loops.get(L.id);
      if (on && !cur && LOOPS[L.sound]) {
        const v = eng.voice({ bus: L.bus || 'sfx', pos: L.pos, wet: L.wet ?? 1, falloff: L.falloff || null });
        if (v) { cur = { v, c: LOOPS[L.sound](v), next: 0 }; this.loops.set(L.id, cur); }
      } else if (!on && cur) { cur.v.stop(L.fadeOut ?? 2); this.loops.delete(L.id); cur = null; }
      // the pour changes as the water rises toward the spout: less fall, less splash
      if (cur && L.water && eng.now > cur.next) {
        cur.next = eng.now + 0.25;
        const y = this._waterEnv(this.zone).surfaceY(L.water, L.pos[0], L.pos[2] + 0.6);
        const drop = y === null ? 1 : L.pos[1] - y, k = Math.max(0, Math.min(1, drop / 1.2)), t = eng.now;
        cur.c.tone.setTargetAtTime(drop <= 0.02 ? 700 : 1500 + 4500 * k, t, 0.5);
        cur.c.churn.setTargetAtTime(drop <= 0.02 ? 450 : 750 + 700 * k, t, 0.5);
        cur.c.hiss.setTargetAtTime(drop <= 0.02 ? 0 : 0.05 * k, t, 0.5);
      }
    }
  }

  // A faint hum near lit lamps. Like the lamps' real lights (src/engine/lamps.js), a few hum voices
  // are handed to the lit lamps nearest the player, each humming as bright as its lamp glows (a
  // flickering lamp hums in stutters too).
  _lampHum(cam) {
    const L = this.game && this.game.lamps, eng = this.engine;
    if (!L || !L.known || !cam) return;
    const p = cam.position, near = [];
    for (const l of L.known) {
      if (!(l.shown > 0.02) || !l.pos) continue;
      const d = Math.hypot(l.pos.x - p.x, l.pos.y - p.y, l.pos.z - p.z);
      if (d < HUM.reach) near.push([d, l]);
    }
    if (!near.length && !this.hums) return;
    if (!this.hums) {
      this.hums = [];
      for (let i = 0; i < HUM.voices; i++) {
        // (a 50 Hz hum is too deep for the ears to place up or down: the cheap left-right panning does)
        const v = eng.voice({ bus: 'ambience', pos: [0, -100, 0], wet: 0.2, falloff: { model: 'exponential', rolloff: 2 }, panning: 'equalpower' });
        if (v) this.hums.push({ v, c: LOOPS.hum(v), lamp: null });
      }
    }
    near.sort((a, b) => a[0] - b[0]);
    const want = near.slice(0, this.hums.length).map((e) => e[1]), t = eng.now;
    // a voice keeps its lamp while that lamp is still among the nearest (no jumping about)
    for (const h of this.hums) if (h.lamp && !want.includes(h.lamp)) h.lamp = null;
    for (const l of want) if (!this.hums.some((h) => h.lamp === l)) { const h = this.hums.find((x) => !x.lamp); if (h) { h.lamp = l; h.v.setPos(l.pos, t); } }
    for (const h of this.hums) h.c.level.setTargetAtTime(h.lamp ? HUM.level * h.lamp.shown : 0, t, 0.04);
  }

  // ---- what the game asks for -------------------------------------------------------------------
  footstep(surface, speed) { if (this.engine) this.engine.footstep(surface, speed); }
  land(surface, impact) { if (this.engine) this.engine.land(surface, impact); }
  splash(x, y, z, strength = 1) {
    const eng = this.engine; if (!eng) return;
    if (Number.isFinite(strength) && strength < DROP) {
      if (eng.play('drip', { pos: [x, y, z], volume: 0.6 + eng.R() * 0.4 })) this.lastDrop = eng.now;
    } else eng.splash([x, y, z], strength);
  }

  play(name, opts = {}) {
    if (this.cues.has(name)) { this.cues.play(name, opts); return; }
    if (!SOUNDS[name]) { warnOnce(`no sound called "${name}"`); return; }
    if (!this.engine) return;
    const o = Object.assign({}, opts);
    if (o.pos && !toXYZ(o.pos)) return;               // a broken position: better silent than a crash
    if (name === 'token') Object.assign(o, this._tokenNote(o.pos));
    this.engine.play(name, o);
  }

  // Which of its room's tokens this is (1st, 2nd...): it rings that note of the theme.
  _tokenNote(pos) {
    try {
      const P = this.game.play, p = toXYZ(pos); if (!P || !P.tokens || !P.state) return {};
      let best = null, bd = Infinity;
      for (const t of P.tokens) { if (!p || !t.pos) break; const d = Math.hypot(t.pos.x - p[0], t.pos.y - p[1], t.pos.z - p[2]); if (d < bd) { bd = d; best = t; } }
      const zone = best ? best.zone : this.zone && this.zone.name, list = P.tokens.filter((t) => t.zone === zone);
      return { n: list.filter((t) => P.state.hasToken(t.id)).length, total: list.length };
    } catch (e) { return {}; }
  }

  setUnderwater(on) {
    this.underwater = !!on;
    this.cues.muffle(this.underwater);
    const eng = this.engine; if (!eng) return;
    eng.setUnderwater(this.underwater);
    if (this.underwater && !this.pressure) {
      const v = eng.voice({ bus: 'sfx', wet: 0 });
      if (v) { LOOPS.pressure(v); this.pressure = v; }
      this.bubbleNext = eng.now + 0.3;
    } else if (!this.underwater && this.pressure) { this.pressure.stop(0.4); this.pressure = null; }
  }

  // A sound that keeps going at a level 0..1 (the Attendant's drone while he searches).
  loop(name, level) { this.cues.loop(name, level); }

  setMusicLayer(n) {
    this.layer = Math.max(0, Math.min(3, Math.round(Number(n) || 0)));
    if (this.music) this.music.setLayer(this.layer);
  }

  _levels(s) {
    if (!s) return;
    if (Number.isFinite(s.volume)) this._volume = s.volume;
    if (this.engine) this.engine.setLevels({ volume: s.volume, music: s.music });
  }
  _menu() { if (this.engine) this.engine.setMenu(this.menuOpen || this.paused); }
}

// Rotate the vector (x, y, z) by the quaternion q (the camera's rotation).
function rotate(q, x, y, z) {
  const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z;
  return [ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x];
}

// The music file holds nothing above 12 kHz (measured: 65 dB below the music), so it is decoded at
// 24 000 samples a second instead of the usual 48 000: half the memory (35 MB instead of 70 for
// three minutes of stereo) and no difference to hear. The browser converts it while playing.
async function decodeSmall(ctx, bytes) {
  const OAC = typeof window !== 'undefined' ? window.OfflineAudioContext || window.webkitOfflineAudioContext : null;
  if (OAC) {
    try { return await new OAC(2, 1, 24000).decodeAudioData(bytes.slice(0)); } catch (e) { /* fall back to the full rate */ }
  }
  return ctx.decodeAudioData(bytes);
}
