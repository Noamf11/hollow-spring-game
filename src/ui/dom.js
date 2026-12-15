// A tiny way to build HTML from code: h('div', { class: 'x', onclick: fn }, child, 'text', ...).
// Strings become text (never HTML), so a message can never inject markup into the page.
export function h(tag, props = {}, ...children) {
  const svg = tag === 'svg' || tag === 'circle' || tag === 'rect' || tag === 'path';
  const el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.setAttribute('class', v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

// Writes a style value only when it changed. The HUD is updated every frame, and each style
// write makes the browser check the page's layout again, even when the value is the same.
export function setStyle(el, prop, value) {
  const k = '_s_' + prop;
  if (el[k] === value) return;
  el[k] = value; el.style.setProperty(prop, value);
}
