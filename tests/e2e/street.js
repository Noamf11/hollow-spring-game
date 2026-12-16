// Browser test of Rue Tiède and the Hôtel des Cures (P2's own loop, side quest `town.hotel`),
// played through the paths a player uses: aim (the camera looks at it), press E, hold E, walk.
//   node tests/e2e/street.js [--port 8912] [--q low] [--shots shots/street-e2e]
// The run: what is registered; try the hotel's door from the street (bolted: `hotel.triedDoor`,
// which starts the quest); tokens t6 (bridge girder) and t8 (under the flood); into the hotel by
// the bridge door (the `inside` step; the `roofs` step needs the baths, built by another zone,
// so the test arrives by teleport); the bolt refuses while the cart is wedged; hold E to pull the
// cart out; draw the bolt (`hotel.frontDoorOpen`); walk out through the folded wings into the
// street; read the register and look at the photograph; token t7 in the elevator car; the
// street's lamps follow `street.lampsOn`.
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
const port = Number(arg('port', 8912)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 640, H = 360;
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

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

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const T = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { if (!shotDir) return; const u = await T(() => window.__game.shot()); fs.writeFileSync(path.resolve(root, shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64')); };

// ------------------------------------------------------------------ helpers living in the page
await T(() => {
  const g = window.__game, G = g.game, P = G.play;
  const t = (window.__t = { toasts: [], subs: [] });
  const toast0 = G.ui.toast.bind(G.ui), sub0 = G.ui.subtitle.bind(G.ui);
  G.ui.toast = (text, s) => { t.toasts.push(text); return toast0(text, s); };
  G.ui.subtitle = (text, s) => { t.subs.push(text); return sub0(text, s); };
  t.aim = (zone, from, at, frames = 3) => { G.world.setCurrent(zone); g.look(from, at, 70); g.step(frames); return P.focus ? P.focus.id : null; };
  // E through the real input (so "held" is real); in free-camera mode a new press is sent as 'interact'
  t.keyE = (down) => { g.key('KeyE', down); if (down) G.events.emit('interact'); };
  t.press = () => { t.keyE(true); g.step(1); t.keyE(false); g.step(1); };
  t.flag = (id) => !!P.state.flag(id);
  t.quest = () => { const v = G.systems.quests.view('town.hotel'); return v && { state: v.state, done: v.steps.filter((s) => s.done).map((s) => s.id) }; };
  // the game looks at the quests twice a second
  t.settle = () => { g.step(40); return t.quest(); };
  // a token: look at it from close by until the game collects it
  t.token = (zone, id) => { G.world.setCurrent(zone); const k = P.tokens.find((x) => x.id === id); const p = k.home; g.look([p.x + 0.35, p.y + 0.25, p.z - 0.25], [p.x, p.y, p.z], 70); g.step(3); if (P.focus === k) t.press(); g.step(30); return P.state.hasToken(id); };
});
await T(() => __game.play());
await T(() => __game.go('street'));

// 1. what is there
const reg = await T(() => {
  const P = __game.game.play, W = __game.game.world;
  return { zones: [...W.zones.keys()], things: P.things.filter((t) => /^(street|hotel)\./.test(t.id)).map((t) => t.id).sort(),
    tokens: P.tokens.filter((t) => t.id.startsWith('town.') && /^(street|hotel)$/.test(t.zone)).map((t) => `${t.id}@${t.zone}`).sort(),
    street: W.zones.get('street').neighbors, hotel: W.zones.get('hotel').neighbors };
});
check(reg.zones.includes('street') && reg.zones.includes('hotel'), 'street and hotel are loaded', reg.zones.join());
check(reg.things.join() === 'hotel.cart,hotel.frontDoor,hotel.photo,hotel.register,street.hotelDoor', 'things registered', reg.things.join());
check(reg.tokens.join() === 'town.t6@street,town.t7@hotel,town.t8@street', 'tokens t6-t8 in their zones', reg.tokens.join());
check(reg.street.includes('hotel') && reg.hotel.includes('street'), 'street and hotel are drawn together', `${reg.street} / ${reg.hotel}`);
check((await T(() => __t.quest())).state === 'hidden', 'the side quest is not open yet');

// 2. try the hotel's door from the street
const E = 1.62, L = -0.6, S = -0.9;
check(await T(([e, s]) => __t.aim('street', [-18, s + e, 46.4], [-18, 0.4, 47.8]), [E, S]) === 'street.hotelDoor', 'aiming at the revolving door focuses it');
await T(() => __t.press());
check(await T(() => __t.flag('hotel.triedDoor')), 'trying it sets hotel.triedDoor');
check((await T(() => __t.toasts.slice(-1)[0] || '')).includes('Bolted from inside'), 'the refusal points at the bridge', await T(() => __t.toasts.slice(-1)[0]));
const q1 = await T(() => __t.settle());
check(q1.state === 'active', 'the quest town.hotel starts', JSON.stringify(q1));
// walking into the drum from the street: the wings stop you
const blocked = await T(([s]) => { const g = __game; g.play(); g.go('street', 'hotelFront'); g.teleport(-18, s + 0.05, 46.2, Math.PI, 0); g.key('KeyW', true); g.step(150); g.key('KeyW', false); g.step(2); return g.player().pos; }, [S]);
check(blocked[2] < 48.4, 'the bolted wings stop you in the drum\'s street quarter', blocked.join(', '));
await shot('01-door-bolted');

// 3. tokens t6 and t8
check(await T(() => __t.token('street', 'town.t6')), 'token t6 on the bridge girder');
check(await T(() => __t.token('street', 'town.t8')), 'token t8 under the flood');

// 4. into the hotel by the bridge door (the roofs come from the baths: teleport)
await T(() => { __game.play(); __game.go('hotel', 'bridgeDoor'); __game.step(30); });
const q2 = await T(() => __t.settle());
check(q2.done.includes('inside'), 'step inside: visited the hotel', JSON.stringify(q2));
await T(() => { __game.mark('hotel', 'lobby'); __game.step(2); }); await shot('02-lobby');

// 5. the bolt refuses while the cart is wedged; hold E on the cart; then the bolt
check(await T(([l]) => __t.aim('hotel', [-16.9, l + 1.55, 50.8], [-17.38, l + 0.5, 49.52]), [L]) === 'hotel.frontDoor', 'aiming at the floor bolt focuses it');
await T(() => __t.press());
check(!(await T(() => __t.flag('hotel.frontDoorOpen'))) && (await T(() => __t.toasts.slice(-1)[0] || '')).includes('cart'), 'the bolt alone does not open it', await T(() => __t.toasts.slice(-1)[0]));
check(await T(([l]) => __t.aim('hotel', [-18.6, l + 1.62, 51.3], [-18.05, l + 1.0, 49.5]), [L]) === 'hotel.cart', 'aiming at the luggage cart focuses it');
await T(() => { __t.keyE(true); __game.step(80); __t.keyE(false); __game.step(100); });
check(await T(() => __t.flag('hotel.cartOut')), 'holding E pulls the cart out');
check(await T(([l]) => __t.aim('hotel', [-16.9, l + 1.55, 50.8], [-17.38, l + 0.5, 49.52]), [L]) === 'hotel.frontDoor', 'the bolt again');
await T(() => { __t.press(); __game.step(140); });
check(await T(() => __t.flag('hotel.frontDoorOpen')), 'drawing the bolt opens the door: hotel.frontDoorOpen');
const q3 = await T(() => __t.settle());
check(q3.done.includes('door'), 'step door', JSON.stringify(q3));
await T(() => { __game.mark('hotel', 'lobby'); __game.step(2); }); await shot('03-door-open');
// walk out through the folded wings into the street (and back to the hotel's zone by the door)
const out = await T(([l]) => { const g = __game; g.play(); g.go('hotel', 'start'); g.teleport(-18, l + 0.05, 51.0, 0, 0); g.key('KeyW', true); g.step(200); g.key('KeyW', false); g.step(5); return { pos: g.player().pos, zone: g.game.world.current.name }; }, [L]);
check(out.pos[2] < 47.4 && out.zone === 'street', 'walk out through the door into the street', `${out.pos.join(', ')} in ${out.zone}`);
check(!(await T(([s]) => __t.aim('street', [-18, s + 1.62, 46.4], [-18, 0.4, 47.8]), [S])), 'the street side has nothing more to try');

// 6. the register and the photograph
check(await T(([l]) => __t.aim('hotel', [-28.3, l + 1.62, 51.0], [-29.0, l + 0.82, 51.0]), [L]) === 'hotel.register', 'aiming at the register focuses it');
await T(() => __t.press());
check(await T(() => __t.flag('hotel.note.register')) && (await T(() => __t.subs.slice(-1)[0] || '')).includes('Fermeture provisoire'), 'reading it: hotel.note.register');
check(await T(([l]) => __t.aim('hotel', [-18, l + 1.62, 58.3], [-18, l + 3.75, 59.4]), [L]) === 'hotel.photo', 'aiming at the photograph focuses it');
await T(() => __t.press());
check(await T(() => __t.flag('hotel.note.photo')), 'looking at it: hotel.note.photo');
const q4 = await T(() => __t.settle());
check(q4.done.includes('register') && q4.done.includes('inside') && q4.done.includes('door'), 'steps inside, door, register done (roofs waits for the baths)', JSON.stringify(q4));

// 7. token t7 in the elevator car
check(await T(() => __t.token('hotel', 'town.t7')), 'token t7 in the elevator car');
check(await T(() => __game.game.play.state.tokenCount('town.')) === 3, 'three town tokens counted');
await T(() => { __game.mark('hotel', 'elevator'); __game.step(2); }); await shot('04-elevator');

// 8. the street's lamps follow street.lampsOn
const lit = await T(() => { const G = __game.game; G.play.state.setFlag('street.lampsOn', true); __game.go('street'); __game.step(420); return G.world.zones.get('street').lamps.filter((l) => l.level > 0.99).length + ' / ' + G.world.zones.get('street').lamps.length; });
check(/^(\d+) \/ \1$/.test(lit), 'street.lampsOn lights the street', lit);
await T(() => { __game.mark('street', 'hotelFront'); __game.step(2); }); await shot('05-lamps');

console.log(`\n${failed ? failed + ' FAILED' : 'all passed'}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
for (const l of logs.slice(0, 30)) console.log(l.slice(0, 600));
if (logs.length) check(false, 'console clean', logs.length + ' errors or warnings');
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
