// Browser test of the town square (zone `town`, docs/town.md): out of the Great Hall's north door,
// across the square, up the Kursaal's steps; and the square's things, tokens and flags.
//   node tests/e2e/town.js [--port 8170] [--q low] [--shots shots/town]
// The run:
//   1. what the square registers: its things, its three tokens (set 'town'), the helper's target;
//   2. the north door: bolted from the square, opened with E from inside the hall;
//   3. the walk, with the real player's body and W held: hall dais, the door, the perron, down its
//      steps, over the tram rails, round the bandstand's west side, past the advertising column,
//      between the Kursaal's bollards and up its steps; the current zone follows the feet;
//   4. the buvette: the door refuses without Odette's key and opens with it; the tap (hold E);
//      the hatch refuses until the helper slides its bolt, then lifts, and the shaft is open;
//   5. the score pages, the notes, the tokens; the clock goes to dusk after the escape from the Deep.
// Fails (exit code 1) on any broken step or any console error or warning (the one warning a stale
// bake prints, and the 404 of the shops' file while it is not merged yet, are expected).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8170)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 640, H = 360;
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
// (expected: the stale-bake warning, and the shops' file 404 until town.shops.js is merged)
const EXPECTED = /baked light not used|status of 404/;
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && !EXPECTED.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const T = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { if (!shotDir) return; const u = await T(() => { __game.step(1); return __game.shot(); }); fs.writeFileSync(path.resolve(root, shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64')); };

// ------------------------------------------------------------------ helpers living in the page
await T(async () => {
  const g = window.__game, G = g.game, P = G.player, PL = G.play;
  const { TUNING } = await import('/src/tuning.js');
  const t = (window.__t = { toasts: [] });
  const toast0 = G.ui.toast.bind(G.ui);
  G.ui.toast = (text, s) => { t.toasts.push(text); return toast0(text, s); };
  t.flag = (n) => !!PL.state.flag(n);
  // aim with the free camera and press E (what a player's E does: 'interact')
  t.aimPress = (from, at) => { g.look(from, at, 70); g.step(2); const id = PL.focus ? PL.focus.id : null; G.events.emit('interact'); g.step(2); return id; };
  t.prompt = (from, at) => { g.look(from, at, 70); g.step(2); const f = PL.focus; const p = f && f.prompt ? f.prompt() : null; return { id: f ? f.id : null, text: p ? p.text : null }; };
  const sens = () => TUNING.player.mouseSensitivity * (G.settings.sensitivity ?? 1);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // walk to each [x, z, y?] with W held, steering with the mouse; stop when stuck (no progress for
  // two seconds); record the zone the world made current at each point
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

// 1. what is there ------------------------------------------------------------------------------
const reg = await T(() => {
  const G = __game.game, PL = G.play;
  const hv = G.helper.targets.find((x) => x.id === 'town.hatchVent');
  return {
    things: PL.things.filter((x) => x.zone === 'town' && !x.id.includes('.npc.')).map((x) => x.id).sort(),
    door: PL.things.some((x) => x.id === 'greatHall.northDoor'),
    tokens: PL.tokens.filter((x) => x.set === 'town').map((x) => x.id).sort(),
    total: PL.totals.get('town'),
    vent: hv ? { kind: hv.kind, label: hv.label, pos: hv.pos, approach: hv.approach, passage: hv.passage, gap: hv.gap, press: hv.press } : null,
    zones: [...G.world.zones.keys()], marks: __game.marks('town'),
  };
});
const wantThings = ['town.buvetteDoor', 'town.buvetteLock', 'town.closure', 'town.fountain', 'town.framedPage', 'town.hatch', 'town.pianoBench', 'town.scaffold', 'town.tap', 'town.tram'];
check(wantThings.every((id) => reg.things.includes(id)), 'the square’s things are registered', reg.things.join(', '));
check(reg.door, 'the Great Hall’s north door is a thing');
check(['town.t1', 'town.t2', 'town.t3'].every((x) => reg.tokens.includes(x)) && reg.total >= 3, 'tokens t1..t3 counted in the set "town"', `${reg.tokens.join()} (set of ${reg.total})`);
check(reg.vent && reg.vent.kind === 'vent' && reg.vent.label === 'the grating under the counter' && reg.vent.press === 'town.hatchBolt'
  && JSON.stringify(reg.vent.pos) === '[13.35,-0.4,-46.95]' && JSON.stringify(reg.vent.approach) === '[13.6,-0.2,-47.6]'
  && JSON.stringify(reg.vent.passage) === '[[13.35,-0.4,-46.9],[13.2,-1,-46.4],[13.2,-1.2,-47.6],[13.6,-1.2,-48.3]]'
  && reg.vent.gap.w === 0.45 && reg.vent.gap.h === 0.4, 'helper target town.hatchVent as the brief names it', JSON.stringify(reg.vent));
check(['kursaalSteps', 'bandstand', 'buvette', 'fountain', 'tram', 'northDoor', 'square', 'van', 'airStation1'].every((m) => reg.marks.includes(m)), 'bookmarks', reg.marks.join(', '));

// 2. the north door ------------------------------------------------------------------------------
await T(() => { __game.go('greatHall'); __game.step(5); });
// from the perron (outside): it does not move
let p = await T(() => __t.prompt([0, 1.9, -23.3], [0, 1.6, -22.3]));
// (from the square the door's leaves stand between the eye and the prompt: nothing to aim at, nothing happens)
await T(() => __t.aimPress([0, 1.9, -23.3], [0, 1.6, -22.3]));
check(!(await T(() => __t.flag('greatHall.northDoorOpen'))), 'pressing E outside does not open it', await T(() => __t.toasts.slice(-1)[0]));
// from the hall's dais: E draws the bolts
p = await T(() => __t.prompt([0, 2.0, -20.4], [0, 1.6, -22.3]));
check(p.id === 'greatHall.northDoor' && /Draw the bolts/.test(p.text || ''), 'from inside: "Draw the bolts and open the door"', JSON.stringify(p));
await T(() => __t.aimPress([0, 2.0, -20.4], [0, 1.6, -22.3]));
check(await T(() => __t.flag('greatHall.northDoorOpen')), 'E from inside opens it: greatHall.northDoorOpen');
await T(() => __game.step(120));
await shot('1-north-door-open');

// 3. the walk ------------------------------------------------------------------------------------
await T(() => { __game.play(); __game.teleport(4.6, 0.5, -21.5, 0, 0); __game.step(20); });   // (east of the hot basin: its rim stands between the dais and the door)
const startZone = await T(() => __game.game.world.current.name);
const route = [
  [0, -21.55], [0, -22.3, 0.45], [0, -24.2, 0.45],            // through the door onto the perron
  [0, -27.7, -0.9],                              // down its eight steps
  [-2.5, -31.2, -0.9],                           // over the tram rails, between two bollards
  [-8, -37.5], [-11.5, -46], [-11.0, -49.7],  // round the bandstand's west side
  [-5.5, -49.7], [-1.3, -51.6],                  // past the advertising column, between the Kursaal's bollards
  [-0.35, -59.6, -0.9], [-0.35, -63.0, 0],       // the forecourt, and up the Kursaal's steps
];
const walked = await T((r) => __t.walk(r), route);
const last = walked[walked.length - 1];
check(startZone === 'greatHall', 'the walk starts in the Great Hall', startZone);
check(walked.length === route.length && walked.every((x) => x.ok), 'walked from the hall’s dais to the Kursaal’s portico',
  `${walked.filter((x) => x.ok).length}/${route.length} points; ${last.ok ? 'ended' : 'stopped'} at ${last.at}${last.ok ? '' : ' on the way to ' + last.to}`);
check(walked.slice(2, 9).every((x) => x.zone === 'town'), 'on the square the current zone is town', walked.map((x) => x.zone).join(' '));
check(last.zone === 'kursaal', 'on the portico it is the Kursaal', last.zone);
await shot('2-kursaal-steps');

// 4. the buvette ---------------------------------------------------------------------------------
await T(() => { __game.game.world.setCurrent('town'); __game.step(2); });
const door = [13, 0.5, -41.2], doorAt = [13, 0.5, -42.7];
p = await T(([a, b]) => __t.prompt(a, b), [door, doorAt]);
check(p.id === 'town.buvetteDoor', 'aiming at the buvette’s door focuses it', JSON.stringify(p));
await T(([a, b]) => __t.aimPress(a, b), [door, doorAt]);
check(!(await T(() => __t.flag('town.buvetteOpen'))) && (await T(() => __t.toasts.slice(-1)[0])) === 'Locked. A brass keyhole big enough for a thumb.', 'without the key it refuses', await T(() => __t.toasts.slice(-1)[0]));
p = await T(([a, b]) => __t.prompt(a, b), [[13, 1.0, -44.0], [13, 0.5, -42.75]]);
check(p.id === 'town.buvetteLock' && /Turn the key/.test(JSON.stringify(p)), 'from inside (up through the hatch) it can be opened', JSON.stringify(p));
await T(() => __game.game.play.state.setFlag('story.m09.key', true));       // Odette's key (the story sets it)
await T(([a, b]) => __t.aimPress(a, b), [door, doorAt]);
check(await T(() => __t.flag('town.buvetteOpen')), 'with the key it opens: town.buvetteOpen');
await T(() => __game.step(120));
// the doorway is clear now: walk in to the counter
await T(() => { __game.play(); __game.teleport(13, -0.85, -40.6, 0, 0); __game.step(10); });
const inBuvette = await T(() => __t.walk([[13, -42.2], [12.6, -44.4, -0.6]]));
check(inBuvette.every((x) => x.ok), 'through the open door, up its two steps, to the counter', JSON.stringify(inBuvette.map((x) => x.at)));
// the tap: hold E (a use from a test counts as the hold done)
check(await T(() => __game.game.play.use('town.tap')) && await T(() => __t.flag('town.buvetteTap')), 'the tap runs: town.buvetteTap');
// the hatch: bolted from below until the helper slides the bolt
await T(() => __t.aimPress([13.0, 1.1, -46.9], [13, -0.6, -48.3]));
check(!(await T(() => __t.flag('town.hatchOpen'))) && /Bolted from below/.test(await T(() => __t.toasts.slice(-1)[0])), 'the hatch will not move', await T(() => __t.toasts.slice(-1)[0]));
const shut = await T(() => __game.floorAt(13, -0.3, -48.3));
await T(() => { const t = __game.game.helper.targets.find((x) => x.id === 'town.hatchVent'); t.onPress(); __game.step(240); });   // what the helper's press does
const open = await T(() => __game.floorAt(13, -0.3, -48.3));
check(await T(() => __t.flag('town.hatchBolt') && __t.flag('town.hatchOpen')), 'the helper’s press: town.hatchBolt, town.hatchOpen');
check(shut && Math.abs(shut.y - -0.6) < 0.05 && open && open.y < -3, 'the hatch lifts: the shaft below is open', `floor ${shut && shut.y} -> ${open && open.y}`);
await T(() => __game.look([14.6, 1.0, -44.4], [13.1, -0.4, -47.6], 70));
await shot('3-buvette-open');

// 5. pages, notes, tokens, the clock ---------------------------------------------------------------
await T(() => __game.game.play.use('town.pianoBench'));   // (the first press lifts the lid, the second takes the page)
check(await T(() => __game.game.play.use('town.pianoBench')) && await T(() => __t.flag('town.score3')), 'the third piano bench: town.score3');
check(await T(() => __game.game.play.use('town.framedPage')) && await T(() => __t.flag('town.score4')), 'the framed page: town.score4');
check(await T(() => __game.game.play.use('town.tram')) && await T(() => __t.flag('town.note.tramSheet')), 'the duty sheet: town.note.tramSheet');
check(await T(() => __game.game.play.use('town.closure')) && await T(() => __t.flag('town.note.closure')), 'the closure notice: town.note.closure');
const got = [];
for (const id of reg.tokens) {
  got.push(await T((tid) => { const t = __game.game.play.tokens.find((x) => x.id === tid); const p = t.home; __game.look([p.x + 0.35, p.y + 0.2, p.z + 0.2], [p.x, p.y, p.z], 70); __game.step(40); return __game.game.play.state.hasToken(tid); }, id));
}
check(got.every(Boolean), 'tokens t1..t3 collected', got.join(' '));
check((await T(() => __t.toasts.filter((x) => x.startsWith('Brass token')).slice(-1)[0] || '')).includes(`${reg.tokens.length} / ${reg.total}`), 'the count is of the town’s set', await T(() => __t.toasts.filter((x) => x.startsWith('Brass token')).slice(-1)[0]));
// dusk: the city stays in golden hour for the whole dive; once you are back up out of the Deep
// ('deep.escaped') the sun goes down and the flag is set
// (the square's updaters run while the square is drawn: stand on it)
await T(() => { __game.go('town'); __game.step(5); });
const dusk = await T(() => {
  const G = __game.game, st = G.play.state;
  const before = st.flag('town.dusk');
  st.setFlag('deep.escaped', true);
  __game.step(5);
  return { before, dusk: st.flag('town.dusk'), target: G.env.targetTime };
});
check(!dusk.before && dusk.dusk && dusk.target >= 2, 'golden hour until the escape; then town.dusk, the clock heads for dusk', JSON.stringify(dusk));
const lamps = await T(() => { const G = __game.game; G.env.time = 2.3; G.env.targetTime = 2.3; __game.step(300); return { on: __t.flag('town.lampsOn'), lit: G.world.zones.get('town').lamps.filter((l) => l.level > 0.5).length }; });
check(lamps.on && lamps.lit >= 5, 'at 2.2 the lamp posts fade in: town.lampsOn', JSON.stringify(lamps));

check(logs.length === 0, 'no console errors or warnings', logs.slice(0, 5).join(' | '));
console.log(failed ? `\n${failed} check(s) failed` : '\nall town checks passed');
await browser.close(); server.kill(); process.exit(failed ? 1 : 0);
