import type { DateKey, Recurrence } from '../db/types';
import { daysInMonth, diffDays, fromKey, rangeKeys, weekday } from './dates';

/** Does the recurrence rule produce an occurrence on this date? Pure and deterministic. */
export function occursOn(r: Recurrence, k: DateKey): boolean {
  if (k < r.startDate) return false;
  if (r.endDate && k > r.endDate) return false;
  switch (r.kind) {
    case 'daily':
      return true;
    case 'weekdays':
    case 'weekly': {
      const days = r.weekdays && r.weekdays.length ? r.weekdays : [weekday(r.startDate)];
      return days.includes(weekday(k));
    }
    case 'monthly': {
      const d = fromKey(k);
      const target = r.dayOfMonth ?? fromKey(r.startDate).getDate();
      const last = daysInMonth(d.getFullYear(), d.getMonth());
      return d.getDate() === Math.min(target, last);
    }
    case 'interval': {
      const n = Math.max(1, r.interval ?? 1);
      return diffDays(r.startDate, k) % n === 0;
    }
  }
}

export function datesInRange(r: Recurrence, start: DateKey, end: DateKey): DateKey[] {
  return rangeKeys(start, end).filter((k) => occursOn(r, k));
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function describeRecurrence(r: Recurrence): string {
  switch (r.kind) {
    case 'daily': return 'Every day';
    case 'weekdays': {
      const d = [...(r.weekdays ?? [])].sort();
      if (d.join() === '1,2,3,4,5') return 'Weekdays';
      if (d.join() === '0,6') return 'Weekends';
      return d.map((x) => WD[x]).join(' · ') || 'Selected days';
    }
    case 'weekly': {
      const d = r.weekdays?.[0] ?? weekday(r.startDate);
      return `Weekly on ${WD[d]}`;
    }
    case 'monthly': {
      const n = r.dayOfMonth ?? fromKey(r.startDate).getDate();
      return `Monthly on the ${ordinal(n)}`;
    }
    case 'interval': {
      const n = r.interval ?? 1;
      return n === 1 ? 'Every day' : `Every ${n} days`;
    }
  }
}

export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
