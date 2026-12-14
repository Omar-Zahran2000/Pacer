import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Info, Search } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db } from '../db/db';
import type { Occurrence, Reflection } from '../db/types';
import { useApp } from '../components/AppContext';
import { PacePill, SectionTitle, Stat, Empty } from '../components/ui';
import { useCategoryMap, useSettings, useToday } from '../lib/hooks';
import {
  addDays, addMonths, diffDays, periodLabel, periodRange, previousRange, relativeDay, type PeriodKind,
} from '../lib/dates';
import {
  PACE_LABEL, PERIOD_PACE_RULE, byCategory, fmtMinutes, dayStats, goalConsistency, keywords, periodPace, streaks, summarize, tagCounts, trend,
} from '../lib/stats';
import { TYPE_LABEL, answersByRole } from '../lib/reflectionPrompts';
import { ReflectionCard } from './Reflections';

const PERIODS: Array<{ value: PeriodKind; label: string }> = [
  { value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Qtr' }, { value: 'year', label: 'Year' }, { value: 'custom', label: 'Custom' },
];

export function Insights() {
  const today = useToday();
  const settings = useSettings();
  const cats = useCategoryMap();
  const app = useApp();
  const [kind, setKind] = useState<PeriodKind>('week');
  const [anchor, setAnchor] = useState(today);
  const [custom, setCustom] = useState<[string, string]>([addDays(today, -29), today]);
  const [showRule, setShowRule] = useState(false);

  const [start, end] = kind === 'custom' ? custom : periodRange(kind, anchor, settings.weekStart);
  const effEnd = end > today ? today : end;
  const [pStart, pEnd] = previousRange(start, end);

  const occ = useLiveQuery(() => db.occurrences.where('date').between(pStart, effEnd, true, true).toArray(), [pStart, effEnd], [] as Occurrence[]);
  const streakOcc = useLiveQuery(() => db.occurrences.where('date').between(addDays(today, -400), today, true, true).toArray(), [today], [] as Occurrence[]);
  const refs = useLiveQuery(() => db.reflections.where('date').between(start, end, true, true).toArray(), [start, end], [] as Reflection[]);

  const cur = useMemo(() => occ.filter((o) => o.date >= start), [occ, start]);
  const prev = useMemo(() => occ.filter((o) => o.date <= pEnd), [occ, pEnd]);
  const days = useMemo(() => (start <= effEnd ? dayStats(start, effEnd, cur, today) : []), [start, effEnd, cur, today]);
  const sum = summarize(days);
  const prevSum = summarize(dayStats(pStart, pEnd, prev, today));
  const pace = periodPace(sum.rate, settings.paceTarget);
  const st = useMemo(() => streaks(dayStats(addDays(today, -400), today, streakOcc, today), settings.paceTarget, today), [streakOcc, settings.paceTarget, today]);
  const len = diffDays(start, effEnd) + 1;
  const series = useMemo(() => trend(days, len > 120 ? 'month' : len > 35 ? 'week' : 'day'), [days, len]);
  const goals = useMemo(() => goalConsistency(cur, today), [cur, today]);
  const consistent = goals.filter((g) => g.planned >= 2).sort((a, b) => b.rate - a.rate || b.planned - a.planned).slice(0, 4);
  const missed = goals.filter((g) => g.planned - g.done >= 2).sort((a, b) => (b.planned - b.done) - (a.planned - a.done)).slice(0, 4);
  const catStats = byCategory(cur, today);
  const achievements = cur.filter((o) => o.status === 'done').sort((a, b) => b.date.localeCompare(a.date));
  const delta = sum.rate !== null && prevSum.rate !== null ? sum.rate - prevSum.rate : null;

  const step = (dir: 1 | -1) => {
    const map: Record<string, () => string> = {
      day: () => addDays(anchor, dir), week: () => addDays(anchor, 7 * dir), month: () => addMonths(anchor, dir),
      quarter: () => addMonths(anchor, 3 * dir), year: () => addMonths(anchor, 12 * dir),
    };
    setAnchor(map[kind]());
  };
  const atLatest = kind !== 'custom' && end >= today;

  return (
    <div className="px-5">
      <header className="pt-2"><h1 className="text-[34px] h-display">Insights</h1></header>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-5 px-5 mt-5">
        {PERIODS.map((p) => (
          <button key={p.value} className={`chip ${kind === p.value ? 'chip-on' : ''}`} onClick={() => { setKind(p.value); setAnchor(today); }}>{p.label}</button>
        ))}
      </div>
      {kind === 'custom' ? (
        <div className="grid grid-cols-2 gap-3 mt-4">
          <input type="date" className="field" value={custom[0]} max={custom[1]} onChange={(e) => e.target.value && setCustom([e.target.value, custom[1]])} />
          <input type="date" className="field" value={custom[1]} min={custom[0]} onChange={(e) => e.target.value && setCustom([custom[0], e.target.value])} />
        </div>
      ) : (
        <div className="flex items-center justify-between mt-4">
          <button className="icon-btn glass" onClick={() => step(-1)} aria-label="Previous period"><ChevronLeft size={18} /></button>
          <div className="text-[15px] font-medium">{periodLabel(kind, start, end)}</div>
          <button className="icon-btn glass disabled:opacity-30" disabled={atLatest} onClick={() => step(1)} aria-label="Next period"><ChevronRight size={18} /></button>
        </div>
      )}

      {/* Pace assessment */}
      <section className="panel p-5 mt-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="eyebrow">Completion</div>
            <div className="text-[52px] h-display mt-2">{sum.rate ?? '–'}{sum.rate !== null && <span className="text-[20px] text-muted">%</span>}</div>
            <div className="text-[13px] text-muted mt-2">{sum.done} of {sum.planned} planned goals done{sum.partial ? ` · ${sum.partial} partial` : ''}{sum.skipped ? ` · ${sum.skipped} skipped` : ''}</div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <PacePill status={pace} small />
            {delta !== null && (
              <span className="text-[12px] text-muted">{delta >= 0 ? '+' : ''}{delta} pts vs previous</span>
            )}
          </div>
        </div>
        <button className="flex items-center gap-1.5 text-[12px] text-muted mt-4" onClick={() => setShowRule(!showRule)}>
          <Info size={13} /> How pace is calculated
        </button>
        {showRule && (
          <div className="text-[12px] text-muted mt-2 leading-relaxed">
            Your target is {settings.paceTarget}% (change it in Settings). {PERIOD_PACE_RULE(settings.paceTarget)} Pace describes rhythm, not worth: a slower week is information, not failure.
          </div>
        )}
      </section>

      {sum.planned === 0 && refs.length === 0 ? (
        <Empty title="No activity in this period" body="Pick another period, or plan some goals to start seeing patterns." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 mt-2.5">
            <Stat label="Current streak" value={<>{st.current}<span className="text-[14px] text-muted ml-1">{st.current === 1 ? 'day' : 'days'}</span></>} sub={`Longest ${st.longest} · days at ${settings.paceTarget}%+`} />
            <Stat label="Previous period" value={prevSum.rate === null ? '–' : `${prevSum.rate}%`} sub={`${prevSum.done} of ${prevSum.planned} done`} />
            {(sum.minutes > 0 || sum.plannedMinutes > 0) && (
              <Stat label="Time logged" value={fmtMinutes(sum.minutes)}
                sub={sum.plannedMinutes ? `of ${fmtMinutes(sum.plannedMinutes)} planned` : prevSum.minutes ? `${fmtMinutes(prevSum.minutes)} previous period` : undefined} />
            )}
            {sum.partial > 0 && (
              <Stat label="Partially done" value={sum.partial} sub="Counted by share of planned time" />
            )}
          </div>

          {series.length > 1 && (
            <>
              <SectionTitle>Completion trend</SectionTitle>
              <div className="panel p-3 pt-5 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series} margin={{ left: -22, right: 8, top: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="fillRate" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#7394AC" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#7394AC" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="rgb(var(--line) / var(--line-a))" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                    <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTip suffix="%" />} cursor={{ stroke: 'rgb(var(--muted))', strokeWidth: 1 }} />
                    <Area type="monotone" dataKey="rate" name="Completion" stroke="#7394AC" strokeWidth={2} fill="url(#fillRate)" connectNulls dot={false} activeDot={{ r: 5, stroke: 'rgb(var(--bg))', strokeWidth: 2 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <SectionTitle>Planned vs completed</SectionTitle>
              <div className="panel p-3 pt-4">
                <div className="flex gap-4 text-[12px] text-muted px-2 pb-2">
                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-mist dark:bg-slate" />Planned</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-slate dark:bg-mist" />Completed</span>
                </div>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={series} margin={{ left: -22, right: 8, top: 4, bottom: 0 }} barGap={2}>
                      <CartesianGrid vertical={false} stroke="rgb(var(--line) / var(--line-a))" />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTip />} cursor={{ fill: 'rgb(var(--muted) / 0.08)' }} />
                      <Bar dataKey="planned" name="Planned" className="fill-mist dark:fill-slate" radius={[4, 4, 0, 0]} maxBarSize={14} />
                      <Bar dataKey="done" name="Completed" className="fill-slate dark:fill-mist" radius={[4, 4, 0, 0]} maxBarSize={14} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}

          {catStats.length > 0 && (
            <>
              <SectionTitle>By category</SectionTitle>
              <div className="panel p-4 space-y-3.5">
                {catStats.map((c) => {
                  const cat = cats.get(c.categoryId);
                  return (
                    <button key={c.categoryId} className="w-full text-left" onClick={() => cat && app.openTopic({ categoryId: cat.id })}>
                      <div className="flex justify-between text-[13px]">
                        <span>{cat?.name ?? 'Uncategorized'}</span>
                        <span className="text-muted">{c.done}/{c.planned} · {c.rate}%</span>
                      </div>
                      <div className="h-[5px] rounded-full bg-muted/15 mt-1.5 overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${c.rate}%`, background: cat?.color ?? '#7394AC' }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {(consistent.length > 0 || missed.length > 0) && (
            <div className="grid gap-2.5 mt-8">
              {consistent.length > 0 && <GoalList title="Most consistent" items={consistent.map((g) => [g.title, `${g.done}/${g.planned}`])} />}
              {missed.length > 0 && <GoalList title="Often missed" hint="Worth adjusting the schedule rather than forcing it" items={missed.map((g) => [g.title, `${g.planned - g.done} missed`])} />}
            </div>
          )}

          {kind !== 'day' && achievements.length > 0 && (
            <>
              <SectionTitle>Achievements · {achievements.length}</SectionTitle>
              <div className="panel p-4 space-y-2">
                {achievements.slice(0, 12).map((o) => (
                  <div key={o.id} className="flex justify-between gap-3 text-[14px]">
                    <span className="truncate">{o.title}</span><span className="text-[12px] text-muted shrink-0">{relativeDay(o.date)}</span>
                  </div>
                ))}
                {achievements.length > 12 && <div className="text-[12px] text-muted">+ {achievements.length - 12} more</div>}
              </div>
            </>
          )}

          <ReflectionInsights refs={refs} />

          <button className="btn-ghost w-full mt-8" onClick={async () => {
            const text = buildReviewText(periodLabel(kind, start, end), sum, prevSum, pace, achievements, refs, cats);
            try { await navigator.clipboard.writeText(text); app.toast('Review copied'); } catch { app.toast('Copy not available here'); }
          }}><Copy size={16} /> Copy this review as text</button>
        </>
      )}
      <div className="h-8" />
    </div>
  );
}

function ReflectionInsights({ refs }: { refs: Reflection[] }) {
  const app = useApp();
  const cats = useCategoryMap();
  if (!refs.length) return null;
  const byType = Object.entries(refs.reduce<Record<string, number>>((a, r) => ({ ...a, [r.type]: (a[r.type] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const topCats = Object.entries(refs.reduce<Record<string, number>>((a, r) => (r.categoryId ? { ...a, [r.categoryId]: (a[r.categoryId] ?? 0) + 1 } : a), {})).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sorted = [...refs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const takeaways = sorted.flatMap((r) => answersByRole(r.answers, r.type, 'takeaway').map((t) => ({ t, r })));
  const nextSteps = sorted.flatMap((r) => answersByRole(r.answers, r.type, 'next').map((t) => ({ t, r })));
  const openQs = sorted.flatMap((r) => answersByRole(r.answers, r.type, 'open').map((t) => ({ t, r })));
  const projects = sorted.filter((r) => r.type === 'project');
  const tags = tagCounts(refs).slice(0, 10);
  const words = keywords(refs, 10);

  const Quote = ({ t, r }: { t: string; r: Reflection }) => (
    <button className="w-full text-left py-2.5 border-b last:border-0 hairline" onClick={() => app.openReflection({ reflection: r })}>
      <div className="text-[14px] leading-relaxed line-clamp-3">{t}</div>
      <div className="text-[11px] text-muted mt-1">{relativeDay(r.date)}{r.goalTitle ? ` · ${r.goalTitle}` : ''}</div>
    </button>
  );

  return (
    <>
      <SectionTitle>Reflections · {refs.length}</SectionTitle>
      <div className="panel p-4">
        <div className="flex flex-wrap gap-2">
          {byType.map(([t, n]) => <span key={t} className="chip h-8">{TYPE_LABEL[t as Reflection['type']]} · {n}</span>)}
        </div>
        {topCats.length > 0 && (
          <div className="mt-4">
            <div className="eyebrow mb-2">Most explored</div>
            <div className="flex flex-wrap gap-2">
              {topCats.map(([id, n]) => {
                const c = cats.get(id);
                return <button key={id} className="chip h-8" onClick={() => app.openTopic({ categoryId: id })}><span className="w-1.5 h-1.5 rounded-full" style={{ background: c?.color }} />{c?.name} · {n}</button>;
              })}
            </div>
          </div>
        )}
        {tags.length > 0 && (
          <div className="mt-4">
            <div className="eyebrow mb-2">Tags</div>
            <div className="flex flex-wrap gap-2">{tags.map(([t, n]) => <button key={t} className="chip h-8" onClick={() => app.openTopic({ tag: t })}>#{t} · {n}</button>)}</div>
          </div>
        )}
        {words.length > 0 && (
          <div className="mt-4">
            <div className="eyebrow mb-1">Frequent words</div>
            <div className="text-[11px] text-muted mb-2">Simple word count across entries</div>
            <div className="flex flex-wrap gap-2">{words.map(([w, n]) => <button key={w} className="chip h-8" onClick={() => app.openTopic({ query: w })}><Search size={11} />{w} · {n}</button>)}</div>
          </div>
        )}
      </div>

      {takeaways.length > 0 && (<><SectionTitle>Key takeaways you recorded</SectionTitle><div className="panel px-4 py-1">{takeaways.slice(0, 8).map((x, i) => <Quote key={i} {...x} />)}</div></>)}
      {nextSteps.length > 0 && (<><SectionTitle>Next steps you wrote down</SectionTitle><div className="panel px-4 py-1">{nextSteps.slice(0, 8).map((x, i) => <Quote key={i} {...x} />)}</div></>)}
      {openQs.length > 0 && (<><SectionTitle>Still to understand</SectionTitle><div className="panel px-4 py-1">{openQs.slice(0, 6).map((x, i) => <Quote key={i} {...x} />)}</div></>)}
      {projects.length > 0 && (<><SectionTitle>Project updates</SectionTitle><div className="space-y-2.5">{projects.slice(0, 5).map((r) => <ReflectionCard key={r.id} r={r} />)}</div></>)}
    </>
  );
}

function GoalList({ title, items, hint }: { title: string; items: Array<[string, string]>; hint?: string }) {
  return (
    <div className="panel p-4">
      <div className="eyebrow">{title}</div>
      {hint && <div className="text-[11px] text-muted mt-1">{hint}</div>}
      <div className="mt-3 space-y-2">
        {items.map(([t, v]) => (
          <div key={t} className="flex justify-between gap-3 text-[14px]"><span className="truncate">{t}</span><span className="text-muted text-[12px] shrink-0">{v}</span></div>
        ))}
      </div>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ChartTip({ active, payload, label, suffix = '' }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-bg border hairline px-3 py-2 text-[12px] shadow-lg">
      <div className="text-muted mb-1">{label}</div>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {payload.map((p: any) => <div key={p.dataKey}>{p.name}: <span className="font-medium">{p.value ?? '–'}{p.value != null ? suffix : ''}</span></div>)}
    </div>
  );
}

function buildReviewText(
  label: string, sum: ReturnType<typeof summarize>, prev: ReturnType<typeof summarize>, pace: ReturnType<typeof periodPace>,
  achievements: Occurrence[], refs: Reflection[], cats: Map<string, { name: string }>,
) {
  const L: string[] = [`PACER REVIEW · ${label}`, ''];
  L.push(`Completion: ${sum.rate ?? '–'}% (${sum.done}/${sum.planned}${sum.partial ? `, ${sum.partial} partial` : ''})  ·  ${PACE_LABEL[pace]}`);
  if (sum.minutes) L.push(`Time logged: ${fmtMinutes(sum.minutes)}${sum.plannedMinutes ? ` of ${fmtMinutes(sum.plannedMinutes)} planned` : ''}`);
  if (prev.rate !== null) L.push(`Previous period: ${prev.rate}%`);
  if (achievements.length) { L.push('', 'ACHIEVEMENTS'); achievements.forEach((o) => L.push(`- ${o.title} (${o.date})`)); }
  const take = refs.flatMap((r) => answersByRole(r.answers, r.type, 'takeaway'));
  if (take.length) { L.push('', 'KEY TAKEAWAYS'); take.forEach((t) => L.push(`- ${t}`)); }
  const next = refs.flatMap((r) => answersByRole(r.answers, r.type, 'next'));
  if (next.length) { L.push('', 'NEXT STEPS'); next.forEach((t) => L.push(`- ${t}`)); }
  const proj = refs.filter((r) => r.type === 'project');
  if (proj.length) {
    L.push('', 'PROJECT UPDATES');
    proj.forEach((r) => L.push(`- ${r.date} ${r.title ?? r.goalTitle ?? ''}: ${answersByRole(r.answers, r.type, 'progress').join(' / ') || r.body.slice(0, 160)}`));
  }
  L.push('', `Reflections recorded: ${refs.length}`);
  const c = refs.filter((r) => r.categoryId).map((r) => cats.get(r.categoryId!)?.name).filter(Boolean);
  if (c.length) L.push(`Categories: ${[...new Set(c)].join(', ')}`);
  return L.join('\n');
}
