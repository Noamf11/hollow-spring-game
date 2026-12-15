// Browser test of the townsfolk and the echoes of 1912 (src/play/talk.js), with real key presses.
//   node tests/e2e/npc.js [--port 8550] [--q medium] [--shots shots/npc]
// The run: one townsperson and one echo are added in the Great Hall through the debug API (the
// story's own cast is not needed). Walk up to her, press E: her lines show, answer with 1, the
// flag is set and a quest sees it; Escape leaves a second talk without the pause menu. Walk into
// the echo's place: it plays, sets its flag, and never plays again. Save, reload: the flags hold,
// she remembers, the echo stays quiet, the journal lists it. Draw calls and triangles stay within
// the medium budget with both in view; no shader is built when they appear; the console is clean.
// Pictures in shots/npc/: her face while she talks, the echo playing (from a fixed place).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8550)), q = arg('q', 'medium'), shotDir = path.resolve(root, arg('shots', 'shots/npc'));
const W = 1280, H = 720;
fs.mkdirSync(shotDir, { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
// a clean save for this run only (the reload later must find what this run saved)
await page.addInitScript(() => { try { if (!sessionStorage.getItem('npcTest')) { localStorage.clear(); sessionStorage.setItem('npcTest', '1'); } } catch (e) { /* no storage */ } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const ev = (fn, a) => page.evaluate(fn, a);
const pageShot = (name) => page.screenshot({ path: path.join(shotDir, name + '.png') });
const gameShot = async (name) => { const u = await ev(() => window.__game.shot()); fs.writeFileSync(path.join(shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64')); };
const key = async (code) => { await page.keyboard.press(code); await ev(() => window.__game.step(2)); };
const URL_ = `http://127.0.0.1:${port}/?test=1&save=1&q=${q}&gi=0&w=${W}&h=${H}`;

// The test's own people: Ada on the deck by the south door, and an echo on the deck west of her
// (both on the floor round the pool, not over the water).
const NPC = { x: 2.2, z: 15.2 }, ECHO = { x: -2.0, z: 16.4 };
const CAST = (y0, y1) => ({
  npcs: [{ id: 'greatHall.npc.tester', name: 'Ada', kind: 'townsfolk', zone: 'greatHall', pos: [NPC.x, y0, NPC.z], yaw: 2.6, pose: 'stand',
    look: { age: 'old', build: 'average', height: 1.64, skin: '#c9a48e', hair: '#d8d4cc', top: '#6b5a48', bottom: '#3a3530', hat: 'none', extra: ['apron', 'glasses'] },
    talk: [{ when: { not: 'test.task' }, node: 'greatHall.tester.hello' }, { node: 'greatHall.tester.again' }] }],
  nodes: [
    { id: 'greatHall.tester.hello', speaker: 'greatHall.npc.tester', text: 'Oh. Someone walking in the baths again.', next: 'greatHall.tester.ask' },
    { id: 'greatHall.tester.ask', speaker: 'greatHall.npc.tester', text: 'Would you look at the old inlet valve for me?',
      choices: [{ text: 'I will.', next: 'greatHall.tester.thanks', set: { 'test.task': true } }, { text: 'Not now.' }, { text: 'Never shown.', need: 'test.never' }] },
    { id: 'greatHall.tester.thanks', speaker: 'player', text: 'I will see what I can do.' },
    { id: 'greatHall.tester.again', speaker: 'greatHall.npc.tester', text: 'The valve, dear. Under the dais.' },
  ],
  echoes: [{ id: 'greatHall.echo.test', zone: 'greatHall', title: 'A test of light', at: [ECHO.x, y1, ECHO.z], radius: 3, when: 'test.task',
    figures: [
      { id: 'woman', name: 'A bather', look: { age: 'young', build: 'slight', height: 1.62, hair: '#3a2a20', top: '#d8d0c0', bottom: '#d8d0c0', hat: 'hat' }, pos: [ECHO.x - 0.6, y1, ECHO.z - 0.4], yaw: -1.2, pose: 'stand' },
      { id: 'man', name: 'An attendant of 1912', look: { age: 'adult', build: 'average', height: 1.78, top: '#202a3a', bottom: '#202a3a', hat: 'cap', extra: ['beard'] }, pos: [ECHO.x + 1.4, y1, ECHO.z - 1.4], yaw: 0.4, pose: 'stand', path: [[ECHO.x + 0.5, ECHO.z - 0.8, 3.5]] },
    ],
    lines: [{ who: 'man', text: 'The water is warm today, madam.', t: 0.5 }, { who: 'woman', text: 'Then I shall stay until the band plays.', t: 3.5 }],
    set: { 'test.heard': true } }],
});

const boot = async () => {
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 300000 });
  await ev(() => {
    const G = window.__game.game, T = (window.__t = { talk: [], toasts: [], prompts: [] });
    const p0 = G.ui.prompt.bind(G.ui), t0 = G.ui.toast.bind(G.ui);
    G.ui.prompt = (text, k) => { T.prompt = text; T.prompts.push(text); return p0(text, k); };
    G.ui.toast = (text, s) => { T.toasts.push(text); return t0(text, s); };
    G.events.on('talk', (e) => T.talk.push(e));
    T.run = (s) => window.__game.step(Math.round(s * 60));
    T.types = () => T.talk.map((e) => e.type);
    T.box = () => { const el = document.querySelector('.hs-talk'), cs = getComputedStyle(el); return { open: el.classList.contains('open'), vis: cs.visibility, name: el.querySelector('.hs-talk-name').textContent, line: el.querySelector('.hs-talk-line').textContent, choices: [...el.querySelectorAll('.hs-talk-choice')].map((b) => b.textContent) }; };
  });
};

try {
  await page.goto(URL_);
  await boot();
  check(await ev(() => !!window.__game.ready), 'game loads (test mode that saves: save=1)');
  check(await ev(() => !!window.__game.dialogue && typeof window.__game.addCast === 'function'), 'debug API: __game.dialogue and __game.addCast');

  // start playing at the door; the shaders as they are before anyone appears
  await ev(() => { const g = window.__game; g.play(); g.teleport(0, 0.05, 19.4, 0, 0); __t.run(1); });
  // The views this test looks from, once without anyone there: the room builds the shaders of
  // what it shows (and of its shadows) the first time a view shows it, so those are not counted.
  await ev(([n, e]) => {
    const g = window.__game, f = (a, b) => { g.look(a, b, 60); g.step(2); };
    f([0.4, 1.62, n.z + 3.6], [n.x, 1.5, n.z]); f([n.x - 0.8, 1.62, n.z + 2.2], [n.x, 1.5, n.z]);
    f([e.x + 2.4, 1.62, e.z + 1.6], [e.x - 0.2, 1.1, e.z - 1.6]); f([0, 1.75, 19.6], [0.2, 1.0, 14.6]);
    g.play(); g.teleport(0, 0.05, 19.4, 0, 0); __t.run(0.5);
  }, [NPC, ECHO]);
  const programs0 = await ev(() => window.__game.info().programs);
  const names0 = await ev(() => window.__game.game.renderer.info.programs.map((p) => p.id));
  const floors = await ev(([a, b]) => [window.__game.floorAt(a.x, 3, a.z), window.__game.floorAt(b.x, 3, b.z)].map((f) => (f ? +f.y.toFixed(3) : 0)), [NPC, ECHO]);
  const added = await ev((cast) => window.__game.addCast(cast), CAST(floors[0], floors[1]));
  check(added.includes('greatHall.npc.tester'), 'the townsperson is here once added', JSON.stringify(added));
  await ev(() => __t.run(0.5));
  const parts = await ev(() => {
    const p = window.__game.game.talk.people.get('greatHall.npc.tester'); let meshes = 0, shadowCasters = 0;
    p.fig.object.traverse((o) => { if ((o.isMesh || o.isPoints) && o.visible) { meshes++; if (o.castShadow) shadowCasters++; } });
    return { meshes, shadowCasters, visible: p.fig.object.visible, height: +p.fig.S.toFixed(3) };
  });
  check(parts.visible && parts.meshes + parts.shadowCasters <= 3, 'a townsperson is at most 3 draw calls (body, its sun shadow, contact shadow)', JSON.stringify(parts));

  // ---------------------------------------------------------------- walking up and talking
  await ev(([n]) => { const g = window.__game; const dx = n.x - 0.4, dz = n.z + 3.6; g.teleport(0.4, 0.05, n.z + 3.6, Math.atan2(-(n.x - 0.4), -(n.z - dz)), -0.08); __t.run(0.3); }, [NPC]);
  let prompt = null;
  for (let i = 0; i < 16 && !/Talk to Ada/.test(prompt || ''); i++) {
    prompt = await ev(([n]) => {
      const g = window.__game, G = g.game, p = G.player.position;
      // keep facing her chest while walking
      const dx = n.x - p.x, dz = n.z - p.z; G.player.motor.yaw = Math.atan2(-dx, -dz); G.player.motor.pitch = -0.12;
      g.key('KeyW', true); __t.run(0.15); g.key('KeyW', false); __t.run(0.1);
      return __t.prompt;
    }, [NPC]);
  }
  const dist = await ev(([n]) => { const p = window.__game.game.player.position; return +Math.hypot(n.x - p.x, n.z - p.z).toFixed(2); }, [NPC]);
  check(/E\s+Talk to Ada/.test(prompt || ''), 'walking up to her: "E  Talk to Ada"', `${prompt} at ${dist} m`);
  await key('KeyE');
  await ev(() => __t.run(0.6));             // the view turns to her face
  let box = await ev(() => __t.box());
  const st1 = await ev(() => ({ types: __t.types(), pinned: !!window.__game.game.player.pin, talking: window.__game.dialogue.talking, paused: window.__game.game.paused }));
  check(st1.talking && st1.types.includes('start') && st1.types.includes('line'), 'E opens the talk', JSON.stringify(st1.types));
  check(box.open && box.vis === 'visible' && box.name === 'Ada' && /Someone walking/.test(box.line), 'the talk box shows her name and line', JSON.stringify(box));
  check(st1.pinned && !st1.paused, 'you stand still while talking (the game is not paused)');
  const still = await ev(() => { const g = window.__game, a = g.player().pos; g.key('KeyW', true); __t.run(0.5); g.key('KeyW', false); const b = g.player().pos; return Math.hypot(a[0] - b[0], a[2] - b[2]); });
  check(still < 0.01, 'W does not walk while talking', still.toFixed(3) + ' m');
  const face = await ev(() => { const G = window.__game.game, p = G.talk.people.get('greatHall.npc.tester'), f = p.fig.facePos(), c = G.camera.position, d = G.camera.getWorldDirection(f.clone()); const to = f.clone().sub(c).normalize(); return +(Math.acos(Math.min(1, d.dot(to))) * 57.3).toFixed(1); });
  check(face < 6, 'your view turned to her face', face + ' degrees off');
  await ev(() => __t.run(0.4));
  await gameShot('01-talking-close');
  const newProgs = (ids) => ev((ids) => window.__game.game.renderer.info.programs.filter((p) => !ids.includes(p.id)).map((p) => p.name || p.cacheKey.split(',').slice(0, 3).join(',')), ids);
  const progA = await newProgs(names0);       // she is in view, close, talking
  await pageShot('02-talking-box');
  await key('KeyE');
  box = await ev(() => __t.box());
  check(/inlet valve/.test(box.line) && box.choices.length === 2, 'E goes on; the choices whose need holds are offered', JSON.stringify(box.choices));
  await key('Digit1');
  await ev(() => __t.run(0.2));
  const after = await ev(() => {
    const G = window.__game.game, st = G.play.state, Q = G.systems.quests;
    Q.add({ quests: [{ id: 'greatHall.testTalk', zone: 'greatHall', title: 'Test talk', steps: [{ id: 'agree', text: 'Agree to look', when: 'test.task' }, { id: 'later', text: 'x', when: 'test.never' }] }] });
    Q.update();
    return { task: st.flag('test.task'), seen: st.flag('seen:greatHall.tester.hello'), step: Q.view('greatHall.testTalk').steps[0].done, line: __t.box().line, speaker: __t.talk.filter((e) => e.type === 'line').at(-1).speaker };
  });
  check(after.task === true && after.seen === true, 'choice 1 set its flag; every line shown is seen:', JSON.stringify(after));
  check(after.step === true, 'a quest condition sees the flag');
  check(after.speaker === 'player' && /see what I can do/.test(after.line), 'your own line is shown as yours');
  await key('Space');
  const end = await ev(() => ({ talking: window.__game.dialogue.talking, pin: !!window.__game.game.player.pin, box: __t.box().open, last: __t.talk.at(-1) }));
  check(!end.talking && !end.pin && !end.box && end.last.type === 'end', 'Space at the last line ends the talk; you can walk again', JSON.stringify(end.last));
  // a second talk opens with her reminder; Escape leaves it without the pause menu
  await ev(() => __t.run(0.3));
  await key('KeyE');
  box = await ev(() => __t.box());
  check(/The valve, dear/.test(box.line), 'the next talk opens differently (the first matching talk)', box.line);
  await page.keyboard.press('Escape'); await ev(() => __t.run(0.2));
  const esc = await ev(() => ({ talking: window.__game.dialogue.talking, paused: window.__game.game.paused, screen: window.__game.game.ui.screen, why: __t.talk.at(-1).why }));
  check(!esc.talking && !esc.paused && !esc.screen && esc.why === 'left', 'Escape leaves the talk (no pause menu)', JSON.stringify(esc));

  // ---------------------------------------------------------------- the echo
  await ev(([e]) => { const g = window.__game; g.teleport(e.x + 2.2, 0.05, e.z + 2.6, Math.atan2(-(-2.2), -(-2.6)), -0.05); __t.run(0.3); }, [ECHO]);
  let started = await ev(() => __t.types().includes('echoStart'));
  check(!started, 'outside its radius nothing plays');
  await ev(() => { const g = window.__game; g.key('KeyW', true); __t.run(0.9); g.key('KeyW', false); __t.run(0.2); });
  started = await ev(() => ({ on: __t.types().includes('echoStart'), playing: window.__game.dialogue.playing }));
  check(started.on && started.playing && started.playing.id === 'greatHall.echo.test', 'walking into its place starts the echo', JSON.stringify(started.playing));
  // the picture: from a fixed place, while the second line is said and the attendant walks
  await ev(() => __t.run(3.6));
  const lookFrom = [ECHO.x + 2.4, floors[1] + 1.62, ECHO.z + 1.6], lookAt = [ECHO.x - 0.2, floors[1] + 1.1, ECHO.z - 1.6];
  const echoView = await ev(([a, b]) => {
    const g = window.__game, G = g.game; g.look(a, b, 60); g.step(2);
    const figs = G.talk.echoNow ? G.talk.echoNow.figs.map((f) => { let n = 0; f.fig.object.traverse((o) => { if ((o.isMesh || o.isPoints) && o.visible) n++; }); return { n, shadow: f.fig.mesh.castShadow }; }) : [];
    return { figs, fade: G.talk.echoNow ? +G.talk.echoNow.fade.toFixed(2) : null, lines: __t.talk.filter((e) => e.type === 'echoLine').length, sub: document.querySelector('.hs-echo-line').textContent, info: g.info(), lights: G.lamps.lights.length };
  }, [lookFrom, lookAt]);
  await gameShot('03-echo-playing');
  const progB = await newProgs(names0);       // ...and the echo is playing in view
  await pageShot('04-echo-subtitles');
  check(echoView.figs.length === 2 && echoView.figs.every((f) => f.n <= 2 && !f.shadow), 'each echo figure is at most 2 draw calls, no shadow', JSON.stringify(echoView.figs));
  check(echoView.fade > 0.9, 'the echo has faded in', String(echoView.fade));
  check(echoView.lines === 2 && /until the band plays/.test(echoView.sub), 'its lines play at their times, as soft subtitles', echoView.sub);
  // both in view at once: from the door, looking up the hall (its heaviest view)
  const both = await ev(([n, e]) => { const g = window.__game; g.look([0, 1.75, 19.6], [0.2, 1.0, 14.6], 60); g.step(2); return g.info(); }, [NPC, ECHO]);
  await gameShot('05-both-in-view');
  check(both.calls <= 300 && both.tris <= 600000, `medium budget with both in view (q=${q})`, `${both.calls} calls, ${both.tris} triangles`);
  // back to the body, standing in the echo's place until it is over
  const done = await ev(() => { const g = window.__game; g.play(); for (let i = 0; i < 80 && !__t.types().includes('echoEnd'); i++) __t.run(0.25); return { end: __t.talk.find((e) => e.type === 'echoEnd'), flag: g.game.play.state.flag('greatHall.echo.test'), heard: g.game.play.state.flag('test.heard') }; });
  check(done.end && done.end.done && done.flag === true && done.heard === true, 'played to its end: its flag and its own flags are set', JSON.stringify(done));
  const again = await ev(() => { __t.run(6); return __t.talk.filter((e) => e.type === 'echoStart').length; });
  check(again === 1, 'it plays once only', again + ' starts');
  // counted while each is in view (her talk, the echo playing), and again after the view up the hall
  check(progA.length === 0 && progB.length === 0, 'no shaders were built when they appeared', `${programs0} programs before; new with her: ${JSON.stringify(progA)}, with the echo: ${JSON.stringify(progB)}`);
  const later = await newProgs(names0);
  check(later.length === 0, '...nor with both in view up the hall', JSON.stringify(later));
  check(echoView.lights === await ev(() => window.__game.game.lamps.lights.length), 'no lights were added');

  // ---------------------------------------------------------------- save, reload
  const saved = await ev(() => window.__game.game.play.save());
  check(saved === true, 'the game saves');
  await page.reload();
  await boot();
  const back = await ev((cast) => {
    const g = window.__game, G = g.game, st = G.play.state;
    g.play(); g.addCast(cast); __t.run(0.5);
    const d = g.dialogue;
    return { task: st.flag('test.task'), echo: st.flag('greatHall.echo.test'), seen: st.flag('seen:greatHall.tester.ask'), opening: d.opening('greatHall.npc.tester') };
  }, CAST(floors[0], floors[1]));
  check(back.task && back.echo && back.seen, 'after a reload the flags hold', JSON.stringify(back));
  check(back.opening === 'greatHall.tester.again', 'she remembers you', back.opening);
  const quiet = await ev(([e]) => { const g = window.__game; g.teleport(e.x, 0.05, e.z, 0, 0); __t.run(4); return __t.types().includes('echoStart'); }, [ECHO]);
  check(!quiet, 'the echo does not play again after a reload');
  const journal = await ev(() => { const G = window.__game.game; G.systems.open('journal'); window.__game.step(2); const r = [...document.querySelectorAll('.hs-journal [data-echo]')].map((e) => e.textContent); G.systems.close(); return r; });
  check(journal.length === 1 && /A test of light/.test(journal[0]), 'the journal lists the echo seen', JSON.stringify(journal));
} catch (e) {
  check(false, 'the run', String(e && e.stack || e));
}

console.log(`\n${failed ? failed + ' FAILED' : 'all passed'}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
for (const l of logs.slice(0, 30)) console.log(l.slice(0, 600));
if (logs.length) check(false, 'console clean', logs.length + ' errors or warnings');
await ev(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } }).catch(() => {});
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
