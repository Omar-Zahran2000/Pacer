// Pure, local, rule-based statistics. No AI, no network.
import type { DateKey, Occurrence, Reflection } from '../db/types';
import { addDays, diffDays, rangeKeys } from './dates';

export interface DayStat {
  date: DateKey;
  planned: number;   // counted toward the rate (done + partial + pending/missed); skipped excluded
  done: number;      // fully finished
  partial: number;   // partially done
  score: number;     // done + partial credit (see credit())
  skipped: number;
  missed: number;    // planned and the day has passed
  minutes: number;   // time logged
  plannedMinutes: number;
  rate: number | null; // score / planned, 0..100, null when nothing was planned
}

/**
 * How much a goal counts toward the rate.
 *   Finished = 1. Not done = 0.
 *   Partially done = minutes spent / minutes planned (capped at 1) when both are known,
 *   otherwise 0.5.
 */
export function credit(o: Occurrence): number {
  if (o.status === 'done') return 1;
  if (o.status !== 'partial') return 0;
  if (o.plannedMinutes && o.minutesSpent) return Math.min(1, o.minutesSpent / o.plannedMinutes);
  return 0.5;
}

export const PARTIAL_RULE = 'A partially done goal counts as the share of its planned time you spent (or half, when no time is planned).';

const round1 = (n: number) => Math.round(n * 10) / 10;

export function groupByDate(occ: Occurrence[]) {
  const m = new Map<DateKey, Occurrence[]>();
  for (const o of occ) {
    const a = m.get(o.date);
    if (a) a.push(o); else m.set(o.date, [o]);
  }
  return m;
}

export function dayStat(date: DateKey, occ: Occurrence[], today: DateKey): DayStat {
  let done = 0, partial = 0, skipped = 0, open = 0, score = 0, minutes = 0, plannedMinutes = 0;
  for (const o of occ) {
    minutes += o.minutesSpent ?? 0;
    if (o.status === 'skipped') { skipped++; continue; }
    plannedMinutes += o.plannedMinutes ?? 0;
    if (o.status === 'done') done++;
    else if (o.status === 'partial') partial++;
    else open++;
    score += credit(o);
  }
  const planned = done + partial + open;
  return {
    date, planned, done, partial, skipped, minutes, plannedMinutes,
    score: round1(score),
    missed: date < today ? open : 0,
    rate: planned ? Math.round((score / planned) * 100) : null,
  };
}

export function dayStats(start: DateKey, end: DateKey, occ: Occurrence[], today: DateKey): DayStat[] {
  const g = groupByDate(occ);
  return rangeKeys(start, end).map((k) => dayStat(k, g.get(k) ?? [], today));
}

export interface Summary {
  planned: number; done: number; partial: number; score: number; skipped: number; missed: number;
  minutes: number; plannedMinutes: number; rate: number | null; activeDays: number;
}

export function summarize(days: DayStat[]): Summary {
  const s = days.reduce(
    (a, d) => ({
      planned: a.planned + d.planned, done: a.done + d.done, partial: a.partial + d.partial, score: a.score + d.score,
      skipped: a.skipped + d.skipped, missed: a.missed + d.missed, minutes: a.minutes + d.minutes,
      plannedMinutes: a.plannedMinutes + d.plannedMinutes, activeDays: a.activeDays + (d.planned ? 1 : 0),
    }),
    { planned: 0, done: 0, partial: 0, score: 0, skipped: 0, missed: 0, minutes: 0, plannedMinutes: 0, activeDays: 0 },
  );
  return { ...s, score: round1(s.score), rate: s.planned ? Math.round((s.score / s.planned) * 100) : null };
}

/** "1h 30m", "50m", "2h" */
export function fmtMinutes(m?: number) {
  if (!m || m <= 0) return '0m';
  const h = Math.floor(m / 60), r = Math.round(m % 60);
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}

// ---------- pace ----------
export type PaceStatus = 'ahead' | 'on' | 'slightly' | 'behind' | 'none' | 'complete';

export const PACE_LABEL: Record<PaceStatus, string> = {
  ahead: 'Ahead of Pace',
  on: 'On Pace',
  slightly: 'Slightly Behind',
  behind: 'Behind Pace',
  none: 'Open Day',
  complete: 'Day Complete',
};

/**
 * Period pace: compare the completion rate with your personal target.
 *   Ahead   rate ≥ target + 10
 *   On      rate ≥ target − 5
 *   Slight  rate ≥ target − 20
 *   Behind  otherwise
 */
export function periodPace(rate: number | null, target: number): PaceStatus {
  if (rate === null) return 'none';
  if (rate >= Math.min(100, target + 10)) return 'ahead';
  if (rate >= target - 5) return 'on';
  if (rate >= target - 20) return 'slightly';
  return 'behind';
}

export const PERIOD_PACE_RULE = (t: number) =>
  `Ahead at ${Math.min(100, t + 10)}%+, on pace at ${t - 5}%+, slightly behind at ${t - 20}%+ of planned goals completed. Skipped goals are not counted against you. ${PARTIAL_RULE}`;

/**
 * Today's pace: compare the share of goals done with the share of your day that has passed
 * (between your day start and day end hours).
 */
export function intradayPace(done: number, planned: number, now: Date, startHour: number, endHour: number): { status: PaceStatus; expected: number } {
  if (!planned) return { status: 'none', expected: 0 };
  if (done >= planned - 0.001) return { status: 'complete', expected: planned };
  const h = now.getHours() + now.getMinutes() / 60;
  const f = Math.min(1, Math.max(0, (h - startHour) / Math.max(1, endHour - startHour)));
  const gap = done / planned - f;
  const status: PaceStatus = gap >= 0.15 ? 'ahead' : gap >= -0.1 ? 'on' : gap >= -0.3 ? 'slightly' : 'behind';
  return { status, expected: Math.round(f * planned * 10) / 10 };
}

export function paceExplain(status: PaceStatus, done: number, expected: number) {
  if (status === 'complete') return 'Everything planned is done';
  if (status === 'none') return 'Nothing planned yet';
  const e = Math.max(0, Math.round(expected * 10) / 10);
  return `${Math.round(done * 10) / 10} done · about ${e} expected by now`;
}

// ---------- streaks ----------
/** A "paced day" is a day with goals where completion met the target. Days with no goals are neutral. */
export function streaks(days: DayStat[], target: number, today: DateKey) {
  let longest = 0, run = 0;
  for (const d of days) {
    if (d.rate === null) continue;
    if (d.date === today && d.rate < target) continue; // today still in progress
    if (d.rate >= target) { run++; longest = Math.max(longest, run); } else run = 0;
  }
  return { current: run, longest };
}

// ---------- per goal ----------
export interface GoalConsistency { goalId: string; title: string; categoryId?: string; planned: number; done: number; rate: number; recurring: boolean }

export function goalConsistency(occ: Occurrence[], today: DateKey): GoalConsistency[] {
  const m = new Map<string, GoalConsistency>();
  for (const o of occ) {
    if (o.status === 'skipped') continue;
    if (o.date > today) continue;
    const cur = m.get(o.goalId) ?? { goalId: o.goalId, title: o.title, categoryId: o.categoryId, planned: 0, done: 0, rate: 0, recurring: o.recurring };
    cur.planned++;
    cur.done += credit(o);
    cur.title = o.title; // latest snapshot in range
    m.set(o.goalId, cur);
  }
  return [...m.values()].map((g) => ({ ...g, done: round1(g.done), rate: Math.round((g.done / g.planned) * 100) }));
}

export interface CategoryStat { categoryId: string; planned: number; done: number; rate: number }
export function byCategory(occ: Occurrence[], today: DateKey): CategoryStat[] {
  const m = new Map<string, CategoryStat>();
  for (const o of occ) {
    if (o.status === 'skipped' || o.date > today) continue;
    const id = o.categoryId ?? 'none';
    const cur = m.get(id) ?? { categoryId: id, planned: 0, done: 0, rate: 0 };
    cur.planned++;
    cur.done += credit(o);
    m.set(id, cur);
  }
  return [...m.values()].map((c) => ({ ...c, done: round1(c.done), rate: Math.round((c.done / c.planned) * 100) })).sort((a, b) => b.planned - a.planned);
}

/** Bucket day stats into weekly or monthly points for trend charts. */
export function trend(days: DayStat[], bucket: 'day' | 'week' | 'month') {
  if (bucket === 'day') return days.map((d) => ({ key: d.date, label: d.date.slice(5), planned: d.planned, done: d.score, rate: d.rate, minutes: d.minutes }));
  const m = new Map<string, { key: string; planned: number; done: number; minutes: number }>();
  const start = days[0]?.date;
  for (const d of days) {
    const key = bucket === 'month' ? d.date.slice(0, 7) : addDays(start, Math.floor(diffDays(start, d.date) / 7) * 7);
    const cur = m.get(key) ?? { key, planned: 0, done: 0, minutes: 0 };
    cur.planned += d.planned; cur.done = round1(cur.done + d.score); cur.minutes += d.minutes;
    m.set(key, cur);
  }
  return [...m.values()].map((b) => ({ ...b, label: bucket === 'month' ? b.key.slice(2) : b.key.slice(5), rate: b.planned ? Math.round((b.done / b.planned) * 100) : null }));
}

// ---------- reflections ----------
const STOP = new Set(('a about above after again against all am an and any are as at be because been before being below between both but by ' +
  'can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its ' +
  'itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their ' +
  'theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would ' +
  'you your yours yourself yourselves also get got really still need want today went go going thing things one like much make made way think well even back ' +
  'lot new day did done next learn learned dont im ive its thats')
  .split(' '));

/** Simple word frequency. Presented as "frequent words", never as AI understanding. */
export function keywords(reflections: Reflection[], limit = 12) {
  const m = new Map<string, number>();
  for (const r of reflections) {
    const text = [r.title, r.body, ...Object.values(r.answers ?? {})].join(' ').toLowerCase();
    const seen = new Set<string>();
    for (const w of text.replace(/[^a-z0-9\s'-]/g, ' ').split(/\s+/)) {
      const word = w.replace(/^['-]+|['-]+$/g, '').replace(/'/g, '');
      if (word.length < 4 || STOP.has(word) || /^\d+$/.test(word) || seen.has(word)) continue;
      seen.add(word);
      m.set(word, (m.get(word) ?? 0) + 1);
    }
  }
  return [...m.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, limit);
}

export function tagCounts(reflections: Reflection[]) {
  const m = new Map<string, number>();
  for (const r of reflections) for (const t of r.tags ?? []) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
