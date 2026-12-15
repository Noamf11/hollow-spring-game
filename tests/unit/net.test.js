// Playing together (src/net/): the words players send, smooth movement, rate limits and the
// shared world, without a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL, STATES, encode, decode, diff, cleanName } from '../../src/net/protocol.js';
import { Track, ClockSync } from '../../src/net/interp.js';
import { Gate, SendPacer, PeerGuard, nearest } from '../../src/net/limits.js';
import { SharedWorld, beats } from '../../src/net/world.js';
import { TUNING } from '../../src/tuning.js';

const me = (o = {}) => Object.assign({ x: 1.234, y: 0, z: -5.5, yaw: 0.5, pitch: -0.2, t: 1000, jumps: 0, state: 'walk', zone: 'greatHall', active: true, lamp: false, wave: 0, ping: null, entries: [], uid: null }, o);

// ------------------------------------------------------------------ protocol
test('protocol: a presence goes out compact and comes back the same', () => {
  const p = encode(me({ state: 'swim', lamp: true, wave: 3, ping: { n: 2, x: 4, y: 0.5, z: -3, t: 900 }, entries: [['greatHall.valveOpen', true, 4, 'abc']], uid: 'u_1' }));
  assert.equal(p.hs, PROTOCOL);
  assert.ok(JSON.stringify(p).length < 220, 'small: ' + JSON.stringify(p).length + ' bytes');
  const d = decode(JSON.parse(JSON.stringify(p)));
  assert.equal(d.x, 1.23); assert.equal(d.z, -5.5); assert.equal(d.yaw, 0.5); assert.equal(d.pitch, -0.2);
  assert.equal(d.state, 'swim'); assert.equal(d.zone, 'greatHall'); assert.equal(d.lamp, true); assert.equal(d.wave, 3);
  assert.deepEqual(d.ping, { n: 2, x: 4, y: 0.5, z: -3, t: 900 });
  assert.deepEqual(d.entries, [['greatHall.valveOpen', true, 4, 'abc']]);
  assert.equal(d.uid, 'u_1');
  for (const s of STATES) assert.equal(decode(encode(me({ state: s }))).state, s);
});

test('protocol: yaw is wrapped, unknown states read as walking', () => {
  assert.ok(Math.abs(decode(encode(me({ yaw: 7 }))).yaw - (7 - 2 * Math.PI)) < 0.002);
  assert.equal(decode(encode(me({ state: 'flying' }))).state, 'walk');
});

test('protocol: anything strange from another page is dropped, never thrown', () => {
  const good = encode(me());
  for (const bad of [null, 5, 'x', [], {}, { hs: 2, m: good.m }, { hs: 1 }, { hs: 1, m: [1, 2] }, { hs: 1, m: ['a', 0, 0, 0, 0, 0, 0] },
    { hs: 1, m: [1e9, 0, 0, 0, 0, 0, 0] }, { hs: 1, m: [NaN, 0, 0, 0, 0, 0, 0] }]) assert.equal(decode(bad), null, JSON.stringify(bad));
  const odd = decode(Object.assign({}, good, {
    z: '<img src=x>', s: 99, g: -4, u: { evil: 1 }, k: [1, 'x', 0, 0, 0],
    f: [['__proto__', true, 1, 'a'], ['ok.flag', { no: 1 }, 1, 'a'], ['ok.flag2', true, -1, 'a'], ['ok.flag3', 'x'.repeat(65), 1, 'a'], ['greatHall.lampsOn', false, 7, 5], 'junk'],
  }));
  assert.equal(odd.zone, ''); assert.equal(odd.state, 'walk'); assert.equal(odd.wave, 0); assert.equal(odd.uid, null); assert.equal(odd.ping, null);
  assert.deepEqual(odd.entries, [['greatHall.lampsOn', false, 7, '']]);
});

test('protocol: diff sends only what changed, and null for what went away', () => {
  const a = encode(me({ ping: { n: 1, x: 0, y: 0, z: 0, t: 5 } })), b = encode(me({ t: 1100, x: 2 }));
  const d = diff(b, a);
  assert.deepEqual(Object.keys(d).sort(), ['k', 'm']);
  assert.equal(d.k, null);
  assert.deepEqual(diff(a, null), a);
});

test('protocol: names are cleaned of invisible characters and kept short', () => {
  assert.equal(cleanName('  Ada​‮ Lovelace\u0007 '), 'Ada Lovelace');
  assert.equal(cleanName(''), 'Someone');
  assert.equal(cleanName('x'.repeat(80)).length, 32);
});

// ------------------------------------------------------------------ interpolation
// A player walking east at 3 m/s, sending ten updates a second; the updates arrive with a
// random delay between 20 and 90 ms (and some out of order) on a receiver whose clock is far off.
function walker({ jitter = 70, seed = 7, clockOff = 123456, speed = 3, seconds = 3 } = {}) {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const sends = [];
  for (let t = 0; t <= seconds * 1000; t += 100) sends.push({ t, x: (t / 1000) * speed, y: 0, z: 0, yaw: 0, pitch: 0, jumps: 0, zone: 'greatHall', arrive: t + clockOff + 20 + rnd() * jitter });
  // the resting update a sender adds after it stops (limits.js SendPacer): same place, later time
  const end = sends[sends.length - 1];
  sends.push(Object.assign({}, end, { t: end.t + 100, arrive: end.arrive + 100 }));
  return sends;
}
function play(track, sends, until, frame = 1000 / 60) {
  const out = []; let k = 0; const sorted = [...sends].sort((a, b) => a.arrive - b.arrive);
  const start = sorted[0].arrive;
  for (let now = start; now < until; now += frame) {
    while (k < sorted.length && sorted[k].arrive <= now) track.push(sorted[k++], now);
    const o = track.sample(now, frame); if (o) out.push({ now, x: o.x, vx: o.vx, ex: o.extrapolating, w: o.waiting, epoch: o.epoch });
  }
  return out;
}

test('interpolation: a walk arriving in uneven bunches is drawn at an even pace', () => {
  const sends = walker(), tr = new Track();
  const out = play(tr, sends, sends[sends.length - 1].arrive + 600);
  const steady = out.filter((o) => o.x > 0.6 && o.x < 8.0);
  const steps = steady.slice(1).map((o, i) => o.x - steady[i].x);
  const per = 3 / 60;
  // every frame moves about 3 m/s * 1/60 s: no stops, no jumps (the clock guess may run 10 % fast or slow)
  assert.ok(Math.min(...steps) > per * 0.75 && Math.max(...steps) < per * 1.25, `steps ${Math.min(...steps).toFixed(4)}..${Math.max(...steps).toFixed(4)} (want about ${per.toFixed(4)})`);
  // with 10 updates a second and 120 ms delay, updates up to 20 ms later than the fastest one
  // never need a guess ahead
  const calm = walker({ jitter: 15 }), out2 = play(new Track(), calm, calm[calm.length - 1].arrive + 600);
  assert.ok(out2.filter((o) => o.x > 0.6 && o.x < 8.0).every((o) => !o.ex), 'small delays: no guessing ahead');
  // the end: it stops where the walker stopped, not past it
  const last = out[out.length - 1];
  assert.ok(Math.abs(last.x - 9) < 0.02, 'ends at 9 m: ' + last.x.toFixed(3));
});

test('interpolation: a late update is bridged by guessing ahead, for a short while only', () => {
  const sends = walker({ jitter: 0, seconds: 2 }).filter((s) => s.t <= 1000);      // (no resting update: it went silent)      // the walker goes silent at 1 s while walking
  const tr = new Track(), out = play(tr, sends, sends[sends.length - 1].arrive + 1000);
  const maxX = Math.max(...out.map((o) => o.x));
  const extra = TUNING.coop.extrapolate * 3;
  assert.ok(maxX > 3 + extra * 0.8 && maxX <= 3 + extra + 1e-6, `goes on ${(maxX - 3).toFixed(3)} m past the last update (cap ${extra} m)`);
  assert.ok(out[out.length - 1].w, 'then waits');
});

test('interpolation: a teleport snaps, it is not glided through walls', () => {
  const sends = walker({ jitter: 0, seconds: 1 }).slice(0, -1);
  sends.push({ t: 1100, x: 50, y: 0, z: 0, yaw: 0, pitch: 0, jumps: 1, zone: 'greatHall', arrive: sends[sends.length - 1].arrive + 100 });
  sends.push({ t: 1200, x: 50, y: 0, z: 0, yaw: 0, pitch: 0, jumps: 1, zone: 'greatHall', arrive: sends[sends.length - 1].arrive + 100 });
  const tr = new Track(), out = play(tr, sends, sends[sends.length - 1].arrive + 500);
  assert.ok(!out.some((o) => o.x > 3.05 && o.x < 49.9), 'never shown between the two places');
  assert.equal(out[out.length - 1].x, 50); assert.equal(out[out.length - 1].epoch, 1);
  // a change of zone or a very long step counts too
  const t2 = new Track(); t2.push({ t: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, jumps: 0, zone: 'a' }, 0);
  t2.push({ t: 100, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, jumps: 0, zone: 'b' }, 100);
  t2.push({ t: 200, x: TUNING.coop.snapDistance + 1, y: 0, z: 0, yaw: 0, pitch: 0, jumps: 0, zone: 'b' }, 200);
  assert.equal(t2.epoch, 2);
});

test('interpolation: old or repeated updates are ignored; turning takes the short way round', () => {
  const tr = new Track();
  assert.ok(tr.push({ t: 100, x: 0, y: 0, z: 0, yaw: 3.1, pitch: 0, jumps: 0, zone: 'z' }, 0));
  assert.ok(!tr.push({ t: 100, x: 9, y: 0, z: 0, yaw: 0, pitch: 0, jumps: 0, zone: 'z' }, 10));
  assert.ok(!tr.push({ t: 50, x: 9, y: 0, z: 0, yaw: 0, pitch: 0, jumps: 0, zone: 'z' }, 20));
  tr.push({ t: 200, x: 0, y: 0, z: 0, yaw: -3.1, pitch: 0, jumps: 0, zone: 'z' }, 100);
  const o = tr.sample(100 + TUNING.coop.delay * 1000 - 50, 0);       // halfway between the two
  assert.ok(Math.abs(Math.abs(o.yaw) - Math.PI) < 0.05, 'through PI, not through 0: ' + o.yaw);
});

test('clock: learns the offset from the fastest update and changes it gently', () => {
  const c = new ClockSync();
  c.observe(10080, 0); assert.equal(c.toRemote(10080), 0);
  c.observe(10120, 100);                  // a faster one: 20 ms less travel
  assert.equal(c.target, 10020);
  c.advance(100); assert.ok(Math.abs(c.used - 10070) < 1e-9, 'moved 10 ms in 100 ms');
  c.observe(50000, 200);                  // the sender slept for a long time: learnt again at once
  assert.equal(c.used, 49800);
});

// ------------------------------------------------------------------ rate limits
test('limits: our presence goes out at most sendHz times a second, never while standing still', () => {
  const p = new SendPacer(10); let sent = 0;
  for (let t = 0; t < 2000; t += 1000 / 60) if (p.tick(t, true)) sent++;
  assert.ok(sent >= 19 && sent <= 21, 'walking for 2 s: ' + sent);
  const idle = [];
  for (let t = 2000; t < 5000; t += 1000 / 60) if (p.tick(t, false)) idle.push(t);
  assert.ok(idle.length <= 2 && idle.every((t) => t < 2250), 'the last change and one resting update, then silence: ' + idle.map(Math.round));
});

test('limits: waves and marked spots from one player are shown at a calm pace', () => {
  const g = new PeerGuard(); let shown = 0, n = 0;
  assert.equal(g.acceptWave(5, 0), false, 'waves from before we came are not replayed');
  for (let t = 0; t < 3000; t += 50) if (g.acceptWave(5 + ++n, t)) shown++;      // a page waving 20 times a second
  assert.ok(shown <= 1 + 3 / TUNING.coop.waveEvery, 'shown ' + shown);
  let pings = 0;
  for (let t = 0; t < 3000; t += 20) if (g.acceptPing(t, true, t)) pings++;
  assert.ok(pings <= 2 + 3 / TUNING.coop.pingEvery, 'spots ' + pings);
  assert.equal(new PeerGuard().acceptPing(3, false, 0), false, 'an old spot is not shown');
  const gate = new Gate(2, 3); let ok = 0;
  for (let i = 0; i < 10; i++) if (gate.take(0)) ok++;
  assert.equal(ok, 3); assert.ok(gate.take(500)); assert.ok(!gate.take(500));
});

test('limits: the nearest players get figures', () => {
  const list = [{ x: 10, z: 0 }, { x: 1, z: 1 }, { x: -3, z: 0 }, { x: 0, z: 50 }];
  assert.deepEqual(nearest(list, 2, 0, 0), [{ x: 1, z: 1 }, { x: -3, z: 0 }]);
});

// ------------------------------------------------------------------ the shared world
test('world: higher n wins; a change made here beats everything seen', () => {
  const w = new SharedWorld('bbb');
  assert.ok(w.merge('greatHall.lampsOn', true, 5, 'aaa'));
  const e = w.set('greatHall.lampsOn', false);
  assert.equal(e.n, 6); assert.equal(w.value('greatHall.lampsOn'), false);
  assert.equal(w.set('greatHall.lampsOn', false), null, 'the same value again is no change');
  assert.ok(!w.merge('greatHall.lampsOn', true, 5, 'zzz'), 'an older entry loses');
  assert.ok(w.merge('greatHall.lampsOn', true, 6, 'ccc'), 'same n: the larger name wins');
  assert.ok(!w.merge('greatHall.lampsOn', false, 6, 'aaa'));
  assert.ok(!w.merge('bad id!', true, 9, 'x') && !w.merge('ok.id', {}, 9, 'x') && !w.merge('ok.id', true, 1.5, 'x'));
});

test('world: two saves meet: progress wins', () => {
  assert.ok(beats({ v: true, n: 0, by: 'a' }, { v: false, n: 0, by: 'z' }));
  assert.ok(!beats({ v: false, n: 0, by: 'z' }, { v: true, n: 0, by: 'a' }));
  assert.ok(beats({ v: false, n: 1, by: 'a' }, { v: true, n: 0, by: 'z' }), 'anything done in the room beats any save');
});

test('world: a late joiner ends with the same world as everyone, whatever the order', () => {
  // Ada and Ben played; the room document holds what Ada wrote; Ben's last switch only travelled
  // in his presence (he may look but not write the document). Cy arrives with an old save.
  const doc = [['greatHall.wheelFitted', true, 1, 'ada'], ['greatHall.valveOpen', true, 2, 'ada'], ['greatHall.lampsOn', true, 3, 'ada']];
  const ada = [['greatHall.wheelFitted', true, 1, 'ada'], ['greatHall.valveOpen', true, 2, 'ada'], ['greatHall.poolFull', true, 4, 'ada'], ['greatHall.lampsOn', false, 5, 'ben']];
  const ben = [['greatHall.valveOpen', true, 2, 'ada'], ['greatHall.lampsOn', false, 5, 'ben'], ['greatHall.poolFull', true, 4, 'ben']];
  const cySave = { 'greatHall.lampsOn': true, 'greatHall.wheelFitted': false, 'greatHall.secretDoor': true };
  const expected = { 'greatHall.wheelFitted': true, 'greatHall.valveOpen': true, 'greatHall.poolFull': true, 'greatHall.lampsOn': false, 'greatHall.secretDoor': true };
  const sources = [doc, ada, ben];
  const orders = [[0, 1, 2], [2, 1, 0], [1, 0, 2], [2, 0, 1]];
  const results = [];
  for (const order of orders) for (const seedFirst of [true, false]) {
    const w = new SharedWorld('cy');
    const seed = () => { for (const [k, v] of Object.entries(cySave)) w.seed(k, v); };
    if (seedFirst) seed();
    const changed = new Set();
    for (const i of order) for (const [id, v, n, by] of sources[i]) if (w.merge(id, v, n, by)) changed.add(id);
    if (!seedFirst) seed();
    const got = Object.fromEntries([...w.entries].map(([k, e]) => [k, e.v]));
    assert.deepEqual(got, expected, `order ${order} seed ${seedFirst ? 'first' : 'last'}`);
    results.push(JSON.stringify(w.list()));
    // Cy's next change beats all of it
    assert.equal(w.set('greatHall.lampsOn', true).n, 6);
  }
  assert.equal(new Set(results).size, 1, 'the same entries everywhere');
});

test('world: what is passed on is bounded, newest first', () => {
  const w = new SharedWorld('me');
  for (let i = 0; i < 60; i++) w.merge('zone.flag' + i, true, i, 'x');
  const l = w.list(40);
  assert.equal(l.length, 40); assert.equal(l[0][2], 59);
  for (let i = 0; i < 300; i++) w.merge('many.flag' + i, true, 1, 'x');
  assert.ok(w.entries.size <= 200, 'a flood of made-up flags is capped: ' + w.entries.size);
});
