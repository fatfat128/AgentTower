// How minutes look on the page: one line in the list, or one opened. Shared by the building and the departments
import { t as T, tn, list, locale } from './lang.js';
const STATE = { open: [T`In progress`, '#52409A'], agreed: [T`You agreed, handed out`, '#1B6A45'], closed: [T`Ended, nothing handed out`, '#4A5560'], done: [T`Finished`, '#1B6A45'] };
const FOLLOW = { sent: [T`Just handed out`, '#4A5560'], doing: [T`Working`, '#22558C'], done: [T`Done`, '#1B6A45'], said: [T`Answered, no jobs needed`, '#4A5560'], stuck: [T`Stuck`, '#B52C18'], fail: [T`Could not reply`, '#B52C18'], gone: [T`Department closed`, '#4A5560'] };
const WORK = { done: T`Done`, stuck: T`Stuck`, check: T`Reviewing`, work: T`Working`, todo: T`Queued` };
export const day = (x) => new Date(x).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
// do not write the date twice when it is the same day
const span = (a, b) => { const from = day(a); if (!b || day(b) === from) return from; const same = new Date(a).toDateString() === new Date(b).toDateString(); return from + ' – ' + (same ? new Date(b).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', hour12: false }) : day(b)); };
const state = (r) => (r.state === 'open' && r.sum ? [T`Summed up, waiting for your OK`, '#8A5A00'] : STATE[r.state] || ['', '#4A5560']);
export const followOf = (items) => items.map((f) => {
  const [word, ink] = FOLLOW[f.st] || FOLLOW.sent;
  return { name: tn(f.name), id: f.id, word, ink, text: f.text, said: f.tasks.length ? '' : f.said, tasks: f.tasks.map((x) => ({ id: x.id, t: x.t, by: tn(x.by), word: WORK[x.s] || '', ink: x.s === 'done' ? '#1B6A45' : x.s === 'stuck' ? '#B52C18' : '#22558C' })) };
});
export const rowOf = (r, place) => {
  const [word, ink] = state(r), left = r.follow.filter((f) => !['done', 'said', 'gone'].includes(f.st)).length;
  return { id: r.id, title: tn(r.title), word, ink, sub: [place, day(r.at), list(r.who.map(tn))].filter(Boolean).join(' · '), left: left ? T`${left} follow-ups open` : '' };
};
export function pageOf(r, place, face, href) {
  const [word, ink] = state(r), rounds = [];
  for (const x of r.log) {
    if (x.by === 'note') rounds.push({ title: x.text, items: [] });
    else { if (!rounds.length) rounds.push({ title: T`What was said`, items: [] }); rounds.at(-1).items.push({ ...face(x.by), name: x.by === 'me' ? T`You` : tn(x.name), text: x.text }); }
  }
  return { id: r.id, title: tn(r.title), word, ink, when: span(r.at, r.end), place, who: list(r.who.map((x) => tn(x.name))), sum: r.sum, noSum: !r.sum && !!r.end, follow: followOf(r.follow || []), hasFollow: !!r.follow?.length, rounds, href };
}
