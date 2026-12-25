// A tiny view engine: fills in {{holes}}, sc-if and sc-for in a <template>, changing only what differs (so typing is never interrupted)
const get = (s, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), s);
const HOLE = /\{\{\s*([\w.]+)\s*\}\}/g, ONE = /^\{\{\s*([\w.]+)\s*\}\}$/;
const val = (s, raw) => { const m = ONE.exec(raw.trim()); return m ? get(s, m[1]) : raw; };
let option; // <select options="{{ list }}">: browsers do not allow sc-for inside a select, so the options are built here
const fill = (s, raw) => raw.replace(HOLE, (_, p) => get(s, p) ?? '');

function build(node, s, out) {
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { if (n.data.trim() || !n.data.includes('\n')) out.push(fill(s, n.data)); continue; }
    if (n.nodeType !== 1) continue;
    if (n.localName === 'sc-if') { if (val(s, n.getAttribute('value'))) build(n, s, out); continue; }
    if (n.localName === 'sc-for') { const as = n.getAttribute('as'); for (const x of val(s, n.getAttribute('list')) || []) build(n, { ...s, [as]: x }, out); continue; }
    const v = { src: n, attrs: {}, on: {}, kids: [] };
    for (const a of n.attributes) {
      if (a.name.startsWith('on:')) v.on[a.name.slice(3)] = val(s, a.value);
      else if (a.name === 'ref') v.ref = val(s, a.value);
      else if (a.name === 'options') for (const o of val(s, a.value) || []) v.kids.push({ src: (option ||= document.createElement('option')), attrs: {}, on: {}, kids: [o.label], value: o.id });
      else if (a.name === 'value') v.value = String(val(s, a.value) ?? '');
      else v.attrs[a.name] = fill(s, a.value);
    }
    build(n, s, v.kids);
    out.push(v);
  }
  return out;
}
function make(v) {
  const el = v.src.cloneNode(false);
  for (const a of [...el.attributes]) el.removeAttribute(a.name);
  el._src = v.src; el._on = {}; el._old = {};
  for (const type of Object.keys(v.on)) el.addEventListener(type, (e) => el._on[type] && el._on[type](e));
  update(el, v);
  if (v.ref) v.ref(el);
  return el;
}
function update(el, v) {
  el._on = v.on;
  for (const [k, x] of Object.entries(v.attrs)) if (el._old[k] !== x) { el.setAttribute(k, x); el._old[k] = x; }
  patch(el, v.kids);
  if (v.value !== undefined && el.value !== v.value) el.value = v.value;
}
export function patch(parent, list) {
  let at = parent.firstChild;
  for (const v of list) {
    if (typeof v === 'string') {
      if (at && at.nodeType === 3) { if (at.data !== v) at.data = v; at = at.nextSibling; } else parent.insertBefore(document.createTextNode(v), at);
      continue;
    }
    let hit = at;
    while (hit && hit._src !== v.src) hit = hit.nextSibling;
    if (!hit) { parent.insertBefore(make(v), at); continue; }
    while (at !== hit) { const x = at; at = at.nextSibling; x.remove(); }
    update(hit, v); at = hit.nextSibling;
  }
  while (at) { const x = at; at = at.nextSibling; x.remove(); }
}
export const render = (tpl, root, vals) => patch(root, build(tpl.content, vals, []));
