// How far along the build is, worked out from progress.json.
// Shared by the progress page (progress/index.html) and the terminal command (npm run progress),
// so the two can never disagree. Pure: no browser, no three.js, so Node can test it.
//
// A milestone's share done = its tasks, counting "done" as 1, "doing" as a half, "todo" as 0.
// Hours left = (1 - share done) x the milestone's guess of hours, low and high. That is agent
// working time. Several agents build parts of a milestone at the same time on separate branches,
// so the clock time is shorter: hours left / the milestone's `speedup` (1 if it has none; it is
// less than the number of agents, because merging, the bake and the review happen one at a time).

export const WEIGHT = { done: 1, doing: 0.5, todo: 0 };

export function milestone(m) {
  const tasks = m.tasks || [];
  const frac = tasks.length ? tasks.reduce((s, t) => s + (WEIGHT[t.s] ?? 0), 0) / tasks.length : 0;
  const left = m.hours.map((h) => h * (1 - frac));
  const speedup = m.speedup > 0 ? m.speedup : 1;
  const wall = left.map((h) => h / speedup);
  const state = frac >= 1 ? 'done' : tasks.some((t) => t.s !== 'todo') ? 'doing' : 'todo';
  return { ...m, tasks, frac, left, wall, speedup, state };
}

export function summary(data) {
  const ms = data.milestones.map(milestone);
  const add = (key) => ms.reduce((a, m) => [a[0] + m[key][0], a[1] + m[key][1]], [0, 0]);
  const left = add('left'), total = add('hours'), wall = add('wall');
  const mid = (h) => (h[0] + h[1]) / 2;
  // share of the whole game: each milestone counts by its size (the middle of its guess)
  const built = ms.reduce((s, m) => s + m.frac * mid(m.hours), 0) / (ms.reduce((s, m) => s + mid(m.hours), 0) || 1);
  const tasks = ms.flatMap((m) => m.tasks.map((t) => ({ ...t, m: m.id })));
  const count = (s) => tasks.filter((t) => t.s === s).length;
  const worked = (Date.parse(data.updated) - Date.parse(data.started)) / 3.6e6;
  return {
    ms, left, wall, total, built, tasks, worked,
    counts: { done: count('done'), doing: count('doing'), todo: count('todo'), all: tasks.length },
    current: ms.find((m) => m.state !== 'done') || null,
    now: tasks.filter((t) => t.s === 'doing'),
  };
}

// [lo, hi] hours as words: "about 24 to 38 hours", "about 2 to 3 hours", "under an hour"
export function hoursText([lo, hi]) {
  if (hi < 0.75) return 'under an hour';
  const step = hi < 4 ? 0.5 : 1;
  const a = Math.max(step, Math.round(lo / step) * step), b = Math.max(a, Math.round(hi / step) * step);
  const n = (x) => (x % 1 ? `${Math.floor(x)}½`.replace(/^0/, '') : String(x));
  return a === b ? `about ${n(a)} ${a === 1 ? 'hour' : 'hours'}` : `about ${n(a)} to ${n(b)} hours`;
}

// 2.55 hours -> "2 h 33 min"
export function durationText(h) {
  const min = Math.max(0, Math.round(h * 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

// A token count in words: 867 million, 5.8 million, 8 thousand.
export function tokensText(n) {
  if (n >= 1e8) return `${Math.round(n / 1e6)} million`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} million`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} thousand`;
  return String(n);
}
