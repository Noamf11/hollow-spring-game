// Browser test of the baths (zones `baths` and `bathsEntrance`), played with the real keys and
// mouse (__game.key / __game.mouse) and the real game loop (__game.step).
//   node tests/e2e/baths.js [--port 8852] [--q low] [--shots dir]
// The rooftop route over the baths, from the steam wing's north end: across the roof to the
// broken dome (token town.t4), up onto the water tank's lid (town.t5), along the flashing ledge
// past the collapsed bay, up onto the boiler house's coping, over its roof and out through the
// open parapet gate above the street. (The square's scaffold and the colonnade's roof walk, and
// the street beyond the gate, are other zones: the walk starts and ends at their edges.)
// Then the way in: through the entrance hall, round the ticket booth, through the Great Hall's
// open south door (the hall becomes the current zone) and back, and up to the open street door.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8852)), q = arg('q', 'low'), shotDir = arg('shots', null);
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
  const bt = (window.__bt = { respawns: 0 });
  G.events.on('respawn', () => bt.respawns++);
  const sens = () => TUNING.player.mouseSensitivity * (G.settings.sensitivity ?? 1);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const face = (x, z) => g.mouse(-wrap(Math.atan2(-(x - P.position.x), -(z - P.position.z)) - P.yaw) / sens(), 0);
  const at = () => P.position.toArray().map((v) => +v.toFixed(2));
  // walk to each [x, z, y?] with W held, steering with the mouse; stop when stuck for two seconds
  bt.walk = (route) => {
    const out = [];
    for (const [x, z, y] of route) {
      g.key('KeyW', true);
      let best = Infinity, still = 0, ok = false;
      const t1 = G.time;
      while (G.time - t1 < 30) {
        const d = Math.hypot(x - P.position.x, z - P.position.z);
        if (d < 0.22) { ok = true; break; }
        face(x, z);
        const n = d < 0.6 ? 1 : 4;
        for (let i = 0; i < n; i++) G.update(1 / 60);
        if (d < best - 0.01) { best = d; still = 0; } else if ((still += n) > 120) break;
      }
      g.key('KeyW', false);
      for (let i = 0; i < 12; i++) G.update(1 / 60);
      const p = at();
      out.push({ to: [x, z, y], ok: ok && (y === undefined || Math.abs(p[1] - y) < 0.12), at: p });
      if (!out[out.length - 1].ok) break;
    }
    return out;
  };
  // face the point (x, z), walk into the edge and press jump: the body climbs up. Reports where
  // it ended and whether it climbed.
  bt.climb = (x, z) => {
    let climbed = false;
    g.key('KeyW', true);
    for (let i = 0; i < 30; i++) { face(x, z); G.update(1 / 60); }
    for (let k = 0; k < 4 && !climbed; k++) {
      g.key('Space', true); G.update(1 / 60); g.key('Space', false);
      for (let i = 0; i < 90; i++) { G.update(1 / 60); if (P.motor.state === 'climb') climbed = true; if (climbed && P.motor.state === 'walk') break; }
    }
    g.key('KeyW', false);
    for (let i = 0; i < 30; i++) G.update(1 / 60);
    return { climbed, at: at() };
  };
});

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); };
const ev = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  const u = await ev(() => { window.__game.step(1); return window.__game.shot(); });
  fs.writeFileSync(path.join(shotDir, `baths-${name}.png`), Buffer.from(u.split(',')[1], 'base64'));
};
const leg = async (name, route) => {
  const r = await ev((rt) => window.__bt.walk(rt), route);
  const last = r[r.length - 1];
  check(name, r.length === route.length && r.every((x) => x.ok), `${r.filter((x) => x.ok).length}/${route.length} points; ${last.ok ? 'ended' : 'stopped'} at ${last.at}${last.ok ? '' : ' on the way to ' + last.to}`);
  await shot(name.replace(/\W+/g, '-'));
};
const climb = async (name, toward, wantY) => {
  const r = await ev((p) => window.__bt.climb(p[0], p[1]), toward);
  check(name, r.climbed && Math.abs(r.at[1] - wantY) < 0.12, `${r.climbed ? 'climbed' : 'no climb'}; at ${r.at}, want y ${wantY}`);
};
const token = (id) => ev((t) => window.__game.game.play.state.hasToken(t), id);
const current = () => ev(() => window.__game.game.world.current.name);

try {
  const L = await ev(async () => {
    const { T, MARKS } = await import('/src/world/zones/town.layout.js');
    window.__game.play();
    const w = window.__game.game.world;
    return { S: T.roofs.steamWing, BH: T.roofs.boilerHouse, MARKS, have: [...w.zones.keys()], marks: { baths: window.__game.marks('baths'), bathsEntrance: window.__game.marks('bathsEntrance') },
      doors: w.zones.get('bathsEntrance')?.doors, tokens: window.__game.game.play.tokens.filter((t) => t.zone === 'baths').map((t) => t.id) };
  });
  check('both zones loaded', L.have.includes('baths') && L.have.includes('bathsEntrance'), L.have.join(', '));
  check('bookmarks of the brief', L.MARKS.baths.every((m) => L.marks.baths.includes(m)) && L.MARKS.bathsEntrance.every((m) => L.marks.bathsEntrance.includes(m)), `${L.marks.baths.join(', ')} / ${L.marks.bathsEntrance.join(', ')}`);
  check('tokens t4 and t5 on the roofs', L.tokens.join() === 'town.t4,town.t5', L.tokens.join());
  check('both doors of the way in open', (L.doors || []).length === 2 && L.doors.every((d) => d.open), JSON.stringify(L.doors));
  const { S, BH } = L;

  // the roofs: from the steam wing's north end (where the colonnade's roof walk comes in)
  await ev(() => { window.__game.go('baths'); window.__game.step(20); });
  await leg('steam wing roof to the broken dome', [[-33.2, -19.0, S.y], [-33.2, -4.0, S.y], [-23.5, -4.0, S.y], [-23.6, 0.0, S.y]]);
  check('token t4 on the dome rim', await token('town.t4'));
  // the collapsed bay (z 4..8.5) is crossed on the flashing ledge against the hall's wall
  await leg('over to the hall\'s wall north of the bay', [[-23.0, -4.0], [-18.2, -1.0, S.y], [-18.2, 2.5, S.y]]);
  await leg('along the flashing ledge past the collapsed bay', [[-16.98, 3.0], [-16.98, 9.6, S.ledge.y], [-18.0, 10.4, S.y]]);
  // round the south dome to the water tank
  await leg('to the water tank', [[-22.0, 17.0, S.y], [-31.4, 17.0, S.y], [-31.4, 14.0, S.y]]);
  await climb('up onto the tank lid', [-34, 14], S.tank.lid);
  await leg('across the lid', [[-34.0, 14.0, S.tank.lid]]);
  check('token t5 on the tank lid', await token('town.t5'));
  await leg('off the tank (a 2 m drop) to the south end of the roof', [[-31.2, 14.0], [-31.4, 17.0, S.y], [-25.0, 18.0], [-24.2, 21.6], [-19.5, 21.9, S.y]]);
  await climb('up onto the boiler house coping', [-19.5, 23.5], BH.coping);
  await leg('over the boiler house roof to the gate', [[-19.5, 24.2, BH.y], [-18.6, 25.2], [-18.6, 30.6, BH.y], [-19.5, 31.4], [-19.5, 32.75]]);
  const end = await ev(() => window.__game.player());
  check('out through the parapet gate above the street', end.pos[2] > 32.4 && end.pos[1] > BH.y - 0.15, `at ${end.pos}`);
  await shot('gate');

  // the way in: the entrance hall, the Great Hall's south door, the street door
  await ev(() => { window.__game.go('bathsEntrance'); window.__game.step(20); });
  check('the entrance hall is current', (await current()) === 'bathsEntrance', await current());
  await leg('round the ticket booth to the south door', [[-1.75, 29.0, 0], [-1.75, 25.6, 0], [0, 23.4, 0]]);
  await leg('through the open south door into the Great Hall', [[0, 21.2, 0]]);
  check('the Great Hall becomes current', (await current()) === 'greatHall', await current());
  await leg('back into the entrance hall', [[0, 23.4, 0], [1.75, 25.6, 0], [1.75, 29.4, 0]]);
  check('the entrance hall is current again', (await current()) === 'bathsEntrance', await current());
  await leg('up to the open street door', [[0, 31.2, 0], [0, 32.2, 0]]);
  const sd = await ev(() => window.__game.player());
  check('the street door is open (nothing stops you at it)', sd.pos[2] > 32.1, `at ${sd.pos}`);

  const r = await ev(() => window.__bt.respawns);
  check('never put back at the start', r === 0, `${r} respawns`);
} catch (e) {
  check('script ran to the end', false, String(e && e.stack || e).slice(0, 400));
}
// (the Great Hall's baked light no longer fits its geometry once its south door is open: until
// it is baked again that one warning is expected and reported, not counted)
const known = /baked light not used, live bounce light instead\. greatHall:/;
const other = logs.filter((l) => !known.test(l));
check('console clean', other.length === 0, other.slice(0, 5).join(' | ') || (logs.length ? 'only: ' + logs[0].slice(0, 160) : 'no errors or warnings'));

// ------------------------------------------------------------------ report
const wName = Math.max(...results.map((r) => r.name.length));
console.log(`\nThe baths: rooftop route and the way in (${q} quality, port ${port}, ${((Date.now() - t0) / 1000).toFixed(0)} s)\n`);
console.log(`${'check'.padEnd(wName)}  result  detail`);
console.log(`${'-'.repeat(wName)}  ------  ${'-'.repeat(40)}`);
for (const r of results) console.log(`${r.name.padEnd(wName)}  ${r.ok ? 'PASS  ' : 'FAIL  '}  ${r.detail}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
