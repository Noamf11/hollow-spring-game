// Browser test: the Great Hall's pool ladders (poolLadder in src/world/kit/props.js) can be
// climbed. Swim to one and push into it: on the ladder, up, over the coping onto the deck. Then
// crouch at its head: back on the ladder, and down into the water by looking down. And the
// ladder in the shaft under the town square's hatch.
//   node tests/e2e/ladder.js [--port 8216]
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d; };
const port = Number(arg('port', 8216));

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };

await page.goto(`http://127.0.0.1:${port}/index.html?test=1&q=low&gi=0&w=960&h=540`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });
check(await page.evaluate(() => !window.__game.failed), 'game loads');

const up = await page.evaluate(() => {
  const A = window.__game, G = A.game, m = G.player.motor;
  A.go('greatHall'); A.play(); A.step(30);
  const L = G.world.ladders.find((l) => l.x < 0);
  if (!L) return { ladders: G.world.ladders.length };
  // in the water, 1.2 m out from the ladder, facing it
  m.teleport(L.x + L.nx * 1.2, L.y1 - 0.6, L.z + L.nz * 1.2, Math.atan2(L.nx, L.nz));
  A.step(60);
  const start = m.state, seen = [];
  A.key('KeyW', true);
  for (let i = 0; i < 300 && !(seen.includes('climb') && m.state === 'walk'); i++) { A.step(1); if (seen[seen.length - 1] !== m.state) seen.push(m.state); }
  A.key('KeyW', false);
  return { ladders: G.world.zones.get('greatHall').ladders.length, start, seen: seen.join(' > '), y: m.position.y, deck: L.y1 };
});
check(up.ladders === 4, 'the Great Hall has its four pool ladders', String(up.ladders));
check(up.start === 'swim' && /ladder > climb > walk$/.test(up.seen) && Math.abs(up.y - up.deck) < 0.1, 'swim to a ladder, climb it, out onto the deck', JSON.stringify(up));

const down = await page.evaluate(() => {
  const A = window.__game, G = A.game, m = G.player.motor;
  const L = G.world.ladders.find((l) => l.x < 0);
  // on the deck at its head, facing out over the pool
  m.teleport(L.x - L.nx * 0.55, L.y1 + 0.02, L.z - L.nz * 0.55, Math.atan2(-L.nx, -L.nz));
  A.step(30);
  A.key('KeyC', true); A.step(2); A.key('KeyC', false);
  const took = m.state;
  m.pitch = -0.9;
  A.key('KeyW', true);
  let n = 0;
  while (m.state === 'ladder' && n < 300) { A.step(1); n++; }
  A.key('KeyW', false);
  A.step(60);
  return { took, after: m.state, frames: n, y: +m.position.y.toFixed(2), wet: m.depth > 0.5 };
});
check(down.took === 'ladder' && down.after !== 'ladder' && down.wet && down.frames < 120, 'crouch at a ladder\'s head, then down into the water looking down', JSON.stringify(down));
// the shaft under the hatch in the town square's kiosk: 3 m down, too deep to pull yourself out of
const hatch = await page.evaluate(() => {
  const A = window.__game, G = A.game, m = G.player.motor;
  A.go('town'); A.step(30);
  const L = G.world.ladders.find((l) => l.id === 'town.hatchLadder');
  if (!L) return { found: false, ids: G.world.ladders.map((l) => l.id) };
  m.teleport(L.x + L.nx * 0.6, L.y0 + 0.02, L.z + L.nz * 0.6, Math.atan2(L.nx, L.nz));
  A.step(30);
  const seen = [];
  A.key('KeyW', true);
  for (let i = 0; i < 400 && !(seen.includes('climb') && m.state === 'walk'); i++) { A.step(1); if (seen[seen.length - 1] !== m.state) seen.push(m.state); }
  A.key('KeyW', false);
  return { found: true, seen: seen.join(' > '), rise: +(m.position.y - L.y0).toFixed(2), deep: +(L.y1 - L.y0).toFixed(2) };
});
check(hatch.found && /ladder > climb > walk$/.test(hatch.seen) && Math.abs(hatch.rise - hatch.deep) < 0.1, 'out of the shaft under the square\'s hatch by its ladder', JSON.stringify(hatch));
check(logs.length === 0, 'console clean', logs.slice(0, 10).join(' | '));
await browser.close(); server.kill();
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
