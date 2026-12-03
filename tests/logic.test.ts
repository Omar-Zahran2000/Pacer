import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { PacerDB } from '../src/db/db';
import * as A from '../src/db/actions';
import { occursOn } from '../src/lib/recurrence';
import { exportBackup, validateBackup, importBackup } from '../src/db/backup';
import { dayStats, summarize, streaks, periodPace, intradayPace } from '../src/lib/stats';
import { addDays } from '../src/lib/dates';

let d: PacerDB; let n = 0;
beforeEach(async () => { d = new PacerDB('t' + n++); await d.open(); });

describe('recurrence rules', () => {
  it('weekdays', () => {
    const r = { kind: 'weekdays' as const, weekdays: [1, 3, 5], startDate: '2026-11-30' };
    expect(occursOn(r, '2026-11-30')).toBe(true);  // Mon
    expect(occursOn(r, '2026-12-01')).toBe(false); // Tue
    expect(occursOn(r, '2026-11-23')).toBe(false); // before start
  });
  it('monthly clamps to month end', () => {
    const r = { kind: 'monthly' as const, dayOfMonth: 31, startDate: '2026-01-31' };
    expect(occursOn(r, '2026-02-28')).toBe(true);
    expect(occursOn(r, '2026-04-30')).toBe(true);
  });
  it('interval', () => {
    const r = { kind: 'interval' as const, interval: 3, startDate: '2026-12-01' };
    expect(['2026-12-01','2026-12-02','2026-12-04'].map(k => occursOn(r, k))).toEqual([true, false, true]);
  });
});

describe('reconciliation and history', () => {
  it('backfills missed days once, no duplicates', async () => {
    const today = '2026-12-03';
    const g = await A.createGoal({ kind: 'recurring', title: 'Read', recurrence: { kind: 'daily', startDate: '2026-11-29' } }, d);
    await A.reconcileGoal(g.id, today, d);
    await A.reconcileGoal(g.id, today, d);
    await A.reconcileAll(today, d);
    const occ = await d.occurrences.where('goalId').equals(g.id).toArray();
    // createGoal reconciles to the real today, which may be > test today; count only through test today
    expect(occ.filter(o => o.date <= today).length).toBe(5);
    const keys = occ.map(o => o.scheduledDate);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('editing a recurring goal does not alter past records', async () => {
    const today = '2026-12-03';
    const g = await A.createGoal({ kind: 'recurring', title: 'Gym', recurrence: { kind: 'daily', startDate: '2026-11-28' } }, d);
    await A.reconcileGoal(g.id, today, d);
    const past = (await d.occurrences.where('goalId').equals(g.id).toArray()).find(o => o.date === '2026-11-30')!;
    await A.toggleOccurrence(past.id, d);
    await A.updateGoal(g.id, { title: 'Strength training', recurrence: { kind: 'weekdays', weekdays: [1,3,5], startDate: '2026-11-28' } }, d, today);
    const all = await d.occurrences.where('goalId').equals(g.id).toArray();
    const p = all.find(o => o.id === past.id)!;
    expect(p.title).toBe('Gym');
    expect(p.status).toBe('done');
    expect(all.filter(o => o.date < today).length).toBe(5); // 11-28..12-02 kept
    const t = all.find(o => o.date === today); // Thu: not in new rule
    expect(t).toBeUndefined();
  });

  it('deleting a recurring goal archives it and keeps history', async () => {
    const today = '2026-12-03';
    const g = await A.createGoal({ kind: 'recurring', title: 'Walk', recurrence: { kind: 'daily', startDate: '2026-12-01' } }, d);
    await A.reconcileGoal(g.id, today, d);
    await A.deleteGoal(g.id, d, today);
    const goal = await d.goals.get(g.id);
    expect(goal?.archived).toBe(true);
    const occ = await d.occurrences.where('goalId').equals(g.id).toArray();
    expect(occ.every(o => o.date < today)).toBe(true);
    expect(occ.length).toBe(2);
  });

  it('reschedule keeps reconcile from re-creating the original day', async () => {
    const today = '2026-12-03';
    const g = await A.createGoal({ kind: 'recurring', title: 'Study', recurrence: { kind: 'daily', startDate: today } }, d);
    await A.reconcileGoal(g.id, today, d);
    const o = (await d.occurrences.where('goalId').equals(g.id).toArray()).find(x => x.date === today)!;
    await A.rescheduleOccurrence(o.id, addDays(today, 1), d);
    await d.goals.update(g.id, { syncedThrough: undefined });
    await A.reconcileGoal(g.id, today, d);
    const onToday = (await d.occurrences.where('date').equals(today).toArray()).filter(x => x.goalId === g.id);
    expect(onToday.length).toBe(0);
  });

  it('backlog flows', async () => {
    const b = await A.createGoal({ kind: 'backlog', title: 'Research funds' }, d);
    await A.scheduleBacklog(b.id, '2026-12-05', d);
    const occ = await d.occurrences.where('goalId').equals(b.id).toArray();
    expect(occ.length).toBe(1);
    await A.occurrenceToBacklog(occ[0].id, d);
    expect((await d.goals.get(b.id))?.kind).toBe('backlog');
    expect(await d.occurrences.where('goalId').equals(b.id).count()).toBe(0);
  });
});

describe('stats', () => {
  it('rates exclude skipped, streaks are neutral on empty days', () => {
    const mk = (date: string, status: any) => ({ id: Math.random()+'', goalId: 'g', scheduledDate: date, date, status, title: 'x', priority: 'none', recurring: true, createdAt: '', updatedAt: '' }) as any;
    const occ = [mk('2026-12-01','done'), mk('2026-12-01','skipped'), mk('2026-12-02','planned'), mk('2026-12-03','done')];
    const days = dayStats('2026-11-30', '2026-12-03', occ, '2026-12-03');
    expect(days[1].rate).toBe(100);
    expect(days[2].missed).toBe(1);
    expect(summarize(days).rate).toBe(67);
    expect(streaks(days, 80, '2026-12-03')).toEqual({ current: 1, longest: 1 });
    expect(periodPace(67, 80)).toBe('slightly');
    expect(periodPace(92, 80)).toBe('ahead');
    const noon = new Date(2026, 11, 3, 14, 30); // 50% through 7-22
    expect(intradayPace(2, 4, noon, 7, 22).status).toBe('on');
    expect(intradayPace(0, 4, noon, 7, 22).status).toBe('behind');
  });
});

describe('backup', () => {
  it('round-trips and rejects bad files', async () => {
    await A.ensureSeeded(d);
    await A.createGoal({ kind: 'one-time', title: 'Proposal', date: '2026-12-03' }, d);
    await A.saveReflection({ type: 'learning', body: 'note', answers: { takeaways: 'x' } }, d);
    const b = JSON.parse(JSON.stringify(await exportBackup(d)));
    expect(validateBackup({ app: 'other' }).ok).toBe(false);
    expect(validateBackup({ ...b, schemaVersion: 99 }).ok).toBe(false);
    const v = validateBackup(b);
    expect(v.ok).toBe(true);
    const d2 = new PacerDB('restore' + n++);
    await importBackup(v.backup!, 'replace', d2);
    await importBackup(v.backup!, 'merge', d2); // no duplicates
    expect(await d2.goals.count()).toBe(1);
    expect(await d2.occurrences.count()).toBe(1);
    expect(await d2.categories.count()).toBe(8);
  });
});
