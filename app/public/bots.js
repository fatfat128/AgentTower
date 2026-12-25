// How the robots are drawn, and the word and colour for each status. Shared by the office and the building
import { t as T, locale } from './lang.js';
export const EFFORT = { none: T`No thinking`, minimal: T`Minimal`, low: T`Low`, medium: T`Medium`, high: T`High`, xhigh: T`Extra high`, max: T`Max`, ultra: 'Ultra' }, LEVELS = { 1: T`Light`, 2: T`Normal`, 3: T`Hard` };
export const COLORS = [
  { id: 'teal', label: T`Teal`, light: '#2FB3B8' }, { id: 'pink', label: T`Pink`, light: '#F08DB0' },
  { id: 'grey', label: T`Grey`, light: '#8A949E' }, { id: 'orange', label: T`Orange`, light: '#F0975A' },
  { id: 'lilac', label: T`Lilac`, light: '#B59BE8' }, { id: 'lime', label: T`Lime`, light: '#9CCB5A' },
  { id: 'gold', label: T`Gold`, light: '#F6C445' }
];
// the robot picture is an 8 x 6 sheet: bodies, three head shapes, eyes and neckwear, hats
const at = (r, c) => (c / 7) * 100 + '% ' + (r / 5) * 100 + '%', BLANK = at(5, 7);
export const PARTS = [
  { key: 'h', title: T`Head shape`, opts: [{ id: 'square', label: T`Square`, row: 1 }, { id: 'soft', label: T`Soft`, row: 2 }, { id: 'round', label: T`Round`, row: 3 }] },
  { key: 'top', title: T`On top`, opts: [{ id: 'none', label: T`None`, l4: BLANK }, { id: 'antenna', label: T`Antenna`, l4: at(5, 0) }, { id: 'cap', label: T`Cap`, l4: at(5, 1) }, { id: 'phones', label: T`Headset`, l4: at(5, 2) }, { id: 'bow', label: T`Bow`, l4: at(5, 3) }, { id: 'crown', label: T`Crown`, l4: at(5, 4) }] },
  { key: 'eye', title: T`Eyes`, opts: [{ id: 'dot', label: T`Dots`, l3: at(4, 0) }, { id: 'smile', label: T`Smile`, l3: at(4, 1) }, { id: 'big', label: T`Big`, l3: at(4, 2) }, { id: 'line', label: T`Narrow`, l3: at(4, 3) }, { id: 'wink', label: T`Wink`, l3: at(4, 4) }] },
  { key: 'tie', title: T`Neck`, opts: [{ id: 'none', label: T`None`, l1: BLANK }, { id: 'tie', label: T`Tie`, l1: at(4, 5) }, { id: 'bowtie', label: T`Bow tie`, l1: at(4, 6) }, { id: 'scarf', label: T`Scarf`, l1: at(4, 7) }] }
];
const LOOK_KEYS = ['c', 'h', 'top', 'eye', 'tie'];
export const lookOf = (p) => Object.fromEntries(LOOK_KEYS.map((k) => [k, p[k]]));
export const draw = (p, col) => {
  const c = col ?? COLORS.findIndex((x) => x.id === p.c), o = { l0: at(0, c) };
  for (const g of PARTS) { const { id, label, row, ...part } = g.opts.find((x) => x.id === p[g.key]); Object.assign(o, row ? { l2: at(row, c) } : part); }
  return o;
};
export const STATUS = {
  work: { text: T`Working`, ink: '#1B6A45', dot: '#2F9E6E' }, wait: { text: T`Needs you`, ink: '#B52C18', dot: '#C9341F' },
  check: { text: T`Reviewing`, ink: '#22558C', dot: '#3B7FC4' }, meet: { text: T`In a meeting`, ink: '#52409A', dot: '#7A66C7' },
  free: { text: T`Free`, ink: '#4A5560', dot: '#9AA3A7' }, board: { text: T`In boardroom`, ink: '#52409A', dot: '#7A66C7' }, talk: { text: T`Replying`, ink: '#1B6A45', dot: '#2F9E6E' }, stuck: { text: T`Stuck`, ink: '#B52C18', dot: '#C9341F' }, todo: { text: T`Queued`, ink: '#4A5560', dot: '#9AA3A7' }, done: { text: T`Done`, ink: '#1B6A45', dot: '#2F9E6E' }
};
export const since = (t) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? T`just started` : m < 60 ? T`started ${m} min ago` : T`started ${Math.floor(m / 60)} hours ago`; };
export const clock = (t) => new Date(t).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export const ago = (x, bare) => (x.s === 'todo' ? T`waiting to start` : x.s === 'work' ? since(x.since) : x.s === 'done' ? (bare ? clock(x.endAt || x.at) : T`done ${clock(x.endAt || x.at)}`) : x.s === 'check' ? T`delivered` : T`stopped`);
