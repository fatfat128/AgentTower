// No private data: the repository must not contain keys, email addresses, user names, personal paths or public IP addresses. node test/private.mjs
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const top = path.join(import.meta.dirname, '..', '..'), SKIP = new Set(['.git', 'node_modules', 'work', 'data', '.DS_Store']); let bad = 0;
const walk = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => ((!pre && SKIP.has(x.name)) || x.name === '.DS_Store' || x.name === '.git' ? [] : x.isDirectory() ? walk(path.join(d, x.name), pre + x.name + '/') : [pre + x.name]));
let files; try { files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: top, stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\0').filter((f) => f && fs.existsSync(path.join(top, f))); } catch { files = walk(top); }
const ok = (name, list) => { console.log((list.length ? 'FAIL ' : 'ok   ') + name + (list.length ? ' ' + list.join(' / ') : '')); if (list.length) bad++; };
const PIC = /\.(png|jpe?g|gif|webp|ico)$/i, texts = files.filter((f) => !PIC.test(f)).map((f) => [f, fs.readFileSync(path.join(top, f), 'utf8')]);
const find = (re, fine = () => false) => texts.flatMap(([f, s]) => [...s.matchAll(re)].filter((m) => !fine(m[0], f)).map((m) => `${f}: ${m[0].slice(0, 12)}…`));
ok('no keys or passwords', find(/\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|AIza[\w-]{30,}|AKIA[A-Z0-9]{16}|xox[abprs]-[\w-]{10,}|hf_[A-Za-z0-9]{20,})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/g));
ok('no email addresses', find(/[\w.+-]+@[\w-]+\.[a-z]{2,}\b/gi, (m) => /@(users\.noreply\.github|example)\./i.test(m)));
ok('no personal paths', find(/\/(Users|home)\/[A-Za-z][\w.-]*/g, (m) => /\/(you|me|runner)$/.test(m)));
ok('no public IP addresses', find(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (m) => /^(127\.0\.0\.1|0\.0\.0\.0)$/.test(m)));
const inside = (f) => { // camera data, author and software records inside pictures
  const b = fs.readFileSync(path.join(top, f)), got = [];
  if (b.subarray(1, 4).toString() === 'PNG') for (let i = 8; i < b.length; i += 12 + b.readUInt32BE(i)) { const t = b.subarray(i + 4, i + 8).toString('latin1'); if (!['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'sRGB', 'gAMA', 'cHRM', 'pHYs'].includes(t)) got.push(t); }
  else if (b[0] === 0xff && b[1] === 0xd8) for (let i = 2; b[i] === 0xff && b[i + 1] !== 0xda; i += 2 + b.readUInt16BE(i + 2)) { const t = b[i + 1]; if ((t >= 0xe1 && t <= 0xef && !(t === 0xe2 && b.subarray(i + 4, i + 15).toString() === 'ICC_PROFILE') && t !== 0xee) || t === 0xfe) got.push(t.toString(16)); }
  return got;
};
ok('no hidden data in pictures', files.filter((f) => PIC.test(f)).flatMap((f) => { const g = inside(f); return g.length ? [`${f}: ${[...new Set(g)].join()}`] : []; }));
console.log('o fails', bad); process.exit(bad ? 1 : 0);
