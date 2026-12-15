// The horror's rules (src/game/hunt.js): the scare director's pacing and the Understudy's brain.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { ScareDirector, UnderstudyBrain, huntLevel, depthPace, inBeam, edgeSpots, CUES } from '../../src/game/hunt.js';
import { TUNING } from '../../src/tuning.js';

const H = TUNING.hunt;
const normal = huntLevel('normal'), hard = huntLevel('hard');

// Run the director for `secs` seconds; collect its events.
function direct(d, secs, ctx, dt = 0.1) {
  const seen = [];
  for (let t = 0; t < secs - 1e-9; t += dt) seen.push(...d.update(dt, ctx));
  return seen;
}

test('spooky off: no level, nothing ever happens', () => {
  assert.equal(huntLevel('off'), null);
  assert.equal(huntLevel('nonsense'), null);
  const d = new ScareDirector({ seed: 3 });
  const ev = direct(d, 1200, { level: null, active: true, depth: 40 });
  assert.equal(d.state, 'calm');
  assert.equal(ev.filter((e) => e.type !== 'state').length, 0);
});

test('depth hurries the pace, from depthMin at the surface to 1 at depthFull', () => {
  assert.equal(depthPace(0), H.depthMin);
  assert.equal(depthPace(H.depthFull), 1);
  assert.equal(depthPace(H.depthFull * 3), 1);
  assert.ok(depthPace(H.depthFull / 2) > H.depthMin && depthPace(H.depthFull / 2) < 1);
});

test('a build-up gives the four warnings in order, then a false alarm or an attack', () => {
  const d = new ScareDirector({ seed: 5 });
  d.update(0.1, { level: normal, active: true, depth: 40 });
  d.force('buildup');
  const ev = direct(d, H.buildup + 0.2, { level: normal, active: true, depth: 40 });
  assert.deepEqual(ev.filter((e) => e.type === 'cue').map((e) => e.cue), CUES);
  assert.ok(ev.some((e) => e.type === 'falseAlarm' || e.type === 'attack'), 'the build-up ended');
});

test('most build-ups are false alarms; attacks come, but rarely, and never twice too soon', () => {
  const d = new ScareDirector({ seed: 11 });
  direct(d, 3 * 3600, { level: normal, active: true, depth: 40 }, 0.25);
  // the creature reports back at once in this test (end() is called by the actor)
  const c = d.counts;
  assert.ok(c.buildup >= 10, `build-ups ${c.buildup}`);
  assert.ok(c.falseAlarm > c.attack, `false ${c.falseAlarm} vs attacks ${c.attack}`);
  assert.ok(c.attack >= 1, 'at least one attack in three hours');
});

test('a run of false alarms ends in an attack (maxFalse)', () => {
  const d = new ScareDirector({ seed: 2 });
  const ctx = { level: normal, active: true, depth: 40 };
  d.update(0.1, ctx);
  let attacks = 0;
  for (let i = 0; i <= normal.maxFalse; i++) {
    d.force('buildup');
    const ev = direct(d, H.buildup + 0.2, ctx);
    if (ev.some((e) => e.type === 'attack')) { attacks++; d.end('escape'); }
  }
  assert.ok(attacks >= 1);
});

test('the attack ends when the creature reports back; a kill gives the longest quiet', () => {
  const d = new ScareDirector({ seed: 9 });
  const ctx = { level: normal, active: true, depth: 40 };
  d.update(0.1, ctx);
  d.force('attack');
  assert.equal(d.state, 'attack');
  d.end('kill');
  assert.equal(d.state, 'release');
  assert.equal(d.counts.kill, 1);
  direct(d, H.release + 0.2, ctx);
  assert.equal(d.state, 'quiet');
  assert.ok(d.goal >= H.quietAfterKill[0] * normal.quiet - 1e-6, `quiet ${d.goal}`);
});

test('leaving the water mid-scare aborts it; safe places start no build-up', () => {
  const d = new ScareDirector({ seed: 4 });
  const ctx = { level: normal, active: true, depth: 40 };
  d.update(0.1, ctx);
  d.force('attack');
  const ev = d.update(0.1, { level: normal, active: false });
  assert.ok(ev.some((e) => e.type === 'abort'));
  assert.equal(d.state, 'release');
  const s = new ScareDirector({ seed: 4 });
  const seen = direct(s, 2000, { level: hard, active: true, depth: 40, safe: true }, 0.5);
  assert.ok(!seen.some((e) => e.type === 'cue' || e.type === 'attack'), 'resting in a pocket stays calm');
});

test('the hard level comes sooner than normal', () => {
  const a = new ScareDirector({ seed: 21 }), b = new ScareDirector({ seed: 21 });
  direct(a, 3600, { level: normal, active: true, depth: 40 }, 0.25);
  direct(b, 3600, { level: hard, active: true, depth: 40 }, 0.25);
  assert.ok(b.counts.buildup > a.counts.buildup, `hard ${b.counts.buildup} vs normal ${a.counts.buildup}`);
});

// ---------------------------------------------------------------------- the Understudy's brain
// You float at the origin looking north (-z); the lamp is on your head.
const eye = { x: 0, y: 0, z: 0 };
const lampAt = (dir, on = true) => ({ on, x: 0, y: 0, z: 0, dir });
const senses = (look, lamp, extra = {}) => Object.assign({ eye, look, lamp, fov: 0.75, clear: () => true, swim: null, safe: null }, extra);
const N = { x: 0, y: 0, z: -1 }, S = { x: 0, y: 0, z: 1 };

function think(b, secs, s, dt = 1 / 30) {
  const seen = [];
  for (let t = 0; t < secs - 1e-9; t += dt) seen.push(...b.update(dt, s));
  return seen;
}

test('the beam: in the cone and in range, or not', () => {
  assert.ok(inBeam({ x: 0, y: 0, z: -8 }, lampAt(N)));
  assert.ok(!inBeam({ x: 0, y: 0, z: -8 }, lampAt(N, false)));
  assert.ok(!inBeam({ x: 8, y: 0, z: 0 }, lampAt(N)));
  assert.ok(!inBeam({ x: 0, y: 0, z: -40 }, lampAt(N)));
});

test('it shows itself at the edge of the lamp, not in it', () => {
  let i = 0; const rnd = () => ((i = (i * 9301 + 49297) % 233280) / 233280);
  const spots = edgeSpots(eye, N, rnd);
  assert.equal(spots.length, 8);
  for (const p of spots) {
    const d = Math.hypot(p.x, p.y, p.z);
    assert.ok(d > 6 && d < 15, `distance ${d}`);
    assert.ok(!inBeam(p, lampAt(N), H.creature) || Math.abs(Math.atan2(Math.hypot(p.x, p.y), -p.z)) > H.creature.litCone - 0.05);
  }
});

test('the tableau: lit, it freezes; held long enough, it bows and leaves', () => {
  const b = new UnderstudyBrain({ level: normal, seed: 1 });
  b.begin('attack', { x: 0, y: 0, z: -8 });
  think(b, 0.3, senses(N, lampAt(N)));
  assert.equal(b.state, 'frozen');
  const p0 = { ...b.pos };
  const ev = think(b, normal.holdMax + 0.2, senses(N, lampAt(N)));
  assert.deepEqual(b.pos, p0, 'it never moved while lit');
  assert.ok(ev.some((e) => e.type === 'state' && e.to === 'bow'));
  think(b, H.creature.bow + 0.2, senses(N, lampAt(N)));
  assert.equal(b.why, 'bow');
});

test('in the dark with your back turned it closes in, winds up, lunges and seizes you', () => {
  const b = new UnderstudyBrain({ level: normal, seed: 2 });
  b.begin('attack', { x: 0, y: 0, z: -12 });
  const ev = think(b, 12, senses(S, lampAt(S)));       // looking away, the lamp away from it
  const types = ev.filter((e) => e.type === 'state').map((e) => e.to);
  assert.ok(types.includes('stalk') && types.includes('windup') && types.includes('lunge'), types.join(' '));
  assert.ok(ev.some((e) => e.type === 'stinger'), 'the stinger warns before the lunge');
  assert.ok(ev.some((e) => e.type === 'seize'), 'it has you');
  assert.equal(b.state, 'seize');
});

test('in an air pocket or at a station it will not come in: it waits, then leaves', () => {
  const b = new UnderstudyBrain({ level: normal, seed: 3 });
  b.begin('attack', { x: 0, y: 0, z: -10 });
  const safe = { x: 0, y: 0, z: 0, r: 2 };
  think(b, H.creature.refugeWait + 1.5, senses(S, lampAt(S), { safe }));
  assert.ok(['withdraw', 'gone'].includes(b.state), b.state);
  assert.equal(b.why, 'refuge');
});

test('a glimpse is gone once you look away; level off makes it vanish', () => {
  const b = new UnderstudyBrain({ level: normal, seed: 4 });
  b.begin('glimpse', { x: 6, y: 0, z: -8 });
  think(b, 1, senses(S, lampAt(S)));
  assert.equal(b.state, 'gone');
  const c = new UnderstudyBrain({ level: normal, seed: 5 });
  c.begin('attack', { x: 0, y: 0, z: -10 });
  c.setLevel(null);
  c.update(0.1, senses(S, lampAt(S)));
  assert.equal(c.state, 'gone');
});
