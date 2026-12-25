// Find the folders where the AI agents on this computer worked recently, so the user can pick one to import.
// Searches only when the user presses. Reads folder locations and dates only: no conversation content, nothing saved, nothing sent out.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DAYS = 90, MAX = 40, FILES = 400, HEAD = 256 * 1024;
const real = (p) => { try { return fs.realpathSync(p); } catch { return ''; } };
const ls = (p) => { try { return fs.readdirSync(p); } catch { return []; } };
const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
const json = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
// conversation files can be huge: read only the start and stop at "cwd"; nothing else is used
function cwdOf(file) {
  let fd; try { fd = fs.openSync(file, 'r'); } catch { return ''; }
  try {
    const buf = Buffer.alloc(16384); let text = '';
    for (let at = 0; at < HEAD;) {
      const n = fs.readSync(fd, buf, 0, buf.length, at); if (!n) break; at += n; text = text.slice(-8192) + buf.toString('utf8', 0, n);
      const m = /"cwd"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(text); if (m) return JSON.parse(m[1]);
    }
  } catch {} finally { fs.closeSync(fd); }
  return '';
}

// How each agent records where it worked. Each was written after looking at a real installation; anything not checked is not listed
const SOURCES = {
  'Claude Code': (home) => {
    const at = process.env.OFFICE_HOME ? '' : process.env.CLAUDE_CONFIG_DIR, dir = path.join(at || path.join(home, '.claude'), 'projects');
    return ls(dir).map((x) => {
      const f = ls(path.join(dir, x)).filter((y) => y.endsWith('.jsonl')).map((y) => path.join(dir, x, y)).map((y) => [mtime(y), y]).sort((a, b) => b[0] - a[0])[0];
      return f && { dir: () => cwdOf(f[1]), at: f[0] };
    });
  },
  Codex: (home) => {
    const at = process.env.OFFICE_HOME ? '' : process.env.CODEX_HOME, top = path.join(at || path.join(home, '.codex'), 'sessions'), out = [], down = (p) => ls(p).sort().reverse();
    for (const y of down(top)) for (const m of down(path.join(top, y))) for (const d of down(path.join(top, y, m))) for (const f of down(path.join(top, y, m, d))) {
      if (out.length >= FILES) return out;
      if (f.endsWith('.jsonl')) { const p = path.join(top, y, m, d, f); out.push({ dir: () => cwdOf(p), at: mtime(p) }); }
    }
    return out;
  },
  Cursor: (home) => {
    const p = path.join(home, '.cursor', 'projects'), a = path.join(home, '.cursor', 'acp-sessions');
    return [...ls(p).map((x) => ({ dir: () => json(path.join(p, x, '.workspace-trusted'))?.workspacePath, at: Math.max(mtime(path.join(p, x)), mtime(path.join(p, x, 'worker.log'))) })), ...ls(a).map((x) => ({ dir: () => json(path.join(a, x, 'meta.json'))?.cwd, at: Math.max(mtime(path.join(a, x, 'store.db')), mtime(path.join(a, x, 'meta.json'))) }))];
  },
  'Grok CLI': (home) => {
    const dir = path.join(home, '.grok', 'sessions');
    return ls(dir).filter((x) => x.startsWith('%2F')).map((x) => ({ dir: () => decodeURIComponent(x), at: Math.max(mtime(path.join(dir, x)), mtime(path.join(dir, x, 'prompt_history.jsonl'))) }));
  },
  Antigravity: async (home) => (await Promise.all(['antigravity-cli', 'antigravity'].map((x) => new Promise((ok) => {
    const db = path.join(home, '.gemini', x, 'conversation_summaries.db'); if (!fs.existsSync(db)) return ok([]);
    execFile('/usr/bin/sqlite3', ['-json', `file:${encodeURI(db)}?immutable=1`, "select workspace_uris as u, strftime('%s', last_modified_time) as t from conversation_summaries order by last_modified_time desc limit 300"], { timeout: 5000, maxBuffer: 8e6 }, (e, out) => {
      let rows = []; try { rows = JSON.parse(out || '[]'); } catch {}
      ok(rows.flatMap((r) => (String(r.u).match(/file:\/\/[^"\s,\]]+/g) || []).map((u) => ({ dir: () => fileURLToPath(u), at: Number(r.t) * 1000 || 0 }))));
    });
  })))).flat(),
};

// walk up from the working folder; the level with .git is the project
function rootOf(dir, home) {
  for (let d = dir; ;) {
    const g = path.join(d, '.git'); let st = null; try { st = fs.lstatSync(g); } catch {}
    if (st) {
      if (!st.isFile()) return { dir: d, git: g, of: '' };
      let to = ''; try { to = path.resolve(d, /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(g, 'utf8'))?.[1].trim() || ''); } catch {}
      const main = /^(.*)\/\.git\/worktrees\/[^/]+$/.exec(to); return { dir: d, git: to, of: main ? main[1] : '' };
    }
    const up = path.dirname(d); if (up === d || d === home) return { dir, git: '', of: '' }; d = up;
  }
}
const branchOf = (git) => { try { return /^ref: refs\/heads\/(.+)$/m.exec(fs.readFileSync(path.join(git, 'HEAD'), 'utf8'))?.[1].trim() || ''; } catch { return ''; } };

export async function findProjects(skip = []) {
  const home = real(process.env.OFFICE_HOME || os.homedir()), since = Date.now() - DAYS * 864e5, got = new Map(), seen = new Map();
  const away = [...skip, ...(process.env.OFFICE_HOME ? [] : [os.tmpdir(), '/tmp'])].map(real).filter(Boolean), within = (d, p) => d === p || d.startsWith(p + '/');
  await Promise.all(Object.entries(SOURCES).map(async ([label, list]) => {
    let items = []; try { items = await list(home); } catch (e) { console.error(label, e.message); }
    for (const x of items) {
      if (!x || x.at < since) continue;
      let dir = ''; try { dir = x.dir(); } catch {} if (typeof dir !== 'string' || !path.isAbsolute(dir)) continue;
      if (!seen.has(dir)) { const d = real(dir); seen.set(dir, d && rootOf(d, home)); }
      const p = seen.get(dir); if (!p || p.dir === home || p.dir === '/' || away.some((a) => within(p.dir, a))) continue;
      if (!p.of && within(p.dir, home) && path.relative(home, p.dir).split('/').some((y) => y.startsWith('.'))) continue; // an agent's own settings folder
      const row = got.get(p.dir) || { dir: p.dir, name: path.basename(p.of || p.dir), copy: !!p.of, git: !!p.git, branch: p.git ? branchOf(p.git) : '', by: {} };
      row.by[label] = Math.max(row.by[label] || 0, x.at); got.set(p.dir, row);
    }
  }));
  return [...got.values()].map(({ by, ...p }) => ({ ...p, short: within(p.dir, home) ? '~/' + path.relative(home, p.dir) : p.dir, by: Object.entries(by).map(([label, at]) => ({ label, at })).sort((a, b) => b.at - a.at), at: Math.max(...Object.values(by)) }))
    .sort((a, b) => !a.git - !b.git || b.at - a.at).slice(0, MAX);
}
