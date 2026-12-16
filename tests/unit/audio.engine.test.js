// The sound system wired to a game, with a stand-in for the browser's AudioContext. The stand-in
// records every node and connection, and throws on a NaN or infinite value the way the real one
// does, so these tests catch: sounds before start(), unknown names, NaN positions, voices that
// never let go of their nodes (a leak that grows over an hour of play), settings, menus, under
// water, the listener following the camera, the pour at the spout, the lamp hum, the token notes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Audio } from '../../src/audio/audio.js';
import { SoundEngine, MIX } from '../../src/audio/engine.js';
import { SOUNDS, SURFACE, surfaceKind, stepStyle } from '../../src/audio/sounds.js';
import { Music } from '../../src/audio/music.js';
import { themeNotes } from '../../src/audio/theme.js';
import { createEvents } from '../../src/util.js';
import { TUNING } from '../../src/tuning.js';

// ---- a stand-in AudioContext ---------------------------------------------------------------
const finite = (...a) => { for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) throw new TypeError('non-finite value ' + x); };
class Param {
  constructor(v = 0) { this._v = v; this.events = []; this.inputs = 0; }
  get value() { return this._v; }
  set value(v) { finite(v); this._v = v; }
  setValueAtTime(v, t) { finite(v, t); this.events.push(['set', v, t]); this._v = v; return this; }
  linearRampToValueAtTime(v, t) { finite(v, t); this.events.push(['lin', v, t]); return this; }
  exponentialRampToValueAtTime(v, t) { finite(v, t); if (v <= 0) throw new RangeError('exp ramp to ' + v); this.events.push(['exp', v, t]); return this; }
  setTargetAtTime(v, t, k) { finite(v, t, k); if (k < 0) throw new RangeError('time constant'); this.events.push(['target', v, t, k]); return this; }
  setValueCurveAtTime(c, t, d) { finite(t, d); if (!(d > 0)) throw new RangeError('curve duration'); for (const x of c) finite(x); this.events.push(['curve', c, t, d]); return this; }
  cancelScheduledValues(t) { finite(t); this.events.push(['cancel', t]); return this; }
  cancelAndHoldAtTime(t) { finite(t); this.events.push(['hold', t]); return this; }
  // the value it is heading for, for the tests
  get target() { for (let i = this.events.length - 1; i >= 0; i--) { const e = this.events[i]; if (e[0] !== 'cancel' && e[0] !== 'hold' && e[0] !== 'curve') return e[1]; } return this._v; }
}
class Node {
  constructor(ctx, kind, params = {}) {
    this.ctx = ctx; this.kind = kind; this.outs = new Set(); this.channelCount = 2; this.channelCountMode = 'max';
    for (const [k, v] of Object.entries(params)) this[k] = new Param(v);
    ctx.nodes.push(this);
  }
  connect(d) { if (!d) throw new TypeError('connect to nothing'); this.outs.add(d); if (d instanceof Param) d.inputs++; return d; }
  // like the real one: disconnect(d) throws when not connected to d
  disconnect(d) {
    if (d === undefined) { this.outs.clear(); this.disconnected = true; return; }
    if (!this.outs.has(d)) throw new Error('InvalidAccessError: not connected');
    this.outs.delete(d); if (d instanceof Param) d.inputs--;
  }
}
class Source extends Node {
  start(t = 0, off = 0) { finite(t, off); if (this.startAt !== undefined) throw new Error('started twice'); this.startAt = t; this.offset = off; this.ctx.sources.add(this); }
  stop(t = 0) { finite(t); if (this.startAt === undefined) throw new Error('stop before start'); this.stopAt = t; }
}
class FakeContext {
  constructor(sampleRate = 8000) {
    this.sampleRate = sampleRate; this.currentTime = 0; this.state = 'running';
    this.nodes = []; this.sources = new Set();
    this.destination = new Node(this, 'destination');
    this.listener = {};
    for (const k of ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']) this.listener[k] = new Param(0);
  }
  createGain() { return new Node(this, 'gain', { gain: 1 }); }
  createBiquadFilter() { const n = new Node(this, 'filter', { frequency: 350, Q: 1, gain: 0, detune: 0 }); n.type = 'lowpass'; return n; }
  createOscillator() { const n = new Source(this, 'osc'); n.frequency = new Param(440); n.detune = new Param(0); n.type = 'sine'; n.setPeriodicWave = (w) => { n.wave = w; }; return n; }
  createBufferSource() { const n = new Source(this, 'buffer'); n.playbackRate = new Param(1); n.detune = new Param(0); n.buffer = null; n.loop = false; return n; }
  createPanner() { const n = new Node(this, 'panner', { positionX: 0, positionY: 0, positionZ: 0, orientationX: 1, orientationY: 0, orientationZ: 0 }); return n; }
  createStereoPanner() { return new Node(this, 'stereo', { pan: 0 }); }
  createConvolver() { const n = new Node(this, 'convolver'); n.normalize = true; n.buffer = null; return n; }
  createDynamicsCompressor() { return new Node(this, 'compressor', { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 }); }
  createWaveShaper() { const n = new Node(this, 'shaper'); n.curve = null; return n; }
  createPeriodicWave(re, im) { return { re, im }; }
  createBuffer(ch, len, sr) {
    const data = Array.from({ length: ch }, () => new Float32Array(len));
    return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: (i) => data[i], copyToChannel: (a, i) => data[i].set(a) };
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  // move the clock: sources whose stop time has passed end (and say so)
  advance(t) {
    this.currentTime = t;
    for (const s of [...this.sources]) if (s.stopAt !== undefined && s.stopAt <= t) { this.sources.delete(s); if (s.onended) s.onended(); }
  }
  live() { return this.nodes.filter((n) => n.outs.size > 0); }
}

// ---- a stand-in game -----------------------------------------------------------------------
function fakeGame(extra = {}) {
  const flags = Object.create(null), got = new Set();
  const hall = { name: 'greatHall', waters: [{ id: 'greatPool', x0: -6, z0: -13, x1: 6, z1: 13, floorY: -2.4, level: -1.15 }] };
  const tokens = [1, 2, 3].map((i) => ({ id: 'greatHall.t' + i, zone: 'greatHall', pos: { x: i, y: 0.1, z: 0 } }));
  const game = {
    events: createEvents(), settings: { volume: 0.8, music: 0.6 },
    camera: { position: { x: 1, y: 1.62, z: 2 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } },
    world: { current: hall },
    play: { tokens, state: { flag: (n) => !!flags[n], hasToken: (id) => got.has(id) } },
    lamps: { known: new Set() },
    water: { query: () => null },
    flags, got,
  };
  return Object.assign(game, extra);
}
function startAudio(game, ctx = new FakeContext()) {
  const a = new Audio(game);
  a.start({ context: ctx, sync: true, music: false, seed: 4 });
  return { a, ctx, eng: a.engine };
}
function quietly(fn) {
  const warns = [], w = console.warn; console.warn = (...x) => warns.push(x.join(' '));
  try { fn(); } finally { console.warn = w; }
  return warns;
}

// ------------------------------------------------------------------------------------------------
test('before start(): every call does nothing, makes no context and prints nothing', () => {
  const game = fakeGame();
  const warns = quietly(() => {
    const a = new Audio(game);
    a.update(1 / 60); a.footstep('marble', 3.3); a.land('wood', 0.7); a.splash(0, -1, 0, 1);
    for (const n of Object.keys(SOUNDS)) a.play(n, { pos: [0, 1, 0], volume: 0.5 });
    a.setUnderwater(true); a.setUnderwater(false); a.setMusicLayer(3); a.volume = 0.3;
    game.events.emit('settings', { volume: 0.5, music: 0.2 }); game.events.emit('menu', true); game.events.emit('pause', false);
    assert.equal(a.ctx, null); assert.equal(a.started, false);
  });
  assert.deepEqual(warns, []);
});

test('an unknown sound name warns once, and is otherwise ignored', () => {
  const { a } = startAudio(fakeGame());
  const warns = quietly(() => { for (let i = 0; i < 20; i++) a.play('kazoo'); a.play('kazoo2'); });
  assert.equal(warns.length, 2);
  assert.match(warns[0], /kazoo/);
});

test('start() builds the mix: master, limiter, ceiling, buses, reverb', () => {
  const { a, ctx, eng } = startAudio(fakeGame());
  assert.equal(a.started, true);
  assert.ok(eng.limiter && eng.ceiling && eng.ceiling.curve);
  assert.ok(Math.max(...eng.ceiling.curve) < 0.891, 'the ceiling stays below -1 dBFS');
  for (const b of ['sfx', 'ambience', 'music', 'ui']) assert.ok(eng.bus[b].outs.size > 0, b);
  assert.ok(eng.rooms[eng.roomIndex].conv.buffer, 'the hall echo is in place');
  // only the echo in use is fed (each running echo costs a lot): the hall's, not the spare
  // room's, nor the pool's above water
  assert.ok(eng.hallIn.outs.has(eng.rooms[eng.roomIndex].conv) && !eng.hallIn.outs.has(eng.rooms[1 - eng.roomIndex].conv));
  assert.ok(!eng.reverbIn.outs.has(eng.pool.conv));
  const before = eng.rooms[eng.roomIndex];
  eng.setRoom({ bounds: [-5, 0, -4, 5, 4, 4] });             // into another room: its echo takes over
  assert.ok(eng.rooms[eng.roomIndex] !== before && eng.hallIn.outs.has(eng.rooms[eng.roomIndex].conv) && !eng.hallIn.outs.has(before.conv));
  assert.equal(eng.rooms[eng.roomIndex].conv.normalize, false);
  assert.ok(ctx.destination !== null && eng.ceiling.outs.has(ctx.destination));
  // master volume follows the settings, squared (0.8 -> 0.64)
  assert.ok(Math.abs(eng.master.gain.target - 0.64) < 1e-9);
});

test('every one-shot lets go of all its nodes when it has finished (no leaks)', () => {
  const game = fakeGame(), { a, ctx, eng } = startAudio(game);
  const base = eng.voices.size, before = ctx.nodes.length;
  quietly(() => {
    for (const n of Object.keys(SOUNDS)) { ctx.advance(ctx.currentTime + 0.05); a.play(n, { pos: [2, 1, -3], volume: 0.8 }); }
    for (const s of [...Object.keys(SURFACE), 'somethingNew']) { ctx.advance(ctx.currentTime + 0.05); a.footstep(s, 3.3); a.land(s, 0.6); }
    a.splash(1, -1.1, 4, 1.5); a.splash(1, -1.1, 4, 0.1);
  });
  assert.ok(eng.voices.size > base + 20, `${eng.voices.size} voices playing`);
  for (let t = 1; t <= 30; t += 0.5) { ctx.advance(t); a.update(0.5); }
  ctx.advance(60);
  // the background (room tone, wind) keeps running; every one-shot, ambience drips included, is gone
  const persistent = new Set(); for (const v of eng.voices) for (const n of v.nodes) persistent.add(n);
  const leaked = ctx.nodes.slice(before).filter((n) => n.outs.size > 0 && !persistent.has(n));
  assert.equal(leaked.length, 0, `${leaked.length} nodes still connected: ${[...new Set(leaked.map((n) => n.kind))].join(', ')}`);
  assert.equal(eng.voices.size, base);
});

test('NaN positions and strengths are dropped, not passed on (Web Audio would throw)', () => {
  const { a, eng } = startAudio(fakeGame());
  const n0 = eng.voices.size;
  a.play('bounce', { pos: [NaN, 0, 0] });
  a.play('token', { pos: { x: 0, y: Infinity, z: 0 } });
  a.splash(NaN, 0, 0, 1);
  a.splash(0, 0, 0, NaN);                      // a strength that is not a number: a medium splash
  a.footstep('stone', NaN); a.land('stone', NaN);
  a.play('clank', { volume: NaN });
  assert.equal(eng.voices.size, n0 + 4);
  a.game.camera.position.x = NaN; a.update(1 / 60);         // the listener keeps its last good place
});

test('a single drop plips like a drip, and while drops come the hall leaves its own drips out', () => {
  const count = (drops) => {
    const { a, ctx, eng } = startAudio(fakeGame());
    const heard = [], play = eng.play.bind(eng);
    eng.play = (name, o) => { heard.push(name); return play(name, o); };
    for (let t = 0.5, next = 1; t < 60; t += 0.25) {
      ctx.advance(t); a.update(0.25);
      if (drops && t >= next) { a.splash(1, -1.15, 2, 0.05); next += 3; }
    }
    return heard.filter((n) => n === 'drip').length;
  };
  const own = count(false), withDrops = count(true);
  assert.ok(own >= 4, `${own} drips of its own in a minute`);
  assert.equal(withDrops, 20, 'only the 20 drops the water system sent');
});

test('the listener follows the camera', () => {
  const game = fakeGame(), { a, ctx } = startAudio(game);
  game.camera.position = { x: 3, y: 1.62, z: -7 };
  const s = Math.SQRT1_2; game.camera.quaternion = { x: 0, y: s, z: 0, w: s };     // turned 90° to the left
  a.update(1 / 60);
  const L = ctx.listener;
  assert.deepEqual([L.positionX.value, L.positionY.value, L.positionZ.value], [3, 1.62, -7]);
  assert.ok(Math.abs(L.forwardX.value + 1) < 1e-9 && Math.abs(L.forwardZ.value) < 1e-9, 'looking west');
  assert.ok(Math.abs(L.upY.value - 1) < 1e-9);
});

test('settings, menus and pause change the levels live', () => {
  const game = fakeGame(), { eng } = startAudio(game);
  game.events.emit('settings', { volume: 0.5, music: 1 });
  assert.ok(Math.abs(eng.master.gain.target - 0.25) < 1e-9);
  const full = eng.bus.music.gain.target;
  assert.ok(Math.abs(full - MIX.music) < 1e-9);
  game.events.emit('menu', true);
  assert.ok(eng.bus.music.gain.target < full * 0.6, 'softer under a menu');
  assert.ok(eng.musicFilter.frequency.target < 5000, 'and a little darker');
  game.events.emit('menu', { open: false, screen: null });
  assert.ok(Math.abs(eng.bus.music.gain.target - full) < 1e-9);
  game.events.emit('pause', true);
  assert.ok(eng.bus.music.gain.target < full * 0.6, 'the pause menu too');
  game.events.emit('pause', false);
  game.events.emit('settings', { volume: 0.5, music: 0 });
  assert.equal(eng.bus.music.gain.target, 0);
});

test('under water: muffled, the pool echo, a pressure hum and bubbles; and back', () => {
  const game = fakeGame(), { a, ctx, eng } = startAudio(game);
  const n0 = eng.voices.size;
  a.setUnderwater(true);
  assert.ok(Math.abs(eng.worldFilter.frequency.target - 520) < 1, 'low-pass about 500 Hz');
  assert.ok(eng.pool.ret.gain.target === 1 && eng.rooms[eng.roomIndex].ret.gain.target < 0.5, 'the pool echo replaces the hall');
  assert.ok(eng.reverbIn.outs.has(eng.pool.conv), 'the pool echo is fed while under water');
  assert.ok(a.pressure, 'pressure hum');
  let bubbles = 0; const play0 = eng.play.bind(eng); eng.play = (n, o) => { if (n === 'bubbles') bubbles++; return play0(n, o); };
  for (let t = 0.1; t < 15; t += 0.1) { ctx.advance(t); a.update(0.1); }
  assert.ok(bubbles >= 3 && bubbles <= 12, `${bubbles} bubble bursts in 15 s`);
  a.setUnderwater(false);
  assert.equal(eng.worldFilter.frequency.target, 20000);
  assert.ok(!eng.reverbIn.outs.has(eng.pool.conv), 'and left alone above it');
  ctx.advance(20); a.update(0.1); ctx.advance(25);
  assert.equal(a.pressure, null);
  assert.ok(eng.voices.size <= n0 + 1);
});

test('water pours at the spout while the pool fills, and fades out when it is full', () => {
  const game = fakeGame(), { a, ctx } = startAudio(game);
  a.update(0.1);
  assert.equal(a.loops.size, 0, 'no pouring before the valve is open');
  game.flags['greatHall.valveOpen'] = true;
  ctx.advance(1); a.update(0.1);
  const pour = a.loops.get('pour');
  assert.ok(pour, 'pouring');
  assert.deepEqual([pour.v.panner.positionX.value, pour.v.panner.positionY.value, pour.v.panner.positionZ.value], [-3.2, -0.34, -12.98]);
  game.flags['greatHall.poolFull'] = true;
  ctx.advance(2); a.update(0.1);
  assert.equal(a.loops.size, 0);
  assert.ok(pour.v.stopping && !pour.v.released, 'fading out, not cut');
  ctx.advance(10);
  assert.ok(pour.v.released);
});

test('the warm spring\'s fountain trickles while it runs', () => {
  const basin = { id: 'hotBasin', level: 0.62, emptyLevel: 0.45, fountain: { on: true } };
  const game = fakeGame(); game.water.bodies = [basin];
  const { a, ctx } = startAudio(game);
  ctx.advance(0.5); a.update(0.1);
  assert.ok(a.loops.has('fountain'), 'trickling');
  basin.fountain.on = false; ctx.advance(1); a.update(0.1);
  assert.ok(!a.loops.has('fountain'), 'switched off: quiet');
  basin.fountain.on = true; basin.level = 0.45; ctx.advance(1.5); a.update(0.1);
  assert.ok(!a.loops.has('fountain'), 'an empty basin: quiet');
});

test('a faint hum near lit lamps, following their glow', () => {
  const game = fakeGame(), { a } = startAudio(game);
  const lamp = (x, shown) => ({ pos: { x, y: 3.4, z: 2 }, shown });
  const near = lamp(1.5, 1), far = lamp(40, 1), dark = lamp(0.5, 0);
  game.lamps.known = new Set([near, far, dark]);
  a.update(0.1);
  assert.ok(a.hums && a.hums.length === 3);
  const h = a.hums.find((x) => x.lamp === near);
  assert.ok(h, 'the near lit lamp hums');
  assert.ok(h.c.level.target > 0);
  assert.ok(!a.hums.some((x) => x.lamp === far || x.lamp === dark), 'not the far one, not the dark one');
  near.shown = 0; a.update(0.1);
  assert.ok(a.hums.every((x) => x.c.level.target === 0));
});

test('tokens ring the theme: the n-th token found rings the n-th note', () => {
  const game = fakeGame(), { a, eng } = startAudio(game);
  const seen = []; const play0 = eng.play.bind(eng); eng.play = (n, o) => { seen.push([n, o.n, o.total]); return play0(n, o); };
  game.got.add('greatHall.t1'); a.play('token', { pos: game.play.tokens[0].pos, volume: 0.9 });
  game.got.add('greatHall.t3'); a.play('token', { pos: game.play.tokens[2].pos, volume: 0.9 });
  assert.deepEqual(seen, [['token', 1, 3], ['token', 2, 3]]);
  a.game.play = null; a.play('token', { pos: [0, 0, 0] });     // no play layer: still a chime
});

test('footsteps: unknown floors sound like stone; creeping soft, sprinting loud', () => {
  for (const s of ['floorStone', 'marble', 'tileTeal', 'black', 'brass', 'iron', 'wood', 'water']) assert.ok(SURFACE[s], s);
  assert.equal(surfaceKind('lava'), 'stone');
  // the marks on mesh names (repeated pieces, no shadow) do not change the floor
  assert.equal(surfaceKind('inst:marble'), 'marble'); assert.equal(surfaceKind('tileGreen|ns'), 'tile'); assert.equal(surfaceKind('terrazzo'), 'marble');
  const P = TUNING.player, c = stepStyle(P.crouchSpeed), w = stepStyle(P.walkSpeed), r = stepStyle(P.sprintSpeed);
  assert.ok(c.loud < w.loud && w.loud < r.loud);
  assert.ok(c.attack > w.attack, 'a creeping step rolls in softly');
  assert.ok(stepStyle(0).loud > 0 && stepStyle(99).loud <= 1);
});

test('a pile of sounds at once is capped', () => {
  const { a, eng } = startAudio(fakeGame());
  for (let i = 0; i < 300; i++) a.splash(i * 0.01, 0, 0, 1);
  assert.ok(eng.voices.size <= MIX.maxVoices);
});

test('the music loops with a cross-fade, and layers switch the bells and drone', () => {
  const ctx = new FakeContext(), eng = new SoundEngine(ctx, { seed: 2 });
  const m = new Music(eng);
  m.setBed(ctx.createBuffer(2, 8000 * 20, 8000));        // a 20 s piece of music
  m.start(0, { bellsAt: 1 });
  const copies = () => ctx.nodes.filter((n) => n.kind === 'buffer' && n.buffer && n.buffer.duration === 20);
  assert.equal(copies().length, 1);
  m.schedule(10); assert.equal(copies().length, 1);
  m.schedule(16.5);                                     // within a second of the cross-fade at 17 s
  const [first, second] = copies();
  assert.equal(second.startAt, 20 - m.xfade);
  assert.equal(second.offset, 0);
  assert.equal(first.stopAt, 20);
  // bells: notes from the theme only
  const freqs = new Set(themeNotes().flatMap((n) => [n.freq, n.freq * 2].map((f) => f.toFixed(3))));
  m.schedule(400);
  const bells = ctx.nodes.filter((n) => n.kind === 'osc' && n.frequency.value > 500 && n.frequency.value < 1200 && freqs.has(n.frequency.value.toFixed(3)));
  assert.ok(bells.length > 4);
  m.setLayer(0, 400); assert.equal(m.bedGain.gain.target, 0);
  m.setLayer(3, 401); assert.ok(m.drone);
  m.setLayer(1, 402); assert.equal(m.drone, null);
});

// ---- the Kursaal: rooms inside a zone, and loops that follow the game -------------------------
function kursaalGame() {
  const stalls = { id: 'stalls', x0: -12, z0: -113, x1: 12, z1: -87.02, level: -0.25, floorY: -2.2 };
  const game = fakeGame({ world: { current: { name: 'kursaal', waters: [stalls] } } });
  game.camera.position = { x: 0, y: 1.62, z: -79 };       // in the foyer
  game.play.holding = null;
  return game;
}

test('the Kursaal: each room its own echo, worked out once and swapped as the listener walks', async () => {
  const game = kursaalGame(), { a, ctx, eng } = startAudio(game);
  assert.equal(a.room && a.room.id, 'foyer');
  assert.equal(eng.acoustics.volume, 3100, 'the foyer\'s echo');
  await new Promise((r) => setTimeout(r, 250));            // the other rooms are worked out in the quiet moments after
  const foyerBuf = eng.rooms[eng.roomIndex].conv.buffer;
  game.camera.position = { x: -7.75, y: 0.2, z: -100 };   // swimming in the stalls
  ctx.advance(1); a.update(0.1);
  assert.equal(a.room, null);
  assert.equal(eng.acoustics.volume, 17500, 'the auditorium\'s echo');
  assert.ok(Math.abs(eng.acoustics.rtMid - 2.4) < 0.25);
  game.camera.position = { x: -12, y: 2.2, z: -115 };     // in the stage manager's box
  ctx.advance(1.5); a.update(0.1);
  assert.equal(a.room.id, 'smBox');
  game.camera.position = { x: 0, y: 1.62, z: -79 };
  ctx.advance(2); a.update(0.1);
  assert.equal(eng.rooms[eng.roomIndex].conv.buffer, foyerBuf, 'back in the foyer: the same echo, not worked out again');
  // only one echo is fed at a time
  assert.equal(eng.rooms.filter((r) => r.fed).length, 1);
});

test('the Kursaal: the radio always hisses, the organ pipe breathes once the curtain is up, the winch motor runs while held', () => {
  const game = kursaalGame(), { a, ctx } = startAudio(game);
  ctx.advance(0.5); a.update(0.1);
  assert.ok(a.loops.has('radio') && !a.loops.has('organPipe') && !a.loops.has('winch'));
  const radio = a.loops.get('radio').v;
  assert.equal(radio.panner.distanceModel, 'exponential', 'heard only close to the box');
  game.flags['kursaal.curtainUp'] = true; ctx.advance(1); a.update(0.1);
  assert.ok(a.loops.has('organPipe'));
  game.play.holding = { id: 'kursaal.winch' }; ctx.advance(1.5); a.update(0.1);
  const winch = a.loops.get('winch');
  assert.ok(winch);
  game.play.holding = null; ctx.advance(2); a.update(0.1);
  assert.ok(!a.loops.has('winch') && winch.v.stopping, 'let go: the motor runs down');
  ctx.advance(5);
  assert.ok(winch.v.released);
});
