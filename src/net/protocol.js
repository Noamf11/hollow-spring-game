// The words players send each other when they play together. Pure logic: no three.js, no page,
// so Node tests can check it.
//
// Everything a player says about themselves travels in their PRESENCE: one small object the
// room keeps for each open page, hands to everyone who arrives, and clears when they leave
// (see transport.js). Presence is open to every player, also to people invited only to look,
// while the room's "event topics" need a higher sharing level, so waving and marking a spot are
// counters and fields in presence too, not events.
//
// Presence of one player (all keys short: it goes out up to ten times a second):
//   hs  protocol version (PROTOCOL). A page that does not know the version ignores the player.
//   m   motion: [x, y, z in centimetres, yaw, pitch in milliradians, t, jumps]
//       t is the sender's own clock in ms (each page has its own; receivers learn the offset),
//       jumps counts teleports, so receivers snap instead of gliding through walls
//   s   what the body does: an index into STATES
//   z   zone id ('greatHall')
//   a   1 while playing, 0 at the title screen (the figure is not drawn then)
//   l   1 while their hand lamp (the flashlight) is on
//   g   wave counter: goes up by one for each wave (G)
//   k   marked spot (T): [counter, x, y, z in cm, t (sender clock)]
//   f   world entries this player changed: [[id, value, n, by], ...] (see world.js). A list, not
//       an object keyed by id: ids have dots, and keys in presence are kept to plain names
//   u   their user id, for the name tag, when the room does not stamp it on the sender itself
//   i   this page's own random id: world entries name their author with it (world.js `by`)
//
// Everything that arrives is untrusted (anyone in the room can send anything): decode() checks
// every field and drops what does not fit, and never throws.
export const PROTOCOL = 1;

// What a body can be doing. The index travels; the names are for the code and the Tab list.
export const STATES = ['walk', 'run', 'swim', 'crouch', 'carry', 'air', 'climb'];

// Ids of zones and world flags: letters, digits and dots (also the grammar of a db document id).
export const ID_RE = /^[A-Za-z][A-Za-z0-9_]{0,31}(\.[A-Za-z0-9_]{1,32}){0,3}$/;
const MAX_COORD = 100000;      // 1 km in cm: nothing in the game is further out
const MAX_ENTRIES = 40;        // world entries in one presence

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const int = (v) => Math.round(v);
const wrapAngle = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

export function stateIndex(name) { const i = STATES.indexOf(name); return i < 0 ? 0 : i; }

// A world value: true/false, a number, or a short text.
export function isValue(v) {
  return typeof v === 'boolean' || isNum(v) || (typeof v === 'string' && v.length <= 64);
}

// ---- out ------------------------------------------------------------------------------------
// me: { x, y, z, yaw, pitch, t, jumps, state, zone, active, lamp, wave, ping, entries, uid, tab }
// ping: null or { n, x, y, z, t }; entries: [[id, value, n, by], ...] (already the ones to send)
export function encode(me) {
  const p = {
    hs: PROTOCOL,
    m: [int(me.x * 100), int(me.y * 100), int(me.z * 100), int(wrapAngle(me.yaw) * 1000), int(me.pitch * 1000), int(me.t), me.jumps | 0],
    s: stateIndex(me.state),
    z: String(me.zone || ''),
    a: me.active ? 1 : 0,
    l: me.lamp ? 1 : 0,
    g: me.wave | 0,
  };
  if (me.ping) p.k = [me.ping.n | 0, int(me.ping.x * 100), int(me.ping.y * 100), int(me.ping.z * 100), int(me.ping.t)];
  if (me.entries && me.entries.length) p.f = me.entries.slice(0, MAX_ENTRIES).map(([id, v, n, by]) => [id, v, n, String(by || '').slice(0, 64)]);
  if (me.uid) p.u = String(me.uid);
  if (me.tab) p.i = String(me.tab).slice(0, 32);
  return p;
}

// Only the fields that changed since `last` (presence merges field by field). Motion always
// changes when anything is sent, so it is always there.
export function diff(next, last) {
  if (!last) return next;
  const out = {};
  for (const k of Object.keys(next)) if (JSON.stringify(next[k]) !== JSON.stringify(last[k])) out[k] = next[k];
  for (const k of Object.keys(last)) if (!(k in next)) out[k] = null;      // null removes a field
  return out;
}

// ---- in -------------------------------------------------------------------------------------
// Returns null for anything that is not a player of this game (wrong version, no motion), or a
// clean object: { x, y, z, yaw, pitch, t, jumps, state, zone, active, lamp, wave, ping, entries, uid, tab }.
export function decode(p) {
  try {
    if (!p || typeof p !== 'object' || p.hs !== PROTOCOL) return null;
    const m = p.m;
    if (!Array.isArray(m) || m.length < 7 || !m.slice(0, 7).every(isNum)) return null;
    if (Math.abs(m[0]) > MAX_COORD || Math.abs(m[1]) > MAX_COORD || Math.abs(m[2]) > MAX_COORD) return null;
    const out = {
      x: m[0] / 100, y: m[1] / 100, z: m[2] / 100,
      yaw: wrapAngle(m[3] / 1000), pitch: Math.max(-1.6, Math.min(1.6, m[4] / 1000)),
      t: m[5], jumps: m[6] | 0,
      state: STATES[Number.isInteger(p.s) && p.s >= 0 && p.s < STATES.length ? p.s : 0],
      zone: typeof p.z === 'string' && ID_RE.test(p.z) ? p.z : '',
      active: p.a === 1, lamp: p.l === 1,
      wave: Number.isInteger(p.g) && p.g >= 0 ? p.g : 0,
      ping: null, entries: [], uid: typeof p.u === 'string' && p.u.length <= 128 ? p.u : null,
      tab: typeof p.i === 'string' && /^[a-z0-9]{1,32}$/.test(p.i) ? p.i : null,
    };
    const k = p.k;
    if (Array.isArray(k) && k.length >= 5 && k.slice(0, 5).every(isNum) && Math.abs(k[1]) <= MAX_COORD && Math.abs(k[2]) <= MAX_COORD && Math.abs(k[3]) <= MAX_COORD && k[0] >= 0) {
      out.ping = { n: k[0] | 0, x: k[1] / 100, y: k[2] / 100, z: k[3] / 100, t: k[4] };
    }
    if (Array.isArray(p.f)) {
      for (const e of p.f.slice(0, MAX_ENTRIES)) {
        if (!Array.isArray(e) || typeof e[0] !== 'string' || !ID_RE.test(e[0]) || !isValue(e[1]) || !Number.isInteger(e[2]) || e[2] < 0 || e[2] > 1e9) continue;
        out.entries.push([e[0], e[1], e[2], typeof e[3] === 'string' ? e[3].slice(0, 64) : '']);
      }
    }
    return out;
  } catch (e) { return null; }
}

// A name shown on screen: at most 32 characters, no control or invisible characters. (It is
// still put on the page as text, never as markup.)
export function cleanName(s, fallback = 'Someone') {
  const t = String(s || '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g, '').trim().slice(0, 32);
  return t || fallback;
}
