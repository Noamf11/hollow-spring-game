// Browser test of moving through the Great Thermal Hall, played by script with the real input path
// (__game.key / __game.mouse) and the real game loop (__game.step).
//   node tests/e2e/movement.js [--port 8131] [--shots shots/player] [--q low]
// The course: walk 20 m north from the start (down into the empty pool and along its floor),
// walk out over the pool steps, climb the west staircase to the gallery, vault the railing onto
// the south ledge, sprint-jump the 3.2 m gap to the other ledge, drop 5 m to the floor, cross the
// hall, mantle onto the rim of the hot basin, swim and dive in the great pool (with stand-in water
// if the water system is not built yet), and repeat the hardest checks at 30 frames per second.
// Every frame, the feet must stay on or above the floor under them.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8131)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 640, H = 360;

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });
// Walking about the hall touches a token or two, and after the first one the Attendant starts his
// round and may lead the player out mid-test. He has his own test (attendant.js): this one is
// about the body moving, so he stays away.
await page.evaluate(() => window.__game.game.applySettings({ spooky: 'off' }));

// ------------------------------------------------------------------ helpers living in the page
await page.evaluate(async () => {
  const g = window.__game, G = g.game;
  const { TUNING } = await import('/src/tuning.js');
  const P = G.player;
  const mv = (window.__mv = { dt: 1 / 60, events: [], worst: { margin: Infinity }, frames: 0, respawns: 0 });
  for (const ev of ['land', 'jump', 'climb', 'respawn']) G.events.on(ev, (d) => mv.events.push({ ev, d, t: G.time, pos: P.position.toArray() }));
  // Watch every single frame: how far are the feet above the floor straight below them?
  // The floor is looked for from just under the top of the head, so a body sunk deep into a floor
  // still measures against that floor (not the one below it). On a slope a round-bottomed capsule
  // rests with its lowest point a little below the floor height under its center; that slack,
  // r * (1 / ny - 1), is allowed, and 2 mm for rounding, nothing more.
  // Climbs are watched too: they move the body as an animation, without collision, so they are
  // the frames most likely to clip. There, the capsule must also not sink into anything.
  mv.worstClimb = { margin: Infinity, embed: 0 };
  const upd = P.update.bind(P);
  P.update = (dt) => {
    upd(dt); mv.frames++;
    if (!P.controlling) return;   // a debug camera has it: the body did not move
    const m = P.motor;
    const f = g.floorAt(P.position.x, P.position.y + m.height - 0.05, P.position.z);
    if (!f) return;
    const slack = TUNING.player.radius * (1 / Math.max(0.3, f.ny) - 1) + 0.002;
    const margin = P.position.y - f.y + slack;
    if (P.state === 'climb') {
      mv.climbFrames = (mv.climbFrames || 0) + 1;
      const embed = m.body.penetration();
      if (margin < mv.worstClimb.margin) Object.assign(mv.worstClimb, { margin, pos: P.position.toArray(), floor: f.y, t: G.time, kind: m.climb && m.climb.kind });
      if (embed > mv.worstClimb.embed) Object.assign(mv.worstClimb, { embed, embedPos: P.position.toArray(), embedKind: m.climb && m.climb.kind });
      return;
    }
    if (margin < mv.worst.margin) mv.worst = { margin, pos: P.position.toArray(), floor: f.y, state: P.state, t: G.time };
  };
  G.events.on('respawn', () => mv.respawns++);
  // which surfaces did the footsteps land on?
  mv.surfaces = {};
  const fs0 = G.audio.footstep.bind(G.audio);
  G.audio.footstep = (surface, speed) => { mv.surfaces[surface] = (mv.surfaces[surface] || 0) + 1; return fs0(surface, speed); };
  const sens = () => TUNING.player.mouseSensitivity * (G.settings.sensitivity ?? 1);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  mv.p = () => g.player();
  mv.run = (n, dt = mv.dt) => { g.step(n, dt); return g.player(); };
  // turn to a yaw (and pitch) with the mouse
  mv.face = (yaw, pitch = P.pitch) => { g.mouse(-wrap(yaw - P.yaw) / sens(), -(pitch - P.pitch) / sens()); mv.run(1); };
  mv.keys = (codes, down) => { for (const c of codes) g.key(c, down); };
  // walk (or sprint) to a point, steering with the mouse every few frames
  mv.walkTo = (x, z, { sprint = false, tol = 0.25, max = 30, chunk = 5 } = {}) => {
    mv.keys(sprint ? ['KeyW', 'ShiftLeft'] : ['KeyW'], true);
    const t1 = G.time; let ok = false;
    while (G.time - t1 < max) {
      const dx = x - P.position.x, dz = z - P.position.z, d = Math.hypot(dx, dz);
      if (d < tol) { ok = true; break; }
      g.mouse(-wrap(Math.atan2(-dx, -dz) - P.yaw) / sens(), 0);
      mv.run(d < 0.6 ? 1 : chunk);
    }
    mv.keys(['KeyW', 'ShiftLeft'], false);
    mv.run(20);
    return { ok, p: g.player(), secs: +(G.time - t1).toFixed(2) };
  };
  // run single frames until cond() is true (or max seconds)
  mv.until = (cond, max = 10, dt = mv.dt) => { const t1 = G.time; while (G.time - t1 < max) { if (cond()) return true; G.update(dt); } return cond(); };
});

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); };
const ev = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { if (!shotDir) return; fs.mkdirSync(shotDir, { recursive: true }); const u = await ev(() => window.__game.shot()); fs.writeFileSync(path.join(shotDir, `move-${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };

try {
  // A new game starts in the Kursaal: this course is in the great hall, so go there first.
  await ev(() => { window.__game.go('greatHall'); window.__game.play(); });

  // 1. walk 20 m north from the start (it is a straight line: over the coping and down the
  //    steps into the pool, which is dry or wet depending on the water system)
  let r = await ev(() => {
    const g = window.__game, mv = window.__mv, G = g.game, P = G.player;
    const z0 = P.position.z, t1 = G.time;
    g.key('KeyW', true);
    mv.until(() => P.position.z <= z0 - 20, 15);
    g.key('KeyW', false); mv.run(30);
    return { dz: +(z0 - P.position.z).toFixed(2), secs: +(G.time - t1).toFixed(2), p: g.player() };
  });
  check('walk 20 m north', r.dz >= 20, `moved ${r.dz} m in ${r.secs} s, now at ${r.p.pos} (${r.p.state})`);

  // 2. back out of the pool over the shallow-end steps
  r = await ev(() => { const mv = window.__mv; mv.walkTo(0, 12.0, { max: 15 }); return mv.walkTo(0, 21.0, { max: 10 }); });
  check('walk out of the pool by the steps', r.ok && Math.abs(r.p.pos[1]) < 0.06, `at ${r.p.pos} after ${r.secs} s`);

  // 3. the west staircase to the gallery (walked as a ramp: no bumps). The south door stands open
  //    into the hall, so the walk goes round its leaf before turning along the south wall.
  r = await ev(() => { const mv = window.__mv; mv.walkTo(-2.6, 19.6, { max: 10 }); mv.walkTo(-14.9, 21.0, { max: 15 }); return mv.walkTo(-14.9, 11.6, { max: 10 }); });
  check('climb the west staircase', r.ok && Math.abs(r.p.pos[1] - 5) < 0.06, `feet at y ${r.p.pos[1]} at ${r.p.pos} after ${r.secs} s`);

  // 4. along the gallery to the south end, then over the railing onto the south ledge
  r = await ev(() => {
    const g = window.__game, mv = window.__mv, P = g.game.player;
    mv.walkTo(-11.6, 11.6); mv.walkTo(-11.6, 21.3);
    mv.face(-Math.PI / 2, 0);                   // east, toward the railing
    g.key('KeyW', true); mv.run(60); g.key('KeyW', false);
    const before = g.player();
    g.key('Space', true); mv.run(1); g.key('Space', false);
    const climbing = P.state;
    mv.until(() => P.state !== 'climb', 3);
    mv.run(10);
    return { before, climbing, after: g.player(), ev: mv.events.filter((e) => e.ev === 'climb').slice(-1)[0] };
  });
  check('vault the gallery railing onto the ledge', r.climbing === 'climb' && r.ev && r.ev.d.kind === 'vault' && r.after.pos[0] > -8.9 && Math.abs(r.after.pos[1] - 5) < 0.06,
    `blocked at x ${r.before.pos[0]}, ${r.ev ? r.ev.d.kind : 'no climb'}, now at ${r.after.pos}`);
  await shot('ledge');

  // 5. sprint-jump the 3.2 m gap between the ledges (x -1.6 .. 1.6)
  r = await ev(() => {
    const g = window.__game, mv = window.__mv, G = g.game, P = G.player;
    mv.walkTo(-8.2, 21.35, { tol: 0.15 }); mv.face(-Math.PI / 2, 0);
    g.key('KeyW', true); g.key('ShiftLeft', true);
    mv.until(() => P.position.x >= -1.75, 5);
    const take = g.player();
    g.key('Space', true);
    G.update(mv.dt); G.update(mv.dt);
    let apex = -1e9;
    mv.until(() => { apex = Math.max(apex, P.position.y); return P.grounded && P.state === 'walk'; }, 3);
    g.key('Space', false); g.key('KeyW', false); g.key('ShiftLeft', false);
    mv.run(20);
    return { take, apex: +(apex - take.pos[1]).toFixed(3), land: g.player() };
  });
  check('sprint-jump the 3.2 m gallery gap', r.land.pos[0] > 1.6 && Math.abs(r.land.pos[1] - 5) < 0.06,
    `took off at x ${r.take.pos[0]} at ${Math.hypot(r.take.vel[0], r.take.vel[2]).toFixed(2)} m/s, rose ${r.apex} m, landed at ${r.land.pos}`);
  await shot('gap');

  // 5b. jump too early from the west ledge: fall short of the far ledge and pull up onto it
  r = await ev(() => {
    const g = window.__game, mv = window.__mv, G = g.game, P = G.player;
    g.teleport(-7.5, 5.02, 21.35, -Math.PI / 2, 0); mv.run(5);
    const n = mv.events.length;
    g.key('KeyW', true); g.key('ShiftLeft', true);
    // a full jump (Space held to the top) taken a metre too early comes down about 0.4 m short
    mv.until(() => P.position.x >= -2.7, 5);
    const take = g.player();
    g.key('Space', true); G.update(mv.dt); g.key('ShiftLeft', false);
    mv.until(() => P.velocity.y <= 0, 1); g.key('Space', false);
    let lowest = 1e9;
    mv.until(() => { lowest = Math.min(lowest, P.position.y); return P.state === 'climb'; }, 2);
    const grabbed = P.state === 'climb';
    mv.until(() => P.state !== 'climb', 3);
    g.key('KeyW', false); mv.run(20);
    const climb = mv.events.slice(n).find((e) => e.ev === 'climb');
    return { take, grabbed, lowest: +lowest.toFixed(2), kind: climb ? climb.d.kind : null, end: g.player() };
  });
  check('fall short of the gap and pull up onto the ledge', r.grabbed && r.kind === 'mantle' && r.end.pos[0] > 1.6 && Math.abs(r.end.pos[1] - 5) < 0.06,
    `took off at x ${r.take.pos[0]}, sank to y ${r.lowest}, ${r.kind || 'no climb'}, ended at ${r.end.pos}`);

  // 6. walk off the east ledge: a 5 m drop to the hall floor. Start on the ledge whatever
  //    happened in the check before, so one failure does not cause a second one.
  r = await ev(() => {
    const g = window.__game, mv = window.__mv;
    g.teleport(3.0, 5.02, 21.35, Math.PI, 0); mv.run(5);
    const n = mv.events.length;
    // the target is on the hall floor, past the edge, so walkTo cannot stop in mid-air
    mv.walkTo(4.5, 18.4, { max: 8 }); mv.until(() => g.game.player.grounded, 3);
    const land = mv.events.slice(n).filter((e) => e.ev === 'land').pop();
    return { p: mv.p(), impact: land ? land.d : null };
  });
  check('drop 5 m from the ledge', Math.abs(r.p.pos[1]) < 0.06 && r.impact !== null && r.impact > 0.8, `landed (impact ${r.impact}) at ${r.p.pos}`);

  // 7. across the hall to the dais, mantle onto the hot basin rim (0.55 m above the dais)
  r = await ev(() => {
    const g = window.__game, mv = window.__mv, P = g.game.player;
    // Through the east arcade in the middle of a bay (the columns stand on tiled pedestals, 1 m
    // square and 0.45 m tall: walked round, not stepped over), then along the north end of the
    // pool to the foot of the dais.
    mv.walkTo(12, 19); mv.walkTo(12, -11.0, { sprint: true }); mv.walkTo(7.4, -11.0, { sprint: true });
    mv.walkTo(7.4, -13.8); mv.walkTo(1.0, -13.8, { sprint: true });
    mv.face(0, 0);
    g.key('KeyW', true); mv.run(90); g.key('KeyW', false); mv.run(5);
    const before = g.player();
    g.key('Space', true); mv.run(1); g.key('Space', false);
    const climbing = P.state;
    mv.until(() => P.state !== 'climb', 3); mv.run(30);
    return { before, climbing, after: g.player() };
  });
  check('mantle onto the hot basin rim', r.climbing === 'climb' && Math.abs(r.after.pos[1] - 1.0) < 0.06 && r.after.pos[2] < -16.85,
    `from the dais at ${r.before.pos} to ${r.after.pos}`);
  await shot('basin');

  // 8. swimming in the great pool. If the water system is not built yet, stand-in water (the
  //    pool's rectangle, filled to its full level) answers water.query.
  r = await ev(() => {
    const g = window.__game, mv = window.__mv, G = g.game, P = G.player;
    let fake = false;
    if (!G.water.query(0, -1, 0)) {
      const d = G.world.waters.find((w) => w.id === 'greatPool');
      const level = d.fullLevel;
      G.water.query = (x, y, z) => {
        if (x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) return null;
        const floorY = -1.2 + (-2.4 + 1.2) * (d.z1 - z) / (d.z1 - d.z0);
        return { id: d.id, surfaceY: level, floorY, depth: level - y, warm: false, current: [0, 0] };
      };
      fake = true;
    }
    // The real pool starts half empty (the valve puzzle fills it): fill it at once for the swim test.
    if (!fake) { const d = G.world.waters.find((w) => w.id === 'greatPool'); G.water.setLevel('greatPool', d.fullLevel, 0); G.water.update(0); }
    const out = { fake };
    g.teleport(-6.7, 0.05, -6, -Math.PI / 2, 0);   // on the west deck, facing east over the pool
    mv.run(5);
    const n0 = mv.events.length;
    g.key('KeyW', true); mv.until(() => P.state === 'swim', 4); g.key('KeyW', false);
    out.entered = P.state;
    mv.run(240);   // 4 s of floating
    const eye = G.camera.position.y, surf = G.water.query(P.position.x, P.position.y, P.position.z).surfaceY;
    out.float = { eyeAbove: +(eye - surf).toFixed(3), state: P.state };
    // dive: look down and swim
    mv.face(-Math.PI / 2, -1.2);
    g.key('KeyW', true); mv.run(150); g.key('KeyW', false);
    const q = G.water.query(P.position.x, P.position.y, P.position.z);
    out.dive = { feetAboveFloor: +(P.position.y - q.floorY).toFixed(2), breath: +P.breath.toFixed(3), under: P.motor.eyeUnder };
    // let go: float back up
    mv.face(-Math.PI / 2, 0); mv.run(300);
    out.back = { eyeAbove: +(G.camera.position.y - surf).toFixed(3), breath: +P.breath.toFixed(3) };
    // swim west to the edge and climb out
    mv.face(Math.PI / 2, 0);
    g.key('KeyW', true); mv.until(() => P.state === 'climb', 8);
    out.climb = P.state;
    g.key('KeyW', false);
    mv.until(() => P.state !== 'climb', 3); mv.run(20);
    out.out = g.player();
    out.splashes = mv.events.length - n0;
    return out;
  });
  check('fall into the pool and swim', r.entered === 'swim', `${r.fake ? 'stand-in water' : 'real water'}; state after entering: ${r.entered}`);
  check('float with the eyes just above water', r.float.state === 'swim' && r.float.eyeAbove > 0 && r.float.eyeAbove < 0.3, `eyes ${r.float.eyeAbove} m above the surface`);
  check('dive to the pool floor (breath runs down)', r.dive.feetAboveFloor < 0.5 && r.dive.breath < 1 && r.dive.under, `feet ${r.dive.feetAboveFloor} m above the floor, breath ${r.dive.breath}`);
  check('float back up and breathe', r.back.eyeAbove > 0 && r.back.eyeAbove < 0.3, `eyes ${r.back.eyeAbove} m above the surface, breath ${r.back.breath}`);
  check('climb out over the coping', r.climb === 'climb' && r.out.pos[0] < -6.0 && Math.abs(r.out.pos[1] - 0.045) < 0.06, `now at ${r.out.pos} (${r.out.state})`);
  await shot('poolside');

  // 9. the same at 30 frames per second: stairs, a 10 m fall, sprinting into a wall
  r = await ev(() => {
    const g = window.__game, mv = window.__mv, G = g.game, P = G.player, dt = 1 / 30;
    const out = {};
    g.teleport(14.9, 0.05, 21.0, 0, 0);
    g.key('KeyW', true); g.key('ShiftLeft', true); mv.until(() => P.position.z < 11.8, 6, dt); g.key('KeyW', false); g.key('ShiftLeft', false);
    for (let i = 0; i < 10; i++) G.update(dt);
    out.stairs = g.player();
    g.teleport(0, 10, 17, 0, 0);
    mv.until(() => P.grounded, 4, dt); for (let i = 0; i < 10; i++) G.update(dt);
    out.fall = g.player();
    g.teleport(-12, 0.05, 3, Math.PI / 2, 0);    // west, toward the outer wall at x -16 (clear of benches)
    g.key('KeyW', true); g.key('ShiftLeft', true); for (let i = 0; i < 90; i++) G.update(dt); g.key('KeyW', false); g.key('ShiftLeft', false);
    out.wall = g.player();
    return out;
  });
  check('30 fps: sprint up the east staircase', Math.abs(r.stairs.pos[1] - 5) < 0.06, `feet at ${r.stairs.pos}`);
  check('30 fps: 10 m fall lands on the floor', Math.abs(r.fall.pos[1]) < 0.02 && r.fall.grounded, `feet at ${r.fall.pos}`);
  check('30 fps: sprint into a wall stays outside it', r.wall.pos[0] >= -16.0 + 0.29 && r.wall.pos[0] < -15.6 && r.wall.embed < 0.02, `center x ${r.wall.pos[0]} (wall face at -16.0), embedded ${r.wall.embed} m`);

  // 10. the real input path: browser key events, a refused pointer lock with drag-to-look, Esc
  await ev(() => { window.__game.teleport(0, 0.05, 19.4, 0, 0); window.__game.step(5); });
  await page.keyboard.down('KeyW');
  r = await ev(() => { const g = window.__game; const z0 = g.game.player.position.z; g.step(60); return { dz: +(z0 - g.game.player.position.z).toFixed(2) }; });
  await page.keyboard.up('KeyW');
  check('browser key events move the player', r.dz > 2.5, `W held for 1 s: moved ${r.dz} m north`);
  r = await ev(async () => {
    const g = window.__game, G = g.game, I = G.player.input, cv = G.canvas;
    cv.requestPointerLock = () => Promise.reject(new DOMException('not allowed here', 'SecurityError'));
    I.lock();
    await new Promise((res) => setTimeout(res, 20));
    const yaw0 = G.player.yaw;
    cv.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, buttons: 1 }));
    document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, movementX: 200, movementY: 0 }));
    g.step(1);
    window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 0, movementX: 200, movementY: 0 }));
    g.step(1);
    return { failed: I.lockFailed, turned: +(G.player.yaw - yaw0).toFixed(4), errors: g.errors.length };
  });
  check('pointer lock refused: drag to look works', r.failed && r.turned < -0.3 && r.turned > -0.5 && r.errors === 0, `lock refused: ${r.failed}, turned ${r.turned} rad by dragging (and not after letting go), page errors ${r.errors}`);
  await page.keyboard.press('Escape');
  r = await ev(() => { const G = window.__game.game; const paused = G.paused; G.pause(false); return { paused, after: G.paused }; });
  check('Esc pauses the game', r.paused === true && r.after === false, `paused after Esc: ${r.paused}, resumed: ${!r.after}`);

  // 10b. E on the real keyboard: stand at the lamp switch by the south door, look at it, press
  //      E. The press goes through the browser, the player's input and its update ('interact'),
  //      and the play layer must switch the lamps.
  r = await ev(() => {
    const g = window.__game, G = g.game, PL = G.play;
    g.play();
    const s = [-8.49, 1.38, 19.25], feet = [-7.0, 0, 19.25];
    const dx = s[0] - feet[0], dz = s[2] - feet[2], dy = s[1] - (feet[1] + 1.62);
    g.teleport(feet[0], feet[1], feet[2], Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    g.step(3);
    return { focus: PL.focus ? PL.focus.id : null, on: !!PL.state.flag('greatHall.lampsOn') };
  });
  await page.keyboard.down('KeyE');
  await ev(() => window.__game.step(1));
  await page.keyboard.up('KeyE');
  const lampsAfter = await ev(() => {
    const g = window.__game, G = g.game;
    g.step(60);
    return { on: !!G.play.state.flag('greatHall.lampsOn'), lit: [...G.lamps.known].filter((l) => l.level > 0).length };
  });
  check('a real E key press at the lamp switch toggles it', r.focus === 'greatHall.lampSwitch' && lampsAfter.on === !r.on && (lampsAfter.on ? lampsAfter.lit > 0 : true),
    `aimed at ${r.focus}; lamps on before ${r.on}, after ${lampsAfter.on} (${lampsAfter.lit} lamps lit 1 s later)`);

  // 11. what it costs: player update time per frame while sprinting through the hall
  r = await ev(() => {
    const g = window.__game, G = g.game, P = G.player;
    g.teleport(0, 0.05, 19.4, Math.PI / 2, 0); g.key('KeyW', true); g.key('ShiftLeft', true);
    const t = performance.now(); for (let i = 0; i < 300; i++) P.update(1 / 60); const ms = (performance.now() - t) / 300;
    g.key('KeyW', false); g.key('ShiftLeft', false); g.step(10);
    return { ms: +ms.toFixed(3), surfaces: window.__mv.surfaces };
  });
  check('player update is cheap', r.ms < 1.0, `${r.ms} ms per frame (software rendering machine)`);
  // The hall's floors are terrazzo, its stairs and copings marble ('floorStone' is only what the
  // player hears when nothing is found under the feet). Names are plain material names: no
  // decals (a puddle is a film on the floor) and no '|ns' or 'inst:' left in them.
  check('footsteps know the surface', ['terrazzo', 'marble'].every((k) => r.surfaces[k] > 0) && !Object.keys(r.surfaces).some((k) => /decal|ivy|\||:/.test(k)), JSON.stringify(r.surfaces));

  const w = await ev(() => ({ worst: window.__mv.worst, climb: window.__mv.worstClimb, climbFrames: window.__mv.climbFrames || 0, frames: window.__mv.frames, respawns: window.__mv.respawns }));
  check('feet never below the floor (every frame)', w.worst.margin >= 0, `worst margin ${(+w.worst.margin).toFixed(4)} m at ${w.worst.pos} (${w.worst.state}) over ${w.frames} frames`);
  check('climbs never sink into the floor or a wall', w.climbFrames > 20 && w.climb.margin >= 0 && w.climb.embed < 0.02,
    `${w.climbFrames} climb frames: worst floor margin ${(+w.climb.margin).toFixed(4)} m (${w.climb.kind} at ${w.climb.pos}), deepest overlap ${(+w.climb.embed).toFixed(4)} m (${w.climb.embedKind || '-'} at ${w.climb.embedPos || '-'})`);
  check('never put back at the start', w.respawns === 0, `${w.respawns} respawns`);
} catch (e) {
  check('script ran to the end', false, String(e && e.stack || e).slice(0, 400));
}
check('console clean', logs.length === 0, logs.slice(0, 5).join(' | ') || 'no errors or warnings');

// ------------------------------------------------------------------ report
const wName = Math.max(...results.map((r) => r.name.length));
console.log(`\nMovement test (${q} quality, port ${port}, ${((Date.now() - t0) / 1000).toFixed(0)} s)\n`);
console.log(`${'check'.padEnd(wName)}  result  detail`);
console.log(`${'-'.repeat(wName)}  ------  ${'-'.repeat(40)}`);
for (const r of results) console.log(`${r.name.padEnd(wName)}  ${r.ok ? 'PASS  ' : 'FAIL  '}  ${r.detail}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
