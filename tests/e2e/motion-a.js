// Browser test of things that move: cloth, hanging lamps, the wind; in the Great Hall, then the Kursaal.
//   node tests/e2e/motion-a.js [--port 8660] [--q medium] [--shots shots/motion]
// The run:
//   1. the kit's moving things are there, and the hall's baked light still loads
//   2. walk through the arcade curtain: it parts round you (displacement), then falls back
//   3. a ball thrown at a gallery lamp: the lamp swings, its real light swings with it, it settles
//   4. far away, the entrance banner sways in its shader (no simulation), from the zone's wind
//   5. the Kursaal: its velvet curtains, chandeliers, fly ropes and sandbags are there; walking
//      through the house curtain on the stage parts it; a chandelier and the ropes swing (pictures)
//   6. what it costs: JavaScript time per frame for all of this, draw calls and triangles at the
//      bookmarks, no new shader programs when things wake, and a clean console
// Fails (exit code 1) on any broken step and on any console error or warning.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8660)), q = arg('q', 'medium'), shotDir = arg('shots', null);
const W = Number(arg('w', shotDir ? 960 : 640)), H = Number(arg('h', shotDir ? 540 : 360));
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const T = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { if (!shotDir) return; const u = await T(() => window.__game.shot()); fs.writeFileSync(path.resolve(root, shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64')); };
const f2 = (a) => a.map((v) => v.toFixed(2)).join(', ');

await T(() => {
  const g = window.__game, G = g.game, M = G.motion;
  const t = (window.__t = { sounds: [] });
  if (G.audio && G.audio.play) { const p0 = G.audio.play.bind(G.audio); G.audio.play = (n, o) => { t.sounds.push(n); return p0(n, o); }; }
  t.sway = M.sway;
  t.curtain = M.cloth('greatHall.arcadeCurtain'); t.banner = M.cloth('greatHall.entranceBanner');
  // run s seconds, calling f each frame; the JavaScript time of the motion update is collected
  t.ms = [];
  t.run = (s, f) => { for (let i = 0; i < Math.round(s * 60); i++) { G.update(1 / 60); t.ms.push(M.lastMs); if (f) f(i); } G.render(); };
});

// A new game starts in the Kursaal; the first part of this test is the Great Hall's.
await T(() => __game.go('greatHall'));

// 1. what is there (the hall's own: the Kursaal has moving things too, see 5.)
const reg = await T(() => {
  const G = __game.game, M = G.motion, hs = M.hangs.filter((h) => h.zone.name === 'greatHall');
  return { cloths: M.cloths.map((c) => c.clothId), hangs: hs.length, lamps: hs.filter((h) => h.lamps.length).length, baked: !!(G.lightmaps && G.lightmaps.active), drafts: G.world.zones.get('greatHall').wind.drafts.length };
});
check(reg.cloths.includes('greatHall.arcadeCurtain') && reg.cloths.includes('greatHall.entranceBanner'), 'the arcade curtain and the entrance banner are there', reg.cloths.join());
check(reg.hangs === 17 && reg.lamps === 17, '14 gallery lamps and 3 chandeliers hang free', `${reg.hangs} hanging, ${reg.lamps} with lamps`);
check(reg.drafts >= 10, 'the hall has its drafts', String(reg.drafts));
check(reg.baked, 'the baked light still loads (nothing still was changed)');
// The baths are seen through the open south door; the game builds their shaders while loading
// (warmup.js), which tests skip, so they are built here, before counting.
await T(() => { __game.play(); __game.teleport(0, 0, 19.4, 0, 0); __t.run(1); { const G = __game.game, f = G.freeCam; __game.look([0, 1.6, 19.4], [0, 1.4, 30], 70); __game.step(1); G.freeCam = f; __game.step(1); } });
const programs0 = await T(() => __game.info().programs);
await T(() => { __t.prog0 = new Set(__game.game.renderer.info.programs.map((p) => p.cacheKey)); });

// 2. walk through the curtain, from the nave into the west aisle (west is yaw PI/2)
await T(() => { __game.teleport(-6.8, 0, 16.5, Math.PI / 2, 0); __t.run(1.5); });
const c0 = await T(() => ({ d: __t.curtain.sim.displacement(), sim: __t.curtain.simulated }));
check(c0.sim, 'near and in view: the curtain is simulated');
const walk = await T(() => {
  const c = __t.curtain, r = { most: 0, mostAt: 0 };
  __game.key('KeyW', true);
  __t.run(2.4, (i) => { const d = c.sim.displacement(); if (d > r.most) { r.most = d; r.mostAt = i / 60; } });
  __game.key('KeyW', false);
  r.x = __game.game.player.position.x; r.sounds = __t.sounds.filter((s) => s === 'clothRustle').length;
  return r;
});
check(walk.x < -10.5, 'the player walked through it (nothing holds you back)', `x = ${walk.x.toFixed(2)}`);
check(walk.most > 0.4, 'it parted round the body', `moved up to ${walk.most.toFixed(2)} m (at ${walk.mostAt.toFixed(2)} s)`);
check(walk.sounds > 0, 'and rustled', `${walk.sounds} rustles`);
// a picture of it swinging back, from the nave
await T(() => { __game.look([-5.4, 1.6, 13.2], [-9, 1.3, 16.9], 60); __t.run(0.25); });
await shot('curtain-sway');
const back = await T(() => { const c = __t.curtain, r = []; for (let k = 0; k < 6; k++) { __t.run(1); r.push(+c.sim.displacement(true).toFixed(3)); } return { r, max: c.sim.displacement() }; });
check(back.r[back.r.length - 1] < 0.04, 'and fell back to where it hangs', `on average ${back.r.join(' -> ')} m from it (a fold or two may fall the other way: at most ${back.max.toFixed(2)} m)`);

// 3. a ball thrown at a gallery lamp (lit: its real light must go with it)
await T(() => { __game.game.lamps.set('greatHall', 'main', true, { instant: true }); __t.run(0.5); });
const lampId = 'greatHall.galleryLampE3';
const pick = await T(() => {
  const G = __game.game, P = G.play, c = P.carryables.find((x) => x.id === 'greatHall.rubberBall');
  __game.play(); __game.teleport(c.body.pos.x + 0.9, 0, c.body.pos.z, Math.PI / 2, -0.9); __t.run(0.4);
  G.events.emit('interact'); __t.run(0.2);
  return P.carried ? P.carried.id : null;
});
check(pick === 'greatHall.rubberBall', 'picked up the rubber ball', String(pick));
const hit = await T((id) => {
  const G = __game.game, M = G.motion, P = G.play, h = M.hanging(id), a = h.def.anchor, e = h.end([0, 0, 0]);
  const L = G.lamps, lamp = h.lamps[0].l, rest = lamp.pos.clone();
  // stand below and in front of the lamp, look at it, throw; the throw is then aimed exactly
  // (a ballistic arc onto the globe, a quarter second long) so the test does not depend on aim
  __game.teleport(a[0] - 0.4, 0, a[2] + 2.4, 0, 0.5); __t.run(0.3);
  const c = P.carried, b = c.body; P.throw();
  const tau = 0.28, gz = 14 * (b.gravityScale ?? 1);
  const vx = (e[0] - b.pos.x) / tau, vz = (e[2] - b.pos.z) / tau, vy = (e[1] - b.pos.y) / tau + 0.5 * gz * tau;
  G.physics.release(b, vx, vy, vz);
  const r = { most: 0, light: 0, follows: true, settle: -1, hits: 0 };
  __t.run(4, (i) => {
    r.most = Math.max(r.most, h.offset());
    // the real light given to this lamp sits where the lamp is now
    const li = L.lights.find((x) => x.intensity > 0 && x.position.distanceTo(lamp.pos) < 1e-4);
    if (h.offset() > 0.02 && !li) r.follows = false;
    r.light = Math.max(r.light, lamp.pos.distanceTo(rest));
  });
  r.hits = h.hits || 0; r.creaks = __t.sounds.filter((s) => s === 'swingCreak').length;
  return r;
}, lampId);
check(hit.hits > 0, 'the ball hit the lamp', `${hit.hits} hit(s)`);
check(hit.most > 0.08, 'the lamp swung', `up to ${hit.most.toFixed(3)} m out`);
check(hit.light > 0.08 && hit.follows, 'its light swung with it', `the light moved up to ${hit.light.toFixed(3)} m and stayed on the globe`);
check(hit.creaks > 0, 'its cord creaked', `${hit.creaks} creaks`);
// a picture of the lamp mid-swing: knock it again and look up at it
await T((id) => { const M = __game.game.motion, h = M.hanging(id), a = h.def.anchor; h.push(0.9 * h.mass, 0, 0.5 * h.mass); __game.look([a[0] - 3.2, 1.9, a[2] + 3.4], [a[0], a[1] - 0.9, a[2]], 60); __t.run(0.35); }, lampId);
await shot('lamp-swing');
const settle = await T((id) => { const h = __game.game.motion.hanging(id); const r = []; for (let k = 0; k < 6; k++) { __t.run(5); r.push(+h.offset().toFixed(4)); } return { r, asleep: h.asleep }; }, lampId);
check(settle.r[settle.r.length - 1] < 0.01, 'and settled', settle.r.join(' -> ') + ' m' + (settle.asleep ? ', at rest' : ''));

// 4. far away, the banner sways in its shader from the wind (and is not simulated)
const far = await T(() => {
  const G = __game.game, b = __t.banner;
  __game.look([0, 1.7, 9], [0, 3.9, 21.5], 50); __t.run(2);
  const u = b.material.userData, W = u.uClothW.value, K = u.uClothK.value;
  const r = { sim: b.simulated, blend: K.w, wind: Math.hypot(W.x, W.z), shift: 0 };
  // where the shader puts its lowest corner now and a second later (same formula as the GLSL)
  const rest = b.geometry.attributes.hsRest.array; let lo = 0; for (let i = 0; i < b.sim.n; i++) if (b.sim.alive[i] && rest[i * 4 + 3] > rest[lo * 4 + 3]) lo = i;
  const at = () => { const o = [0, 0, 0]; __t.sway(rest[lo * 4], rest[lo * 4 + 2], rest[lo * 4 + 3], W, { lean: K.x, flutter: K.y, time: K.z }, o); return o; };
  const a = at(); __t.run(1); const c = at();
  r.offset = Math.hypot(...a); r.shift = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
  return r;
});
check(!far.sim && far.blend === 1, 'the far banner is not simulated: it sways in the shader', `blend ${far.blend}`);
check(far.wind > 0.02 && far.offset > 0.005 && far.shift > 0.001, 'the wind leans it and it moves', `wind ${far.wind.toFixed(3)} m/s, hem out ${(far.offset * 100).toFixed(1)} cm, moved ${(far.shift * 100).toFixed(2)} cm in a second`);
await T(() => { __game.look([0, 1.7, 13.5], [0, 3.9, 21.5], 50); __t.run(0.1); });
await shot('banner-far');
// coming near, it is simulated from where the shader had it: no jump
const hand = await T(() => {
  const b = __t.banner, u = b.material.userData, K = u.uClothK.value, W = u.uClothW.value, rest = b.geometry.attributes.hsRest.array;
  __game.look([0, 2.6, 17.5], [0, 3.9, 21.5], 50); __t.run(1 / 60);
  // the shader's shape at that moment, against where the simulation started
  let worst = 0; const o = [0, 0, 0];
  for (let i = 0; i < b.sim.n; i++) { if (!b.sim.alive[i]) continue; __t.sway(rest[i * 4], rest[i * 4 + 2], rest[i * 4 + 3], W, { lean: K.x, flutter: K.y, time: K.z - 1 / 60 }, o); worst = Math.max(worst, Math.hypot(b.sim.pos[i * 3] - rest[i * 4] - o[0], b.sim.pos[i * 3 + 1] - rest[i * 4 + 1] - o[1], b.sim.pos[i * 3 + 2] - rest[i * 4 + 2] - o[2])); }
  return { sim: b.simulated, worst };
});
check(hand.sim && hand.worst < 0.05, 'near, the banner is simulated, starting where the shader had it', `largest gap ${(hand.worst * 100).toFixed(1)} cm after one step`);

const programsHall = await T(() => __game.info().programs);
if (programsHall !== programs0) console.log('      new in the hall: ' + (await T(() => __game.game.renderer.info.programs.filter((p) => !__t.prog0.has(p.cacheKey)).map((p) => p.name + ' ' + p.cacheKey.slice(0, 200)).join('\n      '))));
// 5. the Kursaal (all its lamps on first: switching them on is the lamps' business, not this test's)
await T(() => { __game.go('kursaal'); __game.game.lamps.set('kursaal', null, true, { instant: true }); __t.run(0.5); for (const m of __game.marks('kursaal')) { __game.mark('kursaal', m); __game.step(1); } });
const programsK0 = await T(() => __game.info().programs);
await T(() => { __t.progK = new Set(__game.game.renderer.info.programs.map((p) => p.cacheKey)); });
const kreg = await T(() => {
  const G = __game.game, M = G.motion, mine = (x) => x.zone.name === 'kursaal';
  const cl = M.cloths.filter(mine), hs = M.hangs.filter(mine);
  return { cloths: cl.map((c) => c.clothId.split('.')[1]), hangs: hs.map((h) => `${h.id.split('.')[1]}:${h.def.kind}${h.lamps.length ? '+lamp' : ''}`), drafts: G.world.zones.get('kursaal').wind.drafts.length };
});
check(['boxCurtainsW0', 'boxCurtainsW1', 'boxCurtainsE0', 'boxCurtainsE1', 'boxCurtainsE1Torn', 'houseCurtainW', 'houseCurtainE'].every((c) => kreg.cloths.includes(c)), 'the box curtains (a cloth per row of boxes, one torn) and the house curtains are cloth', kreg.cloths.join(' '));
check(kreg.hangs.filter((h) => h.endsWith('chandelier+lamp')).length === 3 && kreg.hangs.filter((h) => /rope|sandbag/.test(h)).length === 5, 'three chandeliers hang with their lamps; ropes and sandbags in the fly tower', kreg.hangs.join(' '));
check(kreg.drafts >= 5, 'the Kursaal has its drafts (doors, smoke vents)', String(kreg.drafts));
// walk across the stage, just behind the arch, into the gathered west house curtain
const kw = await T(() => {
  const G = __game.game, c = G.motion.cloth('kursaal.houseCurtainW'), r = { most: 0 };
  __game.play(); __game.teleport(-3.2, 0.6, -113.4, Math.PI / 2, 0); __t.run(1);
  r.sim = c.simulated;
  __game.key('KeyW', true);
  __t.run(1.6, () => { r.most = Math.max(r.most, c.sim.displacement()); });
  __game.key('KeyW', false);
  r.x = G.player.position.x;
  return r;
});
check(kw.sim && kw.most > 0.2, 'on the stage the house curtain is simulated and parts round you', `moved up to ${kw.most.toFixed(2)} m (you reached x = ${kw.x.toFixed(2)})`);
// the curtains from the stalls (a swimmer's eye, just above the water), the hall's lamps on
await T(() => { __game.look([1.5, 0.3, -101.5], [8.5, 6.2, -110.2], 60); __t.run(1); });
await shot('kursaal-curtains');
// a foyer chandelier knocked (as by a ball) swings, slowly, its light with it
const kc = await T(() => {
  const G = __game.game, M = G.motion, h = M.hanging('kursaal.chandelierW'), a = h.def.anchor, lamp = h.lamps[0].l, rest = lamp.pos.clone();
  G.lamps.set('kursaal', 'chandeliers', true, { instant: true });
  h.push(0.7 * h.mass, 0, 0.4 * h.mass);
  const m = G.world.zones.get('kursaal').marks.stair;      // from the top of the stair, across the foyer
  __game.look(m.pos, [a[0], a[1] - 2.4, a[2]], 50);
  const r = { most: 0, light: 0 };
  __t.run(0.6, () => { r.most = Math.max(r.most, h.offset()); r.light = Math.max(r.light, lamp.pos.distanceTo(rest)); });
  return r;
});
await shot('kursaal-chandelier-swing');
check(kc.most > 0.05 && kc.light > 0.05, 'a knocked chandelier swings, its light with it', `out ${kc.most.toFixed(3)} m, light moved ${kc.light.toFixed(3)} m`);
// the fly ropes and sandbags: knocked, from the stage looking up into the tower
const kr = await T(() => {
  const M = __game.game.motion, hs = M.hangs.filter((h) => /flyRope|sandbag/.test(h.id));
  for (const h of hs) h.push(0.8 * h.mass, 0, -0.5 * h.mass);
  __game.look([11.8, 14 + 1.62, -116.5], [-1.5, 8.5, -121], 65);     // from the upper east fly gallery
  const r = { most: 0 };
  __t.run(1.2, () => { for (const h of hs) r.most = Math.max(r.most, h.offset()); });
  return r;
});
await shot('kursaal-fly-ropes');
check(kr.most > 0.1, 'the fly ropes and sandbags swing', `out up to ${kr.most.toFixed(2)} m`);
// what the Kursaal's moving things add at its bookmarks (draw calls with and without them)
const kviews = await T(() => {
  const out = {}, mo = __game.game.world.zones.get('kursaal').group.getObjectByName('motion');
  for (const m of __game.marks('kursaal')) {
    __game.mark('kursaal', m); __game.step(2); const a = __game.info();
    mo.visible = false; __game.step(1); const b = __game.info(); mo.visible = true;
    out[m] = [a.calls, a.tris, a.calls - b.calls];
  }
  return out;
});
console.log('      Kursaal views (calls, triangles, calls for moving things): ' + Object.entries(kviews).map(([k, v]) => `${k} ${v[0]}/${v[1]}/+${v[2]}`).join(', '));
const kadd = Math.max(...Object.values(kviews).map((v) => v[2]));
check(kadd <= 30, 'the Kursaal\'s moving things cost few draw calls', `at most ${kadd} more at a bookmark`);

// 6. what it costs
const cost = await T(() => {
  const ms = __t.ms.filter((x) => x !== undefined).sort((a, b) => a - b);
  return { mean: ms.reduce((s, x) => s + x, 0) / ms.length, p95: ms[Math.floor(ms.length * 0.95)], n: ms.length };
});
const views = await T(() => {
  const out = {};
  for (const m of __game.marks('greatHall')) { __game.mark('greatHall', m); __game.step(3); const i = __game.info(); out[m] = [i.calls, i.tris]; }
  return out;
});
const calls = Math.max(...Object.values(views).map((v) => v[0])), tris = Math.max(...Object.values(views).map((v) => v[1]));
console.log('      views (calls, triangles): ' + Object.entries(views).map(([k, v]) => `${k} ${v[0]}/${v[1]}`).join(', '));
check(cost.mean < 1.0, 'JavaScript time of the motion update per frame', `mean ${cost.mean.toFixed(3)} ms, 95th percentile ${cost.p95.toFixed(3)} ms over ${cost.n} frames (q=${q})`);
if (q === 'medium') check(calls <= 300 && tris <= 600000, 'within the medium budget at every bookmark', `at most ${calls} draw calls, ${tris} triangles`);
const programs1 = await T(() => __game.info().programs);
check(programsHall === programs0 && programs1 === programsK0, 'no shader was built when things woke', `great hall ${programs0} -> ${programsHall}, Kursaal ${programsK0} -> ${programs1} programs`);
if (programs1 !== programsK0) console.log('      new: ' + (await T(() => __game.game.renderer.info.programs.filter((p) => !__t.progK.has(p.cacheKey)).map((p) => p.name + ' ' + p.cacheKey.slice(0, 300)).join('\n      '))));
for (const l of logs.slice(0, 20)) console.log(l.slice(0, 600));
check(!logs.length, 'console clean', logs.length + ' errors or warnings');

await browser.close(); server.kill();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
