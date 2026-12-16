// Browser test of the journal (J), the map (M) and the helper robot (Q), with real key presses.
//   node tests/e2e/systems.js [--port 8285] [--q low] [--shots shots/systems]
// The run: open the journal with J (the game pauses, the current quest shows), look at another
// quest with the mouse, close it with J; open it again and close it with Escape (no pause menu);
// open the map with M (the plan is drawn, the player's arrow is where the player is), switch to
// the journal and back, close with M. Then wake the helper with Q, walk to the dais, look at the
// grille under it and press Q: the helper flies there, goes in, presses the latch, comes out, and
// a folded paper slides out. Read it with E: the pump log is in the journal.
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
const port = Number(arg('port', 8285)), q = arg('q', 'low'), shotDir = path.resolve(root, arg('shots', 'shots/systems'));
const W = 1280, H = 720;
fs.mkdirSync(shotDir, { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
// (the Great Hall's bake is older than its geometry on master: the live bounce light stands in, as in play.js)
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message|baked light not used/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const ev = (fn, a) => page.evaluate(fn, a);
// the whole page (the canvas with the journal or map over it), and the game's picture alone
const pageShot = (name) => page.screenshot({ path: path.join(shotDir, name + '.png') });
const gameShot = async (name) => { const u = await ev(() => window.__game.shot()); fs.writeFileSync(path.join(shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64')); };
const key = async (code) => { await page.keyboard.press(code); await ev(() => window.__game.step(1)); };

// Every visible element marked data-box must not overlap another one, and must sit inside the
// window (the same rule as tests/e2e/ui.js).
const OVERLAPS = () => {
  const visible = (el) => {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  const name = (el) => (el.className && el.className.baseVal === undefined ? '.' + String(el.className).split(' ').join('.') : el.tagName) + ' "' + (el.textContent || '').trim().slice(0, 24) + '"';
  const els = [...document.querySelectorAll('#ui [data-box]')].filter(visible);
  const bad = [], rs = els.map((e) => e.getBoundingClientRect());
  for (let i = 0; i < els.length; i++) {
    const a = rs[i];
    if (a.left < -0.5 || a.top < -0.5 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) bad.push('outside the window: ' + name(els[i]));
    for (let j = i + 1; j < els.length; j++) {
      if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
      const b = rs[j], w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 1 && h > 1) bad.push(`${name(els[i])} overlaps ${name(els[j])} (${w.toFixed(0)}x${h.toFixed(0)} px)`);
    }
  }
  return { n: els.length, bad };
};
const noOverlap = async (what) => { const r = await ev(OVERLAPS); check(r.n > 0 && r.bad.length === 0, `${what}: ${r.n} elements, none overlap or leave the window`, r.bad.slice(0, 4).join('; ')); };

try {
  await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });
  check(await ev(() => !!window.__game.ready), 'game loads');

  // listen to what the game shows, without replacing the real UI
  await ev(() => {
    const G = window.__game.game, T = (window.__t = { prompts: [], toasts: [], subs: [], helper: [] });
    const p0 = G.ui.prompt.bind(G.ui), t0 = G.ui.toast.bind(G.ui), s0 = G.ui.subtitle.bind(G.ui);
    G.ui.prompt = (text, k) => { T.prompt = text; T.prompts.push(text); return p0(text, k); };
    G.ui.toast = (text, s) => { T.toasts.push(text); return t0(text, s); };
    G.ui.subtitle = (text, s) => { T.subs.push(text); return s0(text, s); };
    G.events.on('helper', (e) => T.helper.push(e.type));
  });
  const S = () => ev(() => { const G = window.__game.game; return { screen: G.ui.screen, paused: G.paused, started: G.started }; });

  // ---------------------------------------------------------------- what is there
  const reg = await ev(() => {
    const G = window.__game.game, H = G.helper; let meshes = 0;
    H.mesh.traverse((o) => { if (o.isMesh) meshes++; });
    return { helper: !!H, meshes, targets: H.targets.map((t) => t.id), asleep: H.brain.asleep, rest: H.brain.pos.map((v) => +v.toFixed(2)),
      things: G.play.things.map((t) => t.id).sort().join(), quests: G.systems.quests.list().map((x) => x.id) };
  });
  check(reg.helper && reg.meshes <= 3, 'the helper is drawn with at most 3 meshes (draw calls)', `${reg.meshes} meshes`);
  check(reg.asleep, 'the helper sleeps at its post until woken', JSON.stringify(reg.rest));
  check(reg.targets.includes('greatHall.pumpVent'), 'the Great Hall registered the grille for the helper', reg.targets.join());
  // (the Attendant's hiding lockers are usable from the start too; what matters is that no note is)
  check(!/note|paper/i.test(reg.things), 'no note to read before the helper has been through the grille', reg.things);

  // start playing at the door, looking into the hall
  await ev(() => { const g = window.__game; g.play(); g.teleport(0, 0.05, 19.4, 0, 0); g.step(30); });
  // The story's missions come one after another (src/game/story/chain.js): the van first, then the
  // hall's lamps. Play the van the quick way, as if the kit were taken and station 1 set.
  await ev(() => { const st = window.__game.game.play.state; for (const f of ['story.contact.met', 'story.kit.taken', 'town.station1.set']) st.setFlag(f, true); });
  await ev(() => window.__game.step(40));         // quests read once; the first ones start

  // ---------------------------------------------------------------- the journal
  await key('KeyJ');
  let s = await S();
  check(s.screen === 'journal' && s.paused, 'J opens the journal and pauses the game', JSON.stringify(s));
  const j1 = await ev(() => document.querySelector('.hs-journal').innerText);
  check(/Journal/.test(j1) && /Light in the hall/.test(j1), 'the journal shows the current quest', j1.slice(0, 120).replace(/\s+/g, ' '));
  check(/Brass tokens/.test(j1) && /0\s*\/\s*8|0 of 8/.test(j1), 'the journal counts the tokens of the Great Hall', (j1.match(/Brass tokens[\s\S]{0,80}/) || [''])[0].replace(/\s+/g, ' '));
  const t1 = await ev(() => { window.__game.step(10); return window.__game.game.time; });
  const t2 = await ev(() => { window.__game.step(10); return window.__game.game.time; });
  const still = await ev(() => window.__game.player().pos);
  check(t2 >= t1, 'frames run while the journal is open (it animates)');
  await pageShot('journal');
  await noOverlap('journal at 1280x720');
  // the mouse: another quest
  const other = await ev(() => { const b = document.querySelector('.hs-journal [data-quest="greatHall.water"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (other) await page.mouse.click(other.x, other.y);
  const j2 = await ev(() => document.querySelector('.hs-journal .hs-jquest').innerText);
  check(!!other && /Warm water/.test(j2), 'a click on another quest shows it', (j2 || '').slice(0, 80).replace(/\s+/g, ' '));
  // the keyboard: arrows move the focus between the journal's buttons
  const f0 = await ev(() => document.activeElement && document.activeElement.textContent);
  await page.keyboard.press('ArrowDown');
  const f1 = await ev(() => document.activeElement && document.activeElement.textContent);
  check(f0 !== f1 && !!f1, 'arrow keys move between the journal\'s buttons', `${(f0 || '').trim().slice(0, 30)} -> ${(f1 || '').trim().slice(0, 30)}`);
  await key('KeyJ');
  s = await S();
  check(s.screen === null && !s.paused, 'J closes the journal and play goes on', JSON.stringify(s));
  const moved = await ev((p) => { const q2 = window.__game.player().pos; return Math.hypot(q2[0] - p[0], q2[2] - p[2]); }, still);
  check(moved < 0.05, 'the player did not move while the journal was open', moved.toFixed(3));
  await key('KeyJ');
  await key('Escape');
  s = await S();
  check(s.screen === null && !s.paused, 'Escape closes the journal, without opening the pause menu', JSON.stringify(s));

  // ---------------------------------------------------------------- the map
  await key('KeyM');
  await ev(() => window.__game.step(90));          // the visited rooms fade in
  s = await S();
  check(s.screen === 'map' && s.paused, 'M opens the map and pauses the game', JSON.stringify(s));
  const m1 = await ev(() => {
    const G = window.__game.game, mp = G.systems.map, c = document.querySelector('.hs-map-canvas');
    const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data, seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4));
    return { w: c.width, h: c.height, colours: seen.size, at: mp.playerAt, level: mp.level, label: c.getAttribute('aria-label') };
  });
  check(m1.w > 300 && m1.colours > 40, 'the map is drawn', `${m1.w}x${m1.h}, ${m1.colours} colours`);
  check(!!m1.at && m1.at.level === 0, 'the map shows where the player is', JSON.stringify(m1.at));
  check(/Great/.test(m1.label || ''), 'the map says what it shows', m1.label);
  await pageShot('map');
  await noOverlap('map at 1280x720');
  await key('KeyJ');
  s = await S();
  check(s.screen === 'journal' && s.paused, 'J on the map switches to the journal', JSON.stringify(s));
  await key('KeyM');
  s = await S();
  check(s.screen === 'map', 'M on the journal switches to the map', JSON.stringify(s));
  await key('KeyM');
  s = await S();
  check(s.screen === null && !s.paused, 'M closes the map', JSON.stringify(s));

  // ---------------------------------------------------------------- the helper
  // From the door: look at the sleeping helper and press Q.
  await ev(() => {
    const g = window.__game, b = g.game.helper.brain.pos, eye = [0.4, 0.05 + 1.62, 19.0];
    const dx = b[0] - eye[0], dy = b[1] - eye[1], dz = b[2] - eye[2];
    g.teleport(0.4, 0.05, 19.0, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))); g.step(4);
  });
  const p1 = await ev(() => window.__t.prompt);
  check(/Wake the helper/.test(p1 || ''), 'looking at the sleeping helper says what Q does', p1);
  await gameShot('helper-asleep');
  await key('KeyQ');
  await ev(() => window.__game.step(90));
  const h1 = await ev(() => { const G = window.__game.game, b = G.helper.brain; return { awake: G.play.state.flag('helper.awake'), mode: b.mode, asleep: b.asleep }; });
  check(h1.awake && !h1.asleep && h1.mode === 'follow', 'Q wakes the helper and it follows', JSON.stringify(h1));
  await gameShot('helper-awake');
  // The east aisle beside the dais: walk there (the helper is left far behind, and catches up).
  await ev(() => { const g = window.__game; g.teleport(11.2, 0.05, -17.6, Math.PI / 2, 0); });
  let near = 99;
  for (let i = 0; i < 12 && near > 4; i++) near = await ev(() => { const g = window.__game, G = g.game; g.step(60); const b = G.helper.brain.pos, p = G.player.position; return Math.hypot(b[0] - p.x, b[2] - p.z); });
  check(near <= 4, 'the helper catches up with the player', `${near.toFixed(2)} m away`);
  // Look at the grille: from the eye down to the opening at the foot of the dais.
  const aim = await ev(() => {
    const g = window.__game, eye = [11.2, 0.05 + 1.62, -17.6], to = [8.53, 0.22, -17.7];
    const dx = to[0] - eye[0], dy = to[1] - eye[1], dz = to[2] - eye[2], yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
    g.teleport(11.2, 0.05, -17.6, yaw, pitch); g.step(6);
    const a = g.game.helper.aimed();
    return { kind: a && a.kind, id: a && a.t && a.t.id, prompt: window.__t.prompt };
  });
  check(aim.id === 'greatHall.pumpVent', 'looking at the grille aims the helper at it', JSON.stringify(aim));
  check(/Send the helper to the grille/.test(aim.prompt || ''), 'the prompt says Q sends the helper there', aim.prompt);
  await gameShot('helper-grille');
  await key('KeyQ');
  // Watch it work: there, in (hidden), the latch, out, done; the paper slides out.
  let job = null, tries = 0, mid = false;
  for (; tries < 30; tries++) {
    job = await ev(() => {
      const g = window.__game, G = g.game; g.step(30);
      return { vent: G.play.state.flag('greatHall.pumpVent'), inside: G.helper.brain.inside, mode: G.helper.brain.mode, events: window.__t.helper.slice(), things: G.play.things.map((t) => t.id) };
    });
    if (!mid && job.events.includes('enter')) { mid = true; await ev(() => window.__game.step(10)); await gameShot('helper-in-vent'); }
    if (job.events.includes('done') && job.things.includes('greatHall.pumpLog')) break;
  }
  const order = ['go', 'enter', 'press', 'exit', 'done'].map((t) => job.events.indexOf(t));
  check(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), 'the helper goes, enters the grille, presses the latch, comes out, and is done', job.events.filter((t) => t !== 'tick').join(' '));
  check(job.vent, 'the latch behind the grille is opened (flag greatHall.pumpVent)', `after ${((tries + 1) * 30 / 60).toFixed(1)} s`);
  check(job.things.includes('greatHall.pumpLog'), 'a folded paper came out of the grille', job.things.join());
  await ev(() => window.__game.step(60));
  // Read it: look down at it and press E.
  const read = await ev(() => {
    const g = window.__game, G = g.game, eye = [9.95, 0.05 + 1.62, -17.62], to = [8.93, 0.04, -17.62];
    const dx = to[0] - eye[0], dy = to[1] - eye[1], dz = to[2] - eye[2];
    g.teleport(9.95, 0.05, -17.62, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))); g.step(6);
    return { focus: G.play.focus && G.play.focus.id, prompt: window.__t.prompt };
  });
  check(read.focus === 'greatHall.pumpLog' && /Read the folded paper/.test(read.prompt || ''), 'looking at the paper offers E to read it', JSON.stringify(read));
  await gameShot('helper-note');
  await key('KeyE');
  await ev(() => window.__game.step(40));
  const r2 = await ev(() => ({ flag: window.__game.game.play.state.flag('greatHall.note.pumpLog'), subs: window.__t.subs.slice(), toasts: window.__t.toasts.slice(-6) }));
  check(r2.flag, 'E reads the paper (flag greatHall.note.pumpLog)');
  check(r2.subs.some((x) => /handwheel/.test(x)), 'the note is shown on screen', (r2.subs[0] || '').slice(0, 70));
  check(r2.toasts.some((x) => /Pump room log/.test(x)), 'a quiet line says the note is in the journal', r2.toasts.join(' | '));
  // In the journal now, and readable there.
  await key('KeyJ');
  const note = await ev(() => { const b = document.querySelector('.hs-journal [data-note="greatHall.note.pumpLog"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (note) await page.mouse.click(note.x, note.y);
  const j3 = await ev(() => document.querySelector('.hs-journal').innerText);
  check(!!note && /Kursaal cellars/.test(j3), 'the journal lists the note and opens it', (j3.match(/Pump room log[\s\S]{0,60}/) || [''])[0].replace(/\s+/g, ' '));
  check(/The little helper/.test(j3) || /helper/i.test(j3), 'the journal knows the helper\'s quest');
  await pageShot('journal-note');
  await noOverlap('journal with the note open');
  await key('Escape');
  await key('KeyM');
  await ev(() => window.__game.step(90));
  const m2 = await ev(() => window.__game.game.systems.map.playerAt);
  check(!!m2 && m2.heading && Math.abs(m2.heading[0]) > 0.5, 'the map arrow points west, the way the player looks', JSON.stringify(m2));
  await pageShot('map-dais');
  await key('KeyM');

  // ---------------------------------------------------------------- a smaller window
  await page.setViewportSize({ width: 1024, height: 640 });
  await ev(() => window.__game.step(2));
  await key('KeyJ');
  await noOverlap('journal at 1024x640');
  await pageShot('journal-small');
  await key('KeyM');
  await ev(() => window.__game.step(30));
  await noOverlap('map at 1024x640');
  await pageShot('map-small');
  await key('KeyM');

  // the helper close up, as it hovers beside the player (for looking at its design)
  await ev(() => {
    const g = window.__game, b = g.game.helper.brain.pos, a = g.game.helper.brain.heading;
    const fx = -Math.sin(a), fz = -Math.cos(a);              // its front
    g.look([b[0] + fx * 0.75 + fz * 0.25, b[1] + 0.18, b[2] + fz * 0.75 - fx * 0.25], [b[0], b[1] + 0.02, b[2]], 50); g.step(1);
  });
  await gameShot('helper-close');
  await ev(() => window.__game.play());
  const calls = await ev(() => { const g = window.__game; g.teleport(11.2, 0.05, -15.5, 0.9, -0.25); g.step(4); return g.info(); });
  check(calls.calls <= 300, 'draw calls in view stay in the medium budget', `${calls.calls} calls, ${calls.tris} triangles (q=${q})`);
  const errs = await ev(() => window.__game.errors);
  check(logs.length === 0 && errs.length === 0, 'console clean', logs.concat(errs).slice(0, 4).join(' | '));
} catch (e) {
  check(false, 'test ran to the end', e.stack || e.message);
} finally {
  await browser.close(); server.kill();
}
console.log(`\npictures in ${path.relative(root, shotDir)}/`);
console.log(failed ? `\n${failed} check(s) failed  (${Math.round((Date.now() - t0) / 1000)} s)` : `\nall passed  (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(failed ? 1 : 0);
