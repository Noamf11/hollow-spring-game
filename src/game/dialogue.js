// Talking: the townsfolk who stayed in Hollow Spring, and the echoes of 1912.
//
// Pure logic, no three.js, so Node can test it. The people, their lines and the echoes are data,
// one file per zone in src/game/dialogue/<zone>.js, merged by src/game/dialogue/index.js into
//   CAST = { npcs: [...], nodes: [...], echoes: [...] }
//
//   a townsperson  { id: 'greatHall.npc.marta', name, kind: 'townsfolk', zone, pos: [x, y, z], yaw,
//                    pose: 'stand' | 'sit' | 'lean' | 'work', look: {...} (see src/actors/npc.js),
//                    show: condition (optional: here only while true),
//                    talk: [{ when: condition, node: 'greatHall.marta.hello' }, { node }] }
//                    (the first entry whose `when` holds is how the talk opens)
//   a line         { id, speaker: npc id | 'player', text, set: { flag: value } (when shown),
//                    choices: [{ text, next, need: condition, set }] (optional), next (no choices) }
//   an echo        { id, zone, title, at: [x, y, z], radius, when: condition,
//                    figures: [{ id, name, look, pos, yaw, pose, path: [[x, z, t], ...] }],
//                    lines: [{ who: figure id, text, t }], set: {...} (when it has played) }
//
// Conditions are the quest system's (check() in src/game/quests.js), read through the same
// context the quests use, so a talk can wait for a quest, a token count or a room visited.
//
// Flags this sets, through the setter it is given (the zones' own path: saved, shared in co-op,
// seen by the quests):
//   seen:<line id>   every line, when it is shown (the ':' keeps it out of the shared world, so
//                    what YOU heard stays yours when playing together)
//   <echo id>        an echo, once it has played to its end (it never plays again)
//   and every `set` of a line, a choice or an echo.
//
// One conversation at a time, and one echo at a time; neither is saved half way (a talk left by
// closing the page starts again from its opening line).
//
// Events (onEvent), for the talk box, the figures and the sound:
//   { type: 'start', npc, name, cue: 'talkOpen' }            a talk opens
//   { type: 'line', npc, node, speaker, name, text, choices: [text] | null, seconds }
//   { type: 'choices', npc, node, choices: [{ n: 1.., text }] }
//   { type: 'end', npc, node, why: 'done' | 'left' | 'missing' }
//   { type: 'echoStart', echo, title, zone, at, length, cue: 'echoShimmer' }
//   { type: 'echoLine', echo, who, name, text, t, seconds }
//   { type: 'echoEnd', echo, title, done: true (played to the end) | false (left half way) }
//   { type: 'cast', npcs: [ids], echoes: [ids] }             people or echoes were added
import { check } from './quests.js';
import { TUNING } from '../tuning.js';

const T = TUNING.talk;
const MAX_STEPS = 400;      // lines in one talk: a loop in the data ends the talk instead of the game
export const POSES = ['stand', 'sit', 'lean', 'work'];

// How long a line needs to be read (seconds).
export function readTime(text) {
  const n = String(text || '').length;
  return Math.min(T.readMax, Math.max(T.readMin, T.readBase + n * T.readPerChar));
}

// When an echo is over: its last line read, its last walk done, a short pause, the fade.
export function echoLength(e) {
  let end = 0;
  for (const l of e.lines || []) end = Math.max(end, (l.t || 0) + readTime(l.text));
  for (const f of e.figures || []) for (const p of f.path || []) end = Math.max(end, p[2] || 0);
  return end + T.echoTail + T.echoFadeOut;
}

// Mistakes in the data, as plain sentences (empty when all is well). Unknown ids, a line whose
// `next` leads nowhere, an echo line for a figure that is not there...
export function validateCast({ npcs = [], nodes = [], echoes = [] } = {}) {
  const out = [], ids = new Set(), nodeIds = new Set(nodes.map((n) => n.id)), npcIds = new Set(npcs.map((n) => n.id));
  const unique = (id, what) => { if (typeof id !== 'string' || !id) out.push(`${what} without an id`); else if (ids.has(id)) out.push(`${id} is defined twice`); else ids.add(id); };
  const vec = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
  const flags = (set, where) => { if (set === undefined) return; if (!set || typeof set !== 'object') { out.push(`${where}: set must be an object`); return; }
    for (const [k, v] of Object.entries(set)) if (!['boolean', 'number', 'string'].includes(typeof v)) out.push(`${where}: flag ${k} must be true/false, a number or a text`); };
  for (const p of npcs) {
    unique(p.id, 'a townsperson');
    if (!p.name) out.push(`${p.id}: no name`);
    if (!p.zone) out.push(`${p.id}: no zone`);
    if (!vec(p.pos, 3)) out.push(`${p.id}: pos must be [x, y, z]`);
    if (p.pose && !POSES.includes(p.pose)) out.push(`${p.id}: unknown pose ${p.pose}`);
    if (!Array.isArray(p.talk) || !p.talk.length) out.push(`${p.id}: nothing to say (talk is empty)`);
    else for (const t of p.talk) if (!nodeIds.has(t.node)) out.push(`${p.id}: talk opens with ${t.node}, which is not a line`);
  }
  for (const n of nodes) {
    unique(n.id, 'a line');
    if (typeof n.text !== 'string' || !n.text) out.push(`${n.id}: no text`);
    if (n.speaker !== 'player' && !npcIds.has(n.speaker)) out.push(`${n.id}: speaker ${n.speaker} is not a townsperson (or 'player')`);
    if (n.next !== undefined && !nodeIds.has(n.next)) out.push(`${n.id}: next ${n.next} is not a line`);
    if (n.choices !== undefined && (!Array.isArray(n.choices) || !n.choices.length)) out.push(`${n.id}: choices must be a list`);
    for (const [i, c] of (n.choices || []).entries()) {
      if (typeof c.text !== 'string' || !c.text) out.push(`${n.id}: choice ${i + 1} has no text`);
      if (c.next !== undefined && !nodeIds.has(c.next)) out.push(`${n.id}: choice ${i + 1} leads to ${c.next}, which is not a line`);
      flags(c.set, `${n.id} choice ${i + 1}`);
    }
    // the keys are 1, 2 and 3: more choices may be written if `need` keeps it to three at a time
    if ((n.choices || []).filter((c) => c.need === undefined).length > 3) out.push(`${n.id}: more than 3 choices (the keys are 1, 2 and 3)`);
    flags(n.set, n.id);
  }
  for (const e of echoes) {
    unique(e.id, 'an echo');
    if (!e.zone) out.push(`${e.id}: no zone`);
    if (!vec(e.at, 3)) out.push(`${e.id}: at must be [x, y, z]`);
    if (!(e.radius > 0)) out.push(`${e.id}: radius must be more than 0`);
    const figs = new Set();
    for (const f of e.figures || []) {
      if (figs.has(f.id)) out.push(`${e.id}: figure ${f.id} twice`); figs.add(f.id);
      if (!vec(f.pos, 3)) out.push(`${e.id}: figure ${f.id} pos must be [x, y, z]`);
      if (f.pose && !POSES.includes(f.pose)) out.push(`${e.id}: figure ${f.id} has unknown pose ${f.pose}`);
      let last = 0;
      for (const p of f.path || []) {
        if (!vec(p, 3)) { out.push(`${e.id}: figure ${f.id} path points must be [x, z, t]`); continue; }
        if (p[2] < last) out.push(`${e.id}: figure ${f.id} path goes back in time at t = ${p[2]}`);
        last = p[2];
      }
    }
    if (!figs.size) out.push(`${e.id}: no figures`);
    let last = 0;
    for (const l of e.lines || []) {
      if (!figs.has(l.who)) out.push(`${e.id}: a line for ${l.who}, who is not one of its figures`);
      if (!Number.isFinite(l.t) || l.t < last) out.push(`${e.id}: line times must grow (${l.t})`);
      else last = l.t;
    }
    flags(e.set, e.id);
  }
  return out;
}

export class Dialogue {
  // ctx: the quests' condition context ({ flag(name), tokens(zone), visited(id), ... }): the very
  //      object the quest book reads, so whatever the quests can ask, a talk can ask too.
  // set(name, value): how a flag is set (the zones' path: saved, shared in co-op).
  constructor({ ctx, set, onEvent = null } = {}) {
    if (!ctx || typeof ctx.flag !== 'function') throw new Error('Dialogue needs a condition context with flag()');
    this.ctx = ctx;
    this._set = set || (() => {});
    this.onEvent = onEvent;
    this.npcs = new Map(); this.nodes = new Map(); this.echoes = new Map();
    this.conv = null;           // the talk going on: { npc, node, choices, steps }
    this.echo = null;           // the echo playing: { def, t, next, length, figures }
    this.where = null;          // the zone the player was last in (an echo stops when it changes)
  }

  // ---- the cast ------------------------------------------------------------------------------
  // Adds people, lines and echoes (a zone's data, or a test's). Ids must be new.
  add({ npcs = [], nodes = [], echoes = [] } = {}) {
    const clash = (map, id) => { if (map.has(id)) throw new Error(`dialogue: ${id} is defined twice`); };
    for (const n of nodes) clash(this.nodes, n.id);
    for (const p of npcs) clash(this.npcs, p.id);
    for (const e of echoes) clash(this.echoes, e.id);
    for (const n of nodes) this.nodes.set(n.id, n);
    for (const p of npcs) this.npcs.set(p.id, p);
    for (const e of echoes) this.echoes.set(e.id, e);
    if (npcs.length || echoes.length) this._emit({ type: 'cast', npcs: npcs.map((p) => p.id), echoes: echoes.map((e) => e.id) });
    return this;
  }

  // Every flag name a line, a choice or an echo may set (co-op listens for these).
  flagNames() {
    const out = new Set();
    const add = (set) => { if (set) for (const k of Object.keys(set)) out.add(k); };
    for (const n of this.nodes.values()) { add(n.set); for (const c of n.choices || []) add(c.set); }
    for (const e of this.echoes.values()) { out.add(e.id); add(e.set); }
    return [...out];
  }

  is(cond) { return check(cond, this.ctx); }
  nameOf(id) { return id === 'player' ? 'You' : (this.npcs.get(id) || {}).name || ''; }

  // ---- who is here ---------------------------------------------------------------------------
  shown(id) { const p = this.npcs.get(id); return !!p && this.is(p.show); }
  present(zone) { return [...this.npcs.values()].filter((p) => p.zone === zone && this.is(p.show)); }

  // The line a talk with this person would open with now, or null (nothing to say).
  opening(id) {
    const p = this.npcs.get(id);
    if (!p || !this.is(p.show)) return null;
    for (const t of p.talk || []) if (this.nodes.has(t.node) && this.is(t.when)) return t.node;
    return null;
  }
  canTalk(id) { return !this.conv && !!this.opening(id); }

  // ---- a conversation ------------------------------------------------------------------------
  get talking() { return !!this.conv; }

  // What the talk box shows now: { npc, name, node, speaker, text, choices: [text] } or null.
  get current() {
    const c = this.conv; if (!c || !c.node) return null;
    const n = this.nodes.get(c.node);
    return { npc: c.npc, name: this.nameOf(n.speaker), node: n.id, speaker: n.speaker, text: n.text, choices: c.choices.map((x) => x.text) };
  }

  start(id) {
    if (this.conv) return false;
    const first = this.opening(id);
    if (!first) return false;
    this.conv = { npc: id, node: null, choices: [], steps: 0 };
    this._emit({ type: 'start', npc: id, name: this.nameOf(id), cue: 'talkOpen' });
    this._show(first);
    return true;
  }

  // On to the next line (E, Space, a click). Not while choices wait for an answer.
  next() {
    const c = this.conv; if (!c || c.choices.length) return false;
    const n = this.nodes.get(c.node);
    if (n && n.next) this._show(n.next); else this.end('done');
    return true;
  }

  // Answer with choice i (0, 1, 2: the keys 1, 2, 3) of those shown.
  choose(i) {
    const c = this.conv; if (!c) return false;
    const ch = c.choices[i]; if (!ch) return false;
    this._apply(ch.set);
    if (!this.conv) return true;              // (a choice's flags may have ended things: nothing does yet)
    if (ch.next) this._show(ch.next); else this.end('done');
    return true;
  }

  leave() { if (!this.conv) return false; this.end('left'); return true; }

  end(why = 'done') {
    const c = this.conv; if (!c) return;
    this.conv = null;
    this._emit({ type: 'end', npc: c.npc, node: c.node, why });
  }

  _show(id) {
    const c = this.conv, n = this.nodes.get(id);
    if (!n || ++c.steps > MAX_STEPS) { this.end('missing'); return; }
    c.node = id;
    this._flag('seen:' + id, true);
    this._apply(n.set);
    // the choices whose `need` holds now (after this line's own flags are set)
    c.choices = (n.choices || []).filter((ch) => this.is(ch.need)).slice(0, 3);
    const texts = c.choices.length ? c.choices.map((ch) => ch.text) : null;
    this._emit({ type: 'line', npc: c.npc, node: id, speaker: n.speaker, name: this.nameOf(n.speaker), text: n.text, choices: texts, seconds: readTime(n.text) });
    if (texts) this._emit({ type: 'choices', npc: c.npc, node: id, choices: texts.map((text, i) => ({ n: i + 1, text })) });
  }

  // ---- echoes --------------------------------------------------------------------------------
  played(id) { return !!this.ctx.flag(id); }
  // Echoes seen to the end, in the order they were added (the journal lists their titles).
  seenEchoes() { return [...this.echoes.values()].filter((e) => this.played(e.id)); }
  // The echo playing now: { id, t, length } or null.
  get playing() { const e = this.echo; return e ? { id: e.def.id, t: e.t, length: e.length } : null; }

  // Every frame of play. at: { zone, pos: { x, y, z } } where the player's feet are.
  update(dt, at) {
    const zone = at ? at.zone : null, p = at ? at.pos : null;
    if (this.echo) {
      const e = this.echo, d = e.def;
      // walking away (or out of the zone) stops it; it plays again from the start next time
      if (zone !== d.zone || !p || this._dist(d, p) > d.radius * T.echoLeave) { this._stopEcho(false); return; }
      e.t += dt;
      const lines = d.lines || [];
      while (e.next < lines.length && lines[e.next].t <= e.t) {
        const l = lines[e.next], nl = lines[e.next + 1];
        const seconds = nl ? Math.min(readTime(l.text), Math.max(1.2, nl.t - l.t)) : readTime(l.text);
        const fig = (d.figures || []).find((f) => f.id === l.who);
        this._emit({ type: 'echoLine', echo: d.id, who: l.who, name: fig ? fig.name || '' : '', text: l.text, t: l.t, seconds });
        e.next++;
      }
      if (e.t >= e.length) this._stopEcho(true);
      return;
    }
    if (this.conv || !zone || !p) return;     // one thing at a time: an echo waits for a talk to end
    for (const d of this.echoes.values()) {
      if (d.zone !== zone || this.played(d.id) || this._dist(d, p) > d.radius || Math.abs(p.y - d.at[1]) > T.echoHeight || !this.is(d.when)) continue;
      this.echo = { def: d, t: 0, next: 0, length: echoLength(d) };
      this._emit({ type: 'echoStart', echo: d.id, title: d.title || '', zone: d.zone, at: d.at, length: this.echo.length, cue: 'echoShimmer' });
      this.update(0, at);                   // a line at t = 0 shows at once
      return;
    }
  }

  // Stop the echo now (tests, the console; a zone change does it by itself).
  stopEcho() { if (this.echo) this._stopEcho(false); }

  _stopEcho(done) {
    const d = this.echo.def;
    this.echo = null;
    if (done) { this._flag(d.id, true); this._apply(d.set); }
    this._emit({ type: 'echoEnd', echo: d.id, title: d.title || '', done });
  }

  _dist(d, p) { return Math.hypot(p.x - d.at[0], p.z - d.at[2]); }

  // ---- inside --------------------------------------------------------------------------------
  _apply(set) { if (set) for (const [k, v] of Object.entries(set)) this._flag(k, v); }
  _flag(name, value) { if (this.ctx.flag(name) !== value) this._set(name, value); }
  _emit(e) { if (this.onEvent) this.onEvent(e); }
}
