// Music in the water: the performances of the drowned city, still playing.
//
// Every district of the Deep has a stage, and on it one performance that repeats for ever: the
// soprano's last aria in the opera palace, a cabaret tune of the 1920s, a variety band of the
// 1950s, a rock riff of the 1970s, a circus march, a music box for the marionettes. All of it is
// made here by code (oscillators, noise and filters), like the game's other sounds. The tunes
// are our own.
//
// What the water does to it:
//   - it is heard from the stage, muffled: the further away, the darker (a low-pass filter that
//     closes with distance), and past about 70 m it is gone;
//   - a long echo (the stone city all round) carries more of it the further you are;
//   - swimming from one district to the next, the two cross-fade with equal loudness;
//   - the performances are old and tired: now and then one skips (a stuck record repeats a
//     beat), or drags (slows and sinks in pitch, then recovers). The music box winds down a
//     little every time round. deepMusic.skip() makes every performance in earshot do that at
//     once: the creatures use it as a warning (see docs/dive.md, "Fair warning").
//
// Two halves:
//   1. Pure rules, tested in Node (tests/unit/deepmusic.test.js): the scores (SCORES), the
//      playhead that turns a score into timed notes with its skips and drags (Playhead), and what
//      the water does with distance (hearing, mixStages).
//   2. DeepMusic: the same rules played through Web Audio, on the game's sound engine
//      (src/audio/engine.js), or on an OfflineAudioContext in the browser test.
//
// CONTRACT:
//   new DeepMusic(game, { seed })        game may be null (the browser test drives it by hand)
//   deepMusic.addStage({ id, kind, pos }) a stage: kind is a key of SCORES, pos [x, y, z] (m)
//   deepMusic.addZone(zone)              adds zone.stages (the district builders fill it)
//   deepMusic.update(dt)                 every frame (main.js). Starts on the game's sound engine
//                                        once sound has started; plays while the player is in a
//                                        zone whose name begins with 'deep' (the hall music is
//                                        turned down meanwhile and back up after)
//   deepMusic.attach(engine)             build the graph on a SoundEngine (update() does it)
//   deepMusic.tick(t, listener)          levels at time t for a listener [x, y, z], and the notes
//                                        due before t + AHEAD (the test calls it on its own clock)
//   deepMusic.skip({ near })             every audible performance stutters, drags, and holds its
//                                        breath; near [x, y, z] limits it to stages within 45 m
//   deepMusic.levels()                   [{ id, kind, d, gain, cutoff, wet }] as last set
//   deepMusic.playheads                  Map id -> Playhead (tests read rate, loops, skips)
//   game.events.emit('deepMusic', { type: 'skip' | 'drag', id })   as they happen
import { rng } from '../util.js';
import { parseNote, midiToFreq } from './theme.js';

// ---------------------------------------------------------------------------- the water
export const WATER = {
  near: 5,            // m: closer than this, a stage is as loud as it gets
  hear: 72,           // m: beyond this, nothing
  bright: 2400,       // Hz: the low-pass at `near`
  dark: 260,          // Hz: ... and at `hear`
  wetNear: 0.22,      // share of the stage's sound sent into the long echo, near...
  wetFar: 0.9,        // ... and far (far away you mostly hear the city answering)
  echo: 4.8,          // s: the long echo's length
  level: 5.2,         // the deep music's own gain into the music bus (which is quiet: MIX.music)
  maxNotes: 56,       // notes sounding at once, all stages together (the quietest are dropped)
};
export const AHEAD = 0.35;   // s: notes are scheduled this far ahead

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// How a stage d metres away sounds through the water: level 0..1 (before the cross-fade), the
// low-pass frequency, and how much goes to the echo.
export function hearing(d, W = WATER) {
  const k = clamp01((d - W.near) / (W.hear - W.near));      // 0 near .. 1 at the edge of hearing
  const level = (1 - k) ** 1.6;
  const cutoff = W.bright * Math.pow(W.dark / W.bright, Math.sqrt(k));   // darkens fast at first
  const wet = W.wetNear + (W.wetFar - W.wetNear) * Math.sqrt(k);
  return { level, cutoff, wet };
}

// All stages at once, from where the listener is: each stage's share of the music. The nearer
// stage takes over as you swim, by equal power (at the midpoint both are at 0.71, so the sum of
// their loudness stays the same and nothing dips). Returns [{ id, kind, d, gain, cutoff, wet }].
export function mixStages(listener, stages, W = WATER) {
  const out = [];
  let sum = 0;
  for (const s of stages) {
    const d = dist(listener, s.pos), w = 1 / Math.max(d, W.near) ** 2;
    sum += w; out.push({ id: s.id, kind: s.kind, d, w });
  }
  for (const o of out) {
    const h = hearing(o.d, W), share = sum > 0 ? o.w / sum : 0;
    o.gain = Math.sqrt(share) * h.level; o.cutoff = h.cutoff; o.wet = h.wet * Math.sqrt(share) * Math.sqrt(h.level);
    delete o.w;
  }
  return out;
}

// ---------------------------------------------------------------------------- the scores
// A score: { bpm, beats (the loop's length), swing (0 straight, 1/3 = swung eighths), tracks:
// { instrument: [[beat, note, beats long, velocity], ...] } }. Notes as names ('D5') or MIDI.
// Hazards: skip (chance per bar that it sticks and repeats a beat), drag (chance per bar that it
// slows), windDown (the music box: it slows through each loop, and is wound up again).
const N = (s) => { if (typeof s === 'number') return s; const n = parseNote(s); return n ? (n.octave + 1) * 12 + n.pc : 60; };
// A melody written as 'note:beats' words ('r' rests): 'D5:2 F5 A5 G5:1.5' (no length = 1 beat).
function line(text, vel = 0.8, from = 0) {
  const out = []; let b = from;
  for (const w of text.trim().split(/\s+/)) {
    const [n, l] = w.split(':'), len = l ? Number(l) : 1;
    if (n !== 'r') out.push([b, n, len, vel]);
    b += len;
  }
  return out;
}
// Chords, one per bar: [['D3 F3 A3', beats], ...] -> every note of each chord, held.
function chords(list, vel = 0.5, from = 0) {
  const out = []; let b = from;
  for (const [names, len] of list) { for (const n of names.split(' ')) out.push([b, n, len, vel]); b += len; }
  return out;
}
// The same pattern of hits in every bar: beats within the bar.
function hits(bars, perBar, beatsPerBar, note = 'C3', vel = 0.7, len = 0.25) {
  const out = [];
  for (let i = 0; i < bars; i++) for (const p of perBar) out.push([i * beatsPerBar + (Array.isArray(p) ? p[0] : p), note, len, Array.isArray(p) ? p[1] : vel]);
  return out;
}
// An oom-pah: the bass note on the strong beats, the chord (off) on the weak ones.
function oompah(roots, chordsOf, { beatsPerBar = 4, bass = 'tuba', chord = 'piano', vel = 0.7 } = {}) {
  const b = [], c = [];
  roots.forEach((r, i) => {
    const [root, fifth] = r.split('/'), at = i * beatsPerBar;
    b.push([at, root, 0.9, vel]); b.push([at + 2, fifth || root, 0.9, vel * 0.85]);
    for (const off of beatsPerBar === 4 ? [1, 3] : [1, 2]) for (const n of chordsOf[i].split(' ')) c.push([at + off, n, 0.45, vel * 0.55]);
  });
  return { [bass]: b, [chord]: c };
}

export const SCORES = {
  // 1912, the opera palace. The soprano's last aria, in D minor. Its first phrase is the game's
  // own theme (src/audio/theme.js: D F A G E D C D), slowed into a song; it climbs to a high C
  // and sinks back to the D it began on, held. Strings sustain under it, the basses walk the roots.
  opera: {
    bpm: 58, beats: 32, beatsPerBar: 4, skip: 0.03, drag: 0.05,
    tracks: {
      soprano: line('D5:2 F5 A5   G5:1.5 E5:0.5 D5:2   C5 D5 F5 G5   A5:3 r   A5 Bb5 A5 F5   C6:2 A5 F5   G5:2 E5 C#5   D5:4', 0.82),
      strings: chords([['D4 F4 A4', 4], ['D4 F4 Bb4', 4], ['D4 G4 Bb4', 4], ['C#4 E4 A4', 4], ['D4 F4 A4', 4], ['C4 F4 A4', 4], ['D4 G4 Bb4', 2], ['C#4 E4 G4', 2], ['D4 F4 A4', 4]], 0.34),
      contrabass: line('D2:2 A2:2 Bb1:2 F2:2 G1:2 D2:2 A1:2 E2:2 D2:2 A2:2 F2:2 C2:2 G1:2 A1:2 D2:4', 0.55),
      harp: line('D4:0.5 A4:0.5 D5:0.5 F5:0.5', 0.32, 28),
    },
  },
  // the 1920s cabaret, A minor: an oom-pah piano and a sly muted trumpet, a brush on 2 and 4
  cabaret: {
    bpm: 126, beats: 32, beatsPerBar: 4, skip: 0.04, drag: 0.03,
    tracks: {
      trumpet: line('E5:0.5 D#5:0.5 E5 C5 A4   B4:0.5 C5:0.5 B4:0.5 G#4:0.5 A4:2   F5 E5:0.5 D5:0.5 A4 D5   E5:1.5 D5:0.5 B4 G#4   A4:0.5 C5:0.5 E5:0.5 A5:0.5 G#5 E5   F5 A5 F5:0.5 E5:0.5 C5   B4:0.5 D5:0.5 F5:0.5 E5:0.5 D5 B4   A4:2 r E4:0.5 A4:0.5', 0.78),
      ...oompah(['A2/E2', 'A2/E2', 'D2/A2', 'E2/B1', 'A2/E2', 'F2/C3', 'E2/B1', 'A2/E2'],
        ['A3 C4 E4', 'A3 C4 E4', 'A3 D4 F4', 'G#3 B3 D4', 'A3 C4 E4', 'A3 C4 F4', 'G#3 B3 E4', 'A3 C4 E4'], { bass: 'pianoBass', chord: 'piano' }),
      brush: hits(8, [1, 3], 4, 'C4', 0.4, 0.3),
    },
  },
  // the 1950s variety theatre, F major, swung: a walking bass, brass stabs, a vibraphone tune
  // with its blue notes, brushes and a ride cymbal
  variety: {
    bpm: 150, beats: 32, beatsPerBar: 4, swing: 1 / 3, skip: 0.03, drag: 0.03,
    tracks: {
      vibes: line('A4 C5:0.5 D5:0.5 F5 D5   F5:0.5 Eb5:0.5 D5 Bb4:2   A4:0.5 Bb4:0.5 C5 A4 F4   G4 Bb4 E5 C5   A5:1.5 G5:0.5 F5 D5   Bb4 D5 F5:0.5 Ab5:0.5 G5   F5:0.5 D5:0.5 C5 Bb4 G4   F4:2 r:2', 0.72),
      walkBass: line('F2 A2 C3 D3 Bb2 D3 F3 D3 F2 A2 C3 A2 G2 Bb2 C3 E3 F2 A2 C3 D3 Bb2 B2 C3 C#3 D3 C3 Bb2 G2 C3 E2 F2 C3', 0.62),
      brass: [].concat(...[['F4 A4 C5 D5'], ['F4 Ab4 Bb4 D5'], ['F4 A4 C5 D5'], ['E4 G4 Bb4 C5'], ['F4 A4 C5 D5'], ['F4 Bb4 D5'], ['F4 Bb4 D5'], ['F4 A4 C5 D5']]
        .map(([c], i) => [1.5, 3].flatMap((off) => c.split(' ').map((n) => [i * 4 + off, n, 0.5, 0.5])))),
      ride: hits(8, [0, 1, [1.5, 0.45], 2, 3, [3.5, 0.45]], 4, 'C6', 0.55, 0.2),
      brush: hits(8, [1, 3], 4, 'C4', 0.35, 0.25),
    },
  },
  // the 1970s rock stage, E minor: a distorted riff on power chords, the bass under it, drums
  rock: {
    bpm: 108, beats: 16, beatsPerBar: 4, skip: 0.05, drag: 0.03,
    tracks: {
      guitar: line('E2:0.5 E2:0.5 G2:0.5 E2:0.5 A2:0.75 G2:0.25 E2   E2:0.5 E2:0.5 G2:0.5 E2:0.5 Bb2:0.5 A2:0.5 G2:0.5 A2:0.5   E2:0.5 E2:0.5 G2:0.5 E2:0.5 A2:0.75 G2:0.25 E2   D3 C3:0.5 B2:0.5 A2:0.5 G2:0.5 F#2:0.5 E2:0.5', 0.8),
      bass: line('E1:0.5 E1:0.5 G1:0.5 E1:0.5 A1:0.75 G1:0.25 E1   E1:0.5 E1:0.5 G1:0.5 E1:0.5 Bb1:0.5 A1:0.5 G1:0.5 A1:0.5   E1:0.5 E1:0.5 G1:0.5 E1:0.5 A1:0.75 G1:0.25 E1   D2 C2:0.5 B1:0.5 A1:0.5 G1:0.5 F#1:0.5 E1:0.5', 0.7),
      kick: hits(4, [0, [1.5, 0.6], 2, [3.5, 0.5]], 4, 'C2', 0.9),
      snare: hits(4, [1, 3], 4, 'D3', 0.8),
      hat: hits(4, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], 4, 'F#5', 0.35, 0.1),
    },
  },
  // the circus big top, C major: an oom-pah tuba, a calliope whose pipes have drifted out of tune
  circus: {
    bpm: 116, beats: 32, beatsPerBar: 4, skip: 0.03, drag: 0.06,
    tracks: {
      calliope: line('G4:0.5 C5:0.5 E5:0.5 G5:0.5 F#5:0.5 G5:0.5 E5   D5:0.5 F5:0.5 A5:0.5 G5:0.5 F5 D5   B4:0.5 D5:0.5 G5:0.5 F5:0.5 E5:0.5 D#5:0.5 E5   C5 G4 C5:2   E5:0.25 F5:0.25 E5:0.5 D#5:0.5 E5:0.5 G5 E5   A5:0.5 G5:0.5 F5:0.5 E5:0.5 D5 A4   G4:0.5 A4:0.5 B4:0.5 C5:0.5 D5:0.5 E5:0.5 F5:0.5 D5:0.5   C5 E5:0.5 D5:0.5 C5:2', 0.75),
      ...oompah(['C2/G1', 'D2/A1', 'G1/D2', 'C2/G1', 'C2/G1', 'F1/C2', 'G1/D2', 'C2/G1'],
        ['C4 E4 G4', 'D4 F4 A4', 'D4 G4 B4', 'C4 E4 G4', 'C4 E4 G4', 'C4 F4 A4', 'D4 F4 B4', 'C4 E4 G4'], { bass: 'tuba', chord: 'organ' }),
      bassDrum: hits(8, [0, 2], 4, 'C2', 0.7),
      cymbal: hits(8, [1, 3], 4, 'C6', 0.4, 0.3),
    },
  },
  // the marionettes' music box, E minor, a waltz high up: it slows as the spring runs down
  marionette: {
    bpm: 84, beats: 24, beatsPerBar: 3, skip: 0.02, drag: 0.02, windDown: 0.16,
    tracks: {
      box: line('B5 E6 G6   F#6:2 E6   D#6 E6 B5   G5:3   A5 C6 E6   D6:1.5 C6:0.5 B5   A5 F#5 D#6   E6:3', 0.7),
      boxLow: hits(8, [0], 3, 'E5', 0.45, 1).map((n, i) => [n[0], ['E5', 'B4', 'B4', 'E5', 'A4', 'G4', 'B4', 'E5'][i], 1, 0.45])
        .concat(hits(8, [1, 2], 3, 'G5', 0.3, 0.5).map((n, i) => [n[0], ['G5', 'B5', 'A5', 'B5', 'B5', 'D#6', 'G5', 'B5', 'C6', 'E6', 'B5', 'D6', 'A5', 'D#6', 'G5', 'B5'][i], 0.5, 0.3])),
    },
  },
};

// The notes of a score, sorted, with MIDI numbers: [{ b, midi, len, vel, inst }].
const _flat = new Map();
export function scoreNotes(sc) {
  if (_flat.has(sc)) return _flat.get(sc);
  const out = [];
  for (const [inst, list] of Object.entries(sc.tracks)) for (const [b, n, len, vel] of list) out.push({ b, midi: N(n), len, vel, inst });
  out.sort((a, c) => a.b - c.b);
  _flat.set(sc, out);
  return out;
}
export const loopSeconds = (sc) => (sc.beats * 60) / sc.bpm;

// ---------------------------------------------------------------------------- the playhead
// Turns a score into notes at times, a half beat (a "tick") at a time, with the record's faults:
//   stall  the same tick again (the needle stuck in a groove), 1-3 times
//   drag   the speed (and pitch, like a slowing record) eases down to `low`, then back to 1
//   hush   ticks that make no sound (the performance holds its breath)
// run(until) returns the notes starting before `until`: [{ t, midi, freq, dur, vel, inst, rate }].
const TICK = 0.5;   // beats
export class Playhead {
  constructor(score, { seed = 1, t0 = 0, beat = 0 } = {}) {
    this.sc = score; this.R = rng(seed);
    this.notes = scoreNotes(score);
    this.spb = 60 / score.bpm;
    this.t = t0; this.beat = beat % score.beats;
    this.rate = 1; this.want = 1; this.dragTicks = 0;
    this.stall = 0; this.hush = 0;
    this.loops = 0; this.skips = 0; this.drags = 0;
    this.events = [];          // faults as they happen: { type: 'skip' | 'drag', t }
  }

  // The speed now: a drag eases toward its low, then back; the music box runs down through each loop.
  _speed() {
    const sc = this.sc;
    if (this.dragTicks > 0) { this.dragTicks--; if (this.dragTicks === 0) this.want = 1; }
    this.rate += (this.want - this.rate) * 0.35;
    if (Math.abs(this.rate - this.want) < 1e-3) this.rate = this.want;
    const wind = sc.windDown ? 1 - sc.windDown * (this.beat / sc.beats) ** 2 : 1;
    return this.rate * wind;
  }

  // Faults that start at the top of a bar, by chance.
  _hazards() {
    const sc = this.sc, bpb = sc.beatsPerBar || 4;
    if (this.beat % bpb !== 0 || this.stall || this.dragTicks) return;
    if (this.R() < (sc.skip || 0)) this.skipNow(1 + Math.floor(this.R() * 3), false);
    else if (this.R() < (sc.drag || 0)) this.dragNow(0.78 + this.R() * 0.1, 6 + Math.floor(this.R() * 6), false);
  }

  // The needle sticks: the current tick plays `times` more, then the music goes on.
  skipNow(times = 3, hush = 2) {
    this.stall = Math.max(this.stall, times); this.skips++;
    if (hush) this.hushAfter = hush;
    this.events.push({ type: 'skip', t: this.t });
  }
  // The music slows to `low` of its speed for `ticks` half beats, then recovers.
  dragNow(low = 0.6, ticks = 8) {
    this.want = low; this.dragTicks = ticks; this.drags++;
    this.events.push({ type: 'drag', t: this.t });
  }

  run(until, out = []) {
    const sc = this.sc, L = sc.beats, swing = sc.swing || 0;
    let guard = 0;
    while (this.t < until && guard++ < 10000) {
      if (!this.hush) this._hazards();
      const rate = this._speed(), dt = (TICK * this.spb) / rate;
      // holding its breath: a silent tick, and the music waits where it stuck
      if (this.hush > 0) { this.hush--; this.t += dt; continue; }
      const from = this.beat, to = from + TICK;
      for (const n of this.notes) {
        if (n.b < from - 1e-9 || n.b >= to - 1e-9) continue;
        // swung eighths: the second half of each beat comes late
        let off = n.b - from;
        if (swing && Math.abs((n.b % 1) - 0.5) < 1e-6) off += swing * 0.5;
        out.push({ t: this.t + (off * this.spb) / rate, midi: n.midi, freq: midiToFreq(n.midi) * rate, dur: (n.len * this.spb) / rate, vel: n.vel, inst: n.inst, rate });
      }
      this.t += dt;
      if (this.stall > 0) { this.stall--; continue; }
      // the stuck tick has sounded for the last time: now the breath it holds
      if (this.hushAfter) { this.hush = this.hushAfter; this.hushAfter = 0; }
      this.beat = to;
      if (this.beat >= L - 1e-9) { this.beat -= L; this.loops++; }
    }
    return out;
  }
}

// ---------------------------------------------------------------------------- the instruments
// Each makes one note: sources and filters connected into `dest`, starting at t. Returns the
// time its last sound ends (the note's nodes are let go after that).
function adsr(g, t, a, peak, d, sus, end, r) {
  const p = g.gain;
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + a);
  p.setTargetAtTime(peak * sus, t + a, d);
  p.setTargetAtTime(0, Math.max(t + a + 0.001, end), r);
  return end + r * 6;
}
const INSTRUMENTS = {
  // a sung vowel: a buzzing source shaped by three formants, with vibrato that grows as the note is held
  soprano(n, f, t, dur, vel, dest) {
    const o = n.osc('sawtooth', f, t), lfo = n.osc('sine', 5.4, t), lg = n.gain(0);
    lfo.connect(lg); lg.connect(o.detune);
    lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(32, t + Math.min(0.6, dur * 0.5));
    const g = n.gain(0), sum = n.gain(1);
    for (const [fr, q, a] of [[820, 6, 1], [1250, 8, 0.55], [2950, 10, 0.32]]) { const bp = n.filter('bandpass', fr, q), ga = n.gain(a); o.connect(bp); bp.connect(ga); ga.connect(sum); }
    sum.connect(g); g.connect(dest);
    return adsr(g, t, 0.09, 0.9 * vel, 0.4, 0.8, t + dur, 0.18);
  },
  strings(n, f, t, dur, vel, dest) {
    const lp = n.filter('lowpass', 1400, 0.6), g = n.gain(0);
    for (const det of [-7, 6]) { const o = n.osc('sawtooth', f, t); o.detune.value = det; o.connect(lp); }
    lp.connect(g); g.connect(dest);
    return adsr(g, t, 0.45, 0.32 * vel, 1, 0.9, t + dur, 0.5);
  },
  contrabass(n, f, t, dur, vel, dest) {
    const o = n.osc('sawtooth', f, t), lp = n.filter('lowpass', 420, 0.8), g = n.gain(0);
    o.connect(lp); lp.connect(g); g.connect(dest);
    return adsr(g, t, 0.12, 0.6 * vel, 0.8, 0.7, t + dur, 0.3);
  },
  harp(n, f, t, dur, vel, dest) { return pluck(n, f, t, vel * 0.8, 1.4, dest, 'triangle', 2600); },
  piano(n, f, t, dur, vel, dest) {
    // two strings a little apart (an old upright), struck: bright at first, then mellow
    const lp = n.filter('lowpass', 3200, 0.5), g = n.gain(0);
    lp.frequency.setValueAtTime(3200, t); lp.frequency.setTargetAtTime(900, t, 0.25);
    for (const det of [-9, 8]) { const o = n.osc('triangle', f, t); o.detune.value = det; o.connect(lp); }
    lp.connect(g); g.connect(dest);
    return adsr(g, t, 0.004, 0.55 * vel, 0.35, 0.25, t + Math.min(dur, 0.6), 0.25);
  },
  pianoBass(n, f, t, dur, vel, dest) { return INSTRUMENTS.piano(n, f, t, dur, vel * 1.25, dest); },
  // a trumpet with a mute in its bell: a nasal, narrow buzz
  trumpet(n, f, t, dur, vel, dest) {
    const o = n.osc('sawtooth', f, t), bp = n.filter('bandpass', 1300, 1.6), lp = n.filter('lowpass', 2600, 0.7), g = n.gain(0);
    const lfo = n.osc('sine', 5.8, t), lg = n.gain(12); lfo.connect(lg); lg.connect(o.detune);
    o.connect(bp); bp.connect(lp); lp.connect(g); g.connect(dest);
    return adsr(g, t, 0.025, 1.1 * vel, 0.2, 0.7, t + dur * 0.92, 0.07);
  },
  brush(n, f, t, dur, vel, dest) { return hit(n, 'pink', t, 'bandpass', 3800, 0.9, vel * 0.32, 0.09, dest); },
  vibes(n, f, t, dur, vel, dest) {
    // a struck metal bar, its tremolo fan turning
    const o = n.osc('sine', f, t), o4 = n.osc('sine', f * 4, t), g = n.gain(0), g4 = n.gain(0), trem = n.osc('sine', 5.5, t), tg = n.gain(0.25), body = n.gain(1);
    o.connect(g); o4.connect(g4); g.connect(body); g4.connect(body); trem.connect(tg); tg.connect(body.gain); body.connect(dest);
    adsr(g4, t, 0.002, 0.12 * vel, 0.08, 0, t + 0.05, 0.05);
    return adsr(g, t, 0.003, 0.7 * vel, 0.9, 0.4, t + dur + 0.4, 0.5);
  },
  walkBass(n, f, t, dur, vel, dest) { return pluck(n, f, t, vel * 1.1, 0.45, dest, 'triangle', 700); },
  brass(n, f, t, dur, vel, dest) {
    const o = n.osc('sawtooth', f, t), lp = n.filter('lowpass', 600, 1.2), g = n.gain(0);
    lp.frequency.setValueAtTime(600, t); lp.frequency.linearRampToValueAtTime(2600, t + 0.05); lp.frequency.setTargetAtTime(900, t + 0.06, 0.12);
    o.connect(lp); lp.connect(g); g.connect(dest);
    return adsr(g, t, 0.02, 0.5 * vel, 0.15, 0.5, t + dur, 0.08);
  },
  ride(n, f, t, dur, vel, dest) { return hit(n, 'white', t, 'highpass', 6000, 0.6, vel * 0.18, 0.18, dest); },
  // distorted electric guitar: a power chord (root, fifth, octave) through an overdriven amp
  guitar(n, f, t, dur, vel, dest, dm) {
    const pre = n.gain(2.2), sh = n.node(n.ctx.createWaveShaper()), lp = n.filter('lowpass', 2300, 0.9), g = n.gain(0);
    sh.curve = dm.drive; sh.oversample = 'none';
    for (const k of [1, 1.4983, 2]) { const o = n.osc('sawtooth', f * k, t); o.detune.value = (k - 1.5) * 6; o.connect(pre); }
    pre.connect(sh); sh.connect(lp); lp.connect(g); g.connect(dest);
    return adsr(g, t, 0.006, 0.34 * vel, 0.3, 0.6, t + dur * 0.95, 0.05);
  },
  bass(n, f, t, dur, vel, dest) {
    const o = n.osc('sawtooth', f, t), lp = n.filter('lowpass', 480, 1.1), g = n.gain(0);
    o.connect(lp); lp.connect(g); g.connect(dest);
    return adsr(g, t, 0.006, 0.75 * vel, 0.25, 0.6, t + dur * 0.95, 0.05);
  },
  kick(n, f, t, dur, vel, dest) {
    const o = n.osc('sine', 140, t), g = n.gain(0);
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    o.connect(g); g.connect(dest);
    hit(n, 'white', t, 'lowpass', 2500, 0.7, vel * 0.12, 0.01, dest);
    return adsr(g, t, 0.002, 1.1 * vel, 0.12, 0, t + 0.15, 0.06);
  },
  snare(n, f, t, dur, vel, dest) {
    const o = n.osc('triangle', 190, t), g = n.gain(0); o.connect(g); g.connect(dest);
    adsr(g, t, 0.001, 0.35 * vel, 0.05, 0, t + 0.05, 0.03);
    return hit(n, 'white', t, 'bandpass', 2600, 0.8, vel * 0.55, 0.07, dest);
  },
  hat(n, f, t, dur, vel, dest) { return hit(n, 'white', t, 'highpass', 7500, 0.7, vel * 0.16, 0.03, dest); },
  // the calliope: steam whistles, each a hair off its note (old pipes), with a breathy edge
  calliope(n, f, t, dur, vel, dest, dm) {
    const off = dm.pipeOff(f), o = n.osc('square', f, t), o2 = n.osc('sine', f * 2, t), lp = n.filter('lowpass', 2800, 0.7), g = n.gain(0);
    o.detune.value = off; o2.detune.value = off + 4;
    const v = n.gain(0.3); o.connect(v); v.connect(lp); o2.connect(lp); lp.connect(g); g.connect(dest);
    hit(n, 'pink', t, 'bandpass', f * 2, 3, vel * 0.06, 0.08, dest);
    return adsr(g, t, 0.03, 0.62 * vel, 0.3, 0.85, t + dur * 0.9, 0.06);
  },
  tuba(n, f, t, dur, vel, dest) {
    const o = n.osc('sawtooth', f, t), lp = n.filter('lowpass', 380, 1.4), g = n.gain(0);
    lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(520, t + 0.05);
    o.connect(lp); lp.connect(g); g.connect(dest);
    return adsr(g, t, 0.03, 1.0 * vel, 0.2, 0.55, t + dur * 0.8, 0.08);
  },
  organ(n, f, t, dur, vel, dest, dm) {
    const off = dm.pipeOff(f), o = n.osc('square', f, t), lp = n.filter('lowpass', 1500, 0.6), g = n.gain(0);
    o.detune.value = off; o.connect(lp); lp.connect(g); g.connect(dest);
    return adsr(g, t, 0.01, 0.16 * vel, 0.1, 0.7, t + dur, 0.05);
  },
  bassDrum(n, f, t, dur, vel, dest) {
    const o = n.osc('sine', 90, t), g = n.gain(0);
    o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.2);
    o.connect(g); g.connect(dest);
    return adsr(g, t, 0.003, 1.0 * vel, 0.2, 0, t + 0.25, 0.1);
  },
  cymbal(n, f, t, dur, vel, dest) { return hit(n, 'white', t, 'highpass', 5200, 0.5, vel * 0.22, 0.25, dest); },
  // the music box: a tuned steel tooth plucked by a pin, ringing with its odd, glassy overtones
  box(n, f, t, dur, vel, dest) {
    let end = 0;
    for (const [k, a, tau] of [[1, 1, 0.55], [3.02, 0.22, 0.16], [5.4, 0.1, 0.07]]) {
      const o = n.osc('sine', f * k, t), g = n.gain(0); o.connect(g); g.connect(dest);
      end = Math.max(end, adsr(g, t, 0.0015, 0.42 * vel * a, tau, 0, t + 0.01, tau));
    }
    return end;
  },
  boxLow(n, f, t, dur, vel, dest) { return INSTRUMENTS.box(n, f, t, dur, vel, dest); },
};
function pluck(n, f, t, vel, tau, dest, type = 'triangle', bright = 2000) {
  const o = n.osc(type, f, t), lp = n.filter('lowpass', bright, 0.7), g = n.gain(0);
  lp.frequency.setValueAtTime(bright, t); lp.frequency.setTargetAtTime(bright * 0.3, t, tau * 0.5);
  o.connect(lp); lp.connect(g); g.connect(dest);
  return adsr(g, t, 0.003, 0.6 * vel, tau, 0, t + 0.01, tau);
}
function hit(n, kind, t, type, f, q, peak, tau, dest) {
  const s = n.noise(kind, t), fl = n.filter(type, f, q), g = n.gain(0);
  s.connect(fl); fl.connect(g); g.connect(dest);
  return adsr(g, t, 0.001, peak, tau, 0, t + 0.002, tau);
}
export const INSTRUMENT_NAMES = Object.keys(INSTRUMENTS);

// One sounding note's nodes. Sources stop at `end`; when the last has ended, everything is
// disconnected (nothing piles up over an hour in the Deep).
class NoteVoice {
  constructor(dm) { this.dm = dm; this.ctx = dm.ctx; this.nodes = []; this.srcs = []; }
  node(x) { this.nodes.push(x); return x; }
  gain(v = 1) { const g = this.node(this.ctx.createGain()); g.gain.value = v; return g; }
  filter(type, f, q = 0.7) { const b = this.node(this.ctx.createBiquadFilter()); b.type = type; b.frequency.value = Math.max(20, Math.min(f, this.ctx.sampleRate * 0.45)); b.Q.value = q; return b; }
  osc(type, f, t) { const o = this.node(this.ctx.createOscillator()); o.type = type; o.frequency.value = Math.max(1, Math.min(f, this.ctx.sampleRate * 0.45)); this.srcs.push([o, t]); return o; }
  noise(kind, t) {
    const s = this.node(this.ctx.createBufferSource()), buf = this.dm.noise[kind] || this.dm.noise.white;
    s.buffer = buf; s.loop = true; this.srcs.push([s, t, this.dm.R() * buf.duration * 0.9]); return s;
  }
  play(end) {
    let left = this.srcs.length;
    const done = () => { if (--left > 0) return; for (const x of this.nodes) { try { x.disconnect(); } catch (e) { /* already apart */ } } this.nodes.length = 0; this.dm.sounding--; };
    for (const [s, t, off] of this.srcs) { s.onended = done; if (off !== undefined) s.start(t, off); else s.start(t); s.stop(end); }
    this.dm.sounding++;
  }
}

// ---------------------------------------------------------------------------- DeepMusic
export class DeepMusic {
  constructor(game = null, opts = {}) {
    this.game = game; this.stages = []; this.seed = opts.seed ?? 11; this.R = rng(this.seed);
    this.W = Object.assign({}, WATER, opts.water || {});
    this.playheads = new Map(); this.mix = []; this.eng = null; this.active = false; this.sounding = 0;
    this._pipe = new Map();
    this._prevLayer = null;
  }

  addStage(s) {
    if (!s || !s.id || !SCORES[s.kind] || this.stages.some((x) => x.id === s.id)) return null;
    const st = { id: s.id, kind: s.kind, pos: [s.pos[0], s.pos[1], s.pos[2]], node: null };
    this.stages.push(st);
    if (this.ctx) this._stageNodes(st);
    return st;
  }
  addZone(zone) { for (const s of (zone && zone.stages) || []) this.addStage(s); }

  // The graph: per stage, its low-pass, a dry level (panned toward the stage) and a send into the
  // long echo; all into the music bus.
  attach(eng, dest = null) {
    if (this.eng === eng) return;
    this.eng = eng; this.ctx = eng.ctx; this.noise = eng.noise;
    const c = this.ctx;
    this.out = c.createGain(); this.out.gain.value = this.W.level;
    this.out.connect(dest || eng.bus.music);
    this.echoIn = c.createBiquadFilter(); this.echoIn.type = 'lowpass'; this.echoIn.frequency.value = 1600; this.echoIn.Q.value = 0.5;
    this.echo = c.createConvolver(); this.echo.normalize = false; this.echo.buffer = echoBuffer(c, this.W.echo, this.seed);
    this.echoIn.connect(this.echo); this.echo.connect(this.out);
    // the guitar amp's overdrive
    const n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(x * 3.2) * 0.8; }
    this.drive = curve;
    for (const s of this.stages) this._stageNodes(s);
  }

  _stageNodes(s) {
    const c = this.ctx;
    const input = c.createGain(), lp = c.createBiquadFilter(), dry = c.createGain(), wet = c.createGain();
    lp.type = 'lowpass'; lp.Q.value = 0.6; lp.frequency.value = this.W.dark;
    dry.gain.value = 0; wet.gain.value = 0;
    input.connect(lp); lp.connect(dry); lp.connect(wet); wet.connect(this.echoIn);
    let pan = null;
    if (c.createPanner) {
      pan = c.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'linear'; pan.rolloffFactor = 0; pan.refDistance = 1; pan.maxDistance = 10000;
      if (pan.positionX) { pan.positionX.value = s.pos[0]; pan.positionY.value = s.pos[1]; pan.positionZ.value = s.pos[2]; } else pan.setPosition(s.pos[0], s.pos[1], s.pos[2]);
      dry.connect(pan); pan.connect(this.out);
    } else dry.connect(this.out);
    s.node = { input, lp, dry, wet, pan };
  }

  // A calliope's or organ's pipe: each pitch is out of tune by its own few cents, always the same.
  pipeOff(f) { const k = Math.round(f); if (!this._pipe.has(k)) this._pipe.set(k, (this.R() - 0.5) * 38); return this._pipe.get(k); }

  _head(s, t) {
    let p = this.playheads.get(s.id);
    if (!p) {
      const sc = SCORES[s.kind];
      // each stage is somewhere in its loop already (they have played for a century)
      p = new Playhead(sc, { seed: this.seed * 7919 + this.playheads.size * 104729 + 1, t0: t, beat: Math.floor(this.R() * sc.beats) });
      this.playheads.set(s.id, p);
    }
    return p;
  }

  // Levels at time t for a listener at `pos`, and every note due before t + AHEAD.
  tick(t, pos, ahead = AHEAD) {
    if (!this.ctx) return;
    this.mix = mixStages(pos, this.stages, this.W);
    const until = t + ahead, due = [];
    this.mix.forEach((m, i) => {
      const s = this.stages[i], nd = s.node, p = this._head(s, t);
      const k = 0.12;   // s: smooth, so swimming never zips
      nd.dry.gain.setTargetAtTime(m.gain, t, k); nd.wet.gain.setTargetAtTime(m.wet, t, k);
      nd.lp.frequency.setTargetAtTime(m.cutoff, t, k);
      const ev = p.run(until);
      for (const e of p.events) this._told(e.type, s.id);
      p.events.length = 0;
      // a stage nobody can hear plays on in silence (its playhead moves, no sound is made)
      if (m.gain + m.wet > 0.004) for (const e of ev) { e.stage = s; e.loud = e.vel * (m.gain + m.wet * 0.5); due.push(e); }
    });
    due.sort((a, b) => b.loud - a.loud);
    for (const e of due) {
      if (this.sounding >= this.W.maxNotes) break;
      if (e.t < this.ctx.currentTime) continue;
      const fn = INSTRUMENTS[e.inst]; if (!fn) continue;
      const v = new NoteVoice(this), end = fn(v, e.freq, e.t, e.dur, e.vel, e.stage.node.input, this);
      v.play(end);
    }
  }

  _told(type, id) { const g = this.game; if (g && g.events) g.events.emit('deepMusic', { type, id }); }

  // The warning: every performance in earshot sticks, drags and holds its breath at once.
  skip({ near = null, times = 3 } = {}) {
    let n = 0;
    for (const s of this.stages) {
      if (near && dist(near, s.pos) > 45) continue;
      const p = this.playheads.get(s.id); if (!p) continue;
      p.skipNow(times, 3); p.dragNow(0.62, 10); n++;
    }
    return n;
  }

  levels() { return this.mix.map((m) => ({ id: m.id, kind: m.kind, d: +m.d.toFixed(2), gain: +m.gain.toFixed(4), cutoff: Math.round(m.cutoff), wet: +m.wet.toFixed(4) })); }

  // Every frame, from main.js.
  update() {
    const g = this.game, a = g && g.audio;
    if (!a || !a.engine || !this.stages.length) return;
    if (!this.eng) this.attach(a.engine);
    const z = g.world && g.world.current, inDeep = !!(z && /^deep/.test(z.name));
    if (inDeep !== this.active) {
      this.active = inDeep;
      // the hall's own music makes way for what plays in the water, and comes back after
      if (inDeep) { this._prevLayer = a.layer; a.setMusicLayer(0); this.out.gain.setTargetAtTime(this.W.level, this.ctx.currentTime, 1); }
      else { if (this._prevLayer !== null) a.setMusicLayer(this._prevLayer); this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 1); }
    }
    if (!inDeep) return;
    const c = g.camera.position;
    this.tick(this.ctx.currentTime, [c.x, c.y, c.z]);
  }
}

// The long echo of the drowned city: a few early echoes off near walls, then a dark tail that
// loses its highs as it goes (water and silt swallow them first).
export function echoBuffer(ctx, seconds = 4.8, seed = 3) {
  const sr = ctx.sampleRate, n = Math.round(sr * seconds), b = ctx.createBuffer(2, n, sr), R = rng(seed);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, k = 0.18 + 0.8 * Math.min(1, t / seconds);     // the filter closes over time
      lp += (R() * 2 - 1 - lp) * (1 - k) * 0.5;
      d[i] = lp * Math.exp(-t / (seconds / 6.2)) * Math.min(1, t / 0.03);
    }
    for (const [at, g] of [[0.09, 0.4], [0.21, 0.3], [0.34 + ch * 0.03, 0.26], [0.57 - ch * 0.04, 0.18]]) {
      const i0 = Math.round(at * sr);
      for (let j = 0; j < 240 && i0 + j < n; j++) d[i0 + j] += (R() * 2 - 1) * g * Math.exp(-j / 60);
    }
    let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i];
    const k = 0.55 / Math.sqrt(e || 1);      // about as loud as the dry sound, all told
    for (let i = 0; i < n; i++) d[i] *= k;
  }
  return b;
}
