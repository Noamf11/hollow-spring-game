// The remote bake's job server (tools/bake/jobserver.py) and its client (tools/bake/remote.js),
// run here against a local job server on port 8300 with a fake bake (fixtures/fakebake.py) in
// place of Blender: upload in chunks, start the job, read the log, bring the results back, and
// refuse a wrong token or a path outside the allowed folders. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JobClient, safeLocal } from '../../tools/bake/remote.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
// (HS_TEST_PORT: another port, when several test runs share this machine)
const PORT = Number(process.env.HS_TEST_PORT) || 8300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('job server: upload in chunks, run a (fake) bake, read the log, download, refuse strangers', async (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-job-'));
  const local = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-back-'));
  const token = crypto.randomBytes(24).toString('hex');
  const srv = spawn('python3', ['-I', path.join(ROOT, 'tools', 'bake', 'jobserver.py')], {
    env: { PATH: process.env.PATH, HS_TOKEN: token, HS_PORT: String(PORT), HS_WORK: work, HS_DEVICE: 'cpu', HS_SETUP: '' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  srv.stderr.on('data', (d) => { err += d; });
  t.after(() => { srv.kill(); fs.rmSync(work, { recursive: true, force: true }); fs.rmSync(local, { recursive: true, force: true }); });

  const job = new JobClient(`http://127.0.0.1:${PORT}`, token);
  let st = null;
  for (let i = 0; i < 100 && !st; i++) { st = await job.ping(); if (!st) await sleep(100); }
  assert.ok(st, 'the job server started: ' + err);
  assert.equal(st.setup, 'done');
  assert.equal(st.job, 'idle');

  // a wrong token gets nothing, not even the status
  const bad = new JobClient(`http://127.0.0.1:${PORT}`, 'x'.repeat(48));
  await assert.rejects(bad.status(), /refused the token/);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/log?offset=0`)).status, 403);

  // starting before the bake script is there is refused
  await assert.rejects(job.start({ zone: 'testZone' }), /HTTP 409/);

  // upload: the fake bake in place of bake.py, a scene description, and a 1 MB "scene" in 7 chunks
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-up-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const big = Buffer.concat([crypto.randomBytes(600_000), Buffer.alloc(400_000, 7)]);
  fs.writeFileSync(path.join(tmp, 'scene.glb'), big);
  fs.writeFileSync(path.join(tmp, 'scene.json'), JSON.stringify({ name: 'test scene' }));
  let calls = 0;
  await job.upload(path.join(tmp, 'scene.glb'), 'tools/bake/cache/testZone/scene.glb', { chunk: 150_000, onProgress: () => calls++ });
  assert.equal(calls, 7);
  await job.upload(path.join(tmp, 'scene.json'), 'tools/bake/cache/testZone/scene.json');
  await job.upload(path.join(HERE, 'fixtures', 'fakebake.py'), 'tools/bake/bake.py');
  assert.ok(fs.readFileSync(path.join(work, 'tools/bake/cache/testZone/scene.glb')).equals(big));

  // a chunk that does not follow on from the data so far is refused (no holes in files)
  const hole = await fetch(`http://127.0.0.1:${PORT}/upload?path=tools/bake/x.bin&offset=5`, { method: 'PUT', headers: { 'X-Token': token }, body: 'abc' });
  assert.equal(hole.status, 409);
  // paths outside the allowed folders are refused, for upload and download
  for (const p of ['../evil.py', '/etc/passwd', 'src/main.js', 'tools/bake/../../x']) {
    const r = await fetch(`http://127.0.0.1:${PORT}/upload?path=${encodeURIComponent(p)}&offset=0`, { method: 'PUT', headers: { 'X-Token': token }, body: 'x' });
    assert.equal(r.status, 400, p);
  }
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/download?path=tools/bake/bake.py`, { headers: { 'X-Token': token } })).status, 404);
  assert.throws(() => safeLocal(local, '../outside/x'), /refusing/);
  assert.throws(() => safeLocal(local, 'src/main.js'), /refusing/);
  // only the fixed options reach the bake
  await assert.rejects(job.start({ zone: 'a; rm -rf /' }), /HTTP 400/);
  await assert.rejects(job.start({ zone: 'testZone', samples: '32 --evil' }), /HTTP 400/);

  // start the (fake) bake and read its log until it ends
  await job.start({ zone: 'testZone', samples: 3, probeSamples: 5 });
  let text = '';
  const { st: end } = await job.follow((s) => { text += s; }, { every: 100 });
  assert.equal(end.job, 'done', text);
  assert.match(text, /device: cpu, zone testZone, scene test scene/);
  assert.match(text, /lamps: all 1 pages baked/);
  assert.match(text, /\[job\] exit 0/);
  // reading from an offset gives the rest only
  const part = await job.log(10);
  assert.equal(part.text, text.slice(10));

  // the results: listed with hashes, brought back in chunks into the same relative places
  const files = await job.results('testZone');
  const names = files.map((f) => f.path).sort();
  assert.deepEqual(names, ['assets/lightmaps/testZone/lightmap.json', 'tools/bake/cache/testZone/fake-s3-p5/done.json', 'tools/bake/cache/testZone/fake-s3-p5/sun-0.npy']);
  for (const f of files) await job.download(f, local, { chunk: 64_000 });
  for (const f of files) assert.ok(fs.readFileSync(path.join(local, f.path)).equals(fs.readFileSync(path.join(work, f.path))), f.path);
  // a damaged download is noticed
  const npy = files.find((f) => f.path.endsWith('.npy'));
  await assert.rejects(job.download({ ...npy, sha256: '0'.repeat(64) }, local), /damaged/);
});
