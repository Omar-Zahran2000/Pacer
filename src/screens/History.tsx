import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { db } from '../db/db';
import type { Occurrence } from '../db/types';
import { useApp } from '../components/AppContext';
import { Segmented } from '../components/ui';
import { useSettings, useToday } from '../lib/hooks';
import { addDays, addMonths, endOfMonth, fromKey, monthName, startOfMonth, startOfWeek, dayName } from '../lib/dates';
import { dayStats, summarize, type DayStat } from '../lib/stats';

/** Fill level used by the calendar: subtle, steps of 25%. */
function level(d?: DayStat) {
  if (!d || d.rate === null) return 0;
  if (d.rate >= 100) return 4;
  if (d.rate >= 67) return 3;
  if (d.rate >= 34) return 2;
  return 1;
}
const LEVEL_BG = ['transparent', 'rgb(115 148 172 / 0.22)', 'rgb(115 148 172 / 0.45)', 'rgb(115 148 172 / 0.7)', 'rgb(115 148 172 / 1)'];

export function History() {
  const today = useToday();
  const settings = useSettings();
  const app = useApp();
  const [mode, setMode] = useState<'month' | 'year'>('month');
  const [anchor, setAnchor] = useState(today);
  const start = mode === 'month' ? startOfMonth(anchor) : anchor.slice(0, 4) + '-01-01';
  const end = mode === 'month' ? endOfMonth(anchor) : anchor.slice(0, 4) + '-12-31';

  const occ = useLiveQuery(() => db.occurrences.where('date').between(start, end, true, true).toArray(), [start, end], [] as Occurrence[]);
  const refDates = useLiveQuery(async () => new Set((await db.reflections.where('date').between(start, end, true, true).toArray()).map((r) => r.date)), [start, end], new Set<string>());
  const stats = useMemo(() => {
    const capped = end > today ? today : end;
    const arr = start <= capped ? dayStats(start, capped, occ, today) : [];
    return new Map(arr.map((d) => [d.date, d]));
  }, [occ, start, end, today]);
  const sum = summarize([...stats.values()]);

  const latest = end >= today;
  return (
    <div className="px-5">
      <header className="pt-2"><h1 className="text-[34px] h-display">History</h1></header>
      <div className="mt-5"><Segmented value={mode} onChange={(m) => { setMode(m); }} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} size="sm" /></div>

      <div className="flex items-center justify-between mt-5">
        <button className="icon-btn glass" aria-label="Previous" onClick={() => setAnchor(addMonths(anchor, mode === 'month' ? -1 : -12))}><ChevronLeft size={18} /></button>
        <div className="text-center">
          <div className="text-[17px] font-medium">{mode === 'month' ? `${monthName(fromKey(start).getMonth())} ${start.slice(0, 4)}` : start.slice(0, 4)}</div>
          <div className="text-[12px] text-muted mt-0.5">{sum.rate === null ? 'No goals' : `${sum.rate}% · ${sum.done} of ${sum.planned} done`}</div>
        </div>
        <button className="icon-btn glass disabled:opacity-30" aria-label="Next" disabled={latest} onClick={() => setAnchor(addMonths(anchor, mode === 'month' ? 1 : 12))}><ChevronRight size={18} /></button>
      </div>

      {mode === 'month' ? (
        <MonthGrid month={start} weekStart={settings.weekStart} today={today} stats={stats} refDates={refDates} onPick={app.openDay} />
      ) : (
        <div className="grid grid-cols-3 gap-x-4 gap-y-6 mt-6">
          {Array.from({ length: 12 }, (_, m) => {
            const ms = `${start.slice(0, 4)}-${String(m + 1).padStart(2, '0')}-01`;
            return (
              <button key={m} className="text-left" onClick={() => { setAnchor(ms); setMode('month'); }}>
                <div className="text-[12px] text-muted mb-1.5">{monthName(m, true)}</div>
                <MiniMonth month={ms} weekStart={settings.weekStart} stats={stats} today={today} />
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-center gap-2 mt-8 text-[11px] text-muted">
        <span>Less</span>{[1, 2, 3, 4].map((l) => <span key={l} className="w-3.5 h-3.5 rounded-[5px]" style={{ background: LEVEL_BG[l] }} />)}<span>More</span>
        <span className="ml-3 inline-flex items-center gap-1"><span className="w-1 h-1 rounded-full bg-fg" /> reflection</span>
      </div>
      <div className="h-8" />
    </div>
  );
}

function MonthGrid({ month, weekStart, today, stats, refDates, onPick }: {
  month: string; weekStart: 0 | 1; today: string; stats: Map<string, DayStat>; refDates: Set<string>; onPick: (d: string) => void;
}) {
  const first = startOfWeek(month, weekStart);
  const last = endOfMonth(month);
  const cells: string[] = [];
  for (let k = first; k <= last || cells.length % 7; k = addDays(k, 1)) cells.push(k);
  const heads = Array.from({ length: 7 }, (_, i) => dayName((i + weekStart) % 7).slice(0, 1));
  return (
    <div className="mt-6">
      <div className="grid grid-cols-7 gap-1.5 mb-2">{heads.map((h, i) => <div key={i} className="text-center text-[11px] text-muted">{h}</div>)}</div>
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((k) => {
          const inMonth = k.slice(0, 7) === month.slice(0, 7);
          const s = stats.get(k);
          const lv = level(s);
          const future = k > today;
          return (
            <button
              key={k} disabled={!inMonth || future} onClick={() => onPick(k)}
              aria-label={`${k}${s?.rate != null ? `, ${s.rate}% complete` : ''}`}
              className={`relative aspect-square rounded-[14px] flex flex-col items-center justify-center text-[14px] transition active:scale-90 ${inMonth ? '' : 'opacity-0 pointer-events-none'} ${future ? 'text-muted/50' : ''} ${k === today ? 'ring-1 ring-fg/60' : ''}`}
              style={{ background: inMonth && !future ? (lv ? LEVEL_BG[lv] : 'rgb(var(--surface) / 0.45)') : 'transparent', color: lv >= 3 ? '#fff' : undefined }}
            >
              {Number(k.slice(8))}
              {refDates.has(k) && <span className={`absolute bottom-1.5 w-1 h-1 rounded-full ${lv >= 3 ? 'bg-white' : 'bg-fg'}`} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MiniMonth({ month, weekStart, stats, today }: { month: string; weekStart: 0 | 1; stats: Map<string, DayStat>; today: string }) {
  const first = startOfWeek(month, weekStart);
  const last = endOfMonth(month);
  const cells: string[] = [];
  for (let k = first; k <= last || cells.length % 7; k = addDays(k, 1)) cells.push(k);
  return (
    <div className="grid grid-cols-7 gap-[3px]">
      {cells.map((k) => {
        const inMonth = k.slice(0, 7) === month.slice(0, 7);
        const lv = level(stats.get(k));
        return <span key={k} className="aspect-square rounded-[3px]" style={{ background: !inMonth ? 'transparent' : k > today ? 'rgb(var(--muted) / 0.06)' : lv ? LEVEL_BG[lv] : 'rgb(var(--muted) / 0.12)' }} />;
      })}
    </div>
  );
}
