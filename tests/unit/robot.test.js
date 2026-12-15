// The helper robot's rules (src/game/robot.js), in Node, in a pretend world: a floor at y = 0 and,
// for some tests, a wall along x = 0 from z = -3 to z = 3 (2.5 m high would not matter: it flies
// at chest height, so the wall is simply solid from the floor to the ceiling).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HelperBrain, fits, PLAYER_SIZE } from '../../src/game/robot.js';
import { TUNING } from '../../src/tuning.js';

const T = TUNING.helper, DT = 1 / 60;
const crossesWall = (a, b) => {
  if ((a[0] < 0) === (b[0] < 0)) return false;
  const k = a[0] / (a[0] - b[0]), z = a[2] + (b[2] - a[2]) * k;
  return z > -3 && z < 3;
};
function world(feet, { wall = false, water = null, dir = [0, 0, -1] } = {}) {
  return {
    feet, eye: [feet[0], feet[1] + 1.62, feet[2]], dir,
    clear: (a, b) => !(wall && crossesWall(a, b)),
    floor: () => 0,
    water: (x, z) => (water && x > water.x0 && x < water.x1 ? water.y : null),
  };
}
const run = (brain, w, seconds, each) => {
  const all = [];
  for (let t = 0; t < seconds; t += DT) {
    const before = brain.pos.slice();
    const ev = brain.update(DT, typeof w === 'function' ? w(t) : w);
    all.push(...ev);
    if (each) each(before, brain.pos, t);
  }
  return all;
};
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

test('the opening sizes: a vent the helper fits through and the player does not', () => {
  const vent = { w: 0.5, h: 0.38 };
  assert.equal(fits(vent, T.size), true);
  assert.equal(fits(vent, PLAYER_SIZE), false, 'the player is too big even crouched');
  assert.equal(fits({ w: 0.25, h: 0.5 }, T.size), false, 'too narrow for the helper');
  assert.equal(fits({ w: 2, h: 2.5 }, PLAYER_SIZE), true, 'a door fits the player');
  assert.equal(fits(null, T.size), false);
});

test('asleep it does not move; woken, it comes to about 2 m and stops there', () => {
  const b = new HelperBrain({ pos: [6, 0.2, 0] });
  const w = world([0, 0, 0]);
  run(b, w, 2);
  assert.deepEqual(b.pos, [6, 0.2, 0]);
  assert.ok(b.wake());
  const ev = run(b, w, 6);
  const d = flat(b.pos, w.feet);
  assert.ok(Math.abs(d - T.follow) < 0.3, `it waits ${d.toFixed(2)} m away`);
  assert.ok(Math.abs(b.pos[1] - T.hover) < 0.1, `at chest height (${b.pos[1].toFixed(2)})`);
  assert.ok(Math.hypot(...b.vel) < 0.05, 'and holds still');
  assert.ok(ev.some((e) => e.type === 'tick' && e.cue === 'helperTick'), 'its clockwork clicks as it flies');
});

test('small steps of the player do not make it creep after every one', () => {
  const b = new HelperBrain({ pos: [2, 1.2, 0], asleep: false });
  run(b, world([0, 0, 0]), 2);
  const p0 = b.pos.slice();
  run(b, world([0.3, 0, 0.2]), 2);
  assert.ok(flat(p0, b.pos) < 0.05, 'stays put while within the slack');
  run(b, world([-2, 0, 0]), 4);
  assert.ok(Math.abs(flat(b.pos, [-2, 0, 0]) - T.follow) < 0.3, 'catches up when the player has really moved');
});

test('it gets out of the space right in front of the player\'s face', () => {
  const b = new HelperBrain({ pos: [0, 1.62, -1.0], asleep: false });
  run(b, world([0, 0, 0], { dir: [0, 0, -1] }), 3);
  const rel = [b.pos[0], b.pos[1] - 1.62, b.pos[2]];
  const along = -rel[2], off = Math.hypot(rel[0], rel[1]);
  assert.ok(along <= 0 || off >= T.personalSpace * 0.55, `moved aside (ahead ${along.toFixed(2)}, aside ${off.toFixed(2)})`);
});

test('around a wall it follows the player\'s trail and never flies through the wall', () => {
  const b = new HelperBrain({ pos: [2, 1.2, 0], asleep: false });
  // the player walks from east of the wall round its south end to the west side
  const path = [[3, 0, 0], [3, 0, 4], [-3, 0, 4], [-3, 0, 0]];
  const at = (t) => {
    const s = Math.min(t * 1.5, 14), seg = [6, 4, 4]; let k = s;
    for (let i = 0; i < 3; i++) { const L = i === 1 ? 6 : 4; if (k <= L) { const a = path[i], c = path[i + 1]; return [a[0] + (c[0] - a[0]) * k / L, 0, a[2] + (c[2] - a[2]) * k / L]; } k -= L; }
    void seg; return path[3];
  };
  let through = 0;
  run(b, (t) => world(at(t), { wall: true }), 14, (a, c) => { if (crossesWall(a, c)) through++; });
  assert.equal(through, 0, 'never passed through the wall');
  assert.ok(b.pos[0] < 0, `it came round to the west side (x ${b.pos[0].toFixed(2)})`);
  assert.ok(flat(b.pos, [-3, 0, 0]) < 3.2, `close to the player again (${flat(b.pos, [-3, 0, 0]).toFixed(2)} m)`);
});

test('it stays above the water (it does not swim)', () => {
  const b = new HelperBrain({ pos: [0, 1.2, 0], asleep: false });
  const w = world([3, -1.3, 0], { water: { x0: -10, x1: 10, y: -0.6 } });   // the player swimming
  run(b, w, 5);
  assert.ok(b.pos[1] >= -0.6 + T.aboveWater - 0.05, `hovers at ${b.pos[1].toFixed(2)}`);
});

test('told to wait it stays; called, it follows again', () => {
  const b = new HelperBrain({ pos: [2, 1.2, 0], asleep: false });
  assert.ok(b.stay());
  const p0 = b.pos.slice();
  run(b, world([-8, 0, 0]), 4);
  assert.ok(flat(p0, b.pos) < 0.05, 'waits where it was');
  assert.ok(b.call());
  run(b, world([-8, 0, 0]), 6);
  assert.ok(flat(b.pos, [-8, 0, 0]) < T.follow + 0.4);
});

test('lost far behind, it hops back to the player', () => {
  const b = new HelperBrain({ pos: [0, 1.2, 0], asleep: false });
  run(b, world([1, 0, 0]), 1);
  const ev = run(b, world([60, 0, 0]), 0.5);
  assert.ok(ev.some((e) => e.type === 'blink'));
  assert.ok(flat(b.pos, [60, 0, 0]) < 4);
});

// A grille low in a wall at x = 5 (facing west), with a passage into the wall.
const VENT = { id: 'test.vent', zone: 'test', kind: 'vent', label: 'the grille', pos: [5, 0.2, 0], approach: [4.3, 0.22, 0],
  passage: [[5.05, 0.22, 0], [5.6, 0.22, 0], [6.4, 0.22, 0.8]], gap: { w: 0.5, h: 0.38 }, press: 'test.latch' };

test('sent to a vent it goes in, presses the latch at the far end, comes back out and follows again', () => {
  const b = new HelperBrain({ pos: [0, 1.2, 1.5], asleep: false });
  const w = world([0, 0, 0]);
  assert.deepEqual(b.send(VENT, w.eye), { ok: true });
  let hiddenMax = 0;
  const ev = run(b, w, 12, () => { if (b.inside) hiddenMax = Math.max(hiddenMax, b.pos[0]); });
  const kinds = ev.filter((e) => e.type !== 'tick').map((e) => e.type);
  assert.deepEqual(kinds, ['go', 'enter', 'press', 'exit', 'done'], kinds.join(' '));
  assert.equal(ev.find((e) => e.type === 'press').id, 'test.latch');
  assert.equal(ev.find((e) => e.type === 'press').cue, 'helperPress');
  assert.ok(hiddenMax > 6.3, 'it went all the way along the passage');
  assert.equal(b.inside, false); assert.equal(b.folded, false);
  assert.equal(b.mode, 'follow');
  run(b, w, 5);
  assert.ok(Math.abs(flat(b.pos, w.feet) - T.follow) < 0.4, 'back with the player');
});

test('while inside a vent it cannot be called away or sent elsewhere', () => {
  const b = new HelperBrain({ pos: [3.5, 0.5, 0], asleep: false });
  const w = world([0, 0, 0]);
  b.send(VENT, w.eye);
  run(b, w, 3);
  assert.ok(b.inside);
  assert.equal(b.call(), false);
  assert.deepEqual(b.send({ ...VENT, id: 'other' }, w.eye), { ok: false, why: 'busy' });
});

test('it refuses openings that are too small and targets that are too far', () => {
  const b = new HelperBrain({ pos: [0, 1.2, 1], asleep: false });
  const w = world([0, 0, 0]);
  assert.deepEqual(b.send({ ...VENT, gap: { w: 0.2, h: 0.2 } }, w.eye), { ok: false, why: 'small' });
  assert.deepEqual(b.send({ ...VENT, pos: [40, 0, 0], approach: [39, 0, 0] }, w.eye), { ok: false, why: 'far' });
  assert.equal(b.mode, 'follow');
});

test('sent to a switch out of the player\'s reach, it nudges it and comes back', () => {
  const SW = { id: 'test.highSwitch', zone: 'test', kind: 'switch', pos: [0, 4.5, -4], approach: [0, 4.5, -3.3], press: 'test.highSwitch' };
  const b = new HelperBrain({ pos: [1.5, 1.2, 0] });     // asleep: sending it wakes it
  const w = world([0, 0, 0]);
  let closest = 9;
  const ev = run(b, w, 8, () => { closest = Math.min(closest, Math.hypot(b.pos[0] - SW.pos[0], b.pos[1] - SW.pos[1], b.pos[2] - SW.pos[2])); });
  assert.deepEqual(ev, [], 'asleep: nothing happens on its own');
  b.send(SW, w.eye);
  const ev2 = run(b, w, 10, () => { closest = Math.min(closest, Math.hypot(b.pos[0] - SW.pos[0], b.pos[1] - SW.pos[1], b.pos[2] - SW.pos[2])); });
  const kinds = ev2.filter((e) => e.type !== 'tick').map((e) => e.type);
  assert.deepEqual(kinds, ['wake', 'go', 'arrive', 'press', 'done'], 'sending it wakes it first');
  assert.ok(closest < 0.2, `touched it (${closest.toFixed(2)} m)`);
});

test('when it cannot see the target, it goes the way the player looked', () => {
  // the helper is behind the wall (west); the player stands east of it and looks at a spot further east
  const b = new HelperBrain({ pos: [-1, 1.2, 0], asleep: false });
  const w = world([1.5, 0, 0], { wall: true });
  const SPOT = { id: 'test.spot', zone: 'test', kind: 'spot', pos: [6, 1, 0], approach: [5.5, 1, 0] };
  b.send(SPOT, w.eye);
  let through = 0;
  const ev = run(b, w, 8, (a, c) => { if (crossesWall(a, c)) through++; });
  assert.ok(ev.some((e) => e.type === 'arrive'), 'got there');
  assert.ok(flat(b.pos, SPOT.approach) < 0.2);
  assert.equal(b.mode, 'wait', 'a spot: it waits there');
  assert.ok(through === 0 || ev.some((e) => e.type === 'blink'), 'it did not fly through the wall (a hop is allowed)');
});
