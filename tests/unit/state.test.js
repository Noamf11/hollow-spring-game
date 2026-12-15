import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameState, upgrade, freshState, SAVE_VERSION } from '../../src/game/state.js';

test('flags: default, set once, change reported', () => {
  const seen = [];
  const s = new GameState(null, (k, key, v) => seen.push([k, key, v]));
  assert.equal(s.flag('greatHall.valveOpen'), false);
  assert.equal(s.setFlag('greatHall.valveOpen'), true);
  assert.equal(s.setFlag('greatHall.valveOpen'), false, 'setting the same value again is not a change');
  assert.equal(s.flag('greatHall.valveOpen'), true);
  assert.deepEqual(seen, [['flag', 'greatHall.valveOpen', true]]);
});

test('tokens: collected once, counted per zone', () => {
  const s = new GameState();
  assert.equal(s.collectToken('greatHall.t1'), true);
  assert.equal(s.collectToken('greatHall.t1'), false);
  s.collectToken('greatHall.t2'); s.collectToken('steam.t1');
  assert.equal(s.tokenCount(), 3);
  assert.equal(s.tokenCount('greatHall.'), 2);
});

test('save round trip keeps everything', () => {
  const s = new GameState();
  s.setFlag('greatHall.lampsOn'); s.collectToken('greatHall.t4'); s.setItemPlace('wheel', 'greatHall', [1.23456, 5, -2]); s.tick(12.5);
  const back = new GameState(JSON.parse(JSON.stringify(s.toJSON())));
  assert.deepEqual(back.toJSON(), s.toJSON());
  assert.deepEqual(back.itemPlace('wheel').pos, [1.235, 5, -2]);
});

test('broken or foreign saves give a fresh start, never a crash', () => {
  for (const bad of [null, 42, 'x', [], {}, { v: 'one' }, { v: SAVE_VERSION + 1, flags: { a: true } }]) assert.deepEqual(upgrade(bad), freshState());
  const mixed = upgrade({ v: 1, flags: { ok: true, bad: { x: 1 } }, tokens: ['a', 'a', 7, 'b'], items: { w: { zone: 'z', pos: [1, NaN, 2] }, k: { zone: 'z', pos: [1, 2, 3] } }, playTime: -5 });
  assert.deepEqual({ ...mixed.flags }, { ok: true });
  assert.deepEqual(mixed.tokens, ['a', 'b']);
  assert.deepEqual(Object.keys(mixed.items), ['k']);
  assert.equal(mixed.playTime, 0);
});

test('reset forgets progress', () => {
  const s = new GameState(); s.setFlag('x'); s.collectToken('t');
  s.reset();
  assert.deepEqual(s.toJSON(), JSON.parse(JSON.stringify(freshState())));
});
