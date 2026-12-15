import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Play } from '../../src/play/play.js';
import { createEvents } from '../../src/util.js';
import { TUNING } from '../../src/tuning.js';
import { storage } from '../../src/storage.js';

// The player's eyes are 1.62 m above the feet; most tests stand at the origin facing north (-z).
const EYE = 1.62, DT = 1 / 60;
const ballGeo = new THREE.SphereGeometry(0.2, 8, 6), coinGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.01, 8);

function bvh(geo) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...geo.toNonIndexed().attributes.position.array], 3));
  return new MeshBVH(g);
}

// A fake game, just enough for Play: a 20 x 20 m floor at y = 0, and a 0.4 m wall east of the
// start (x = 2 .. 2.4), as two separate collision meshes. ui, audio and events are recorded.
function fakeGame({ test: testMode = true, started = true } = {}) {
  const floor = bvh(new THREE.BoxGeometry(20, 1, 20).translate(0, -0.5, 0));
  const wall = bvh(new THREE.BoxGeometry(0.4, 4, 20).translate(2.2, 2, 0));
  const keys = new Set(), log = { prompts: [], toasts: [], sounds: [], refreshed: 0 };
  const zones = new Map([['hall', { name: 'hall' }], ['annex', { name: 'annex', title: 'the Annex' }]]);
  const world = {
    zones, current: zones.get('hall'), colliders: [floor, wall],
    refreshColliders() { log.refreshed++; this.colliders = [floor, wall, ...(zones.get('hall').extraColliders || [])]; },
  };
  const game = {
    test: testMode, started, paused: false, time: 0, canvas: {}, events: createEvents(),
    camera: new THREE.PerspectiveCamera(74, 16 / 9, 0.05, 200), world,
    water: { query() { return null; }, splash() {}, setLevel() {} },
    player: { position: new THREE.Vector3(), input: { held: (code) => keys.has(code), locked: true } },
    ui: { prompt: (t, p) => log.prompts.push([t, p]), toast: (t, s) => log.toasts.push([t, s]) },
    audio: { play: (name) => log.sounds.push(name), splash() {} },
  };
  stand(game, [0, 0, 0], [0, EYE, -5]);
  return { game, keys, log, floor, wall };
}

// Feet at `feet`, eyes 1.62 m above them, looking at `at`.
function stand(game, feet, at) {
  game.player.position.fromArray(feet);
  game.camera.position.set(feet[0], feet[1] + EYE, feet[2]);
  game.camera.lookAt(at[0], at[1], at[2]);
  game.camera.updateMatrixWorld();
}

function setup(opts) { const f = fakeGame(opts); f.play = new Play(f.game); return f; }
function step(f, seconds = DT, dt = DT) {
  const n = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < n; i++) { f.game.time += dt; f.play.update(dt); }
}
const lastPrompt = (f) => (f.log.prompts.length ? f.log.prompts[f.log.prompts.length - 1][0] : undefined);
const thing = (f, id, pos, extra = {}) => f.play.thing(Object.assign({ id, zone: 'hall', pos, prompt: () => ({ key: 'E', text: 'Use the ' + id }), use() {} }, extra));
const token = (f, id, pos, zone = 'hall') => f.play.token({ id, zone, pos, mesh: new THREE.Mesh(coinGeo) });
const ball = (f, id, pos, extra = {}) => f.play.carryable(Object.assign({ id, zone: 'hall', name: 'the beach ball', mesh: new THREE.Mesh(ballGeo), pos, body: { radius: 0.2 } }, extra));
const near = (a, b, eps = 1e-6) => a.distanceTo(b) < eps;

// ---------------------------------------------------------------- aiming
test('aiming: of the things in reach, the one nearest the middle of the screen wins', () => {
  const f = setup();
  const side = thing(f, 'side', [0.25, EYE, -1]);        // closer, but off to the side
  const middle = thing(f, 'middle', [0, EYE, -2.2]);     // farther, dead centre
  step(f);
  assert.equal(f.play.focus, middle);
  stand(f.game, [0, 0, 0], [0.25, EYE, -1]); step(f);
  assert.equal(f.play.focus, side, 'look straight at the near one and it wins');
  // two things both dead centre: the nearer one
  const g = setup();
  const a = thing(g, 'a', [0, EYE, -1]); thing(g, 'b', [0, EYE, -2]);
  step(g);
  assert.equal(g.play.focus, a);
});

test('aiming: ignores things behind the camera, beyond reach, or too far off centre', () => {
  const f = setup(), reach = TUNING.interact.reach;
  thing(f, 'behind', [0, EYE, 2]);
  thing(f, 'tooFar', [0, EYE, -(reach + 0.3 + 0.05)]);            // radius 0.3 extends the reach
  thing(f, 'offCentre', [0.6, EYE, -2]);                          // allowed: 0.6 * aimRadius + radius = 0.552
  step(f);
  assert.equal(f.play.focus, null);
  const edge = thing(f, 'atReach', [0, EYE, -(reach + 0.3 - 0.05)]);
  step(f);
  assert.equal(f.play.focus, edge);
  const g = setup();
  const justIn = thing(g, 'justIn', [0.5, EYE, -2]);
  step(g);
  assert.equal(g.play.focus, justIn);
});

test('aiming: only things of the current zone count (all of them when there is none)', () => {
  const f = setup();
  const other = thing(f, 'annexBell', [0, EYE, -2], { zone: 'annex' });
  step(f);
  assert.equal(f.play.focus, null);
  f.game.world.current = null; step(f);
  assert.equal(f.play.focus, other);
});

test('aiming: a wall in between hides a thing', () => {
  const f = setup();
  stand(f.game, [0, 0, 0], [5, EYE, 0]);                 // facing east: the wall is 2 m ahead
  const hidden = thing(f, 'behindWall', [2.7, EYE, 0], { radius: 0.2 });
  step(f);
  assert.equal(f.play.focus, null, 'the wall blocks the line of sight');
  f.game.world.colliders = [f.floor]; step(f);
  assert.equal(f.play.focus, hidden, 'without the wall it is seen');
});

test('aiming: a switch on the near face of a wall is seen (the wall behind it does not count)', () => {
  const f = setup();
  stand(f.game, [0, 0, 0], [5, EYE, 0]);
  const sw = thing(f, 'switch', [1.95, EYE, 0.3], { radius: 0.22 });
  step(f);
  assert.equal(f.play.focus, sw);
});

test('aiming: the handwheel on a shelf 20 degrees above the eyes, 1.5 m away, is aimed at (its top shows over the edge)', () => {
  const f = setup();
  const at = new THREE.Vector3(0, EYE, 0).addScaledVector(new THREE.Vector3(0, Math.sin(Math.PI / 9), -Math.cos(Math.PI / 9)), 1.5);
  f.game.world.colliders.push(bvh(new THREE.BoxGeometry(0.4, 0.05, 0.4).translate(at.x, at.y - 0.05 - 0.025, at.z)));
  stand(f.game, [0, 0, 0], at.toArray());
  const wheel = ball(f, 'hall.wheel', at.toArray(), { name: 'the red handwheel', reach: 0.24, body: { radius: 0.05 } });
  step(f);
  assert.equal(f.play.focus, wheel);
  f.play.press(); step(f, 0.5);
  assert.equal(f.play.carried, wheel);
});

test('aiming: a thing fully behind a wall is not aimed at, whatever its height', () => {
  const f = setup();
  for (const y of [EYE - 0.6, EYE, EYE + 0.6]) {
    stand(f.game, [0, 0, 0], [2.7, y, 0]);
    const t = thing(f, 'behind' + y, [2.7, y, 0], { radius: 0.2 });
    step(f);
    assert.equal(f.play.focus, null, `behind the 0.4 m wall at y = ${y.toFixed(2)}`);
    t.zone = 'annex';                                     // out of the way of the next one
  }
});

test('aiming: a thing\'s own solids (its riser, from solids()) do not hide it; they still hide things behind them', () => {
  const f = setup();
  const riser = f.play.solids('hall', [new THREE.BoxGeometry(0.3, 1.2, 0.3).translate(0, 0.6, -1.5)]);   // y 0 .. 1.2
  assert.ok(riser && typeof riser.raycastFirst === 'function', 'solids() returns the collider');
  const pos = [0, 0.9, -1.5];                                   // 30 cm down inside the riser
  stand(f.game, [0, 0, 0], pos);
  const bare = thing(f, 'bare', pos, { radius: 0.15 });
  step(f);
  assert.equal(f.play.focus, null, 'without `own` the riser hides what sits in it');
  bare.zone = 'annex';
  const valve = thing(f, 'valve', pos, { radius: 0.15, own: [riser] });
  step(f);
  assert.equal(f.play.focus, valve);
  valve.zone = 'annex';
  stand(f.game, [0, 0, 0], [0, 0.3, -2.2]);
  thing(f, 'behindRiser', [0, 0.3, -2.2], { radius: 0.1 });
  step(f);
  assert.equal(f.play.focus, null, 'something else behind the riser is hidden by it');
});

// A thing under a slab (a bench seat, a shelf, a lid) seen from above: every line from the eye to
// any part of it goes through the slab, even though the slab is only 5 cm above its top.
test('aiming: a thing under a slab, seen from above at 45 degrees, is not aimed at', () => {
  const f = setup();
  const pos = [0, EYE - 1.0, -1.0], r = 0.15;
  f.game.world.colliders.push(bvh(new THREE.BoxGeometry(1, 0.02, 1).translate(0, pos[1] + r + 0.05 + 0.01, -1.0)));
  stand(f.game, [0, 0, 0], pos);
  const t = thing(f, 'underSlab', pos, { radius: r });
  step(f);
  assert.equal(f.play.focus, null, 'seen through the slab');
  f.game.world.colliders.pop(); step(f);
  assert.equal(f.play.focus, t, 'without the slab it is seen');
});

test('aiming: a switch on the far side of a 2 cm partition is not aimed at from the near side', () => {
  const f = setup();
  f.game.world.colliders.push(bvh(new THREE.BoxGeometry(2, 3, 0.02).translate(0, 1.5, -1.01)));   // z = -1.00 .. -1.02
  const sw = thing(f, 'farSwitch', [0, EYE, -1.07], { radius: 0.22 });
  step(f);
  assert.equal(f.play.focus, null, 'used through the partition');
  stand(f.game, [0, 0, -2.5], [0, EYE, -1.07]); step(f);
  assert.equal(f.play.focus, sw, 'from its own side it is');
});

test('aiming and E do nothing while paused, or before the game has started outside test mode', () => {
  const f = setup(); let used = 0;
  thing(f, 'bell', [0, EYE, -2], { use: () => used++ });
  step(f);
  f.game.paused = true; f.play.press(); step(f);
  assert.equal(used, 0); assert.equal(f.play.focus, null);
  f.game.paused = false; f.game.started = false; step(f);
  f.play.press();
  assert.equal(used, 1, 'test mode works before the start');
  f.game.test = false; step(f);
  assert.equal(f.play.focus, null);
  f.play.press();
  assert.equal(used, 1);
});

// ---------------------------------------------------------------- prompts
test('prompt: a thing shows its text; hold things say "Hold E"; keyless text is shown as is; null hides it', () => {
  const f = setup();
  thing(f, 'bell', [0, EYE, -2], { prompt: () => ({ key: 'E', text: 'Ring the bell' }) });
  thing(f, 'valve', [-2, EYE, 0], { hold: 1.6, prompt: () => ({ key: 'E', text: 'Open the inlet valve' }) });
  thing(f, 'sign', [0, EYE, 2], { hold: 1.6, prompt: () => ({ text: 'The handwheel is missing' }) });
  thing(f, 'blank', [1.4, EYE, 1.4], { prompt: () => null });
  const at = (p) => { stand(f.game, [0, 0, 0], p); step(f); return lastPrompt(f); };
  assert.equal(at([0, EYE, -5]), 'E  Ring the bell');
  assert.equal(at([-5, EYE, 0]), 'Hold E  Open the inlet valve');
  assert.equal(at([0, EYE, 5]), 'The handwheel is missing');
  assert.equal(at([5, EYE, 5]), null);
});

test('prompt: tokens and carryables', () => {
  const f = setup();
  token(f, 'hall.t1', [0, 1.5, -1.5]);
  ball(f, 'hall.ball', [-1.8, 0.2, 0]);
  stand(f.game, [0, 0, 0], [0, 1.5, -1.5]); step(f);
  assert.equal(lastPrompt(f), 'E  Take the brass token');
  stand(f.game, [0, 0, 0], [-1.8, 0.2, 0]); step(f);
  assert.equal(lastPrompt(f), 'E  Pick up the beach ball');
});

test('prompt: while carrying: throw / put down on nothing; "use" on a thing that accepts the item', () => {
  const f = setup();
  const wheel = ball(f, 'hall.wheel', [-1.8, 0.2, 0], { name: 'the red handwheel' });
  thing(f, 'valve', [0, EYE, -2], { hold: 1.6, prompt: () => ({ key: 'E', text: 'Open the inlet valve' }), accepts: (c) => c === wheel, useWith() {} });
  thing(f, 'socket', [0, EYE, 2], { accepts: () => true, promptWith: (c) => ({ key: 'E', text: 'Fit ' + c.name }), useWith() {} });
  thing(f, 'bell', [1.4, EYE, 1.4], { prompt: () => ({ key: 'E', text: 'Ring the bell' }), accepts: () => false });
  const at = (p) => { stand(f.game, [0, 0, 0], p); step(f); return lastPrompt(f); };
  assert.equal(at([0, EYE, -5]), 'Hold E  Open the inlet valve', 'empty-handed: the normal hold prompt');
  f.play.pickUp(wheel);
  assert.equal(at([-5, EYE, -5]), 'Click  Throw      E  Put down');
  assert.equal(at([0, EYE, -5]), 'E  Use the red handwheel', 'a press, not a hold, to use the item');
  assert.equal(at([0, EYE, 5]), 'E  Fit the red handwheel');
  assert.equal(at([5, EYE, 5]), 'E  Ring the bell', 'a thing that does not accept it keeps its own prompt');
});

test('prompt: the UI is told only when the text or the progress changes', () => {
  const f = setup();
  thing(f, 'bell', [0, EYE, -2]);
  step(f, 0.5);
  assert.deepEqual(f.log.prompts, [['E  Use the bell', 0]]);
  stand(f.game, [0, 0, 0], [-5, EYE, 5]); step(f, 0.5);
  assert.deepEqual(f.log.prompts, [['E  Use the bell', 0], [null, 0]]);
});

// ---------------------------------------------------------------- E
test('E: uses the aimed thing (also through the "interact" event); nothing aimed does nothing', () => {
  const f = setup(); const calls = [];
  thing(f, 'bell', [0, EYE, -2], { use: (p) => calls.push(p) });
  step(f);
  f.play.press();
  f.game.events.emit('interact');
  assert.equal(calls.length, 2);
  assert.equal(calls[0], f.play);
  stand(f.game, [0, 0, 0], [0, EYE, 5]); step(f);
  assert.doesNotThrow(() => f.play.press());
  assert.equal(calls.length, 2);
});

test('E: a disabled thing refuses and is not used; without refuse() nothing happens', () => {
  const f = setup(); const calls = []; let open = false;
  thing(f, 'door', [0, EYE, -2], { enabled: () => open, refuse: () => calls.push('refuse'), use: () => calls.push('use') });
  thing(f, 'mute', [0, EYE, 2], { enabled: () => false, use: () => calls.push('mute') });
  step(f); f.play.press();
  assert.deepEqual(calls, ['refuse']);
  open = true; f.play.press();
  assert.deepEqual(calls, ['refuse', 'use']);
  stand(f.game, [0, 0, 0], [0, EYE, 5]); step(f);
  assert.doesNotThrow(() => f.play.press());
  assert.deepEqual(calls, ['refuse', 'use']);
});

test('E: a thing that accepts the carried item gets useWith(item, play), even while it is disabled', () => {
  const f = setup(); const calls = [];
  // near the hands, so picking them up without aiming does not leave them snagged far away
  const wheel = ball(f, 'hall.wheel', [0.4, 0.2, -1.0]);
  const other = ball(f, 'hall.ball', [-0.4, 0.2, -1.0]);
  thing(f, 'valve', [0, EYE, -2], {
    hold: 1.6, enabled: () => false, refuse: () => calls.push('refuse'), use: () => calls.push('use'),
    accepts: (c) => c === wheel, useWith: (c, p) => calls.push(['useWith', c.id, p === f.play]),
  });
  step(f); f.play.press();
  assert.deepEqual(calls, ['refuse'], 'empty-handed it is refused');
  f.play.pickUp(other); step(f); f.play.press();
  assert.deepEqual(calls, ['refuse', 'refuse'], 'the wrong item is refused too');
  f.play.drop(); f.play.pickUp(wheel); step(f); f.play.press();
  assert.deepEqual(calls, ['refuse', 'refuse', ['useWith', 'hall.wheel', true]]);
  assert.equal(f.play.holding, null, 'fitting is a press, not a hold');
});

test('E: a thing with nothing to say (prompt() is null) does not take the aim, unless it accepts what is carried', () => {
  const f = setup();
  const wheel = ball(f, 'hall.wheel', [0.4, 0.2, -1.0]);
  const other = ball(f, 'hall.ball', [-0.4, 0.2, -1.0]);
  let open = true; const calls = [];
  const valve = thing(f, 'valve', [0, EYE, -2], {
    prompt: () => (open ? null : { key: 'E', text: 'Turn the valve' }),
    use: () => calls.push('use'), accepts: (c) => c === wheel, useWith: () => calls.push('useWith'),
  });
  step(f);
  assert.equal(f.play.focus, null, 'quiet: not aimed at');
  f.play.press();
  assert.deepEqual(calls, []);
  open = false; step(f);
  assert.equal(f.play.focus, valve, 'it speaks again: aimed at');
  open = true;
  f.play.pickUp(other); step(f);
  assert.equal(f.play.focus, null);
  f.play.press();
  assert.equal(f.play.carried, null, 'E puts the ball down instead of pressing the quiet valve');
  f.play.pickUp(wheel); step(f);
  assert.equal(f.play.focus, valve, 'quiet, but it takes the wheel');
  f.play.press();
  assert.deepEqual(calls, ['useWith']);
});

test('E while carrying: on nothing puts the thing down; another carryable cannot be aimed at', () => {
  const f = setup(); const events = [];
  f.game.events.on('pickup', (id) => events.push(['pickup', id]));
  f.game.events.on('drop', (id) => events.push(['drop', id]));
  const a = ball(f, 'hall.a', [0, 0.2, -1.8]);
  ball(f, 'hall.b', [-1.8, 0.2, 0]);
  stand(f.game, [0, 0, 0], [0, 0.2, -1.8]); step(f);
  assert.equal(f.play.focus, a);
  f.play.press();
  assert.equal(f.play.carried, a); assert.equal(a.body.held, true);
  stand(f.game, [0, 0, 0], [-1.8, 0.2, 0]); step(f);
  assert.equal(f.play.focus, null, 'no aiming at a second ball while the hands are full');
  f.play.press();
  assert.equal(f.play.carried, null); assert.equal(a.body.held, false);
  assert.deepEqual(events, [['pickup', 'hall.a'], ['drop', 'hall.a']]);
});

test('use(id): uses a thing at once (a hold counts as done); disabled gives false; unknown id throws', () => {
  const f = setup(); const calls = []; let ok = false;
  thing(f, 'valve', [0, EYE, -2], { hold: 1.6, use: () => calls.push('valve') });
  thing(f, 'door', [0, EYE, 2], { enabled: () => ok, use: () => calls.push('door') });
  assert.equal(f.play.use('valve'), true);
  assert.equal(f.play.use('door'), false);
  ok = true;
  assert.equal(f.play.use('door'), true);
  assert.deepEqual(calls, ['valve', 'door']);
  assert.throws(() => f.play.use('nope'), /no thing nope/);
});

test('use(id) while carrying an accepted item: useWith runs and its result is returned', () => {
  const f = setup();
  const wheel = ball(f, 'hall.wheel', [-1.8, 0.2, 0]);
  thing(f, 'valve', [0, EYE, -2], { enabled: () => false, accepts: (c) => c === wheel, useWith: (c) => 'fitted ' + c.id });
  f.play.pickUp(wheel);
  assert.equal(f.play.use('valve'), 'fitted hall.wheel');
});

// ---------------------------------------------------------------- hold E
function holdSetup() {
  const f = setup(); f.used = 0; f.ks = [];
  f.valve = thing(f, 'valve', [0, EYE, -2], { hold: 1, prompt: () => ({ key: 'E', text: 'Open the valve' }), onHold: (k) => f.ks.push(k), use: () => f.used++ });
  step(f);
  return f;
}

test('hold E: used only after `hold` seconds of continuous holding, with progress shown meanwhile', () => {
  const f = holdSetup();
  f.keys.add('KeyE'); f.play.press();
  assert.equal(f.used, 0, 'a press only starts the hold');
  step(f, 0.75, 0.25);
  assert.equal(f.used, 0);
  assert.deepEqual(f.ks, [0.25, 0.5, 0.75]);
  assert.deepEqual(f.log.prompts.at(-1), ['Hold E  Open the valve', 0.75]);
  step(f, 0.25, 0.25);
  assert.equal(f.used, 1);
  assert.equal(f.ks.at(-1), 1);
  assert.equal(f.play.holding, null);
  assert.deepEqual(f.log.prompts.at(-1), ['Hold E  Open the valve', 0], 'progress bar gone');
  step(f, 1, 0.25);
  assert.equal(f.used, 1, 'keeping E down does not use it again');
});

test('hold E: letting go cancels (onHold(-1)), and the next press starts from zero', () => {
  const f = holdSetup();
  f.keys.add('KeyE'); f.play.press();
  step(f, 0.5, 0.25);
  f.keys.delete('KeyE'); step(f, 0.25, 0.25);
  assert.equal(f.ks.at(-1), -1);
  assert.equal(f.play.holding, null);
  f.keys.add('KeyE'); step(f, 1, 0.25);
  assert.equal(f.used, 0, 'E held down without a new press does nothing');
  f.play.press(); step(f, 0.75, 0.25);
  assert.equal(f.used, 0, 'the earlier half second is not counted');
  step(f, 0.25, 0.25);
  assert.equal(f.used, 1);
});

test('hold E: looking away cancels the hold', () => {
  const f = holdSetup();
  f.keys.add('KeyE'); f.play.press();
  step(f, 0.5, 0.25);
  stand(f.game, [0, 0, 0], [0, EYE, 5]); step(f, 0.25, 0.25);
  assert.equal(f.ks.at(-1), -1);
  assert.equal(f.play.holding, null);
  stand(f.game, [0, 0, 0], [0, EYE, -5]); step(f, 1, 0.25);
  assert.equal(f.used, 0);
});

// With no input.held() (a touch screen, a test driver) the key cannot be read: looking at the
// thing is what keeps the hold going.
test('hold E: with no way to read the keys, looking at the thing keeps the hold going', () => {
  const f = holdSetup();
  f.game.player.input = { locked: true };
  f.play.press();
  assert.doesNotThrow(() => step(f, 0.75, 0.25));
  assert.equal(f.used, 0, 'not before the hold time');
  step(f, 0.25, 0.25);
  assert.equal(f.used, 1, 'done after `hold` seconds');
  step(f, 1, 0.25);
  assert.equal(f.used, 1, 'and only once');
  // looking away still cancels
  f.play.press(); step(f, 0.5, 0.25);
  stand(f.game, [0, 0, 0], [0, EYE, 5]); step(f, 0.25, 0.25);
  assert.equal(f.ks.at(-1), -1);
  assert.equal(f.play.holding, null);
  stand(f.game, [0, 0, 0], [0, EYE, -5]); step(f, 1, 0.25);
  assert.equal(f.used, 1);
});

test('hold E: pressing again during a hold does not start it over', () => {
  const f = holdSetup();
  f.keys.add('KeyE'); f.play.press();
  step(f, 0.5, 0.25);
  f.play.press();                                       // key repeat, or a second tap
  step(f, 0.5, 0.25);
  assert.equal(f.used, 1, 'finished at 1 s after the first press');
});

test('hold E: pausing cancels the hold and hides the prompt', () => {
  const f = holdSetup();
  f.keys.add('KeyE'); f.play.press();
  step(f, 0.5, 0.25);
  f.game.events.emit('pause', true);
  assert.equal(f.play.holding, null);
  assert.equal(f.ks.at(-1), -1);
  assert.equal(lastPrompt(f), null);
});

// ---------------------------------------------------------------- tokens
test('tokens: E on an aimed token collects it; the toast counts per zone; the last one says so', () => {
  const f = setup(); const got = [];
  f.game.events.on('token', (e) => got.push(e));
  const t1 = token(f, 'hall.t1', [0, 1.5, -1.5]);
  token(f, 'hall.t2', [-1.5, 1.5, 0]);
  const a1 = token(f, 'annex.t1', [8, 1.5, 8], 'annex');
  stand(f.game, [0, 0, 0], [0, 1.5, -1.5]); step(f);
  assert.equal(f.play.focus, t1);
  f.play.press();
  assert.deepEqual(f.log.toasts, [['Brass token  1 / 2', 2.4]]);
  assert.deepEqual(got, [{ id: 'hall.t1', count: 1, total: 2 }]);
  assert.ok(f.log.sounds.includes('token'));
  stand(f.game, [0, 0, 0], [-1.5, 1.5, 0]); step(f); f.play.press();
  assert.deepEqual(f.log.toasts[1], ['Brass token  2 / 2   All of them here!', 4], 'a zone without a title');
  f.play.collect(a1);
  assert.deepEqual(f.log.toasts[2], ['Brass token  1 / 1   All of them in the Annex!', 4], 'counted in its own zone, named by its title');
  assert.equal(f.play.state.tokenCount(), 3);
});

test('tokens: a token is collected only once (one toast, one chime, one event)', () => {
  const f = setup(); const got = [];
  f.game.events.on('token', (e) => got.push(e));
  const t = token(f, 'hall.t1', [0, 1.5, -1.5]);
  token(f, 'hall.t2', [-1.5, 1.5, 0]);
  f.play.collect(t); f.play.collect(t);
  step(f, 1);
  f.play.collect(t);
  assert.equal(f.log.toasts.length, 1);
  assert.equal(got.length, 1);
  assert.equal(f.log.sounds.filter((s) => s === 'token').length, 1);
  assert.equal(f.play.state.tokenCount('hall.'), 1);
});

test('tokens: counted by the zone they were registered in, whatever their ids look like', () => {
  const f = setup();
  const a = token(f, 'coinA', [0, 1.5, -1.5]);              // id without the zone in front
  const b = token(f, 'annex.t9', [-1.5, 1.5, 0]);           // id that names another zone
  token(f, 'annex.t1', [8, 1.5, 8], 'annex');
  f.play.collect(a);
  assert.deepEqual(f.log.toasts.at(-1), ['Brass token  1 / 2', 2.4]);
  f.play.collect(b);
  assert.deepEqual(f.log.toasts.at(-1), ['Brass token  2 / 2   All of them here!', 4]);
});

test('tokens: walking into one collects it (near the eyes or the body); others stay', () => {
  const f = setup();
  stand(f.game, [0, 0, 0], [-5, EYE, 5]);
  const atEyes = token(f, 'hall.t1', [0, EYE, -0.5]);
  const atBody = token(f, 'hall.t2', [0.5, 0.9, 0]);
  const justOut = token(f, 'hall.t3', [0, 0.9, -0.85]);
  const far = token(f, 'hall.t4', [-3, 0.1, -3]);
  const onFloor = token(f, 'hall.t5', [0, 0.1, -2]);
  step(f);
  assert.ok(atEyes.got && atBody.got);
  assert.ok(!justOut.got && !far.got && !onFloor.got);
  assert.equal(f.play.state.tokenCount('hall.'), 2);
  // walking north over the one lying on the floor picks it up
  for (let z = 0; z > -2.5 && !onFloor.got; z -= TUNING.player.walkSpeed * DT) { stand(f.game, [0, 0, z], [0, EYE, z - 5]); step(f); }
  assert.ok(onFloor.got, 'a floor token is picked up by walking over it');
  assert.ok(Math.abs(f.game.player.position.z + 2) < 0.7, 'when the body reaches it: feet at z = ' + f.game.player.position.z.toFixed(2));
});

test('tokens: after the flourish the coin is hidden, and it can no longer be aimed at', () => {
  const f = setup();
  const glint = new THREE.Sprite(new THREE.SpriteMaterial());
  const t = f.play.token({ id: 'hall.t1', zone: 'hall', pos: [0, 1.5, -1.5], mesh: new THREE.Mesh(coinGeo), glint });
  stand(f.game, [0, 0, 0], [0, 1.5, -1.5]); step(f);
  f.play.press();
  const y0 = t.mesh.position.y;
  step(f, 0.2);
  assert.ok(t.mesh.visible && t.mesh.position.y > y0, 'it rises first');
  step(f, 0.4);
  assert.equal(t.mesh.visible, false);
  assert.equal(glint.visible, false);
  assert.equal(f.play.anims.length, 0, 'the flourish is over');
  assert.equal(f.play.focus, null);
});

test('tokens: one found in an earlier game starts hidden and still counts toward the total', () => {
  const f = setup();
  f.play.state.collectToken('hall.t1');
  const t1 = token(f, 'hall.t1', [0, 1.5, -1.5]);
  const t2 = token(f, 'hall.t2', [-1.5, 1.5, 0]);
  assert.equal(t1.got, true);
  assert.equal(t1.mesh.visible, false);
  stand(f.game, [0, 0, 0], [0, 1.5, -1.5]); step(f);
  assert.equal(f.play.focus, null);
  f.play.collect(t2);
  assert.deepEqual(f.log.toasts, [['Brass token  2 / 2   All of them here!', 4]]);
});

test('tokens: waiting tokens bob gently around their place and spin', () => {
  const f = setup();
  const t = token(f, 'hall.t1', [-2, 1, 2]);
  const ys = [], rots = [];
  for (let i = 0; i < 120; i++) { step(f); ys.push(t.mesh.position.y); rots.push(t.mesh.rotation.y); }
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.01, 'it bobs');
  assert.ok(ys.every((y) => Math.abs(y - 1) <= 0.025 + 1e-9), 'by at most 2.5 cm');
  assert.notEqual(rots[0], rots[119]);
  assert.ok(near(t.home, new THREE.Vector3(-2, 1, 2)));
});

// ---------------------------------------------------------------- carry, drop, throw
test('carry: E picks it up, then it follows the camera (in front, a little below the eyes)', () => {
  const f = setup(); const events = [];
  f.game.events.on('pickup', (id) => events.push(id));
  const c = ball(f, 'hall.ball', [0, 0.2, -1.8]);
  stand(f.game, [0, 0, 0], [0, 0.2, -1.8]); step(f);
  f.play.press();
  assert.equal(f.play.carried, c);
  assert.equal(c.body.held, true);
  assert.deepEqual(events, ['hall.ball']);
  const d = TUNING.interact.carryDistance + 0.2 * 0.5;
  stand(f.game, [0, 0, 0], [0, EYE, -5]); step(f, 1);
  assert.ok(near(c.body.pos, new THREE.Vector3(0, EYE - 0.22, -d), 0.01), 'in the hands: ' + c.body.pos.toArray());
  assert.ok(near(c.mesh.position, c.body.pos), 'the mesh is drawn where the body is');
  stand(f.game, [0, 0, 0], [-5, EYE, 0]); step(f, 1);
  assert.ok(near(c.body.pos, new THREE.Vector3(-d, EYE - 0.22, 0), 0.01), 'turned with the camera: ' + c.body.pos.toArray());
  assert.equal(f.play.carried, c, 'still carried after turning');
});

// Where a ball of radius r is held: in front of the eyes, a little below them.
const handsAt = (game, r = 0.2) => {
  const eye = game.camera.getWorldPosition(new THREE.Vector3()), dir = game.camera.getWorldDirection(new THREE.Vector3());
  return eye.addScaledVector(dir, TUNING.interact.carryDistance + r * 0.5).add(new THREE.Vector3(0, -0.22, 0));
};

test('carry: walking past a pillar, the ball comes along and never enters the pillar (60 frames a second)', () => {
  // A 0.4 m square pillar at x = 1.55 .. 1.95, z = 0.3 .. 0.7, right beside where the ball is held
  // when standing at x = 0.5 facing east. Walking south, the pillar passes between eyes and hands.
  const f = setup(), box = new THREE.Box3(new THREE.Vector3(1.55, 0, 0.3), new THREE.Vector3(1.95, 4, 0.7));
  f.game.world.colliders.push(bvh(new THREE.BoxGeometry(0.4, 4, 0.4).translate(1.75, 2, 0.5)));
  stand(f.game, [0.5, 0, 0], [5.5, EYE, 0]);
  const c = ball(f, 'hall.ball', [1.4, 1.4, -0.5]);   // in the air near the hands: picked up at once
  f.play.pickUp(c); step(f, 1);
  let closest = Infinity, at = null;
  for (let z = 0; z < 2.5; z += TUNING.player.walkSpeed * DT) {
    stand(f.game, [0.5, 0, z], [5.5, EYE, z]); step(f);
    const d = box.distanceToPoint(c.body.pos);
    if (d < closest) { closest = d; at = c.body.pos.clone(); }
  }
  step(f, 1);
  assert.ok(closest >= 0.2 - 0.005, `the ball came ${closest.toFixed(3)} m from the pillar (radius 0.2) at ${at.toArray().map((n) => n.toFixed(2))}`);
  assert.equal(f.play.carried, c, 'still in the hands');
  assert.ok(c.body.pos.distanceTo(handsAt(f.game)) < 0.05, 'back in the hands: ' + c.body.pos.toArray());
});

test('carry: a ball whose way to the hands is blocked is let go 1.6 m from them; with the way clear it comes along', () => {
  // A 2 cm partition at x = -0.32 .. -0.30, z = -2 .. -0.6, just west of the ball. The camera then
  // moves 1.9 m west in one frame (less than the 2 m that counts as a teleport). From the new place
  // the eyes see the hands clearly, but the ball's own way there crosses the partition.
  const run = (withWall) => {
    const f = setup(); let at = null;
    if (withWall) f.game.world.colliders.push(bvh(new THREE.BoxGeometry(0.02, 3, 1.4).translate(-0.31, 1.5, -1.3)));
    const c = ball(f, 'hall.ball', [0, EYE - 0.22, -1.25]);    // already in the hands
    f.game.events.on('drop', () => { at = c.body.pos.distanceTo(handsAt(f.game)); });
    f.play.pickUp(c); step(f, 0.5);
    stand(f.game, [-1.9, 0, 0], [-1.9, EYE, -5]); step(f);
    return { f, c, at };
  };
  const blocked = run(true);
  assert.equal(blocked.f.play.carried, null, 'let go');
  assert.ok(blocked.at > 1.6 && blocked.at < 1.9, 'when 1.6 m or more from the hands: ' + blocked.at);
  step(blocked.f, 2);
  assert.ok(blocked.c.body.pos.x > -0.3 + 0.2 - 0.005, 'and it stays on its own side of the partition: x = ' + blocked.c.body.pos.x);
  const clear = run(false);
  assert.equal(clear.f.play.carried, clear.c, 'with nothing in the way it is not dropped');
  step(clear.f, 1);
  assert.ok(clear.c.body.pos.distanceTo(handsAt(clear.f.game)) < 0.01, 'and catches up with the hands');
});

test('carry: walking into a wall does not push the carried ball into or through it (60 frames a second)', () => {
  const f = setup();
  stand(f.game, [0, 0, 0], [5, EYE, 0]);                 // facing east, the wall face is at x = 2.0
  const c = ball(f, 'hall.ball', [0.5, 0.2, 0.8]);
  f.play.pickUp(c); step(f, 1);
  // walk east at walking pace and stop with the body against the wall (eyes 0.3 m from it)
  let maxX = -Infinity, enteredAt = null;
  for (let x = 0; x <= 1.7 + 1e-9; x += TUNING.player.walkSpeed * DT) {
    stand(f.game, [x, 0, 0], [x + 5, EYE, 0]); step(f);
    maxX = Math.max(maxX, c.body.pos.x);
    if (enteredAt === null && c.body.pos.x > 1.81) enteredAt = x;
  }
  stand(f.game, [1.7, 0, 0], [6.7, EYE, 0]);
  for (let i = 0; i < 60; i++) { step(f); maxX = Math.max(maxX, c.body.pos.x); }
  assert.equal(f.play.carried, c, 'still in the hands');
  assert.ok(maxX < 2.0 - 0.2 + 0.01,
    `ball centre reached x = ${maxX.toFixed(3)} (it must stay below 1.8, the wall is x = 2.0 .. 2.4); ` +
    `it first entered the wall with the eyes at x = ${enteredAt === null ? '-' : enteredAt.toFixed(2)}`);
});

// Pressed up to a wall, the hands are pulled back towards the eyes; a big ball there would put the
// camera inside it (the screen fills with its inside). It is held lower instead.
test('carry: eyes 0.3 m from a wall, facing it: the held beach ball settles out of the eyes (30, 60, 144 fps)', () => {
  const r = 0.21, bad = [];
  for (const fps of [30, 60, 144]) {
    const f = setup(), dt = 1 / fps;
    stand(f.game, [1.7, 0, 0], [6.7, EYE, 0]);           // the wall face is at x = 2.0
    const c = ball(f, 'hall.beach', [1.45, 1.0, 0], { body: { radius: r } });
    f.play.pickUp(c); step(f, 1, dt);
    let minEye = Infinity, maxX = -Infinity;
    const eye = f.game.camera.position;
    for (let i = 0; i < fps; i++) { step(f, dt, dt); minEye = Math.min(minEye, c.body.pos.distanceTo(eye)); maxX = Math.max(maxX, c.body.pos.x); }
    assert.equal(f.play.carried, c, 'still in the hands at ' + fps + ' fps');
    assert.ok(maxX <= 2 - r + 0.005, `in the wall at ${fps} fps: x = ${maxX.toFixed(3)}`);
    if (minEye < r) bad.push(`${fps} fps: centre ${minEye.toFixed(3)} m from the eye`);
  }
  assert.deepEqual(bad, [], 'camera inside the ball');
});

test('drop: putting a ball down while standing close to a wall leaves it on your side (240 frames a second)', () => {
  // Eyes 0.4 m from the wall: the held ball is kept just short of the wall face, so it overlaps
  // the player's own body (0.3 m radius), which pushes it away once it is let go.
  const f = setup(); const dt = 1 / 240;
  stand(f.game, [1.6, 0, 0], [6.6, EYE, 0]);
  const c = ball(f, 'hall.ball', [1.6, 1.4, 0.7]);    // in the air near the hands: picked up at once
  f.play.pickUp(c); step(f, 1, dt);
  assert.ok(c.body.pos.x >= 1.70 && c.body.pos.x <= 1.805, 'held just short of the wall face: x = ' + c.body.pos.x);
  f.play.drop(); step(f, 2, dt);
  assert.ok(c.body.pos.x < 2.0 - 0.2 + 0.01, `after letting go it rests at x = ${c.body.pos.x.toFixed(3)}, inside the wall (x = 2.0 .. 2.4)`);
  assert.ok(c.body.pos.y < 0.25, 'and on the floor: y = ' + c.body.pos.y);
});

test('carry: something picked up at the edge of reach is not dropped at once, at 60, 144 or 240 frames a second', () => {
  // The handwheel (radius 0.05, reach 0.24) on a shelf up and ahead, 45 degrees above the eyes,
  // just inside reach. The first frame after E closes only part of the gap to the hands.
  const dropped = [];
  for (const fps of [60, 144, 240]) {
    const f = setup(), dt = 1 / fps;
    const up = new THREE.Vector3(0, 1, -1).normalize();
    const at = new THREE.Vector3(0, EYE, 0).addScaledVector(up, TUNING.interact.reach + 0.24 - 0.01);
    // a small bracket under it: a wide shelf would hide it from below (you cannot see what lies on top of a shelf over your head)
    f.game.world.colliders.push(bvh(new THREE.BoxGeometry(0.08, 0.05, 0.08).translate(at.x, at.y - 0.05 - 0.025, at.z)));
    stand(f.game, [0, 0, 0], at.toArray());
    const wheel = ball(f, 'hall.wheel', at.toArray(), { name: 'the red handwheel', reach: 0.24, body: { radius: 0.05 } });
    step(f, dt, dt);
    assert.equal(f.play.focus, wheel, 'aimed at ' + fps + ' fps');
    f.play.press();
    step(f, 0.5, dt);
    if (f.play.carried !== wheel) dropped.push(fps);
  }
  assert.deepEqual(dropped, [], `dropped right after being picked up at ${dropped.join(', ')} frames a second`);
});

test('carry: a camera jump of more than 2 m (respawn, teleport) brings the thing along', () => {
  const f = setup();
  const c = ball(f, 'hall.ball', [0, 0.2, -1.8]);
  f.play.pickUp(c); step(f, 1);
  stand(f.game, [0, 0, -8], [0, EYE, -13]); step(f);
  assert.equal(f.play.carried, c, 'not dropped');
  const d = TUNING.interact.carryDistance + 0.1;
  assert.ok(near(c.body.pos, new THREE.Vector3(0, EYE - 0.22, -8 - d), 1e-4), 'right in the hands: ' + c.body.pos.toArray());
  assert.equal(f.play.playerVel.length(), 0, 'a teleport is not a walking speed');
});

test('throw: the body flies where the camera looks, a little upward', () => {
  const f = setup(); const events = [];
  f.game.events.on('throw', (id) => events.push(id));
  const c = ball(f, 'hall.ball', [0, 0.2, -1.8]);
  f.play.pickUp(c); step(f, 0.5);
  f.play.throw();
  const S = TUNING.interact.throwSpeed;
  assert.ok(near(c.body.vel, new THREE.Vector3(0, 1.2, -S)), 'velocity ' + c.body.vel.toArray());
  assert.equal(f.play.carried, null);
  assert.equal(c.body.held, false);
  assert.deepEqual(events, ['hall.ball']);
  assert.ok(f.log.sounds.includes('throw'));
  const z0 = c.body.pos.z;
  step(f, 0.1);
  assert.ok(c.body.pos.z < z0 - 0.8, 'it flew north: ' + (c.body.pos.z - z0));
  f.play.throw();
  assert.deepEqual(events, ['hall.ball'], 'nothing in the hands: no throw');
});

test('throw: throwScale slows a heavy thing, and running adds to the throw', () => {
  const f = setup();
  const c = ball(f, 'hall.wheel', [0, 0.2, -1.8], { throwScale: 0.6 });
  f.play.pickUp(c); step(f, 0.5);
  for (let i = 1; i <= 10; i++) { stand(f.game, [i * 0.05, 0, 0], [i * 0.05, EYE, -5]); step(f); }   // 3 m/s east
  f.play.throw();
  const S = TUNING.interact.throwSpeed;
  assert.ok(near(c.body.vel, new THREE.Vector3(3 * 0.6, 1.2, -S * 0.6), 1e-6), 'velocity ' + c.body.vel.toArray());
});

test('drop: put down gently with some of the walking speed, and saved a few seconds later', () => {
  const f = setup(); const events = [];
  f.game.events.on('drop', (id) => events.push(id));
  const c = ball(f, 'hall.ball', [0, 0.2, -1.8]);
  f.play.pickUp(c); step(f, 0.5);
  for (let i = 1; i <= 10; i++) { stand(f.game, [i * 0.05, 0, 0], [i * 0.05, EYE, -5]); step(f); }
  f.play.drop();
  assert.ok(near(c.body.vel, new THREE.Vector3(1.8, 0, 0), 1e-6), 'velocity ' + c.body.vel.toArray());
  assert.equal(f.play.carried, null);
  assert.equal(c.body.held, false);
  assert.deepEqual(events, ['hall.ball']);
  assert.equal(f.play.saveIn, 3);
  f.play.drop();
  assert.deepEqual(events, ['hall.ball'], 'nothing in the hands: no drop');
});

test('consume: a used-up carryable loses its physics and its saved place, leaves the hands and cannot be aimed at', () => {
  const f = setup();
  const wheel = ball(f, 'hall.wheel', [0, 0.2, -1.8]);
  const other = ball(f, 'hall.ball', [-1.8, 0.2, 0]);
  const spare = ball(f, 'hall.spare', [1.2, 0.2, 1.2]);
  f.play.pickUp(wheel); step(f, 0.5);
  f.play.state.setItemPlace('hall.wheel', 'hall', [0, 0.2, -1.8]);      // as if it had been moved and saved
  f.play.consume(wheel);
  assert.equal(f.play.state.itemPlace('hall.wheel'), null, 'its saved place is forgotten');
  assert.equal(f.play.carried, null);
  assert.ok(!f.play.bodies.list.includes(wheel.body));
  assert.ok(!f.play.carryables.includes(wheel));
  wheel.mesh.position.set(5, 5, 5); step(f, 0.5);
  assert.deepEqual(wheel.mesh.position.toArray(), [5, 5, 5], 'its mesh is left to the zone (seated on the valve)');
  stand(f.game, [0, 0, 0], wheel.body.pos.toArray()); step(f);
  assert.equal(f.play.focus, null);
  f.play.pickUp(other);
  f.play.consume(spare);
  assert.equal(f.play.carried, other, 'consuming something else keeps the hands full');
  assert.doesNotThrow(() => f.play.consume(wheel), 'twice is harmless');
});

// ---------------------------------------------------------------- saving
test('saving: never in test mode (save(), the change timer, pausing), and an old save is not loaded', () => {
  const set0 = storage.set, writes = [];
  set0.call(storage, 'save', { v: 1, flags: { 'hall.lampsOn': true }, tokens: ['hall.t1'], items: {}, playTime: 50 });
  storage.set = (k, v) => { writes.push(k); return set0.call(storage, k, v); };
  try {
    const f = setup();
    assert.equal(f.play.state.flag('hall.lampsOn'), false);
    const t = token(f, 'hall.t1', [0, 1.5, -1.5]);
    assert.equal(t.got, false, 'every test starts from the beginning');
    f.play.collect(t);
    assert.ok(f.play.saveIn > 0, 'a change asks for a save');
    step(f, 1.5);
    f.game.events.emit('pause', true);
    assert.equal(f.play.save(), false);
    assert.deepEqual(writes, []);
  } finally { storage.set = set0; set0.call(storage, 'save', null); }
});

test('saving outside test mode: progress and moved items come back, each in its own zone only', () => {
  const set0 = storage.set, writes = [];
  set0.call(storage, 'save', { v: 1, flags: {}, tokens: ['hall.t1'], playTime: 3,
    items: { 'hall.ball': { zone: 'hall', pos: [1, 0.2, -1] }, 'hall.crate': { zone: 'annex', pos: [5, 5, 5] } } });
  storage.set = (k, v) => { writes.push([k, v]); return set0.call(storage, k, v); };
  try {
    const f = setup({ test: false });
    const t1 = token(f, 'hall.t1', [0, 1.5, -1.5]);
    assert.equal(t1.got, true);
    const b = ball(f, 'hall.ball', [-1.8, 0.2, 0]);
    assert.deepEqual(b.body.pos.toArray(), [1, 0.2, -1], 'starts where it was left');
    assert.deepEqual(b.body.home, [-1.8, 0.2, 0], 'falls back to its own place if lost');
    const crate = ball(f, 'hall.crate', [-1.8, 0.2, 1.5]);
    assert.deepEqual(crate.body.pos.toArray(), [-1.8, 0.2, 1.5], 'a place saved for another zone is ignored');
    const held = ball(f, 'hall.fresh', [0.4, 0.2, -1.0]);
    f.play.pickUp(held);
    b.body.pos.set(1.23456, 0.2, -1.00049);
    f.play.save();
    const [key, data] = writes.at(-1);
    assert.equal(key, 'save');
    assert.deepEqual(data.items['hall.ball'], { zone: 'hall', pos: [1.235, 0.2, -1] });
    assert.deepEqual(data.items['hall.fresh'], { zone: 'hall', pos: [0.4, 0.2, -1] }, 'the thing in the hands is saved where it is');
    assert.deepEqual(data.tokens, ['hall.t1']);
    // a change saves by itself a second later
    writes.length = 0;
    f.play.collect(token(f, 'hall.t2', [-1.5, 1.5, 0]));
    step(f, 0.5);
    assert.equal(writes.length, 0);
    step(f, 0.7);
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0][1].tokens, ['hall.t1', 'hall.t2']);
  } finally { storage.set = set0; set0.call(storage, 'save', null); }
});

// A change schedules a save; the save writes every carryable's place, which is a change again.
// Only real moves may count, or the game would save every second for ever.
test('saving outside test mode: a save does not schedule the next one when nothing moved', () => {
  const set0 = storage.set, writes = [];
  set0.call(storage, 'save', null);
  storage.set = (k, v) => { writes.push(k); return set0.call(storage, k, v); };
  try {
    const f = setup({ test: false });
    const changes = [], onChange = f.play.state.onChange;
    f.play.state.onChange = (kind, key, value) => { changes.push([kind, key]); onChange(kind, key, value); };
    ball(f, 'hall.a', [-1.8, 0.2, 0]);
    ball(f, 'hall.b', [1.2, 0.2, 1.2]);
    f.play.pickUp(ball(f, 'hall.held', [0.4, 0.2, -1.0]));
    step(f, 2);                                           // everything comes to rest, the held one in the hands
    writes.length = 0; changes.length = 0;
    f.play.collect(token(f, 'hall.t1', [-1.5, 1.5, 0]));
    step(f, 1.5);
    assert.equal(writes.length, 1, 'one save a second after the change');
    const afterFirst = changes.length;
    assert.ok(afterFirst >= 1);
    step(f, 6);
    assert.deepEqual(changes.slice(afterFirst), [], 'no change reported while nothing moves');
    assert.equal(writes.length, 1, 'and no further saves');
    f.play.save();
    assert.deepEqual(changes.slice(afterFirst), [], 'saving again with nothing moved changes nothing');
    assert.equal(f.play.saveIn, -1);
  } finally { storage.set = set0; set0.call(storage, 'save', null); }
});

// ---------------------------------------------------------------- zone setup
test('solids: extra collision shapes join the zone, refresh the colliders, and block the view', () => {
  const f = setup();
  const bell = thing(f, 'bell', [0, EYE, -2]);
  step(f);
  assert.equal(f.play.focus, bell);
  f.play.solids('hall', [new THREE.BoxGeometry(1, 3, 0.2).translate(0, 1.5, -1)]);          // indexed
  assert.equal(f.log.refreshed, 1);
  assert.equal(f.game.world.zones.get('hall').extraColliders.length, 1);
  step(f);
  assert.equal(f.play.focus, null, 'the new solid stands between eye and bell');
  f.play.solids('hall', [new THREE.BoxGeometry(0.2, 0.2, 0.2).toNonIndexed().translate(5, 0, 5), new THREE.BoxGeometry(0.2, 0.2, 0.2)]);
  assert.equal(f.game.world.zones.get('hall').extraColliders.length, 2);
  assert.equal(f.log.refreshed, 2);
});

test('addZone runs the zone setup with (play, zone, game)', () => {
  const f = setup(); const seen = [];
  f.play.addZone('hall', (...a) => seen.push(a));
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], f.play);
  assert.equal(seen[0][1], 'hall');
  assert.equal(seen[0][2], f.game);
});
