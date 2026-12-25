// Each person opens their AI's own tool and talks through the interface that tool offers to other programs.
// Sign-in, quota and permissions belong to that tool. Anything that needs approval goes to the user; nothing is approved here automatically.
import { randomUUID } from 'node:crypto';
import { Line, oops, NO } from './line.mjs';
import { Acp } from './acp.mjs';
import { Local } from './local.mjs';
import { pickEffort } from './tune.mjs';
import { t as T, locale } from './public/lang.js';

class Codex extends Line {
  constructor(...x) { super(...x); this.n = 0; this.wait = new Map(); this.items = new Map(); }
  call(method, params) { return new Promise((ok, no) => { this.wait.set(++this.n, (m) => (m.error ? no(oops(m.error.message || T`Unknown reason`)) : ok(m.result))); this.put({ id: this.n, method, params }); }); }
  async begin(sid) {
    this.launch('codex', ['app-server']);
    await this.call('initialize', { clientInfo: { name: 'agenttower', title: 'AgentTower', version: '1.0.0' } });
    this.put({ method: 'initialized' });
    // until OpenAI confirms that ChatGPT plans may be used this way, only API key sign-ins are accepted
    if (this.a.apiOnly && (await this.call('account/read', {})).account?.type === 'chatgpt') throw oops(T`Codex in AgentTower needs an API key sign-in (codex login --with-api-key). A ChatGPT plan cannot be used.`);
    // may write only in the working folder, with no network; anything beyond that needs the user's approval
    const p = { cwd: this.cwd, sandbox: this.a.readonly ? 'read-only' : 'workspace-write', approvalPolicy: 'on-request', approvalsReviewer: 'user', ...(this.a.model && { model: this.a.model }) };
    if (this.a.tune) this.list = (await this.call('model/list', {}).catch(() => null))?.data?.filter((x) => !x.hidden) || [];
    const got = (r) => { this.own = { model: r.model || '', effort: r.reasoningEffort || '' }; return r.thread.id; };
    if (!sid) return got(await this.call('thread/start', p));
    try { return got(await this.call('thread/resume', { ...p, threadId: sid, excludeTurns: true })); } catch (e) { throw oops(e.message, { gone: /not found|no rollout|unknown thread|invalid thread/i.test(e.message) }); }
  }
  // model and effort are sent with every turn
  model(id) { const x = this.list?.find((y) => y.model === id || y.id === id); return { model: id, label: x?.displayName || id, def: x?.defaultReasoningEffort || '', efforts: (x?.supportedReasoningEfforts || []).map((y) => y.reasoningEffort) }; }
  now() { return this.list?.length ? { ...this.model(this.own.model), effort: this.own.effort } : null; }
  all() { return this.now() && { ...this.now(), models: this.list.map((x) => { const { model, label, efforts } = this.model(x.model || x.id); return { id: model, label, efforts }; }) }; }
  tune(want, own) {
    if (!this.list?.length) return null;
    let id = want.model || own?.model || this.own.model;
    if (want.model && !this.list.some((x) => x.model === id || x.id === id)) { this.heed(T`${this.a.label} does not offer “${id}” right now, so its own setting is used.`); id = own?.model || this.own.model; }
    const m = this.model(id), effort = pickEffort(m.efforts, want, id === own?.model ? own.effort : m.def);
    this.use = { ...(id && { model: id }), ...(effort && { effort }) };
    return { ...m, effort };
  }
  send(text) {
    this.said = []; this.tid = null; this.why = ''; this.items.clear();
    this.call('turn/start', { threadId: this.sid, ...(this.a.effort && { effort: this.a.effort }), ...this.use, input: [{ type: 'text', text, text_elements: [] }] })
      .then((r) => { this.tid = r.turn.id; if (this.next != null) this.stop(); }, (e) => this.end?.({ error: e.message }));
  }
  stop() { if (this.tid) this.call('turn/interrupt', { threadId: this.sid, turnId: this.tid }).catch(() => {}); }
  hear(m) {
    const p = m.params || {};
    if (m.id != null && !m.method) { const f = this.wait.get(m.id); this.wait.delete(m.id); f?.(m); return; }
    if (m.id != null) return this.asked(m, p);
    if (m.method === 'serverRequest/resolved') return this.drop(p.requestId);
    if (p.item) this.items.set(p.item.id, p.item);
    if (p.threadId !== this.sid) return;
    if (m.method === 'item/completed' && p.item.type === 'agentMessage' && p.item.text.trim()) this.said.push(p.item);
    if (m.method === 'error' && !p.willRetry) this.why = reason(p.error);
    if (m.method === 'turn/completed') {
      const t = p.turn, last = this.said.filter((x) => x.phase === 'final_answer'), text = (last.length ? last : this.said.slice(-1)).map((x) => x.text.trim()).join('\n\n');
      this.end?.(t.status === 'completed' ? { text } : { error: t.error ? reason(t.error) : this.why || T`It did not finish this turn`, lost: /stream|connection|network/i.test(kind(t.error)) });
    }
  }
  asked(m, p) {
    const yes = (result) => this.put({ id: m.id, result }), where = p.cwd && p.cwd !== this.cwd ? T`\nin ${p.cwd}` : '', why = p.reason ? T`\n\nIt says: ${p.reason}` : '', decide = (ok) => yes({ decision: ok ? 'accept' : 'decline' });
    if (m.method === 'item/commandExecution/requestApproval') {
      const net = p.networkApprovalContext;
      return this.ask(m.id, (net ? T`Connect to ${net.host} (${net.protocol})\n` : '') + (p.command ? (p.kind === 'writeStdin' ? T`Type into the running program:\n` : T`Run a command outside the sandbox:\n`) + p.command : '') + where + why, decide);
    }
    if (m.method === 'item/fileChange/requestApproval') {
      const c = this.items.get(p.itemId)?.changes || [];
      return this.ask(m.id, T`Change files:\n${c.map((x) => x.path + (x.diff ? '\n' + x.diff : '')).join('\n\n') || T`(It did not say which files. Better not to allow it)`}${p.grantRoot ? T`\n\nIt also wants to keep write access to ${p.grantRoot}` : ''}${why}`, decide);
    }
    if (m.method === 'item/permissions/requestApproval') return this.ask(m.id, T`Extra permissions (this time only):\n${JSON.stringify(p.permissions, (_, v) => v ?? undefined, 1)}${why}`, (ok) => yes({ permissions: ok ? p.permissions : {}, scope: 'turn' }));
    if (m.method === 'mcpServer/elicitation/request') return yes({ action: 'decline', content: null });
    if (m.method === 'item/tool/requestUserInput') return yes({ answers: {} }); // questions belong in the reply
    this.put({ id: m.id, error: { code: -32601, message: 'AgentTower does not support ' + m.method } });
  }
}
const kind = (e) => (e?.codexErrorInfo ? (typeof e.codexErrorInfo === 'string' ? e.codexErrorInfo : Object.keys(e.codexErrorInfo)[0]) : '');
const reason = (e) => (/usageLimit|SpendLimit|BudgetExceeded/i.test(kind(e)) ? T`Out of quota: ` : /unauthorized/i.test(kind(e)) ? T`Codex is not signed in. Run codex login in a terminal: ` : '') + (e?.message || T`Unknown reason`);

const HANDS = 'Read,Glob,Grep,Edit,Write,NotebookEdit,Bash,WebFetch,WebSearch', EYES = 'Read,Glob,Grep';
class Claude extends Line {
  begin(sid) {
    // restricted: ignores settings files in the folder, so other staff cannot change its permissions by writing one; manual: asks before edits and commands
    const id = sid || randomUUID(), model = this.flags?.model || this.a.model, effort = this.flags?.effort || this.a.effort;
    this.launch('claude', ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio', '--permission-mode', 'manual', '--restricted', '--strict-mcp-config', '--tools', this.a.readonly ? EYES : HANDS, ...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : []), ...(sid ? ['--resume', sid] : ['--session-id', id])]);
    return new Promise((ok) => { this.ready = () => ok(id); this.put({ type: 'control_request', request_id: 'office-init', request: { subtype: 'initialize' } }); });
  }
  // model and effort are fixed at launch; to change them, reopen the line and resume the same conversation (desk.line does this)
  model(id) { const x = this.list?.find((y) => y.value === id), same = x?.resolvedModel && this.list.find((y) => y.value !== 'default' && y.resolvedModel === x.resolvedModel); return x && { model: id, label: (id === 'default' && same ? same : x).displayName || id, efforts: x.supportedEffortLevels || [] }; }
  now() { const m = this.model('default'); return m ? { ...m, effort: '' } : null; }
  all() { return this.now() && { ...this.now(), models: this.list.filter((x) => x.value !== 'default').map((x) => ({ id: x.value, label: x.displayName || x.value, efforts: x.supportedEffortLevels || [] })) }; }
  tune(want) {
    if (!this.now()) return null;
    let m = this.model(want.model || 'default'); if (!m) { this.heed(T`${this.a.label} does not offer “${want.model}” right now, so its own setting is used.`); m = this.model('default'); }
    const effort = pickEffort(m.efforts, want), flags = { model: m.model === 'default' ? '' : m.model, effort };
    if (flags.model !== (this.flags?.model || '') || effort !== (this.flags?.effort || '')) this.again = flags;
    return { ...m, effort };
  }
  send(text) { this.put({ type: 'user', message: { role: 'user', content: text } }); }
  stop() { this.put({ type: 'control_request', request_id: 'office-stop-' + randomUUID(), request: { subtype: 'interrupt' } }); }
  hear(m) {
    if (m.type === 'control_response') { if (m.response.request_id === 'office-init') { this.list = m.response.response?.models || []; this.ready(); } return; }
    if (m.type === 'control_cancel_request') return this.drop(m.request_id);
    if (m.type === 'control_request') return this.asked(m.request_id, m.request);
    if (m.type === 'rate_limit_event') { this.limit = m.rate_limit_info; return; }
    if (m.type !== 'result') return;
    const full = this.limit?.status === 'rejected' ? T`Out of quota${this.limit.resetsAt ? T`, back at ${new Date(this.limit.resetsAt * 1000).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}` : ''}.` : '';
    if (m.subtype === 'success' && !m.is_error) return this.end?.({ text: (m.result || '').trim() });
    const said = m.result || (m.errors || []).join(T`; `);
    this.end?.({ error: full || (/log ?in|authenticat|api key/i.test(said) ? T`Claude is not signed in. Run claude in a terminal and sign in: ` : '') + (said || T`It did not finish this turn`), lost: !full && /connection|network|socket|overloaded/i.test(said), gone: /No conversation found/i.test(said) });
  }
  asked(id, r) {
    const back = (response) => this.put({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    if (r.subtype !== 'can_use_tool') return this.put({ type: 'control_response', response: { subtype: 'error', request_id: id, error: 'AgentTower does not support ' + r.subtype } });
    const i = r.input || {}, t = r.tool_name;
    const text = t === 'Bash' ? T`Run a command:\n${i.command}${i.description ? T`\n\nIt says: ${i.description}` : ''}` : t === 'Write' ? T`Write file ${i.file_path}\n\n${i.content}` : t === 'Edit' ? T`Change file ${i.file_path}${i.replace_all ? T` (every match)` : ''}\n\nFrom:\n${i.old_string}\n\nTo:\n${i.new_string}` : t === 'Read' ? T`Read a file outside the working folder:\n${i.file_path}` : T`Use ${t}:\n${JSON.stringify(i, null, 1)}`;
    this.ask(id, text, (ok) => back(ok ? { behavior: 'allow', updatedInput: i } : { behavior: 'deny', message: NO }));
  }
}

const TOOLS = { codex: Codex, claude: Claude, acp: Acp, local: Local };
export function makeDesk(cwd, tell, more) {
  const lines = new Map();
  return {
    // want: the model and effort for this time; own: the agent's own setting, used to switch back. Once open, l.used is what is really in use
    async line(k, a, sid, want, own) {
      const had = lines.get(k), open = (flags) => { if (!Object.hasOwn(TOOLS, a.tool)) throw new Error(T`Cannot connect to ${a.tool} directly yet`); const l = new TOOLS[a.tool](k, a, cwd, tell, { ...more, flags }); lines.set(k, l); return l.open(sid); };
      let l = had;
      if (!had || had.dead || !sid || had.sid !== sid) { had?.die(); l = await open(had?.a.tool === a.tool ? had.flags : null); if (!sid) Object.assign(l, { fresh: true, first: l.now?.() || null }); }
      l.used = null; if (!want || !l.tune) return l;
      if (want.leave) { l.used = l.now(); return l; }
      const tune = async () => { clearTimeout(l.idle); try { l.used = await l.guard(l.tune(want, own || l.first)); } catch { l.used = null; } }; // the next step accounts for a line lost midway
      await tune();
      if (l.again) { const { fresh, first, warn } = l; l.die(); l = await open(l.again); Object.assign(l, { fresh, first }); if (warn) l.heed(warn); const w = l.warn; await tune(); l.warn = w; }
      return l;
    },
    // Ask an agent which models and efforts it offers. Opens an empty line and closes it at once; uses no quota
    async probe(a) {
      const Tool = Object.hasOwn(TOOLS, a.tool) && TOOLS[a.tool]; if (!Tool?.prototype.all) return null;
      const l = new Tool('', a, cwd, () => {}, more);
      try { await l.open(null); return await l.guard(l.all()); } finally { l.die(); }
    },
    first: (k) => { const l = lines.get(k), [id, q] = l ? [...l.asks][0] || [] : []; return q ? { askId: id, ask: q.text, cut: q.cut } : null; },
    answer: (k, id, ok) => lines.get(k)?.answer(id, ok) ?? null,
    busy: (k) => !!lines.get(k)?.end,
    steer: (k, text) => !!lines.get(k)?.steer(text),
    close(k) { lines.get(k)?.die(); lines.delete(k); },
    quit() { for (const l of lines.values()) l.die(T`The office was closed`); }
  };
}
