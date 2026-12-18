// The shared uniform arrays reach each shader once per change (src/engine/uniformsync.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncSharedUniforms } from '../../src/engine/uniformsync.js';

test('each program gets a shared array once per version, and changes are sent again', () => {
  const used = [];
  const gl = { useProgram(p) { used.push(p); } };
  const renderer = { getContext: () => gl, render() { return 'drawn'; } };
  const a = { value: new Float32Array([1, 2, 3]) }, b = { value: [0, 0] };
  syncSharedUniforms(renderer, [a, b]);
  const pA = {}, pB = {};
  gl.useProgram(pA); assert.equal(a.needsUpdate, true, 'a new program needs everything'); assert.equal(b.needsUpdate, true);
  gl.useProgram(pB); assert.equal(a.needsUpdate, true);
  gl.useProgram(pA); assert.equal(a.needsUpdate, false, 'already sent to this program'); assert.equal(b.needsUpdate, false);
  assert.deepEqual(used, [pA, pB, pA], 'the real useProgram still runs');
  // a change seen when drawing starts: the program in use sends it at its next material switch
  a.value[1] = 7;
  assert.equal(renderer.render(), 'drawn');
  assert.equal(a.needsUpdate, true); assert.equal(b.needsUpdate, false, 'unchanged: as the last switch left it');
  gl.useProgram(pB); assert.equal(a.needsUpdate, true, 'the new version goes to the other program too'); assert.equal(b.needsUpdate, false);
  gl.useProgram(pA); assert.equal(a.needsUpdate, true, 'pA had the old version');
  gl.useProgram(pB); assert.equal(a.needsUpdate, false);
  // plain arrays too
  b.value[0] = 4; renderer.render();
  gl.useProgram(pA); assert.equal(b.needsUpdate, true); assert.equal(a.needsUpdate, false);
  gl.useProgram(null); assert.deepEqual(used.slice(-1), [null], 'no program: passed through');
});
