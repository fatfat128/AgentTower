// HR: how much quota each AI account has left. Uses only the official query each AI provides, and says so if there is none. Costs no quota and never touches sign-in data
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { t as T } from './public/lang.js';

const WAIT = Number(process.env.OFFICE_QUOTA_MS || 20000);
const span = (min) => (min === 10080 ? T`Weekly` : min % 1440 === 0 ? T`${min / 1440}-day` : min % 60 === 0 ? T`${min / 60}-hour` : T`${min}-minute`);
const pct = (x) => (typeof x === 'number' && isFinite(x) ? Math.min(100, Math.max(0, Math.round(x))) : null);
function run(cmd, args, cwd, use) {
  return new Promise((ok, no) => {
    const env = { ...process.env }; for (const n of Object.keys(env)) if (n === 'CLAUDECODE' || /^OFFICE_/.test(n)) delete env[n];
    const c = spawn(process.env['OFFICE_CLI_' + cmd.toUpperCase().replace(/\W/g, '_')] || cmd, args, { cwd, env, detached: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let over = false; const kill = (s) => { try { process.kill(-c.pid, s); } catch {} };
    const end = (f, x) => { if (over) return; over = true; clearTimeout(timer); f(x); kill('SIGTERM'); setTimeout(() => c.exitCode === null && c.signalCode === null && kill('SIGKILL'), 2000).unref(); };
    const timer = setTimeout(() => end(no, new Error(T`no response after a long wait`)), WAIT);
    c.stdin.on('error', () => {}); c.on('error', () => end(no, new Error(T`it could not be opened`)));
    use(c, (x) => end(ok, x), (m) => end(no, new Error(m)));
  });
}
const ASK = {
  // Codex: account/rateLimits/read from its app-server
  codex: (cwd) => run('codex', ['app-server'], cwd, (c, ok, no) => {
    const put = (o) => c.stdin.write(JSON.stringify(o) + '\n');
    c.on('close', () => no(T`it stopped by itself`));
    readline.createInterface({ input: c.stdout }).on('line', (l) => {
      let m; try { m = JSON.parse(l); } catch { return; }
      if (m.id === 1) { put({ method: 'initialized' }); put({ id: 2, method: 'account/rateLimits/read' }); }
      if (m.id !== 2) return;
      if (m.error) return /auth/i.test(m.error.message || '') ? ok({ rows: [], note: T`Not signed in with a ChatGPT account, so there is no limit to check. An API key is billed by use.`, pay: true }) : no(String(m.error.message).slice(0, 160));
      const all = Object.values(m.result?.rateLimitsByLimitId || {}), sets = all.length ? all : [m.result?.rateLimits].filter(Boolean), rows = [];
      for (const s of sets) for (const w of [s.primary, s.secondary]) if (w && pct(w.usedPercent) != null) rows.push({ name: (sets.length > 1 && s.limitName ? s.limitName + ' ' : '') + (w.windowDurationMins ? span(w.windowDurationMins) : T`Limit`), used: pct(w.usedPercent), reset: w.resetsAt ? w.resetsAt * 1000 : 0 });
      ok({ rows, plan: sets.some((s) => s.planType), full: sets.length > 0 && sets.every((s) => s.rateLimitReachedType) });
    });
    put({ id: 1, method: 'initialize', params: { clientInfo: { name: 'agenttower', title: 'AgentTower', version: '1.0.0' } } });
  }),
  // Antigravity: agy usage --json
  agy: (cwd) => run('agy', ['usage', '--json'], cwd, (c, ok, no) => {
    let t = ''; c.stdout.setEncoding('utf8'); c.stdout.on('data', (d) => { t += d; }); c.stdin.end();
    c.on('close', () => {
      let d; try { d = JSON.parse(t).command.data; } catch { return no(T`it did not report a quota and may not be signed in`); }
      const rows = []; for (const g of d.groups || []) for (const b of g.buckets || []) if (pct(b.remaining_fraction) != null) rows.push({ name: `${/^gemini/i.test(g.name) ? 'Gemini' : /claude.*gpt/i.test(g.name) ? T`Claude and GPT` : g.name} ${{ weekly: T`Weekly`, '5h': T`5-hour` }[b.window] || b.name}`, used: pct(100 - b.remaining_fraction * 100), reset: Date.parse(b.reset_time) || 0 });
      ok({ rows });
    });
  })
};
const WHERE = { 'cursor-agent': 'Cursor has no way to check. See the Dashboard on Cursor’s website.', grok: 'Grok CLI cannot be checked yet. Open grok and type /usage.', claude: 'Uses an API key and is billed by use, so there is no limit to check. See your usage in the Anthropic Console.', copilot: 'GitHub Copilot has no way to check. See your GitHub account settings.' };
const home = (u) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname); } catch { return false; } };
// → { rows: [{ name, used, reset }], note, full, err }
export async function quota(a, cwd) {
  if (a.kind === 'model') return { rows: [], note: home(a.base) ? T`Runs on your computer. No limit.` : T`Cloud service. Check that company’s website.`, free: home(a.base) };
  const f = Object.hasOwn(ASK, a.cmd) && ASK[a.cmd]; if (!f) return { rows: [], pay: a.cmd === 'claude', note: Object.hasOwn(WHERE, a.cmd) ? T(WHERE[a.cmd]) : T`This AI has no way to check its quota.` };
  try { const r = await f(cwd); return { note: r.rows.length ? '' : T`It did not report a quota this time.`, ...r }; } catch (e) { return { rows: [], err: T`Could not check this time: ${e.message}` }; }
}
