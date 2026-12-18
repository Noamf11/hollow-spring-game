// Runs on a rented GPU pod (node tools/bake/remote.js --play): plays the game in a browser on the
// pod's real graphics chip instead of the software one our own machine has.
//   1. finds browser settings under which WebGL is drawn by the NVIDIA chip (not a software
//      fallback): Vulkan or EGL, the full browser or its headless shell, the first that works;
//   2. times every bookmark of every zone at each quality asked for (tests/e2e/gpuperf.js);
//   3. plays the whole story start to end at the highest of those qualities (tests/e2e/story.js).
// Everything goes to shots/gpu/ (perf.json, summary.json), which remote.js brings back.
//   node tools/gpu/play.js [--q medium,ultra] [--w 1920] [--h 1080]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const q = arg('q', 'medium,ultra'), W = arg('w', '1920'), H = arg('h', '1080');
const out = path.join(root, 'shots', 'gpu');
fs.mkdirSync(out, { recursive: true });
const say = (...a) => console.log('[play]', ...a);

// 1. which settings reach the real chip
const TRIES = [
  { channel: 'chromium', angle: '--use-angle=vulkan', extra: '--enable-features=Vulkan --enable-gpu' },
  { channel: 'chromium', angle: '--use-angle=gl-egl', extra: '--enable-gpu' },
  { channel: '', angle: '--use-angle=vulkan', extra: '--enable-features=Vulkan --enable-gpu' },
  { channel: '', angle: '--use-angle=gl-egl', extra: '--enable-gpu' },
];
const probe = async (t) => {
  let b;
  try {
    b = await chromium.launch({ channel: t.channel || undefined, args: ['--use-gl=angle', t.angle, '--ignore-gpu-blocklist', '--enable-webgl', ...t.extra.split(' ')], timeout: 60000 });
    const p = await b.newPage();
    return await p.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return 'no WebGL2';
      const x = gl.getExtension('WEBGL_debug_renderer_info');
      return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });
  } catch (e) { return 'failed: ' + e.message.split('\n')[0]; } finally { if (b) await b.close().catch(() => {}); }
};
let pick = null;
for (const t of TRIES) {
  const chip = await probe(t);
  say(`${t.channel || 'headless shell'} ${t.angle}: ${chip}`);
  if (!pick && /nvidia|geforce|rtx|quadro|tesla/i.test(chip) && !/swiftshader|llvmpipe/i.test(chip)) pick = { ...t, chip };
}
if (!pick) say('no setting reached the NVIDIA chip: timing on what the browser gives (see above)');
const use = pick || TRIES[0];
const env = { ...process.env, HS_ANGLE: use.angle, HS_CHANNEL: use.channel, HS_GPU_ARGS: use.extra };

const run = (script, args) => new Promise((resolve) => {
  const t0 = Date.now();
  say(`node ${script} ${args.join(' ')}`);
  const c = spawn(process.execPath, [path.join(root, script), ...args], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let tail = '';
  const keep = (d) => { process.stdout.write(d); tail = (tail + d).slice(-6000); };
  c.stdout.on('data', keep); c.stderr.on('data', keep);
  c.on('close', (code) => resolve({ code, seconds: Math.round((Date.now() - t0) / 1000), tail }));
});

// 2. frame times; 3. the story, at the highest quality asked for
const perf = await run('tests/e2e/gpuperf.js', ['--q', q, '--w', W, '--h', H, '--out', 'shots/gpu']);
const top = ['low', 'medium', 'high', 'ultra'].filter((x) => q.split(',').includes(x)).pop();
const story = await run('tests/e2e/story.js', ['--q', top, '--port', '9205']);

const summary = { when: new Date().toISOString(), chip: pick ? pick.chip : null, browser: use, perf: { code: perf.code, seconds: perf.seconds },
  story: { q: top, code: story.code, seconds: story.seconds, tail: story.tail.split('\n').slice(-40).join('\n') } };
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 1));
say(`frame times: exit ${perf.code} (${perf.seconds} s); story at ${top}: exit ${story.code} (${story.seconds} s)`);
process.exit(perf.code || story.code || (pick ? 0 : 2));
