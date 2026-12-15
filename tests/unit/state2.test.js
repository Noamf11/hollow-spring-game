// More GameState cases, beyond the basics in state.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameState, upgrade, freshState, SAVE_VERSION } from '../../src/game/state.js';

test('flag(): the fallback is only for flags never set; false, 0 and text come back as set', () => {
  const s = new GameState();
  assert.equal(s.flag('a', 'unset'), 'unset');
  assert.equal(s.setFlag('a', false), true, 'false is a value too');
  assert.equal(s.flag('a', 'unset'), false);
  s.setFlag('turns', 0);
  assert.equal(s.flag('turns', 7), 0);
  assert.equal(s.setFlag('turns', 0), false);
  s.setFlag('door', 'ajar');
  assert.equal(s.flag('door'), 'ajar');
});

test('tick() counts play time but is not a change (Play ticks every frame; that must not save every frame)', () => {
  const seen = [];
  const s = new GameState(null, (...a) => seen.push(a));
  s.tick(0.5); s.tick(0.25);
  assert.equal(s.data.playTime, 0.75);
  assert.deepEqual(seen, []);
});

test('every change is reported with its kind, key and value', () => {
  const seen = [];
  const s = new GameState(null, (k, key, v) => seen.push([k, key, v]));
  assert.equal(s.itemPlace('hall.ball'), null, 'an item that never moved has no saved place');
  s.collectToken('hall.t1'); s.collectToken('hall.t2');
  s.setItemPlace('hall.ball', 'hall', [1.23449, 0.0004, -2.0006]);
  assert.equal(s.setItemPlace('hall.ball', 'hall', [1.2341, 0, -2.0009]), false, 'the same place to the millimetre is not a change');
  s.reset();
  assert.deepEqual(seen, [
    ['token', 'hall.t1', 1], ['token', 'hall.t2', 2],
    ['item', 'hall.ball', { zone: 'hall', pos: [1.234, 0, -2.001] }],
    ['reset', null, null],
  ]);
});

test('toJSON() is a copy: changing it does not change the game', () => {
  const s = new GameState();
  s.setFlag('a'); s.collectToken('t'); s.setItemPlace('i', 'z', [1, 2, 3]);
  const j = s.toJSON();
  j.flags.a = false; j.tokens.push('x'); j.items.i.pos[0] = 99;
  assert.equal(s.flag('a'), true);
  assert.deepEqual(s.data.tokens, ['t']);
  assert.deepEqual(s.itemPlace('i').pos, [1, 2, 3]);
});

test('upgrade() copies what it keeps: the stored object can change later without effect', () => {
  const raw = { v: SAVE_VERSION, flags: { a: true }, tokens: ['t1'], items: { w: { zone: 'z', pos: [1, 2, 3] } }, playTime: 5 };
  const s = new GameState(raw);
  raw.flags.a = false; raw.tokens.push('t2'); raw.items.w.pos[0] = 99; raw.items.w.zone = 'y';
  assert.equal(s.flag('a'), true);
  assert.deepEqual(s.data.tokens, ['t1']);
  assert.deepEqual(s.itemPlace('w'), { zone: 'z', pos: [1, 2, 3] });
});

test('upgrade(): odd values inside an otherwise good save are dropped one by one', () => {
  for (const playTime of [NaN, Infinity, '12', null, undefined]) assert.equal(upgrade({ v: 1, playTime }).playTime, 0, String(playTime));
  const u = upgrade({
    v: 1,
    flags: { n: 3, s: 'open', nul: null, undef: undefined, list: [1] },
    tokens: 'hall.t1',
    items: { noZone: { pos: [1, 2, 3] }, short: { zone: 'z', pos: [1, 2] }, text: { zone: 'z', pos: '1,2,3' }, inf: { zone: 'z', pos: [1, Infinity, 2] }, nul: null },
    cheat: true,
  });
  assert.deepEqual({ ...u.flags }, { n: 3, s: 'open' });
  assert.deepEqual(u.tokens, [], 'tokens must be a list');
  assert.deepEqual({ ...u.items }, { noZone: { zone: '', pos: [1, 2, 3] } });
  assert.equal('cheat' in u, false, 'unknown fields are not carried along');
  assert.deepEqual(Object.keys(u).sort(), Object.keys(freshState()).sort());
});

test('names from a save cannot reach built-in object properties', () => {
  const s = new GameState(JSON.parse('{"v":1,"flags":{"__proto__":true,"x":1},"items":{"constructor":{"zone":"z","pos":[1,2,3]}}}'));
  assert.equal(s.flag('toString', 'unset'), 'unset');
  assert.equal(s.flag('hasOwnProperty', 'unset'), 'unset');
  assert.equal(s.flag('x'), 1);
  assert.equal(s.itemPlace('toString'), null);
  assert.deepEqual(s.itemPlace('constructor'), { zone: 'z', pos: [1, 2, 3] });
  assert.equal(s.setFlag('valueOf', true), true, 'a flag named like a built-in is still a new flag');
});

test('forgetItem() drops a saved place once and reports it', () => {
  const seen = [];
  const s = new GameState(null, (k, key, v) => seen.push([k, key, v]));
  assert.equal(s.forgetItem('w'), false, 'nothing to forget');
  s.setItemPlace('w', 'z', [1, 2, 3]);
  assert.equal(s.forgetItem('w'), true);
  assert.equal(s.itemPlace('w'), null);
  assert.equal(s.forgetItem('w'), false);
  assert.deepEqual(seen.map((x) => x[0] + ':' + x[2]), ['item:[object Object]', 'item:null']);
});
