#!/usr/bin/env node
// A stand-in Codex app-server and agy usage that only answer quota queries, in the format the real ones used on 2026-12-25. $FAKE_DIR/quota-mode: full, fail, key
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
const mode = (() => { try { return fs.readFileSync(path.join(process.env.FAKE_DIR, 'quota-mode'), 'utf8'); } catch { return ''; } })();
fs.appendFileSync(path.join(process.env.FAKE_DIR, 'quota-log'), process.argv.slice(2).join(' ') + (Object.keys(process.env).some((n) => /^OFFICE_/.test(n)) ? ' LEAKED SETTINGS' : '') + '\n');
const soon = Math.floor(Date.now() / 1000) + 3600;
if (process.argv[2] === 'usage') {
  if (mode === 'fail') { console.log('Not signed in'); process.exit(1); }
  console.log(JSON.stringify({ status: 'SUCCESS', command: { name: 'usage', data: { groups: [{ name: 'Gemini Models', buckets: [{ name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 0.69, reset_time: new Date(soon * 1000).toISOString() }, { name: 'Five Hour Limit Remaining', window: '5h', remaining_fraction: mode === 'full' ? 0 : 0.88, reset_time: new Date(soon * 1000).toISOString() }] }, { name: 'Claude and GPT models', buckets: [{ name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 1 }] }] } } }));
} else readline.createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l), out = (o) => console.log(JSON.stringify({ id: m.id, ...o }));
  if (m.method === 'initialize') return out({ result: {} });
  if (m.method !== 'account/rateLimits/read') return;
  if (mode === 'fail') return; // say nothing
  if (mode === 'key') return out({ error: { code: -32600, message: 'chatgpt authentication required to read rate limits' } });
  const one = { limitId: 'codex', limitName: null, primary: { usedPercent: 83, windowDurationMins: 300, resetsAt: soon }, secondary: { usedPercent: 31, windowDurationMins: 10080, resetsAt: soon }, planType: 'plus', rateLimitReachedType: null };
  out({ result: { rateLimits: one, rateLimitsByLimitId: { codex: one } } });
});
