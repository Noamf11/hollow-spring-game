// Movement rules of the player (src/player/motor.js, the same code the game runs) and the
// player's wiring (keys, events, flashlight). Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Motor } from '../../src/player/motor.js';
import { Player } from '../../src/player/player.js';
import { TUNING } from '../../src/tuning.js';
import { createEvents } from '../../src/util.js';

const P = TUNING.player;

function world(boxes) {
  const parts = boxes.map(([x0, y0, z0, x1, y1, z1]) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed().attributes.position.array);
  const n = parts.reduce((a, p) => a + p.length, 0), arr = new Float32Array(n);
  let o = 0; for (const p of parts) { arr.set(p, o); o += p.length; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  return new MeshBVH(g);
}
const FLAT = world([[-30, -1, -30, 30, 0, 30]]);
// a 3 m high platform (top at y = 3) ending at z = 0, with the floor 3 m below beyond it
const LEDGE = world([[-30, -1, -30, 30, 0, 30], [-5, 0, 0, 5, 3, 10]]);

function standing(bvh, x = 0, y = 0, z = 0, yaw = 0) {
  const m = new Motor({ colliders: () => [bvh] });
  m.teleport(x, y, z, yaw);
  for (let i = 0; i < 5; i++) m.step(1 / 60, {});
  return m;
}

// Jump from flat ground holding Space, return how high the feet rose.
function jumpApex(dt, hold = Infinity) {
  const m = standing(FLAT);
  const y0 = m.position.y;
  let top = y0, t = 0;
  m.step(dt, { jump: true, jumpPressed: true });
  top = Math.max(top, m.position.y);
  for (let i = 0; i < 3 / dt; i++) { t += dt; m.step(dt, { jump: t < hold }); top = Math.max(top, m.position.y); }
  return { rise: top - y0, landed: m.grounded };
}

test('a full jump rises exactly jumpHeight (within 2 cm) at 60 and at 30 fps', () => {
  for (const dt of [1 / 60, 1 / 30]) {
    const { rise, landed } = jumpApex(dt);
    assert.ok(Math.abs(rise - P.jumpHeight) < 0.02, `dt ${dt.toFixed(4)}: rose ${rise.toFixed(4)} m, want ${P.jumpHeight}`);
    assert.ok(landed);
  }
});

test('letting go of jump early makes a lower hop (variable jump height)', () => {
  const full = jumpApex(1 / 60).rise, tap = jumpApex(1 / 60, 0.05).rise;
  assert.ok(tap < full * 0.6 && tap > 0.1, `tap ${tap.toFixed(3)} vs full ${full.toFixed(3)}`);
});

// Walk north off the platform edge at z = 0 and press jump `late` seconds after leaving it.
function walkOffAndJump(late) {
  const m = standing(LEDGE, 0, 3, 1.0, 0);
  let left = null;
  for (let i = 0; i < 120; i++) {
    const t = i / 60;
    const press = left !== null && t >= left + late && t < left + late + 1 / 60;
    m.step(1 / 60, { forward: 1, jump: press, jumpPressed: press });
    if (left === null && !m.grounded) left = t;
    if (press) return m.velocity.y > 0;
  }
  return false;
}

test('coyote time: a jump just after walking off an edge still counts, a late one does not', () => {
  assert.equal(walkOffAndJump(P.coyoteTime * 0.5), true, 'half the coyote time after leaving: jumps');
  assert.equal(walkOffAndJump(P.coyoteTime + 0.05), false, 'after the coyote time: falls');
});

// Fall from 1 m and press jump `early` seconds before touching down.
function bufferedJump(early) {
  // time to fall 1 m with the falling gravity
  const g = P.gravity * P.fallGravity, tFall = Math.sqrt(2 * 1 / g);
  const m = new Motor({ colliders: () => [FLAT] });
  m.teleport(0, 1, 0);
  const pressAt = tFall - early;
  let t = 0, jumped = false;
  for (let i = 0; i < 90; i++) {
    const press = t <= pressAt && t + 1 / 60 > pressAt;
    m.step(1 / 60, { jump: true, jumpPressed: press });
    t += 1 / 60;
    if (t > tFall + 0.02 && m.velocity.y > 1) { jumped = true; break; }
  }
  return jumped;
}

test('jump buffer: pressing jump just before landing jumps on landing, pressing too early does not', () => {
  assert.equal(bufferedJump(P.jumpBuffer * 0.5), true);
  assert.equal(bufferedJump(P.jumpBuffer + 0.08), false);
});

test('walk and sprint reach their speeds quickly, and friction stops you quickly', () => {
  const m = standing(FLAT);
  for (let i = 0; i < 30; i++) m.step(1 / 60, { forward: 1 });
  assert.ok(Math.abs(Math.hypot(m.velocity.x, m.velocity.z) - P.walkSpeed) < 1e-6);
  for (let i = 0; i < 30; i++) m.step(1 / 60, { forward: 1, sprint: true });
  assert.ok(Math.abs(Math.hypot(m.velocity.x, m.velocity.z) - P.sprintSpeed) < 1e-6);
  let n = 0;
  while (Math.hypot(m.velocity.x, m.velocity.z) > 0 && n < 120) { m.step(1 / 60, {}); n++; }
  assert.ok(n < 30, `stops within half a second (${n} frames)`);
});

test('a mantle climbs onto a 1.6 m block and ends standing on it', () => {
  const bvh = world([[-30, -1, -30, 30, 0, 30], [-2, 0, -5, 2, 1.6, -1]]);
  const m = standing(bvh, 0, 0, -0.6, 0);   // facing the block's face at z = -1
  m.step(1 / 60, { forward: 1, jump: true, jumpPressed: true });
  assert.equal(m.state, 'climb');
  for (let i = 0; i < 60; i++) m.step(1 / 60, { forward: 1 });
  assert.equal(m.state, 'walk');
  assert.ok(Math.abs(m.position.y - 1.6) < 0.01 && m.position.z < -1.3, `on top (${m.position.toArray().map((v) => v.toFixed(2))})`);
});

// Stand-in water: a pool over the whole test world, surface at y = 0, floor at y = -4.
function pool(surfaceY = 0) {
  return { query: (x, y, z) => ({ id: 'test', surfaceY, floorY: -4, depth: surfaceY - y, warm: false, current: [0, 0] }) };
}

test('swimming: you float with the eyes just above the water and bob gently', () => {
  const bvh = world([[-30, -5, -30, 30, -4, 30]]);
  const water = pool(0);
  const m = new Motor({ colliders: () => [bvh], water: () => water });
  m.teleport(0, -1, 0);
  for (let i = 0; i < 600; i++) m.step(1 / 60, {});   // 10 s doing nothing
  assert.equal(m.state, 'swim');
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 300; i++) { m.step(1 / 60, {}); const eye = m.position.y + m.eye; lo = Math.min(lo, eye); hi = Math.max(hi, eye); }
  assert.ok(lo > 0 && hi < 0.25, `eyes between ${lo.toFixed(3)} and ${hi.toFixed(3)} m above the surface`);
  assert.ok(hi - lo > 0.01 && hi - lo < 0.1, 'a gentle bob');
  assert.equal(m.breath, 1);
});

test('swimming: dive with C, breath runs out slowly, and out of air the body rises by itself', () => {
  const bvh = world([[-30, -9, -30, 30, -8, 30]]);
  const water = pool(0);
  const m = new Motor({ colliders: () => [bvh], water: () => water });
  m.teleport(0, -1.5, 0);
  for (let i = 0; i < 120; i++) m.step(1 / 60, { crouch: true });
  assert.ok(m.position.y < -3, `dived (feet at ${m.position.y.toFixed(2)})`);
  assert.ok(m.breath < 1 && m.breath > 0.9);
  m.breath = 0.002;
  const yBefore = m.position.y;
  for (let i = 0; i < 60; i++) m.step(1 / 60, { crouch: true });   // still pressing "down"
  assert.ok(m.position.y > yBefore + 0.5, 'out of air: pushed up even while pressing down');
  for (let i = 0; i < 600; i++) m.step(1 / 60, {});
  assert.ok(m.position.y + m.eye > 0 && m.breath > 0.99, 'back at the surface, breathing');
});

test('swimming: Space swims up but cannot lift you out of the water; walking into shallow water wades', () => {
  const bvh = world([[-30, -5, -30, 30, -4, 30]]);
  const water = pool(0);
  const m = new Motor({ colliders: () => [bvh], water: () => water });
  m.teleport(0, -3, 0);
  for (let i = 0; i < 300; i++) m.step(1 / 60, { jump: true });
  assert.ok(m.position.y + m.eye < 0.35, `eyes ${(m.position.y + m.eye).toFixed(2)} m above the water`);
  // wading: waist-deep water slows walking
  const shallow = pool(1.0), w = new Motor({ colliders: () => [FLAT], water: () => shallow });
  w.teleport(0, 0, 0);
  for (let i = 0; i < 60; i++) w.step(1 / 60, { forward: 1 });
  const v = Math.hypot(w.velocity.x, w.velocity.z);
  assert.equal(w.state, 'walk');
  assert.ok(v < P.walkSpeed * 0.75 && v > P.walkSpeed * P.wadeSlowdown * 0.95, `wading speed ${v.toFixed(2)}`);
});

test('falling into water splashes once, with strength from the speed', () => {
  const bvh = world([[-30, -5, -30, 30, -4, 30]]);
  const water = pool(0), splashes = [];
  const m = new Motor({ colliders: () => [bvh], water: () => water, on: (n, d) => { if (n === 'enterWater') splashes.push(d); } });
  m.teleport(0, 5, 0);
  for (let i = 0; i < 240; i++) m.step(1 / 60, {});
  assert.equal(splashes.length, 1);
  assert.ok(splashes[0].strength > 0.8 && Math.abs(splashes[0].y) < 1e-9);
});

// ------------------------------------------------------------------ the Player with a fake game
function fakeGame(bvh) {
  const calls = [];
  const rec = (name) => (...a) => calls.push([name, ...a]);
  const camera = new THREE.PerspectiveCamera(74, 16 / 9, 0.08, 3000); camera.rotation.order = 'YXZ';
  const scene = new THREE.Scene(); scene.add(camera);
  const zone = { name: 'test', bounds: new THREE.Box3(new THREE.Vector3(-30, -1, -30), new THREE.Vector3(30, 10, 30)), spawns: { start: { pos: [1, 0, 2], yaw: 0 } }, full: new THREE.Group() };
  const game = { camera, scene, events: createEvents(), settings: { sensitivity: 1, invertY: false, headBob: 1, fov: 74 }, time: 0,
    world: { colliders: [bvh], current: zone }, water: { query: () => null, splash: rec('water.splash') },
    audio: { footstep: rec('footstep'), land: rec('land'), splash: rec('audio.splash'), play: rec('play'), setUnderwater: rec('underwater') } };
  return { game, calls };
}

test('Player: keys drive the body, E and F fire their events, the flashlight light always exists', () => {
  const { game, calls } = fakeGame(FLAT);
  const p = new Player(game);
  const lightsBefore = [];
  game.scene.traverse((o) => { if (o.isLight) lightsBefore.push(o); });
  assert.equal(lightsBefore.length, 1, 'the flashlight is in the scene from the start');
  assert.equal(p.flashlight.light.intensity, 0);
  p.teleport([0, 0, 0], 0, 0); p.enabled = true;
  const seen = [];
  for (const e of ['interact', 'flashlight', 'jump', 'land']) game.events.on(e, (d) => seen.push([e, d]));
  p.input.key('KeyW', true);
  for (let i = 0; i < 60; i++) p.update(1 / 60);
  assert.ok(p.position.z < -2.5, 'W walks north');
  assert.ok(calls.some((c) => c[0] === 'footstep'), 'footsteps are heard');
  p.input.key('KeyW', false);
  p.input.key('KeyE', true); p.update(1 / 60); p.input.key('KeyE', false);
  p.input.key('KeyF', true); p.update(1 / 60); p.input.key('KeyF', false);
  for (let i = 0; i < 10; i++) p.update(1 / 60);
  assert.ok(seen.some((s) => s[0] === 'interact'));
  assert.ok(seen.some((s) => s[0] === 'flashlight' && s[1] === true));
  assert.ok(calls.some((c) => c[0] === 'play' && c[1] === 'click'));
  assert.equal(p.flashlight.on, true);
  assert.ok(Math.abs(p.flashlight.light.intensity - TUNING.flashlight.intensity) < 0.5);
  p.input.key('Space', true); p.update(1 / 60); p.input.key('Space', false);
  for (let i = 0; i < 90; i++) p.update(1 / 60);
  assert.ok(seen.some((s) => s[0] === 'jump'));
  assert.ok(seen.some((s) => s[0] === 'land' && s[1] > 0.2 && s[1] < 0.7), 'a normal jump lands with a medium impact');
  assert.ok(calls.some((c) => c[0] === 'land'));
});

test('Player: mouse look turns the view, pitch stops at 89 degrees, and the look ray points where the camera looks', () => {
  const { game } = fakeGame(FLAT);
  const p = new Player(game);
  p.teleport([0, 0, 0], 0, 0); p.enabled = true;
  const sens = P.mouseSensitivity;
  p.input.mouse(-(Math.PI / 2) / sens, 0); p.update(1 / 60);   // turn left 90 degrees: west
  assert.ok(Math.abs(p.yaw - Math.PI / 2) < 1e-6);
  p.input.mouse(0, -100000); p.update(1 / 60);
  assert.ok(Math.abs(p.pitch - 89 * Math.PI / 180) < 1e-9);
  p.input.mouse(0, 1e6 * 0 + (89 * Math.PI / 180) / sens); p.update(1 / 60);   // back to level
  for (let i = 0; i < 30; i++) p.update(1 / 60);
  const r = p.lookRay();
  assert.ok(r.dir.x < -0.99, `looking west (${r.dir.toArray().map((v) => v.toFixed(3))})`);
  assert.ok(Math.abs(r.origin.y - P.eyeHeight) < 0.05);
  game.settings.invertY = true;
  const before = p.pitch; p.input.mouse(0, 100); p.update(1 / 60);
  assert.ok(p.pitch > before, 'inverted: moving the mouse down looks up');
});

test('Player: falling out of the world puts you back at the start', () => {
  const { game } = fakeGame(world([[-1, -1, -1, 1, 0, 1]]));
  const p = new Player(game);
  let respawned = 0; game.events.on('respawn', () => respawned++);
  p.teleport([5, 0.5, 5], 0, 0); p.enabled = true;   // beside the tiny floor: nothing below
  for (let i = 0; i < 240; i++) p.update(1 / 60);
  assert.ok(respawned >= 1);
  assert.ok(p.position.y > -5.5);
});

// ------------------------------------------------------------------ fixes after the first review
test('Player: input that comes while someone else has the camera is dropped, not saved up', () => {
  for (const updatesWhileAway of [true, false]) {
    const { game } = fakeGame(FLAT);
    const p = new Player(game);
    p.teleport([0, 0, 0], 0, 0); p.enabled = true;
    for (let i = 0; i < 10; i++) p.update(1 / 60);
    const yaw0 = p.yaw;
    p.enabled = false;                        // a cutscene (or a debug camera) takes over
    for (let i = 0; i < 20; i++) p.input.mouse(40, 0);
    p.input.key('KeyF', true); p.input.key('KeyF', false);
    p.input.key('Space', true); p.input.key('Space', false);
    if (updatesWhileAway) for (let i = 0; i < 60; i++) p.update(1 / 60);   // main.js calls update every frame
    p.enabled = true;
    p.update(1 / 60);
    assert.equal(p.yaw, yaw0, 'the view did not jump');
    assert.equal(p.flashlight.on, false, 'no stale flashlight toggle');
    assert.ok(p.velocity.y <= 0 && p.state === 'walk', `no stale jump (${p.state}, vy ${p.velocity.y})`);
  }
  // the same with the free (debug) camera on, and a key held through it still counts as held
  const { game } = fakeGame(FLAT);
  const p = new Player(game);
  p.teleport([0, 0, 0], 0, 0); p.enabled = true; game.freeCam = true;
  p.input.key('KeyE', true);
  let used = 0; game.events.on('interact', () => used++);
  for (let i = 0; i < 5; i++) p.update(1 / 60);
  assert.equal(used, 0);
  assert.ok(p.input.held('KeyE'), 'E held under the debug camera is still held (hold-E things read it)');
  game.freeCam = false; p.update(1 / 60);
  assert.equal(used, 0, 'and it does not turn into a press later');
});

test('Player: a torch left on follows the camera while someone else holds it', () => {
  const { game } = fakeGame(FLAT);
  const p = new Player(game);
  p.teleport([0, 0, 0], 0, 0); p.enabled = true;
  p.input.key('KeyF', true); p.update(1 / 60); p.input.key('KeyF', false);
  p.enabled = false;
  game.camera.position.set(10, 3, -7); game.camera.rotation.set(0, 1, 0);
  for (let i = 0; i < 30; i++) p.update(1 / 60);
  assert.ok(p.flashlight.light.position.distanceTo(game.camera.position) < 0.5, 'the light is in the hand at the camera');
  assert.ok(p.flashlight.light.intensity > 1);
});

test('crouching eases in and out: soft start, soft stop, the eye never jumps', () => {
  const m = standing(FLAT);
  const eyes = [m.eye];
  for (let i = 0; i < 20; i++) { m.step(1 / 60, { crouch: true }); eyes.push(m.eye); }
  const d = eyes.slice(1).map((e, i) => eyes[i] - e);
  const max = Math.max(...d);
  assert.ok(Math.abs(eyes[eyes.length - 1] - P.crouchEye) < 1e-9, 'ends at the crouching eye height');
  assert.ok(d[0] < max * 0.4, `soft start (first step ${d[0].toFixed(4)} m, biggest ${max.toFixed(4)} m)`);
  const last = d.filter((x) => x > 1e-9).pop();
  assert.ok(last < max * 0.4, `soft stop (last step ${last.toFixed(4)} m)`);
  assert.ok(max < 0.11, 'no jump of the eye');
});

test('the water is asked at most twice per frame', () => {
  for (const startY of [0, -2]) {
    const bvh = world([[-30, -5, -30, 30, -4, 30]]);
    let n = 0;
    const water = { query: (x, y, z) => { n++; return { id: 't', surfaceY: 0, floorY: -4, depth: -y, warm: false, current: [0, 0] }; } };
    const m = new Motor({ colliders: () => [bvh], water: () => water });
    m.teleport(0, startY, 0);
    for (let i = 0; i < 60; i++) m.step(1 / 60, { forward: 1 });
    n = 0;
    for (let i = 0; i < 60; i++) m.step(1 / 60, { forward: 1 });
    assert.ok(n <= 120, `${n} questions in 60 frames (${m.state})`);
  }
});

test('the sprint field of view stays wide through a sprint-jump', async () => {
  const { View } = await import('../../src/player/view.js');
  const m = standing(FLAT), v = new View(), cam = new THREE.PerspectiveCamera(74, 1, 0.1, 100);
  const s = { fov: 74, headBob: 1 };
  for (let i = 0; i < 90; i++) { m.step(1 / 60, { forward: 1, sprint: true }); v.update(1 / 60, m, cam, s); }
  const sprinting = cam.fov;
  assert.ok(sprinting > 74 + P.sprintFov * 0.9, `sprinting: ${sprinting.toFixed(2)}`);
  let lo = Infinity;
  m.step(1 / 60, { forward: 1, sprint: true, jump: true, jumpPressed: true }); v.update(1 / 60, m, cam, s);
  for (let i = 0; i < 80; i++) { m.step(1 / 60, { forward: 1, sprint: true, jump: true }); v.update(1 / 60, m, cam, s); lo = Math.min(lo, cam.fov); }
  assert.ok(sprinting - lo < 0.3, `no zoom-in mid-air (lowest ${lo.toFixed(2)})`);
  // walking off a sprint: it eases back
  for (let i = 0; i < 90; i++) { m.step(1 / 60, { forward: 1 }); v.update(1 / 60, m, cam, s); }
  assert.ok(cam.fov < 74.3);
});

test('the flashlight has its beam pattern from the start: a hot core, a dim edge', async () => {
  const { beamPattern } = await import('../../src/player/flashlight.js');
  const { game } = fakeGame(FLAT);
  const p = new Player(game), L = p.flashlight.light;
  assert.ok(L.map && L.map.isDataTexture, 'light.map (the cookie) is set in the constructor');
  assert.ok(L.castShadow, 'three.js uses light.map only on a light with shadows');
  const at = (r) => beamPattern(r, 0.3).v;
  assert.ok(at(0) > 0.95 && at(0.5) < 0.3 && at(0.95) < 0.06, `core ${at(0).toFixed(2)}, half ${at(0.5).toFixed(2)}, edge ${at(0.95).toFixed(3)}`);
  let prev = at(0); for (let r = 0.02; r < 0.2; r += 0.02) { assert.ok(at(r) < prev, 'the core fades out, no flat disc'); prev = at(r); }
  assert.ok(L.userData.hazeAngle < L.angle, 'only the core lights the haze');
});

test('pointer lock refused in a sandbox: asked once, never again; other refusals retry a little, then wait', async () => {
  const { Input } = await import('../../src/player/input.js');
  const mk = (message) => {
    const el = { calls: 0, requestPointerLock() { this.calls++; return Promise.reject(Object.assign(new Error(message), { name: 'SecurityError' })); } };
    return { el, inp: new Input({ started: true, paused: false, canvas: el }) };
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const a = mk("Blocked pointer lock on an element because the element's frame is sandboxed and the 'allow-pointer-lock' permission is not set.");
  a.inp.lock(); await tick();
  assert.ok(a.inp.lockFailed && a.inp.lockBlocked);
  for (let i = 0; i < 3; i++) { a.inp.lock(); await tick(); }
  assert.equal(a.el.calls, 1, 'the browser was asked once');
  assert.equal(a.inp._autoRetry(), false);
  const b = mk('The user has exited the lock before this request was completed.');
  b.inp.lock(); await tick();
  assert.ok(b.inp.lockFailed && !b.inp.lockBlocked, 'a passing refusal');
  b.inp._lastTry = -Infinity; assert.equal(b.inp._autoRetry(), true, 'a later click may try again');
  b.inp.lock(); await tick();
  b.inp._lastTry = -Infinity; assert.equal(b.inp._autoRetry(), false, 'but not after two refusals in a row');
  b.inp.lock(); await tick();
  assert.equal(b.el.calls, 3, 'resuming from the menu (an explicit lock()) still asks');
});

// A climb moves the body as an animation, without collision: these watch every frame of it.
function climbOverlap(bvh, z, frames = 70) {
  const m = standing(bvh, 0, 0, z, 0);
  let deepest = 0, climbed = false;
  for (let i = 0; i < frames; i++) {
    m.step(1 / 60, { forward: 1, jump: i === 20, jumpPressed: i === 20 });
    if (m.state === 'climb') { climbed = true; deepest = Math.max(deepest, m.body.penetration()); }
  }
  return { m, climbed, deepest };
}

test('vaulting a railing: the body never dips into the rail on the way over', () => {
  // a 1 m railing with a 15 cm wide top, across the room at z = -1, the same floor on both sides
  // (without the care taken in motor.js the body sank 3.4 cm into this one)
  const { m, climbed, deepest } = climbOverlap(world([[-30, -1, -30, 30, 0, 30], [-3, 0, -1.15, 3, 1.0, -1]]), 0);
  assert.ok(climbed && m.climb === null && m.position.z < -1.15, `went over (${m.position.toArray().map((v) => v.toFixed(2))})`);
  assert.ok(deepest < 0.006, `deepest overlap ${deepest.toFixed(4)} m`);
});

test('climbing a ledge with a lip under its edge: the body leans back instead of grazing it', () => {
  // a 2 m ledge whose face is at z = -1, with a 6 cm lip sticking out just under its top
  const { m, climbed, deepest } = climbOverlap(world([[-30, -1, -30, 30, 0, 30], [-3, 0, -5, 3, 2.0, -1], [-3, 1.85, -1, 3, 2.0, -0.94]]), -0.2);
  assert.ok(climbed && Math.abs(m.position.y - 2.0) < 0.01, `on top (${m.position.toArray().map((v) => v.toFixed(2))})`);
  assert.ok(deepest < 0.006, `deepest overlap ${deepest.toFixed(4)} m`);
});

// A dry pool for the ladder: the deck (top y = 0) west of x = 0, the pool floor 1.6 m down east
// of it, and a ladder on the pool's wall, as poolLadder (src/world/kit/props.js) registers it.
const POOLW = world([[-10, -1, -10, 0, 0, 10], [0, -2.6, -10, 10, -1.6, 10]]);
const RUNGS = { id: 'test', x: 0.25, z: 0, y0: -1.6, y1: 0, nx: 1, nz: 0, w: 0.25 };
function onPoolFloor(x, y, yaw) {
  const m = new Motor({ colliders: () => [POOLW], ladders: () => [RUNGS] });
  m.teleport(x, y, 0, yaw);
  for (let i = 0; i < 5; i++) m.step(1 / 60, {});
  return m;
}

test('a ladder: walk into it, climb it, and come out on the deck at the top', () => {
  const m = onPoolFloor(1.2, -1.6, Math.PI / 2);   // facing west, at the ladder
  const states = new Set();
  for (let i = 0; i < 6 * 60 && !(states.has('climb') && m.state === 'walk'); i++) { m.step(1 / 60, { forward: 1 }); states.add(m.state); }
  assert.ok(states.has('ladder'), [...states].join());
  assert.ok(states.has('climb'), 'over the edge with the ledge climb: ' + [...states].join());
  assert.ok(Math.abs(m.position.y) < 0.05 && m.position.x < 0, `on the deck: ${m.position.toArray().map((v) => v.toFixed(2))}`);
});

test('a ladder: crouch at its head to take it, look down and go down, let go at the foot; Space pushes off', () => {
  const m = onPoolFloor(-0.3, 0, -Math.PI / 2);   // on the deck, facing east over the ladder
  m.step(1 / 60, { crouch: true });
  assert.equal(m.state, 'ladder');
  assert.ok(m.position.y < -0.3 && m.position.x > 0.25, `hanging on it: ${m.position.toArray().map((v) => v.toFixed(2))}`);
  m.pitch = -0.8;
  let t = 0;
  while (m.state === 'ladder' && t < 5) { m.step(1 / 60, { forward: 1 }); t += 1 / 60; }
  assert.ok(m.state !== 'ladder' && Math.abs(m.position.y + 1.6) < 0.05, `off at the foot after ${t.toFixed(2)} s: ${m.state} ${m.position.y.toFixed(2)}`);
  // turn round to the rungs, up again a little, then Space
  m.pitch = 0; m.yaw = Math.PI / 2;
  for (let i = 0; i < 20; i++) m.step(1 / 60, { forward: 1 });
  assert.equal(m.state, 'ladder');
  m.step(1 / 60, { jump: true, jumpPressed: true });
  assert.ok(m.state !== 'ladder' && m.velocity.x > 1, `pushed off: ${m.state} vx ${m.velocity.x.toFixed(2)}`);
});
