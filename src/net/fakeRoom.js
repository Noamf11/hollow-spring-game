// A pretend room for testing at home: two or three tabs of the same browser play together as if
// they were on the hosted page. Open the game with ?room=fake in two tabs (or ?room=fake.name to
// keep groups apart, and &name=Ada to choose the name on your tag).
//
// It offers the same calls as the hosted page's capabilities (see transport.js), the few the game
// uses, with the same shapes and the same habits: answers come later, never inside the call;
// peers and their presence are frozen and stay the same object until they change.
//   room: presence(patch), peers(), onPeers(fn), emit(topic, data), on(topic, fn),
//         connected(), onConnection(fn)
//   db:   doc(path) and collection(path) with get(), set(), update(), delete(), onSnapshot()
//   user: id(), me(), profiles(ids), can(), isOwner(), canEdit()
// Tabs talk through a BroadcastChannel (also in Node, between objects of one process). The
// pretend db is kept in localStorage, so a tab that opens later finds what the others wrote;
// where localStorage cannot be used it lives in memory (enough for tests in one process).
//
// No three.js and no DOM, so the unit tests can run it in Node.

const memory = new Map();       // room name -> { db: {}, people: {} } when localStorage cannot be used

const rid = (n = 12) => { let s = ''; for (let i = 0; i < n; i++) s += 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]; return s; };
const later = (fn) => setTimeout(fn, 0);
const COLORS = ['#c0663a', '#3f7f8c', '#8a6bb0', '#5f8f4e', '#b08a3a', '#b0505f', '#4f6fb0', '#7a7a6a'];

// Every document and every person is kept under a key of its own: the tabs of one browser write at
// the same time, and each sees the others' writes a moment late, so writing the whole room at once
// would undo what another tab had just written.
function store(name) {
  const prefix = 'hollowSpring.fakeRoom.' + name + '/';
  const mem = () => { if (!memory.has(name)) memory.set(name, { db: {}, people: {} }); return memory.get(name); };
  const ls = () => { try { const s = globalThis.localStorage; if (s) { s.getItem(prefix); return s; } } catch (e) { /* blocked */ } return null; };
  const read = () => {
    const s = ls();
    if (!s) { const m = mem(); return { db: { ...m.db }, people: { ...m.people } }; }
    const out = { db: {}, people: {} };
    try {
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i); if (!k || !k.startsWith(prefix)) continue;
        const rest = k.slice(prefix.length), cut = rest.indexOf('/'), kind = rest.slice(0, cut);
        if (kind === 'db' || kind === 'people') out[kind][rest.slice(cut + 1)] = JSON.parse(s.getItem(k));
      }
    } catch (e) { /* a broken entry: skip the rest */ }
    return out;
  };
  // value undefined: remove
  const put = (kind, id, value) => {
    const m = mem()[kind]; if (value === undefined) delete m[id]; else m[id] = value;
    const s = ls();
    try { if (s) { if (value === undefined) s.removeItem(prefix + kind + '/' + id); else s.setItem(prefix + kind + '/' + id, JSON.stringify(value)); } } catch (e) { /* memory only */ }
  };
  return { read, put };
}

// opts: { name: room name, person: the name shown on your tag, beat: ms between "still here" }
export function createFakeRoom(opts = {}) {
  const name = String(opts.name || 'fake'), beatMs = opts.beat ?? 2000, timeout = beatMs * 3.5;
  const chan = new BroadcastChannel('hollowSpring.fakeRoom.' + name);
  const st = store(name);
  const myPeer = rid(16), myId = 'u_fake_' + rid(10);
  const myName = String(opts.person || 'Guest ' + myPeer.slice(0, 3).toUpperCase());
  const myColor = COLORS[parseInt(myPeer.slice(0, 4), 36) % COLORS.length];
  st.put('people', myId, { name: myName, color: myColor });
  const heard = new Map();      // id -> { name, color }, as the other tabs say in their messages

  // ---------------------------------------------------------------- room
  let closed = false, isConnected = false;
  let myPresence = Object.freeze({});
  const others = new Map();        // peer -> { peer, by, presence (frozen), updatedAt, seen, obj }
  const peerListeners = new Set(), connListeners = new Set(), topicListeners = new Map();
  let snapshot = Object.freeze([]), pending = null, delivered = false;
  let selfObj = null;

  const sender = (peer, by) => ({ peer, by, isMe: by === myId, sameTab: peer === myPeer, kind: 'viewer', guest: false });
  const rebuild = () => {
    if (!selfObj || selfObj.presence !== myPresence) selfObj = Object.freeze(Object.assign(sender(myPeer, myId), { presence: myPresence, updatedAt: Date.now() }));
    const list = [selfObj];
    for (const o of others.values()) {
      if (!o.obj || o.obj.presence !== o.presence) o.obj = Object.freeze(Object.assign(sender(o.peer, o.by), { presence: o.presence, updatedAt: o.updatedAt }));
      list.push(o.obj);
    }
    snapshot = Object.freeze(list);
  };
  // onPeers: at most one delivery per "frame", with the net change since the last one
  let lastDelivered = new Map();
  const schedule = () => {
    if (pending || closed) return;
    pending = setTimeout(() => {
      pending = null; rebuild();
      const now = new Map(snapshot.map((p) => [p.peer, p]));
      const joined = [], left = [], updated = [];
      for (const [k, p] of now) { const was = lastDelivered.get(k); if (!was) joined.push(p); else if (was !== p) updated.push(p); }
      for (const [k, p] of lastDelivered) if (!now.has(k)) left.push(p);
      lastDelivered = now;
      if (!joined.length && !left.length && !updated.length && delivered) return;
      delivered = true;
      const change = Object.freeze({ peers: snapshot, joined: Object.freeze(joined), left: Object.freeze(left), updated: Object.freeze(updated) });
      for (const fn of [...peerListeners]) { try { fn(change); } catch (e) { setTimeout(() => { throw e; }); } }
    }, 16);
  };
  const post = (msg) => { if (!closed) try { chan.postMessage(Object.assign({ peer: myPeer, by: myId, who: { name: myName, color: myColor } }, msg)); } catch (e) { /* closed */ } };
  const touch = (peer, by) => {
    let o = others.get(peer);
    if (!o) { o = { peer, by, presence: Object.freeze({}), updatedAt: Date.now(), seen: Date.now(), obj: null }; others.set(peer, o); }
    o.seen = Date.now();
    return o;
  };

  chan.onmessage = (ev) => {
    const m = ev.data; if (!m || closed || m.peer === myPeer) return;
    if (m.by && m.who) heard.set(m.by, m.who);     // names travel with the messages: storage can lag
    if (m.type === 'bye') { if (others.delete(m.peer)) schedule(); return; }
    const known = others.has(m.peer), o = touch(m.peer, m.by);
    if (m.type === 'hello') post({ type: 'here', presence: myPresence });
    // a tab we had given up on (it was busy for a while) is back: ask everyone for their presence again
    else if (!known && m.type === 'beat') post({ type: 'hello', presence: myPresence });
    if ((m.type === 'hello' || m.type === 'here' || m.type === 'presence') && m.presence) {
      o.presence = Object.freeze(JSON.parse(JSON.stringify(m.presence))); o.updatedAt = Date.now();
    }
    if (m.type === 'emit') {
      const ls = topicListeners.get(m.topic);
      if (ls) for (const fn of [...ls]) fn(Object.freeze(Object.assign(sender(m.peer, m.by), { topic: m.topic, data: m.data })));
    }
    if (m.type === 'db') { dbChanged(); return; }
    if (m.type === 'people') { for (const fn of peopleListeners) fn(); }
    schedule();
  };

  const beat = setInterval(() => {
    post({ type: 'beat' });
    const now = Date.now();
    for (const [k, o] of others) if (now - o.seen > timeout) { others.delete(k); schedule(); }
  }, beatMs);
  if (beat.unref) beat.unref();
  const bye = () => close();
  if (typeof addEventListener === 'function') addEventListener('pagehide', bye);

  setTimeout(() => {
    if (closed) return;
    isConnected = true;
    post({ type: 'hello', presence: myPresence });
    post({ type: 'people' });
    for (const fn of connListeners) fn(true);
    schedule();
  }, 30);

  function close() {
    if (closed) return;
    post({ type: 'bye' });
    closed = true; isConnected = false;
    clearInterval(beat); if (pending) clearTimeout(pending);
    try { chan.close(); } catch (e) { /* already */ }
    if (typeof removeEventListener === 'function') removeEventListener('pagehide', bye);
  }

  const reject = (code, message) => Promise.reject(Object.assign(new Error(message), { code }));
  const room = Object.freeze({
    presence(patch) {
      if (!patch || typeof patch !== 'object') return reject('invalid_argument', 'patch must be an object');
      const next = Object.assign({}, myPresence);
      for (const [k, v] of Object.entries(patch)) { if (v === null) delete next[k]; else next[k] = v; }
      let text;
      try { text = JSON.stringify(next); } catch (e) { return reject('invalid_argument', 'not JSON'); }
      if (new TextEncoder().encode(text).length > 4096) return reject('invalid_argument', 'presence over 4 KiB');
      myPresence = Object.freeze(JSON.parse(text));
      if (isConnected) post({ type: 'presence', presence: myPresence });
      schedule();
      return Promise.resolve();
    },
    peers() { return snapshot; },
    onPeers(fn) { peerListeners.add(fn); delivered = false; lastDelivered = new Map(); schedule(); return () => peerListeners.delete(fn); },
    emit(topic, data) {
      if (!/^[a-z][a-z0-9_.-]{0,47}$/.test(String(topic))) return reject('invalid_argument', 'topic');
      if (!isConnected) return Promise.resolve();
      post({ type: 'emit', topic, data });
      later(() => { const ls = topicListeners.get(topic); if (ls) for (const fn of [...ls]) fn(Object.freeze(Object.assign(sender(myPeer, myId), { topic, data }))); });
      return Promise.resolve();
    },
    on(topic, fn) {
      if (!topicListeners.has(topic)) topicListeners.set(topic, new Set());
      topicListeners.get(topic).add(fn);
      return () => topicListeners.get(topic).delete(fn);
    },
    connected() { return isConnected; },
    onConnection(fn) { connListeners.add(fn); later(() => fn(isConnected)); return () => connListeners.delete(fn); },
    join() { return reject('not_permitted', 'named rooms are not part of the pretend room'); },
    close,
  });

  // ---------------------------------------------------------------- db
  const docListeners = new Set();       // { path, kind: 'doc'|'col', fn, last }
  const snap = (path, data) => Object.freeze({ id: path.split('/').pop(), exists: data !== undefined, data: () => (data === undefined ? undefined : Object.freeze(JSON.parse(JSON.stringify(data)))), metadata: Object.freeze({ fromCache: false, hasPendingWrites: false }) });
  const inCollection = (col, path) => path.startsWith(col + '/') && path.split('/').length === col.split('/').length + 1;
  function deliver(l) {
    const db = st.read().db || {};
    if (l.kind === 'doc') {
      const text = JSON.stringify(db[l.path] ?? null);
      if (l.last === text) return;
      l.last = text;
      l.fn(snap(l.path, db[l.path]));
      return;
    }
    const paths = Object.keys(db).filter((p) => inCollection(l.path, p)).sort();
    const now = new Map(paths.map((p) => [p, JSON.stringify(db[p])]));
    const changes = [];
    const docs = paths.map((p) => snap(p, db[p]));
    paths.forEach((p, i) => { const was = l.last ? l.last.get(p) : undefined; if (was === undefined) changes.push({ type: 'added', doc: docs[i], oldIndex: -1, newIndex: i }); else if (was !== now.get(p)) changes.push({ type: 'modified', doc: docs[i], oldIndex: i, newIndex: i }); });
    if (l.last) for (const [p, v] of l.last) if (!now.has(p)) changes.push({ type: 'removed', doc: snap(p, JSON.parse(v)), oldIndex: 0, newIndex: -1 });
    if (l.last && !changes.length) return;
    l.last = now;
    l.fn(Object.freeze({ docs, size: docs.length, empty: !docs.length, docChanges: () => changes, metadata: Object.freeze({ fromCache: false, hasPendingWrites: false }) }));
  }
  function dbChanged() { for (const l of docListeners) deliver(l); }
  const write = (path, fn) => {
    const db = st.read().db;
    fn(db); st.put('db', path, db[path]);
    post({ type: 'db' });
    later(dbChanged);
    return Promise.resolve();
  };
  const checkPath = (path, even) => {
    const parts = String(path).split('/');
    if (parts.some((p) => !/^[A-Za-z0-9_\-.~:@+]{1,200}$/.test(p) || p === '.' || p === '..') || (parts.length % 2 === 0) !== even) throw new TypeError('bad path ' + path);
  };
  const docRef = (path) => {
    checkPath(path, true);
    return Object.freeze({
      id: path.split('/').pop(), path,
      get: () => new Promise((r) => later(() => r(snap(path, (st.read().db || {})[path])))),
      set: (data) => write(path, (db) => { db[path] = JSON.parse(JSON.stringify(data)); }),
      update: (data) => ((st.read().db || {})[path] === undefined ? reject('invalid_argument', 'no such document') : write(path, (db) => { db[path] = Object.assign({}, db[path], JSON.parse(JSON.stringify(data))); })),
      delete: () => write(path, (db) => { delete db[path]; }),
      onSnapshot(fn) { const l = { path, kind: 'doc', fn, last: undefined }; docListeners.add(l); later(() => deliver(l)); return () => docListeners.delete(l); },
    });
  };
  const db = Object.freeze({
    doc: docRef,
    collection(path) {
      checkPath(path, false);
      return Object.freeze({
        path,
        doc: (id = rid(20)) => docRef(path + '/' + id),
        onSnapshot(fn) { const l = { path, kind: 'col', fn, last: null }; docListeners.add(l); later(() => deliver(l)); return () => docListeners.delete(l); },
        get() { return new Promise((r) => later(() => { const l = { path, kind: 'col', fn: r, last: null }; deliver(l); })); },
      });
    },
  });

  // ---------------------------------------------------------------- user
  const peopleListeners = new Set();
  const profile = (id) => {
    const p = heard.get(id) || (st.read().people || {})[id];
    return Object.freeze({ id, name: p ? String(p.name) : '', avatarUrl: '', color: p ? p.color : '#8a8378', email: null, isMe: id === myId, guest: false, roles: null });
  };
  const user = Object.freeze({
    id: () => Promise.resolve(myId),
    me: () => Promise.resolve(Object.freeze({ id: myId, name: myName, avatarUrl: '', color: myColor, email: null, isOwner: false, canEdit: false })),
    profiles: (ids) => Promise.resolve(Object.fromEntries([...new Set([].concat(ids))].map((id) => [id, profile(id)]))),
    isOwner: () => Promise.resolve(false),
    canEdit: () => Promise.resolve(false),
    can: () => Promise.resolve(null),
  });

  return { room, db, user, name, peer: myPeer, id: myId };
}
