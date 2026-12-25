// Open models: talks directly to a model server (Ollama, LM Studio, llama.cpp, vLLM, or anything with an OpenAI-style API).
// These servers can only answer, so the "hands" are here: reading is limited to the working folder, and every write or command needs the user's approval.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Line, oops, NO } from './line.mjs';
import { t as T } from './public/lang.js';

const STEPS = 60, OUT = 20000, CMD_MS = Number(process.env.OFFICE_CMD_MS || 120000), LOW = 16000;
const fn = (name, description, props, required = Object.keys(props)) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties: Object.fromEntries(Object.entries(props).map(([k, [type, d]]) => [k, { type, description: d }])), required } } });
const EYES = [
  fn('list_files', 'List files in a folder inside the work folder.', { path: ['string', 'Folder path relative to the work folder. Use "." for the work folder itself.'] }),
  fn('read_file', 'Read a text file inside the work folder. Long files are returned in parts.', { path: ['string', 'File path relative to the work folder.'], start_line: ['integer', 'First line to read, from 1.'] }, ['path'])
];
const HANDS = [
  fn('write_file', 'Create a file, or replace the whole file. The user must approve it.', { path: ['string', 'File path relative to the work folder.'], content: ['string', 'The complete content of the file.'] }),
  fn('edit_file', 'Replace one piece of text in an existing file. The user must approve it.', { path: ['string', 'File path relative to the work folder.'], old_text: ['string', 'Exact text to replace. It must appear exactly once.'], new_text: ['string', 'The new text.'] }),
  fn('run_command', `Run a shell command in the work folder. The user must approve it. It has no keyboard input and is stopped after ${CMD_MS / 1000} seconds.`, { command: ['string', 'The shell command.'] })
];
const tidy = (s) => (s || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*?<\/think>/, '').trim();
const cap = (s) => (s.length > OUT ? s.slice(0, OUT / 2) + `\n... ${s.length - OUT} characters left out ...\n` + s.slice(-OUT / 2) : s);
// a rough length for the memory limit: about four English letters make a token, but only one or two Chinese characters do
const weigh = (s) => { const wide = s.replace(/[\x00-\x7f]/g, '').length; return wide + (s.length - wide) * 0.4; };
const size = (m) => weigh(m.content || '') + (m.tool_calls ? weigh(JSON.stringify(m.tool_calls)) : 0);

export function ask(url, { body, key, on } = {}) {
  return new Promise((ok, no) => {
    const u = new URL(url), data = body && JSON.stringify(body);
    // no time limit: a large model on a small computer can take very long, and the user can stop it at any time
    const q = (u.protocol === 'https:' ? https : http).request(u, { method: data ? 'POST' : 'GET', headers: { ...(data && { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }), ...(key && { authorization: 'Bearer ' + key }) } }, (res) => {
      const parts = []; let n = 0;
      res.on('data', (c) => { parts.push(c); if ((n += c.length) > 3e7) q.destroy(new Error(T`The reply is too long`)); }); res.on('error', no);
      res.on('end', () => { let json = null; const text = Buffer.concat(parts).toString('utf8'); try { json = JSON.parse(text); } catch {} ok({ code: res.statusCode, json, text }); });
    });
    q.on('error', no); on?.(q); q.end(data);
  });
}

export class Local extends Line {
  async begin(sid) {
    if (this.a.keyEnv && !process.env[this.a.keyEnv]) throw oops(T`${this.a.keyEnv} is not set. Set it in a terminal, then start the office from that window.`);
    const id = sid || randomUUID(); this.file = path.join(this.store, id + '.json'); this.msgs = [];
    if (sid) try { this.msgs = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { throw oops(T`The old conversation is gone`, { gone: true }); }
    return id;
  }
  save() { fs.mkdirSync(this.store, { recursive: true }); fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.msgs)); fs.renameSync(this.file + '.tmp', this.file); }
  send(text) {
    // an action cut off last time needs a result, or some servers reject the conversation
    const last = this.msgs.findLastIndex((m) => m.role === 'assistant'), got = new Set(this.msgs.slice(last + 1).map((m) => m.tool_call_id));
    for (const c of this.msgs[last]?.tool_calls || []) if (!got.has(c.id)) this.msgs.push({ role: 'tool', tool_call_id: c.id, content: 'Stopped partway. It is not known whether this was done.' });
    this.msgs.push({ role: 'user', content: text }); this.save();
    const t = this.t = {};
    this.run(t).then((r) => r, (e) => ({ error: e.message, lost: !!e.lost })).then((r) => { if (this.t === t) { this.t = null; this.end?.(r); } });
  }
  stop() { const t = this.t; if (!t) return; this.t = null; this.abort(t); this.clear(); this.end?.({ text: '' }); }
  kill() { if (this.t) this.abort(this.t); this.t = null; }
  abort(t) { t.stopped = true; t.req?.destroy(); t.kill?.(); t.give?.(false); }

  async run(t) {
    for (let n = 0; n < STEPS; n++) {
      const m = await this.think(t); if (t.stopped) return null;
      const calls = (m.tool_calls || []).map((c) => ({ id: c.id || randomUUID(), type: 'function', function: { name: String(c.function?.name), arguments: typeof c.function?.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function?.arguments ?? {}) } }));
      const said = tidy(m.content);
      this.msgs.push({ role: 'assistant', content: said, ...(calls.length && { tool_calls: calls }) }); this.save();
      if (!calls.length) {
        if (/<tool_call>|<function=|<\|tool/i.test(said)) return { error: T`This model wrote its action as text instead of doing it. Use a model that supports tools, or update the model server.` };
        if (!said && m.cut) return { error: T`It hit the length limit before answering. Split the job up, or raise the reply limit in the model server.` };
        return { text: said + (m.cut ? T`\n\n(Cut off at the length limit)` : '') };
      }
      for (const c of calls) { const content = await this.act(t, c.function); if (t.stopped) return null; this.msgs.push({ role: 'tool', tool_call_id: c.id, content }); this.save(); }
    }
    return { error: T`Not finished after ${STEPS} steps. Paused for you to decide.` };
  }
  // memory is limited: shorten old file contents first, then drop the oldest rounds if it is still too long
  recent() {
    const room = (this.ctx || this.a.ctx || 32000) * 1.5, list = this.msgs.map((m) => ({ ...m })); let sum = list.reduce((n, m) => n + size(m), 0);
    for (const m of list.slice(0, -6)) { if (sum <= room) break; if (m.role === 'tool' && m.content.length > 400) { sum -= size(m); m.content = m.content.slice(0, 280) + '... (older content left out)'; sum += size(m); } }
    while (sum > room) { const next = list.findIndex((m, i) => i && m.role === 'user'); if (next < 0) break; for (const m of list.splice(0, next)) sum -= size(m); }
    return list;
  }
  async think(t) {
    let rules = ''; try { rules = fs.readFileSync(path.join(this.cwd, 'AGENTS.md'), 'utf8').slice(0, 6000); } catch {}
    const system = `You are a staff member in an office app. Your work folder is ${this.cwd}. All tool paths are relative to it.\nUse the tools to do the work: never claim you wrote a file or ran a command unless a tool result says so. If the user refuses a step, do not work around it; say what was not done.\n${this.a.readonly ? 'You can only list and read files.\n' : ''}\nOffice rules:\n${rules}`;
    const base = this.a.base.replace(/\/+$/, ''), where = `${this.a.server || this.a.label} (${base})`;
    let r;
    try { r = await ask(base + '/chat/completions', { key: this.a.keyEnv && process.env[this.a.keyEnv], on: (q) => (t.req = q), body: { model: this.a.model, stream: false, ...(this.a.maxTokens && { max_tokens: this.a.maxTokens }), messages: [{ role: 'system', content: system }, ...this.recent()], tools: this.a.readonly ? EYES : [...EYES, ...HANDS] } }); } catch (e) {
      if (t.stopped) return {};
      throw /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH/.test(e.code) ? oops(T`Cannot reach ${where}. Start it and try again.`) : oops(T`Lost connection to ${where}: ${e.message}`, { lost: true });
    }
    t.req = null;
    const c = r.json?.choices?.[0];
    if (r.code === 200 && c?.message) { await this.memory(); return { ...c.message, cut: c.finish_reason === 'length' }; }
    const e = r.json?.error, why = String((typeof e === 'string' ? e : e?.message) || r.json?.message || r.text || '').slice(0, 300);
    if (/tool/i.test(why) && /support/i.test(why)) throw oops(T`${this.a.model} does not support tools, so it cannot do work. Choose a model that does.`);
    throw oops(r.code === 401 || r.code === 403 ? T`${where} rejected the API key.` : r.code === 404 ? T`${where} has no model called “${this.a.model}”: ${why}` : r.code === 429 ? T`Out of quota or too many requests: ${why}` : T`${where} returned an error (${r.code}): ${why}`);
  }
  // Ollama's default context can be very short and silently loses earlier messages, so check it
  async memory() {
    if (this.a.server !== 'Ollama' || this.ctx) return;
    this.ctx = this.a.ctx || 32000;
    try {
      const m = (await ask(new URL('/api/ps', this.a.base).href)).json?.models?.find((x) => x.model === this.a.model || x.name === this.a.model), n = m?.context_length;
      if (n) { this.ctx = n; if (n < LOW) this.warn = T`Ollama only lets ${this.a.model} remember ${n} tokens, so long jobs will lose the earlier instructions. In Ollama’s settings, raise the context length to 32000 or more.`; }
    } catch {}
  }

  // ---------- hands ----------
  where(p) {
    if (typeof p !== 'string' || p.includes('\0')) throw new Error(T`Invalid path`);
    const root = this.cwd, f = path.resolve(root, p || '.');
    let d = f; for (;;) { try { fs.lstatSync(d); break; } catch { d = path.dirname(d); } }
    let real; try { real = path.join(fs.realpathSync(d), path.relative(d, f)); } catch { real = ''; } // broken links are refused too
    if (real !== root && !real.startsWith(root + path.sep)) throw new Error(T`Only files inside the working folder can be used`);
    return real;
  }
  need(t, text) { return new Promise((ok) => { t.give = ok; this.ask(randomUUID(), text, ok); }); }
  async act(t, { name, arguments: raw }) {
    let a; try { a = JSON.parse(raw || '{}'); } catch { return 'Error: the arguments are not valid JSON. Try again.'; }
    if (!a || typeof a !== 'object' || !(this.a.readonly ? EYES : [...EYES, ...HANDS]).some((x) => x.function.name === name)) return `Error: there is no tool called "${name}".`;
    try { return cap(await this[name](t, a)); } catch (e) { return 'Error: ' + (e.code === 'ENOENT' ? 'this file or folder was not found' : e.message); }
  }
  async list_files(t, { path: p }) {
    const d = this.where(p), all = fs.readdirSync(d, { withFileTypes: true }).filter((f) => !f.name.startsWith('.') && f.name !== 'node_modules');
    return all.slice(0, 200).map((f) => f.name + (f.isDirectory() ? '/' : '')).join('\n') + (all.length > 200 ? `\n... and ${all.length - 200} more` : '') || '(empty folder)';
  }
  async read_file(t, { path: p, start_line: from = 1 }) {
    const f = this.where(p), x = fs.statSync(f); if (!x.isFile()) return 'Error: this is not a file.'; if (x.size > 5e6) return 'Error: the file is too large.';
    const b = fs.readFileSync(f); if (b.includes(0)) return 'Error: this is not a text file.';
    const lines = b.toString('utf8').split('\n'), start = Math.max(1, Number(from) || 1); let n = start - 1, out = '';
    while (n < lines.length && (out.length + lines[n].length < OUT - 200 || !out)) out += lines[n++] + '\n';
    return n < lines.length ? out + `... not finished. Continue from start_line ${n + 1} (${lines.length} lines in all)` : out || '(empty file)';
  }
  put_(f, s) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); }
  async write_file(t, { path: p, content: s }) {
    if (typeof s !== 'string') return 'Error: content must be text.';
    const f = this.where(p), had = fs.existsSync(f);
    if (!(await this.need(t, T`Write file ${path.relative(this.cwd, f)}${had ? T` (replaces the existing one)` : ''}\n\n${s}`))) return NO;
    if (this.where(p) !== f) return 'Error: the location changed while waiting for approval. Nothing was written.';
    this.put_(f, s); return `Wrote ${path.relative(this.cwd, f)} (${s.length} characters)`;
  }
  async edit_file(t, { path: p, old_text: a, new_text: b }) {
    if (typeof a !== 'string' || typeof b !== 'string' || !a) return 'Error: old_text and new_text must be text.';
    const f = this.where(p), was = fs.readFileSync(f, 'utf8'), n = was.split(a).length - 1;
    if (n !== 1) return `Error: old_text appears ${n} times in the file; it must appear exactly once.`;
    if (!(await this.need(t, T`Change file ${path.relative(this.cwd, f)}\n\nFrom:\n${a}\n\nTo:\n${b}`))) return NO;
    if (this.where(p) !== f || fs.readFileSync(f, 'utf8') !== was) return 'Error: the file changed while waiting for approval. Nothing was edited. Read it again first.';
    this.put_(f, was.replace(a, () => b)); return 'Edited ' + path.relative(this.cwd, f);
  }
  async run_command(t, { command: c }) {
    if (typeof c !== 'string' || !c.trim()) return 'Error: no command was given.';
    if (!(await this.need(t, T`Run a command directly on your computer (no sandbox):\n${c}`))) return NO;
    if (t.stopped) return NO;
    const env = Object.fromEntries(['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'TMPDIR', 'SHELL'].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))); // API keys are not passed in
    return new Promise((ok) => {
      const k = spawn('/bin/sh', ['-c', c], { cwd: this.cwd, env: { ...env, TERM: 'dumb' }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', late = false;
      const hit = () => { try { process.kill(-k.pid, 'SIGKILL'); } catch {} }, timer = setTimeout(() => { late = true; hit(); }, CMD_MS);
      t.kill = hit;
      for (const s of [k.stdout, k.stderr]) { s.setEncoding('utf8'); s.on('data', (d) => { out = out.length > 400000 ? out.slice(0, OUT) + out.slice(-OUT) + d : out + d; }); }
      k.on('error', (e) => { clearTimeout(timer); ok('Error: ' + e.message); });
      k.on('exit', () => setTimeout(hit, 200)); // when the main program ends, clean up anything left in the background
      k.on('close', (code) => { clearTimeout(timer); t.kill = null; ok(`${late ? 'It ran for too long and was stopped.' : `Finished with exit code ${code ?? 'none'}.`}\n${out}`); });
    });
  }
}
