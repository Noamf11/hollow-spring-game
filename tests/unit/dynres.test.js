// Automatic resolution (src/engine/dynres.js): steps down when frames run long, back up when
// there is room, never below half, and without swapping back and forth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DynRes, DYNRES } from '../../src/engine/dynres.js';

// Feeds `seconds` of frames. ms: a number, or a function of the current scale (a graphics card
// whose frame time follows the pixels drawn). Returns how many times the scale changed.
function run(d, seconds, ms) {
  let t = 0, changes = 0;
  while (t < seconds) {
    const f = typeof ms === 'function' ? ms(d.scale) : ms;
    if (d.push(f)) changes++;
    t += f / 1000;
  }
  return changes;
}
// frame time of a card that needs `full` ms at full scale (pixels go with the square of the scale),
// but never shows faster than a 60 Hz screen allows
const card = (full, floor = 1000 / 60) => (s) => Math.max(floor, full * s * s);

test('steady 60 frames a second: nothing changes', () => {
  const d = new DynRes();
  assert.equal(run(d, 30, 1000 / 60), 0);
  assert.equal(d.scale, 1);
});

test('too slow: steps down within a second or so, and stops where frames are on target', () => {
  const d = new DynRes();
  run(d, 1.5, card(26));
  assert.ok(d.scale < 1, 'stepped down');
  run(d, 20, card(26));
  // 26 ms at full size needs about 0.8 of the scale for 16.7 ms
  assert.ok(d.scale >= 0.7 && d.scale <= 0.8, 'scale ' + d.scale);
});

test('never below half of the preset, however slow the graphics card', () => {
  const d = new DynRes();
  run(d, 30, card(200));
  assert.equal(d.scale, DYNRES.levels[DYNRES.levels.length - 1]);
  assert.equal(d.scale, 0.5);
});

test('far too slow: two levels at once', () => {
  const d = new DynRes();
  run(d, 0.7, 40);
  assert.equal(d.level, 2);
});

test('room again: steps back up to full', () => {
  const d = new DynRes();
  run(d, 10, card(30));
  assert.ok(d.scale < 1);
  run(d, 60, card(10));   // a lighter room: plenty of room at any size
  assert.equal(d.scale, 1);
});

test('no pumping: on the edge between two levels it tries up rarely, each time waiting longer', () => {
  const d = new DynRes();
  // 0.9 is just too slow (21 ms), 0.8 is fine
  const ms = card(26);
  run(d, 10, ms);
  const changes = run(d, 120, ms);
  // tries at about 4, 8, 16, 32, 60 s: each try is up then down (2 changes)
  assert.ok(changes <= 10, 'changes in 2 minutes: ' + changes);
  assert.ok(d.wait >= 32, 'wait grew to ' + d.wait);
});

test('single hiccups (a tab switch, a long load) are ignored', () => {
  const d = new DynRes();
  for (let i = 0; i < 600; i++) { d.push(i % 60 === 0 ? 400 : 1000 / 60); }
  assert.equal(d.scale, 1);
});

test('a step down that does not help (the processor is the limit) is undone', () => {
  const d = new DynRes();
  // 30 ms per frame whatever the size
  run(d, 1, 30);
  assert.ok(d.scale < 1, 'first tried a step down');
  run(d, 4, 30);
  assert.equal(d.scale, 1, 'and went back');
  assert.equal(run(d, 20, 30), 0, 'and leaves it alone for a while');
});

test('switched off: always the preset scale, and it starts afresh when switched on', () => {
  const d = new DynRes();
  run(d, 5, 60);
  assert.ok(d.scale < 1);
  d.setEnabled(false);
  assert.equal(d.scale, 1);
  assert.equal(d.push(60), false);
  d.setEnabled(true);
  assert.equal(d.scale, 1);
});
