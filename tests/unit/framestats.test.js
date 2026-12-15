// The frame-rate meter's numbers (src/engine/framestats.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameStats } from '../../src/engine/framestats.js';

test('a steady 60 frames a second reads as 60 fps, 16.7 ms', () => {
  const s = new FrameStats();
  let done = false;
  for (let i = 0; i < 60 && !done; i++) done = s.push(1000 / 60);
  assert.ok(done);
  assert.equal(s.fps, 60);
  assert.ok(Math.abs(s.avg - 16.67) < 0.01);
});

test('one stutter shows as the worst frame of its second', () => {
  const s = new FrameStats();
  let done = false;
  for (let i = 0; i < 200 && !done; i++) done = s.push(i === 10 ? 250 : 1000 / 60);
  assert.equal(Math.round(s.worst), 250);
  assert.ok(s.fps < 60 && s.fps > 40);
});

test('a hidden tab (a gap of seconds) is not counted as a frame', () => {
  const s = new FrameStats();
  s.push(16); s.push(8000);
  let done = false;
  for (let i = 0; i < 60 && !done; i++) done = s.push(1000 / 60);
  assert.equal(s.fps, 60);
  assert.ok(s.worst < 20);
});

test('nonsense times are ignored', () => {
  const s = new FrameStats();
  assert.equal(s.push(0), false); assert.equal(s.push(-5), false); assert.equal(s.push(NaN), false);
  assert.equal(s.fps, 0);
});
