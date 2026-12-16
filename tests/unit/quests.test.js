// Quests (src/game/quests.js) and the zones' quest data, in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameState } from '../../src/game/state.js';
import { Quests, check, hintLevel, progressOf } from '../../src/game/quests.js';
import * as greatHall from '../../src/game/quests/greatHall.js';
import * as kursaal from '../../src/game/quests/kursaal.js';
import { KURSAAL } from '../../src/game/kursaal.js';
import { linkFiles } from '../../src/game/story/chain.js';

// A quest book over a fresh state, with 8 tokens per zone and a hand-moved clock.
function book(data = null, defs = greatHall) {
  const state = new GameState(data);
  const clock = { t: 0 };
  state.data.playTime = 0;
  const events = [];
  const q = new Quests(state, {
    tokens: (zone) => ({ n: state.tokenCount(zone + '.'), total: 8 }),
    time: () => clock.t,
  }, (e) => events.push(e));
  q.add(defs);
  return { state, q, events, clock };
}

test('conditions: flags, all/any/not, tokens, counts, visited', () => {
  const flags = { a: true, b: false, n: 3 };
  const ctx = { flag: (k) => flags[k], tokens: () => ({ n: 7, total: 8 }), visited: (id) => id === 'kursaal' };
  assert.equal(check('a', ctx), true);
  assert.equal(check('b', ctx), false);
  assert.equal(check({ flag: 'n', is: 3 }, ctx), true);
  assert.equal(check({ flag: 'n', is: 4 }, ctx), false);
  assert.equal(check({ all: ['a', { not: 'b' }] }, ctx), true);
  assert.equal(check({ any: ['b', { flag: 'n', is: 9 }] }, ctx), false);
  assert.equal(check({ tokens: 'greatHall', min: 7 }, ctx), true);
  assert.equal(check({ tokens: 'greatHall', min: 'all' }, ctx), false);
  assert.equal(check({ count: ['a', 'b', 'n'], min: 2 }, ctx), true);
  assert.equal(check({ count: ['a', 'b'] }, ctx), false, 'count without min means all of them');
  assert.equal(check({ visited: 'kursaal' }, ctx), true);
  assert.equal(check(undefined, ctx), true, 'no condition: always');
  assert.equal(check({ nonsense: 1 }, ctx), false, 'an unknown condition never holds');
  assert.deepEqual(progressOf({ tokens: 'x' }, ctx), { n: 7, total: 8 });
  assert.deepEqual(progressOf({ count: ['a', 'b'] }, ctx), { n: 1, total: 2 });
});

test('hint level follows the time spent on a step', () => {
  const hints = [{ after: 0 }, { after: 150 }, { after: 360 }];
  assert.equal(hintLevel(hints, 0), 0);
  assert.equal(hintLevel(hints, 149.9), 0);
  assert.equal(hintLevel(hints, 150), 1);
  assert.equal(hintLevel(hints, 1e6), 2);
  assert.equal(hintLevel([{ after: 10 }], 5), -1, 'no hint yet');
  assert.equal(hintLevel(undefined, 99), -1);
});

test('the great hall: the water quest goes step by step, with events and cues', () => {
  const { state, q, events } = book();
  assert.equal(events.length, 0, 'the first look is silent');
  let v = q.view('greatHall.water');
  assert.equal(v.state, 'active');
  assert.equal(v.current.id, 'wheel');
  assert.deepEqual(v.target, greatHall.PLACES.valve);
  assert.equal(q.current('greatHall').id, 'greatHall.water', 'the water quest is shown first');

  state.setFlag('greatHall.wheelFitted'); q.update();
  assert.deepEqual(events.map((e) => [e.type, e.step, e.cue]), [['step', 'wheel', 'questStep']]);
  assert.match(events[0].line, /handwheel is back/);
  v = q.view('greatHall.water');
  assert.equal(v.current.id, 'valve');
  assert.deepEqual(v.steps.map((s) => s.done), [true, false, false]);

  q.update(); assert.equal(events.length, 1, 'nothing new, nothing said');
  state.setFlag('greatHall.valveOpen'); state.setFlag('greatHall.poolFull'); q.update();
  assert.deepEqual(events.slice(1).map((e) => e.type), ['step', 'step', 'complete']);
  assert.equal(events[3].cue, 'questDone');
  assert.equal(q.view('greatHall.water').state, 'done');
  assert.equal(q.current('greatHall').id, 'greatHall.lamps', 'the next active quest takes its place');
});

test('a step done stays done when its flag goes back (lamps switched off again)', () => {
  const { state, q } = book();
  state.setFlag('greatHall.lampsOn', true); q.update();
  state.setFlag('greatHall.lampsOn', false); q.update();
  assert.equal(q.view('greatHall.lamps').state, 'done');
});

test('hints get clearer with time, and each new level is announced once', () => {
  const { q, events, clock } = book();
  assert.match(q.view('greatHall.water').hint.text, /must still be somewhere/);
  clock.t = 149; q.update();
  assert.equal(events.filter((e) => e.type === 'hint' && e.quest === 'greatHall.water').length, 0);
  clock.t = 151; q.update(); q.update();
  const hints = events.filter((e) => e.type === 'hint' && e.quest === 'greatHall.water');
  assert.equal(hints.length, 1, 'announced once');
  let v = q.view('greatHall.water');
  assert.equal(v.hint.level, 1);
  assert.deepEqual(v.target, greatHall.PLACES.eastGallery, 'the clearer hint moves the map mark');
  clock.t = 400; q.update();
  v = q.view('greatHall.water');
  assert.equal(v.hint.level, 2);
  assert.deepEqual(v.target, greatHall.PLACES.wheelSill);
});

test('the hint clock starts again on the next step', () => {
  const { state, q, clock } = book();
  clock.t = 500; q.update();
  assert.equal(q.view('greatHall.water').hint.level, 2);
  state.setFlag('greatHall.wheelFitted'); q.update();
  const v = q.view('greatHall.water');
  assert.equal(v.current.id, 'valve');
  assert.equal(v.hint.level, 0, 'a new step starts with its first hint');
  clock.t = 510; assert.equal(q.view('greatHall.water').hint.level, 0);
});

test('saved and loaded: nothing is announced twice, the hint clock carries on', () => {
  const a = book();
  a.clock.t = 100; a.q.update();
  a.state.setFlag('greatHall.wheelFitted'); a.state.setFlag('greatHall.lampsOn'); a.q.update();
  a.clock.t = 200; a.q.update();
  const saved = JSON.parse(JSON.stringify(a.state.toJSON()));
  const b = book(saved);
  b.clock.t = 200; b.q.update();
  assert.equal(b.events.length, 0, 'a loaded game does not repeat old news');
  assert.equal(b.q.view('greatHall.water').current.id, 'valve');
  assert.equal(b.q.view('greatHall.lamps').state, 'done');
  // the valve step began at t = 100; after 100 more seconds its hint level is the same as before
  assert.equal(b.q.view('greatHall.water').hint.level, a.q.view('greatHall.water').hint.level);
});

test('a save from before quests existed loads silently with its steps done', () => {
  const old = { v: 1, flags: { 'greatHall.wheelFitted': true, 'greatHall.valveOpen': true, 'greatHall.poolFull': true }, tokens: [], items: {}, playTime: 300 };
  const { q, events } = book(old);
  assert.equal(events.length, 0);
  assert.equal(q.view('greatHall.water').state, 'done');
});

test('tokens: the step counts them and completes with the last one', () => {
  const { state, q, events } = book();
  for (let i = 1; i <= 7; i++) state.collectToken('greatHall.t' + i);
  q.update();
  const v = q.view('greatHall.tokens');
  assert.deepEqual(v.current.progress, { n: 7, total: 8 });
  assert.equal(v.state, 'active');
  state.collectToken('greatHall.t8'); q.update();
  assert.equal(q.view('greatHall.tokens').state, 'done');
  assert.ok(events.some((e) => e.type === 'complete' && e.quest === 'greatHall.tokens'));
});

test('notes: found when their flag is set, announced once, listed by kind', () => {
  const { state, q, events } = book();
  assert.deepEqual(q.found('note'), []);
  assert.equal(q.total('note'), 1);
  state.setFlag('greatHall.note.pumpLog'); q.update(); q.update();
  const n = events.filter((e) => e.type === 'note');
  assert.equal(n.length, 1);
  assert.equal(n[0].cue, 'note');
  assert.deepEqual(q.found('note').map((x) => x.id), ['greatHall.note.pumpLog']);
  assert.match(q.found('note')[0].text, /handwheel/, 'the log explains where the handwheel went');
});

test('the helper quest follows the flags the robot and the vent set', () => {
  const { state, q } = book();
  assert.equal(q.view('greatHall.helper').current.id, 'wake');
  state.setFlag('helper.awake'); q.update();
  assert.equal(q.view('greatHall.helper').current.id, 'vent');
  state.setFlag('greatHall.pumpVent'); q.update();
  assert.equal(q.view('greatHall.helper').current.id, 'note');
  state.setFlag('greatHall.note.pumpLog'); q.update();
  assert.equal(q.view('greatHall.helper').state, 'done');
});

test('the kursaal quests wait until the player has been there, then use the brief\'s flags', () => {
  const visited = new Set();
  const state = new GameState();
  const events = [];
  const q = new Quests(state, { tokens: () => ({ n: 0, total: 8 }), visited: (id) => visited.has(id), time: () => 0 }, (e) => events.push(e));
  // linked as the game links them (src/play/systems.js): the Kursaal's missions wait for the
  // hall's, its side quests for a visit
  for (const f of linkFiles([greatHall, kursaal])) q.add(f);
  assert.equal(q.view('kursaal.curtain').state, 'hidden');
  assert.equal(q.view('kursaal.finds').state, 'hidden', 'the mission waits for the Great Hall');
  assert.ok(!q.list().some((v) => v.zone === 'kursaal'), 'not in the journal yet');
  visited.add('kursaal'); q.update();
  assert.equal(q.view('kursaal.curtain').state, 'active');
  assert.ok(events.some((e) => e.type === 'start' && e.quest === 'kursaal.curtain' && /New in the journal/.test(e.line)));
  assert.equal(q.current('kursaal').id, 'kursaal.curtain', 'in the Kursaal, its own quest comes first');
  const order = [];
  const F = KURSAAL.flags;
  for (const f of [F.fuseFitted, F.lightsOn, F.winchWound, F.curtainUp, F.organPlayed]) {
    order.push(q.view('kursaal.curtain').current.id);
    state.setFlag(f); q.update();
  }
  assert.deepEqual(order, ['fuse', 'workLights', 'winch', 'curtain', 'organ']);
  assert.equal(q.view('kursaal.curtain').state, 'done');
  state.setFlag(KURSAAL.pages[0]); q.update();
  assert.deepEqual(q.view('kursaal.score').current.progress, { n: 1, total: 2 });
  assert.equal(q.found('score').length, 1);
  state.setFlag(KURSAAL.pages[1]); q.update();
  assert.equal(q.view('kursaal.score').state, 'done');
});

test('every quest and note in the data is well formed', () => {
  for (const defs of [greatHall, kursaal]) {
    for (const quest of defs.quests) {
      assert.match(quest.id, /^[a-z][A-Za-z]*\.[a-z][A-Za-z]*$/, quest.id);
      assert.ok(quest.title && quest.zone && quest.steps.length, quest.id);
      for (const s of quest.steps) {
        assert.ok(s.text && s.done && s.when, `${quest.id}.${s.id}`);
        let last = -1;
        for (const h of s.hints || []) { assert.ok(h.after > last || (h.after === 0 && last === -1), `${quest.id}.${s.id}: hints in time order`); last = h.after; assert.ok(h.text); }
        for (const t of [s.target, ...(s.hints || []).map((h) => h.target)].filter(Boolean)) assert.ok(t.zone && t.pos.length === 3 && t.pos.every(Number.isFinite), `${quest.id}.${s.id} target`);
      }
    }
    for (const n of defs.notes) assert.ok(n.id && n.title && n.text && ['note', 'score'].includes(n.kind), n.id);
  }
  assert.throws(() => new Quests(new GameState()).add(greatHall).add(greatHall), /twice/);
});

test('quest records survive a save round trip and bad data is cleaned', () => {
  const s = new GameState();
  s.setQuest('x.y', { on: true, end: false, done: ['a', 'a', 3], cur: 'b', since: 12.5, hint: 1 });
  const back = new GameState(JSON.parse(JSON.stringify(s.toJSON())));
  assert.deepEqual(back.quest('x.y'), { on: true, end: false, done: ['a'], cur: 'b', since: 12.5, hint: 1 });
  const bad = new GameState({ v: 1, quests: { q: 'nope', r: { since: -5, hint: 'x', done: 'a' } }, visited: ['a', 'a', 7] });
  assert.equal(bad.quest('q'), null);
  assert.deepEqual(bad.quest('r'), { on: false, end: false, done: [], cur: null, since: 0, hint: 0 });
  assert.deepEqual(bad.data.visited, ['a']);
  assert.equal(bad.visit('a'), false);
  assert.equal(bad.visit('b'), true);
  assert.equal(bad.hasVisited('b'), true);
});
