import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { Archive, BarChart3, PenLine, Plus, Settings2, Sunrise, CalendarClock } from 'lucide-react';
import { db } from '../db/db';
import { getCarryOver, occurrenceToBacklog, rescheduleOccurrence, skipOccurrence } from '../db/actions';
import { GoalRow, sortOccurrences } from '../components/GoalRow';
import { Ring, PacePill, SectionTitle, Empty } from '../components/ui';
import { useApp } from '../components/AppContext';
import { useCategoryMap, useNow, useSettings, useToday } from '../lib/hooks';
import { dayName, fromKey, monthName, relativeDay } from '../lib/dates';
import { dayStat, fmtMinutes, intradayPace, paceExplain } from '../lib/stats';
import { PROMPTS } from '../lib/reflectionPrompts';
import type { Occurrence } from '../db/types';

export function Today() {
  const today = useToday();
  const now = useNow();
  const settings = useSettings();
  const cats = useCategoryMap();
  const app = useApp();

  const occ = useLiveQuery(() => db.occurrences.where('date').equals(today).toArray(), [today], [] as Occurrence[]);
  const carry = useLiveQuery(() => getCarryOver(today), [today], [] as Occurrence[]);
  const daily = useLiveQuery(() => db.reflections.where('date').equals(today).filter((r) => r.type === 'daily').first(), [today]);
  const refCounts = useLiveQuery(async () => {
    const ids = occ.map((o) => o.goalId);
    const rs = ids.length ? await db.reflections.where('goalId').anyOf(ids).toArray() : [];
    const m = new Map<string, number>();
    rs.forEach((r) => r.goalId && m.set(r.goalId, (m.get(r.goalId) ?? 0) + 1));
    return m;
  }, [occ], new Map<string, number>());

  const list = useMemo(() => sortOccurrences(occ), [occ]);
  const st = dayStat(today, occ, today);
  const { planned, done, partial } = st;
  const pct = st.rate ?? 0;
  const pace = intradayPace(st.score, planned, now, settings.dayStartHour, settings.dayEndHour);
  const d = fromKey(today);
  const dayFrac = Math.min(1, Math.max(0, (now.getHours() + now.getMinutes() / 60 - settings.dayStartHour) / (settings.dayEndHour - settings.dayStartHour)));

  return (
    <div className="px-5">
      <header className="flex items-start justify-between pt-2">
        <div>
          <div className="eyebrow">{dayName(d.getDay())}</div>
          <h1 className="text-[34px] h-display mt-1.5">{monthName(d.getMonth())} {d.getDate()}</h1>
        </div>
        <button className="icon-btn glass -mr-1 mt-1" onClick={app.openSettings} aria-label="Settings"><Settings2 size={19} strokeWidth={1.75} /></button>
      </header>

      {/* Overview */}
      <section className="mt-7 flex flex-col items-center anim-rise">
        <Ring value={pct} size={196} stroke={9}>
          <div className="text-[54px] h-display">{pct}<span className="text-[22px] text-muted align-top ml-0.5">%</span></div>
          <div className="text-[13px] text-muted mt-2">{done} of {planned} {planned === 1 ? 'goal' : 'goals'}{partial ? ` · ${partial} partial` : ''}</div>
          {st.minutes > 0 && <div className="text-[12px] text-muted mt-1">{fmtMinutes(st.minutes)} focused</div>}
        </Ring>
        <div className="mt-5"><PacePill status={pace.status} /></div>

        {/* Pace track: where you are vs. how much of your day has passed */}
        {planned > 0 && (
          <div className="w-full mt-6 px-1" aria-label="Pace track">
            <div className="relative h-[6px] rounded-full bg-muted/15">
              <div className="absolute inset-y-0 left-0 rounded-full bg-fg transition-all duration-500" style={{ width: `${pct}%` }} />
              <div className="absolute -top-[5px] w-[2px] h-4 rounded-full bg-steel" style={{ left: `calc(${dayFrac * 100}% - 1px)` }} />
            </div>
            <div className="flex justify-between text-[11px] text-muted mt-2">
              <span>Your progress</span>
              <span>{paceExplain(pace.status, st.score, pace.expected)}</span>
            </div>
          </div>
        )}
      </section>

      {/* Quick actions */}
      <section className="grid grid-cols-4 gap-2 mt-8">
        {[
          { icon: <Plus size={20} />, label: 'Goal', on: () => app.openGoalForm({ kind: 'one-time', date: today }) },
          { icon: <PenLine size={19} />, label: 'Reflect', on: () => app.openReflection() },
          { icon: <BarChart3 size={19} />, label: 'Review', on: () => app.go('insights') },
          { icon: <Archive size={19} />, label: 'Backlog', on: () => app.go('goals', { goalsSegment: 'backlog' }) },
        ].map((a) => (
          <button key={a.label} onClick={a.on} className="flex flex-col items-center gap-2 py-3 rounded-[20px] glass active:scale-95 transition">
            <span className="text-fg/80">{a.icon}</span>
            <span className="text-[12px] text-muted">{a.label}</span>
          </button>
        ))}
      </section>

      {/* Carry-over */}
      {carry.length > 0 && (
        <section className="panel p-4 mt-6 anim-rise">
          <div className="flex items-center gap-2 text-[14px] font-medium"><CalendarClock size={16} className="text-muted" /> Unfinished from earlier</div>
          <div className="text-[12px] text-muted mt-0.5">Decide what to do with these. Nothing piles up on its own.</div>
          <div className="mt-3 space-y-2.5">
            {carry.slice(0, 5).map((o) => (
              <div key={o.id} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-[14px] truncate">{o.title}</div>
                  <div className="text-[11px] text-muted">{relativeDay(o.date)}</div>
                </div>
                <button className="chip h-8 px-3" onClick={() => rescheduleOccurrence(o.id, today)}>Today</button>
                <button className="chip h-8 px-3" onClick={() => occurrenceToBacklog(o.id)}>Backlog</button>
                <button className="chip h-8 px-3" onClick={() => skipOccurrence(o.id)}>Skip</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Today's goals */}
      <SectionTitle action={<button className="text-[13px] text-muted" onClick={() => app.openGoalForm({ kind: 'one-time', date: today })}>Add</button>}>
        Today's goals
      </SectionTitle>
      {list.length === 0 ? (
        <div className="panel">
          <Empty
            icon={<Sunrise size={28} strokeWidth={1.5} />} title="A clear day"
            body="Set one or two goals that would make today count. Recurring goals appear here automatically."
            action={<button className="btn-primary" onClick={() => app.openGoalForm({ kind: 'one-time', date: today })}><Plus size={18} /> Add a goal</button>}
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((o, i) => (
            <div key={o.id} className="anim-rise" style={{ animationDelay: `${i * 30}ms` }}>
              <GoalRow o={o} cat={o.categoryId ? cats.get(o.categoryId) : undefined} reflections={refCounts.get(o.goalId) ?? 0} />
            </div>
          ))}
        </div>
      )}

      {/* Daily reflection */}
      <SectionTitle>Daily reflection</SectionTitle>
      <button
        className="panel w-full text-left p-5 active:scale-[0.99] transition"
        onClick={() => app.openReflection(daily ? { reflection: daily } : { type: 'daily', date: today })}
      >
        {daily ? (
          <>
            {PROMPTS.daily.filter((p) => daily.answers[p.key]).slice(0, 2).map((p) => (
              <div key={p.key} className="mb-2">
                <div className="text-[12px] text-muted">{p.q}</div>
                <div className="text-[14px] line-clamp-2">{daily.answers[p.key]}</div>
              </div>
            ))}
            {daily.body && <div className="text-[14px] line-clamp-3 text-fg/85">{daily.body}</div>}
            <div className="text-[12px] text-muted mt-2">Tap to edit</div>
          </>
        ) : (
          <>
            <div className="text-[16px] font-light">How did today go?</div>
            <div className="text-[13px] text-muted mt-1">What went well, what could be better, what's next. Two minutes.</div>
          </>
        )}
      </button>
      <div className="h-8" />
    </div>
  );
}
