// The music in the water: the scores, the playhead with its skips and drags, and what distance
// does to each stage (src/audio/deepmusic.js). Pure rules, no sound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCORES, scoreNotes, loopSeconds, Playhead, hearing, mixStages, WATER, INSTRUMENT_NAMES } from '../../src/audio/deepmusic.js';

const quiet = (sc) => Object.assign({}, sc, { skip: 0, drag: 0 });   // the same score, never faulty

test('every district has a score: whole bars, notes inside the loop, instruments that exist', () => {
  for (const kind of ['opera', 'cabaret', 'variety', 'rock', 'circus', 'marionette']) {
    const sc = SCORES[kind]; assert.ok(sc, kind);
    assert.equal(sc.beats % (sc.beatsPerBar || 4), 0, kind + ': whole bars');
    const notes = scoreNotes(sc);
    assert.ok(notes.length >= 20, kind + ' has a tune');
    for (const n of notes) {
      assert.ok(n.b >= 0 && n.b < sc.beats, `${kind}: note at beat ${n.b} inside the loop`);
      assert.ok(n.len > 0 && n.vel > 0 && n.vel <= 1, kind + ': length and velocity');
      assert.ok(n.midi >= 24 && n.midi <= 100, `${kind}: ${n.midi} in a playable range`);
      assert.ok(INSTRUMENT_NAMES.includes(n.inst), `${kind}: instrument ${n.inst}`);
      // every note starts on a 16th of a beat grid (the playhead reads in half beats)
      assert.ok(Math.abs(n.b * 4 - Math.round(n.b * 4)) < 1e-9, `${kind}: note on the grid`);
    }
    assert.ok(loopSeconds(sc) > 6 && loopSeconds(sc) < 40, kind + ': a loop of reasonable length');
  }
});

test('the aria opens with the game theme', () => {
  const sop = scoreNotes(SCORES.opera).filter((n) => n.inst === 'soprano').map((n) => n.midi % 12);
  // D F A G E D C D
  assert.deepEqual(sop.slice(0, 8), [2, 5, 9, 7, 4, 2, 0, 2]);
});

test('a clean playhead plays the whole score once per loop, in time order, at the right times', () => {
  for (const kind of Object.keys(SCORES)) {
    const sc = quiet(SCORES[kind]); delete sc.windDown;
    const p = new Playhead(sc, { seed: 4 }), L = loopSeconds(sc);
    const ev = p.run(L - 1e-6);
    assert.equal(ev.length, scoreNotes(sc).length, kind + ': every note once');
    let last = -1;
    for (const e of ev) { assert.ok(e.t >= last - 1e-9, kind + ': in order'); last = e.t; assert.ok(e.t >= 0 && e.t < L); assert.equal(e.rate, 1); }
    // the second loop repeats the first exactly, one loop later
    const ev2 = p.run(2 * L - 1e-6);
    assert.equal(ev2.length, ev.length);
    for (let i = 0; i < ev.length; i += 7) { assert.equal(ev2[i].midi, ev[i].midi); assert.ok(Math.abs(ev2[i].t - ev[i].t - L) < 1e-6); }
    assert.equal(p.loops, 2);
  }
});

test('run() is incremental: many small calls give the same notes as one big call', () => {
  const a = new Playhead(SCORES.circus, { seed: 9 }), b = new Playhead(SCORES.circus, { seed: 9 });
  const one = a.run(30), many = [];
  for (let t = 0.016; t < 30 + 0.016; t += 0.016) b.run(Math.min(t, 30), many);
  assert.equal(many.length, one.length);
  for (let i = 0; i < one.length; i++) { assert.equal(many[i].midi, one[i].midi); assert.ok(Math.abs(many[i].t - one[i].t) < 1e-9); }
});

test('swing makes the second eighth of a beat late', () => {
  const sc = quiet(SCORES.variety), p = new Playhead(sc), spb = 60 / sc.bpm;
  const ev = p.run(loopSeconds(sc) - 1e-6).filter((e) => e.inst === 'ride');
  // ride: beats 0, 1, 1.5 (swung), 2 ...
  assert.ok(Math.abs(ev[1].t - spb) < 1e-9);
  assert.ok(Math.abs(ev[2].t - (1.5 + 1 / 6) * spb) < 1e-9, 'the "and" lands two thirds into the beat');
});

test('skip(): the needle sticks on the same notes, then the performance holds its breath and goes on', () => {
  const sc = quiet(SCORES.rock), p = new Playhead(sc, { seed: 1 }), spb = 60 / sc.bpm;
  p.run(2 * spb - 1e-6);                          // two beats in: the next tick is beat 2
  const before = p.beat;
  p.skipNow(3, 2);
  const ev = p.run(p.t + 8 * 0.5 * spb - 1e-6);   // eight ticks
  // the tick at `before` sounds four times (once + three repeats), with the same notes each time
  const ticks = [0, 1, 2, 3].map((k) => ev.filter((e) => e.t >= p.t - 8 * 0.5 * spb + k * 0.5 * spb - 1e-9 && e.t < p.t - 8 * 0.5 * spb + (k + 1) * 0.5 * spb - 1e-9).map((e) => e.midi + e.inst).sort().join());
  assert.ok(ticks[0].length > 0, 'the stuck tick has notes');
  assert.equal(ticks[1], ticks[0]); assert.equal(ticks[2], ticks[0]); assert.equal(ticks[3], ticks[0]);
  // then two silent ticks
  const t4 = p.t - 4 * 0.5 * spb, t6 = p.t - 2 * 0.5 * spb;
  assert.equal(ev.filter((e) => e.t >= t4 - 1e-9 && e.t < t6 - 1e-9).length, 0, 'it holds its breath');
  assert.equal(p.beat, before + 0.5 + 2 * 0.5, 'and the music went on from where it stuck (the held breath does not move it)');
  assert.equal(p.skips, 1);
});

test('drag: the music slows and sinks in pitch, then recovers', () => {
  const sc = quiet(SCORES.circus), p = new Playhead(sc, { seed: 2 });
  p.run(1);
  p.dragNow(0.6, 8);
  const ev = p.run(p.t + 12);
  const rates = ev.map((e) => e.rate), low = Math.min(...rates);
  assert.ok(low < 0.7, 'it sinks toward 0.6: ' + low);
  const slow = ev.find((e) => e.rate === low);
  assert.ok(Math.abs(slow.freq / (440 * 2 ** ((slow.midi - 69) / 12)) - low) < 1e-9, 'pitch falls with the speed, like a slowing record');
  assert.ok(Math.abs(rates[rates.length - 1] - 1) < 1e-3, 'and comes back to speed');
});

test('faults happen by chance at about the written rate, and the same seed gives the same faults', () => {
  const run = (seed) => { const p = new Playhead(SCORES.rock, { seed }); p.run(60 * 30); return p; };
  const a = run(5), b = run(5), bars = (60 * 30) / ((60 / SCORES.rock.bpm) * 4);
  assert.equal(a.skips, b.skips); assert.equal(a.drags, b.drags);
  const rate = (a.skips + a.drags) / bars;
  assert.ok(rate > 0.02 && rate < 0.2, 'faults per bar ' + rate.toFixed(3));
});

test('the music box winds down through each loop and is wound up again', () => {
  const sc = quiet(SCORES.marionette), p = new Playhead(sc, { seed: 3 });
  const ev = p.run(loopSeconds(sc) * 2.5);
  const first = ev.filter((e) => e.rate === 1 || e.rate > 0.99).length, slowest = Math.min(...ev.map((e) => e.rate));
  assert.ok(first > 0, 'starts at full speed');
  assert.ok(slowest < 0.9 && slowest > 0.8, 'runs down to ' + slowest.toFixed(3));
  assert.ok(p.loops >= 2);
});

test('hearing: louder and brighter near, darker and wetter far, silent past the edge', () => {
  const near = hearing(2), mid = hearing(30), far = hearing(WATER.hear + 1);
  assert.equal(near.level, 1); assert.equal(near.cutoff, WATER.bright);
  assert.ok(mid.level > 0 && mid.level < 1);
  assert.ok(mid.cutoff < near.cutoff && mid.cutoff > WATER.dark);
  assert.ok(mid.wet > near.wet);
  assert.equal(far.level, 0); assert.ok(Math.abs(far.cutoff - WATER.dark) < 1e-6);
  let last = Infinity;
  for (let d = 0; d < 90; d += 3) { const h = hearing(d); assert.ok(h.cutoff <= last + 1e-9); last = h.cutoff; }
});

test('swimming from one stage to another cross-fades them with equal power', () => {
  const stages = [{ id: 'a', kind: 'cabaret', pos: [0, -20, 0] }, { id: 'b', kind: 'circus', pos: [40, -20, 0] }];
  const at = (x) => mixStages([x, -20, 0], stages);
  const [a0, b0] = at(1), [a1, b1] = at(20), [a2, b2] = at(39);
  assert.ok(a0.gain > 0.95 && b0.gain < 0.15, `at stage a: ${a0.gain.toFixed(3)} / ${b0.gain.toFixed(3)}`);
  assert.ok(b2.gain > 0.95 && a2.gain < 0.15, 'at stage b');
  assert.ok(Math.abs(a1.gain - b1.gain) < 1e-9, 'the midpoint is even');
  assert.ok(Math.abs(a1.gain / hearing(20).level - Math.SQRT1_2) < 1e-9, 'each at 0.71 of its level');
  // the share of each changes smoothly all the way across: no jumps
  let prev = at(0);
  for (let x = 0.5; x <= 40; x += 0.5) {
    const cur = at(x);
    assert.ok(Math.abs(cur[0].gain - prev[0].gain) < 0.08 && Math.abs(cur[1].gain - prev[1].gain) < 0.08, 'smooth at x = ' + x);
    prev = cur;
  }
  // far from both, both fall silent
  const gone = mixStages([300, -20, 300], stages);
  assert.equal(gone[0].gain + gone[1].gain, 0);
});
