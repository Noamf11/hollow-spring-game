// Browser test of the story as one line (docs/dive.md; the chain is src/game/story/chain.js): from
// the title's Begin to the van, through every mission, down through the breach and back up, to
// Dutoit's last talk. Most steps set the flags a player would set (a talk, a find sent up); the
// ways in and out of the Deep are played for real: down in the Kursaal's pit the lamp sees the
// breach, sinking over it takes you through, and swimming up the shaft brings you out on the pit
// floor. After each mission the HUD's objective must name the next one.
//   node tests/e2e/story.js [--port 9205] [--q medium] [--shots shots/story]
// Fails (exit code 1) on any broken step or any console error or warning.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 9205)), q = arg('q', 'medium'), shotDir = arg('shots', null);
const W = 1280, H = 720;
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
// HS_ANGLE, HS_CHANNEL and HS_GPU_ARGS: a real graphics chip (tools/gpu/play.js); SwiftShader otherwise
const browser = await chromium.launch({ channel: process.env.HS_CHANNEL || undefined, args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl',
  ...(process.env.HS_GPU_ARGS ? process.env.HS_GPU_ARGS.split(' ') : [])] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
// (the Great Hall's bake is older than its geometry on master: the live bounce light stands in, as in play.js)
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message|baked light not used/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const T = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { if (!shotDir) return; await page.screenshot({ path: path.resolve(root, shotDir, name + '.png'), timeout: 120000 }); };

try {
  await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 300000 });
  check(await T(() => !!window.__game.ready), 'game loads');

  // ---------------------------------------------------------------- helpers in the page
  await T(async () => {
    const g = window.__game, G = g.game, P = G.player, st = G.play.state;
    const { TUNING } = await import('/src/tuning.js');
    const finds = await import('/src/game/finds.js'), flags = await import('/src/game/story/flags.js');
    const t = (window.__t = { toasts: [], finds, flags });
    const toast0 = G.ui.toast.bind(G.ui);
    G.ui.toast = (text, s) => { t.toasts.push(text); return toast0(text, s); };
    t.set = (...fl) => { for (const f of fl) st.setFlag(f, true); g.step(40); };
    t.send = (ids) => t.set(...ids.flatMap((id) => [id, finds.sentFlag(id)]));
    t.zoneFinds = (z) => finds.FINDS.filter((f) => (typeof z === 'string' ? f.zone === z : z(f)) && !f.last).map((f) => f.id);
    // what the screen says, and what the story says the open mission is
    t.now = () => { const c = G.story.current; return { mission: c ? c.mission : null, step: c ? c.step : null, title: c ? c.title : null, hud: G.ui.hud.objectiveText, hudTitle: G.ui.hud.objTitle.textContent, place: G.ui.hud.placeText, zone: G.world.current.name }; };
    const sens = () => TUNING.player.mouseSensitivity * (G.settings.sensitivity ?? 1);
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    // walk to each [x, z, y?] with W held, steering with the mouse (as tests/e2e/town.js)
    t.walk = (route) => {
      const out = [];
      for (const [x, z, y] of route) {
        g.key('KeyW', true);
        let best = Infinity, still = 0, ok = false;
        const t1 = G.time;
        while (G.time - t1 < 40) {
          const dx = x - P.position.x, dz = z - P.position.z, d = Math.hypot(dx, dz);
          if (d < 0.3) { ok = true; break; }
          g.mouse(-wrap(Math.atan2(-dx, -dz) - P.yaw) / sens(), 0);
          const n = d < 0.6 ? 1 : 4;
          for (let i = 0; i < n; i++) G.update(1 / 60);
          if (d < best - 0.01) { best = d; still = 0; } else if ((still += n) > 120) break;
        }
        g.key('KeyW', false);
        for (let i = 0; i < 12; i++) G.update(1 / 60);
        const p = P.position.toArray().map((v) => +v.toFixed(2));
        out.push({ to: [x, z, y], ok: ok && (y === undefined || Math.abs(p[1] - y) < 0.15), at: p, zone: G.world.current.name });
        if (!out[out.length - 1].ok) break;
      }
      return out;
    };
  });
  const now = () => T(() => __t.now());
  // after a mission's flags: it is done, the next is open, and the HUD's line changed to it
  const handsOver = async (from, to, before) => {
    const n = await now();
    check(n.mission === to && n.hud && n.hud !== before.hud && n.hudTitle === n.title,
      `${from} hands over to ${to}; the HUD says "${n.hudTitle}: ${n.hud}"`, JSON.stringify(n));
    return n;
  };

  // ---------------------------------------------------------------- the title
  await T(() => { __game.game.ui.showTitle(); __game.step(1); });
  const menu = await T(() => [...document.querySelectorAll('.hs-title .hs-btn')].map((b) => b.textContent));
  // "Begin in VR" is there too where the browser offers a headset (tests/e2e/xr.js plays it)
  check(menu.filter((t) => t !== 'Begin in VR').join() === 'Begin,Settings,Controls', 'the title offers Begin, Settings, Controls (no choosing a place)', menu.join(', '));
  const tagline = await T(() => document.querySelector('.hs-title .hs-sub').textContent);
  check(/water/.test(tagline) && !/baths closed/.test(tagline), 'the tagline is the dive’s', tagline);
  await page.click('.hs-begin', { timeout: 180000 });
  await T(() => __game.step(30));
  let n = await now();
  const pos = await T(() => __game.player().pos);
  check(n.zone === 'town' && Math.hypot(pos[0] + 2.6, pos[2] + 29.6) < 1, 'Begin puts you on the square, by the van', JSON.stringify({ zone: n.zone, pos }));
  check(n.mission === 'town.van' && /van/i.test(n.hudTitle + ' ' + n.hud), 'from Begin, the objective names the van', `"${n.hudTitle}: ${n.hud}"`);
  const mark = await T(() => { __game.step(5); const m = __game.game.ui.hud._mark; return m && { x: +m.x.toFixed(2), y: +m.y.toFixed(2), dist: +m.dist.toFixed(1) }; });
  check(mark && mark.dist > 2.5 && mark.dist < 15, 'a marker points at Dutoit', JSON.stringify(mark));
  check(n.place === 'The square', 'the square is named as you arrive', String(n.place));
  await shot('1-begin');

  // ---------------------------------------------------------------- 1 the van
  await T(() => __t.set('story.contact.met', 'story.kit.taken'));
  check((await now()).step === 'station', 'after the talk and the kit, the air station');
  let before = await now();
  await T(() => __t.set(__t.flags.station(1)));
  n = await handsOver('town.van', 'greatHall.lamps', before);
  check(await T(() => __game.game.play.state.flag('greatHall.northDoorOpen')), 'the company has the hall’s north door open');
  check(await T(() => __t.toasts.some((x) => /^Radio {2}Dutoit here/.test(x))), 'Dutoit’s radio check plays');
  // the new link: from the van, up the perron and in through the north door, on foot
  const walked = await T(() => { __game.play(); return __t.walk([[-0.5, -28.2, -0.9], [0, -25.6], [0, -23.6, 0.45], [0, -21.2]]); });
  const lastW = walked[walked.length - 1];
  check(walked.length === 4 && walked.every((x) => x.ok) && lastW.zone === 'greatHall', 'walked from the van into the Great Hall through its north door', JSON.stringify(walked.map((x) => [x.at, x.zone])));
  await T(() => __game.step(40));
  n = await now();
  check(n.step === 'switch' && n.place === 'The Great Hall', 'inside: the hall is named, the switch is next', JSON.stringify(n));
  await shot('2-hall');

  // ---------------------------------------------------------------- 2, 3 the Great Hall
  before = n;
  await T(() => __t.set('greatHall.lampsOn'));
  n = await handsOver('greatHall.lamps', 'greatHall.finds', before);
  before = n;
  await T(() => { __t.set(__t.flags.station(2)); __t.send(__t.zoneFinds('greatHall')); });
  n = await handsOver('greatHall.finds', 'kursaal.finds', before);

  // ---------------------------------------------------------------- 4 the Kursaal
  await T(() => { __game.go('kursaal'); __game.step(40); });
  check((await now()).place === 'The Kursaal', 'walking into the Kursaal names it', String((await now()).place));
  before = await now();
  await T(() => { __t.set(__t.flags.station(3)); __t.send(__t.zoneFinds('kursaal')); });
  n = await handsOver('kursaal.finds', 'kursaal.breach', before);

  // ---------------------------------------------------------------- 5 the breach, for real
  // down in the orchestra pit, beside the hole: the lamp sees it
  await T(() => { __game.play(); __game.teleport(0, -4.15, -109.6, Math.PI, -0.5); __game.step(20); });
  check(await T(() => __game.game.play.state.flag('kursaal.breachFound')), 'at the bottom of the pit the breach is seen', JSON.stringify(await now()));
  check((await now()).step === 'descend', 'then: dive down through it');
  await shot('3-pit');
  // over the hole, at the bottom: you sink through into the shaft
  before = await now();
  await T(() => { __game.teleport(0, -4.15, -111, Math.PI, -0.5); __game.step(60); });
  n = await now();
  check(n.zone === 'deep.shaft' && await T(() => __game.game.deep.inside), 'sinking over the hole takes you through, into the Deep', JSON.stringify(n));
  check(n.place === 'The breach', 'the way down is named', String(n.place));
  n = await handsOver('kursaal.breach', 'deep.finds', before);
  await shot('4-shaft');

  // ---------------------------------------------------------------- 6, 7 the Deep, the Book, the escape
  before = n;
  await T(() => { __t.set(__t.flags.station(4)); __t.send(__t.zoneFinds((f) => f.zone.startsWith('deep.')).slice(0, 4)); });
  n = await handsOver('deep.finds', 'deep.escape', before);
  await T(() => __t.set(__t.finds.LAST, __t.finds.sentFlag(__t.finds.LAST)));
  check(await T(() => __game.game.play.state.flag('deep.cityAwake')), 'taking the Book wakes the city');
  // up the shaft: out on the pit floor beside the hole, the Kursaal around you again
  await T(() => { __game.teleport(0, -6.4, -111, Math.PI, 0.6); __game.step(10); __game.teleport(0, -5.7, -111, Math.PI, 0.6); __game.step(20); });
  n = await now();
  const up = await T(() => __game.player().pos);
  check(n.zone === 'kursaal' && !(await T(() => __game.game.deep.inside)) && up[1] > -4.3, 'swimming up the shaft brings you out in the Kursaal’s pit', JSON.stringify({ n, up }));
  check(!(await T(() => __game.game.play.state.flag('deep.escaped'))), 'still in the water: not out yet');
  // out of the water and back to the van (on foot that is the stalls, the foyer and the square)
  await T(() => { __game.go('town', 'van'); __game.step(90); });
  check(await T(() => __game.game.play.state.flag('deep.escaped')), 'out of the water: escaped');
  n = await now();
  check(n.mission === 'deep.escape' && /Dutoit|van/i.test(n.hud), 'the last step: back to Dutoit at the van', `"${n.hud}"`);
  check(await T(() => __t.toasts.some((x) => /^Radio {2}Surface/.test(x))), 'Dutoit calls you to the van');
  await T(() => __t.set('story.ending'));
  n = await now();
  check(n.mission === null && await T(() => __game.game.ui.hud.objectiveText === null), 'Dutoit’s last talk ends the story; no objective is left');
  check(await T(() => __game.game.systems.quests.view('deep.escape').state === 'done'), 'the last mission is done');
  const radio = await T(() => __t.toasts.filter((x) => x.startsWith('Radio')).length);
  check(radio >= 8, 'Dutoit spoke on the radio as the missions went', `${radio} lines`);

  // ---------------------------------------------------------------- reminders, and Continue
  // a minute without progress on a step: Dutoit says the step's advice again
  await T(() => { const G = __game.game; G.play.state.setFlag('story.ending', false); G.play.state.setQuest('deep.escape', { on: true, end: false, done: ['book', 'out'], cur: 'van', since: G.play.state.data.playTime, hint: 0 }); __game.step(10); });
  const nudged = await T(() => { const G = __game.game, k = __t.toasts.length; G.story.nudging = true; __game.step(62 * 60); G.story.nudging = false; return __t.toasts.slice(k).filter((x) => x.startsWith('Radio')); });
  check(nudged.length === 1, 'after a minute without progress, one reminder on the radio', nudged.join(' | '));
  await T(() => __t.set('story.ending'));
  // a game loaded from the save resumes at the last air station (here the Deep's arrival)
  await T(() => { const ui = __game.game.ui; ui._played = false; ui.returnToTitle(); __game.step(2); });
  check(await page.textContent('.hs-begin') === 'Continue', 'the title says Continue');
  await page.click('.hs-begin', { timeout: 180000 });
  await T(() => __game.step(30));
  const cp = await T(() => ({ zone: __game.game.world.current.name, pos: __game.player().pos }));
  check(cp.zone === 'deep.opera' && Math.hypot(cp.pos[0] - 6.5, cp.pos[2] + 116) < 1.5, 'Continue resumes at the last air station set up', JSON.stringify(cp));
} catch (e) {
  check(false, 'script ran to the end', String(e && e.stack || e).slice(0, 500));
}
check(logs.length === 0, 'console clean', logs.slice(0, 5).join(' | ') || 'no errors or warnings');
console.log(`\nThe story, start to end (${q} quality, port ${port}, ${((Date.now() - t0) / 1000).toFixed(0)} s): ${failed ? failed + ' FAILED' : 'all passed'}\n`);
await browser.close();
server.kill();
process.exit(failed ? 1 : 0);
