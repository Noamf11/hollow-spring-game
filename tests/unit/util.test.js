// Basic checks of the shared helpers (run with: npm test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { clamp, lerp, smoothstep, damp, rng } from '../../src/util.js';
import { TUNING } from '../../src/tuning.js';

test('clamp, lerp, smoothstep', () => {
  assert.equal(clamp(5, 0, 1), 1); assert.equal(clamp(-1, 0, 1), 0); assert.equal(lerp(2, 4, 0.5), 3);
  assert.equal(smoothstep(0, 1, 0.5), 0.5); assert.equal(smoothstep(0, 1, 2), 1);
});
test('damp reaches the target and does not overshoot', () => {
  let x = 0; for (let i = 0; i < 600; i++) x = damp(x, 10, 5, 1 / 60);
  assert.ok(Math.abs(x - 10) < 1e-3 && x <= 10);
});
test('rng is repeatable', () => {
  const a = rng(42), b = rng(42);
  for (let i = 0; i < 10; i++) assert.equal(a(), b());
});
test('tuning numbers are sane', () => {
  const p = TUNING.player;
  assert.ok(p.eyeHeight < p.height && p.crouchEye < p.crouchHeight && p.walkSpeed < p.sprintSpeed && p.gravity > 0);
});
