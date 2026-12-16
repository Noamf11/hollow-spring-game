// Browser test of the Kursaal's front of house, walked with the real keys and mouse (__game.key /
// __game.mouse) and the real game loop (__game.step).
//   node tests/e2e/kursaal.front.js [--port 8200] [--q low] [--shots dir]
// The course: from the street below the portico, up the steps, through the ajar middle door pair,
// across the vestibule and through its middle arch into the foyer, round the fallen chandelier, up
// the central flight to the landing, up the west return flight to the bridge, along the west
// gallery to its north end, and all the way back down to the vestibule. Every frame the feet must
// stay on or above the floor under them; the body must never be put back at the start.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8200)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 640, H = 360;

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });

// ------------------------------------------------------------------ helpers living in the page
await page.evaluate(async () => {
  const g = window.__game, G = g.game, P = G.player;
  const { TUNING } = await import('/src/tuning.js');
  const kf = (window.__kf = { worst: { margin: Infinity }, frames: 0, respawns: 0, surfaces: {} });
  G.events.on('respawn', () => kf.respawns++);
  // every frame: how far are the feet above the floor straight below them? (looked for from just
  // under the top of the head; a round-bottomed capsule on a slope may rest a little below the
  // floor height under its centre: that slack, and 2 mm for rounding, is allowed)
  const upd = P.update.bind(P);
  P.update = (dt) => {
    upd(dt); kf.frames++;
    if (!P.controlling) return;
    const f = g.floorAt(P.position.x, P.position.y + P.motor.height - 0.05, P.position.z);
    if (!f) return;
    const margin = P.position.y - f.y + TUNING.player.radius * (1 / Math.max(0.3, f.ny) - 1) + 0.002;
    if (margin < kf.worst.margin) kf.worst = { margin, pos: P.position.toArray().map((v) => +v.toFixed(2)), floor: f.y, state: P.state };
  };
  const fs0 = G.audio.footstep.bind(G.audio);
  G.audio.footstep = (surface, speed) => { kf.surfaces[surface] = (kf.surfaces[surface] || 0) + 1; return fs0(surface, speed); };
  const sens = () => TUNING.player.mouseSensitivity * (G.settings.sensitivity ?? 1);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // walk to each [x, z, y?] of a route with W held, steering with the mouse; stop when stuck
  // (no progress for two seconds) and report where; check the feet's height where y is given
  kf.walk = (route) => {
    const out = [];
    for (const [x, z, y] of route) {
      g.key('KeyW', true);
      let best = Infinity, still = 0, ok = false;
      const t1 = G.time;
      while (G.time - t1 < 30) {
        const dx = x - P.position.x, dz = z - P.position.z, d = Math.hypot(dx, dz);
        if (d < 0.25) { ok = true; break; }
        g.mouse(-wrap(Math.atan2(-dx, -dz) - P.yaw) / sens(), 0);
        const n = d < 0.6 ? 1 : 4;
        for (let i = 0; i < n; i++) G.update(1 / 60);
        if (d < best - 0.01) { best = d; still = 0; } else if ((still += n) > 120) break;
      }
      g.key('KeyW', false);
      for (let i = 0; i < 12; i++) G.update(1 / 60);
      const p = P.position.toArray().map((v) => +v.toFixed(2));
      out.push({ to: [x, z, y], ok: ok && (y === undefined || Math.abs(p[1] - y) < 0.12), at: p });
      if (!out[out.length - 1].ok) break;
    }
    return out;
  };
});

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); };
const ev = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  const u = await ev(() => { window.__game.step(1); return window.__game.shot(); });
  fs.writeFileSync(path.join(shotDir, `kursaal-front-${name}.png`), Buffer.from(u.split(',')[1], 'base64'));
};
const leg = async (name, route) => {
  const r = await ev((rt) => window.__kf.walk(rt), route);
  const last = r[r.length - 1];
  check(name, r.length === route.length && r.every((x) => x.ok), `${r.filter((x) => x.ok).length}/${route.length} points; ${last.ok ? 'ended' : 'stopped'} at ${last.at}${last.ok ? '' : ' on the way to ' + last.to}`);
  await shot(name.replace(/\W+/g, '-'));
};

try {
  const K = await ev(async () => {
    const { K } = await import('/src/world/zones/kursaal.layout.js');
    window.__game.play();
    return { streetY: K.street.y, GY: K.foyer.balconyY, LAND: K.foyer.stairLanding, marks: window.__game.marks('kursaal') };
  });
  check('front bookmarks exist', ['portico', 'vestibule', 'foyer', 'stair', 'doors'].every((m) => K.marks.includes(m)), K.marks.join(', '));
  // in the street, facing the portico (north). The square outside is not built yet, so there is
  // no walking here from the great hall: the Kursaal is made the current zone (what a bookmark
  // does), which hands its floors and walls to the player's collision.
  await ev((y) => { window.__game.game.world.setCurrent('kursaal'); window.__game.teleport(-0.35, y + 0.05, -56, 0, 0); window.__game.step(20); }, K.streetY);
  const { GY, LAND } = K;

  await leg('portico steps up from the street', [[-0.35, -59.6, K.streetY], [-0.35, -63.0, 0]]);
  await leg('through the ajar middle doors', [[-0.35, -67.6, 0]]);
  await leg('vestibule arch into the foyer', [[0, -71.0], [0, -72.6, 0]]);
  await leg('round the fallen chandelier', [[-1.4, -73.2], [-1.4, -75.6], [0, -77.6, 0]]);
  await leg('central flight up to the landing', [[0, -84.6, LAND]]);
  await leg('west return flight up to the bridge', [[-4.15, -84.6, LAND], [-4.15, -77.2, GY]]);
  await leg('west gallery to its north end', [[-10.3, -77.2, GY], [-10.3, -84.6, GY]]);
  await leg('back down to the landing', [[-10.3, -77.2, GY], [-4.15, -77.2, GY], [-4.15, -84.6, LAND]]);
  await leg('back down to the foyer floor', [[0, -84.6, LAND], [0, -78.0, 0]]);
  await leg('back out to the vestibule', [[-1.4, -75.6], [-1.4, -73.2], [0, -72.6, 0], [0, -69.0, 0]]);

  const w = await ev(() => ({ worst: window.__kf.worst, frames: window.__kf.frames, respawns: window.__kf.respawns, surfaces: window.__kf.surfaces }));
  check('feet never below the floor (every frame)', w.worst.margin >= 0, `worst margin ${(+w.worst.margin).toFixed(4)} m at ${w.worst.pos} (${w.worst.state}) over ${w.frames} frames`);
  check('never put back at the start', w.respawns === 0, `${w.respawns} respawns`);
  check('footsteps know the surface', Object.keys(w.surfaces).length >= 2 && !Object.keys(w.surfaces).some((k) => /decal|\||:/.test(k)), JSON.stringify(w.surfaces));
} catch (e) {
  check('script ran to the end', false, String(e && e.stack || e).slice(0, 400));
}
check('console clean', logs.length === 0, logs.slice(0, 5).join(' | ') || 'no errors or warnings');

// ------------------------------------------------------------------ report
const wName = Math.max(...results.map((r) => r.name.length));
console.log(`\nKursaal front of house walk (${q} quality, port ${port}, ${((Date.now() - t0) / 1000).toFixed(0)} s)\n`);
console.log(`${'check'.padEnd(wName)}  result  detail`);
console.log(`${'-'.repeat(wName)}  ------  ${'-'.repeat(40)}`);
for (const r of results) console.log(`${r.name.padEnd(wName)}  ${r.ok ? 'PASS  ' : 'FAIL  '}  ${r.detail}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
