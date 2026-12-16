// Packs rectangles (the sheets, in pixels) onto square atlas pages, MaxRects style: each page
// keeps a list of free rectangles; a sheet goes where it leaves the shortest leftover side
// ("best short side fit"), which wastes little space with sheets of many shapes. Pure code with
// no browser or file access, so tests/unit/print.test.js can check it.
//
//   pack(items, { size = 2048, pad = 6, maxPages = Infinity })
//     items: [{ name, w, h }]  ->  { pages, rects: { name: { page, x, y, w, h } } } or null
// pad is left round every sheet (inside the page edge too), so texture filtering and mipmaps
// never mix one sheet's pixels into its neighbour's.

function place(page, w, h) {
  let best = null;
  for (const f of page.free) {
    if (w <= f.w && h <= f.h) {
      const s = Math.min(f.w - w, f.h - h), l = Math.max(f.w - w, f.h - h);
      if (!best || s < best.s || (s === best.s && l < best.l)) best = { x: f.x, y: f.y, s, l };
    }
  }
  return best;
}

function split(page, r) {
  const out = [];
  for (const f of page.free) {
    if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) { out.push(f); continue; }
    if (r.x > f.x) out.push({ x: f.x, y: f.y, w: r.x - f.x, h: f.h });
    if (r.x + r.w < f.x + f.w) out.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, h: f.h });
    if (r.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: r.y - f.y });
    if (r.y + r.h < f.y + f.h) out.push({ x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - r.y - r.h });
  }
  // drop free rectangles that lie inside another one
  page.free = out.filter((a, i) => !out.some((b, j) => j !== i && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h && (j < i || a.w !== b.w || a.h !== b.h || a.x !== b.x || a.y !== b.y)));
}

export function pack(items, { size = 2048, pad = 6, maxPages = Infinity, pages: start = [] } = {}) {
  const pages = start.length ? start : [];
  const rects = {};
  // biggest first: they are the hardest to fit
  const order = items.slice().sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);
  for (const it of order) {
    const w = it.w + pad * 2, h = it.h + pad * 2;
    if (w > size || h > size) return null;
    let where = null, pi = -1;
    for (let p = 0; p < pages.length && !where; p++) { const b = place(pages[p], w, h); if (b) { where = b; pi = p; } }
    if (!where) {
      if (pages.length >= maxPages) return null;
      pages.push({ free: [{ x: 0, y: 0, w: size, h: size }] });
      pi = pages.length - 1; where = place(pages[pi], w, h);
    }
    split(pages[pi], { x: where.x, y: where.y, w, h });
    rects[it.name] = { page: pi, x: where.x + pad, y: where.y + pad, w: it.w, h: it.h };
  }
  return { pages: pages.length, rects, state: pages };
}

// Two placed sheets overlap (padding included)? Used by the tests and the build's own check.
export function overlaps(a, b, pad = 0) {
  return a.page === b.page && a.x - pad < b.x + b.w + pad && b.x - pad < a.x + a.w + pad && a.y - pad < b.y + b.h + pad && b.y - pad < a.y + a.h + pad;
}
