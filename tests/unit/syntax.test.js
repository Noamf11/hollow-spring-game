// Every source file must at least parse. Most of src/ draws with WebGL and is never loaded by the
// other unit tests, so a typo there (a name declared twice) would only show up as a game that
// never finishes loading. `node --check` reads each file without running it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.m?js$/.test(e.name)) files.push(p); } };
for (const d of ['src', 'tools', 'progress', 'tests/e2e']) if (fs.existsSync(path.join(root, d))) walk(path.join(root, d));

test(`all ${files.length} source files parse`, () => {
  const bad = [];
  for (const f of files) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
    catch (e) { bad.push(path.relative(root, f) + ': ' + String(e.stderr).split('\n').find((l) => /Error/.test(l))); }
  }
  assert.deepEqual(bad, []);
});
