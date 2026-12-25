#!/usr/bin/env node
// A stand-in ACP agent that speaks the interface described at agentclientprotocol.com. $FAKE_DIR/acp-mode makes it act as signed out, not trusted, or with a lost conversation
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
const D = process.env.FAKE_DIR, out = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n'), log = (o) => fs.appendFileSync(path.join(D, 'acp-log'), JSON.stringify({ pid: process.pid, ...o }) + '\n');
const mode = () => { try { return fs.readFileSync(path.join(D, 'acp-mode'), 'utf8'); } catch { return ''; } };
let sid, turn = null, timer, asked = null, n = 0;
const up = (update) => out({ method: 'session/update', params: { sessionId: sid, update } }), talk = (text) => { for (const t of text.match(/[\s\S]{1,3}/g) || []) up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } }); };
const end = (stopReason = 'end_turn') => { clearTimeout(timer); const id = turn; turn = null; out({ id, result: { stopReason } }); };
const request = (toolCall, options) => { asked = 'q' + ++n; out({ id: asked, method: 'session/request_permission', params: { sessionId: sid, toolCall, options } }); };
const YES = { optionId: 'y1', name: 'Allow', kind: 'allow_once' }, ALL = { optionId: 'yy', name: 'Always', kind: 'allow_always' }, NOT = { optionId: 'n1', name: 'Reject', kind: 'reject_once' };
// Model and effort: the small model has no xhigh, and the fixed one has no effort levels at all
const LV = { small: ['low', 'medium', 'high'], big: ['low', 'medium', 'high', 'xhigh'], plain: [] }, set = { model: 'small', effort: 'high' };
const opts = () => (mode() === 'plain' ? undefined : [{ id: 'm', name: 'Model', category: 'model', type: 'select', currentValue: set.model, options: [{ group: 'g', name: 'G', options: [{ value: 'small', name: 'Small model' }, { value: 'big', name: 'Big model' }] }, { value: 'plain', name: 'Fixed model' }] }, ...(LV[set.model].length ? [{ id: 'e', name: 'Effort', category: 'thought_level', type: 'select', currentValue: set.effort, options: LV[set.model].map((value) => ({ value, name: value })) }] : [])]);
log({ start: process.argv.slice(2) });
readline.createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l), p = m.params, no = (code, message) => out({ id: m.id, error: { code, message } });
  if (!m.method) { if (m.id !== asked) return; asked = null; log({ outcome: m.result.outcome }); if (!turn) return; if (mute) { mute = false; return end(); } if (m.result.outcome.outcome === 'cancelled') { if (!halted) end(); return; } talk(m.result.outcome.optionId === 'y1' ? 'approved, finished' : 'denied, not done'); return end(); }
  if (m.method === 'initialize') return out({ id: m.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true } } });
  if (/^session\/(new|load)$/.test(m.method)) {
    if (mode() === 'login') return no(-32000, 'Authentication required');
    if (mode() === 'trust') return no(-32600, 'Workspace Trust Required: folder is not trusted');
    if (m.method === 'session/load') { if (mode() === 'lost') return no(-32602, 'Session not found'); sid = p.sessionId; log({ load: sid }); talk('old messages must not appear again'); } else sid = 'acp-' + process.pid;
    return out({ id: m.id, result: { sessionId: sid, modes: { currentModeId: 'agent', availableModes: [{ id: 'agent', name: 'Agent' }, { id: 'ask', name: 'Ask' }] }, configOptions: opts() } });
  }
  if (m.method === 'session/set_mode') { log({ mode: p.modeId }); return out({ id: m.id, result: {} }); }
  if (m.method === 'session/set_config_option') {
    if (mode() === 'refuse') return no(-32602, 'not allowed to change'); if (mode() === 'die') process.exit(1);
    log({ set: p.configId + '=' + p.value }); if (p.configId === 'm') { set.model = p.value; if (!LV[p.value].includes(set.effort)) set.effort = LV[p.value].at(-1) || ''; } else set.effort = p.value;
    return out({ id: m.id, result: { configOptions: opts() } });
  }
  if (m.method === 'session/cancel') { if (turn) { halted = true; end('cancelled'); halted = false; } return; }
  if (m.method !== 'session/prompt') return no(-32601, 'no');
  const text = p.prompt[0].text; turn = m.id; log({ text, with: set.model + '/' + set.effort });
  const last = text.split('\n').filter(Boolean).at(-1);
  if (/ASK/.test(text)) { talk('I will ask you first'); up({ sessionUpdate: 'tool_call', toolCallId: 'c1', title: 'Run', kind: 'execute', status: 'pending', rawInput: {} }); up({ sessionUpdate: 'tool_call_update', toolCallId: 'c1', rawInput: { command: 'npm install demo' } }); return request({ toolCallId: 'c1', title: '`npm…`', content: [{ type: 'content', content: { type: 'text', text: 'needs a package' } }] }, [YES, ALL, NOT]); }
  if (/ALWAYS/.test(text)) { talk('Asking you'); return request({ toolCallId: 'c2', title: 'Do something', rawInput: { x: 1 } }, [ALL]); }
  if (/DIFF/.test(text)) return request({ toolCallId: 'c3', title: 'Edit', content: [{ type: 'diff', path: '/x/a.txt', oldText: 'old', newText: 'new' }] }, [YES, NOT]);
  if (/LISTDIR/.test(text)) { mute = true; talk('Let me see which files there are'); up({ sessionUpdate: 'tool_call', toolCallId: 'c4', title: 'Run', kind: 'execute', status: 'pending' }); return request({ toolCallId: 'c4', title: 'Run', kind: 'execute', rawInput: { command: 'ls' } }, [YES, NOT]); }
  if (/USEDUP/.test(text)) { clearTimeout(timer); const id = turn; turn = null; return out({ id, error: { code: -32000, message: 'usage limit reached' } }); }
  if (/QUIET/.test(text)) return end();
  // lines used by the secretary and department tests
  const say = (x) => { talk(x); return end(); }, sum = /Boardroom meeting: summary\]/.test(text), who = [...text.matchAll(/^- (.+?): .*Staff: /gm)].map((x) => x[1]);
  if (/\[Boss\]/.test(text) && /PLAN/.test(last)) return say(`I think ${/PLAN1/.test(last) ? 'one department is' : 'two departments are'} needed.\n<<propose ${/PLAN1/.test(last) ? 'Write a short piece' : 'New product launch'}>>\n${/PLANX/.test(last) ? 'Mars department: go to Mars' : `${who[0]}: Prepare copy\nkeep it short\n${/PLAN1/.test(last) ? '' : `**Missing department**: do things\n- ${who[1]}: Report progress\n`}`}\n<<end>>`);
  if (/\[Follow-up results\]/.test(text)) return say('Report: ' + (text.match(/^- .*$/gm) || []).join(' / '));
  if (/BADSUM/.test(text) && sum && !fs.existsSync(path.join(D, 'badsum'))) { fs.writeFileSync(path.join(D, 'badsum'), ''); const id = turn; turn = null; return out({ id, error: { code: -32000, message: 'broken' } }); }
  const lv = /\[User\]\nLEVEL (.*)$/.exec(text); if (lv) return say(`Assigned.\n<<assign Wren | Try level${/return /.test(lv[1]) ? ' return twice' : ''}${/unmarked/.test(lv[1]) ? '' : ' | ' + lv[1].replace('return ', '')}>>\nDo it\n<<end>>`);
  const again = /delivered (T-\d+) "Try level( return twice)?/.exec(text); if (again) { const f = path.join(D, 'back-' + again[1]), n = fs.existsSync(f) ? Number(fs.readFileSync(f, 'utf8')) : 0; fs.writeFileSync(f, String(n + 1)); return say(again[2] && n < 2 ? `Not good enough.\n<<return ${again[1]}>>\nTidy it up\n<<end>>` : `Good.\n<<accept ${again[1]}>>`); }
  const back = /delivered (T-\d+) "HANDOUT/.exec(text); if (back) return say(`I looked at it. Good.\n<<accept ${back[1]}>>`);
  if (/\[Meeting summary\]/.test(text) && /STAFFMEET/.test(text)) return say('All agreed, Wren will do it.\n<<assign Wren | HANDOUT after the meeting>>\nDo it\n<<end>>');
  if (/\[User\]/.test(text) && /STAFFMEET/.test(text)) return say('Let us talk first.\n<<meeting STAFFMEET how to split it | Wren, Pia>>\nWho does it\n<<end>>');
  if (/\[User\]/.test(text) && /HANDOUT|Prepare copy|Your department's part:\nWrite copy/.test(text)) return say('Wren has it.\n<<assign Wren | HANDOUT copy>>\nWrite a short piece\n<<end>>');
  if (/Boardroom meeting: summary\]/.test(text)) { talk('Agreed: do it together.\n<<follow-up Marketing>>\nWrite copy\n<<end>>\n<<follow-up Product>>\nBuild the page\n<<end>>'); return end(); }
  talk('Let me look'); up({ sessionUpdate: 'tool_call', toolCallId: 'r', title: 'Read', kind: 'read', status: 'completed' });
  timer = setTimeout(() => { talk('acp says: ' + (/Stop now/.test(text) ? 'Stop now' : last)); end(); }, /SLOW/.test(text) ? 8000 : 50);
}).on('close', () => process.exit(0));
let halted = false, mute = false;
