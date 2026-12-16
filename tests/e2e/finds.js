// Browser test of the finds and the salvage baskets (src/world/zones/finds.play.js): every find
// of a loaded place lies there and can be taken, the basket sends up what is in the net bag, the
// flags the missions wait for are set, and the Deep's finds appear when their district is built.
//   node tests/e2e/finds.js [--port 9207] [--q medium]
// Fails (exit code 1) on any broken step or any console error or warning.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 9207)), q = arg('q', 'medium');
const W = 960, H = 540;

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const T = (fn, a) => page.evaluate(fn, a);

try {
  await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 300000 });
  check(await T(() => !!window.__game.ready), 'game loads');

  await T(async () => {
    const g = window.__game, G = g.game;
    const finds = await import('/src/game/finds.js');
    const t = (window.__t = { toasts: [], finds });
    const toast0 = G.ui.toast.bind(G.ui);
    G.ui.toast = (text, s) => { t.toasts.push(text); return toast0(text, s); };
    t.thing = (id) => G.play.things.find((x) => x.id === id);
    t.entry = (id) => G.salvage.finds.concat(G.salvage.baskets).find((e) => (e.f ? e.f.id : e.b.id) === id);
    g.step(3);
  });

  // ---------------------------------------------------------------- what lies where
  const laid = await T(() => ({
    finds: window.__game.game.salvage.finds.filter((e) => e.obj && e.thing && e.obj.visible).map((e) => e.f.id),
    baskets: window.__game.game.salvage.baskets.filter((e) => e.obj && e.thing).map((e) => e.b.id),
  }));
  const want = await T(() => window.__t.finds.GREAT_HALL.concat(window.__t.finds.KURSAAL));
  check(want.every((id) => laid.finds.includes(id)), 'the finds of the Great Hall and the Kursaal lie in their places', `${laid.finds.length} laid`);
  check(laid.baskets.includes('basket.greatHall') && laid.baskets.includes('basket.kursaal'), 'both places have their salvage basket', laid.baskets.join());

  // ---------------------------------------------------------------- every find can be aimed at
  // From a ring of eye places 1.1 m round each find (two heights), looking at it: the aim must
  // land on it from at least three of them, or a wall, a seat or a figure stands in the way.
  const reach = await T(async () => {
    const THREE = await import('three');
    const g = window.__game, G = g.game, t = window.__t, out = [];
    const all = t.finds.FINDS.map((f) => ({ id: f.id, zone: f.lies.zone })).concat(Object.values(t.finds.BASKETS).map((b) => ({ id: b.id, zone: b.at.zone })));
    for (const it of all) {
      g.mark(it.zone, g.marks(it.zone)[0]); g.step(3);
      const th = t.thing(it.id); if (!th) { out.push({ id: it.id, ok: -1 }); continue; }
      // the camera beside it, as the player's eyes would be: down in the Deep the district you are
      // in is the one your eyes are in
      g.look([th.pos.x + 1.1, th.pos.y + 1, th.pos.z], [th.pos.x, th.pos.y, th.pos.z]); g.step(2);
      let ok = 0;
      for (const h of [0.35, 1.0]) for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, eye = new THREE.Vector3(th.pos.x + Math.cos(a) * 1.1, th.pos.y + h, th.pos.z + Math.sin(a) * 1.1);
        const dir = new THREE.Vector3().subVectors(th.pos, eye).normalize();
        if (G.play._aim(eye, dir) === th) ok++;
      }
      out.push({ id: it.id, ok });
    }
    return out;
  });
  const blocked = reach.filter((r) => r.ok < 3);
  check(blocked.length === 0, 'every find and basket can be aimed at from near it', reach.map((r) => `${r.id.replace(/^find\./, '')} ${r.ok}/16`).join(', '));
  await T(() => { const g = window.__game; g.mark('greatHall', g.marks('greatHall')[0]); g.step(3); });

  // ---------------------------------------------------------------- take one, send it up
  const cup = 'find.greatHall.swimCup';
  const p0 = await T((id) => { const t = window.__t.thing(id), b = window.__t.thing('basket.greatHall'); return { take: t.prompt(), basket: b.prompt(), bag: window.__game.game.salvage.bag() }; }, cup);
  check(p0.take && /^Take the 1926 swimming cup$/.test(p0.take.text), 'the cup offers to be taken', p0.take && p0.take.text);
  check(/nothing to send/.test(p0.basket.text) && p0.bag.length === 0, 'the basket has nothing to send yet', p0.basket.text);
  const none = await T(() => { const n = window.__t.thing('basket.greatHall').use(); return { n, toast: window.__t.toasts.at(-1) }; });
  check(none.n === 0 && /Nothing in your net bag/.test(none.toast), 'sending with an empty bag says so', none.toast);

  const took = await T((id) => {
    const g = window.__game, G = g.game, t = window.__t;
    t.thing(id).use(); g.step(3);
    return { flag: G.play.state.flag(id), sent: G.play.state.flag(t.finds.sentFlag(id)), visible: t.entry(id).obj.visible, prompt: t.thing(id).prompt(), enabled: t.thing(id).enabled(),
      bag: G.salvage.bag('greatHall'), basket: t.thing('basket.greatHall').prompt().text, toast: t.toasts.at(-1) };
  }, cup);
  check(took.flag && !took.sent && !took.visible && took.prompt === null && !took.enabled, 'taking it sets its flag and takes it from where it lay', JSON.stringify({ flag: took.flag, visible: took.visible }));
  check(took.bag.join() === cup && /^Send up the find/.test(took.basket), 'it is in the net bag and the basket offers to send it', took.basket);
  check(/400 francs/.test(took.toast), 'the toast names it and its worth', took.toast);

  const sent = await T((id) => {
    const g = window.__game, G = g.game, t = window.__t;
    const n = t.thing('basket.greatHall').use(); g.step(3);
    return { n, sent: G.play.state.flag(t.finds.sentFlag(id)), bag: G.salvage.bag(), toast: t.toasts.at(-1), money: t.finds.money({ flag: (f) => G.play.state.flag(f) }).earned };
  }, cup);
  check(sent.n === 1 && sent.sent && sent.bag.length === 0, 'the basket sends it up: its sent flag is set, the bag is empty');
  check(sent.money === 400 && /tally: 400 francs/.test(sent.toast), 'the company’s tally counts it', sent.toast);

  // ---------------------------------------------------------------- the rest of the hall in one lift
  const rest = await T(() => {
    const g = window.__game, G = g.game, t = window.__t;
    for (const id of t.finds.GREAT_HALL) if (!G.play.state.flag(id)) t.thing(id).use();
    const bag = G.salvage.bag('greatHall').length, text = t.thing('basket.greatHall').prompt().text;
    // a find of another place does not go up from this basket
    t.thing('find.kursaal.baton').use();
    const n = t.thing('basket.greatHall').use(); g.step(3);
    return { bag, text, n, all: t.finds.sentIds(t.finds.GREAT_HALL).every((f) => G.play.state.flag(f)), left: G.salvage.bag(), toast: t.toasts.at(-1) };
  });
  check(rest.bag === 2 && /^Send up 2 finds/.test(rest.text), 'two finds in the bag: the basket counts them', rest.text);
  check(rest.n === 2 && rest.all, 'all three of the hall’s finds are sent up', rest.toast);
  check(rest.left.join() === 'find.kursaal.baton', 'the Kursaal’s baton stays in the bag for the Kursaal’s basket', rest.left.join());

  // ---------------------------------------------------------------- the Deep: built as you come
  const deep = await T(() => {
    const g = window.__game, G = g.game, t = window.__t;
    g.mark('deep.opera', g.marks('deep.opera')[0]); g.step(4);
    const e = t.entry('find.deep.operaTiara'), b = t.entry('basket.deep');
    return { tiara: !!(e.obj && e.thing && e.obj.visible), basket: !!(b.obj && b.thing), prompt: t.thing('find.deep.operaTiara').prompt().text, book: !G.salvage.finds.some((x) => x.f.id === t.finds.LAST) };
  });
  check(deep.tiara && deep.basket, 'the opera’s tiara and the Deep’s basket appear when the district is built', deep.prompt);
  check(deep.book, 'the Book is left to the Deep’s own story file');

} catch (e) { check(false, 'the test ran to its end', e.stack || e.message); }

check(logs.length === 0, 'console is clean', logs.slice(0, 6).join(' | '));
console.log(`\n${failed ? failed + ' FAILED' : 'Finds and baskets: all passed'}  (${Math.round((Date.now() - t0) / 1000)} s)`);
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
