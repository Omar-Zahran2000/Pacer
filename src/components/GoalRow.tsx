import { useState } from 'react';
import { Check, MessageSquareText, Repeat } from 'lucide-react';
import type { Category, Occurrence } from '../db/types';
import { toggleOccurrence } from '../db/actions';
import { PriorityMark } from './ui';
import { useApp } from './AppContext';

export function GoalRow({ o, cat, reflections = 0, readOnly }: { o: Occurrence; cat?: Category; reflections?: number; readOnly?: boolean }) {
  const { openGoalActions } = useApp();
  const [pop, setPop] = useState(false);
  const done = o.status === 'done';
  const skipped = o.status === 'skipped';
  const color = cat?.color ?? '#7394AC';

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (readOnly || skipped) return openGoalActions(o);
    if (!done) { setPop(true); setTimeout(() => setPop(false), 320); navigator.vibrate?.(8); }
    await toggleOccurrence(o.id);
  };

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
          style={done ? { background: color } : { border: `1.5px solid ${color}` }}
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
          {reflections > 0 && <span className="inline-flex items-center gap-0.5"><MessageSquareText size={11} />{reflections}</span>}
        </div>
      </div>
      <PriorityMark p={o.priority} />
    </div>
  );
}

/** Sort by priority then creation; skipped sink to the end. Done items stay put so the list doesn't jump. */
const PRI = { high: 0, medium: 1, low: 2, none: 3 } as const;
export function sortOccurrences(list: Occurrence[]) {
  const rank = (o: Occurrence) => (o.status === 'skipped' ? 1 : 0);
  return [...list].sort((a, b) => rank(a) - rank(b) || PRI[a.priority] - PRI[b.priority] || a.createdAt.localeCompare(b.createdAt));
}
