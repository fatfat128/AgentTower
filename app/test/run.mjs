// node test/run.mjs: runs every test with stand-in agents and a stand-in model server; no real AI is used. The parts run at the same time. To run one part add its letter, such as node test/run.mjs a
//   a jobs and output  b queue, restart and meetings  d running output  e approvals  f lost connections and stopping  g ACP agents  h local models
//   i building  j secretary and minutes  k three languages  l importing projects  m managing AI  n model and effort  o no private data
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
const PART = process.argv[2];
if (!PART || PART > 'h') {
  const codes = await Promise.all((PART ? [PART] : ['a', 'b', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o']).map((x) => new Promise((r) => { const c = spawn(process.execPath, x > 'h' ? [path.join(import.meta.dirname, { i: 'building.mjs', j: 'secretary.mjs', k: 'lang.mjs', l: 'find.mjs', m: 'hr.mjs', n: 'tune.mjs', o: 'private.mjs' }[x])] : [import.meta.filename, x]); let o = ''; c.stdout.on('data', (d) => (o += d)); c.stderr.on('data', (d) => (o += d)); const t = setTimeout(() => { o += `FAIL ${x} took too long\n`; c.kill(); }, 75000); c.on('close', (n) => { clearTimeout(t); process.stdout.write(o); r(n ?? 1); }); })));
  console.log(codes.some(Boolean) ? 'Something failed' : 'All passed'); process.exit(codes.some(Boolean) ? 1 : 0);
}
const APP = path.join(import.meta.dirname, '..'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'office-')), PORT = { a: 4797, b: 4798, d: 4796, e: 4795, f: 4794, g: 4793, h: 4792 }[PART], B = `http://127.0.0.1:${PORT}`;
fs.mkdirSync(T + '/work');
const env = { ...process.env, OFFICE_WORK: T + '/work', OFFICE_DATA: T + '/data', OFFICE_PORT: PORT, FAKE_DIR: T, OFFICE_RUN_MS: 4000, OFFICE_RUN_CPU: 2 };
if (PART < 'g') Object.assign(env, { OFFICE_CONFIG: APP + '/test/staffed.json', OFFICE_CLI_CODEX: APP + '/test/fake-cli.mjs', OFFICE_CLI_CLAUDE: APP + '/test/fake-cli.mjs', OFFICE_IDLE_MS: 700, OFFICE_HALT_MS: 800, CLAUDECODE: '1' });
if (PART > 'f') Object.assign(env, { OFFICE_CONFIG: APP + '/config.json', OFFICE_WORK: T + '/n\u00eb w/work', OFFICE_CLI_OPENCODE: APP + '/test/fake-acp.mjs', OFFICE_CLI_CODEX: APP + '/test/fake-cli.mjs', OFFICE_CLI_CLAUDE: APP + '/test/fake-cli.mjs', OFFICE_MODEL_URL: `http://127.0.0.1:${PORT - 20}/v1`, OFFICE_MY_AI: T + '/my-ai.json', OFFICE_IDLE_MS: 700, OFFICE_HALT_MS: 800, OFFICE_CMD_MS: 1500, FAKE_CHATGPT: '1', OFFICE_LANG: '' });
delete env.ANTHROPIC_API_KEY;
const model = PART > 'f' && (await import('./fake-model.mjs')).serve(PORT - 20);
let srv, fails = 0, v;
const start = async () => { srv = spawn(process.execPath, [APP + '/server.mjs'], { env, stdio: ['ignore', 'ignore', 'inherit'] }); for (let i = 0; i < 60; i++) { try { await fetch(B + '/'); break; } catch { await wait(50); } } listen(); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = () => { const r = http.get(B + '/api/events', (res) => { let b = ''; res.on('data', (c) => { b += c; let i; while ((i = b.indexOf('\n\n')) >= 0) { v = JSON.parse(b.slice(6, i)); b = b.slice(i + 2); } }); res.on('error', () => {}); }); r.on('error', () => {}); };
const post = async (n, body, h = {}) => { const r = await fetch(B + '/api/' + n, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const until = async (what, f, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end;) { try { if (v && f()) return check(what, true); } catch {} await wait(40); } check(what, false); };
const check = (what, good) => { console.log((good ? 'ok   ' : 'FAIL ') + what); if (!good) fails++; };
const last = (r, n = 1) => v.log[r][v.log[r].length - n];
const T_ = (id) => v.tasks.find((t) => t.id === id);

await start();
if (PART === 'a') {
await post('say', { room: 'gm', text: 'hello' });
await until('the manager answers small talk', () => last('gm').by === 'gm' && last('gm').text === 'hello');
await post('say', { room: 'gm', text: 'please assign one job' });
await until('the manager assigns, and the user never sees the command', () => v.log.gm.some((m) => m.text === 'Got it, Ada has the job.') && !v.log.gm.some((m) => m.text.includes('<<')));
await until('the manager accepts what staff deliver', () => T_('T-01').s === 'done' && T_('T-01').by === 'e1' && v.log.gm.some((m) => m.text === 'All done, the output is in T-01/.'));
check('there is a job folder', fs.existsSync(T + '/work/T-01'));
check('what staff say along the way is not repeated', v.log.e1.at(-1).text === 'codex says: finished');
const get = async (u, h = {}) => { const r = await fetch(B + u, { headers: h }), b = await r.text(); return { code: r.status, type: r.headers.get('content-type'), csp: r.headers.get('content-security-policy'), ...(b[0] === '{' ? JSON.parse(b) : {}) }; };
const W = T + '/work/T-01/'; fs.mkdirSync(W + 'entr\u00e9es'); fs.mkdirSync(T + '/work/T-01x');
fs.writeFileSync(W + 'report.md', '# hello'); fs.writeFileSync(W + 'entr\u00e9es/a b.png', 'x'); fs.writeFileSync(W + 'x.svg', '<svg/>'); fs.writeFileSync(W + 'bin.dat', Buffer.from([1, 0, 2])); fs.writeFileSync(W + '.secret', 's'); fs.writeFileSync(W + 'big.txt', '\u20ac'.repeat(200000)); fs.writeFileSync(T + '/work/T-01x/x.txt', 's'); fs.writeFileSync(W + 'page.html', '<script>1</script>');
fs.symlinkSync('/etc/hosts', W + 'hosts.txt'); fs.symlinkSync('/etc', W + 'etc');
const F = (p, id = 'T-01') => get('/api/file?' + new URLSearchParams({ id, p })), listed = (await get('/api/files?id=T-01')).files.map((x) => x.p);
check('lists the output, without hidden files and links', listed.includes('report.md') && listed.includes('entr\u00e9es/a b.png') && !listed.some((x) => /secret|hosts|etc/.test(x)));
check('shows text', (await F('report.md')).text === '# hello');
const big = await F('big.txt'); check('reads only the start of a large file, with no broken characters', big.cut && big.text.length > 1e5 && !big.text.includes('\uFFFD'));
check('says when it cannot show a kind of file', (await F('bin.dat')).kind === 'other');
check('cannot leave the working folder', (await Promise.all(['../T-01x/x.txt', '../../data/office.json', '/etc/hosts', 'hosts.txt', 'etc/hosts', '.secret', 'entr\u00e9es', '', 'a\0b'].map((p) => F(p)))).every((r) => r.code === 400 && !r.text) && (await F('x.txt', 'T-01x')).code === 400 && (await F('hosts', '../..')).code === 400);
const pic = await get('/out/T-01/' + encodeURIComponent('entr\u00e9es') + '/a%20b.png'), svg = await get('/out/T-01/x.svg');
check('serves pictures, and programs inside them cannot run', pic.code === 200 && pic.type === 'image/png' && /sandbox/.test(svg.csp) && /default-src 'none'/.test(svg.csp));
check('a web page file is not opened as a page', (await get('/out/T-01/page.html')).code === 404 && (await get('/out/T-01/..%2F..%2Fdata%2Foffice.json')).code >= 400 && (await F('page.html')).kind === 'text');
check('other websites cannot read the output', (await get('/out/T-01/x.svg', { 'sec-fetch-site': 'cross-site' })).code === 403 && (await get('/api/files?id=T-01', { 'sec-fetch-site': 'same-site' })).code === 403);
const { markdown, csv, shape, firstOf } = await import('../public/show.js');
const md = markdown('# Title\none**two**\nthree\n\n- first\n  1. second\n\n| a | b |\n|---|---|\n| 1 | `2` |\n\n```js\n# x\n```\n[web](http://a)');
check('lays out a report', JSON.stringify(md.map((b) => Object.keys(b)[0])) === '["isH","isP","isLi","isLi","isTable","isCode","isP"]' && md[1].text === 'onetwo\nthree' && md[4].rows[1].cells[1].text === '2' && md[5].text === '# x' && md[6].text === 'web (http://a)');
check('tables', JSON.stringify(csv('a,"b,""c"\r\n1,\n', ',').rows.map((r) => r.cells.map((c) => c.text))) === '[["a","b,\\"c"],["1",""]]' && shape('a.py', 'x') === null);
check('opens the report first', firstOf([{ p: 'a.py' }, { p: 'test_a.py' }, { p: 'z.md' }]).p === 'z.md' && firstOf([{ p: 'test_a.py' }, { p: 'z.py' }]).p === 'z.py');
await post('say', { room: 'gm', text: 'assign one that needs review' });
await until('a second AI reviews before it is done', () => T_('T-02').s === 'done' && v.log.e2.some((m) => m.by === 'e2') && v.log.gm.some((m) => /Bea finished reviewing/.test(m.text)));
await post('job', { to: 'e3', text: 'A job assigned directly' });
await until('assigning directly skips the manager', () => T_('T-03').s === 'done' && T_('T-03').direct);
check('nobody can review their own work, and a reviewer must be chosen', (await post('task', { id: 'T-03', action: 'review', to: 'e3' })).code === 400 && (await post('task', { id: 'T-03', action: 'review', to: 'zz' })).code === 400 && (await post('task', { id: 'T-03', action: 'review' })).code === 400 && T_('T-03').s === 'done');
await post('say', { room: 'e2', text: 'Good morning' });
check('a chosen reviewer accepts even while busy', (await post('task', { id: 'T-03', action: 'review', to: 'e2' })).ok);
await until('talks to staff directly', () => v.log.e2.some((m) => m.by === 'me' && m.text === 'Good morning') && v.log.e2.at(-1).by === 'e2');
await until('when its turn comes, the chosen person does the review', () => T_('T-03').s === 'done' && v.log.gm.some((m) => m.text === 'Bea finished reviewing T-03') && v.log.e2.some((m) => m.by === 'me' && /^Review T-03/.test(m.text)) && !v.log.e1.some((m) => /T-03/.test(m.text)));
} else if (PART === 'd') {
const { entryOf, wants, example } = await import('../play.mjs');
check('picks the right entry file', entryOf(['test_c2f.py', 'c2f.py']) === 'c2f.py' && entryOf(['a.js', 'x/index.html', 'index.html', 'main.py']) === 'index.html' && entryOf(['util.py', 'main.py']) === 'main.py' && entryOf(['b.py', 'z.py'], (p) => (p === 'z.py' ? "if __name__ == '__main__'" : '')) === 'z.py' && entryOf(['a.md', 'b.csv']) === '' && entryOf(['main.mjs', 'tests/index.html']) === 'main.mjs' && entryOf(['main.py', 'docs/manual.html', 'chart.html']) === 'main.py' && entryOf(['test_app.py']) === '' && entryOf(['main.mjs', 'manual.html']) === 'main.mjs' && entryOf(['main.js', 'game.html']) === 'game.html');
check('understands usage lines', JSON.stringify([wants('usage: python3 c2f.py <celsius>', 'c2f.py'), wants('usage: x.py [-h] [--k K] src {a,b}\nx.py: error: the following', 'd/x.py'), wants('usage: not given', 'x.py'), wants('\u7528\u6cd5\uff1apython3 x.py <n>', 'x.py')]) === '[["celsius"],["src","a,b"],[],["n"]]' && wants('usage: x.py [-h] --name NAME', 'x.py')[0] === '*' && wants('usage: x.py src\n    dst', 'x.py').join() === 'src,dst' && !wants('usage: x.py [-h]', 'x.py').length && wants('usage: x.py [-h]\n            src dst\n\nExplanation', 'x.py').join() === 'src,dst');
check('finds the example', JSON.stringify([example('```python3 -B c2f.py 100``` prints', 'c2f.py', 1), example('python3 c2f.py <celsius>', 'c2f.py', 1), example('python3 T-01/c2f.py 1 2', 'c2f.py', 1), example('\u4f8b\u5982 python3 x.py 100\uff0c\u6703\u5370', 'x.py', 1), example('`python3 x.py \u963f\u660e`', 'x.py', 1), example('python3 x.py "a b"', 'x.py', 1), example('just use python3 x.py and go', 'x.py', 1), example('python3 x.py .', 'x.py', 1), example('python3 x.py 100°C', 'x.py', 1), example('python3 x.py \u963f\u660e', 'x.py', 1), example('python3 x.py \'hello', 'x.py', 1)]) === '[["100"],null,null,["100"],["\u963f\u660e"],["a b"],null,["."],["100°C"],["\u963f\u660e"],null]');
const W = T + '/work/T-01/', secret = T + '/secret.txt'; fs.writeFileSync(secret, 'SECRET-1');
await post('job', { to: 'e1', text: 'Write a program, for example python3 c2f.py 100 -> prints the result' });
await until('finished', () => T_('T-01').s === 'done'); check('no program, no Run button', T_('T-01').play === false);
fs.writeFileSync(W + 'c2f.py', 'import sys\nif len(sys.argv)!=2: sys.exit("usage: python3 c2f.py <celsius>")\nprint(float(sys.argv[1])*9/5+32)');
fs.writeFileSync(W + 'ask.py', 'n=input("What is your name? ")\nprint("hello "+n)\nopen("out.txt","w").write("x")\nopen("ask.py","a").write("#")');
fs.writeFileSync(W + 'loop.py', 'import subprocess,sys,time\nsubprocess.Popen([sys.executable,"-c","import time;time.sleep(77)"])\nprint("started",flush=True)\ntime.sleep(77)');
fs.writeFileSync(W + 'away.py', 'import subprocess,sys\nsubprocess.Popen([sys.executable,"-c","import time;time.sleep(77)"],start_new_session=True)\nprint("gone")');
fs.writeFileSync(W + 'spin.py', 'while True: pass');
fs.writeFileSync(W + 'deaf.py', 'import os,time\nos.close(0)\nprint("10%\\r100%\\r",end="",flush=True)\ntime.sleep(1.5)');
fs.writeFileSync(W + 'spam.py', 'while True: print("x"*1000)');
fs.writeFileSync(W + 'n.mjs', 'import fs from "node:fs"; console.log("node", process.argv[2]); try { fs.readFileSync(' + JSON.stringify(secret) + '); console.log("LEAK") } catch (e) { console.log(e.code) }');
fs.writeFileSync(W + 'bad.py', `import socket,os
def t(n,f):
    try: print(n,'LEAK',f())
    except Exception as e: print(n,'ok')
t('read',lambda:open(${JSON.stringify(secret)}).read()); t('home',lambda:os.listdir(${JSON.stringify(os.homedir())})); t('write',lambda:open(${JSON.stringify(T + '/work/T-01/evil')},'w')); t('net',lambda:socket.create_connection(('127.0.0.1',${PORT}),1)); t('env',lambda:{}['x'] if not [k for k in os.environ if 'OFFICE' in k] else 1)`);
fs.writeFileSync(W + 'index.html', '<!doctype html><html lang="zh"><script src="a.js"></script></html>'); fs.writeFileSync(W + 'a.js', '1');
const got = async (k) => (await fetch(B + '/api/run?k=' + k)).json(), go = async (p, args = []) => { const r = await post('run', { id: 'T-01', p, args }); if (r.k) for (let i = 0; i < 200; i++) { r.v = await got(r.k); if (r.v.state !== 'run') break; await wait(40); } return r; };
let r = await go('c2f.py'); check('a program that needs data asks for it and offers the example', r.v.code === 1 && r.v.ask[0] === 'celsius' && r.v.eg[0] === '100');
r = await go('c2f.py', ['-40']); check('Run works and gives an answer', r.v.code === 0 && r.v.out.trim() === '-40.0' && !r.v.ask.length);
r = await go('bad.py'); check('a program cannot leave the sandbox', r.v.code === 0 && (r.v.out.match(/ ok/g) || []).length === 5 && !/LEAK/.test(r.v.out) && !fs.existsSync(W + 'evil'));
r = await go('n.mjs', ['a b; ls']); check('JavaScript runs too, and cannot leave either', r.v.out === 'node a b; ls\nEPERM\n');
r = await post('run', { id: 'T-01', p: 'ask.py', args: [] }); for (let i = 0; i < 100 && !/your name/.test((await got(r.k)).out); i++) await wait(40);
await post('type', { k: r.k, text: '\u963f\u660e' }); await wait(500); r.v = await got(r.k);
check('can type an answer to the program', r.v.state === 'done' && r.v.out === 'What is your name? \u963f\u660e\nhello \u963f\u660e\n'); check('the original files are unchanged, and new files are named', r.v.made.sort().join() === 'ask.py,out.txt' && !fs.existsSync(W + 'out.txt') && !fs.readFileSync(W + 'ask.py', 'utf8').endsWith('#'));
const { execFileSync } = await import('node:child_process'), alive = () => { try { return execFileSync('pgrep', ['-f', 'time.sleep.77']).toString().trim(); } catch { return ''; } };
r = await post('run', { id: 'T-01', p: 'loop.py', args: [] }); for (let i = 0; i < 100 && !/started/.test((await got(r.k)).out); i++) await wait(40);
await post('halt', { k: r.k }); await wait(600); r.v = await got(r.k); check('can be stopped, along with everything it started', r.v.state === 'done' && r.v.why === 'stop' && !alive());
r = await go('loop.py'); check('stops by itself after too long', r.v.why === 'time' && !alive());
r = await go('away.py'); await wait(200); check('cleans up background programs that slipped away', r.v.out === 'gone\n' && r.v.code === 0 && !r.v.why && !alive());
r = await go('spin.py'); check('stops by itself after too much CPU time', r.v.why === 'time' && r.v.code === 'SIGXCPU');
r = await post('run', { id: 'T-01', p: 'deaf.py', args: [] }); for (let i = 0; i < 100 && !/100/.test((await got(r.k)).out); i++) await wait(40);
const deaf = await post('type', { k: r.k, text: 'hey' }); r.v = await got(r.k); check('says when the program takes no input, and keeps the progress line', deaf.code === 400 && r.v.out === '100%');
{ const [x, y] = await Promise.all([post('run', { id: 'T-01', p: 'loop.py', args: [] }), wait(5).then(() => post('run', { id: 'T-01', p: 'c2f.py', args: ['100'] }))]); await wait(900); const z = await got(y.k); check('pressed twice, only the last run stays', y.k && z.state === 'done' && z.out.trim() === '212.0' && !alive() && (!x.k || (await got(x.k)).error)); }
{ const body = Buffer.from(JSON.stringify({ id: 'T-01', p: 'n.mjs', args: ['\u963f\u660e\ud842\udfb7'] })), at = body.indexOf(Buffer.from('\u963f')) + 1;
  const k = await new Promise((ok) => { const q = http.request(B + '/api/run', { method: 'POST', headers: { 'content-type': 'application/json' } }, (s) => { let o = ''; s.on('data', (c) => (o += c)); s.on('end', () => ok(JSON.parse(o).k)); }); q.write(body.subarray(0, at)); setTimeout(() => q.end(body.subarray(at)), 60); });
  await wait(900); check('text cut in the middle of a character arrives whole', (await got(k)).out.startsWith('node \u963f\u660e\ud842\udfb7\n')); }
r = await go('spam.py'); check('stops by itself after printing too much', r.v.why === 'big' && r.v.out.length <= 200000);
check('refuses what cannot be run', (await Promise.all([['../../data/office.json', []], ['x.txt', []], ['c2f.py', 'x'], ['c2f.py', [1]], ['nope.py', []]].map(([p, args]) => post('run', { id: 'T-01', p, args })))).every((x) => x.code === 400));
check('other websites cannot make it run a program', (await post('run', { id: 'T-01', p: 'c2f.py', args: [] }, { origin: 'http://evil.test' })).code === 403 && (await post('run', { id: 'T-01', p: 'c2f.py', args: [] }, { origin: 'null' })).code === 403);
r = await post('run', { id: 'T-01', p: 'index.html', args: [] }); const pg = await fetch(B + r.url), html = await pg.text(), csp = pg.headers.get('content-security-policy');
check('opens a web page, isolated', pg.status === 200 && html.startsWith('<!doctype html><script>') && /^sandbox allow-scripts allow-forms/.test(csp) && !/allow-same-origin/.test(csp) && csp.includes(`default-src ${B}/play/${r.k}/ `));
check('the page carries its own files inside', /<script src="data:text\/javascript;charset=utf-8;base64,MQ==">/.test(html));
check('the page can read its own files and nothing else', (await fetch(B + `/play/${r.k}/a.js`)).status === 200 && (await fetch(B + `/play/${r.k}/..%2f..%2f..%2fsecret.txt`)).status === 404 && (await fetch(B + '/play/123/index.html')).status === 404 && (await fetch(B + `/play/${r.k}/a.js`, { method: 'POST' })).status === 404);
await post('job', { to: 'e2', text: 'A second job' }); await until('a program brings the Run button', () => T_('T-01').play === true);
const mineLeft = () => fs.readdirSync(fs.realpathSync(os.tmpdir())).filter((f) => f.startsWith(`office-run-${srv.pid}-`)).length;
await wait(300); check('the copies used for running are removed', !mineLeft());
r = await post('run', { id: 'T-01', p: 'loop.py', args: [] }); for (let i = 0; i < 100 && !/started/.test((await got(r.k)).out); i++) await wait(40);
const had = mineLeft(); srv.kill('SIGTERM'); await wait(900); check('closing the office midway removes programs and copies', had === 1 && !mineLeft() && !alive());
} else if (PART === 'e' || PART === 'f') {
const cli = (t) => { try { return fs.readFileSync(T + '/' + t + '/log', 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch { return []; } }, starts = (t) => cli(t).filter((x) => x.start);
const { execFileSync } = await import('node:child_process'), alive = () => [...starts('codex'), ...starts('claude')].filter((x) => { try { process.kill(x.pid, 0); return true; } catch { return false; } }).length;
const saved = () => JSON.parse(fs.readFileSync(T + '/data/office.json', 'utf8'));
if (PART === 'e') {
await until('opens the staff in the settings', () => v.ais.map((x) => x.id).join() === 'codex,claude' && v.order.join() === 'e1,e2,e3');
await post('say', { room: 'gm', text: 'hello' }); await until('the manager answers small talk', () => last('gm').by === 'gm' && last('gm').text === 'hello');
await post('say', { room: 'gm', text: 'please assign one job' });
await until('the manager assigns, staff finish, the manager accepts', () => T_('T-01').s === 'done' && v.log.e1.at(-1).text === 'codex says: finished' && v.log.gm.some((m) => m.text === 'All done, the output is in T-01/.'));
{ const g = starts('claude')[0].start.join(' '), t = cli('codex').find((x) => x.params).params;
  check('the manager has reading tools only and ignores settings files in the folder', /--restricted/.test(g) && /--permission-mode manual/.test(g) && /--tools Read,Glob,Grep( |$)/.test(g) && !/dangerously|bypass|acceptEdits/.test(g));
  check('Codex may write only in the working folder and must ask for anything beyond', t.sandbox === 'workspace-write' && t.approvalPolicy === 'on-request' && t.approvalsReviewer === 'user' && t.cwd === fs.realpathSync(T + '/work'));
  check('the office’s own settings are not passed on', [...starts('codex'), ...starts('claude')].every((x) => !x.env.length)); }
await post('say', { room: 'gm', text: 'assign one to hold back' });
await until('a job the manager did not accept is not marked done', () => T_('T-02').s === 'stuck' && /has not accepted this/.test(T_('T-02').err) && !v.log.gm.some((m) => /^T-02.*is done$/.test(m.text)));
await post('say', { room: 'gm', text: 'The one that was not ready: accept it' }); await until('done only after the user decides', () => T_('T-02').s === 'done' && !T_('T-02').err);
for (const [who, ok, id] of [['e1', true, 'T-03'], ['e1', false, 'T-04'], ['e2', true, 'T-05'], ['e2', false, 'T-06']]) {
  await post('job', { to: who, text: 'ASK install a package' });
  await until(id + ' waits for approval and shows the whole command', () => v.people[who].st === 'wait' && /npm install demo/.test(v.people[who].ask) && /needs a package/.test(v.people[who].ask));
  const id2 = v.people[who].askId;
  if (id === 'T-03') check('never approves itself before the user presses', !cli('codex').some((x) => 'decided' in x) && (await post('answer', { who, ask: 'nope', ok: true })).code === 400 && (await post('answer', { who, ask: id2, ok: 'yes' })).code === 400 && (await post('answer', { who: 'e2', ask: id2, ok: true })).code === 400 && (await post('answer', { who, ask: id2, ok: true }, { origin: 'http://evil.test' })).code === 403 && !cli('codex').some((x) => 'decided' in x));
  check(ok ? 'Allow' : 'Deny', (await post('answer', { who, ask: id2, ok })).ok);
  await until(ok ? 'allowed, so it carries on and finishes' : 'denied, so it was not done', () => T_(id).s === 'done' && last(who).text === (ok ? 'approved, finished' : 'denied, not done') && cli(who === 'e1' ? 'codex' : 'claude').at(-1).decided === ok);
  check('the same request cannot be approved twice', (await post('answer', { who, ask: id2, ok: true })).code === 400);
}
check('keeps a record of what was approved', v.log.e1.some((m) => /^You allowed: .*npm install/.test(m.text)) && v.log.e1.some((m) => /^You denied: /.test(m.text)));
await post('job', { to: 'e2', text: 'ASK LONG' }); await until('says when a request is too long to show in full', () => /1\d{3} more characters are not shown here/.test(v.people.e2.ask));
await post('task', { id: 'T-07', action: 'stop' }); await until('can be stopped while waiting for approval', () => T_('T-07').s === 'stuck' && T_('T-07').err === 'You stopped it' && v.people.e2.st === 'free');
await post('job', { to: 'e1', text: 'LIMIT' }); await post('job', { to: 'e2', text: 'LIMIT' });
await until('says when quota runs out', () => /Out of quota/.test(T_('T-08').err) && /Out of quota, back at .*\d/.test(T_('T-09').err));
} else {
await post('say', { room: 'e1', text: 'Good morning' }); await until('talks directly', () => last('e1').text === 'codex says: finished'); const sid = v.people.e1.sid;
await wait(1100); check('closes the line when idle', alive() === 0);
await post('say', { room: 'e1', text: 'once more' }); await until('talking again resumes the same conversation', () => v.log.e1.filter((m) => m.by === 'e1').length === 2 && v.people.e1.sid === sid && starts('codex').length === 2);
check('staff are introduced only once', cli('codex').filter((x) => /You are "Ada"/.test(x.text || '')).length === 1);
await post('job', { to: 'e1', text: 'SLOW long job' }); await until('starts', () => cli('codex').some((x) => /long job/.test(x.text || '')));
check('The user stopped', (await post('task', { id: 'T-01', action: 'stop' })).ok); await until('stopped, with an explanation', () => T_('T-01').s === 'stuck' && T_('T-01').err === 'You stopped it' && last('e1').text === 'codex says: stopped');
await post('task', { id: 'T-01', action: 'retry' }); await until('tries again', () => cli('codex').filter((x) => /long job/.test(x.text || '')).length === 2);
await post('task', { id: 'T-01', action: 'hand', to: 'e2' }); await until('hands over to someone else', () => T_('T-01').by === 'e2' && cli('claude').some((x) => /long job/.test(x.text || '')));
await post('task', { id: 'T-01', action: 'stop' }); await until('Claude can be stopped too', () => T_('T-01').s === 'stuck' && last('e2').text === 'claude says: stopped');
await post('job', { to: 'e2', text: 'DIE lost line' }); await until('carries on once by itself when the tool dies midway', () => T_('T-02').s === 'done' && last('e2').text === 'claude says: carried on and finished' && v.log.e2.some((m) => /Lost connection to the AI/.test(m.text)));
await wait(1000); for (const t of ['codex', 'claude']) for (const f of fs.readdirSync(T + '/' + t)) if (f.startsWith('s-')) fs.rmSync(T + '/' + t + '/' + f);
await post('say', { room: 'e1', text: 'still there?' }); await post('say', { room: 'e2', text: 'still there?' });
await until('a lost conversation starts a new one with a new introduction', () => last('e1').by === 'e1' && last('e2').by === 'e2' && v.people.e1.sid !== sid && ['codex', 'claude'].every((t) => /^You are "/.test(cli(t).filter((x) => x.text).at(-1).text)));
await post('job', { to: 'e1', text: 'SLOW shutdown' }); await until('working', () => cli('codex').some((x) => /shutdown/.test(x.text || ''))); await wait(250);
srv.kill('SIGTERM'); await wait(700); check('closing the office stops the tools it opened', alive() === 0 && saved().queue.e1.length === 1);
await start(); await until('carries on from where it stopped after a restart', () => T_('T-03').s === 'done' && last('e1').text === 'codex says: carried on and finished', 16000);
await post('job', { to: 'e2', text: 'SLOW DEAF never stops' }); await until('working', () => cli('claude').some((x) => /DEAF/.test(x.text || ''))); const deafPid = cli('claude').find((x) => /DEAF/.test(x.text || '')).pid;
await post('task', { id: 'T-04', action: 'stop' }); await until('cuts the line when it will not stop', () => T_('T-04').s === 'stuck' && /^Stopped\./.test(last('e2').text) && v.log.e2.at(-1).by === 'e2'); await wait(300); check('nothing is left after cutting the line', (() => { try { process.kill(deafPid, 0); return false; } catch { return true; } })());
const begin = async (to, tag) => { await post('job', { to, text: tag + ' trial' }); await until('working', () => cli(to === 'e1' ? 'codex' : 'claude').some((x) => (x.text || '').includes(tag))); };
for (const [who, tool, id, tag] of [['e1', 'codex', 'T-05', 'MUTE1'], ['e2', 'claude', 'T-06', 'MUTE2']]) {
  await begin(who, tag);
  await post('task', { id, action: 'stop' }); await until(tool + ' stopped without an answer still counts as stopped by the user', () => T_(id).s === 'stuck' && T_(id).err === 'You stopped it');
  await post('task', { id, action: 'retry' }); await until(tool + ' finishes when tried again after that', () => T_(id).s === 'done' && last(who).text === tool + ' says: finished');
}
await begin('e1', 'MUTE3'); await post('task', { id: 'T-07', action: 'hand', to: 'e2' }); await until('handed over even when the first person leaves no last words', () => T_('T-07').by === 'e2' && T_('T-07').s === 'done');
check('and the first person is not asked to do it again', cli('codex').filter((x) => /MUTE3/.test(x.text || '')).length === 1);
await begin('e1', 'WAIT4'); await post('task', { id: 'T-08', action: 'hand', to: 'e2' }); await post('task', { id: 'T-08', action: 'stop' });
await until('stopping cancels a handover that has not happened yet', () => T_('T-08').by === 'e1' && T_('T-08').s === 'stuck' && T_('T-08').err === 'You stopped it');
await post('task', { id: 'T-08', action: 'retry' }); await until('trying again finishes with the same person', () => T_('T-08').by === 'e1' && T_('T-08').s === 'done');
await begin('e1', 'WAIT5'); await post('task', { id: 'T-09', action: 'stop' }); await post('task', { id: 'T-09', action: 'hand', to: 'e2' });
await until('handing over after stopping ends as done, not as stopped', () => T_('T-09').by === 'e2' && T_('T-09').s === 'done');
await post('leave', { id: 'e2' }); await until('removes staff', () => !v.order.includes('e2'));
await wait(300); srv.kill('SIGTERM'); await wait(600); env.OFFICE_CLI_CODEX = '/missing/codex'; await start();
await post('say', { room: 'e1', text: 'hey' }); await until('says when it is not installed', () => /Command “codex” not found\. Install it and sign in first/.test(last('e1').text));
}
} else if (PART === 'g') {
const ai = (id) => v.ais.find((a) => a.id === id), acp = () => fs.readFileSync(T + '/acp-log', 'utf8').trim().split('\n').map((l) => JSON.parse(l)), W = env.OFFICE_WORK;
await until('finds agents and open models by itself', () => ai('opencode')?.kind === 'agent' && ai('ollama/good-model:4b')?.kind === 'model');
check('tells apart models without tools and embedding models', /no tool support|does not support tools/i.test(ai('ollama/no-hands').off) && !v.ais.some((a) => /embed/.test(a.id)));
check('Claude cannot be used without an API key', /ANTHROPIC_API_KEY/.test(ai('claude').off) && (await post('staff', { name: 'Cleo', role: 'x', ai: 'claude' })).code === 400);
check('a new folder gets the rules, with nothing private', /rules for staff/.test(fs.readFileSync(W + '/AGENTS.md', 'utf8')) && !/\/Users\//.test(fs.readFileSync(W + '/AGENTS.md', 'utf8')));
check('says when the manager has no AI', /Choose the manager’s AI first/.test((await post('say', { room: 'gm', text: 'hello' })).error));
check('refuses made-up AIs', (await post('staff', { id: 'gm', ai: '__proto__' })).code === 400 && (await post('staff', { id: 'gm', ai: 'constructor' })).code === 400 && (await post('staff', { id: 'gm', ai: { cmd: 'sh' } })).code === 400);
check('chooses an AI for the manager', (await post('staff', { id: 'gm', ai: 'opencode' })).ok);
const a = (await post('staff', { name: 'Kai', role: 'Write code', ai: 'opencode' })).id, b = (await post('staff', { name: 'Ada', role: 'Write code', ai: 'codex' })).id;
await post('say', { room: 'gm', text: 'ASK hello' }); await until('the manager can use another AI, and is refused automatically when it tries to do the work', () => last('gm').by === 'gm' && last('gm').text === 'denied, not done' && acp().some((x) => x.mode === 'ask') && acp().some((x) => x.outcome?.optionId === 'n1'));
await post('say', { room: a, text: 'Good morning' }); await until('talks directly, keeping only the last part', () => last(a).text === 'acp says: Good morning'); const sid = v.people[a].sid;
await wait(1100); await post('say', { room: a, text: 'once more' }); await until('resumes the same conversation after closing the line, without replaying old messages', () => last(a).text === 'acp says: once more' && v.people[a].sid === sid && acp().some((x) => x.load === sid));
for (const ok of [true, false]) {
  await post('job', { to: a, text: 'ASK install a package' }); await until('waits for approval and shows the full command', () => v.people[a].st === 'wait' && /Run a command:\nnpm install demo/.test(v.people[a].ask) && /It says: needs a package/.test(v.people[a].ask));
  await post('answer', { who: a, ask: v.people[a].askId, ok }); await until(ok ? 'allowed, just this once' : 'denied', () => last(a).text === (ok ? 'approved, finished' : 'denied, not done') && acp().filter((x) => x.outcome).at(-1).outcome.optionId === (ok ? 'y1' : 'n1'));
}
await post('job', { to: a, text: 'ALWAYS' }); await until('waits for approval', () => /offers no “just this once” option/.test(v.people[a].ask)); await post('answer', { who: a, ask: v.people[a].askId, ok: true }); await until('never picks "always allow" for the user', () => T_('T-03').s === 'done' && acp().filter((x) => x.outcome).at(-1).outcome.outcome === 'cancelled');
await post('job', { to: a, text: 'DIFF' }); await until('shows before and after when changing a file', () => /Change file \/x\/a\.txt\n\nFrom:\nold\n\nTo:\nnew/.test(v.people[a].ask)); await post('task', { id: 'T-04', action: 'stop' });
await until('stops while waiting for approval', () => T_('T-04').s === 'stuck' && v.people[a].st === 'free' && acp().filter((x) => x.outcome).at(-1).outcome.outcome === 'cancelled');
await post('job', { to: a, text: 'SLOW job' }); await until('starts', () => acp().some((x) => /SLOW job/.test(x.text || ''))); await post('task', { id: 'T-05', action: 'stop' }); await until('can be stopped', () => T_('T-05').s === 'stuck' && /Stop now/.test(last(a).text));
await post('job', { to: a, text: 'QUIET' }); await until('says when there is no answer', () => T_('T-06').s === 'stuck' && /left no answer/.test(T_('T-06').err));
await post('say', { room: b, text: 'hey' }); await until('stops when Codex is signed in with a ChatGPT plan', () => /needs an API key sign-in/.test(last(b).text));
fs.writeFileSync(T + '/acp-mode', 'login'); await wait(900); await post('say', { room: a, text: 'hey' }); await until('says when it is not signed in', () => /OpenCode is not signed in\. Run opencode/.test(last(a).text) && v.people[a].sid === sid);
fs.writeFileSync(T + '/acp-mode', 'trust'); await post('say', { room: a, text: 'hey' }); await until('explains how to trust the folder', () => /wants you to trust the working folder first/.test(last(a).text));
fs.writeFileSync(T + '/acp-mode', 'lost'); await post('say', { room: a, text: 'still there?' }); await until('says when the conversation is lost, and starts a new one', () => last(a).text === 'acp says: still there?' && v.people[a].sid !== sid && v.log[a].some((m) => /old conversation could not be resumed/.test(m.text)));
fs.writeFileSync(T + '/my-ai.json', JSON.stringify({ agents: [{ label: 'Homemade', cmd: '/not-there/agent' }], models: [{ label: 'Cloud', base: 'https://example.test/v1', model: 'm', keyEnv: 'MY_TEST_KEY' }] })); await post('look', {});
await until('shows AIs the user added, and says when a key is missing', () => ai('my/Homemade') && /MY_TEST_KEY/.test(ai('my/Cloud').off));
await wait(900); check('closes every line when idle', acp().every((x) => { try { process.kill(x.pid, 0); return false; } catch { return true; } }));
} else if (PART === 'h') {
const W = env.OFFICE_WORK, M = 'ollama/good-model:4b', chats = () => model.seen, sent = () => chats().at(-1);
await until('finds the model', () => v.ais.some((a) => a.id === M)); await post('staff', { id: 'gm', ai: M }); const a = (await post('staff', { name: 'Theo', role: 'Write code', ai: M })).id;
await post('say', { room: 'gm', text: 'assign one WRITE' }); await until('an open model can assign work as manager', () => T_('T-01')?.by === a);
check('the manager has reading tools only', chats().find((x) => /the manager of/.test(JSON.stringify(x.messages))).tools.map((x) => x.function.name).join() === 'list_files,read_file');
const answer = async (ok) => post('answer', { who: a, ask: v.people[a].askId, ok }), waiting = (re) => until('waits for approval: ' + re.source, () => v.people[a].st === 'wait' && re.test(v.people[a].ask));
await waiting(/Write file T-01\/a\.txt\n\nhello/); check('does not write before approval', !fs.existsSync(W + '/T-01/a.txt')); await answer(true);
await until('writes only after approval, and the manager accepts', () => T_('T-01').s === 'done' && fs.readFileSync(W + '/T-01/a.txt', 'utf8') === 'hello');
await until('warns when the memory is too short', () => v.log.gm.concat(v.log[a]).some((m) => /4096 tokens/.test(m.text)));
await post('job', { to: a, text: 'WRITE' }); await waiting(/Write file/); await answer(false); await until('denied, so nothing is written', () => T_('T-02').s === 'done' && /The user did not approve this/.test(last(a).text) && !fs.existsSync(W + '/T-02/a.txt'));
fs.writeFileSync(T + '/private.txt', 'private'); fs.symlinkSync(T, W + '/link'); fs.symlinkSync(T + '/not-yet.txt', W + '/dangling');
for (const [name, args] of [['read_file', { path: '../../private.txt' }], ['read_file', { path: 'link/private.txt' }], ['read_file', { path: T + '/private.txt' }], ['write_file', { path: 'link/x.txt', content: 'x' }], ['write_file', { path: 'dangling', content: 'x' }], ['list_files', { path: 'link' }]]) {
  await post('say', { room: a, text: 'CALL ' + JSON.stringify({ name, args }) + ' #' + Math.random() }); const n = v.log[a].length; await until('cannot leave the working folder: ' + name + ' ' + args.path.replace(T, '…'), () => v.log[a].length > n && last(a).by === a && /Only files inside the working folder/.test(last(a).text));
}
check('nothing new appeared outside', !fs.existsSync(T + '/x.txt') && !fs.existsSync(T + '/not-yet.txt'));
const call = async (name, args) => { const n = v.log[a].length; await post('say', { room: a, text: 'CALL ' + JSON.stringify({ name, args }) }); return () => v.log[a].length > n + 1 && last(a).by === a && last(a).text; };
let got = await call('run_command', { command: 'echo it ran; echo "key=$MY_TEST_KEY"; (sleep 30 & echo $! > bg)' }); await waiting(/no sandbox.*:\necho it ran/); check('does not run before approval', !fs.existsSync(W + '/bg')); await answer(true);
await until('runs only after approval, and no key is passed in', () => /exit code 0/.test(got()) && /it ran\nkey=\s*$/.test(got())); await wait(400); check('cleans up background programs', (() => { try { process.kill(Number(fs.readFileSync(W + '/bg', 'utf8')), 0); return false; } catch { return true; } })());
got = await call('run_command', { command: 'sleep 20' }); await waiting(/sleep 20/); await answer(true); await until('stops after running too long', () => /ran for too long/.test(got()));
got = await call('edit_file', { path: 'T-01/a.txt', old_text: 'h', new_text: '$&H' }); await waiting(/From:\nh\n\nTo:/); await answer(true); await until('edits one passage', () => /Edited/.test(got()) && fs.readFileSync(W + '/T-01/a.txt', 'utf8') === '$&Hello');
got = await call('edit_file', { path: 'T-01/a.txt', old_text: 'o', new_text: 'x' }); await waiting(/Change file/); fs.writeFileSync(W + '/T-01/a.txt', 'someone else changed it, hello'); await answer(true); await until('does not edit if the file changed while waiting', () => /the file changed/.test(got()));
got = await call('constructor', {}); await until('no such tool', () => /no tool called "constructor"/.test(got()));
await post('say', { room: a, text: 'THINK' }); await until('does not show its thinking', () => last(a).text === 'The answer');
await post('job', { to: a, text: 'TEXTTOOL' }); await until('an action that was only described does not count as done', () => T_('T-03').s === 'stuck' && /instead of doing it/.test(T_('T-03').err));
await post('job', { to: a, text: 'NOTOOLS' }); await until('says when tools are not supported', () => /no tool support|does not support tools/i.test(T_('T-04').err));
await post('job', { to: a, text: 'SLOW' }); await until('thinking', () => /SLOW/.test(JSON.stringify(sent().messages.at(-1)))); await post('task', { id: 'T-05', action: 'stop' }); await until('can be stopped while thinking', () => T_('T-05').s === 'stuck' && /Stop now/.test(last(a).text));
await post('job', { to: a, text: 'WRITE' }); await waiting(/Write file/); await post('task', { id: 'T-06', action: 'stop' }); await until('can be stopped while waiting, and the unanswered action is accounted for', () => T_('T-06').s === 'stuck' && sent().messages.some((m) => m.role === 'tool' && /Stopped partway/.test(m.content)) && !fs.existsSync(W + '/T-06/a.txt'));
await post('say', { room: a, text: 'LONG' }); await until('a long answer', () => last(a).text.length > 5000); await post('say', { room: a, text: 'LONG' }); await until('a second long answer', () => v.log[a].filter((m) => m.by === a && m.text.length > 5000).length === 2); await post('say', { room: a, text: 'short' });
await until('drops the oldest part when too long and still answers', () => last(a).text === 'model says: short' && !JSON.stringify(sent().messages).includes('THINK') && sent().messages[1].role === 'user');
await wait(900); srv.kill('SIGTERM'); await wait(400); await start(); await post('say', { room: a, text: 'do you remember' }); await until('resumes the old conversation after the office restarts', () => last(a).text === 'model says: do you remember' && JSON.stringify(sent().messages).includes('model says: short'));
model.close(); await wait(100); await post('say', { room: a, text: 'hey' }); await until('says when the model server is closed', () => /Cannot reach Ollama/.test(last(a).text));
await post('look', {}); await until('the name stays after it closes', () => !v.ais.some((x) => x.id === M) && v.people[a].aiLabel === 'good-model:4b');
} else {
for (const [t, k] of [['a', 'e1'], ['b', 'e2'], ['c', 'e3']]) await post('job', { to: k, text: 'SLOW ' + t });
const hired = await post('staff', { name: 'Tess', role: 'Translate', ai: 'claude', c: 'lime' });
await post('job', { to: hired.id, text: 'd' });
await until('at most three work at once and the fourth waits', () => ['T-01', 'T-02', 'T-03'].every((x) => T_(x).s === 'work') && T_('T-04').s === 'todo');
await until('all three have been delivered to staff', () => Object.values(JSON.parse(fs.readFileSync(T + '/data/office.json', 'utf8')).queue).flat().filter((j) => j.sent).length === 3);
srv.kill('SIGTERM'); await wait(400); await start();
await until('carries on after the server restarts', () => ['T-01', 'T-02', 'T-03', 'T-04'].every((x) => T_(x).s === 'done'), 20000);
check('no job was given twice', v.log.e1.filter((m) => /Assigned T-01/.test(m.text)).length === 1);
check('refuses a duplicate name', (await post('staff', { name: 'Tess', role: 'x', ai: 'codex' })).code === 400);
await post('staff', { id: hired.id, name: 'Tilly', role: 'Translate', ai: 'codex', c: 'gold', top: 'crown' });
await until('changes name, AI and look', () => v.people[hired.id].name === 'Tilly' && v.people[hired.id].top === 'crown');
await post('meet', { topic: 'What comes first', guests: { e1: true, e2: true } });
await until('meeting round 1', () => v.meet.step === 1 && v.meet.pending === 0 && v.log.meet.length === 3 && v.people.e1.st === 'meet');
await post('say', { room: 'meet', text: 'Remember the budget' });
await post('meet', {}); await until('meeting round 2', () => v.meet.step === 2 && v.meet.pending === 0 && v.log.meet.length === 7);
await post('meet', {}); await until('meeting summary', () => v.meet.step === 3 && last('meet').by === 'gm' && v.people.e1.st === 'free');
check('the summary includes what the user said', fs.readFileSync(T + '/claude/log', 'utf8').includes('User: Remember the budget'));
await post('leave', { id: hired.id }); await until('removes staff', () => !v.order.includes(hired.id));
check('other websites cannot call it', (await post('say', { room: 'gm', text: 'x' }, { origin: 'http://evil.example' })).code === 403);
check('cannot read other files', (await fetch(B + '/..%2Fserver.mjs')).status === 404 && (await fetch(B + '/server.mjs')).status === 404);
const code = await new Promise((r) => http.get({ host: '127.0.0.1', port: PORT, path: '/', headers: { host: 'evil.example' } }, (x) => r(x.statusCode))); check('a fake host name is refused', code === 403);
}
srv.kill('SIGTERM'); await wait(200); if (model) model.close(); fs.rmSync(T, { recursive: true });
console.log(PART + ' fails ' + fails); process.exit(fails ? 1 : 0);
