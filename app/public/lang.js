// Three languages. The English text in the code is the key to the dictionary: t`${n} waiting for you` looks up "{0} waiting for you".
// What users and AIs say never goes through here; it is always shown word for word.
import { WORDS, PLURALS, HANS } from './words.js';

export const LANGS = [['en', 'English'], ['zh-Hant', '繁體中文'], ['zh-Hans', '简体中文']];
let now = ''; // '' = nothing chosen yet, shown in English
export const langNow = () => now;
export const setLang = (l) => (now = LANGS.some(([id]) => id === l) ? l : '');
export const guess = (l = '') => (/^zh/i.test(l) ? (/hans|cn|sg/i.test(l) ? 'zh-Hans' : 'zh-Hant') : 'en');
export const locale = () => ({ 'zh-Hant': 'zh-TW', 'zh-Hans': 'zh-CN' })[now] || 'en-GB';
export function inLang(l, fn) { const was = now; setLang(l); try { return fn(); } finally { now = was; } }

const chinese = () => now.startsWith('zh');
const hans = (s) => { for (const [a, b] of HANS.words) s = s.replaceAll(a, b); return s.replace(/[\u3400-\u9fff]/g, (c) => HANS.chars[c] || c); };
const pick = (from, key) => (Object.hasOwn(from, key) ? from[key] : key);
export const word = (key) => { if (!chinese()) return pick(PLURALS, key); const w = pick(WORDS, key); return now === 'zh-Hans' ? hans(w) : w; };
// {0} is the first value; a plural is written {0:job|jobs}
const fill = (s, v) => s.replace(/\{(\d)(?::([^|{}]*)\|([^{}]*))?\}/g, (_, i, one, many) => (one === undefined ? v[i] ?? '' : Number(v[i]) === 1 ? one : many));
export const keyOf = (parts) => parts.reduce((a, s, i) => a + `{${i - 1}}` + s);
export function t(s, ...v) { return typeof s === 'string' ? word(s) : fill(word(keyOf(s)), v); }
export const tn = (s) => (Object.hasOwn(WORDS, s) ? word(s) : s); // names: Manager, Secretary and Boss are translated; names the user chose are not
export const list = (a) => a.join(chinese() ? '\u3001' : ', ');

// ---------- web page ----------
// The server writes <html lang> before sending the page, so the language is known from the start; changing it reloads the page
if (typeof document !== 'undefined') setLang(document.documentElement.lang);
// Translate the text written in the template. A {{hole}} counts as {0}, {1}
export function translate(root) {
  if (!chinese()) return;
  const swap = (raw) => {
    if (!/[a-z]/i.test(raw)) return raw;
    const holes = [], key = raw.trim().replace(/\{\{\s*[\w.]+\s*\}\}/g, (h) => `{${holes.push(h) - 1}}`), to = tn(key);
    return to === key ? raw : raw.replace(raw.trim(), () => fill(to, holes));
  };
  for (const n of root.childNodes) {
    if (n.nodeType === 3) { const to = swap(n.data); if (to !== n.data) n.data = to; continue; }
    if (n.nodeType !== 1) continue;
    for (const a of n.attributes) if (['aria-label', 'placeholder', 'title', 'alt'].includes(a.name)) { const to = swap(a.value); if (to !== a.value) a.value = to; }
    translate(n);
  }
}
