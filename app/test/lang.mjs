// Three languages: every sentence in the code and on the pages must have a translation, and Chinese may appear only in the translation files. Needs no server.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { WORDS, PLURALS, HANS } from '../public/words.js'; import { setLang, t, tn, list, guess } from '../public/lang.js';
const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), top = path.join(app, '..'), CJK = /[\u2e80-\u9fff\uff00-\uffef]/, LETTER = /[a-z]/i; let bad = 0;
const ok = (name, good, more = '') => { console.log((good ? 'ok   ' : 'FAIL ') + name + (good ? '' : ' ' + more)); if (!good) bad++; };
const read = (f) => fs.readFileSync(path.join(app, f), 'utf8'), keys = new Map();
// read from T` to its end; a ${} may contain another T`
function tpl(s, i, f) { let k = '', n = 0;
  for (; s[i] !== '`'; i++) {
    if (s[i] === '\\') { const c = s[++i]; k += c === 'n' ? '\n' : c === 'u' ? String.fromCharCode(parseInt(s.slice(i + 1, (i += 4) + 1), 16)) : c; }
    else if (s[i] === '$' && s[i + 1] === '{') { k += `{${n++}}`; i = code(s, i + 2, f); } else k += s[i];
  } return [k, i]; }
function code(s, i, f) { for (let d = 0; i < s.length; i++) { const c = s[i];
  if (c === '{') d++; else if (c === '}') { if (!d--) return i; }
  else if (c === "'" || c === '"') { for (i++; s[i] !== c; i++) if (s[i] === '\\') i++; }
  else if (c === '`') i = tpl(s, i + 1, f)[1];
} return i; }
const js = [...fs.readdirSync(app).filter((f) => f.endsWith('.mjs')), ...fs.readdirSync(path.join(app, 'public')).filter((f) => f.endsWith('.js') && !['words.js', 'lang.js'].includes(f)).map((f) => 'public/' + f)];
for (const f of js) { const s = read(f); for (const m of s.matchAll(/(?<![\w.$])[Tt]`/g)) keys.set(tpl(s, m.index + 2, f)[0], f); }
for (const f of ['public/index.html', 'public/building.html']) {
  const h = read(f).replace(/<head>[\s\S]*?<\/head>|<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<!--[\s\S]*?-->|<option[\s\S]*?<\/option>/g, '').replace(/&#xFE0E;/g, '\ufe0e').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const put = (x) => { let n = 0; const k = x.trim().replace(/\{\{[^{}]*\}\}/g, () => `{${n++}}`); if (LETTER.test(k)) keys.set(k, f); };
  for (const m of h.matchAll(/\s(?:aria-label|placeholder|title|alt)="([^"]*)"/g)) put(m[1]); for (const x of h.split(/<[^>]*>/)) put(x);
}
const FINE = new Set(['AI', 'HR', 'RF', 'GF', 'F{0}', 'Codex', 'Claude', 'G', '~/projects/my-shop']); // the same in every language
const miss = [...keys].filter(([k]) => LETTER.test(k.replace(/\{\d\}/g, '')) && !Object.hasOwn(WORDS, k) && !FINE.has(k)); ok(`all ${keys.size} sentences are in the dictionary`, keys.size > 600 && !miss.length, JSON.stringify(miss));
const holes = (s) => [...new Set(s.match(/\{\d/g) || [])].sort().join(), wrong = [...Object.entries(WORDS), ...Object.entries(PLURALS)].filter(([k, x]) => holes(k) !== holes(x)).map(([k]) => k); ok('blanks match in every language', !wrong.length, wrong.join(' / '));
const lost = Object.keys(PLURALS).filter((k) => !Object.hasOwn(WORDS, k)); ok('every plural form belongs to a sentence', !lost.length, lost.join(' / '));
// Chinese belongs in the dictionary, the language menu, the translated guides and the launcher
const HOME = /^(app\/public\/words\.js|AgentTower\.command|README\.zh-Han[ts]\.md|docs\/[\w-]+\.zh-Han[ts]\.md)$/, MENU = /\u7e41\u9ad4\u4e2d\u6587|\u7b80\u4f53\u4e2d\u6587/g;
const walk = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (/^(\.git|node_modules|work|data)$/.test(x.name) || x.name === 'my-ai.json' ? [] : x.isDirectory() ? walk(path.join(d, x.name), pre + x.name + '/') : [pre + x.name]));
const stray = walk(top).filter((f) => /\.(m?js|json|html|css|md|ya?ml|command)$/.test(f) && !HOME.test(f)).flatMap((f) => fs.readFileSync(path.join(top, f), 'utf8').split('\n').flatMap((l, i) => (CJK.test(l.replace(MENU, '')) ? [`${f}:${i + 1}`] : []))); ok('no Chinese outside the translation files', !stray.length, stray.join(' '));
const spoken = Object.values(WORDS).filter((zh) => /[\u5605\u5497\u5514\u55ba\u5572\u55f0\u7540\u5187\u4fc2\u4f62\u54cb\u54a9\u4e5c\u569f\u7747\u64b3\u6435\u8ad7\u5622]/.test(zh)); ok('Traditional Chinese uses the written style, not everyday speech', !spoken.length, spoken.join(' / '));
const trad = new Set(Object.keys(HANS.chars)); setLang('zh-Hans');
const kept = Object.keys(WORDS).filter((k) => [...tn(k)].some((c) => trad.has(c))); ok('Simplified Chinese has no Traditional characters left', trad.size > 150 && !kept.length, kept.join(' / '));
ok('Simplified Chinese also swaps terms', tn('Settings') === '\u8bbe\u7f6e' && tn('Files') === '\u6587\u4ef6', tn('Settings') + tn('Files'));
ok('names the user chose are not translated', tn('Wren') === 'Wren' && tn('Manager') !== 'Manager');
setLang('en'); ok('English has singular and plural', t`${1} files changed, not committed` === '1 file changed, not committed' && t`${2} files changed, not committed` === '2 files changed, not committed', t`${1} files changed, not committed`);
ok('lists names', list(['A', 'B', 'C']) === 'A, B, C'); setLang('zh-Hant'); ok('lists names in Chinese', list(['A', 'B']) === 'A\u3001B');
setLang(''); ok('uses English when no language is chosen', t`${1} files changed, not committed` === '1 file changed, not committed' && list(['A', 'B']) === 'A, B');
ok('guesses the language from the system', guess('zh-HK') === 'zh-Hant' && guess('zh-TW') === 'zh-Hant' && guess('zh-CN') === 'zh-Hans' && guess('zh-SG') === 'zh-Hans' && guess('fr-FR') === 'en');
console.log('k fails', bad); process.exit(bad ? 1 : 0);
