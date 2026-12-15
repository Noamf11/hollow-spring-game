// Room echo, made by code.
//
// A room's "impulse response" is what you would record if you clapped once (an infinitely short
// clap) and let the room answer. The reverb node (ConvolverNode) plays every sound through that
// recording, so every sound gets the room. We do not record a real room: we work out what a room
// of this size, made of these materials, would answer.
//
//   1. How long it rings, for each band of pitch. RT60 is the time the echo takes to fade by
//      60 dB (to a millionth of its energy). Sabine's formula (1900, still what acousticians use
//      for a first estimate): RT60 = 0.161 * volume / absorption, where absorption adds up, for
//      every surface, its area times the share of sound it soaks up instead of reflecting. The air
//      itself soaks up high pitches over long distances, so in a big hall the highs die first and
//      the tail sounds darker than the first echoes.
//   2. The first echoes off the nearest surfaces ("early reflections"), at the time sound needs
//      to travel there and back at 343 m/s. They tell the ear how big the room is. They are found
//      by mirroring the sound in the walls (the "image source" method for a box-shaped room).
//   3. After that, echoes of echoes become so many that they blur into a fading hiss: noise, one
//      band per octave, each band fading at its own RT60.
//
// How loud the echo is compared with the sound itself also comes from the room: at the
// "critical distance" the echo is as loud as the sound coming straight to you. Closer, the sound
// is clearer; further away it drowns in the room. Here the response is scaled so that a sound
// 1 m away has direct energy 1, and the echo has the energy the room gives it (16 pi / R).
//
// Pure math, no Web Audio, so Node can test it (tests/unit/audio.impulse.test.js).
import { rng } from '../util.js';

export const SPEED_OF_SOUND = 343;
export const BANDS = [125, 250, 500, 1000, 2000, 4000, 8000];   // octave bands (Hz)
const MID = 3;                                                    // index of 1000 Hz

// Share of the sound each material soaks up, per band (the rest is reflected). Values from
// standard tables of measured materials.
export const ABSORB = {
  stone:   [0.01, 0.01, 0.015, 0.02, 0.02, 0.03, 0.04],     // smooth stone paving, concrete
  marble:  [0.01, 0.01, 0.01, 0.01, 0.02, 0.02, 0.03],
  tile:    [0.01, 0.01, 0.01, 0.01, 0.02, 0.02, 0.03],      // glazed ceramic tiles
  plaster: [0.013, 0.015, 0.02, 0.03, 0.04, 0.05, 0.06],    // plaster on brick
  glass:   [0.18, 0.06, 0.04, 0.03, 0.02, 0.02, 0.02],      // large heavy panes: they swallow some bass by shaking
  water:   [0.008, 0.008, 0.013, 0.015, 0.02, 0.025, 0.03],
  wood:    [0.15, 0.11, 0.1, 0.07, 0.06, 0.07, 0.08],
  iron:    [0.02, 0.02, 0.03, 0.03, 0.03, 0.03, 0.03],
  open:    [1, 1, 1, 1, 1, 1, 1],                           // broken panes, doorways: sound leaves and never comes back
  // Everything that is not a hard wall: palms, loungers, curtains, fallen leaves, dust, the deep
  // gallery bays. Soft things soak up more of the high sounds than the low ones.
  soft:    [0.3, 0.38, 0.45, 0.5, 0.55, 0.58, 0.6],
};
// The echo's colour: every pitch starts equally strong in a real room; ours leans this many dB
// per octave toward the low pitches, a little warmer than real, for the golden-hour mood.
const WARM = 1;
// How much the air soaks up per metre (energy, 1/m), at 20 °C and 50 % humidity (ISO 9613-1).
export const AIR = [0.0001, 0.0003, 0.00063, 0.00107, 0.00227, 0.00755, 0.0269];

const absorb = (mat) => ABSORB[mat] || ABSORB.stone;

// What the room does, worked out from its description (see src/audio/zones.js):
//   { bounds: [x0, y0, z0, x1, y1, z1], volume, surfaces: { material: area m², ... },
//     faces: { x0, x1, y0, y1, z0, z1: material of each side of the box, for the first echoes },
//     listener: [x, y, z] a typical place to stand, preDelay (s), scatter: [{ d, gain }] }
export function roomAcoustics(def) {
  const b = def.bounds || [-10, 0, -10, 10, 6, 10];
  const size = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
  const V = def.volume || size[0] * size[1] * size[2];
  // Without a list of surfaces, the box's own six sides, all stone.
  const surfaces = def.surfaces || { stone: 2 * (size[0] * size[1] + size[1] * size[2] + size[0] * size[2]) };
  let S = 0; for (const a of Object.values(surfaces)) S += a;
  const rt = [], A = [];
  for (let i = 0; i < BANDS.length; i++) {
    let a = 0; for (const [m, area] of Object.entries(surfaces)) a += area * absorb(m)[i];
    a += 4 * AIR[i] * V;
    A.push(a); rt.push(0.161 * V / a);
  }
  // Room constant R = A / (1 - mean absorption): how much echo the room keeps around.
  const meanA = Math.min(0.95, A[MID] / S), R = A[MID] / (1 - meanA);
  const reverbEnergy = 16 * Math.PI / R;               // echo energy for a sound 1 m away (direct = 1)
  return {
    bounds: b, size, volume: V, area: S, rt, rtMid: (rt[2] + rt[3]) / 2, R, reverbEnergy,
    criticalDistance: Math.sqrt(R / (16 * Math.PI)),
    preDelay: def.preDelay ?? Math.min(0.03, 0.004 + Math.cbrt(V) * 0.0007),
    mixTime: Math.min(0.15, Math.sqrt(V) / 1000),      // when the echoes have blurred into one (s)
    early: earlyReflections(def, b, V),
  };
}

// The first echoes, by mirroring the sound in the walls of a box (up to three bounces). The sound
// and the listener are at the same place (most sounds start near the player); the bounce off the
// floor right under you arrives with the sound itself, so it is left out.
function earlyReflections(def, b, V) {
  const L = def.listener || [(b[0] + b[3]) / 2, b[1] + 1.6, (b[2] + b[5]) / 2];
  const faces = Object.assign({ x0: 'plaster', x1: 'plaster', y0: 'stone', y1: 'plaster', z0: 'plaster', z1: 'plaster' }, def.faces || {});
  const refl = (m) => Math.sqrt(1 - absorb(m)[MID]);    // share of the sound (amplitude) a face sends back
  const out = [];
  const lim = Math.min(0.15, Math.sqrt(V) / 1000) * SPEED_OF_SOUND;   // only echoes before the blur
  // distance along one axis to the image after n bounces, and the faces it bounced off
  const axis = (n, lo, hi, p, f0, f1) => {
    const len = hi - lo, q = p - lo;
    const x = n % 2 === 0 ? n * len + q : (n + 1) * len - q;
    const hits = []; for (let i = 0; i < Math.abs(n); i++) hits.push((n > 0) === (i % 2 === 0) ? f1 : f0);
    return { d: x - q, hits };
  };
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
    const order = Math.abs(i) + Math.abs(j) + Math.abs(k);
    if (order === 0 || order > 3) continue;
    if (i === 0 && k === 0 && j === -1) continue;        // the floor under your feet: part of the sound itself
    const ax = axis(i, b[0], b[3], L[0], 'x0', 'x1'), ay = axis(j, b[1], b[4], L[1], 'y0', 'y1'), az = axis(k, b[2], b[5], L[2], 'z0', 'z1');
    const d = Math.hypot(ax.d, ay.d, az.d);
    if (d > lim) continue;
    let g = 1 / d;
    for (const f of [...ax.hits, ...ay.hits, ...az.hits]) g *= refl(faces[f]);
    // which ear hears it first: an echo from the west wall (x0) arrives more on the left
    out.push({ t: d / SPEED_OF_SOUND, gain: g, side: Math.max(-1, Math.min(1, ax.d / d)) });
  }
  // Partial echoes from rows of columns and the like (they reflect only part of the sound).
  for (const s of def.scatter || []) {
    const d = 2 * s.d;
    if (d < lim) out.push({ t: d / SPEED_OF_SOUND, gain: (s.gain ?? 0.3) / d, side: s.side ?? 0 });
  }
  return out.sort((a, b2) => a.t - b2.t);
}

// ---- small filters (the same "biquad" filters the browser has, for our own noise) ------------
export function biquad(type, f, Q, sr) {
  const w = 2 * Math.PI * Math.min(f, sr * 0.49) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * Q);
  let b0, b1, b2;
  if (type === 'lowpass') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  else if (type === 'highpass') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  else { b0 = al; b1 = 0; b2 = -al; }                    // bandpass, 0 dB at the centre
  const a0 = 1 + al;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * c) / a0, a2: (1 - al) / a0 };
}
export function filterInPlace(x, k) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let n = 0; n < x.length; n++) {
    const x0 = x[n], y0 = k.b0 * x0 + k.b1 * x1 + k.b2 * x2 - k.a1 * y1 - k.a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0; x[n] = y0;
  }
  return x;
}
// One octave band: two filters in a row, so neighbouring bands overlap less (each band must fade
// at its own rate, not borrow its neighbour's).
const bandFilter = (i, sr) => {
  const k = i === 0 ? biquad('lowpass', BANDS[0] * 1.41, 0.707, sr)
    : i === BANDS.length - 1 ? biquad('highpass', BANDS[i] / 1.41, 0.707, sr) : biquad('bandpass', BANDS[i], 1.0, sr);
  return [k, k];
};
const filterChain = (x, ks) => { for (const k of ks) filterInPlace(x, k); return x; };

// ---- the impulse response itself --------------------------------------------------------------
// Returns { channels: [left, right] (Float32Array), sampleRate, length }.
export function makeImpulse(ac, sampleRate, seed = 1) {
  const sr = sampleRate, R = rng(seed);
  const usable = BANDS.map((f, i) => i === 0 || f < sr * 0.45);
  const longest = Math.max(...ac.rt.filter((_, i) => usable[i]));
  const len = Math.ceil(sr * Math.min(6, ac.preDelay + longest * 1.1));
  const channels = [new Float32Array(len), new Float32Array(len)];
  const p0 = Math.floor(ac.preDelay * sr), build = Math.max(0.004, ac.mixTime / 3);
  const mid = ac.rt[MID];
  for (let ch = 0; ch < 2; ch++) {
    const out = channels[ch], band = new Float32Array(len);
    // 1. the first echoes: short rough bursts (a real wall scatters a little), not single clicks
    let eE = 0;
    for (const r of ac.early) {
      const g = r.gain * (1 + (ch === 0 ? -0.35 : 0.35) * r.side) * (0.9 + R() * 0.2);
      const at = Math.round((r.t + (ch === 0 ? 0.00025 : -0.00025) * r.side) * sr);   // and a quarter millisecond sooner
      const w = Math.max(3, Math.round(sr * 0.0012)); let s = 0; const burst = [];
      for (let n = 0; n < w; n++) { const v = (R() * 2 - 1) * Math.exp(-n / (w * 0.35)); burst.push(v); s += v * v; }
      const k = g / Math.sqrt(s);
      for (let n = 0; n < w && at + n < len; n++) { out[at + n] += burst[n] * k; }
      eE += g * g;
    }
    // 2. the blurred tail: per band, noise that fades at that band's own rate. It gets the echo
    // energy the room has left after the first echoes.
    const left = Math.max(0.25, 1 - eE / ac.reverbEnergy);
    // Each band is cut from the same kind of white noise, so at the start every pitch is equally
    // strong, as in a real room (its walls reflect all pitches; they differ in how long they keep
    // them). Each band then carries the echo energy the room gives that band: a band that rings
    // longer also builds up more (Sabine: both grow as absorption falls). Only a slight tilt
    // toward the low end (WARM dB per octave), for the warm, golden mood of the place.
    for (let i = 0; i < BANDS.length; i++) {
      if (!usable[i]) continue;
      for (let n = 0; n < len; n++) band[n] = R() * 2 - 1;
      let e0 = 0; for (let n = 0; n < len; n++) e0 += band[n] * band[n];
      filterChain(band, bandFilter(i, sr));
      let e1 = 0; for (let n = 0; n < len; n++) e1 += band[n] * band[n];
      const share = e1 / e0;                                // this band's share of all pitches
      const decay = Math.exp(-6.9078 / (ac.rt[i] * sr));  // per sample: -60 dB after rt seconds
      let env = 1, eB = 0;
      for (let n = p0; n < len; n++) {
        // the echoes take a moment to become dense: fade in after the pre-delay
        band[n] *= env * (1 - Math.exp(-(n - p0) / (build * sr))); env *= decay; eB += band[n] * band[n];
      }
      const tilt = Math.pow(10, -WARM / 20 * Math.log2(BANDS[i] / 1000));
      const want = ac.reverbEnergy * (ac.rt[i] / mid) * share * tilt * tilt * left;
      const k = Math.sqrt(want / Math.max(eB, 1e-20));
      for (let n = p0; n < len; n++) out[n] += band[n] * k;
    }
    // no click where the recording stops
    const fade = Math.min(len, Math.round(sr * 0.08));
    for (let n = 0; n < fade; n++) out[len - 1 - n] *= n / fade;
  }
  return { channels, sampleRate: sr, length: len };
}
// Under water the world shrinks to the pool: its tiled walls are a few metres away and sound
// travels four times faster in water, so the echoes are many, close together and short. And
// the water swallows the high sounds. A short, dense, dark ring.
export function underwaterImpulse(sampleRate, seed = 7) {
  return makeImpulse({
    rt: [0.75, 0.65, 0.55, 0.42, 0.3, 0.2, 0.12], preDelay: 0.002, mixTime: 0.012, reverbEnergy: 0.12,
    early: [0.0026, 0.0041, 0.0063, 0.0089, 0.0117].map((t, i) => ({ t, gain: 0.09 / (1 + i * 0.6), side: i % 2 ? 0.5 : -0.5 })),
  }, sampleRate, seed);
}

// ---- checking ---------------------------------------------------------------------------------
// Measures how long a recorded response rings in one band (Schroeder's method, as acousticians
// measure real rooms): filter to the band, add up the energy backwards from the end, and time
// how long that curve takes to fall from -5 dB to -25 dB; three times that is RT60.
export function measureRT60(data, sampleRate, f = 1000) {
  const k = biquad('bandpass', f, 1.0, sampleRate), x = filterChain(Float32Array.from(data), [k, k, k]);
  const edc = new Float64Array(x.length); let acc = 0;
  for (let n = x.length - 1; n >= 0; n--) { acc += x[n] * x[n]; edc[n] = acc; }
  const top = edc[0]; if (!(top > 0)) return 0;
  let t5 = -1, t25 = -1;
  for (let n = 0; n < edc.length; n++) {
    const db = 10 * Math.log10(edc[n] / top);
    if (t5 < 0 && db <= -5) t5 = n;
    if (db <= -25) { t25 = n; break; }
  }
  return t5 < 0 || t25 < 0 ? 0 : (3 * (t25 - t5)) / sampleRate;
}
