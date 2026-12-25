// Model and effort. Each agent reports what it offers; this only decides which level to use this time.
// Auto: the manager marks a job 1 light, 2 normal or 3 hard, giving low, medium or high. Each return adds one level, up to the limit the user set.
export const RANK = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'], TOP = 'xhigh';
const at = (e) => RANK.indexOf(e), START = { 1: 'low', 2: 'medium', 3: 'high' };
const near = (list, n) => list.reduce((a, e) => (Math.abs(at(e) - n) < Math.abs(at(a) - n) ? e : a)); // if two are equally near, take the lower one to save quota
export function pickEffort(efforts, want, own = '') {
  const known = efforts.filter((e) => at(e) >= 0).sort((a, b) => at(a) - at(b));
  if (!want.lv) return !want.effort ? (efforts.includes(own) ? own : '') : efforts.includes(want.effort) ? want.effort : known.length && at(want.effort) >= 0 ? near(known, at(want.effort)) : '';
  if (!known.length) return '';
  const under = known.filter((e) => at(e) <= at(want.cap || TOP)), use = under.length ? under : known.slice(0, 1);
  return use[Math.min(use.indexOf(near(use, at(START[want.lv]))) + (want.up || 0), use.length - 1)];
}
// The difficulty the manager wrote. It is asked for in English, but a Chinese answer is understood too (the word for "difficulty" is dropped first, as it contains "hard")
export const levelOf = (s = '') => { s = s.replace(/[\u96e3\u96be]\u5ea6/g, ''); return /hard|[\u96e3\u96be]/i.test(s) ? 3 : /light|easy|[\u8f15\u8f7b\u6613]/i.test(s) ? 1 : /normal|\u666e\u901a/i.test(s) ? 2 : 0; };
