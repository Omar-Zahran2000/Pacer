import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Archive, CalendarPlus, Inbox, Plus, Repeat, Sun } from 'lucide-react';
import { db } from '../db/db';
import { scheduleBacklog } from '../db/actions';
import type { Goal, Occurrence } from '../db/types';
import { useApp } from '../components/AppContext';
import { GoalRow, sortOccurrences } from '../components/GoalRow';
import { Segmented, SectionTitle, Empty, PriorityMark } from '../components/ui';
import { useCategoryMap, useToday } from '../lib/hooks';
import { addDays, relativeDay, longDate } from '../lib/dates';
import { describeRecurrence } from '../lib/recurrence';
import { CatIcon } from '../lib/icons';
import { credit, fmtMinutes } from '../lib/stats';

export function Goals() {
  const app = useApp();
  const seg = app.goalsSegment;
  const setSeg = (s: typeof seg) => app.go('goals', { goalsSegment: s });
  return (
    <div className="px-5">
      <header className="flex items-end justify-between pt-2">
        <h1 className="text-[34px] h-display">Goals</h1>
        <button className="icon-btn bg-fg text-bg" aria-label="New goal"
          onClick={() => app.openGoalForm({ kind: seg === 'scheduled' ? 'one-time' : seg === 'recurring' ? 'recurring' : 'backlog' })}>
          <Plus size={22} />
        </button>
      </header>
      <div className="mt-5">
        <Segmented value={seg} onChange={setSeg} options={[
          { value: 'scheduled', label: 'Scheduled' }, { value: 'recurring', label: 'Recurring' }, { value: 'backlog', label: 'Backlog' },
        ]} />
      </div>
      {seg === 'scheduled' && <Scheduled />}
      {seg === 'recurring' && <Recurring />}
      {seg === 'backlog' && <Backlog />}
      <div className="h-8" />
    </div>
  );
}

function Scheduled() {
  const today = useToday();
  const cats = useCategoryMap();
  const app = useApp();
  const occ = useLiveQuery(
    () => db.occurrences.where('date').aboveOrEqual(addDays(today, -14)).filter((o) => !o.recurring).toArray(),
    [today], [] as Occurrence[],
  );
  const groups = useMemo(() => {
    const m = new Map<string, Occurrence[]>();
    for (const o of occ) {
      if (o.date < today && o.status !== 'planned') continue;
      const key = o.date < today ? 'earlier' : o.date;
      m.set(key, [...(m.get(key) ?? []), o]);
    }
    return [...m.entries()].sort(([a], [b]) => (a === 'earlier' ? -1 : b === 'earlier' ? 1 : a.localeCompare(b)));
  }, [occ, today]);

  if (!groups.length) return (
    <Empty icon={<CalendarPlus size={28} strokeWidth={1.5} />} title="Nothing scheduled"
      body="One-time goals you plan for today or later show up here. Recurring goals live in their own tab."
      action={<button className="btn-primary" onClick={() => app.openGoalForm({ kind: 'one-time' })}><Plus size={18} /> Plan a goal</button>} />
  );
  return (
    <>
      {groups.map(([k, list]) => (
        <div key={k}>
          <SectionTitle>{k === 'earlier' ? 'Earlier, unfinished' : k === today ? 'Today' : relativeDay(k) === 'Tomorrow' ? 'Tomorrow' : longDate(k)}</SectionTitle>
          <div className="space-y-2.5">
            {sortOccurrences(list).map((o) => <GoalRow key={o.id} o={o} cat={o.categoryId ? cats.get(o.categoryId) : undefined} readOnly={o.date > today} />)}
          </div>
        </div>
      ))}
    </>
  );
}

function Recurring() {
  const today = useToday();
  const cats = useCategoryMap();
  const app = useApp();
  const goals = useLiveQuery(() => db.goals.where('kind').equals('recurring').toArray(), [], [] as Goal[]);
  const since = addDays(today, -29);
  const occ = useLiveQuery(() => db.occurrences.where('date').between(since, today, true, true).filter((o) => o.recurring).toArray(), [today], [] as Occurrence[]);
  const rate = useMemo(() => {
    const m = new Map<string, { done: number; planned: number }>();
    for (const o of occ) {
      if (o.status === 'skipped') continue;
      const c = m.get(o.goalId) ?? { done: 0, planned: 0 };
      c.planned++; c.done += credit(o);
      m.set(o.goalId, c);
    }
    return m;
  }, [occ]);
  const active = goals.filter((g) => !g.archived);
  const stopped = goals.filter((g) => g.archived);
  const [showStopped, setShowStopped] = useState(false);

  if (!active.length && !stopped.length) return (
    <Empty icon={<Repeat size={28} strokeWidth={1.5} />} title="No recurring goals yet"
      body="Habits and commitments that repeat: read daily, exercise Mon/Wed/Fri, review finances monthly."
      action={<button className="btn-primary" onClick={() => app.openGoalForm({ kind: 'recurring' })}><Plus size={18} /> Add recurring goal</button>} />
  );
  return (
    <>
      <SectionTitle>Last 30 days</SectionTitle>
      <div className="space-y-2.5">
        {active.map((g) => {
          const r = rate.get(g.id);
          const pct = r && r.planned ? Math.round((r.done / r.planned) * 100) : null;
          const cat = g.categoryId ? cats.get(g.categoryId) : undefined;
          return (
            <button key={g.id} onClick={() => app.openGoalForm({ goal: g })} className="w-full text-left rounded-[22px] glass px-4 py-4 active:scale-[0.99] transition">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: (cat?.color ?? '#7394AC') + '22', color: cat?.color ?? '#7394AC' }}>
                  <CatIcon name={cat?.icon} size={16} />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] truncate">{g.title}</div>
                  <div className="text-[12px] text-muted">{g.recurrence && describeRecurrence(g.recurrence)}{g.plannedMinutes ? ` · ${fmtMinutes(g.plannedMinutes)}` : ''}</div>
                </div>
                <div className="text-right">
                  <div className="text-[18px] font-light">{pct === null ? '–' : `${pct}%`}</div>
                  <div className="text-[11px] text-muted">{r ? `${Math.round(r.done * 10) / 10}/${r.planned}` : 'no days yet'}</div>
                </div>
              </div>
              {pct !== null && (
                <div className="h-[3px] rounded-full bg-muted/15 mt-3.5 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: cat?.color ?? '#7394AC' }} />
                </div>
              )}
            </button>
          );
        })}
      </div>
      {stopped.length > 0 && (
        <>
          <button className="text-[13px] text-muted mt-6 px-1" onClick={() => setShowStopped(!showStopped)}>
            {showStopped ? 'Hide' : 'Show'} stopped goals ({stopped.length})
          </button>
          {showStopped && (
            <div className="mt-3 space-y-2 opacity-70">
              {stopped.map((g) => (
                <div key={g.id} className="rounded-[18px] glass px-4 py-3 text-[14px] flex justify-between">
                  <span className="truncate">{g.title}</span><span className="text-[12px] text-muted">history kept</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

function Backlog() {
  const today = useToday();
  const cats = useCategoryMap();
  const app = useApp();
  const items = useLiveQuery(() => db.goals.where('kind').equals('backlog').toArray(), [], [] as Goal[]);
  const [filter, setFilter] = useState<string | 'all'>('all');
  const [scheduling, setScheduling] = useState<string | null>(null);
  const PRI = { high: 0, medium: 1, low: 2, none: 3 } as const;
  const shown = items.filter((g) => filter === 'all' || (g.categoryId ?? 'none') === filter)
    .sort((a, b) => PRI[a.priority] - PRI[b.priority] || b.createdAt.localeCompare(a.createdAt));
  const usedCats = [...new Set(items.map((g) => g.categoryId ?? 'none'))];

  if (!items.length) return (
    <Empty icon={<Inbox size={28} strokeWidth={1.5} />} title="Backlog is empty"
      body="Park ideas and goals you are not ready to schedule. Move them to today or a future date when the time is right."
      action={<button className="btn-primary" onClick={() => app.openGoalForm({ kind: 'backlog' })}><Plus size={18} /> Add to backlog</button>} />
  );
  return (
    <>
      {usedCats.length > 1 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 mt-5">
          <button className={`chip ${filter === 'all' ? 'chip-on' : ''}`} onClick={() => setFilter('all')}>All · {items.length}</button>
          {usedCats.map((id) => (
            <button key={id} className={`chip ${filter === id ? 'chip-on' : ''}`} onClick={() => setFilter(id)}>
              {id === 'none' ? 'Uncategorized' : cats.get(id)?.name}
            </button>
          ))}
        </div>
      )}
      <SectionTitle>{shown.length} {shown.length === 1 ? 'item' : 'items'}</SectionTitle>
      <div className="space-y-2.5">
        {shown.map((g) => {
          const cat = g.categoryId ? cats.get(g.categoryId) : undefined;
          return (
            <div key={g.id} className="rounded-[22px] glass px-4 py-3.5">
              <button className="w-full text-left flex items-center gap-3" onClick={() => app.openGoalForm({ goal: g })}>
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: cat?.color ?? '#7394AC' }} />
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] truncate">{g.title}</div>
                  {cat && <div className="text-[12px] text-muted">{cat.name}</div>}
                </div>
                <PriorityMark p={g.priority} />
              </button>
              {scheduling === g.id ? (
                <input type="date" autoFocus className="field mt-3" min={today}
                  onChange={async (e) => { if (e.target.value) { await scheduleBacklog(g.id, e.target.value); app.toast(`Scheduled for ${relativeDay(e.target.value).toLowerCase()}`); setScheduling(null); } }}
                  onBlur={() => setScheduling(null)} />
              ) : (
                <div className="flex gap-2 mt-3 pl-5">
                  <button className="chip h-8 px-3" onClick={async () => { await scheduleBacklog(g.id, today); app.toast('Moved to today'); }}><Sun size={13} /> Today</button>
                  <button className="chip h-8 px-3" onClick={() => setScheduling(g.id)}><CalendarPlus size={13} /> Schedule</button>
                  <button className="chip h-8 px-3" onClick={() => app.openGoalForm({ goal: g, kind: 'recurring' })}><Repeat size={13} /> Recurring</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button className="btn-ghost w-full mt-4" onClick={() => app.openGoalForm({ kind: 'backlog' })}><Archive size={16} /> Add to backlog</button>
    </>
  );
}
