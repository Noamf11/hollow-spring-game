// Menus and on-screen text: the title screen, the pause menu, Settings, the Controls card, and
// the few words shown while playing (see hud.js).
//
// CONTRACT (main.js and the play layer rely on this; everything after the first six is an
// addition that older callers can ignore):
//   new UI(game)                 builds its HTML inside #ui
//   ui.showTitle()               title screen over the live game; the camera drifts between the
//                                zone's bookmarks. Its Begin (or Continue) button calls
//                                game.start() inside the click, because pointer lock and sound
//                                may only start there
//   ui.update(dt)                called by the game every frame, paused or not
//   ui.prompt(text | null, progress = 0)   hint under the screen center. 'E  Open the valve',
//                                'Hold E  Open the valve' (progress 0..1 fills a ring around the
//                                key while E is held), 'Click  Throw      E  Put down', or a plain
//                                hint without a key ('The handwheel is missing'), shown dimmer
//   ui.toast(text, seconds)      short message at the bottom; one at a time, the rest queue.
//                                A new message whose first part matches the one on screen
//                                ('Brass token  4 / 8' after 'Brass token  3 / 8') replaces it
//   ui.pause(on)                 pause menu. game.pause() sets game.paused and calls this
//   ui.subtitle(text, seconds)   a line for notes and tapes (seconds: optional, from its length)
//   ui.hint(text, seconds)       a small one-off line near the top
//   ui.lockRefused()             shows 'Drag with the mouse to look' once. Called by the UI itself
//                                when pointer lock is refused after Begin or Resume; the player's
//                                input may call it too
//   ui.returnToTitle()           saves, stops play and shows the title (the pause menu's button)
//   ui.tick(dt)                  tests: advance the UI by dt, including the title camera, which
//                                in test mode stands still unless a test moves it on
//   ui.screen                    what is open: 'title', 'pause', 'settings', 'controls',
//                                'newGame' or null while playing (for tests and other systems)
//   events: game.events.emit('menu', { open, screen }) whenever a menu opens, closes or changes,
//           so the music can soften under a menu. Buttons ask game.audio.play('ui') for a click.
// Settings live in game.settings and are changed through game.applySettings(patch), which also
// saves them. game.play (tokens, new game, continue) may be missing in older builds: every use
// is guarded.
import { h, setStyle } from './dom.js';
import { Hud } from './hud.js';
import { TitleDrift } from './drift.js';
import { SETTING_GROUPS } from './settings.js';
import { CONTROLS } from './controls.js';
import { clamp, smoothstep } from '../util.js';

// The hosted page runs us in a sandboxed frame. Such a frame may take the keyboard only right
// after a click or key press (the browser logs a policy violation otherwise); once it has the
// keyboard, moving it between our own buttons is always allowed.
const mayFocus = () => {
  if (typeof document !== 'undefined' && document.hasFocus()) return true;
  const ua = typeof navigator !== 'undefined' && navigator.userActivation;
  return !ua || ua.isActive;
};

// "Choose a place" on the title is for testing only (?places=1): players follow the story.
const PLACES_MENU = (() => { try { return new URLSearchParams(location.search).get('places') === '1'; } catch (e) { return false; } })();
const HAND_DIP = 0.6, HAND_OPEN = 1.7;   // Begin: the picture sinks to dark, then opens on your own eyes

export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui') || document.body.appendChild(h('div', { id: 'ui' }));
    // test mode: no CSS animations either (also not the loading screen's fade)
    this.root.classList.toggle('hs-test', !!game.test); document.documentElement.classList.toggle('hs-test', !!game.test);
    this.hud = new Hud(game);
    this.drift = new TitleDrift(game);
    this.stack = [];                // open screens, bottom first: ['pause', 'settings']
    this.titleOn = false;           // the title is up (or the camera is still handing over from it)
    this.veil = 0; this._hand = null;
    this._idle = 0;                 // seconds the world ran before anyone pressed Begin (see _hasProgress)
    this._lockWatch = 0; this._dragHintShown = false;
    this._pendingQuality = null;

    this.veilEl = h('div', { class: 'hs-veil', 'aria-hidden': 'true' });
    this.screens = {
      title: this._buildTitle(), pause: this._buildPause(),
      settings: this._buildSettings(), controls: this._buildControls(), newGame: this._buildConfirm(),
      places: this._buildPlaces(),
    };
    this.panelLayer = h('div', { class: 'hs-layer' }, this.screens.settings, this.screens.controls, this.screens.newGame, this.screens.places);
    // a click in the shade around a panel closes it, as Back would
    this.panelLayer.addEventListener('click', (e) => { if (e.target === this.panelLayer) this.back(); });
    this.root.append(this.veilEl, this.hud.el, this.screens.title, this.screens.pause, this.panelLayer);
    this._render();

    game.events.on('start', () => this._onStart());
    // someone else changed a setting while the panel is open: show the new value
    game.events.on('settings', () => { if (this.screen === 'settings' && !this._applying) this._syncSettings(); });

    // Escape closes the panel on top (Settings, Controls, the new game question). On the pause
    // menu itself it is left alone: the player's input decides what Escape means there.
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || this.stack.length < 2) return;
      e.preventDefault(); e.stopPropagation(); this.back();
    }, true);
    // Pointer lock refused right after a click that asked for it: the page is probably shown in a
    // frame that forbids it. Say how to look around instead.
    document.addEventListener('pointerlockerror', () => { if (this._lockWatch > 0) this.lockRefused(); });
  }

  get screen() { return this.stack.length ? this.stack[this.stack.length - 1] : null; }

  // [systems] Other systems add their own full pages (the journal, the map: src/play/systems.js).
  // They open with setStack([name]) and close with setStack([]), like the menus.
  addScreen(name, el) { this.screens[name] = el; this.root.append(el); this._render(); return el; }
  // [/systems]

  // ---- the title ------------------------------------------------------------------------------
  showTitle(opts = {}) {
    const g = this.game, reveal = opts.reveal === true;
    this.titleOn = true; this._hand = null;
    this.beginBtn.textContent = this._hasProgress() ? 'Continue' : 'Begin';
    this.setStack(['title']);
    // In test mode the camera stands still at the first bookmark until a test calls tick().
    if (g.test) this.drift.settle(0); else this.drift.begin(0, reveal);
    this.screens.title.classList.remove('enter'); void this.screens.title.offsetWidth; this.screens.title.classList.add('enter');
  }

  // Begin / Continue. Must stay a direct click handler: game.start() asks for pointer lock and
  // starts the sound, which browsers only allow inside a click.
  begin() {
    this._sound();
    // The story decides where you are: a new game starts at the van, a game loaded from the save
    // resumes at its last air station (game.story), and Continue after the pause menu's "Return to
    // title" carries on where you stood. A place chosen on the title (or #deep) wins.
    const s = this.game.story;
    if (!this.place && s && !this._played) this.place = this._hasProgress() ? s.checkpoint() : s.start();
    this._lockWatch = 1.5;
    this._beginClick = true;
    try { this.game.start(); } finally { this._beginClick = false; }
  }

  // The same, in a headset: the session is asked for inside this click (browsers allow it only
  // then), and the story starts as with Begin.
  beginVR() {
    const xr = this.game.xr;
    if (!xr) return;
    xr.enter().then((ok) => { if (!ok) this.toast('VR could not start: the game goes on on the screen', 5); });
    this.begin();
  }

  _onStart() {
    const g = this.game;
    if (this.stack[0] === 'title') this.setStack([]);
    if (!this.titleOn) return;
    this._played = true;
    if (this._beginClick && !g.test) {
      // a short dip to dark hides the cut from the drifting camera to the player's eyes
      this._hand = { t: 0, swapped: false, from: this.veil };
      if (g.player) g.player.enabled = false;
    } else { this._goPlace(); this._endTitle(); }
  }

  // Put the player at the place Begin chose: a zone's name, or { zone, spawn } (a spawn's name or
  // { pos, yaw }).
  _goPlace() {
    const p = this.place, g = this.game;
    this.place = null;
    if (!p || !g.goTo) return;
    if (typeof p === 'string') g.goTo(p); else g.goTo(p.zone, p.spawn);
  }

  _endTitle() {
    const g = this.game;
    this.titleOn = false; this._hand = null; this.veil = 0;
    if (g.player) g.player.enabled = true;
    if (g.camera && g.settings) { g.camera.fov = g.settings.fov; g.camera.updateProjectionMatrix(); }
    if (g.post) g.post.snapAdapt = true;
  }

  // Back to the title from the pause menu, without reloading: progress is saved first, the
  // world keeps running behind the title, and Continue picks up where the player stood.
  returnToTitle() {
    const g = this.game;
    try { if (g.play && g.play.save) g.play.save(); } catch (e) { console.warn('could not save', e); }
    g.paused = false; g.started = false;
    if (g.player) { g.player.enabled = false; try { g.player.input && g.player.input.unlock && g.player.input.unlock(); } catch (e) { /* not locked */ } }
    g.events.emit('pause', false);
    this.showTitle({ reveal: true });
  }

  // Is there a game to continue? The play layer counts playTime from the very first frame, also
  // while the title is up and before anyone pressed Begin, so a raw "playTime > 0" is true even
  // on a first visit. Time spent before Begin is subtracted; found tokens or changed things
  // (a lamp lit, a ball moved) count as progress too.
  _hasProgress() {
    const p = this.game.play, d = p && p.state && p.state.data;
    if (!d) return false;
    const played = (d.playTime || 0) - this._idle;
    return played > 0.5 || (d.tokens && d.tokens.length > 0) || Object.keys(d.flags || {}).length > 0 || Object.keys(d.items || {}).length > 0;
  }

  // ---- pause ----------------------------------------------------------------------------------
  pause(on) {
    if (on) { this._refreshPause(); this.setStack(['pause']); }
    else if (this.stack[0] === 'pause') this.setStack([]);
  }

  resume() {
    this._sound();
    this._lockWatch = 1.5;
    this.game.pause(false);          // asks for pointer lock again: we are inside the click
  }

  _refreshPause() {
    const g = this.game, z = g.world && g.world.current, zone = z ? z.name : 'greatHall';
    this.whereEl.textContent = (z && z.title) || humanize(zone);
    let total = 0, n = 0;
    try { if (g.play && g.play.totals && g.play.state) { total = g.play.totals.get(zone) || 0; n = g.play.state.tokenCount(zone + '.'); } } catch (e) { total = 0; }
    this.tokensEl.hidden = !total;
    this.tokensCount.textContent = `${n} / ${total}`;
    this.newGameBtn.hidden = !(g.play && g.play.newGame);
  }

  // ---- HUD pass-throughs ----------------------------------------------------------------------
  prompt(text, progress = 0) { this.hud.prompt(text, progress); }
  toast(text, seconds = 2.5) { this.hud.toast(text, seconds); }
  subtitle(text, seconds) { this.hud.subtitle(text, seconds); }
  hint(text, seconds = 5) { this.hud.hint(text, seconds); }
  lockRefused() {
    if (this._dragHintShown) return;
    this._dragHintShown = true;
    this.hud.hint('Drag with the mouse to look', 6);
  }

  // ---- every frame ----------------------------------------------------------------------------
  update(dt) {
    // the play layer's clock ran in this same frame (game.update calls both): count it as idle
    // while nobody has pressed Begin yet
    if (!this.game.started && !this.game.paused) this._idle += dt;
    this._frame(dt, !this.game.test);
  }
  tick(dt = 1 / 60) { this._frame(dt, true); }

  _frame(dt, moveCamera) {
    const g = this.game;
    if (this._lockWatch > 0) {
      this._lockWatch -= dt;
      // a second and a half after Begin or Resume and still no pointer lock, yet the game runs on
      if (this._lockWatch <= 0 && g.started && !g.paused && !g.test && !document.pointerLockElement) this.lockRefused();
    }

    let veil = 0;
    if (this._hand) {
      if (!this._hand.swapped && moveCamera) this.drift.update(dt);   // keep gliding until the cut
      veil = this._handover(dt);
    } else if (this.titleOn) veil = moveCamera ? this.drift.update(dt) : this.drift.veil();
    this.veil = clamp(veil, 0, 1);
    setStyle(this.veilEl, 'opacity', this.veil.toFixed(3));

    this.hud.update(dt, this.stack.length === 0 && !this.titleOn);
  }

  // Begin was clicked: the drifting picture sinks to dark, the camera goes to the player, the
  // picture opens again. Pausing in the middle finishes it at once.
  _handover(dt) {
    const h = this._hand, g = this.game;
    h.t += dt;
    if (g.paused) { this._endTitle(); return 0; }
    if (h.t < HAND_DIP) return h.from + (1 - h.from) * smoothstep(0, HAND_DIP, h.t);
    if (!h.swapped) {
      h.swapped = true;
      this._goPlace();     // where the story (or a place chosen on the title) puts you
      if (g.player) g.player.enabled = true;
      if (g.camera && g.settings) { g.camera.fov = g.settings.fov; g.camera.updateProjectionMatrix(); }
      if (g.post) g.post.snapAdapt = true;
      return 1;
    }
    const k = 1 - smoothstep(HAND_DIP, HAND_DIP + HAND_OPEN, h.t);
    if (k <= 0) { this._endTitle(); return 0; }
    return k;
  }

  // ---- screens --------------------------------------------------------------------------------
  setStack(list) {
    const before = this.screen;
    this.stack = list.slice();
    this._render();
    if (this.screen !== before) {
      this._focusDefault();
      this.game.events.emit('menu', { open: this.stack.length > 0, screen: this.screen });
    }
  }
  open(name) { if (name === 'settings') this._syncSettings(); if (name === 'places') this._fillPlaces(); this.setStack([...this.stack.filter((s) => s !== name), name]); }
  back() {
    if (this.screen === 'settings' && this._pendingQuality) this._discardQuality();
    if (this.stack.length > 1) this.setStack(this.stack.slice(0, -1));
  }

  _render() {
    const base = this.stack[0], top = this.screen;
    for (const [name, el] of Object.entries(this.screens)) {
      const open = name === base || name === top;
      el.classList.toggle('open', open);
      el.classList.toggle('covered', open && name !== top);
      // closed and covered screens leave the keyboard's Tab order and screen readers alone
      if (open && name === top) el.removeAttribute('inert'); else el.setAttribute('inert', '');
      el.setAttribute('aria-hidden', open && name === top ? 'false' : 'true');
    }
    this.panelLayer.classList.toggle('open', this.stack.length > 1);
    this.root.classList.toggle('hs-menu-open', this.stack.length > 0);
    // a panel (settings, journal) over the pause screen fills the height: the goal box steps aside
    this.root.classList.toggle('hs-panel-open', this.stack.length > 1);
  }

  _focusDefault() {
    const el = this.screen && this.screens[this.screen];
    if (!el) {
      // back to playing: no menu button may keep the keyboard, or Space would press it again
      if (document.activeElement && this.root.contains(document.activeElement)) document.activeElement.blur();
      if (this.game.canvas && this.game.canvas.focus && mayFocus()) this.game.canvas.focus({ preventScroll: true });
      return;
    }
    // Settings starts on its first control (the chosen quality), so arrow keys work at once
    const target = el.querySelector('[data-default]') || el.querySelector('input[type=radio]:checked, input:not([type=radio]), button');
    if (target && mayFocus()) target.focus({ preventScroll: true });
  }

  _sound() { try { if (this.game.audio && this.game.audio.play) this.game.audio.play('ui', { volume: 0.4 }); } catch (e) { /* sound is optional */ } }

  // A vertical list of menu buttons that the arrow keys can also walk through.
  _menu(buttons) {
    const nav = h('nav', { class: 'hs-menu' }, buttons);
    nav.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const list = [...nav.querySelectorAll('button')].filter((b) => !b.hidden);
      const i = list.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault();
      list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length].focus();
    });
    return nav;
  }

  _btn(label, onclick, extra = {}) {
    return h('button', Object.assign({ type: 'button', class: 'hs-btn', 'data-box': '', onclick }, extra), label);
  }

  _buildTitle() {
    this.beginBtn = this._btn('Begin', () => this.begin(), { 'data-default': '', class: 'hs-btn hs-begin' });
    // shown only when the browser has a VR headset to offer (src/engine/xr.js)
    this.vrBtn = this._btn('Begin in VR', () => this.beginVR());
    this.vrBtn.hidden = !(this.game.xr && this.game.xr.supported);
    this.game.events.on('xr', (e) => { this.vrBtn.hidden = !e.supported || !!e.active; });
    return h('section', { class: 'hs-screen hs-title', 'aria-label': 'Title' },
      h('div', { class: 'hs-title-scrim' }),
      h('div', { class: 'hs-title-inner' },
        h('div', { class: 'hs-orn', 'aria-hidden': 'true' }),
        h('h1', { class: 'hs-name', 'data-box': '' }, 'Hollow Spring'),
        h('p', { class: 'hs-sub', 'data-box': '' }, 'The town is calm above the water. Below it, the music never stopped.'),
        this._menu([this.beginBtn, this.vrBtn,
          this._btn('Settings', () => { this._sound(); this.open('settings'); }),
          this._btn('Controls', () => { this._sound(); this.open('controls'); }),
          // (for testing only, with ?places=1 in the address: the story leads the player everywhere)
          PLACES_MENU ? this._btn('Choose a place', () => { this._sound(); this.open('places'); }) : null].filter(Boolean))));
  }

  // "Choose a place" (?places=1 only): start anywhere that is built (game.places() lists them). The
  // list is made when the panel opens, because places appear as zones are added (the Deep's districts too).
  _buildPlaces() {
    this.placesList = h('div', { class: 'hs-clist hs-places' });
    return h('section', { class: 'hs-panel hs-controls', role: 'dialog', 'aria-label': 'Choose a place' },
      h('div', { class: 'hs-orn', 'aria-hidden': 'true' }),
      h('h2', { class: 'hs-heading small', 'data-box': '' }, 'Choose a place'),
      this.placesList,
      h('div', { class: 'hs-foot' }, this._btn('Back', () => { this._sound(); this.back(); })));
  }

  _fillPlaces() {
    const list = this.game.places ? this.game.places() : [];
    this.placesList.replaceChildren(this._menu(list.map((p, i) => this._btn(p.label, () => {
      // a direct click handler, like Begin: begin() asks for pointer lock and starts the sound
      // goTo now (the title's picture) and again at the cut to the player's eyes, because the
      // drifting title camera keeps the zone of its bookmarks current until then.
      this.game.goTo(p.zone); this.place = p.zone;
      this.setStack(['title']);
      this.begin();
    }, i === 0 ? { 'data-default': '' } : {}))));
  }

  _buildPause() {
    this.whereEl = h('p', { class: 'hs-where', 'data-box': '' });
    this.tokensCount = h('b');
    this.tokensEl = h('p', { class: 'hs-tokens', 'data-box': '' }, h('span', { class: 'hs-coin', 'aria-hidden': 'true' }), 'Brass tokens', this.tokensCount);
    this.newGameBtn = this._btn('New game', () => { this._sound(); this.open('newGame'); });
    return h('section', { class: 'hs-screen hs-pause', 'aria-label': 'Paused' },
      h('div', { class: 'hs-pause-inner' },
        h('div', { class: 'hs-orn', 'aria-hidden': 'true' }),
        h('h2', { class: 'hs-heading', 'data-box': '' }, 'Paused'),
        this.whereEl, this.tokensEl,
        this._menu([
          this._btn('Resume', () => this.resume(), { 'data-default': '' }),
          this._btn('Settings', () => { this._sound(); this.open('settings'); }),
          this._btn('Controls', () => { this._sound(); this.open('controls'); }),
          this.newGameBtn,
          this._btn('Return to title', () => { this._sound(); this.returnToTitle(); }),
        ])));
  }

  _buildConfirm() {
    return h('section', { class: 'hs-panel hs-confirm', role: 'dialog', 'aria-label': 'Start a new game?' },
      h('div', { class: 'hs-orn', 'aria-hidden': 'true' }),
      h('h2', { class: 'hs-heading small', 'data-box': '' }, 'Start a new game?'),
      h('p', { class: 'hs-body', 'data-box': '' }, 'The lamps go dark, the pool drains, and every brass token returns to its hiding place.'),
      h('div', { class: 'hs-foot' },
        this._btn('Keep playing', () => { this._sound(); this.back(); }, { 'data-default': '' }),
        this._btn('Start over', () => { this._sound(); try { this.game.play && this.game.play.newGame(); } catch (e) { console.warn('new game failed', e); } }, { class: 'hs-btn hs-strong' })));
  }

  _buildControls() {
    const rows = CONTROLS.map((c) => h('div', { class: 'hs-crow', 'data-box': '' },
      h('span', { class: 'hs-keys' }, c.keys.map((k) => h('kbd', { class: k.length > 1 ? 'wide' : '' }, k))),
      h('span', { class: 'hs-act' }, c.action)));
    return h('section', { class: 'hs-panel hs-controls', role: 'dialog', 'aria-label': 'Controls' },
      h('div', { class: 'hs-orn', 'aria-hidden': 'true' }),
      h('h2', { class: 'hs-heading small', 'data-box': '' }, 'Controls'),
      h('div', { class: 'hs-clist' }, rows),
      h('div', { class: 'hs-foot' }, this._btn('Back', () => { this._sound(); this.back(); }, { 'data-default': '' })));
  }

  // ---- settings -------------------------------------------------------------------------------
  _buildSettings() {
    this.controls = new Map();
    const cols = [h('div', { class: 'hs-scol' }), h('div', { class: 'hs-scol' })];
    for (const grp of SETTING_GROUPS) {
      const g = h('div', { class: 'hs-group' }, h('h3', { class: 'hs-gtitle', 'data-box': '' }, grp.title));
      for (const it of grp.items) g.append(this._settingRow(it));
      cols[grp.column || 0].append(g);
    }
    this.applyBtn = this._btn('Apply and reload', () => { this._sound(); this._applyQuality(); }, { class: 'hs-btn hs-strong' });
    this.applyBtn.hidden = true;
    return h('section', { class: 'hs-panel hs-settings', role: 'dialog', 'aria-label': 'Settings' },
      h('div', { class: 'hs-orn', 'aria-hidden': 'true' }),
      h('h2', { class: 'hs-heading small', 'data-box': '' }, 'Settings'),
      h('div', { class: 'hs-sgrid' }, cols),
      h('div', { class: 'hs-foot' }, h('p', { class: 'hs-foot-note', 'data-box': '' }, 'Changes are kept as you make them.'), this.applyBtn, this._btn('Back', () => { this._sound(); this.back(); })));
  }

  // One row: the words on the left, the control on the right, and under it an optional note
  // (fixed, like the quality warning, or one that changes with the choice, like spooky level).
  _settingRow(it) {
    const id = 'hs-set-' + it.key;
    const row = h('div', { class: 'hs-row is-' + it.type });
    const label = h('label', { class: 'hs-label', for: id, 'data-box': '' }, it.label);
    let control, sync, note = null;
    if (it.type === 'range') {
      const input = h('input', { id, type: 'range', class: 'hs-range', min: it.min, max: it.max, step: it.step });
      const out = h('output', { class: 'hs-val', for: id });
      const show = (v) => { out.textContent = it.format ? it.format(v) : String(v); input.style.setProperty('--p', ((v - it.min) / (it.max - it.min) * 100).toFixed(1) + '%'); };
      input.addEventListener('input', () => {
        const v = Number(input.value); show(v);
        this._apply({ [it.key]: it.toSetting ? it.toSetting(v) : v });
      });
      sync = () => {
        const raw = this.game.settings[it.key];
        const v = clamp(it.fromSetting ? it.fromSetting(raw) : Number(raw), it.min, it.max);
        input.value = String(v); show(Number(input.value));
      };
      control = h('span', { class: 'hs-ctl', 'data-box': '' }, input, out);
    } else if (it.type === 'toggle') {
      const input = h('input', { id, type: 'checkbox', role: 'switch', class: 'hs-switch-input' });
      const state = h('span', { class: 'hs-val' });
      input.addEventListener('change', () => { state.textContent = input.checked ? 'On' : 'Off'; this._apply({ [it.key]: input.checked }); });
      sync = () => { input.checked = !!this.game.settings[it.key]; state.textContent = input.checked ? 'On' : 'Off'; };
      control = h('span', { class: 'hs-ctl', 'data-box': '' }, h('span', { class: 'hs-switch' }, input, h('span', { class: 'hs-knob', 'aria-hidden': 'true' })), state);
    } else {
      if (it.notes) note = h('p', { class: 'hs-note', 'data-box': '' });
      const radios = it.options.map(([value, text]) => {
        const r = h('input', { type: 'radio', name: id, value, id: id + '-' + value });
        r.addEventListener('change', () => {
          if (!r.checked) return;
          if (it.notes) note.textContent = it.notes[value] || '';
          if (it.reload) this._setPendingQuality(value);
          else this._apply({ [it.key]: value });
        });
        return h('label', { class: 'hs-opt', for: id + '-' + value }, r, h('span', {}, text));
      });
      sync = () => {
        const cur = it.reload && this._pendingQuality ? this._pendingQuality : this.game.settings[it.key];
        for (const lab of radios) { const r = lab.firstChild; r.checked = r.value === cur; }
        if (it.notes) note.textContent = it.notes[cur] || '';
      };
      control = h('span', { class: 'hs-seg', role: 'radiogroup', 'aria-label': it.label, 'data-box': '' }, radios);
      label.removeAttribute('for');        // a group of choices has no single input to point at
    }
    if (it.note) {
      note = h('p', { class: 'hs-note' + (it.reload ? ' reload' : ''), 'data-box': '' }, it.note);
      if (it.reload) this.qualityNote = note;
    }
    this.controls.set(it.key, sync);
    row.append(label, control);
    return note ? h('div', { class: 'hs-rowwrap' }, row, note) : row;
  }

  _syncSettings() { for (const sync of this.controls.values()) sync(); }
  _apply(patch) { this._applying = true; try { this.game.applySettings(patch); } finally { this._applying = false; } }

  _setPendingQuality(q) {
    this._pendingQuality = q === this.game.settings.quality ? null : q;
    this.applyBtn.hidden = !this._pendingQuality;
    if (this.qualityNote) this.qualityNote.classList.toggle('pending', !!this._pendingQuality);
  }
  _discardQuality() { this._setPendingQuality(this.game.settings.quality); this._syncSettings(); }

  // Quality changes shaders and buffer sizes, which only a fresh start can do. Progress is saved
  // first; an address that names a quality (?q=low, for testing) is updated so it does not win.
  _applyQuality() {
    const q = this._pendingQuality; if (!q) return;
    this.game.applySettings({ quality: q });
    try { if (this.game.play && this.game.play.save) this.game.play.save(); } catch (e) { /* saving is best effort */ }
    const u = new URL(location.href);
    if (u.searchParams.has('q')) { u.searchParams.set('q', q); location.replace(u.href); } else location.reload();
  }
}

const humanize = (id) => String(id).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
