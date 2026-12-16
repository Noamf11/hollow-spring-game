// The sound engine: the mixing desk and the room, built on any Web Audio context. The game gives
// it the live AudioContext (src/audio/audio.js); the browser test gives it an OfflineAudioContext
// and renders the very same sounds into a file (tests/e2e/audio.js).
//
// The mixing desk:
//
//   sounds in the world ──► sfx bus ───────┐
//   background sounds ────► ambience bus ──┤
//   the room's echo ──────► reverb ────────┴► world ─► world filter ─┐
//   music ────────────────► music bus ─────────────► music filter ───┼► master ─► limiter ─► ceiling ─► speakers
//   menu clicks ──────────► ui bus ──────────────────────────────────┘
//
//   - Every sound in the world also sends a little of itself into the reverb. The reverb plays it
//     through the room's echo (src/audio/impulse.js), worked out from the room's size and materials.
//   - The world filter is open normally; under water it closes to about 500 Hz, so everything
//     sounds muffled and far away, and the pool's own short echo replaces the hall's.
//   - The limiter is a gentle compressor that holds back the rare moment when many sounds come
//     together; the ceiling after it is a soft curve that makes sure nothing ever reaches the top
//     of the scale (-1 dBFS), where speakers would crackle.
//
// A "voice" is one playing sound: a handful of oscillators, noise players, filters and gains.
// When its last part has finished, every node is disconnected, so nothing piles up over an hour.
import { rng } from '../util.js';
import { roomAcoustics, makeImpulse, underwaterImpulse } from './impulse.js';
import { SOUNDS, footstepVoice, landVoice, splashVoice } from './sounds.js';

// The levels of the mix. Positional sounds are made at the loudness they have `ref` metres away;
// closer they get louder, further away softer (the browser's PannerNode does that).
export const MIX = {
  sfx: 0.85, ambience: 0.8, music: 0.24, ui: 0.5,
  ref: 1.5,
  echoLow: 150,           // the hall's echo starts above this pitch (Hz)
  maxVoices: 72,          // more than this at once and new sounds are skipped (a pile of bouncing balls)
  sameSound: 0.028,       // the same sound twice within this many seconds plays once
  underwater: { world: 520, music: 950, hall: 0.18, pool: 1, ambience: 0.45 },
  menu: { music: 0.42, musicFilter: 2600 },   // the music under a menu: softer and a little darker
};

const fin = (x) => typeof x === 'number' && Number.isFinite(x);
// A position from a THREE.Vector3, an {x, y, z} or an [x, y, z]; null if it is not a real place.
export function toXYZ(p) {
  if (!p) return null;
  const a = Array.isArray(p) || ArrayBuffer.isView(p) ? p : [p.x, p.y, p.z];
  return fin(a[0]) && fin(a[1]) && fin(a[2]) ? [a[0], a[1], a[2]] : null;
}

export class SoundEngine {
  // opts: { seed, limiter (false = no limiter and ceiling: the test measures the raw mix), room }
  constructor(ctx, opts = {}) {
    this.ctx = ctx;
    this.R = rng(opts.seed ?? ((Math.random() * 2 ** 31) | 0));
    this.voices = new Set();
    this.last = new Map();           // sound name -> when it last started
    this.irs = new WeakMap();        // room description -> its worked-out echo (see _impulse)
    this.warned = new Set();
    this.underwater = false;
    const c = ctx, g = (v = 1) => { const n = c.createGain(); n.gain.value = v; return n; };

    // ---- the desk
    this.master = g(1);
    if (opts.limiter === false) this.master.connect(c.destination);
    else {
      this.limiter = c.createDynamicsCompressor();
      const L = this.limiter;
      L.threshold.value = -14; L.knee.value = 10; L.ratio.value = 5; L.attack.value = 0.004; L.release.value = 0.3;
      this.ceiling = c.createWaveShaper(); this.ceiling.curve = ceilingCurve(); this.ceiling.oversample = 'none';
      this.master.connect(L); L.connect(this.ceiling); this.ceiling.connect(c.destination);
    }
    this.world = g(1);
    this.worldFilter = c.createBiquadFilter(); this.worldFilter.type = 'lowpass'; this.worldFilter.frequency.value = 20000; this.worldFilter.Q.value = 0.6;
    this.world.connect(this.worldFilter); this.worldFilter.connect(this.master);
    this.bus = { sfx: g(MIX.sfx), ambience: g(MIX.ambience), music: g(MIX.music), ui: g(MIX.ui) };
    this.bus.sfx.connect(this.world); this.bus.ambience.connect(this.world);
    this.musicFilter = c.createBiquadFilter(); this.musicFilter.type = 'lowpass'; this.musicFilter.frequency.value = 20000; this.musicFilter.Q.value = 0.5;
    this.bus.music.connect(this.musicFilter); this.musicFilter.connect(this.master);
    this.bus.ui.connect(this.master);
    // ---- the room: two room echoes (walking into another room, one takes over while the other
    // rings out) and the pool's
    this.reverbIn = g(1);
    // one channel in: every sound reaches both ears' echo, which differ, so the echo is wide
    this.reverbIn.channelCount = 1; this.reverbIn.channelCountMode = 'explicit';
    // The hall's echo gets no deep rumble (below about 150 Hz): footstep thumps, the deep part of
    // the wind and the room tone would otherwise hang in the hall for four seconds as a drone.
    // Ears forgive that in a real hall, where you feel it more than hear it; in headphones it
    // only muddies everything.
    this.hallIn = c.createBiquadFilter(); this.hallIn.type = 'highpass'; this.hallIn.frequency.value = MIX.echoLow; this.hallIn.Q.value = 0.6;
    this.reverbIn.connect(this.hallIn);
    this.rooms = [0, 1].map(() => this._convolver(this.hallIn, 1));
    this.roomIndex = 0; this._feed(this.rooms[0], true);
    this.pool = this._convolver(this.reverbIn, 0);
    this.musicWet = g(MIX.music);         // the bells' share of echo follows the music volume
    this.musicWet.connect(this.reverbIn);
    // ---- noise to make sounds from (made once; each sound starts reading it at a random place)
    this.noise = { white: noiseBuffer(c, 'white', this.R), pink: noiseBuffer(c, 'pink', this.R), brown: noiseBuffer(c, 'brown', this.R) };
    this.hum = humWave(c);
    if (opts.room) this.setRoom(opts.room);
    this.pool.conv.buffer = toBuffer(c, underwaterImpulse(c.sampleRate, 11));
  }

  get now() { return this.ctx.currentTime; }

  // An echo: its convolver and its return level. It is fed (its input connected) only while it is
  // in use: a running echo is the most expensive part of the mix (about half of its cost), and
  // one nobody feeds rings out what it holds, then costs next to nothing.
  _convolver(from, level) {
    const conv = this.ctx.createConvolver(); conv.normalize = false;    // our responses carry their own loudness
    const ret = this.ctx.createGain(); ret.gain.value = level;
    conv.connect(ret); ret.connect(this.world);
    return { conv, ret, from, fed: false };
  }
  _feed(r, on) {
    if (r.fed === !!on) return;
    r.fed = !!on;
    if (on) r.from.connect(r.conv); else r.from.disconnect(r.conv);
  }

  // The room's echo. `def` is an acoustics description (see zones.js). Takes a moment to compute
  // (a fifth of a second for the hall), so the game calls it outside the click that starts sound.
  // The new room's echo takes over at once; the old room's rings out what it already holds (the
  // last footsteps in the hall die away there, as they would).
  setRoom(def) {
    const { ac, buffer } = this._impulse(def || {});
    const old = this.rooms[this.roomIndex], next = this.rooms[1 - this.roomIndex], t = this.now;
    next.conv.buffer = buffer;
    this._feed(old, false); this._feed(next, true);
    ramp(next.ret.gain, this.underwater ? MIX.underwater.hall : 1, t, 0.01);
    this.roomIndex = 1 - this.roomIndex; this.acoustics = ac;
    return ac;
  }

  // A room's echo is worked out once and kept (per description), so going back and forth
  // between two rooms of a zone swaps echoes without working them out again. prepareRoom()
  // does the work ahead, at a quiet moment.
  _impulse(def) {
    let e = this.irs.get(def);
    if (!e) { const ac = roomAcoustics(def); e = { ac, buffer: toBuffer(this.ctx, makeImpulse(ac, this.ctx.sampleRate, 5)) }; this.irs.set(def, e); }
    return e;
  }
  prepareRoom(def) { if (def && typeof def === 'object') this._impulse(def); }

  // Under water: muffle the world, swap the hall's echo for the pool's, quieten what is outside.
  setUnderwater(on, t = this.now) {
    this.underwater = !!on;
    const U = MIX.underwater, k = on ? 0.06 : 0.12;     // going under is quick, coming up a little slower
    ramp(this.worldFilter.frequency, on ? U.world : 20000, t, k);
    ramp(this.musicFilter.frequency, on ? U.music : this.menuOn ? MIX.menu.musicFilter : 20000, t, k);
    ramp(this.rooms[this.roomIndex].ret.gain, on ? U.hall : 1, t, k);
    ramp(this.pool.ret.gain, on ? U.pool : 0, t, k);
    this._feed(this.pool, on);       // coming up, the pool's short echo rings out and is left alone
    ramp(this.bus.ambience.gain, MIX.ambience * (on ? U.ambience : 1), t, k * 2);
  }

  // Music and master levels (0..1 from the settings). A slider feels even when it is squared:
  // our ears hear loudness in ratios, not steps.
  setLevels({ volume, music }, t = this.now) {
    if (fin(volume)) ramp(this.master.gain, Math.max(0, Math.min(1, volume)) ** 2, t, 0.05);
    if (fin(music)) { this.musicLevel = Math.max(0, Math.min(1, music)) ** 2; this._music(t); }
  }
  setMenu(on, t = this.now) {
    this.menuOn = !!on;
    this._music(t);
    if (!this.underwater) ramp(this.musicFilter.frequency, on ? MIX.menu.musicFilter : 20000, t, 0.25);
  }
  _music(t) {
    const v = MIX.music * (this.musicLevel ?? 0.36) * (this.menuOn ? MIX.menu.music : 1);
    ramp(this.bus.music.gain, v, t, 0.25); ramp(this.musicWet.gain, v, t, 0.25);
  }

  setListener(p, f, u) {
    const L = this.ctx.listener;
    if (!toXYZ(p) || !toXYZ(f) || !toXYZ(u)) return;
    if (L.positionX) {
      L.positionX.value = p[0]; L.positionY.value = p[1]; L.positionZ.value = p[2];
      L.forwardX.value = f[0]; L.forwardY.value = f[1]; L.forwardZ.value = f[2];
      L.upX.value = u[0]; L.upY.value = u[1]; L.upZ.value = u[2];
    } else { L.setPosition(p[0], p[1], p[2]); L.setOrientation(f[0], f[1], f[2], u[0], u[1], u[2]); }
  }

  // ---- making sounds ------------------------------------------------------------------------
  // A new voice, or null when there are too many already. opts: { bus, pos, pan, wet, at, volume, near }
  voice(opts = {}) {
    if (this.voices.size >= MIX.maxVoices) return null;
    const v = new Voice(this, opts);
    this.voices.add(v);
    return v;
  }

  // A named one-shot sound (the list is in sounds.js). opts: { pos, volume, at, ... }
  play(name, opts = {}) {
    const recipe = SOUNDS[name];
    if (!recipe) { this.warnOnce('sound', `no sound called "${name}"`); return null; }
    if (opts.pos && !toXYZ(opts.pos)) return null;      // a broken position: better silent than a crash
    const t = Math.max(this.now, fin(opts.at) ? opts.at : this.now);
    const prev = this.last.get(name);
    if (prev !== undefined && Math.abs(t - prev) < MIX.sameSound) return null;
    this.last.set(name, t);
    const v = this.voice(Object.assign({ bus: recipe.bus || 'sfx', wet: recipe.wet ?? 1, near: recipe.near }, opts, { at: t }));
    if (!v) return null;
    recipe(v, opts, this.R, this);
    return v.done();
  }

  // Footsteps are made at the player's feet, about 1.6 m below the ears, a little to the left,
  // then a little to the right.
  footstep(surface, speed, opts = {}) {
    this._foot = -(this._foot || 1);
    return this._oneShot(footstepVoice, { surface, speed }, Object.assign({ near: 1.6, pan: 0.1 * this._foot }, opts));
  }
  land(surface, impact, opts = {}) { return this._oneShot(landVoice, { surface, impact }, Object.assign({ near: 1.6 }, opts)); }
  splash(pos, strength, opts = {}) { return this._oneShot(splashVoice, { strength }, Object.assign({ pos }, opts)); }
  _oneShot(fn, args, opts) {
    if (opts.pos && !toXYZ(opts.pos)) return null;
    const t = Math.max(this.now, fin(opts.at) ? opts.at : this.now);
    const v = this.voice(Object.assign({ bus: 'sfx', wet: 1 }, opts, { at: t })); if (!v) return null;
    fn(v, Object.assign({}, opts, args), this.R, this);
    return v.done();
  }

  warnOnce(kind, text) {
    const key = kind + ':' + text;
    if (this.warned.has(key)) return;
    this.warned.add(key);
    console.warn('sound: ' + text);
  }

  // Let go of everything (the page is closing, or a test is done).
  dispose() { for (const v of [...this.voices]) v.release(); }
}

// ---- a voice ------------------------------------------------------------------------------------
export class Voice {
  // opts: { bus, pos, pan (-1..1, for sounds without a place), wet, at, volume, near,
  //   falloff: { model, rolloff } how quickly it fades with distance (default: like a real sound,
  //   half as loud at twice the distance),
  //   panning: 'HRTF' (default: the ears' own filtering, so a sound is heard up, down, behind) or
  //   'equalpower' (left-right only, far cheaper: for steady deep sounds the ear cannot place anyway) }
  constructor(eng, { bus = 'sfx', pos = null, pan = 0, wet = 1, at, volume = 1, near = null, falloff = null, panning = 'HRTF' }) {
    this.eng = eng; this.ctx = eng.ctx; this.R = eng.R;
    this.t = fin(at) ? at : eng.now;
    this.nodes = []; this.sources = 0; this.ended = 0; this.released = false; this.started = false;
    this.out = this.gain(Math.max(0, fin(volume) ? volume : 1));
    const dest = eng.bus[bus] || eng.bus.sfx;
    const p = toXYZ(pos);
    // How far the sound is, for the echo: a positional sound's echo is as strong as the room
    // makes it at the panner's reference distance; a sound at the player is about `near` metres
    // from the ears (the feet, the hands).
    const dist = p ? MIX.ref : near ?? MIX.ref;
    if (p) {
      const pn = this.node(this.ctx.createPanner());
      pn.panningModel = panning === 'equalpower' ? 'equalpower' : 'HRTF'; pn.distanceModel = 'inverse';
      pn.refDistance = MIX.ref; pn.rolloffFactor = 1; pn.maxDistance = 10000;
      if (falloff) { pn.distanceModel = falloff.model || 'inverse'; pn.rolloffFactor = falloff.rolloff ?? 1; }
      setPos(pn, p, this.t);
      this.out.connect(pn); pn.connect(dest); this.panner = pn;
    } else if (pan && this.ctx.createStereoPanner) {
      const sp = this.node(this.ctx.createStereoPanner()); sp.pan.value = Math.max(-1, Math.min(1, pan));
      this.out.connect(sp); sp.connect(dest);
    } else this.out.connect(dest);
    if (wet > 0 && bus !== 'ui') {
      // (music sends through musicWet, so the music volume also turns its echo down)
      this.send = this.gain(wet * dist);
      this.out.connect(this.send); this.send.connect(bus === 'music' ? eng.musicWet : eng.reverbIn);
    }
  }

  node(n) { this.nodes.push(n); return n; }
  gain(v = 1) { const g = this.node(this.ctx.createGain()); g.gain.value = v; return g; }
  filter(type, f, Q = 0.7, gainDb = 0) {
    const b = this.node(this.ctx.createBiquadFilter());
    b.type = type; b.frequency.value = clampF(f, this.ctx); b.Q.value = Q; if (gainDb) b.gain.value = gainDb;
    return b;
  }
  // A source (oscillator or noise) that starts at t0 and, unless `loop`, stops at t1. Each is
  // counted, so the voice knows when its last one has ended.
  _source(src, t0, t1, offset) {
    this.node(src); this.sources++;
    src.onended = () => { this.ended++; if (this.ended >= this.sources && this.closed) this.release(); };
    const a = Math.max(t0, this.eng.now);
    if (offset !== undefined) src.start(a, offset); else src.start(a);
    if (t1 !== null) src.stop(Math.max(a + 0.001, t1));
    else (this.loops || (this.loops = [])).push(src);
    return src;
  }
  osc(type, f, t0, t1 = null) {
    const o = this.ctx.createOscillator();
    if (type === 'hum') o.setPeriodicWave(this.eng.hum); else o.type = type;
    o.frequency.value = clampF(f, this.ctx);
    return this._source(o, t0, t1);
  }
  noise(kind, t0, t1 = null, rate = 1) {
    const s = this.ctx.createBufferSource(), buf = this.eng.noise[kind] || this.eng.noise.white;
    s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    return this._source(s, t0, t1, this.R() * buf.duration * 0.9);
  }
  // Envelope on a gain: rise to `peak` in `attack` s, then fade with time constant `tau` (it is
  // 60 dB down after about 7 tau). Returns when it has faded.
  env(g, t, attack, peak, tau) {
    const p = g.gain;
    p.setValueAtTime(0, t); p.linearRampToValueAtTime(fin(peak) ? peak : 0, t + Math.max(0.0005, attack));
    p.setTargetAtTime(0, t + attack, Math.max(0.001, tau));
    return t + attack + tau * 7;
  }

  // ---- ready-made gestures, used by the sound recipes ----------------------------------------
  // A burst of filtered noise. o: { kind, type, f, f2 (sweep to), sweep (s), Q, at, attack, peak, tau, to, rate }
  burst(o) {
    const t = this.t + (o.at || 0), end = t + (o.attack ?? 0.001) + (o.tau ?? 0.02) * 7;
    const src = this.noise(o.kind || 'white', t, end + 0.01, o.rate || 1);
    const f = this.filter(o.type || 'bandpass', o.f || 1000, o.Q ?? 1);
    if (o.f2) { f.frequency.setValueAtTime(clampF(o.f, this.ctx), t); f.frequency.exponentialRampToValueAtTime(clampF(o.f2, this.ctx), t + (o.sweep || (end - t))); }
    const g = this.gain(0);
    src.connect(f); f.connect(g); g.connect(o.to || this.out);
    this.env(g, t, o.attack ?? 0.001, o.peak ?? 0.3, o.tau ?? 0.02);
    return { src, f, g, end };
  }
  // A tone. o: { type, f, f2 (glide to), glide (s), at, attack, peak, tau, to, detune }
  tone(o) {
    const t = this.t + (o.at || 0), end = t + (o.attack ?? 0.002) + (o.tau ?? 0.1) * 7;
    const src = this.osc(o.type || 'sine', o.f, t, end + 0.01);
    if (o.detune) src.detune.value = o.detune;
    if (o.f2) { src.frequency.setValueAtTime(clampF(o.f, this.ctx), t); src.frequency.exponentialRampToValueAtTime(clampF(o.f2, this.ctx), t + (o.glide || 0.05)); }
    const g = this.gain(0);
    src.connect(g); g.connect(o.to || this.out);
    this.env(g, t, o.attack ?? 0.002, o.peak ?? 0.2, o.tau ?? 0.1);
    return { src, g, end };
  }
  // A bubble: a small air pocket in water rings at a pitch set by its size and rises as it closes
  // up (Minnaert, 1933). That rising "plink" is what makes water sound like water.
  bubble(at, f, peak, tau = 0.03, rise = 2) {
    return this.tone({ f, f2: f * rise, glide: tau * 2.2, at, attack: 0.0015, peak, tau });
  }
  // Ringing metal or glass: several partials at once, each fading at its own rate (the high ones first).
  ring(at, f0, ratios, amps, taus, peak, to) {
    for (let i = 0; i < ratios.length; i++) this.tone({ f: f0 * ratios[i], at, attack: 0.0015, peak: peak * amps[i], tau: taus[i], to });
  }
  // A moving sound: glide the panner from where it is to `p` by time t.
  moveTo(p, t) {
    const q = toXYZ(p); if (!this.panner || !q) return;
    const pn = this.panner;
    if (pn.positionX) { pn.positionX.linearRampToValueAtTime(q[0], t); pn.positionY.linearRampToValueAtTime(q[1], t); pn.positionZ.linearRampToValueAtTime(q[2], t); }
  }
  setPos(p, t = this.eng.now) { const q = toXYZ(p); if (this.panner && q) setPos(this.panner, q, t, true); }

  // The recipe is done building: from now on the voice lets itself go when its last source ends.
  done() {
    this.closed = true;
    if (this.sources === 0 || this.ended >= this.sources) this.release();
    return this;
  }
  // For sounds that loop until told otherwise: fade out, then stop.
  stop(fade = 0.5, t = this.eng.now) {
    if (this.stopping || this.released) return;
    this.stopping = true; this.closed = true;
    const p = this.out.gain;
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); }
    p.setTargetAtTime(0, t, Math.max(0.01, fade / 4));
    for (const s of this.loops || []) s.stop(t + fade + 0.05);
    if (this.sources === 0) this.release();
  }
  release() {
    if (this.released) return;
    this.released = true;
    for (const n of this.nodes) { try { n.disconnect(); } catch (e) { /* already apart */ } }
    this.nodes.length = 0;
    this.eng.voices.delete(this);
  }
}

// ---- helpers ------------------------------------------------------------------------------------
// Move an AudioParam smoothly toward v (time constant tau): no clicks, no zipper noise.
export function ramp(param, v, t, tau) {
  if (!fin(v) || !fin(t)) return;
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t); else param.cancelScheduledValues(t);
  param.setTargetAtTime(v, t, Math.max(0.001, tau));
}
function setPos(pn, p, t, smooth = false) {
  if (pn.positionX) {
    if (smooth) { pn.positionX.setTargetAtTime(p[0], t, 0.03); pn.positionY.setTargetAtTime(p[1], t, 0.03); pn.positionZ.setTargetAtTime(p[2], t, 0.03); }
    else { pn.positionX.setValueAtTime(p[0], t); pn.positionY.setValueAtTime(p[1], t); pn.positionZ.setValueAtTime(p[2], t); }
  } else pn.setPosition(p[0], p[1], p[2]);
}
const clampF = (f, ctx) => Math.max(1, Math.min(fin(f) ? f : 1000, ctx.sampleRate * 0.49));

function toBuffer(ctx, ir) {
  const b = ctx.createBuffer(2, ir.length, ir.sampleRate);
  b.copyToChannel ? (b.copyToChannel(ir.channels[0], 0), b.copyToChannel(ir.channels[1], 1)) : (b.getChannelData(0).set(ir.channels[0]), b.getChannelData(1).set(ir.channels[1]));
  return b;
}

// Noise, 4.7 s long (an odd length, so two loops of it rarely line up). White: all pitches equally;
// pink: each octave equally (softer, like rain); brown: mostly deep (like distant surf, or wind).
function noiseBuffer(ctx, kind, R) {
  const n = Math.round(ctx.sampleRate * 4.7), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const w = R() * 2 - 1;
    if (kind === 'pink') {        // Paul Kellet's filter: a sum of smoothed noises
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
    } else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last; }
    else d[i] = w;
    peak = Math.max(peak, Math.abs(d[i]));
  }
  // the same loudness for each kind (peak 0.9), so recipes can swap them
  let rms = 0; for (let i = 0; i < n; i++) rms += d[i] * d[i];
  const k = 0.35 / Math.sqrt(rms / n);
  for (let i = 0; i < n; i++) d[i] *= k;
  // smooth the loop point
  const f = Math.round(ctx.sampleRate * 0.01);
  for (let i = 0; i < f; i++) { const a = i / f; d[i] = d[i] * a + d[n - f + i] * (1 - a); }
  return b;
}

// The mains hum of old wiring: 50 Hz and its overtones, mostly the second (100 Hz: the current
// pulls the iron twice per cycle) and a buzzy top.
function humWave(ctx) {
  const amps = [0, 0.35, 1, 0.45, 0.5, 0.18, 0.22, 0.08, 0.1, 0.04, 0.05];
  const real = new Float32Array(amps.length), imag = new Float32Array(amps.length);
  amps.forEach((a, i) => { imag[i] = a; });
  return ctx.createPeriodicWave(real, imag);
}

// The ceiling: straight up to 0.6, then a soft bend that never passes 0.86 (-1.3 dBFS).
function ceilingCurve() {
  const n = 4097, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    c[i] = Math.sign(x) * (a <= 0.6 ? a : 0.6 + 0.26 * Math.tanh((a - 0.6) / 0.26));
  }
  return c;
}
