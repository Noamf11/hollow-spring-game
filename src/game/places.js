// Places on the map: which floor and which rooms a point is in, and how a zone's plan fits on a
// sheet of paper. Pure logic (no three.js, no DOM), so Node can test it; the map page itself is
// drawn in src/ui/map.js.
//
// Each zone describes its plan in its own file (e.g. GREAT_HALL_MAP in greatHall.js, set as
// zone.map). World coordinates in metres, seen from above: x east, z south (north is up on the map).
//   {
//     name: 'The Great Hall', note: 'Thermal baths, opened 1910',
//     levels: [{ name: 'Ground floor', y: -5 }, { name: 'Galleries', y: 3.5 }],
//                 a point belongs to the highest level whose y is at or below its feet
//     outline: [[x, z], ...],         the outer face of the outer walls
//     wall: 0.6,                      their thickness (drawn hatched, as engravers did)
//     rooms: [{ id: 'pool', name: 'The Great Pool', level: 0, rect: [x0, z0, x1, z1] or poly: [[x, z], ...],
//               label: [x, z] }],    visiting a room fades it in on the map; ids become 'greatHall.pool'
//     water: [{ level, rect }],  columns: [{ level, r, pts: [[x, z], ...] }],
//     stairs: [{ level, rect, steps, axis: 'x' | 'z' }],  edges: [{ level, line: [[x, z], [x, z]] }],
//     doors: [{ level, at: [x, z], w, axis: 'x' | 'z', label }]     (axis: the wall runs along it)
//   }

export function levelAt(map, y) {
  const L = (map && map.levels) || [];
  let best = 0;
  L.forEach((l, i) => { if (y >= l.y) best = i; });
  return best;
}

// Is (x, z) inside a room's rectangle or polygon?
export function inShape(room, x, z) {
  if (room.rect) { const [x0, z0, x1, z1] = room.rect; return x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && z >= Math.min(z0, z1) && z <= Math.max(z0, z1); }
  const p = room.poly; if (!p) return false;
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i], [xj, zj] = p[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// The rooms of a zone's map that contain a point (feet position), on the level it is on.
export function roomsAt(map, x, y, z) {
  if (!map || !map.rooms) return [];
  const level = levelAt(map, y);
  return map.rooms.filter((r) => (r.level || 0) === level && inShape(r, x, z)).map((r) => r.id);
}

// The outline's extent: { x0, z0, x1, z1 }.
export function boundsOf(map) {
  const pts = [...(map.outline || []), ...(map.rooms || []).flatMap((r) => (r.rect ? [[r.rect[0], r.rect[1]], [r.rect[2], r.rect[3]]] : r.poly || []))];
  const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const [x, z] of pts) { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); }
  return b;
}

// Fit a plan into a box of w x h pixels starting at (left, top), north up, the same scale both
// ways. Returns { s (pixels per metre), px(x), py(z) }.
export function fitPlan(b, left, top, w, h) {
  const s = Math.min(w / (b.x1 - b.x0), h / (b.z1 - b.z0));
  const ox = left + (w - (b.x1 - b.x0) * s) / 2, oy = top + (h - (b.z1 - b.z0) * s) / 2;
  return { s, px: (x) => ox + (x - b.x0) * s, py: (z) => oy + (z - b.z0) * s };
}

// A round number of metres for the scale bar: about a fifth of the plan's width.
export function scaleBar(metresAcross) {
  const want = metresAcross / 5, steps = [1, 2, 5, 10, 20, 50, 100];
  return steps.reduce((best, s) => (Math.abs(s - want) < Math.abs(best - want) ? s : best), steps[0]);
}

// The direction the player looks, on the map: yaw 0 looks north (up), PI/2 west (left).
// Returns the unit vector in map pixels (y down).
export const headingOnMap = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
