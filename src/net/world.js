// The shared world: what players in one room have done to it together (a valve opened, the
// lamps switched on). Pure logic: no three.js, no page.
//
// Each world flag is one ENTRY: its value, a number n, and who set it (by). Whenever two pages
// disagree about a flag, the entry with the higher n wins; at the same n the one with the larger
// `by` wins. Everyone applies the same rule to the same entries, so every page ends up with the
// same world, whatever order the entries arrive in (from the shared document, from other
// players' presence, from our own save). n is a "Lamport clock": a change made here gets a
// number one higher than any number seen so far, so it beats everything it could have seen.
//
// What each page brings along from its own save counts as n = 0 (older than anything done in the
// room). Between two saves, progress wins: a valve open in one save opens it for both, which is
// what playing together should feel like.
//
// Tokens are not here: they stay personal (each player finds their own).
import { ID_RE, isValue } from './protocol.js';

const MAX_IDS = 200;      // a page that sends thousands of made-up flags does not fill our memory

// Does entry a beat entry b?
export function beats(a, b) {
  if (!b) return true;
  if (!a) return false;
  if (a.n !== b.n) return a.n > b.n;
  if (a.n === 0 && !!a.v !== !!b.v) return !!a.v;       // two saves: progress wins
  return String(a.by) > String(b.by);
}

export class SharedWorld {
  constructor(me = '') {
    this.me = String(me);
    this.entries = new Map();     // id -> { v, n, by }
    this.clock = 0;               // the highest n seen
  }

  get(id) { return this.entries.get(id) || null; }
  has(id) { return this.entries.has(id); }
  value(id, fallback) { const e = this.entries.get(id); return e ? e.v : fallback; }

  // From our own save: counts as older than anything done in the room.
  seed(id, value) {
    if (!ID_RE.test(id) || !isValue(value)) return false;
    return this.merge(id, value, 0, this.me);
  }

  // We changed it here. Returns the new entry, or null when nothing changed.
  set(id, value) {
    if (!ID_RE.test(id) || !isValue(value)) return null;
    const cur = this.entries.get(id);
    if (cur && cur.v === value) return null;
    const e = { v: value, n: this.clock + 1, by: this.me };
    this.clock = e.n;
    this.entries.set(id, e);
    return e;
  }

  // An entry from elsewhere (the shared document, another player). Returns true when the VALUE
  // changed (then the world must change to match); false when it lost or said the same thing.
  merge(id, value, n, by) {
    if (!ID_RE.test(id) || !isValue(value) || !Number.isInteger(n) || n < 0 || n > 1e9) return false;
    if (n > this.clock) this.clock = n;
    const cur = this.entries.get(id), e = { v: value, n, by: String(by || '') };
    if (!cur && this.entries.size >= MAX_IDS) return false;
    if (!beats(e, cur)) return false;
    this.entries.set(id, e);
    return !cur || cur.v !== value;
  }

  // Would this entry change the value? (Asked before applying a change from a player who may be
  // sending too many.)
  wouldChange(id, value, n, by) {
    if (!ID_RE.test(id) || !isValue(value) || !Number.isInteger(n) || n < 0 || n > 1e9) return false;
    const cur = this.entries.get(id);
    return beats({ v: value, n, by: String(by || '') }, cur) && (!cur || cur.v !== value);
  }

  // The entries to tell others about, newest first: [[id, value, n, by], ...]
  list(limit = 40) {
    return [...this.entries].sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1)).slice(0, limit).map(([id, e]) => [id, e.v, e.n, e.by]);
  }
}
