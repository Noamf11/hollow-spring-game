// Quests: what the player is trying to do, step by step, and how the journal talks about it.
//
// Pure logic, no three.js, so Node can test it. The quests themselves are data, one file per
// zone in src/game/quests/<zone>.js, which exports { quests: [...], notes: [...] }:
//
//   { id: 'greatHall.water', zone: 'greatHall', title: 'Warm water', about: 'a line of story',
//     order: 1,                     lower numbers are shown first in the journal
//     start: condition,             optional: the quest appears once this is true (default: at once)
//     steps: [{
//       id: 'wheel',
//       text: 'Find the missing handwheel and fit it',   what to do, as the journal says it
//       done: 'The handwheel is back on its spindle.',   the quiet line shown when it is done
//       when: condition,                                  the step is done once this is true
//       progress: { tokens: 'greatHall' } | { count: ['flag', ...] },   optional: '3 / 8'
//       target: { zone, pos: [x, y, z] },                 optional: marked on the map
//       hints: [{ after: 0, text, target }, { after: 150, text, target }, ...],
//     }] }
//
// Hints get clearer the longer a step takes: `after` is seconds of play since the step became the
// current one (the first step not yet done). A hint may bring its own map target (first the valve,
// later the exact window sill where the handwheel lies).
//
// Notes and score pages a zone hides: { id: 'greatHall.note.pumpLog', zone, kind: 'note' | 'score',
// title, text }. One counts as found once the flag with its id is true (the zone sets it).
//
// Conditions are written on the flags that the zones' .play.js files set:
//   'greatHall.valveOpen'                 that flag is true
//   { flag: 'x', is: 3 }                  that flag has exactly this value
//   { all: [c, c] }  { any: [c, c] }  { not: c }
//   { tokens: 'greatHall', min: 8 }       at least 8 tokens found in that zone; min: 'all' = all of them
//   { count: ['a', 'b'], min: 2 }         at least 2 of these flags are true
//   { visited: 'kursaal' }                the player has been in that zone (or room: 'greatHall.pool')
//   { done: 'greatHall.water' }           that quest is complete (how the story's missions follow one
//                                         another: src/game/story/chain.js). Asks ctx.done(id); the
//                                         Quests book's own ctx (quests.ctx) has it, so a caller outside
//                                         this file (the dialogue, the echoes) passes quests.ctx.
//
// Steps may be done in any order; once done, a step stays done (switching the lamps off again does
// not undo "light the hall"). A quest is complete when all its steps are.
//
// Saved (GameState data.quests): per quest whether it started and ended, the steps done, the
// current step, when it began (seconds of play) and the last hint level announced. Everything else
// follows from the flags, so a save made before a quest existed loads right: the first look at it
// is silent (sync), and steps already done then do not announce themselves again.
//
// Events, for the UI and the sound (onEvent):
//   { type: 'start', quest, line, cue: 'questStart' }        a quest appears in the journal
//   { type: 'step', quest, step, line, cue: 'questStep' }    a step is done (line = its done text)
//   { type: 'complete', quest, line, cue: 'questDone' }      the last step is done
//   { type: 'hint', quest, step, level, cue: 'questHint' }   a clearer hint is waiting in the journal
//   { type: 'note', note, line, cue: 'note' }                a note or score page was found

// ---------------------------------------------------------------------------- conditions
// ctx: { flag(name), tokens(zone) -> { n, total }, visited(id) -> bool, done(questId) -> bool }
export function check(cond, ctx) {
  if (cond === undefined || cond === null || cond === true) return true;
  if (cond === false) return false;
  if (typeof cond === 'string') return !!ctx.flag(cond);
  if (typeof cond === 'function') return !!cond(ctx);
  if (Array.isArray(cond)) return cond.every((c) => check(c, ctx));
  if (typeof cond !== 'object') return false;
  if ('all' in cond) return cond.all.every((c) => check(c, ctx));
  if ('any' in cond) return cond.any.some((c) => check(c, ctx));
  if ('not' in cond) return !check(cond.not, ctx);
  if ('flag' in cond) return 'is' in cond ? ctx.flag(cond.flag) === cond.is : !!ctx.flag(cond.flag);
  if ('tokens' in cond) {
    const t = ctx.tokens(cond.tokens) || { n: 0, total: 0 };
    return cond.min === 'all' || cond.min === undefined ? t.total > 0 && t.n >= t.total : t.n >= cond.min;
  }
  if ('count' in cond) return cond.count.filter((f) => !!ctx.flag(f)).length >= (cond.min ?? cond.count.length);
  if ('visited' in cond) return !!ctx.visited(cond.visited);
  if ('done' in cond) return !!(ctx.done && ctx.done(cond.done));
  return false;
}

// '3 / 8' for a step that counts something, or null.
export function progressOf(p, ctx) {
  if (!p) return null;
  if (p.tokens) { const t = ctx.tokens(p.tokens) || { n: 0, total: 0 }; return t.total > 0 ? { n: t.n, total: t.total } : null; }
  if (p.count) return { n: p.count.filter((f) => !!ctx.flag(f)).length, total: p.count.length };
  return null;
}

// Which hint applies after `elapsed` seconds on a step: the last one whose time has come.
export function hintLevel(hints, elapsed) {
  let level = -1;
  if (hints) hints.forEach((h, i) => { if (elapsed >= (h.after || 0)) level = i; });
  return level;
}

// ---------------------------------------------------------------------------- the quest book
export class Quests {
  // state: a GameState (src/game/state.js). ctx: { tokens(zone) -> { n, total }, visited(id) },
  // flags and play time are read from the state itself unless ctx gives its own.
  constructor(state, ctx = {}, onEvent = null) {
    this.state = state;
    this.onEvent = onEvent;
    this.defs = new Map();       // quest id -> definition
    this.noteDefs = new Map();   // note id -> definition
    this.ctx = {
      flag: ctx.flag || ((n) => state.flag(n)),
      tokens: ctx.tokens || ((zone) => ({ n: state.tokenCount(zone + '.'), total: 0 })),
      visited: ctx.visited || ((id) => (state.hasVisited ? state.hasVisited(id) : false)),
      // a quest is complete once its saved record says so (set below, in update)
      done: ctx.done || ((id) => { const r = state.quest(id); return !!(r && r.end); }),
    };
    this.time = ctx.time || (() => state.data.playTime || 0);
    this._notesSeen = new Set();
  }

  // A zone's quest file: { quests, notes }. New quests are looked at once, silently, so a saved
  // game does not announce everything it already did.
  add({ quests = [], notes = [] } = {}) {
    for (const n of notes) { this.noteDefs.set(n.id, n); if (this.ctx.flag(n.id)) this._notesSeen.add(n.id); }
    for (const q of quests) {
      if (this.defs.has(q.id)) throw new Error('quest ' + q.id + ' is defined twice');
      const ids = new Set();
      for (const s of q.steps) { if (ids.has(s.id)) throw new Error(`quest ${q.id}: step ${s.id} twice`); ids.add(s.id); }
      this.defs.set(q.id, q);
    }
    this.update({ silent: true });
    return this;
  }

  // Look at every quest against the flags now. Call it a few times a second while playing.
  update({ silent = false } = {}) {
    const ctx = this.ctx, now = this.time(), out = [];
    for (const q of this.defs.values()) {
      const old = this.state.quest(q.id);
      const rec = old ? { ...old, done: old.done.slice() } : { on: false, end: false, done: [], cur: null, since: now, hint: 0 };
      if (!rec.on) {
        if (!check(q.start, ctx)) continue;
        rec.on = true; rec.since = now;
        if (!silent) out.push({ type: 'start', quest: q.id, line: `New in the journal  ${q.title}`, cue: 'questStart' });
      }
      if (!rec.end) {
        for (const s of q.steps) {
          if (rec.done.includes(s.id) || !check(s.when, ctx)) continue;
          rec.done.push(s.id);
          if (!silent) out.push({ type: 'step', quest: q.id, step: s.id, line: s.done || s.text, cue: 'questStep' });
        }
        if (rec.done.length >= q.steps.length) {
          rec.end = true; rec.cur = null;
          if (!silent) out.push({ type: 'complete', quest: q.id, line: `Done  ${q.title}`, cue: 'questDone' });
        } else {
          const cur = q.steps.find((s) => !rec.done.includes(s.id));
          if (rec.cur !== cur.id) { rec.cur = cur.id; rec.since = now; rec.hint = 0; }
          // a clearer hint is waiting: say so once (the first hint is just the step's own advice)
          const level = hintLevel(cur.hints, now - rec.since);
          if (level > rec.hint) {
            rec.hint = level;
            if (!silent) out.push({ type: 'hint', quest: q.id, step: cur.id, level, cue: 'questHint' });
          }
        }
      }
      this.state.setQuest(q.id, rec);
    }
    for (const n of this.noteDefs.values()) {
      if (this._notesSeen.has(n.id) || !ctx.flag(n.id)) continue;
      this._notesSeen.add(n.id);
      if (!silent) out.push({ type: 'note', note: n.id, line: `${n.kind === 'score' ? 'Score page' : 'Note'}  ${n.title}`, cue: 'note' });
    }
    if (this.onEvent) for (const e of out) this.onEvent(e);
    return out;
  }

  // Everything the journal and the map need to know about one quest.
  view(id) {
    const q = this.defs.get(id); if (!q) return null;
    const rec = this.state.quest(id) || { on: false, end: false, done: [], cur: null, since: 0, hint: 0 };
    const ctx = this.ctx, elapsed = Math.max(0, this.time() - rec.since);
    const steps = q.steps.map((s) => ({ id: s.id, text: s.text, done: rec.done.includes(s.id), current: !rec.end && rec.cur === s.id, progress: progressOf(s.progress, ctx) }));
    const cur = rec.end || !rec.on ? null : q.steps.find((s) => s.id === rec.cur) || null;
    let hint = null, target = null;
    if (cur) {
      const level = hintLevel(cur.hints, elapsed);
      if (level >= 0) hint = { level, text: cur.hints[level].text, of: cur.hints.length };
      // the newest hint that names a place wins; otherwise the step's own place
      for (let i = level; i >= 0 && !target; i--) if (cur.hints[i].target) target = cur.hints[i].target;
      target = target || cur.target || null;
    }
    return { id, zone: q.zone, title: q.title, about: q.about || '', order: q.order ?? 9,
      state: rec.end ? 'done' : rec.on ? 'active' : 'hidden', steps, current: cur ? steps.find((s) => s.id === cur.id) : null, hint, target };
  }

  // Quests the player knows about (started), active ones first, then by order.
  list() {
    const all = [...this.defs.keys()].map((id) => this.view(id)).filter((v) => v.state !== 'hidden');
    return all.sort((a, b) => (a.state === b.state ? a.order - b.order : a.state === 'active' ? -1 : 1));
  }

  // The quest to show first: an active one in this zone, else any active one, else the last done.
  current(zone = null) {
    const l = this.list();
    return l.find((v) => v.state === 'active' && v.zone === zone) || l.find((v) => v.state === 'active') || null;
  }

  // Notes (kind 'note') or score pages (kind 'score') found so far, in the order they are listed.
  found(kind = 'note') {
    return [...this.noteDefs.values()].filter((n) => (n.kind || 'note') === kind && this.ctx.flag(n.id));
  }
  // How many of a kind exist (in the zones loaded so far).
  total(kind = 'note') { return [...this.noteDefs.values()].filter((n) => (n.kind || 'note') === kind).length; }
}
