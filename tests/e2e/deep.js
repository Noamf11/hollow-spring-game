// Browser test of the Deep: a swim through every district of the drowned city.
//   node tests/e2e/deep.js [--port 9061] [--q medium] [--w 1280 --h 720] [--shots shots/deep]
// The run: start with nothing of the Deep built, in the marionette quarter; wait for streaming to
// build it; swim north down the steps into the opera's Arrival, up the Opera Street to the stalls, back and east along
// the cabaret lane into the cabaret's square and on past it. Along the way:
//   - each district is built before the swimmer reaches it, and the ones left far behind are
//     dropped again (the streamer's log), the building done in slices;
//   - every picture drawn stays within the budget at this quality (draw calls, triangles);
//   - the music plays: real sound comes out of the deep music's output, and the nearest
//     district's performance is the loudest;
//   - the hunting anomalies (src/actors/anomalies.js) give their warnings and keep their rules: the
//     stagehand shows itself over you and the lamp drives it off; the mannequin holds still while
//     you look at it and comes while you do not; the rows turn to you and one of them rises,
//     follows, takes you, and you wake;
//   - the console stays clean.
// With --shots, it also takes a picture from every bookmark of every district (and checks each
// against the budget too).
// Fails (exit code 1) on any broken check or any console error or warning.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 9061)), q = arg('q', 'medium'), W = Number(arg('w', 1280)), H = Number(arg('h', 720)), shotDir = arg('shots', null);
const BUDGET = { medium: { calls: 300, tris: 600000 }, low: { calls: 300, tris: 600000 }, high: { calls: 600, tris: 1500000 }, ultra: { calls: 900, tris: 3000000 } }[q];
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const ev = (fn, a) => page.evaluate(fn, a);

// ------------------------------------------------------------------ helpers living in the page
await ev(() => {
  const g = window.__game, G = g.game, D = G.deep;
  const T = (window.__t = { frames: [], visited: new Set() });
  // sound: started as a click would; a meter on the deep music's own output
  G.audio.start({ music: false });
  T.rms = () => {
    if (!D.music.out) return 0;
    if (!T.an) { T.an = D.music.ctx.createAnalyser(); T.an.fftSize = 2048; D.music.out.connect(T.an); T.buf = new Float32Array(T.an.fftSize); }
    T.an.getFloatTimeDomainData(T.buf); let s = 0; for (const v of T.buf) s += v * v; return Math.sqrt(s / T.buf.length);
  };
  // listen for `ms` of real time at the camera's place: the game runs at about 60 frames a
  // second meanwhile (the music is scheduled from the sound card's clock, as in play)
  T.listen = async (ms) => {
    let peak = 0; const end = performance.now() + ms;
    while (performance.now() < end) { G.update(1 / 60); await new Promise((r) => setTimeout(r, 16)); peak = Math.max(peak, T.rms()); }
    return { peak, levels: D.music.levels().sort((a, b) => b.gain - a.gain).slice(0, 3), sounding: D.music.sounding, running: D.music.ctx ? D.music.ctx.state : null };
  };
  // one picture: draw it and read the renderer's count of draw calls and triangles
  T.frame = () => { G.render(); const i = g.info(); return { calls: i.calls, tris: i.tris, zone: G.world.current ? G.world.current.name : null, drawn: D.drawn }; };
  // swim the camera along points (eye positions) at `speed` m/s, looking ahead; a picture
  // every `every` seconds of swimming
  T.swim = (pts, speed = 3.2, dt = 1 / 30, every = 2.5) => {
    let since = 0;
    for (let s = 1; s < pts.length; s++) {
      const a = pts[s - 1], b = pts[s], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.ceil(len / (speed * dt)));
      for (let k = 1; k <= n; k++) {
        const t = k / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        g.look(p, [p[0] + (b[0] - a[0]) / len, p[1] + (b[1] - a[1]) / len * 0.5, p[2] + (b[2] - a[2]) / len]);
        G.update(dt);
        if (G.world.current) T.visited.add(G.world.current.name);
        since += dt;
        if (since >= every) { since = 0; const f = T.frame(); f.at = p.map((v) => Math.round(v)); f.loaded = [...D.loaded]; T.frames.push(f); }
      }
    }
    return { frames: T.frames.length, stats: D.stats() };
  };
});

// ------------------------------------------------------------------ 1. nothing built, then the marionette quarter streams in
const start = [0, -33.4, 24];
let r = await ev((p) => { const g = window.__game, G = g.game; g.look(p, [p[0], p[1], p[2] - 10]); G.update(1 / 30); return G.deep.stats(); }, start);
check(r.loaded.length === 0 && r.inside, 'at the start nothing of the Deep is built, and the camera is in its water', JSON.stringify({ loaded: r.loaded, building: r.building }));
r = await ev(() => { const g = window.__game, G = g.game; let n = 0; while (!G.deep.loaded.includes('deep.marionette') && n < 3000) { G.update(1 / 30); n++; } return Object.assign(G.deep.stats(), { frames: n }); });
check(r.loaded.includes('deep.marionette'), 'streaming builds the district the swimmer is in, a slice a frame', `${r.frames} frames, longest slice ${r.maxSliceMs} ms`);
let lis = await ev(() => window.__t.listen(2500));
check(lis.peak > 1e-3 && lis.levels[0] && lis.levels[0].kind === 'marionette', 'the music plays: the music box is the loudest in the marionette quarter', `peak ${lis.peak.toFixed(4)}  ${JSON.stringify(lis.levels.map((l) => [l.kind, l.gain]))}  notes ${lis.sounding}  ${lis.running}`);

// ------------------------------------------------------------------ 2. the swim: steps, Arrival, Opera Street, cabaret lane, the square
const legs = [
  [[0, -33.4, 24], [0, -33.4, 0], [0, -33.4, -40], [0, -35.4, -80], [0, -36.3, -100], [0, -36.3, -112]],
  [[0, -36.3, -112], [-1, -36.6, -138], [-0.8, -37.4, -168]],
  [[-0.8, -37.4, -168], [-1, -36.6, -138], [9, -37, -140.5], [30, -40.4, -145], [56, -45.4, -152]],
  [[56, -45.4, -152], [80, -46.3, -158], [128, -46.3, -168], [140, -46.3, -192], [132, -46.3, -205], [100, -46.3, -205]],
];
r = await ev((p) => window.__t.swim(p), legs[0]);
r = await ev((p) => window.__t.swim(p), legs[1]);
lis = await ev(() => window.__t.listen(2000));
check(lis.peak > 1e-3 && lis.levels[0].kind === 'opera', 'in the Opera Street, among the stalls, the soprano is the loudest (40 m off, muffled)', `peak ${lis.peak.toFixed(4)}  ${JSON.stringify(lis.levels.map((l) => [l.kind, l.gain, l.cutoff]))}`);
r = await ev((p) => window.__t.swim(p), legs[2]);
r = await ev((p) => window.__t.swim(p), legs[3]);
lis = await ev(() => window.__t.listen(2000));
check(lis.peak > 1e-3 && lis.levels[0].kind === 'cabaret', 'in the cabaret its band is the loudest', `peak ${lis.peak.toFixed(4)}  ${JSON.stringify(lis.levels.map((l) => [l.kind, l.gain]))}`);
const S = r.stats;
const res = await ev(() => ({ frames: window.__t.frames, visited: [...window.__t.visited] }));
const loads = S.log.filter((e) => e.what === 'load').map((e) => e.zone), unloads = S.log.filter((e) => e.what === 'unload').map((e) => e.zone);
console.log('      streaming log:', S.log.map((e) => `${e.what} ${e.zone}${e.buildMs !== undefined ? ' (' + e.buildMs + ' ms)' : ''}`).join(', '));
for (const z of ['deep.marionette', 'deep.opera', 'deep.cabaret']) check(res.visited.includes(z), `swam through ${z}`);
check(['deep.shaft', 'deep.opera', 'deep.cabaret'].every((z) => loads.includes(z)), 'each district was built on the way (the shaft over the Arrival too)', loads.join(', '));
check(unloads.includes('deep.marionette') && !S.loaded.includes('deep.marionette'), 'the districts left far behind were dropped again', `unloaded: ${unloads.join(', ')}; built now: ${S.loaded.join(', ')}`);
check(S.maxSliceMs < 120, 'building happened in slices (no single step longer than 120 ms on this software renderer)', `longest ${S.maxSliceMs} ms`);
const worst = res.frames.reduce((a, f) => ({ calls: Math.max(a.calls, f.calls), tris: Math.max(a.tris, f.tris) }), { calls: 0, tris: 0 });
check(res.frames.length >= 20 && worst.calls <= BUDGET.calls && worst.tris <= BUDGET.tris, `every view on the way within budget at q=${q} (${BUDGET.calls} calls, ${BUDGET.tris} triangles)`, `${res.frames.length} views, worst ${worst.calls} calls, ${worst.tris} triangles`);
for (const f of res.frames.filter((_, i) => i % 6 === 0)) console.log(`      at ${f.at.join(',')}  ${f.zone}  calls ${f.calls}  tris ${f.tris}  cells drawn ${f.drawn}  built: ${f.loaded.join(' ')}`);


// ------------------------------------------------------------------ 2b. on through the rest of the city: the promenade, the rock stage, the Crossing,
// the variety theatre, the big top, and down the Descent to the first stage
const up = (pts) => pts.map(([x, y, z]) => [x, y + 1.6, z]);
const tour = [
  { to: 'deep.rock', kind: 'rock', pts: [[100, -46.3, -205], [110, -48, -214], [112, -52, -250], [118, -58, -285], [130, -62, -300], [152, -62, -310], [130, -62, -302], [118, -62, -312], [95, -62, -330]] },
  { to: 'deep.crossing', kind: null, pts: [[95, -62, -330], [60, -54, -312], [24, -46, -292], [0, -46, -275], [-30, -46, -275]] },
  { to: 'deep.variety', kind: 'variety', at: 7, pts: [[-30, -46, -275], [-80, -55, -262], [-92, -55, -250], [-91, -55, -220], [-125, -53.5, -204], [-125, -53.5, -222], [-125, -52.5, -236], [-125, -53.5, -216], [-160, -55, -204], [-160, -55, -288]] },
  { to: 'deep.circus', kind: 'circus', pts: [[-160, -55, -288], [-162, -62, -302], [-185, -67, -312], [-150, -66, -320], [-126, -66, -338], [-160, -64, -336], [-126, -66, -338], [-108, -68, -338]] },
  { to: 'deep.crossing', kind: null, pts: [[-108, -68, -338], [-65, -58, -318], [-24, -46, -292], [0, -46, -285]] },
  { to: 'deep.cliffs', kind: null, pts: [[0, -46, -285], [0, -46, -305], [0, -60, -340], [0, -78, -372], [0, -86, -395], [0, -85.4, -402]] },
];
for (const leg of tour) {
  const pts = up(leg.pts), cut = leg.at ?? pts.length - 1;
  await ev((p) => window.__t.swim(p, 6), pts.slice(0, cut + 1));
  if (leg.kind) { lis = await ev(() => window.__t.listen(1500)); check(lis.peak > 1e-3 && lis.levels[0].kind === leg.kind, `in ${leg.to} its performance is the loudest`, `peak ${lis.peak.toFixed(4)}  ${JSON.stringify(lis.levels.map((l) => [l.kind, l.gain]))}`); }
  if (cut < pts.length - 1) await ev((p) => window.__t.swim(p, 6), pts.slice(cut));
}
const all = await ev(() => ({ frames: window.__t.frames, visited: [...window.__t.visited], stats: window.__game.game.deep.stats() }));
for (const z of ['deep.crossing', 'deep.rock', 'deep.variety', 'deep.circus', 'deep.cliffs']) check(all.visited.includes(z), `swam through ${z}`);
const worst2 = all.frames.reduce((a, f) => ({ calls: Math.max(a.calls, f.calls), tris: Math.max(a.tris, f.tris) }), { calls: 0, tris: 0 });
check(all.frames.length >= 80 && worst2.calls <= BUDGET.calls && worst2.tris <= BUDGET.tris, `every view of the whole swim within budget at q=${q}`, `${all.frames.length} views, worst ${worst2.calls} calls, ${worst2.tris} triangles`);
check(all.stats.maxSliceMs < 120, 'every district built in slices', `longest ${all.stats.maxSliceMs} ms`);
for (const f of all.frames.filter((_, i) => i % 12 === 0)) console.log(`      at ${f.at.join(',')}  ${f.zone}  calls ${f.calls}  tris ${f.tris}  cells drawn ${f.drawn}`);

// ------------------------------------------------------------------ 3. the hunting anomalies, in the Opera's stalls
// Played as in the game (play(), the body in the water, the helmet lamp on), each one forced in turn
// (G.hunt.force('attack', kind)). Every sound the game asks for and every hunt event is recorded.
r = await ev(() => {
  const g = window.__game, G = g.game, H = G.hunt, A = H.anomalies, T = window.__t;
  T.sounds = []; T.hunt = [];
  const play = G.audio.play.bind(G.audio);
  G.audio.play = (n, o) => { T.sounds.push({ n, t: G.time }); return play(n, o); };
  G.events.on('hunt', (e) => T.hunt.push({ ...e, t: G.time }));
  T.dist = () => { const b = A.brain, e = G.camera.position; return b ? Math.hypot(b.pos.x - e.x, b.pos.y - e.y, b.pos.z - e.z) : null; };
  T.aim = () => { const b = A.brain, e = G.camera.position, dx = b.pos.x - e.x, dy = b.pos.y - e.y, dz = b.pos.z - e.z; G.player.motor.yaw = Math.atan2(-dx, -dz); G.player.motor.pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
  T.away = () => { G.player.motor.yaw += Math.PI; G.player.motor.pitch = 0; };
  T.until = (test, max) => { for (let s = 0; s < max; s += 0.25) { g.step(15); if (test()) return s + 0.25; } return -1; };
  // a fresh start in the stalls: nothing hunting, the director calm, no grace after a death
  T.fresh = () => { H.brain.vanish(); A.vanish(); H.director.force('calm'); g.mark('deep.opera', 'rows'); g.play(); g.step(20); H.grace = 0; T.sounds.length = 0; T.hunt.length = 0; };
  T.fresh();
  const fl = G.player.flashlight;
  return { zone: G.world.current.name, under: G.player.underwater, lamp: !!(fl && fl.on), crowd: !!G.world.current.crowd };
});
check(r.zone === 'deep.opera' && r.under && r.lamp && r.crowd, 'in the Opera stalls, under water, the lamp on, an audience round you', JSON.stringify(r));

// the stagehand: shows itself over you with its knuckles; the lamp on it drives it back
r = await ev(() => {
  const G = window.__game.game, A = G.hunt.anomalies, T = window.__t;
  G.hunt.force('attack', 'stagehand');
  const b = A.brain, e = G.camera.position;
  const out = { started: A.kind, above: b ? +(b.pos.y - e.y).toFixed(2) : null, sounds0: T.sounds.map((s) => s.n) };
  out.toHunt = T.until(() => !A.brain || A.brain.state !== 'tell', 5);
  window.__game.step(20);
  T.aim(); out.recoil = T.until(() => A.brain && A.brain.state === 'recoil', 2);
  out.after = A.brain && A.brain.state; out.seized = T.hunt.some((h) => h.type === 'seize');
  out.ticks = T.sounds.filter((s) => s.n === 'knuckles').length; out.visible = A.mesh.visible;
  return out;
});
check(r.started === 'stagehand' && r.sounds0.includes('knuckles') && r.above > 0.8, 'stagehand: it shows itself above you, and you hear its knuckles at once', JSON.stringify(r));
check(r.recoil >= 0 && !r.seized && r.ticks >= 3, 'stagehand: the lamp on it drives it back up into the dark', JSON.stringify(r));

// the mannequin: a creak; held still while you look at it; it comes (creaking, in a new pose) when you do not
r = await ev(() => {
  const G = window.__game.game, A = G.hunt.anomalies, T = window.__t;
  T.fresh();
  G.hunt.force('attack', 'mannequin');
  const out = { started: A.kind, sounds0: T.sounds.map((s) => s.n) };
  out.toHunt = T.until(() => !A.brain || A.brain.state !== 'tell', 5);
  T.aim(); window.__game.step(4);
  const d0 = T.dist(), pose0 = A.pose; window.__game.step(150);
  out.watched = +(d0 - T.dist()).toFixed(3); out.inView = A.brain.inView;
  T.away(); window.__game.step(2);
  const n0 = T.sounds.filter((s) => s.n === 'limbCreak').length, d1 = T.dist();
  window.__game.step(60);
  out.unseen = +(d1 - T.dist()).toFixed(2); out.creaks = T.sounds.filter((s) => s.n === 'limbCreak').length - n0;
  out.newPose = A.pose !== pose0; out.poses = [pose0, A.pose];
  out.seized = T.hunt.some((h) => h.type === 'seize');
  return out;
});
check(r.started === 'mannequin' && r.sounds0.includes('limbCreak'), 'mannequin: it shows itself with a creak', JSON.stringify(r));
check(r.inView && Math.abs(r.watched) < 0.01 && r.unseen > 1 && r.creaks >= 1 && r.newPose, 'mannequin: still while you look at it; with your back turned it comes, creaking, and stands differently', JSON.stringify(r));

// the risen: every head turns to you (a murmur), one stands and follows; it has you; you wake
r = await ev(() => {
  const g = window.__game, G = g.game, H = G.hunt, A = H.anomalies, T = window.__t, Z = G.world.current, C = Z.crowd;
  T.fresh();
  H.force('attack', 'risen');
  const out = { started: A.kind, sounds0: T.sounds.map((s) => s.n), sitting: !A.mesh.visible };
  g.step(40);
  const e = G.camera.position;
  out.turned = C.recs.filter((r) => Math.abs(r.yaw) > 0.3 && Math.hypot(r.x - e.x, r.z - e.z) < 12).length;
  out.near = C.recs.filter((r) => Math.hypot(r.x - e.x, r.z - e.z) < 12).length;
  out.rose = T.until(() => A.brain && A.brain.state === 'hunt', 5);
  const rec = A.rec; out.hidden = !!rec && rec.taken === true; out.standing = A.mesh.visible && A.pose;
  const f = T.frame(); out.calls = f.calls; out.tris = f.tris;
  T.aim(); g.step(4); const d0 = T.dist(); g.step(60); out.lit = A.brain.lit; out.watched = +(d0 - T.dist()).toFixed(3);
  T.away(); g.step(2);
  out.killIn = T.until(() => H.killing, 20);
  g.step(30); out.holding = A.mesh.visible;
  out.wake = T.until(() => !H.killing, 15);
  out.events = T.hunt.map((h) => h.type + (h.to ? ':' + h.to : ''));
  out.after = { given: !!rec && !rec.taken, all: C.all, director: H.director.state, anomaly: !!A.brain };
  return out;
});
check(r.started === 'risen' && r.sitting && r.sounds0.includes('murmur') && r.turned >= Math.min(20, r.near * 0.5), 'risen: a murmur, and the heads of the rows round you turn to you as one', JSON.stringify({ turned: r.turned, near: r.near, sounds: r.sounds0 }));
check(r.rose > 0 && r.hidden && r.standing, 'risen: then one of them is out of its seat, standing', JSON.stringify({ rose: r.rose, hidden: r.hidden, standing: r.standing }));
check(r.lit && Math.abs(r.watched) < 0.01, 'risen: held still in the lamp', JSON.stringify({ lit: r.lit, watched: r.watched }));
check(r.calls <= BUDGET.calls && r.tris <= BUDGET.tris, `risen: the view with every head turned and one standing is within budget at q=${q}`, `calls ${r.calls}  tris ${r.tris}`);
check(r.killIn > 0 && r.holding && r.wake > 0 && r.events.includes('kill') && r.after.given && !r.after.anomaly, 'risen: with your back turned it has you; black; you wake; it is back in its seat', JSON.stringify({ killIn: r.killIn, wake: r.wake, after: r.after, events: r.events }));
// a warning (its own sound) always came at least half a second before it took hold
r = await ev(() => {
  const T = window.__t, out = [];
  const warn = { mannequin: ['limbCreak'], stagehand: ['knuckles', 'stinger'], risen: ['stinger'] };
  for (const s of T.hunt.filter((h) => h.type === 'seize')) out.push({ kind: s.kind, warned: T.sounds.some((x) => (warn[s.kind] || []).includes(x.n) && x.t <= s.t - 0.5) });
  return out;
});
check(r.length >= 1 && r.every((x) => x.warned), 'every time one took hold of you, its warning sound came first (at least half a second before)', JSON.stringify(r));

// ------------------------------------------------------------------ 4. pictures from every bookmark
if (shotDir) {
  for (const zone of ['deep.shaft', 'deep.opera', 'deep.cabaret', 'deep.marionette', 'deep.crossing', 'deep.variety', 'deep.rock', 'deep.circus', 'deep.cliffs']) {
    const marks = await ev((z) => window.__game.marks(z), zone);
    for (const m of marks) {
      const out = await ev(([z, mk]) => { const g = window.__game; g.mark(z, mk); g.step(3); g.game.post.snapAdapt = true; g.step(1); const i = g.info(), s = g.stats(); return { url: g.shot(), calls: i.calls, tris: i.tris, mean: s.mean, dark: s.dark }; }, [zone, m]);
      fs.writeFileSync(path.resolve(root, shotDir, `${zone}-${m}.png`), Buffer.from(out.url.split(',')[1], 'base64'));
      check(out.calls <= BUDGET.calls && out.tris <= BUDGET.tris, `bookmark ${zone} ${m} within budget`, `calls ${out.calls}  tris ${out.tris}  mean ${out.mean}  dark ${out.dark}%`);
    }
  }
}

// (the Great Hall's baked light no longer fits its geometry since its south door was opened (the
// town): until it is baked again that one warning is expected and reported, not counted, as in baths.js)
const known = /baked light not used, live bounce light instead\. greatHall:/;
const other = logs.filter((l) => !known.test(l));
check(other.length === 0, 'console clean', other.slice(0, 10).join('\n') || (logs.length ? 'only the known: ' + logs[0].slice(0, 160) : ''));
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
