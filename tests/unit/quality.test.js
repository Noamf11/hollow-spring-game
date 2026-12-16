// quality.test.js: which preset a computer starts with (pickQuality in src/engine/quality.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickQuality, PRESETS } from '../../src/engine/quality.js';

test('a strong graphics chip starts on ultra, so a Retina screen gets every pixel', () => {
  assert.equal(pickQuality('ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)'), 'ultra');
  assert.equal(pickQuality('ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)'), 'ultra');
  assert.equal(pickQuality('ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max, Unspecified Version)'), 'ultra');
  assert.equal(pickQuality('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'ultra');
});

test('an older or lighter chip starts lower', () => {
  assert.equal(pickQuality('ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)'), 'high');
  assert.equal(pickQuality('ANGLE (NVIDIA, NVIDIA GeForce GTX 1060 Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'high');
  assert.equal(pickQuality('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'medium');
  assert.equal(pickQuality('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)'), 'low');
});

test('when the browser will not say, the middle of the road', () => {
  assert.equal(pickQuality(''), 'high');
  assert.equal(pickQuality(undefined), 'high');
  assert.equal(pickQuality('Apple GPU'), 'high');
  for (const g of ['', 'Apple GPU', 'Mali-G78', 'whatever']) assert.ok(PRESETS[pickQuality(g)]);
});
