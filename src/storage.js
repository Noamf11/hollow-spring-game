// Saving small things (settings, progress) in the browser. Some pages forbid storage or throw
// when it is full, so every call is wrapped and falls back to memory.
const mem = new Map();
export const storage = {
  get(key, fallback = null) {
    try { const v = window.localStorage.getItem('hollowSpring.' + key); if (v !== null) return JSON.parse(v); } catch (e) { /* storage blocked */ }
    return mem.has(key) ? mem.get(key) : fallback;
  },
  set(key, value) {
    mem.set(key, value);
    try { window.localStorage.setItem('hollowSpring.' + key, JSON.stringify(value)); return true; } catch (e) { return false; }
  },
};
