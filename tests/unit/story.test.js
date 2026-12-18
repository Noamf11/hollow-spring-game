// The dive story as data (docs/dive.md): the cast and its lines (src/game/dialogue/), the chain of
// missions (src/game/story/chain.js), the finds, the radio and the flags the zones promise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAST } from '../../src/game/dialogue/index.js';
import { CHAIN, linkFiles, linkQuest } from '../../src/game/story/chain.js';
import { ZONES, ZONE_FLAGS, STATIONS, station } from '../../src/game/story/flags.js';
import { KURSAAL } from '../../src/game/kursaal.js';
import { check, Quests } from '../../src/game/quests.js';
import { GameState } from '../../src/game/state.js';
import * as greatHall from '../../src/game/quests/greatHall.js';
import * as kursaal from '../../src/game/quests/kursaal.js';
import * as town from '../../src/game/quests/town.js';
import * as deep from '../../src/game/quests/deep.js';
import { FINDS, list, money, sentFlag, LAST } from '../../src/game/finds.js';
import { RADIO, Radio } from '../../src/game/radio.js';
import { objective, Nudge, Arrivals, areaOf, roomOf, ROOM_COUNT } from '../../src/game/story/guide.js';

const ALL_FILES = [greatHall, kursaal, town, deep];
// The files the story owns (the Kursaal's quests belong to its builder and have their own tests).
const STORY_FILES = [greatHall, kursaal, town, deep];
const QUESTS = new Map(ALL_FILES.flatMap((f) => f.quests).map((q) => [q.id, q]));
const NODES = new Map(CAST.nodes.map((n) => [n.id, n]));
const NPCS = new Map(CAST.npcs.map((n) => [n.id, n]));
const LOOK = {
  age: ['young', 'adult', 'old'], build: ['slight', 'average', 'heavy'], hat: ['none', 'cap', 'hat', 'scarf'],
  extra: ['apron', 'glasses', 'cane', 'beard', 'bag', 'gloves'], pose: ['stand', 'sit', 'lean', 'work'],
};
const words = (t) => t.trim().split(/\s+/).length;
const isPos = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

// Every leaf of a condition: { kind: 'flag' | 'done' | 'visited' | 'tokens', id }.
function leaves(cond, out = []) {
  if (cond === undefined || cond === null || typeof cond === 'boolean') return out;
  if (typeof cond === 'string') { out.push({ kind: 'flag', id: cond }); return out; }
  if (Array.isArray(cond)) { cond.forEach((c) => leaves(c, out)); return out; }
  if (typeof cond !== 'object') throw new Error('not a condition: ' + cond);
  if ('all' in cond) cond.all.forEach((c) => leaves(c, out));
  else if ('any' in cond) cond.any.forEach((c) => leaves(c, out));
  else if ('not' in cond) leaves(cond.not, out);
  else if ('flag' in cond) out.push({ kind: 'flag', id: cond.flag });
  else if ('count' in cond) cond.count.forEach((id) => out.push({ kind: 'flag', id }));
  else if ('done' in cond) out.push({ kind: 'done', id: cond.done });
  else if ('visited' in cond) out.push({ kind: 'visited', id: cond.visited });
  else if ('tokens' in cond) out.push({ kind: 'tokens', id: cond.tokens });
  else throw new Error('unknown condition ' + JSON.stringify(cond));
  return out;
}

// Every condition in the story's data, with where it was found.
function conditions() {
  const out = [];
  for (const f of STORY_FILES) for (const q0 of f.quests) {
    const q = linkQuest(q0);
    out.push([q.id + ' start', q.start]);
    for (const s of q.steps) out.push([`${q.id}.${s.id}`, s.when]);
  }
  for (const n of CAST.npcs) {
    out.push([n.id + ' show', n.show]);
    n.talk.forEach((t, i) => out.push([`${n.id} talk ${i}`, t.when]));
  }
  for (const n of CAST.nodes) for (const c of n.choices || []) out.push([n.id + ' choice', c.need]);
  for (const e of CAST.echoes) out.push([e.id + ' when', e.when]);
  for (const l of RADIO) out.push(['radio ' + l.id, l.when]);
  return out.filter(([, c]) => c !== undefined);
}

// Flags the story itself sets: lines, choices, echoes (their `set` and their own id), seen:<node>.
function storySets() {
  const set = new Set();
  for (const n of CAST.nodes) {
    for (const k of Object.keys(n.set || {})) set.add(k);
    for (const c of n.choices || []) for (const k of Object.keys(c.set || {})) set.add(k);
    set.add('seen:' + n.id);
  }
  for (const l of RADIO) set.add('radio.' + l.id);
  for (const e of CAST.echoes) { set.add(e.id); for (const k of Object.keys(e.set || {})) set.add(k); }
  return set;
}

test('ids are unique across townsfolk, lines and echoes', () => {
  const ids = [...CAST.npcs, ...CAST.nodes, ...CAST.echoes].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length, ids.filter((id, i) => ids.indexOf(id) !== i).join(', '));
});

test('every line leads to lines that exist, and no talk goes round in a circle', () => {
  for (const n of CAST.nodes) {
    assert.ok(n.text && typeof n.text === 'string', n.id);
    if (n.next !== undefined) assert.ok(NODES.has(n.next), `${n.id} -> ${n.next}`);
    for (const c of n.choices || []) { assert.ok(c.text, n.id); assert.ok(NODES.has(c.next), `${n.id} choice -> ${c.next}`); }
    assert.ok(!(n.next && n.choices), `${n.id}: next or choices, not both`);
  }
  // every path from a talk's first line ends, after 2 to 6 lines
  const paths = (id, seen = []) => {
    assert.ok(!seen.includes(id), 'a circle: ' + [...seen, id].join(' -> '));
    const n = NODES.get(id), next = n.choices ? n.choices.map((c) => c.next) : n.next ? [n.next] : [];
    return next.length ? next.flatMap((x) => paths(x, [...seen, id])) : [seen.length + 1];
  };
  for (const npc of CAST.npcs) for (const t of npc.talk) {
    assert.ok(NODES.has(t.node), `${npc.id} talks with ${t.node}`);
    for (const len of paths(t.node)) assert.ok(len >= 2 && len <= 6, `${t.node}: a talk of ${len} lines`);
  }
});

test('every speaker is a townsperson or the player; every echo line has its figure', () => {
  for (const n of CAST.nodes) assert.ok(n.speaker === 'player' || NPCS.has(n.speaker), `${n.id}: speaker ${n.speaker}`);
  for (const e of CAST.echoes) {
    const ids = e.figures.map((f) => f.id);
    assert.equal(new Set(ids).size, ids.length, e.id + ': figure ids unique');
    let t = -1;
    for (const l of e.lines) {
      assert.ok(ids.includes(l.who), `${e.id}: ${l.who} speaks but is not there`);
      assert.ok(Number.isFinite(l.t) && l.t > t, `${e.id}: lines in time order`); t = l.t;
    }
  }
});

test('every line that is only reached by talking is reachable (no orphans)', () => {
  const reached = new Set();
  const walk = (id) => { if (reached.has(id)) return; reached.add(id); const n = NODES.get(id); if (n.next) walk(n.next); for (const c of n.choices || []) walk(c.next); };
  for (const npc of CAST.npcs) for (const t of npc.talk) walk(t.node);
  assert.deepEqual(CAST.nodes.map((n) => n.id).filter((id) => !reached.has(id)), []);
});

test('townsfolk and echoes stand in known zones, at real numbers, with a valid look', () => {
  const look = (l, who) => {
    assert.ok(LOOK.age.includes(l.age) && LOOK.build.includes(l.build) && LOOK.hat.includes(l.hat), who);
    assert.ok(l.height > 0.8 && l.height < 2.1, who + ' height');
    for (const c of [l.skin, l.top, l.bottom]) assert.match(c, /^#[0-9a-f]{6}$/i, who);
    assert.ok(l.hair === null || /^#[0-9a-f]{6}$/i.test(l.hair), who + ' hair');
    assert.ok(Array.isArray(l.extra) && l.extra.every((x) => LOOK.extra.includes(x)), who + ' extra');
  };
  for (const n of CAST.npcs) {
    assert.ok(ZONES.includes(n.zone), `${n.id}: zone ${n.zone}`);
    assert.ok(n.name && n.kind === 'townsfolk' && isPos(n.pos) && Number.isFinite(n.yaw) && LOOK.pose.includes(n.pose), n.id);
    look(n.look, n.id);
    assert.ok(n.talk.length && n.talk[n.talk.length - 1].when === undefined, `${n.id}: the last talk always applies`);
  }
  for (const e of CAST.echoes) {
    assert.ok(ZONES.includes(e.zone), `${e.id}: zone ${e.zone}`);
    assert.ok(e.title && isPos(e.at) && e.radius > 0 && e.figures.length && e.lines.length, e.id);
    for (const f of e.figures) {
      assert.ok(f.name && isPos(f.pos) && Number.isFinite(f.yaw) && LOOK.pose.includes(f.pose), `${e.id}.${f.id}`);
      look(f.look, `${e.id}.${f.id}`);
      for (const p of f.path || []) assert.ok(p.length === 3 && p.every(Number.isFinite), `${e.id}.${f.id} path`);
    }
  }
});

test('no line is longer than 40 words (and most are much shorter)', () => {
  const texts = [...CAST.nodes.flatMap((n) => [n.text, ...(n.choices || []).map((c) => c.text)]), ...CAST.echoes.flatMap((e) => e.lines.map((l) => l.text))];
  for (const t of texts) assert.ok(words(t) <= 40, `${words(t)} words: ${t}`);
  const mean = texts.reduce((a, t) => a + words(t), 0) / texts.length;
  assert.ok(mean <= 20, 'lines are short on average: ' + mean.toFixed(1));
});

test('the chain is one line through 7 missions that all exist', () => {
  assert.ok(CHAIN.length === 7, CHAIN.length + ' missions');
  assert.equal(new Set(CHAIN).size, CHAIN.length, 'no mission twice');
  for (const id of CHAIN) assert.ok(QUESTS.has(id), id + ' is in a quest file');
  // each one starts exactly when the one before is complete (and its own start, if any, holds)
  const linked = new Map(linkFiles(ALL_FILES).flatMap((f) => f.quests).map((q) => [q.id, q]));
  const ctx = (done) => ({ flag: () => true, tokens: () => ({ n: 8, total: 8 }), visited: () => true, done: (id) => done.has(id) });
  CHAIN.forEach((id, i) => {
    const q = linked.get(id);
    assert.equal(q.order, i + 1, id + ': journal order follows the story');
    if (i === 0) { assert.equal(check(q.start, ctx(new Set())), true, 'the first mission is open from the start'); return; }
    const before = new Set(CHAIN.slice(0, i - 1));
    assert.equal(check(q.start, ctx(before)), false, `${id} waits for ${CHAIN[i - 1]}`);
    assert.equal(check(q.start, ctx(new Set([...before, CHAIN[i - 1]]))), true, `${id} starts after ${CHAIN[i - 1]}`);
    const asks = leaves(q.start).filter((l) => l.kind === 'done').map((l) => l.id);
    assert.deepEqual(asks, [CHAIN[i - 1]], id + ' depends on its predecessor only');
  });
  // the side quests come after the story in the journal, and are not held back by it
  for (const q of linked.values()) if (!CHAIN.includes(q.id)) {
    assert.ok(q.order > CHAIN.length, q.id + ' is listed after the story');
    assert.ok(!leaves(q.start).some((l) => l.kind === 'done'), q.id + ' does not wait for a mission');
  }
});

test('each mission the story owns tells you where to go first, and is well formed', () => {
  const mine = new Set(STORY_FILES.flatMap((f) => f.quests).map((q) => q.id));
  for (const id of CHAIN.filter((x) => mine.has(x))) {
    const q = QUESTS.get(id), s = q.steps[0];
    const target = (s.hints && s.hints[0] && s.hints[0].target) || s.target;
    assert.ok(target && target.zone && isPos(target.pos), id + ': its first hint marks a place on the map');
    assert.ok(q.title && q.about, id);
    for (const st of q.steps) {
      assert.ok(st.text && st.done && st.when, `${id}.${st.id}`);
      for (const t of [st.target, ...(st.hints || []).map((h) => h.target)].filter(Boolean)) assert.ok(t.zone && isPos(t.pos), `${id}.${st.id} target`);
    }
  }
  for (const f of STORY_FILES) for (const n of f.notes) assert.ok(n.id && n.title && n.text && ['note', 'score'].includes(n.kind), n.id);
});

test('every flag a condition waits for is set by the story or promised by a zone', () => {
  const sets = storySets(), quests = new Set(QUESTS.keys());
  const notes = new Set(ALL_FILES.flatMap((f) => f.notes).map((n) => n.id));
  const missing = [];
  for (const [where, cond] of conditions()) {
    for (const l of leaves(cond)) {
      if (l.kind === 'done' && !quests.has(l.id)) missing.push(`${where}: quest ${l.id}`);
      if (l.kind === 'visited' && !ZONES.includes(l.id.split('.')[0])) missing.push(`${where}: zone ${l.id}`);
      if (l.kind === 'tokens' && !ZONES.includes(l.id)) missing.push(`${where}: tokens of ${l.id}`);
      if (l.kind === 'flag' && !sets.has(l.id) && !ZONE_FLAGS.has(l.id)) missing.push(`${where}: flag ${l.id}`);
      if (l.kind === 'flag' && l.id.startsWith('seen:')) assert.ok(NODES.has(l.id.slice(5)), where + ': ' + l.id);
    }
  }
  assert.deepEqual(missing, []);
  // a note the story hands out (Blandine's letter, Inès's page) is a note some quest file knows
  for (const k of sets) if (!k.startsWith('seen:') && /\.(note\.|score\d)/.test(k)) assert.ok(notes.has(k), k + ' is a note in a quest file');
  // and the flags the story sets itself are the story's, or such a note
  for (const k of sets) if (!k.startsWith('seen:') && !CAST.echoes.some((e) => e.id === k)) assert.ok(k.startsWith('story.') || k.startsWith('radio.') || notes.has(k), 'unexpected flag set by a line: ' + k);
});

// The six air stations are the ids the zones register with game.dive.station() (setting one up
// sets '<id>.set'): the square, the Great Hall, the Kursaal, and three in the Deep's layout.
test('the air stations are numbered in story order, by the ids the zones give them', () => {
  assert.equal(STATIONS.length, 6);
  assert.deepEqual(STATIONS.slice(0, 3), ['town.station1', 'greatHall.station1', 'kursaal.station1']);
  assert.deepEqual(STATIONS.slice(3), ['deep.station.arrival', 'deep.station.stage', 'deep.station.descent']);
  assert.equal(station(1), 'town.station1.set');
  for (let n = 1; n <= 6; n++) assert.ok(ZONE_FLAGS.has(station(n)), station(n) + ' is promised by a zone');
});

test('the radio: lines are short, in order, and play one at a time as the story goes', () => {
  assert.equal(new Set(RADIO.map((l) => l.id)).size, RADIO.length, 'radio ids are unique');
  for (const l of RADIO) assert.ok(words(l.text) <= 40, `${l.id}: ${words(l.text)} words`);
  const state = new GameState(), r = new Radio(state, { flag: (n) => state.flag(n), done: () => false, tokens: () => ({ n: 0, total: 0 }), visited: () => false });
  assert.equal(r.update(), null, 'silent at the start');
  state.setFlag(station(1), true);
  assert.equal(r.update().id, 'check');
  assert.equal(r.update(), null, 'a line plays once');
});

test('finds: values, flags and the company list add up', () => {
  assert.equal(new Set(FINDS.map((f) => f.id)).size, FINDS.length);
  for (const f of FINDS) { assert.match(f.id, /^find\.[a-zA-Z]+\.[a-zA-Z]+$/); assert.ok(f.value > 0 && f.weight > 0 && f.name && isPos(f.lies.pos), f.id); }
  assert.equal(FINDS.filter((f) => f.last).length, 1, 'one last find');
  assert.equal(LAST, 'find.deep.prompterBook');
  const flags = {}, ctx = { flag: (n) => flags[n] };
  const total = FINDS.reduce((a, f) => a + f.value, 0);
  assert.deepEqual(money(ctx), { earned: 0, missing: total, total });
  flags[FINDS[0].id] = true;
  assert.equal(list(ctx)[0].state, 'found');
  flags[sentFlag(FINDS[0].id)] = true;
  assert.equal(list(ctx)[0].state, 'sent');
  assert.equal(money(ctx).earned, FINDS[0].value);
});

// The whole story, start to escape: each step sets the flags a player would, the way a zone's play
// file or a dialogue line does, and the next mission must start as soon as the last is complete.
test('playing the story through: the van, the hall, the Kursaal, the breach, the Deep, the escape', () => {
  const state = new GameState(), visited = new Set(), events = [], radio = [];
  const q = new Quests(state, { tokens: () => ({ n: 0, total: 8 }), visited: (id) => visited.has(id), time: () => 0 }, (e) => events.push(e));
  for (const f of linkFiles(ALL_FILES)) q.add(f);
  const r = new Radio(state, q.ctx, (l) => radio.push(l.id));
  const set = (...fl) => { fl.forEach((f) => state.setFlag(f, true)); q.update(); q.update(); while (r.update()); };
  const sendAll = (ids) => ids.forEach((id) => set(id, sentFlag(id)));
  const active = () => CHAIN.filter((id) => q.view(id).state === 'active');
  const next = (id) => { assert.equal(q.view(id).state, 'done', id + ' is done'); const i = CHAIN.indexOf(id); if (i + 1 < CHAIN.length) assert.deepEqual(active(), [CHAIN[i + 1]], `after ${id}, ${CHAIN[i + 1]} is the one mission open`); };
  assert.deepEqual(active(), ['town.van'], 'only the van is open at the start');
  // 1 the van in the square: the contact (his talk is data, tested above), the kit, air station 1
  const talk = CAST.npcs.find((n) => n.id === 'town.npc.contact');
  const first = talk.talk.find((t) => t.when === undefined || check(t.when, q.ctx));
  assert.equal(first.node, 'town.contact.hello', 'the contact greets you first');
  set('story.contact.met'); set('story.kit.taken'); assert.equal(q.view('town.van').state, 'active');
  set(station(1)); next('town.van');
  // 2 the hall's lamps, then 3 its finds
  set(station(2), 'greatHall.lampsOn'); next('greatHall.lamps');
  visited.add('greatHall');
  const hall = FINDS.filter((f) => f.zone === 'greatHall').map((f) => f.id);
  hall.forEach((id) => set(id)); assert.equal(q.view('greatHall.finds').state, 'active', 'found is not yet sent');
  sendAll(hall); visited.add('kursaal'); q.update(); next('greatHall.finds');
  // 4 the Kursaal
  set(station(3));
  const kur = FINDS.filter((f) => f.zone === 'kursaal').map((f) => f.id);
  kur.forEach((id) => set(id)); sendAll(kur); next('kursaal.finds');
  // 5 the breach
  set(KURSAAL.flags.breachFound); assert.equal(q.view('kursaal.breach').state, 'active');
  set('deep.entered'); next('kursaal.breach');
  // 6 the Deep: four of six
  const dist = FINDS.filter((f) => f.zone.startsWith('deep.') && !f.last).map((f) => f.id);
  set(station(4)); dist.slice(0, 3).forEach((id) => set(id)); assert.equal(q.view('deep.finds').state, 'active', 'three are not enough');
  set(dist[3]); sendAll(dist.slice(0, 4)); next('deep.finds');
  // 7 the Book wakes the city; the escape; the van
  set(station(5), station(6), LAST, 'deep.cityAwake', sentFlag(LAST));
  assert.equal(q.view('deep.escape').state, 'active');
  set('deep.escaped');
  const truth = talk.talk.find((t) => t.when === undefined || check(t.when, q.ctx));
  assert.equal(truth.node, 'town.contact.truth', 'at the van the company’s reason comes out');
  set('story.ending'); assert.equal(q.view('deep.escape').state, 'done');
  assert.ok(events.some((e) => e.type === 'complete' && e.quest === CHAIN[CHAIN.length - 1]), 'the story ends');
  assert.equal(money(q.ctx).earned, hall.concat(kur, dist.slice(0, 4), [LAST]).reduce((a, id) => a + FINDS.find((f) => f.id === id).value, 0));
  assert.deepEqual(radio, RADIO.map((l) => l.id).filter((id) => radio.includes(id)), 'radio lines keep their order');
  for (const id of ['check', 'hallDone', 'kursaalDone', 'breach', 'awake', 'escaped']) assert.ok(radio.includes(id), 'radio line ' + id);
});

// What the screen says to do (src/game/story/guide.js, shown by src/play/story.js): always the open
// mission's step, handed on as each mission ends; the radio repeats the advice after a minute
// without progress; each area is named as you come into it.
test('the guide: the objective follows the chain, the radio nudges, areas are named', () => {
  const state = new GameState(), visited = new Set();
  const q = new Quests(state, { tokens: () => ({ n: 0, total: 8 }), visited: (id) => visited.has(id), time: () => 0 });
  for (const f of linkFiles(ALL_FILES)) q.add(f);
  const set = (...fl) => { fl.forEach((f) => state.setFlag(f, true)); q.update(); q.update(); };
  let o = objective(q);
  assert.equal(o.mission, 'town.van');
  assert.match(o.title + ' ' + o.text, /van/, 'a new game names the van');
  assert.ok(o.target && o.target.zone === 'town' && isPos(o.target.pos), 'and marks a place');
  set('story.contact.met', 'story.kit.taken'); assert.equal(objective(q).step, 'station');
  set(station(1)); o = objective(q);
  assert.equal(o.mission, 'greatHall.lamps', 'the van done, the hall is next');
  assert.equal(o.target.zone, 'town', 'pointed at the north door from the square');
  visited.add('greatHall'); set(); assert.equal(objective(q).step, 'switch');
  set('greatHall.lampsOn'); assert.equal(objective(q).mission, 'greatHall.finds');
  // the radio: nothing for a minute, then the step's advice, not again until a clearer hint
  const n = new Nudge({ after: 60, gap: 45 });
  o = objective(q);
  assert.equal(n.update(59, o), null);
  const line = n.update(2, o);
  assert.ok(typeof line === 'string' && line.length > 10, line);
  assert.equal(n.update(100, o), null, 'once per hint');
  assert.equal(n.update(70, { ...o, hint: { level: 1, text: 'Look up.' } }), 'Look up.', 'a clearer hint is said');
  assert.equal(n.update(30, { ...o, step: 'next' }), null, 'a new step waits its minute again');
  // areas
  const a = new Arrivals({ cool: 25 });
  const t = (dt, z) => { const r = a.update(dt, z); return r && [r.title, r.first]; };
  assert.deepEqual(t(0.1, 'town'), ['The square', true]);
  assert.equal(t(5, 'town'), null);
  assert.deepEqual(t(5, 'kursaal'), ['The Kursaal', true]);
  assert.equal(t(5, 'town'), null, 'stepping back over the curb says nothing');
  assert.deepEqual(t(5, 'deep.shaft'), ['The breach', true]);
  assert.deepEqual(t(5, 'deep.opera'), ['The drowned city', true]);
  assert.equal(areaOf('deep.opera').sub, 'The Opera Palace');
  assert.deepEqual(t(60, 'kursaal'), ['The Kursaal', false], 'later, named again without the dip');
});

test('named rooms: a smaller title once per room, never on top of an area title', () => {
  const P = (x, y, z) => ({ x, y, z });
  // the Kursaal, from the foyer to the flies (feet positions)
  const k = (x, y, z) => (roomOf('kursaal', P(x, y, z)) || {}).title;
  assert.equal(k(0, 0, -63), undefined, 'the portico is the Kursaal itself');
  assert.equal(k(0, 0, -69), 'The vestibule');
  assert.equal(k(-6, 0, -80), 'The foyer');
  assert.equal(k(-10, 5.5, -80), 'The foyer gallery');
  assert.equal(k(0, -1, -95), 'The stalls');
  assert.equal(k(0, -4.2, -111), 'The orchestra pit');
  assert.equal(k(-9, 4.3, -100), 'The dress circle');
  assert.equal(k(-9, 8.8, -100), 'The upper circle');
  assert.equal(k(-10, 5.5, -110), 'The boxes');
  assert.equal(k(0, 12.6, -88), 'The projection booth');
  assert.equal(k(0, 0.6, -120), 'The stage');
  assert.equal(k(12, 0.6, -120), 'The wings');
  assert.equal(k(-12, 0.6, -115), 'The prompt corner');
  assert.equal(k(0, 8, -120), 'The fly galleries');
  // the square and the drowned Opera
  const t = (x, z, y = -0.9) => (roomOf('town', P(x, y, z)) || {}).title;
  assert.equal(t(0, -41, 0.3), 'The bandstand');
  assert.equal(t(22, -36), 'The lyre fountain');
  assert.equal(t(-36.5, -42), 'Pianos Bressolier');
  assert.equal(t(-41, -42), 'Bressolier’s back room');
  assert.equal(t(38, -38, 3.6), 'The flat over the pâtisserie');
  assert.equal(t(38, -38), 'The pâtisserie');
  assert.equal(t(0, -36), undefined, 'the open square has no smaller name');
  assert.equal(roomOf('deep.opera', P(0, -38, -110)).title, 'The Arrival');
  assert.equal(roomOf('deep.opera', P(0, -39, -184)).title, 'The painted flats');
  // the street, the hotel, the baths' entrance and roofs, from their own bookmarks
  const r = (zone, x, y, z) => (roomOf(zone, P(x, y, z)) || {}).title;
  assert.equal(r('street', -20.85, 6.8, 40.0), 'The footbridge');
  assert.equal(r('street', 10.4, -0.75, 50.4), 'Pharmacie de la Source');
  assert.equal(r('street', 0.6, -0.9, 34.4), 'The steps of the Grands Bains');
  assert.equal(r('street', 24.5, -1.35, 41.0), undefined, 'the middle of the street has no smaller name');
  assert.equal(r('street', 30, -2, 41.0), 'The flooded end');
  assert.equal(r('hotel', -27.4, -0.6, 51.0), 'The porter’s lodge');
  assert.equal(r('hotel', -11.0, 4.4, 50.6), 'The gallery');
  assert.equal(r('hotel', -7.8, 0.2, 62.0), 'The lift');
  assert.equal(r('hotel', -18.4, -0.6, 50.4), 'The lobby');
  assert.equal(r('hotel', -18, -0.6, 60), 'The atrium');
  assert.equal(r('bathsEntrance', -5.2, 0, 31.4), 'The cloakroom');
  assert.equal(r('bathsEntrance', 0, 0, 27.3), 'The ticket booth');
  assert.equal(r('bathsEntrance', 0.6, 0, 31.5), 'Under the dome');
  assert.equal(r('baths', -33.2, 5.4, -20.4), 'The steam-wing roof');
  assert.equal(r('baths', -23.6, 5.4, -1.6), 'Among the domes');
  assert.equal(r('baths', -16.97, 5.4, 2.2), 'The ledge');
  assert.equal(r('baths', -24.6, 9, 25.0), 'The boiler-house chimney');
  assert.equal(r('baths', -30.6, 5.4, 10.4), 'The water tank');
  assert.equal(r('baths', -41.0, -0.9, -16.0), 'The service lane');
  // a zone with a map names its map's rooms
  const map = { levels: [{ y: -5 }], rooms: [{ id: 'pool', name: 'The Great Pool', rect: [-5, -5, 5, 5] }] };
  assert.deepEqual(roomOf('greatHall', P(0, -5, 0), map), { id: 'greatHall.pool', title: 'The Great Pool' });
  assert.ok(ROOM_COUNT >= 60, ROOM_COUNT + ' named rooms');
  // shown: once each, after the area's own title has had its moment
  const a = new Arrivals({ cool: 25, gap: 4 });
  const u = (dt, z, p) => { const r = a.update(dt, z, p); return r && [r.title, r.sub, !!r.room]; };
  assert.deepEqual(u(0.1, 'kursaal', P(0, 0, -69)), ['The Kursaal', 'The concert hall, 1912', false]);
  assert.equal(u(1, 'kursaal', P(0, 0, -69)), null, 'not on top of the area title');
  assert.deepEqual(u(4, 'kursaal', P(0, 0, -69)), ['The vestibule', 'The Kursaal', true]);
  assert.deepEqual(u(5, 'kursaal', P(-6, 0, -80)), ['The foyer', 'The Kursaal', true]);
  assert.equal(u(5, 'kursaal', P(0, 0, -69)), null, 'a room is named only the first time');
});
