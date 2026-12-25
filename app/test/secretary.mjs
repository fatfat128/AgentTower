// The secretary, minutes, follow-ups and languages. Uses a stand-in ACP agent and no real quota
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
const APP = path.join(import.meta.dirname, '..'), T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sec-'))), PORT = 4785, B = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, OFFICE_LANG: '', OFFICE_WORK: T + '/work', OFFICE_DATA: T + '/data', OFFICE_PORT: PORT, FAKE_DIR: T, OFFICE_CLI_OPENCODE: APP + '/test/fake-acp.mjs', OFFICE_CLI_CODEX: APP + '/test/fake-quota.mjs', OFFICE_CLI_AGY: APP + '/test/fake-quota.mjs', OFFICE_MODEL_URL: 'http://127.0.0.1:1/v1', OFFICE_MY_AI: T + '/x.json' };
delete env.OFFICE_CONFIG;
let srv, v, fails = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), check = (what, good) => { console.log((good ? 'ok   ' : 'FAIL ') + what); if (!good) fails++; return good; };
const until = async (what, f, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end;) { try { if (v && f()) return check(what, true); } catch {} await wait(40); } return check(what, false); };
const start = async () => { v = null; srv = spawn(process.execPath, [APP + '/building.mjs'], { env, stdio: ['ignore', 'ignore', 'inherit'] }); for (let i = 0; i < 80; i++) { try { await fetch(B + '/'); break; } catch { await wait(50); } } const r = http.get(B + '/api/events', (res) => { let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; let i; while ((i = b.indexOf('\n\n')) >= 0) { v = JSON.parse(b.slice(6, i)); b = b.slice(i + 2); } }); res.on('error', () => {}); }); r.on('error', () => {}); };
const raw = async (u, body, h = {}) => { const r = await fetch(B + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const post = (n, body = {}) => raw('/api/' + n, body), inn = (id, n, body) => raw(`/${id}/api/${n}`, body), get = async (q) => (await fetch(B + '/api/minutes?' + q)).json(), D = (id) => v.depts.find((d) => d.id === id);
const seen = () => fs.readFileSync(T + '/acp-log', 'utf8').trim().split('\n').map((l) => JSON.parse(l).text || ''), live = (ref) => v.live.find((x) => x.ref === ref), said = (re) => v.sec.log.some((m) => re.test(m.text)), mins = () => v.minutes.filter((m) => !m.dept);

await start(); await until('the secretary opens, with no AI chosen', () => v.sec.up && !v.sec.ready && v.depts.length === 0);
check('does not pretend to have a secretary before an AI is chosen', /No AI chosen for the secretary/.test((await post('sec', { text: 'hello' })).error));
for (const [name, duty] of [['Marketing', 'Publicity'], ['Product', 'Build small tools'], ['Support', 'Answer customers']]) await post('dept', { name, duty });
check('a department cannot pose as the secretary', /is reserved for the building/.test((await post('dept', { name: 'Secretary', duty: 'x' })).error));
await until('departments open', () => v.depts.length === 3 && v.depts.every((d) => d.up && d.sum));
for (const id of ['d1', 'd2', 'd3']) await inn(id, 'staff', { id: 'gm', ai: 'opencode' });
const st = (await inn('d1', 'staff', { name: 'Wren', role: 'Write copy', ai: 'opencode' })).id, st2 = (await inn('d1', 'staff', { name: 'Pia', role: 'Make pictures', ai: 'opencode' })).id;
await until('all three managers have an AI', () => v.depts.every((d) => d.sum.ready));

// there are minutes even without a secretary
await post('meet', { topic: 'No secretary meeting', who: ['d1', 'd2'], host: 'd2' }); await until('reports done', () => v.meet.step === 1 && !v.meet.wait.length);
check('minutes exist while the meeting is still on', mins()[0].id === 'M-01' && mins()[0].state === 'open'); await post('meetsay', { text: 'Hurry up' }); await post('meet'); await until('responses done', () => v.meet.step === 2 && !v.meet.wait.length); await post('meet');
await until('without a secretary a department manager sums up', () => v.meet.step === 3 && !v.meet.wait.length && v.meet.log.at(-1).by === 'd2'); await post('adjourn'); await until('can end the meeting without agreeing', () => v.meet.step === 0);
let r = await get('id=M-01'); check('an ended meeting still has every word, who was there and the summary, and nothing was handed out', r.state === 'closed' && r.end >= r.at && r.sum === 'Agreed: do it together.' && r.who.map((x) => x.name).join() === 'Marketing,Product' && r.log.some((x) => x.by === 'me' && x.name === 'Boss' && x.text === 'Hurry up') && r.log.filter((x) => x.by === 'd1').length === 2 && !r.follow.length && !Object.keys(v.live).length);

// the secretary drafts first, and the meeting starts only after the user presses
await post('secai', { ai: 'opencode' }); await until('chooses the AI for the secretary', () => v.sec.ready && v.sec.ai === 'opencode');
check('the secretary cannot be opened from the web page', (await fetch(B + '/sec/')).status === 404 && (await raw('/sec/api/say', { room: 'gm', text: 'x' })).code === 404);
await post('sec', { text: 'PLAN launch the new product' }); await until('the secretary drafts a meeting with only the departments that exist', () => v.sec.plan?.items.map((x) => x.id).join() === 'd1,d2' && v.sec.plan.title === 'New product launch');
check('each question goes to the right department, and no command shows', v.sec.plan.items[0].text === 'Prepare copy\nkeep it short' && v.sec.plan.lost.join() === 'Missing department' && !/<</.test(v.sec.log.at(-1).text) && v.sec.log.at(-1).by === 'gm');
check('it gets the building status, without department conversations', seen().some((x) => /\[Building status\]/.test(x) && /Marketing: Publicity.*Wren, Write copy/.test(x) && /M-01 "No secretary meeting"/.test(x)) && seen().some((x) => /You are the secretary/.test(x)));
await wait(300); check('no meeting before the user presses', v.meet.step === 0 && mins().length === 1); const n = v.sec.plan.n;
check('old proposals and other websites cannot start it', (await post('go', { n: n - 1 })).code === 400 && (await raw('/api/go', { n }, { origin: 'http://evil.test' })).code === 403);
await post('go', { n }); await until('one press runs reports, responses and summary', () => v.meet.step === 3 && !v.meet.wait.length); check('the secretary wrote the summary, and the proposal is gone', v.meet.log.at(-1).by === 'sec' && !v.sec.plan && seen().some((x) => /Boardroom meeting: summary\]/.test(x) && /belong to no department/.test(x)));
check('what the secretary wants them to prepare is passed on', seen().some((x) => /reports\]/.test(x) && /You speak for "Marketing"/.test(x) && /especially wants to hear: Prepare copy/.test(x)));
await wait(300); check('nothing is handed out before the user agrees', v.meet.step === 3 && mins()[0].state === 'open' && mins()[0].sum === true && !live('M-02') && !D('d1').sum.log.some((m) => /From the boardroom meeting/.test(m.text)));
await post('meet'); await until('handed out after the user agrees, and follow-up begins', () => v.meet.step === 4 && live('M-02')); await until('the department sees the short version, not the instructions meant for the AI', () => D('d1').sum.log.some((m) => m.by === 'me' && /^From the boardroom meeting “.+”:\n./.test(m.text)) && !D('d1').sum.log.some((m) => /Please arrange it with your staff/.test(m.text)));
await until('tracks the work until staff finish, from the job status itself', () => live('M-02').items[0].st === 'done' && live('M-02').items[0].tasks.length === 1 && live('M-02').items[1].st === 'said');
await until('when everything is settled the secretary reports once', () => said(/^Report: .*Marketing \(done\).*Product \(the manager answered without assigning work\)/)); await wait(400); check('reports only once', v.sec.log.filter((m) => /^Report: /.test(m.text)).length === 1);
r = await get('id=M-02'); check('the minutes include how the follow-ups went', r.state === 'agreed' && r.by === 'sec' && r.follow[0].name === 'Marketing' && r.follow[0].text === 'Write copy' && r.follow[0].tasks[0].s === 'done' && r.log.some((x) => x.name === 'Secretary' && /Agreed/.test(x.text)));
const txt = await fetch(B + '/api/minutes?id=M-02&as=text'), body = await txt.text(); check('can be downloaded as a text file', /attachment; filename="M-02.md"/.test(txt.headers.get('content-disposition')) && /# New product launch/.test(body) && /Write copy/.test(body) && /What was said/.test(body));
check('cannot read minutes with made-up names', (await fetch(B + '/api/minutes?id=../building')).status === 404 && (await fetch(B + '/api/minutes?id=M-01&dept=../d1')).status === 404 && (await fetch(B + '/api/minutes?id=M-01', { headers: { 'sec-fetch-site': 'cross-site' } })).status === 403);

// one department only: handed over directly
await post('sec', { text: 'PLAN1 write a piece' }); await until('a proposal for one department', () => v.sec.plan?.items.length === 1); await post('go', { n: v.sec.plan.n }); await until('no meeting needed: handed over directly and followed up', () => live('H-01')?.items[0].st === 'done' && v.meet.step === 4);
await until('reports when it is done', () => v.sec.log.filter((m) => /^Report: /.test(m.text)).length === 2);
await post('sec', { text: 'PLANX go to Mars' }); await until('no button when the department does not exist', () => v.sec.log.at(-1).by === 'gm' && /I think/.test(v.sec.log.at(-1).text)); check('does not guess a department', !v.sec.plan?.items.length && (await post('go', { n: v.sec.plan?.n || 9 })).code === 400);

// a failed summary stops and works when pressed again; the next meeting accounts for the last one first
await post('meet'); await post('sec', { text: 'PLAN BADSUM' }); await until('drafts another', () => v.sec.plan?.items.length === 2); await post('sec', { text: 'Are you free' }); await until('a new topic withdraws the old proposal', () => !v.sec.plan && /Are you free/.test(v.sec.log.at(-1).text));
await post('meet', { topic: 'BADSUM again', who: ['d1', 'd2'], auto: true }); await until('a failed summary stops instead of pushing on', () => v.meet.step === 2 && !v.meet.auto && !v.meet.wait.length && /could not answer/.test(v.meet.log.at(-1).text));
check('what was handed out last time is accounted for first', seen().some((x) => /reports\] Topic: BADSUM/.test(x) && /You speak for "Marketing"/.test(x) && /at the last meeting, "New product launch": Write copy \(the building's record: done\)/.test(x)));
await post('meet'); await until('the summary works when pressed again', () => v.meet.step === 3 && !v.meet.wait.length);

// department meetings
await inn('d1', 'say', { room: 'gm', text: 'STAFFMEET talk about how to do it' });
await until('the manager calls a staff meeting and assigns work afterwards', () => D('d1').sum.minutes[0]?.state === 'done' && D('d1').sum.tasks.some((x) => /HANDOUT after/.test(x.t)));
await until('the building shows the department minutes', () => v.minutes.some((m) => m.dept === 'd1' && /STAFFMEET/.test(m.title))); r = await get('id=M-01&dept=d1');
check('department minutes have both rounds and the summary', r.log.filter((x) => x.by === st).length === 2 && r.log.filter((x) => x.by === st2).length === 2 && /All agreed/.test(r.sum) && r.by === 'gm' && r.who.length === 3);
await inn('d1', 'meet', {}); await inn('d1', 'meet', { topic: 'Opened by hand', guests: { [st]: true, [st2]: true } }); await until('a meeting opened inside the department is recorded too, and the old minutes stay', () => D('d1').sum.minutes.length === 2 && D('d1').sum.minutes[1].id === 'M-01');

// languages
check('refuses an unknown language', (await post('lang', { lang: 'xx' })).code === 400); const old = v.sec.log.length;
await post('lang', { lang: 'en' }); await until('switches to English', () => v.lang === 'en'); await post('say', { id: 'd3', text: 'hello' }); await until('the AI is told to answer in English', () => seen().some((x) => /hello/.test(x) && /Always use English/.test(x)));
check('error messages follow the language', !/[\u4e00-\u9fff]/.test((await post('go', { n: 99 })).error) && !/[\u4e00-\u9fff]/.test((await post('say', { id: 'd1', text: '' })).error)); check('old conversations stay as they were', v.sec.log.length >= old && v.sec.log.some((m) => m.text === 'write a piece' || /PLAN1 write a piece/.test(m.text)));
await post('lang', { lang: 'zh-Hans' }); await until('switches to Simplified Chinese', () => v.lang === 'zh-Hans'); check('messages in Simplified Chinese', /\u4f1a\u8bae|\u79d8\u4e66/.test((await post('go', { n: 99 })).error));

// restart
await wait(300); srv.kill('SIGTERM'); await wait(1200); await start(); await until('meeting, minutes, follow-ups and language are still there after a restart', () => v.lang === 'zh-Hans' && v.meet.step === 3 && mins().length === 3 && live('M-02')?.items[0].st === 'done' && v.sec.ready && v.minutes.filter((m) => m.dept === 'd1').length === 2);
await wait(500); check('does not report again after a restart', v.sec.log.filter((m) => /^Report: /.test(m.text)).length === 2);
srv.kill('SIGTERM'); await wait(1000); fs.rmSync(T, { recursive: true, force: true }); console.log('j fails ' + fails); process.exit(fails ? 1 : 0);
