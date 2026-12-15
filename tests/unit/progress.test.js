// The progress mode's arithmetic (progress/calc.js): shares, hours left, and the words for them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { milestone, summary, hoursText, durationText, tokensText } from '../../progress/calc.js';

test('a milestone counts done as 1, doing as a half, todo as 0', () => {
  const m = milestone({ id: 'M', name: 'm', hours: [4, 8], tasks: [{ s: 'done' }, { s: 'doing' }, { s: 'todo' }, { s: 'todo' }] });
  assert.equal(m.frac, 1.5 / 4);
  assert.deepEqual(m.left, [4 * 0.625, 8 * 0.625]);
  assert.equal(m.state, 'doing');
  assert.equal(milestone({ id: 'A', name: 'a', hours: [1, 2], tasks: [{ s: 'done' }] }).state, 'done');
  assert.equal(milestone({ id: 'B', name: 'b', hours: [1, 2], tasks: [{ s: 'todo' }] }).state, 'todo');
  assert.equal(milestone({ id: 'C', name: 'c', hours: [1, 2], tasks: [] }).frac, 0);
});

test('summary adds the hours left and finds the current milestone', () => {
  const S = summary({ started: '2026-12-14T08:00:00Z', updated: '2026-12-14T10:30:00Z', milestones: [
    { id: 'M0', name: 'a', hours: [1, 1], tasks: [{ s: 'done' }] },
    { id: 'M1', name: 'b', hours: [2, 4], tasks: [{ s: 'doing' }, { s: 'todo' }] },
  ] });
  assert.deepEqual(S.left, [0 + 2 * 0.75, 0 + 4 * 0.75]);
  assert.equal(S.current.id, 'M1');
  assert.equal(S.worked, 2.5);
  assert.deepEqual(S.counts, { done: 1, doing: 1, todo: 1, all: 3 });
  assert.equal(S.now.length, 1);
  assert.ok(S.built > 0 && S.built < 1);
});

test('hours and durations read as plain words', () => {
  assert.equal(hoursText([0.2, 0.5]), 'under an hour');
  assert.equal(hoursText([1, 2]), 'about 1 to 2 hours');
  assert.equal(hoursText([2.25, 3]), 'about 2½ to 3 hours');
  assert.equal(hoursText([2.97, 4.04]), 'about 3 to 4 hours');
  assert.equal(hoursText([1.2, 1.4]), 'about 1 to 1½ hours');
  assert.equal(hoursText([24.4, 37.6]), 'about 24 to 38 hours');
  assert.equal(hoursText([1, 1]), 'about 1 hour');
  assert.equal(durationText(2.55), '2 h 33 min');
  assert.equal(durationText(0.5), '30 min');
});

test('the real progress file is valid', () => {
  const d = JSON.parse(fs.readFileSync(new URL('../../progress/progress.json', import.meta.url), 'utf8'));
  for (const k of ['updated', 'started', 'milestones']) assert.ok(d[k], k);
  assert.ok(Number.isFinite(Date.parse(d.updated)) && Number.isFinite(Date.parse(d.started)));
  for (const m of d.milestones) {
    assert.ok(m.id && m.name && m.hours.length === 2 && m.hours[0] <= m.hours[1], m.id);
    for (const t of m.tasks) assert.ok(['done', 'doing', 'todo'].includes(t.s), `${m.id}: ${t.t}`);
  }
});

test('clock time divides the agent hours left by the milestone speedup', () => {
  const m = milestone({ id: 'X', hours: [6, 12], speedup: 3, tasks: [{ s: 'todo' }] });
  assert.deepEqual(m.left, [6, 12]);
  assert.deepEqual(m.wall, [2, 4]);
  const n = milestone({ id: 'Y', hours: [2, 4], tasks: [{ s: 'todo' }] });
  assert.deepEqual(n.wall, [2, 4]);   // no speedup: one agent
  const S = summary({ started: '2026-12-14T08:00:00Z', updated: '2026-12-14T09:00:00Z', milestones: [
    { id: 'X', hours: [6, 12], speedup: 3, tasks: [{ s: 'todo' }] }, { id: 'Y', hours: [2, 4], tasks: [{ s: 'todo' }] }] });
  assert.deepEqual(S.wall, [4, 8]);
  assert.deepEqual(S.left, [8, 16]);
});

test('token counts read as words', () => {
  assert.equal(tokensText(867490209), '867 million');
  assert.equal(tokensText(5801505), '5.8 million');
  assert.equal(tokensText(8303), '8 thousand');
  assert.equal(tokensText(12), '12');
});
