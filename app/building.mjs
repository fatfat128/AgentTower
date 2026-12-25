// AgentTower: every department is a separate office (server.mjs), opened, closed and routed from here.
// Work goes to a department's manager. Boardroom meetings bring the managers together; the secretary drafts meetings, writes summaries and tracks follow-ups.
// Holding a meeting, handing out work and approvals always need the user to press. Minutes are saved here directly, not by an AI. Listens on 127.0.0.1 only.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyProject, peekProject } from './project.mjs';
import { findProjects } from './find.mjs';
import { scan, installed, desk, guide } from './agents.mjs';
import { quota } from './quota.mjs';
import { book, readOne, asText } from './minutes.mjs';
import { t as T, tn, list, setLang, langNow, guess } from './public/lang.js';

const APP = path.dirname(fileURLToPath(import.meta.url));
const WORK = process.env.OFFICE_WORK || path.join(APP, '..', 'work');
const DATA = process.env.OFFICE_DATA || path.join(APP, '..', 'data');
const PORT = Number(process.env.OFFICE_PORT || 4786);
const CONFIG = process.env.OFFICE_CONFIG || path.join(APP, 'config.json');
const FILE = path.join(DATA, 'building.json');
const COLORS = ['gold', 'teal', 'pink', 'orange', 'lilac', 'lime', 'grey'], MAX = 10;
const NO_MEET = () => ({ n: 0, step: 0, topic: '', who: [], host: '', wait: {}, log: [], todo: {}, asks: {}, auto: false, rec: '' });
const SEC = 'sec'; // the secretary is a server.mjs too, but has no staff, assigns no work and has no page of its own

fs.mkdirSync(DATA, { recursive: true }); fs.mkdirSync(WORK, { recursive: true });
let B = { n: 1, h: 1, order: [], depts: {}, meet: NO_MEET(), live: {}, off: {} }; // off: AIs turned off in HR
if (fs.existsSync(FILE)) B = { ...B, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
B.meet = { ...NO_MEET(), ...B.meet };
B.lang ??= process.env.OFFICE_LANG ?? guess(Intl.DateTimeFormat().resolvedOptions().locale); setLang(B.lang);
const records = book(path.join(DATA, 'minutes'));
const kids = new Map(), clients = new Set();
let saveTimer, pushTimer, leaving = false;
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(B, null, 1)); fs.renameSync(FILE + '.tmp', FILE); };
function changed() {
  saveTimer ||= setTimeout(() => { saveTimer = null; save(); }, 150);
  pushTimer ||= setTimeout(() => { pushTimer = null; const d = 'data: ' + JSON.stringify(view()) + '\n\n'; for (const c of clients) c.write(d); }, 80);
}
const bad = (m) => { throw Object.assign(new Error(T(m)), { user: true }); };
const need = (v, max, m) => { v = typeof v === 'string' ? v.trim() : ''; if (!v) bad(m); return v.slice(0, max); };
const D = (id) => (typeof id === 'string' && B.order.includes(id) ? B.depts[id] : bad(T`Department not found`));
const nameOf = (id) => (id === SEC ? 'Secretary' : B.depts[id]?.name || 'Department');
const up = (id) => { const k = kids.get(id); return !!k?.up; };
const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);

// ---------- opening and closing departments ----------
const tell = (id) => { const { name, duty, rules, project, color } = id === SEC ? { name: 'Secretary', duty: 'Drafts meetings, writes summaries and tracks follow-ups for the boss. Makes no decisions and never approves anything for the boss.', rules: '', project: null } : B.depts[id]; return { id, name, duty, rules, project, color, sec: id === SEC, lang: B.lang, off: Object.keys(B.off), others: B.order.filter((x) => x !== id).map((x) => ({ name: B.depts[x].name, duty: B.depts[x].duty })) }; };
const tellAll = () => { for (const id of [SEC, ...B.order]) if (up(id)) kids.get(id).proc.send({ type: 'dept', dept: tell(id) }, () => {}); };
function open(id) {
  const old = kids.get(id), k = { up: false, sum: old?.sum || null, err: '', falls: (old?.falls || []).filter((t) => Date.now() - t < 60000), sock: path.join(os.tmpdir(), `office-${process.pid}-${id}.sock`) };
  kids.set(id, k);
  const env = { ...process.env, OFFICE_DEPT: JSON.stringify(tell(id)), OFFICE_SOCKET: k.sock, OFFICE_DOOR: String(PORT), OFFICE_BASE: `/${id}/`, OFFICE_DATA: path.join(DATA, id), OFFICE_WORK: path.join(WORK, id), OFFICE_CONFIG: CONFIG };
  k.proc = fork(path.join(APP, 'server.mjs'), [], { env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  k.proc.on('error', (e) => { k.err = e.message; changed(); });
  k.proc.on('message', (m) => {
    if (m.type === 'ready') { k.up = true; k.fresh = true; k.proc.send({ type: 'dept', dept: tell(id) }, () => {}); changed(); }
    if (m.type === 'sum') { const hit = (s) => Math.max(0, ...Object.values(s?.use || {}).map((u) => u.full)); if (hit(m.sum) > Math.max(hit(k.sum), HR.at)) setTimeout(check, 1000); k.sum = m.sum; if (k.fresh) { k.fresh = false; missed(id); } track(id); changed(); }
    if (m.type === 'board') heard(id, m);
    if (m.type === 'told') told(m);
  });
  k.gone = new Promise((ok) => k.proc.on('exit', (code) => {
    k.up = false; fs.rmSync(k.sock, { force: true }); ok();
    if (leaving || k.closing || kids.get(id) !== k) return;
    // reopen an office that died by itself; after three times in a minute, stop and wait for the user
    k.falls.push(Date.now()); k.err = T`The department stopped (${code ?? T`was stopped`})`; changed();
    if (k.falls.length < 3) setTimeout(() => { if (!leaving && kids.get(id) === k) open(id); }, 500 * k.falls.length); else { k.err += T`. Several restarts failed.`; missed(id, true); changed(); }
  }));
  changed();
}
async function shut(id) { const k = kids.get(id); if (!k) return; k.closing = true; k.proc.kill('SIGTERM'); const t = setTimeout(() => k.proc.kill('SIGKILL'), 5000); await k.gone; clearTimeout(t); kids.delete(id); }
// press something inside a department on the user's behalf
const ask = (id, name, body) => new Promise((ok, no) => {
  const raw = Buffer.from(JSON.stringify(body)), r = http.request({ socketPath: kids.get(id).sock, method: 'POST', path: '/api/' + name, headers: { host: `127.0.0.1:${PORT}`, 'content-type': 'application/json', 'content-length': raw.length } }, async (res) => {
    let t = ''; res.setEncoding('utf8'); for await (const c of res) t += c;
    let d = {}; try { d = JSON.parse(t); } catch {}
    if (res.statusCode === 200) ok(d); else no(Object.assign(new Error(d.error || T`The department did not respond`), { user: true }));
  });
  r.on('error', () => no(Object.assign(new Error(T`The department did not respond. Try again in a few seconds.`), { user: true }))); r.end(raw);
});
const ready = (id) => { const d = D(id); if (!up(id)) bad(T`“${d.name}” is not open yet. Try again in a few seconds.`); if (!kids.get(id).sum?.ready) bad(T`“${d.name}” has no AI chosen for its manager. Open the department and set it first.`); return d; };

// ---------- boardroom meetings ----------
const log = (by, text, more) => { B.meet.log.push({ by, text, at: Date.now(), ...more }); minute((r) => r.log.push({ by, name: by === 'me' ? 'Boss' : by === 'note' ? '' : by === SEC ? 'Secretary' : nameOf(by), text, at: Date.now() })); changed(); };
// minutes are saved as the meeting goes, and a new meeting never overwrites an old one
function minute(fn, id = B.meet.rec) { const r = id && records.get(id); if (r) { fn(r); records.save(r); } }
const adjourn = (state) => minute((r) => { if (!r.end) Object.assign(r, { end: Date.now(), state }); });
const waiting = () => Object.keys(B.meet.wait).length;
const words = () => B.meet.log.filter((x) => x.by !== 'note').map((x) => `${x.by === 'me' ? 'Boss' : nameOf(x.by) + ' manager'}: ${x.text}`).join('\n\n');
function call(ids, text) {
  const m = B.meet; m.wait = {}; m.got = 0;
  for (const id of ids) { const key = `${m.n}-${m.step}-${id}`; m.wait[id] = key; if (up(id)) kids.get(id).proc.send({ type: 'board', key, text: text(id) }, () => {}); }
  for (const id of ids) if (!up(id)) heard(id, { key: m.wait[id], err: T`the department is not open` });
  save(); changed();
}
function heard(id, r) {
  const m = B.meet; if (m.wait[id] !== r.key) return; // ignore late answers from an earlier meeting
  delete m.wait[id];
  if (r.err) { log('note', T`${tn(nameOf(id))} could not answer: ${clip(r.err, 160)}`); if (m.step === 3) { m.step = 2; m.auto = false; } return on(); } // a failed summary can be asked for again
  const { rest, todo } = follow(r.text);
  m.got++;
  if (m.step === 3) { m.todo = todo; minute((x) => { x.sum = rest || r.text; }); }
  log(id, rest || r.text); on();
}
// a meeting opened through the secretary moves on by itself, then stops at the summary for the user's OK
function on() {
  const m = B.meet; if (!m.auto || waiting() || m.step > 2) return;
  if (!m.got) { m.auto = false; log('note', T`Nobody answered this round. Paused for you to decide.`); return; }
  api.meet({}).catch((e) => { m.auto = false; log('note', T`The meeting stopped: ${e.message}`); });
}
// a department restarted: account for the answers that were lost, so nobody waits forever
function missed(id, dead) { const key = B.meet.wait[id]; if (key && (dead || !(kids.get(id).sum?.board || []).includes(key))) heard(id, { key, err: T`the department stopped partway` }); }
// split "<<follow-up Department>>…<<end>>" in the summary into one part per department
function follow(text) {
  const todo = {};
  const rest = text.replace(/<<\s*follow-up\s+([^<>\n]*?)\s*>>([\s\S]*?)(?:<<\s*end\s*>>|(?=<<\s*follow-up\s)|$)/gi, (_, who, body) => { const id = B.meet.who.find((x) => nameOf(x) === who) || B.meet.who.find((x) => who.includes(nameOf(x))); if (id && body.trim()) todo[id] = (todo[id] ? todo[id] + '\n' : '') + body.trim(); return ''; })
    .replace(/<<[^<>\n]*>>/g, '').replace(/\n{3,}/g, '\n\n').trim();
  return { rest, todo };
}
// ---------- follow-ups: what became of the work handed out ----------
// B.live: { 'M-03' (a meeting) or 'H-01' (handed over directly): { title, at, items: [{ id, name, text, st, said, tasks }], told } }
const REST = ['done', 'said', 'fail', 'stuck', 'gone'];
function track(id) {
  const sum = kids.get(id)?.sum; if (!sum || id === SEC) return told();
  for (const [ref, x] of Object.entries(B.live)) {
    const f = x.items.find((i) => i.id === id), was = f && JSON.stringify(f), tr = sum.trace?.[ref]; if (!f || !tr) continue;
    const now = sum.tasks.filter((j) => j.from === ref).map((j) => ({ id: j.id, t: j.t, s: j.s, by: sum.people[j.by]?.name || '' }));
    f.tasks = [...f.tasks.filter((o) => !now.some((n) => n.id === o.id)).map((o) => ({ ...o, s: 'done' })), ...now].sort((a, b) => a.id.localeCompare(b.id)); // finished jobs drop off the list only when it grows too long
    f.said = tr.said; f.st = tr.st === 'new' ? 'doing' : f.tasks.some((j) => !['done', 'stuck'].includes(j.s)) ? 'doing' : f.tasks.some((j) => j.s === 'stuck') ? 'stuck' : tr.st === 'fail' ? 'fail' : f.tasks.length ? 'done' : 'said';
    if (JSON.stringify(f) !== was) keep(ref);
  }
  told();
}
function keep(ref) { minute((r) => { r.follow = B.live[ref].items; }, ref); changed(); }
function hand(ref, title, items) {
  B.live[ref] = { title, at: Date.now(), told: '', items: items.map(([id, text]) => ({ id, name: nameOf(id), text, st: 'sent', said: '', tasks: [] })) };
  const old = Object.keys(B.live).filter((k) => settled(B.live[k])); for (const k of old.slice(0, Math.max(0, Object.keys(B.live).length - 30))) delete B.live[k];
  keep(ref);
}
const settled = (x) => x.items.every((i) => REST.includes(i.st)), sign = (x) => x.items.map((i) => i.id + i.st + i.tasks.length).join();
const FOLLOW = { sent: 'just handed out', doing: 'in progress', done: 'done', said: 'the manager answered without assigning work', stuck: 'stuck', fail: 'the manager could not answer', gone: 'department closed' };
const lines = (items) => items.map((i) => `- ${i.name} (${FOLLOW[i.st]}): ${clip(i.text.replace(/\s+/g, ' '), 160)}${i.tasks.length ? `\n  Jobs: ${i.tasks.map((j) => `${j.id} "${j.t}" ${j.s === 'done' ? 'done' : j.s === 'stuck' ? 'stuck' : 'not finished'}`).join(', ')}` : ''}${i.said ? `\n  The manager said: ${clip(i.said.replace(/\s+/g, ' '), 400)}` : ''}`).join('\n');
// the secretary reports once every department is settled, and never reports the same result twice
let telling = '';
function told(m) {
  if (m) { const [ref, sig] = m.key.split('|'), x = B.live[ref]; telling = ''; if (x) x.told = sig; changed(); }
  const k = kids.get(SEC); if (telling || !k?.up || !k.sum) return;
  const hit = Object.entries(B.live).find(([, x]) => settled(x) && x.told !== sign(x)); if (!hit) return;
  const [ref, x] = hit, key = ref + '|' + sign(x);
  if (!k.sum.ready) { x.told = sign(x); k.proc.send({ type: 'note', text: T`Follow-ups for “${clip(x.title, 60)}” are in. See Follow-ups below.` }, () => {}); return; }
  telling = key;
  k.proc.send({ type: 'told', key, text: `[Follow-up results] Every department has answered about the ${ref.startsWith('M') ? 'meeting' : 'work handed over'} "${x.title}":\n${lines(x.items)}\n\nReport to the boss once: results first, then what is unfinished or stuck, and finally anything the boss must decide (leave that out if there is nothing). Keep it under 120 words. Add nothing that is not written here, and do not write a proposal.` }, () => {});
}
// The state of the building, shown to the secretary every time. Department conversations are not included
function state() {
  const WORD = { todo: 'not started', work: 'in progress', check: 'being reviewed', stuck: 'stuck' };
  const d = B.order.map((id) => {
    const { duty, project } = B.depts[id], s = kids.get(id)?.sum, open = s?.tasks.filter((j) => j.s !== 'done') || [], done = s?.tasks.filter((j) => j.s === 'done').slice(0, 3) || [];
    const wait = s ? ['gm', ...s.order].filter((k) => s.people[k].st === 'wait').length : 0;
    return `- ${nameOf(id)}: ${duty}${project ? ` (project ${project.name})` : ''}. ${!up(id) || !s ? 'Not open right now.' : !s.ready ? 'Its manager has no AI yet, so it cannot join meetings.' : `Staff: ${s.order.map((k) => s.people[k].name + ', ' + s.people[k].role).join('; ') || 'none yet'}.`}${open.length ? ` Unfinished: ${open.slice(0, 6).map((j) => `${j.id} "${j.t}" ${WORD[j.s]}`).join(', ')}.` : ''}${done.length ? ` Recently finished: ${done.map((j) => `"${j.t}"`).join(', ')}.` : ''}${wait ? ` Waiting for the boss's approval: ${wait}.` : ''}`;
  }).join('\n') || '- No departments yet';
  const m = B.meet, past = records.list().slice(0, 4).map((x) => { const r = records.get(x.id); return `- ${r.id} "${clip(r.title, 60)}" ${r.who.map((w) => w.name).join(', ')}: ${clip((r.sum || 'no summary').replace(/\s+/g, ' '), 200)}`; }).join('\n');
  const live = Object.entries(B.live).filter(([, x]) => !settled(x)).map(([ref, x]) => `${ref} "${clip(x.title, 60)}"\n${lines(x.items)}`).join('\n');
  return `[Building status]\nDepartments:\n${d}\n\nBoardroom: ${m.step && m.step < 4 ? `meeting on "${clip(m.topic, 80)}"${m.step === 3 && !waiting() ? ', summed up and waiting for the boss to agree' : ''}` : 'free'}\n${past ? `\nRecent meetings:\n${past}\n` : ''}${live ? `\nFollow-ups in progress:\n${live}\n` : ''}`;
}
// match the department names the secretary wrote to real ones; if none is found there is no button to press
function planNow() { const p = kids.get(SEC)?.sum?.plan; return p && { n: p.n, title: p.title, lost: [...(p.lost || []), ...p.items.map((x) => x.name).filter((n) => !B.order.some((id) => nameOf(id) === n))], items: p.items.map((x) => ({ ...x, id: B.order.find((id) => nameOf(id) === x.name) || '' })).filter((x) => x.id) }; }
// what the last meeting handed out: the next meeting starts by accounting for it
function before(id) { const last = records.list().map((x) => x.id).find((x) => x !== B.meet.rec && readOne(path.join(DATA, 'minutes'), x)?.follow?.length), r = last && records.get(last); const f = r?.follow.find((x) => x.id === id); return f ? { title: r.title, f } : null; }
const TALK = 'Speak only about the real situation in your department. If you do not know, say so; do not guess. This is a meeting only: do not assign work and do not change files.';

// ---------- HR: the quota of each AI ----------
const EVERY = 600000, cfgAi = JSON.parse(fs.readFileSync(CONFIG, 'utf8')).ai || {};
const HR = { at: 0, busy: false, ai: {}, got: {}, more: [] };
async function find() { const r = await scan(process.env.OFFICE_MY_AI || path.join(APP, 'my-ai.json')); HR.ai = { ...cfgAi, ...r.ai }; HR.more = r.more; const one = {}; for (const [id, a] of Object.entries(HR.ai)) if (a.kind === 'model' || !a.cmd || installed(a.cmd)) one[desk(id, a)] ||= a; return one; }
async function check() {
  if (HR.busy) return; HR.busy = true; changed();
  try {
    const one = await find();
    const got = Object.fromEntries(await Promise.all(Object.entries(one).map(async ([id, a]) => [id, { label: a.kind === 'model' ? tn(a.server) : a.label, kind: a.kind || 'agent', ...(B.off[id] ? { rows: [] } : await quota(a, DATA)), ...(a.needs && !process.env[a.needs] && { off: T`${a.needs} is not set, so it cannot be used` }) }])));
    for (const [id, a] of Object.entries(one)) if (a.apiOnly && got[id].plan) got[id].off = T`Signed in with a ChatGPT account. To use it in the building, sign in with an API key instead.`;
    for (const id of Object.keys(got)) if (got[id].err && HR.got[id]?.rows.length) got[id] = { ...HR.got[id], old: HR.got[id].old || HR.at, err: got[id].err }; // could not check this time: keep the last figures and say so
    HR.got = got; HR.at = Date.now();
  } catch (e) { console.error(e); } finally { HR.busy = false; changed(); }
}
setInterval(() => { if (clients.size) check(); }, EVERY).unref();
function hr() {
  const day = new Date().toLocaleDateString('sv'), list = {}, get = (id, label) => (list[id] ||= { id, label, rows: [], note: '', ...HR.got[id], on: !B.off[id], here: !HR.at || Object.hasOwn(HR.got, id), guide: guide(id), uses: 0, staff: [], hit: 0, why: '' });
  for (const id of Object.keys(HR.got)) get(id);
  for (const id of [SEC, ...B.order]) {
    const s = kids.get(id)?.sum; if (!s) continue;
    for (const k of ['gm', ...s.order]) { const p = s.people[k]; if (p.ai) get(desk(p.ai, HR.ai[p.ai]), p.aiLabel).staff.push({ dept: id, name: id === SEC ? 'Secretary' : k === 'gm' ? 'Manager' : p.name }); }
    for (const [ai, u] of Object.entries(s.use || {})) { const g = list[desk(ai, HR.ai[ai])]; if (!g) continue; if (u.day === day) g.uses += u.n; if (u.full > g.hit) Object.assign(g, { hit: u.full, why: u.why }); }
  }
  for (const g of Object.values(list)) {
    const now = Date.now(), live = g.rows.filter((r) => !r.reset || r.reset > now), top = Math.max(-1, ...live.map((r) => r.used));
    // official figures are the most reliable; without them, see whether any staff ran out of quota
    g.st = !g.on ? 'off' : g.full || top >= 100 || (!g.rows.length && g.hit) ? 'full' : top >= 80 ? 'low' : g.rows.length ? 'ok' : g.pay ? 'pay' : g.free ? 'free' : 'none'; delete g.plan;
  }
  const rank = { full: 0, low: 1, ok: 2, pay: 3, none: 4, free: 5, off: 6 };
  return { at: HR.at, busy: HR.busy, more: HR.more, list: Object.values(list).sort((a, b) => !a.staff.length - !b.staff.length || rank[a.st] - rank[b.st]) };
}

// ---------- import: projects the AI agents are working on ----------
let FOUND = []; // kept in memory only, to verify the one the user picks; never saved
const usedBy = (dir) => B.order.find((x) => B.depts[x].project?.src === dir);

// ---------- actions the web page can call ----------
const api = {
  // searches only when the user presses Import. The result goes to that request alone and is not broadcast
  async finds() { FOUND = await findProjects([WORK]); return { list: FOUND.map((x) => ({ ...x, used: usedBy(x.dir) ? B.depts[usedBy(x.dir)].name : '' })) }; },
  async peek({ dir }) { const x = FOUND.find((y) => y.dir === dir && y.git); if (!x) bad(T`That project is not in the list. Look again.`); return peekProject(x.dir, bad); },
  async dept({ id, name, duty, rules, project, bring }) {
    name = need(name, 12, T`Give the department a name.`); duty = need(duty, 200, T`Say what the department is responsible for.`); rules = typeof rules === 'string' ? rules.trim().slice(0, 4000) : '';
    if (/[<>|\uff5c\n\uff1a:]/.test(name)) bad(T`Department names cannot contain < > | or :`);
    if (['Secretary', 'Boss'].includes(name)) bad(T`“${name}” is reserved for the building. Choose another name.`);
    if (B.order.some((x) => x !== id && B.depts[x].name === name)) bad(T`There is already a department called “${name}”. Choose another name.`);
    const from = typeof project === 'string' ? project.trim() : '', d = id ? D(id) : null;
    if (!d && B.order.length >= MAX) bad(T`The building holds up to ${MAX} departments.`);
    if (from && d?.project) bad(T`This department already has a project. Open a new department for another one.`);
    if (busy) bad(T`Still opening the last department. One moment.`);
    const me = id || 'd' + B.n; let left = 0, brought = 0, skip = [];
    if (from) { busy = true; try { const r = await copyProject(from, path.join(fs.realpathSync(WORK), me), me, bad, bring === true); ({ project, left, brought, skip } = r); const was = FOUND.find((x) => x.dir === project.src); if (was) project.past = { by: was.by, branch: was.branch, brought }; } finally { busy = false; } } else project = d?.project || null;
    if (d) Object.assign(d, { name, duty, rules, project });
    else { B.depts[me] = { name, duty, rules, project, color: COLORS[(B.n - 1) % COLORS.length], at: Date.now() }; B.n++; B.order.push(me); save(); open(me); }
    tellAll(); changed();
    return { id: me, left, brought, skipped: skip.length, skip: skip.slice(0, 5) };
  },
  // only hides the department; its files and conversations stay on this computer untouched
  async close({ id }) {
    const d = D(id), s = kids.get(id)?.sum;
    if (B.meet.wait[id]) bad(T`It is still in the boardroom. Wait until it has finished.`);
    if (up(id) && s && (['gm', ...s.order].some((k) => s.people[k].st !== 'free') || s.tasks.some((t) => t.s === 'todo' || t.s === 'work' || t.s === 'check'))) bad(T`The department still has work in progress. Finish or stop it before closing.`);
    await shut(id); B.order = B.order.filter((x) => x !== id); d.closed = Date.now();
    B.meet.who = B.meet.who.filter((x) => x !== id); delete B.meet.todo[id];
    for (const [ref, x] of Object.entries(B.live)) for (const i of x.items) if (i.id === id && !REST.includes(i.st)) { i.st = 'gone'; keep(ref); }
    tellAll(); changed();
  },
  quota() { if (Date.now() - HR.at > 15000) check(); },
  // look again after a new agent is installed: check what this computer has first, and query quota only for new ones
  async rescan() {
    const one = await find(); for (const id of [SEC, ...B.order]) if (up(id)) kids.get(id).proc.send({ type: 'look' }, () => {});
    const now = Object.keys(one), fresh = now.filter((id) => !Object.hasOwn(HR.got, id)); if (fresh.length || now.length !== Object.keys(HR.got).length) await check();
    return { fresh: fresh.map((id) => HR.got[id]?.label || one[id].label) };
  },
  // turning an AI off only stops AgentTower using it; nothing is uninstalled or signed out. Staff who use it must be switched first
  ai({ id, on }) {
    const g = hr().list.find((x) => x.id === id); if (!g || typeof on !== 'boolean') bad(T`That AI was not found. Look again.`);
    if (!on && g.staff.length) bad(T`${g.staff.length} people are still using ${g.label}. Switch them first.`);
    if (on) delete B.off[id]; else B.off[id] = Date.now();
    save(); tellAll(); if (on) check();
  },
  lang({ lang }) { if (!['en', 'zh-Hant', 'zh-Hans'].includes(lang)) bad(T`That language is not available.`); B.lang = setLang(lang); tellAll(); HR.at = 0; check(); },
  // ---------- the secretary ----------
  async secai({ ai }) { if (!up(SEC)) bad(T`The secretary is not open yet. Try again in a few seconds.`); const p = kids.get(SEC).sum.people.gm; await ask(SEC, 'staff', { ...p, id: 'gm', ai }); },
  async sec({ text }) { text = need(text, 8000, T`Write your message first`); if (!up(SEC)) bad(T`The secretary is not open yet. Try again in a few seconds.`); await ask(SEC, 'say', { room: 'gm', text, about: state() }); },
  async seclook() { if (up(SEC)) await ask(SEC, 'look', {}); },
  drop() { if (up(SEC)) kids.get(SEC).proc.send({ type: 'plan' }, () => {}); },
  // runs only after the user presses: one department gets the work directly, two or more hold a meeting
  async go({ n }) {
    const p = planNow(); if (!p || p.n !== n) bad(T`That proposal is out of date. Ask the secretary for a new one.`); if (!p.items.length) bad(T`None of the departments in that proposal exist. Ask the secretary for a new one.`);
    if (p.items.length > 1) await api.meet({ topic: p.title, who: p.items.map((x) => x.id), asks: Object.fromEntries(p.items.map((x) => [x.id, x.text])), auto: true, fresh: true });
    else { const [x] = p.items, ref = 'H-' + String(B.h).padStart(2, '0'); ready(x.id); await ask(x.id, 'say', { room: 'gm', text: `${p.title}\n\n${x.text}`.trim(), from: ref }); B.h++; hand(ref, p.title, [[x.id, x.text]]); kids.get(SEC).proc.send({ type: 'note', text: T`Handed to ${x.name}: “${clip(p.title, 60)}”` }, () => {}); }
    api.drop();
  },
  // end without handing out, or stop halfway. The minutes are kept
  adjourn() { const m = B.meet; if (!m.step) return; m.wait = {}; if (m.step < 4) { log('note', T`You ended the meeting. Nothing was handed out`); adjourn('closed'); } B.meet = { ...NO_MEET(), n: m.n }; changed(); },
  again({ id }) { if (id !== SEC) D(id); if (up(id)) return; const k = kids.get(id); if (k) k.falls = []; open(id); },
  async say({ id, text }) { text = need(text, 12000, T`Say what you want done first`); ready(id); await ask(id, 'say', { room: 'gm', text }); },
  // Allow and Deny are always pressed by the user. The department checks askId again, so a late press can never approve something else
  async answer({ id, who, ask: a, ok }) { const d = D(id); if (!up(id)) bad(T`“${d.name}” is not open yet. Try again in a few seconds.`); await ask(id, 'answer', { who, ask: a, ok }); },
  folder({ id }) { const d = D(id); execFile('open', [d.project ? path.join(WORK, id, d.project.name) : path.join(WORK, id)]); },
  meetsay({ text }) { text = need(text, 4000, T`Write your message first`); if (!B.meet.step) bad(T`No meeting is running.`); if (B.meet.step >= 3) bad(T`The summary is done. Start a new meeting to discuss more.`); log('me', text); },
  async meet({ topic, who, host, asks, auto, fresh }) {
    const m = B.meet; if (waiting()) bad(T`Wait until everyone has finished.`);
    if (fresh && m.step && m.step < 4) bad(T`The last meeting is still open. Agree to it or end it first.`); if (fresh) m.step = 0;
    if (m.step === 0 || m.step === 4) {
      if (m.step === 4) { B.meet = { ...NO_MEET(), n: m.n }; return changed(); }
      const ids = B.order.filter((x) => Array.isArray(who) && who.includes(x)); if (ids.length < 2) bad(T`Invite at least two departments.`);
      const prev = (id) => { const p = before(id); return p ? `\nStart with one sentence on the follow-up your department was given at the last meeting, "${clip(p.title, 60)}": ${clip(p.f.text.replace(/\s+/g, ' '), 300)} (the building's record: ${FOLLOW[p.f.st]})` : ''; };
      ids.forEach(ready); topic = need(topic || T`Progress reports from every department`, 2000, T`Write a topic first.`);
      const rec = records.next();
      records.save({ id: rec, title: clip(topic.replace(/\s+/g, ' '), 120), at: Date.now(), end: 0, state: 'open', by: auto ? SEC : 'me', who: ids.map((id) => ({ id, name: nameOf(id) })), log: [], sum: '', follow: [] });
      B.meet = { ...NO_MEET(), n: m.n + 1, step: 1, topic, who: ids, host: ids.includes(host) ? host : ids[0], asks: asks || {}, auto: !!auto, rec };
      log('note', T`Reports: each manager speaks separately, without hearing the others`);
      return call(ids, (id) => `[Boardroom meeting: reports] Topic: ${topic}\nDepartments: ${ids.map(nameOf).join(', ')}\nYou speak for "${nameOf(id)}". Report what is done, what is in progress, where you are stuck, your suggestions on the topic, and which department's help you need.${asks?.[id] ? `\nThe boss especially wants to hear: ${asks[id]}` : ''}${prev(id)}\nKeep it under 120 words. ${TALK}`);
    }
    m.who = m.who.filter((x) => B.order.includes(x)); if (m.who.length < 1) bad(T`All attending departments have been closed.`);
    if (m.step === 1) { m.who.forEach(ready); m.step = 2; const w = words(); log('note', T`Responses: having heard every report, managers compare notes`); return call(m.who, (id) => `[Boardroom meeting: responses] Topic: ${m.topic}\nThese are the departments' reports:\n\n${w}\n\nYou speak for "${nameOf(id)}". Respond: what concerns your department, any overlap or conflict, how you can help, and what another department must finish first. Keep it under 100 words. ${TALK}`); }
    if (m.step === 2) {
      const sec = up(SEC) && kids.get(SEC).sum?.ready; if (!m.who.includes(m.host)) m.host = m.who[0]; if (!sec) ready(m.host); m.step = 3; const w = words(), by = sec ? SEC : m.host; m.by = by;
      log('note', sec ? T`Summary: prepared by the secretary` : T`Summary: led by the ${nameOf(m.host)} manager`, { sum: true });
      return call([by], () => `[Boardroom meeting: summary] Topic: ${m.topic}\n${sec ? 'You are the secretary and belong to no department. Set out what was said as it was said, and add no opinion of your own.' : 'You are chairing this meeting. Represent every department fairly and do not favour your own.'} Minutes:\n\n${w}\n\nFirst sum up in under 120 words: what was agreed, what was not, and the order of work. Then write one block for each department that has something to follow up, in exactly this form:\n<<follow-up Department name>>\nwhat to do, which department it goes to, and what counts as done\n<<end>>\nUse only these department names: ${m.who.map(nameOf).join(', ')}. Do not assign work. It is handed out only after the user has read this.`);
    }
    // step 3: the user has read the summary; work is handed out only after they press
    const ids = m.who.filter((x) => m.todo[x]); if (!ids.length) { m.step = 4; adjourn('done'); return changed(); }
    ids.forEach(ready); const sum = m.log.filter((x) => x.by === (m.by || m.host)).at(-1)?.text || '', gave = [];
    const out = await Promise.all(ids.map((id) => ask(id, 'say', { room: 'gm', text: `The boardroom meeting on "${m.topic}" is over, and I agree to the follow-ups below.\n\nSummary:\n${sum}\n\nYour department's part:\n${m.todo[id]}\n\nPlease arrange it with your staff: assign simple work directly, and hold a department meeting first only if several people must agree on it. If it has to wait for another department, tell me.`, show: T`From the boardroom meeting “${m.topic}”:\n${m.todo[id]}`, from: m.rec || undefined }).then(() => { gave.push([id, m.todo[id]]); delete m.todo[id]; return nameOf(id); }, () => null)));
    if (m.rec && gave.length) { const was = B.live[m.rec]; hand(m.rec, clip(m.topic.replace(/\s+/g, ' '), 120), ids.filter((id) => gave.some((g) => g[0] === id)).map((id) => gave.find((g) => g[0] === id))); if (was) { B.live[m.rec].items.unshift(...was.items); keep(m.rec); } }
    const good = out.filter(Boolean); if (good.length) log('note', T`You agreed. Handed to ${list(good)} to follow up`);
    if (good.length === ids.length) { m.step = 4; adjourn('agreed'); } else bad(T`Some departments did not get it. Press again.`);
    changed();
  }
};
let busy = false;

function secNow() { const k = kids.get(SEC), s = k?.sum; return { up: up(SEC), err: k?.err && !k.up ? k.err : '', dead: !!k && !k.up && k.falls.length >= 3, ready: !!s?.ready, ai: s?.ai || '', ais: s?.ais || [], missing: s?.missing || [], face: s?.people.gm || null, log: s?.log || [], plan: planNow() }; }
const allMinutes = () => [...records.list().map((r) => ({ ...r, dept: '' })), ...B.order.flatMap((id) => (kids.get(id)?.sum?.minutes || []).map((r) => ({ ...r, dept: id })))].sort((a, b) => b.at - a.at).slice(0, 200);
function view() {
  return { depts: B.order.map((id, i) => { const { name, duty, rules, project, color } = B.depts[id], k = kids.get(id); return { id, floor: i + 1, name, duty, rules, color, project: project && { name: project.name, src: project.src, branch: project.branch }, up: up(id), err: k?.err && !k.up ? k.err : '', dead: !!k && !k.up && k.falls.length >= 3, sum: k?.sum || null }; }), meet: { ...B.meet, wait: Object.keys(B.meet.wait) }, sec: secNow(), live: Object.entries(B.live).filter(([, x]) => !settled(x) || Date.now() - x.at < 864e5).map(([ref, x]) => ({ ref, ...x, over: settled(x) })).reverse().slice(0, 12), minutes: allMinutes(), lang: langNow(), hr: hr(), max: MAX, now: Date.now() };
}

// ---------- web page ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const server = http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'" }); res.end(body); };
  if (!HOSTS.has(req.headers.host)) return send(403, '{}');
  const url = new URL(req.url, 'http://x'), room = /^\/(d\d+)(\/.*)?$/.exec(url.pathname);
  if (room) { // inside a department: pass the request on untouched; the department checks it again
    if (!B.order.includes(room[1])) { res.writeHead(302, { location: '/' }); return res.end(); }
    if (!room[2]) { res.writeHead(302, { location: `/${room[1]}/` }); return res.end(); }
    if (!up(room[1])) return room[2] === '/' ? send(503, '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="2"><p style="font:18px sans-serif;padding:40px">' + T`Opening the department…` + ' <a href="/">' + T`Back to building` + '</a></p>', TYPES['.html']) : send(503, JSON.stringify({ error: T`the department is not open` }));
    const to = http.request({ socketPath: kids.get(room[1]).sock, method: req.method, path: room[2] + url.search, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); r.on('error', () => res.destroy()); });
    to.on('error', () => (res.headersSent ? res.destroy() : send(502, JSON.stringify({ error: T`The department did not respond. Try again in a few seconds.` }))));
    res.on('close', () => to.destroy()); req.pipe(to); return;
  }
  const o = req.headers.origin; // accepts requests from this page on this computer only; other sites and running output cannot call it
  if (o && !HOSTS.has(o.replace(/^http:\/\//, ''))) return send(403, '{}');
  if (url.pathname !== '/' && !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return send(403, '{}');
  if (req.method === 'GET' && url.pathname === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); res.write('data: ' + JSON.stringify(view()) + '\n\n'); clients.add(res); if (Date.now() - HR.at > EVERY) check(); req.on('close', () => clients.delete(res)); return; }
  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    const name = url.pathname.slice(5), fn = Object.hasOwn(api, name) && api[name];
    if (!fn || !/^application\/json/.test(req.headers['content-type'] || '')) return send(404, '{}');
    const parts = []; let size = 0; for await (const c of req) { parts.push(c); if ((size += c.length) > 2e5) return send(413, '{}'); }
    try { const b = JSON.parse(Buffer.concat(parts).toString('utf8')); if (!b || typeof b !== 'object') bad(T`Invalid request.`); const r = await fn(b); changed(); send(200, JSON.stringify({ ok: true, ...r })); } catch (e) { if (!e.user) console.error(e); send(e.user ? 400 : 500, JSON.stringify({ error: e.user ? e.message : T`Building error: ${e.message}` })); }
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/minutes') {
    const id = url.searchParams.get('id') || '', d = url.searchParams.get('dept') || '';
    const r = d && !B.order.includes(d) ? null : readOne(path.join(DATA, d, 'minutes'), id); if (!r) return send(404, JSON.stringify({ error: T`Those minutes were not found.` }));
    if (url.searchParams.get('as') !== 'text') return send(200, JSON.stringify(r));
    res.setHeader('content-disposition', `attachment; filename="${(d ? d + '-' : '') + r.id}.md"`); return send(200, asText(r, d ? nameOf(d) : T`Boardroom`, langNow()), 'text/markdown; charset=utf-8');
  }
  const f = url.pathname === '/' ? 'building.html' : url.pathname.slice(1);
  if (req.method !== 'GET' || !/^[\w.-]+$/.test(f) || !TYPES[path.extname(f)]) return send(404, '{}');
  fs.readFile(path.join(APP, 'public', f), (e, d) => (e ? send(404, '{}') : send(200, f.endsWith('.html') && langNow() ? d.toString().replace('<html lang="en">', `<html lang="${langNow()}">`).replace('<title>AgentTower<', () => `<title>${T`AgentTower`}<`) : d, TYPES[path.extname(f)])));
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? T`The building is already open: http://127.0.0.1:${PORT}` : e.message); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => { console.log(T`AgentTower: http://127.0.0.1:${PORT}`); for (const id of [SEC, ...B.order]) open(id); });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, async () => { if (leaving) return; leaving = true; save(); await Promise.all([...kids.keys()].map(shut)); process.exit(0); });
