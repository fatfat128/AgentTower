// Importing: finds projects in progress from the records of each AI agent and brings uncommitted changes into the department copy. Uses a made-up home folder and never looks at real records
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
const APP = path.join(import.meta.dirname, '..'), T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'find-'))), PORT = 4784, B = `http://127.0.0.1:${PORT}`, H = T + '/home', W = T + '/work', SECRET = 'this line is a private conversation';
let fails = 0, v; const check = (what, good, more = '') => { console.log((good ? 'ok   ' : 'FAIL ') + what + (good ? '' : ' ' + more)); if (!good) fails++; }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end;) { try { if (f()) return check(what, true); } catch {} await wait(40); } check(what, false); };
const put = (f, x, ago = 0) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, x); const t = Date.now() / 1000 - ago * 86400; fs.utimesSync(f, t, t); return f; };
const git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
const repo = (d) => { fs.mkdirSync(d, { recursive: true }); git(d, 'init', '-q', '-b', 'main'); put(d + '/a.txt', 'one\n'); put(d + '/gone.txt', 'x\n'); put(d + '/pic.bin', Buffer.from([0, 1, 2, 255])); put(d + '/.gitignore', 'ignored\n'); git(d, 'add', '.'); git(d, 'commit', '-qm', 'first'); return d; };

// made-up records of each agent
const shop = repo(H + '/code/candle shop'), blog = repo(H + '/code/blog'), plain = H + '/notes', old = repo(H + '/code/old'), own = repo(W + '/d9/x'), hid = repo(H + '/.agent/x');
git(blog, 'worktree', 'add', '-q', '-b', 'try-2', H + '/.trees/blog-2'); fs.mkdirSync(plain); fs.mkdirSync(shop + '/src');
const line = (cwd, more = '') => JSON.stringify({ type: 'user', message: SECRET + more, cwd }) + '\n', claude = (x, cwd, ago, before = '') => put(`${H}/.claude/projects/${x}/s.jsonl`, before + line(cwd), ago), codex = (x, cwd, ago) => put(`${H}/.codex/sessions/2026/12/2${x}/rollout-${x}.jsonl`, JSON.stringify({ type: 'session_meta', payload: { base_instructions: 'say \\"cwd\\": nothing', cwd } }) + '\n' + SECRET, ago);
claude('shop', shop + '/src', 2, JSON.stringify({ type: 'x', text: 'y'.repeat(100000) }) + '\n'); claude('old', old, 200); claude('dead', H + '/code/deleted', 1); claude('home', H, 0); claude('own', own, 0); claude('hid', hid, 0);
codex(1, shop, 1); codex(2, plain, 0);
put(H + '/.cursor/projects/a/.workspace-trusted', JSON.stringify({ workspacePath: H + '/.trees/blog-2' })); put(H + '/.cursor/acp-sessions/b/meta.json', JSON.stringify({ cwd: blog, title: SECRET }), 3); put(H + '/.cursor/projects/c/.workspace-trusted', 'not json');
put(`${H}/.grok/sessions/${encodeURIComponent(blog)}/prompt_history.jsonl`, SECRET, 4); { const t = Date.now() / 1000 - 4 * 86400; fs.utimesSync(`${H}/.grok/sessions/${encodeURIComponent(blog)}`, t, t); } put(`${H}/.grok/sessions/%2Fbad%/x`, 'x');
fs.mkdirSync(H + '/.gemini/antigravity-cli', { recursive: true }); execFileSync('/usr/bin/sqlite3', [H + '/.gemini/antigravity-cli/conversation_summaries.db', `create table conversation_summaries(title text, workspace_uris text, last_modified_time datetime); insert into conversation_summaries values('${SECRET}','["file://${encodeURI(shop)}"]', datetime('now','-5 days'));`]);

const env = { ...process.env, HOME: H, OFFICE_HOME: H, OFFICE_LANG: '', OFFICE_WORK: W, OFFICE_DATA: T + '/data', OFFICE_PORT: PORT, FAKE_DIR: T, OFFICE_CLI_OPENCODE: APP + '/test/fake-acp.mjs', OFFICE_CLI_CODEX: APP + '/test/fake-quota.mjs', OFFICE_CLI_AGY: APP + '/test/fake-quota.mjs' }; delete env.OFFICE_CONFIG;
const srv = spawn(process.execPath, [APP + '/building.mjs'], { env, stdio: ['ignore', 'ignore', 'inherit'] }); process.on('exit', () => srv.kill());
for (let i = 0; i < 100; i++) { try { await fetch(B + '/'); break; } catch { await wait(50); } }
let wire = ''; http.get(B + '/api/events', (r) => { let b = ''; r.setEncoding('utf8'); r.on('data', (c) => { wire += c; b += c; const i = b.lastIndexOf('\n\n'), j = b.lastIndexOf('data: ', i); if (i > 0 && j >= 0) { v = JSON.parse(b.slice(j + 6, i)); b = b.slice(i + 2); } }); }).on('error', () => {});
const post = async (n, body, h = {}) => { const r = await fetch(B + '/api/' + n, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; }, D = (id) => v.depts.find((d) => d.id === id);
await until('the building opens', () => v.max);

check('cannot look at a project before searching', (await post('peek', { dir: shop })).code === 400);
const r = await post('finds', {}), L = r.list, at = (d) => L.find((x) => x.dir === d), by = (d) => at(d)?.by.map((x) => x.label).join();
check('finds projects from five kinds of agent and merges the same project', by(shop) === 'Codex,Claude Code,Antigravity' && by(blog) === 'Cursor,Grok CLI' && by(H + '/.trees/blog-2') === 'Cursor', JSON.stringify(L));
check('a copy shows the original project name and its branch', at(H + '/.trees/blog-2').name === 'blog' && at(H + '/.trees/blog-2').branch === 'try-2' && at(H + '/.trees/blog-2').copy && at(shop).branch === 'main' && at(shop).short === '~/code/candle shop');
check('folders without git come last', L.at(-1).dir === plain && !L.at(-1).git);
check('leaves out deleted, too old, the home folder, the building itself and agent settings folders', L.length === 4);
check('no conversation content reaches the page', !JSON.stringify(r).includes(SECRET));
check('other websites cannot call it', (await post('finds', {}, { origin: 'http://evil.test' })).code === 403 && (await post('peek', { dir: shop }, { origin: 'http://evil.test' })).code === 403);
check('cannot look at anything off the list or without git', (await post('peek', { dir: old })).code === 400 && (await post('peek', { dir: plain })).code === 400);

// half-finished work: changed, deleted, added, a changed picture, new files and a key
put(shop + '/a.txt', 'two\n'); fs.rmSync(shop + '/gone.txt'); put(shop + '/pic.bin', Buffer.from([9, 0, 255, 7])); put(shop + '/staged.txt', 'new\n'); put(shop + '/staged.pem', 'K'); git(shop, 'add', 'staged.txt', 'staged.pem');
put(shop + '/src/new f\u00eele.txt', 'draft'); put(shop + '/ignored', 'x'); put(shop + '/.env', 'KEY=1'); put(shop + '/.env.example', 'KEY='); fs.symlinkSync('a.txt', shop + '/link'); put(shop + '/.git/hooks/post-checkout', `#!/bin/sh\ntouch ${T}/hook\n`); fs.chmodSync(shop + '/.git/hooks/post-checkout', 0o755); git(shop, 'config', 'diff.noprefix', 'true');
const before = git(shop, 'status', '--porcelain'), idx = fs.statSync(shop + '/.git/index').mtimeMs, pk = await post('peek', { dir: shop });
check('says how many uncommitted changes will come along, not counting keys', pk.ok && pk.branch === 'main' && pk.changed === 4 && pk.fresh === 3, JSON.stringify(pk));
const m = await post('dept', { name: 'Shop', duty: 'Carry on', project: shop, bring: true }), C = W + '/d1/candle-shop', text = (f) => fs.readFileSync(C + '/' + f, 'utf8');
check('brings changed, deleted and added files, pictures and links', m.ok && m.brought === 7 && text('a.txt') === 'two\n' && !fs.existsSync(C + '/gone.txt') && fs.readFileSync(C + '/pic.bin').equals(Buffer.from([9, 0, 255, 7])) && text('staged.txt') === 'new\n' && text('src/new f\u00eele.txt') === 'draft' && text('.env.example') === 'KEY=' && fs.readlinkSync(C + '/link') === 'a.txt', JSON.stringify(m));
check('leaves key and password files behind, and says so', !fs.existsSync(C + '/.env') && !fs.existsSync(C + '/staged.pem') && !fs.existsSync(C + '/ignored') && m.skipped === 2 && m.skip.includes('.env') && m.skip.includes('staged.pem'));
check('the original is untouched and its hook did not run', fs.statSync(shop + '/.git/index').mtimeMs === idx && git(shop, 'status', '--porcelain') === before && git(shop, 'branch', '--show-current') === 'main' && !fs.existsSync(T + '/hook'));
await until('the manager knows who worked on it before', () => D('d1').up && /Codex, Claude Code, Antigravity worked on it before/.test(fs.readFileSync(W + '/d1/AGENTS.md', 'utf8')) && /uncommitted changes from that time \(files: 7\)/.test(fs.readFileSync(W + '/d1/AGENTS.md', 'utf8')));
check('an imported project names the department that has it', (await post('finds', {})).list.find((x) => x.dir === shop).used === 'Shop');
const n = await post('dept', { name: 'Blog', duty: 'Write', project: H + '/.trees/blog-2' }); check('works from another copy too, starting at its branch', n.ok && n.brought === 0 && git(W + '/d2/blog-2', 'branch', '--show-current') === 'office/d2');
check('without bringing changes, still says how many there are', (await (async () => { put(blog + '/a.txt', 'edit'); return post('dept', { name: 'three', duty: 'x', project: blog }); })()).left === 1);
check('the search result is neither broadcast nor saved', !wire.includes('/notes') && !wire.includes(SECRET) && !fs.readdirSync(T + '/data', { recursive: true }).some((f) => { const p = path.join(T, 'data', f); return fs.statSync(p).isFile() && /\/notes|private conversation/.test(fs.readFileSync(p, 'utf8')); }));
console.log('l fails', fails); srv.kill(); await wait(300); fs.rmSync(T, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
