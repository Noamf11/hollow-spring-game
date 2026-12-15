// The pretend room (src/net/fakeRoom.js) and the transport (src/net/transport.js) in Node: the
// same calls the hosted page offers, between objects of one process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeRoom } from '../../src/net/fakeRoom.js';
import { Transport, chooseRoom, WORLD } from '../../src/net/transport.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await wait(10); } return fn(); };

test('which room: the address and the page decide', () => {
  assert.equal(chooseRoom('?room=fake', {}), 'fake');
  assert.equal(chooseRoom('?room=fake.groupA', {}), 'fake');
  assert.equal(chooseRoom('?room=off', { claude: { use() {} } }), null);
  assert.equal(chooseRoom('', { claude: { use() {} } }), 'real');
  assert.equal(chooseRoom('', {}), null, 'no platform: play alone, exactly as before');
  assert.equal(chooseRoom('?room=<script>', {}), null);
});

test('pretend room: presence reaches the others, frozen and unchanged objects stay the same', async () => {
  const name = 't' + Date.now();
  const A = createFakeRoom({ name, person: 'Ada', beat: 200 }), B = createFakeRoom({ name, person: 'Ben', beat: 200 });
  try {
    const seen = [];
    B.room.onPeers((c) => seen.push(c));
    await A.room.presence({ hs: 1, m: [1, 2, 3, 0, 0, 10, 0] });
    const c = await until(() => seen.find((ch) => ch.peers.some((p) => p.peer === A.peer && p.presence.m)));
    assert.ok(c, 'B sees A');
    const pa = c.peers.find((p) => p.peer === A.peer);
    assert.deepEqual(pa.presence.m, [1, 2, 3, 0, 0, 10, 0]);
    assert.ok(Object.isFrozen(pa) && Object.isFrozen(pa.presence));
    assert.equal(pa.by, A.id); assert.equal(pa.isMe, false); assert.equal(pa.kind, 'viewer');
    const self = c.peers.find((p) => p.sameTab);
    assert.equal(self.peer, B.peer);
    // B changes; A's entry is the same object
    await B.room.presence({ hs: 1 });
    const c2 = await until(() => seen.find((ch) => ch !== c && ch.updated.some((p) => p.peer === B.peer)));
    assert.equal(c2.peers.find((p) => p.peer === A.peer), pa, 'unchanged peer: same object');
    // too big
    await assert.rejects(A.room.presence({ big: 'x'.repeat(5000) }), (e) => e.code === 'invalid_argument');
    // leaving
    A.room.close();
    const c3 = await until(() => seen.find((ch) => ch.left.some((p) => p.peer === A.peer)));
    assert.ok(c3, 'B sees A leave');
    // names come from ids, never from presence
    const ps = await B.user.profiles([A.id, 'u_unknown']);
    assert.equal(ps[A.id].name, 'Ada'); assert.equal(ps.u_unknown.name, ''); assert.equal(ps[A.id].email, null);
  } finally { A.room.close(); B.room.close(); }
});

test('transport: the stored world reaches someone who arrives later; one write at a time per document', async () => {
  const name = 'w' + Date.now();
  const got = { a: [], c: [] };
  const mk = (key, who) => {
    const t = new Transport({ peers() {}, world: (e) => got[key].push(...e), lost() {} }, { search: `?room=fake.${name}&name=${who}` });
    t.open(); return t;
  };
  const A = mk('a', 'Ada');
  try {
    await until(() => A.db && A.room);
    A.writeWorld('greatHall.valveOpen', { v: true, n: 2, by: 'ada' });
    A.writeWorld('greatHall.lampsOn', { v: true, n: 3, by: 'ada' });
    A.writeWorld('greatHall.lampsOn', { v: false, n: 4, by: 'ada' });     // waits, then replaces the one in between
    await until(() => got.a.some((e) => e[0] === 'greatHall.lampsOn' && e[1] === false));
    const C = mk('c', 'Cy');
    try {
      await until(() => got.c.length >= 2);
      const w = Object.fromEntries(got.c.map((e) => [e[0], e.slice(1)]));
      assert.deepEqual(w['greatHall.valveOpen'], [true, 2, 'ada']);
      assert.deepEqual(w['greatHall.lampsOn'], [false, 4, 'ada']);
      assert.equal(WORLD, 'hsWorld');
    } finally { C.close(); }
  } finally { A.close(); }
});
