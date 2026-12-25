// Turn an output file into blocks for display. Text only; nothing in the file is executed
import { t as T } from './lang.js';
const MAX_BLOCKS = 1500, MAX_ROWS = 200, MAX_COLS = 30;
const strip = (s) => s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_, t, u) => (t === u ? t : T`${t} (${u})`)).replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
const table = (rows) => ({ isTable: true, rows: rows.slice(0, MAX_ROWS + 1).map((r, i) => ({ cells: r.slice(0, MAX_COLS).map((text) => ({ text, weight: i ? 400 : 700, bg: i ? '#FFFFFF' : '#EEF3EF', role: i ? 'cell' : 'columnheader' })) })) });

export function markdown(src) {
  const L = src.replace(/\r\n?/g, '\n').split('\n'), out = [];
  const row = (s) => s.trim().replace(/^\||\|$/g, '').split('|').map((c) => strip(c.trim()));
  let para = [];
  const flush = () => { if (para.length) out.push({ isP: true, text: strip(para.join('\n')) }); para = []; };
  for (let i = 0; i < L.length && out.length < MAX_BLOCKS; i++) {
    const l = L[i]; let m;
    if ((m = /^\s*(```|~~~)/.exec(l))) { flush(); const code = []; while (++i < L.length && !L[i].trim().startsWith(m[1])) code.push(L[i]); out.push({ isCode: true, text: code.join('\n') }); } else if ((m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(l))) { flush(); out.push({ isH: true, text: strip(m[2]), size: ['24px', '20px', '18px'][m[1].length - 1] || '16px' }); } else if (l.includes('|') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(L[i + 1] || '') && L[i + 1].includes('|')) { flush(); const rows = [row(l)]; i++; while (i + 1 < L.length && L[i + 1].includes('|')) rows.push(row(L[++i])); out.push(table(rows)); } else if ((m = /^(\s*)([-*+]|\d+[.)])\s+(.*)/.exec(l))) { flush(); out.push({ isLi: true, pad: 4 + Math.min(m[1].length, 12) * 9 + 'px', mark: /\d/.test(m[2]) ? m[2] : '•', text: strip(m[3]) }); } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l) || !l.trim()) flush();
    else para.push(l.replace(/^\s*>\s?/, ''));
  }
  flush();
  return out;
}
export function csv(src, sep) {
  const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < src.length && rows.length <= MAX_ROWS; i++) {
    const x = src[i];
    if (q) { if (x !== '"') c += x; else if (src[i + 1] === '"') { c += '"'; i++; } else q = false; } else if (x === '"' && !c) q = true;
    else if (x === sep) { r.push(c); c = ''; } else if (x === '\n') { r.push(c); rows.push(r); r = []; c = ''; } else if (x !== '\r') c += x;
  }
  if (c || r.length) { r.push(c); rows.push(r); }
  return { ...table(rows), more: rows.length > MAX_ROWS };
}
// how each kind of file is shown
export function shape(name, text) {
  const ext = (/\.([^./]+)$/.exec(name) || [])[1]?.toLowerCase();
  if (ext === 'md' || ext === 'markdown') { const blocks = markdown(text); return { blocks, note: blocks.length >= MAX_BLOCKS ? T`Long file. Only the first part is shown. Press Raw text for more.` : '' }; }
  if (ext === 'csv' || ext === 'tsv') { const t = csv(text, ext === 'csv' ? ',' : '\t'); return { blocks: [t], note: t.more ? T`Showing the first ${MAX_ROWS} rows.` : '' }; }
  return null;
}
// which files get a Run button
export const playable = (p) => /\.(py|mjs|cjs|js|html?)$/i.test(p);
export const isProse = (name) => /\.(txt|md|markdown)$/i.test(name) || !/\./.test(name);
export const bytes = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
// which file to open first: reports, then programs, then tests
export const firstOf = (list) => { const rank = (p) => (/\.(md|markdown|txt|csv|tsv)$/i.test(p) ? 0 : /\.(png|jpe?g|gif|webp|svg)$/i.test(p) ? 1 : /(^|\/)test|test\./i.test(p) ? 3 : 2); return [...list].sort((a, b) => rank(a.p) - rank(b.p))[0]; };
