// The streamer (src/world/stream.js): zones load near, unload far after a while, and building is
// spread over frames, never more than the slice time at once (with a fake clock).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Streamer } from '../../src/world/stream.js';

// A fake clock: each builder step "takes" `stepMs`.
function setup(stepMs = 1, steps = 20) {
  let t = 0;
  const s = new Streamer({ load: 50, unload: 80, linger: 2, sliceMs: 4, now: () => t });
  const events = [];
  const mk = (name, area) => s.register(name, {
    area,
    build: function* () { for (let i = 0; i < steps; i++) { t += stepMs; yield i; } return { name }; },
    onLoad: (z) => events.push('load ' + z.name), onUnload: (z) => events.push('unload ' + z.name),
  });
  mk('a', { x0: 0, x1: 10, y0: 0, y1: 10, z0: 0, z1: 10 });
  mk('b', { x0: 200, x1: 210, y0: 0, y1: 10, z0: 0, z1: 10 });
  return { s, events, tick: (ms) => { t += ms; } };
}

test('a zone starts building when you come within `load` metres, a slice per frame', () => {
  const { s, events } = setup();
  s.update(100, 5, 5, 1 / 60);
  assert.equal(s.state('a'), 'none', '90 m away: nothing');
  s.update(55, 5, 5, 1 / 60);
  assert.equal(s.state('a'), 'building', '45 m away: building');
  assert.ok(s.stats.sliceMs <= 5, 'one slice is about sliceMs');
  let frames = 1;
  while (s.state('a') !== 'loaded' && frames < 50) { s.update(55, 5, 5, 1 / 60); frames++; }
  assert.equal(s.state('a'), 'loaded');
  assert.ok(frames >= 4, `spread over ${frames} frames (20 steps of 1 ms, 4 ms a frame)`);
  assert.ok(s.stats.maxSliceMs <= 5);
  assert.deepEqual(events, ['load a']);
  assert.equal(s.state('b'), 'none', 'the far zone never started');
});

test('it unloads only after staying beyond `unload` for `linger` seconds', () => {
  const { s, events } = setup();
  s.loadNow('a');
  s.update(60, 5, 5, 1);                 // 50 m: still near enough
  s.update(95, 5, 5, 1);                 // 85 m: beyond, the clock starts
  assert.equal(s.state('a'), 'loaded');
  s.update(60, 5, 5, 1);                 // back: the clock is reset
  s.update(95, 5, 5, 1.5);
  assert.equal(s.state('a'), 'loaded');
  s.update(95, 5, 5, 1);
  assert.equal(s.state('a'), 'none', 'gone after 2.5 s away');
  assert.deepEqual(events, ['load a', 'unload a']);
});

test('the nearest waiting zone is built first; loadNow finishes a half-built zone', () => {
  const { s } = setup(3, 10);
  s.update(105, 5, 5, 1 / 60);           // between them: a at 95 m, b at 95 m: neither
  assert.equal(s.state('a'), 'none');
  const both = new Streamer({ load: 300, unload: 400, sliceMs: 4, now: () => 0 });
  const order = [];
  const mk = (n, x) => both.register(n, { area: { x0: x, x1: x + 1, y0: 0, y1: 1, z0: 0, z1: 1 }, build: function* () { order.push(n); yield 0; return n; } });
  mk('far', 200); mk('near', 20);
  both.update(0, 0, 0, 0); both.update(0, 0, 0, 0); both.update(0, 0, 0, 0); both.update(0, 0, 0, 0);
  assert.deepEqual(order, ['near', 'far']);
  s.update(55, 5, 5, 1 / 60);            // a starts
  assert.equal(s.state('a'), 'building');
  assert.deepEqual(s.loadNow('a'), { name: 'a' });
  assert.equal(s.state('a'), 'loaded');
  s.update(55, 5, 5, 1 / 60);
  assert.equal(s.stats.loads, 1, 'built once');
});

test('paused: nothing is built (materials not ready), but loading is decided', () => {
  const { s } = setup();
  s.paused = true;
  s.update(5, 5, 5, 1 / 60);
  assert.equal(s.state('a'), 'queued');
  s.paused = false;
  s.update(5, 5, 5, 1 / 60);
  assert.equal(s.state('a'), 'building');
});
