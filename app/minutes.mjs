// Minutes: one file per meeting, saved as it goes. What was said is written by the program, not by an AI, so nothing is lost or reworded.
import fs from 'node:fs';
import path from 'node:path';
import { t, tn, inLang } from './public/lang.js';

const OK = /^M-\d{2,6}$/;
export const readOne = (dir, id) => { try { const r = OK.test(id) && JSON.parse(fs.readFileSync(path.join(dir, id + '.json'), 'utf8')); return r && r.id === id ? r : null; } catch { return null; } };
export function book(dir) {
  const at = (id) => path.join(dir, id + '.json'), read = (id) => readOne(dir, id);
  const brief = ({ id, title, at, end, state, sum, by, who, follow }) => ({ id, title, at, end, state, sum: !!sum, by, who: who.map((x) => x.name), follow: (follow || []).map(({ name, st, tasks }) => ({ name, st, done: tasks.filter((x) => x.s === 'done').length, all: tasks.length })) });
  const all = new Map();
  try { for (const f of fs.readdirSync(dir)) { const id = f.replace(/\.json$/, ''), r = f.endsWith('.json') && OK.test(id) && read(id); if (r) all.set(id, brief(r)); } } catch {}
  const no = (id) => Number(id.slice(2));
  return {
    next: () => 'M-' + String(Math.max(0, ...[...all.keys()].map(no)) + 1).padStart(2, '0'),
    save(r) { fs.mkdirSync(dir, { recursive: true }); const f = at(r.id); fs.writeFileSync(f + '.tmp', JSON.stringify(r, null, 1)); fs.renameSync(f + '.tmp', f); all.set(r.id, brief(r)); },
    get: read,
    list: () => [...all.values()].sort((a, b) => no(b.id) - no(a.id))
  };
}

// the plain text version for download
export function asText(r, place, lang) {
  return inLang(lang, () => {
    const day = (x) => new Date(x).toLocaleString(lang === 'en' ? 'en-GB' : lang === 'zh-Hans' ? 'zh-CN' : 'zh-TW', { dateStyle: 'medium', timeStyle: 'short', hour12: false });
    const out = [`# ${r.title}`, '', `- ${t`No.`}: ${r.id}`, `- ${t`Place`}: ${place}`, `- ${t`Time`}: ${day(r.at)}${r.end ? ' – ' + day(r.end) : ''}`, `- ${t`Attending`}: ${r.who.map((x) => tn(x.name)).join(', ')}`, `- ${t`Outcome`}: ${stateText(r)}`];
    if (r.sum) out.push('', `## ${t`Summary`}`, '', r.sum);
    if (r.follow?.length) { out.push('', `## ${t`Follow-ups`}`); for (const f of r.follow) { out.push('', `### ${f.name}`, '', f.text); for (const x of f.tasks) out.push(`- [${x.s === 'done' ? 'x' : ' '}] ${x.id} ${x.t} (${x.by})`); if (!f.tasks.length && f.said) out.push('', `> ${f.said.replace(/\n/g, '\n> ')}`); } }
    out.push('', `## ${t`What was said`}`);
    for (const x of r.log) out.push('', x.by === 'note' ? `*${tn(x.text)}*` : `**${x.by === 'me' ? t`Boss` : tn(x.name)}**\n\n${x.text}`);
    return out.join('\n') + '\n';
  });
}
export const stateText = ({ state, sum }) => ({ open: sum ? t`Summed up, waiting for your OK` : t`In progress`, agreed: t`Agreed and handed out`, closed: t`Ended, nothing handed out`, done: t`Finished` })[state] || '';
