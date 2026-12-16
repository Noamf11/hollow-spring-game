// The journal (J): what you are doing now, step by step, with a hint that gets clearer the longer
// a step takes; the other quests you know of; the notes and score pages you have found; and the
// brass tokens per zone. A page in the menus' own style (smoked glass, brass, a book serif).
// The game is paused while it is open (src/play/systems.js opens and closes it).
//
// Keyboard: Tab and the arrow keys move between the quests and notes, Enter opens one,
// J or Escape closes. Mouse: click a quest or a note to read it; Close.
import { h } from './dom.js';

const minutes = (s) => { const m = Math.floor(s / 60); return m < 1 ? 'less than a minute' : m === 1 ? 'one minute' : m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
const ZONE_NAMES = { greatHall: 'The Great Hall', kursaal: 'The Kursaal', square: 'The square' };
const zoneName = (game, id) => { const z = game.world && game.world.zones.get(id); return (z && z.map && z.map.name) || ZONE_NAMES[id] || String(id); };

export class Journal {
  constructor(game, systems) {
    this.game = game; this.sys = systems;
    this.shown = null;        // the quest on the left page (null: the current one)
    this.note = null;         // the note being read on the right page
    this.whereEl = h('p', { class: 'hs-where', 'data-box': '' });
    this.questEl = h('div', { class: 'hs-jquest' });
    this.listEl = h('nav', { class: 'hs-jlist', 'aria-label': 'Quests' });
    this.foundEl = h('div', { class: 'hs-jfound' });
    this.closeBtn = h('button', { type: 'button', class: 'hs-btn', 'data-box': '', 'data-default': '', onclick: () => { this._sound(); systems.close(true); } }, 'Close', h('kbd', { class: 'hs-jkey' }, 'J'));
    this.mapBtn = h('button', { type: 'button', class: 'hs-btn', 'data-box': '', onclick: () => { this._sound(); systems.open('map'); } }, 'Map', h('kbd', { class: 'hs-jkey' }, 'M'));
    this.el = h('section', { class: 'hs-screen hs-book hs-journal', 'aria-label': 'Journal' },
      h('div', { class: 'hs-book-inner' },
        h('div', { class: 'hs-orn', 'aria-hidden': 'true' }),
        h('h2', { class: 'hs-heading', 'data-box': '' }, 'Journal'),
        this.whereEl,
        h('div', { class: 'hs-jgrid' },
          h('div', { class: 'hs-jcol' }, this.questEl, h('h3', { class: 'hs-gtitle', 'data-box': '' }, 'Other quests'), this.listEl),
          h('div', { class: 'hs-jcol' }, this.foundEl)),
        h('div', { class: 'hs-foot' }, this.mapBtn, this.closeBtn)));
    // arrow keys walk through the page's buttons, top to bottom, like the menus
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const list = [...this.el.querySelectorAll('button')].filter((b) => !b.hidden && b.offsetParent !== null);
      const i = list.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault();
      list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length].focus();
    });
  }

  // Fill the page from the quest book and the save. Called when the journal opens.
  refresh() {
    const g = this.game, q = this.sys.quests, zone = g.world.current ? g.world.current.name : null;
    q.update({ silent: false });
    const playTime = (g.play && g.play.state.data.playTime) || 0;
    this.whereEl.textContent = `${zoneName(g, zone)}  ·  ${minutes(playTime)} in Hollow Spring`;
    const all = q.list(), cur = q.current(zone);
    if (this.shown && !all.some((v) => v.id === this.shown)) this.shown = null;
    const view = (this.shown && q.view(this.shown)) || cur || all[0] || null;
    this._quest(view, view && cur && view.id === cur.id);
    this._list(all, view);
    this._found();
  }

  _quest(v, isCurrent) {
    if (!v) { this.questEl.replaceChildren(h('h3', { class: 'hs-gtitle', 'data-box': '' }, 'Now'), h('p', { class: 'hs-jabout', 'data-box': '' }, 'Nothing to do but look around.')); return; }
    const steps = v.steps.map((s) => h('li', { class: 'hs-jstep' + (s.done ? ' done' : '') + (s.current ? ' current' : '') },
      h('span', { class: 'hs-jmark', 'aria-hidden': 'true' }),
      h('span', { class: 'hs-jtext', 'data-box': '' }, s.text, s.progress ? h('b', { class: 'hs-jcount' }, `${s.progress.n} / ${s.progress.total}`) : null),
      h('span', { class: 'hs-sr' }, s.done ? ' (done)' : s.current ? ' (now)' : '')));
    const hint = v.hint ? h('p', { class: 'hs-jhint', 'data-box': '' }, h('span', { class: 'hs-jhint-k' }, v.hint.level > 0 ? 'A clearer thought' : 'A thought'), v.hint.text) : null;
    this.questEl.replaceChildren(
      h('h3', { class: 'hs-gtitle', 'data-box': '' }, isCurrent ? 'Now' : v.state === 'done' ? 'Done' : 'Quest'),
      h('h4', { class: 'hs-jtitle', 'data-box': '' }, v.title),
      h('p', { class: 'hs-jabout', 'data-box': '' }, v.about),
      h('ol', { class: 'hs-jsteps' }, steps),
      hint);
  }

  // The other quests: the open ones as buttons; the finished ones on one line under them, so the
  // list stays on the page however far the story has gone.
  _list(all, shown) {
    const others = all.filter((v) => !shown || v.id !== shown.id);
    const done = others.filter((v) => v.state === 'done' && (!this.shown || v.id !== this.shown));
    const items = others.filter((v) => !done.includes(v)).map((v) => h('button', {
      type: 'button', class: 'hs-btn hs-jitem' + (v.state === 'done' ? ' done' : ''), 'data-box': '',
      onclick: () => { this._sound(); this.shown = v.id; this.refresh(); this._focus(`[data-quest="${v.id}"]`, '.hs-jquest'); },
      'data-quest': v.id,
    }, v.title, v.state === 'done' ? h('span', { class: 'hs-jdone' }, 'done') : null));
    if (shown && this.shown) items.unshift(h('button', { type: 'button', class: 'hs-btn hs-jitem', 'data-box': '', onclick: () => { this._sound(); this.shown = null; this.refresh(); } }, 'Back to what I am doing now'));
    if (done.length) items.push(h('p', { class: 'hs-jabout hs-jdoneline', 'data-box': '' }, h('span', { class: 'hs-jdone' }, 'done'), '  ', done.map((v) => v.title).join('  ·  ')));
    this.listEl.replaceChildren(...(items.length ? items : [h('p', { class: 'hs-jabout', 'data-box': '' }, 'None yet.')]));
  }

  _found() {
    const g = this.game, q = this.sys.quests, play = g.play;
    const parts = [];
    // brass tokens per zone (zones with tokens registered)
    const rows = [];
    if (play && play.totals) for (const [zone, total] of play.totals) {
      const n = play.tokens.filter((t) => t.zone === zone && play.state.hasToken(t.id)).length;
      rows.push(h('div', { class: 'hs-jrow', 'data-box': '' }, h('span', { class: 'hs-coin', 'aria-hidden': 'true' }), h('span', {}, zoneName(g, zone)), h('b', {}, `${n} / ${total}`)));
    }
    parts.push(h('h3', { class: 'hs-gtitle', 'data-box': '' }, 'Brass tokens'), ...(rows.length ? rows : [h('p', { class: 'hs-jabout', 'data-box': '' }, 'None found yet.')]));
    // notes, then score pages; the one being read opens under its title
    for (const [kind, title, none] of [['note', 'Notes', 'No notes found yet.'], ['score', 'Score pages', null]]) {
      const found = q.found(kind), total = q.total(kind);
      if (kind === 'score' && !found.length) continue;
      parts.push(h('h3', { class: 'hs-gtitle', 'data-box': '' }, title, kind === 'score' ? h('b', { class: 'hs-jcount' }, `${found.length} / ${total}`) : null));
      if (!found.length) { parts.push(h('p', { class: 'hs-jabout', 'data-box': '' }, none)); continue; }
      for (const n of found) {
        const open = this.note === n.id;
        parts.push(h('button', { type: 'button', class: 'hs-btn hs-jitem hs-jnote' + (open ? ' open' : ''), 'data-box': '', 'data-note': n.id, 'aria-expanded': open ? 'true' : 'false',
          onclick: () => { this._sound(); this.note = open ? null : n.id; this._found(); this._focus(`[data-note="${n.id}"]`); } }, n.title));
        if (open) parts.push(h('blockquote', { class: 'hs-jread', 'data-box': '' }, n.text));
      }
    }
    // [talk] the echoes of 1912 seen to the end, by their titles
    const talk = this.sys.talk;
    if (talk && talk.echoTotal()) {
      const seen = talk.echoesSeen();
      parts.push(h('h3', { class: 'hs-gtitle', 'data-box': '' }, 'Echoes', h('b', { class: 'hs-jcount' }, `${seen.length} / ${talk.echoTotal()}`)));
      if (!seen.length) parts.push(h('p', { class: 'hs-jabout', 'data-box': '' }, 'None seen yet.'));
      for (const e of seen) parts.push(h('div', { class: 'hs-jrow hs-jecho', 'data-box': '', 'data-echo': e.id }, h('span', { class: 'hs-jmark', 'aria-hidden': 'true' }), h('span', {}, e.title || e.id)));
    }
    // [/talk]
    this.foundEl.replaceChildren(...parts);
  }

  _focus(sel, fallback) {
    const el = this.el.querySelector(sel) || (fallback && this.el.querySelector(fallback + ' button')) || this.closeBtn;
    try { el.focus({ preventScroll: true }); } catch (e) { /* not focusable */ }
  }

  _sound() { try { if (this.game.audio) this.game.audio.play('ui', { volume: 0.4 }); } catch (e) { /* sound is optional */ } }
}
