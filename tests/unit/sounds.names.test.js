// Every sound name the game asks for must exist. A missing one is silent in play and prints a
// warning in the console, which publish-check and the browser tests then fail on; this finds it
// in a second instead of after a five-minute browser run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SOUNDS, LOOPS } from '../../src/audio/sounds.js';
import { CUE_NAMES, LOOP_NAMES } from '../../src/audio/cues.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []);

// The ways code names a sound: play('x'), loop('x'), cue: 'x', sound: 'x', and the helper's cue table.
const PATTERNS = [/\.play\('([a-zA-Z]+)'/g, /\bcue: '([a-zA-Z]+)'/g, /\bsound: '([a-zA-Z]+)'/g];

test('every sound the code plays is defined', () => {
  const known = new Set([...Object.keys(SOUNDS), ...Object.keys(LOOPS), ...CUE_NAMES, ...LOOP_NAMES]);
  const missing = [];
  for (const f of files(path.join(ROOT, 'src'))) {
    if (f.includes(`${path.sep}audio${path.sep}`)) continue;     // the sound code's own examples
    const src = fs.readFileSync(f, 'utf8');
    const names = PATTERNS.flatMap((re) => [...src.matchAll(re)].map((m) => m[1]));
    const robot = src.match(/const CUES = \{([^}]*)\}/);
    if (robot) names.push(...[...robot[1].matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]));
    for (const n of names) if (!known.has(n)) missing.push(`${path.relative(ROOT, f)}: ${n}`);
  }
  assert.deepEqual(missing, []);
});
