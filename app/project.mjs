// Make a separate copy (git worktree) of a git project on the user's computer for a department. The original is never touched.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { t as T } from './public/lang.js';

const SAFE = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false']; // never run the project's own hooks
const ENV = () => ({ ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' });
const git = (args, ms = 20000) => new Promise((ok) => execFile('git', [...SAFE, ...args], { timeout: ms, maxBuffer: 32e6, env: ENV() }, (e, out, err) => ok({ ok: !e, out: (out || '').trim(), err: (err || e?.message || '').trim().split('\n').at(-1) })));
const raw = (args, input, ms = 120000) => new Promise((ok) => { const c = execFile('git', [...SAFE, ...args], { timeout: ms, maxBuffer: 256e6, encoding: 'buffer', env: ENV() }, (e, out) => ok({ ok: !e, out })); c.stdin.on('error', () => {}); c.stdin.end(input); });
// staff can change .git inside the copy, so always name the original one and never trust what the copy says
export const gitArgs = (p, dir, ...rest) => ['--no-optional-locks', ...SAFE, '--git-dir=' + p.gitdir, '--work-tree=' + dir, ...rest];

// Files that look like passwords or keys are not brought along if uncommitted. Committed ones are in the copy already
const KEYS = /(^|\/)(\.env(\..+)?|[^/]*\.(pem|key|p12|pfx|keystore)|id_(rsa|ed25519|ecdsa|dsa)[^/]*|\.(npmrc|netrc|pgpass|pypirc)|[^/]*(credentials?|secrets?)[^/]*\.(json|ya?ml|toml|txt))$/i, SAMPLE = /\.(example|sample|template)$/i;
const key = (f) => KEYS.test(f) && !SAMPLE.test(f);
// Uncommitted work: how many files changed and how many are new. Only looks; never touches the original
const names = (b) => b.toString('utf8').split('\0').filter(Boolean);
async function loose(src) {
  const [a, b] = await Promise.all([raw(['-C', src, 'diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', 'HEAD']), raw(['-C', src, 'ls-files', '--others', '--exclude-standard', '-z'])]);
  return { ok: a.ok && b.ok, changed: a.ok ? names(a.out) : [], fresh: b.ok ? names(b.out) : [] };
}
export async function peekProject(dir, bad) {
  let src = ''; try { src = fs.realpathSync(dir); } catch { bad(T`Folder not found: ${dir}`); }
  const [x, br, head] = await Promise.all([loose(src), git(['-C', src, 'branch', '--show-current']), git(['-C', src, 'rev-parse', '--verify', 'HEAD'])]);
  if (!head.ok) bad(T`This project has no commits yet, so a copy cannot be made.`);
  return { branch: br.out, changed: x.changed.filter((f) => !key(f)).length, fresh: x.fresh.filter((f) => !key(f)).length };
}
async function carry(src, dir) {
  const x = await loose(src), skip = x.changed.filter(key), take = x.changed.filter((f) => !key(f)); let done = 0, size = 0;
  if (take.length) {
    const d = await raw(['-C', src, 'diff', '--binary', '--no-renames', '--no-ext-diff', '--no-textconv', '--no-color', '--src-prefix=a/', '--dst-prefix=b/', '--ignore-submodules=all', 'HEAD', '--', '.', ...skip.map((f) => ':(exclude,literal)' + f)]);
    if (d.ok && d.out.length && (await raw(['-C', dir, 'apply', '--binary', '--whitespace=nowarn', '-'], d.out)).ok) done += take.length; else skip.push(...take);
  }
  for (const f of x.fresh) {
    const a = path.join(src, f), b = path.join(dir, f);
    try {
      const st = fs.lstatSync(a);
      if (key(f) || !(st.isFile() || st.isSymbolicLink()) || st.size > 50e6 || size + st.size > 500e6 || done > 20000) { skip.push(f); continue; }
      fs.mkdirSync(path.dirname(b), { recursive: true });
      if (st.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(a), b); else fs.copyFileSync(a, b, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE);
      size += st.size; done++;
    } catch { skip.push(f); }
  }
  return { done, skip };
}

export async function copyProject(from, home, id, bad, bring = false) {
  if (/^~(\/|$)/.test(from)) from = path.join(process.env.HOME, from.slice(1));
  if (!path.isAbsolute(from)) bad(T`Write the full path of the project, such as ~/projects/shop.`);
  let src; try { src = fs.realpathSync(from); if (!fs.statSync(src).isDirectory()) throw 0; } catch { bad(T`Folder not found: ${from}`); }
  const top = await git(['-C', src, 'rev-parse', '--show-toplevel']);
  if (!top.ok || !top.out || fs.realpathSync(top.out) !== src) bad(top.ok && top.out ? T`Choose the project’s top folder: ${top.out}` : T`Only git projects are supported, and this folder is not one.`);
  if (!(await git(['-C', src, 'rev-parse', '--verify', 'HEAD'])).ok) bad(T`This project has no commits yet, so a copy cannot be made.`);
  let name = path.basename(src).replace(/[^\p{L}\p{N}._-]/gu, '-').replace(/^[.-]+/, '').slice(0, 60);
  if (!name || /^T-\d+$/.test(name) || /^(AGENTS|CLAUDE|GEMINI)\.md$/i.test(name)) name = 'project';
  const dir = path.join(home, name); if (fs.existsSync(dir)) bad(T`The department folder already has “${name}”. It will not be replaced.`);
  let branch = 'office/' + id; for (let n = 2; (await git(['-C', src, 'show-ref', '--verify', '--quiet', 'refs/heads/' + branch])).ok; n++) branch = `office/${id}-${n}`;
  fs.mkdirSync(home, { recursive: true });
  const made = await git(['-C', src, 'worktree', 'add', '-b', branch, dir, 'HEAD'], 600000); if (!made.ok) bad(T`Could not make a copy: ${made.err}`);
  const gitdir = await git(['-C', dir, 'rev-parse', '--absolute-git-dir']), project = { name, src, branch, gitdir: gitdir.out };
  if (bring) { const r = await carry(src, dir); return { project, left: 0, brought: r.done, skip: r.skip }; }
  const dirty = await git(['-C', src, 'status', '--porcelain', '--ignore-submodules=all'], 60000);
  return { project, left: dirty.out ? dirty.out.split('\n').length : 0, brought: 0, skip: [] };
}
