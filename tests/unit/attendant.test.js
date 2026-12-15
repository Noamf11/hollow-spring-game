// The Attendant's rules (src/game/attendant.js): hearing, sight, memory, give-up timers, the
// states, and the spooky levels. Pure logic: a flat open floor, no walls unless a test adds them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttendantBrain, levelOf, movementNoise, eventNoise, heard, sightRange, sees, makeNav, findPath, STATES } from '../../src/game/attendant.js';
import { TUNING } from '../../src/tuning.js';

const T = TUNING.attendant, N = levelOf('normal'), H = levelOf('hard');
const DT = 1 / 30;

// A square round, 20 m a side, around the origin; he stands 3 s at the north-west corner.
const ROUTE = {
  points: [
    { id: 'nw', pos: [-10, 0, -10], wait: 3 }, { id: 'ne', pos: [10, 0, -10] },
    { id: 'se', pos: [10, 0, 10] }, { id: 'sw', pos: [-10, 0, 10] },
    { id: 'mid', pos: [0, 0, 0], links: ['nw', 'se'] },
  ],
  loop: ['nw', 'ne', 'se', 'sw'],
};

// The player, standing still in the dark, flashlight off.
const you = (o = {}) => Object.assign({ x: 0, y: 0, z: 0, speed: 0, sprinting: false, crouched: false, state: 'walk', light: 0, flashlight: false, hidden: false, hideSpot: null, submerged: false }, o);
const world = (player, o = {}) => Object.assign({ player, clear: () => true, walls: () => 0, canWalk: () => true }, o);

// Run the brain for `secs` seconds; `each(t)` may change the senses as time goes on.
function run(b, secs, senses, each = null) {
  const states = [], events = [];
  for (let t = 0; t < secs; t += DT) {
    if (each) each(t, senses);
    for (const e of b.update(DT, senses)) { events.push(e); if (e.type === 'state') states.push(e.to); }
  }
  return { states, events };
}
const brain = (level = N, start = 'nw', o = {}) => new AttendantBrain({ route: ROUTE, level, start, ...o });

test('spooky levels: off has no Attendant, normal and hard have every number', () => {
  assert.equal(levelOf('off'), null);
  assert.equal(levelOf('nonsense'), null);
  assert.equal(levelOf('constructor'), null, 'names from a settings file cannot reach Object internals');
  for (const L of [N, H]) for (const k of ['walk', 'hurry', 'follow', 'hearing', 'sight', 'listen', 'notice', 'loseSight', 'search', 'grace', 'drone']) assert.ok(Number.isFinite(L[k]) && L[k] > 0, k);
  assert.deepEqual(STATES, ['patrol', 'listen', 'investigate', 'search', 'follow', 'escort', 'return']);
});

test('hard is faster, sharper and warns for less time than normal; normal is the patient one', () => {
  for (const k of ['walk', 'hurry', 'follow', 'hearing', 'sight']) assert.ok(H[k] > N[k], k + ' is higher on hard');
  for (const k of ['listen', 'notice']) assert.ok(H[k] < N[k], k + ' (a warning) is shorter on hard');
  assert.ok(N.search > H.search, 'normal searches longer before he gives up');
  assert.ok(N.drone < H.drone, 'the drone is quiet on normal');
  assert.ok(N.follow < TUNING.player.walkSpeed, 'on normal a walking player gets away from him');
  assert.ok(H.opensLocker && !N.opensLocker);
});

test('hearing: running is loud, walking soft, crouching silent, nothing under water', () => {
  const run_ = movementNoise({ speed: 5.8, sprinting: true, state: 'walk' });
  const walk = movementNoise({ speed: 3.3, state: 'walk' });
  const crouch = movementNoise({ speed: 1.7, crouched: true, state: 'walk' });
  assert.ok(run_ > walk * 2, `run ${run_} vs walk ${walk}`);
  assert.equal(crouch, 0);
  assert.equal(movementNoise({ speed: 0, state: 'walk' }), 0, 'standing still');
  assert.equal(movementNoise({ speed: 2, state: 'swim', submerged: true }), 0, 'under water');
  const swim = movementNoise({ speed: 2.7, state: 'swim' });
  assert.ok(swim > 0 && swim < walk, 'swimming at the surface laps a little');
  assert.ok(eventNoise('splash', 1) > run_, 'a big splash is the loudest thing');
  assert.ok(eventNoise('land', 0.2) < eventNoise('land', 1), 'a hard landing is louder');
  assert.equal(eventNoise('nothing', 1), 0);
});

test('hearing: distance and walls dampen; hard hears further than normal', () => {
  const r = T.noise.run;
  assert.ok(heard(r, 2, 0, N) > heard(r, 6, 0, N), 'nearer is louder');
  assert.ok(heard(r, 4, 0, N) > heard(r, 4, 1, N), 'a wall between dampens');
  assert.ok(heard(r, 4, 1, N) > heard(r, 4, 2, N), 'two walls more');
  assert.equal(heard(r, r * N.hearing + 0.1, 0, N), 0, 'beyond the reach: nothing');
  assert.ok(heard(r, r * N.hearing + 1, 0, H) > 0, 'hard hears what normal does not');
  assert.equal(heard(T.noise.walk, 6, 0, N), 0, 'soft steps 6 m away go unheard on normal');
  assert.equal(heard(0, 0.5, 0, H), 0, 'crouching right beside him');
});

test('sight: a cone, the flashlight shows you from far, the dark hides you, a locker and deep water hide you completely', () => {
  const me = { x: 0, y: 0, z: 0 }, north = 0;     // facing -z
  const at = (z, o) => you({ z, ...o });
  assert.ok(sightRange(0, true, N) > sightRange(1, false, N), 'the flashlight beats daylight');
  assert.ok(sightRange(1, false, N) > sightRange(0, false, N), 'daylight beats the dark');
  assert.ok(sees(me, north, at(-15, { flashlight: true }), N) > 0, 'flashlight on, 15 m ahead: seen');
  assert.equal(sees(me, north, at(-15), N), -1, 'flashlight off in the dark, 15 m ahead: not seen');
  assert.ok(sees(me, north, at(-3), N) > 0, 'in the dark 3 m ahead: seen');
  const day = sightRange(1, false, N);
  assert.ok(sees(me, north, at(-(day - 0.5), { light: 1 }), N) > 0, 'standing in daylight, near the edge of his sight: seen');
  assert.equal(sees(me, north, at(-(day - 0.5), { light: 1, crouched: true }), N), -1, '...crouched there: not seen');
  assert.equal(sees(me, north, at(15, { flashlight: true }), N), -1, 'behind him: not seen');
  assert.ok(sees(me, north, at(2, {}), N) > 0, 'right behind him, in his lantern light: seen');
  assert.equal(sees(me, north, at(-3, { hidden: true, flashlight: true }), N), -1, 'in a locker: never');
  assert.equal(sees(me, north, at(-1, { submerged: true }), N), -1, 'under water: never');
  assert.equal(sees(me, north, at(-3), N, () => false), -1, 'a wall between');
  assert.ok(sees(me, north, at(-0.5 - sightRange(0, true, N), { flashlight: true }), H) > 0, 'hard sees further');
  assert.equal(sees(me, north, at(-3), null), -1, 'no level: no Attendant');
});

test('route: links, the shortest walk, unknown points are refused', () => {
  const nav = makeNav(ROUTE);
  const p = findPath(nav, nav.nodes.get('nw'), nav.nodes.get('se'));
  assert.deepEqual(p.map((n) => n.id), ['nw', 'mid', 'se'], 'the short cut through the middle');
  assert.deepEqual(findPath(nav, nav.nodes.get('ne'), nav.nodes.get('sw')).length, 3);
  assert.throws(() => makeNav({ points: [{ id: 'a', pos: [0, 0, 0], links: ['b'] }] }), /unknown/);
  assert.throws(() => new AttendantBrain({ route: ROUTE, level: N, start: 'nowhere' }), /unknown/);
});

test('patrol: he walks his round in order, at his walking speed, and stands a while where the route says', () => {
  const b = brain(N, 'nw'), s = world(you({ x: 100, z: 100 }));     // you are far away
  const r = run(b, 3 + 20 / N.walk + 1, s);
  const arrived = r.events.filter((e) => e.type === 'arrive').map((e) => e.id);
  assert.deepEqual(arrived, ['nw', 'ne'], 'stood at nw, then walked to ne');
  assert.equal(b.state, 'patrol');
  const r2 = run(b, 40 / N.walk + 2, s);
  assert.deepEqual(r2.events.filter((e) => e.type === 'arrive').map((e) => e.id), ['se', 'sw']);
  assert.ok(b.tension < 0.05, 'no drone on his quiet round');
});

test('a run he hears: he stops to listen (the warning), comes to look, searches, gives up and goes back', () => {
  const b = brain(N, 'mid'), P = you({ x: 6, z: 0, speed: 5.8, sprinting: true });
  b.yaw = 0;                                     // facing north: you are to his side, in the dark
  const s = world(P);
  const first = run(b, 0.5, s);
  assert.equal(first.states[0], 'listen', 'a run 6 m away: he stops and listens first');
  // you stop and crouch down behind a wall (he can no longer see or hear you)
  P.speed = 0; P.sprinting = false; P.x = 30; P.z = 30;
  const r = run(b, N.listen + 10, s);
  assert.ok(r.states.includes('investigate'), 'then he comes to look: ' + r.states);
  assert.ok(Math.hypot(b.memory.x - 6, b.memory.z) < 0.01, 'he remembers where he heard it');
  const r2 = run(b, N.search + 30, s);
  assert.ok(r2.events.some((e) => e.type === 'gaveUp'), 'he gives up after his search time');
  assert.ok(r2.states.includes('return') && r2.states.at(-1) === 'patrol', 'and goes back to his round: ' + r2.states);
});

test('a loud sound close by brings him at once, without the pause', () => {
  const b = brain(N, 'mid'), s = world(you({ x: 100, z: 100 }));
  run(b, 0.2, s);
  b.noise(eventNoise('splash', 1), 3, 0, 0);
  const r = run(b, 0.3, s);
  assert.equal(r.states[0], 'investigate');
});

test('crouching past him in the dark is silent', () => {
  const b = brain(N, 'mid'); b.yaw = 0;
  const P = you({ x: 4, z: 3, speed: 1.7, crouched: true });
  const r = run(b, 4, world(P), (t) => { P.x = 4 - t; });     // creeping past behind him
  assert.ok(!r.states.includes('listen') && !r.states.includes('investigate') && !r.states.includes('follow'), String(r.states));
});

test('a flashlight in his view: a short warning, then he follows, catches you gently, and leaves you alone afterwards', () => {
  const b = brain(N, 'mid'); b.yaw = 0;
  const P = you({ x: 0, z: -12, flashlight: true }), s = world(P);
  const r = run(b, N.notice + 0.5, s);
  assert.deepEqual(r.states.slice(0, 2), ['listen', 'follow'], 'listen (he looks), then follow');
  const r2 = run(b, 12 / N.follow + 2, s);
  assert.ok(r2.events.some((e) => e.type === 'caught'), 'he reaches you and takes your arm');
  assert.equal(b.state, 'escort');
  assert.ok(Math.hypot(b.pos.x - P.x, b.pos.z - P.z) <= T.catchDistance + 0.05);
  // the game fades out, wakes you on a bench and puts him back on his round
  b.release('se');
  assert.equal(b.state, 'return');
  P.x = 9; P.z = 8;                                   // right next to his route, flashlight on
  const r3 = run(b, Math.min(N.grace - 1, 5), s);
  assert.ok(!r3.states.includes('follow') && !r3.states.includes('listen'), 'grace: he pays no attention for a while ' + r3.states);
});

test('following: you dive under water, he loses you and goes to where he saw you last', () => {
  const b = brain(N, 'mid'); b.yaw = 0;
  const P = you({ x: 0, z: -8, flashlight: true }), s = world(P);
  run(b, N.notice + 0.4, s);
  assert.equal(b.state, 'follow');
  P.submerged = true; P.flashlight = false; P.z = -9;
  const r = run(b, N.loseSight + 0.5, s);
  assert.ok(r.states.includes('investigate'), String(r.states));
  assert.ok(Math.abs(b.memory.z + 8) < 1.2, 'the last place he saw you');
});

test('hiding in a locker he did not see: he searches the place, gives up and goes', () => {
  const b = brain(N, 'mid'); b.yaw = Math.PI;   // facing south, away from you
  const P = you({ x: 0, z: -5, speed: 5.8, sprinting: true }), s = world(P);
  run(b, 0.4, s);
  assert.equal(b.state, 'listen');
  P.speed = 0; P.sprinting = false; P.hidden = true; P.hideSpot = { x: 0, y: 0, z: -5.5 };
  const r = run(b, N.listen + N.search + 20, s);
  assert.ok(!r.states.includes('follow') && !r.events.some((e) => e.type === 'caught'), 'never found ' + r.states);
  assert.ok(r.events.some((e) => e.type === 'gaveUp'));
  assert.equal(b.state, 'patrol');
});

test('stepping into a locker while he watches: normal waits it out at the door, hard opens it', () => {
  for (const [L, opens] of [[N, false], [H, true]]) {
    const b = brain(L, 'mid'); b.yaw = 0;
    const P = you({ x: 0, z: -4, flashlight: true }), s = world(P);
    run(b, L.notice + 0.3, s);
    assert.equal(b.state, 'follow');
    P.hidden = true; P.hideSpot = { x: 0, y: 0, z: -4.4 }; P.flashlight = false;
    const r = run(b, L.search + 25, s);
    assert.equal(r.events.some((e) => e.type === 'openLocker'), opens, (opens ? 'hard opens it' : 'normal does not open it') + ' ' + r.states);
    assert.equal(r.events.some((e) => e.type === 'caught'), opens);
    if (!opens) assert.ok(r.events.some((e) => e.type === 'gaveUp'), 'normal gives up');
  }
});

test('he cannot reach you (deep water, a gallery): he stands at the nearest point and watches', () => {
  const b = brain(N, 'mid'); b.yaw = 0;
  const P = you({ x: 0, z: -9, flashlight: true });
  // no straight walk to where you are (you swim in the pool), only between route points
  const s = world(P, { canWalk: (a, c) => !(Math.abs(c.z + 9) < 0.01 && Math.abs(c.x) < 0.01) });
  const r = run(b, 12, s);
  assert.ok(r.states.includes('follow') && !r.events.some((e) => e.type === 'caught'), String(r.states));
  assert.ok(!b.reaches);
});

test('a wall in the way blocks his sight; through walls he hears less', () => {
  const b = brain(N, 'mid'); b.yaw = 0;
  const P = you({ x: 0, z: -10, flashlight: true });
  const r = run(b, 3, world(P, { clear: () => false }));
  assert.ok(!r.states.includes('follow'), 'not seen through a wall');
  const b2 = brain(H, 'mid');
  const P2 = you({ x: 7, z: 0, speed: 5.8, sprinting: true });
  const open = run(b2, 0.3, world(P2)).states;
  const b3 = brain(H, 'mid');
  const walled = run(b3, 0.3, world(P2, { walls: () => 2 })).states;
  assert.ok(open.length > 0 && walled.length === 0, `heard in the open (${open}), not through two walls (${walled})`);
});

test('the drone rises while he searches and follows, and falls again', () => {
  const b = brain(N, 'mid'); b.yaw = 0;
  const P = you({ x: 0, z: -6, flashlight: true }), s = world(P);
  run(b, 3, s, (t) => { if (b.state === 'follow') P.z = b.pos.z - 4; });
  assert.ok(b.tension > 0.6, 'following: ' + b.tension.toFixed(2));
  P.x = 200; P.flashlight = false;
  run(b, N.loseSight + N.search + 40, s);
  assert.equal(b.state, 'patrol');
  assert.ok(b.tension < 0.1, 'back on his round: ' + b.tension.toFixed(2));
});

test('without a level (spooky off) he does nothing at all', () => {
  const b = brain(null, 'nw');
  const r = run(b, 10, world(you({ x: -10, z: -9, flashlight: true, speed: 5.8, sprinting: true })));
  assert.equal(r.events.length, 0);
  assert.deepEqual([b.pos.x, b.pos.z], [-10, -10]);
});

test('switching the level while he runs takes effect at once', () => {
  const b = brain(N, 'nw');
  b.setLevel(H);
  assert.equal(b.L, H);
  run(b, 3.2 + 1, world(you({ x: 100, z: 100 })));
  assert.ok(b.pos.x > -10 + H.walk * 0.8 * 0.9, 'walks at the hard speed');
});
