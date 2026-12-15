// The air of a zone (src/engine/wind.js): drafts from openings, gusts, the room's own drift.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Wind, noise1, gustNoise } from '../../src/engine/wind.js';
import { TUNING } from '../../src/tuning.js';

const V = (x, y, z) => ({ x, y, z });
const len = (v) => Math.hypot(v.x, v.y, v.z);
// a door in the south wall at z = 22, air going north into the room
const DOOR = { id: 'door', at: [0, 1.2, 22], dir: [0, 0, -1], strength: 1.5, radius: 1, reach: 10 };
const calm = (extra = {}) => Object.assign({}, TUNING.motion, { still: 0, gustAmount: 0, draftWander: 0 }, extra);

test('noise is smooth, repeatable and stays within -1..1', () => {
  let prev = noise1(0, 3), maxJump = 0;
  for (let t = 0.01; t < 50; t += 0.01) {
    const n = noise1(t, 3);
    assert.ok(n >= -1 && n <= 1);
    maxJump = Math.max(maxJump, Math.abs(n - prev)); prev = n;
  }
  assert.ok(maxJump < 0.05, `no jumps (largest step ${maxJump})`);
  assert.equal(noise1(12.34, 7), noise1(12.34, 7));
  assert.notEqual(noise1(12.34, 7), noise1(12.34, 8));
  for (let t = 0; t < 30; t += 0.37) assert.ok(Math.abs(gustNoise(t, 2)) <= 1);
});

test('a draft blows along its direction, strongest at the opening, gone past its reach', () => {
  const w = new Wind({ drafts: [DOOR], T: calm() });
  const o = V(0, 0, 0);
  const at = (z) => w.at(V(0, 1.2, z), V(0, 0, 0));
  const near = at(21.9), mid = at(17), far = at(12.5), past = at(11);
  assert.ok(near.z < -1.4 && Math.abs(near.x) < 1e-9, `at the door: ${near.z}`);
  assert.ok(mid.z < 0 && mid.z > near.z, 'slower as it widens');
  assert.ok(far.z < 0 && far.z > mid.z, 'slower still near the end of its reach');
  assert.ok(Math.abs(past.z) < 1e-12, 'nothing past its reach');
  // behind the door (outside) and well to the side: nothing
  assert.ok(Math.abs(w.at(V(0, 1.2, 24), o).z) < 1e-12, 'nothing behind the door');
  assert.ok(Math.abs(w.at(V(8, 1.2, 20), o).z) < 1e-3, 'off to the side it is still');
  // across the stream it falls off smoothly, and spreads a little outward
  const side = w.at(V(0.8, 1.2, 20), V(0, 0, 0));
  assert.ok(side.z < 0 && side.z > at(20).z, 'weaker off its middle');
  assert.ok(side.x > 0, 'spreading outward');
});

test('the stream widens: farther along, it is felt farther to the side', () => {
  const w = new Wind({ drafts: [DOOR], T: calm() });
  const o = V(0, 0, 0);
  const atNear = Math.abs(w.at(V(2, 1.2, 21.5), o).z), atFar = Math.abs(w.at(V(2, 1.2, 15), o).z);
  assert.ok(atFar > atNear, `2 m to the side: ${atNear.toFixed(4)} near the door, ${atFar.toFixed(4)} farther in`);
});

test('drafts add up, and one can be shut', () => {
  const w = new Wind({ drafts: [DOOR, { id: 'pane', at: [0, 10, 18], dir: [0, -1, 0], strength: 1, radius: 0.7, reach: 12 }], T: calm() });
  const v = w.at(V(0, 1.5, 18), V(0, 0, 0));
  assert.ok(v.z < 0 && v.y < 0, 'both: north and down');
  w.set('pane', 0); w.step(0);
  const u = w.at(V(0, 1.5, 18), V(0, 0, 0));
  assert.ok(u.y > -1e-9 && u.z < 0, 'the pane shut, only the door blows');
});

test('gusts: the same draft varies in time, smoothly, within the tuned amount', () => {
  const T = calm({ gustAmount: 0.45 });
  const w = new Wind({ drafts: [DOOR], T });
  const p = V(0, 1.2, 20), o = V(0, 0, 0);
  w.step(0); const base = len(new Wind({ drafts: [DOOR], T: calm() }).at(p, V(0, 0, 0)));
  let lo = Infinity, hi = 0, prev = null, maxJump = 0;
  for (let t = 0; t < 120; t += 1 / 60) {
    w.step(t); const s = len(w.at(p, o));
    lo = Math.min(lo, s); hi = Math.max(hi, s);
    if (prev !== null) maxJump = Math.max(maxJump, Math.abs(s - prev)); prev = s;
  }
  assert.ok(hi > base * 1.15 && lo < base * 0.85, `gusts and lulls: ${lo.toFixed(2)}..${hi.toFixed(2)} around ${base.toFixed(2)}`);
  assert.ok(hi <= base * 1.46 && lo >= base * 0.54, 'never more than the tuned share');
  assert.ok(maxJump < base * 0.02, `smooth from frame to frame (largest change ${maxJump.toFixed(4)} m/s)`);
});

test('a room without drafts still breathes, faintly', () => {
  const w = new Wind({ T: TUNING.motion });
  let hi = 0;
  for (let t = 0; t < 200; t += 0.5) { w.step(t); hi = Math.max(hi, len(w.at(V(3, 1, 3), V(0, 0, 0)))); }
  assert.ok(hi > 0.01 && hi <= TUNING.motion.still * 1.1, `room drift up to ${hi.toFixed(3)} m/s`);
});

test('cheap enough for a few hundred calls a frame', () => {
  const drafts = [];
  for (let i = 0; i < 12; i++) drafts.push({ at: [i - 6, 10, i * 3 - 18], dir: [0, -1, 0.2], strength: 0.8, radius: 0.7, reach: 10 });
  const w = new Wind({ drafts });
  const o = V(0, 0, 0), p = V(0, 0, 0);
  const t0 = performance.now();
  for (let f = 0; f < 200; f++) { w.step(f / 60); for (let i = 0; i < 400; i++) { p.x = (i % 20) - 10; p.y = 1 + (i % 7); p.z = (i % 40) - 20; w.at(p, o); } }
  const ms = (performance.now() - t0) / 200;
  assert.ok(ms < 0.5, `400 calls with 12 drafts: ${ms.toFixed(3)} ms a frame`);
});
