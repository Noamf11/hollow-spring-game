// Talking and echoes (src/game/dialogue.js), in Node, with small made-up people.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameState } from '../../src/game/state.js';
import { Quests, check } from '../../src/game/quests.js';
import { Dialogue, validateCast, readTime, echoLength } from '../../src/game/dialogue.js';
import { CAST } from '../../src/game/dialogue/index.js';
import { ID_RE } from '../../src/net/protocol.js';

// A townsperson with a first talk that gives a task (with a choice), and a reminder after it.
const FIX = () => ({
  npcs: [
    { id: 'z.npc.ada', name: 'Ada', kind: 'townsfolk', zone: 'z', pos: [0, 0, 0], yaw: 0, pose: 'stand', look: {},
      talk: [{ when: { not: 'story.task' }, node: 'z.ada.hello' }, { node: 'z.ada.again' }] },
    { id: 'z.npc.ben', name: 'Ben', kind: 'townsfolk', zone: 'z', pos: [3, 0, 0], show: 'story.benBack',
      talk: [{ node: 'z.ben.hi' }] },
    { id: 'y.npc.cy', name: 'Cy', kind: 'townsfolk', zone: 'y', pos: [0, 0, 0], talk: [{ when: 'never', node: 'z.ben.hi' }] },
  ],
  nodes: [
    { id: 'z.ada.hello', speaker: 'z.npc.ada', text: 'You came back.', next: 'z.ada.ask' },
    { id: 'z.ada.ask', speaker: 'z.npc.ada', text: 'Will you open the valve?', set: { 'story.asked': true },
      choices: [
        { text: 'I will.', next: 'z.ada.thanks', set: { 'story.task': true } },
        { text: 'Which valve?', next: 'z.ada.which', need: { not: 'z.valveOpen' } },
        { text: 'It is open already.', next: 'z.ada.done', need: 'z.valveOpen' },
        { text: 'Not now.' },
      ] },
    { id: 'z.ada.which', speaker: 'z.npc.ada', text: 'The one by the pool.', next: 'z.ada.ask' },
    { id: 'z.ada.thanks', speaker: 'player', text: 'I will see to it.' },
    { id: 'z.ada.done', speaker: 'z.npc.ada', text: 'So it is.' },
    { id: 'z.ada.again', speaker: 'z.npc.ada', text: 'The valve, remember?' },
    { id: 'z.ben.hi', speaker: 'z.npc.ben', text: 'Back again.' },
  ],
  echoes: [
    { id: 'z.echo.song', zone: 'z', title: 'A song', at: [10, 0, 0], radius: 4, when: 'story.task',
      figures: [{ id: 'singer', name: 'The singer', pos: [10, 0, 0], path: [[11, 0, 3]] }, { id: 'boy', name: 'A boy', pos: [9, 0, 0] }],
      lines: [{ who: 'singer', text: 'One more time.', t: 0 }, { who: 'boy', text: 'Again?', t: 2.5 }],
      set: { 'story.heardSong': true } },
    { id: 'z.echo.other', zone: 'z', title: 'Another', at: [11, 0, 0], radius: 4, when: 'story.heardSong',
      figures: [{ id: 'a', pos: [11, 0, 0] }], lines: [{ who: 'a', text: 'Hm.', t: 0 }] },
  ],
});

// A dialogue over a real GameState, flags set the way the zones set them, events recorded.
function make(cast = FIX()) {
  const state = new GameState();
  const sets = [], events = [];
  const ctx = { flag: (n) => state.flag(n), tokens: () => ({ n: 0, total: 0 }), visited: () => false };
  const d = new Dialogue({ ctx, set: (n, v) => { sets.push([n, v]); state.setFlag(n, v); }, onEvent: (e) => events.push(e) });
  d.add(cast);
  events.length = 0;
  return { d, state, sets, events, ctx, types: () => events.map((e) => e.type) };
}
const run = (d, seconds, at) => { for (let t = 0; t < seconds; t += 0.1) d.update(0.1, at); };

test('who is here: show conditions and zones', () => {
  const { d, state } = make();
  assert.deepEqual(d.present('z').map((p) => p.id), ['z.npc.ada']);
  state.setFlag('story.benBack', true);
  assert.deepEqual(d.present('z').map((p) => p.id), ['z.npc.ada', 'z.npc.ben']);
  assert.deepEqual(d.present('y').map((p) => p.id), ['y.npc.cy']);
  assert.equal(d.canTalk('y.npc.cy'), false, 'nothing to say: no talk opens');
  assert.equal(d.start('y.npc.cy'), false);
  assert.equal(d.start('nobody'), false);
});

test('a talk: lines, choices filtered by need, flags, seen: lines, the end', () => {
  const { d, state, sets, events, types } = make();
  assert.equal(d.opening('z.npc.ada'), 'z.ada.hello');
  assert.equal(d.start('z.npc.ada'), true);
  assert.equal(d.start('z.npc.ada'), false, 'one talk at a time');
  assert.deepEqual(types(), ['start', 'line']);
  assert.equal(events[0].cue, 'talkOpen');
  assert.equal(d.current.text, 'You came back.');
  assert.equal(d.current.name, 'Ada');
  assert.equal(state.flag('seen:z.ada.hello'), true);
  assert.equal(d.choose(0), false, 'no choices on this line');
  d.next();
  assert.equal(state.flag('story.asked'), true, "a line's flags are set when it is shown");
  const ch = events.filter((e) => e.type === 'choices').at(-1);
  assert.deepEqual(ch.choices.map((c) => c.text), ['I will.', 'Which valve?', 'Not now.'], 'need hides the third');
  assert.equal(d.next(), false, 'choices wait for an answer');
  d.choose(1);                                  // which valve? -> and back to the question
  assert.equal(d.current.node, 'z.ada.which');
  d.next();
  assert.equal(d.current.node, 'z.ada.ask');
  state.setFlag('z.valveOpen', true);
  d.leave(); d.start('z.npc.ada'); d.next();
  assert.deepEqual(d.current.choices, ['I will.', 'It is open already.', 'Not now.'], 'need is read again each time');
  d.choose(0);
  assert.equal(state.flag('story.task'), true, "a choice's flags are set");
  assert.equal(d.current.speaker, 'player');
  assert.equal(d.current.name, 'You');
  d.next();
  assert.equal(d.talking, false);
  const end = events.at(-1);
  assert.equal(end.type, 'end'); assert.equal(end.why, 'done');
  assert.ok(sets.some(([n]) => n === 'seen:z.ada.thanks'));
  // the second time, the talk opens differently
  assert.equal(d.opening('z.npc.ada'), 'z.ada.again');
});

test('a choice without next ends the talk; leave() ends it at once', () => {
  const { d, events } = make();
  d.start('z.npc.ada'); d.next(); d.choose(2);   // Not now.
  assert.equal(d.talking, false);
  assert.equal(events.at(-1).why, 'done');
  d.start('z.npc.ada'); d.leave();
  assert.equal(events.at(-1).why, 'left');
});

test('a quest sees the flags a talk sets (the same conditions, the same state)', () => {
  const { d, state } = make();
  const q = new Quests(state, { tokens: () => ({ n: 0, total: 0 }), time: () => 0 });
  q.add({ quests: [{ id: 'z.q', zone: 'z', title: 'Ask Ada', steps: [{ id: 'ask', text: 'Talk to Ada', when: 'story.task' }, { id: 'more', text: 'x', when: 'never' }] }] });
  assert.deepEqual(q.view('z.q').steps.map((s) => s.done), [false, false]);
  d.start('z.npc.ada'); d.next(); d.choose(0); d.next();
  q.update();
  assert.deepEqual(q.view('z.q').steps.map((s) => s.done), [true, false]);
  assert.equal(check({ all: ['seen:z.ada.ask', 'story.task'] }, { flag: (n) => state.flag(n) }), true);
});

test('echoes: when, radius, timing, once only', () => {
  const { d, state, events, types } = make();
  const at = (x, zone = 'z', y = 0) => ({ zone, pos: { x, y, z: 0 } });
  run(d, 1, at(10));
  assert.equal(d.playing, null, 'its condition does not hold yet');
  state.setFlag('story.task', true);
  run(d, 1, at(20));
  assert.equal(d.playing, null, 'too far away');
  run(d, 1, at(10, 'z', 5));
  assert.equal(d.playing, null, 'on a floor above');
  d.update(0.1, at(9));
  assert.equal(d.playing.id, 'z.echo.song', 'the nearer one, in the order given');
  assert.deepEqual(types().slice(-2), ['echoStart', 'echoLine'], 'a line at t = 0 shows at once');
  assert.equal(events.at(-2).cue, 'echoShimmer');
  assert.equal(events.at(-1).name, 'The singer');
  assert.ok(events.at(-1).seconds <= 2.5 + 1e-9, 'a line steps aside for the next');
  run(d, 2.0, at(9));
  assert.equal(events.filter((e) => e.type === 'echoLine').length, 1);
  run(d, 0.6, at(9));
  assert.equal(events.filter((e) => e.type === 'echoLine').length, 2, 'the second line at 2.5 s');
  assert.equal(state.flag('z.echo.song'), false, 'not played until the end');
  const len = echoLength(FIX().echoes[0]);
  assert.ok(len > 2.5 + readTime('Again?'), 'it lasts past its last line');
  run(d, len, at(9));
  const end = events.find((e) => e.type === 'echoEnd');
  assert.equal(end.done, true);
  assert.equal(state.flag('z.echo.song'), true);
  assert.equal(state.flag('story.heardSong'), true);
  assert.deepEqual(d.seenEchoes().map((e) => e.title), ['A song']);
  // the other echo near by may play now, but never the first one again
  run(d, 30, at(10));
  assert.equal(events.filter((e) => e.type === 'echoStart' && e.echo === 'z.echo.song').length, 1, 'played once only');
  assert.equal(events.filter((e) => e.type === 'echoEnd' && e.echo === 'z.echo.other' && e.done).length, 1);
});

test('echoes: leaving half way stops one, and it plays again from the start', () => {
  const { d, state, events } = make();
  state.setFlag('story.task', true);
  const at = (x, zone = 'z') => ({ zone, pos: { x, y: 0, z: 0 } });
  d.update(0.1, at(10));
  run(d, 1, at(10));
  run(d, 0.2, at(40));
  assert.equal(d.playing, null);
  assert.equal(events.at(-1).type, 'echoEnd'); assert.equal(events.at(-1).done, false);
  assert.equal(state.flag('z.echo.song'), false);
  d.update(0.1, at(10));
  assert.equal(d.playing.id, 'z.echo.song');
  d.update(0.1, at(10, 'elsewhere'));
  assert.equal(d.playing, null, 'a zone change stops it too');
});

test('an echo waits while a talk goes on', () => {
  const { d, state } = make();
  state.setFlag('story.task', true);
  d.start('z.npc.ada');
  d.update(0.1, { zone: 'z', pos: { x: 10, y: 0, z: 0 } });
  assert.equal(d.playing, null);
  d.leave();
  d.update(0.1, { zone: 'z', pos: { x: 10, y: 0, z: 0 } });
  assert.equal(d.playing.id, 'z.echo.song');
});

test('flags set by talking survive a save and a load', () => {
  const { d, state } = make();
  state.setFlag('story.task', true);
  d.update(0.1, { zone: 'z', pos: { x: 10, y: 0, z: 0 } });
  run(d, 40, { zone: 'z', pos: { x: 10, y: 0, z: 0 } });
  d.start('z.npc.ada'); d.next();     // (the task is given: the reminder)
  const saved = JSON.parse(JSON.stringify(state.toJSON()));
  const again = make();
  again.state.data = new GameState(saved).data;
  assert.equal(again.state.flag('seen:z.ada.again'), true);
  assert.equal(again.d.played('z.echo.song'), true);
  assert.equal(again.d.opening('z.npc.ada'), 'z.ada.again');
  run(again.d, 5, { zone: 'z', pos: { x: 10, y: 0, z: 0 } });
  assert.notEqual(again.d.playing && again.d.playing.id, 'z.echo.song', 'a loaded game does not replay it');
});

test('validateCast finds mistakes in the data', () => {
  assert.deepEqual(validateCast(FIX()), []);
  const bad = FIX();
  bad.nodes.push({ id: 'z.ada.hello', speaker: 'z.npc.ada', text: 'twice' });
  bad.nodes.push({ id: 'z.x', speaker: 'z.npc.nobody', text: 'Hm', next: 'z.nowhere', choices: [{ text: 'a' }, { text: 'b' }, { text: 'c' }, { text: 'd', next: 'z.void' }] });
  bad.npcs.push({ id: 'z.npc.dot', name: 'Dot', zone: 'z', pos: [0, 0], pose: 'fly', talk: [{ node: 'z.none' }] });
  bad.echoes.push({ id: 'z.echo.bad', zone: 'z', at: [0, 0, 0], radius: 0, figures: [{ id: 'a', pos: [0, 0, 0], path: [[0, 0, 5], [1, 1, 2]] }], lines: [{ who: 'b', text: 'x', t: 1 }], set: { f: {} } });
  const p = validateCast(bad).join('\n');
  for (const s of ['z.ada.hello is defined twice', 'speaker z.npc.nobody', 'next z.nowhere', 'choice 4 leads to z.void', 'more than 3 choices',
    'pos must be [x, y, z]', 'unknown pose fly', 'talk opens with z.none', 'radius must be more than 0', 'goes back in time', 'b, who is not one of its figures', 'flag f must be'])
    assert.ok(p.includes(s), 'finds: ' + s + '\n' + p);
  assert.throws(() => make().d.add({ nodes: [{ id: 'z.ada.hello', speaker: 'player', text: 'x' }] }), /twice/);
});

test('the real cast (src/game/dialogue/index.js) is valid and its flags can be shared in co-op', () => {
  assert.deepEqual(validateCast(CAST), []);
  const { d } = make({ npcs: [], nodes: [], echoes: [] });
  d.add(CAST);
  // the shared world takes ids of up to 4 dotted parts of letters, digits and _ (src/net/protocol.js)
  const bad = d.flagNames().filter((n) => !ID_RE.test(n));
  assert.deepEqual(bad, [], 'flags co-op cannot share');
  assert.ok(d.flagNames().length <= 150, 'the shared world keeps 200 ids in all: leave room for the zones');
});
