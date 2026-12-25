#!/usr/bin/env node
// A stand-in codex app-server and claude. They speak the same interfaces as the real tools and use no quota. State is kept in $FAKE_DIR.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
const a = process.argv.slice(2), codex = a[0] === 'app-server', D = path.join(process.env.FAKE_DIR, codex ? 'codex' : 'claude');
fs.mkdirSync(D, { recursive: true });
const opt = (n) => { const i = a.indexOf(n); return i < 0 ? null : a[i + 1]; };
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n'), log = (o) => fs.appendFileSync(path.join(D, 'log'), JSON.stringify({ pid: process.pid, ...o }) + '\n');
const once = (n) => { try { fs.writeFileSync(path.join(D, 'once-' + n), '', { flag: 'wx' }); return true; } catch { return false; } };
const first = (n) => { try { fs.writeFileSync(path.join(process.env.FAKE_DIR, 'first-' + n), '', { flag: 'wx' }); return true; } catch { return false; } }; // the first time for either tool
const known = (id) => fs.existsSync(path.join(D, 's-' + id)), keep = (id) => fs.writeFileSync(path.join(D, 's-' + id), '');
log({ start: a, env: Object.keys(process.env).filter((k) => /^(OFFICE|CLAUDECODE)/.test(k)), cwd: process.cwd() });
const answerTo = (m) => {
  if (/\[Meeting summary\]/.test(m)) return 'Agreed: search first.';
  if (!codex && /You are "Manager/.test(m) + /\[User\]|\[From the office\]/.test(m)) {
    const id = (m.match(/(?:delivered|review of) (T-\d+)/) || [])[1];
    if (/not ready/.test(m)) return /\[User\]/.test(m.split('[Office status]').at(-1)) ? 'Fine, accepted.\n<<accept T-02>>' : 'Not finished yet. Your decision.';
    if (/s review of T-\d+:/.test(m)) return `Bea checked it and found no problems. All done.\n<<accept ${id}>>`;
    if (/\[From the office\]/.test(m) && /needs review/.test(m)) return `Asking Bea to look again.\n<<review ${id} Bea>>\nCheck the numbers\n<<end>>`;
    if (/\[From the office\]/.test(m)) return `**All done**, the output is in ${id}/.\n<<accept ${id}>>`;
    if (/assign/.test(m.split('[User]').at(-1))) return `Got it, Ada has the job.\n<<assign Ada | Trial job>>\n${/hold back/.test(m.split('[User]').at(-1)) ? 'to be held back' : /needs review/.test(m) ? 'A job that needs review' : 'Do one trial job'}\n<<end>>`;
    return 'hello';
  }
  if (/to be held back/.test(m)) return 'not ready';
  return (codex ? 'codex' : 'claude') + ' says: ' + (/The user stopped/.test(m) ? 'stopped' : /connection was lost/.test(m) ? 'carried on and finished' : m.includes('[Meeting') ? 'agree, search first' : m.includes('needs review') ? 'finished, needs review' : 'finished');
};
let sid = opt('--resume') || opt('--session-id'), tid = 0, timer = null, waiting = null, turn = null, deaf = false, mute = false;
const finish = (r) => { clearTimeout(timer); timer = null; const t = turn; turn = null; if (t) codex ? codexEnd(t, r) : claudeEnd(r); };
function take(text) {
  log({ text }); keep(sid); deaf = /DEAF/.test(text); mute = /MUTE/.test(text) || (mute && /^\[Office\]/.test(text));
  if (/DIE/.test(text) && once('die')) return process.exit(1);
  if (/LIMIT/.test(text)) return codex ? finish({ limit: true }) : (out({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 1798164600 } }), finish({ limit: true }));
  const go = () => finish(mute && /^\[Office\]/.test(text) ? {} : { text: answerTo(text) });
  if (/ASK/.test(text)) { waiting = (ok) => { log({ decided: ok }); finish({ text: ok ? 'approved, finished' : 'denied, not done' }); }; codex ? out({ id: 0, method: 'item/commandExecution/requestApproval', params: { kind: 'command', threadId: sid, turnId: turn, itemId: 'x', command: '/bin/zsh -lc "npm install demo"', cwd: process.cwd(), reason: 'needs a package' } }) : out({ type: 'control_request', request_id: 'q1', request: { subtype: 'can_use_tool', tool_name: /LONG/.test(text) ? 'Write' : 'Bash', input: /LONG/.test(text) ? { file_path: '/x/long.txt', content: 'x'.repeat(9000) } : { command: 'npm install demo', description: 'needs a package' } } }); return; }
  timer = setTimeout(go, /SLOW/.test(text) || (/(MUTE|WAIT)\d/.test(text) && first(text.match(/(MUTE|WAIT)\d/)[0])) ? 8000 : 150);
}
const halt = () => { if (deaf) return; waiting = null; finish({ halted: true }); };
function codexEnd(t, r) {
  if (r.text) for (const [i, phase, text] of [['m1', 'commentary', 'Starting'], ['m2', 'final_answer', r.text]]) out({ method: 'item/completed', params: { threadId: sid, turnId: t, item: { type: 'agentMessage', id: i, phase, text } } });
  out({ method: 'turn/completed', params: { threadId: 'other', turn: { id: 'z', status: 'completed', items: [] } } });
  out({ method: 'turn/completed', params: { threadId: sid, turn: { id: t, status: r.halted ? 'interrupted' : r.limit ? 'failed' : 'completed', items: [], error: r.limit ? { message: 'You hit your limit', codexErrorInfo: 'usageLimitExceeded' } : null } } });
}
function claudeEnd(r) { out(r.text ? { type: 'result', subtype: 'success', is_error: false, result: r.text } : { type: 'result', subtype: r.halted ? 'error_during_execution' : 'success', is_error: true, result: r.limit ? 'limit' : undefined }); }
if (!codex && opt('--resume') && !known(sid)) { console.error('No conversation found with session ID: ' + sid); process.exit(1); }
readline.createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l);
  if (codex) {
    const re = (result) => out({ id: m.id, result });
    if (!m.method) { waiting?.(m.result?.decision === 'accept'); return; }
    if (m.method === 'initialize') re({});
    if (m.method === 'account/read') re({ requiresOpenaiAuth: true, account: { type: process.env.FAKE_CHATGPT ? 'chatgpt' : 'apiKey' } });
    if (m.method === 'model/list') re({ data: [{ id: 'g-1', model: 'g-1', displayName: 'G One', isDefault: true, defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'].map((reasoningEffort) => ({ reasoningEffort })) }, { id: 'g-2', model: 'g-2', displayName: 'G Two', defaultReasoningEffort: 'low', supportedReasoningEfforts: ['low', 'medium'].map((reasoningEffort) => ({ reasoningEffort })) }, { id: 'old', model: 'old', displayName: 'Old', hidden: true, supportedReasoningEfforts: [] }], nextCursor: null });
    if (m.method === 'thread/start') { log({ params: m.params }); sid = 'th-' + process.pid; re({ thread: { id: sid }, model: 'g-1', reasoningEffort: 'medium' }); }
    if (m.method === 'thread/resume') { if (!known(m.params.threadId)) return out({ id: m.id, error: { code: -32600, message: 'no rollout found for thread id ' + m.params.threadId } }); sid = m.params.threadId; re({ thread: { id: sid }, model: 'g-1', reasoningEffort: 'medium' }); }
    if (m.method === 'turn/start') { turn = 'tu-' + ++tid; log({ with: `${m.params.model}/${m.params.effort}` }); re({ turn: { id: turn, status: 'inProgress' } }); take(m.params.input[0].text); }
    if (m.method === 'turn/interrupt') { re({}); halt(); }
  } else {
    if (m.type === 'user') { turn = 1; take(m.message.content); }
    if (m.type === 'control_response') waiting?.(m.response.response.behavior === 'allow');
    if (m.type === 'control_request') { out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: m.request.subtype === 'initialize' ? { models: [{ value: 'default', displayName: 'Default', resolvedModel: 'c-5', supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] }, { value: 'opus', displayName: 'C Five', resolvedModel: 'c-5', supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] }, { value: 'mini', displayName: 'C Mini', resolvedModel: 'c-1' }] } : {} } }); if (m.request.subtype === 'interrupt') halt(); }
  }
}).on('close', () => process.exit(0));
