// The story as data (docs/story.md): the cast and its lines (src/game/dialogue/), the chain of
// missions (src/game/story/chain.js) and the flags the zones promise (src/game/story/flags.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAST } from '../../src/game/dialogue/index.js';
import { CHAIN, linkFiles, linkQuest } from '../../src/game/story/chain.js';
import { ZONES, ZONE_FLAGS } from '../../src/game/story/flags.js';
import { check, Quests } from '../../src/game/quests.js';
import { GameState } from '../../src/game/state.js';
import * as greatHall from '../../src/game/quests/greatHall.js';
import * as kursaal from '../../src/game/quests/kursaal.js';
import * as town from '../../src/game/quests/town.js';
import * as underworks from '../../src/game/quests/underworks.js';
import * as finale from '../../src/game/quests/finale.js';

const ALL_FILES = [greatHall, kursaal, town, underworks, finale];
// The files the story owns (the Kursaal's quests belong to its builder and have their own tests).
const STORY_FILES = [greatHall, town, underworks, finale];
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

test('the chain is one line through 12 to 15 missions that all exist', () => {
  assert.ok(CHAIN.length >= 12 && CHAIN.length <= 15, CHAIN.length + ' missions');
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
  for (const k of sets) if (!k.startsWith('seen:') && !CAST.echoes.some((e) => e.id === k)) assert.ok(k.startsWith('story.') || notes.has(k), 'unexpected flag set by a line: ' + k);
});

test('playing the story through: each mission hands straight to the next', () => {
  // A quest book over all the linked files; the flags each mission waits for are set one by one,
  // in story order, and the next mission must start as soon as the last one is complete.
  const state = new GameState(), visited = new Set(), events = [];
  const q = new Quests(state, { tokens: () => ({ n: 0, total: 8 }), visited: (id) => visited.has(id), time: () => 0 }, (e) => events.push(e));
  for (const f of linkFiles(ALL_FILES)) q.add(f);
  const active = () => CHAIN.filter((id) => q.view(id).state === 'active');
  assert.deepEqual(active(), [CHAIN[0]], 'only the first mission is open at the start');
  for (let i = 0; i < CHAIN.length; i++) {
    const quest = QUESTS.get(CHAIN[i]);
    for (const l of [...leaves(quest.start), ...quest.steps.flatMap((s) => leaves(s.when))]) {
      if (l.kind === 'flag') state.setFlag(l.id, true);
      if (l.kind === 'visited') visited.add(l.id);
    }
    // the game looks at the quests twice a second; a mission defined earlier in the files than the
    // one before it starts at the next look, half a second later
    // where a mission ends you already stand where the next one may ask you to have been (Gaston
    // sits on the Kursaal's portico, inside the Kursaal zone, so the Kursaal's own start holds)
    if (i + 1 < CHAIN.length) for (const l of leaves(QUESTS.get(CHAIN[i + 1]).start)) if (l.kind === 'visited') visited.add(l.id);
    q.update(); q.update();
    assert.equal(q.view(CHAIN[i]).state, 'done', CHAIN[i] + ' is done');
    if (i + 1 < CHAIN.length) assert.deepEqual(active(), [CHAIN[i + 1]], `after ${CHAIN[i]}, ${CHAIN[i + 1]} is the one mission open`);
  }
  assert.ok(events.some((e) => e.type === 'complete' && e.quest === CHAIN[CHAIN.length - 1]), 'the story ends');
});
