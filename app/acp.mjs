// Other agents: the Agent Client Protocol (agentclientprotocol.com), a shared interface that many agents speak.
// The agent itself decides when to ask. Whatever it asks always goes to the user to press.
import { Line, oops, show } from './line.mjs';
import { pickEffort } from './tune.mjs';
import { t as T } from './public/lang.js';

const needLogin = (e) => e.code === -32000 || /auth|log ?in|credential/i.test(e.message);
const choices = (o) => (o?.options || []).flatMap((x) => x.options || [x]).filter((x) => typeof x?.value === 'string'); // some agents group their options
const text = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.join(' ') : '');

export class Acp extends Line {
  constructor(...x) { super(...x); this.n = 0; this.wait = new Map(); this.calls = new Map(); this.segs = null; }
  call(method, params) { return new Promise((ok, no) => { this.wait.set(++this.n, (m) => (m.error ? no(oops(this.explain(m.error), { code: m.error.code })) : ok(m.result || {}))); this.put({ jsonrpc: '2.0', id: this.n, method, params }); }); }
  explain(e) {
    const m = [e.message, typeof e.data === 'string' ? e.data : e.data?.message || e.data?.details].filter(Boolean).join(T`: `) || T`Unknown reason`, cmd = this.a.cmd;
    if (/trust/i.test(m) && /workspace|folder|director/i.test(m)) return T`${this.a.label} wants you to trust the working folder first. In a terminal, run cd "${this.cwd}" && ${cmd}, look at what it asks, choose to trust it, then come back and try again.`;
    return (needLogin({ code: e.code, message: m }) ? T`${this.a.label} is not signed in. Run ${cmd} in a terminal and sign in once: ` : '') + m;
  }
  async begin(sid) {
    this.launch(this.a.cmd, this.a.args || []);
    const i = await this.call('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'agenttower', title: 'AgentTower', version: '1.0.0' } });
    if (i.protocolVersion !== 1) throw oops(T`${this.a.label} uses an interface version (${i.protocolVersion}) that is not supported yet.`);
    const can = i.agentCapabilities || {}, base = { cwd: this.cwd, mcpServers: [] };
    let r;
    if (sid) {
      const how = can.sessionCapabilities?.resume ? 'session/resume' : can.loadSession ? 'session/load' : '';
      if (!how) throw oops(T`It cannot pick up an old conversation`, { gone: true });
      try { r = await this.call(how, { sessionId: sid, ...base }); } catch (e) { throw oops(e.message, { gone: !this.dead && !needLogin(e) }); }
    } else r = await this.call('session/new', base);
    this.learn(r.configOptions);
    const id = sid || r.sessionId, now = r.modes?.currentModeId || '', modes = (r.modes?.availableModes || []).map((m) => m.id);
    if (this.a.readonly) { const m = ['ask', 'plan', 'read-only', 'readonly'].find((x) => modes.includes(x)); if (m && m !== now) await this.call('session/set_mode', { sessionId: id, modeId: m }); }
    else if (/bypass|yolo|auto|dont|full.?access/i.test(now)) this.warn = T`${this.a.label} is in “${now}” mode and may act without asking you. To approve each step, change this in its own settings.`;
    return id;
  }
  // Model and effort: ACP session config options. If the agent reports none there is nothing to choose, and its own setting is used
  learn(c) { if (Array.isArray(c)) this.cfg = c; }
  opt(kind) { const o = this.cfg?.find((x) => x.category === kind); return choices(o).length ? o : null; }
  now() { const m = this.opt('model'), e = this.opt('thought_level'); return m || e ? { model: m?.currentValue || '', label: choices(m).find((x) => x.value === m.currentValue)?.name || m?.currentValue || '', effort: e?.currentValue || '', efforts: choices(e).map((x) => x.value) } : null; }
  async pick(o, value) { this.learn((await this.call('session/set_config_option', { sessionId: this.sid, configId: o.id, value })).configOptions); }
  async tune(want, own) {
    try {
      const m = this.opt('model'), to = want.model || own?.model || '';
      if (m && to && !choices(m).some((x) => x.value === to)) this.heed(T`${this.a.label} does not offer “${to}” right now, so its own setting is used.`); else if (m && to && to !== m.currentValue) await this.pick(m, to);
      const e = this.opt('thought_level'), lv = pickEffort(choices(e).map((x) => x.value), want, this.now()?.model === own?.model ? own?.effort : '');
      if (e && lv && lv !== e.currentValue) await this.pick(e, lv);
    } catch (x) { if (this.dead) throw x; this.heed(T`${this.a.label} could not change the model or effort this time, so its own setting is used: ${x.message}`); }
    return this.now();
  }
  // Ask, model by model, which effort levels exist. This only changes an empty conversation and gives the agent no work
  async all() {
    const own = this.now(); if (!own) return null;
    const m = this.opt('model'), models = [];
    for (const x of choices(m).slice(0, 60)) { let efforts = own.efforts; if (x.value !== own.model) try { await this.pick(m, x.value); efforts = this.now().efforts; } catch (e) { if (this.dead) throw e; continue; } models.push({ id: x.value, label: x.name || x.value, efforts }); }
    return { ...own, models };
  }
  send(msg, again) {
    this.halted = false; this.segs = ['']; this.calls.clear(); this.refused = false;
    this.call('session/prompt', { sessionId: this.sid, prompt: [{ type: 'text', text: msg }] }).then((r) => {
      const said = this.segs.map((x) => x.trim()).filter(Boolean).at(-1) || '', cut = this.a.readonly && this.refused && !this.halted && !this.segs.at(-1).trim(); this.segs = null;
      if (cut && !again) return this.send('[Office] A manager cannot run commands or change files, so that step did not happen; do not try it again. Answer the message above with what you already know and have read, and assign hands-on work to staff.', true);
      if (cut) return this.end?.({ text: T`It tried to do the work itself, but a manager can only read and assign, so it stopped without an answer. Ask again, or tell it to assign someone.` });
      if (r.stopReason === 'refusal') return this.end?.({ error: T`It refused this request${said ? T`: ${said}` : ''}` });
      if (/^max_/.test(r.stopReason)) return this.end?.(said ? { text: T`${said}\n\n(It hit its limit and stopped, so this may be unfinished)` } : { error: T`It hit its limit and stopped before finishing` });
      this.end?.({ text: said || (this.refused ? T`You denied one step, so it stopped without leaving a message.` : '') });
    }, (e) => { this.segs = null; this.end?.({ error: (/quota|usage limit|rate.?limit|insufficient|credit/i.test(e.message) ? T`Out of quota: ` : '') + e.message, lost: /connection|network|socket|stream closed/i.test(e.message) }); });
  }
  stop() { this.halted = true; this.put({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: this.sid } }); for (const [id, q] of [...this.asks]) { q.cancel?.(); this.drop(id); } }
  hear(m) {
    if (m.id != null && !m.method) { const f = this.wait.get(m.id); this.wait.delete(m.id); return f?.(m); }
    if (m.id != null) return m.method === 'session/request_permission' ? this.asked(m.id, m.params) : this.put({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'AgentTower does not support ' + m.method } });
    const u = m.params?.update;
    if (u?.sessionUpdate === 'config_option_update') return this.learn(u.configOptions);
    if (m.method !== 'session/update' || !this.segs || m.params.sessionId !== this.sid) return; // ignore old messages replayed while a conversation is being loaded
    if (u.sessionUpdate === 'agent_message_chunk') { if (u.content?.type === 'text') this.segs[this.segs.length - 1] += u.content.text; }
    else if (/^tool_call/.test(u.sessionUpdate)) { if (u.sessionUpdate === 'tool_call') this.segs.push(''); this.merge(u); }
  }
  merge(u) { const was = this.calls.get(u.toolCallId) || {}, c = { ...was }; for (const [k, v] of Object.entries(u)) if (v != null) c[k] = k === 'rawInput' && was.rawInput ? { ...was.rawInput, ...v } : v; this.calls.set(u.toolCallId, c); return c; }
  asked(id, p) {
    const reply = (outcome) => this.put({ jsonrpc: '2.0', id, result: { outcome } }), opt = (kind) => (p.options || []).find((o) => o.kind === kind);
    const once = opt('allow_once'), no = opt('reject_once'), cancel = () => reply({ outcome: 'cancelled' });
    const pick = (ok) => { if (!ok) this.refused = true; const o = ok ? once : no; o ? reply({ outcome: 'selected', optionId: o.optionId }) : cancel(); };
    if (this.a.readonly || p.sessionId !== this.sid) return pick(false); // a manager only looks and never does the work itself
    // Never picks "always allow" for the user: if there is no "just this once" option, it counts as Deny
    this.ask(id, this.words(this.merge(p.toolCall)) + (once ? '' : T`\n\n(It offers no “just this once” option, so pressing Allow still counts as Deny)`), pick, cancel);
  }
  words(c) {
    const i = c.rawInput || {}, cmd = text(i.command ?? i.cmd), parts = c.content || [], out = [];
    if (cmd) out.push(T`Run a command:\n${cmd}${text(i.cwd) && i.cwd !== this.cwd ? T`\nin ${i.cwd}` : ''}`);
    for (const d of parts) if (d.type === 'diff') out.push(d.oldText ? T`Change file ${d.path}\n\nFrom:\n${d.oldText}\n\nTo:\n${d.newText}` : T`Write file ${d.path}\n\n${d.newText}`);
    if (!out.length) out.push((c.title || T`It did not say what it wants to do. Better not to allow it`) + (Object.keys(i).length ? '\n' + JSON.stringify(i, null, 1) : ''), ...(c.locations || []).map((l) => l.path));
    const says = parts.filter((d) => d.type === 'content' && d.content?.type === 'text').map((d) => d.content.text.trim()).filter(Boolean).join('\n');
    return out.join('\n\n') + (says ? T`\n\nIt says: ${says}` : '');
  }
}
