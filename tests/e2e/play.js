// Browser test of the Great Hall's things to do, played start to finish through the same paths a
// player uses: aim (the camera looks at it), press E, hold E, carry, throw.
//   node tests/e2e/play.js [--port 8150] [--q low] [--shots shots/play]
// The run: switch on the lamps (they come on in a wave), try the valve (its handwheel is missing),
// fetch the handwheel from the east gallery sill and carry it to the valve, fit it, hold E to open
// the valve, wait for the pool to fill, collect all eight tokens, throw the beach ball.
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
const port = Number(arg('port', 8150)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 640, H = 360;
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message|baked light not used/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const ev = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { if (!shotDir) return; const u = await ev(() => window.__game.shot()); fs.writeFileSync(path.resolve(root, shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64')); };

// ------------------------------------------------------------------ helpers living in the page
await ev(() => {
  const g = window.__game, G = g.game, P = G.play;
  const T = (window.__t = { prompts: [], toasts: [] });
  // listen to what the game shows, without replacing the real UI
  const prompt0 = G.ui.prompt.bind(G.ui), toast0 = G.ui.toast.bind(G.ui);
  G.ui.prompt = (text, progress) => { T.prompt = text; T.progress = progress; T.prompts.push(text); return prompt0(text, progress); };
  G.ui.toast = (text, s) => { T.toasts.push(text); return toast0(text, s); };
  // E: the key goes into the player's real input (so "E held" is real), but these steps aim with
  // the free camera, and in free-camera mode the player does not run, so do what its update does
  // with a new press: send 'interact'. (A check at the end presses E through the real player.)
  T.keyE = (down) => {
    if (g.key) g.key('KeyE', down);
    if (down && (G.freeCam || !g.key)) { G.events.emit('interact'); if (G.player && G.player.input && G.player.input.endFrame) G.player.input.endFrame(); }
  };
  T.hasRealKeys = !!g.key;
  // look at a point from a point (eye positions), run a few frames so aiming updates
  T.aim = (from, at, frames = 2) => { g.look(from, at, 70); g.step(frames); return P.focus ? P.focus.id : null; };
  // walk the camera along points at a walking pace (4.5 m/s), looking ahead; carried things follow
  // the hands frame by frame as they would for a player
  T.walk = (pts) => {
    for (let s = 1; s < pts.length; s++) {
      const a = pts[s - 1], b = pts[s], n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (4.5 / 60)));
      const look = [b[0] + (b[0] - a[0]) * 3, b[1] - 0.3, b[2] + (b[2] - a[2]) * 3];
      for (let i = 1; i <= n; i++) { const k = i / n; g.look([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], look, 70); g.step(1); }
    }
  };
  T.press = () => { T.keyE(true); g.step(1); T.keyE(false); g.step(1); };
});
const T = (code, a) => ev(code, a);
// A new game starts in the Kursaal; the puzzle played here is the great hall's, so go there first.
await T(() => __game.go('greatHall'));

// 1. what is there
// (the hall's own: other zones, the Kursaal, have their things and tokens too; townsfolk (ids
// with '.npc.') are registered for every zone)
const reg = await T(() => ({ things: __game.game.play.things.filter((t) => t.zone === 'greatHall' && !t.id.includes('.npc.')).map((t) => t.id).sort(), tokens: __game.game.play.tokens.filter((t) => t.zone === 'greatHall').length, carry: __game.game.play.carryables.map((c) => c.id).sort(), lights: __game.game.lamps.lights.length, lamps: __game.game.lamps.known.size, Q: __game.game.Q.lamps }));
// (the three lockers are places to hide from the Attendant: src/play/hide.js)
// (the air station by the deep end: src/play/dive.js)
// (the hall's own things: the townsfolk of every zone are registered too, built only near their zone)
const hallThings = reg.things.filter((id) => id.startsWith('greatHall.') && !id.includes('.npc.'));
check(hallThings.join() === 'greatHall.lampSwitch,greatHall.locker1,greatHall.locker2,greatHall.locker3,greatHall.northDoor,greatHall.station1,greatHall.valve', 'things registered', hallThings.join());
check(reg.tokens === 8, '8 tokens', String(reg.tokens));
// the story's four (the loose furniture of greatHall.props.js is carryable too, and tested in physics.js)
const story = ['greatHall.beachBall', 'greatHall.beachBall2', 'greatHall.rubberBall', 'greatHall.wheel'];
check(story.every((id) => reg.carry.includes(id)), 'carryables', `${reg.carry.length}: ${story.filter((id) => reg.carry.includes(id)).join()}`);
check(reg.lights === reg.Q && reg.lamps >= 20, 'lamp lights: a fixed pool', `${reg.lights} lights for ${reg.lamps} lamps`);

// 2. the lamp switch
check(await T(() => __t.aim([-7.0, 1.6, 19.25], [-8.5, 1.38, 19.25])) === 'greatHall.lampSwitch', 'aiming at the switch focuses it');
check(await T(() => __t.prompt) === 'E  Switch on the lamps', 'switch prompt', await T(() => __t.prompt));
const programs0 = await T(() => __game.info().programs);
await T(() => __t.press());
const wave = [];
for (let i = 0; i < 8; i++) wave.push(await T(() => { __game.step(15); return [...__game.game.lamps.known].filter((l) => l.level > 0.99).length; }));
await T(() => __game.step(90));
check(wave[0] < wave[3] && wave[3] < wave[7], 'lamps come on in a wave', wave.join(' '));
// (the hall's own lamps: other zones' lamps have their own switches, or none; the Attendant's
// lantern is in the pool too, dark while he is away; townsfolk's are registered for every zone)
check(await T(() => __game.game.world.zones.get('greatHall').lamps.filter((l) => l.group !== 'lantern' && !String(l.id || '').includes('.npc.')).every((l) => l.level === 1)), 'all lamps on after 3.5 s');
check(await T(() => __game.game.lamps.lights.filter((l) => l.intensity > 0).length) === reg.Q, 'every real light in use');
const programs1 = await T(() => __game.info().programs);
check(programs1 === programs0, 'switching lamps does not rebuild shaders', `${programs0} -> ${programs1} programs`);
await T(() => __game.mark('greatHall', 'gallery')); await T(() => __game.step(2)); await shot('01-lamps-on');

// 3. the valve, without its handwheel
check(await T(() => __t.aim([-3.2, 1.62, -13.4], [-3.2, 0.9, -14.6])) === 'greatHall.valve', 'aiming at the valve focuses it');
check(await T(() => __t.prompt) === 'The handwheel is missing', 'valve says the wheel is missing', await T(() => __t.prompt));
await T(() => __t.press());
check((await T(() => __t.toasts.slice(-1)[0] || '')).includes('handwheel'), 'pressing E gives a hint');
check(!(await T(() => __game.game.play.state.flag('greatHall.valveOpen'))), 'valve stays shut');

// 4. fetch the wheel from the east gallery, carry it to the valve, fit it
check(await T(() => __t.aim([15.3, 6.62, -16.5], [16.08, 5.95, -16.5])) === 'greatHall.wheel', 'the wheel on the sill can be aimed at');
check(await T(() => __t.prompt) === 'E  Pick up the red handwheel', 'pick-up prompt', await T(() => __t.prompt));
await T(() => __t.press());
check(await T(() => __game.game.play.carried && __game.game.play.carried.id) === 'greatHall.wheel', 'carrying the wheel');
// along the east gallery, down the east stairs (top at z 12, bottom at z 20.5) to their foot,
// round the newel post at the bottom of the balustrade, across the hall
await T(() => __t.walk([[15.3, 6.62, -16.5], [14.9, 6.62, 11.0], [14.9, 6.62, 11.9], [14.9, 1.75, 20.2], [14.9, 1.62, 21.2], [12.6, 1.62, 21.2], [12.0, 1.62, 17.0], [-3.2, 1.62, -13.2]]));
check(await T(() => __game.game.play.carried && __game.game.play.carried.id) === 'greatHall.wheel', 'still carrying it after the walk');
check(await T(() => __t.aim([-3.2, 1.62, -13.3], [-3.2, 0.9, -14.6], 10)) === 'greatHall.valve', 'valve focused with the wheel in hand');
check(await T(() => __t.prompt) === 'E  Fit the handwheel', 'fit prompt', await T(() => __t.prompt));
await T(() => __t.press());
await T(() => __game.step(30));
check(await T(() => __game.game.play.state.flag('greatHall.wheelFitted')), 'wheel fitted');
check(await T(() => __game.game.play.carried === null), 'hands empty again');
check(await T(() => __t.prompt) === 'Hold E  Open the inlet valve', 'hold prompt', await T(() => __t.prompt));
await shot('02-wheel-fitted');

// 5. hold E to open it (a short tap must not be enough)
if (await T(() => __t.hasRealKeys)) {
  await T(() => { __t.keyE(true); __game.step(20); __t.keyE(false); __game.step(2); });
  check(!(await T(() => __game.game.play.state.flag('greatHall.valveOpen'))), 'a short press does not open it');
  await T(() => { __t.keyE(true); __game.step(50); });
  const mid = await T(() => __t.progress);
  check(mid > 0.3 && mid < 1, 'progress shows while holding', String(mid));
  await T(() => { __game.step(60); __t.keyE(false); __game.step(1); });
} else {
  console.log('note  no real input yet (player system not merged): hold simulated with play.use()');
  await T(() => __game.game.play.use('greatHall.valve'));
}
check(await T(() => __game.game.play.state.flag('greatHall.valveOpen')), 'valve open');
check(await T(() => !!__game.game.scene.getObjectByProperty('renderOrder', 6)?.visible), 'water pours from the spout');
await T(() => { __game.look([0.5, 1.62, -9.0], [-3.2, -0.7, -12.8], 60); __game.step(2); }); await shot('03-pouring');

// 6. the pool fills (only measurable once the water system exists)
if (await T(() => typeof __game.game.water.getLevel === 'function')) {
  const secs = await T(async () => (await import('/src/tuning.js')).TUNING.water.fillSeconds);
  const lv = [];
  for (let s = 0; s < secs + 3; s += 4) lv.push(await T(() => { __game.step(240); return +__game.game.water.getLevel('greatPool').toFixed(2); }));
  check(lv.every((v, i) => i === 0 || v >= lv[i - 1]), 'water level only rises', lv.join(' '));
  check(await T(() => __game.game.play.state.flag('greatHall.poolFull')), 'pool full, flag set');
  check(!(await T(() => __game.game.scene.getObjectByProperty('renderOrder', 6)?.visible)), 'stream stops when full');
} else console.log('note  water system not merged: fill not measured');

// 7. every token
const ids = await T(() => __game.game.play.tokens.filter((t) => t.zone === 'greatHall').map((t) => t.id));
for (const id of ids) {
  const got = await T((tid) => { const t = __game.game.play.tokens.find((x) => x.id === tid); const p = t.home; __game.look([p.x + 0.35, p.y + 0.2, p.z + 0.2], [p.x, p.y, p.z], 70); __game.step(40); return __game.game.play.state.hasToken(tid); }, id);
  check(got, 'collected ' + id);
}
check(await T(() => __game.game.play.state.tokenCount('greatHall.')) === 8, 'all 8 counted');
check((await T(() => __t.toasts.slice(-1)[0] || '')).includes('8 / 8'), 'last token says so', await T(() => __t.toasts.slice(-1)[0]));

// 8. throw the beach ball across the hall
check(await T(() => __t.aim([5.0, 1.62, 1.4], [6.6, 0.21, 1.4])) === 'greatHall.beachBall', 'beach ball focused');
await T(() => __t.press());
check(await T(() => __game.game.play.carried && __game.game.play.carried.id) === 'greatHall.beachBall', 'holding the ball');
await T(() => { __game.look([5.0, 1.62, 1.4], [-2, 3.2, 8], 70); __game.step(5); __game.game.play.throw(); });
const track = [];
for (let i = 0; i < 6; i++) track.push(await T(() => { __game.step(30); return __game.game.play.carryables.find((c) => c.id === 'greatHall.beachBall').body.pos.toArray(); }));
const end = track[track.length - 1];
check(Math.hypot(end[0] - 5, end[2] - 1.4) > 3, 'the ball flew away', end.map((n) => n.toFixed(2)).join(', '));
check(end[1] > -2.6, 'and did not fall out of the world');

// 9. one press through the real player: stand at the switch, press the E key, see the lamps toggle
if (await T(() => typeof __game.teleport === 'function' && typeof __game.play === 'function')) {
  const r = await T(() => {
    const g = __game, P = g.game.play;
    g.play();
    const s = [-8.49, 1.38, 19.25], feet = [-7.0, 0, 19.25];
    const dx = s[0] - feet[0], dz = s[2] - feet[2], dy = s[1] - (feet[1] + 1.62);
    g.teleport(feet[0], feet[1], feet[2], Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    g.step(3);
    const before = !!P.state.flag('greatHall.lampsOn'), focus = P.focus ? P.focus.id : null;
    g.key('KeyE', true); g.step(1); g.key('KeyE', false); g.step(1);
    return { focus, before, after: !!P.state.flag('greatHall.lampsOn') };
  });
  check(r.focus === 'greatHall.lampSwitch' && r.after === !r.before, 'a real E press through the player uses the switch', JSON.stringify(r));
}

console.log(`\n${failed ? failed + ' FAILED' : 'all passed'}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
for (const l of logs.slice(0, 30)) console.log(l.slice(0, 600));
if (logs.length) check(false, 'console clean', logs.length + ' errors or warnings');
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
