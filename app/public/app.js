import { render } from './dc.js';
import { shape, isProse, bytes, firstOf, playable } from './show.js';
import { COLORS, PARTS, STATUS, EFFORT, LEVELS, lookOf, draw, since, clock, ago } from './bots.js';
import { rowOf, pageOf } from './book.js';
import { t as T, tn, list, langNow, setLang, translate, LANGS } from './lang.js';

const GOOD = { codex: T`Coding, fixing, testing`, claude: T`Planning, review, hard problems`, gemini: T`Research, writing, interfaces`, grok: T`Parallel coding, backup` };
// column 8 (7) of the colour sheet is reserved for the boardroom
const MEET = { name: T`Meeting room`, role: T`Two rounds at most, to save quota`, ...draw({ c: 'gold', h: 'soft', top: 'none', eye: 'dot', tie: 'none' }, 7) };
const TASK_FACE = { name: T`Assign`, role: T`Pick someone, or let the manager decide`, ...draw({ c: 'gold', h: 'soft', top: 'antenna', eye: 'dot', tie: 'tie' }) };
const EMPTY = { id: null, name: '', role: '', ai: '', c: 'orange', h: 'soft', top: 'antenna', eye: 'dot', tie: 'none', tab: 'info', err: '', confirm: false, model: '', effort: 'auto', hard: '', cap: '' };
const eff = (e) => EFFORT[e] || e, LVS = Object.entries(LEVELS).map(([id, label]) => ({ id, label }));
class Office {
  constructor(srv) {
    this.srv = srv; // real data from the server
    this.state = { view: 'office', who: 'gm', drafts: {}, form: EMPTY, back: 'gm', job: '', jobLv: '2', to: 'gm', jobErr: '', tunes: {}, hand: false, ask: '', alarm: '', myTopic: '', myGuests: null, out: null, rec: null };
    this.listRef = (el) => { this.list = el; this.stick = true; el.addEventListener('scroll', () => { this.stick = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }); };
    this.panelRef = (el) => { this.panel = el; };
    this.termRef = (el) => { this.term = el; this.follow = true; el.addEventListener('scroll', () => { this.follow = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }); };
    this.focusRef = (el) => requestAnimationFrame(() => el.isConnected && el.focus({ preventScroll: true }));
    this.frameRef = (el) => { this.frame = el; el.addEventListener('load', () => el.focus({ preventScroll: true })); };
  }
  // this page's own state (text being typed, who is selected) merged with the server's data
  merged() {
    const v = this.srv, m = v.meet, ui = this.state;
    const first = Object.fromEntries(v.order.slice(0, 3).map((k) => [k, true]));
    return { ...ui, order: v.order, people: v.people, tasks: v.tasks, log: v.log, down: v.down, srvAis: v.ais, missing: v.missing || [], pub: !!v.open, pending: m.pending, step: m.step, draft: ui.drafts[ui.who] || '',
      topic: m.step ? m.topic : ui.myTopic, guests: m.step ? m.guests : ui.myGuests || first };
  }
  setState(f) { this.state = { ...this.state, ...(typeof f === 'function' ? f(this.state) : f) }; this.draw(); }
  draw() { if (!this.due) { this.due = true; queueMicrotask(() => { this.due = false; this.paint(); }); } }
  paint() {
    if (!['gm', 'meet', 'form', 'task'].includes(this.state.who) && !this.srv.order.includes(this.state.who)) this.state.who = 'gm';
    const st = this.merged(), log = st.log[st.who], key = st.who + ':' + (log ? log.length : 0), moved = this.seen !== key, room = this.room !== st.who;
    const vals = this.renderVals();
    render(document.getElementById('page'), document.getElementById('root'), vals);
    document.title = (vals.hasWait ? T`(Needs you) ` : '') + (this.srv.dept ? this.srv.dept.name : T`AgentTower Office`);
    if (this.list && (room || (moved && (this.stick || (log && log.length && log[log.length - 1].by === 'me'))))) { this.list.scrollTop = this.list.scrollHeight; this.stick = true; }
    this.seen = key; this.room = st.who;
    if (this.term && this.term.isConnected && this.follow) this.term.scrollTop = this.term.scrollHeight; // do not pull the user back down after they scroll up to read
  }
  async call(name, body) {
    try {
      const r = await fetch('api/' + name, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json();
      if (!r.ok) throw new Error(d.error || T`The office did not respond`);
      this.setState({ alarm: '' });
      return d;
    } catch (e) { const m = e instanceof TypeError ? T`Cannot reach the office server. Start it again.` : e.message; if (!['staff', 'job', 'run', 'tune'].includes(name)) this.setState({ alarm: m }); return { error: m }; }
  }
  // ---------- minutes ----------
  sign(id) { return JSON.stringify((this.srv.minutes || []).find((x) => x.id === id) || ''); }
  async record(id, keep) {
    const sign = this.sign(id); this.setState((st) => ({ rec: { id, sign, data: keep ? st.rec.data : null, err: '' } }));
    const d = await this.read('minutes', { id });
    if (this.state.rec && this.state.rec.id === id) this.setState((st) => ({ rec: { ...st.rec, data: d.error ? st.rec.data : d, err: d.error || '' } }));
    if (!keep) document.querySelector('main').scrollTop = 0;
  }
  bookVals(st) {
    const all = this.srv.minutes || [], r = st.rec, face = (k) => (st.people[k] ? draw(st.people[k]) : {}), running = st.step && !this.srv.meet.ended ? this.srv.meet.rec : '';
    return {
      isList: !r, isOne: !!r, err: r && r.err, loading: !!r && !r.data && !r.err, back: () => this.setState({ rec: null }), one: r && r.data && pageOf(r.data, this.srv.dept ? this.srv.dept.name : T`Meeting room`, face, 'api/minutes?' + new URLSearchParams({ id: r.id, as: 'text' })),
      rows: all.filter((x) => x.id !== running).map((x) => ({ ...rowOf(x, ''), go: () => this.record(x.id) })), some: all.some((x) => x.id !== running)
    };
  }
  async language(lang) { await this.call('lang', { lang }); this.draw(); }
  // ---------- viewing output ----------
  async read(name, q) {
    try { const r = await fetch('api/' + name + '?' + new URLSearchParams(q)), d = await r.json(); return r.ok ? d : { error: d.error || T`Cannot show the output` }; } catch { return { cut: true, error: T`Cannot reach the office server. Start it again.` }; }
  }
  setOut(patch) { this.setState((st) => ({ out: { ...st.out, ...patch } })); }
  stamp(id) { const t = this.srv.tasks.find((x) => x.id === id); return t ? t.s + (t.endAt || '') : ''; }
  async showOut(id, keep, play) {
    const st = this.state, same = st.view === 'files' && st.out.id === id, turn = keep ? this.outN : (this.outN = (this.outN || 0) + 1);
    if (!keep) {
      this.setState({ view: 'files', out: { id, p: '', files: null, doc: null, raw: false, err: '', copied: '', back: st.view === 'files' ? st.out.back : st.view } });
      const main = document.querySelector('main'); main.scrollTop = 0; if (window.innerWidth < 1020) main.scrollIntoView({ block: 'start' });
    } else if (!same) return;
    this.outAt = this.stamp(id);
    const r = await this.read('files', { id });
    if (this.state.view !== 'files' || this.state.out.id !== id || turn !== this.outN) return; // something else was pressed in the meantime
    if (r.error) return this.setOut({ err: r.error, files: [] });
    this.setOut({ files: r.files, full: r.full, entry: r.play, err: '' });
    if (play && r.play) return this.playFile(r.play);
    const old = r.files.find((x) => x.p === this.state.out.p), go = old || firstOf(r.files);
    if (go) this.pickOut(go.p, !!old); else this.setOut({ doc: null, p: '' });
  }
  async pickOut(p, keep) {
    const id = this.state.out.id;
    this.setOut(keep ? { p } : { p, doc: null, run: null, raw: false, err: '', copied: '' });
    const d = await this.read('file', { id, p }), o = this.state.out;
    if (o.id !== id || o.p !== p) return; // another one was pressed while waiting
    if (d.error) return this.setOut({ err: d.error, doc: null });
    this.setOut({ err: '', doc: { ...d, rich: d.kind === 'text' ? shape(p, d.text) : null } });
  }
  async copyOut() {
    const text = this.state.out.doc.text;
    let ok = await navigator.clipboard.writeText(text).then(() => true, () => false);
    if (!ok) { // fall back to the old way when the browser refuses to copy
      const box = document.createElement('textarea'), was = document.activeElement;
      box.value = text; box.style.cssText = 'position:fixed;opacity:0'; document.body.append(box); box.select();
      ok = document.execCommand('copy'); box.remove(); if (was) was.focus();
    }
    this.setOut({ copied: ok ? T`Copied` : T`Not copied` }); clearTimeout(this.copyT); this.copyT = setTimeout(() => this.setOut({ copied: '' }), 2000);
  }
  // ---------- Run: programs run in the server's sandbox, web pages open in an isolated frame ----------
  playFile(p) { this.pickOut(p); return this.startRun(); }
  running(n) { const r = this.state.view === 'files' && this.state.out && this.state.out.run; return r && r.n === n ? r : null; }
  setRun(n, patch) { if (this.running(n)) this.setOut({ run: { ...this.state.out.run, ...patch } }); }
  sig(files) { return (files || []).map((x) => x.p + x.at).join(); }
  async startRun(args = [], eg = false) {
    const { id, p, files, run: old } = this.state.out, n = this.runN = (this.runN || 0) + 1, keep = old && old.p === p ? old : { names: [], vals: [], free: false, help: '' };
    this.follow = true;
    this.setOut({ run: { n, p, sig: this.sig(files), state: 'run', out: '', t0: Date.now(), line: '', names: keep.names, vals: keep.vals, free: keep.free, help: keep.help, used: args, eg, says: [], warns: [], nets: [] } });
    const r = await this.call('run', { id, p, args });
    if (r.error) return this.setRun(n, { state: 'done', fail: r.error });
    if (r.url) return this.setRun(n, { state: 'page', url: r.url });
    this.setRun(n, { k: r.k });
    if (!this.running(n) || this.running(n).off) this.call('halt', { k: r.k }); // stopped, or another run started, while waiting
    for (;;) {
      const v = await this.read('run', { k: r.k }), now = this.running(n);
      if (!now) return this.call('halt', { k: r.k }); // do not leave it running; if it was already replaced, the server ignores this
      if (v.cut) { this.setRun(n, { lost: true }); await new Promise((ok) => setTimeout(ok, 1500)); continue; } // not being able to check does not mean it stopped
      if (v.error) return this.setRun(n, { state: 'done', lost: false, fail: v.error });
      if (v.state !== 'run' && v.ask.length && !args.length && !now.off) { // the program needs input: if there is an example, run that first
        const free = v.ask[0] === '*';
        this.setRun(n, { state: 'ask', free, help: v.out, names: free ? [T`Values to enter (see usage below, separated by spaces)`] : v.ask, vals: v.eg || v.ask.map(() => '') });
        if (v.eg) this.startRun(v.eg, true);
        return;
      }
      this.setRun(n, { lost: false, state: v.state, out: v.out, code: v.code, why: v.why, made: v.made, gone: v.gone, kept: v.kept });
      if (v.state !== 'run') return;
      await new Promise((ok) => setTimeout(ok, 200));
    }
  }
  async haltRun() {
    const r = this.state.out.run; this.setRun(r.n, { off: true });
    if (r.k && (await this.call('halt', { k: r.k })).error) this.setRun(r.n, { off: false });
  }
  // run again with what is in the boxes; free input is split on spaces and quotes
  rerun() {
    const r = this.state.out.run; if (r.state === 'run') return;
    this.startRun(!r.names.length ? [] : r.free ? [...r.vals[0].matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((x) => x[1] ?? x[2] ?? x[3]) : r.vals);
  }
  async typeRun() {
    const r = this.state.out.run, text = r.line; if (r.sending || !r.k) return; this.setRun(r.n, { sending: true, says: [] });
    const x = await this.call('type', { k: r.k, text }), c = this.running(r.n); if (!c) return;
    if (x.error) { this.setState({ alarm: '' }); this.setRun(r.n, { sending: false, says: [x.error] }); } // give the text back if it could not be sent
    else this.setRun(r.n, { sending: false, line: c.line === text ? '' : c.line });
  }
  heard(kind, text) { // whatever the page in the isolated frame says is treated as plain text
    const r = this.state.out && this.state.out.run; if (!r || r.state !== 'page') return;
    if (kind === 'say') return this.setRun(r.n, { says: [T`The page says: ${text}`] });
    if (kind === 'blocked') { let host = text; try { host = new URL(text).host || text; } catch {} return this.setRun(r.n, { nets: [...new Set([...r.nets, host === location.host ? T`the office itself` : host])].slice(0, 4) }); }
    const line = kind === 'lost' ? T`The page could not open its own file “${text}”. Ask the staff member to put everything in one file.` : kind === 'error' ? T`Page error: ${text}` : '';
    if (line && !r.warns.includes(line)) this.setRun(r.n, { warns: [...r.warns, line].slice(0, 3) });
  }
  runVals(o) {
    const r = o.run; if (!r) return { hasRun: false };
    const live = r.state === 'run', bad = r.state === 'done' && !!(r.fail || r.code !== 0 || r.why), text = r.out || '', enter = (f) => (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); f(); } };
    const gap = (/No module named '([\w.]+)'/.exec(text) || /Cannot find (?:package|module) '([^']+)'/.exec(text) || [])[1];
    const why = !bad ? '' : r.fail || (r.why === 'time' ? T`It ran too long and was stopped.` : r.why === 'stop' ? T`You stopped it.` : r.why === 'big' ? T`It printed too much and was stopped.` : /No module named '_?tkinter'|TclError|pygame\.error/.test(text) || r.code === 'SIGABRT' ? T`This looks like a program that opens its own window, which cannot run here. Ask for a web page instead.` : gap ? (/^[./]/.test(gap) ? T`It could not find its own file “${gap}”. Ask the staff member to add it.` : T`The package “${gap}” is missing, so it cannot run here. Ask for a version that does not need it.`) : /Operation not permitted|EPERM|nodename nor servname|ENOTFOUND/.test(text) ? T`It tried to go online or reach other files. That was blocked.` : text.trim() ? T`The program failed. The reason is above. You can pass it on to the staff member.` : T`The program stopped without a reason (${r.code}).`);
    const used = r.used.join(' '), dirty = r.names.length > 0 && !r.free && r.state === 'done' && r.vals.join('\n') !== r.used.join('\n'), stale = r.state !== 'run' && r.sig !== this.sig(o.files);
    const help = (r.help || '').trim(), notes = [
      stale ? T`The file has changed since. This is the older result, so run it again.` : '',
      r.lost ? T`Cannot check the run right now. Reconnecting.` : '', why, r.state === 'done' && !bad && !text.trim() ? T`The program finished without showing anything.` : '',
      r.state !== 'done' ? '' : dirty ? T`The values changed. The result above still uses “${used}”. Press Run to update it.` : r.eg ? T`This used the example “${used}”. Change it and run again if you like.` : '',
      r.made === null ? T`Cannot tell whether it made any files.` : r.made && r.made.length ? T`It made these files: ${list(r.made)}. Files from a trial run are not kept.` : '', r.kept ? T`The trial copy could not be cleaned up yet. The next run will try again.` : '', ...r.says];
    const warns = [...(stale ? [notes[0]] : []), ...(r.nets.length ? [T`This page tried to reach other sites (${list(r.nets)}). That was blocked, so something may be missing.`] : []), ...r.warns, ...r.says], isPage = r.state === 'page';
    return {
      hasRun: true, runHead: live ? (r.off ? T`Stopping ` : T`Running `) + r.p : r.state === 'ask' ? T`It needs some values from you` : isPage ? T`Opened ${r.p}` : bad ? T`Stopped before finishing` : T`${r.p} finished`, runInk: bad ? '#8F1F0E' : '#17212B',
      canHalt: live && !r.off, idle: !live, again: () => this.rerun(), againLabel: r.names.length ? T`▶︎ Run` : T`▶︎ Run again`, halt: () => this.haltRun(), closeRun: () => this.setOut({ run: null }),
      hasNames: r.names.length > 0, names: r.names.map((name, i) => ({ name, value: r.vals[i] || '', ref: i ? () => {} : this.focusRef, set: (e) => this.setRun(r.n, { vals: this.state.out.run.vals.map((x, j) => (j === i ? e.target.value : x)) }), key: enter(() => this.rerun()) })),
      help: r.names.length && (r.free || help.split('\n').length > 1) ? help : '',
      hasTerm: !isPage && r.state !== 'ask' && (live || !!text), term: text || '…', canType: live && !!r.k && !r.gone && !r.off && Date.now() - r.t0 > 600, line: r.line, onLine: (e) => this.setRun(r.n, { line: e.target.value }), onLineKey: enter(() => this.typeRun()), sendLine: () => this.typeRun(),
      isPage, notPage: !isPage, slots: (warns.length ? warns : [T`Runs in a sandbox: no internet, and no access to your other files.`]).map((t) => ({ t })), slotBg: warns.length ? '#FFF3D1' : '#EEF2F0', url: r.url || '', pageTitle: T`Web page: ${r.p}`,
      runNotes: isPage ? [] : notes.filter(Boolean).map((t) => ({ t })), termRef: this.termRef, frameRef: this.frameRef, focusRef: this.focusRef
    };
  }
  // refresh when staff deliver something new
  fresh() { const m = this.state.rec; if (m && this.state.view === 'meet' && m.sign !== this.sign(m.id)) this.record(m.id, true); const o = this.state.out; if (this.state.view === 'files' && o && this.outAt !== this.stamp(o.id)) this.showOut(o.id, true); }
  outVals(st) {
    const o = st.view === 'files' && st.out; if (!o) return {};
    const t = st.tasks.find((x) => x.id === o.id), d = o.doc, rich = d && d.rich && !o.raw, prose = isProse(o.p), who = t && (st.people[t.by] || {}).name;
    const shut = !o.run;
    return {
      ...this.runVals(o), canMain: !!o.entry && o.p !== o.entry && shut, playMain: () => this.playFile(o.entry), canPlay: !!d && playable(o.p) && shut, playThis: () => this.startRun(),
      sub: o.id + (t ? T`, ${who ? T`by ${who}, ` : ''}${ago(t)}` : ''), title: t ? t.t : T`Output`, err: o.err, many: !!o.files && o.files.length > 0,
      empty: !o.files ? T`Getting files…` : !o.files.length && !o.err ? (t && t.s !== 'done' ? T`No files yet. They appear here once written.` : T`This job left no files. The answer is in the conversation.`) : '',
      files: (o.files || []).map((x) => { const on = x.p === o.p; return { p: x.p, on, line: on ? '#17212B' : '#A9B1B7', bg: on ? '#17212B' : '#FFFFFF', ink: on ? '#FFFFFF' : '#17212B', pick: () => this.pickOut(x.p) }; }),
      doc: !!d, name: o.p, info: d ? T`${bytes(d.size)}, updated ${clock(d.at)}` : '',
      note: !d ? '' : d.kind === 'other' ? T`This kind of file cannot be shown here. Press Open folder.` : [d.cut ? T`Large file. Only the first part is shown.` : '', rich ? d.rich.note : '', d.kind === 'text' && !d.text.trim() ? T`This file is empty.` : '', o.full ? T`Too many files. The first 200 are listed.` : ''].join(''),
      pic: d && shut && d.kind === 'pic' ? 'out/' + [o.id, ...o.p.split('/')].map(encodeURIComponent).join('/') + '?' + Math.round(d.at) : '',
      isText: shut && !!d && d.kind === 'text' && !rich && !!d.text.trim(), text: d ? d.text : '', isRich: shut && !!rich, blocks: rich ? d.rich.blocks : [],
      font: prose && !o.raw ? 'inherit' : 'ui-monospace, Menlo, monospace', size: prose && !o.raw ? '17px' : '14px', bg: prose && !o.raw ? '#FFFFFF' : '#F0F1F2', pad: prose && !o.raw ? '0' : '16px 18px',
      canRaw: shut && !!d && !!d.rich, raw: o.raw, rawLabel: o.raw ? T`Formatted` : T`Raw text`, toggleRaw: () => this.setOut({ raw: !o.raw }),
      canCopy: shut && !!d && d.kind === 'text' && !d.cut && !!d.text.trim(), copyLabel: o.copied || T`Copy all`, copy: () => this.copyOut(),
      folder: () => this.task(o.id, 'folder'), back: () => this.setState({ view: o.back, ...(o.back === 'meet' ? { who: 'meet' } : {}) })
    };
  }
  task(id, action, to) { return this.call('task', { id, action, to }); }
  active(st, k) {
    const mine = st.tasks.filter((x) => (x.by === k && ['work', 'todo', 'stuck'].includes(x.s)) || (x.rev === k && x.s === 'check'));
    const job = st.people[k].job;
    return (job && mine.find((x) => x.id === job.task)) || mine.find((x) => x.s === 'work' || x.s === 'check') || mine.find((x) => x.s === 'todo') || mine[0];
  }
  inMeeting(st, k) { return st.people[k].st === 'meet' || (st.step > 0 && (st.step < 3 || st.pending > 0) && (k === 'gm' || !!st.guests[k]) && st.people[k].st === 'wait'); }
  status(st, k) { return st.people[k].st; }
  async sendJob() {
    const { job, to, jobLv } = this.state;
    const r = await this.call('job', { to, text: job, lv: Number(jobLv) });
    if (r.error) this.setState({ jobErr: r.error }); else this.setState({ job: '', jobLv: '2', jobErr: '', to: 'gm', who: to });
  }
  show() { if (window.innerWidth < 1020 && this.panel) this.panel.scrollIntoView({ block: 'start' }); }
  open(who) { this.setState({ who, hand: false, ask: '' }); this.show(); }
  openForm(id, tab) {
    const v = this.srv, used = v.order.map((k) => v.people[k].c), free = COLORS.find((c) => !used.includes(c.id)) || COLORS[3];
    this.setState((st) => ({ who: 'form', back: id || (st.who === 'form' ? st.back : st.who === 'task' ? 'gm' : st.who), form: id ? { ...EMPTY, id, ...lookOf(v.people[id]), name: v.people[id].name, role: v.people[id].role, ai: v.people[id].ai, tab: tab || 'info', ...this.tuned(id) } : { ...EMPTY, ai: (v.ais.find((a) => !a.off) || { id: '' }).id, c: free.id } }));
    if (v.open) { this.call('look', {}); this.askTune(this.state.form.ai); }
    this.show();
  }
  tuned(id) { const p = id && this.srv.people[id], boss = id === 'gm'; return p ? { model: p.model || '', effort: p.effort ?? (boss ? '' : 'auto'), hard: p.hard || '', cap: p.cap || '' } : { model: '', effort: 'auto', hard: '', cap: '' }; }
  // ask the AI which models and efforts it offers
  async askTune(ai, again) {
    const x = this.srv.ais.find((a) => a.id === ai), had = this.state.tunes[ai]; if (!this.srv.open || !x || x.off || (had && !had.err && !again)) return;
    const put = (y) => this.setState((st) => ({ tunes: { ...st.tunes, [ai]: y } }));
    put({ wait: true }); const r = await this.call('tune', { ai, again: !!again }); put(r.error ? { err: r.error } : r.tune);
  }
  tuneVals(st, f, boss) {
    const x = st.tunes[f.ai], a = st.srvAis.find((y) => y.id === f.ai); if (!st.pub || !a || a.off) return null;
    if (!x || x.wait) return { say: T`Asking ${a.label} what it offers…`, rows: [] };
    if (x.err) return { say: x.err, rows: [] };
    if (x.none) return { say: T`${a.label} does not let the building choose a model or effort, so its own setting is used.`, rows: [] };
    const m = x.models.find((y) => y.id === (f.model || x.model)), efforts = (m && m.efforts) || x.efforts, own = (now) => ({ id: '', label: now ? T`Its own setting (now ${now})` : T`Its own setting` }), models = x.models.map((y) => ({ id: y.id, label: y.label }));
    const row = (name, k, opts) => ({ name, opts: opts.some((o) => o.id === f[k]) ? opts : [...opts, { id: f[k], label: eff(f[k]) }], value: f[k], set: (e) => this.setForm({ [k]: e.target.value }) }), auto = f.effort === 'auto', some = efforts.length > 0;
    const rows = [
      ...(models.length ? [row(T`Model`, 'model', [own(x.label), ...models])] : []),
      ...(some ? [row(T`Effort`, 'effort', [...(boss ? [] : [{ id: 'auto', label: T`Auto (by difficulty)` }]), own(!f.model || f.model === x.model ? x.effort && eff(x.effort) : ''), ...efforts.map((e) => ({ id: e, label: eff(e) }))])] : []),
      ...(auto && some ? [row(T`Auto goes no higher than`, 'cap', [{ id: '', label: eff('xhigh') }, ...['low', 'medium', 'high', 'max', 'ultra'].filter((e) => efforts.includes(e)).map((e) => ({ id: e, label: eff(e) }))])] : []),
      ...(auto && models.length > 1 ? [row(T`For hard jobs, use`, 'hard', [{ id: '', label: T`Same model` }, ...models])] : [])
    ];
    return { say: some ? '' : T`This model has no effort setting.`, rows, note: boss ? T`The manager has no Auto, because it is the one judging difficulty. Higher effort uses more of your allowance.` : auto && some ? T`The manager rates each job: Light uses Low, Normal uses Medium, Hard uses High. Work sent back goes up one level. Direct chat and meetings count as Normal. Higher effort uses more of your allowance.` : T`Higher effort uses more of your allowance.` };
  }
  setForm(patch) { this.setState((st) => ({ form: { ...st.form, err: '', ...patch } })); }
  async save() {
    const f = this.state.form;
    const r = await this.call('staff', { id: f.id, name: f.name, role: f.role, ai: f.ai, ...lookOf(f), ...(this.srv.open && { model: f.model, effort: f.effort, hard: f.hard, cap: f.cap }) });
    if (r.error) this.setForm({ err: r.error, tab: f.id === 'gm' && !this.srv.open ? 'look' : 'info' }); else this.go(r.id);
  }
  // switch over only after the server has sent the new person
  go(id) { if (this.srv.people[id]) this.open(id); else setTimeout(() => this.go(id), 60); }
  shuffle() {
    const any = (list) => list[Math.floor(Math.random() * list.length)].id;
    this.setForm({ c: any(COLORS), ...Object.fromEntries(PARTS.map((g) => [g.key, any(g.opts)])) });
  }
  async leave() { const r = await this.call('leave', { id: this.state.form.id }); if (!r.error) this.setState({ who: 'gm', to: 'gm' }); }
  async say(text) {
    const who = this.state.who;
    if (!text.trim()) return;
    this.setState((st) => ({ drafts: { ...st.drafts, [who]: '' } }));
    const r = await this.call('say', { room: who, text });
    if (r.error) this.setState((st) => ({ drafts: { ...st.drafts, [who]: st.drafts[who] || text } })); // give the text back if it could not be sent
  }
  async next() { const st = this.merged(); if (st.pending) return; const r = await this.call('meet', { topic: st.topic, guests: st.guests }); if (!r.error && st.step === 3) this.setState({ myTopic: '' }); }
  formVals(st) {
    const f = st.form, old = f.id && st.people[f.id];
    const same = st.order.filter((k) => k !== f.id && st.people[k].ai === f.ai).map((k) => st.people[k].name);
    const pick = (on) => ({ on, line: on ? '#17212B' : '#A9B1B7', bg: on ? '#17212B' : '#FFFFFF', ink: on ? '#FFFFFF' : '#17212B' });
    const boss = f.id === 'gm', aiName = (id) => (st.srvAis.find((a) => a.id === id) || { label: T`another AI` }).label, all = st.srvAis.map((a) => ({ ...a, ...pick(a.id === f.ai), good: a.off || a.good || GOOD[a.id], fade: a.off ? 0.55 : 1, pick: () => (a.off ? this.setForm({ err: T`${a.label} cannot be used right now: ${a.off}.` }) : (this.setForm({ ai: a.id, ...(old && old.ai === a.id ? this.tuned(f.id) : { ...this.tuned(''), ...(f.id === 'gm' && { effort: '' }) }) }), this.askTune(a.id))) })), open = !!old && !boss && (!!old.job || old.queued > 0 || st.tasks.some((x) => x.s !== 'done' && x.s !== 'stuck' && (x.by === f.id || x.rev === f.id)));
    const isLook = (boss && !st.pub) || f.tab === 'look';
    return {
      name: f.name, role: f.role, err: f.err, confirm: f.confirm, busy: open, canLeave: !!old && !boss && !open && !f.confirm,
      tabs: !boss || st.pub, isLook, isInfo: !isLook, named: !boss, infoLine: isLook ? '#DDE0E2' : '#17212B', lookLine: isLook ? '#17212B' : '#DDE0E2',
      toInfo: () => this.setForm({ tab: 'info' }), toLook: () => this.setForm({ tab: 'look' }), random: st.who === 'form' && isLook ? () => this.shuffle() : null,
      looks: PARTS.map((g) => ({ title: g.title, opts: g.opts.map((x) => {
        const on = f[g.key] === x.id;
        return { ...draw({ ...f, [g.key]: x.id }), label: x.label, on, bg: on ? '#FFF0C2' : '#F0F1F2', ring: on ? '3px #17212B' : '0px #F0F1F2', pick: () => this.setForm({ [g.key]: x.id }) };
      }) })),
      setName: (e) => this.setForm({ name: e.target.value.slice(0, 12) }), setRole: (e) => this.setForm({ role: e.target.value.slice(0, 60) }),
      groups: st.pub ? [{ title: 'Agent', ais: all.filter((a) => a.kind === 'agent'), none: '' }, { title: T`Open models`, ais: all.filter((a) => a.kind === 'model'), none: all.some((a) => a.kind === 'model') ? '' : T`None found. Start the local server in Ollama or LM Studio, then press Look again.` }] : [{ title: '', ais: all, none: '' }],
      pub: st.pub, tune: this.tuneVals(st, f, boss), again: () => { this.call('look', {}); this.askTune(f.ai, true); }, missing: st.missing.length ? T`These also work and appear once installed: ${list(st.missing)}.` : '',
      colors: COLORS.map((c) => ({ label: c.label, color: c.light, on: c.id === f.c, ring: c.id === f.c ? '3px' : '0px', pick: () => this.setForm({ c: c.id }) })),
      aiNote: boss ? T`The manager only talks, assigns and reads files, and never edits. A stronger model assigns better.` : old && old.ai !== f.ai ? T`The next conversation will use ${aiName(f.ai)}. It will not remember what was said before.` : same.length ? T`Shares an AI and its quota with ${list(same)}.` : T`One AI can power several staff, but they share its quota.`,
      saveLabel: f.id ? T`Save` : T`Add to office`, save: () => this.save(), cancel: () => this.open(st.back),
      ask: () => this.setForm({ confirm: true }), leave: () => this.leave()
    };
  }
  renderVals() {
    const st = this.merged(), who = st.who, isForm = who === 'form', isTask = who === 'task', isStaff = st.order.includes(who);
    const shown = (k) => draw(isForm && st.form.id === k ? st.form : st.people[k]);
    const face = (id) => {
      if (id === 'meet') return MEET;
      const p = st.people[id];
      return p ? { ...draw(p), name: p.name, role: id === 'gm' ? (st.pub ? T`${p.aiLabel}, ${p.role}` : p.role) : T`${p.aiLabel}, does: ${p.role}` } : MEET;
    };
    const n = st.order.length, more = Math.max(0, Math.ceil(n / 3) - 1), H = 1086 + 340 * more;
    const X = (x) => x / 14.48 + '%', Y = (y) => (y / H) * 100 + '%';
    const slot = (i) => ({ x: [368, 719, 1075][i % 3], y: 340 * Math.floor(i / 3) });
    const rest = st.order.filter((k) => this.status(st, k) === 'free').slice(0, 4), seated = ['gm', ...st.order].filter((k) => this.inMeeting(st, k)).slice(0, 9);
    const CHAIRS = { 2: [[910, 374], [1212, 374]], 3: [[910, 374], [1061, 350], [1212, 374]], 4: [[880, 404], [1000, 343], [1124, 343], [1242, 404]], 5: [[872, 414], [964, 354], [1061, 350], [1158, 354], [1252, 414]] }[seated.length];
    const SOFA = [[478, 994], [585, 972], [690, 964], [938, 980]].map(([x, y]) => [x, y + 340 * more]);
    const chars = ['gm', ...st.order].map((k, i) => {
      const s = this.status(st, k), u = STATUS[s], hot = s === 'wait', m = seated.indexOf(k), r = rest.indexOf(k), on = who === k || (isForm && st.form.id === k);
      let x = 420, y = 384, w = 22, size = 41;
      if (k !== 'gm') { const p = slot(i - 1); x = p.x; y = p.y + 733; w = 22; size = 40; }
      if (m >= 0) { const gap = CHAIRS ? 95 : 430 / seated.length; [x, y] = CHAIRS ? CHAIRS[m] : [1061 + (m - (seated.length - 1) / 2) * gap, 356]; w = gap / 14.48; size = CHAIRS ? 98 : 118; }
      else if (r >= 0) { const p = SOFA[r]; x = p[0]; y = p[1]; w = 7.2; size = 88; }
      return { ...shown(k), x: X(x), y: Y(y), w: w + '%', size: size + '%', tagW: (m >= 0 && k === 'gm') || ((m >= 0 || r >= 0) && st.people[k].name.length < 4) ? 'none' : '100%', dotW: m >= 0 || r >= 0 ? '0px' : '9px', gap: m >= 0 || r >= 0 ? '0px' : '6px', sh: r >= 0 && m < 0 ? 1 : 0, z: r >= 0 && m < 0 ? 4 : 2, lift: st.people[k].top === 'none' ? '-10px' : m >= 0 || r >= 0 ? '-4px' : '0px', pad: m >= 0 || r >= 0 ? '7px' : '10px', name: k === 'gm' && m >= 0 ? T`Manager` : st.people[k].name,
        short: m >= 0 || r >= 0 ? '' : k === 'gm' ? '' : u.text, tagBg: hot ? '#C9341F' : '#FFFFFF', tagInk: hot ? '#FFFFFF' : '#17212B', dot: hot ? '#FFFFFF' : k === 'gm' && s === 'free' ? '#D9A52A' : u.dot,
        ring: on ? '3px #17312D' : '1px rgba(23,49,45,0.35)', on, go: () => this.open(k) };
    });
    const desks = st.order.map((k, i) => {
      const p = slot(i), here = seated.includes(k) || rest.includes(k) ? T`${st.people[k].name}’s desk` : st.people[k].aiLabel;
      return { px: X([359, 714, 1077][i % 3]), py: Y(p.y + 782), lx: X(p.x + 32), ly: Y(p.y + 700), plate: here, lamp: STATUS[this.status(st, k)].dot };
    });
    const extra = Array.from({ length: more }, (_, i) => ({ y: Y(875 + 340 * i) }));
    const h = slot(n), full = n % 3 === 0, hiring = isForm && !st.form.id;
    const staff = st.order.map((k) => { const x = this.active(st, k), u = STATUS[this.status(st, k)]; return { name: st.people[k].name, job: x ? x.id + ' ' + x.t : st.people[k].job ? T`Talking` : T`Waiting for work`, status: u.text, ink: u.ink }; });
    const tally = (s) => (s === 'wait' ? ['gm', ...st.order] : st.order).filter((k) => this.status(st, k) === s || (s === 'work' && this.status(st, k) === 'talk')).length;
    const btn = (label, go) => ({ label, go });
    // choosing a reviewer: at says which card (workflow or side panel), so that two do not open together
    const asking = (x, at) => {
      const open = x.s === 'done' && st.ask === at + x.id, others = open ? st.order.filter((k) => k !== x.by) : [];
      return {
        asking: open, askText: others.length ? T`Who reviews it?` : T`There is no second staff member. Hire one more to get a review.`,
        asks: others.map((k) => { const p = st.people[k]; return { name: p.name, sub: p.aiLabel + (p.ai === st.people[x.by].ai ? T`, same as the maker` : '') + (p.st !== 'free' || p.queued ? T`, will queue` : ''), pick: () => { this.setState({ ask: '' }); this.task(x.id, 'review', k); } }; })
      };
    };
    const acts = (x, at) => [
      ...(x.s === 'work' && st.people[x.by].st !== 'wait' ? [btn(T`Stop`, () => this.task(x.id, 'stop'))] : x.s === 'todo' ? [btn(T`Not now`, () => this.task(x.id, 'stop'))] : []),
      ...(x.s === 'stuck' ? [btn(T`Try again`, () => this.task(x.id, 'retry'))] : []),
      ...(x.play ? [btn(T`▶︎ Run`, () => this.showOut(x.id, false, true))] : []),
      ...(x.s === 'todo' ? [] : [btn(T`See output`, () => this.showOut(x.id))]),
      ...(x.s === 'done' ? [{ ...btn(T`Get a review`, () => this.setState({ ask: st.ask === at + x.id ? '' : at + x.id })), open: st.ask === at + x.id }] : [])
    ];
    // work card: which model and effort were used; difficulty can change before a job starts or when it is stuck
    const tuneOf = (x) => ({
      tune: x.used ? T`${x.used.model}${x.used.effort ? T`, ${eff(x.used.effort)} effort` : ''}${x.used.effort && x.used.lv ? (x.used.up ? T` (Auto: ${LEVELS[x.used.lv]}, raised after being sent back)` : T` (Auto: ${LEVELS[x.used.lv]})`) : ''}` : '',
      lvs: x.lv && ['todo', 'stuck'].includes(x.s) && !x.gmLeft && st.people[x.by].auto ? LVS : null, lv: String(x.lv || 2), setLv: (e) => this.call('task', { id: x.id, action: 'level', lv: Number(e.target.value) })
    });
    const known = (k) => (k === 'gm' ? T`Manager` : st.people[k].name);
    const look = (x) => (x.s === 'work' && st.people[x.by].st === 'wait' ? STATUS.wait : STATUS[x.s]);
    const col = (title, keys) => {
      const items = st.tasks.filter((x) => keys.includes(x.s)).map((x) => {
        const k = x.s === 'check' ? x.rev : x.by;
        return { ...shown(k), acts: acts(x, 'flow'), ...tuneOf(x), ...asking(x, 'flow'), err: x.s === 'stuck' ? x.err : '', id: x.id, t: x.t, status: look(x).text, ink: look(x).ink, name: known(k), sub: x.s === 'check' ? T`Reviewing ${known(x.by)}’s work` : ago(x), open: () => this.open(st.order.includes(k) ? k : 'gm') };
      });
      return { title, items, count: items.length, empty: !items.length };
    };
    const rounds = [];
    for (const m of st.log.meet) {
      if (m.by === 'note') rounds.push({ title: m.text, bg: m.sum ? '#FFF3D1' : '#EEF3EF', items: [] });
      else if (rounds.length) rounds[rounds.length - 1].items.push({ ...face(m.by), name: m.by === 'me' ? T`You` : face(m.by).name, text: m.text });
    }
    const guests = st.order.map((k) => ({
      on: !!st.guests[k], label: st.people[k].name + (st.guests[k] ? T` attending` : T` not needed`), bg: st.guests[k] ? '#2B6F61' : '#FFFFFF', ink: st.guests[k] ? '#FFFFFF' : '#2B6F61',
      toggle: () => { if (!st.step) this.setState((s) => ({ myGuests: { ...s.myGuests, [k]: !st.guests[k] } })); }
    }));
    const playOf = (m) => { const id = m.see; return id && st.tasks.some((x) => x.id === id && x.play) ? () => this.showOut(id, false, true) : null; };
    const seeOf = (m) => { const id = m.see; return id && st.tasks.some((x) => x.id === id) ? () => this.showOut(id) : null; };
    const msgs = (st.log[who] || []).map((m) => ({ ...face(m.by), text: m.text, see: seeOf(m), play: playOf(m), playLabel: T`Run ${m.see || (/T-\d+/.exec(m.text) || [])[0] || ''} now`, isNote: m.by === 'note', isMe: m.by === 'me', isThem: m.by !== 'note' && m.by !== 'me' }));
    const waits = ['gm', ...st.order].filter((k) => this.status(st, k) === 'wait'), mine = st.people[who], act = isStaff && this.active(st, who), card = act || (isStaff && st.tasks.find((x) => x.by === who && x.s === 'done')), waiting = !!mine && mine.st === 'wait';
    const askWords = waiting ? T`It wants to do this${(mine.ask.length > 260 || mine.ask.split('\n').length > 9) ? T` (long: scroll down in this box and read it all before allowing):` : T`: `}\n${mine.ask}` : '';
    const slow = who === 'meet' ? (st.pending ? T`Waiting for ${st.pending} answers` : '') : mine && mine.job && !waiting ? T`${mine.name + (mine.job.type === 'task' ? T` is working on ${mine.job.task}` : mine.job.type === 'review' || (who === 'gm' && mine.job.task) ? T` is reviewing ${mine.job.task}` : T` is thinking`)}, ${since(mine.job.since)}${mine.queued ? T`. ${mine.queued} more queued` : ''}` : '';
    const cur = isTask ? TASK_FACE : isForm ? { ...draw(st.form), name: st.form.name.trim() || T`New staff`, role: st.form.id ? T`Press Save when done` : T`Hire staff` } : face(who);
    const count = st.order.filter((k) => st.guests[k]).length + 1, phase = (st.pending ? ['', T`round 1, waiting for answers`, T`round 2, waiting for answers`, T`the manager is summing up`] : [T`No meeting`, T`round 1 done, responses next`, T`round 2 done, summary next`, T`summed up`])[st.step];
    const view = (id, label) => ({ label, on: st.view === id, bg: st.view === id ? '#FFFFFF' : 'transparent', go: () => { this.setState(id === 'meet' ? { view: id, who: 'meet', rec: null } : { view: id }); } });
    const pick = (k, name, sub) => ({ ...draw(st.people[k]), name, sub, on: st.to === k, bg: st.to === k ? '#FFF3D1' : '#F0F2F0', ring: st.to === k ? '3px #17312D' : '0px #F0F2F0', pick: () => this.setState({ to: k }) });
    return {
      title: this.srv.dept ? this.srv.dept.name : T`AgentTower Office`, inTower: !!this.srv.dept,
      views: [view('office', T`Office`), view('flow', T`Workflow`), view('meet', T`Meetings`)], vOffice: st.view === 'office', vFlow: st.view === 'flow', vMeet: st.view === 'meet', vNow: !st.rec, book: this.bookVals(st), canLang: st.pub && !this.srv.dept, lang: this.srv.lang, onLang: (e) => this.language(e.target.value), vFiles: st.view === 'files', out: this.outVals(st),
      H: H / 1.448, roomH: Y(520), chipT: Y(74), boardT: Y(110), boardH: Y(78), loungeT: Y(1022 + 340 * more), hireH: Y(full ? 84 : 222), hireAt: 'center',
      desks, extra, grown: more > 0, chars, bx: X(full ? 1078 : h.x - 138), by: Y(full ? 866 + 340 * more : h.y + 618), hireRing: hiring ? '3px #17312D' : '1px rgba(23,49,45,0.3)', hiring, hire: () => this.openForm(null),
      board1: st.step ? st.topic : T`Meeting room free`, board2: st.step ? T`${count} attending, ${phase}` : T`Click to meet`,
      legend: ['work', 'wait', 'check', 'meet', 'free'].map((s) => ({ dot: STATUS[s].dot, text: STATUS[s].text + ' ' + tally(s) })),
      cols: [col(T`To do`, ['todo']), col(T`Working`, ['work', 'stuck']), col(T`Reviewing`, ['check']), col(T`Done`, ['done'])],
      rounds: st.step ? rounds : [], idle: !st.step, topic: st.topic, onTopic: (e) => { if (!st.step) this.setState({ myTopic: e.target.value }); },
      staff, guests, msgs, cur, draft: st.draft, f: this.formVals(st),
      isGm: who === 'gm', isMeet: who === 'meet', isStaff, isForm, isTask, isChat: !isForm && !isTask, canLook: isStaff || who === 'gm', curSize: isForm ? '92px' : '64px',
      hasCard: !!card || waiting, card: card && (act || !waiting) ? { ...card, status: (waiting ? STATUS.wait : STATUS[card.s]).text, ink: (waiting ? STATUS.wait : STATUS[card.s]).ink, ago: ago(card, true), acts: acts(card, 'card'), ...tuneOf(card), ...asking(card, 'card'), more: waiting ? askWords : card.s === 'stuck' ? card.err : '' } : waiting ? { id: '', status: T`Needs you`, ink: STATUS.wait.ink, ago: '', t: T`Your decision`, acts: [], more: askWords } : null,
      cardBg: waiting || (act && act.s === 'stuck') ? '#FCEBE7' : '#EEF3EF', needsYes: waiting, yes: () => this.call('answer', { who, ask: mine.askId, ok: true }), no: () => this.call('answer', { who, ask: mine.askId, ok: false }),
      canHand: !!act && !waiting && act.s !== 'check' && st.order.length > 1, handing: st.hand, toggleHand: () => this.setState({ hand: !st.hand }), handTo: act ? st.order.filter((k) => k !== act.by).map((k) => ({ name: st.people[k].name, pick: () => { this.setState({ hand: false }); this.task(act.id, 'hand', k); } })) : [],
      hasWait: waits.length > 0, waitLabel: T`${waits.length} waiting for you`, goWait: () => waits.length && this.open(waits[0]),
      alarm: st.alarm || (st.down ? T`The office server has stopped. Start it again to assign work.` : ''), hush: () => this.setState({ alarm: '' }), foot: st.down ? T`Server stopped` : this.srv.dept && this.srv.dept.project ? T`Copy of project ${this.srv.dept.project}. ${this.srv.dept.changed ? T`${this.srv.dept.changed} files changed, not committed` : T`No changes`}` : T`Output stays in the work folder on your computer`, thinking: slow,
      goTask: () => { this.setState({ who: 'task', jobErr: '' }); this.show(); }, job: st.job, onJob: (e) => this.setState({ job: e.target.value, jobErr: '' }), jobErr: st.jobErr, jobLvs: st.pub && st.to !== 'gm' && st.people[st.to] && st.people[st.to].auto ? LVS : null, jobLv: st.jobLv, onJobLv: (e) => this.setState({ jobLv: e.target.value }), sendJob: () => this.sendJob(),
      picks: [pick('gm', T`Let the manager decide`, T`Based on each person’s role and workload`), ...st.order.map((k) => pick(k, st.people[k].name, T`${st.people[k].aiLabel}, ${STATUS[this.status(st, k)].text}`))],
      stepLabel: st.pending ? T`Waiting for ${st.pending} answers` : [T`Call everyone in`, T`Go to round 2: responses`, T`Ask the manager to sum up`, T`New meeting`][st.step], stepBusy: st.pending ? 'true' : 'false', stepBg: st.pending ? '#5E7C75' : '#2B6F61',
      hint: who === 'gm' ? T`Say what you want done` : who === 'meet' ? T`Add a point for everyone to consider` : T`Message ${cur.name} directly`,
      goGm: () => this.open('gm'), goMeet: () => this.open('meet'), canSet: isStaff || (who === 'gm' && st.pub), editLook: () => this.openForm(who, 'look'), edit: () => this.openForm(who),
      onDraft: (e) => { const x = e.target.value; this.setState((s) => ({ drafts: { ...s.drafts, [who]: x } })); },
      onKey: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); this.say(this.merged().draft); } },
      send: () => this.say(this.merged().draft), askStatus: () => this.setState({ view: 'flow' }),
      nextStep: () => this.next(),
      listRef: this.listRef, panelRef: this.panelRef
    };
  }
}

translate(document.getElementById('page').content);
let office;
const wire = new EventSource('api/events');
// changing language reloads the page: keep the typed text and the current view, and restore them afterwards
const keep = () => { if (office) try { const { view, who, back, drafts, job, to, myTopic, myGuests, form } = office.state; sessionStorage.setItem('kept', JSON.stringify({ view, who, back, drafts, job, to, myTopic, myGuests, form: { ...form, err: '', confirm: false } })); } catch {} };
const giveBack = () => { try { Object.assign(office.state, JSON.parse(sessionStorage.getItem('kept'))); sessionStorage.removeItem('kept'); } catch {} };
wire.onmessage = (e) => { const v = JSON.parse(e.data); if (v.lang && v.lang !== langNow()) { keep(); return location.reload(); } if (!office) { office = new Office(v); window.office = office; if (v.open && !v.people.gm.ai) office.openForm('gm', 'info'); const t = /^#(T-\d+)$/.exec(location.hash); const w = location.hash === '#wait' && ['gm', ...v.order].find((k) => v.people[k].st === 'wait'); if (w) office.open(w); if (t && v.tasks.some((x) => x.id === t[1])) office.showOut(t[1]); giveBack(); } else office.srv = v; office.fresh(); office.draw(); };
wire.onerror = () => { if (office) { office.srv = { ...office.srv, down: true }; office.draw(); } };
setInterval(() => office && office.draw(), 20000);
window.addEventListener('message', (e) => { const f = office && office.frame; if (f && f.isConnected && e.source === f.contentWindow && e.data && typeof e.data.text === 'string') office.heard(e.data.office, e.data.text.slice(0, 300)); });
