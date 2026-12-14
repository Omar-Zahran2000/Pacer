// All writes go through these functions so the rules (snapshots, reconciliation,
// history protection) live in one place.
import { db, nowIso, uid, type PacerDB } from './db';
import { DEFAULT_CATEGORIES } from './defaults';
import type { ActiveTimer, Category, DateKey, Goal, Occurrence, Priority, Recurrence, Reflection, Settings } from './types';
import { DEFAULT_SETTINGS } from './types';
import { addDays, diffDays, todayKey } from '../lib/dates';
import { occursOn } from '../lib/recurrence';

/** Max days back we will backfill when the app has not been opened for a long time. */
const MAX_BACKFILL_DAYS = 400;

// ---------- settings ----------
export async function getSettings(d: PacerDB = db): Promise<Settings> {
  const row = await d.settings.get('app');
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}
export async function updateSettings(patch: Partial<Settings>, d: PacerDB = db) {
  const cur = await getSettings(d);
  await d.settings.put({ key: 'app', value: { ...cur, ...patch } });
}

// ---------- first run ----------
export async function ensureSeeded(d: PacerDB = db) {
  // inside a rw transaction so concurrent calls can't both seed
  await d.transaction('rw', d.categories, async () => {
    if ((await d.categories.count()) > 0) return;
    const t = nowIso();
    await d.categories.bulkAdd(
      DEFAULT_CATEGORIES.map((c, i) => ({ ...c, id: uid(), order: i, createdAt: t, updatedAt: t })),
    );
  });
}

// ---------- categories ----------
export async function saveCategory(c: Partial<Category> & { name: string }, d: PacerDB = db) {
  const t = nowIso();
  if (c.id) {
    await d.categories.update(c.id, { ...c, updatedAt: t });
    return c.id;
  }
  const order = (await d.categories.count()) + 1;
  const id = uid();
  await d.categories.add({ color: '#7394AC', icon: 'circle', ...c, id, order, createdAt: t, updatedAt: t } as Category);
  return id;
}
/** Categories are archived, not removed, so historical records keep their colour and name. */
export async function archiveCategory(id: string, d: PacerDB = db) {
  await d.categories.update(id, { archived: true, updatedAt: nowIso() });
}

// ---------- goals ----------
export interface GoalInput {
  title: string;
  description?: string;
  categoryId?: string;
  priority?: Priority;
  kind: Goal['kind'];
  date?: DateKey;
  recurrence?: Recurrence;
  plannedMinutes?: number | null; // null clears it
}

function snapshot(g: Goal) {
  return { title: g.title, categoryId: g.categoryId, priority: g.priority, plannedMinutes: g.plannedMinutes };
}

function makeOccurrence(g: Goal, date: DateKey): Occurrence {
  const t = nowIso();
  return {
    id: uid(), goalId: g.id, scheduledDate: date, date, status: 'planned',
    ...snapshot(g), recurring: g.kind === 'recurring', createdAt: t, updatedAt: t,
  };
}

export async function createGoal(input: GoalInput, d: PacerDB = db): Promise<Goal> {
  const t = nowIso();
  const g: Goal = {
    id: uid(), kind: input.kind, title: input.title.trim(), description: input.description?.trim() || undefined,
    categoryId: input.categoryId, priority: input.priority ?? 'none',
    plannedMinutes: input.plannedMinutes || undefined,
    date: input.kind === 'one-time' ? input.date ?? todayKey() : undefined,
    recurrence: input.kind === 'recurring' ? input.recurrence : undefined,
    createdAt: t, updatedAt: t,
  };
  await d.transaction('rw', d.goals, d.occurrences, async () => {
    await d.goals.add(g);
    if (g.kind === 'one-time' && g.date) await d.occurrences.add(makeOccurrence(g, g.date));
  });
  if (g.kind === 'recurring') await reconcileGoal(g.id, todayKey(), d);
  return g;
}

/**
 * Edit a goal. History is protected: occurrences dated before today keep their
 * snapshot. Today's and future planned occurrences pick up the new details.
 */
export async function updateGoal(id: string, patch: Partial<GoalInput>, d: PacerDB = db, today = todayKey()) {
  const g = await d.goals.get(id);
  if (!g) return;
  const next: Goal = {
    ...g,
    title: patch.title?.trim() ?? g.title,
    description: patch.description !== undefined ? patch.description.trim() || undefined : g.description,
    categoryId: patch.categoryId !== undefined ? patch.categoryId || undefined : g.categoryId,
    priority: patch.priority ?? g.priority,
    plannedMinutes: patch.plannedMinutes === undefined ? g.plannedMinutes : patch.plannedMinutes || undefined,
    updatedAt: nowIso(),
  };
  const ruleChanged = g.kind === 'recurring' && patch.recurrence &&
    JSON.stringify(patch.recurrence) !== JSON.stringify(g.recurrence);
  if (ruleChanged) {
    next.recurrence = patch.recurrence;
    next.syncedThrough = addDays(today, -1);
  }
  await d.transaction('rw', d.goals, d.occurrences, async () => {
    await d.goals.put(next);
    const occs = await d.occurrences.where('goalId').equals(id).toArray();
    for (const o of occs) {
      if (o.date < today) continue; // history untouched
      if (ruleChanged && o.status === 'planned' && o.scheduledDate >= today && o.date === o.scheduledDate) {
        await d.occurrences.delete(o.id); // regenerated below under the new rule
        continue;
      }
      await d.occurrences.update(o.id, { ...snapshot(next), updatedAt: nowIso() });
    }
    if (g.kind === 'one-time' && patch.date && patch.date !== g.date) {
      next.date = patch.date;
      await d.goals.put(next);
      const live = occs.find((o) => o.status !== 'done');
      if (live) await d.occurrences.update(live.id, { date: patch.date, scheduledDate: patch.date, updatedAt: nowIso() });
    }
  });
  if (ruleChanged) await reconcileGoal(id, today, d);
}

/**
 * Delete a goal. Recurring goals are archived so past completion records remain.
 * Past occurrences keep their snapshot; today's and future planned ones are removed.
 */
export async function deleteGoal(id: string, d: PacerDB = db, today = todayKey()) {
  const g = await d.goals.get(id);
  if (!g) return;
  await d.transaction('rw', d.goals, d.occurrences, async () => {
    const occs = await d.occurrences.where('goalId').equals(id).toArray();
    const toDelete = occs.filter((o) => (o.status === 'planned' || o.status === 'skipped') && o.date >= today).map((o) => o.id);
    await d.occurrences.bulkDelete(toDelete);
    const hasHistory = occs.some((o) => !toDelete.includes(o.id));
    if (hasHistory) await d.goals.update(id, { archived: true, updatedAt: nowIso() });
    else await d.goals.delete(id);
  });
}

// ---------- recurrence reconciliation ----------
/** Generate any missing occurrences for one recurring goal, from where it left off through `through`. */
export async function reconcileGoal(id: string, through = todayKey(), d: PacerDB = db) {
  const g = await d.goals.get(id);
  if (!g || g.kind !== 'recurring' || !g.recurrence || g.archived) return 0;
  const r = g.recurrence;
  let from = g.syncedThrough ? addDays(g.syncedThrough, 1) : r.startDate;
  if (from < r.startDate) from = r.startDate;
  const floor = addDays(through, -MAX_BACKFILL_DAYS);
  if (from < floor) from = floor;
  if (from > through) return 0;
  let created = 0;
  await d.transaction('rw', d.goals, d.occurrences, async () => {
    for (let k = from; k <= through; k = addDays(k, 1)) {
      if (!occursOn(r, k)) continue;
      const exists = await d.occurrences.where('[goalId+scheduledDate]').equals([g.id, k]).count();
      if (exists) continue;
      await d.occurrences.add(makeOccurrence(g, k));
      created++;
    }
    await d.goals.update(g.id, { syncedThrough: through });
  });
  return created;
}

/** Called on app open, on focus and at midnight: bring every recurring goal up to date. */
export async function reconcileAll(through = todayKey(), d: PacerDB = db) {
  const goals = await d.goals.where('kind').equals('recurring').toArray();
  let n = 0;
  for (const g of goals) if (!g.archived) n += await reconcileGoal(g.id, through, d);
  return n;
}

// ---------- occurrence actions ----------
/**
 * Record how a goal went: finished, partially done, or back to not done, with the
 * total minutes spent that day. Used by the log sheet and after a focus session.
 */
export async function logOccurrence(id: string, status: 'done' | 'partial' | 'planned', minutesSpent?: number, d: PacerDB = db) {
  await d.occurrences.update(id, {
    status,
    completedAt: status === 'planned' ? undefined : nowIso(),
    minutesSpent: minutesSpent && minutesSpent > 0 ? Math.round(minutesSpent) : undefined,
    updatedAt: nowIso(),
  });
}

export async function toggleOccurrence(id: string, d: PacerDB = db) {
  const o = await d.occurrences.get(id);
  if (!o) return;
  const done = o.status !== 'done';
  await d.occurrences.update(id, {
    status: done ? 'done' : 'planned', // a partial goal tapped again becomes done
    completedAt: done ? nowIso() : undefined,
    updatedAt: nowIso(),
  });
}

export async function skipOccurrence(id: string, d: PacerDB = db) {
  await d.occurrences.update(id, { status: 'skipped', completedAt: undefined, updatedAt: nowIso() });
}
export async function unskipOccurrence(id: string, d: PacerDB = db) {
  await d.occurrences.update(id, { status: 'planned', updatedAt: nowIso() });
}

/** Move one occurrence to another day. For one-time goals the goal's date moves too. */
export async function rescheduleOccurrence(id: string, date: DateKey, d: PacerDB = db) {
  const o = await d.occurrences.get(id);
  if (!o) return;
  await d.transaction('rw', d.goals, d.occurrences, async () => {
    await d.occurrences.update(id, { date, status: 'planned', completedAt: undefined, updatedAt: nowIso() });
    if (!o.recurring) await d.goals.update(o.goalId, { date, updatedAt: nowIso() });
  });
}

/**
 * Send an occurrence back to the backlog. One-time goal: the goal itself becomes a
 * backlog item. Recurring: this instance is skipped and a backlog copy is created.
 */
export async function occurrenceToBacklog(id: string, d: PacerDB = db) {
  const o = await d.occurrences.get(id);
  if (!o) return;
  if (!o.recurring) {
    await d.transaction('rw', d.goals, d.occurrences, async () => {
      await d.occurrences.delete(id);
      await d.goals.update(o.goalId, { kind: 'backlog', date: undefined, updatedAt: nowIso() });
    });
  } else {
    const g = await d.goals.get(o.goalId);
    await skipOccurrence(id, d);
    await createGoal({ kind: 'backlog', title: o.title, categoryId: o.categoryId, priority: o.priority, description: g?.description, plannedMinutes: o.plannedMinutes }, d);
  }
}

/** Schedule a backlog item for a date (turns it into a one-time goal). */
export async function scheduleBacklog(goalId: string, date: DateKey, d: PacerDB = db) {
  const g = await d.goals.get(goalId);
  if (!g) return;
  const next: Goal = { ...g, kind: 'one-time', date, updatedAt: nowIso() };
  await d.transaction('rw', d.goals, d.occurrences, async () => {
    await d.goals.put(next);
    await d.occurrences.add(makeOccurrence(next, date));
  });
}

/** Convert a backlog item into a recurring goal. */
export async function backlogToRecurring(goalId: string, recurrence: Recurrence, d: PacerDB = db) {
  await d.goals.update(goalId, { kind: 'recurring', recurrence, date: undefined, syncedThrough: undefined, updatedAt: nowIso() });
  await reconcileGoal(goalId, todayKey(), d);
}

/** One-time goals left unfinished on earlier days (within `days`), for the carry-over prompt. */
export async function getCarryOver(today = todayKey(), days = 14, d: PacerDB = db) {
  const from = addDays(today, -days);
  const occ = await d.occurrences.where('date').between(from, today, true, false).toArray();
  return occ.filter((o) => !o.recurring && o.status === 'planned');
}

// ---------- reflections ----------
export async function saveReflection(r: Partial<Reflection> & { body: string; type: Reflection['type'] }, d: PacerDB = db) {
  const t = nowIso();
  let goalTitle = r.goalTitle;
  if (r.goalId && !goalTitle) goalTitle = (await d.goals.get(r.goalId))?.title;
  if (r.id && (await d.reflections.get(r.id))) {
    await d.reflections.update(r.id, { ...r, goalTitle, updatedAt: t });
    return r.id;
  }
  const id = r.id ?? uid();
  await d.reflections.add({
    answers: {}, tags: [], bookmarked: false, date: todayKey(), ...r, goalTitle, id, createdAt: t, updatedAt: t,
  } as Reflection);
  return id;
}
export async function deleteReflection(id: string, d: PacerDB = db) { await d.reflections.delete(id); }
export async function toggleBookmark(id: string, d: PacerDB = db) {
  const r = await d.reflections.get(id);
  if (r) await d.reflections.update(id, { bookmarked: !r.bookmarked });
}

export function daysSince(iso?: string) {
  if (!iso) return Infinity;
  return diffDays(iso.slice(0, 10), todayKey());
}

// ---------- focus timer ----------
// The timer is stored as timestamps, not a ticking counter, so it stays correct
// when the app is closed or the phone is locked. No background process needed.
const TIMER_KEY = 'timer';

export async function getTimer(d: PacerDB = db): Promise<ActiveTimer | null> {
  return ((await d.settings.get(TIMER_KEY))?.value as ActiveTimer | undefined) ?? null;
}

export function timerElapsedMs(t: ActiveTimer, now = Date.now()) {
  return t.accumulatedMs + (t.runningSince ? Math.max(0, now - Date.parse(t.runningSince)) : 0);
}

/** Start a focus session on an occurrence. Any other running session is ended (and its time logged) first. */
export async function startTimer(occurrenceId: string, d: PacerDB = db) {
  const cur = await getTimer(d);
  if (cur && cur.occurrenceId === occurrenceId) {
    if (!cur.runningSince) await resumeTimer(d);
    return;
  }
  if (cur) await endTimer(d);
  const o = await d.occurrences.get(occurrenceId);
  if (!o) return;
  const t = nowIso();
  const timer: ActiveTimer = { occurrenceId, goalId: o.goalId, title: o.title, plannedMinutes: o.plannedMinutes, startedAt: t, runningSince: t, accumulatedMs: 0 };
  await d.settings.put({ key: TIMER_KEY, value: timer });
}

export async function pauseTimer(d: PacerDB = db) {
  const t = await getTimer(d);
  if (!t || !t.runningSince) return;
  await d.settings.put({ key: TIMER_KEY, value: { ...t, accumulatedMs: timerElapsedMs(t), runningSince: undefined } });
}

export async function resumeTimer(d: PacerDB = db) {
  const t = await getTimer(d);
  if (!t || t.runningSince) return;
  await d.settings.put({ key: TIMER_KEY, value: { ...t, runningSince: nowIso() } });
}

/** Discard the running session without logging time. */
export async function cancelTimer(d: PacerDB = db) {
  await d.settings.delete(TIMER_KEY);
}

/**
 * End the session: save it, add its minutes to the occurrence, clear the timer.
 * Returns the occurrence id and the minutes added so the UI can ask how it went.
 */
export async function endTimer(d: PacerDB = db): Promise<{ occurrenceId: string; addedMinutes: number; totalMinutes: number } | null> {
  const t = await getTimer(d);
  if (!t) return null;
  const ms = timerElapsedMs(t);
  const seconds = Math.round(ms / 1000);
  const addedMinutes = Math.round(ms / 60000);
  let totalMinutes = 0;
  await d.transaction('rw', d.settings, d.occurrences, d.sessions, async () => {
    const o = await d.occurrences.get(t.occurrenceId);
    if (o && seconds >= 30) {
      await d.sessions.add({ id: uid(), occurrenceId: o.id, goalId: o.goalId, date: o.date, title: o.title, startedAt: t.startedAt, endedAt: nowIso(), seconds });
      totalMinutes = (o.minutesSpent ?? 0) + addedMinutes;
      await d.occurrences.update(o.id, { minutesSpent: totalMinutes || undefined, updatedAt: nowIso() });
    } else if (o) totalMinutes = o.minutesSpent ?? 0;
    await d.settings.delete(TIMER_KEY);
  });
  return { occurrenceId: t.occurrenceId, addedMinutes: seconds >= 30 ? addedMinutes : 0, totalMinutes };
}
