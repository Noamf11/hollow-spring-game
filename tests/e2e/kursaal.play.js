// Browser test of the Kursaal's story, played by script with the real input path (__game.key /
// __game.mouse, real E presses and holds through the player) and the real game loop (__game.step).
//   node tests/e2e/kursaal.play.js [--port 8402] [--q low] [--shots shots/kursaal-play]
// The course: from the foyer into the flooded stalls, swim to the rostra, climb onto the stage at
// stage right, into the stage manager's box; take the fuse from his desk, fit it in the cabinet,
// throw the main switch (the work lights come on); out to the curtain winch and hold E on it for
// a while; SAVE, load the page again and check that everything came back (fuse, lights, how far
// the curtain is wound, tokens); then wind the curtain the rest of the way up, walk across the
// stage to the organ console and play its key. Then every brass token and score page of the
// zone. The console must stay clean all the way.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8402)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 640, H = 360;

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
// full Chromium (see tests/e2e/ui.js): the lighter headless shell leaks memory on long runs
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const context = await browser.newContext({ viewport: { width: W, height: H } });
// `save=1` lets test mode save and load (it does neither by default). The old save of an earlier
// run is cleared once, on the first load of this tab only.
await context.addInitScript(() => { try { if (!sessionStorage.getItem('kursaalPlay')) { localStorage.clear(); sessionStorage.setItem('kursaalPlay', '1'); } } catch (e) { /* no storage */ } });
const page = await context.newPage();
const logs = [];
// (the Great Hall's bake is older than its geometry on master: the live bounce light stands in, as in play.js)
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message|baked light not used/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const url = `http://127.0.0.1:${port}/?test=1&save=1&q=${q}&gi=0&w=${W}&h=${H}`;
const t0 = Date.now();
const load = async () => {
  if (page.url() === url) await page.reload(); else await page.goto(url);
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });
  await page.evaluate(() => { window.__game.game.goTo('kursaal'); window.__game.step(30); });   // (a new game starts in the Great Hall)
  await installHelpers();
};

// ------------------------------------------------------------------ helpers living in the page
async function installHelpers() {
  await page.evaluate(async () => {
    const g = window.__game, G = g.game;
    const { TUNING } = await import('/src/tuning.js');
    const P = G.player;
    const mv = (window.__mv = { dt: 1 / 60, events: [], toasts: [], sounds: [], frames: 0, respawns: 0 });
    for (const ev of ['climb', 'respawn']) G.events.on(ev, (d) => mv.events.push({ ev, t: G.time }));
    G.events.on('respawn', () => mv.respawns++);
    const toast0 = G.ui.toast.bind(G.ui); G.ui.toast = (text, s) => { mv.toasts.push(text); return toast0(text, s); };
    // what the game asks the sound for (the sound itself only starts after a click)
    const play0 = G.audio.play.bind(G.audio); G.audio.play = (name, o) => { mv.sounds.push(name); return play0(name, o); };
    const sens = () => TUNING.player.mouseSensitivity * (G.settings.sensitivity ?? 1);
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    mv.run = (n, dt = mv.dt) => { g.step(n, dt); mv.frames += n; return g.player(); };
    mv.face = (yaw, pitch = 0) => { g.mouse(-wrap(yaw - P.yaw) / sens(), -(pitch - P.pitch) / sens()); mv.run(1); };
    mv.keys = (codes, down) => { for (const c of codes) g.key(c, down); };
    mv.walkTo = (x, z, { tol = 0.25, max = 30, chunk = 4 } = {}) => {
      mv.keys(['KeyW'], true);
      const t1 = G.time; let ok = false;
      while (G.time - t1 < max) {
        const dx = x - P.position.x, dz = z - P.position.z, d = Math.hypot(dx, dz);
        if (d < tol) { ok = true; break; }
        g.mouse(-wrap(Math.atan2(-dx, -dz) - P.yaw) / sens(), -(0 - P.pitch) / sens());
        mv.run(d < 0.6 ? 1 : chunk);
      }
      mv.keys(['KeyW'], false);
      mv.run(12);
      return { ok, p: g.player(), secs: +(G.time - t1).toFixed(2) };
    };
    mv.until = (cond, max = 10) => { const t1 = G.time; while (G.time - t1 < max) { if (cond()) return true; mv.run(1); } return cond(); };
    mv.climb = (yaw, max = 4) => {
      mv.face(yaw, 0);
      g.key('KeyW', true); mv.run(20);
      const before = g.player(), t1 = G.time;
      let started = false;
      while (G.time - t1 < max && !started) {
        g.key('Space', true); mv.run(1); g.key('Space', false); mv.run(5);
        started = mv.events.some((e) => e.ev === 'climb' && e.t >= t1) || P.state === 'climb';
      }
      mv.until(() => P.state !== 'climb', 4);
      g.key('KeyW', false); mv.run(20);
      return { before, started, after: g.player() };
    };
    // turn the view toward a point (the way a player would with the mouse); what is aimed at
    mv.aim = (x, y, z) => {
      for (let i = 0; i < 3; i++) {
        const e = G.camera.position, dx = x - e.x, dy = y - e.y, dz = z - e.z;
        mv.face(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
      }
      mv.run(2);
      return G.play.focus ? G.play.focus.id : null;
    };
    mv.press = () => { g.key('KeyE', true); mv.run(1); g.key('KeyE', false); mv.run(1); };
    mv.prompt = () => { const f = G.play.focus; return f ? G.play._prompt : null; };
    mv.flag = (n) => G.play.state.flag(n);
  });
}

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? '   ' + detail : ''}`); };
const ev = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { if (!shotDir) return; fs.mkdirSync(shotDir, { recursive: true }); const u = await ev(() => window.__game.shot()); fs.writeFileSync(path.join(shotDir, `${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };
const F = { fuseFitted: 'kursaal.fuseFitted', lightsOn: 'kursaal.lightsOn', winchWound: 'kursaal.winchWound', curtainUp: 'kursaal.curtainUp', organPlayed: 'kursaal.organPlayed' };

let loadSecs = 0;
try {
  await load();
  loadSecs = (Date.now() - t0) / 1000;
  const reg = await ev(() => {
    const P = __game.game.play;
    return { things: P.things.filter((t) => t.zone === 'kursaal' && !t.id.includes('.npc.') && !t.id.startsWith('find.') && !t.id.startsWith('basket.'))   /* (the finds and the basket are tested in finds.js) */.map((t) => t.id).sort(), tokens: P.tokens.filter((t) => t.zone === 'kursaal' && t.kind === 'token').length,
      pages: P.tokens.filter((t) => t.zone === 'kursaal' && t.kind === 'page').length, fuse: !!P.carryables.find((c) => c.id === 'kursaal.fuse'),
      fresh: !P.state.flag('kursaal.fuseFitted') && P.state.tokenCount('kursaal.') === 0 };
  });
  check('the zone\'s things, tokens and pages are there', reg.things.join() === 'kursaal.fuseBox,kursaal.mainSwitch,kursaal.organ,kursaal.station1,kursaal.winch' && reg.tokens === 8 && reg.pages === 2 && reg.fuse, JSON.stringify(reg));
  check('a fresh game (no old save)', reg.fresh);

  // 1. from the foyer into the stalls, swim to the rostra, climb onto the stage at stage right
  let r = await ev(() => {
    const g = window.__game, mv = window.__mv;
    g.play(); g.teleport(-8, 0.05, -84.5, 0, 0); mv.run(10);
    const a = mv.walkTo(-7.8, -89.0, { max: 12 });
    const b = mv.walkTo(-7.75, -97.0, { max: 25 });
    const c = mv.walkTo(-7.75, -108.4, { max: 25 });
    const swim = c.p.state;
    const d = mv.walkTo(-4.7, -108.45, { max: 15 });
    const e = mv.walkTo(-5.5, -111.0, { max: 15 });
    return { ok: a.ok && b.ok && c.ok && d.ok && e.ok, swim, p: e.p };
  });
  check('into the water and swimming to the rostra', r.ok && r.swim === 'swim', `at ${r.p.pos} (${r.p.state})`);
  r = await ev(() => window.__mv.climb(0));
  check('climb out onto the rostra', r.started && Math.abs(r.after.pos[1] - -0.95) < 0.08, `${r.after.pos}`);
  r = await ev(() => { const mv = window.__mv; mv.walkTo(-5.6, -112.5, { max: 6, tol: 0.2 }); return mv.climb(0); });
  check('climb onto the stage at stage right', r.started && Math.abs(r.after.pos[1] - 0.6) < 0.06 && r.after.pos[2] < -113, `${r.after.pos}`);

  // 2. into the stage manager's box (its door is in its back wall); the switch is dead
  r = await ev(() => {
    const mv = window.__mv;
    const a = mv.walkTo(-8.6, -116.6, { max: 12 }), b = mv.walkTo(-11.55, -116.6, { max: 10 }), c = mv.walkTo(-11.55, -115.2, { max: 8, tol: 0.15 });
    return { ok: a.ok && b.ok && c.ok, p: c.p };
  });
  check('into the stage manager\'s box', r.ok && Math.abs(r.p.pos[1] - 0.6) < 0.06, `at ${r.p.pos}`);
  await ev(() => { const mv = window.__mv; mv.aim(-12.3, 1.3, -114.2); });
  await shot('01-smBox-dark');
  r = await ev(() => {
    const mv = window.__mv, focus = mv.aim(-13.29, 2.41, -114.52), prompt = mv.prompt(); mv.press(); mv.run(30);
    return { focus, prompt, lights: mv.flag('kursaal.lightsOn'), toast: mv.toasts.slice(-1)[0] || '' };
  });
  check('without a fuse the main switch is dead', r.focus === 'kursaal.mainSwitch' && !r.lights && /fuse/i.test(r.toast), JSON.stringify(r));

  // 3. the fuse: from the desk into the cabinet
  r = await ev(() => {
    const mv = window.__mv, G = __game.game;
    const focus = mv.aim(-10.92, 1.48, -115.42), prompt = mv.prompt(); mv.press();
    return { focus, prompt, carried: G.play.carried && G.play.carried.id };
  });
  check('take the fuse from the desk (E)', r.focus === 'kursaal.fuse' && r.carried === 'kursaal.fuse', JSON.stringify(r));
  r = await ev(() => {
    const mv = window.__mv, G = __game.game;
    const focus = mv.aim(-13.16, 2.42, -115.08), prompt = mv.prompt(); mv.press(); mv.run(60);
    return { focus, prompt, fitted: mv.flag('kursaal.fuseFitted'), carried: G.play.carried && G.play.carried.id, sound: mv.sounds.includes('fuse') };
  });
  check('fit it in the cabinet (E)', r.focus === 'kursaal.fuseBox' && /Fit the fuse/.test(r.prompt || '') && r.fitted && !r.carried && r.sound, JSON.stringify(r));

  // 4. the main switch: the work lights come on, in a wave from the switch
  r = await ev(() => {
    const mv = window.__mv, G = __game.game;
    const focus = mv.aim(-13.29, 2.41, -114.52); mv.press();
    const wave = [];
    for (let i = 0; i < 8; i++) { mv.run(15); wave.push(G.world.zones.get('kursaal').lamps.filter((l) => l.group === 'workLights' && l.level > 0.99).length); }
    mv.run(60);
    const lamps = G.world.zones.get('kursaal').lamps.filter((l) => l.group === 'workLights');
    return { focus, on: mv.flag('kursaal.lightsOn'), wave, all: lamps.length, lit: lamps.filter((l) => l.level > 0.99).length };
  });
  check('the main switch turns the stage work lights on, one after another', r.focus === 'kursaal.mainSwitch' && r.on && r.lit === r.all && r.all >= 4 && r.wave[0] < r.wave[7], JSON.stringify(r));
  await ev(() => { const mv = window.__mv; mv.aim(-12.3, 1.3, -114.2); });
  await shot('02-smBox-lit');

  // 5. the winch: hold E for a while, let go: the pawl holds the curtain where it got to
  r = await ev(() => {
    const mv = window.__mv;
    const a = mv.walkTo(-11.55, -116.6, { max: 8, tol: 0.2 }), b = mv.walkTo(-8.9, -116.6, { max: 8 }), c = mv.walkTo(-8.9, -115.6, { max: 6, tol: 0.15 });
    return { ok: a.ok && b.ok && c.ok, p: c.p };
  });
  check('out to the curtain winch', r.ok, `at ${r.p.pos}`);
  r = await ev(() => {
    const g = window.__game, mv = window.__mv, G = g.game, fc = G.world.zones.get('kursaal').parts.fireCurtain;
    const focus = mv.aim(-8.9, 1.5, -114.8), prompt = G.play._prompt;
    const lv0 = fc.level ?? null;
    g.key('KeyE', true); mv.run(120);                         // 2 s of the 6
    const holding = G.play.holding && G.play.holding.id, progress = G.play._progress;
    g.key('KeyE', false); mv.run(30);
    return { focus, prompt, lv0, holding, progress, wound: mv.flag('kursaal.winchWound'), up: mv.flag('kursaal.curtainUp'), ratchet: mv.sounds.filter((s) => s === 'ratchet').length };
  });
  check('hold E on the winch: the curtain goes part of the way up', r.focus === 'kursaal.winch' && r.holding === 'kursaal.winch' && r.wound > 0.2 && r.wound < 0.5 && !r.up && r.ratchet > 3, JSON.stringify(r));
  const wound = r.wound, lv0 = r.lv0;

  // 6. save, load the page again: everything comes back
  const saved = await ev(() => { const P = __game.game.play; return { ok: P.save(), tokens: P.state.tokenCount('kursaal.') }; });
  check('saved', saved.ok);
  await load();
  r = await ev(() => {
    const G = __game.game, P = G.play, mv = window.__mv, z = G.world.zones.get('kursaal');
    // (a fitted fuse is part of the cabinet now: no longer something to pick up)
    const loose = !!P.carryables.find((c) => c.id === 'kursaal.fuse'), fc = z.parts.fireCurtain;
    return { fitted: mv.flag('kursaal.fuseFitted'), loose, on: mv.flag('kursaal.lightsOn'), wound: mv.flag('kursaal.winchWound'), up: mv.flag('kursaal.curtainUp'),
      lamps: z.lamps.filter((l) => l.group === 'workLights' && l.level > 0.99).length, tokens: P.state.tokenCount('kursaal.'), curtain: fc && fc.level };
  });
  check('after loading: fuse in the cabinet, lights on, curtain wound as far as before', r.fitted && !r.loose && r.on && Math.abs(r.wound - wound) < 0.02 && Math.abs(r.curtain - (lv0 + (1 - lv0) * wound)) < 0.02 && !r.up && r.lamps >= 4 && r.tokens === saved.tokens, JSON.stringify(r));

  // 7. back to the winch: wind the rest of the way; the curtain reaches the top, the organ is lit
  r = await ev(() => {
    const g = window.__game, mv = window.__mv, G = g.game;
    g.play(); g.teleport(-8.9, 0.6, -115.6, Math.PI, 0); mv.run(20);
    const focus = mv.aim(-8.9, 1.5, -114.8);
    g.key('KeyE', true); const done = mv.until(() => mv.flag('kursaal.curtainUp'), 8); g.key('KeyE', false); mv.run(60);
    return { focus, done, up: mv.flag('kursaal.curtainUp'), stop: mv.sounds.includes('curtainStop'), toast: mv.toasts.slice(-1)[0] || '' };
  });
  check('wind the curtain the rest of the way up', r.focus === 'kursaal.winch' && r.done && r.up && r.stop, JSON.stringify(r));

  // 8. across the stage to the organ console; one key sounds
  r = await ev(() => {
    const mv = window.__mv;
    const a = mv.walkTo(-8.9, -117.5, { max: 6 }), b = mv.walkTo(4.5, -119.5, { max: 20 }), c = mv.walkTo(7.2, -121.3, { max: 10, tol: 0.15 });
    return { ok: a.ok && b.ok && c.ok, p: c.p };
  });
  check('across the stage to the organ console', r.ok && Math.abs(r.p.pos[1] - 0.6) < 0.06, `at ${r.p.pos}`);
  r = await ev(() => {
    const mv = window.__mv;
    const focus = mv.aim(6.95, 1.4, -122.77), prompt = __game.game.play._prompt; mv.press(); mv.run(30);
    return { focus, prompt, played: mv.flag('kursaal.organPlayed'), note: mv.sounds.includes('organNote') };
  });
  check('play the organ: one key sounds', r.focus === 'kursaal.organ' && r.played && r.note, JSON.stringify(r));
  await shot('03-organ');

  // 9. every brass token and score page: stand where it lies (in the water, on the floor of the
  // pit, up on the grid...) and take it with E if touching it did not already
  const items = await ev(() => __game.game.play.tokens.filter((t) => t.zone === 'kursaal').map((t) => ({ id: t.id, kind: t.kind, p: [t.home.x, t.home.y, t.home.z] })));
  for (const it of items) {
    r = await ev((it) => {
      const g = window.__game, mv = window.__mv, G = g.game, P = G.play, t = P.tokens.find((x) => x.id === it.id);
      const has = () => (t.kind === 'page' ? !!P.state.flag(t.id) : P.state.hasToken(t.id));   // a page found = the flag with its id
      if (has()) return { how: 'on the way', ok: true };
      const [x, y, z] = it.p, f = g.floorAt(x, y + 0.3, z);
      if (!f || y - f.y > 0.35) return { how: 'no floor under it', ok: false, floor: f && f.y };
      // stand half a metre away, on floor as high as the token's all round the body (a narrow
      // catwalk has room only along it), else right where it lies
      const flat = (sx, sz) => [[0, 0], [0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]].every(([a, b]) => { const h = g.floorAt(sx + a, y + 0.5, sz + b); return h && Math.abs(h.y - f.y) < 0.3; });
      const spot = [[0, 0.5], [0.5, 0], [-0.5, 0], [0, -0.5]].map(([a, b]) => [x + a, z + b]).find(([sx, sz]) => flat(sx, sz)) || [x, z];
      g.teleport(spot[0], (g.floorAt(spot[0], y + 0.5, spot[1]) || f).y + 0.02, spot[1], 0, 0); mv.run(3);
      if (has()) return { how: 'touched', ok: true };
      const focus = mv.aim(x, y, z); mv.press(); mv.run(5);
      return { how: 'E', focus, ok: has() };
    }, it);
    check(`${it.kind} ${it.id}`, r.ok, r.how + (r.focus !== undefined ? ` (aimed at ${r.focus})` : '') + (r.floor !== undefined ? ` floor ${r.floor}` : ''));
  }
  r = await ev(() => { const P = __game.game.play; return { tokens: P.state.tokenCount('kursaal.'), pages: ['kursaal.score1', 'kursaal.score2'].filter((id) => P.state.flag(id)).length, toasts: window.__mv.toasts.filter((t) => /\/ 8|\/ 2/.test(t)).slice(-3) }; });
  check('all 8 tokens and both score pages counted', r.tokens === 8 && r.pages === 2, JSON.stringify(r));

  const w = await ev(() => ({ respawns: window.__mv.respawns, frames: window.__mv.frames }));
  check('never put back at the start', w.respawns === 0, `${w.respawns} respawns in ${w.frames} frames`);
} catch (e) {
  check('script ran to the end', false, String(e && e.stack || e).slice(0, 500));
}
check('console clean', logs.length === 0, logs.slice(0, 5).join(' | ') || 'no errors or warnings');

const failed = results.filter((r) => !r.ok).length;
console.log(`\nKursaal play test (${q}, port ${port}, first load ${loadSecs.toFixed(1)} s, ${((Date.now() - t0) / 1000).toFixed(0)} s in all): ${results.length - failed} passed, ${failed} failed`);
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
