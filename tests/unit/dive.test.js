// The dive's rules (src/game/dive.js): air, effort, refill, stations, blackout. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { DiveRules } from '../../src/game/dive.js';
import { TUNING } from '../../src/tuning.js';

const D = TUNING.dive;
// Run the rules for `secs` seconds in steps of dt with the same situation; collect the events.
function run(r, secs, ctx, dt = 1 / 30) {
  const seen = [];
  for (let t = 0; t < secs - 1e-9; t += dt) seen.push(...r.step(dt, ctx));
  return seen;
}

test('a full tank lasts about four minutes breathing calmly', () => {
  assert.ok(D.tank >= 200 && D.tank <= 280, `tank ${D.tank} s`);
  const r = new DiveRules();
  run(r, D.tank * 0.5, { under: true, speed: 0 });
  assert.ok(Math.abs(r.share - 0.5) < 0.01, `half the tank after half the time (${r.share.toFixed(3)})`);
});

test('finning uses air faster, finning hard faster still, fear multiplies it', () => {
  const calm = new DiveRules(), swim = new DiveRules(), sprint = new DiveRules(), scared = new DiveRules();
  run(calm, 30, { under: true, speed: 0.2 });
  run(swim, 30, { under: true, speed: 2 });
  run(sprint, 30, { under: true, speed: 3.5, sprint: true });
  scared.scare(1);
  const calm10 = new DiveRules(); run(calm10, 10, { under: true, speed: 0.2 }); run(scared, 10, { under: true, speed: 0.2 });
  const used = (r) => D.tank - r.air;
  assert.ok(used(swim) > used(calm) * 1.2, `swim ${used(swim).toFixed(1)} vs calm ${used(calm).toFixed(1)}`);
  assert.ok(used(sprint) > used(swim) * 1.3, `sprint ${used(sprint).toFixed(1)} vs swim ${used(swim).toFixed(1)}`);
  assert.ok(used(scared) > used(calm10) * 1.3, `scared ${used(scared).toFixed(1)} vs calm ${used(calm10).toFixed(1)} in 10 s`);
  assert.equal(new DiveRules().effort(3, true), 'sprint');
  assert.equal(new DiveRules().effort(0.1, true), 'calm', 'holding Shift while hanging still is not work');
});

test('fear calms down by itself and never goes past its ceiling', () => {
  const r = new DiveRules();
  for (let i = 0; i < 10; i++) r.scare(1);
  assert.equal(r.panic, D.panicMax);
  run(r, 60, { under: false });
  assert.equal(r.panic, 1);
});

test('low, alarm, empty, then the last breath and the blackout, each reported once', () => {
  const r = new DiveRules();
  r.air = D.tank * (D.low + 0.01);
  const seen = run(r, D.tank * (D.low + 0.01) + D.lastBreath + 1, { under: true, speed: 0 });
  assert.deepEqual(seen, ['low', 'alarm', 'empty', 'blackout']);
  assert.equal(r.phase, 'blackout');
  assert.equal(r.danger(), 1);
  // passed out: nothing changes until respawn, not even surfacing
  run(r, 5, { under: false });
  assert.equal(r.phase, 'blackout');
  assert.equal(r.air, 0);
});

test('the view narrows from the alarm to the blackout', () => {
  const r = new DiveRules();
  assert.equal(r.danger(), 0);
  r.air = D.tank * D.alarm * 0.5; r.step(1 / 60, { under: true });
  assert.ok(r.danger() > 0.2 && r.danger() < 0.3, `half way through the alarm: ${r.danger()}`);
  r.air = 0; run(r, D.lastBreath / 2, { under: true });
  assert.ok(r.danger() > 0.7 && r.danger() < 0.8, `half way through the last breath: ${r.danger()}`);
});

test('surfacing or an air pocket refills the tank and ends the last breath at once', () => {
  for (const inAir of ['surface', 'pocket']) {
    const r = new DiveRules();
    r.air = 0; run(r, 3, { under: true });
    assert.equal(r.phase, 'empty');
    const seen = run(r, 1 / 30, { under: true, inAir });
    assert.deepEqual(seen, ['breathe'], 'a gasp as the head comes up');
    assert.equal(r.source, inAir);
    assert.notEqual(r.phase, 'empty');
    const more = run(r, D.refillSurface + 0.5, { under: false, inAir });
    assert.ok(more.includes('refilled'));
    assert.equal(r.share, 1);
  }
});

test('air stations: set up once, they fill the tank (even under water) and are where you wake', () => {
  const r = new DiveRules();
  r.addStation({ id: 'a', zone: 'greatHall', pos: [1, 0, 2] });
  r.addStation({ id: 'b', zone: 'greatHall', pos: [5, -1, 2] });
  assert.equal(r.wakeStation(), null, 'none set up: nowhere to wake yet');
  // a station not set up gives nothing
  r.air = 10; run(r, 1, { under: true, station: 'a' });
  assert.ok(r.air < 10);
  assert.equal(r.setUp('a'), true);
  assert.equal(r.setUp('a'), false, 'set up only once');
  assert.equal(r.wakeStation().id, 'a');
  r.setUp('b');
  assert.equal(r.wakeStation().id, 'b', 'the last one set up');
  // breathing from 'a' makes it the one you wake at again
  const seen = run(r, D.refillStation + 0.2, { under: true, station: 'a' });
  assert.equal(seen[0], 'station');
  assert.ok(seen.includes('refilled'));
  assert.equal(r.share, 1, 'a station fills the tank under water');
  assert.equal(r.wakeStation().id, 'a');
});

test('respawn: a full tank, calm, at the last station', () => {
  const r = new DiveRules();
  r.addStation({ id: 's1', pos: [0, 0, 0] }); r.setUp('s1');
  r.scare(2); r.air = 0; run(r, D.lastBreath + 1, { under: true });
  assert.equal(r.phase, 'blackout');
  const s = r.respawn();
  assert.equal(s.id, 's1');
  assert.equal(r.share, 1); assert.equal(r.panic, 1); assert.equal(r.phase, 'ok'); assert.equal(r.danger(), 0);
});

test('saving: the stations set up and the last one used come back; junk is ignored', () => {
  const r = new DiveRules();
  r.addStation({ id: 'x' }); r.addStation({ id: 'y' });
  r.setUp('x'); r.setUp('y'); r.step(1 / 60, { station: 'x' });
  const back = new DiveRules();
  back.addStation({ id: 'x' }); back.addStation({ id: 'y' });
  back.load(JSON.parse(JSON.stringify(r.toJSON())));
  assert.equal(back.isSet('x'), true); assert.equal(back.isSet('y'), true);
  assert.equal(back.wakeStation().id, 'x');
  const junk = new DiveRules();
  junk.load({ set: [3, null, 'z'], last: 'nope' }); junk.load(null); junk.load('bad');
  assert.equal(junk.isSet('z'), true);
  assert.equal(junk.last, null);
});
