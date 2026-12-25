// One office (a department in the building, or the secretary): assigning, messaging, reviews, meetings and output. Listens on 127.0.0.1 or on the socket the building gives it.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as play from './play.mjs';
import { makeDesk } from './direct.mjs';
import { RANK, levelOf } from './tune.mjs';
import { scan, installed, desk as deskOf } from './agents.mjs';
import { gitArgs } from './project.mjs';
import { book, asText } from './minutes.mjs';
import { t as T, tn, list, setLang, langNow, guess, locale } from './public/lang.js';

const APP = path.dirname(fileURLToPath(import.meta.url));
const WORK = process.env.OFFICE_WORK || path.join(APP, '..', 'work', 'one');
const DATA = process.env.OFFICE_DATA || path.join(APP, '..', 'data', 'one');
const PORT = Number(process.env.OFFICE_PORT || 4785);
const FILE = path.join(DATA, 'office.json');
const SOCKET = process.env.OFFICE_SOCKET || ''; // running as a department: listens on this socket only, and building.mjs passes requests on
let dept = process.env.OFFICE_DEPT ? JSON.parse(process.env.OFFICE_DEPT) : null;
const cfg = JSON.parse(fs.readFileSync(process.env.OFFICE_CONFIG || path.join(APP, 'config.json'), 'utf8'));

// cfg.scan: look for the agents and models on this computer at start; the user picks one for each person. Without scan, staff come from the config file (for tests, see test/staffed.json)
let found = { ai: {}, missing: [] };
const def = (id) => { const from = [cfg.ai, found.ai, S.myAi].find((m) => m && Object.hasOwn(m, id)); return from && from[id]; };
const labelOf = (id) => def(id)?.label || T`No AI chosen`;
const stopped = (id, a) => !!dept?.off?.includes(deskOf(id, a)); // turned off by the user in HR
const offOf = (a, id) => (stopped(id, a) ? T`turned off in HR` : '') || a.off || (cfg.scan && a.cmd && !installed(a.cmd) ? T`Not installed` : a.needs && !process.env[a.needs] ? T`${a.needs} is not set` : '');
const aiOf = (k) => { if (k !== 'gm') return def(S.people[k].ai); if (cfg.gm) return cfg.gm; const a = S.people.gm.ai && def(S.people.gm.ai); return a && { ...a, readonly: true }; };
const DAY = 864e5, TUNED = !!cfg.scan;
const effortOf = (k) => S.people[k].effort ?? (k === 'gm' ? '' : 'auto');
const autoOf = (k) => TUNED && k !== 'gm' && effortOf(k) === 'auto' && aiOf(k)?.tool !== 'local' && !S.tunes?.[S.people[k].ai]?.none;
// which model and effort to use this time. Chat and meetings count as normal
function wantOf(k, j) {
  if (!TUNED) return null;
  const p = S.people[k], t = j.task && ['task', 'review'].includes(j.type) && task(j.task), auto = k !== 'gm' && effortOf(k) === 'auto', lv = (t && t.lv) || 2;
  return auto ? { model: (lv === 3 && p.hard) || p.model || '', lv, up: (j.type === 'task' && t.up) || 0, cap: p.cap || '' } : { model: p.model || '', effort: effortOf(k) };
}
function learnTune(id, x) { const was = S.tunes?.[id]; (S.tunes ||= {})[id] = x ? { at: x.models ? Date.now() : was?.at || 0, model: x.model, label: x.label, effort: x.effort, efforts: x.efforts, models: x.models || was?.models || [] } : { at: Date.now(), none: true, model: '', label: '', effort: '', efforts: [], models: [] }; return S.tunes[id]; }

// ---------- state ----------
const fresh = () => ({
  n: 4, tn: 1, order: ['e1', 'e2', 'e3'],
  people: {
    gm: { name: 'Manager Claude', role: 'Takes requests, assigns work, checks results', ai: 'claude', c: 'gold', h: 'soft', top: 'antenna', eye: 'dot', tie: 'tie' },
    e1: { name: 'Ada', role: 'Writes code, fixes bugs, tests', ai: 'codex', c: 'teal', h: 'square', top: 'phones', eye: 'dot', tie: 'none' },
    e2: { name: 'Bea', role: 'Writes reports, finds information, designs screens', ai: 'gemini', c: 'pink', h: 'round', top: 'bow', eye: 'smile', tie: 'none' },
    e3: { name: 'Cody', role: 'Backup, writes code in parallel', ai: 'grok', c: 'grey', h: 'soft', top: 'cap', eye: 'line', tie: 'scarf' }
  },
  tasks: [], log: { gm: [{ by: 'note', text: dept?.sec ? T`Say what you want done. The secretary drafts a meeting, and it only starts when you press the button.` : T`Say what you want done. The manager picks staff, checks their work, then reports back to you`, at: Date.now() }], e1: [], e2: [], e3: [], meet: [] }, queue: {}, digest: [], auto: 0,
  meet: { step: 0, topic: '', guests: {}, extra: [] }
});
fs.mkdirSync(DATA, { recursive: true });
const RULES = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];
if (dept || cfg.scan) fs.mkdirSync(WORK, { recursive: true });
if (dept) deptRules(); else if (cfg.scan) for (const f of RULES) try { fs.copyFileSync(path.join(APP, 'rules.md'), path.join(WORK, f), fs.constants.COPYFILE_EXCL); } catch {}
// department rules are written by the user in the building and rewritten at every start, so staff cannot change them
function deptRules() {
  const text = fs.readFileSync(path.join(APP, 'rules.md'), 'utf8').trim() + `\n\n## ${dept.sec ? 'You are: ' : 'Department: '}${dept.name}\n\nResponsible for: ${dept.duty}\n${dept.project ? '\n' + projectWords() + '\n' : ''}${dept.rules ? `\nThe department's own rules:\n${dept.rules}\n` : ''}`;
  for (const f of RULES) { const p = path.join(WORK, f); fs.rmSync(p, { force: true }); fs.writeFileSync(p, text); }
}
function projectWords() { const n = dept.project.name; return `The department's own copy of the project "${n}" is in ${n}/. Make project changes there, and read its own rules and README first. Do not commit, push, merge or switch branches; leave that to the user. Folders named after a job number are for reports and other output only.${pastWords()}`; }
function pastWords() { const p = dept.project.past; if (!p?.by?.length) return ''; return ` The user imported this project. ${p.by.map((x) => x.label).join(', ')} worked on it before, last on ${new Date(p.by[0].at).toLocaleDateString('en-CA')}${p.branch ? `, branch ${p.branch}` : ''}. ${p.brought ? `The uncommitted changes from that time (files: ${p.brought}) are already in the copy; do not take them for your own and do not undo them. ` : ''}You cannot see the earlier conversations: work out how far it got from the files and the commit history, and if you are unsure, ask the user instead of guessing.`; }
setLang(dept ? dept.lang : cfg.scan ? process.env.OFFICE_LANG ?? guess(Intl.DateTimeFormat().resolvedOptions().locale) : ''); // no language chosen: use the source text
let S = fresh();
if (fs.existsSync(FILE)) S = { ...S, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
else if (dept?.sec) Object.assign(S, { order: [], people: { gm: { ...S.people.gm, name: 'Secretary', role: 'Drafts meetings, sums up, chases follow-ups', ai: '', c: 'pink', h: 'soft', top: 'phones', eye: 'smile', tie: 'scarf' } }, log: { gm: [], meet: [] } });
else if (cfg.staff) Object.assign(S, { order: Object.keys(cfg.staff), people: { gm: { ...(cfg.gm ? S.people.gm : { ...S.people.gm, name: 'Manager', ai: '' }), ...(dept?.color && { c: dept.color }) }, ...cfg.staff }, log: { gm: S.log.gm, meet: [], ...Object.fromEntries(Object.keys(cfg.staff).map((k) => [k, []])) } });
if (TUNED && S.briefV !== 2) { S.people.gm.briefed = false; S.briefV = 2; } // the manager needs to know that assignments can carry a difficulty
const records = book(path.join(DATA, 'minutes'));
if (!dept && S.lang != null) setLang(S.lang);
const live = {}; // person -> { state, ask }; not saved
const running = {}; // person -> the job in hand
const desk = makeDesk(fs.realpathSync(WORK), (k) => { const q = running[k] && desk.first(k); if (q) live[k] = q; else delete live[k]; changed(); }, { store: path.join(DATA, 'chats') });
async function look() { if (!cfg.scan) return; found = await scan(process.env.OFFICE_MY_AI || path.join(APP, 'my-ai.json')); changed(); }

let saveTimer, pushTimer;
const clients = new Set();
function changed() {
  saveTimer ||= setTimeout(() => { saveTimer = null; save(); }, 150);
  pushTimer ||= setTimeout(() => { pushTimer = null; const x = view(), d = 'data: ' + JSON.stringify(x) + '\n\n'; for (const c of clients) c.write(d); report(x); }, 60);
}
function save() { fs.writeFileSync(FILE + '.tmp', JSON.stringify(S, null, 1)); fs.renameSync(FILE + '.tmp', FILE); }

// tell the building how this department is doing
function report(v = view()) {
  if (!process.send || !dept) return;
  const people = Object.fromEntries(['gm', ...v.order].map((k) => { const { name, role, aiLabel, st, c, h, top, eye, tie, job, ask, askId, askCut } = v.people[k]; return [k, { name, role, aiLabel, st, c, h, top, eye, tie, job, ask, askId, askCut, ai: aiIdOf(k) }]; }));
  process.send({ type: 'sum', sum: { ready: !!aiOf('gm'), order: v.order, people, tasks: v.tasks.filter((t, i) => i < 40 || (t.from && t.s !== 'done')).map(({ id, t, s, by, rev, err, at, since, endAt, play, from }) => ({ id, t, s, by, rev, err, at, since, endAt, play, from })), log: v.log.gm.slice(-60), minutes: v.minutes.slice(0, 60), trace: S.trace || {}, ...(dept.sec && { ais: v.ais, missing: v.missing, ai: S.people.gm.ai, plan: S.plan || null }), changed: changedFiles, use: S.use || {}, board: (S.queue.gm || []).filter((j) => j.type === 'board').map((j) => j.key) } }, () => {});
}
// The language of the page and the AIs. With none set, the source text is used
const SPEAK = { en: 'English', 'zh-Hant': 'Traditional Chinese (written style)', 'zh-Hans': 'Simplified Chinese' };
const speak = (text) => { const l = SPEAK[langNow()]; return l ? `${text}\n\n(Always use ${l} when you talk to the user and in meetings. Write output in the language that was asked for, or in ${l} if none was named. Write the command words inside << >> exactly as given; never translate them.)` : text; };
const aiIdOf = (k) => (k === 'gm' && cfg.gm ? 'gm' : S.people[k]?.ai || '');
const today = () => new Date().toLocaleDateString('sv');
function used(id, err) { if (!id) return; const u = ((S.use ||= {})[id] ||= { day: '', n: 0, full: 0, why: '' }); if (u.day !== today()) Object.assign(u, { day: today(), n: 0 }); u.n++; if (err && err.includes(T`Out of quota`)) Object.assign(u, { full: Date.now(), why: short(err, 160) }); else if (!err) Object.assign(u, { full: 0, why: '' }); }
let changedFiles = 0, touched = [], inside = []; // project copy: how many files changed, which ones, and what is in it
const listed = (l) => l.map((f) => f.replace(/[\x00-\x1f<>]/g, '?')).join(', ');
function countChanges() {
  if (!dept?.project) return;
  const dir = path.join(WORK, dept.project.name), git = (args, use) => execFile('git', gitArgs(dept.project, dir, ...args), { cwd: dir, maxBuffer: 64e6 }, (e, o) => { if (!e) use(o.split('\0').filter(Boolean)); });
  git(['status', '--porcelain', '-z', '--no-renames', '--ignore-submodules=all'], (l) => { touched = l.map((x) => x.slice(3)); if (l.length !== changedFiles) { changedFiles = l.length; changed(); } });
  git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], (l) => {
    const at = {}; for (const f of l) { const d = f.includes('/') ? f.split('/')[0] + '/' : ''; at[d] = (at[d] || 0) + 1; }
    inside = l.length <= 120 ? l : [...l.filter((f) => !f.includes('/')).slice(0, 60), ...Object.keys(at).filter(Boolean).slice(0, 60).map((d) => `${d} (files: ${at[d]})`)];
  });
}
const staffBusy = (k) => running[k] || (S.queue[k] || []).length > 0;
const inMeet = (k) => S.meet.step > 0 && (S.meet.step < 3 || meetPending() > 0) && (k === 'gm' || !!S.meet.guests[k]);
const meetPending = () => Object.values(S.queue).flat().filter((j) => j.type === 'meet' || j.type === 'meetsum').length;
function statusOf(k) {
  const j = running[k];
  if (j && live[k] && live[k].ask != null) return 'wait';
  if (inMeet(k) && (!j || j.type === 'meet' || j.type === 'meetsum')) return 'meet';
  if (!j) return 'free';
  if (j.type === 'board') return 'board';
  return j.type === 'review' || (j.type === 'gm' && j.auto) ? 'check' : j.type === 'task' ? 'work' : 'talk';
}
// can the job's output be run (checked again only after someone finishes something)
const entries = new Map();
function entry(t) {
  if (t.s === 'todo') return '';
  if (!entries.has(t.id)) entries.set(t.id, entryNow(t.id));
  return entries.get(t.id);
}
const entryNow = (id) => play.entryOf(files(id, MAX_FILES).map((p) => p.slice(id.length + 1)), (p) => { try { const f = path.join(WORK, id, p); return fs.lstatSync(f).size < 200000 ? fs.readFileSync(f, 'utf8') : ''; } catch { return ''; } });
function view() {
  const people = {};
  for (const [k, p] of Object.entries(S.people)) {
    const j = running[k];
    people[k] = { ...p, ...(k === 'gm' && { name: tn(p.name), role: tn(p.role) }), aiLabel: k === 'gm' && cfg.gm ? '' : labelOf(p.ai), ...(TUNED && { effort: effortOf(k), auto: autoOf(k) }), st: statusOf(k), ask: (j && live[k] && live[k].ask) || '', askId: (j && live[k] && live[k].askId) || '', askCut: !!(j && live[k] && live[k].cut), job: j ? { type: j.type, task: j.task || null, since: j.since } : null, queued: (S.queue[k] || []).length - (j ? 1 : 0) };
  }
  const log = Object.fromEntries(Object.entries(S.log).map(([k, v]) => [k, v.slice(-150)]));
  return { ais: Object.entries({ ...found.ai, ...cfg.ai }).map(([id, a]) => ({ id, label: a.label, good: a.good && T(a.good), kind: a.kind || 'agent', off: offOf(a, id) })), missing: found.missing, open: !!cfg.scan, dept: dept && { name: dept.name, duty: dept.duty, project: dept.project?.name || '', changed: changedFiles }, order: S.order, people, tasks: S.tasks.map((t) => ({ ...t, play: !!entry(t) })), log, meet: { ...S.meet, rec: S.meet.rec?.id, ended: !!S.meet.rec?.end, pending: meetPending() }, minutes: records.list(), lang: langNow(), now: Date.now() };
}

const say = (room, by, text, more) => { (S.log[room] ||= []).push({ by, text, at: Date.now(), ...more }); if (room === 'meet') minute(by, text); changed(); };
// minutes are saved as the meeting goes: S.meet.rec is the current one
function minute(by, text, more) { const r = S.meet.rec; if (!r) return; if (text) r.log.push({ by, name: by === 'me' ? 'Boss' : by === 'note' ? '' : nameOf(by), text, at: Date.now() }); Object.assign(r, more); records.save(r); }
const adjourn = (state) => { if (S.meet.rec && !S.meet.rec.end) minute('', '', { end: Date.now(), state }); };
const note = (room, text, more) => say(room, 'note', text, more); // more.see: which job this is about, so the page knows when to offer "See output"
const task = (id) => S.tasks.find((t) => t.id === id);
const nm = (k) => tn(nameOf(k)); // the name shown to the user; nameOf is the one written to the AI
const nameOf = (k) => (k === 'gm' ? 'Manager' : S.people[k] ? S.people[k].name : k);
const byName = (name) => S.order.find((k) => S.people[k].name === name) || S.order.find((k) => name.includes(S.people[k].name));
const short = (s, n) => { s = s.replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,4} /gm, '').trim();

// The secretary: the same program, but with no staff and no assign command; it only talks and writes summaries. The building extracts its proposals, and nothing happens until the user presses
function secBrief() {
  return `You are the secretary. You look after meetings and follow-ups for the whole AgentTower building on behalf of the boss (the user). The building has several departments, each with its own manager and staff. The boss tells you one thing; you work out which departments are needed, whether a meeting is needed and what to ask each department, and then follow it through until it is done. The rules are in AGENTS.md in this folder.

You run the process and make no decisions. Never approve anything for the boss, never claim that a meeting was held or that work was handed out, and never assign work to staff directly. Do not run any command and do not change files. What you need to know is written under [Building status] every time.

To hold a meeting or hand work to a department, end your reply with one proposal. It happens only after the boss presses the button:

<<propose Topic>>
Department name: what it should prepare, report or do, and what counts as done
Department name: ...
<<end>>

Rules:
- Two or more departments make it a boardroom meeting. With one department, the work goes straight to that department's manager and no meeting is held.
- If only one department is concerned, do not bring in others. It saves quota.
- Write at most one proposal per reply. For progress checks, chat and opinions, just answer without a proposal.
- Before the proposal, explain your thinking in two or three sentences. Do not ask the boss to choose the departments: choose first, and the boss will say if it is wrong.
- Use only the information you can see. If it is not there, say you do not know; do not guess.
- Summaries and reports must be fair. If a department could not do something, or there is disagreement, write it as it is.`;
}
function gmBrief() {
  if (dept?.sec) return secBrief();
  return `You are "${S.people.gm.name}", the manager of ${dept ? `the "${dept.name}" department` : 'the AgentTower Office'}. ${dept ? `The department is responsible for: ${dept.duty}. ${dept.project ? projectWords() + ' ' : ''}The building has other departments, each with its own manager. If something does not belong to your department, tell the user plainly which department to ask. ` : ''}The user tells you directly what they want. You choose staff, assign the work, look at the results and report back briefly in ${SPEAK[langNow()] || "the user's language"}. The rules are in AGENTS.md in this folder.

Do not do long work yourself, do not change files and do not start subagents. Do not run any command, not even to list a folder: the office refuses it automatically. To look at a file, use your file reading tool.${inside.length ? `\n\nThe project "${dept.project.name}" contains: ${listed(inside)}\n\n` : ' '}You assign work by writing the commands below in your reply. The office carries them out, and the user does not see the commands themselves:

<<assign Name | short title${TUNED ? ' | difficulty' : ''}>>
Full instructions: the background, what to do, and what counts as done. Staff cannot see your conversation with the user, so write everything they need.
<<end>>

<<meeting Topic | Name, Name>>
What they should discuss and what must be decided.
<<end>>

<<review T-01 Name>>
What to check.
<<end>>

<<return T-01>>
What to change.
<<end>>

<<accept T-01>>

Rules:
- Answer chat and simple questions yourself; no need to assign them.
- Choose people by what they are responsible for and whether they are free. Give each job to one person, and split work only when the parts can be done separately.
${TUNED ? '- For difficulty write "light", "normal" or "hard". It decides how much effort the person uses, which affects quota. Light: wording changes, looking up one thing, copying a format. Hard: complex programs, many steps of reasoning, or costly mistakes. For everything else, and whenever you are unsure, write normal.\n' : ''}- Hold a meeting only when two or more people must first agree on how to split the work, when they see it differently, or when the risk is high. Otherwise assign directly to save quota. Do not assign work in the same reply as a meeting: afterwards the office asks you to sum up and assign.
- When someone delivers, the office passes their reply to you. You can read the output files yourself.
- For programs, numbers or important documents, have someone who uses a different AI review them. For simple work, look at it and accept it yourself.
- To accept work you must write "<<accept T-01>>". If it is not good enough yet, or the user has to decide, do not write it, and the job will wait for them.
- Return the same job at most twice. After that, tell the user plainly where it is stuck.
- Every reply must contain something for the user to read, placed before the commands. When you assign, say who got the work. When a job is done, give the answer or the key points and the file names.`;
}
function brief(k) {
  const p = S.people[k];
  return k === 'gm' ? gmBrief() : `You are "${p.name}", a member of staff in ${dept ? `the "${dept.name}" department` : 'the AgentTower Office'}, responsible for: ${p.role}. The rules are in AGENTS.md in this folder; read them first. Every message below is passed on by the office.`;
}
const WORDS = { free: 'free', work: 'working', check: 'reviewing', wait: "waiting for the user's approval", meet: 'in a meeting', board: 'in the boardroom', talk: 'talking to the user' };
const TASK_WORDS = { todo: 'queued', work: 'in progress', check: 'being reviewed', done: 'done', stuck: 'stuck' };
function situation() {
  const staff = S.order.map((k) => `- ${S.people[k].name} (${labelOf(S.people[k].ai)}): ${S.people[k].role}; ${WORDS[statusOf(k)]}`).join('\n') || '- none yet';
  const open = S.tasks.filter((t) => t.s !== 'done').map((t) => `- ${t.id} "${t.t}" ${nameOf(t.by)}, ${TASK_WORDS[t.s]}`).join('\n') || '- none';
  const dig = S.digest.length ? '\nWhat the user and staff said to each other directly:\n' + S.digest.map((d) => '- ' + d).join('\n') : '';
  const rest = dept?.others?.length ? '\nOther departments in the building:\n' + dept.others.map((d) => `- ${d.name}: ${d.duty}`).join('\n') : '';
  const mod = changedFiles ? `\nChanged in the project copy and not committed (files: ${changedFiles}): ${listed(touched.slice(0, 40))}${changedFiles > 40 ? '…' : ''}` : '';
  return `[Office status]\nStaff:\n${staff}\nUnfinished jobs:\n${open}${mod}${dig}${rest}`;
}
function compose(k, j) {
  const t = j.task && task(j.task);
  if (j.type === 'gm' && dept?.sec) return j.key ? j.text : `${j.about || ''}\n\n[Boss]\n${j.text}`;
  if (j.type === 'gm') return `${situation()}\n\n${j.auto ? '[From the office]' : '[User]'}\n${j.text}`;
  if (j.type === 'board') {
    if (dept?.sec) return j.text;
    const did = S.tasks.filter((x) => x.s === 'done').slice(0, 8).map((x) => `- ${x.id} "${x.t}" ${nameOf(x.by)}: ${short(x.reply || '', 200)}`).join('\n') || '- none yet';
    return `${situation()}\nRecently finished:\n${did}\n\n${j.text}`;
  }
  if (j.type === 'chat') return `[User, directly to you]\n${j.text}`;
  if (j.type === 'task') return `[Job ${t.id}] ${t.t}\n${j.text}\n\nPut output files in ${t.id}/. If the output is a program or web page for the user to run, they will press ▶ in the office. Unless told otherwise above, name the entry file main.py, main.mjs or index.html, make it work without arguments (use input to ask for data), do not rely on the network and do not require extra packages.\nWhen you finish, reply with the main result, which files there are, how you checked it, and what is not done.`;
  if (j.type === 'review') return `[Review ${t.id}] ${t.t}\nThe original request:\n${t.spec}\n\n${nameOf(t.by)}'s reply:\n${t.reply || ''}\n\nCheck: ${j.text}\nThe files are in ${t.id}/. Review only; do not change files. Reply with whether it passes, what you actually checked, and any problems you found.`;
  return j.text;
}

const CUT = '[Office] The connection was lost just now. The original message is below. If part of it is already done, carry on from where you stopped instead of starting over, and reply as it asks when you finish.\n\n';
const LOST = () => T`The old conversation could not be resumed, so a new one was opened. It will not remember what was said before.`;
async function runJob(k, j) {
  const p = S.people[k], a = aiOf(k) && { ...aiOf(k), tune: TUNED }; if (!a) throw new Error(T`Its AI cannot be found. Choose another one in Settings.`);
  if (stopped(p.ai, a)) throw new Error(T`${a.label} is turned off in HR. Turn it back on, or choose another one in Settings.`);
  const tag = ['acp', 'local'].includes(a.tool) ? p.ai : a.tool, msg = speak(compose(k, j));
  if (p.sidAi !== tag) Object.assign(p, { sid: null, sidAi: tag, briefed: false });
  if (j.type === 'gm') S.digest = [];
  const want = wantOf(k, j), touch = want && !!(want.model || want.effort || want.lv), t = j.type === 'task' && task(j.task);
  let cut = !!j.sent;
  if (cut) note(k, T`The office was closed partway. Asking it to carry on from where it stopped`);
  for (let drops = 0, gone = 0; ;) {
    let l;
    if (touch) p.turned = true; // if nothing was ever chosen or changed, leave the AI's own setting alone
    try { l = await desk.line(k, a, p.sid, want && { ...want, leave: !p.turned }, S.tunes?.[p.ai]); } catch (e) {
      if (!e.gone || !p.sid || gone++) throw e;
      p.sid = null; note(k, LOST()); continue;
    }
    if (l.sid !== p.sid) Object.assign(p, { sid: l.sid, briefed: false, turned: touch });
    if (TUNED && l.fresh) { learnTune(p.ai, l.first); l.fresh = false; }
    if (t) t.used = l.used ? { model: l.used.label, effort: l.used.effort, lv: want.lv || 0, up: want.up || 0 } : null;
    j.sent = (p.briefed ? '' : brief(k) + '\n\n') + (cut ? CUT : '') + msg;
    p.briefed = true; save(); changed();
    const r = await l.turn(j.sent);
    if (l.warn) { note(k, l.warn); l.warn = ''; }
    if (r.gone && !gone++) { p.sid = null; note(k, LOST()); continue; }
    if (r.lost && !drops++) { cut = true; note(k, T`Lost connection to the AI. Asking it to carry on`); continue; }
    if (r.error) throw new Error(short(r.error, 400));
    if (!r.text) throw new Error(T`It left no answer. Try again.`);
    return plain(r.text);
  }
}

function enqueue(k, job) { (S.queue[k] ||= []).push({ ...job, at: Date.now() }); changed(); pump(); }
function pump() {
  for (const k of Object.keys(S.queue)) {
    const q = S.queue[k];
    if (running[k] || !q.length) continue;
    // chat and meetings go first; queued jobs wait a little longer
    const i = Math.max(0, q[0].sent ? 0 : q.findIndex((j) => j.type !== 'task')), j = q[i];
    if (j.type === 'task' && Object.values(running).filter((x) => x.type === 'task').length >= cfg.maxWorkers) continue;
    q.splice(i, 1); q.unshift(j);
    j.since ||= Date.now();
    running[k] = j;
    const t = j.task && task(j.task);
    if (t && j.type === 'task') { t.s = 'work'; t.since = j.since; }
    const with_ = aiIdOf(k);
    runJob(k, j).then((text) => [text, null], (e) => [null, e.message]).then(([text, err]) => {
      used(with_, err);
      delete running[k]; delete live[k]; entries.clear();
      S.queue[k] = S.queue[k].filter((x) => x !== j);
      try { done[j.type](k, j, text, err); } catch (e) { console.error(e); note('gm', T`Office error: ${e.message}`); }
      if (j.type === 'task' || j.type === 'review') countChanges();
      changed(); pump();
    });
    changed();
  }
}

// ---------- after someone finishes ----------
const done = {
  chat(k, j, text, err) {
    say(k, err ? 'note' : k, err ? T`Not sent: ${err}` : text);
    if (!err) S.digest = [...S.digest, `${nameOf(k)}: the user said "${short(j.text, 80)}", and the answer was "${short(text, 120)}"`].slice(-8);
  },
  task(k, j, text, err) {
    const t = task(j.task);
    // read both marks once and clear them, whatever the outcome: a mark left behind would act on the next attempt
    const to = t.handTo, halted = t.stop; t.handTo = null; t.stop = false;
    if (err && to) { say(k, 'note', T`${t.id} stopped: ${err}`); return passOn(t, k, to, t.reply || ''); }
    if (err && halted) err = T`You stopped it`;
    if (err) { t.s = 'stuck'; t.err = err; say(k, 'note', T`${t.id} stopped: ${err}`); note('gm', T`${nm(k)} stopped while working on ${t.id} “${t.t}”: ${short(err, 120)}`); return; }
    say(k, k, text);
    t.reply = text; t.endAt = Date.now();
    if (to) return passOn(t, k, to, text);
    if (halted) { t.s = 'stuck'; t.err = T`You stopped it`; note('gm', T`${t.id} “${t.t}” was stopped`); return; }
    if (t.direct) { t.s = 'done'; note('gm', T`${nm(k)} finished “${t.t}” (${t.id})`, { see: t.id }); S.digest = [...S.digest, `${t.id} "${t.t}" was assigned to ${nameOf(k)} by the user directly, and is done`].slice(-8); return; }
    t.s = 'check'; t.rev = 'gm';
    note('gm', T`${nm(k)} delivered ${t.id} “${t.t}”. The manager is checking it`, { see: t.id });
    enqueue('gm', { type: 'gm', auto: true, task: t.id, text: delivered(k, t, text) });
  },
  review(k, j, text, err) {
    const t = task(j.task);
    if (err) { note('gm', T`${nm(k)} stopped while reviewing ${t.id}: ${short(err, 120)}`); note(k, T`Review stopped: ${err}`); } else { say(k, k, text); note('gm', T`${nm(k)} finished reviewing ${t.id}`); }
    if (t.direct) { t.s = 'done'; t.rev = null; return; }
    t.rev = 'gm';
    enqueue('gm', { type: 'gm', auto: true, task: t.id, text: err ? `${nameOf(k)} could not review ${t.id}: ${err}\nFind someone else, or look at it yourself and decide.` : `${nameOf(k)}'s review of ${t.id}:\n${text}\nDecide now: return it or accept it.` });
  },
  gm(k, j, text, err) {
    const t = j.task && task(j.task);
    if (dept?.sec) { // the secretary has no assign command: only extract a proposal and wait for the user to press
      if (err) { note('gm', T`The secretary could not reply: ${err}`); if (j.key) process.send?.({ type: 'told', key: j.key, err }, () => {}); return; }
      const { rest, plan } = planOf(text); say('gm', 'gm', rest || plan?.title || text);
      if (plan) S.plan = { ...plan, n: S.planN = (S.planN || 0) + 1 };
      if (j.key) process.send?.({ type: 'told', key: j.key }, () => {});
      return;
    }
    if (err) { note('gm', T`The manager could not reply: ${err}`); went(j.from || t?.from, T`The manager could not reply: ${short(err, 160)}`, true); if (t && t.s === 'check') { t.s = 'stuck'; t.err = T`The work was delivered, but the manager could not check it`; t.gmLeft = true; } return; }
    j.from ||= t?.from;
    const { rest, acts } = parse(text);
    if (rest) say('gm', 'gm', rest);
    const touched = new Set();
    for (const a of acts) { const id = act(a, j); if (id) touched.add(id); }
    if (!j.again) went(j.from, rest);
    // the manager did not accept it, so do not mark it done: leave it for the user to decide
    if (t && t.s === 'check' && t.rev === 'gm' && !touched.has(t.id)) { t.s = 'stuck'; t.rev = null; t.err = T`The manager has not accepted this. See what it said, then reply to it.`; t.gmLeft = true; note('gm', T`${t.id} “${t.t}” was not accepted. Your decision`); }
  },
  board(k, j, text, err) { if (!dept?.sec) note('gm', err ? T`Could not answer in the boardroom: ${short(err, 160)}` : T`Said in the boardroom: ${short(text, 160)}`); process.send?.({ type: 'board', key: j.key, text: text || '', err: err || '' }, () => {}); },
  meet(k, j, text, err) { if (j.n !== S.meet.n) return; say('meet', err ? 'note' : k, err ? T`${nm(k)} could not answer: ${short(err, 120)}` : text); if (S.meet.auto && !meetPending()) api.meet({}); },
  meetsum(k, j, text, err) {
    if (j.n !== S.meet.n) return;
    const { rest, acts } = parse(text), m = S.meet;
    say('meet', err ? 'note' : 'gm', err ? T`Could not sum up: ${err}` : rest || text);
    if (!err) minute('', '', { sum: rest || text });
    adjourn('done');
    if (!m.auto) { if (!err) note('gm', T`Meeting over: “${short(m.topic, 40)}”. The summary is in the meeting room. If you agree, tell me and I will assign the work.`); return; }
    note('gm', err ? T`The department meeting could not be summed up: ${short(err, 160)}` : T`Department meeting over: “${short(m.topic, 40)}”. Minutes saved`);
    if (!err) { if (rest) say('gm', 'gm', rest); for (const a of acts) if (a.op !== 'Hold meeting') act(a, j); }
    went(j.from, err ? T`The department meeting could not be summed up: ${short(err, 160)}` : rest, !!err);
  }
};
// follow-ups handed down by the building: tell it once the manager has dealt with the message, then track jobs that carry the same number
function went(from, said, fail) { const x = from && S.trace?.[from]; if (!x || (S.meet.from === from && meetBusy())) return; Object.assign(x, { st: fail ? 'fail' : 'went', said: said ? said.slice(0, 800) : x.said }); changed(); }
const meetBusy = () => S.meet.step > 0 && (S.meet.step < 3 || meetPending() > 0);
function openMeet(topic, who, more = {}) {
  adjourn('done');
  const n = (S.meet.n || 0) + 1, id = records.next();
  S.meet = { n, step: 1, topic, guests: Object.fromEntries(who.map((k) => [k, true])), extra: [], ...more, rec: { id, title: topic, at: Date.now(), end: 0, state: 'open', by: more.by || 'me', who: [...who, 'gm'].map((k) => ({ id: k, name: nameOf(k) })), log: [], sum: '' } };
  S.log.meet = []; note('meet', T`Round 1: everyone answers alone, without seeing the others`);
  for (const k of who) enqueue(k, { type: 'meet', n, text: `[Meeting round 1] Topic: ${topic}\n${more.about ? `The manager wants to discuss: ${more.about}\n` : ''}Answer on your own, from your area of responsibility: your suggestion, the reasons and the biggest risk. Keep it under 100 words. Do not change files.` });
}
const delivered = (k, t, text) => `${nameOf(k)} delivered ${t.id} "${t.t}":\n${text}\n\nFiles: ${files(t.id).join(', ') || 'none'}\nDecide now: have it reviewed, return it or accept it.`;
function finish(t) { t.s = 'done'; t.rev = null; t.gmLeft = false; t.err = ''; t.endAt = Date.now(); note('gm', T`${t.id} “${t.t}” is done`, { see: t.id }); }

// The secretary's proposal: "<<propose Topic>> Department: what to do <<end>>". A line that starts with a department name begins a new part; other lines continue the previous one
function planOf(text) {
  let plan = null;
  const rest = text.replace(/<<\s*propose\s+([^<>\n]*?)\s*>>([\s\S]*?)(?:<<\s*end\s*>>|$)/i, (_, title, body) => {
    const names = dept.others.map((x) => x.name).sort((a, b) => b.length - a.length), items = [], lost = []; let on = true;
    for (const l of body.split('\n').map((x) => x.replace(/^[-*•\s]+/, '').replace(/\*\*/g, '').trim()).filter(Boolean)) {
      const m = /^["\u201c\u300c]?([^\uff1a:"\u201d\u300d]{1,40})["\u201d\u300d]?[\uff1a:]\s*(.*)$/.exec(l), who = m && m[1].trim(), name = m && names.find((n) => who === n);
      if (name) { on = true; items.push({ name, text: m[2] }); } else if (m && /([\u90e8\u9580\u95e8\u7d44\u7ec4]|dept\.?|department|team)$/i.test(who) && who.split(/\s+/).length < 5) { on = false; lost.push(who); } // looks like a department (in English or Chinese) that does not exist: never let its work slip into another one's part
      else if (on && items.length) items.at(-1).text += '\n' + l;
    }
    if (items.length || lost.length) plan = { title: short(title, 80), lost, items: items.map((x) => ({ name: x.name, text: x.text.trim().slice(0, 4000) })) };
    return '';
  }).replace(/<<[^<>\n]*>>/g, '').replace(/\n{3,}/g, '\n\n').trim();
  return { rest, plan };
}
function parse(text) {
  const acts = [];
  const rest = text
    .replace(/<<\s*(assign|review|return|meeting)\s+([^<>\n]*?)\s*>>([\s\S]*?)(?:<<\s*end\s*>>|(?=<<\s*(?:assign|review|return|accept|meeting)\s)|$)/gi, (_, op, arg, body) => { acts.push({ op: op.toLowerCase(), arg, body: body.trim() }); return ''; })
    .replace(/<<\s*accept\s+(T-\d+)[^<>\n]*>>/gi, (_, id) => { acts.push({ op: 'accept', arg: id, body: '' }); return ''; })
    .replace(/<<\s*end\s*>>/gi, '').replace(/\n{3,}/g, '\n\n').trim();
  return { rest, acts };
}
function act(a, j) {
  if (a.op === 'meeting') {
    const [title, names = ''] = a.arg.split(/[|\uff5c]/).map((x) => x.trim()), who = [...new Set(names.split(/[,\u3001\uff0c]/).map((x) => x.trim()).filter(Boolean).map(byName).filter(Boolean))];
    const why = who.length < 2 ? T`it needs at least two staff` : S.meets ? T`one meeting has already been held this time` : meetBusy() ? T`the meeting room is in use` : '';
    if (why) { note('gm', T`Could not hold the meeting: ${why}`); if (!S.meets) { S.meets = 1; j.again = true; enqueue('gm', { type: 'gm', auto: true, from: j.from, text: `The meeting could not be held: ${why}. Assign the work directly, or answer it yourself.` }); } return null; }
    S.meets = 1; openMeet(title || short(a.body, 40), who, { auto: true, by: 'gm', from: j.from, about: a.body });
    note('gm', T`The manager called ${list(who.map(nm))} to a meeting: “${short(title, 40)}”`);
    return null;
  }
  if (a.op === 'assign') {
    const [who, title, hard] = a.arg.split(/[|\uff5c]/).map((x) => x.trim()), k = byName(who);
    if (!k) { note('gm', T`Could not assign: nobody is called “${who}”`); return null; }
    if (++S.auto > cfg.maxAuto) { note('gm', T`${cfg.maxAuto} jobs have been assigned automatically. Paused so you can look first. Say “continue” to go on.`); return null; }
    const t = give(k, title || short(a.body, 30), a.body || title, 'gm', false, levelOf(hard)); t.from = j.from;
    note('gm', staffBusy(k) && running[k]?.task !== t.id ? T`${nm(k)} has queued ${t.id} “${t.t}”` : T`${nm(k)} has started ${t.id} “${t.t}”`);
    return t.id;
  }
  const id = (a.arg.match(/T-\d+/) || [])[0], t = id && task(id);
  if (!t) { note('gm', T`The manager mentioned ${a.arg}, which was not found`); return null; }
  if (a.op === 'accept') { if (t.s !== 'done') finish(t); return id; }
  if (a.op === 'return') {
    if (t.s !== 'check' && !t.gmLeft) return id;
    t.gmLeft = false; t.err = '';
    if ((t.backs = (t.backs || 0) + 1) > 2) { t.s = 'stuck'; t.err = T`Sent back twice. Your decision`; note('gm', T`${t.id} was sent back twice. Paused for you to decide`); return id; }
    if (TUNED) t.up = (t.up || 0) + 1; // not good enough: raise the effort one level next time
    say(t.by, 'gm', T`Sent back ${t.id}: ${a.body}`); t.s = 'todo'; t.rev = null;
    enqueue(t.by, { type: 'task', task: t.id, text: 'The manager returned this. Change:\n' + a.body });
    note('gm', T`${t.id} went back to ${nm(t.by)} for changes`);
    return id;
  }
  const k = byName(a.arg.replace(id, '').trim());
  if (!k || k === t.by || (t.reviews = (t.reviews || 0) + 1) > 2) { note('gm', T`No suitable reviewer was found for ${t.id}`); return null; }
  review(t, k, a.body, 'gm');
  return id;
}
function give(k, title, text, from, direct, lv) {
  const id = 'T-' + String(S.tn++).padStart(2, '0');
  const t = { id, t: short(title, 40), spec: text, by: k, s: 'todo', direct, at: Date.now(), ...(TUNED && { lv: lv || 2 }) };
  S.tasks.unshift(t);
  fs.mkdirSync(path.join(WORK, id), { recursive: true });
  say(k, from, T`Assigned ${id}: ${text}`);
  enqueue(k, { type: 'task', task: id, text });
  return t;
}
function review(t, k, text, from) {
  t.s = 'check'; t.rev = k; t.gmLeft = false; t.err = '';
  say(k, from, T`Review ${t.id} “${t.t}”${text ? T`: ${text}` : ''}`);
  enqueue(k, { type: 'review', task: t.id, text: text || 'whether the output meets the request, and any mistakes or gaps' });
  note('gm', T`${t.id} went to ${nm(k)} for review`);
}
function passOn(t, from, to, reply) {
  note('gm', T`${nm(from)} handed ${t.id} “${t.t}” to ${nm(to)}`); note(from, T`${t.id} was handed to ${nm(to)}`);
  t.by = to; t.s = 'todo'; t.err = '';
  say(to, from, T`Handover ${t.id} “${t.t}”${reply ? T`: ${short(reply, 200)}` : ''}`);
  enqueue(to, { type: 'task', task: t.id, text: `${nameOf(from)} is handing this over to you. The original request:\n${t.spec}${reply ? `\n\nHow far ${nameOf(from)} got:\n${reply}` : ''}\n\nLook at the files already in ${t.id}/ first.` });
}
function files(id, max = 40) {
  const out = [], dir = path.join(WORK, id);
  const walk = (d, pre) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { if (f.name.startsWith('.') || f.name === 'node_modules' || out.length >= max) continue; if (f.isDirectory()) walk(path.join(d, f.name), pre + f.name + '/'); else out.push(pre + f.name); } };
  try { walk(dir, id + '/'); } catch {}
  return out;
}

// ---------- actions the web page can call ----------
const bad = (m) => { throw Object.assign(new Error(T(m)), { user: true }); };
const need = (v, max, m) => { v = typeof v === 'string' ? v.trim() : ''; if (!v) bad(m); return v.slice(0, max); };
const staff = (k) => (S.order.includes(k) ? k : bad(T`Staff member not found`));
const LOOK = { c: ['teal', 'pink', 'grey', 'orange', 'lilac', 'lime', 'gold'], h: ['square', 'soft', 'round'], top: ['none', 'antenna', 'cap', 'phones', 'bow', 'crown'], eye: ['dot', 'smile', 'big', 'line', 'wink'], tie: ['none', 'tie', 'bowtie', 'scarf'] };
const lookOf = (b) => Object.fromEntries(Object.entries(LOOK).map(([k, v]) => [k, v.includes(b[k]) ? b[k] : v[0]]));
const pickAi = (id) => { const a = typeof id === 'string' && def(id); if (!a) bad(T`Choose an AI.`); const off = offOf(a, id); if (off) bad(T`${a.label} cannot be used right now: ${off}.`); if (cfg.scan && !Object.hasOwn(cfg.ai, id)) (S.myAi ||= {})[id] = a; return id; };
const boss = () => { if (!aiOf('gm')) bad(T`Choose the manager’s AI first: click the manager, then Settings.`); };
const asking = {};
// The chosen model and effort. Changing AI starts over; only options that AI reported are accepted
function tuneOf(b, old, boss) {
  if (!TUNED) return {};
  const same = old && old.ai === b.ai, know = S.tunes?.[b.ai], models = know?.models.map((x) => x.id) || [], efforts = [...(know?.efforts || []), ...(know?.models || []).flatMap((x) => x.efforts)];
  const x = { model: '', hard: '', cap: '', effort: boss ? '' : 'auto' }; if (same) for (const n of Object.keys(x)) x[n] = old[n] ?? x[n];
  const fine = { model: models, hard: models, effort: boss ? efforts : ['auto', ...efforts], cap: RANK };
  for (const n of Object.keys(fine)) { const v = b[n]; if (v === undefined || v === x[n]) continue; if (typeof v !== 'string' || (v && !fine[n].includes(v))) bad(T`That model or effort is not available. Choose again.`); x[n] = v; }
  return x;
}
const sameTune = (a, b) => ['model', 'hard', 'cap'].every((n) => (a[n] || '') === (b[n] || '')) && (a.effort ?? '') === (b.effort ?? '');
const api = {
  look,
  // which models and efforts this AI offers. The answer is remembered for a day
  async tune({ ai, again }) {
    const a = typeof ai === 'string' && def(ai); if (!TUNED || !a) bad(T`Choose an AI.`);
    const off = offOf(a, ai); if (off) bad(T`${a.label} cannot be used right now: ${off}.`);
    const had = S.tunes?.[ai]; if (had && (had.none || had.models.length) && !again && Date.now() - had.at < DAY) return { tune: had };
    try { return { tune: await (asking[ai] ||= desk.probe({ ...a, tune: true }).then((x) => learnTune(ai, x)).finally(() => delete asking[ai])) }; } catch (e) { bad(T`Could not ask ${a.label} which models and effort levels it has: ${short(e.message, 300)}`); }
  },
  lang({ lang }) { if (dept || !cfg.scan || !['en', 'zh-Hant', 'zh-Hans'].includes(lang)) bad(T`That language is not available.`); S.lang = setLang(lang); return look(); },
  // show: for work handed down by the building, the user sees the short version and the AI gets the one with instructions
  say({ room, text, from, about, show }) {
    text = need(text, 12000, T`Write your message first`);
    if (dept?.sec) { if (!aiOf('gm')) bad(T`No AI chosen for the secretary.`); S.plan = null; say('gm', 'me', text); enqueue('gm', { type: 'gm', text, about: typeof about === 'string' ? about : '' }); return; }
    if (room === 'meet') { if (S.meet.rec?.end) bad(T`This meeting is over. Start a new one to discuss more.`); say('meet', 'me', text); S.meet.extra.push(text); return; }
    if (room === 'gm') {
      boss(); S.auto = 0; S.meets = 0; from = typeof from === 'string' && /^[MH]-\d{2,6}$/.test(from) ? from : undefined;
      if (from) { S.trace = Object.fromEntries(Object.entries({ ...S.trace, [from]: { st: 'new', said: '' } }).slice(-20)); }
      say('gm', 'me', from && typeof show === 'string' && show ? show.slice(0, 12000) : text); enqueue('gm', { type: 'gm', text, from }); return;
    }
    staff(room); say(room, 'me', text); enqueue(room, { type: 'chat', text });
  },
  job({ to, text, lv }) {
    text = need(text, 12000, T`Say what needs doing first`);
    if (to === 'gm') return api.say({ room: 'gm', text });
    const t = give(staff(to), text, text, 'me', true, [1, 2, 3].includes(lv) ? lv : 2);
    note('gm', T`You assigned ${t.id} “${t.t}” directly to ${nm(to)}`);
  },
  staff(b) {
    if (b.id === 'gm') {
      const p = S.people.gm;
      if (!cfg.gm && b.ai !== p.ai) { if (staffBusy('gm')) bad(dept?.sec ? T`The secretary is busy. Change it after the reply.` : T`The manager is busy. Change it after the reply.`); p.ai = pickAi(b.ai); for (const n of ['model', 'effort', 'hard', 'cap']) delete p[n]; note('gm', dept?.sec ? T`The secretary now uses ${labelOf(p.ai)}` : T`The manager now uses ${labelOf(p.ai)}`); }
      Object.assign(p, lookOf(b), !cfg.gm && tuneOf(b, p, true)); return { id: 'gm' };
    }
    const name = need(b.name, 12, T`Enter a name.`), role = need(b.role, 60, T`Say what this person does, so the manager knows what to assign.`);
    if (/[<>|\uff5c\n]/.test(name)) bad(T`Names cannot contain < > or |`);
    if (S.order.some((k) => k !== b.id && S.people[k].name === name)) bad(T`Someone is already called “${name}”. Choose another name.`);
    if (!b.id || S.people[staff(b.id)].ai !== b.ai) pickAi(b.ai);
    if (b.id) {
      const p = S.people[staff(b.id)], old = { ...p, ...(TUNED && { effort: effortOf(b.id) }) }, tune = tuneOf(b, p, false);
      Object.assign(p, { name, role, ai: b.ai, ...lookOf(b), ...tune });
      if (TUNED && old.ai === p.ai && !sameTune(old, p)) note(b.id, T`Model and effort updated. They apply from the next job.`);
      if (old.name !== name || old.role !== role) p.briefed = false;
      if (old.name !== name || old.role !== role || old.ai !== p.ai) { const m = T`${old.name === name ? name : T`${old.name} is now called ${name}`}, using ${labelOf(p.ai)}, does: ${role}`; note(b.id, T`Settings updated: ${m}`); note('gm', m); }
      return { id: b.id };
    }
    if (S.order.length >= 12) bad(T`The office is full with 12 staff.`);
    const tune = tuneOf(b, null, false), id = 'e' + S.n++;
    S.people[id] = { name, role, ai: b.ai, ...lookOf(b), ...tune }; S.order.push(id); S.log[id] = [];
    note(id, T`${name} has joined, using ${labelOf(b.ai)}. The first message or job will connect to its AI.`);
    note('gm', T`${name} joined. Does: ${role}`);
    return { id };
  },
  leave({ id }) {
    staff(id);
    if (staffBusy(id) || S.tasks.some((t) => t.s !== 'done' && t.s !== 'stuck' && (t.by === id || t.rev === id))) bad(T`There is still unfinished work. Remove this person after it is done.`);
    S.order = S.order.filter((k) => k !== id); delete S.meet.guests[id]; desk.close(id);
    note('gm', T`${S.people[id].name} has left the office`);
  },
  meet({ topic, guests }) {
    const m = S.meet;
    if (meetPending()) bad(T`Wait until everyone has answered.`);
    if (m.step === 0) {
      const who = S.order.filter((k) => guests && guests[k]);
      boss(); topic = need(topic, 2000, T`Write a topic first.`);
      if (who.length < 2) bad(T`Choose at least two staff to attend.`);
      return openMeet(topic, who);
    }
    const who = S.order.filter((k) => m.guests[k]), words = S.log.meet.filter((x) => x.by !== 'note').map((x) => `${x.by === 'me' ? 'User' : nameOf(x.by)}: ${x.text}`).join('\n\n');
    if (m.step === 1) {
      m.step = 2; note('meet', T`Round 2: respond after reading the others’ answers`);
      for (const k of who) enqueue(k, { type: 'meet', n: m.n, text: `[Meeting round 2] Topic: ${m.topic}\nThese are everyone's answers from round 1:\n\n${words}\n\nRespond to the others: where you agree, where you disagree and why, and your final suggestion. Keep it under 100 words. Do not change files.` });
    } else if (m.step === 2) {
      m.step = 3; note('meet', T`The manager’s summary`, { sum: true });
      enqueue('gm', { type: 'meetsum', n: m.n, from: m.from, text: `[Meeting summary] Topic: ${m.topic}\nPresent: ${who.map(nameOf).join(', ')}\n\n${words}\n\nSum up: what was agreed, what was not, what needs checking, and what you suggest. Keep it under 120 words. ${m.auto ? 'After the summary, assign the work with the commands; there is no need to wait for the user.' : 'Do not assign work this time; wait for the user to agree.'}` });
    } else { adjourn('done'); S.meet = { n: m.n, step: 0, topic: '', guests: m.guests, extra: [] }; S.log.meet = []; }
    changed();
  },
  async task({ id, action, to, lv }) {
    const t = task(id) || bad(T`Job not found`), k = t.by, on = running[k] && running[k].task === id && running[k].type === 'task';
    const reached = () => desk.busy(k), steer = (m) => { if (!desk.steer(k, m)) bad(T`It has just stopped. Check again in a few seconds.`); };
    const mark = async (now, m) => { const was = { stop: t.stop, handTo: t.handTo }; Object.assign(t, { stop: false, handTo: null }, now); try { await steer(m); } catch (e) { Object.assign(t, was); throw e; } }; // the last choice counts
    const unqueue = () => { S.queue[k] = (S.queue[k] || []).filter((j) => j.task !== id || j === running[k]); };
    if (action === 'stop') {
      if (on) { if (!reached()) bad(T`It has just started. Try again in a few seconds.`); note(k, T`Asking it to stop ${id}`); await mark({ stop: true }, `[Office] The user stopped ${id}. Stop now, change no more files, and say in one or two sentences how far you got.`); } else if (t.s === 'todo') { unqueue(); t.s = 'stuck'; t.err = T`You stopped it`; }
    } else if (action === 'hand') {
      staff(to); if (to === k) bad(T`It is already working on this.`);
      if (on) { if (!reached()) bad(T`It has just started. Try again in a few seconds.`); note(k, T`Asking it to stop so ${id} can go to ${nm(to)}`); await mark({ handTo: to }, `[Office] ${id} is going to ${nameOf(to)}. Stop now, change no more files, and say in a few sentences how far you got, which files there are and what is not done.`); } else if (t.s === 'todo' || t.s === 'stuck') { unqueue(); passOn(t, k, to, t.reply || ''); } else bad(T`This job cannot be handed over right now.`);
    } else if (action === 'retry') {
      if (t.s !== 'stuck') bad(T`This job is not stuck.`);
      t.err = ''; t.backs = 0;
      if (t.gmLeft) { t.gmLeft = false; t.s = 'check'; t.rev = 'gm'; enqueue('gm', { type: 'gm', auto: true, task: id, text: delivered(k, t, t.reply) }); return; }
      t.s = 'todo'; note(k, T`Trying ${id} again`);
      enqueue(k, { type: 'task', task: id, text: `Carry on with this job. The original request:\n${t.spec}\n\nLook at the files already in ${id}/ and at how far you got before.` });
    } else if (action === 'review') {
      if (t.s !== 'done') bad(T`Only finished work can be reviewed.`);
      if (!to) bad(T`Reload the page, then choose a reviewer.`);
      staff(to); if (to === k) bad(T`Nobody can review their own work. Choose someone else.`);
      t.direct = true; review(t, to, '', 'me');
    } else if (action === 'level') {
      if (!TUNED || ![1, 2, 3].includes(lv)) bad(T`Invalid request.`);
      if (!['todo', 'stuck'].includes(t.s) || on) bad(T`You can change the difficulty only before a job starts or when it is stuck.`);
      t.lv = lv; t.up = 0;
    } else if (action === 'folder') execFile('open', [path.join(WORK, task(id).id)]);
    changed();
  },
  async run({ id, p, args }) {
    const f = resultFile(id, p), t = task(id);
    if (!play.playable(p)) bad(T`This kind of file cannot be run.`);
    if (!Array.isArray(args) || args.length > 10 || args.some((a) => typeof a !== 'string' || a.length > 2000 || a.includes('\0'))) bad(T`The values entered are not valid.`);
    if (/\.html?$/i.test(p)) return play.openPage(id, p);
    return play.start(path.join(fs.realpathSync(WORK), id), id, path.relative(path.join(fs.realpathSync(WORK), id), f), args, (t.reply || '') + '\n' + t.spec, bad);
  },
  async type({ k, text }) { if (typeof text !== 'string' || text.length > 5000) bad(T`Too much text.`); await play.type(k, text, bad); },
  halt({ k }) { play.stop(k); },
  // The user pressed Allow or Deny in the office. askId must match what is pending now, so a late press can never approve something else
  answer({ who, ask, ok }) {
    if (!Object.hasOwn(S.people, who) || typeof ask !== 'string' || typeof ok !== 'boolean') bad(T`Invalid request.`);
    const text = desk.answer(who, ask, ok);
    if (text == null) bad(T`That request has passed. Check what is waiting now.`);
    note(who, (ok ? T`You allowed: ` : T`You denied: `) + short(text, 200));
  },
};

// ---------- viewing output: read only, and only the job's own folder ----------
const PICS = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const MAX_TEXT = 400000, MAX_FILES = 200;
function resultFile(id, p) {
  const gone = T`File not found. It may have been renamed or moved.`;
  if (!task(id) || !p || p.includes('\0') || p.split('/').some((x) => !x || x.startsWith('.'))) bad(gone);
  const root = path.join(fs.realpathSync(WORK), id);
  let f; try { f = fs.realpathSync(path.join(root, p)); if (!fs.statSync(f).isFile()) f = ''; } catch { f = ''; }
  if (!f.startsWith(root + path.sep)) bad(gone); // links that lead elsewhere are refused
  return f;
}
const reads = {
  minutes(q) { const r = records.get(q.get('id')); return r || bad(T`Those minutes were not found.`); },
  run: (q) => play.look(q.get('k'), bad),
  files(q) {
    const id = q.get('id'); if (!task(id)) bad(T`Job not found`);
    const all = files(id, MAX_FILES);
    return { play: entryNow(id), full: all.length >= MAX_FILES, files: all.flatMap((p) => { try { const x = fs.lstatSync(path.join(WORK, p)); return x.isFile() ? [{ p: p.slice(id.length + 1), size: x.size, at: x.mtimeMs }] : []; } catch { return []; } }) };
  },
  file(q) {
    const f = resultFile(q.get('id'), q.get('p')), x = fs.statSync(f), base = { size: x.size, at: x.mtimeMs };
    if (PICS[path.extname(f).toLowerCase()]) return { ...base, kind: 'pic' };
    const b = Buffer.alloc(Math.min(x.size, MAX_TEXT)), fd = fs.openSync(f, 'r');
    try { fs.readSync(fd, b, 0, b.length, 0); } finally { fs.closeSync(fd); }
    if (b.includes(0)) return { ...base, kind: 'other' };
    const cut = x.size > b.length, text = b.toString('utf8');
    return { ...base, kind: 'text', cut, text: cut ? text.replace(/\uFFFD+$/, '') : text };
  }
};

// ---------- web page ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const HOSTS = new Set(['127.0.0.1', 'localhost'].map((h) => `${h}:${SOCKET ? process.env.OFFICE_DOOR : PORT}`));
const server = http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json; charset=utf-8', csp = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'") => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': csp }); res.end(body); };
  // accepts requests from this page on this computer only; other websites cannot call it
  if (!HOSTS.has(req.headers.host)) return send(403, '{}');
  if (req.url.startsWith('/play/')) return play.servePage(req, res, new URL(req.url, 'http://x').pathname, resultFile);
  const o = req.headers.origin;
  if (o && !HOSTS.has(o.replace(/^http:\/\//, ''))) return send(403, '{}');
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/' && !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return send(403, '{}');
  if (req.method === 'GET' && url.pathname === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    res.write('data: ' + JSON.stringify(view()) + '\n\n'); clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    const fn = Object.hasOwn(api, url.pathname.slice(5)) && api[url.pathname.slice(5)];
    if (!fn || !/^application\/json/.test(req.headers['content-type'] || '')) return send(404, '{}');
    const parts = []; let size = 0; // collect everything before decoding, so that a character is never split in the middle
    for await (const c of req) { parts.push(c); if ((size += c.length) > 6e5) return send(413, '{}'); }
    const raw = Buffer.concat(parts).toString('utf8');
    try { const r = await fn(JSON.parse(raw)); changed(); send(200, JSON.stringify({ ok: true, ...r })); } catch (e) { if (!e.user) console.error(e); send(e.user ? 400 : 500, JSON.stringify({ error: e.user ? e.message : T`Office error: ${e.message}` })); }
    return;
  }
  if (req.method === 'GET' && /^\/(api|out)\//.test(url.pathname)) {
    try {
      if (url.pathname.startsWith('/out/')) {
        const [id, ...p] = url.pathname.slice(5).split('/').map(decodeURIComponent), f = resultFile(id, p.join('/')), type = PICS[path.extname(f).toLowerCase()];
        if (!type || fs.statSync(f).size > 30e6) return send(404, '{}');
        return send(200, fs.readFileSync(f), type, "default-src 'none'; style-src 'unsafe-inline'; sandbox"); // a picture that contains a program cannot run it
      }
      if (url.pathname === '/api/minutes' && url.searchParams.get('as') === 'text') { const r = reads.minutes(url.searchParams); res.setHeader('content-disposition', `attachment; filename="${r.id}.md"`); return send(200, asText(r, dept ? dept.name : T`AgentTower Office`, langNow()), 'text/markdown; charset=utf-8'); }
      const fn = Object.hasOwn(reads, url.pathname.slice(5)) && reads[url.pathname.slice(5)];
      return fn ? send(200, JSON.stringify(fn(url.searchParams))) : send(404, '{}');
    } catch (e) { return send(e.user ? 400 : 404, JSON.stringify({ error: e.user ? e.message : T`Cannot show this file` })); }
  }
  const f = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (req.method !== 'GET' || !/^[\w.-]+$/.test(f) || !TYPES[path.extname(f)]) return send(404, '{}');
  fs.readFile(path.join(APP, 'public', f), (e, d) => (e ? send(404, '{}') : send(200, f.endsWith('.html') && langNow() ? d.toString().replace('<html lang="en">', `<html lang="${langNow()}">`).replace('<title>AgentTower Office<', () => `<title>${T`AgentTower Office`}<`) : d, TYPES[path.extname(f)])));
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? T`The office is already open: http://127.0.0.1:${PORT}` : e.message); process.exit(1); });
const opened = () => { if (!SOCKET) console.log(T`AgentTower Office: http://127.0.0.1:${PORT}`); countChanges(); look().catch(console.error).finally(() => { pump(); process.send?.({ type: 'ready' }); report(); }); };
if (SOCKET) { fs.rmSync(SOCKET, { force: true }); server.listen(SOCKET, opened); } else server.listen(PORT, '127.0.0.1', opened);
let leaving = false;
const leave = () => { if (leaving) return; leaving = true; save(); try { desk.quit(); } catch {} try { play.quit(); } catch {} process.exit(0); };
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, leave);
if (dept && process.send) {
  process.on('disconnect', leave); // the building is gone, so a department does not stay on by itself
  process.on('message', (m) => {
    if (m.type === 'board') { if (aiOf('gm')) enqueue('gm', { type: 'board', key: m.key, text: m.text }); else process.send({ type: 'board', key: m.key, text: '', err: T`no AI chosen for the manager` }); }
    if (m.type === 'told') enqueue('gm', { type: 'gm', auto: true, key: m.key, text: m.text }); // a department finished: ask the secretary to report once
    if (m.type === 'note') note('gm', m.text);
    if (m.type === 'plan') { S.plan = null; changed(); }
    if (m.type === 'look') look().catch(console.error);
    if (m.type === 'dept') { const was = langNow(), same = ['name', 'duty', 'rules'].every((x) => dept[x] === m.dept[x]) && dept.project?.name === m.dept.project?.name; dept = m.dept; if (setLang(dept.lang) !== was) look().catch(console.error); if (!same) { deptRules(); for (const p of Object.values(S.people)) p.briefed = false; note('gm', T`Department settings updated`); } countChanges(); changed(); }
  });
}
try { play.tidy(); } catch {}
