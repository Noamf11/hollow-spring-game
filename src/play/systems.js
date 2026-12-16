// Systems used across the whole town, not tied to one zone:
//   quests and the journal (J)   src/game/quests.js (rules), src/game/quests/<zone>.js (data), src/ui/journal.js
//   the map (M)                  src/game/places.js (arithmetic), zone.map (each zone's plan), src/ui/map.js
//   the helper robot (Q)         src/game/robot.js (rules), src/actors/robot.js (figure)
//   townsfolk and echoes (E)     src/play/talk.js (rules in src/game/dialogue.js, data in src/game/dialogue/)
//   the story's guidance         src/play/story.js (game.story): the objective on the HUD, its marker,
//                                Dutoit's reminders, the names of the areas you come into
//
// CONTRACT (main.js):
//   new Systems(game)       after game.play exists and BEFORE the zones' .play.js files run (they
//                           register the helper's targets through game.helper)
//   systems.update(dt)      every frame, paused or not (the journal and map animate while paused)
//   systems.open('journal' | 'map'), systems.close()   (also J, M, Escape)
//   game.helper             the Helper (src/actors/robot.js): zones call game.helper.target({...})
//                           and game.helper.restAt(zone, [x, y, z], yaw)
//   events: 'helper' (each of its events), 'quest' (each quest event)
// Sound cue ids played through game.audio.play(id): journalOpen, journalClose, mapOpen, mapClose,
// questStart, questStep, questDone, questHint, note, and the helper's (see src/game/robot.js).
import { Quests } from '../game/quests.js';
import { roomsAt } from '../game/places.js';
import { Helper } from '../actors/robot.js';
import { Journal } from '../ui/journal.js';
import { MapPage } from '../ui/map.js';
import { Talk } from './talk.js';     // [talk]
import * as greatHallQuests from '../game/quests/greatHall.js';
import * as kursaalQuests from '../game/quests/kursaal.js';
import * as townQuests from '../game/quests/town.js';
import * as deepQuests from '../game/quests/deep.js';
import { Radio } from '../game/radio.js';
import { Story } from './story.js';
import { linkFiles } from '../game/story/chain.js';

// Every zone's quest file, linked into the story's one chain of missions (src/game/story/chain.js:
// each starts when the one before is complete). A quest also waits for its own start condition
// (the Kursaal's: once the player has been there).
const QUEST_FILES = linkFiles([greatHallQuests, kursaalQuests, townQuests, deepQuests]);
const PAGES = ['journal', 'map'];

export class Systems {
  constructor(game) {
    this.game = game;
    const play = game.play, state = play.state;
    this.quests = new Quests(state, {
      // counted the way play.js counts them: by the zone each token was registered in
      tokens: (set) => ({ n: play.tokens.filter((t) => (t.set || t.zone) === set && state.hasToken(t.id)).length, total: play.totals.get(set) || 0 }),
      visited: (id) => state.hasVisited(id),
    }, (e) => this._questEvent(e));
    // the company's dive radio (src/game/radio.js): its lines show as they come
    this.radio = new Radio(state, this.quests.ctx, (l) => { if (game.ui) game.ui.toast('Radio  ' + l.text, 8); game.events.emit('radio', l); });
    this.helper = game.helper = new Helper(game, { zone: 'greatHall', pos: [0, 0, 0] });
    this.journal = new Journal(game, this);
    this.map = new MapPage(game, this);
    if (game.ui && game.ui.addScreen) { game.ui.addScreen('journal', this.journal.el); game.ui.addScreen('map', this.map.el); }
    this.talk = game.talk = new Talk(game, this);      // [talk] the townsfolk and the echoes of 1912
    this.story = game.story = new Story(game, this);
    this._questT = 0; this._placeT = 0; this._booted = false;
    this._prompt = null; this._playHad = false;
    if (typeof window !== 'undefined') this._listen();
  }

  // ---- pages ---------------------------------------------------------------------------------
  get page() { const s = this.game.ui && this.game.ui.screen; return PAGES.includes(s) ? s : null; }

  open(name) {
    const g = this.game;
    if (!g.started || !PAGES.includes(name)) return false;
    if (this.page === name) return true;
    if (!this.page) {
      if (g.paused) return false;                 // the pause menu is up: it has the keyboard
      // paused first, then the mouse let go: losing the lock while playing would open the pause menu
      g.paused = true;
      try { g.player.input.unlock(); } catch (e) { /* not locked */ }
      g.events.emit('pause', true);
    }
    this._cue(name === 'journal' ? 'journalOpen' : 'mapOpen');
    if (name === 'journal') this.journal.refresh(); else this.map.refresh();
    g.ui.setStack([name]);
    g.ui.root.classList.add('hs-page-open');      // the words over the picture hide under the page (systems.css)
    return true;
  }

  // Back to playing. The mouse is locked again only from a click (the Close button): browsers
  // allow the lock only there. After J, M or Escape the next click on the game locks it, as after
  // any time the lock was lost while playing (src/player/input.js).
  close(fromClick = false) {
    const g = this.game, was = this.page;
    if (!was) return false;
    this._cue(was === 'journal' ? 'journalClose' : 'mapClose');
    g.ui.setStack([]);
    g.ui.root.classList.remove('hs-page-open');
    g.paused = false;
    g.events.emit('pause', false);
    try { if (fromClick && !g.test) g.player.input.lock(); } catch (e) { /* the drag fallback takes over */ }
    return true;
  }

  // ---- every frame ---------------------------------------------------------------------------
  update(dt) {
    const g = this.game, playing = g.started && !g.paused;
    // (the quests are read once every zone has registered its tokens, so the counts are right)
    if (!this._booted) { this._booted = true; for (const f of QUEST_FILES) this.quests.add(f); }
    this.helper.update(dt);
    this.talk.update(dt, playing);     // [talk]
    if (playing) {
      this._placeT -= dt;
      if (this._placeT <= 0) { this._placeT = 0.25; this._visit(); }
      this._questT -= dt;
      if (this._questT <= 0) {
        this._questT = 0.5;
        // a mission just completed: look again at once, so the next one opens in the same moment
        // (the objective on the screen goes straight from one to the next)
        if (this.quests.update().some((e) => e.type === 'complete')) this.quests.update();
        if (this.radio) this.radio.update();
      }
    }
    this.story.update(dt);
    this._showPrompt(playing || (g.test && !g.paused));
    if (this.page === 'map') this.map.update(dt);
    // (also when something else changed the screens, such as going back to the title)
    if (g.ui && g.ui.root && g.ui.root.classList.contains('hs-page-open') !== !!this.page) g.ui.root.classList.toggle('hs-page-open', !!this.page);
  }

  // The zone and the rooms the player stands in (the map fades them in; quests may ask).
  _visit() {
    const g = this.game, z = g.world.current, p = g.player && g.player.position;
    if (!z || !p) return;
    const st = g.play.state;
    st.visit(z.name);
    if (z.map) for (const id of roomsAt(z.map, p.x, p.y, p.z)) st.visit(z.name + '.' + id);
  }

  // Looking at something the helper can be sent to (or at the helper): 'Q  Send the helper to
  // the grille' under the middle of the screen, unless the play layer has its own prompt there.
  _showPrompt(active) {
    const g = this.game, play = g.play, playHas = !!(play && play._prompt);
    let text = null;
    if (active && !playHas && !(play && play.carried)) text = this.helper.promptFor(this.helper.aimed());
    // the play layer's prompt went away (it cleared the line): ours has to be shown again
    const again = text && this._playHad && !playHas;
    if (text !== this._prompt || again) {
      if (text) g.ui.prompt(text, 0);
      else if (this._prompt && !playHas) g.ui.prompt(null, 0);     // only clear what is ours
      this._prompt = text;
    }
    this._playHad = playHas;
  }

  _questEvent(e) {
    const g = this.game;
    if (g.ui) {
      if (e.type === 'hint') g.ui.toast('Journal  A new hint about what to do next', 3);
      else if (e.line) g.ui.toast(e.line, e.type === 'step' ? 3.4 : 3);
    }
    this._cue(e.cue);
    g.events.emit('quest', e);
  }

  _cue(id) { try { if (id && this.game.audio) this.game.audio.play(id, { volume: 0.6 }); } catch (e) { /* sound is optional */ } }

  // ---- keys ----------------------------------------------------------------------------------
  // Read by their place on the keyboard (KeyboardEvent.code), like the player's keys.
  _listen() {
    const typing = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
    // Escape closes the journal or the map, before anything else hears it (the player's input
    // would otherwise take it as "pause").
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.page) return;
      e.preventDefault(); e.stopPropagation(); this.close();
    }, true);
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
      const g = this.game, page = this.page;
      if (e.code === 'KeyJ' || e.code === 'KeyM') {
        const want = e.code === 'KeyJ' ? 'journal' : 'map';
        if (page === want) { e.preventDefault(); this.close(); }
        else if (page || (g.started && !g.paused && !(g.ui && g.ui.screen))) { e.preventDefault(); this.open(want); }
        return;
      }
      if (e.code === 'KeyQ' && !page && g.started && !g.paused && !(g.ui && g.ui.screen)) { e.preventDefault(); this.helper.command(); }
    });
  }
}
