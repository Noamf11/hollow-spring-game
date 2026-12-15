// The game's theme: eight notes that come back all through the game. You hear them as the glassy
// bells in the hall's music, and the brass tokens ring them: the first token you find in a room
// rings the first note, the second token the second note, and so on, so finding all eight plays
// the whole tune.
//
// To change the theme, change THEME. Write note names A to G, with # (sharp) or b (flat), and if
// you like an octave number ('D5' is the D above middle C, which is C4). A note without an octave
// number goes to the octave nearest the note before it, so 'D F A G' climbs and falls the way you
// would sing it instead of jumping around. Any length works; eight notes is the plan.
//
// Pure functions, no Web Audio: the unit tests check them in Node.

export const THEME = 'D F A G E D C D';
export const THEME_START = 'D5';   // where the first note sits if it has no octave number

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// MIDI note number to frequency in Hz (A4 = MIDI 69 = 440 Hz; each semitone is 2^(1/12) higher).
export const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

// 'D5' -> { step: 'D', pc: 2, octave: 5 }; 'F#' -> { pc: 6, octave: null }. Returns null for junk.
export function parseNote(s) {
  const m = /^([A-Ga-g])([#b]?)(-?\d)?$/.exec(String(s).trim());
  if (!m) return null;
  const pc = (STEP[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  return { name: m[1].toUpperCase() + m[2], pc, octave: m[3] === undefined ? null : Number(m[3]) };
}

// The theme as a list of notes: [{ name: 'D5', midi: 74, freq: 587.33 }, ...].
// Notes that cannot be read are skipped (a typo must not silence the whole game).
export function themeNotes(theme = THEME, start = THEME_START) {
  const s = parseNote(start), startOctave = s && s.octave !== null ? s.octave : 5;
  const out = [];
  let prev = 0;
  for (const word of String(theme).split(/[\s,]+/).filter(Boolean)) {
    const n = parseNote(word); if (!n) continue;
    let midi;
    if (n.octave !== null) midi = (n.octave + 1) * 12 + n.pc;
    else if (out.length === 0) midi = (startOctave + 1) * 12 + n.pc;
    else midi = Math.round((prev - n.pc) / 12) * 12 + n.pc;   // the octave closest to the note before
    out.push({ name: n.name + (Math.floor(midi / 12) - 1), midi, freq: midiToFreq(midi) });
    prev = midi;
  }
  return out;
}

// ---- the bell layer of the music ---------------------------------------------------------------
// The bells play short pieces of the theme with long silences between them, the way a melody
// half-remembered comes back now and then. Mostly two to five notes from somewhere in the tune;
// now and then the whole tune; never fast. All times in seconds.
export const BELLS = {
  firstAfter: [20, 34],     // the first phrase waits this long after the music starts
  silence: [26, 58],        // silence between phrases
  noteGap: [1.05, 1.7],     // time between notes inside a phrase
  wholeTune: 0.16,          // chance that a phrase is the whole theme
};

// One phrase: [{ at (s from the phrase start), index (into the theme), vel 0..1, octave (+1 = up) }].
// `R` is a random function returning 0..1 (pass a seeded one to get the same phrase every time).
export function bellPhrase(R, length = 8) {
  if (length <= 0) return [];
  const whole = R() < BELLS.wholeTune;
  const count = whole ? length : Math.min(length, 2 + Math.floor(R() * 4));
  // a fragment starts at the beginning of the tune more often than anywhere else, so it is
  // recognised; otherwise anywhere it still fits
  const from = whole ? 0 : R() < 0.4 ? 0 : Math.floor(R() * (length - count + 1));
  const up = R() < 0.25 ? 1 : 0;       // now and then an octave higher, far away and small
  const out = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    // the last note of a phrase is held a little longer before it, like a breath
    if (i > 0) at += BELLS.noteGap[0] + R() * (BELLS.noteGap[1] - BELLS.noteGap[0]) + (i === count - 1 ? 0.25 : 0);
    const vel = (0.62 + R() * 0.3) * (i === 0 ? 1 : 0.92) * (i === count - 1 ? 0.88 : 1);
    out.push({ at, index: from + i, vel, octave: up });
  }
  return out;
}

export const bellSilence = (R) => BELLS.silence[0] + R() * (BELLS.silence[1] - BELLS.silence[0]);
export const bellFirst = (R) => BELLS.firstAfter[0] + R() * (BELLS.firstAfter[1] - BELLS.firstAfter[0]);
