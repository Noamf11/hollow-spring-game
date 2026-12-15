// Browser test of playing together, on the pretend room (src/net/fakeRoom.js): pages of one
// browser share it the way friends share the hosted page's room.
//   node tests/e2e/coop.js [--port 8160] [--q low] [--shots shots/coop]
// The run: Ada and Ben open the page in the same room. Ada walks and Ben sees her figure move
// smoothly, with her name above it. Ada waves and marks a spot; Ben sees both. Ada fits the
// handwheel and opens the valve: Ben's hall changes with it (wheel seated, water rising). Ben
// switches the lamps on: Ada's come on. Cy arrives late and finds the hall as they left it,
// without being told about it as news. Tab lists who is here; the pause menu says how this works.
// Fails (exit code 1) on any broken step or any console error or warning on any page.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8160)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 480, H = 270;
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });
const room = 'fake.e2e' + Math.random().toString(36).slice(2, 8);

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
// one context: the pages share storage and BroadcastChannel, like tabs of one browser
const context = await browser.newContext({ viewport: { width: W, height: H } });
const logs = [];
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const t0 = Date.now();

async function open(name, w = W, h = H) {
  const page = await context.newPage();
  page.__name = name;
  if (w !== W) await page.setViewportSize({ width: w, height: h });
  page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${name}] [${m.type()}] ${t}`); });
  page.on('pageerror', (e) => logs.push(`[${name}] [pageerror] ` + (e.stack || e.message)));
  page.on('crash', () => logs.push(`[${name}] [crash] the page crashed`));
  await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${w}&h=${h}&room=${room}&name=${name}`);
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 300000 });
  if (await page.evaluate(() => !!window.__game.failed)) { console.log(`FAIL  ${name}'s page failed to load`); process.exitCode = 1; }
  // the room answers a moment after the page is ready (as the hosted page's room does)
  await page.waitForFunction(() => window.__game.game.net.inRoom, null, { timeout: 60000 });
  // listen to what the game shows, without replacing the real UI
  await page.evaluate(() => {
    const G = window.__game.game, T = (window.__t = { toasts: [] });
    const toast0 = G.ui.toast.bind(G.ui);
    G.ui.toast = (text, s) => { T.toasts.push(text); return toast0(text, s); };
    T.remote = (name) => [...G.net.remotes.values()].find((r) => r.name === name) || null;
  });
  console.log(`      ${name} is in (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return page;
}
// the whole page (name tags, the list and the menus are page elements over the picture)
const shot = async (page, name) => {
  if (!shotDir) return;
  await page.screenshot({ path: path.resolve(root, shotDir, name + '.png'), timeout: 120000 });
};
// The pages take turns, a few frames each, like two computers running side by side. Messages
// between them arrive between turns. each(page) runs in the page after its frames (optional).
async function together(pages, seconds, frames = 3) {
  const turns = Math.ceil(seconds * 60 / frames);
  for (let i = 0; i < turns; i++) for (const p of pages) {
    try { await p.evaluate((n) => window.__game.step(n), frames); } catch (e) {
      console.log(`FAIL  ${p.__name}'s page stopped: ${e.message.split('\n')[0]}`);
      for (const l of logs) console.log('      ' + l.slice(0, 400));
      throw e;
    }
  }
}

// ------------------------------------------------------------------ Ada and Ben arrive
const A = await open('Ada');
// Ada has been in for a while (her clock runs on her frames in test mode) when Ben arrives: his
// arrival is news to her. Those already here when you arrive are not announced to you.
await A.evaluate(() => { const g = window.__game; g.play(); g.teleport(0, 0.05, 19.4, 0, 0); g.step(180); });
const B = await open('Ben');
check(await A.evaluate(() => document.visibilityState) === 'visible', 'pages count as visible (timers run at full pace)');
await A.evaluate(() => { const g = window.__game; g.play(); g.teleport(0, 0.05, 19.4, 0, 0); });
// Ben by the west columns, looking across at Ada
await B.evaluate(() => { const g = window.__game; g.play(); g.teleport(-3.2, 0.05, 14.2, Math.atan2(-3.2, -3.2), -0.05); });
await together([A, B], 3);
const sawA = await B.evaluate(() => { const r = __t.remote('Ada'); return r && { n: __game.game.net.remotes.size, live: __game.game.net.inRoom, figure: !!r.figure, shown: !!(r.figure && r.figure.visible), name: r.name }; });
check(!!sawA && sawA.live, 'Ben is in the room and knows Ada by name', JSON.stringify(sawA));
check(!!sawA && sawA.figure && sawA.shown, "Ada's figure stands in Ben's hall");
check(await A.evaluate(() => !!__t.remote('Ben')), 'Ada knows Ben too');
const tag = await B.evaluate(() => [...document.querySelectorAll('.hs-coop-tag')].filter((e) => getComputedStyle(e).display !== 'none' && +getComputedStyle(e).opacity > 0).map((e) => e.querySelector('.hs-coop-name').textContent));
check(tag.includes('Ada'), "Ada's name floats above her figure", tag.join(', '));
const feed0 = await A.evaluate(() => __game.game.net.ui.feedText);
check(feed0.some((t) => t === 'Ben is here'), 'Ada is told Ben is here', feed0.join(' | '));
await shot(B, '01-ben-sees-ada');

// ------------------------------------------------------------------ Ada walks, Ben watches
// Ada walks north from the door for 2.5 s; Ben's frames are stepped one at a time to see every
// position her figure takes on his screen.
await A.evaluate(() => window.__game.key('KeyW', true));
const track = [], truth = [];
for (let i = 0; i < Math.ceil(4 * 60 / 3); i++) {
  if (i === Math.ceil(2.5 * 60 / 3)) await A.evaluate(() => window.__game.key('KeyW', false));
  truth.push(await A.evaluate(() => { __game.step(3); const p = __game.game.player.position; return [p.x, p.z]; }));
  track.push(...await B.evaluate(() => {
    const G = __game.game, r = __t.remote('Ada'), out = [];
    for (let k = 0; k < 3; k++) { G.update(1 / 60); const p = r.figure.group.position; out.push([p.x, p.z]); }
    G.render();
    return out;
  }));
}
{
  const steps = track.slice(1).map((p, i) => -(p[1] - track[i][1]));           // northward movement per frame
  const moving = steps.map((s, i) => [s, i]).filter(([s]) => s > 0.002).map(([, i]) => i);
  const first = moving[0] ?? 0, last = moving[moving.length - 1] ?? 0;
  const mid = steps.slice(first + 10, last - 10);
  const mean = mid.reduce((a, b) => a + b, 0) / Math.max(1, mid.length);
  const stalls = mid.filter((s) => s < mean * 0.35).length, jumps = mid.filter((s) => s > mean * 2.2).length;
  const back = Math.min(...steps);
  const walked = truth[0][1] - truth[truth.length - 1][1], seen = track[0][1] - track[track.length - 1][1];
  const endGap = Math.hypot(track[track.length - 1][0] - truth[truth.length - 1][0], track[track.length - 1][1] - truth[truth.length - 1][1]);
  check(walked > 2, 'Ada walked', walked.toFixed(2) + ' m');
  check(Math.abs(seen - walked) < 0.25 && endGap < 0.25, "Ben saw her walk as far, and her figure stops where she stopped", `seen ${seen.toFixed(2)} m, end gap ${endGap.toFixed(3)} m`);
  check(back > -0.004, 'her figure never steps back', back.toFixed(4));
  check(mid.length > 60 && stalls <= 2 && jumps <= 2, 'her figure moves smoothly (no stalls or jumps frame to frame)',
    `${mid.length} frames, ${(mean * 60).toFixed(2)} m/s, ${stalls} stalls, ${jumps} jumps, steps ${Math.min(...mid).toFixed(3)}..${Math.max(...mid).toFixed(3)} m`);
  // how far behind: the frame where Ben's figure reaches half her walk, against Ada's
  const half = truth[0][1] - walked / 2;
  const tA = truth.findIndex((p) => p[1] <= half) * 3, tB = track.findIndex((p) => p[1] <= half);
  check(tB - tA > 0 && tB - tA < 30, 'and follows her a little later (an interpolation delay, not a lag)', `${((tB - tA) / 60 * 1000).toFixed(0)} ms behind`);
}

// ------------------------------------------------------------------ wave and mark a spot
// Ada turns to face Ben, waves (G), and marks the floor between them (T)
await A.evaluate(() => { const g = window.__game, p = g.game.player.position; g.teleport(p.x, p.y, p.z, Math.atan2(-(-3.2 - p.x), -(14.2 - p.z)), -0.5); g.step(1); });
await A.evaluate(() => { const g = window.__game; g.key('KeyG', true); g.step(1); g.key('KeyG', false); g.step(1); });
await A.evaluate(() => { const g = window.__game; g.key('KeyT', true); g.step(1); g.key('KeyT', false); g.step(1); });
const mine = await A.evaluate(() => __game.game.net.me.ping);
// Ben turns to watch her (she walked out of his view)
await B.evaluate(() => { const g = __game, p = g.game.player.position, a = __t.remote('Ada').figure.group.position; g.teleport(p.x, 0.05, p.z, Math.atan2(-(a.x - p.x), -(a.z - p.z)), -0.12); });
check(!!mine, 'T marks the floor where Ada looks', mine ? `${mine.x.toFixed(2)} ${mine.y.toFixed(2)} ${mine.z.toFixed(2)}` : 'no spot');
await together([A, B], 0.6);
const heard = await B.evaluate(() => {
  const r = __t.remote('Ada'), M = __game.game.net.markers, s = M ? M.list.get(r.key) : null;
  return { feed: __game.game.net.ui.feedText, waving: r.waveT >= 0, spot: s ? [s.g.position.x, s.g.position.y, s.g.position.z] : null,
    fig: r.figure.group.position.toArray().map((v) => +v.toFixed(2)), state: r.d.state, water: __game.game.water.getLevel('greatPool'),
    tag: [...document.querySelectorAll('.hs-coop-spot')].map((e) => e.getBoundingClientRect().top | 0) };
});
console.log('      (Ada for Ben: ' + JSON.stringify({ fig: heard.fig, state: heard.state, water: +heard.water.toFixed(2), spotTagTop: heard.tag }) + ')');
check(heard.feed.includes('Ada waves') && heard.waving, 'Ben sees Ada wave', heard.feed.join(' | '));
check(heard.feed.includes('Ada marked a spot'), 'Ben is told Ada marked a spot');
check(!!heard.spot && !!mine && Math.hypot(heard.spot[0] - mine.x, heard.spot[2] - mine.z) < 0.05, "the spot stands where Ada marked it in Ben's hall", heard.spot ? heard.spot.map((v) => v.toFixed(2)).join(' ') : 'none');
const spotTag = await B.evaluate(() => [...document.querySelectorAll('.hs-coop-spot')].map((e) => e.textContent).join(' | '));
check(spotTag.includes('Ada'), 'the spot says whose it is', spotTag);
await B.evaluate(() => __game.step(1));
await shot(B, '02-wave-and-spot');
// a wave can not be repeated faster than TUNING.coop.waveEvery
const spam = await A.evaluate(() => { const n = __game.game.net; let k = 0; for (let i = 0; i < 20; i++) if (n.wave()) k++; return k; });
check(spam === 0, 'waving again at once is held back', `${spam} of 20 went out`);

// ------------------------------------------------------------------ Ada opens the valve
const levelB0 = await B.evaluate(() => __game.game.water.getLevel('greatPool'));
await A.evaluate(() => {
  const P = __game.game.play, wheel = P.carryables.find((c) => c.id === 'greatHall.wheel'), valve = P.things.find((t) => t.id === 'greatHall.valve');
  P.pickUp(wheel); valve.useWith(P.carried, P); __game.step(30); valve.use(P);
});
check(await A.evaluate(() => __game.game.play.state.flag('greatHall.valveOpen')), 'Ada opened the valve (through its own use)');
await together([A, B], 2);
const bHall = await B.evaluate(() => {
  const G = __game.game, P = G.play;
  return { fitted: P.state.flag('greatHall.wheelFitted'), open: P.state.flag('greatHall.valveOpen'), loose: P.carryables.some((c) => c.id === 'greatHall.wheel'),
    level: G.water.getLevel('greatPool'), toasts: __t.toasts, stream: !!G.scene.getObjectByProperty('renderOrder', 6)?.visible };
});
check(bHall.fitted && bHall.open, "Ben's hall: the wheel is fitted and the valve open", JSON.stringify({ fitted: bHall.fitted, open: bHall.open }));
check(!bHall.loose, "Ben's loose handwheel is gone from the gallery (it is on the valve now)");
check(bHall.stream, "the inlet pours in Ben's hall");
check(bHall.level > levelB0 + 0.004, "Ben's pool fills", `${levelB0.toFixed(3)} -> ${bHall.level.toFixed(3)} m in 2 s`);
check(bHall.toasts.some((t) => /^Ada opened the inlet valve/.test(t)), 'Ben is told who opened it', bHall.toasts.slice(-2).join(' | '));
// Ben's water rises at the pace Ada's does
const lv = await Promise.all([A, B].map((p) => p.evaluate(() => __game.game.water.getLevel('greatPool'))));
check(Math.abs(lv[0] - lv[1]) < 0.06, 'both pools rise together', lv.map((v) => v.toFixed(3)).join(' / '));

// ------------------------------------------------------------------ Ben switches the lamps on
await B.evaluate(() => { const P = __game.game.play; P.things.find((t) => t.id === 'greatHall.lampSwitch').use(P); });
await together([A, B], 2.5);
const aLamps = await A.evaluate(() => ({ on: __game.game.play.state.flag('greatHall.lampsOn'), lit: [...__game.game.lamps.known].filter((l) => l.level > 0.99).length, toasts: __t.toasts }));
check(aLamps.on && aLamps.lit >= 20, "Ben's switch puts Ada's lamps on", `${aLamps.lit} lamps lit`);
check(aLamps.toasts.includes('Ben switched the lamps on.'), 'Ada is told who did it');

// ------------------------------------------------------------------ Cy arrives late
const C = await open('Cy');
await C.evaluate(() => { const g = window.__game; g.play(); g.teleport(0, 0.05, 19.4, 0, 0); });
await together([A, B, C], 3);
const cHall = await C.evaluate(() => {
  const G = __game.game, P = G.play, f = (n) => P.state.flag('greatHall.' + n);
  return { fitted: f('wheelFitted'), open: f('valveOpen'), lamps: f('lampsOn'), loose: P.carryables.some((c) => c.id === 'greatHall.wheel'),
    level: G.water.getLevel('greatPool'), lit: [...G.lamps.known].filter((l) => l.level > 0.99).length, toasts: __t.toasts,
    names: [...G.net.remotes.values()].map((r) => r.name).sort(), figures: [...G.net.remotes.values()].filter((r) => r.figure && r.figure.visible).length };
});
check(cHall.fitted && cHall.open && cHall.lamps && !cHall.loose, 'Cy finds the wheel fitted, the valve open and the lamps on', JSON.stringify({ fitted: cHall.fitted, open: cHall.open, lamps: cHall.lamps, loose: cHall.loose }));
check(cHall.lit >= 20, "Cy's lamps are on", String(cHall.lit));
const levelA = await A.evaluate(() => __game.game.water.getLevel('greatPool'));
check(cHall.level > levelB0 + 0.004, "Cy's pool is filling too", `${cHall.level.toFixed(3)} (Ada's ${levelA.toFixed(3)})`);
check(!cHall.toasts.some((t) => / (opened|fitted|switched) /.test(t)), 'catching up is not announced as news', cHall.toasts.join(' | ') || 'no messages');
check(cHall.names.join() === 'Ada,Ben' && cHall.figures === 2, 'Cy sees Ada and Ben', `${cHall.names.join(', ')}; ${cHall.figures} figures`);
const stored = await C.evaluate(async () => {
  const snap = await __game.game.net.transport.fake.db.collection('hsWorld').get();
  return snap.docs.map((d) => [d.id, d.data().v]).sort();
});
check(stored.some(([id, v]) => id === 'greatHall.valveOpen' && v === true), 'the stored world keeps the hall for whoever comes next', stored.map(([k, v]) => k + '=' + v).join(' '));

// ------------------------------------------------------------------ Tab and the pause menu
await B.evaluate(() => { const g = window.__game; g.key('Tab', true); g.step(1); });
const list = await B.evaluate(() => { const el = document.querySelector('.hs-coop-list'); return { open: el.classList.contains('open'), rows: [...el.querySelectorAll('.hs-coop-row')].map((r) => r.textContent) }; });
check(list.open && list.rows.length === 3, 'holding Tab lists who is here', list.rows.join(' | '));
check(list.rows.some((r) => r.startsWith('Ada')) && list.rows.some((r) => r.startsWith('Cy')), 'with their names');
await shot(B, '03-who-is-here');
await B.evaluate(() => { const g = window.__game; g.key('Tab', false); g.step(1); });
check(!(await B.evaluate(() => document.querySelector('.hs-coop-list').classList.contains('open'))), 'letting go of Tab closes the list');
await B.evaluate(() => { __game.game.pause(true); __game.step(1); });
const note = await B.evaluate(() => { const n = document.querySelector('.hs-pause .hs-coop-note'); return n && getComputedStyle(n).display !== 'none' ? n.textContent : null; });
check(!!note && /Share/.test(note) && /\(3 here\)/.test(note) && /signed in/.test(note), 'the pause menu says how playing together works', note || 'no note');
await shot(B, '04-pause');
// (back to the game without asking for the pointer lock: headless Chromium's renderer crashes a
// few frames after a pointer-lock request that no click made)
await B.evaluate(() => { const G = __game.game; G.player.input.lockBlocked = true; G.pause(false); __game.step(1); });
const keys = await B.evaluate(() => [...document.querySelectorAll('.hs-coop-ctl')].map((e) => e.textContent).join(' | '));
check(/Wave/.test(keys) && /Mark a spot/.test(keys) && /who is here/.test(keys), 'the controls list G, T and Tab', keys);

// ------------------------------------------------------------------ Cy leaves
await C.close();
await together([A, B], 1);
const left = await A.evaluate(() => ({ names: [...__game.game.net.remotes.values()].map((r) => r.name), feed: __game.game.net.ui.feedText }));
check(left.names.join() === 'Ben' && left.feed.includes('Cy left'), 'when Cy closes her page the others see her go', `${left.names.join(', ')}; ${left.feed.join(' | ')}`);

// ------------------------------------------------------------------ a close look, and the cost
// Ben next to Ada, with her lamp lit, to see the figure up close; and how many draw calls she costs
await A.evaluate(() => { const g = window.__game; g.teleport(0, 0.05, 15, Math.PI, 0); g.key('KeyF', true); g.step(1); g.key('KeyF', false); g.step(1); });
await B.evaluate(() => { const g = window.__game; g.teleport(0.6, 0.05, 17.4, Math.atan2(0.6, 2.4), 0.05); });
await together([A, B], 1.2);
const cost = await B.evaluate(() => {
  const G = __game.game, r = __t.remote('Ada'), others = [...G.net.remotes.values()].filter((o) => o !== r && o.figure);
  for (const o of others) o.figure.visible = false;
  G.render(); const withA = __game.info().calls;
  r.figure.visible = false; G.render(); const without = __game.info().calls;
  r.figure.visible = true; G.render();
  const v = r.figure.group.position.clone(); v.y += 1; v.project(G.camera);
  return { withA, without, lamp: r.d.lamp, glass: r.figure.lamp && r.figure.lamp.level, onScreen: Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1 };
});
check(cost.onScreen, "Ada stands in front of Ben, in his view");
check(cost.withA - cost.without >= 2 && cost.withA - cost.without <= 3, 'one figure in view costs at most 3 draw calls', `${cost.withA - cost.without} (${cost.without} -> ${cost.withA})`);
check(cost.lamp && cost.glass > 0.5, "Ada's lamp glows for Ben when her flashlight is on", `level ${cost.glass}`);
await shot(B, '05-close');

// ------------------------------------------------------------------ leaving
await A.close();
await together([B], 1);
const gone = await B.evaluate(() => ({ n: __game.game.net.remotes.size, feed: __game.game.net.ui.feedText, figures: (() => { let k = 0; __game.game.scene.traverse((o) => { if (o.name === 'coopFigure') k++; }); return k; })() }));
check(gone.n === 0 && gone.figures === 0 && gone.feed.includes('Ada left'), 'and Ben sees Ada go when she closes hers', `${gone.n} others, ${gone.figures} figures; ${gone.feed.join(' | ')}`);

check(logs.length === 0, 'console clean on every page', logs.slice(0, 6).join('\n      '));
console.log(`\n${failed ? failed + ' FAILED' : 'all passed'} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
await browser.close();
server.kill();
process.exit(failed ? 1 : 0);
