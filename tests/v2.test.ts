import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach } from 'vitest';
import Dexie from 'dexie';
import { PacerDB } from '../src/db/db';
import * as A from '../src/db/actions';
import { credit, dayStats, summarize, fmtMinutes } from '../src/lib/stats';
import { exportBackup, importBackup, validateBackup } from '../src/db/backup';

let n = 0;
const fresh = async () => { const d = new PacerDB('v2-' + n++); await d.open(); return d; };
afterEach(() => vi.useRealTimers());

describe('upgrade from v1', () => {
  it('keeps existing goals and history when the app updates to v2', async () => {
    const name = 'upgrade-' + n++;
    const old = new Dexie(name);
    old.version(1).stores({
      categories: 'id, order', goals: 'id, kind, date, categoryId, archived, updatedAt',
      occurrences: 'id, goalId, date, scheduledDate, status, [goalId+scheduledDate], [date+status]',
      reflections: 'id, type, date, categoryId, goalId, bookmarked, *tags, createdAt', settings: 'key',
    });
    await old.open();
    await old.table('goals').add({ id: 'g1', kind: 'one-time', title: 'Old goal', priority: 'none', date: '2026-12-01', createdAt: '', updatedAt: '' });
    await old.table('occurrences').add({ id: 'o1', goalId: 'g1', scheduledDate: '2026-12-01', date: '2026-12-01', status: 'done', title: 'Old goal', priority: 'none', recurring: false, createdAt: '', updatedAt: '' });
    old.close();
    const d = new PacerDB(name);
    await d.open();
    expect(d.verno).toBe(2);
    expect((await d.goals.get('g1'))?.title).toBe('Old goal');
    expect((await d.occurrences.get('o1'))?.status).toBe('done');
    expect(await d.sessions.count()).toBe(0);
  });
});

describe('durations and partial progress', () => {
  it('partial credit follows time share, else half', () => {
    const base = { id: 'x', goalId: 'g', scheduledDate: '2026-12-14', date: '2026-12-14', title: 't', priority: 'none', recurring: false, createdAt: '', updatedAt: '' } as const;
    expect(credit({ ...base, status: 'partial', plannedMinutes: 60, minutesSpent: 30 })).toBe(0.5);
    expect(credit({ ...base, status: 'partial', plannedMinutes: 50, minutesSpent: 40 })).toBe(0.8);
    expect(credit({ ...base, status: 'partial' })).toBe(0.5);
    expect(credit({ ...base, status: 'partial', plannedMinutes: 30, minutesSpent: 90 })).toBe(1);
    const days = dayStats('2026-12-14', '2026-12-14', [
      { ...base, id: 'a', status: 'done', minutesSpent: 50, plannedMinutes: 50 },
      { ...base, id: 'b', status: 'partial', plannedMinutes: 60, minutesSpent: 30 },
      { ...base, id: 'c', status: 'planned', plannedMinutes: 90 },
    ], '2026-12-14');
    const s = summarize(days);
    expect(s.score).toBe(1.5);
    expect(s.rate).toBe(50);
    expect(s.minutes).toBe(80);
    expect(s.plannedMinutes).toBe(200);
    expect(fmtMinutes(90)).toBe('1h 30m');
    expect(fmtMinutes(50)).toBe('50m');
  });

  it('planned time snapshots onto days and edits do not touch the past', async () => {
    const d = await fresh();
    const g = await A.createGoal({ kind: 'recurring', title: 'Study', plannedMinutes: 90, recurrence: { kind: 'daily', startDate: '2026-12-10' } }, d);
    await A.reconcileGoal(g.id, '2026-12-14', d);
    await A.updateGoal(g.id, { plannedMinutes: 50 }, d, '2026-12-14');
    const occ = await d.occurrences.where('goalId').equals(g.id).toArray();
    expect(occ.find((o) => o.date === '2026-12-12')?.plannedMinutes).toBe(90);
    expect(occ.find((o) => o.date === '2026-12-14')?.plannedMinutes).toBe(50);
    await A.updateGoal(g.id, { plannedMinutes: null }, d, '2026-12-14');
    expect((await d.goals.get(g.id))?.plannedMinutes).toBeUndefined();
  });

  it('logOccurrence records partial with minutes', async () => {
    const d = await fresh();
    const g = await A.createGoal({ kind: 'one-time', title: 'Read', date: '2026-12-14', plannedMinutes: 60 }, d);
    const o = (await d.occurrences.where('goalId').equals(g.id).first())!;
    await A.logOccurrence(o.id, 'partial', 25, d);
    const after = await d.occurrences.get(o.id);
    expect(after?.status).toBe('partial');
    expect(after?.minutesSpent).toBe(25);
  });
});

describe('focus timer', () => {
  it('counts only running time, survives as timestamps, logs on end', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T10:00:00Z'));
    const d = await fresh();
    const g = await A.createGoal({ kind: 'one-time', title: 'Deep work', date: '2026-12-14', plannedMinutes: 50 }, d);
    const o = (await d.occurrences.where('goalId').equals(g.id).first())!;
    await A.startTimer(o.id, d);
    vi.setSystemTime(new Date('2026-12-14T10:20:00Z'));
    await A.pauseTimer(d);
    vi.setSystemTime(new Date('2026-12-14T10:35:00Z')); // paused 15 min: not counted
    expect(A.timerElapsedMs((await A.getTimer(d))!)).toBe(20 * 60000);
    await A.resumeTimer(d);
    vi.setSystemTime(new Date('2026-12-14T10:45:00Z'));
    const r = await A.endTimer(d);
    expect(r?.addedMinutes).toBe(30);
    expect((await d.occurrences.get(o.id))?.minutesSpent).toBe(30);
    expect(await d.sessions.count()).toBe(1);
    expect(await A.getTimer(d)).toBeNull();
    // a second session adds to the total
    await A.startTimer(o.id, d);
    vi.setSystemTime(new Date('2026-12-14T11:00:00Z'));
    await A.endTimer(d);
    expect((await d.occurrences.get(o.id))?.minutesSpent).toBe(45);
  });

  it('starting a new goal ends the running one and logs its time', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T09:00:00Z'));
    const d = await fresh();
    const a = await A.createGoal({ kind: 'one-time', title: 'A', date: '2026-12-14' }, d);
    const b = await A.createGoal({ kind: 'one-time', title: 'B', date: '2026-12-14' }, d);
    const oa = (await d.occurrences.where('goalId').equals(a.id).first())!;
    const ob = (await d.occurrences.where('goalId').equals(b.id).first())!;
    await A.startTimer(oa.id, d);
    vi.setSystemTime(new Date('2026-12-14T09:10:00Z'));
    await A.startTimer(ob.id, d);
    expect((await d.occurrences.get(oa.id))?.minutesSpent).toBe(10);
    expect((await A.getTimer(d))?.occurrenceId).toBe(ob.id);
  });

  it('sessions round-trip through backup', async () => {
    const d = await fresh();
    const g = await A.createGoal({ kind: 'one-time', title: 'X', date: '2026-12-14' }, d);
    const o = (await d.occurrences.where('goalId').equals(g.id).first())!;
    await d.sessions.add({ id: 's1', occurrenceId: o.id, goalId: g.id, date: o.date, title: 'X', startedAt: '', endedAt: '', seconds: 600 });
    const b = JSON.parse(JSON.stringify(await exportBackup(d)));
    expect(b.schemaVersion).toBe(2);
    const v = validateBackup(b);
    expect(v.ok).toBe(true);
    const d2 = await fresh();
    await importBackup(v.backup!, 'replace', d2);
    expect(await d2.sessions.count()).toBe(1);
    // a v1 backup (no sessions) still imports
    const v1 = validateBackup({ ...b, schemaVersion: 1, data: { ...b.data, sessions: undefined } });
    expect(v1.ok).toBe(true);
  });
});
