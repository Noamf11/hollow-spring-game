// How this page reaches the other players. No three.js, no DOM (Node tests use it with the pretend
// room).
//
// On the hosted page the game is an artifact, and the page can ask the platform for three
// capabilities (each one must be declared on the artifact when it is published):
//   room  everyone who has this page open right now. Each page keeps one small PRESENCE object
//         (our place, look, wave and spot counters, see protocol.js): `room.presence(patch)` merges
//         fields into ours, `room.onPeers(fn)` hands us everyone's, at most once a frame, with who
//         joined, changed and left. Nothing is stored: when the last person leaves, it is gone.
//   db    a small store of documents kept with the artifact: the shared world (see world.js),
//         one document per world flag in the collection `hsWorld` ({ v, n, by }), so whoever
//         arrives later reads what was done. `collection(...).onSnapshot(fn)` delivers changes
//         live. Writing needs the Contributor level or above; a refused write is fine (the change
//         still reaches everyone present through presence).
//   user  names for name tags: `user.profiles(ids)` turns ids into names as THIS viewer may see
//         them. Only ids travel or are stored, never names, and never an email.
// They are reached through `window.claude.use(name)`, which answers later (or null: then this
// page plays alone). Nothing here may stop the game: every call is caught.
//
// Testing at home: ?room=fake (or ?room=fake.groupname) uses the pretend room (fakeRoom.js);
// ?room=off never connects.
import { createFakeRoom } from './fakeRoom.js';

export const WORLD = 'hsWorld';       // the db collection of world flags

// Which room to use, from the address and the page: 'fake', 'real' or null (play alone).
export function chooseRoom(search = '', win = globalThis) {
  const p = new URLSearchParams(search), r = p.get('room');
  if (r === 'off') return null;
  if (r && /^fake([.-][a-z0-9_-]{1,40})?$/i.test(r)) return 'fake';
  const c = win && win.claude;
  return c && typeof c.use === 'function' ? 'real' : null;
}

export class Transport {
  // hooks: { peers(change), world(entries [[id, v, n, by]]), lost() }
  constructor(hooks, opts = {}) {
    this.hooks = hooks;
    this.search = opts.search ?? (globalThis.location ? location.search : '');
    this.kind = null; this.room = null; this.db = null; this.user = null;
    this.closed = false;
    this._writing = new Map();   // doc id -> { busy, next }: one write at a time per document
    this._off = [];
  }

  // Starts connecting; true when a room is on its way. The room lights up later (hooks.peers).
  open() {
    this.kind = chooseRoom(this.search);
    if (!this.kind) return false;
    if (this.kind === 'fake') {
      const p = new URLSearchParams(this.search), r = p.get('room');
      const f = createFakeRoom({ name: r.length > 5 ? r.slice(5) : 'fake', person: p.get('name') });
      this.fake = f;
      setTimeout(() => { this._room(f.room); this._user(f.user); this._db(f.db); }, 0);
      return true;
    }
    const use = (name) => { try { return Promise.resolve(window.claude.use(name)).catch(() => null); } catch (e) { return Promise.resolve(null); } };
    // All three are asked for at once, and each arrives on its own. Names and the stored world
    // only count once the room is there: without a room the game is the solo game, unchanged.
    const roomP = use('room'), userP = use('user'), dbP = use('db');
    roomP.then((r) => {
      this._room(r);
      if (!this.room) return;
      userP.then((u) => this._user(u));
      dbP.then((d) => this._db(d));
    });
    return true;
  }

  _room(room) {
    if (this.closed) return;
    if (!room) { this._lose('no room'); return; }
    this.room = room;
    const err = (e) => this._lose(e && e.code);
    try { this._off.push(room.onPeers((change) => { if (!this.closed) this.hooks.peers(change); }, err)); } catch (e) { this._lose('onPeers'); }
  }

  _user(user) { if (!this.closed && user) { this.user = user; if (this.hooks.user) this.hooks.user(user); } }

  _db(db) {
    if (this.closed || !db) return;
    this.db = db;
    try {
      this._off.push(db.collection(WORLD).onSnapshot((snap) => {
        const out = [];
        for (const d of snap.docs) {
          const v = d.data();
          if (v && typeof v === 'object') out.push([d.id, v.v, v.n, v.by]);
        }
        if (out.length) this.hooks.world(out, 'db');
      }, () => { this.db = null; }));        // the stored world is gone for this visit: presence still carries it
    } catch (e) { this.db = null; }
  }

  // Our presence (only the fields that changed). Never throws; a refusal is dropped (the next
  // update says it all again: presence is always absolute).
  presence(patch) {
    if (!this.room || this.closed) return;
    try { const p = this.room.presence(patch); if (p && p.catch) p.catch((e) => { if (e && /revoked|not_granted|capability/.test(e.code)) this._lose(e.code); }); } catch (e) { /* dropped */ }
  }

  // Keep a world entry in the stored world. One write at a time per document; a newer value
  // waiting for its turn replaces an older one that waits.
  writeWorld(id, entry) {
    if (!this.db || this.closed) return;
    let w = this._writing.get(id);
    if (!w) { w = { busy: false, next: null }; this._writing.set(id, w); }
    w.next = { v: entry.v, n: entry.n, by: entry.by };
    if (w.busy) return;
    const go = () => {
      if (!w.next || !this.db) { w.busy = false; return; }
      const data = w.next; w.next = null; w.busy = true;
      let p;
      try { p = this.db.doc(WORLD + '/' + id).set(data); } catch (e) { p = Promise.reject(e); }
      Promise.resolve(p).catch(() => { /* not allowed to write (a viewer), or offline: presence carries it */ }).then(go);
    };
    go();
  }

  // Names for ids, as this viewer may see them: { id: { name, color } }. Never rejects.
  async profiles(ids) {
    if (!this.user || !ids.length) return {};
    try { return (await this.user.profiles(ids)) || {}; } catch (e) { return {}; }
  }

  async myId() { try { return this.user ? await this.user.id() : null; } catch (e) { return null; } }

  _lose(why) {
    if (this.closed) return;
    this.close();
    if (this.hooks.lost) this.hooks.lost(why);
  }

  close() {
    this.closed = true;
    for (const f of this._off) { try { f(); } catch (e) { /* gone */ } }
    this._off = [];
    if (this.fake) this.fake.room.close();
  }
}
