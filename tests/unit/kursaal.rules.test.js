// The Kursaal's story as rules (src/game/kursaal.js) and the score pages in the save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KURSAAL, nextStep, switchLive, winchPowered, organReady, woundOf, windStep, curtainLevel, holdLeft, prompts, HINTS } from '../../src/game/kursaal.js';
import { GameState, upgrade } from '../../src/game/state.js';

const F = KURSAAL.flags;
const stateWith = (flags = {}) => { const s = new GameState(); for (const [k, v] of Object.entries(flags)) s.setFlag(k, v); return s; };
const flagOf = (s) => (n, d) => s.flag(n, d);

test('every id belongs to the zone and none is used twice', () => {
  const ids = [...Object.values(KURSAAL.things), KURSAAL.fuse, ...Object.values(F), ...KURSAAL.tokens, ...KURSAAL.pages];
  for (const id of ids) assert.match(id, /^kursaal\.[a-zA-Z0-9]+$/);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(KURSAAL.tokens.length, 8);
  assert.equal(KURSAAL.pages.length, 2);
  assert.equal(KURSAAL.lampGroup, 'workLights');
});

test('the story goes fuse, lights, winch, organ, done', () => {
  const s = stateWith(), f = flagOf(s);
  assert.equal(nextStep(f), 'fuse');
  assert.ok(!switchLive(f) && !winchPowered(f) && !organReady(f));
  s.setFlag(F.fuseFitted); assert.equal(nextStep(f), 'lights');
  assert.ok(switchLive(f) && !winchPowered(f));
  s.setFlag(F.lightsOn); assert.equal(nextStep(f), 'winch');
  assert.ok(winchPowered(f) && !organReady(f));
  s.setFlag(F.curtainUp); assert.equal(nextStep(f), 'organ');
  assert.ok(organReady(f));
  s.setFlag(F.organPlayed); assert.equal(nextStep(f), 'done');
  // switched off again, the winch has no power (the curtain stays up: the pawl holds it)
  s.setFlag(F.lightsOn, false);
  assert.ok(!winchPowered(f) && organReady(f));
});

test('lights on without a fuse (a broken save) still gives the winch no power', () => {
  const f = flagOf(stateWith({ [F.lightsOn]: true }));
  assert.ok(!winchPowered(f));
  assert.equal(nextStep(f), 'fuse');
});

test('the winch winds only while powered and held, and the pawl keeps what it wound', () => {
  let w = 0;
  for (let i = 0; i < 30; i++) w = windStep(w, 0.1, { powered: true, held: true });       // 3 s of 6
  assert.ok(Math.abs(w - 0.5) < 1e-9, String(w));
  assert.equal(windStep(w, 1, { powered: true, held: false }), w, 'let go: it stays');
  assert.equal(windStep(w, 1, { powered: false, held: true }), w, 'no power: it stays');
  assert.equal(windStep(w, 100, { powered: true, held: true }), 1, 'never past the top');
  assert.equal(windStep(NaN, 0.1, { powered: false, held: false }), 0);
  assert.equal(windStep(0.2, -1, { powered: true, held: true }), 0.2, 'time never runs back');
  assert.ok(Math.abs(windStep(0, 1, { powered: true, held: true, seconds: 4 }) - 0.25) < 1e-9);
});

test('wound and curtain height from the save', () => {
  assert.equal(woundOf(flagOf(stateWith())), 0);
  assert.equal(woundOf(flagOf(stateWith({ [F.winchWound]: 0.4 }))), 0.4);
  assert.equal(woundOf(flagOf(stateWith({ [F.winchWound]: 7 }))), 1);
  assert.equal(woundOf(flagOf(stateWith({ [F.winchWound]: 'x' }))), 0);
  assert.equal(woundOf(flagOf(stateWith({ [F.winchWound]: 0.1, [F.curtainUp]: true }))), 1, 'up is up');
  assert.equal(curtainLevel(0, 0.48), 0.48);
  assert.equal(curtainLevel(1, 0.48), 1);
  assert.ok(Math.abs(curtainLevel(0.5, 0.48) - 0.74) < 1e-9);
  assert.equal(curtainLevel(2, 0.48), 1);
  assert.equal(holdLeft(0), KURSAAL.windSeconds);
  assert.equal(holdLeft(0.5), KURSAAL.windSeconds / 2);
  assert.ok(holdLeft(1) > 0, 'never a zero-length hold');
});

test('prompts follow the state, and every refusal has a hint', () => {
  const s = stateWith(), f = flagOf(s);
  let p = prompts(f);
  assert.equal(p.fuseBox.text, 'The fuse holder is empty');
  assert.equal(p.mainSwitch.text, 'Switch on the stage lights');
  assert.ok(!p.winch.key, 'no key while the winch is dead');
  assert.ok(!p.organ.key);
  s.setFlag(F.fuseFitted); s.setFlag(F.lightsOn);
  p = prompts(f);
  assert.equal(p.fuseBox, null);
  assert.equal(p.mainSwitch.text, 'Switch off the stage lights');
  assert.deepEqual(p.winch, { key: 'E', text: 'Wind up the fire curtain' });
  s.setFlag(F.curtainUp);
  p = prompts(f);
  assert.equal(p.winch, null);
  assert.deepEqual(p.organ, { key: 'E', text: 'Play the organ' });
  for (const k of ['fuseBox', 'deadSwitch', 'winch', 'organ']) assert.ok(HINTS[k] && HINTS[k].length > 10);
});

test('score pages are found through the flag with their id (as the journal reads notes)', () => {
  const seen = [], st = new GameState(null, (kind, key) => seen.push([kind, key]));
  assert.ok(st.setFlag(KURSAAL.pages[0], true), 'the first time');
  assert.ok(!st.setFlag(KURSAAL.pages[0], true), 'only once (so the rustle plays once)');
  assert.deepEqual(seen, [['flag', 'kursaal.score1']]);
  assert.equal(st.tokenCount('kursaal.'), 0, 'pages are not tokens');
  const back = new GameState(upgrade(JSON.parse(JSON.stringify(st.toJSON()))));
  assert.ok(back.flag('kursaal.score1') && !back.flag('kursaal.score2'), 'saved and loaded');
});

// The quests (src/game/quests/kursaal.js): the story's missions are 'kursaal.finds' and
// 'kursaal.breach' (src/game/story/chain.js); the stage and the score are side quests. Every step
// must wait for something really set: this zone's play file, its air station, its finds, or the
// way down into the Deep (src/world/zones/deep.story.js).
test('the quests wait for flags the play file sets, and keep the ids the story expects', async () => {
  const { quests, notes, PLACES } = await import('../../src/game/quests/kursaal.js');
  const { KURSAAL: FINDS, sentIds } = await import('../../src/game/finds.js');
  const { station } = await import('../../src/game/story/flags.js');
  const ids = quests.map((q) => q.id);
  for (const id of ['kursaal.finds', 'kursaal.breach', 'kursaal.curtain', 'kursaal.score']) assert.ok(ids.includes(id), ids.join());
  assert.equal(KURSAAL.station.id + '.set', station(3), 'the Kursaal holds air station 3');
  const known = new Set([...Object.values(F), ...KURSAAL.pages, station(3), ...FINDS, ...sentIds(FINDS), 'deep.entered']);
  const flagsOf = (c) => (typeof c === 'string' ? [c] : c && c.count ? c.count : c && c.flag ? [c.flag] : []);
  for (const q of quests) {
    assert.equal(q.zone, 'kursaal');
    for (const st of q.steps) {
      for (const f of flagsOf(st.when)) assert.ok(known.has(f), `${q.id}.${st.id} waits for ${f}`);
      for (const t of [st.target, ...(st.hints || []).map((h) => h.target)].filter(Boolean)) assert.ok(t.zone === 'kursaal' && t.pos.length === 3 && t.pos.every(Number.isFinite));
      assert.ok((st.hints || []).length >= 1 && st.text && st.done);
    }
  }
  // the curtain quest follows the story's order
  const curtain = quests.find((q) => q.id === 'kursaal.curtain');
  assert.deepEqual(curtain.steps.map((s) => s.when), [F.fuseFitted, F.lightsOn, F.winchWound, F.curtainUp, F.organPlayed]);
  // the score quest's first step is marked on the map, and its notes are the pages
  const score = quests.find((q) => q.id === 'kursaal.score');
  assert.ok(score.steps[0].target && score.steps[0].target.pos, 'a map target');
  assert.deepEqual(notes.map((n) => n.id), KURSAAL.pages);
  assert.ok(notes.every((n) => n.kind === 'score' && n.zone === 'kursaal'));
  assert.match(notes[0].text, /old piece/);
  assert.ok(PLACES.organ && PLACES.winch && PLACES.pit);
});
