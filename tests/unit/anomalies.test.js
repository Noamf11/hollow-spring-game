// The hunting anomalies' rules (src/game/anomalies.js) and how the director picks who attacks.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { AnomalyBrain, ANOMALY_KINDS, pickAttacker } from '../../src/game/anomalies.js';
import { ScareDirector, huntLevel } from '../../src/game/hunt.js';
import { TUNING } from '../../src/tuning.js';

const A = TUNING.hunt.anomalies, normal = huntLevel('normal');
const v = (x, y, z) => ({ x, y, z });
const norm = (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return v(a.x / l, a.y / l, a.z / l); };

// What it senses: you at the origin, looking `look`; the lamp on or off along the view.
function senses({ look = v(0, 0, -1), lamp = false, safe = null, eye = v(0, 0, 0) } = {}) {
  const l = norm(look);
  return { eye, look: l, lamp: { on: lamp, x: eye.x, y: eye.y, z: eye.z, dir: l }, fov: 0.75, clear: () => true, swim: (a, b) => b, safe };
}
// Run a brain for `secs`, senses from s(t); collect events with their times.
function run(b, secs, s, dt = 0.05) {
  const out = [];
  for (let t = 0; t < secs - 1e-9; t += dt) for (const e of b.update(dt, typeof s === 'function' ? s(t) : s)) out.push({ ...e, t: +t.toFixed(2) });
  return out;
}
const dist = (b, e = v(0, 0, 0)) => Math.hypot(b.pos.x - e.x, b.pos.y - e.y, b.pos.z - e.z);

test('who attacks: weighted, every kind can come, the Understudy most often', () => {
  const W = TUNING.hunt.attackKinds;
  assert.deepEqual(Object.keys(W).sort(), ['understudy', ...ANOMALY_KINDS].sort());
  const n = {}; for (let i = 0; i < 1000; i++) { const k = pickAttacker((i + 0.5) / 1000); n[k] = (n[k] || 0) + 1; }
  for (const k of Object.keys(W)) assert.ok(n[k] > 0, `${k} comes`);
  assert.ok(n.understudy > n.mannequin && n.understudy > n.risen, JSON.stringify(n));
  assert.equal(pickAttacker(0.3, {}), 'understudy', 'no weights: the Understudy');
});

test('the director names who comes with every attack', () => {
  const d = new ScareDirector({ seed: 9 });
  d.update(0.1, { level: normal, active: true, depth: 40 });
  assert.equal(d.force('attack', 'risen').find((e) => e.type === 'attack').kind, 'risen');
  const seen = new Set();
  for (let i = 0; i < 60; i++) { const e = new ScareDirector({ seed: 100 + i }).force('attack').find((x) => x.type === 'attack'); seen.add(e.kind); }
  assert.deepEqual([...seen].sort(), Object.keys(TUNING.hunt.attackKinds).sort());
});

test('every anomaly shows itself first: its tell, and it does not move until the tell is over', () => {
  for (const kind of ANOMALY_KINDS) {
    const b = new AnomalyBrain({ kind, level: normal }).begin(v(0, 0, -8));
    assert.deepEqual(b.events.map((e) => e.type), ['state', 'tell'], kind);
    // you look away the whole time: it still waits for its tell to end
    const ev = run(b, A[kind].tell - 0.1, senses({ look: v(0, 0, 1) }));
    assert.equal(b.state, 'tell', kind);
    assert.equal(dist(b), 8, `${kind} still where it showed itself`);
    assert.ok(!ev.some((e) => e.type === 'seize'));
  }
});

test('mannequin: seen it holds; unseen it comes, creaking; at your shoulder it has you', () => {
  const b = new AnomalyBrain({ kind: 'mannequin', level: normal }).begin(v(0, 0, -8));
  run(b, A.mannequin.tell + 0.1, senses());
  assert.equal(b.state, 'hunt');
  // you watch it: it does not move, however long
  run(b, 6, senses({ look: v(0, 0, -1) }));
  assert.ok(Math.abs(dist(b) - 8) < 1e-6, 'held by your look');
  // you turn your back: it comes, and you hear it start
  const ev = run(b, 1.2, senses({ look: v(0, 0, 1) }));
  assert.ok(dist(b) < 8 - 1, `closer (${dist(b).toFixed(2)} m)`);
  assert.equal(ev[0].type, 'creak', 'the first thing is the creak');
  // you look back: it stops dead where it is
  const d1 = dist(b); run(b, 2, senses({ look: v(0, 0, -1) })); assert.equal(dist(b), d1);
  // a long look away: the creaks keep coming, then it has you
  const ev2 = run(b, 8, senses({ look: v(0, 0, 1) }));
  const seize = ev2.find((e) => e.type === 'seize');
  assert.ok(seize && b.state === 'seize', 'it reached you');
  assert.ok(ev2.filter((e) => e.type === 'creak' && e.t < seize.t).length >= 2, 'creaks before it struck');
});

test('stagehand: it crawls over you ticking; the lamp drives it off; over you it ticks, then drops', () => {
  const b = new AnomalyBrain({ kind: 'stagehand', level: normal }).begin(v(0, 2.4, -10));
  run(b, A.stagehand.tell + 0.1, senses());
  const ev = run(b, 1, senses({ look: v(0, 0, 1) }));
  assert.ok(ev.some((e) => e.type === 'tick'), 'you hear its knuckles');
  assert.ok(b.pos.y > 1.5, 'it keeps above you');
  // the lamp on it: back up into the dark
  const at = v(b.pos.x, b.pos.y, b.pos.z);
  const lit = run(b, 0.3, senses({ look: v(at.x, at.y, at.z), lamp: true }));
  assert.equal(b.state, 'recoil'); assert.ok(lit.some((e) => e.type === 'tick'));
  run(b, A.stagehand.recoil + 0.1, senses({ look: v(0, 0, 1) }));
  assert.equal(b.state, 'hunt', 'it comes back when the light is gone');
  // unlit, it gets over you: the windup gives the tick and the stinger before the drop
  const ev2 = run(b, 12, senses({ look: v(0, 0, 1) }));
  const wind = ev2.find((e) => e.type === 'state' && e.to === 'windup'), seize = ev2.find((e) => e.type === 'seize');
  assert.ok(wind && seize, JSON.stringify(ev2.filter((e) => e.type === 'state')));
  assert.ok(ev2.some((e) => e.type === 'stinger' && e.t <= wind.t + 0.01));
  assert.ok(seize.t - wind.t >= A.stagehand.windup - 0.06, `the drop came ${(seize.t - wind.t).toFixed(2)} s after the warning`);
});

test('stagehand: lit during its windup, it does not drop', () => {
  const b = new AnomalyBrain({ kind: 'stagehand', level: normal }).begin(v(0, 2.4, -3));
  run(b, A.stagehand.tell + 0.1, senses());
  for (let i = 0; i < 100 && b.state !== 'windup'; i++) b.update(0.05, senses({ look: v(0, 0, 1) }));
  assert.equal(b.state, 'windup');
  b.update(0.05, senses({ look: v(b.pos.x, b.pos.y, b.pos.z), lamp: true }));
  assert.equal(b.state, 'recoil');
});

test('risen: the rows turn (its tell), then one rises; slow while watched, quick when not; the lamp holds it', () => {
  const b = new AnomalyBrain({ kind: 'risen', level: normal }).begin(v(0, 0, -12));
  const ev = run(b, A.risen.tell + 0.1, senses());
  assert.ok(ev.some((e) => e.type === 'rise'), 'one of them stands');
  const d0 = dist(b); run(b, 1, senses({ look: v(0, 0, -1) })); const watched = d0 - dist(b);
  const d1 = dist(b); run(b, 1, senses({ look: v(0, 0, 1) })); const unseen = d1 - dist(b);
  assert.ok(watched > 0 && unseen > watched * 2, `watched ${watched.toFixed(2)} m/s, unseen ${unseen.toFixed(2)} m/s`);
  const d2 = dist(b); run(b, 2, senses({ look: v(0, 0, -1), lamp: true })); assert.ok(Math.abs(dist(b) - d2) < 1e-6, 'held in the lamp');
  // close in, unlit: the stinger, a windup, then the lunge
  const ev2 = run(b, 12, senses({ look: v(0, 0, 1) }));
  const wind = ev2.find((e) => e.type === 'state' && e.to === 'windup'), seize = ev2.find((e) => e.type === 'seize');
  assert.ok(wind && seize && seize.t > wind.t, 'it struck after its windup');
  assert.ok(ev2.some((e) => e.type === 'stinger' && e.t <= wind.t + 0.01));
});

test('they give up: an air pocket, distance, time; and spooky off sends them away', () => {
  for (const kind of ANOMALY_KINDS) {
    const b = new AnomalyBrain({ kind, level: normal }).begin(v(0, 0, -6));
    run(b, 1, senses({ safe: v(0, 0, 0), look: v(0, 0, 1) }));
    assert.equal(b.state, 'gone', `${kind}: a refuge`);
    const c = new AnomalyBrain({ kind, level: normal }).begin(v(0, 0, -(A.goneDist + 2)));
    run(c, 0.2, senses({ look: v(0, 0, 1) }));
    assert.equal(c.state, 'gone', `${kind}: too far`);
    const d = new AnomalyBrain({ kind, level: normal }).begin(v(0, 0, -6));
    d.setLevel(null); d.update(0.1, senses());
    assert.equal(d.state, 'gone', `${kind}: spooky off`);
  }
  // left in view, it does not vanish before your eyes: it leaves once you look away
  const m = new AnomalyBrain({ kind: 'mannequin', level: normal }).begin(v(0, 0, -6));
  run(m, A.life + 1, senses({ look: v(0, 0, -1) }));
  assert.equal(m.state, 'leave');
  run(m, 0.2, senses({ look: v(0, 0, 1) }));
  assert.equal(m.state, 'gone');
});

test('fair warning: in every attack where it reaches you, its own sound came at least half a second before', () => {
  const warn = { mannequin: 'creak', stagehand: 'stinger', risen: 'stinger' };
  for (const kind of ANOMALY_KINDS) {
    const b = new AnomalyBrain({ kind, level: huntLevel('hard') }).begin(v(1, kind === 'stagehand' ? 2.4 : 0, -9));
    const ev = run(b, 30, senses({ look: v(0, 0, 1) }));
    const seize = ev.find((e) => e.type === 'seize');
    assert.ok(seize, `${kind} reached you`);
    const w = ev.find((e) => e.type === warn[kind]);
    assert.ok(w && seize.t - w.t >= 0.5, `${kind}: ${warn[kind]} at ${w && w.t}, seized at ${seize.t}`);
  }
});
