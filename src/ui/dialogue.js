// The talk box and the echoes' subtitles (styles: src/ui/dialogue.css).
//
// The talk box is a slip of warm paper low on the screen, like the notes in the journal: who
// speaks, the line, and the answers to choose from. Keys: E, Space or Enter go on (or take the
// marked answer), 1-3 answer, the arrow keys (or W and S) move the mark, Escape leaves. The mouse:
// click the slip to go on, click an answer to give it. (src/play/talk.js reads the keys.)
//
// An echo's lines are soft words without a box, a name in small capitals over each, low on the
// screen: you can walk on while they play.
import { h, setStyle } from './dom.js';

export class TalkBox {
  // on: { next(fromClick), choose(i, fromClick) }
  constructor(game, on) {
    this.game = game; this.on = on;
    this.open = false; this.mark = 0; this.count = 0;
    this.nameEl = h('div', { class: 'hs-talk-name' });
    this.lineEl = h('p', { class: 'hs-talk-line' });
    this.choicesEl = h('ol', { class: 'hs-talk-choices' });
    this.goEl = h('span', { class: 'hs-talk-go' }, h('kbd', {}, 'E'), ' Go on');
    this.footEl = h('div', { class: 'hs-talk-foot', 'aria-hidden': 'true' }, this.goEl, h('span', {}, h('kbd', {}, 'Esc'), ' Leave'));
    this.card = h('div', { class: 'hs-talk-card', 'data-box': '' }, this.nameEl, this.lineEl, this.choicesEl, this.footEl);
    this.el = h('section', { class: 'hs-talk clickable', role: 'dialog', 'aria-label': 'Talking', 'aria-live': 'polite' }, this.card);
    // a click on the slip goes on; a click on an answer gives it (each button handles its own)
    this.card.addEventListener('click', (e) => {
      if (!this.open || e.button !== 0) return;
      const b = e.target.closest && e.target.closest('[data-choice]');
      if (b) on.choose(Number(b.dataset.choice), true);
      else if (!this.count) on.next(true);
    });
    this.card.addEventListener('mousedown', (e) => e.preventDefault());   // the game keeps the keyboard

    this.echoName = h('div', { class: 'hs-echo-name', 'data-box': '' });
    this.echoLine = h('div', { class: 'hs-echo-line', 'data-box': '' });
    this.echoEl = h('div', { class: 'hs-echo', 'aria-live': 'polite' }, this.echoName, this.echoLine);
    this.echoT = 0; this.echoA = 0;

    const root = game.ui && game.ui.root;
    if (root) {
      // under the menus and pages (they are later in the page), over the picture
      const after = game.ui.hud && game.ui.hud.el;
      if (after && after.parentNode === root) after.after(this.el, this.echoEl); else root.append(this.el, this.echoEl);
    }
  }

  // A line: { name, text, speaker, choices: [text] | null }.
  show(v) {
    this.open = true;
    this.el.classList.add('open');
    this._root(true);
    this.el.classList.toggle('player', v.speaker === 'player');
    this.nameEl.textContent = v.name || '';
    this.lineEl.textContent = v.speaker === 'player' ? v.text : `“${v.text}”`;
    const list = v.choices || [];
    this.count = list.length; this.mark = 0;
    this.choicesEl.replaceChildren(...list.map((text, i) => h('li', {},
      h('button', { type: 'button', class: 'hs-talk-choice', 'data-choice': String(i), tabindex: '-1',
        onmouseenter: () => this.setMark(i) }, h('kbd', {}, String(i + 1)), h('span', {}, text)))));
    this.choicesEl.hidden = !list.length;
    this.goEl.hidden = !!list.length;
    this.setMark(0);
  }

  setMark(i) {
    if (!this.count) return;
    this.mark = (i + this.count) % this.count;
    [...this.choicesEl.querySelectorAll('.hs-talk-choice')].forEach((b, k) => b.classList.toggle('marked', k === this.mark));
  }

  hide() {
    this.open = false; this.count = 0;
    this.el.classList.remove('open');
    this._root(false);
  }
  _root(on) { const r = this.game.ui && this.game.ui.root; if (r) r.classList.toggle('hs-talking', on); }

  // An echo's line, for `seconds`.
  echo(name, text, seconds) {
    this.echoName.textContent = name || '';
    this.echoLine.textContent = text;
    this.echoT = seconds;
  }
  echoStop() { this.echoT = Math.min(this.echoT, 0.4); }

  // Fades (in test mode at once, so pictures are exact).
  update(dt) {
    const test = this.game.test;
    this.echoT -= dt;
    const want = this.echoT > 0 ? 1 : 0;
    this.echoA = test ? want : want > this.echoA ? Math.min(1, this.echoA + dt / 0.5) : Math.max(0, this.echoA - dt / 0.9);
    setStyle(this.echoEl, 'opacity', this.echoA.toFixed(3));
    setStyle(this.echoEl, 'visibility', this.echoA > 0.001 ? 'visible' : 'hidden');
  }
}
