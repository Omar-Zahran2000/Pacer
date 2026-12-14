import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, PenLine } from 'lucide-react';
import { Sheet, SectionTitle } from './ui';
import { db } from '../db/db';
import type { Occurrence, Reflection } from '../db/types';
import { GoalRow, sortOccurrences } from './GoalRow';
import { ReflectionCard } from '../screens/Reflections';
import { useCategoryMap, useToday } from '../lib/hooks';
import { addDays, longDate } from '../lib/dates';
import { dayStat, fmtMinutes } from '../lib/stats';
import { useApp } from './AppContext';

export function DaySheet({ date, onClose, onChange }: { date: string | null; onClose: () => void; onChange: (d: string) => void }) {
  const today = useToday();
  const cats = useCategoryMap();
  const app = useApp();
  const occ = useLiveQuery(() => (date ? db.occurrences.where('date').equals(date).toArray() : []), [date], [] as Occurrence[]);
  const refs = useLiveQuery(() => (date ? db.reflections.where('date').equals(date).toArray() : []), [date], [] as Reflection[]);
  if (!date) return null;
  const s = dayStat(date, occ, today);
  const done = occ.filter((o) => o.status === 'done');
  const partial = occ.filter((o) => o.status === 'partial');
  const skipped = occ.filter((o) => o.status === 'skipped');
  const missed = occ.filter((o) => o.status === 'planned' && date < today);
  const open = occ.filter((o) => o.status === 'planned' && date >= today);

  const group = (title: string, list: Occurrence[]) => list.length > 0 && (
    <>
      <SectionTitle>{title} · {list.length}</SectionTitle>
      <div className="space-y-2">{sortOccurrences(list).map((o) => <GoalRow key={o.id} o={o} cat={o.categoryId ? cats.get(o.categoryId) : undefined} />)}</div>
    </>
  );
  const learning = refs.filter((r) => r.type === 'learning');
  const project = refs.filter((r) => r.type === 'project');
  const other = refs.filter((r) => r.type !== 'learning' && r.type !== 'project');

  return (
    <Sheet open onClose={onClose} full title={
      <span className="flex items-center gap-1">
        <button className="icon-btn w-9 h-9 -ml-2" aria-label="Previous day" onClick={() => onChange(addDays(date, -1))}><ChevronLeft size={18} /></button>
        {longDate(date)}
        <button className="icon-btn w-9 h-9 disabled:opacity-30" aria-label="Next day" disabled={date >= today} onClick={() => onChange(addDays(date, 1))}><ChevronRight size={18} /></button>
      </span>
    }>
      <div className="grid grid-cols-3 gap-2 mt-2">
        <div className="panel p-3.5"><div className="eyebrow">Rate</div><div className="text-[26px] h-display mt-1.5">{s.rate ?? '–'}{s.rate !== null && <span className="text-[14px] text-muted">%</span>}</div></div>
        <div className="panel p-3.5"><div className="eyebrow">Planned</div><div className="text-[26px] h-display mt-1.5">{s.planned}</div></div>
        <div className="panel p-3.5"><div className="eyebrow">Done</div><div className="text-[26px] h-display mt-1.5">{s.done}</div></div>
      </div>
      {occ.length === 0 && <div className="text-[14px] text-muted mt-6 px-1">No goals were planned for this day.</div>}
      {s.minutes > 0 && <div className="text-[13px] text-muted mt-3 px-1">{fmtMinutes(s.minutes)} logged{s.plannedMinutes ? ` of ${fmtMinutes(s.plannedMinutes)} planned` : ''}</div>}
      {group('Completed', done)}
      {group('Partially done', partial)}
      {group(date >= today ? 'Open' : 'Missed', date >= today ? open : missed)}
      {group('Skipped', skipped)}
      {learning.length > 0 && <><SectionTitle>Learning</SectionTitle><div className="space-y-2">{learning.map((r) => <ReflectionCard key={r.id} r={r} />)}</div></>}
      {project.length > 0 && <><SectionTitle>Project updates</SectionTitle><div className="space-y-2">{project.map((r) => <ReflectionCard key={r.id} r={r} />)}</div></>}
      {other.length > 0 && <><SectionTitle>Reflections</SectionTitle><div className="space-y-2">{other.map((r) => <ReflectionCard key={r.id} r={r} />)}</div></>}
      <button className="btn-ghost w-full mt-6" onClick={() => app.openReflection({ date, type: date === today ? 'daily' : 'general' })}><PenLine size={16} /> Add a reflection for this day</button>
      <div className="h-6" />
    </Sheet>
  );
}
