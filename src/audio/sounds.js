// Every sound in the game, made by code: recipes that build a few oscillators, noise players and
// filters for one sound (a "voice", see engine.js). No two plays are the same: pitch, timing and
// loudness vary a little each time, the way two footsteps or two drips never sound alike.
//
// A recipe gets (v, o, R): the voice to build into, the caller's options, a random function.
// Times are seconds after the sound starts, frequencies in Hz, levels are amplitudes (1 = the
// top of the scale; a single sound stays well below 0.5 so a busy moment still has room).
//
// The building blocks (engine.js, class Voice):
//   v.burst({...})  a burst of filtered noise: hits, scrapes, splashes, wind
//   v.tone({...})   a tone with a quick rise and a fade: thumps, rings, chimes
//   v.bubble(...)   a bubble's rising "plink": the sound that makes water sound like water
//   v.ring(...)     metal or glass ringing: several tones at once, the high ones dying first
import { TUNING } from '../tuning.js';
import { themeNotes } from './theme.js';

const P = TUNING.player;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const vary = (R, k) => 1 + (R() * 2 - 1) * k;      // 1 ± k
const between = (R, a, b) => a + (b - a) * R();

// ---- footsteps --------------------------------------------------------------------------------
// The material names come from the floor under the player (src/player): the material of the mesh
// it stands on, sometimes marked ('inst:marble' for repeated pieces, 'stone|ns' for pieces that
// cast no shadow). Several look-alikes share a sound; anything unknown sounds like stone.
export const SURFACE = {
  floorStone: 'stone', stone: 'stone', concrete: 'stone', plaster: 'stone', soil: 'stone', coffer: 'stone',
  marble: 'marble', porcelain: 'marble', terrazzo: 'marble',      // terrazzo: polished, hard, smooth
  tileTeal: 'tile', tileCream: 'tile', tileGreen: 'tile', tileOchre: 'tile', mosaic: 'tile', eosin: 'tile',
  waveBand: 'tile', inlay: 'tile', decal: 'tile', glass: 'tile', paintedGlass: 'tile',
  black: 'black',
  leaf: 'leaves', leafDry: 'leaves', ivy: 'leaves',
  brass: 'brass', copper: 'brass', copperBright: 'brass', gilt: 'brass',
  iron: 'iron',
  wood: 'wood',
  water: 'water',
};
export const surfaceKind = (name) => SURFACE[String(name).replace(/^.*:/, '').replace(/\|.*$/, '')] || 'stone';

// Each floor is a few parts, all optional:
//   heel  [Hz, Q, level, fade]: the heel hits: noise through a band filter. The band is the floor's
//         hardness: stone grits around 1.5 kHz, marble clicks higher, wood knocks lower.
//   click [Hz, level]: the first instant of contact on a hard, smooth floor
//   thump [Hz, level, fade]: the body's weight arriving, a deep quick tone
//   roll  [Hz, Q, level, fade]: the sole rolling off the toes a moment later, a softer scrape
//   grit  level of small crackles (sand and grit on old stone)
//   ring  [[Hz...], [levels], [fades]]: metal keeps ringing after the step
//   knock like ring, short and low: the hollow under floorboards
//   wet   level of a little slap: tiles around a pool are always a bit wet
//   rustle [count, level]: dry leaves crackling underfoot
const STEP = {
  stone:  { heel: [1500, 1.1, 0.42, 0.011], click: [4200, 0.09], thump: [92, 0.15, 0.02], roll: [2300, 0.8, 0.12, 0.028], grit: 0.05 },
  marble: { heel: [2100, 1.3, 0.36, 0.008], click: [5600, 0.15], thump: [104, 0.14, 0.018], roll: [3200, 1, 0.07, 0.02], grit: 0.015, ring: [[2870, 4410], [0.03, 0.02], [0.045, 0.03]] },
  tile:   { heel: [2500, 1.5, 0.32, 0.007], click: [4800, 0.16], thump: [112, 0.13, 0.016], roll: [2900, 1, 0.07, 0.02], wet: 0.12, ring: [[3350, 5120], [0.035, 0.02], [0.035, 0.02]] },
  black:  { heel: [1750, 1.2, 0.36, 0.009], click: [4400, 0.12], thump: [98, 0.15, 0.018], roll: [2500, 0.9, 0.08, 0.024], grit: 0.01 },
  brass:  { heel: [2200, 2, 0.22, 0.006], click: [6200, 0.13], thump: [150, 0.12, 0.02], roll: [3600, 1.2, 0.05, 0.02], ring: [[1180, 2710, 4330, 6150], [0.08, 0.05, 0.035, 0.02], [0.17, 0.1, 0.06, 0.04]] },
  iron:   { heel: [1300, 1.6, 0.24, 0.008], click: [3900, 0.12], thump: [125, 0.15, 0.024], roll: [2200, 1, 0.06, 0.02], ring: [[396, 1061, 1987, 3120], [0.09, 0.07, 0.04, 0.025], [0.22, 0.13, 0.08, 0.05]] },
  wood:   { heel: [950, 1.5, 0.36, 0.012], click: [3000, 0.04], thump: [135, 0.2, 0.03], roll: [1900, 0.9, 0.09, 0.03], knock: [[210, 470], [0.12, 0.06], [0.035, 0.02]] },
  leaves: { heel: [700, 0.7, 0.16, 0.02], thump: [90, 0.08, 0.02], roll: [2600, 0.7, 0.1, 0.04], rustle: [9, 0.12] },
};

// How loud footsteps are, all together. The player hears their own steps all the time, so they
// sit well under everything else: under the drips, far under a token's chime.
export const FOOT = 0.2;

// 0 = creeping (crouched), 1 = walking, 2 = sprinting, and everything in between, from the speed
// the player moves at (the player's own speeds, from tuning.js).
export function gait(speed) {
  const s = Number.isFinite(speed) ? Math.abs(speed) : P.walkSpeed;
  if (s <= P.crouchSpeed) return 0;
  if (s <= P.walkSpeed) return (s - P.crouchSpeed) / (P.walkSpeed - P.crouchSpeed);
  return 1 + Math.min(1, (s - P.walkSpeed) / (P.sprintSpeed - P.walkSpeed));
}
// How a step at this gait sounds: louder and brighter running, soft and rolling when creeping.
export function stepStyle(speed) {
  const g = gait(speed);
  const pick = (a, b, c) => (g <= 1 ? a + (b - a) * g : b + (c - b) * (g - 1));
  return { gait: g, loud: FOOT * pick(0.3, 0.62, 1), bright: pick(0.7, 1, 1.22), attack: pick(0.007, 0.0016, 0.0009), gap: pick(0.1, 0.064, 0.04), thump: pick(0.6, 1, 1.35) };
}

export function footstepVoice(v, o, R) {
  const kind = surfaceKind(o.surface), st = stepStyle(o.speed);
  const L = st.loud * vary(R, 0.14);
  if (kind === 'water') { waterStep(v, L, st, R); return; }
  stepParts(v, STEP[kind], 0, L, st, R);
}

function stepParts(v, S, at, L, st, R) {
  const b = st.bright * vary(R, 0.07);
  if (S.heel) v.burst({ f: S.heel[0] * b, Q: S.heel[1], at, attack: st.attack, peak: S.heel[2] * L, tau: S.heel[3] * vary(R, 0.2) });
  if (S.click && st.gait > 0.45 && R() < 0.85) v.burst({ type: 'highpass', f: S.click[0] * b, Q: 0.7, at, attack: 0.0004, peak: S.click[1] * L * st.bright, tau: 0.0016 });
  if (S.thump) v.tone({ f: S.thump[0] * vary(R, 0.06), f2: S.thump[0] * 0.75, glide: 0.04, at, attack: st.attack * 2, peak: S.thump[1] * L * st.thump, tau: S.thump[2] });
  const roll = at + st.gap * vary(R, 0.25);
  if (S.roll) v.burst({ kind: 'pink', f: S.roll[0] * b, Q: S.roll[1], at: roll, attack: 0.006, peak: S.roll[2] * L * vary(R, 0.3), tau: S.roll[3] });
  if (S.grit) for (let i = 0, n = 2 + Math.floor(R() * 3); i < n; i++) v.burst({ type: 'highpass', f: 4500, at: roll + R() * 0.05, attack: 0.0003, peak: S.grit * L * vary(R, 0.5), tau: 0.0008 });
  // (each step hits the plate somewhere else, so it rings a little differently: no steady drone)
  const rp = vary(R, 0.035);
  if (S.ring) for (let i = 0; i < S.ring[0].length; i++) v.tone({ f: S.ring[0][i] * rp * vary(R, 0.01), at, attack: 0.001, peak: S.ring[1][i] * L, tau: S.ring[2][i] });
  if (S.knock) for (let i = 0; i < S.knock[0].length; i++) v.tone({ f: S.knock[0][i] * vary(R, 0.04), at, attack: 0.002, peak: S.knock[1][i] * L, tau: S.knock[2][i] });
  if (S.wet) v.burst({ kind: 'pink', type: 'lowpass', f: 1400, at: at + 0.004, attack: 0.002, peak: S.wet * L, tau: 0.012 });
  if (S.rustle) for (let i = 0, n = S.rustle[0] + Math.floor(R() * 4); i < n; i++) v.burst({ f: between(R, 2200, 6500), Q: 1.2, at: at + R() * (0.06 + st.gap), attack: 0.0004, peak: S.rustle[1] * L * vary(R, 0.5), tau: between(R, 0.002, 0.007) });
}

// Wading: the leg pushes water aside, a splash, a few bubbles, drops falling back.
function waterStep(v, L, st, R) {
  v.burst({ kind: 'pink', type: 'lowpass', f: 900 * st.bright, Q: 0.6, attack: 0.02, peak: 0.15 * L, tau: 0.07 });
  v.burst({ f: 1800 * st.bright * vary(R, 0.15), Q: 0.8, at: 0.01, attack: 0.004, peak: 0.08 * L, tau: 0.035 });
  for (let i = 0, n = 2 + Math.floor(R() * (2 + st.gait * 2)); i < n; i++) v.bubble(0.01 + R() * 0.16, between(R, 420, 1400), 0.035 * L * vary(R, 0.4), between(R, 0.015, 0.035), between(R, 1.6, 2.2));
  for (let i = 0, n = Math.floor(R() * (1 + st.gait * 2)); i < n; i++) v.bubble(0.16 + R() * 0.3, between(R, 2000, 3600), 0.018 * L, 0.012, 1.6);
}

// After a jump or a fall. impact 0..1. Both feet, a heavier thump, clothes and body settling.
export function landVoice(v, o, R) {
  const kind = surfaceKind(o.surface), k = clamp(Number.isFinite(o.impact) ? o.impact : 0.5, 0, 1);
  const st = stepStyle(P.walkSpeed + k * (P.sprintSpeed - P.walkSpeed));
  const L = FOOT * (0.5 + 0.8 * k);       // a hard landing is a little louder than a sprinting step
  if (kind === 'water') { splashVoice(v, { strength: 0.5 + k, level: 0.5 }, R); return; }    // at your own feet: not as loud as watching a splash
  const S = STEP[kind];
  stepParts(v, S, 0, L * 0.9, st, R);
  stepParts(v, S, 0.012 + R() * 0.02, L * 0.75, st, R);
  v.tone({ f: 72, f2: 50, glide: 0.08, attack: 0.003, peak: 0.35 * L, tau: 0.04 + 0.03 * k });
  v.burst({ kind: 'pink', type: 'lowpass', f: 1400, at: 0.015, attack: 0.006, peak: 0.12 * L, tau: 0.05 });
}

// ---- water ------------------------------------------------------------------------------------
// Something falls into water. strength: about 0.2 for a pebble, 1 for a ball, 2 for the player;
// level (default 1) scales it all.
export function splashVoice(v, o, R) {
  const s = clamp(Number.isFinite(o.strength) ? o.strength : 1, 0.03, 2.5), big = Math.min(1, s / 1.2);
  const L = (0.45 + Math.min(1, s)) * (o.level ?? 1);
  // 1. the slap as it meets the surface
  v.burst({ type: 'highpass', f: 900 + 1400 * (1 - big), Q: 0.6, attack: 0.001, peak: 0.22 * L, tau: 0.008 + 0.012 * big });
  v.burst({ f: 2600 - 1000 * big, Q: 0.7, attack: 0.002, peak: 0.16 * L, tau: 0.03 + 0.05 * big });
  // 2. churning water: overlapping grains of noise
  for (let i = 0, n = 3 + Math.round(6 * big); i < n; i++) v.burst({ f: between(R, 700, 2200), Q: 1.2, at: R() * (0.05 + 0.3 * big), attack: 0.004, peak: between(R, 0.05, 0.11) * L, tau: between(R, 0.02, 0.05) });
  // 3. a big splash leaves a hole in the water that closes with a deep "bloop"
  if (big > 0.35) v.tone({ f: 150, f2: 420, glide: 0.09, at: 0.05 + 0.07 * big, attack: 0.004, peak: 0.16 * big, tau: 0.045 });
  // 4. bubbles; small splashes make small, high bubbles
  for (let i = 0, n = 3 + Math.round(10 * big); i < n; i++) v.bubble(R() * (0.08 + 0.4 * big), between(R, 450, 2600 - 1200 * big), between(R, 0.025, 0.07) * L, between(R, 0.015, 0.04), between(R, 1.5, 2.4));
  // 5. drops falling back
  if (s > 0.25) for (let i = 0, n = Math.round(2 + 8 * big); i < n; i++) v.bubble(between(R, 0.18, 0.4 + 0.55 * big), between(R, 1800, 4200), between(R, 0.012, 0.035) * L, 0.012, 1.6);
}

// ---- the named one-shots ----------------------------------------------------------------------
// play(name, { pos, volume }). `bus`: which part of the mix; `wet`: how much room echo (1 = as
// much as the room gives a sound at that distance); `near`: for sounds made at the player, how
// far from the ears (m).
export const SOUNDS = {};
const def = (name, fn, extra = {}) => { SOUNDS[name] = Object.assign(fn, extra); };

// The flashlight's switch: a small press and release.
def('click', (v, o, R) => {
  for (const [at, k] of [[0, 1], [0.036 + R() * 0.01, 0.65]]) {
    v.burst({ type: 'highpass', f: 2600, Q: 0.7, at, attack: 0.0003, peak: 0.09 * k, tau: 0.0012 });
    v.tone({ f: (3300 + (k < 1 ? 450 : 0)) * vary(R, 0.03), at, attack: 0.0005, peak: 0.03 * k, tau: 0.007 });
  }
  v.tone({ f: 900, attack: 0.001, peak: 0.02, tau: 0.004 });
}, { near: 0.6 });

// A soft menu tick: warm and short, like tapping a small wooden box. Never echoes.
def('ui', (v, o, R) => {
  v.tone({ f: 1180 * vary(R, 0.01), f2: 1120, glide: 0.03, attack: 0.001, peak: 0.1, tau: 0.03 });
  v.tone({ f: 2360, attack: 0.001, peak: 0.022, tau: 0.01 });
  v.burst({ type: 'lowpass', f: 5000, attack: 0.0004, peak: 0.03, tau: 0.0015 });
}, { bus: 'ui', wet: 0 });

// A heavy old door: the latch, the hinges groaning as it swings, the weight settling.
def('door', (v, o, R) => {
  v.burst({ f: 2800, Q: 1, attack: 0.0005, peak: 0.16, tau: 0.004 });
  v.ring(0.004, 1900 * vary(R, 0.05), [1, 2.2], [1, 0.5], [0.03, 0.02], 0.04);
  creak(v, 0.18, 0.95, between(R, 55, 75), [520, 980, 1700], 0.32, R);
  v.tone({ f: 62, f2: 48, glide: 0.1, at: 1.25, attack: 0.004, peak: 0.28, tau: 0.08 });
  v.burst({ kind: 'brown', type: 'lowpass', f: 300, at: 1.25, attack: 0.003, peak: 0.25, tau: 0.06 });
});

// The reward: a bright brass chime, two notes rising. The higher note is the theme's n-th note,
// so the tokens of a room, found one by one, play the theme. The last one plays it all.
def('token', (v, o, R) => {
  const notes = themeNotes(), n = Math.max(1, o.n || 1), total = Math.max(1, o.total || notes.length);
  const main = notes[(n - 1) % notes.length].freq * 2;       // an octave up: small and bright, like a coin
  brassBell(v, 0, main * (2 / 3), 0.11, R);                  // a fifth below it, first
  brassBell(v, 0.085, main, 0.2, R);
  for (let i = 0; i < 4; i++) v.tone({ f: between(R, 3200, 7000), at: 0.1 + R() * 0.35, attack: 0.001, peak: between(R, 0.012, 0.027), tau: 0.03 });
  if (n >= total && total > 1) notes.forEach((nt, i) => brassBell(v, 0.55 + i * 0.13, nt.freq * 2, 0.1 * (1 - i * 0.04), R));
});

// Picking something up: hands on it, a soft swish.
def('pickup', (v, o, R) => {
  v.burst({ kind: 'pink', f: 1400, f2: 2600, sweep: 0.07, Q: 0.9, attack: 0.008, peak: 0.16, tau: 0.025 });
  v.tone({ f: 520 * vary(R, 0.08), f2: 380, glide: 0.02, attack: 0.001, peak: 0.06, tau: 0.012 });
  v.burst({ type: 'lowpass', f: 600, attack: 0.002, peak: 0.1, tau: 0.015 });
}, { near: 0.8 });

// A throw: air rushing past, rising and falling as the arm swings through.
def('throw', (v, o, R) => {
  const t = v.t, src = v.noise('white', t, t + 0.5), f = v.filter('bandpass', 350, 1.6), g = v.gain(0);
  f.frequency.setValueAtTime(320, t); f.frequency.exponentialRampToValueAtTime(1500 * vary(R, 0.1), t + 0.12); f.frequency.exponentialRampToValueAtTime(600, t + 0.3);
  src.connect(f); f.connect(g); g.connect(v.out);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4, t + 0.1); g.gain.setTargetAtTime(0, t + 0.11, 0.05);
  v.burst({ kind: 'pink', type: 'lowpass', f: 500, attack: 0.06, peak: 0.14, tau: 0.05 });
}, { near: 0.8 });

// The rubber ball on stone: a sharp contact, the ball's hollow ring, a little thump.
def('bounce', (v, o, R) => {
  const k = clamp(o.volume ?? 1, 0.1, 1), f = 520 * vary(R, 0.07);
  v.tone({ f, f2: f * 0.85, glide: 0.03, attack: 0.0008, peak: 0.14, tau: 0.022 });
  v.tone({ f: 180, f2: 120, glide: 0.02, attack: 0.001, peak: 0.11, tau: 0.012 });
  v.burst({ f: 2400 + 1800 * k, Q: 0.8, attack: 0.0004, peak: 0.06 + 0.1 * k, tau: 0.003 });
});

// The beach ball: a hollow "bwomp", the vinyl slapping and its skin ringing a little.
def('bounceSoft', (v, o, R) => {
  v.tone({ f: 150 * vary(R, 0.06), f2: 90, glide: 0.06, attack: 0.003, peak: 0.2, tau: 0.045 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 1100, Q: 0.7, attack: 0.002, peak: 0.13, tau: 0.022 });
  v.tone({ f: 330 * vary(R, 0.05), f2: 300, glide: 0.08, attack: 0.004, peak: 0.045, tau: 0.06 });
});

// The iron handwheel hitting stone or slotting onto its spindle: cast iron rings low and short.
def('clank', (v, o, R) => {
  const f0 = 430 * vary(R, 0.08);
  v.burst({ f: 2600, Q: 0.8, attack: 0.0004, peak: 0.2, tau: 0.004 });
  v.ring(0, f0, [1, 2.32, 3.96, 5.71, 7.64], [1, 0.75, 0.5, 0.32, 0.2], [0.32, 0.22, 0.14, 0.09, 0.06], 0.085);
  v.tone({ f: 115, f2: 90, glide: 0.03, attack: 0.001, peak: 0.15, tau: 0.025 });
  if (R() < 0.6) {    // it settles with a smaller rattle
    const at = between(R, 0.08, 0.14);
    v.burst({ f: 3000, Q: 0.8, at, attack: 0.0004, peak: 0.07, tau: 0.003 });
    v.ring(at, f0 * 1.04, [1, 2.32, 3.96], [1, 0.6, 0.4], [0.12, 0.08, 0.05], 0.03);
  }
});

// One notch of the valve wheel turning: the dry spindle sticks and slips in its packing.
def('creak', (v, o, R) => {
  creak(v, 0, between(R, 0.13, 0.17), between(R, 70, 120), [640, 1180, 2150].map((f) => f * vary(R, 0.05)), 0.6, R);
  v.burst({ f: 3000, Q: 1.5, at: 0.15, attack: 0.0005, peak: 0.06, tau: 0.004 });     // the notch clicks in
});

// The valve opens: a deep thunk as the gate lifts off its seat, then water rushing up the pipe,
// gurgling, and a knock as the pipe fills. The pouring at the spout takes over from there.
def('valve', (v, o, R) => {
  const t = v.t;
  v.tone({ f: 74, f2: 46, glide: 0.12, attack: 0.002, peak: 0.26, tau: 0.09 });
  v.burst({ kind: 'brown', type: 'lowpass', f: 380, attack: 0.002, peak: 0.22, tau: 0.05 });
  v.ring(0, 262, [1, 2.33, 3.9], [1, 0.6, 0.3], [0.18, 0.1, 0.05], 0.06);
  // the rush: noise through a band that rises as the water speeds up
  const src = v.noise('pink', t + 0.18, t + 4.6), f = v.filter('bandpass', 180, 0.9), g = v.gain(0);
  f.frequency.setValueAtTime(180, t + 0.18); f.frequency.exponentialRampToValueAtTime(900, t + 1.6);
  g.gain.setValueAtTime(0, t + 0.18); g.gain.linearRampToValueAtTime(0.14, t + 1.0); g.gain.setValueAtTime(0.14, t + 2.4); g.gain.linearRampToValueAtTime(0, t + 4.5);
  src.connect(f); f.connect(g); g.connect(v.out);
  const hs = v.noise('white', t + 0.6, t + 4.6), hf = v.filter('highpass', 2500, 0.7), hg = v.gain(0);
  hg.gain.setValueAtTime(0, t + 0.6); hg.gain.linearRampToValueAtTime(0.03, t + 1.4); hg.gain.linearRampToValueAtTime(0, t + 4.5);
  hs.connect(hf); hf.connect(hg); hg.connect(v.out);
  for (let i = 0; i < 16; i++) v.bubble(between(R, 0.4, 3.2), between(R, 180, 650), between(R, 0.04, 0.09), between(R, 0.03, 0.06), between(R, 1.6, 2.4));
  v.tone({ f: 90, f2: 70, glide: 0.05, at: 0.55, attack: 0.002, peak: 0.16, tau: 0.04 });
});

// The big knife switch: the lever swings, its copper blades slam into the clips with a spark,
// and the hall's old wiring wakes up with a hum that swells and settles.
def('switch', (v, o, R) => {
  const t = v.t, at = 0.06;
  v.burst({ kind: 'pink', f: 900, Q: 0.8, attack: 0.02, peak: 0.06, tau: 0.02 });
  v.burst({ type: 'highpass', f: 2200, Q: 0.7, at, attack: 0.0004, peak: 0.2, tau: 0.004 });
  v.ring(at, 1830 * vary(R, 0.03), [1, 1.71, 2.58, 3.9], [1, 0.6, 0.4, 0.2], [0.05, 0.035, 0.025, 0.015], 0.07);
  v.tone({ f: 105, f2: 80, glide: 0.03, at, attack: 0.001, peak: 0.26, tau: 0.035 });
  for (let i = 0, n = 6 + Math.floor(R() * 5); i < n; i++) v.burst({ type: 'highpass', f: 4000, at: at + R() * 0.05, attack: 0.0002, peak: between(R, 0.04, 0.12), tau: 0.0008 });
  const hum = v.osc('hum', 50, t + at, t + 4.2), lp = v.filter('lowpass', 1500, 0.7), hg = v.gain(0);
  hg.gain.setValueAtTime(0, t + at); hg.gain.linearRampToValueAtTime(0.07, t + at + 0.5); hg.gain.setTargetAtTime(0.012, t + at + 0.6, 0.8); hg.gain.setTargetAtTime(0, t + 3.2, 0.25);
  hum.connect(lp); lp.connect(hg); hg.connect(v.out);
  const bz = v.osc('sawtooth', 100, t + at, t + 4.2), bf = v.filter('bandpass', 1400, 2), bg = v.gain(0);
  bg.gain.setValueAtTime(0, t + at); bg.gain.linearRampToValueAtTime(0.006, t + at + 0.4); bg.gain.setTargetAtTime(0, t + at + 0.6, 0.5);
  bz.connect(bf); bf.connect(bg); bg.connect(v.out);
});

// ---- the hall's quiet background --------------------------------------------------------------
// A drop from the roof lands in the pool: a tick and a bubble's plink. On dry tiles, a tap.
def('drip', (v, o, R) => {
  if (o.hard) {
    v.burst({ f: 3200 * vary(R, 0.1), Q: 2, attack: 0.0003, peak: 0.12, tau: 0.006 });
    v.tone({ f: 2400 * vary(R, 0.1), attack: 0.0005, peak: 0.018, tau: 0.01 });
    return;
  }
  v.burst({ type: 'highpass', f: 3500, attack: 0.0003, peak: 0.04, tau: 0.0015 });
  const f = between(R, 1100, 1900);
  v.bubble(0.001, f, 0.25 * vary(R, 0.2), between(R, 0.022, 0.035), between(R, 1.8, 2.6));
  if (R() < 0.4) v.bubble(between(R, 0.004, 0.012), f * 1.3, 0.06, 0.018, 2);
  v.burst({ f: 2500, Q: 1, attack: 0.0005, peak: 0.025, tau: 0.006 });
}, { bus: 'ambience' });

// The pool's water touching its stone rim, and washing back.
def('lap', (v, o, R) => {
  v.burst({ kind: 'pink', type: 'lowpass', f: 650 * vary(R, 0.2), Q: 0.7, attack: 0.06, peak: 0.07, tau: 0.08 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 900 * vary(R, 0.2), Q: 0.7, at: between(R, 0.16, 0.26), attack: 0.05, peak: 0.035, tau: 0.06 });
  if (R() < 0.5) v.bubble(between(R, 0.05, 0.25), between(R, 450, 800), 0.025, 0.03, 1.8);
}, { bus: 'ambience' });

// The iron and glass of the vault ticking as the evening cools it: a sharp tick, a tiny ring,
// sometimes a pane settling in its frame.
def('vaultTick', (v, o, R) => {
  v.burst({ type: 'highpass', f: 3000, attack: 0.0003, peak: 0.16, tau: 0.0012 });
  v.ring(0, between(R, 2600, 5200), [1, 1.53, 2.31], [1, 0.5, 0.3], [0.03, 0.02, 0.012], 0.05);
  if (R() < 0.3) v.tone({ f: between(R, 900, 1500), at: 0.002, attack: 0.001, peak: 0.04, tau: 0.03 });
}, { bus: 'ambience' });

// One swift outside: a thin, trilled scream racing past. o: { dur }
def('swift', (v, o, R) => {
  const t = v.t, dur = o.dur || between(R, 0.25, 0.5), f0 = between(R, 5200, 7000);
  const osc = v.osc('sine', f0, t, t + dur + 0.2), lfo = v.osc('sine', between(R, 38, 55), t, t + dur + 0.2), depth = v.gain(between(R, 500, 900));
  lfo.connect(depth); depth.connect(osc.frequency);
  osc.frequency.setValueAtTime(f0, t); osc.frequency.linearRampToValueAtTime(f0 * 0.9, t + dur);
  const lp = v.filter('lowpass', 7000, 0.5), g = v.gain(0);
  osc.connect(lp); lp.connect(g); g.connect(v.out);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.03); g.gain.setValueAtTime(0.05, t + dur - 0.05); g.gain.setTargetAtTime(0, t + dur - 0.05, 0.03);
}, { bus: 'ambience', wet: 0.4 });

// A pigeon taking off up in the vault: a clatter of wings, then steady flaps fading as it flies.
// o: { flaps }
def('pigeon', (v, o, R) => {
  const n = o.flaps || 7 + Math.floor(R() * 7);
  let at = 0;
  for (let i = 0; i < n; i++) {
    const k = i < 3 ? 1 : 0.65 * Math.pow(0.9, i - 3);
    v.burst({ kind: 'pink', f: between(R, 700, 1100), Q: 0.8, at, attack: 0.006, peak: 0.22 * k, tau: 0.022 });
    v.burst({ type: 'highpass', f: 2500, at: at + 0.01, attack: 0.0005, peak: 0.07 * k, tau: 0.004 });
    at += i < 3 ? between(R, 0.07, 0.09) : between(R, 0.1, 0.125);
  }
}, { bus: 'ambience' });

// Under water: a few bubbles escaping, near the ears.
def('bubbles', (v, o, R) => {
  for (let i = 0, n = 1 + Math.floor(R() * 4); i < n; i++) v.bubble(R() * 0.35, between(R, 300, 900), between(R, 0.04, 0.09), between(R, 0.03, 0.06), between(R, 1.4, 2));
}, { near: 0.4 });

// ---- the Kursaal ------------------------------------------------------------------------------
// A score page lifted off a wet floor: paper peeling and rustling, and a small soft chime (softer
// than a token's: a page is a find, not a coin).
def('page', (v, o, R) => {
  v.burst({ kind: 'pink', type: 'highpass', f: 1800, f2: 3800, sweep: 0.12, Q: 0.6, attack: 0.03, peak: 0.12, tau: 0.04 });
  v.burst({ kind: 'white', type: 'bandpass', f: 4200 * vary(R, 0.1), Q: 0.9, at: between(R, 0.12, 0.17), attack: 0.02, peak: 0.07, tau: 0.035 });
  for (let i = 0; i < 5; i++) v.burst({ type: 'highpass', f: 3000, at: 0.04 + R() * 0.25, attack: 0.0005, peak: between(R, 0.02, 0.05), tau: 0.003 });
  const f = themeNotes()[0].freq * 2;
  brassBell(v, 0.2, f, 0.07, R);
  brassBell(v, 0.32, f * 1.5, 0.05, R);
}, { near: 0.8 });

// The porcelain fuse: a hard ceramic clink, its brass caps ringing small. Seated in its holder,
// the spring clips snap round it. Also its knock when it is dropped (volume = how hard).
def('fuse', (v, o, R) => {
  const k = clamp(o.volume ?? 1, 0.1, 1);
  v.burst({ type: 'highpass', f: 3400, attack: 0.0003, peak: 0.12 * k, tau: 0.0014 });
  v.ring(0, 2350 * vary(R, 0.06), [1, 2.71, 5.18], [1, 0.5, 0.25], [0.035, 0.02, 0.01], 0.07 * k);
  v.tone({ f: 260, f2: 190, glide: 0.02, attack: 0.001, peak: 0.05 * k, tau: 0.012 });
  if (k > 0.6) {     // the clips
    const at = between(R, 0.05, 0.08);
    v.burst({ type: 'highpass', f: 4200, at, attack: 0.0003, peak: 0.1, tau: 0.002 });
    v.ring(at, 3900 * vary(R, 0.04), [1, 1.6], [1, 0.5], [0.025, 0.015], 0.03);
  }
});

// One tooth of the winch's ratchet: the pawl drops and clicks, the drum's iron answers low.
def('ratchet', (v, o, R) => {
  v.burst({ type: 'highpass', f: 2600, attack: 0.0003, peak: 0.13, tau: 0.0016 });
  v.ring(0, 1240 * vary(R, 0.04), [1, 2.32, 3.96], [1, 0.5, 0.3], [0.03, 0.02, 0.012], 0.05);
  v.tone({ f: 320 * vary(R, 0.05), attack: 0.001, peak: 0.05, tau: 0.01 });
});

// The iron fire curtain reaching the top of its run: a deep boom that rolls round the fly tower,
// the counterweight's chains settling after it.
def('curtainStop', (v, o, R) => {
  v.tone({ f: 52, f2: 38, glide: 0.25, attack: 0.004, peak: 0.3, tau: 0.45 });
  v.burst({ kind: 'brown', type: 'lowpass', f: 280, attack: 0.003, peak: 0.28, tau: 0.12 });
  v.ring(0.005, 96 * vary(R, 0.03), [1, 2.32, 3.96, 5.71, 7.64], [1, 0.7, 0.45, 0.3, 0.18], [1.4, 0.9, 0.55, 0.32, 0.2], 0.09);
  v.burst({ f: 1900, Q: 0.8, attack: 0.0006, peak: 0.12, tau: 0.006 });
  for (let i = 0, at = 0.35; i < 9; i++, at += between(R, 0.07, 0.2)) {
    v.burst({ type: 'highpass', f: 2800, at, attack: 0.0004, peak: between(R, 0.02, 0.06) * (1 - i / 11), tau: 0.003 });
    v.ring(at, between(R, 1500, 2600), [1, 2.2], [1, 0.4], [0.04, 0.02], 0.015 * (1 - i / 11));
  }
});

// A key of the organ's lowest manual with no wind behind it: wood knocking on felt, the
// tracker's click, and the key coming back up. Nothing else.
def('organKey', (v, o, R) => {
  v.burst({ type: 'lowpass', f: 1400, attack: 0.0006, peak: 0.12, tau: 0.008 });
  v.tone({ f: 190 * vary(R, 0.05), f2: 150, glide: 0.02, attack: 0.001, peak: 0.07, tau: 0.015 });
  v.burst({ type: 'highpass', f: 3200, at: 0.004, attack: 0.0003, peak: 0.04, tau: 0.0015 });
  v.burst({ type: 'lowpass', f: 1100, at: between(R, 0.2, 0.26), attack: 0.0006, peak: 0.05, tau: 0.006 });
}, { near: 0.9 });

// The one key that sounds: a big open diapason pipe on the theme's first note, two octaves
// down (D3), with an octave-lower pipe under it. The wind catches the pipe's lip first (a soft
// breathy "chiff"), the tone swells in and holds, then dies when the key comes back up.
def('organNote', (v, o, R) => {
  const t = v.t, f = themeNotes()[0].freq / 4, hold = 2.3;
  const tone = v.filter('lowpass', 2600, 0.5), g = v.gain(0);
  tone.connect(g); g.connect(v.out);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.12); g.gain.setValueAtTime(1, t + hold); g.gain.setTargetAtTime(0, t + hold, 0.16);
  const parts = [[1, 0.13], [2, 0.07], [3, 0.045], [4, 0.025], [5, 0.014], [6, 0.008], [0.5, 0.07]];
  for (const [h, a] of parts) {
    const osc = v.osc('sine', f * h * (h === 0.5 ? 1 : vary(R, 0.0008)), t, t + hold + 1.4), pg = v.gain(0);
    // the low pipe speaks a little after the higher partials: big pipes are slow to fill
    const rise = h === 0.5 ? 0.22 : 0.05 + 0.04 / h;
    pg.gain.setValueAtTime(0, t); pg.gain.linearRampToValueAtTime(a, t + rise);
    osc.connect(pg); pg.connect(tone);
  }
  v.burst({ kind: 'pink', f: f * 5, Q: 1.4, attack: 0.012, peak: 0.05, tau: 0.05 });     // the chiff
  const n = v.noise('pink', t, t + hold + 1.4), nb = v.filter('bandpass', f * 3, 1.2), ng = v.gain(0.012);   // wind in the pipe
  n.connect(nb); nb.connect(ng); ng.connect(tone);
}, { wet: 1.2 });

// A pigeon cooing up in the dark: a soft, throaty "hoo-HOOO-hoo". o: { pitch } (1 = usual)
def('coo', (v, o, R) => {
  const t0 = v.t, p = (o.pitch || 1) * vary(R, 0.06);
  const notes = [[0, 0.16, 330, 360], [0.24, 0.55, 300, 410], [0.86, 0.2, 360, 320]];
  for (const [at, dur, fa, fb] of notes) {
    const t = t0 + at, osc = v.osc('triangle', fa * p, t, t + dur + 0.08);
    osc.frequency.setValueAtTime(fa * p, t); osc.frequency.linearRampToValueAtTime(fb * p, t + dur * 0.6); osc.frequency.linearRampToValueAtTime(fb * p * 0.92, t + dur);
    // the throaty roll: the voice flutters about 30 times a second
    const trem = v.osc('sine', between(R, 24, 34), t, t + dur + 0.08), td = v.gain(0.5), g = v.gain(0), lp = v.filter('lowpass', 900, 0.8);
    trem.connect(td); td.connect(g.gain);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.04); g.gain.setValueAtTime(0.05, t + dur - 0.05); g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(lp); lp.connect(g); g.connect(v.out);
  }
}, { bus: 'ambience', wet: 0.7 });

// The flooded stalls' water slapping slowly against the wooden stage front: a hollow knock of
// water on boards, and the wash running back.
def('slap', (v, o, R) => {
  v.burst({ kind: 'pink', type: 'lowpass', f: 520 * vary(R, 0.2), Q: 0.8, attack: 0.035, peak: 0.1, tau: 0.09 });
  v.tone({ f: 118 * vary(R, 0.08), f2: 96, glide: 0.06, at: 0.03, attack: 0.004, peak: 0.05, tau: 0.05 });    // the boards, hollow behind
  v.burst({ kind: 'pink', type: 'bandpass', f: 1400 * vary(R, 0.15), Q: 0.7, at: 0.04, attack: 0.01, peak: 0.025, tau: 0.04 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 800 * vary(R, 0.2), Q: 0.7, at: between(R, 0.4, 0.6), attack: 0.12, peak: 0.04, tau: 0.15 });  // washing back
  for (let i = 0, n = 1 + Math.floor(R() * 3); i < n; i++) v.bubble(between(R, 0.08, 0.5), between(R, 350, 700), 0.022, 0.035, 1.7);
}, { bus: 'ambience' });
// ---- things that move: cloth and hanging lamps (src/engine/motion.js) ---------------------------
// A curtain pushed aside: fabric brushing over fabric and over you, a soft rising and falling hiss
// of low, dull noise (velvet, o.heavy, is lower and softer than canvas), with a faint swish as
// the folds swing away.
def('clothRustle', (v, o, R) => {
  const k = clamp(o.volume ?? 0.6, 0.1, 1), heavy = !!o.heavy, f = (heavy ? 700 : 1300) * vary(R, 0.15);
  v.burst({ kind: 'pink', f, f2: f * 1.8, sweep: 0.18, Q: 0.6, attack: 0.06, peak: 0.07 * k, tau: 0.12 });
  v.burst({ kind: 'pink', type: 'lowpass', f: heavy ? 500 : 900, at: 0.05 + R() * 0.05, attack: 0.08, peak: 0.05 * k, tau: 0.16 });
  for (let i = 0; i < 3; i++) v.burst({ type: 'highpass', f: heavy ? 2200 : 3400, at: 0.04 + R() * 0.25, attack: 0.01, peak: 0.012 * k, tau: 0.02 });
}, { near: 0.8 });
// A hanging lamp swinging: at each end of the swing its cord creaks in the hook, very softly; a
// chain (o.chain: a chandelier, a sandbag's line) gives a dry rattle of links instead.
def('swingCreak', (v, o, R) => {
  const k = clamp(o.volume ?? 0.5, 0.1, 1);
  if (o.chain) {
    for (let i = 0; i < 4; i++) {
      const at = i * between(R, 0.03, 0.06);
      v.ring(at, between(R, 2400, 3600), [1, 2.7], [1, 0.4], [0.03, 0.02], 0.012 * k);
    }
    creak(v, 0.02, 0.25, between(R, 30, 45), [300, 720], 0.05 * k, R);
  } else creak(v, 0, between(R, 0.22, 0.32), between(R, 40, 70), [420, 860, 1500].map((f) => f * vary(R, 0.06)), 0.07 * k, R);
}, { near: 0.5 });

// ---- the journal, the map and the quests ------------------------------------------------------
// Paper and leather, never beeps: the player's own book, held close to the ears, never echoing.
const ui = { bus: 'ui', wet: 0 };
// A page of thick paper turning: a soft brush that rises and falls, the edge flicking at the end.
function pageTurn(v, at, k, R) {
  v.burst({ kind: 'pink', f: 1800 * vary(R, 0.1), f2: 3400, sweep: 0.12, Q: 0.7, at, attack: 0.03, peak: 0.09 * k, tau: 0.05 });
  v.burst({ type: 'highpass', f: 3500, at: at + 0.11 + R() * 0.03, attack: 0.001, peak: 0.05 * k, tau: 0.006 });
}
// The journal: the leather cover lifts off the pages (a soft thud of the board), then a page.
def('journalOpen', (v, o, R) => {
  v.tone({ f: 140 * vary(R, 0.05), f2: 110, glide: 0.04, attack: 0.004, peak: 0.08, tau: 0.03 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 900, attack: 0.01, peak: 0.07, tau: 0.04 });
  pageTurn(v, 0.06, 1, R);
}, ui);
// Closing it: pages settle, the cover claps shut.
def('journalClose', (v, o, R) => {
  pageTurn(v, 0, 0.6, R);
  v.tone({ f: 120 * vary(R, 0.05), f2: 85, glide: 0.03, at: 0.13, attack: 0.002, peak: 0.12, tau: 0.03 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 1500, at: 0.13, attack: 0.001, peak: 0.1, tau: 0.02 });
}, ui);
// The map: a big folded sheet opening out with a crackle along the folds.
def('mapOpen', (v, o, R) => {
  v.burst({ kind: 'pink', f: 1200, f2: 2600, sweep: 0.25, Q: 0.6, attack: 0.08, peak: 0.08, tau: 0.08 });
  for (let i = 0, n = 5 + Math.floor(R() * 4); i < n; i++) v.burst({ type: 'highpass', f: between(R, 2500, 5000), at: R() * 0.3, attack: 0.0005, peak: between(R, 0.02, 0.05), tau: between(R, 0.003, 0.008) });
}, ui);
// Folding it away: a quicker swish and the paper slapping flat.
def('mapClose', (v, o, R) => {
  v.burst({ kind: 'pink', f: 2400, f2: 1100, sweep: 0.15, Q: 0.6, attack: 0.04, peak: 0.07, tau: 0.05 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 1800, at: 0.16, attack: 0.001, peak: 0.08, tau: 0.015 });
}, ui);
// A new task in the journal: a pen nib touching paper, then two low notes of the theme.
def('questStart', (v, o, R) => {
  const notes = themeNotes();
  v.burst({ type: 'highpass', f: 4000, attack: 0.0005, peak: 0.04, tau: 0.004 });
  brassBell(v, 0.05, notes[0].freq, 0.06, R);
  brassBell(v, 0.25, notes[2 % notes.length].freq, 0.06, R);
}, ui);
// A step done: a pen ticks it off (a short scratch), one small note.
def('questStep', (v, o, R) => {
  v.burst({ f: 3000 * vary(R, 0.1), f2: 4200, sweep: 0.06, Q: 2, attack: 0.004, peak: 0.05, tau: 0.03 });
  brassBell(v, 0.07, themeNotes()[1].freq * 2, 0.05, R);
}, ui);
// A task finished: the theme's first notes rising, warm and unhurried.
def('questDone', (v, o, R) => {
  themeNotes().slice(0, 4).forEach((nt, i) => brassBell(v, i * 0.16, nt.freq * (i < 3 ? 1 : 2), 0.07, R));
}, ui);
// A clearer hint is waiting: a single soft tap on the book's cover.
def('questHint', (v, o, R) => {
  v.tone({ f: 330 * vary(R, 0.02), attack: 0.002, peak: 0.04, tau: 0.08 });
  v.tone({ f: 660, at: 0.002, attack: 0.002, peak: 0.012, tau: 0.04 });
}, ui);
// A note found: it is slipped between the journal's pages.
def('note', (v, o, R) => {
  pageTurn(v, 0, 0.7, R);
  v.burst({ kind: 'pink', f: 2000, Q: 0.8, at: 0.12, attack: 0.02, peak: 0.05, tau: 0.04 });
}, ui);
// A folded paper sliding out onto the floor: a light scrape and a soft landing.
def('paper', (v, o, R) => {
  v.burst({ kind: 'pink', f: 2600 * vary(R, 0.1), Q: 0.9, attack: 0.02, peak: 0.07, tau: 0.08 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 1200, at: 0.16, attack: 0.002, peak: 0.05, tau: 0.02 });
});

// ---- talking and the echoes of 1912 -----------------------------------------------------------
// A talk opens: someone turns to you. A soft breath of cloth and a low, warm note, barely there.
def('talkOpen', (v, o, R) => {
  v.burst({ kind: 'pink', f: 900 * vary(R, 0.1), f2: 1500, sweep: 0.2, Q: 0.6, attack: 0.06, peak: 0.035, tau: 0.07 });
  v.tone({ f: themeNotes()[0].freq * vary(R, 0.005), at: 0.03, attack: 0.05, peak: 0.022, tau: 0.25 });
}, ui);
// An echo begins: a glassy shimmer swelling out of the room and dying slowly, two notes a hair
// apart so they beat like light on water, and a breath of air under them. Placed where it happens.
def('echoShimmer', (v, o, R) => {
  const f0 = themeNotes()[2 % themeNotes().length].freq * 4;
  for (const [k, peak] of [[1, 0.018], [1.5, 0.012], [2, 0.008], [3, 0.004]]) {
    v.tone({ f: f0 * k, attack: 0.9, peak, tau: 0.7 });
    v.tone({ f: f0 * k * 1.004, at: 0.05, attack: 0.9, peak: peak * 0.8, tau: 0.7 });
  }
  v.burst({ kind: 'pink', f: 3200, f2: 5200, sweep: 1.4, Q: 0.5, attack: 0.8, peak: 0.02, tau: 0.5 });
}, { near: 2.5 });


// ---- the helper robot -------------------------------------------------------------------------
// A small brass-and-tin machine from 1912: clockwork, a little motor, bells instead of a voice.
// Its "words" are two or three chirps of a tiny bell whose pitch says how it feels.
function chirps(v, at, fs, R, peak = 0.05) {
  fs.forEach((f, i) => v.ring(at + i * 0.09, f * vary(R, 0.01), [1, 2.76, 5.4], [1, 0.3, 0.1], [0.12, 0.05, 0.02], peak));
}
// The motor: a short rising whirr of a small gear train.
function whirr(v, at, dur, f0, f1, peak) {
  const t = v.t + at, o = v.osc('sawtooth', f0, t, t + dur + 0.05), lp = v.filter('bandpass', f0 * 6, 1.5), g = v.gain(0);
  o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
  o.connect(lp); lp.connect(g); g.connect(v.out);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.03); g.gain.setValueAtTime(peak, t + dur - 0.04); g.gain.linearRampToValueAtTime(0, t + dur);
}
// Waking: the spring catches, the motor spins up, a sleepy rising chirp.
def('helperWake', (v, o, R) => {
  v.burst({ f: 3000, Q: 1, attack: 0.0005, peak: 0.06, tau: 0.005 });
  whirr(v, 0.04, 0.45, 30, 95, 0.05);
  chirps(v, 0.55, [1300, 1750, 2200], R);
});
// Answering the call: two quick bright chirps, "coming".
def('helperCall', (v, o, R) => { chirps(v, 0, [1900, 2400], R); });
// Told to stay: one level chirp and a settling click.
def('helperStay', (v, o, R) => {
  chirps(v, 0, [1700], R);
  v.burst({ f: 2400, Q: 1, at: 0.12, attack: 0.0005, peak: 0.04, tau: 0.004 });
});
// Sent off: a rising pair and the motor engaging.
def('helperGo', (v, o, R) => { chirps(v, 0, [1600, 2300], R); whirr(v, 0.15, 0.25, 50, 80, 0.035); });
// It cannot: a falling pair, a little buzz like a shake of the head.
def('helperNo', (v, o, R) => {
  chirps(v, 0, [1800, 1200], R);
  v.tone({ f: 180, at: 0.2, attack: 0.005, peak: 0.03, tau: 0.08 });
});
// Arrived where it was sent: the motor winds down, a contented chirp.
def('helperArrive', (v, o, R) => { whirr(v, 0, 0.2, 80, 35, 0.035); chirps(v, 0.2, [2000], R); });
// Squeezing into a duct or grille: tin scraping on iron.
def('helperEnter', (v, o, R) => {
  v.burst({ f: 2200, f2: 1500, sweep: 0.3, Q: 3, attack: 0.03, peak: 0.06, tau: 0.12 });
  v.ring(0.05, 900 * vary(R, 0.05), [1, 2.4, 4.1], [1, 0.5, 0.25], [0.15, 0.08, 0.04], 0.03);
});
// Pressing a latch or a button inside: a metal tap and a clack.
def('helperPress', (v, o, R) => {
  v.burst({ f: 2800, Q: 1, attack: 0.0005, peak: 0.08, tau: 0.004 });
  v.ring(0.004, 1400 * vary(R, 0.05), [1, 2.3], [1, 0.4], [0.05, 0.03], 0.04);
  v.tone({ f: 200, f2: 140, glide: 0.02, at: 0.08, attack: 0.001, peak: 0.07, tau: 0.02 });
});
// Coming back out: the scrape again, faster.
def('helperExit', (v, o, R) => { v.burst({ f: 1600, f2: 2300, sweep: 0.2, Q: 3, attack: 0.02, peak: 0.05, tau: 0.08 }); });
// The job done: three chirps rising, a tiny fanfare.
def('helperDone', (v, o, R) => { chirps(v, 0, [1500, 1900, 2500], R, 0.06); });
// Its eye blinking: a very faint tick of the shutter.
def('helperBlink', (v, o, R) => { v.burst({ type: 'highpass', f: 5000, attack: 0.0003, peak: 0.02, tau: 0.002 }); });
// The clockwork while it waits: one tick of the escapement.
def('helperTick', (v, o, R) => {
  v.burst({ f: 4200 * vary(R, 0.05), Q: 4, attack: 0.0003, peak: 0.025, tau: 0.003 });
  v.tone({ f: 2100, attack: 0.0005, peak: 0.006, tau: 0.01 });
});

// ---- loose things knocked over (src/world/kit/loose.js) ---------------------------------------
// o.volume says how hard it hit (0.1..1). Each is the thing's own material ringing.
const hit = (o) => clamp(o.volume ?? 1, 0.1, 1);
// A bentwood café chair: the wood knocks, the legs clatter one after another.
def('chairClatter', (v, o, R) => {
  const k = hit(o);
  for (let i = 0, n = 2 + Math.floor(R() * 3); i < n; i++) {
    const at = i * between(R, 0.03, 0.07);
    v.tone({ f: between(R, 280, 520), at, attack: 0.0008, peak: 0.1 * k, tau: 0.02 });
    v.burst({ f: between(R, 1500, 3000), Q: 1.4, at, attack: 0.0005, peak: 0.08 * k, tau: 0.006 });
  }
});
// A cast-iron café table: a dull clang and a wobble on its foot.
def('tableClank', (v, o, R) => {
  const k = hit(o), f0 = 310 * vary(R, 0.06);
  v.burst({ f: 2200, Q: 0.8, attack: 0.0004, peak: 0.15 * k, tau: 0.004 });
  v.ring(0, f0, [1, 2.45, 4.1, 6.2], [1, 0.6, 0.35, 0.2], [0.4, 0.25, 0.12, 0.07], 0.08 * k);
  if (k > 0.4) v.ring(0.14 + R() * 0.05, f0 * 1.02, [1, 2.45], [1, 0.5], [0.15, 0.08], 0.03 * k);
});
// A wooden crate: a hollow box thud.
def('crateThud', (v, o, R) => {
  const k = hit(o);
  v.tone({ f: 115 * vary(R, 0.08), f2: 85, glide: 0.04, attack: 0.002, peak: 0.22 * k, tau: 0.05 });
  v.tone({ f: 340 * vary(R, 0.08), attack: 0.001, peak: 0.07 * k, tau: 0.03 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 1600, attack: 0.001, peak: 0.12 * k, tau: 0.02 });
});
// A glass bottle: a bright clink and its ring.
def('bottleClink', (v, o, R) => {
  const k = hit(o), f0 = 1900 * vary(R, 0.1);
  v.burst({ type: 'highpass', f: 4000, attack: 0.0002, peak: 0.1 * k, tau: 0.002 });
  v.ring(0, f0, [1, 2.7, 5.1], [1, 0.4, 0.15], [0.25, 0.1, 0.05], 0.06 * k);
});
// A cork lifebuoy in canvas: a soft, dead thump.
def('buoyThump', (v, o, R) => {
  const k = hit(o);
  v.tone({ f: 95 * vary(R, 0.08), f2: 70, glide: 0.05, attack: 0.004, peak: 0.16 * k, tau: 0.04 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 800, attack: 0.003, peak: 0.1 * k, tau: 0.025 });
});
// A plank: a dry wooden knock with a little ring along its length.
def('plankKnock', (v, o, R) => {
  const k = hit(o), f0 = 230 * vary(R, 0.1);
  v.tone({ f: f0, attack: 0.0008, peak: 0.16 * k, tau: 0.035 });
  v.tone({ f: f0 * 2.8, attack: 0.0008, peak: 0.05 * k, tau: 0.015 });
  v.burst({ f: 2400, Q: 1.2, attack: 0.0004, peak: 0.09 * k, tau: 0.004 });
});

// ---- light things the air plays with (loose.js sheet, musicStand, hat, umbrella) ----------------
// A sheet of paper sliding over stone or landing flat: a soft, airy hiss that stops short. o.volume:
// how fast it went (0.1..1): a faster slide is louder and a little brighter.
def('paperSlide', (v, o, R) => {
  const k = hit(o);
  v.burst({ kind: 'pink', f: (2200 + 1400 * k) * vary(R, 0.12), Q: 0.7, attack: 0.012, peak: 0.05 * k, tau: 0.04 + 0.05 * k });
  v.burst({ kind: 'pink', type: 'highpass', f: 5200, attack: 0.008, peak: 0.018 * k, tau: 0.03 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 900, at: 0.02 + 0.06 * k, attack: 0.002, peak: 0.025 * k, tau: 0.012 });
});
// A page fluttering as it falls: three or four quick soft flaps of air as it swings and turns.
def('paperFlutter', (v, o, R) => {
  const k = hit(o);
  for (let i = 0, n = 3 + Math.floor(R() * 2); i < n; i++) {
    v.burst({ kind: 'pink', f: between(R, 1100, 2200), Q: 0.9, at: i * between(R, 0.07, 0.12), attack: 0.01, peak: 0.022 * k * (1 - i * 0.15), tau: 0.018 });
  }
});
// A thin iron music stand going over: a tinny clang of the desk (a pressed plate rings high and
// short), the rod's lower note, the three legs rattling one after another.
def('standClatter', (v, o, R) => {
  const k = hit(o), f0 = 860 * vary(R, 0.08);
  v.burst({ type: 'highpass', f: 3200, attack: 0.0003, peak: 0.1 * k, tau: 0.003 });
  v.ring(0, f0, [1, 1.93, 3.17, 4.6, 6.4], [1, 0.7, 0.5, 0.3, 0.2], [0.16, 0.11, 0.07, 0.05, 0.03], 0.05 * k);
  v.ring(0.01, 410 * vary(R, 0.06), [1, 2.76, 5.4], [1, 0.4, 0.15], [0.2, 0.1, 0.05], 0.03 * k);
  for (let i = 1, n = 2 + Math.floor(R() * 2); i <= n; i++) {
    const at = i * between(R, 0.05, 0.09);
    v.burst({ f: between(R, 2400, 4200), Q: 2, at, attack: 0.0004, peak: 0.05 * k / i, tau: 0.004 });
    v.ring(at, f0 * between(R, 1.3, 1.6), [1, 2.4], [1, 0.4], [0.06, 0.03], 0.015 * k / i);
  }
});
// A straw hat landing: a light, papery pat of the brim and a dry rustle.
def('hatPat', (v, o, R) => {
  const k = hit(o);
  v.burst({ kind: 'pink', type: 'lowpass', f: 1400 * vary(R, 0.1), attack: 0.002, peak: 0.06 * k, tau: 0.012 });
  v.burst({ kind: 'pink', f: 3400, Q: 1.1, at: 0.008, attack: 0.002, peak: 0.025 * k, tau: 0.02 });
});
// A rolled umbrella: the wooden crook knocks, the furled cloth thumps softly, the tip ticks.
def('umbrellaClack', (v, o, R) => {
  const k = hit(o);
  v.tone({ f: 640 * vary(R, 0.1), attack: 0.0006, peak: 0.08 * k, tau: 0.018 });
  v.burst({ kind: 'pink', type: 'lowpass', f: 700, at: 0.01, attack: 0.003, peak: 0.06 * k, tau: 0.02 });
  v.burst({ type: 'highpass', f: 4500, at: 0.03 + R() * 0.03, attack: 0.0003, peak: 0.03 * k, tau: 0.002 });
});
// Water lapping at a pool's edge when a ring of ripples reaches it: a soft hollow slosh and a
// bubble or two. o.volume: how big the ring still is.
def('waterLap', (v, o, R) => {
  const k = hit(o);
  v.burst({ kind: 'pink', type: 'lowpass', f: 520 * vary(R, 0.15), f2: 300, sweep: 0.18, attack: 0.04, peak: 0.05 * k, tau: 0.06 });
  v.burst({ kind: 'pink', f: 1500, Q: 0.8, at: 0.05, attack: 0.02, peak: 0.015 * k, tau: 0.03 });
  for (let i = 0, n = 1 + Math.floor(R() * 2); i < n; i++) v.bubble(between(R, 0.06, 0.2), between(R, 700, 1600), 0.012 * k, 0.02, 1.5);
});

// ---- shared pieces ----------------------------------------------------------------------------
// Friction creak: a buzz of tiny stick-slip clicks (a sawtooth), wobbling in speed, rung through
// the resonances of the thing that creaks (a hinge, a valve body).
function creak(v, at, dur, rate, res, peak, R) {
  const t = v.t + at, end = t + dur;
  const saw = v.osc('sawtooth', rate, t, end + 0.05);
  // stick-slip is never steady: the click rate jumps about
  for (let s = 0; s < dur; s += 0.012) saw.frequency.setValueAtTime(rate * (0.8 + 0.5 * Math.sin((s / dur) * Math.PI) + (R() - 0.5) * 0.25), t + s);
  const g = v.gain(0);
  for (const f of res) { const b = v.filter('bandpass', f, 9); saw.connect(b); b.connect(g); }
  g.connect(v.out);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + Math.min(0.03, dur * 0.2));
  g.gain.setValueAtTime(peak * 0.8, end - Math.min(0.04, dur * 0.25)); g.gain.linearRampToValueAtTime(0, end);
}

// A small brass bell: a sweet, almost harmonic set of partials (so it sings rather than clangs),
// with a twin a hair higher that beats slowly against it: the shimmer of real metal.
function brassBell(v, at, f, peak, R) {
  v.ring(at, f, [1, 2, 3, 4.2, 5.4], [1, 0.35, 0.18, 0.08, 0.05], [0.55, 0.3, 0.12, 0.06, 0.035], peak);
  v.tone({ f: f * 1.0016, at, attack: 0.002, peak: peak * 0.5, tau: 0.45 });
  v.burst({ type: 'highpass', f: 5000, at, attack: 0.0003, peak: peak * 0.4, tau: 0.003 });
}

// ---- loops: sounds that run until they are told to stop ---------------------------------------
// Each builds into a voice and returns its controls, which the game moves while it plays.
export const LOOPS = {
  // The room itself: air moving in a big space, very low and very quiet, wide (each ear its own).
  roomTone(v, o) {
    const t = v.t, out = v.gain(o.level ?? 1);
    out.connect(v.out);
    for (const side of [-0.85, 0.85]) {
      const n = v.noise('brown', t), lp = v.filter('lowpass', 220, 0.6), pan = v.node(v.ctx.createStereoPanner());
      pan.pan.value = side; n.connect(lp); lp.connect(pan); pan.connect(out);
    }
    const p = v.noise('pink', t), bp = v.filter('bandpass', 520, 0.6), pg = v.gain(0.3);
    p.connect(bp); bp.connect(pg); pg.connect(out);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(o.level ?? 1, t + 2);
    return { level: out.gain };
  },
  // Wind through a broken pane: a hollow, wandering band of noise, and a thin whistle in the gusts.
  wind(v) {
    const t = v.t;
    const a = v.noise('pink', t), abp = v.filter('bandpass', 650, 3.5), ag = v.gain(0);
    const b = v.noise('white', t), bbp = v.filter('bandpass', 1100, 14), bg = v.gain(0);
    const c = v.noise('brown', t), clp = v.filter('lowpass', 300, 0.7), cg = v.gain(0);
    a.connect(abp); abp.connect(ag); ag.connect(v.out);
    b.connect(bbp); bbp.connect(bg); bg.connect(v.out);
    c.connect(clp); clp.connect(cg); cg.connect(v.out);
    return { band: abp.frequency, whistle: bbp.frequency, body: ag.gain, thin: bg.gain, low: cg.gain };
  },
  // Water pouring from the spout into the pool. `drop` (m, set while playing): how far it falls.
  // A long fall slaps and hisses; once the water reaches the spout it only churns, deep and soft.
  pour(v) {
    const t = v.t;
    const churn = v.noise('white', t), cbp = v.filter('bandpass', 1200, 0.6), cg = v.gain(0.7);
    // the churning comes and goes many times a second: a slow, deep noise rides on its gain
    // (brown noise, whose strength is in the low pitches, so plenty is left below 30 Hz)
    const mod = v.noise('brown', t), mlp = v.filter('lowpass', 30, 0.7), mg = v.gain(3);
    mod.connect(mlp); mlp.connect(mg); mg.connect(cg.gain);
    churn.connect(cbp); cbp.connect(cg);
    const low = v.noise('pink', t), llp = v.filter('lowpass', 380, 0.7), lg = v.gain(0.3);
    low.connect(llp); llp.connect(lg);
    const hiss = v.noise('white', t), hhp = v.filter('highpass', 3200, 0.7), hg = v.gain(0.05);
    hiss.connect(hhp); hhp.connect(hg);
    const mix = v.gain(0), tone = v.filter('lowpass', 6000, 0.5);
    cg.connect(tone); lg.connect(tone); hg.connect(tone); tone.connect(mix); mix.connect(v.out);
    mix.gain.setValueAtTime(0, t); mix.gain.linearRampToValueAtTime(0.17, t + 1.5);
    return { level: mix.gain, tone: tone.frequency, churn: cbp.frequency, hiss: hg.gain };
  },
  // The spring's thin streams spilling over the fountain's bowl into the warm basin: a soft,
  // babbling splash. The babble is noise whose loudness flutters many times a second.
  trickle(v) {
    const t = v.t;
    const b = v.noise('white', t), bbp = v.filter('bandpass', 2600, 0.9), bg = v.gain(0.5);
    const m = v.noise('brown', t), mlp = v.filter('lowpass', 45, 0.7), mg = v.gain(3);
    m.connect(mlp); mlp.connect(mg); mg.connect(bg.gain);
    b.connect(bbp); bbp.connect(bg);
    const p = v.noise('pink', t), pbp = v.filter('bandpass', 750, 0.8), pg = v.gain(0.35);
    p.connect(pbp); pbp.connect(pg);
    const mix = v.gain(0); bg.connect(mix); pg.connect(mix); mix.connect(v.out);
    mix.gain.setValueAtTime(0, t); mix.gain.linearRampToValueAtTime(0.06, t + 2);
    return { level: mix.gain };
  },
  // The stage manager's radio, left on since the night of the flood: a faint hiss with a flutter in it,
  // and now and then the ghost of a far station's whistle drifting through.
  radio(v) {
    const t = v.t;
    const h = v.noise('white', t), hb = v.filter('bandpass', 2600, 0.7), hg = v.gain(0.6);
    const m = v.noise('brown', t), ml = v.filter('lowpass', 9, 0.7), mg = v.gain(2.5);     // the flutter
    m.connect(ml); ml.connect(mg); mg.connect(hg.gain);
    h.connect(hb); hb.connect(hg);
    const c = v.noise('white', t), cb = v.filter('highpass', 5000, 0.7), cg = v.gain(0.15);   // crackle riding on the flutter
    c.connect(cb); cb.connect(cg); mg.connect(cg.gain);
    const w = v.osc('sine', 3150, t), wl = v.osc('sine', 0.07, t), wd = v.gain(260), wg = v.gain(0.02);
    wl.connect(wd); wd.connect(w.frequency); w.connect(wg);
    const mix = v.gain(0), tone = v.filter('lowpass', 5200, 0.6);
    hg.connect(tone); cg.connect(tone); wg.connect(tone); tone.connect(mix); mix.connect(v.out);
    mix.gain.setValueAtTime(0, t); mix.gain.linearRampToValueAtTime(0.035, t + 1.5);
    return { level: mix.gain };
  },
  // The organ's one low pipe (D2) sounding on its own, the way a pipe whose valve no longer shuts
  // does: wind leaks through and it breathes, swelling and sinking as the old bellows sag and fill.
  organPipe(v) {
    const t = v.t, f = themeNotes()[0].freq / 8;
    const tone = v.filter('lowpass', 700, 0.5), breath = v.gain(0.6), out = v.gain(0);
    for (const [h, a] of [[1, 0.5], [2, 0.3], [3, 0.16], [4, 0.08], [5, 0.04]]) { const o = v.osc('sine', f * h, t), g = v.gain(a); o.connect(g); g.connect(tone); }
    const n = v.noise('pink', t), nb = v.filter('bandpass', f * 4, 2), ng = v.gain(0.25);
    n.connect(nb); nb.connect(ng); ng.connect(tone);
    // two slow swells that drift against each other: the breathing never quite repeats
    for (const [rate, depth] of [[0.085, 0.3], [0.031, 0.15]]) { const l = v.osc('sine', rate, t), d = v.gain(depth); l.connect(d); d.connect(breath.gain); }
    tone.connect(breath); breath.connect(out); out.connect(v.out);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(0.09, t + 5);
    return { level: out.gain };
  },
  // The curtain winch's motor while it runs: a deep electric hum, the gears whining above it and
  // the rope creaking onto the drum.
  winch(v) {
    const t = v.t;
    const hum = v.osc('hum', 50, t), hl = v.filter('lowpass', 1200, 0.7), hg = v.gain(0.12);
    hum.connect(hl); hl.connect(hg);
    const saw = v.osc('sawtooth', 96, t), sb = v.filter('bandpass', 760, 3), sg = v.gain(0.05);
    saw.connect(sb); sb.connect(sg);
    const whine = v.osc('sine', 430, t), wl = v.osc('sine', 3.3, t), wd = v.gain(9), wg = v.gain(0.02);
    wl.connect(wd); wd.connect(whine.frequency); whine.connect(wg);
    const r = v.noise('brown', t), rl = v.filter('lowpass', 260, 0.7), rg = v.gain(0.25);
    r.connect(rl); rl.connect(rg);
    const mix = v.gain(0); for (const g of [hg, sg, wg, rg]) g.connect(mix); mix.connect(v.out);
    mix.gain.setValueAtTime(0, t); mix.gain.linearRampToValueAtTime(0.5, t + 0.25);
    return { level: mix.gain };
  },
  // A faint mains hum, given to the lit lamps nearest the player.
  hum(v) {
    const t = v.t, o = v.osc('hum', 50, t), lp = v.filter('lowpass', 900, 0.7), g = v.gain(0);
    o.connect(lp); lp.connect(g); g.connect(v.out);
    return { level: g.gain };
  },
  // Under water: a soft pressure in the ears, a deep slow throb.
  pressure(v) {
    const t = v.t, n = v.noise('brown', t), lp = v.filter('lowpass', 140, 0.7), g = v.gain(0.02);
    const s = v.osc('sine', 46, t), sg = v.gain(0.008), lfo = v.osc('sine', 0.13, t), lg = v.gain(0.005);
    n.connect(lp); lp.connect(g); s.connect(sg); lfo.connect(lg); lg.connect(sg.gain);
    const out = v.gain(0); g.connect(out); sg.connect(out); out.connect(v.out);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(1, t + 0.4);
    return { level: out.gain };
  },
};
