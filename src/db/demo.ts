// Sample data for previews only. Runs when the URL contains ?demo and the database has no goals.
import { db } from './db';
import { createGoal, reconcileAll, saveReflection } from './actions';
import { addDays, todayKey } from '../lib/dates';

export async function seedDemo() {
  if ((await db.goals.count()) > 0) return;
  const cats = await db.categories.toArray();
  const cat = (n: string) => cats.find((c) => c.name === n)?.id;
  const today = todayKey();
  const start = addDays(today, -40);
  await createGoal({ kind: 'recurring', title: 'Read 20 pages', plannedMinutes: 30, categoryId: cat('Learning'), recurrence: { kind: 'daily', startDate: start } });
  await createGoal({ kind: 'recurring', title: 'Strength training', plannedMinutes: 60, categoryId: cat('Health & Fitness'), priority: 'high', recurrence: { kind: 'weekdays', weekdays: [1, 3, 5], startDate: start } });
  await createGoal({ kind: 'recurring', title: 'Study investing', categoryId: cat('Finance'), recurrence: { kind: 'weekly', weekdays: [0], startDate: start } });
  await createGoal({ kind: 'recurring', title: 'Spanish practice', categoryId: cat('Personal Growth'), recurrence: { kind: 'weekdays', weekdays: [1, 2, 3, 4, 5], startDate: start } });
  await createGoal({ kind: 'one-time', title: 'Finish the marketing dashboard draft', plannedMinutes: 90, categoryId: cat('Career'), priority: 'high', date: today });
  await createGoal({ kind: 'one-time', title: 'Call mom', categoryId: cat('Relationships'), date: today });
  await createGoal({ kind: 'backlog', title: 'Research index funds', categoryId: cat('Finance'), priority: 'medium' });
  await createGoal({ kind: 'backlog', title: 'Plan a weekend trip', categoryId: cat('Lifestyle') });
  await createGoal({ kind: 'backlog', title: 'Learn SEO keyword clustering', categoryId: cat('Career'), priority: 'high' });
  await reconcileAll(today);
  // deterministic pseudo-random completion history
  const occ = await db.occurrences.where('date').below(today).toArray();
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (const o of occ) {
    const p = o.title.startsWith('Read') ? 0.85 : o.title.startsWith('Strength') ? 0.7 : o.title.startsWith('Spanish') ? 0.6 : 0.8;
    const r = rnd();
    await db.occurrences.update(o.id, r < p ? { status: 'done', completedAt: o.date + 'T18:00:00.000Z' } : r > 0.95 ? { status: 'skipped' } : {});
  }
  const todays = await db.occurrences.where('date').equals(today).toArray();
  const read = todays.find((o) => o.title.startsWith('Read'));
  if (read) await db.occurrences.update(read.id, { status: 'done', completedAt: new Date().toISOString(), minutesSpent: 35 });
  const span = todays.find((o) => o.title.startsWith('Spanish'));
  if (span) await db.occurrences.update(span.id, { status: 'partial', minutesSpent: 10 });
  const g = (await db.goals.toArray()).find((x) => x.title.startsWith('Finish'));
  await saveReflection({ type: 'learning', date: addDays(today, -2), title: 'Search intent', categoryId: cat('Career'), tags: ['seo', 'marketing'], body: '',
    answers: { learned: 'Keywords group by intent: informational, commercial, transactional.', takeaways: 'Write one page per intent cluster, not per keyword.', open: 'How to measure AEO visibility over time.' } });
  await saveReflection({ type: 'project', date: addDays(today, -1), goalId: g?.id, categoryId: cat('Career'), tags: ['marketing', 'dashboard'], body: '',
    answers: { accomplished: 'Connected the keyword sheet and built the first two charts.', reached: 'About 60% done.', challenges: 'AEO data is inconsistent week to week.', next: 'Add downloadables tracking and share with Deb.' } });
  await saveReflection({ type: 'daily', date: addDays(today, -1), body: '', bookmarked: true,
    answers: { well: 'Deep work block in the morning held.', better: 'Too many context switches after lunch.', tomorrow: 'Protect the first two hours.' } });
  await saveReflection({ type: 'personal', date: addDays(today, -6), categoryId: cat('Personal Growth'), tags: ['career'], body: 'Consistency matters more than intensity. Small daily reps on marketing are adding up.' });
}
