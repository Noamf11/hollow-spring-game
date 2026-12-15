// Turning the short strings other systems send to the UI into parts we can lay out.
// No DOM and no three.js here, so Node can check these rules (tests/e2e/ui.js does).
//
// The play layer writes prompts as plain strings, with TWO or more spaces between a key and its
// words, because that reads well even in a console log:
//   'E  Open the inlet valve'            one key, one action
//   'Hold E  Open the inlet valve'       the key has to be held (a ring fills while it is)
//   'Click  Throw      E  Put down'      two keys, two actions
//   'The handwheel is missing'           no key at all: a quiet hint, shown dimmer
// Toasts use the same double space to separate parts: 'Brass token  3 / 8'.

// Names a key cap can carry. A single letter or digit always counts; longer words must be on
// this list, so a hint that happens to contain two spaces is not mistaken for a key.
const KEY_WORDS = new Set(['space', 'shift', 'ctrl', 'control', 'alt', 'tab', 'esc', 'escape', 'enter', 'return',
  'click', 'left click', 'right click', 'mouse', 'wheel', 'scroll', 'lmb', 'rmb', 'up', 'down', 'left', 'right', 'backspace']);

export function isKeyName(s) {
  if (!s || s.length > 12) return false;
  if (/^[A-Za-z0-9]$/.test(s)) return true;
  if (/^F([1-9]|1[0-2])$/.test(s)) return true;
  return KEY_WORDS.has(s.toLowerCase());
}

const split = (text) => String(text).split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);

// -> null (hide), or { plain: true, text } for a hint without a key,
//    or { plain: false, items: [{ hold, key, text }, ...] }
export function parsePrompt(text) {
  if (text === null || text === undefined) return null;
  const raw = String(text).trim();
  if (!raw) return null;
  const parts = split(raw);
  if (parts.length < 2) return { plain: true, text: raw };
  const items = [];
  for (let i = 0; i < parts.length; i += 2) {
    const m = /^(hold\s+)?(.+)$/i.exec(parts[i]);
    const hold = Boolean(m[1]), key = m[2];
    if (!isKeyName(key)) return { plain: true, text: parts.join(' ') };
    items.push({ hold, key: key.length === 1 ? key.toUpperCase() : key, text: parts[i + 1] || '' });
  }
  return { plain: false, items };
}

// -> [part, part, ...]. The first part names the kind of message ('Brass token'), so a newer
// message of the same kind can replace an older one instead of waiting behind it.
export function parseToast(text) {
  if (text === null || text === undefined) return [];
  return split(String(text).trim());
}

// A count such as '3 / 8' is shown in brass, so it reads at a glance.
export const isCount = (s) => /^\d+\s*\/\s*\d+$/.test(s);

// How long a subtitle stays up when the caller gives no time: long enough to read calmly
// (about 3 words a second, a little slower than speech), never shorter than 2.5 s.
export function readingTime(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2.5, 1.2 + words * 0.36);
}
