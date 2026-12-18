// Bakes a zone's light on a rented Runpod GPU instead of this machine's CPU (see AGENTS.md
// "Baked light"). The pod is reached only through Runpod's HTTPS proxy, so it runs our own small
// job server (jobserver.py); this script rents the pod, sends the export and the bake tools,
// starts the same bake.py with --device gpu, follows its log, brings the results back into the
// same places a local bake writes them, and terminates the pod at the end: on success, on any
// error, on Ctrl-C, and when the money cap is reached.
//
//   node tools/bake/remote.js --zone greatHall [--gpu 4090] [--max-usd 1.00] [--samples 32]
//        [--probe-samples 512] [--force] [--reference] [--cloud ALL|COMMUNITY|SECURE]
//   node tools/bake/remote.js --play [--q medium,ultra] [--w 1920] [--h 1080] [--max-usd 0.5]
//        the game itself on the pod's GPU, in a browser: frame times at every bookmark and the
//        whole story played through (tools/gpu/play.js); results in shots/gpu/
//   node tools/bake/remote.js --price       the GPUs available now, with their prices
//   node tools/bake/remote.js --cleanup     terminate every pod whose name starts with hollow-spring-
//
// The Runpod key never passes through this code: the network proxy of this machine adds it to
// requests to api.runpod.io. Each run makes a random token that the job server requires.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const API = 'https://api.runpod.io/graphql';
const POD_PREFIX = 'hollow-spring-';
const PORT = 8000;
const IMAGE = 'python:3.13-slim-bookworm';
// the libraries the bpy wheel loads even without a screen (X11, GL, OpenMP)
const APT = ['libx11-6', 'libxrender1', 'libxfixes3', 'libxi6', 'libxkbcommon0', 'libsm6', 'libxext6',
  'libxxf86vm1', 'libgl1', 'libgomp1'];
// the same versions as tools/bake/.venv (read from it when it exists, so they cannot drift apart)
const PIP_DEFAULT = { bpy: '5.3.1', numpy: '2.5.5', pillow: '13.0.0' };
// --play: Node from PyPI (the image has Python only), the same Playwright as this machine, and the
// libraries through which the browser reaches the NVIDIA driver (Vulkan, EGL)
const PLAY_SETUP = 'apt=libvulkan1,libegl1,libgl1,libgles2;pip=nodejs-wheel-binaries==24.19.0;npm=playwright@1.63.0';
const PLAY_FILES = ['package.json', 'tools/serve.js', 'tools/gpu/play.js', 'tests/e2e/gpuperf.js', 'tests/e2e/story.js'];
// cheap GPUs with at least 16 GB, in the order we try them
const GPUS = ['NVIDIA GeForce RTX 4090', 'NVIDIA RTX A5000', 'NVIDIA GeForce RTX 3090', 'NVIDIA L4',
  'NVIDIA A40', 'NVIDIA RTX A4500', 'NVIDIA RTX A4000', 'NVIDIA RTX 4000 Ada Generation', 'NVIDIA RTX A6000'];
const LOG_FILE = path.join(ROOT, '.cache', 'runpod', 'pods.log');
const UPLOAD_CHUNK = 8 << 20;     // Runpod's proxy closes requests after ~100 s: keep each one short
const DOWNLOAD_CHUNK = 8 << 20;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (...a) => console.log('[remote]', ...a);
const usd = (x) => '$' + x.toFixed(x < 0.1 ? 3 : 2);

// ------------------------------------------------------------------ the job server's client
// (exported for tests/unit/remotebake.test.js, which runs jobserver.py locally)
export class JobClient {
  constructor(base, token) { this.base = base.replace(/\/$/, ''); this.token = token; }

  async req(method, url, { body, raw = false, tries = 5 } = {}) {
    let last;
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetch(this.base + url, { method, body, headers: { 'X-Token': this.token },
          signal: AbortSignal.timeout(90000) });
        if (r.status === 403) throw Object.assign(new Error('the job server refused the token'), { fatal: true });
        // 502/503/504/524: the proxy or the pod is not there yet, or a request was cut: try again
        if ([502, 503, 504, 520, 522, 524].includes(r.status)) { last = new Error(`HTTP ${r.status}`); await sleep(1000 * (i + 1)); continue; }
        const data = raw ? Buffer.from(await r.arrayBuffer()) : await r.json();
        if (!r.ok) throw Object.assign(new Error(`${method} ${url.split('?')[0]}: HTTP ${r.status} ${raw ? '' : data.error || ''}`), { status: r.status, fatal: r.status < 500 });
        return raw ? { data, headers: r.headers } : data;
      } catch (e) {
        if (e.fatal) throw e;
        last = e;
        await sleep(1000 * (i + 1));
      }
    }
    throw last;
  }

  status() { return this.req('GET', '/status'); }
  hash(rel) { return this.req('GET', `/hash?path=${encodeURIComponent(rel)}`); }
  results(zone) { return this.req('GET', `/results?zone=${encodeURIComponent(zone)}`).then((r) => r.files); }
  start(opts) { return this.req('POST', '/start', { body: JSON.stringify(opts), tries: 1 }); }

  async log(offset) {
    const { data, headers } = await this.req('GET', `/log?offset=${offset}`, { raw: true });
    return { text: data.toString('utf8'), next: offset + data.length, size: Number(headers.get('x-log-size')) };
  }

  /** Sends a file in chunks (packed with zlib when that makes it smaller), then checks its hash. */
  async upload(local, rel, { chunk = UPLOAD_CHUNK, onProgress } = {}) {
    const buf = fs.readFileSync(local);
    for (let off = 0; off < buf.length || off === 0; off += chunk) {
      const part = buf.subarray(off, off + chunk);
      const packed = zlib.deflateSync(part, { level: 6 });
      const z = packed.length < part.length * 0.9;
      await this.req('PUT', `/upload?path=${encodeURIComponent(rel)}&offset=${off}${z ? '&z=1' : ''}`, { body: z ? packed : part });
      onProgress?.(Math.min(off + chunk, buf.length), buf.length);
      if (buf.length === 0) break;
    }
    const h = await this.hash(rel);
    const want = crypto.createHash('sha256').update(buf).digest('hex');
    if (h.sha256 !== want || h.size !== buf.length) throw new Error(`upload of ${rel} arrived damaged`);
    return buf.length;
  }

  /** Brings one result file back to root/<its path>, a few chunks at a time, and checks its hash. */
  async download(file, root, { chunk = DOWNLOAD_CHUNK, parallel = 3 } = {}) {
    const dest = safeLocal(root, file.path);
    const parts = [];
    for (let off = 0; off < file.size; off += chunk) parts.push(off);
    const out = Buffer.alloc(file.size);
    let next = 0;
    const worker = async () => {
      while (next < parts.length) {
        const off = parts[next++];
        const len = Math.min(chunk, file.size - off);
        const { data } = await this.req('GET', `/download?path=${encodeURIComponent(file.path)}&offset=${off}&length=${len}&z=1`, { raw: true });
        const plain = zlib.inflateSync(data);
        if (plain.length !== len) throw new Error(`short chunk of ${file.path}`);
        plain.copy(out, off);
      }
    };
    await Promise.all(Array.from({ length: Math.min(parallel, parts.length) }, worker));
    if (crypto.createHash('sha256').update(out).digest('hex') !== file.sha256) throw new Error(`${file.path} arrived damaged`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, out);
    return dest;
  }

  /** Is the job server up? Its status, or null (the proxy answers with errors until the pod runs). */
  async ping() {
    try {
      const r = await fetch(this.base + '/status', { headers: { 'X-Token': this.token }, signal: AbortSignal.timeout(20000) });
      const j = r.ok ? await r.json() : null;
      return j && 'setup' in j ? j : null;
    } catch { return null; }
  }

  /** Passes on the log as it grows, from byte `from`, until stop(status) or the job ends. */
  async follow(onText, { from = 0, every = 3000, stop = (st) => st.job === 'done' || st.job === 'failed' } = {}) {
    let off = from;
    for (;;) {
      const st = await this.req('GET', '/status');
      while (off < st.logSize) {
        const l = await this.log(off);
        if (!l.text) break;
        onText(l.text);
        off = l.next;
      }
      if (stop(st)) return { st, off };
      await sleep(every);
    }
  }
}

/** A result path from the pod, made local; refuses anything outside the places a bake writes. */
export function safeLocal(root, rel) {
  const norm = path.normalize(rel);
  if (path.isAbsolute(norm) || norm.startsWith('..') || !/^(assets\/lightmaps|tools\/bake\/cache|shots\/bake|shots\/gpu)\//.test(norm)) {
    throw new Error(`refusing result path ${rel}`);
  }
  return path.join(root, norm);
}

// ------------------------------------------------------------------ Runpod (GraphQL only)
async function gql(query) {
  // no Authorization header: the proxy of this machine adds the key; nothing here sees it
  const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }), signal: AbortSignal.timeout(60000) });
  let j;
  try { j = await r.json(); } catch { throw new Error(`Runpod API: HTTP ${r.status}`); }
  // only the error messages are shown, never a raw response
  if (j.errors?.length) throw new Error('Runpod API: ' + j.errors.map((e) => e.message).join('; ').slice(0, 300));
  if (!r.ok) throw new Error(`Runpod API: HTTP ${r.status}`);
  return j.data;
}

/** A JavaScript value as a GraphQL literal; { enum: 'ALL' } is written bare. */
function lit(v) {
  if (v && typeof v === 'object' && 'enum' in v) return v.enum;
  if (Array.isArray(v)) return '[' + v.map(lit).join(', ') + ']';
  if (v && typeof v === 'object') return '{ ' + Object.entries(v).map(([k, x]) => `${k}: ${lit(x)}`).join(', ') + ' }';
  return JSON.stringify(v);
}

async function gpuPrices() {
  const d = await gql('{ gpuTypes { id displayName memoryInGb secureCloud communityCloud lowestPrice(input: {gpuCount: 1}) { uninterruptablePrice stockStatus } } }');
  return d.gpuTypes.filter((g) => g.lowestPrice?.uninterruptablePrice != null)
    .map((g) => ({ id: g.id, name: g.displayName, gb: g.memoryInGb, price: g.lowestPrice.uninterruptablePrice,
      stock: g.lowestPrice.stockStatus, clouds: [g.secureCloud && 'secure', g.communityCloud && 'community'].filter(Boolean).join('+') }))
    .sort((a, b) => a.price - b.price);
}

async function myPods() {
  const d = await gql('{ myself { clientBalance pods { id name desiredStatus costPerHr machine { gpuDisplayName } runtime { uptimeInSeconds } } } }');
  return { balance: d.myself.clientBalance, pods: d.myself.pods || [] };
}

async function terminate(id) {
  let err;
  for (let i = 0; i < 6; i++) {
    try {
      await gql(`mutation { podTerminate(input: { podId: ${lit(id)} }) }`);
      const { pods } = await myPods();
      if (!pods.some((p) => p.id === id)) return true;
    } catch (e) { err = e; }
    await sleep(3000 * (i + 1));
  }
  throw new Error(`could not confirm that pod ${id} is terminated (${err?.message || 'still listed'}): run --cleanup`);
}

function logPod(line) {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`);
}

function pipVersions() {
  const site = path.join(HERE, '.venv', 'lib', 'python3.13', 'site-packages');
  const v = { ...PIP_DEFAULT };
  if (fs.existsSync(site)) {
    for (const d of fs.readdirSync(site)) {
      const m = /^(bpy|numpy|pillow)-([\d.]+)\.dist-info$/i.exec(d);
      if (m) v[m[1].toLowerCase()] = m[2];
    }
  }
  return Object.entries(v).map(([k, x]) => `${k}==${x}`);
}

// ------------------------------------------------------------------ the command
function args(argv) {
  const a = { zone: 'greatHall', maxUsd: 1.0, cloud: 'ALL', gpu: null, samples: null, probeSamples: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => argv[++i];
    if (k === '--zone') a.zone = v();
    else if (k === '--gpu') a.gpu = v();
    else if (k === '--max-usd') a.maxUsd = Number(v());
    else if (k === '--samples') a.samples = Number(v());
    else if (k === '--probe-samples') a.probeSamples = Number(v());
    else if (k === '--cloud') a.cloud = v().toUpperCase();
    else if (k === '--force') a.force = true;
    else if (k === '--reference') a.reference = true;
    else if (k === '--price') a.price = true;
    else if (k === '--cleanup') a.cleanup = true;
    else if (k === '--play') a.play = true;
    else if (k === '--q') a.q = v();
    else if (k === '--w') a.w = Number(v());
    else if (k === '--h') a.h = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  if (!(a.maxUsd > 0)) throw new Error('--max-usd must be a positive number');
  if (!['ALL', 'COMMUNITY', 'SECURE'].includes(a.cloud)) throw new Error('--cloud is ALL, COMMUNITY or SECURE');
  return a;
}

async function price() {
  const list = await gpuPrices();
  say(`${list.length} GPU types available now (one GPU, on-demand, lowest price):`);
  for (const g of list) console.log(`  ${g.id.padEnd(44)} ${String(g.gb).padStart(3)} GB  $${g.price.toFixed(2)}/h  ${g.stock || ''}  ${g.clouds}`);
  const { balance } = await myPods();
  say(`balance: $${balance.toFixed(2)}`);
}

async function cleanup() {
  const { pods, balance } = await myPods();
  const ours = pods.filter((p) => p.name?.startsWith(POD_PREFIX));
  say(`${pods.length} pods on the account, ${ours.length} of them ours`);
  for (const p of ours) {
    say(`terminating ${p.id} (${p.name}, ${p.machine?.gpuDisplayName || '?'}, ${p.desiredStatus})`);
    await terminate(p.id);
    logPod(`cleanup id=${p.id} name=${p.name}`);
  }
  say(`balance: $${balance.toFixed(2)}`);
}

/** Rents one pod: the GPU types are tried in order until one is free. */
async function rent(a, env, name) {
  const avail = await gpuPrices();
  let want = GPUS;
  if (a.gpu) want = a.gpu.split(',').flatMap((g) => avail.filter((x) => x.id === g || x.id.toLowerCase().includes(g.toLowerCase()) || x.name.toLowerCase() === g.toLowerCase()).map((x) => x.id));
  const tries = want.map((id) => avail.find((x) => x.id === id)).filter(Boolean);
  if (!tries.length) throw new Error(`none of the wanted GPUs is available now (${a.gpu || 'default list'}); see --price`);
  for (const g of tries) {
    say(`renting ${g.id} (${g.gb} GB) at about $${g.price.toFixed(2)}/h; cap ${usd(a.maxUsd)} (= ${(a.maxUsd / g.price * 60).toFixed(0)} min)`);
    const input = {
      cloudType: { enum: a.cloud }, gpuCount: 1, gpuTypeId: g.id, name, imageName: IMAGE,
      containerDiskInGb: 30, volumeInGb: 0, minVcpuCount: 4, minMemoryInGb: 16, ports: `${PORT}/http`,
      // the start command unpacks the job server from an environment variable and runs it
      dockerArgs: `python3 -u -c "import os,base64,zlib;exec(zlib.decompress(base64.b64decode(os.environ['HS_SERVER'])))"`,
      env: Object.entries(env).map(([key, value]) => ({ key, value })),
    };
    try {
      // (no env in the selection: the answer would carry the token back)
      const d = await gql(`mutation { podFindAndDeployOnDemand(input: ${lit(input)}) { id costPerHr machine { gpuDisplayName } } }`);
      const pod = d.podFindAndDeployOnDemand;
      if (!pod?.id) throw new Error('no pod returned');
      return { id: pod.id, gpu: pod.machine?.gpuDisplayName || g.id, price: pod.costPerHr || g.price, created: Date.now() };
    } catch (e) {
      say(`  not available: ${e.message}`);
    }
  }
  throw new Error('no GPU could be rented now; try again later or another --gpu');
}

// --play: what goes to the pod is the published game (the list publish-check writes) and its tests
function playUploads() {
  const list = path.join(ROOT, 'shots', 'publish-files.json');
  if (!fs.existsSync(list)) throw new Error('no shots/publish-files.json: run npm run publish-check first');
  const files = JSON.parse(fs.readFileSync(list, 'utf8')).map((f) => [path.relative(ROOT, f.path), f.as]);
  return [...files, ...PLAY_FILES.map((f) => [f, f])];
}

async function bake(a) {
  if (a.play) return run(a, { uploads: playUploads(), setup: PLAY_SETUP, mode: 'play', label: 'play',
    start: { q: a.q || 'medium,ultra', w: a.w || 1920, h: a.h || 1080 }, results: 'gpu' });
  const exp = path.join(ROOT, 'tools', 'bake', 'cache', a.zone);
  for (const f of ['scene.glb', 'scene.json']) {
    if (!fs.existsSync(path.join(exp, f))) throw new Error(`no export: run node tools/export-zone.js --zone ${a.zone} first`);
  }
  const uploads = [...['bake.py', 'denoise.py', 'encode.py', 'skyhdr.py'].map((f) => `tools/bake/${f}`),
    `tools/bake/cache/${a.zone}/scene.json`, `tools/bake/cache/${a.zone}/scene.glb`];
  // the sky picture(s) the bake lights the zone with (see skyhdr.py): the raw float HDR if this
  // machine has it, else the game's 8-bit copy. The job server takes files only under tools/bake/,
  // so they go to tools/bake/cache/skies/, where bake.py also looks.
  const sky = JSON.parse(fs.readFileSync(path.join(exp, 'scene.json'), 'utf8')).sky;
  const skyFiles = [];
  for (const p of sky ? [sky.a, sky.b].filter(Boolean) : []) {
    const local = [p.hdr, `assets/skies/${p.name}.webp`].filter(Boolean).find((f) => fs.existsSync(path.join(ROOT, f)));
    if (!local) throw new Error(`no picture of the sky ${p.name}`);
    skyFiles.push([local, `tools/bake/cache/skies/${p.name}${path.extname(local)}`]);
  }
  const opts = { zone: a.zone };
  if (a.samples) opts.samples = a.samples;
  if (a.probeSamples) opts.probeSamples = a.probeSamples;
  if (a.force) opts.force = true;
  if (a.reference) opts.reference = true;
  return run(a, { uploads: [...uploads.map((r) => [r, r]), ...skyFiles], setup: `apt=${APT.join(',')};pip=${pipVersions().join(',')}`,
    mode: 'bake', label: a.zone, start: opts, results: a.zone });
}

// Rents a pod, sends the files, waits for the installs, runs the job, brings the results back;
// the pod is terminated whatever happens.
async function run(a, job0) {
  const { uploads } = job0;
  const token = crypto.randomBytes(24).toString('hex');
  const server = zlib.deflateSync(fs.readFileSync(path.join(HERE, 'jobserver.py'))).toString('base64');
  const env = { HS_TOKEN: token, HS_SERVER: server, HS_PORT: String(PORT), HS_WORK: '/work', HS_DEVICE: 'gpu', HS_MODE: job0.mode,
    HS_SETUP: job0.setup, NVIDIA_DRIVER_CAPABILITIES: 'all' };
  const name = `${POD_PREFIX}${job0.label}-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}`;
  const t0 = Date.now();
  let pod = null, ended = null;

  // whatever happens from here on, the pod is terminated exactly once
  const finish = async (why) => {
    if (ended) return ended;
    ended = (async () => {
      if (!pod) return;
      say(`terminating pod ${pod.id} (${why})`);
      try {
        await terminate(pod.id);
        const s = (Date.now() - pod.created) / 1000;
        const cost = s / 3600 * pod.price;
        logPod(`ended id=${pod.id} gpu="${pod.gpu}" price=${pod.price}/h start=${new Date(pod.created).toISOString()} seconds=${s.toFixed(0)} cost=$${cost.toFixed(3)} (${why})`);
        say(`pod ${pod.id} terminated after ${(s / 60).toFixed(1)} min: about $${cost.toFixed(3)}`);
      } catch (e) {
        logPod(`TERMINATE FAILED id=${pod.id}: ${e.message}`);
        console.error('[remote] ' + e.message);
      }
    })();
    return ended;
  };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(sig, () => { say(`${sig}: stopping`); finish(sig).then(() => process.exit(130)); });
  }
  for (const ev of ['uncaughtException', 'unhandledRejection']) {
    process.on(ev, (e) => { console.error('[remote]', e?.message || e); finish('error').then(() => process.exit(1)); });
  }

  try {
    pod = await rent(a, env, name);
    logPod(`created id=${pod.id} name=${name} gpu="${pod.gpu}" price=${pod.price}/h cap=$${a.maxUsd}`);
    say(`pod ${pod.id}: ${pod.gpu} at $${pod.price}/h`);
    // the money cap: time rented x price, checked every few seconds
    let capHit = false;
    const cap = setInterval(() => {
      const cost = (Date.now() - pod.created) / 3600000 * pod.price;
      if (cost >= a.maxUsd && !capHit) {
        capHit = true;
        say(`the cap of ${usd(a.maxUsd)} is reached (${usd(cost)}): stopping`);
        finish('cap reached').then(() => process.exit(3));
      }
    }, 5000);
    cap.unref();

    const job = new JobClient(`https://${pod.id}-${PORT}.proxy.runpod.net`, token);
    say('waiting for the pod to start (image, then the job server)...');
    const tw = Date.now();
    for (;;) {
      const st = await job.ping();
      if (st) { say(`job server up after ${((Date.now() - tw) / 1000).toFixed(0)} s (setup ${st.setup})`); break; }
      if (Date.now() - tw > 15 * 60000) throw new Error('the pod did not start within 15 minutes');
      await sleep(5000);
    }
    const tUp = Date.now();
    let sent = 0, next = 0;
    // a few files at a time: the game is hundreds of small files, each a short request or two
    const worker = async () => { while (next < uploads.length) { const [local, rel] = uploads[next++]; sent += await job.upload(path.join(ROOT, local), rel); } };
    await Promise.all(Array.from({ length: Math.min(6, uploads.length) }, worker));
    say(`sent ${uploads.length} files (${(sent / 1e6).toFixed(1)} MB) in ${((Date.now() - tUp) / 1000).toFixed(0)} s`);
    // the installs run on the pod while we upload; wait for them, showing their log
    const show = (t) => process.stdout.write(t.replace(/^(?=.)/gm, '  | '));
    let { st, off } = await job.follow(show, { stop: (s) => s.setup !== 'running' });
    if (st.setup !== 'done') throw new Error('the setup on the pod failed (see the log above)');
    const tBake = Date.now();
    await job.start(job0.start);
    ({ st } = await job.follow(show, { from: off, every: 4000 }));
    // a play run that found problems still brings back what it measured
    if (st.job !== 'done' && job0.mode !== 'play') throw new Error(`the bake failed on the pod (exit ${st.code})`);
    if (st.job !== 'done') say(`the play run ended with exit ${st.code}: bringing back what it wrote`);
    const bakeS = (Date.now() - tBake) / 1000;
    const tDown = Date.now();
    const files = await job.results(job0.results);
    let got = 0;
    for (const f of files) { await job.download(f, ROOT); got += f.size; }
    say(`brought back ${files.length} files (${(got / 1e6).toFixed(1)} MB) in ${((Date.now() - tDown) / 1000).toFixed(0)} s`);
    clearInterval(cap);
    await finish('done');
    const total = (Date.now() - t0) / 1000;
    say(`bake ${(bakeS / 60).toFixed(1)} min; everything (rent, start, installs, upload, bake, download) ${(total / 60).toFixed(1)} min`);
    for (const f of files.filter((x) => x.path.endsWith('done.json'))) {
      const d = JSON.parse(fs.readFileSync(path.join(ROOT, f.path), 'utf8'));
      say(`${f.path}: ` + Object.entries(d.times || {}).map(([k, v]) => `${k} ${Array.isArray(v) ? v[0].toFixed(0) : v.toFixed(0)} s`).join(', '));
    }
  } finally {
    await finish('end of run');
  }
}

async function main() {
  const a = args(process.argv.slice(2));
  if (a.price) return price();
  if (a.cleanup) return cleanup();
  await bake(a);
  const { pods, balance } = await myPods();
  const left = pods.filter((p) => p.name?.startsWith(POD_PREFIX));
  say(`balance now $${balance.toFixed(2)}; pods of ours still on the account: ${left.length ? left.map((p) => p.id).join(', ') : 'none'}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Node's fetch uses this machine's HTTPS proxy only with NODE_USE_ENV_PROXY=1, read at start:
  // so the script runs itself once more with it (Ctrl-C reaches both; the child cleans up)
  if ((process.env.HTTPS_PROXY || process.env.https_proxy) && process.env.NODE_USE_ENV_PROXY !== '1') {
    const child = spawn(process.execPath, ['--no-warnings', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => child.kill(sig));
    child.on('exit', (code, sig) => process.exit(code ?? (sig ? 130 : 1)));
  } else {
    main().then(() => process.exit(0), (e) => { console.error('[remote] ' + (e.message || e)); process.exit(1); });
  }
}
