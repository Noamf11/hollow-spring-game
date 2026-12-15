// What playing together adds to the screen. Plain HTML over the picture (no draws), built only
// once the page is in a room. Names come from other people: they are always set as text, never
// as markup, and never include an email address (only display names are ever asked for).
//
//   name tags     over each other player's head; hidden behind walls, small far away; a line under
//                 the name while they wave
//   spot labels   the name of whoever marked a spot (T), and how far it is
//   feed          a few quiet lines at the top left: who came, who left, who waved
//   list (Tab)    who is here, where, and what they are doing; "you" marked
//   pause note    an honest line in the pause menu about how playing together works
//   controls      G, T and Tab added to the Controls card
import * as THREE from 'three';
import { h, setStyle } from '../ui/dom.js';
import { raycast } from '../physics/capsule.js';
import { clamp, damp } from '../util.js';

const FEED_HOLD = 5, FEED_MAX = 4, TAG_FAR = 45;
const DOING = { walk: 'walking', run: 'running', swim: 'swimming', crouch: 'crouching', carry: 'carrying something', air: 'jumping', climb: 'climbing' };
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();

export class CoopUi {
  constructor(game) {
    this.game = game;
    if (typeof document !== 'undefined' && !document.getElementById('hs-coop-css')) {
      document.head.append(h('link', { id: 'hs-coop-css', rel: 'stylesheet', href: new URL('./coop.css', import.meta.url).href }));
    }
    this.tags = new Map(); this.spots = new Map(); this.lines = [];
    this.feedEl = h('div', { class: 'hs-coop-feed', 'aria-live': 'polite' });
    this.listBody = h('div');
    this.listEl = h('div', { class: 'hs-coop-list', 'aria-hidden': 'true' }, h('h3', { 'data-box': '' }, 'Here together'), this.listBody);
    this.el = h('div', { class: 'hs-coop' }, this.feedEl, this.listEl);
    const root = (game.ui && game.ui.root) || document.body;
    root.append(this.el);
    this.alpha = 1; this.listOpen = false;
    this._injectPause(); this._injectControls();
  }

  // ---- name tags -----------------------------------------------------------------------------
  // r: { key, name, color, waving, figure } ; called every frame for each drawn figure
  tag(r, dt, cam, w, hgt) {
    let t = this.tags.get(r.key);
    if (!t) {
      const name = h('span', { class: 'hs-coop-name', 'data-box': '' }), sub = h('span', { class: 'hs-coop-sub' });
      t = { el: h('div', { class: 'hs-coop-tag' }, name, sub), name, sub, a: 0, seen: true, check: Math.random() * 0.2, text: null, subText: null };
      this.el.append(t.el); this.tags.set(r.key, t);
    }
    t.used = true;
    if (t.text !== r.name) { t.text = r.name; t.name.textContent = r.name; }
    if (t.color !== r.color) { t.color = r.color; t.el.style.setProperty('--dot', r.color || ''); }
    const subText = r.waving ? 'waves' : '';
    if (t.subText !== subText) { t.subText = subText; t.sub.textContent = subText; }
    r.figure.headTop(_p); _p.y += 0.12;
    const dist = cam.position.distanceTo(_p);
    // behind a wall? asked a few times a second, not every frame
    t.check -= dt;
    if (t.check <= 0) {
      t.check = 0.2;
      _d.subVectors(_p, cam.position).normalize();
      const hit = raycast(this.game.world.colliders, cam.position, _d, dist);
      t.seen = !hit || hit.distance > dist - 0.35;
    }
    _e.copy(_p).project(cam);
    const on = r.figure.visible && t.seen && _e.z < 1 && _e.z > -1 && Math.abs(_e.x) < 1.1 && Math.abs(_e.y) < 1.1 && dist < TAG_FAR;
    t.a = damp(t.a, on ? 1 : 0, on ? 8 : 12, dt);
    const x = (_e.x * 0.5 + 0.5) * w, y = (-_e.y * 0.5 + 0.5) * hgt, s = clamp(1.25 - dist / 40, 0.7, 1.1);
    setStyle(t.el, 'opacity', (t.a * this.alpha).toFixed(3));
    setStyle(t.el, 'transform', t.a > 0.01 ? `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${s.toFixed(3)})` : 'translate(-9999px, -9999px)');
  }

  // ---- labels on marked spots ----------------------------------------------------------------
  spot(key, name, color, pos, alpha, dt, cam, w, hgt) {
    let s = this.spots.get(key);
    if (!s) {
      const nm = h('span', { class: 'hs-coop-name', 'data-box': '' }), sub = h('span', { class: 'hs-coop-sub' });
      s = { el: h('div', { class: 'hs-coop-spot' }, nm, sub), nm, sub, text: null, m: -1 };
      this.el.append(s.el); this.spots.set(key, s);
    }
    s.used = true;
    if (s.text !== name) { s.text = name; s.nm.textContent = name; }
    s.el.style.setProperty('--dot', color || '');
    const d = Math.round(cam.position.distanceTo(pos));
    if (d !== s.m) { s.m = d; s.sub.textContent = d + ' m'; }
    _p.copy(pos); _p.y += 3.4;
    _e.copy(_p).project(cam);
    const on = _e.z < 1 && _e.z > -1 && Math.abs(_e.x) < 1.05 && Math.abs(_e.y) < 1.05;
    // (a spot close by has the top of its beam near the top edge: the label stays on the screen)
    const x = (_e.x * 0.5 + 0.5) * w, y = Math.max((-_e.y * 0.5 + 0.5) * hgt, 40);
    setStyle(s.el, 'opacity', (on ? alpha * this.alpha : 0).toFixed(3));
    setStyle(s.el, 'transform', on ? `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)` : 'translate(-9999px, -9999px)');
  }

  // Tags and labels not touched this frame are hidden; call at the start and end of each frame.
  begin() { for (const t of this.tags.values()) t.used = false; for (const s of this.spots.values()) s.used = false; }
  end() {
    for (const [k, t] of this.tags) if (!t.used) { if (t.a > 0) { t.a = 0; setStyle(t.el, 'opacity', '0'); setStyle(t.el, 'transform', 'translate(-9999px, -9999px)'); } }
    for (const [k, s] of this.spots) if (!s.used) { setStyle(s.el, 'opacity', '0'); setStyle(s.el, 'transform', 'translate(-9999px, -9999px)'); }
  }
  forget(key) {
    const t = this.tags.get(key); if (t) { t.el.remove(); this.tags.delete(key); }
    const s = this.spots.get(key); if (s) { s.el.remove(); this.spots.delete(key); }
  }

  // ---- the feed -----------------------------------------------------------------------------
  say(text) {
    const el = h('div', { class: 'hs-coop-line', 'data-box': '', text: String(text) });
    this.feedEl.append(el);
    this.lines.push({ el, t: 0 });
    while (this.lines.length > FEED_MAX) this.lines.shift().el.remove();
  }
  get feedText() { return this.lines.map((l) => l.el.textContent); }

  // ---- who is here (Tab) ----------------------------------------------------------------------
  // people: [{ name, color, me, where, doing, dist }]
  showList(open, people) {
    if (open && people) {
      const rows = people.map((p) => {
        const who = h('span', { class: 'hs-coop-who' }, p.name, p.me ? h('em', {}, p.me) : null);
        if (p.color) who.style.setProperty('--dot', p.color);
        return h('div', { class: 'hs-coop-row', 'data-box': '' }, who, h('span', { class: 'hs-coop-what' }, [p.doing, p.where, p.dist].filter(Boolean).join(', ')));
      });
      if (people.length < 2) rows.push(h('p', { class: 'hs-coop-alone' }, 'Nobody else is here yet. Friends join from this page once it is shared with them.'));
      this.listBody.replaceChildren(...rows);
    }
    if (open !== this.listOpen) {
      this.listOpen = open;
      this.listEl.classList.toggle('open', open);
      this.listEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    }
  }

  // ---- pause menu and controls ------------------------------------------------------------------
  _injectPause() {
    const ui = this.game.ui, pause = ui && ui.screens && ui.screens.pause;
    const inner = pause && pause.querySelector('.hs-pause-inner'), menu = inner && inner.querySelector('.hs-menu');
    if (!inner) return;
    this.countEl = h('b');
    this.noteEl = h('p', { class: 'hs-coop-note', 'data-box': '' },
      'Playing together ', this.countEl, '. Friends join when this page is shared with them (Share) and they are signed in. ',
      'Made for a few people exploring side by side, not for racing: the lamps, the valve and the water are shared; each of you finds your own tokens.');
    inner.insertBefore(this.noteEl, menu || null);
  }
  pauseCount(n) { if (this.countEl) this.countEl.textContent = n === 1 ? '(only you so far)' : `(${n} here)`; }

  _injectControls() {
    const ui = this.game.ui, card = ui && ui.screens && ui.screens.controls, list = card && card.querySelector('.hs-clist');
    if (!list) return;
    const row = (keys, action) => h('div', { class: 'hs-crow hs-coop-ctl', 'data-box': '' }, h('span', { class: 'hs-keys' }, keys.map((k) => h('kbd', { class: k.length > 1 ? 'wide' : '' }, k))), h('span', { class: 'hs-act' }, action));
    this.controlRows = [row(['G'], 'Wave to the others'), row(['T'], 'Mark a spot for the others'), row(['Tab'], 'Hold: who is here')];
    list.append(...this.controlRows);
  }

  // every frame: the feed fades, everything hides under a menu or the title
  update(dt, show) {
    this.alpha = damp(this.alpha, show ? 1 : 0, 10, dt);
    setStyle(this.el, 'opacity', this.alpha.toFixed(3));
    for (const l of this.lines) {
      l.t += dt;
      const a = clamp(Math.min(l.t / 0.35, (FEED_HOLD + 1 - l.t) / 1), 0, 1);
      setStyle(l.el, 'opacity', a.toFixed(3));
    }
    while (this.lines.length && this.lines[0].t > FEED_HOLD + 1) this.lines.shift().el.remove();
  }

  dispose() {
    this.el.remove();
    if (this.noteEl) this.noteEl.remove();
    for (const r of this.controlRows || []) r.remove();
  }
}

export { DOING };
