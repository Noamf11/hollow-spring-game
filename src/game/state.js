// The game's memory: what the player has done (valves opened, lamps lit, tokens found).
//
// Pure logic, no three.js, so Node can test it. Everything the world shows that depends on the
// player's progress is decided from this object; the 3D side only reads it and draws.
//
// Saved as JSON. Every save carries a version number, so a save from an older build can be
// upgraded instead of breaking the game (see upgrade() below).

export const SAVE_VERSION = 1;

// Flags and items are looked up by names that come from a save file. A plain {} would answer
// for names like 'constructor' or '__proto__' too, so these maps have no prototype at all.
const table = () => Object.create(null);

export function freshState() {
  return {
    v: SAVE_VERSION,
    flags: table(),     // name -> true/false/number/text, e.g. 'greatHall.valveOpen': true
    tokens: [],         // ids of brass tokens found, e.g. 'greatHall.t3'
    items: table(),     // carryable things that moved: id -> { zone, pos: [x, y, z], rot (optional): [x, y, z, w] }
                        // (a thing in the hands is saved where it is; rot is how it is turned, for a chair on its side)
    playTime: 0,        // seconds played
    // [systems] quests and the map (src/game/quests.js, src/game/places.js keep their shape)
    quests: table(),    // quest id -> { on, end, done: [step ids], cur, since, hint } (see quests.js)
    visited: [],        // zones and rooms the player has been in, e.g. 'greatHall', 'greatHall.pool'
    // [/systems]
  };
}

// Turns whatever came out of storage into a valid state. Bad or unknown data gives a fresh start
// rather than a broken game.
export function upgrade(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.v !== 'number') return freshState();
  if (raw.v > SAVE_VERSION) return freshState();          // a save from a newer build: do not guess
  const s = freshState();
  if (raw.flags && typeof raw.flags === 'object') for (const [k, v] of Object.entries(raw.flags)) if (['boolean', 'number', 'string'].includes(typeof v)) s.flags[k] = v;
  if (Array.isArray(raw.tokens)) s.tokens = [...new Set(raw.tokens.filter((t) => typeof t === 'string'))];
  if (raw.items && typeof raw.items === 'object') for (const [k, v] of Object.entries(raw.items)) {
    if (v && Array.isArray(v.pos) && v.pos.length === 3 && v.pos.every(Number.isFinite)) {
      s.items[k] = { zone: String(v.zone || ''), pos: v.pos.slice() };
      if (Array.isArray(v.rot) && v.rot.length === 4 && v.rot.every(Number.isFinite)) s.items[k].rot = v.rot.slice();
    }
  }
  if (Number.isFinite(raw.playTime) && raw.playTime >= 0) s.playTime = raw.playTime;
  // [systems] quest records and visited places (a save from before they existed has none: fine)
  if (raw.quests && typeof raw.quests === 'object') for (const [k, v] of Object.entries(raw.quests)) {
    const q = cleanQuest(v); if (q) s.quests[k] = q;
  }
  if (Array.isArray(raw.visited)) s.visited = [...new Set(raw.visited.filter((t) => typeof t === 'string'))];
  // [/systems]
  // (future versions: if (raw.v < 2) { ...move old fields to new names... })
  return s;
}

const mm = (n) => Math.round(n * 1000) / 1000;    // places are kept to the millimetre

// [systems] One quest's saved record, checked field by field (it comes from a save file).
function cleanQuest(v) {
  if (!v || typeof v !== 'object') return null;
  const num = (x) => (Number.isFinite(x) && x >= 0 ? x : 0);
  return {
    on: v.on === true, end: v.end === true,
    done: Array.isArray(v.done) ? [...new Set(v.done.filter((d) => typeof d === 'string'))] : [],
    cur: typeof v.cur === 'string' ? v.cur : null,
    since: num(v.since), hint: Math.floor(num(v.hint)),
  };
}
// [/systems]

export class GameState {
  // `onChange(kind, key, value)` is called after every change (the 3D side listens to it and
  // saves a moment later). Calls that change nothing do not call it, so saving cannot loop.
  constructor(data = null, onChange = null) {
    this.data = upgrade(data);
    this.onChange = onChange;
  }

  flag(name, fallback = false) { return Object.hasOwn(this.data.flags, name) ? this.data.flags[name] : fallback; }
  setFlag(name, value = true) {
    if (Object.hasOwn(this.data.flags, name) && this.data.flags[name] === value) return false;
    this.data.flags[name] = value; this._changed('flag', name, value);
    return true;
  }

  hasToken(id) { return this.data.tokens.includes(id); }
  // Returns true only the first time a token is collected (so the chime plays once).
  collectToken(id) {
    if (this.hasToken(id)) return false;
    this.data.tokens.push(id); this._changed('token', id, this.data.tokens.length);
    return true;
  }
  tokenCount(prefix = '') { return this.data.tokens.filter((t) => t.startsWith(prefix)).length; }

  // Where a movable item was left (every carryable is written at each save). Items with no saved
  // place start where the zone file puts them.
  itemPlace(id) { return Object.hasOwn(this.data.items, id) ? this.data.items[id] : null; }
  // Returns false when the item is already there (to the millimetre, and turned the same way to
  // a thousandth): nothing changed. rot (optional): how it is turned, as a quaternion [x, y, z, w].
  setItemPlace(id, zone, pos, rot = null) {
    const p = [mm(pos[0]), mm(pos[1]), mm(pos[2])], r = rot ? [mm(rot[0]), mm(rot[1]), mm(rot[2]), mm(rot[3])] : null;
    const old = this.itemPlace(id);
    const same = (a, b) => (!a && !b) || (a && b && a.every((x, i) => x === b[i]));
    if (old && old.zone === zone && same(old.pos, p) && same(old.rot || null, r)) return false;
    this.data.items[id] = r ? { zone, pos: p, rot: r } : { zone, pos: p }; this._changed('item', id, this.data.items[id]);
    return true;
  }
  // The item stopped being a loose thing (e.g. the wheel is now part of the valve): its place is
  // no longer kept, and the zone file decides where it is drawn from the flags.
  forgetItem(id) {
    if (!Object.hasOwn(this.data.items, id)) return false;
    delete this.data.items[id]; this._changed('item', id, null);
    return true;
  }

  tick(dt) { this.data.playTime += dt; }

  // [systems] quests (src/game/quests.js) and places seen (the map)
  quest(id) { return Object.hasOwn(this.data.quests, id) ? this.data.quests[id] : null; }
  setQuest(id, rec) {
    const q = cleanQuest(rec);
    if (JSON.stringify(this.quest(id)) === JSON.stringify(q)) return false;
    this.data.quests[id] = q; this._changed('quest', id, q);
    return true;
  }
  hasVisited(id) { return this.data.visited.includes(id); }
  // Returns true only the first time (the map fades that room in).
  visit(id) {
    if (this.hasVisited(id)) return false;
    this.data.visited.push(id); this._changed('visit', id, true);
    return true;
  }
  // [/systems]

  toJSON() { return JSON.parse(JSON.stringify(this.data)); }
  reset() { this.data = freshState(); this._changed('reset', null, null); }

  _changed(kind, key, value) { if (this.onChange) this.onChange(kind, key, value); }
}
