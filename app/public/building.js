import { render } from './dc.js';
import { STATUS, draw, ago } from './bots.js';
import { rowOf, pageOf, followOf } from './book.js';
import { t as T, tn, list, langNow, setLang, translate, locale, LANGS } from './lang.js';

const SAMPLES = [[T`Marketing`, T`Campaigns, copy, social media`], [T`Support`, T`Sort customer feedback, draft replies`], [T`Product`, T`Design and build small tools and web pages`], [T`Finance`, T`Track income and costs, make reports`]];
const EMPTY = { id: null, name: '', duty: '', rules: '', project: '', err: '', confirm: false, busy: false, from: null, bring: false };
const GM = (d) => (d.sum && d.sum.people.gm) || { name: T`Manager`, st: 'free', c: d.color, h: 'soft', top: 'antenna', eye: 'dot', tie: 'tie' };
const PEOPLE = { name: T`HR`, role: T`Everyone in the building, and the AI each one uses`, ...draw({ c: 'lilac', h: 'round', top: 'bow', eye: 'smile', tie: 'bowtie' }, 7) };
const LEVEL = { full: [T`Used up`, '#C9341F', '#FFFFFF'], low: [T`Running low`, '#FFE2A8', '#5C3B00'], ok: [T`Fine`, '#D9EBE2', '#17493B'], pay: [T`Pay as you go`, '#E4E7E4', '#3C4744'], none: [T`Not reported`, '#E4E7E4', '#3C4744'], free: [T`No limit`, '#E4E7E4', '#3C4744'], off: [T`Off`, '#E4E7E4', '#3C4744'] };
const when = (t) => { const d = new Date(t), n = new Date(), days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(n).setHours(0, 0, 0, 0)) / 864e5), h = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', hour12: false }); return (days === 0 ? T`Today` : days === 1 ? T`Tomorrow` : days === -1 ? T`Yesterday` : T`${d.getDate()}/${d.getMonth() + 1}`) + ' ' + h; };
const ROOM = { name: T`Boardroom`, role: T`Managers report here, then take follow-ups back to their departments`, ...draw({ c: 'gold', h: 'soft', top: 'none', eye: 'dot', tie: 'none' }, 7) };

const NAV = [
  ['tower', T`Building`, 'M2 21h20M5 21V3h14v18M9 8h1m4 0h1m-6 4h1m4 0h1m-5 9v-5h4v5'],
  ['all', T`All work`, 'M8 4H5v17h14V4h-3M9 2h6v4H9zM9 11h6m-6 5h4'],
  ['meet', T`Boardroom`, 'M3 3h18v14H3zM8 21h8m-4 0v-4M7 8h10M7 12h6'],
  ['book', T`Minutes`, 'M6 3h11l3 3v15H6zM4 7h4M4 12h4M4 17h4M11 9h5m-5 4h5'],
  ['hr', T`HR`, 'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M5 21c0-9 14-9 14 0M4 5q-3 3 0 6M20 5q3 3 0 6M4 14l-2 4m18-4 2 4']
];
const keys = (d) => d.sum ? ['gm', ...d.sum.order] : [];
const waiting = (d) => d.up ? keys(d).filter((k) => d.sum.people[k].st === 'wait') : [];
const inRoom = (m, id) => m.step > 0 && m.step < 4 && m.who.includes(id);
const label = (k, p) => k === 'gm' ? T`Manager` : p.name;
const requestKey = (id, who, p) => JSON.stringify([id, who, p.askId, p.ask]);

function jobOf(sum, k) {
  const p = sum.people[k];
  if (p.job?.task) {
    const t = sum.tasks.find((t) => t.id === p.job.task);
    return t ? t.id + ' ' + t.t : p.job.task;
  }
  if (p.job) return { board: T`Boardroom meeting`, review: T`Reviewing work`, gm: T`Manager’s work`, meet: T`Department meeting`, meetsum: T`Meeting summary` }[p.job.type] || '';
  const t = sum.tasks.find((t) => t.by === k && ['work', 'todo', 'stuck'].includes(t.s));
  return t ? t.id + ' ' + t.t : '';
}

function seatsFor(depts, meet) {
  const present = meet.who.map((id) => depts.find((d) => d.id === id)).filter((d) => d && inRoom(meet, d.id));
  const n = present.length, back = n > 5 ? Math.floor(n / 2) : 0;
  return present.map((d, i) => {
    const rear = i < back, count = rear ? back : n - back, index = rear ? i : i - back;
    const gap = count < 4 ? 14 : count === 4 ? 12 : 10;
    const x = 50 + (index - (count - 1) / 2) * gap + (n === 10 ? (rear ? -2 : 2) : 0);
    return { ...draw(GM(d)), name: d.name, x: x + '%', y: rear ? '62%' : '82%', w: (back ? 10.1 : count < 4 ? 13 : 11) + '%' };
  });
}

function floorFor(d, selected, meet, pick) {
  const sum = d.sum, order = sum?.order || [], waits = waiting(d);
  const [art, monitor, mobileMonitor] = [['books', '64%', '65%'], ['sage', '65%', '64%'], ['oak', '68%', '71%']][(d.floor - 1) % 3];
  // people waiting for approval come first, then back to their left-to-right order.
  const visible = [...order].sort((a, b) => waits.includes(b) - waits.includes(a)).slice(0, 3);
  const bots = order.filter((k) => visible.includes(k)).map((k, index) => {
    const p = sum.people[k];
    return { k, p, x: ['25.4%', '49.8%', '74.3%'][index], tap: ['27.3%', '52.3%', '77.3%'][index] };
  });
  if (sum && !inRoom(meet, d.id)) bots.unshift({ k: 'gm', p: GM(d), x: '86%', tap: '7%' });
  const active = order.filter((k) => sum.people[k].st !== 'free').map((k) => jobOf(sum, k)).filter(Boolean);
  const stuck = sum?.tasks.filter((t) => t.s === 'stuck').length;
  const desc = !d.up ? d.duty : !sum ? T`Waiting for the department` : !sum.ready ? T`No AI chosen`
    : stuck ? T`${stuck} stuck` : list(active) || d.duty;
  return {
    name: d.name, floor: d.floor + 'F', art, monitor, mobileMonitor, on: selected, desc, detail: [d.name, d.duty, desc].join(' · '),
    off: !d.up, stopped: !d.up ? (d.err ? T`stopped` : T`Opening…`) : '',
    wait: d.up && waits.length ? T`${waits.length} to approve` : '',
    more: order.length > 3 ? T`${order.length - 3} more` : sum && !order.length ? T`No staff yet` : '',
    pick: () => pick(d.id, waits[0]),
    bots: bots.map(({ k, p, x, tap }) => {
      const u = d.up ? STATUS[p.st] : { text: T`Paused`, dot: '#8c9494', ink: '#575f60' }, gm = k === 'gm', name = label(k, p);
      return {
        ...draw(p), name, x, tap, kind: gm ? 'foreman' : 'worker', cls: gm ? 'manager' : '',
        detail: [d.name, name, u.text, sum && jobOf(sum, k)].filter(Boolean).join(' · '),
        status: u.text, dot: u.dot, ink: u.ink, hot: d.up && p.st === 'wait', go: () => pick(d.id, k)
      };
    })
  };
}

function accounts(v) {
  const since = (time) => {
    const age = Math.floor((Date.now() - time) / 60000);
    return age < 1 ? T`just now` : age < 60 ? T`${age} min ago` : when(time);
  };
  const depts = v.depts.map((d) => ({
    id: d.id, name: d.name, href: '/' + d.id + '/', missing: !d.sum,
    people: keys(d).map((k) => {
      const p = d.sum.people[k];
      return { ...draw(p), name: label(k, p), ai: p.aiLabel, status: STATUS[p.st].text, ink: STATUS[p.st].ink };
    })
  }));
  const sf = v.sec.face, aide = sf && { ...draw(sf), name: tn(sf.name), ai: sf.aiLabel, status: STATUS[sf.st].text, ink: STATUS[sf.st].ink };
  const all = aide ? [{ id: 'sec', name: T`Building`, people: [aide] }, ...depts] : depts;
  const cards = v.hr.list.filter((q) => q.on || q.staff.length).map((q) => {
    const [word, bg, ink] = LEVEL[q.st];
    const rows = q.rows.map((r) => {
      const active = !r.reset || r.reset > Date.now();
      return {
        name: r.name, used: r.used, active,
        bar: r.used < 80 ? '#28735b' : r.used < 100 ? '#d58a18' : '#bd341f',
        ink: r.used < 80 ? '#115747' : r.used < 100 ? '#864700' : '#bd341f',
        reset: !active ? T`The reset time has passed. Check again for the latest` : r.reset ? T`Resets ${when(r.reset)}` : ''
      };
    });
    const groups = [];
    for (const d of all) {
      const staff = q.staff.filter((p) => p.dept === d.id).map((p) => d.people.find((a) => a.name === tn(p.name)) || { name: tn(p.name) });
      if (staff.length) groups.push({ dept: d.name, staff });
    }
    const live = rows.filter((r) => r.active).sort((a, b) => b.used - a.used);
    const reset = live.find((r) => r.used >= 100 && r.reset)?.reset || (live.length === 1 ? live[0].reset : '');
    const short = q.st === 'full' ? [word, reset].filter(Boolean).join(' · ')
      : q.st === 'low' ? word + (live.length ? ' · ' + live[0].used + '%' : '')
      : live.length ? live.map((r) => r.name + ' ' + r.used + '%').join(' · ') : rows.length ? T`Reset time passed` : word;
    const warn = [q.off, q.err, q.old && T`Last known figures, updated ${since(q.old)}.`, !rows.length && q.hit && when(q.hit) + ' ' + q.why].filter(Boolean).join(' ');
    return { label: q.label, st: q.st, word, bg, ink, uses: q.uses, rows, groups, unused: !groups.length, note: q.note, warn, short: q.old ? T`Last · ${short}` : short };
  });
  const rank = (c) => (c.st === 'full' ? 0 : c.st === 'low' ? 2 : 4) + Number(c.unused);
  cards.sort((a, b) => rank(a) - rank(b));
  const chips = cards.slice(0, 3), worst = cards.find((c) => ['full', 'low'].includes(c.st));
  return {
    cards, chips, depts: all, hasChips: chips.length, count: cards.length, empty: !cards.length && !v.hr.busy,
    full: cards.filter((c) => c.st === 'full').length, level: worst?.st,
    state: worst ? worst.word + ' · ' + worst.label : v.hr.busy ? T`Checking…` : T`AI quota and staff`,
    busy: v.hr.busy, when: v.hr.busy ? T`Checking…` : v.hr.at ? T`Checked ${since(v.hr.at)}` : ''
  };
}

class Building {
  constructor(srv) {
    this.srv = srv;
    this.state = { view: 'tower', who: srv.depts.length ? 'sec' : 'form', form: EMPTY, place: 'all', rec: null, secSet: false, hrTab: 'quota', hrStop: '', hrNew: null, copied: '', drafts: {}, topic: '', off: {}, host: '', alarm: '', lost: false, sheet: false };
    this.mobile = window.matchMedia('(max-width:1019px)');
    this.mobile.addEventListener('change', () => this.set({ sheet: false }));
    this.pending = new Set();
    this.listRef = (el) => {
      this.list = el;
      this.stick = true;
      el.addEventListener('scroll', () => { this.stick = el.scrollHeight - el.scrollTop - el.clientHeight < 60; });
    };
    this.panelRef = (el) => { this.panel = el; };
    this.mainRef = (el) => { this.main = el; };
    this.rosterRef = (el) => { this.roster = el; };
    this.review = () => {
      const text = this.panel.querySelector('.request');
      if (!text?.clientHeight) return;
      if (text.scrollHeight - text.scrollTop <= text.clientHeight + 1) this.read = this.current;
      const unread = this.current !== this.read;
      const allow = this.panel.querySelector('.allow');
      allow.setAttribute('aria-disabled', String(unread || this.blocked || this.incomplete));
      const note = this.panel.querySelector('.review');
      const msg = this.incomplete ? T`The full text was not received, so this cannot be allowed.` : unread ? T`Scroll to the end and read it all before allowing.` : '';
      if (note.textContent !== msg) note.textContent = msg;
    };
    window.addEventListener('resize', this.review);
  }
  set(f) { this.state = { ...this.state, ...(typeof f === 'function' ? f(this.state) : f) }; this.draw(); }
  draw() { if (!this.due) { this.due = true; queueMicrotask(() => { this.due = false; this.paint(); }); } }
  dept(id) { return this.srv.depts.find((d) => d.id === id); }
  paint() {
    const s = this.state;
    if (!['form', 'meet', 'hr', 'sec'].includes(s.who) && !this.dept(s.who)) s.who = this.srv.depts.length ? 'sec' : 'form';
    const v = this.vals(), room = this.room !== s.who, key = v.approval?.key;
    const wasOpen = this.sheet, opening = !wasOpen && s.sheet;
    if (opening) this.returnTo = document.activeElement;

    // dc reuses elements by template node. When the request changes, replace the buttons and scroll position too, so a held key cannot approve twice.
    if (key !== this.current) {
      this.panel?.querySelector('.approval')?.remove();
      this.current = key;
      this.read = null;
    }
    render(document.getElementById('page'), document.getElementById('root'), v);
    document.title = T`${v.waitText ? T`(Needs you) ` : ''}AgentTower`;
    for (const el of document.querySelectorAll('.bar,main,.dock')) el.inert = s.sheet;
    if (s.sheet) {
      this.panel.setAttribute('role', 'dialog');
      this.panel.setAttribute('aria-modal', 'true');
    } else {
      this.panel.removeAttribute('role');
      this.panel.removeAttribute('aria-modal');
    }
    if (s.view !== this.page) this.main.scrollTop = 0;
    if (room || opening) this.panel.scrollTop = 0;
    if (this.roster?.isConnected && (room || this.showStaff || opening || this.target === '.approval')) this.roster.open = !!this.showStaff || (!this.mobile.matches && v.staff.length <= 4 && !key);
    if (this.list?.isConnected && (room || opening || this.stick)) {
      this.list.scrollTop = this.list.scrollHeight;
      this.stick = true;
    }
    if (key) {
      this.incomplete = v.approval.incomplete;
      this.blocked = v.approval.busy;
      this.review();
    }
    if (opening) this.panel.querySelector('.dismiss').focus({ preventScroll: true });
    if (wasOpen && !s.sheet && this.mobile.matches) {
      (this.returnTo?.isConnected ? this.returnTo : document.querySelector('.dock')).focus({ preventScroll: true });
    }
    if (this.target) {
      const el = this.panel.querySelector(this.target);
      if (el && el.getClientRects().length) {
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest' });
      }
    }
    this.target = null;
    this.showStaff = false;
    this.sheet = s.sheet;
    this.page = s.view;
    this.room = s.who;
  }
  async call(name, body) {
    try { const r = await fetch('/api/' + name, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw new Error(d.error || T`The building did not respond`); this.set({ alarm: '' }); return d; } catch (e) {
      const m = e instanceof TypeError ? T`Cannot reach the building server. Start it again.` : e.message; if (name !== 'dept') this.set({ alarm: m }); return { error: m };
    }
  }

  navigate(view) {
    const s = this.state;
    const who = ['meet', 'hr'].includes(view) ? view : view === 'book' ? 'sec'
      : ['meet', 'hr'].includes(s.who) ? (this.dept(s.previous)?.id || (this.srv.depts.length ? 'sec' : 'form')) : s.who;
    this.set({ view, who, previous: this.dept(s.who)?.id || (s.who === 'sec' ? '' : s.previous), sheet: false, ...(view === 'book' && { rec: null }) });
  }
  // ---------- the secretary ----------
  aide() { this.set((s) => ({ who: 'sec', previous: '', view: ['meet', 'book', 'all'].includes(s.view) ? s.view : 'tower', sheet: this.mobile.matches })); }
  async goPlan(n) {
    if (this.state.advancing) return;
    const many = this.srv.sec.plan?.items.length > 1;
    this.set({ advancing: true });
    const r = await this.call('go', { n });
    this.set({ advancing: false });
    if (!r.error && many) this.navigate('meet');
  }
  async pickAi(ai) { const r = await this.call('secai', { ai }); if (!r.error) this.set({ secSet: false }); }
  async language(lang) {
    const r = await this.call('lang', { lang });
    if (r.error) this.draw();
  }
  // ---------- minutes ----------
  sign(id, dept) { return JSON.stringify(this.srv.minutes.find((x) => x.id === id && x.dept === dept) || ''); }
  async record(id, dept, keep) {
    const sign = this.sign(id, dept);
    if (!keep) this.set({ view: 'book', who: 'sec', sheet: false, rec: { id, dept, sign, data: null, err: '' } });
    else this.state.rec.sign = sign;
    const q = new URLSearchParams({ id, dept });
    let data = null, err = '';
    try { const r = await fetch('/api/minutes?' + q), d = await r.json(); if (r.ok) data = d; else err = d.error || T`The building did not respond`; } catch { err = T`Cannot reach the building server. Start it again.`; }
    const now = this.state.rec;
    if (now?.id === id && now.dept === dept) this.set({ rec: { ...now, data: data || now.data, err } });
    if (!keep) this.main.scrollTop = 0;
  }
  // refresh the opened record when it changes
  fresh() { const r = this.state.rec; if (r && this.state.view === 'book' && r.sign !== this.sign(r.id, r.dept)) this.record(r.id, r.dept, true); }
  open(id, k) {
    const d = this.dept(id);
    if (!d) return;
    this.showStaff = k && d.sum?.people[k]?.st !== 'wait';
    this.target = this.showStaff ? 'summary' : waiting(d).length ? '.approval' : null;
    this.set({ who: id, view: this.state.view === 'all' ? 'all' : 'tower', selected: k, sheet: this.mobile.matches });
  }
  showWait(list) {
    const index = list.findIndex((a) => a.key === this.cursor);
    const next = list[(index + 1) % list.length];
    if (next) { this.cursor = next.key; this.open(next.id, next.k); }
  }
  form(d) {
    const s = this.state;
    if (!d && this.srv.depts.length >= this.srv.max) return;
    if (s.who !== 'form' || s.form.id !== (d?.id ?? null)) {
      this.set({ who: 'form', back: s.who === 'form' ? s.back : s.who, view: s.view === 'all' ? 'all' : 'tower',
        finds: null, form: d ? { ...EMPTY, id: d.id, name: d.name, duty: d.duty, rules: d.rules } : EMPTY });
    }
    this.target = '#d-name';
    this.set({ sheet: this.mobile.matches });
  }
  setForm(p) { this.set((s) => ({ form: { ...s.form, ...p } })); }
  async save() {
    const { id, name, duty, rules, project, busy, from, bring } = this.state.form;
    if (busy) return;
    this.setForm({ busy: true, err: '' });
    const r = await this.call('dept', { id, name, duty, rules, project, bring: !!from && bring });
    if (r.error) return this.setForm({ busy: false, err: r.error });
    this.setForm({ busy: false });
    if (r.left) this.set({ alarm: T`The original project has ${r.left} uncommitted files. The department’s copy does not include those changes.` });
    if (r.skipped) this.set({ alarm: T`${r.skipped} files were not brought over (too large, or looks like a password or key): ${list(r.skip)}` });
    if (from) this.set((s) => ({ drafts: { ...s.drafts, [r.id]: T`Look at how far this project has got and what is left, then report back to me. Do not change anything until I approve.` } }));
    if (this.dept(r.id)) this.open(r.id);
    else this.created = r.id;
  }
  // ---------- HR: manage AI ----------
  aiVals(v, s) {
    const go = (d) => (d === 'sec' ? { href: '', go: () => { this.open('sec'); this.set({ secSet: true }); } } : { href: '/' + d + '/', go: null });
    const step = (id, g) => ({ url: g.url, hasLogin: !!g.login, login: g.login, then: g.then ? T`Once it opens, type ${g.then}` : '', tip: g.tip, copyWord: s.copied === id ? T`Copied` : T`Copy`, copy: () => navigator.clipboard.writeText(g.login).then(() => this.set({ copied: id }), () => this.set({ alarm: T`Could not copy. Select the text yourself.` })) });
    const pick = (t) => () => { this.set({ hrTab: t, hrStop: '', hrNew: null }); };
    return {
      isQuota: s.hrTab !== 'ai', isAi: s.hrTab === 'ai', toQuota: pick('quota'), toAi: pick('ai'),
      linked: v.hr.list.map((q) => {
        const by = {}; for (const p of q.staff) (by[p.dept] ||= []).push(tn(p.name));
        const users = Object.entries(by).map(([d, names]) => ({ text: d === 'sec' ? list(names) : T`${this.dept(d)?.name || ''}: ${list(names)}`, ...go(d) }));
        return {
          label: q.label, on: q.on, here: q.here, dim: !q.on, word: !q.here ? T`Not found` : q.on && q.off ? T`Not ready` : q.on ? T`On` : T`Off`,
          kind: q.kind === 'model' ? T`Open models on this computer` : 'Agent', warn: q.on ? q.off || '' : '', users: users.length ? T`used by ${q.staff.length} people` : T`Nobody yet`,
          stop: s.hrStop === q.id && users.length ? users : null, stopText: T`Switch ${q.staff.length} people to another AI first, then come back to turn off ${q.label}:`,
          flip: () => { if (q.on && q.staff.length) return this.set({ hrStop: s.hrStop === q.id ? '' : q.id }); this.set({ hrStop: '' }); this.call('ai', { id: q.id, on: !q.on }); },
          how: q.guide && q.on && q.here && !q.uses && (q.guide.login || q.guide.tip) ? { ...step(q.id, q.guide), url: q.guide.tip ? q.guide.url : '' } : null
        };
      }),
      more: v.hr.more.map((m) => ({ label: m.label, good: m.good, ...step(m.id, m) })), noMore: !v.hr.more.length && !v.hr.busy,
      find: async () => { if (s.hrNew === 'busy') return; this.set({ hrNew: 'busy' }); const r = await this.call('rescan', {}); this.set({ hrNew: r.error ? null : r.fresh }); },
      finding: s.hrNew === 'busy', found: s.hrNew === 'busy' ? T`Looking…` : !s.hrNew ? '' : s.hrNew.length ? T`Found ${list(s.hrNew)}. You can choose it now.` : T`Nothing new found. If you just installed one, close the building and open it again.`
    };
  }

  // ---------- importing projects that AI agents are working on ----------
  async find() {
    if (this.state.finds?.busy) return;
    this.set({ finds: { busy: true, list: [], err: '' } });
    const r = await this.call('finds', {});
    this.set({ finds: { busy: false, list: r.list || [], err: r.error || '' } });
  }
  async take(p) {
    if (p.used || !p.git || this.state.finds?.taking) return;
    this.set((s) => ({ finds: { ...s.finds, taking: p.dir } }));
    const r = await this.call('peek', { dir: p.dir });
    if (r.error) return this.set((s) => ({ finds: { ...s.finds, taking: '', err: r.error } }));
    const base = p.name.replace(/[<>|\uff5c\n\uff1a:]/g, '').trim(), has = (n) => this.srv.depts.some((d) => d.name === n); let name = [...base].slice(0, 12).join(''); for (let i = 2; has(name); i++) name = [...base].slice(0, 9).join('') + ' ' + i;
    this.set({ finds: null });
    this.setForm({ name, duty: T`Carry on with the project “${p.name}”`, project: p.dir, err: '', from: { ...p, ...r }, bring: r.changed + r.fresh > 0 });
    this.target = '#d-name'; this.draw();
  }
  async close() {
    const f = this.state.form;
    if (!f.id || !f.confirm || f.busy) return;
    this.setForm({ busy: true });
    const r = await this.call('close', { id: f.id });
    if (r.error) this.setForm({ busy: false, err: r.error });
    else this.set({ who: this.srv.depts.find((x) => x.id !== f.id)?.id || 'form', form: EMPTY, sheet: false });
  }
  async send() {
    const who = this.state.who, text = this.state.drafts[who] || '';
    if (!text.trim()) return;
    this.set((s) => ({ drafts: { ...s.drafts, [who]: '' } }));
    const r = who === 'meet' ? await this.call('meetsay', { text }) : who === 'sec' ? await this.call('sec', { text }) : await this.call('say', { id: who, text });
    if (r.error) this.set((s) => ({ drafts: { ...s.drafts, [who]: [text, s.drafts[who]].filter(Boolean).join('\n') } }));
  }
  async answer({ id, k, key }, ok) {
    const d = this.dept(id), p = d?.sum?.people[k];
    if (!d?.up || p?.st !== 'wait' || !p.ask || !p.askId || key !== this.current || key !== requestKey(id, k, p) || this.pending.has(key) || this.state.lost) return;
    if (ok && this.incomplete) return;
    if (ok && this.read !== key) return this.panel.querySelector('.request')?.focus();
    this.pending.add(key);
    this.draw();
    const result = await this.call('answer', { id, who: k, ask: p.askId, ok });
    // even after a successful reply, wait for the event that replaces the old request; no second submission until then.
    if (result.error) { this.pending.delete(key); this.draw(); }
  }
  approval(d, waits) {
    if (!d) return null;
    const list = waits.filter((a) => a.id === d.id);
    const a = list.find((a) => a.k === this.state.selected) || list[0];
    if (!a) return null;
    const p = d.sum.people[a.k], complete = !!(p.ask && p.askId);
    return {
      ...draw(p), key: a.key, name: label(a.k, p), task: jobOf(d.sum, a.k),
      incomplete: !!p.askCut,
      ask: p.ask, missing: !complete, busy: !complete || this.pending.has(a.key) || this.state.lost || !d.up,
      position: (list.indexOf(a) + 1) + ' / ' + list.length,
      next: list.length > 1 ? () => this.open(d.id, list[(list.indexOf(a) + 1) % list.length].k) : null,
      allow: () => this.answer(a, true), deny: () => this.answer(a, false)
    };
  }

  vals() {
    const s = this.state, v = this.srv, m = v.meet, who = s.who, d = this.dept(who), sum = d?.sum;
    const isSec = who === 'sec', sec = this.secVals(v, s);
    const isForm = who === 'form', isMeet = who === 'meet', isHr = who === 'hr', vTower = s.view === 'tower';
    const name = (id) => id === 'sec' ? T`Secretary` : this.dept(id)?.name || T`Closed department`;
    const waits = v.depts.flatMap((x) => waiting(x).map((k) => ({ id: x.id, k, key: requestKey(x.id, k, x.sum.people[k]) })));
    for (const key of this.pending) if (!waits.some((a) => a.key === key)) this.pending.delete(key);
    const hr = accounts(v);
    const views = NAV.map(([id, label, icon]) => ({
      icon, label, on: s.view === id, go: () => this.navigate(id), level: id === 'hr' ? hr.level : '',
      a11y: id === 'hr' && hr.level ? T`${label}, ${hr.state}` : label
    }));
    const floors = vTower ? [...v.depts].reverse().map((x) => floorFor(x, x.id === who, m, (id, k) => this.open(id, k))) : [];
    const seats = seatsFor(v.depts, m);
    const approval = this.approval(d, waits);
    const staff = d ? keys(d).map((k) => {
      const p = sum.people[k], hot = d.up && p.st === 'wait';
      return {
        ...draw(p), name: label(k, p), job: jobOf(sum, k) || (k === 'gm' ? p.aiLabel : p.role),
        status: d.up ? STATUS[p.st].text : T`Paused`, ink: d.up ? STATUS[p.st].ink : '#575f60', hot, normal: !hot, go: () => this.open(d.id, k)
      };
    }) : [];
    const taskOf = (x) => {
      const id = x.see;
      return id && sum.tasks.some((t) => t.id === id) ? `/${d.id}/#${id}` : '';
    };
    const full = v.depts.length >= v.max, f = s.form, fd = this.dept(f.id), gm = d && GM(d);
    const on = d?.up && sum?.ready;
    const cur = isForm ? { ...(fd ? draw(GM(fd)) : draw({ c: 'orange', h: 'soft', top: 'antenna', eye: 'dot', tie: 'tie' })),
      name: f.name.trim() || T`New department`, role: fd ? T`Press Save when done` : T`Once it is open, go in to choose an AI and hire staff` }
      : isMeet ? ROOM : isHr ? PEOPLE : isSec ? sec.cur
      : { ...draw(gm), name: T`${d.name} manager`, role: inRoom(m, d.id) ? T`In a meeting on the top floor` : d.duty, href: '/' + d.id + '/' };
    const talk = m.wait.length, phase = talk ? T`${['', T`Reporting`, T`Responding`, T`Summing up`][m.step]}, waiting for ${list(m.wait.map(name))}` : [T`No meeting`, T`Reports done, responses next`, T`Responses done, summary next`, T`Summed up, waiting for your OK`, T`Meeting over`][m.step];
    const able = v.depts.filter((x) => x.up && x.sum && x.sum.ready), going = able.filter((x) => !s.off[x.id]).map((x) => x.id), host = going.includes(s.host) ? s.host : going[0];
    const todo = v.depts.filter((x) => m.todo[x.id]).map((x) => ({ name: x.name, text: m.todo[x.id] }));
    const rounds = []; for (const x of m.log) { if (x.by === 'note') rounds.push({ title: x.text, sum: !!x.sum, items: [] }); else if (rounds.length) { const g = this.dept(x.by); rounds.at(-1).items.push({ ...(g ? draw(GM(g)) : x.by === 'sec' && v.sec.face ? draw(v.sec.face) : {}), name: x.by === 'me' ? T`You` : name(x.by), text: x.text, bg: x.by === 'me' ? '#17212B' : rounds.at(-1).sum ? '#FFF3D1' : '#EEF3EF', ink: x.by === 'me' ? '#FFFFFF' : '#17212B' }); } }
    const cols = [[T`To do`, ['todo']], [T`Working`, ['work', 'stuck']], [T`Reviewing`, ['check']], [T`Done`, ['done']]].map(([title, keys]) => {
      const items = v.depts.flatMap((x) => (x.sum ? x.sum.tasks : []).filter((t) => keys.includes(t.s)).map((t) => { const p = x.sum.people[t.by], u = t.s === 'work' && p && p.st === 'wait' ? STATUS.wait : STATUS[t.s]; return { at: t.endAt || t.since || t.at, dept: x.name, status: u.text, ink: u.ink, t: t.t, sub: T`${p ? p.name : T`Former staff`}, ${ago(t)}`, err: t.s === 'stuck' ? t.err : '', href: `/${x.id}/#${t.id}` }; })).sort((a, b) => b.at - a.at);
      return { title, items, count: items.length, empty: !items.length };
    });
    const stepBusy = !!(talk || s.advancing || (!m.step && going.length < 2));
    const hide = () => this.set({ sheet: false });
    return {
      views, view: s.view, sheet: s.sheet, cur, people: PEOPLE, isForm, isMeet, isHr, isSec, sec, isDept: !!d,
      vTower, vAll: s.view === 'all', vMeet: s.view === 'meet', vHr: s.view === 'hr', vBook: s.view === 'book', book: this.bookVals(v, s),
      lang: v.lang, onLang: (e) => this.language(e.target.value),
      dockText: isForm ? (fd ? T`Edit settings` : T`Open department`) : isMeet ? (m.step ? T`Meeting controls` : T`Hold a meeting`) : isHr ? T`Staff list` : isSec ? (sec.plan ? T`See proposal` : sec.needAi ? T`Choose AI` : T`Ask secretary`) : approval ? T`Review request` : on ? T`Talk and assign` : T`See department`,
      expand: () => { if (approval) this.target = '.approval'; this.set({ sheet: true }); },
      hide, onShellKey: (e) => {
        if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return;
        if (s.sheet) return hide();
        const menu = this.main.querySelector('.jump details');
        if (menu?.open) { menu.open = false; menu.querySelector('summary').focus(); }
      },
      empty: !v.depts.length, full, canAdd: !full, addText: full ? T`Full: ${v.max} departments` : T`Add department`,
      addShort: full ? T`Full` : T`Add`, adding: isForm && !f.id, add: () => this.form(null), edit: () => this.form(d),
      alarm: s.lost ? T`Cannot reach the building server. Waiting to reconnect.` : s.alarm,
      goWait: () => this.showWait(waits), waitText: waits.length ? T`${waits.length} to approve` : '',
      jump: floors.length > 3 ? {
        items: [T`Top floor: Boardroom`, ...floors.map((f) => f.floor + ' ' + f.name), T`Ground floor: HR`].map((label, i) => ({
          label, go: () => {
            this.main.querySelector('.jump details').open = false;
            const target = this.main.querySelectorAll('.level')[i];
            target?.scrollIntoView({ block: 'center' });
            target?.querySelector('.sign').focus({ preventScroll: true });
          }
        }))
      } : null,
      floors, cols, backTower: () => this.navigate('tower'),
      hr: { ...hr, go: () => { this.set({ hrTab: 'quota', hrStop: '', hrNew: null }); this.navigate('hr'); }, again: () => { if (!hr.busy) this.call('quota', {}); }, ...this.aiVals(v, s) },
      f: {
        ...f, original: fd?.name, plain: !(s.finds && !fd), canFind: !fd && !s.finds && !f.from, find: () => this.find(),
        finds: s.finds && !fd ? { busy: s.finds.busy, err: s.finds.err, none: !s.finds.busy && !s.finds.err && !s.finds.list.length, back: () => this.set({ finds: null }), again: () => this.find(),
          list: s.finds.list.map((p) => ({ name: p.name, short: p.short + (p.branch ? ' · ' + p.branch : ''), by: T`${list(p.by.map((x) => x.label))}, ${when(p.at)}`, why: p.used ? T`Already in “${p.used}”` : p.git ? s.finds.taking === p.dir ? T`Checking…` : '' : T`Not a git project, so it cannot be imported yet`, off: !!p.used || !p.git, pick: () => this.take(p) })) } : null,
        from: f.from ? { name: f.from.name, short: f.from.short, by: T`Worked on by ${list(f.from.by.map((x) => x.label))}. Last active: ${when(f.from.at)}`, loose: f.from.changed + f.from.fresh ? T`${f.from.changed + f.from.fresh} uncommitted changes` : '', bring: f.bring, flip: () => this.setForm({ bring: !f.bring }), undo: () => { this.setForm({ from: null, project: '', bring: false }); this.find(); } } : null,
        samples: fd || f.from ? null : SAMPLES.map(([name, duty]) => ({ name, pick: () => this.setForm({ name, duty }) })),
        setName: (e) => this.setForm({ name: e.target.value }), setDuty: (e) => this.setForm({ duty: e.target.value }),
        setRules: (e) => this.setForm({ rules: e.target.value }), setProject: (e) => this.setForm({ project: e.target.value }),
        linked: fd?.project ? T`${fd.project.src}. The department works on a copy (branch ${fd.project.branch})` : '',
        canLink: !fd?.project && !f.from, canClose: !!fd && !f.confirm, ask: () => this.setForm({ confirm: true }),
        close: () => this.close(), keep: () => this.setForm({ confirm: false }),
        save: () => this.save(), saveLabel: f.busy ? (f.project.trim() ? T`Making a copy. Big projects take a while…` : T`Working…`) : fd ? T`Save` : T`Open department`,
        canCancel: !!v.depts.length, cancel: () => {
          if (f.busy) return;
          if (s.back === 'hr' || s.back === 'meet') this.navigate(s.back);
          else if (s.back === 'sec') this.aide();
          else this.open(this.dept(s.back)?.id || v.depts[0].id);
        }
      },
      top: { board: m.step ? m.topic : T`Meeting room free`, phase, seats, density: seats.length > 5 ? 'crowded' : '',
        text: seats.length ? T`In a meeting · ${seats.length} managers` : m.step ? phase : T`Hold a boardroom meeting`, aide: sec.face && { ...sec.face, go: () => this.aide() }, go: () => this.navigate('meet') },
      canEnd: m.step > 0 && m.step < 4, endLabel: m.step === 3 && todo.length ? T`End without handing out` : T`End meeting`, end: () => this.call('adjourn', {}),
      openRec: m.step === 4 && m.rec ? () => this.record(m.rec, '') : null, askSec: () => this.aide(), noSec: !v.sec.ready,
      lead: rounds.filter((r) => r.sum), rounds: rounds.filter((r) => !r.sum), idle: !m.step, todo, hasTodo: todo.length > 0, topic: s.topic, onTopic: (e) => this.set({ topic: e.target.value }),
      attending: m.step ? list(m.who.map(name)) : '',
      guests: able.map((x) => ({ on: !s.off[x.id], label: x.name + (s.off[x.id] ? T` not needed` : T` attending`),
        go: () => this.set((z) => ({ off: { ...z.off, [x.id]: !z.off[x.id] } })) })),
      hosts: going.map((id) => ({ on: id === host, label: name(id), go: () => this.set({ host: id }) })),
      next: async () => {
        if (stepBusy || this.state.advancing) return;
        this.set({ advancing: true });
        const r = await this.call('meet', { topic: s.topic, who: going, host });
        this.set({ advancing: false, ...(!r.error && m.step === 4 ? { topic: '' } : {}) });
        if (!r.error && this.state.who === 'meet' && m.step !== 4) hide();
      },
      stepBusy, stepLabel: talk ? (m.step === 3 ? T`Summing up` : T`Waiting for ${talk} departments`) : m.step === 3 ? (todo.length ? T`Agree and hand out` : T`Finish meeting`)
        : [T`Call everyone up to report`, T`Next round: responses`, v.sec.ready ? T`Ask the secretary to sum up` : T`Ask ${name(m.host)} to sum up`, '', T`New meeting`][m.step],
      stepNote: !m.step ? (able.length < 2 ? T`At least two departments need an AI for their manager before a meeting can start.` : going.length < 2 ? T`Invite at least two departments.` : T`Each department uses one AI call per round. What is said goes to the AI each department uses.`)
        : m.step === 3 && !talk && todo.length ? T`Nothing is handed out until you press this. Managers then assign their staff.` : '',
      staff, hasStaff: staff.length, noStaff: sum && !sum.order.length ? T`No staff yet. Open the office and hire someone before assigning work.` : '',
      rosterText: sum ? T`Staff · ${sum.order.length} people${waiting(d).length ? T` · ${waiting(d).length} to approve` : ''}` : '',
      approval, review: this.review,
      project: d?.project ? T`Copy of project ${d.project.name}. ${sum?.changed == null ? '' : sum.changed ? T`${sum.changed} files changed, not committed.` : T`No changes.`}` : '',
      folder: () => this.call('folder', { id: d.id }),
      down: d && !d.up && (d.err || (d.dead ? T`The department has stopped` : T`Opening the department…`)), dead: d?.dead,
      again: () => this.call('again', { id: d.id }), needAi: d?.up && sum && !sum.ready,
      msgs: (sum?.log || []).map((x) => ({
        ...draw(gm), name: gm.name, text: x.text, see: x.by === 'note' ? taskOf(x) : '',
        isNote: x.by === 'note', isMe: x.by === 'me', isThem: x.by !== 'note' && x.by !== 'me'
      })),
      thinking: d?.up && sum && !['free', 'wait'].includes(gm.st) ? gm.st === 'board' ? T`The manager is in the boardroom…` : T`The manager is thinking…` : '',
      canSay: on || (isSec && sec.on) || (isMeet && m.step > 0 && m.step < 3), hint: isSec ? T`Tell the secretary what you want done` : isMeet ? T`Add a point for the next round` : d ? T`Assign work to ${d.name}` : '',
      sendLabel: isMeet || isSec ? T`Send` : T`Assign`, draft: s.drafts[who] || '',
      onDraft: (e) => { const x = e.target.value; this.set((z) => ({ drafts: { ...z.drafts, [who]: x } })); },
      onKey: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); this.send(); } },
      send: () => this.send(), listRef: this.listRef, panelRef: this.panelRef, mainRef: this.mainRef, rosterRef: this.rosterRef
    };
  }
  secVals(v, s) {
    const x = v.sec, f = x.face, p = x.plan, many = p?.items.length > 1, look = f ? draw(f) : {};
    return {
      face: f && { ...look, name: tn(f.name), status: x.ready ? STATUS[f.st].text : T`No AI chosen`, dot: x.ready ? STATUS[f.st].dot : '#C9341F', ink: x.ready ? STATUS[f.st].ink : '#B52C18' },
      cur: { ...look, name: T`Secretary`, role: T`Plans meetings and tracks follow-ups. Never approves for you` },
      on: x.up && x.ready && !s.secSet, needAi: x.up && !x.ready, picking: x.up && (!x.ready || s.secSet), canChange: x.up && x.ready && !s.secSet, change: () => this.set({ secSet: true }), keep: x.ready ? () => this.set({ secSet: false }) : null,
      ais: x.ais.map((a) => ({ label: a.label, good: a.off || a.good, off: !!a.off, on: a.id === x.ai, pick: () => { if (!a.off) this.pickAi(a.id); } })), noAis: !x.ais.length, look: () => this.call('seclook', {}),
      toHr: () => { this.set({ hrTab: 'ai' }); this.navigate('hr'); },
      down: !x.up && (x.err || T`Opening the secretary…`), dead: x.dead, again: () => this.call('again', { id: 'sec' }),
      now: v.meet.step > 0 && v.meet.step < 4 ? { text: v.meet.step === 3 && !v.meet.wait.length ? T`“${v.meet.topic}” is summed up and waiting for your OK` : T`In a meeting: ${v.meet.topic}`, hot: v.meet.step === 3 && !v.meet.wait.length, go: () => this.navigate('meet') } : null,
      msgs: x.log.map((m) => ({ ...look, name: T`Secretary`, text: m.text, isNote: m.by === 'note', isMe: m.by === 'me', isThem: m.by !== 'note' && m.by !== 'me' })),
      blank: x.up && x.ready && !x.log.length, ideas: [T`Ask every department for a progress report`, T`What needs my decision right now?`].map((text) => ({ text, go: () => this.set((z) => ({ drafts: { ...z.drafts, sec: text } })) })),
      thinking: x.up && f && f.st !== 'free' ? T`The secretary is thinking…` : '',
      plan: p && {
        title: p.title, items: p.items.map((i) => ({ name: i.name, text: i.text })), kind: many ? T`Proposed boardroom meeting` : T`Proposed direct request`,
        lost: p.lost.length ? T`“${list(p.lost)}” was not found and has been left out.` : '', any: p.items.length > 0,
        cost: many ? T`About ${p.items.length * 2 + 1} AI calls: each department answers twice and the secretary sums up once. It then waits for your OK.` : T`No meeting. This goes straight to the department’s manager.`,
        label: s.advancing ? T`Working…` : many ? T`Hold meeting` : T`Hand out`, busy: !!s.advancing, go: () => this.goPlan(p.n), drop: () => this.call('drop', {})
      },
      live: v.live.map((l) => ({ title: tn(l.title), over: l.over, items: followOf(l.items).map((i) => ({ ...i, href: this.dept(i.id) ? '/' + i.id + '/' : '' })), open: l.ref.startsWith('M') ? () => this.record(l.ref, '') : null })),
      hasLive: v.live.length > 0, liveText: T`Follow-ups · ${v.live.filter((l) => !l.over).length} open`
    };
  }
  bookVals(v, s) {
    const place = (id) => id ? this.dept(id)?.name || T`Closed department` : T`Boardroom`, r = s.rec;
    const used = ['', ...v.depts.map((d) => d.id)].filter((id) => v.minutes.some((x) => x.dept === id)), at = used.includes(s.place) ? s.place : 'all';
    const face = (dept) => (by) => by === 'sec' && v.sec.face ? draw(v.sec.face) : dept ? (this.dept(dept)?.sum?.people[by] ? draw(this.dept(dept).sum.people[by]) : {}) : this.dept(by) ? draw(GM(this.dept(by))) : {};
    return {
      isList: !r, isOne: !!r, err: r?.err, loading: r && !r.data && !r.err, back: () => this.set({ rec: null }),
      one: r?.data && pageOf(r.data, place(r.dept), face(r.dept), '/api/minutes?' + new URLSearchParams({ id: r.id, dept: r.dept, as: 'text' })),
      places: used.length > 1 ? ['all', ...used].map((id) => ({ on: id === at, label: id === 'all' ? T`All` : place(id), go: () => this.set({ place: id }) })) : null,
      rows: v.minutes.filter((x) => at === 'all' || x.dept === at).map((x) => ({ ...rowOf(x, place(x.dept)), go: () => this.record(x.id, x.dept) })), none: !v.minutes.length
    };
  }
}

translate(document.getElementById('page').content);
translate(document.body);
let b;
const wire = new EventSource('/api/events');
wire.onmessage = (e) => {
  const v = JSON.parse(e.data);
  if (v.lang && v.lang !== langNow()) { // language changed: keep the typed text and load again
    if (b) try { const { view, who, drafts, topic, off, host, hrTab, form } = b.state; sessionStorage.setItem('kept', JSON.stringify({ view, who, drafts, topic, off, host, hrTab, form: { ...form, err: '', confirm: false, busy: false } })); } catch {}
    return location.reload();
  }
  if (!b) {
    window.building = b = new Building(v);
    try { Object.assign(b.state, JSON.parse(sessionStorage.getItem('kept'))); sessionStorage.removeItem('kept'); } catch {}
  }
  else { b.srv = v; b.state.lost = false; }
  if (b.created && b.dept(b.created)) { b.open(b.created); b.created = null; }
  b.fresh();
  b.draw();
};
wire.onerror = () => {
  if (b) b.set({ lost: true });
  else document.getElementById('root').textContent = T`Cannot reach the building server. Waiting to reconnect.`;
};
setInterval(() => b && b.draw(), 20000);
