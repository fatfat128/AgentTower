// Run output: programs written by staff always run in the macOS sandbox, on a copy. No network, no access to the user's files, no way to change the original
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { playable } from './public/show.js';
import { t as T } from './public/lang.js';

const BASE = process.env.OFFICE_BASE || '/'; // inside the building, a department's address has an extra prefix
const BOX = '/usr/bin/sandbox-exec', LIMIT = Number(process.env.OFFICE_RUN_MS || 300000), MAX_OUT = 200000, MAX_COPY = 300e6;
const RULES = (keep) => `(version 1)
(deny default)
(allow process-exec process-fork sysctl-read file-read-metadata)
(allow process-info* signal (target same-sandbox))
(allow file-read*)
(deny file-read-data (subpath "/Users") (subpath "/Volumes") (subpath "/private/var/folders") (subpath "/private/tmp"))
(allow file-read* file-read-data (subpath (param "RUN")) ${keep.map((d) => `(subpath ${JSON.stringify(d)})`).join(' ')})
(allow file-write* (subpath (param "RUN")) (literal "/dev/null"))`;

// ---------- which files can run, and which one first ----------
export { playable };
const isPage = (p) => /\.html?$/i.test(p), isSide = (p) => /(^|\/)(test_|tests?\/|conftest|docs?\/|coverage\/|htmlcov\/|__init__|setup\.py$)|[._]test\./i.test(p);
export function entryOf(list, peek = () => '') {
  const real = list.filter((p) => playable(p) && !isSide(p)), page = real.some(isPage), home = real.some((p) => /(^|\/)index\.html?$/i.test(p)); // tests and documentation pages do not count as output
  const rank = (p) => {
    const b = path.basename(p).toLowerCase(), deep = p.split('/').length * 0.1;
    if (isPage(p)) return (/^index\./.test(b) ? 0 : 2.5) + deep;
    return (/^(main|__main__)\./.test(b) ? 2 : /^(app|run|cli|play|game)\./.test(b) ? 3 : /__main__|process\.argv|sys\.argv|input\(/.test(peek(p)) ? 4 : 5) + deep;
  };
  return real.filter((p) => !(home ? /\.(js|mjs|cjs)$/i.test(p) : page && /\.js$/i.test(p))).sort((a, b) => rank(a) - rank(b))[0] || '';
}
// "Usage: python3 x.py <temperature>" -> ['temperature']. With --flags or too many items it does not guess: returns ['*'] and the user types them following the usage line
export function wants(out, file) {
  if (/IndexError/.test(out) && /sys\.argv\[/.test(out)) return [T`Data`];
  const m = /^\s*(?:usage|\u7528\u6cd5|\u4f7f\u7528\u65b9\u6cd5|\u4f7f\u7528\u65b9\u5f0f)\s*[:\uff1a]\s*(.+(?:\n {4,}[\w[\]<>{}|,. -]+(?=\n|$))*)/im.exec(out); if (!m) return []; // "usage" in English or Chinese
  const at = m[1].indexOf(path.basename(file)); if (at < 0) return [];
  const rest = m[1].slice(at + path.basename(file).length).replace(/\[[^\]]*\]/g, ' ');
  if (/(^|\s)--?[a-z]/i.test(rest)) return ['*'];
  const list = [...rest.matchAll(/<([^<>]+)>|([^\s<>]+)/g)].map((x) => (x[1] || x[2]).replace(/[{}]/g, '').trim()).filter((x) => x && !/^[-|(.]/.test(x));
  return list.length > 10 ? ['*'] : list;
}
// Look for an example in the commands staff wrote down, such as python3 x.py 100. A # or -> after it, or Chinese text, is an explanation and not a value
export function example(text, file, n) {
  const b = path.basename(file).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), han = /[\u2e80-\u9fff\uff00-\uffef]/;
  for (const m of String(text).matchAll(new RegExp('(?:(^[ \\t$>]*|`)|)(?:python3?|node)[ \\t]+(?:-\\w+[ \\t]+)*(?:[\\w./-]*/)?' + b + '[ \\t]+([^\\n`]+)', 'gm'))) {
    const all = [...m[2].matchAll(/"([^"]*)"|'([^']*)'|([^\s"'\uff0c\u3002\uff1b\u3001\uff08\uff09]+)/g)].map((x) => ({ v: x[1] ?? x[2] ?? x[3], raw: x[3] !== undefined })), a = all.slice(0, n), next = all[n];
    if (/["']/.test(m[2].replace(/"[^"]*"|'[^']*'/g, ''))) continue; // do not guess when the quotes are incomplete
    if (a.length < n || a.some((x) => x.raw && /[<>|&;]/.test(x.v)) || (next && !(next.raw && (han.test(next.v[0]) || /^(#|->|→)/.test(next.v))))) continue;
    if (a.some((x) => x.raw && han.test(x.v)) && (m[1] === undefined || next)) continue;
    return a.map((x) => (x.raw && x.v.length > 1 ? x.v.replace(/[.,:]$/, '') : x.v));
  }
  return null;
}

// ---------- running programs ----------
let now = null, turn = 0, py;
const dirs = new Set(), TAG = `office-run-${process.pid}-`, CPU = Number(process.env.OFFICE_RUN_CPU || 120);
const python = () => (py ||= new Promise((ok) => execFile('python3', ['-I', '-c', 'import sys;print(sys.executable);print(sys.base_prefix);print(sys.prefix)'], { timeout: 20000 }, (e, o) => { if (e) py = null; ok(e ? null : o.trim().split('\n')); })));
const kill = (r) => { try { process.kill(-r.child.pid, 'SIGKILL'); } catch {} };
// background programs that detached themselves are recognised by the copy's path in their environment
const PS = ['-Eww', '-U', String(process.getuid()), '-o', 'pid=,command='];
const strays = (list, dir) => { let n = 0; for (const l of list.split('\n')) if (l.includes('RUN_BOX=' + dir)) try { process.kill(parseInt(l, 10), 'SIGKILL'); n++; } catch {} return n; };
const sweep = (dir, left = 5) => new Promise((ok) => execFile('/bin/ps', PS, { maxBuffer: 64e6 }, (e, o) => (!e && strays(o, dir) && left ? setTimeout(() => sweep(dir, left - 1).then(ok), 50) : ok())));
export const stopAll = () => { if (now && now.state === 'run') { if (!now.gone) now.why ||= 'stop'; kill(now); } };
const wipe = (dir) => { if (!/\/office-run-\d+-\w+$/.test(dir)) return; try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); dirs.delete(dir); } catch {} }; // if a copy cannot be removed, keep a record and try again next time
export function quit() { turn++; stopAll(); try { const l = execFileSync('/bin/ps', PS, { maxBuffer: 64e6 }).toString(); for (const d of dirs) strays(l, d); } catch {} for (const d of dirs) wipe(d); }
export function tidy() { // copies left behind by a crash; removed only if the server that made them is gone
  const tmp = fs.realpathSync(os.tmpdir());
  for (const f of fs.readdirSync(tmp)) { const m = /^office-run-(\d+)-\w+$/.exec(f); if (m) try { process.kill(Number(m[1]), 0); } catch (e) { if (e.code === 'ESRCH') wipe(path.join(tmp, f)); } }
}
const hidden = (f) => f.startsWith('.');
function scan(dir, pre = '', out = new Map(), sum = { n: 0 }) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (hidden(f.name)) continue;
    if (f.isDirectory()) scan(path.join(dir, f.name), pre + f.name + '/', out, sum);
    else if (f.isFile()) { const s = fs.statSync(path.join(dir, f.name)); sum.n += s.size; out.set(pre + f.name, s.size + ':' + s.mtimeMs); }
  }
  out.sum = sum.n; return out;
}
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n > 0 && /[\ud800-\udbff]/.test(s[n - 1]) ? n - 1 : n));
export async function start(root, id, p, args, hint, bad) {
  const me = ++turn, late = () => { if (me !== turn) bad(T`You started another one, so this one was skipped.`); }; // if pressed twice quickly, only the last one is kept
  if (!fs.existsSync(BOX)) bad(T`This computer cannot open a sandbox, so nothing was run.`);
  const isPy = /\.py$/i.test(p), who = isPy ? await python() : [process.execPath]; late();
  if (!who) bad(T`Python was not found on this computer, so it cannot run.`);
  const size = scan(root).sum; if (size > MAX_COPY) bad(T`This job’s files are too big (${Math.round(size / 1e6)} MB). The limit here is ${MAX_COPY / 1e6} MB.`);
  for (const d of dirs) if (!now || now.state === 'done' || now.dir !== d) if (!busy.has(d)) wipe(d);
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), TAG)); dirs.add(dir); busy.add(dir);
  let before, home;
  try {
    await fs.promises.cp(root, dir, { recursive: true, mode: fs.constants.COPYFILE_FICLONE, preserveTimestamps: true, filter: (f) => f === root || (!hidden(path.basename(f)) && !fs.lstatSync(f).isSymbolicLink()) });
    late(); before = scan(dir);
    home = who.map((x) => (x.startsWith('/') ? fs.realpathSync(x) : '')).flatMap((x, i) => (x ? [i || !isPy ? x : path.dirname(x)] : [])).filter((x) => x.startsWith('/Users/'));
  } catch (e) { wipe(dir); throw e; } finally { busy.delete(dir); }
  const r = { k: crypto.randomBytes(12).toString('hex'), id, p, args, out: '', n: 0, state: 'run', gone: false, why: '', code: null, made: [], dir };
  stopAll();
  // limits on CPU time, file size and number of processes
  try { r.child = spawn('/bin/sh', ['-c', `ulimit -t ${CPU}; ulimit -f 1000000; ulimit -u $(( $(ps -U $(id -u) -o pid= | wc -l) + 100 )) 2>/dev/null; exec "$@"`, 'sh', BOX, '-D', 'RUN=' + dir, '-p', RULES(home), who[0], ...(isPy ? ['-u'] : []), './' + p, ...args], {
    cwd: dir, detached: true, stdio: ['pipe', 'pipe', 'pipe'],
    env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin:' + path.dirname(process.execPath), HOME: dir, TMPDIR: dir, RUN_BOX: dir, LANG: 'en_US.UTF-8', PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1', NO_COLOR: '1' }
  }); } catch (e) { wipe(dir); throw e; }
  now = r;
  const add = () => { const d = new StringDecoder('utf8'); return (c) => { let s = d.write(c); if (s.length > MAX_OUT - r.n) { s = cut(s, MAX_OUT - r.n); r.why ||= 'big'; kill(r); } r.n += s.length; r.out += s; }; };
  r.child.stdout.on('data', add()); r.child.stderr.on('data', add()); r.child.stdin.on('error', () => {});
  const timer = setTimeout(() => { r.why ||= 'time'; kill(r); }, LIMIT);
  const left = (code, sig) => { if (r.gone) return; r.gone = true; clearTimeout(timer); r.code = sig || code; if (sig === 'SIGXCPU') r.why ||= 'time'; }; // the result is fixed the moment the main program exits; later cleanup cannot change it
  const end = async (code, sig) => {
    left(code, sig); if (r.over) return; r.over = true;
    kill(r); await sweep(dir); // stop everything it started too
    try { const after = scan(dir); r.made = [...after].filter(([f, s]) => before.get(f) !== s).map(([f]) => f).slice(0, 20); } catch { r.made = null; }
    if (!r.why && r.code !== 0 && !args.length) { r.ask = wants(r.out, p); if (r.ask.length && r.ask[0] !== '*') r.eg = example(hint, p, r.ask.length); }
    wipe(dir); r.kept = dirs.has(dir); r.state = 'done';
  };
  r.child.on('error', (e) => { r.out += e.message; end(1); }); r.child.on('close', end);
  r.child.on('exit', (code, sig) => { left(code, sig); setTimeout(() => { kill(r); sweep(dir); }, 300); setTimeout(() => end(code, sig), 2500); }); // finish even if a background program is holding the output open
  return { k: r.k };
}
const busy = new Set();
const mine = (k, bad) => (now && now.k === k ? now : bad(T`That run has ended. Press ▶ again.`));
export function look(k, bad) {
  const r = mine(k, bad);
  const text = r.out.replaceAll('/private' + r.dir.replace(/^\/private/, ''), r.id).replaceAll(r.dir, r.id).replaceAll(r.id + '/./', r.id + '/').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r\n/g, '\n').replace(/[^\n]*\r(?!\n|$)/g, '').replace(/\r/g, '');
  return { state: r.state, out: text, code: r.code, why: r.why, made: r.made, ask: r.ask || [], eg: r.eg || null, gone: r.gone, kept: !!r.kept };
}
export async function type(k, text, bad) {
  const r = mine(k, bad); if (r.gone || r.state !== 'run') bad(T`The program has already finished.`);
  if (r.out.length + text.length > MAX_OUT + 50000) bad(T`Too much text. Press Stop and run it again.`);
  const e = r.child.stdin.writable ? await new Promise((ok) => r.child.stdin.write(text + '\n', ok)) : true;
  if (e) bad(T`The program is no longer taking input. It may be finishing up.`); r.out += text + '\n';
}
export function stop(k) { if (now && now.k === k) stopAll(); }

// ---------- web page output: an address nobody can guess, each time; the page cannot reach the office or the internet ----------
const KINDS = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.wasm': 'application/wasm' };
// an isolated page has no storage and no pop-ups, so give it temporary ones and tell the office when something is blocked
const HELP = `<script>(()=>{const mk=()=>{const m=new Map();return{getItem:k=>m.has(k+'')?m.get(k+''):null,setItem(k,v){m.set(k+'',v+'')},removeItem(k){m.delete(k+'')},clear(){m.clear()},key:i=>[...m.keys()][i]??null,get length(){return m.size}}};for(const n of['localStorage','sessionStorage'])try{Object.defineProperty(window,n,{value:mk(),configurable:true})}catch{}const tell=(t,x)=>parent.postMessage({office:t,text:String(x).slice(0,300)},'*');window.alert=x=>tell('say',x);addEventListener('securitypolicyviolation',e=>tell('blocked',e.blockedURI));addEventListener('error',e=>{const s=e.target&&(e.target.src||e.target.href);e.message?tell('error',e.message):typeof s==='string'&&s.startsWith(location.origin==='null'?location.protocol+'//'+location.host:location.origin)&&tell('lost',s.split('/').slice(5).join('/'))},true);addEventListener('unhandledrejection',e=>tell('error',e.reason&&e.reason.message||e.reason))})()</script>`;
const pages = new Map();
export function openPage(id, p) {
  turn++; stopAll();
  const k = crypto.randomBytes(16).toString('hex'); pages.set(k, id);
  if (pages.size > 10) pages.delete(pages.keys().next().value);
  return { k, url: `${BASE}play/${k}/` + p.split('/').map(encodeURIComponent).join('/') };
}
// some browsers do not let an isolated page fetch a second file, so its own scripts, styles and pictures are put inside it
function pack(html, dir, read) {
  let left = 20e6;
  const data = (ref) => {
    const p = ref.trim().replace(/[?#].*$/, ''); if (!p || /^([a-z][a-z0-9+.-]*:|\/)/i.test(p)) return null;
    try { const { type, body } = read(path.posix.join(dir, decodeURIComponent(p))); if ((left -= body.length) < 0) return null; return `data:${type.replace(/;\s*/g, ';')};base64,${body.toString('base64')}`; } catch { return null; }
  };
  return html.replace(/<(script|img|link|source|audio|video|input)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi, (tag, name) => tag.replace(name.toLowerCase() === 'link' ? /(\shref\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i : /(\ssrc\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i, (m, at, a, b, c) => { const d = data(a ?? b ?? c ?? ''); return d ? `${at}"${d}"` : m; }));
}
export function servePage(req, res, pathname, fileOf) {
  const no = () => { res.writeHead(404, { 'content-type': 'text/plain' }); res.end(); };
  try {
    const [k, ...rest] = pathname.slice(6).split('/').map(decodeURIComponent), id = pages.get(k); if (!id || req.method !== 'GET') return no();
    const f = fileOf(id, rest.join('/')), type = KINDS[path.extname(f).toLowerCase()]; if (!type || fs.statSync(f).size > 50e6) return no();
    const base = `http://${req.headers.host}${BASE}play/${k}/`;
    let body = fs.readFileSync(f); if (type.startsWith('text/html')) body = pack(body.toString('utf8'), path.posix.dirname(rest.join('/')), (p) => { const g = fileOf(id, p), t = KINDS[path.extname(g).toLowerCase()]; if (!t) throw 0; return { type: t, body: fs.readFileSync(g) }; }).replace(/^(\uFEFF?\s*<!doctype[^>]*>)?/i, (m) => m + HELP);
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'referrer-policy': 'no-referrer', 'x-dns-prefetch-control': 'off', 'content-security-policy': `sandbox allow-scripts allow-forms allow-pointer-lock; default-src ${base} data: blob: 'unsafe-inline' 'unsafe-eval'; form-action 'none'; frame-ancestors http://${req.headers.host}` });
    res.end(body);
  } catch { no(); }
}
