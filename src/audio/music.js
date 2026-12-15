// The music, in layers:
//   0  silence
//   1  the hall music (assets/audio/music_hall.mp3), looped forever: each time it nears its end, a
//      new copy starts and the two cross-fade over a few seconds, so there is never a gap or a jump
//   2  + glassy bells now and then, playing pieces of the game's theme (src/audio/theme.js) with
//      long silences in between (the default)
//   3  + a low warm drone on D and A, for later chapters when more of the spa has come back to life
//
// Like the ambience, it schedules a little ahead: schedule(until) starts what is due before `until`.
import { themeNotes, bellPhrase, bellSilence, bellFirst } from './theme.js';

const CURVE = 64;
// Equal-power cross-fade: one copy fades out along a cosine while the other fades in along a
// sine, so the total loudness stays the same all the way through (a straight line would dip).
const fadeIn = new Float32Array(CURVE), fadeOut = new Float32Array(CURVE);
for (let i = 0; i < CURVE; i++) { const x = i / (CURVE - 1); fadeIn[i] = Math.sin(x * Math.PI / 2); fadeOut[i] = Math.cos(x * Math.PI / 2); }

export class Music {
  constructor(eng, opts = {}) {
    this.eng = eng; this.ctx = eng.ctx; this.R = eng.R;
    this.xfade = opts.xfade ?? 3;           // the file's start and end are both quiet: 3 s blends them
    this.layer = 2;
    this.bed = null; this.copies = new Set();
    this.started = false; this.bellNext = Infinity;
    this.notes = themeNotes();
    this.bedGain = this.ctx.createGain(); this.bedGain.connect(eng.bus.music);
  }

  // The decoded music (an AudioBuffer). Can arrive after start(): it then fades in.
  setBed(buffer) {
    this.bed = buffer;
    if (this.started && this.layer >= 1 && !this.bedEnd) this._copy(Math.max(this.eng.now + 0.05, this.t0), 0, 4);
  }

  // opts: { offset (s into the file), fadeIn (s), bellsAt (s after t for the first phrase) }
  start(t, opts = {}) {
    if (this.started) return;
    this.started = true; this.t0 = t;
    if (this.bed && this.layer >= 1) this._copy(t, opts.offset || 0, opts.fadeIn ?? 4);
    this.bellNext = t + (opts.bellsAt ?? bellFirst(this.R));
    if (this.layer >= 3) this._drone(t, true);
  }

  // One copy of the music from `offset` s into the file, starting at time t. It fades out over the
  // last `xfade` seconds; the next copy is started by schedule() to fade in over the same time.
  _copy(t, offset, fade) {
    const b = this.bed, ctx = this.ctx;
    const off = Math.max(0, Math.min(offset, b.duration - fade - this.xfade - 1));
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; src.connect(g); g.connect(this.bedGain);
    const end = t + (b.duration - off);
    if (fade > 0) g.gain.setValueCurveAtTime(fadeIn, t, fade); else g.gain.value = 1;
    g.gain.setValueCurveAtTime(fadeOut, end - this.xfade, this.xfade);
    src.start(t, off); src.stop(end);
    const copy = { src, g, end };
    this.copies.add(copy);
    src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (e) { /* already apart */ } this.copies.delete(copy); };
    this.bedEnd = end;
  }

  schedule(until) {
    if (!this.started) return;
    if (this.bed && this.bedEnd && this.layer >= 1 && this.bedEnd - this.xfade < until + 1) this._copy(this.bedEnd - this.xfade, 0, this.xfade);
    if (this.layer >= 2) {
      while (this.bellNext < until) {
        const phrase = bellPhrase(this.R, this.notes.length);
        for (const n of phrase) this._bell(this.bellNext + n.at, this.notes[n.index].freq * (n.octave ? 2 : 1), n.vel);
        this.bellNext += phrase[phrase.length - 1].at + bellSilence(this.R);
      }
    } else this.bellNext = Math.max(this.bellNext, until + 8);
  }

  // A glassy bell (FM synthesis: a tone whose pitch is wobbled very fast by a second tone 3.5
  // times higher; the odd ratio makes the glassy, slightly unearthly overtones). The wobble dies
  // away faster than the tone, so each note starts bright and melts into a pure ring.
  _bell(t, f, vel) {
    const R = this.R, v = this.eng.voice({ bus: 'music', pan: (R() - 0.5) * 0.9, wet: 1.6, at: t, volume: vel });
    if (!v) return;
    const end = t + 8;
    const car = v.osc('sine', f, t, end), mod = v.osc('sine', f * 3.5, t, end), idx = v.gain(0);
    mod.connect(idx); idx.connect(car.frequency);
    idx.gain.setValueAtTime(f * 1.6, t); idx.gain.setTargetAtTime(f * 0.08, t, 0.35);
    const g = v.gain(0); car.connect(g); g.connect(v.out);
    v.env(g, t, 0.006, 0.18, 1.1);
    v.tone({ f: f * 1.0012, attack: 0.01, peak: 0.07, tau: 1.0 });     // a twin, a hair sharp: slow shimmer
    v.tone({ f: f * 2, attack: 0.004, peak: 0.04, tau: 0.45 });
    v.done();
  }

  // Layer 3: a low warm drone on D and A that breathes slowly.
  _drone(t, on) {
    if (on && !this.drone) {
      const v = this.eng.voice({ bus: 'music', wet: 1, at: t }); if (!v) return;
      const lp = v.filter('lowpass', 600, 0.5), g = v.gain(0); lp.connect(g); g.connect(v.out);
      for (const [f, a] of [[73.42, 0.06], [110, 0.04], [146.83, 0.025]]) {
        const o = v.osc('triangle', f, t), og = v.gain(a), lfo = v.osc('sine', 0.05 + this.R() * 0.06, t), lg = v.gain(a * 0.4);
        o.connect(og); og.connect(lp); lfo.connect(lg); lg.connect(og.gain);
      }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 6);
      this.drone = v;
    } else if (!on && this.drone) { this.drone.stop(4, t); this.drone = null; }
  }

  setLayer(n, t = this.eng.now) {
    const L = Math.max(0, Math.min(3, Math.round(Number(n) || 0)));
    this.layer = L;
    this.bedGain.gain.setTargetAtTime(L >= 1 ? 1 : 0, t, 1.2);
    if (L >= 1 && this.started && this.bed && !(this.bedEnd > t)) this._copy(t, 0, 4);
    if (L >= 2 && this.started && this.bellNext === Infinity) this.bellNext = t + bellFirst(this.R);
    if (this.started) this._drone(t, L >= 3);
  }

  stop(t = this.eng.now) {
    for (const c of this.copies) { try { c.g.gain.cancelScheduledValues(t); c.g.gain.setTargetAtTime(0, t, 0.5); c.src.stop(t + 3); } catch (e) { /* already stopped */ } }
    this._drone(t, false);
    this.started = false; this.bedEnd = 0;
  }
}
