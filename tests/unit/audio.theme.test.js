// The theme and the bell layer's timing: pure functions, no sound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEME, themeNotes, parseNote, midiToFreq, bellPhrase, bellSilence, bellFirst, BELLS } from '../../src/audio/theme.js';
import { rng } from '../../src/util.js';

test('the default theme is D F A G E D C D, sung around D5', () => {
  const n = themeNotes();
  assert.equal(THEME, 'D F A G E D C D');
  assert.deepEqual(n.map((x) => x.name), ['D5', 'F5', 'A5', 'G5', 'E5', 'D5', 'C5', 'D5']);
  assert.ok(Math.abs(n[0].freq - 587.33) < 0.01);
  assert.ok(Math.abs(n[2].freq - 880) < 1e-9);
});

test('a new theme can be written with or without octaves, sharps and flats', () => {
  assert.deepEqual(themeNotes('C E G C6 B').map((x) => x.name), ['C5', 'E5', 'G5', 'C6', 'B5']);
  assert.deepEqual(themeNotes('A F# Bb', 'A3').map((x) => x.name), ['A3', 'F#3', 'Bb3']);
  assert.equal(themeNotes('D, F,  A').length, 3);
  // a typo is skipped, it does not silence the tune
  assert.deepEqual(themeNotes('D Q F').map((x) => x.name), ['D5', 'F5']);
  assert.equal(parseNote('H'), null);
  assert.equal(midiToFreq(69), 440);
});

test('a bell phrase is a few notes of the theme, slow, in order', () => {
  const R = rng(3);
  for (let i = 0; i < 300; i++) {
    const p = bellPhrase(R, 8);
    assert.ok(p.length >= 2 && p.length <= 8);
    p.forEach((n, k) => {
      assert.ok(n.index >= 0 && n.index < 8);
      if (k > 0) { assert.equal(n.index, p[k - 1].index + 1); assert.ok(n.at - p[k - 1].at >= BELLS.noteGap[0] - 1e-9); }
      assert.ok(n.vel > 0 && n.vel <= 1);
    });
  }
  assert.deepEqual(bellPhrase(R, 0), []);
});

test('the bells are sparse: mostly silence', () => {
  // ten minutes of the bell layer: how much of the time is a phrase sounding?
  const R = rng(9);
  let t = bellFirst(R), sounding = 0, notes = 0, phrases = 0;
  assert.ok(t >= BELLS.firstAfter[0]);
  while (t < 600) {
    const p = bellPhrase(R, 8), len = p[p.length - 1].at + 3;      // a note rings ~3 s
    sounding += len; notes += p.length; phrases++;
    t += p[p.length - 1].at + bellSilence(R);
  }
  assert.ok(phrases >= 8 && phrases <= 22, `${phrases} phrases in 10 minutes`);
  assert.ok(notes / 10 < 12, `${notes} notes in 10 minutes`);
  assert.ok(sounding / 600 < 0.5, `bells sound ${(100 * sounding / 600).toFixed(0)} % of the time`);
});
