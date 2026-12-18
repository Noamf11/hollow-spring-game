// Everything drawn over the picture while you play. The rule: keep the screen clean, the hall
// is the star. Nothing here is visible unless it has something to say right now.
//
//   dot       a tiny soft dot in the middle; it fades away when nothing you could use is near,
//             and brightens when you aim at something
//   prompt    under the middle: a key cap and what it does ('E  Open the valve'); a ring fills
//             around the cap while E is held. Hints without a key are shown dimmer, in italics
//   breath    a thin ring around the middle while diving, emptying as the air runs out
//   subtitle  a line low on the screen for notes and tapes
//   toast     short messages at the bottom (a token found, a door that will not open); one at a
//             time, the rest wait in a queue
//   hint      a small line near the top for one-off advice ('Drag with the mouse to look')
//   status    a quiet line in the bottom corner while the ray-traced view works ('Ray tracing ·
//             24 samples'); null hides it
//   objective the story's open mission and what to do now, small in the top left corner; it
//             brightens for a moment when it changes (src/play/story.js)
//   marker    a small brass diamond over the place the objective is at, with how far it is; at
//             the edge of the screen, pointing, when the place is out of view
//   place     the name of an area as you come into it, large and quiet in the middle; the first
//             time, the picture dips to dark for a moment under it
//
// All fading is done here, frame by frame, from the dt the game passes in (not with CSS timers),
// so in test mode nothing moves unless the test advances time.
import { h, setStyle } from './dom.js';
import { parsePrompt, parseToast, isCount, readingTime } from './text.js';
import { damp, clamp, smoothstep } from '../util.js';
import { TUNING } from '../tuning.js';

const IN = 0.45, OUT = 0.8, GAP = 0.3;      // toast and subtitle fades, and the pause between toasts
const QUEUE_MAX = 4;

export class Hud {
  constructor(game) {
    this.game = game;
    this.dot = h('div', { class: 'hs-dot' });
    this.breathArc = h('circle', { class: 'arc', cx: 30, cy: 30, r: 25, pathLength: 100 });
    this.breath = h('svg', { class: 'hs-breath', viewBox: '0 0 60 60', 'aria-hidden': 'true' },
      h('circle', { class: 'track', cx: 30, cy: 30, r: 25 }), this.breathArc);
    // (data-box marks the words themselves, for the test that checks nothing overlaps; the
    // soft dark halos around them may overlap, that is fine)
    this.promptEl = h('div', { class: 'hs-prompt' });
    this.subEl = h('div', { class: 'hs-subtitle' });
    this.toastEl = h('div', { class: 'hs-toast', role: 'status' });
    this.hintEl = h('div', { class: 'hs-hint' });
    this.statusEl = h('div', { class: 'hs-status', 'aria-live': 'off' });
    this.objTitle = h('span', { class: 'hs-obj-title', 'data-box': '' });
    this.objText = h('span', { class: 'hs-obj-text', 'data-box': '' });
    this.objEl = h('div', { class: 'hs-objective', 'aria-live': 'polite' }, this.objTitle, this.objText);
    this.markDist = h('span', { class: 'hs-mark-dist' });
    this.markEl = h('div', { class: 'hs-mark', 'aria-hidden': 'true' }, h('span', { class: 'hs-mark-gem' }), this.markDist);
    this.placeTitle = h('span', { class: 'hs-place-title', 'data-box': '' });
    this.placeSub = h('span', { class: 'hs-place-sub', 'data-box': '' });
    this.placeEl = h('div', { class: 'hs-place' }, this.placeTitle, this.placeSub);
    this.dipEl = h('div', { class: 'hs-dip', 'aria-hidden': 'true' });
    this.el = h('div', { class: 'hs-hud' }, this.dipEl, this.dot, this.breath, this.markEl, this.objEl, this.placeEl, this.promptEl, this.subEl, this.toastEl, this.hintEl, this.statusEl);

    this.alpha = { hud: 1, dot: 0, prompt: 0, breath: 0, status: 0 };
    this._status = null;
    this._prompt = null; this._promptOn = false; this._ring = null; this._bar = null;
    this._toast = null; this._queue = []; this._gap = 0;
    this._sub = null; this._hint = null;
    this._nearT = 0; this._near = false;
    this._obj = null; this._objNew = 0; this.alpha.obj = 0; this.alpha.mark = 0;
    this._mark = null; this._place = null; this._dip = null;
  }

  // ---- what other systems call ----------------------------------------------------------------
  prompt(text, progress = 0) {
    const t = text === undefined || text === null || text === '' ? null : String(text);
    if (t !== this._prompt) {
      this._prompt = t;
      const p = parsePrompt(t);
      // going away: keep the old words on screen while they fade out
      if (p) this._renderPrompt(p);
      this._promptOn = !!p;
    }
    const k = clamp(Number(progress) || 0, 0, 1);
    if (this._ring) setStyle(this._ring, 'stroke-dasharray', `${(k * 100).toFixed(2)} 100`);
    if (this._bar) setStyle(this._bar, 'transform', `scaleX(${k.toFixed(3)})`);
    this.promptEl.classList.toggle('holding', k > 0);
  }

  toast(text, seconds = 2.5) {
    const parts = parseToast(text);
    if (!parts.length) return;
    const item = { parts, kind: parts[0], sig: parts.join('|'), hold: clamp(Number(seconds) || 2.5, 1, 15), t: 0 };
    const cur = this._toast;
    // the same kind of message again (the next token): update the one on screen, do not queue
    if (cur && cur.kind === item.kind && cur.t < IN + cur.hold) {
      cur.parts = parts; cur.sig = item.sig; cur.hold = item.hold; cur.t = Math.min(cur.t, IN);
      this._renderToast(cur); this.toastEl.classList.remove('bump'); void this.toastEl.offsetWidth; this.toastEl.classList.add('bump');
      return;
    }
    if (cur && cur.sig === item.sig) return;
    const same = this._queue.findIndex((q) => q.kind === item.kind);
    if (same >= 0) { this._queue[same] = item; return; }
    this._queue.push(item);
    if (this._queue.length > QUEUE_MAX) this._queue.splice(0, this._queue.length - QUEUE_MAX);
  }

  subtitle(text, seconds) {
    if (!text) { if (this._sub) this._sub.t = Math.max(this._sub.t, IN + this._sub.hold); return; }
    const hold = Number(seconds) > 0 ? Number(seconds) : readingTime(text);
    const shown = this._sub && this._sub.t < IN + this._sub.hold + OUT;
    this._sub = { text: String(text), hold, t: shown ? IN : 0 };      // replacing a line: no second fade-in
    this.subEl.replaceChildren(h('span', { class: 'hs-subtitle-line', 'data-box': '', text: String(text) }));
  }

  hint(text, seconds = 5) {
    this._hint = { text: String(text), hold: seconds, t: 0 };
    this.hintEl.replaceChildren(h('span', { class: 'hs-mouse', 'aria-hidden': 'true' }), h('span', { 'data-box': '', text: String(text) }));
  }

  status(text) {
    const t = text ? String(text) : null;
    if (t === this._status) return;
    this._status = t;
    if (t) this.statusEl.textContent = t;   // going away: the old words fade with it
  }
  get statusText() { return this._status; }

  get toastText() { return this._toast ? this._toast.parts.join('  ') : null; }

  // { title, text } of the story's open mission, or null (none open)
  objective(o) {
    const sig = o ? o.title + '|' + o.text : null;
    if (sig === this._obj) return;
    this._obj = sig;
    if (!o) return;
    this.objTitle.textContent = o.title; this.objText.textContent = o.text;
    this._objNew = 2.4;          // seconds it stays bright after a change
  }
  get objectiveText() { return this._obj ? this.objText.textContent : null; }

  // { x, y (0..1 from the top left), inView, angle (0 = up, clockwise), dist } or null
  marker(m) { this._mark = m || null; }

  // An area's name (and a smaller line under it); dip: the picture dips to dark under it first;
  // room: a smaller title, for a named room inside the area
  place(title, sub = '', dip = false, room = false) {
    this.placeTitle.textContent = title; this.placeSub.textContent = sub || '';
    this.placeEl.classList.toggle('hs-room', !!room);
    this.placeSub.hidden = !sub;
    this._place = { t: 0, hold: 2.8 };
    if (dip) this._dip = { t: 0 };
  }
  get placeText() { return this._place ? this.placeTitle.textContent : null; }

  // ---- every frame ----------------------------------------------------------------------------
  // show: false while a menu is open (the HUD hides and its clocks stop, so no message is missed)
  update(dt, show) {
    const a = this.alpha;
    a.hud = damp(a.hud, show ? 1 : 0, show ? 9 : 16, dt);
    setStyle(this.el, 'opacity', a.hud.toFixed(3));
    if (!show) return;

    // toasts: fade in, hold, fade out, a short pause, the next one
    let c = this._toast;
    if (!c) {
      this._gap -= dt;
      if (this._gap <= 0 && this._queue.length) { c = this._toast = this._queue.shift(); c.t = 0; this._renderToast(c); }
    }
    let ta = 0;
    if (c) {
      c.t += dt;
      ta = fade(c.t, c.hold);
      if (c.t >= IN + c.hold + OUT) { this._toast = null; this._gap = GAP; ta = 0; }
    }
    setStyle(this.toastEl, 'opacity', ta.toFixed(3));
    setStyle(this.toastEl, 'transform', `translate(-50%, ${((1 - ta) * 10).toFixed(1)}px)`);

    let sa = 0;
    if (this._sub) { this._sub.t += dt; sa = fade(this._sub.t, this._sub.hold); if (this._sub.t >= IN + this._sub.hold + OUT) this._sub = null; }
    setStyle(this.subEl, 'opacity', sa.toFixed(3));

    let ha = 0;
    if (this._hint) { this._hint.t += dt; ha = fade(this._hint.t, this._hint.hold); if (this._hint.t >= IN + this._hint.hold + OUT) this._hint = null; }
    setStyle(this.hintEl, 'opacity', ha.toFixed(3));

    a.status = damp(a.status, this._status ? 1 : 0, this._status ? 6 : 12, dt);
    setStyle(this.statusEl, 'opacity', a.status.toFixed(3));

    // prompt
    a.prompt = damp(a.prompt, this._promptOn ? 1 : 0, this._promptOn ? 14 : 8, dt);
    setStyle(this.promptEl, 'opacity', a.prompt.toFixed(3));
    setStyle(this.promptEl, 'transform', `translate(-50%, ${((1 - a.prompt) * 4).toFixed(1)}px)`);

    // the objective: quiet, brighter for a moment after it changes
    this._objNew = Math.max(0, this._objNew - dt);
    a.obj = damp(a.obj, this._obj ? (this._objNew > 0 ? 1 : 0.72) : 0, 4, dt);
    setStyle(this.objEl, 'opacity', a.obj.toFixed(3));
    this.objEl.classList.toggle('new', this._objNew > 0);

    // the marker
    const m = this._mark;
    a.mark = damp(a.mark, m ? (m.inView ? 0.85 : 0.6) : 0, 6, dt);
    setStyle(this.markEl, 'opacity', a.mark.toFixed(3));
    if (m) {
      setStyle(this.markEl, 'left', (m.x * 100).toFixed(2) + '%');
      setStyle(this.markEl, 'top', (m.y * 100).toFixed(2) + '%');
      this.markEl.classList.toggle('edge', !m.inView);
      setStyle(this.markEl, '--turn', m.inView ? '0rad' : m.angle.toFixed(3) + 'rad');
      const d = m.dist < 10 ? m.dist.toFixed(0) : (Math.round(m.dist / 5) * 5).toFixed(0);
      if (this.markDist.textContent !== d + ' m') this.markDist.textContent = d + ' m';
    }

    // an area's name, and the dip under it the first time
    let pa = 0;
    if (this._place) { const p = this._place; p.t += dt; pa = fade(p.t, p.hold, 0.9, 1.4); if (p.t >= 0.9 + p.hold + 1.4) this._place = null; }
    setStyle(this.placeEl, 'opacity', pa.toFixed(3));
    let da = 0;
    if (this._dip) { const d = this._dip; d.t += dt; da = 0.55 * fade(d.t, 0.25, 0.35, 1.3); if (d.t >= 1.9) this._dip = null; }
    setStyle(this.dipEl, 'opacity', da.toFixed(3));

    // center dot
    const play = this.game.play;
    const aimed = !!(play && play.focus) || this._promptOn;
    this._nearT -= dt;
    if (this._nearT <= 0) { this._nearT = 0.15; this._near = this._nearSomething(play); }
    const carrying = !!(play && play.carried);
    const target = aimed ? 0.95 : this._near || carrying ? 0.4 : 0;
    a.dot = damp(a.dot, target, 7, dt);
    setStyle(this.dot, 'opacity', a.dot.toFixed(3));
    this.dot.classList.toggle('aimed', aimed);

    // breath
    const b = this._breath();
    a.breath = damp(a.breath, b.show ? 1 : 0, b.show ? 6 : 3, dt);
    setStyle(this.breath, 'opacity', a.breath.toFixed(3));
    setStyle(this.breathArc, 'stroke-dasharray', `${(clamp(b.value, 0, 1) * 100).toFixed(2)} 100`);
    this.breath.classList.toggle('low', b.value < 0.3);
  }

  // ---- inside ---------------------------------------------------------------------------------
  _renderPrompt(p) {
    this._ring = null; this._bar = null;
    this.promptEl.classList.toggle('plain', p.plain);
    if (p.plain) { this.promptEl.replaceChildren(h('span', { class: 'hs-ptext', 'data-box': '', text: p.text })); return; }
    const items = p.items.map((it) => {
      const round = it.key.length === 1;
      const cap = h('span', { class: 'hs-cap' + (round ? ' round' : '') }, it.key);
      if (it.hold) {
        if (round) {
          this._ring = h('circle', { class: 'fill', cx: 20, cy: 20, r: 18, pathLength: 100 });
          cap.append(h('svg', { class: 'hs-ring', viewBox: '0 0 40 40', 'aria-hidden': 'true' }, h('circle', { class: 'track', cx: 20, cy: 20, r: 18 }), this._ring));
        } else {
          this._bar = h('span', { class: 'fill' });
          cap.append(h('span', { class: 'hs-bar', 'aria-hidden': 'true' }, this._bar));
        }
      }
      return h('span', { class: 'hs-pitem', 'data-box': '' }, it.hold ? h('span', { class: 'hs-hold', text: 'Hold' }) : null, cap, h('span', { class: 'hs-ptext', text: it.text }));
    });
    this.promptEl.replaceChildren(...items);
  }

  _renderToast(c) {
    this.toastEl.replaceChildren(...c.parts.map((s, i) => h('span', { class: 'hs-tpart' + (i ? ' more' : '') + (isCount(s) ? ' count' : ''), 'data-box': '', text: s })));
  }

  // Is anything you could use, take or pick up close by and roughly in front of you?
  _nearSomething(play) {
    if (!play) return false;
    const cam = this.game.camera, zone = this.game.world && this.game.world.current ? this.game.world.current.name : null;
    const e = cam.matrixWorld.elements, ex = e[12], ey = e[13], ez = e[14], fx = -e[8], fy = -e[9], fz = -e[10];
    const reach = TUNING.interact.reach * 1.8;
    const lists = [play.things || [], (play.tokens || []).filter((t) => !t.got), play.carried ? [] : play.carryables || []];
    for (const list of lists) for (const t of list) {
      if (zone && t.zone && t.zone !== zone) continue;
      const p = t.pos; if (!p) continue;
      const dx = p.x - ex, dy = p.y - ey, dz = p.z - ez, d = Math.hypot(dx, dy, dz);
      if (d < reach && (dx * fx + dy * fy + dz * fz) > d * 0.5) return true;
    }
    return false;
  }

  // How much air is left, and is the camera under water? The player may say so itself
  // (player.underwater); otherwise the water system's own underwater amount, or a direct
  // question to the water at the camera's position, decides.
  _breath() {
    const g = this.game, p = g.player;
    const value = p && Number.isFinite(p.breath) ? p.breath : 1;
    let under = false;
    if (p && typeof p.underwater === 'boolean') under = p.underwater;
    else if (g.post && g.post.fx && g.post.fx.underwater > 0.5) under = true;
    else if (g.water && g.water.query && g.camera) {
      const c = g.camera.position, q = g.water.query(c.x, c.y, c.z);
      under = !!(q && q.depth > 0.02);
    }
    return { value, show: under && value < 0.999 };
  }
}

// 0 -> 1 -> 0 over a fade in, a hold and a fade out
function fade(t, hold, fin = IN, fout = OUT) {
  if (t < fin) return smoothstep(0, fin, t);
  if (t < fin + hold) return 1;
  return 1 - smoothstep(fin + hold, fin + hold + fout, t);
}
