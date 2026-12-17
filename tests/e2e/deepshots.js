// Pictures of the Deep: one from every bookmark of every district, and one from where "Choose a
// place" puts you in each (the spawn: the player's own eyes, level).
//   node tests/e2e/deepshots.js --port 9153 --shots shots/deep [--zones deep.opera,deep.cabaret] [--q medium] [--w 1280 --h 720]
// For each picture it prints the draw calls and triangles (checked against the budget at this
// quality), the mean brightness of the finished picture (0..1) and the share of it that is near
// black. A picture that is almost all black fails: the Deep is dark, never unreadable.
// Then LOOK at the pictures: numbers do not say whether there is something to see.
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

// ------------------------------------------------------------------ the pictures
const ZONES = ['deep.shaft', 'deep.opera', 'deep.cabaret', 'deep.marionette', 'deep.crossing', 'deep.variety', 'deep.rock', 'deep.circus', 'deep.cliffs'];
const only = arg('zones', null);
const save = (name, out) => { if (shotDir) fs.writeFileSync(path.resolve(root, shotDir, `${name}.png`), Buffer.from(out.url.split(',')[1], 'base64')); };
const judge = (what, out) => {
  const detail = `calls ${out.calls}  tris ${out.tris}  mean ${out.mean}  dark ${out.dark}%`;
  check(out.calls <= BUDGET.calls && out.tris <= BUDGET.tris, `${what} within budget`, detail);
  check(out.dark < 85, `${what} readable (not mostly black)`);
};
for (const zone of (only ? only.split(',') : ZONES)) {
  // where Choose a place puts you: the game's own spawn, the player's eyes (the shaft has none)
  if (zone !== 'deep.shaft') {
    const out = await ev((z) => { const g = window.__game, G = g.game; G.goTo(z); g.play(); g.step(3); G.post.snapAdapt = true; g.step(1); const i = g.info(), s = g.stats(); return { url: g.shot(), calls: i.calls, tris: i.tris, mean: s.mean, dark: s.dark }; }, zone);
    save(`${zone}-spawn`, out); judge(`spawn ${zone}`, out);
  }
  const marks = await ev((z) => window.__game.marks(z), zone);
  for (const m of marks) {
    await ev(async ([z, mk]) => { const g = window.__game; g.mark(z, mk); if (g.settled) await g.settled(); }, [zone, m]);
    const out = await ev(([z, mk]) => { const g = window.__game; g.mark(z, mk); g.step(3); g.game.post.snapAdapt = true; g.step(1); const i = g.info(), s = g.stats(); return { url: g.shot(), calls: i.calls, tris: i.tris, mean: s.mean, dark: s.dark }; }, [zone, m]);
    save(`${zone}-${m}`, out); judge(`bookmark ${zone} ${m}`, out);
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
