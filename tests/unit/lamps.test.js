import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Lamps } from '../../src/engine/lamps.js';

const DT = 1 / 60;
const offMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
const globe = new THREE.SphereGeometry(0.24, 8, 6);

// A fake game, just enough for Lamps. No renderer: the shader warm-up (_precompile) is skipped.
function fakeGame(count = 3) {
  const requests = [];
  const game = {
    Q: { lamps: count }, scene: new THREE.Scene(), time: 0,
    camera: new THREE.PerspectiveCamera(70, 1, 0.1, 100),
    mats: { lampOn: new THREE.MeshStandardMaterial({ emissive: 0xffc36a }) },
    world: { zones: new Map() },
    gi: { request: (name) => requests.push({ name, time: game.time }) },
  };
  game.camera.position.set(0, 1.6, 0);
  const lamps = new Lamps(game);
  return { game, lamps, requests };
}

// A zone with lamps as b.lamp() makes them; each spec: { pos, power, range, group, color, on }.
// The globes hang in the zone's group, which the world hides when the zone is not drawn.
function addZone({ game, lamps }, name, specs) {
  const group = new THREE.Group(); game.scene.add(group);
  const z = {
    name, group,
    lamps: specs.map((s) => {
      const mesh = new THREE.Mesh(globe, offMat); mesh.position.fromArray(s.pos); group.add(mesh);
      return { pos: mesh.position.clone(), mesh, color: new THREE.Color(s.color ?? 0xffc98a), power: s.power ?? 34, range: s.range ?? 16, group: s.group ?? 'main', on: !!s.on, level: 0 };
    }),
  };
  game.world.zones.set(name, z);
  lamps.addZone(z);
  return z;
}

// n lamps in a row along x, 3 m up
const row = (n, x0 = 0, dx = 2, extra = {}) => Array.from({ length: n }, (_, i) => Object.assign({ pos: [x0 + i * dx, 3, 0] }, extra));
function run({ game, lamps }, seconds, dt = DT, each = null) {
  const n = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < n; i++) { game.time += dt; lamps.update(dt); if (each) each(); }
}
const lit = (lamps) => lamps.lights.filter((L) => L.intensity > 0);
const litX = (lamps) => lit(lamps).map((L) => L.position.x).sort((a, b) => a - b);
const countLights = (scene) => { let n = 0; scene.traverse((o) => { if (o.isPointLight) n++; }); return n; };

test('a fixed pool of Q.lamps point lights: the count never changes, whatever is switched', () => {
  const f = fakeGame(3), { game, lamps } = f;
  const pool = [...lamps.lights];
  assert.equal(pool.length, 3);
  assert.equal(countLights(game.scene), 3);
  assert.ok(pool.every((L) => L.intensity === 0 && L.castShadow === false), 'dark until a lamp needs one');
  addZone(f, 'hall', row(5)); addZone(f, 'annex', row(2, 40));
  lamps.set('hall', null, true, { from: [0, 3, 0] }); run(f, 1);
  lamps.set('annex', null, true, { instant: true }); run(f, 0.5);
  lamps.set('hall', null, false); run(f, 1);
  lamps.set('annex', 'main', false, { instant: true }); run(f, 0.1);
  assert.equal(countLights(game.scene), 3);
  assert.equal(lamps.lights.length, 3);
  pool.forEach((L, i) => assert.equal(lamps.lights[i], L, 'the very same light objects'));
});

test('lights with nothing to show get intensity 0', () => {
  const f = fakeGame(3), { lamps } = f;
  run(f, 0.1);
  assert.equal(lit(lamps).length, 0, 'no lamps at all');
  addZone(f, 'hall', [{ pos: [0, 3, 0] }, { pos: [2, 3, 0] }, { pos: [4, 3, 0], group: 'stage' }]);
  run(f, 0.1);
  assert.equal(lit(lamps).length, 0, 'all lamps off');
  lamps.set('hall', null, true, { instant: true }); run(f, DT);
  assert.equal(lit(lamps).length, 3);
  lamps.set('hall', 'main', false, { instant: true }); run(f, DT);
  assert.deepEqual(lamps.lights.map((L) => L.intensity).sort((a, b) => a - b), [0, 0, 34], 'one lamp left on: two lights unused');
  lamps.set('hall', 'stage', false); run(f, 1);
  assert.deepEqual(lamps.lights.map((L) => L.intensity), [0, 0, 0]);
});

test('switching on: a bulb warms up to full in about 0.55 s, stuttering on the way', () => {
  const f = fakeGame(3), { lamps } = f;
  const z = addZone(f, 'hall', [{ pos: [0, 3, -2], power: 40, range: 12, color: 0xff8844 }]);
  const l = z.lamps[0];
  run(f, 0.2);
  assert.equal(l.level, 0);
  assert.equal(l.mesh.material, offMat);
  lamps.set('hall', null, true);
  assert.equal(l.on, true);
  const levels = [], t0 = f.game.time; let full = null, intensityOk = true;
  run(f, 1, DT, () => {
    levels.push(l.level);
    if (full === null && l.level === 1) full = f.game.time - t0;
    const want = l.shown > 0.001 ? 40 * l.shown : 0;
    if (Math.abs(Math.max(...lamps.lights.map((L) => L.intensity)) - want) > 1e-9) intensityOk = false;
  });
  assert.ok(full > 0.5 && full < 0.6 + 1e-9, 'full after ' + full + ' s');
  assert.ok(levels.some((v, i) => i > 0 && v < levels[i - 1]), 'the filament dips at least once while heating');
  assert.ok(levels.every((v) => v >= 0 && v <= 1));
  assert.ok(intensityOk, 'the light follows the lamp: power x level');
  // the globe glows with its own material, and a real light sits in it
  assert.notEqual(l.mesh.material, offMat);
  assert.notEqual(l.mesh.material, f.game.mats.lampOn, 'a copy, so lamps can glow at different levels');
  assert.equal(l.mesh.material.emissiveIntensity, 9);
  assert.ok(l.mesh.material.emissive.equals(new THREE.Color(0xff8844).lerp(new THREE.Color(0xffc36a), 0.5)));
  const L = lit(lamps);
  assert.equal(L.length, 1);
  assert.equal(L[0].intensity, 40);
  assert.ok(L[0].position.equals(l.pos));
  assert.equal(L[0].distance, 12);
  assert.ok(L[0].color.equals(l.color));
});

test('a wave: lamps come on one after another, nearest to `from` first, `stagger` seconds apart', () => {
  const f = fakeGame(3), { lamps } = f;
  const hall = addZone(f, 'hall', row(4, 0, 3));                 // x = 0, 3, 6, 9
  const annex = addZone(f, 'annex', row(3, 20, 3));              // x = 20, 23, 26
  const firstLight = (z) => { const m = new Map(); return { m, each: () => { for (const l of z.lamps) if (l.level > 0 && !m.has(l)) m.set(l, f.game.time); } }; };
  const a = firstLight(hall);
  lamps.set('hall', null, true, { from: [10, 3, 0], stagger: 0.2 });
  run(f, 2, DT, a.each);
  assert.deepEqual([...a.m.keys()].map((l) => l.pos.x), [9, 6, 3, 0]);
  const times = [...a.m.values()];
  for (let i = 1; i < times.length; i++) assert.ok(Math.abs(times[i] - times[i - 1] - 0.2) < DT + 1e-9, 'gaps: ' + times.join(' '));
  // without `from` the zone's own order
  const b = firstLight(annex);
  lamps.set('annex', null, true, { stagger: 0.2 });
  run(f, 2, DT, b.each);
  assert.deepEqual([...b.m.keys()].map((l) => l.pos.x), [20, 23, 26]);
  assert.deepEqual(hall.lamps.map((l) => l.pos.x), [0, 3, 6, 9], 'the zone\'s own list is not reordered');
});

test('groups: only the named group switches; group null means every lamp of the zone', () => {
  const f = fakeGame(3), { lamps } = f;
  const z = addZone(f, 'hall', [{ pos: [0, 3, 0] }, { pos: [2, 3, 0] }, { pos: [4, 3, 0], group: 'stage' }]);
  assert.equal(lamps.lampsOf('hall', 'main').length, 2);
  assert.equal(lamps.lampsOf('hall', null).length, 3);
  assert.deepEqual(lamps.lampsOf('hall', 'cellar'), []);
  assert.deepEqual(lamps.lampsOf('nowhere'), []);
  lamps.set('hall', 'stage', true); run(f, 1);
  assert.deepEqual(z.lamps.map((l) => l.level), [0, 0, 1]);
  assert.equal(lamps.isOn('hall', 'stage'), true);
  assert.equal(lamps.isOn('hall', 'main'), false);
  assert.equal(lamps.isOn('hall'), false);
  lamps.set('hall', null, true); run(f, 1);
  assert.deepEqual(z.lamps.map((l) => l.level), [1, 1, 1]);
  assert.equal(lamps.isOn('hall'), true);
  lamps.set('hall', 'main', false);
  assert.equal(lamps.isOn('hall'), false, 'off as soon as it is switched');
  assert.equal(lamps.isOn('hall', 'stage'), true);
  run(f, 1);
  assert.deepEqual(z.lamps.map((l) => l.level), [0, 0, 1]);
  assert.deepEqual(z.lamps.map((l) => l.on), [false, false, true]);
  assert.equal(lamps.isOn('nowhere'), false, 'no lamps is not "on"');
  assert.equal(lamps.isOn('hall', 'cellar'), false);
});

test('instant: lamps jump to the end state at once (loading a save)', () => {
  const f = fakeGame(3), { lamps } = f;
  const z = addZone(f, 'hall', row(3));
  lamps.set('hall', null, true, { instant: true });
  assert.ok(z.lamps.every((l) => l.level === 1 && l.on === true));
  assert.ok(z.lamps.every((l) => l.mesh.material !== offMat && l.mesh.material.emissiveIntensity === 9), 'globes glow before the next frame');
  run(f, DT);
  assert.deepEqual(lit(lamps).map((L) => L.intensity), [34, 34, 34]);
  lamps.set('hall', null, false, { instant: true });
  assert.ok(z.lamps.every((l) => l.level === 0 && l.on === false && l.mesh.material === offMat));
  run(f, DT);
  assert.equal(lit(lamps).length, 0);
});

// Loading: main.js lights the saved lamps with paintNow() before the bounce light is baked, then
// forgetChanges() so that bake is not repeated at the first frames.
test('loading: paintNow() hands out the lights at once; forgetChanges() skips the re-bake already done', () => {
  const f = fakeGame(3), { game, lamps, requests } = f;
  addZone(f, 'hall', row(3));
  lamps.set('hall', null, true, { instant: true });
  assert.equal(lit(lamps).length, 0, 'set() alone does not hand out lights');
  lamps.paintNow();
  assert.deepEqual(lit(lamps).map((L) => L.intensity), [34, 34, 34], 'lit without a frame');
  assert.equal(game.time, 0);
  lamps.forgetChanges();
  run(f, 2);
  assert.deepEqual(requests, [], 'no second bake for the lamps it was baked with');
  assert.deepEqual(lit(lamps).map((L) => L.intensity), [34, 34, 34]);
  // a real change afterwards still asks for one
  lamps.set('hall', null, false);
  run(f, 2);
  assert.deepEqual(requests.map((r) => r.name), ['hall']);
});

test('switching off is quicker than switching on, and a lamp switched off before its turn never lights', () => {
  const f = fakeGame(3), { lamps } = f;
  const z = addZone(f, 'hall', row(3));
  const timeUntil = (cond) => { const t0 = f.game.time; let at = null; run(f, 2, DT, () => { if (at === null && cond()) at = f.game.time - t0; }); return at; };
  lamps.set('hall', null, true);
  const onTook = timeUntil(() => z.lamps.every((l) => l.level === 1));
  lamps.set('hall', null, false);
  const offTook = timeUntil(() => z.lamps.every((l) => l.level === 0));
  assert.ok(onTook >= 0.2 + 0.55 - 1e-9, 'on: the last lamp starts 0.2 s late and warms 0.55 s: ' + onTook);
  assert.ok(offTook < 0.35, 'off: all dark after ' + offTook);
  assert.ok(offTook < onTook / 2);
  assert.equal(lit(lamps).length, 0);
  assert.ok(z.lamps.every((l) => l.mesh.material === offMat));
  // on with a slow wave, off again before the last lamp's turn
  lamps.set('hall', null, true, { stagger: 0.5 });
  let lastMax = 0;
  run(f, 0.3, DT, () => { lastMax = Math.max(lastMax, z.lamps[2].level); });
  lamps.set('hall', null, false, { stagger: 0.5 });
  run(f, 2, DT, () => { lastMax = Math.max(lastMax, z.lamps[2].level); });
  assert.equal(lastMax, 0);
  assert.ok(z.lamps.every((l) => l.level === 0));
});

test('the lights go to the lamps that matter most: on, bright, near the camera, in a drawn zone', () => {
  const f = fakeGame(3), { game, lamps } = f;
  addZone(f, 'hall', row(3, 0, 1));                               // x = 0, 1, 2
  const annex = addZone(f, 'annex', row(3, 6, 1));                // x = 6, 7, 8
  lamps.set('hall', null, true, { instant: true });
  lamps.set('annex', null, true, { instant: true });
  run(f, DT);
  assert.deepEqual(litX(lamps), [0, 1, 2]);
  game.camera.position.set(7, 1.6, 0); run(f, DT);
  assert.deepEqual(litX(lamps), [6, 7, 8], 'the lights follow the camera');
  // a much brighter lamp a little farther away beats a weak near one
  annex.lamps[2].power = 400;
  game.camera.position.set(0, 1.6, 0); run(f, DT);
  assert.deepEqual(litX(lamps), [0, 1, 8]);
  assert.equal(lit(lamps).find((L) => L.position.x === 8).intensity, 400);
  // a zone that is not drawn (its group hidden) gets no lights, however bright
  annex.group.visible = false; run(f, DT);
  assert.deepEqual(litX(lamps), [0, 1, 2]);
});

// Two equal lamps, one real light: standing about halfway, the light must not jump between them
// with every step (the wall between them would flicker).
test('a lamp keeps its light until another matters clearly more (no swapping at the midpoint)', () => {
  const f = fakeGame(1), { game, lamps } = f;
  addZone(f, 'hall', [{ pos: [-2, 3, 0], range: 4 }, { pos: [2, 3, 0], range: 4 }]);
  lamps.set('hall', null, true, { instant: true });
  const at = (x) => { game.camera.position.set(x, 1.6, 0); run(f, DT); return litX(lamps)[0]; };
  assert.equal(at(0.02), 2, 'a hair nearer the east lamp: it gets the light');
  let swaps = 0, last = 2;
  for (let i = 0; i < 120; i++) { const x = at(i % 2 ? 0.05 : -0.05); if (x !== last) swaps++; last = x; }
  assert.equal(swaps, 0, 'swayed 5 cm either side of the middle for 2 s');
  assert.equal(at(-0.2), 2, 'a little nearer the west lamp is not enough');
  assert.equal(at(-1.0), -2, 'clearly nearer the west lamp: it takes the light');
  last = -2;
  for (let i = 0; i < 120; i++) { const x = at(i % 2 ? 0.05 : -0.05); if (x !== last) swaps++; last = x; }
  assert.equal(swaps, 0, 'and keeps it while swaying about the middle');
  assert.equal(at(1.0), 2, 'back east');
  assert.equal(lit(lamps)[0].intensity, 34);
});

test('the tired lamp keeps its light through its dips (scored by its level, not the flicker)', () => {
  const f = fakeGame(1), { game, lamps } = f;
  const z = addZone(f, 'hall', row(4));                        // x = 0, 2, 4, 6; one of them tired
  const tired = z.lamps.find((l) => l.tired);
  game.camera.position.set(tired.pos.x, 1.6, 0);                // right under it: its neighbours matter almost as much
  lamps.set('hall', null, true, { instant: true });
  let dips = 0, elsewhere = 0;
  run(f, 120, 1 / 30, () => {
    if (tired.shown < 1) dips++;
    if (litX(lamps)[0] !== tired.pos.x) elsewhere++;
  });
  assert.ok(dips > 0, 'it dipped');
  assert.equal(elsewhere, 0, `the light left it in ${elsewhere} frames (${dips} frames of dips)`);
});

test('bounce light: gi.request once per changed zone, after the wave has settled', () => {
  const f = fakeGame(3), { lamps, requests } = f;
  const hall = addZone(f, 'hall', row(3));
  const annex = addZone(f, 'annex', row(2, 30));
  run(f, 1);
  assert.deepEqual(requests, [], 'nothing changed, nothing to re-bake');
  lamps.set('hall', null, true, { stagger: 0.1 });
  let allOn = null;
  run(f, 3, DT, () => { if (allOn === null && hall.lamps.every((l) => l.level === 1)) allOn = f.game.time; });
  assert.deepEqual(requests.map((r) => r.name), ['hall']);
  assert.ok(requests[0].time >= allOn, `asked at ${requests[0].time}, all lamps full at ${allOn}`);
  run(f, 3);
  assert.equal(requests.length, 1, 'once');
  // two zones switched in the same moment: each asked once
  lamps.set('hall', null, false); lamps.set('annex', null, true);
  run(f, 3);
  assert.deepEqual(requests.slice(1).map((r) => r.name).sort(), ['annex', 'hall']);
  assert.ok(annex.lamps.every((l) => l.level === 1));
  // a save being loaded (instant) also re-bakes
  lamps.set('annex', null, false, { instant: true });
  run(f, 2);
  assert.deepEqual(requests.slice(3).map((r) => r.name), ['annex']);
});

test('bounce light: a short wave started during a long one does not bring the long one\'s request forward', () => {
  const f = fakeGame(3), { game, lamps } = f;
  const hall = addZone(f, 'hall', row(3));
  addZone(f, 'annex', row(1, 30));
  const seen = [];
  game.gi.request = (name) => seen.push({ name, time: +game.time.toFixed(3), hallLevels: hall.lamps.map((l) => +l.level.toFixed(3)) });
  lamps.set('hall', null, true, { stagger: 0.5 });              // the last hall lamp starts at 1.0 s, full at about 1.55 s
  run(f, 0.1);
  lamps.set('annex', null, true);                                // one lamp: settled after about 1 s
  run(f, 3);
  const hallReqs = seen.filter((r) => r.name === 'hall');
  assert.ok(hallReqs.length > 0, 'the hall is asked for at all');
  const last = hallReqs[hallReqs.length - 1];
  assert.ok(last.hallLevels.every((v) => v === 1),
    `the hall's bounce light was last asked for at t = ${last.time} s (${hallReqs.length} request(s) in all) ` +
    `while its lamps were at levels ${last.hallLevels.join(', ')}; they were all full only at about 1.55 s`);
});

test('one tired lamp per zone of more than 3 lamps: always the same one, dipping now and then', () => {
  const f = fakeGame(3), { lamps } = f;
  const z = addZone(f, 'hall', row(6));
  const tired = z.lamps.filter((l) => l.tired);
  assert.equal(tired.length, 1);
  const g = fakeGame(3), z2 = addZone(g, 'hall', row(6));
  assert.equal(z2.lamps.findIndex((l) => l.tired), z.lamps.findIndex((l) => l.tired), 'the same lamp every visit');
  const small = addZone(f, 'tiny', row(3, 50));
  assert.ok(small.lamps.every((l) => !l.tired), 'a small zone has none');
  lamps.set('hall', null, true, { instant: true });
  let minTired = 1, minOthers = 1;
  run(f, 120, 1 / 30, () => {
    for (const l of z.lamps) if (l.tired) minTired = Math.min(minTired, l.shown); else minOthers = Math.min(minOthers, l.shown);
  });
  assert.ok(minTired < 1, 'the tired lamp dips');
  assert.ok(minTired >= 0.25, 'but never goes out: ' + minTired);
  assert.equal(minOthers, 1, 'the others burn steadily');
  assert.ok(z.lamps.every((l) => l.level === 1), 'the dips are only in what is shown');
});

test('lamps on when registered start at full; registering a zone again changes nothing', () => {
  const f = fakeGame(3), { lamps } = f;
  const z = addZone(f, 'hall', [{ pos: [0, 3, 0], on: true }, { pos: [2, 3, 0] }]);
  assert.deepEqual(z.lamps.map((l) => l.level), [1, 0]);
  run(f, DT);
  assert.deepEqual(lit(lamps).map((L) => L.intensity), [34]);
  lamps.set('hall', null, true, { instant: true });
  lamps.addZone(z);
  assert.deepEqual(z.lamps.map((l) => l.level), [1, 1]);
  assert.equal(lamps.known.size, 2);
});

test('edge cases: an unknown zone, no bounce-light system, no real lights at all', () => {
  const f = fakeGame(0), { game, lamps } = f;
  delete game.gi;
  assert.equal(lamps.lights.length, 0);
  assert.equal(countLights(game.scene), 0);
  addZone(f, 'hall', row(2));
  assert.doesNotThrow(() => { lamps.set('nowhere', null, true); lamps.set('hall', null, true); run(f, 3); });
  assert.ok(lamps.lampsOf('hall').every((l) => l.level === 1 && l.mesh.material.emissiveIntensity === 9), 'the globes still glow without real lights');
});

// ---- globes drawn together (lamps.js _batch) ---------------------------------------------------
const posOf = (im, i) => { const m = new THREE.Matrix4(); im.getMatrixAt(i, m); return { p: new THREE.Vector3().setFromMatrixPosition(m).toArray(), det: m.determinant() }; };

test('globes of one shape are drawn together: the dark in one batch, the lit in another, a fading one alone', () => {
  const f = fakeGame(3); f.game.mats.lampOff = offMat;
  const z = addZone(f, 'hall', row(3));           // (3 lamps: no tired one, whose dips would make this test a matter of luck)
  assert.equal(f.lamps.batches.length, 1);
  const b = f.lamps.batches[0];
  assert.equal(b.off.count, 3);
  assert.ok(z.lamps.every((l) => l.mesh.visible === false), 'their own meshes are hidden');
  assert.deepEqual([b.nOff, b.nOn, b.off.visible, b.on.visible], [3, 0, true, false]);
  assert.deepEqual(posOf(b.off, 1).p, [2, 3, 0]);
  assert.equal(posOf(b.on, 1).det, 0, 'not among the lit: shrunk to nothing there');
  f.lamps.set('hall', null, true, { from: [0, 3, 0], stagger: 0.5 }); run(f, 0.2);
  assert.equal(z.lamps[0].mesh.visible, true, 'while it warms up it is drawn alone, with its own glow');
  assert.equal(posOf(b.off, 0).det, 0);
  assert.equal(z.lamps[2].mesh.visible, false, 'the last one is still dark, with the dark ones');
  run(f, 4);
  assert.deepEqual([b.nOff, b.nOn, b.off.visible, b.on.visible], [0, 3, false, true]);
  assert.ok(z.lamps.every((l) => l.mesh.visible === false && l.mesh.material !== offMat));
  assert.deepEqual(posOf(b.on, 2).p, [4, 3, 0]);
  assert.equal(b.on.material.emissiveIntensity, 9);
  f.lamps.set('hall', null, false, { instant: true }); run(f, 0.1);
  assert.deepEqual([b.nOff, b.nOn], [3, 0]);
  f.lamps.removeZone(z);
  assert.equal(f.lamps.batches.length, 0);
  assert.equal(b.holder.parent, null, 'taken out of the zone with it');
});

test('a globe that swings takes its place in the batch with it; a chandelier lights all its globes', () => {
  const f = fakeGame(3); f.game.mats.lampOff = offMat;
  const group = new THREE.Group(); f.game.scene.add(group);
  const mk = (x) => { const m = new THREE.Mesh(globe, offMat); m.position.set(x, 3, 0); m.userData.swings = true; group.add(m); return m; };
  const globes = [mk(0), mk(1), mk(2)];
  const z = { name: 'dome', group, lamps: [{ pos: new THREE.Vector3(1, 3, 0), mesh: globes[0], meshes: globes, color: new THREE.Color(0xffd29a), power: 90, range: 26, group: 'main', on: false, level: 0 }] };
  f.game.world.zones.set('dome', z); f.lamps.addZone(z);
  const b = f.lamps.batches[0];
  assert.equal(b.off.count, 3); assert.equal(b.movers.length, 3);
  globes[1].position.set(1.5, 2.8, 0.4); run(f, DT);
  assert.deepEqual(posOf(b.off, 1).p.map((v) => +v.toFixed(3)), [1.5, 2.8, 0.4]);
  f.lamps.set('dome', null, true, { instant: true }); run(f, 0.1);
  assert.ok(globes.every((m) => m.material !== offMat && m.material === globes[0].material), 'every globe glows');
  assert.deepEqual([b.nOff, b.nOn], [0, 3]);
  globes[2].position.set(2.2, 2.9, 0); run(f, DT);
  assert.deepEqual(posOf(b.on, 2).p.map((v) => +v.toFixed(3)), [2.2, 2.9, 0]);
});
