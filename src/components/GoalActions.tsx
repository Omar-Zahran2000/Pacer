import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Archive, CalendarClock, Check, ChevronRight, Clock, Pencil, PenLine, Play, Repeat, SkipForward, Undo2 } from 'lucide-react';
import { Sheet, CategoryBadge, PriorityMark } from './ui';
import { db } from '../db/db';
import { occurrenceToBacklog, rescheduleOccurrence, skipOccurrence, toggleOccurrence, unskipOccurrence } from '../db/actions';
import type { Occurrence } from '../db/types';
import { useCategoryMap } from '../lib/hooks';
import { addDays, relativeDay, todayKey } from '../lib/dates';
import { describeRecurrence } from '../lib/recurrence';
import { TYPE_LABEL } from '../lib/reflectionPrompts';
import { fmtMinutes } from '../lib/stats';
import { useTimer } from '../lib/hooks';
import { useApp } from './AppContext';

export function GoalActions({ occ, onClose }: { occ: Occurrence | null; onClose: () => void }) {
  const live = useLiveQuery(() => (occ ? db.occurrences.get(occ.id) : undefined), [occ?.id]);
  const goal = useLiveQuery(() => (occ ? db.goals.get(occ.goalId) : undefined), [occ?.goalId]);
  const refs = useLiveQuery(() => (occ ? db.reflections.where('goalId').equals(occ.goalId).reverse().sortBy('createdAt') : []), [occ?.goalId], []);
  const cats = useCategoryMap();
  const { openGoalForm, openReflection, toast, openFocus, openLog } = useApp();
  const { timer } = useTimer();
  const [picking, setPicking] = useState(false);
  const o = live ?? occ;
  if (!o) return null;
  const today = todayKey();
  const close = () => { setPicking(false); onClose(); };

  const Row = ({ icon, label, onClick, sub }: { icon: React.ReactNode; label: string; onClick: () => void; sub?: string }) => (
    <button className="w-full flex items-center gap-4 py-3.5 text-left active:opacity-60" onClick={onClick}>
      <span className="w-10 h-10 rounded-full glass flex items-center justify-center text-muted">{icon}</span>
      <span className="flex-1">
        <span className="block text-[15px]">{label}</span>
        {sub && <span className="block text-[12px] text-muted">{sub}</span>}
      </span>
      <ChevronRight size={16} className="text-muted/60" />
    </button>
  );

  const resched = async (d: string) => {
    const prev = o.date;
    await rescheduleOccurrence(o.id, d);
    toast(`Moved to ${relativeDay(d).toLowerCase()}`, () => rescheduleOccurrence(o.id, prev));
    close();
  };

  return (
    <Sheet open={!!occ} onClose={close}>
      <div className="pt-4">
        <div className="flex items-center gap-2 mb-1.5">
          <CategoryBadge cat={o.categoryId ? cats.get(o.categoryId) : undefined} />
          <PriorityMark p={o.priority} />
        </div>
        <div className={`text-[24px] font-light tracking-tight leading-tight ${o.status === 'done' ? 'line-through decoration-1 text-muted' : ''}`}>{o.title}</div>
        <div className="text-[13px] text-muted mt-1.5 flex items-center gap-1.5">
          {o.recurring && goal?.recurrence ? <><Repeat size={13} /> {describeRecurrence(goal.recurrence)}</> : relativeDay(o.date)}
          {o.status === 'skipped' && ' · skipped'}
          {o.date !== o.scheduledDate && ` · moved from ${relativeDay(o.scheduledDate).toLowerCase()}`}
        </div>
        {(o.plannedMinutes || o.minutesSpent || o.status === 'partial') && (
          <div className="text-[13px] text-muted mt-1 flex items-center gap-1.5">
            <Clock size={13} />
            {o.minutesSpent ? `${fmtMinutes(o.minutesSpent)} logged` : 'No time logged'}
            {o.plannedMinutes ? ` of ${fmtMinutes(o.plannedMinutes)} planned` : ''}
            {o.status === 'partial' && ' · partially done'}
          </div>
        )}
        {goal?.description && <p className="text-[14px] leading-relaxed mt-4 text-fg/80 whitespace-pre-wrap">{goal.description}</p>}
      </div>

      {!picking ? (
        <div className="mt-4 divide-y hairline">
          {o.status !== 'skipped' && o.status !== 'done' && o.date <= todayKey() && (
            <Row icon={<Play size={18} />}
              label={timer?.occurrenceId === o.id ? 'Open focus session' : 'Start focus session'}
              sub={timer && timer.occurrenceId !== o.id ? `Ends the session on “${timer.title}”` : o.plannedMinutes ? `Timer for ${fmtMinutes(o.plannedMinutes)}` : 'Time how long this takes'}
              onClick={() => { openFocus(timer?.occurrenceId === o.id ? undefined : o); close(); }} />
          )}
          {o.status !== 'skipped' && (o.status === 'done'
            ? <Row icon={<Undo2 size={18} />} label="Mark as not done" onClick={async () => { await toggleOccurrence(o.id); close(); }} />
            : <Row icon={<Check size={18} />} label="Mark complete" onClick={async () => { await toggleOccurrence(o.id); close(); }} />)}
          {o.status !== 'skipped' && (
            <Row icon={<Clock size={18} />} label="Log time or partial progress" sub="Finished, partially done, minutes spent"
              onClick={() => { openLog({ occurrenceId: o.id }); close(); }} />
          )}
          <Row icon={<PenLine size={18} />} label="Write a reflection" sub={refs.length ? `${refs.length} linked` : undefined}
            onClick={() => { openReflection({ goalId: o.goalId, categoryId: o.categoryId, type: 'project' }); close(); }} />
          {o.status !== 'done' && <Row icon={<CalendarClock size={18} />} label="Reschedule" onClick={() => setPicking(true)} />}
          {o.status === 'skipped'
            ? <Row icon={<Undo2 size={18} />} label="Restore" onClick={async () => { await unskipOccurrence(o.id); close(); }} />
            : o.status !== 'done' && <Row icon={<SkipForward size={18} />} label="Skip this time" sub="Not counted against your pace"
                onClick={async () => { await skipOccurrence(o.id); toast('Skipped', () => unskipOccurrence(o.id)); close(); }} />}
          {o.status !== 'done' && <Row icon={<Archive size={18} />} label="Move to backlog"
            sub={o.recurring ? 'Skips today and adds a backlog copy' : undefined}
            onClick={async () => { await occurrenceToBacklog(o.id); toast('Moved to backlog'); close(); }} />}
          {goal && !goal.archived && <Row icon={<Pencil size={18} />} label="Edit goal" onClick={() => { openGoalForm({ goal }); close(); }} />}
        </div>
      ) : (
        <div className="mt-5">
          <div className="eyebrow mb-3">Move to</div>
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2, 7].filter((n) => addDays(today, n) !== o.date).slice(0, 3).map((n) => (
              <button key={n} className="btn-ghost h-11 px-3 text-[14px]" onClick={() => resched(addDays(today, n))}>
                {n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === 7 ? 'Next week' : relativeDay(addDays(today, n))}
              </button>
            ))}
          </div>
          <input type="date" className="field mt-3" min={today} onChange={(e) => e.target.value && resched(e.target.value)} />
          <button className="text-[14px] text-muted mt-4" onClick={() => setPicking(false)}>Back</button>
        </div>
      )}

      {refs.length > 0 && !picking && (
        <div className="mt-6">
          <div className="eyebrow mb-2">Reflections on this goal</div>
          {refs.slice(0, 5).map((r) => (
            <button key={r.id} className="w-full text-left panel p-4 mb-2" onClick={() => { openReflection({ reflection: r }); close(); }}>
              <div className="text-[12px] text-muted">{relativeDay(r.date)} · {TYPE_LABEL[r.type]}</div>
              <div className="text-[14px] mt-1 line-clamp-2">{r.title || r.body || Object.values(r.answers)[0]}</div>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
