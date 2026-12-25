// A line is the connection between one person and their AI. Opening, talking, stopping, waiting for approval and closing all live here, whichever AI is at the other end.
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { t as T } from './public/lang.js';

const IDLE = Number(process.env.OFFICE_IDLE_MS || 300000); // close the line after this long idle; the next message resumes the same conversation
const READY = Number(process.env.OFFICE_READY_MS || 45000);
const HALT = Number(process.env.OFFICE_HALT_MS || 10000);
const SHOW = 8000;
export const NO = 'The user did not approve this. Do not try to get around it another way; say in your reply which part is not done.';
export const isCut = (s) => s.length > SHOW;
export const show = (s) => (s.length > SHOW ? T`${s.slice(0, SHOW)}\n… ${s.length - SHOW} more characters are not shown here. Do not allow this without reading all of it.` : s);
export const oops = (message, more) => Object.assign(new Error(message), more);

export class Line {
  constructor(k, a, cwd, tell, more = {}) { Object.assign(this, { ...more, k, a, cwd, tell, warn: '', asks: new Map(), sid: null, dead: '', errs: '', end: null, next: null }); }
  launch(cmd, args) {
    const env = { ...process.env, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' };
    for (const n of Object.keys(env)) if (n === 'CLAUDECODE' || /^OFFICE_/.test(n)) delete env[n];
    const c = this.c = spawn(process.env['OFFICE_CLI_' + cmd.toUpperCase().replace(/\W/g, '_')] || cmd, args, { cwd: this.cwd, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    c.stdin.on('error', () => {});
    c.stderr.on('data', (d) => { this.errs = (this.errs + d).slice(-3000); });
    c.on('error', (e) => this.die(e.code === 'ENOENT' ? T`Command “${cmd}” not found. Install it and sign in first.` : e.message));
    c.on('close', (code) => this.die(T`${cmd} stopped by itself (${code ?? T`was stopped`})${this.lastErr()}`));
    readline.createInterface({ input: c.stdout }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } this.hear(m); });
  }
  lastErr() { const s = this.errs.replace(/\x1b\[[\d;]*m/g, '').trim().split('\n').at(-1); return s ? T`: ${s.slice(0, 300)}` : ''; }
  put(o) { if (!this.dead) this.c.stdin.write(JSON.stringify(o) + '\n'); }
  // the line broke: everything waiting gets an answer at once
  die(why) {
    if (this.dead) return;
    this.dead = why || T`Disconnected`; clearTimeout(this.idle);
    this.failed?.(oops(this.dead, { gone: /No conversation found/i.test(this.errs) }));
    this.end?.({ lost: true, error: this.dead });
    this.clear(); this.kill();
  }
  kill() { const c = this.c; if (!c?.pid) return; try { c.stdin.end(); } catch {} const hit = (s) => { try { process.kill(-c.pid, s); } catch {} }; hit('SIGTERM'); setTimeout(() => { if (c.exitCode == null && c.signalCode == null) hit('SIGKILL'); }, 3000).unref(); }
  clear() { if (this.asks.size) { this.asks.clear(); this.tell(this.k); } }
  ask(id, text, reply, cancel) { this.asks.set(String(id), { text: show(text), cut: isCut(text), reply, cancel }); this.tell(this.k); }
  drop(id) { if (this.asks.delete(String(id))) this.tell(this.k); }
  answer(id, ok) { const q = this.asks.get(id); if (!q) return null; q.reply(ok); this.drop(id); return q.text; }
  async open(sid) {
    try { this.sid = await this.guard(this.begin(sid)); } catch (e) { this.die(e.message); throw e; }
    return this;
  }
  // wait for the other end to finish a step, but never forever if it goes quiet or the line breaks
  guard(work) { let timer; return Promise.race([work, new Promise((_, no) => { this.failed = no; timer = setTimeout(() => no(oops(T`It took too long to start${this.lastErr()}`)), READY); })]).finally(() => { clearTimeout(timer); this.failed = null; }); }
  heed(m) { this.warn = this.warn ? this.warn + '\n' + m : m; }
  // Send one message and wait for the full answer. If stopped midway, that message is sent instead and its answer is the one that counts
  async turn(text) {
    clearTimeout(this.idle);
    for (;;) {
      const r = this.dead ? { lost: true, error: this.dead } : await new Promise((ok) => { this.end = ok; this.send(text); });
      this.end = null; clearTimeout(this.halt); this.clear();
      if (this.next == null) { this.idle = setTimeout(() => this.die(T`Disconnected while idle`), IDLE); this.idle.unref(); return r; }
      if (r.lost) return { text: T`Stopped. It left no message, so check the folder to see how far it got.` };
      text = this.next; this.next = null;
    }
  }
  steer(text) { if (!this.end) return false; this.next = text; this.stop(); clearTimeout(this.halt); this.halt = setTimeout(() => this.die(T`It ignored the stop request, so the connection was cut`), HALT); return true; }
}
