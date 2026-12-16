// Small sounds made by code (Web Audio), for the Attendant and for hiding: his slow boots, the
// creak of his lantern's handle, the low drone of unease while he searches, your breathing in a
// locker, the locker door. No sound files, so nothing has to be downloaded.
//
// CONTRACT (src/audio/audio.js forwards to this; a fuller sound system can do the same):
//   new Cues(game, audio)
//   cues.start(ctx?, dest?)      inside a click: makes (or borrows) the AudioContext. Before that
//                                every call below does nothing, quietly (tests never make sound)
//   cues.update(dt)              master volume (audio.volume) and the listener (game.camera)
//   cues.play(name, { pos, volume })   one sound; pos (x, y, z) places it left/right and far/near.
//                                Returns false for a name it does not know
//   cues.loop(name, level)       a sound that keeps going, at level 0..1 (0 = silent, never cut)
//   cues.muffle(on)              under water: everything dull
//   cues.has(name)               is this one of ours?
// Names: attendantStep, lanternCreak, hideBreath, lockerOpen, lockerClose; loop: attendantDrone.
// [dive] airAlarm, gasp; [hunt] whisper, joints, stinger, scream (the creatures under the water);
// limbCreak, knuckles, murmur (the hunting anomalies' warnings: src/actors/anomalies.js).

export const CUE_NAMES = ['attendantStep', 'lanternCreak', 'hideBreath', 'lockerOpen', 'lockerClose', 'airAlarm', 'gasp', 'whisper', 'joints', 'stinger', 'scream', 'limbCreak', 'knuckles', 'murmur'];
export const LOOP_NAMES = ['attendantDrone'];

export class Cues {
  constructor(game, audio) {
    this.game = game; this.audio = audio;
    this.ctx = null; this.out = null; this.muffler = null;
    this.loops = new Map();
    this._noise = null;
  }

  has(name) { return CUE_NAMES.includes(name) || LOOP_NAMES.includes(name); }

  start(ctx = null, dest = null) {
    if (this.ctx) return true;
    try {
      const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
      this.ctx = ctx || (AC ? new AC() : null);
      if (!this.ctx) return false;
      const c = this.ctx;
      this.muffler = c.createBiquadFilter(); this.muffler.type = 'lowpass'; this.muffler.frequency.value = 18000;
      this.out = c.createGain(); this.out.gain.value = this._master();
      this.muffler.connect(this.out); this.out.connect(dest || c.destination);
      // one second of white noise, shared by every breath, step and click
      const n = c.sampleRate, buf = c.createBuffer(1, n, n), d = buf.getChannelData(0);
      let s = 12345;
      for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
      this._noise = buf;
      if (c.state === 'suspended' && c.resume) c.resume().catch(() => {});
      return true;
    } catch (e) { this.ctx = null; return false; }
  }

  _master() { const v = this.audio && Number.isFinite(this.audio.volume) ? this.audio.volume : 0.8; return v; }

  update() {
    if (!this.ctx) return;
    this.out.gain.setTargetAtTime(this._master(), this.ctx.currentTime, 0.1);
  }

  muffle(on) {
    if (!this.ctx) return;
    this.muffler.frequency.setTargetAtTime(on ? 700 : 18000, this.ctx.currentTime, 0.08);
  }

  // Where a sound is, as a gain (far = quieter) and a pan (-1 left .. 1 right) for the listener.
  _place(pos) {
    const cam = this.game && this.game.camera;
    if (!pos || !cam) return { gain: 1, pan: 0 };
    const p = cam.position, x = pos.x - p.x, y = pos.y - p.y, z = pos.z - p.z, d = Math.hypot(x, y, z);
    // the camera's right-hand direction, from its rotation about the vertical axis
    const e = cam.matrixWorld.elements, rx = e[0], rz = e[2], rl = Math.hypot(rx, rz) || 1;
    const pan = d > 0.3 ? Math.max(-0.85, Math.min(0.85, (x * rx + z * rz) / (rl * Math.max(d, 1e-3)))) : 0;
    return { gain: Math.min(1, 2.2 / Math.max(2.2, d)), pan };
  }

  // The chain every sound ends in: its own gain (envelope), then left/right, then the mix.
  _voice(pan) {
    const c = this.ctx, g = c.createGain(); g.gain.value = 1;     // (each part carries its own envelope)
    let last = g;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); last = p; }
    last.connect(this.muffler);
    return g;
  }
  _noiseSrc() { const s = this.ctx.createBufferSource(); s.buffer = this._noise; s.loop = true; return s; }

  play(name, { pos = null, volume = 1 } = {}) {
    if (!this.has(name)) return false;
    if (!this.ctx) return true;               // ours, but sound has not started (no click yet)
    try {
      const { gain, pan } = this._place(pos);
      const level = gain * volume;
      if (level < 0.003) return true;
      const fn = SYNTH[name];
      if (fn) fn(this, this.ctx.currentTime + 0.01, level, pan);
    } catch (e) { /* a sound must never stop the game */ }
    return true;
  }

  loop(name, level) {
    if (!LOOP_NAMES.includes(name)) return false;
    if (!this.ctx) return true;
    let L = this.loops.get(name);
    if (!L) { if (level <= 0.001) return true; L = LOOPS[name](this); this.loops.set(name, L); }
    L.gain.gain.setTargetAtTime(Math.max(0, level) * L.peak, this.ctx.currentTime, 0.4);
    return true;
  }
}

// An envelope: silent, up to `peak` in `a` seconds, down to silence over `r` seconds.
const env = (g, t, peak, a, r) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + r); };

const SYNTH = {
  // A heavy leather boot on stone, unhurried: a dull thud and the scuff of the sole.
  attendantStep(C, t, level, pan) {
    const c = C.ctx, v = C._voice(pan);
    const thud = c.createOscillator(); thud.type = 'sine';
    thud.frequency.setValueAtTime(95, t); thud.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    const tg = c.createGain(); env(tg, t, 0.55 * level, 0.004, 0.14);
    thud.connect(tg); tg.connect(v);
    const n = C._noiseSrc(), f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 850 + Math.random() * 250; f.Q.value = 1.1;
    const ng = c.createGain(); env(ng, t + 0.01, 0.35 * level, 0.006, 0.09);
    n.connect(f); f.connect(ng); ng.connect(v);
   
    thud.start(t); thud.stop(t + 0.3); n.start(t, Math.random() * 0.8); n.stop(t + 0.3);
  },
  // The iron handle of an old lantern turning in its loop: a short, dry, rising squeak.
  lanternCreak(C, t, level, pan) {
    const c = C.ctx, v = C._voice(pan);
    const o = c.createOscillator(); o.type = 'sawtooth';
    const f0 = 330 + Math.random() * 120;
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.18, t + 0.22);
    // a fast wobble makes it grind instead of sing
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 38; lg.gain.value = f0 * 0.06; lfo.connect(lg); lg.connect(o.frequency);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 5;
    const g = c.createGain(); env(g, t, 0.16 * level, 0.03, 0.22);
    o.connect(bp); bp.connect(g); g.connect(v);
    o.start(t); lfo.start(t); o.stop(t + 0.35); lfo.stop(t + 0.35);
  },
  // Your own breath, close and quiet: in (rising), out (falling).
  hideBreath(C, t, level) {
    const c = C.ctx, v = C._voice(0);
    const n = C._noiseSrc(), f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1300, t + 0.9); f.frequency.linearRampToValueAtTime(600, t + 2.1);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * level, t + 0.7); g.gain.linearRampToValueAtTime(0.01 * level, t + 1.0);
    g.gain.linearRampToValueAtTime(0.06 * level, t + 1.35); g.gain.linearRampToValueAtTime(0, t + 2.2);
    n.connect(f); f.connect(g); g.connect(v);
    n.start(t, Math.random() * 0.5); n.stop(t + 2.3);
  },
  // A thin wooden door on old hinges: the latch clicks, the hinge groans a little.
  lockerOpen(C, t, level, pan) { door(C, t, level, pan, 1); },
  lockerClose(C, t, level, pan) { door(C, t, level, pan, -1); },
  // [dive] The dive computer's alarm: three short high beeps.
  airAlarm(C, t, level) {
    const c = C.ctx, v = C._voice(0);
    for (let i = 0; i < 3; i++) {
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 2300;
      const g = c.createGain(); env(g, t + i * 0.16, 0.05 * level, 0.005, 0.08);
      o.connect(g); g.connect(v); o.start(t + i * 0.16); o.stop(t + i * 0.16 + 0.12);
    }
  },
  // [dive] Coming up into air: a sharp, ragged breath in.
  gasp(C, t, level) {
    const c = C.ctx, v = C._voice(0);
    const n = C._noiseSrc(), f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(2100, t + 0.45);
    const g = c.createGain(); env(g, t, 0.16 * level, 0.06, 0.5);
    n.connect(f); f.connect(g); g.connect(v); n.start(t, Math.random() * 0.5); n.stop(t + 0.7);
  },
  // [hunt] A whisper from nowhere: breathy noise shaped like a few syllables, off to one side.
  whisper(C, t, level, pan) {
    const c = C.ctx, v = C._voice(pan || (Math.random() < 0.5 ? -0.7 : 0.7));
    const n = C._noiseSrc(), f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 4;
    const g = c.createGain(); g.gain.setValueAtTime(0, t);
    for (let i = 0; i < 5; i++) {
      const a = t + i * 0.19; f.frequency.setValueAtTime(1800 + Math.random() * 1600, a);
      g.gain.linearRampToValueAtTime(0.07 * level, a + 0.05); g.gain.linearRampToValueAtTime(0.01 * level, a + 0.17);
    }
    g.gain.linearRampToValueAtTime(0, t + 1.05);
    n.connect(f); f.connect(g); g.connect(v); n.start(t, Math.random() * 0.5); n.stop(t + 1.1);
  },
  // [hunt] Joints popping and cloth dragging through water, close by.
  joints(C, t, level, pan) {
    const c = C.ctx, v = C._voice(pan);
    for (let i = 0; i < 4; i++) {
      const a = t + i * (0.07 + Math.random() * 0.08), n = C._noiseSrc(), hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 400 + Math.random() * 500; hp.Q.value = 6;
      const g = c.createGain(); env(g, a, 0.3 * level, 0.002, 0.05);
      n.connect(hp); hp.connect(g); g.connect(v); n.start(a, Math.random() * 0.8); n.stop(a + 0.1);
    }
  },
  // [hunt] The lunge: a low brass-and-strings stab with a shriek inside it.
  stinger(C, t, level) {
    const c = C.ctx, v = C._voice(0);
    for (const [type, f0, peak] of [['sawtooth', 73, 0.14], ['sawtooth', 77.8, 0.12], ['square', 1240, 0.035], ['sawtooth', 1310, 0.03]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.06, t + 1.2);
      const g = c.createGain(); env(g, t, peak * level, 0.02, 1.3);
      o.connect(g); g.connect(v); o.start(t); o.stop(t + 1.5);
    }
  },
  // [hunt] A performer's wooden joints taking its weight again: a slow, dry groan that rises,
  // with a knock at the end (the mannequin: it creaks each time it starts to move).
  limbCreak(C, t, level, pan) {
    const c = C.ctx, v = C._voice(pan);
    const o = c.createOscillator(); o.type = 'sawtooth';
    const f0 = 95 + Math.random() * 30;
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.45, t + 0.55);
    // a slow ratchet makes it grind like wood, not sing
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.type = 'square'; lfo.frequency.value = 23; lg.gain.value = f0 * 0.18; lfo.connect(lg); lg.connect(o.frequency);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 3.5;
    const g = c.createGain(); env(g, t, 0.22 * level, 0.12, 0.5);
    o.connect(bp); bp.connect(g); g.connect(v);
    const n = C._noiseSrc(), kf = c.createBiquadFilter(); kf.type = 'bandpass'; kf.frequency.value = 900; kf.Q.value = 5;
    const kg = c.createGain(); env(kg, t + 0.6, 0.35 * level, 0.003, 0.06);
    n.connect(kf); kf.connect(kg); kg.connect(v);
    o.start(t); lfo.start(t); o.stop(t + 0.75); lfo.stop(t + 0.75); n.start(t, Math.random() * 0.5); n.stop(t + 0.75);
  },
  // [hunt] Knuckles on boards overhead, quick and uneven (the stagehand crawling above you).
  knuckles(C, t, level, pan) {
    const c = C.ctx, v = C._voice(pan);
    for (let i = 0; i < 3; i++) {
      const a = t + i * (0.045 + Math.random() * 0.05), n = C._noiseSrc(), bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500 + Math.random() * 900; bp.Q.value = 9;
      const g = c.createGain(); env(g, a, 0.32 * level, 0.001, 0.03);
      n.connect(bp); bp.connect(g); g.connect(v); n.start(a, Math.random() * 0.8); n.stop(a + 0.06);
    }
  },
  // [hunt] A whole audience drawing breath at once, then a low murmur through the rows (the
  // drowned audience turning to you as one).
  murmur(C, t, level, pan) {
    const c = C.ctx, v = C._voice(pan);
    const n = C._noiseSrc(), f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2.2;
    f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(520, t + 0.5); f.frequency.linearRampToValueAtTime(330, t + 2.2);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.2 * level, t + 0.45);
    for (let i = 0; i < 8; i++) g.gain.linearRampToValueAtTime((0.08 + 0.1 * Math.random()) * level, t + 0.6 + i * 0.2);
    g.gain.linearRampToValueAtTime(0, t + 2.6);
    n.connect(f); f.connect(g); g.connect(v); n.start(t, Math.random() * 0.5); n.stop(t + 2.7);
    // under it, many low voices a little out of tune with each other
    for (const f0 of [98, 104, 117, 131]) {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 0.94, t + 2.4);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
      const og = c.createGain(); env(og, t + 0.2, 0.025 * level, 0.5, 1.9);
      o.connect(lp); lp.connect(og); og.connect(v); o.start(t); o.stop(t + 2.7);
    }
  },
  // [hunt] A scream through the water: a held note bending down and breaking, muffled.
  scream(C, t, level) {
    const c = C.ctx, v = C._voice(0);
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(620, t); o.frequency.exponentialRampToValueAtTime(180, t + 1.6);
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 9; lg.gain.value = 40; lfo.connect(lg); lg.connect(o.frequency);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
    const g = c.createGain(); env(g, t, 0.2 * level, 0.05, 1.7);
    o.connect(lp); lp.connect(g); g.connect(v); o.start(t); lfo.start(t); o.stop(t + 1.9); lfo.stop(t + 1.9);
  },
};

function door(C, t, level, pan, dir) {
  const c = C.ctx, v = C._voice(pan);
  const click = C._noiseSrc(), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
  const cg = c.createGain(); const tc = dir > 0 ? t : t + 0.22; env(cg, tc, 0.3 * level, 0.002, 0.04);
  click.connect(hp); hp.connect(cg); cg.connect(v); click.start(t); click.stop(t + 0.4);
  const o = c.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(dir > 0 ? 160 : 210, t); o.frequency.linearRampToValueAtTime(dir > 0 ? 220 : 150, t + 0.25);
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 3;
  const og = c.createGain(); env(og, t + 0.02, 0.07 * level, 0.05, 0.2);
  o.connect(bp); bp.connect(og); og.connect(v); o.start(t); o.stop(t + 0.4);
}

const LOOPS = {
  // A low, slow drone: two deep tones a fifth apart that drift against each other, and a dark
  // breath of noise. It swells while he searches; it is felt more than heard.
  attendantDrone(C) {
    const c = C.ctx, gain = c.createGain(); gain.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 0.7;
    lp.connect(gain); gain.connect(C.muffler);
    for (const [f, a] of [[49, 0.5], [73.6, 0.32], [49.4, 0.4]]) {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = c.createGain(); g.gain.value = a; o.connect(g); g.connect(lp); o.start();
    }
    const n = C._noiseSrc(), nf = c.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 180;
    const ng = c.createGain(); ng.gain.value = 0.25; n.connect(nf); nf.connect(ng); ng.connect(lp); n.start();
    // a very slow swell, so it never sits still
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 90; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    return { gain, peak: 0.22 };
  },
};
