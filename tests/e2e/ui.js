// Browser test of the menus and on-screen text.
//   node tests/e2e/ui.js [--port 8133] [--shots shots/ui] [--sizes 1280x720,1024x768] [--only menus,persist,boot]
// What it does, at each window size:
//   - checks the rules that turn prompt and toast strings into parts (in Node, no browser)
//   - title, settings, controls, pause, the new game question and the HUD: takes a picture of
//     each (whole page, menus included) and checks that no two words or buttons overlap and
//     nothing sticks out of the window
//   - works the menus with the keyboard (visible focus, arrow keys, Enter, Escape) and the mouse
//   - settings preview at once (exposure, field of view reach the picture)
//   - toasts queue one at a time; prompts show key caps, a hold ring, dim hints
//   - a refused pointer lock shows the drag hint; Return to title offers Continue
// Then, outside test mode (the real start-up path): settings changed in the menu survive a
// reload, and changing quality reloads the page with the new quality.
// Fails (exit code 1) on any broken check or any console error or warning.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { parsePrompt, parseToast, isCount, readingTime } from '../../src/ui/text.js';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8133));
const shotDir = path.resolve(root, arg('shots', 'shots/ui'));
const sizes = arg('sizes', '1280x720,1024x768').split(',').map((s) => s.split('x').map(Number));
fs.mkdirSync(shotDir, { recursive: true });

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ------------------------------------------------------------------ 1. text rules (Node only)
check(same(parsePrompt('E  Open the inlet valve'), { plain: false, items: [{ hold: false, key: 'E', text: 'Open the inlet valve' }] }), 'prompt: key and action');
check(same(parsePrompt('Hold E  Open the inlet valve'), { plain: false, items: [{ hold: true, key: 'E', text: 'Open the inlet valve' }] }), 'prompt: hold key');
check(same(parsePrompt('Click  Throw      E  Put down').items.map((i) => i.key), ['Click', 'E']), 'prompt: two keys');
check(same(parsePrompt('The handwheel is missing'), { plain: true, text: 'The handwheel is missing' }), 'prompt: plain hint');
check(parsePrompt('Not a key  but two spaces').plain === true, 'prompt: long words are never taken for a key');
check(parsePrompt(null) === null && parsePrompt('') === null, 'prompt: null and empty hide it');
check(same(parseToast('Brass token  3 / 8   All of them in this hall!'), ['Brass token', '3 / 8', 'All of them in this hall!']), 'toast: parts');
check(isCount('3 / 8') && !isCount('Brass token'), 'toast: counts are recognised');
check(readingTime('a') === 2.5 && readingTime('one two three four five six seven eight nine ten eleven twelve') > 4, 'subtitle: reading time');

// ------------------------------------------------------------------ browser
const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
// Full Chromium (its new headless mode), not the stripped-down headless shell: this test runs the
// live game, and while the mouse is locked the headless shell slows to about one frame a second
// and grows by about 26 MB a frame until the machine kills it. Full Chromium runs the same play
// steadily (about 570 MB), as a player's browser does.
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const logs = [];
const watch = (page) => {
  // (the Great Hall's bake is older than its geometry on master: the live bounce light stands in, as in play.js)
  page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message|baked light not used/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
};
const waitReady = (page) => page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });

// Every visible element marked data-box (a word, a button, a control) must not overlap another
// one, and must sit inside the window.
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
  const bad = [];
  const rs = els.map((e) => e.getBoundingClientRect());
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

async function noOverlap(page, what) {
  const r = await page.evaluate(OVERLAPS);
  check(r.n > 0 && r.bad.length === 0, `${what}: ${r.n} elements, none overlap or leave the window`, r.bad.slice(0, 4).join('; '));
}

// Is the keyboard focus somewhere you can see it? (a lit diamond, a ring, a glow)
const FOCUS = () => {
  const el = document.activeElement; if (!el || el === document.body) return { ok: false, what: 'nothing focused' };
  const vis = el.matches(':focus-visible');
  // the pale gold of the focus ring (rgb 255, 222, 156) or the filled diamond (brass-hi) must show
  let mark = false;
  if (el.classList.contains('hs-btn')) { const b = getComputedStyle(el, '::before'); mark = b.opacity === '1' && /243, 207, 134/.test(b.backgroundColor); }
  else if (el.type === 'radio' || el.type === 'checkbox') mark = /255, 222, 156/.test(getComputedStyle(el.nextElementSibling).boxShadow);
  else if (el.type === 'range') mark = true;     // the thumb's ring is a ::-webkit-slider-thumb style, which scripts cannot read; see the pictures
  return { ok: vis && mark, what: `${el.tagName}.${el.className || el.type} "${(el.textContent || el.value || '').trim().slice(0, 20)}" focus-visible=${vis} mark=${mark}` };
};

async function testMode([W, H]) {
  const tag = `${W}x${H}`;
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  watch(page);
  const ev = (fn, a) => page.evaluate(fn, a);
  const snap = async (name) => { await ev(() => window.__game.step(1)); await page.screenshot({ path: path.join(shotDir, `${name}-${tag}.png`) }); };
  console.log(`\n--- ${tag}, test mode`);
  await page.goto(`http://127.0.0.1:${port}/?test=1&q=low&gi=0&w=${W}&h=${H}`);
  await waitReady(page);
  check(await ev(() => window.__game.ready), `${tag}: game started`);

  // title
  await ev(() => { window.__game.game.ui.showTitle(); window.__game.step(1); });
  check(await ev(() => window.__game.game.ui.screen) === 'title', `${tag}: title shows`);
  check(await page.textContent('.hs-begin') === 'Begin', `${tag}: a fresh game says Begin`);
  // the story leads the player: no "Choose a place" on the title (only with ?places=1, for tests)
  const menu = await ev(() => [...document.querySelectorAll('.hs-title .hs-btn')].map((b) => b.textContent).join());
  check(menu.split(',').filter((t) => t !== 'Begin in VR').join() === 'Begin,Settings,Controls', `${tag}: the title offers Begin, Settings and Controls`, menu);
  // in test mode the title camera stands still unless the test moves it on
  const cam0 = await ev(() => window.__game.game.camera.position.toArray());
  await ev(() => window.__game.step(30));
  const cam1 = await ev(() => window.__game.game.camera.position.toArray());
  check(same(cam0, cam1), `${tag}: test mode: the title camera waits for ui.tick()`);
  await ev(() => { for (let i = 0; i < 60; i++) window.__game.game.ui.tick(1 / 30); });
  const cam2 = await ev(() => window.__game.game.camera.position.toArray());
  const moved = Math.hypot(cam2[0] - cam1[0], cam2[1] - cam1[1], cam2[2] - cam1[2]);
  check(moved > 0.05 && moved < 0.6, `${tag}: ui.tick(2 s) drifts the camera slowly`, `${moved.toFixed(3)} m`);
  await ev(() => window.__game.game.ui.showTitle());
  await snap('title');
  await noOverlap(page, `${tag} title`);
  let f = await ev(FOCUS);
  check(f.ok, `${tag}: title: Begin has visible keyboard focus`, f.what);
  await page.keyboard.press('ArrowDown');
  f = await ev(FOCUS);
  check(f.ok && /Settings/.test(f.what), `${tag}: arrow down moves to Settings`, f.what);
  await page.keyboard.press('Enter');
  check(await ev(() => window.__game.game.ui.screen) === 'settings', `${tag}: Enter opens Settings`);

  // settings
  f = await ev(FOCUS);
  check(f.ok && /radio/.test(f.what), `${tag}: settings starts on its first control, visibly focused`, f.what);
  await snap('settings');
  await noOverlap(page, `${tag} settings`);
  const ex0 = await ev(() => window.__game.game.settings.exposure);
  await page.focus('#hs-set-exposure');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  f = await ev(FOCUS);
  check(f.ok, `${tag}: slider focus is visible`, f.what);
  const ex1 = await ev(() => { window.__game.step(1); const g = window.__game.game; return { s: g.settings.exposure, fx: g.post.fx.exposure }; });
  check(Math.abs(ex1.s - ex0 * Math.pow(2, 0.3)) < 0.01 && Math.abs(ex1.fx - ex1.s) < 1e-6, `${tag}: exposure previews at once`, `${ex0} -> ${ex1.s.toFixed(3)} (picture ${ex1.fx.toFixed(3)})`);
  await page.focus('#hs-set-fov');
  await page.keyboard.press('End');
  check(await ev(() => window.__game.game.camera.fov) === 100, `${tag}: field of view previews at once`);
  await page.click('label[for="hs-set-quality-ultra"]');
  check(await page.isVisible('.hs-settings .hs-strong'), `${tag}: a new quality offers Apply and reload`);
  await noOverlap(page, `${tag} settings with Apply`);
  await page.keyboard.press('Escape');
  check(await ev(() => window.__game.game.ui.screen) === 'title' && await ev(() => window.__game.game.settings.quality) === 'low', `${tag}: Escape goes back and drops the unapplied quality`);
  await ev(() => window.__game.game.applySettings({ exposure: 1, fov: 74 }));

  // controls
  await page.click('.hs-title .hs-btn:has-text("Controls")');
  check(await ev(() => window.__game.game.ui.screen) === 'controls', `${tag}: Controls opens`);
  check(await page.locator('.hs-crow').count() >= 9, `${tag}: controls card lists the keys`);
  await snap('controls');
  await noOverlap(page, `${tag} controls`);
  await page.keyboard.press('Escape');

  // begin
  await page.click('.hs-begin');
  const st = await ev(() => { const g = window.__game.game; return { started: g.started, player: g.player.enabled, screen: g.ui.screen, focusInUi: document.getElementById('ui').contains(document.activeElement) }; });
  check(st.started && st.player && st.screen === null && !st.focusInUi, `${tag}: Begin starts the game, closes the title and lets go of the keyboard`, JSON.stringify(st));
  const at = await ev(() => ({ zone: window.__game.game.world.current.name, hud: window.__game.game.ui.hud.objectiveText }));
  check(at.zone === 'town' && /van/i.test(at.hud || ''), `${tag}: a new game starts at the van, the objective says so`, JSON.stringify(at));
  await ev(() => window.__game.step(90));       // a moment of play
  // The tokens are counted in the great hall (8 tokens), so go there.
  await ev(() => { window.__game.go('greatHall'); window.__game.step(2); });

  // pause
  await ev(() => { window.__game.game.pause(true); window.__game.step(1); });
  check(await ev(() => window.__game.game.ui.screen) === 'pause', `${tag}: game.pause(true) opens the pause menu`);
  const tokens = (await page.textContent('.hs-tokens b')).trim();
  const expect = await ev(() => { const p = window.__game.game.play; return p ? `${p.state.tokenCount('greatHall.')} / ${p.totals.get('greatHall')}` : null; });
  check(tokens === expect, `${tag}: pause shows the token count`, `${tokens} (play says ${expect})`);
  await snap('pause');
  await noOverlap(page, `${tag} pause`);
  await page.click('.hs-pause .hs-btn:has-text("New game")');
  check(await ev(() => window.__game.game.ui.screen) === 'newGame', `${tag}: New game asks first`);
  await snap('newgame');
  await noOverlap(page, `${tag} new game question`);
  await page.click('.hs-confirm .hs-btn:has-text("Keep playing")');
  await page.click('.hs-pause .hs-btn:has-text("Settings")');
  await noOverlap(page, `${tag} settings over pause`);
  await snap('pause-settings');
  await page.keyboard.press('Escape');
  check(await ev(() => window.__game.game.ui.screen) === 'pause', `${tag}: Escape returns to the pause menu`);
  await page.click('.hs-pause .hs-btn:has-text("Resume")');
  check(await ev(() => !window.__game.game.paused && window.__game.game.ui.screen === null), `${tag}: Resume unpauses`);
  // a refused pointer lock right after Resume shows the drag hint once
  await ev(() => document.dispatchEvent(new Event('pointerlockerror')));

  // HUD
  await ev(() => {
    const g = window.__game, ui = g.game.ui;
    ui.prompt('Hold E  Open the inlet valve', 0.5); ui.toast('Brass token  3 / 8', 3); ui.toast('The great pool is full again.', 3);
    ui.subtitle('“If you are reading this, the pumps are still running. Do not drain the great pool.”', 6);
    // the real player's breath and underwater are read from its motor; the old stand-in had plain fields
    const pl = g.game.player;
    if (pl.motor) { pl.motor.breath = 0.62; pl.motor.eyeUnder = true; } else { pl.breath = 0.62; pl.underwater = true; }
    for (let i = 0; i < 30; i++) ui.tick(1 / 30);
  });
  const hud = await ev(() => ({
    toast: document.querySelector('.hs-toast').textContent, ring: document.querySelector('.hs-ring .fill')?.style.strokeDasharray,
    hint: document.querySelector('.hs-hint').textContent, hintOn: Number(document.querySelector('.hs-hint').style.opacity) > 0.5,
    breath: Number(document.querySelector('.hs-breath').style.opacity), dot: Number(document.querySelector('.hs-dot').style.opacity) }));
  check(hud.toast === 'Brass token3 / 8', `${tag}: one toast at a time`, hud.toast);
  check(/^50(\.0+)?(px)?[ ,]+100/.test(hud.ring || ''), `${tag}: hold ring shows progress`, hud.ring);
  check(hud.hintOn && /Drag with the mouse to look/.test(hud.hint), `${tag}: refused pointer lock shows the drag hint`);
  check(hud.breath > 0.5, `${tag}: breath ring shows under water`, String(hud.breath));
  check(hud.dot > 0.5, `${tag}: center dot is lit while a prompt shows`, String(hud.dot));
  await snap('hud');
  await noOverlap(page, `${tag} HUD`);
  // the same kind of toast replaces the one on screen instead of waiting
  await ev(() => { window.__game.game.ui.toast('Brass token  4 / 8', 2.4); window.__game.game.ui.tick(0.1); });
  check(await page.textContent('.hs-toast') === 'Brass token4 / 8', `${tag}: next token count replaces the toast`);
  await ev(() => { for (let i = 0; i < 40 * 4; i++) window.__game.game.ui.tick(1 / 40); });
  check(await page.textContent('.hs-toast') === 'The great pool is full again.', `${tag}: queued toast comes next`);
  await ev(() => { const ui = window.__game.game.ui; ui.prompt('Click  Throw      E  Put down'); window.__game.game.player.underwater = false; for (let i = 0; i < 30; i++) ui.tick(1 / 30); });
  check(await page.locator('.hs-prompt .hs-cap').count() === 2, `${tag}: two key caps for two actions`);
  await snap('hud2');
  await noOverlap(page, `${tag} HUD, two keys`);
  await ev(() => { const ui = window.__game.game.ui; ui.prompt('The handwheel is missing'); for (let i = 0; i < 10; i++) ui.tick(1 / 30); });
  check(await page.locator('.hs-prompt.plain .hs-cap').count() === 0 && await page.isVisible('.hs-prompt.plain'), `${tag}: a hint without a key is shown plain`);
  await ev(() => { const ui = window.__game.game.ui; ui.prompt(null); window.__game.game.player.breath = 1; for (let i = 0; i < 60; i++) ui.tick(1 / 30); });
  check(await ev(() => Number(document.querySelector('.hs-prompt').style.opacity) < 0.05 && Number(document.querySelector('.hs-breath').style.opacity) < 0.05), `${tag}: prompt and breath fade away`);
  await ev(() => document.dispatchEvent(new Event('pointerlockerror')));
  await ev(() => window.__game.game.ui.tick(0.5));
  check(await ev(() => Number(document.querySelector('.hs-hint').style.opacity) < 0.05 || document.querySelector('.hs-hint').textContent === ''), `${tag}: the drag hint is not repeated`);

  // return to title: Continue
  await ev(() => { window.__game.game.pause(true); window.__game.step(1); });
  await page.click('.hs-pause .hs-btn:has-text("Return to title")');
  const back = await ev(() => { const g = window.__game.game; return { screen: g.ui.screen, started: g.started, paused: g.paused, label: document.querySelector('.hs-begin').textContent }; });
  check(back.screen === 'title' && !back.started && !back.paused && back.label === 'Continue', `${tag}: Return to title, and the title offers Continue`, JSON.stringify(back));
  await page.click('.hs-begin');
  check(await ev(() => window.__game.game.started && window.__game.game.ui.screen === null), `${tag}: Continue starts again`);
  await page.close();
}

// Outside test mode: the real start-up (title shown by main.js, settings read from storage).
async function persistence() {
  const [W, H] = [1024, 768];
  console.log(`\n--- ${W}x${H}, normal start-up`);
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  watch(page);
  const ev = (fn, a) => page.evaluate(fn, a);
  const url = `http://127.0.0.1:${port}/?q=low&gi=0&w=${W}&h=${H}`;
  await page.goto(url);
  await ev(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto(url);
  await waitReady(page);
  check(await ev(() => window.__game.game.ui.screen) === 'title', 'the title shows by itself after loading');
  await page.waitForTimeout(800);
  const c0 = await ev(() => window.__game.game.camera.position.toArray());
  await page.waitForTimeout(1500);
  const c1 = await ev(() => window.__game.game.camera.position.toArray());
  check(!same(c0, c1), 'outside test mode the title camera drifts by itself');
  await page.click('.hs-title .hs-btn:has-text("Settings")');
  await page.focus('#hs-set-exposure'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  await page.focus('#hs-set-fov'); await page.keyboard.press('Home');
  await page.click('.hs-switch input');
  await page.click('label[for="hs-set-spooky-hard"]');
  await page.focus('#hs-set-music'); await page.keyboard.press('Home');
  const want = await ev(() => { const s = window.__game.game.settings; return { exposure: s.exposure, fov: s.fov, invertY: s.invertY, spooky: s.spooky, music: s.music }; });
  check(Math.abs(want.exposure - Math.pow(2, -0.2)) < 0.01 && want.fov === 60 && want.invertY === true && want.spooky === 'hard' && want.music === 0, 'settings changed through the menu', JSON.stringify(want));
  await page.reload();
  await waitReady(page);
  const got = await ev(() => { const s = window.__game.game.settings; return { exposure: s.exposure, fov: s.fov, invertY: s.invertY, spooky: s.spooky, music: s.music }; });
  check(same(got, want), 'settings survive a reload', JSON.stringify(got));
  await page.click('.hs-title .hs-btn:has-text("Settings")');
  const shown = await ev(() => ({ fov: document.getElementById('hs-set-fov').value, invert: document.getElementById('hs-set-invertY').checked, hard: document.getElementById('hs-set-spooky-hard').checked }));
  check(shown.fov === '60' && shown.invert && shown.hard, 'the settings panel shows the remembered values', JSON.stringify(shown));
  await page.click('label[for="hs-set-quality-medium"]');
  await page.screenshot({ path: path.join(shotDir, `settings-apply-${W}x${H}.png`) });
  await Promise.all([page.waitForNavigation({ timeout: 60000 }), page.click('.hs-settings .hs-btn:has-text("Apply and reload")')]);
  await waitReady(page);
  const q = await ev(() => ({ setting: window.__game.game.settings.quality, running: window.__game.game.Q.name, url: location.search }));
  check(q.setting === 'medium' && q.running === 'medium', 'Apply and reload restarts with the new quality', JSON.stringify(q));
  await ev(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.close();
}

// The loading screen as it looks part way, and when something has gone wrong.
async function bootScreen() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  // the game's code is replaced by an empty module, so the loading screen stays up to be looked at
  await page.route('**/src/main.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'export {};' }));
  await page.goto(`http://127.0.0.1:${port}/?test=1`);
  await page.evaluate(() => { document.getElementById('boot-fill').style.width = '62%'; document.getElementById('boot-text').textContent = 'Letting the light in'; });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(shotDir, 'loading-1280x720.png') });
  await page.evaluate(() => { const b = document.getElementById('boot'); b.classList.add('error'); document.getElementById('boot-text').textContent = 'Something went wrong while starting:\nWebGL could not be started on this computer (the graphics driver refused).'; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shotDir, 'loading-error-1280x720.png') });
  const err = await page.evaluate(() => { const t = document.getElementById('boot-text'), cs = getComputedStyle(t); return { size: parseFloat(cs.fontSize), caps: cs.fontVariantCaps, retry: getComputedStyle(document.querySelector('.boot-retry')).display }; });
  check(err.size >= 14 && err.caps === 'normal' && err.retry !== 'none', 'loading error is readable and offers Try again', JSON.stringify(err));
  await page.close();
}

const only = arg('only', 'menus,persist,boot').split(',');     // run a part: --only menus
try {
  if (only.includes('menus')) for (const s of sizes) await testMode(s);
  if (only.includes('persist')) await persistence();
  if (only.includes('boot')) await bootScreen();
} catch (e) {
  check(false, 'test run crashed', e.stack || String(e));
}
for (const l of logs) console.log(l.slice(0, 1500));
check(logs.length === 0, 'no console errors or warnings', `${logs.length} lines`);
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await browser.close();
server.kill();
process.exit(failed ? 1 : 0);
