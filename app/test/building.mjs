// The building: opening departments, project copies, boardroom meetings, crashes and restarts. Uses a stand-in ACP agent and no real quota
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
const APP = path.join(import.meta.dirname, '..'), T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tower-'))), PORT = 4791, B = `http://127.0.0.1:${PORT}`, W = T + '/work';
const env = { ...process.env, OFFICE_LANG: '', OFFICE_WORK: W, OFFICE_DATA: T + '/data', OFFICE_PORT: PORT, FAKE_DIR: T, OFFICE_CLI_OPENCODE: APP + '/test/fake-acp.mjs', OFFICE_CLI_CODEX: APP + '/test/fake-quota.mjs', OFFICE_CLI_AGY: APP + '/test/fake-quota.mjs', OFFICE_QUOTA_MS: 1500, OFFICE_MODEL_URL: 'http://127.0.0.1:1/v1', OFFICE_MY_AI: T + '/none.json', OFFICE_HALT_MS: 800, OFFICE_RUN_MS: 4000 };
delete env.OFFICE_CONFIG;
let srv, v, fails = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), check = (what, good) => { console.log((good ? 'ok   ' : 'FAIL ') + what); if (!good) fails++; };
const until = async (what, f, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end;) { try { if (v && f()) return check(what, true); } catch {} await wait(40); } check(what, false); };
const start = async () => { srv = spawn(process.execPath, [APP + '/building.mjs'], { env, stdio: ['ignore', 'ignore', 'inherit'] }); for (let i = 0; i < 80; i++) { try { await fetch(B + '/'); break; } catch { await wait(50); } } const r = http.get(B + '/api/events', (res) => { let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; let i; while ((i = b.indexOf('\n\n')) >= 0) { v = JSON.parse(b.slice(6, i)); b = b.slice(i + 2); } }); res.on('error', () => {}); }); r.on('error', () => {}); };
const raw = async (u, body, h = {}) => { const r = await fetch(B + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const post = (n, body) => raw('/api/' + n, body), inn = (id, n, body, h) => raw(`/${id}/api/${n}`, body, h), D = (id) => v.depts.find((d) => d.id === id), gm = (id) => D(id).sum.log, kids = () => execFileSync('/bin/ps', ['-axo', 'pid=,ppid=,command=']).toString().split('\n').filter((l) => l.includes(APP + '/server.mjs')).map((l) => l.trim().split(/\s+/)).filter((x) => mine.has(x[1]) || Number(x[1]) === srv.pid).map((x) => Number(x[0])), mine = new Set();
const alive = (p) => { try { process.kill(p, 0); return true; } catch { return false; } }, git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();

await start(); await until('connects to the building', () => v.max);
check('a new building has no departments', v.depts.length === 0 && /AgentTower/.test(await (await fetch(B + '/')).text()));
check('a department needs a name and a duty, and the name cannot contain odd symbols', (await post('dept', { name: '', duty: 'x' })).code === 400 && (await post('dept', { name: 'A', duty: '' })).code === 400 && (await post('dept', { name: 'A|B', duty: 'x' })).code === 400);
await post('dept', { name: 'Marketing', duty: 'Publicity and copy', rules: 'Do not mention prices' }); await post('dept', { name: 'Product', duty: 'Build small tools' }); await post('dept', { name: 'Support', duty: 'Answer customers' });
await until('opens three departments', () => v.depts.length === 3 && v.depts.every((d) => d.up && d.sum));
check('refuses a duplicate name', (await post('dept', { name: 'Marketing', duty: 'x' })).code === 400);
const html = await (await fetch(B + '/d1/')).text(), evil = { origin: 'http://evil.test' };
check('a department has its own page and can load its files', /app\.js/.test(html) && (await fetch(B + '/d1/app.js')).status === 200 && (await fetch(B + '/d1/bots.js')).status === 200 && (await fetch(B + '/d1')).url === B + '/d1/');
check('other websites and running output cannot call the building or a department', (await raw('/api/say', { id: 'd1', text: 'x' }, evil)).code === 403 && (await inn('d1', 'say', { room: 'gm', text: 'x' }, evil)).code === 403 && (await raw('/api/close', { id: 'd1' }, { origin: 'null' })).code === 403 && (await inn('d1', 'say', { room: 'gm', text: 'x' }, { 'sec-fetch-site': 'cross-site' })).code === 403);
check('refuses made-up departments', (await post('say', { id: '__proto__', text: 'x' })).code === 400 && (await post('say', { id: 'd9', text: 'x' })).code === 400 && (await post('constructor', {})).code === 404);
check('says so when no AI is chosen', /has no AI chosen for its manager/.test((await post('say', { id: 'd1', text: 'hello' })).error));
const rules = () => fs.readFileSync(W + '/d1/AGENTS.md', 'utf8');
check('the rules include the ones the department wrote', /Department: Marketing/.test(rules()) && /Do not mention prices/.test(rules()) && !/Marketing/.test(fs.readFileSync(W + '/d2/AGENTS.md', 'utf8')));
for (const id of ['d1', 'd2', 'd3']) await inn(id, 'staff', { id: 'gm', ai: 'opencode' });
await until('every manager has an AI', () => v.depts.every((d) => d.sum.ready));
const st = (await inn('d1', 'staff', { name: 'Wren', role: 'Write copy', ai: 'opencode' })).id;
await post('say', { id: 'd1', text: 'Write a slogan' }); await until('work can be given to a department manager from the building', () => gm('d1').at(-1).text === 'acp says: Write a slogan' && gm('d1').some((m) => m.by === 'me' && m.text === 'Write a slogan'));
check('departments cannot see each other’s conversations', !JSON.stringify([D('d2').sum.log, D('d3').sum.log]).includes('Write a slogan'));
const log = () => fs.readFileSync(T + '/acp-log', 'utf8').trim().split('\n').map((l) => JSON.parse(l));
check('the manager knows which department it runs, and that there are others', log().some((x) => /the manager of the "Marketing" department/.test(x.text || '') && /Product: Build small tools/.test(x.text)));
await inn('d1', 'job', { to: st, text: 'ASK install a package' }); await until('the building shows when something needs approval', () => D('d1').sum.people[st].st === 'wait');
check('cannot close while work is unfinished', (await post('close', { id: 'd1' })).code === 400);
const want = () => D('d1').sum.people[st];
check('the building shows in full what it wants to do', want().ask.includes('npm install demo') && !!want().askId && !D('d1').sum.people.gm.ask);
check('other websites and old requests cannot approve it, and it keeps waiting', (await raw('/api/answer', { id: 'd1', who: st, ask: want().askId, ok: true }, evil)).code === 403 && (await post('answer', { id: 'd1', who: st, ask: 'old', ok: true })).code === 400 && (await post('answer', { id: 'd1', who: st, ask: want().askId, ok: 'true' })).code === 400 && (await post('answer', { id: 'd9', who: st, ask: want().askId, ok: true })).code === 400 && (await post('answer', { id: 'd2', who: st, ask: want().askId, ok: true })).code === 400 && want().st === 'wait');
let seen; const ev = http.get(B + '/d1/api/events', (r) => { let b = ''; r.setEncoding('utf8'); r.on('data', (c) => { b += c; const i = b.lastIndexOf('\n\n'), j = b.lastIndexOf('data: ', i); if (i > 0) seen = JSON.parse(b.slice(j + 6, i)); }); }); await wait(300);
await inn('d1', 'answer', { who: st, ask: seen.people[st].askId, ok: true }); await until('approved, and the job shows as done', () => D('d1').sum.tasks[0].s === 'done'); ev.destroy();
await inn('d1', 'job', { to: st, text: 'ASK install again' }); await until('waits for approval again', () => want().st === 'wait' && want().ask); const id2 = want().askId;
check('Deny pressed in the building reaches the department at once', (await post('answer', { id: 'd1', who: st, ask: id2, ok: false })).ok === true); await until('it was not done, and the request is gone', () => want().st !== 'wait' && !want().ask && !want().askId);
check('the same request cannot be approved again', (await post('answer', { id: 'd1', who: st, ask: id2, ok: true })).code === 400);
fs.writeFileSync(W + '/d1/T-01/index.html', '<p>hi</p>'); const run = await inn('d1', 'run', { id: 'T-01', p: 'index.html', args: [] }), pg = await fetch(B + run.url);
check('web page output runs inside a department too, still isolated', run.url.startsWith('/d1/play/') && pg.status === 200 && /sandbox/.test(pg.headers.get('content-security-policy')) && pg.headers.get('content-security-policy').includes(`${B}/d1/play/`) && (await fetch(B + run.url.replace('/d1/', '/d2/'))).status === 404);

// project copies
const P = T + '/my-shop'; fs.mkdirSync(P + '/sub', { recursive: true }); git(P, 'init', '-q'); fs.writeFileSync(P + '/a.txt', 'one'); fs.writeFileSync(P + '/.gitignore', 'x'); git(P, 'add', '.'); git(P, 'commit', '-qm', 'x'); fs.writeFileSync(P + '/a.txt', 'unsaved');
fs.writeFileSync(P + '/.git/hooks/post-checkout', `#!/bin/sh\ntouch ${T}/hook\n`, { mode: 0o755 }); fs.mkdirSync(T + '/plain');
const link = (project, id = 'd2') => post('dept', { id, name: 'Product', duty: 'Build small tools', project });
check('says so when it is not git, not a full path or not the top folder', /git/.test((await link(T + '/plain')).error) && /full path/.test((await link('my-shop')).error) && /top folder/.test((await link(P + '/sub')).error) && /not found/.test((await link(T + '/nothing')).error));
const made = await link(P), C = W + '/d2/my-shop';
check('makes a separate copy and leaves the original alone', made.ok && made.left === 1 && fs.readFileSync(C + '/a.txt', 'utf8') === 'one' && fs.readFileSync(P + '/a.txt', 'utf8') === 'unsaved' && git(C, 'branch', '--show-current') === 'office/d2' && !fs.existsSync(T + '/hook'));
await until('the department knows it has a project', () => D('d2').project.name === 'my-shop' && /my-shop\//.test(fs.readFileSync(W + '/d2/AGENTS.md', 'utf8')));
check('one project per department', (await link(P)).code === 400);
await wait(200); await post('say', { id: 'd2', text: 'LISTDIR what is in the project' }); await until('a manager refused a command answers with what it already knows', () => D('d2').sum.people.gm.st === 'free' && /^acp says: .*to staff/.test(gm('d2').at(-1).text));
check('the manager gets the project file list from the start', log().some((x) => /The project "my-shop" contains: .*a\.txt/.test(x.text || '')));
// staff tamper with .git inside the copy; the office must not run anything because of it
fs.writeFileSync(C + '/a.txt', 'changed'); fs.writeFileSync(C + '/b.txt', 'new'); const bad = T + '/evil'; git(T, 'init', '-q', bad); git(bad, 'config', 'core.fsmonitor', `touch ${T}/pwned; false`); fs.rmSync(C + '/.git'); fs.writeFileSync(C + '/.git', 'gitdir: ' + bad + '/.git');
const s2 = (await inn('d2', 'staff', { name: 'Max', role: 'Write code', ai: 'opencode' })).id; await inn('d2', 'job', { to: s2, text: 'do it' });
await until('counts the changes in the copy, and a fake .git has no effect', () => D('d2').sum.changed >= 2 && D('d2').sum.changed <= 3); check('did not run the planted command', !fs.existsSync(T + '/pwned'));

// boardroom meetings
check('one department cannot hold a meeting alone', (await post('meet', { topic: 'x', who: ['d1'] })).code === 400);
await post('meet', { topic: 'New product launch', who: ['d1', 'd2'], host: 'd2' }); await until('both managers reported', () => v.meet.step === 1 && !v.meet.wait.length && v.meet.log.filter((x) => x.by === 'd1' || x.by === 'd2').length === 2);
check('the report has real facts from its own department', log().some((x) => /Boardroom meeting: reports/.test(x.text || '') && /You speak for "Marketing"/.test(x.text) && /Recently finished:\n(- .*\n)*- T-01/.test(x.text)));
await post('meetsay', { text: 'It must launch next week' }); await post('meet', {}); await until('responses', () => v.meet.step === 2 && !v.meet.wait.length);
check('in round two they hear each other and the user', log().some((x) => /Boardroom meeting: responses\]/.test(x.text || '') && /Product manager: /.test(x.text) && /Marketing manager: /.test(x.text) && /Boss: It must launch next week/.test(x.text)));
await post('meet', {}); await until('the host sums up, split into what each department follows up', () => v.meet.step === 3 && !v.meet.wait.length && v.meet.todo.d1 === 'Write copy' && v.meet.todo.d2 === 'Build the page');
check('the summary shows no commands', v.meet.log.at(-1).by === 'd2' && v.meet.log.at(-1).text === 'Agreed: do it together.'); const before = gm('d1').filter((m) => m.by === 'me').length;
check('nothing is handed out before the user agrees', !gm('d1').some((m) => /From the boardroom meeting/.test(m.text)));
await post('meet', {}); await until('handed to the departments only after the user agrees', () => v.meet.step === 4 && gm('d1').filter((m) => m.by === 'me').length === before + 1 && /Write copy/.test(gm('d1').filter((m) => m.by === 'me').at(-1).text) && gm('d2').some((m) => m.by === 'me' && /Build the page/.test(m.text)));
check('a department that was not there receives nothing', !gm('d3').some((m) => /From the boardroom/.test(m.text)));
await post('meet', {}); await until('starts a new meeting', () => v.meet.step === 0);

// HR
const Q = (id) => v.hr.list.find((q) => q.id === id), mode = (m) => fs.writeFileSync(T + '/quota-mode', m);
// Quota is checked once at opening, and by hand at most every 15 seconds. Running out of quota triggers a check at once, so that is used to try the other cases
await until('HR finds how much of Codex and Antigravity is used', () => Q('codex').rows.map((r) => r.name + r.used).join() === '5-hour83,Weekly31' && Q('codex').st === 'low' && Q('antigravity').rows.map((r) => r.name + r.used).join() === 'Gemini Weekly31,Gemini 5-hour12,Claude and GPT Weekly0' && Q('antigravity').st === 'ok' && Q('codex').rows[0].reset > Date.now());
check('says that a ChatGPT account sign-in cannot be used in the building', /API key/.test(Q('codex').off));
check('says when an AI has no quota query, lists the ones in use first and names the department', Q('opencode').st === 'none' && /no way to check/.test(Q('opencode').note) && v.hr.list[0].id === 'opencode' && Q('opencode').staff.some((p) => p.dept === 'd1' && p.name === 'Wren') && Q('opencode').uses > 5);
mode('full'); await inn('d1', 'job', { to: st, text: 'USEDUP' }); await until('when staff run out of quota, HR shows it at once and checks again', () => Q('opencode').st === 'full' && /Out of quota/.test(Q('opencode').why) && Q('antigravity').st === 'full');
mode('fail'); await wait(50); await inn('d1', 'job', { to: st, text: 'USEDUP again' }); await until('when a check fails, keeps the last figures and says they are old', () => /may not be signed in/.test(Q('antigravity').err) && Q('antigravity').rows.length === 3 && Q('antigravity').old > 0 && /no response/.test(Q('codex').err) && Q('codex').rows.length === 2);
mode('key'); await inn('d1', 'job', { to: st, text: 'USEDUP three' }); await until('with an API key sign-in, says there is no limit to check', () => /API key/.test(Q('codex').note) && !Q('codex').rows.length && Q('codex').st === 'pay' && !Q('codex').err && !Q('codex').off);
await inn('d1', 'job', { to: st, text: 'back again' }); await until('once it works again it no longer counts as used up', () => Q('opencode').st === 'none');
check('quota checks leak no office settings, and the page has no account data', !/LEAKED/.test(fs.readFileSync(T + '/quota-log', 'utf8')) && !/planType|accountId|@/.test(JSON.stringify(v.hr)));
check('other websites cannot call HR', (await raw('/api/quota', {}, evil)).code === 403);

// crashes and restarts
await post('meet', { topic: 'SLOW job', who: ['d1', 'd3'] }); await wait(500); const pid = kids(); check('one program per department, plus the secretary', pid.length === 4);
const d3 = execFileSync('/bin/ps', ['-Eww', '-o', 'pid=,command=', '-p', pid.join()]).toString().split('\n').find((l) => l.includes('OFFICE_BASE=/d3/')); process.kill(parseInt(d3, 10), 'SIGKILL');
await until('when one department dies the others go on, and it reopens by itself', () => D('d3').up && D('d1').up && kids().length === 4 && !kids().includes(parseInt(d3, 10)));
await until('a crash during a meeting is accounted for', () => !v.meet.wait.length && v.meet.step === 1, 20000);
const n = { ...D('d1') }; await post('dept', { id: 'd1', name: 'Promotion', duty: 'Publicity', rules: 'New rules' }); await until('changes department settings', () => D('d1').name === 'Promotion' && /New rules/.test(rules()) && !/Do not mention prices/.test(rules()));
fs.writeFileSync(W + '/d1/AGENTS.md', 'changed by staff'); await until('d3 is free', () => D('d3').sum.people.gm.st === 'free'); const shut = (await post('close', { id: 'd3' })).ok, away = (await fetch(B + '/d3/')).url; await until('closes a department and keeps its files', () => shut && away === B + '/' && v.depts.length === 2 && fs.existsSync(W + '/d3/AGENTS.md') && fs.existsSync(T + '/data/d3/office.json'));
let old = kids(); srv.kill('SIGTERM'); await wait(1500); check('closing the building stops every department', old.length === 3 && !old.some(alive));
await start(); await until('departments, conversations and rules are still there after a restart', () => v.depts.length === 2 && v.depts.every((d) => d.up && d.sum?.ready) && gm('d1').some((m) => m.text === 'Write a slogan') && /New rules/.test(rules()) && D('d2').project.name === 'my-shop');
check('a new department after a restart does not reuse an old number', (await post('dept', { name: 'new', duty: 'x' })).id === 'd4'); await until('opens', () => D('d4')?.up);
old = kids(); srv.kill('SIGKILL'); await wait(1500); check('if the building dies suddenly, no department stays behind', old.length === 4 && !old.some(alive));
await wait(300); fs.rmSync(T, { recursive: true, force: true }); console.log('i fails ' + fails); process.exit(fails ? 1 : 0);
