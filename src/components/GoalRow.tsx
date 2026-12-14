import { useState } from 'react';
import { Check, MessageSquareText, Play, Repeat } from 'lucide-react';
import type { Category, Occurrence } from '../db/types';
import { toggleOccurrence } from '../db/actions';
import { PriorityMark } from './ui';
import { fmtMinutes } from '../lib/stats';
import { fmtClock, useTimer } from '../lib/hooks';
import { useApp } from './AppContext';

export function GoalRow({ o, cat, reflections = 0, readOnly }: { o: Occurrence; cat?: Category; reflections?: number; readOnly?: boolean }) {
  const { openGoalActions, openLog, openFocus } = useApp();
  const { timer, elapsedMs, running } = useTimer();
  const [pop, setPop] = useState(false);
  const done = o.status === 'done';
  const partial = o.status === 'partial';
  const skipped = o.status === 'skipped';
  const color = cat?.color ?? '#7394AC';
  const timing = timer?.occurrenceId === o.id;
  const timed = !!(o.plannedMinutes || o.minutesSpent);

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (readOnly || skipped) return openGoalActions(o);
    // Goals with time (or partial ones) ask how it went; plain goals tick instantly.
    if (!done && (timed || partial || timing)) return openLog({ occurrenceId: o.id });
    if (!done) { setPop(true); setTimeout(() => setPop(false), 320); navigator.vibrate?.(8); }
    await toggleOccurrence(o.id);
  };
  const timeText = timing
    ? fmtClock(elapsedMs)
    : o.minutesSpent && o.plannedMinutes ? `${fmtMinutes(o.minutesSpent)} / ${fmtMinutes(o.plannedMinutes)}`
      : o.minutesSpent ? fmtMinutes(o.minutesSpent)
        : o.plannedMinutes ? fmtMinutes(o.plannedMinutes) : null;

  return (
    <div
      className={`flex items-center gap-3.5 px-4 py-3.5 rounded-[22px] glass transition active:scale-[0.99] ${skipped ? 'opacity-50' : ''}`}
      onClick={() => openGoalActions(o)} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && openGoalActions(o)}
    >
      <button
        onClick={toggle} aria-label={done ? `Mark ${o.title} not done` : `Complete ${o.title}`} aria-pressed={done}
        className={`relative shrink-0 w-11 h-11 -m-1.5 flex items-center justify-center ${pop ? 'anim-pop' : ''}`}
      >
        <span
          className="w-7 h-7 rounded-full flex items-center justify-center transition-all duration-300"
          style={done ? { background: color } : partial
            ? { border: `1.5px solid ${color}`, background: `linear-gradient(90deg, ${color} 50%, transparent 50%)` }
            : { border: `1.5px solid ${color}` }}
        >
          {done && <Check size={15} strokeWidth={3} className="text-white" />}
        </span>
      </button>
      <div className="flex-1 min-w-0">
        <div className={`text-[15px] leading-snug truncate transition ${done ? 'line-through decoration-1 text-muted' : ''}`}>{o.title}</div>
        <div className="flex items-center gap-2 mt-0.5 text-[12px] text-muted">
          {cat && <span className="truncate">{cat.name}</span>}
          {o.recurring && <Repeat size={11} aria-label="Recurring" />}
          {skipped && <span>Skipped</span>}
          {partial && <span>Partial</span>}
          {timeText && <span className={`tabular-nums ${timing ? 'text-fg' : ''}`}>{timing && <span className={`inline-block w-1.5 h-1.5 rounded-full bg-steel mr-1 align-middle ${running ? 'anim-breathe' : ''}`} />}{timeText}</span>}
          {reflections > 0 && <span className="inline-flex items-center gap-0.5"><MessageSquareText size={11} />{reflections}</span>}
        </div>
      </div>
      <PriorityMark p={o.priority} />
      {!readOnly && !done && !skipped && o.plannedMinutes && !timing && (
        <button className="icon-btn w-9 h-9 -mr-1 glass text-fg/80" aria-label={`Start focus session for ${o.title}`}
          onClick={(e) => { e.stopPropagation(); openFocus(o); }}><Play size={14} className="ml-0.5" /></button>
      )}
    </div>
  );
}

/** Sort by priority then creation; skipped sink to the end. Done items stay put so the list doesn't jump. */
const PRI = { high: 0, medium: 1, low: 2, none: 3 } as const;
export function sortOccurrences(list: Occurrence[]) {
  const rank = (o: Occurrence) => (o.status === 'skipped' ? 1 : 0);
  return [...list].sort((a, b) => rank(a) - rank(b) || PRI[a.priority] - PRI[b.priority] || a.createdAt.localeCompare(b.createdAt));
}
