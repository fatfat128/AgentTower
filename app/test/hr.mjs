// Managing AI in HR: on and off, what can be added, and searching again after installing. Uses stand-in agents and its own PATH, whatever this computer really has
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
const APP = path.join(import.meta.dirname, '..'), T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hr-'))), PORT = 4783, B = `http://127.0.0.1:${PORT}`, BIN = T + '/bin';
let fails = 0, v, srv; const check = (what, good, more = '') => { console.log((good ? 'ok   ' : 'FAIL ') + what + (good ? '' : ' ' + more)); if (!good) fails++; }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end;) { try { if (f()) return check(what, true); } catch {} await wait(40); } check(what, false); };
fs.mkdirSync(BIN); fs.symlinkSync(process.execPath, BIN + '/node'); const put = (cmd, from) => fs.symlinkSync(APP + '/test/' + from, BIN + '/' + cmd);
put('opencode', 'fake-acp.mjs'); put('codex', 'fake-quota.mjs'); put('agy', 'fake-quota.mjs');
const env = { PATH: BIN + ':/usr/bin:/bin', HOME: T, OFFICE_LANG: '', OFFICE_WORK: T + '/work', OFFICE_DATA: T + '/data', OFFICE_PORT: PORT, FAKE_DIR: T, OFFICE_MODEL_URL: 'http://127.0.0.1:9/v1', OFFICE_MY_AI: T + '/my-ai.json' };
process.on('exit', () => srv?.kill());
const start = async () => {
  v = null; srv = spawn(process.execPath, [APP + '/building.mjs'], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 100; i++) { try { await fetch(B + '/'); break; } catch { await wait(50); } }
  http.get(B + '/api/events', (r) => { let b = ''; r.setEncoding('utf8'); r.on('data', (c) => { b += c; const i = b.lastIndexOf('\n\n'), j = b.lastIndexOf('data: ', i); if (i > 0 && j >= 0) { v = JSON.parse(b.slice(j + 6, i)); b = b.slice(i + 2); } }); r.on('error', () => {}); }).on('error', () => {});
};
const stop = () => new Promise((r) => { srv.on('close', r); srv.kill(); });
const raw = async (u, body, h = {}) => { const r = await fetch(B + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; }, post = (n, b, h) => raw('/api/' + n, b, h);
const Q = (id) => v.hr.list.find((q) => q.id === id), more = (id) => v.hr.more.find((m) => m.id === id), log = () => fs.readFileSync(T + '/quota-log', 'utf8').split('\n').filter((x) => /app-server/.test(x)).length;
const ais = async (d) => { const c = new AbortController(), r = await fetch(`${B}/${d}/api/events`, { signal: c.signal }), rd = r.body.getReader(); let b = ''; while (!b.includes('\n\n')) b += Buffer.from((await rd.read()).value).toString('utf8'); c.abort(); return JSON.parse(b.slice(6, b.indexOf('\n\n'))).ais; }, offIn = async (d, id) => (await ais(d)).find((a) => a.id === id)?.off;

await start(); await until('HR finds the ones on this computer', () => v.hr.at && !v.hr.busy && Q('opencode') && Q('codex') && Q('antigravity'));
check('everything starts turned on', v.hr.list.every((q) => q.on && q.here));
check('can be added: only what is not installed, with no repeats', more('goose') && more('claude') && more('model:Ollama') === undefined && !more('opencode') && !more('codex') && !more('antigravity'));
check('can be added: does not suggest Cursor, whose makers renamed it', !more('cursor-cli'));
check('each has an official install page, all https', v.hr.more.length > 8 && v.hr.more.every((m) => /^https:\/\/[\w.-]+\//.test(m.url)) && v.hr.more.every((m) => m.login || m.tip));
await post('dept', { name: 'Marketing', duty: 'Publicity' }); await post('dept', { name: 'Product', duty: 'Small tools' }); await until('departments open', () => v.depts.length === 2 && v.depts.every((d) => d.up && d.sum) && v.sec.up);
await raw('/d1/api/staff', { id: 'gm', ai: 'opencode' }); await until('the marketing manager uses OpenCode', () => Q('opencode').staff.length === 1);
const no = await post('ai', { id: 'opencode', on: false }); check('cannot turn off an AI in use, and says how many use it', no.code === 400 && /1 person is still using OpenCode/.test(no.error) && Q('opencode').on);
check('refuses nonsense', (await post('ai', { id: '__proto__', on: false })).code === 400 && (await post('ai', { id: 'codex', on: 'false' })).code === 400 && (await post('ai', { id: 'nothing', on: true })).code === 400);
check('other websites cannot call it', (await post('ai', { id: 'codex', on: false }, { origin: 'http://evil.test' })).code === 403 && (await post('rescan', {}, { origin: 'http://evil.test' })).code === 403);
check('can turn off an AI nobody uses', (await post('ai', { id: 'codex', on: false })).ok); await until('HR shows it as off at once', () => Q('codex').st === 'off' && !Q('codex').on);
await wait(200); check('no department can choose it, nor can the secretary', /turned off/.test(await offIn('d1', 'codex')) && /turned off/.test(await offIn('d2', 'codex')) && /turned off/.test(v.sec.ais.find((a) => a.id === 'codex').off) && !/turned off/.test((await offIn('d1', 'antigravity')) || ''));
const hire = await raw('/d2/api/staff', { name: 'Wren', role: 'Write copy', ai: 'codex' }); check('hiring through the department directly is refused too', hire.code === 400 && /turned off/.test(hire.error));
const n = log(); put('goose', 'fake-acp.mjs'); const got = await post('rescan', {});
check('finds a newly installed agent without a restart', got.ok && got.fresh.join() === 'Goose' && Q('goose')?.on !== false); await until('it moves from can be added to connected', () => Q('goose') && !more('goose'));
await wait(200); check('departments can choose the new agent at once', (await offIn('d1', 'goose')) === ''); check('searching again reports nothing new', (await post('rescan', {})).fresh.length === 0);
check('does not query the quota of an AI that is off', log() === n);
await stop(); await start(); await until('still off after a restart', () => v.hr.at && Q('codex')?.on === false && v.depts.every((d) => d.up && d.sum)); check('departments still cannot choose it after a restart', /turned off/.test(await offIn('d1', 'codex')) && log() === n);
check('turns on again', (await post('ai', { id: 'codex', on: true })).ok); await until('its quota comes back', () => Q('codex').on && Q('codex').rows.length > 0 && log() > n); await wait(200); check('departments can choose it again', !/turned off/.test((await offIn('d1', 'codex')) || ''));
// if someone still has an AI that is off (say the department was not open yet), giving them work explains it instead of using it quietly
await stop(); const f = T + '/data/building.json', j = JSON.parse(fs.readFileSync(f, 'utf8')); j.off = { opencode: 1 }; fs.writeFileSync(f, JSON.stringify(j)); await start(); await until('opens again', () => v.depts.every((d) => d.up && d.sum) && v.hr.at);
await post('say', { id: 'd1', text: 'hello' }); await until('explains why someone whose AI is off cannot work', () => v.depts[0].sum.log.some((m) => /OpenCode is turned off in HR/.test(m.text)));
check('those people still show in HR, so the user can find who to switch', Q('opencode').staff.length === 1 && Q('opencode').st === 'off');
console.log('m fails', fails); await stop(); fs.rmSync(T, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
