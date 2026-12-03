import type { DateKey } from '../db/types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(d: Date): DateKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(k: DateKey): Date {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey(now = new Date()): DateKey {
  return toKey(now);
}

export function addDays(k: DateKey, n: number): DateKey {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function addMonths(k: DateKey, n: number): DateKey {
  const d = fromKey(k);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, daysInMonth(d.getFullYear(), d.getMonth())));
  return toKey(d);
}

export function daysInMonth(y: number, m: number) {
  return new Date(y, m + 1, 0).getDate();
}

export function diffDays(a: DateKey, b: DateKey): number {
  // b - a in whole days (DST-safe via UTC)
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

export function rangeKeys(start: DateKey, end: DateKey): DateKey[] {
  const out: DateKey[] = [];
  let k = start;
  while (k <= end) { out.push(k); k = addDays(k, 1); }
  return out;
}

export function weekday(k: DateKey) { return fromKey(k).getDay(); }

export function startOfWeek(k: DateKey, weekStart: 0 | 1): DateKey {
  const wd = weekday(k);
  const back = (wd - weekStart + 7) % 7;
  return addDays(k, -back);
}

export function startOfMonth(k: DateKey): DateKey { return k.slice(0, 8) + '01'; }
export function endOfMonth(k: DateKey): DateKey {
  const d = fromKey(k);
  return toKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}
export function startOfQuarter(k: DateKey): DateKey {
  const d = fromKey(k);
  return toKey(new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1));
}
export function startOfYear(k: DateKey): DateKey { return k.slice(0, 4) + '-01-01'; }

export type PeriodKind = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom';

export function periodRange(kind: PeriodKind, anchor: DateKey, weekStart: 0 | 1): [DateKey, DateKey] {
  switch (kind) {
    case 'day': return [anchor, anchor];
    case 'week': { const s = startOfWeek(anchor, weekStart); return [s, addDays(s, 6)]; }
    case 'month': return [startOfMonth(anchor), endOfMonth(anchor)];
    case 'quarter': { const s = startOfQuarter(anchor); return [s, addDays(addMonths(s, 3), -1)]; }
    case 'year': return [startOfYear(anchor), anchor.slice(0, 4) + '-12-31'];
    default: return [anchor, anchor];
  }
}

/** The same-length range immediately before [start, end]. */
export function previousRange(start: DateKey, end: DateKey): [DateKey, DateKey] {
  const len = diffDays(start, end) + 1;
  return [addDays(start, -len), addDays(start, -1)];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const monthName = (m: number, short = false) => (short ? MONTHS[m].slice(0, 3) : MONTHS[m]);
export const dayName = (d: number, short = false) => (short ? DAYS[d].slice(0, 3) : DAYS[d]);

export function formatDate(k: DateKey, fmt: 'us' | 'eu' | 'iso' = 'us'): string {
  const [y, m, d] = k.split('-');
  if (fmt === 'iso') return k;
  if (fmt === 'eu') return `${d}/${m}/${y}`;
  return `${m}/${d}/${y}`;
}

/** "Thursday, December 3" */
export function longDate(k: DateKey): string {
  const d = fromKey(k);
  return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** "Dec 3" (+ year if different from current) */
export function shortDate(k: DateKey, now = todayKey()): string {
  const d = fromKey(k);
  const base = `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
  return k.slice(0, 4) === now.slice(0, 4) ? base : `${base}, ${d.getFullYear()}`;
}

export function relativeDay(k: DateKey, now = todayKey()): string {
  const diff = diffDays(now, k);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return shortDate(k, now);
}

export function formatTime(iso: string, fmt: '12' | '24' = '12'): string {
  const d = new Date(iso);
  if (fmt === '24') return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const h = d.getHours() % 12 || 12;
  return `${h}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

export function periodLabel(kind: PeriodKind, start: DateKey, end: DateKey): string {
  const s = fromKey(start);
  switch (kind) {
    case 'day': return longDate(start);
    case 'week': return `${shortDate(start)} – ${shortDate(end)}`;
    case 'month': return `${MONTHS[s.getMonth()]} ${s.getFullYear()}`;
    case 'quarter': return `Q${Math.floor(s.getMonth() / 3) + 1} ${s.getFullYear()}`;
    case 'year': return String(s.getFullYear());
    default: return `${shortDate(start)} – ${shortDate(end)}`;
  }
}
