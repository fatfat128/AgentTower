// Known agents and model servers. They appear under "Hire staff" only if this computer has them. To support another ACP agent, add one line.
// Commands come from the public list on agentclientprotocol.com. open: open source; old: still works, but its makers no longer recommend new installs
// url, login, then: the official install page and sign-in steps, shown under HR > "Can be added". Only shown; AgentTower never installs or signs in for the user (each page checked 2026-12-25)
import fs from 'node:fs';
import path from 'node:path';
import { ask } from './local.mjs';
import { t as T } from './public/lang.js';

const AGENTS = [
  { id: 'opencode', label: 'OpenCode', cmd: 'opencode', args: ['acp'], open: true, url: 'https://opencode.ai/docs/', login: 'opencode', then: '/connect' },
  { id: 'goose', label: 'Goose', cmd: 'goose', args: ['acp'], open: true, url: 'https://goose-docs.ai/docs/getting-started/installation/', login: 'goose configure' },
  { id: 'qwen-code', label: 'Qwen Code', cmd: 'qwen', args: ['--acp'], open: true, url: 'https://github.com/QwenLM/qwen-code', login: 'qwen', then: '/auth' },
  { id: 'kimi-cli', label: 'Kimi Code', cmd: 'kimi', args: ['acp'], open: true, url: 'https://github.com/MoonshotAI/kimi-code', login: 'kimi', then: '/login' },
  { id: 'cline', label: 'Cline', cmd: 'cline', args: ['--acp'], open: true, url: 'https://docs.cline.bot/getting-started/installing-cline', login: 'cline auth' },
  { id: 'kilo', label: 'Kilo Code', cmd: 'kilo', args: ['acp'], open: true, url: 'https://kilo.ai/docs/code-with-ai/platforms/cli', login: 'kilo', then: '/connect' },
  { id: 'mistral-vibe', label: 'Mistral Vibe', cmd: 'vibe-acp', args: [], open: true, url: 'https://github.com/mistralai/mistral-vibe', login: 'vibe' },
  { id: 'gemini-cli', label: 'Gemini CLI', cmd: 'gemini', args: ['--acp'], open: true, url: 'https://github.com/google-gemini/gemini-cli', login: 'gemini' },
  { id: 'antigravity', label: 'Antigravity', cmd: 'agy', args: ['acp'], url: 'https://antigravity.google/docs/getting-started/?tab=cli', login: 'agy login' },
  { id: 'cursor-cli', label: 'Cursor', cmd: 'cursor-agent', args: ['acp'], old: true, url: 'https://cursor.com/cli', login: 'cursor-agent login' },
  { id: 'grok-cli', label: 'Grok CLI', cmd: 'grok', args: ['agent', 'stdio'], url: 'https://docs.grok.com/build/overview', login: 'grok login' },
  { id: 'copilot-cli', label: 'GitHub Copilot', cmd: 'copilot', args: ['--acp'], url: 'https://github.com/github/copilot-cli', login: 'copilot', then: '/login' }
];
const SERVERS = [
  { id: 'ollama', server: 'Ollama', base: 'http://127.0.0.1:11434/v1', url: 'https://ollama.com/download' }, { id: 'lmstudio', server: 'LM Studio', base: 'http://127.0.0.1:1234/v1', url: 'https://lmstudio.ai/download' },
  { id: 'jan', server: 'Jan', base: 'http://127.0.0.1:1337/v1', url: 'https://www.jan.ai/' }, { id: 'p8080', server: 'Local model server 8080', base: 'http://127.0.0.1:8080/v1', maxTokens: 8192 }, { id: 'p8000', server: 'Local model server 8000', base: 'http://127.0.0.1:8000/v1' }
];
const servers = () => (process.env.OFFICE_MODEL_URL ? [{ id: 'ollama', server: 'Ollama', base: process.env.OFFICE_MODEL_URL }] : SERVERS); // for tests
// the two in config.json, which need an API key
const KEYED = {
  codex: { url: 'https://github.com/openai/codex', login: 'printenv OPENAI_API_KEY | codex login --with-api-key', tip: 'Needs an API key sign-in. This also switches your everyday Codex to API key billing.' },
  claude: { url: 'https://code.claude.com/docs/en/setup', tip: 'Needs an API key: set ANTHROPIC_API_KEY in a terminal, then open the building from that same terminal.' }
};
// one model server counts as one entry, and is turned on or off as a whole
export const desk = (id, a) => (a?.kind === 'model' ? 'model:' + a.server : id);
export const guide = (id) => { const a = AGENTS.find((x) => x.id === id) || (Object.hasOwn(KEYED, id) ? KEYED[id] : null); return a && { url: a.url, login: a.login || '', then: a.then || '', tip: a.tip ? T(a.tip) : '' }; };
export const installed = (cmd) => !!process.env['OFFICE_CLI_' + cmd.toUpperCase().replace(/\W/g, '_')] || (process.env.PATH || '').split(path.delimiter).some((d) => { try { fs.accessSync(path.join(d, cmd), fs.constants.X_OK); return fs.statSync(path.join(d, cmd)).isFile(); } catch { return false; } });
const soon = (p, ms = 2500) => { let q, timer; return Promise.race([p((x) => (q = x)), new Promise((ok) => { timer = setTimeout(() => { q?.destroy(); ok(null); }, ms); })]).catch(() => null).finally(() => clearTimeout(timer)); };

async function models(s) {
  const r = await soon((on) => ask(s.base + '/models', { on })), list = Array.isArray(r?.json?.data) ? r.json.data.map((m) => m?.id).filter((x) => typeof x === 'string' && x && x.length < 200 && !/embed/i.test(x)).slice(0, 30) : [];
  return Promise.all(list.map(async (model) => {
    const show = s.id === 'ollama' ? await soon((on) => ask(new URL('/api/show', s.base).href, { body: { model }, on })) : null, can = show?.json?.capabilities;
    return [`${s.id}/${model}`, { label: model, good: T`Open model, through ${T(s.server)}`, kind: 'model', via: 'direct', tool: 'local', server: s.server, base: s.base, model, ...(s.maxTokens && { maxTokens: s.maxTokens }), ...(Array.isArray(can) && !can.includes('tools') && { off: T`No tool support, so it cannot do work` }) }];
  }));
}
// Added by the user in my-ai.json. Only the file can add them, never the web page, so other programs cannot use the page to make AgentTower run commands
function mine(file) {
  let m; try { m = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') console.error(T`Could not read my-ai.json: ${e.message}`); return []; }
  const text = (x) => typeof x === 'string' && x.trim(), out = [];
  for (const a of m.agents || []) if (text(a.label) && text(a.cmd)) out.push(['my/' + a.label, { label: a.label, good: a.good || T`An agent you added`, kind: 'agent', via: 'direct', tool: 'acp', cmd: a.cmd, args: (a.args || []).map(String), ...(!installed(a.cmd) && !path.isAbsolute(a.cmd) && { off: T`Command ${a.cmd} not found` }) }]);
  for (const a of m.models || []) if (text(a.label) && text(a.model) && /^https?:\/\//.test(a.base)) out.push(['my/' + a.label, { label: a.label, good: T`${a.model}, through ${new URL(a.base).host}`, kind: 'model', via: 'direct', tool: 'local', server: a.server || a.label, base: a.base, model: a.model, ...(a.keyEnv && { keyEnv: a.keyEnv }), ...(a.ctx > 0 && { ctx: a.ctx }), ...(a.maxTokens > 0 && { maxTokens: a.maxTokens }), ...(a.keyEnv && !process.env[a.keyEnv] && { off: T`${a.keyEnv} is not set` }) }]);
  return out;
}
export async function scan(file) {
  const found = await Promise.all(servers().map(models));
  const have = new Set(found.flat().map(([, a]) => a.server));
  return {
    ai: Object.fromEntries([...AGENTS.filter((a) => installed(a.cmd)).map((a) => [a.id, { label: a.label, good: a.open ? T`Open-source agent` : T`Uses your own account`, kind: 'agent', via: 'direct', tool: 'acp', cmd: a.cmd, args: a.args }]), ...found.flat(), ...mine(file)]),
    missing: AGENTS.filter((a) => !a.old && !installed(a.cmd)).map((a) => a.label),
    more: [
      ...Object.keys(KEYED).filter((x) => !installed(x)).map((x) => ({ id: x, label: x === 'codex' ? 'Codex' : 'Claude', good: T`Uses your own API key`, ...guide(x) })),
      ...AGENTS.filter((a) => !a.old && !installed(a.cmd)).map((a) => ({ id: a.id, label: a.label, good: a.open ? T`Open-source agent` : T`Uses your own account`, ...guide(a.id) })),
      ...servers().filter((s) => s.url && !have.has(s.server)).map((s) => ({ id: 'model:' + s.server, label: s.server, good: T`Runs open models on your own computer`, url: s.url, login: '', then: '', tip: T`After installing, load a model that supports tools, then start its local server.` }))
    ]
  };
}
