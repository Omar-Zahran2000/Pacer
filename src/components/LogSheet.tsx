import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, CircleDashed, Minus, Plus, Timer } from 'lucide-react';
import { Sheet } from './ui';
import { db } from '../db/db';
import { logOccurrence } from '../db/actions';
import { fmtMinutes } from '../lib/stats';
import { useApp } from './AppContext';

export interface LogOpts { occurrenceId: string; addedMinutes?: number }

type Outcome = 'done' | 'partial' | 'planned';

/** How did this goal go? Finished / partially / not yet, plus the time spent. */
export function LogSheet({ opts, onClose }: { opts: LogOpts | null; onClose: () => void }) {
  const o = useLiveQuery(() => (opts ? db.occurrences.get(opts.occurrenceId) : undefined), [opts?.occurrenceId]);
  const { toast, openFocus } = useApp();
  const [outcome, setOutcome] = useState<Outcome>('done');
  const [hours, setHours] = useState(0);
  const [mins, setMins] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!opts) { setReady(false); return; }
    if (!o || ready) return;
    const total = o.minutesSpent ?? 0;
    setHours(Math.floor(total / 60));
    setMins(total % 60);
    // suggest an outcome from the time: met the plan -> finished, some time -> partial
    if (o.status === 'partial' || o.status === 'done') setOutcome(o.status);
    else if (o.plannedMinutes && total > 0 && total < o.plannedMinutes) setOutcome('partial');
    else setOutcome('done');
    setReady(true);
  }, [opts, o, ready]);

  if (!opts || !o) return null;
  const total = hours * 60 + mins;
  const setTotal = (m: number) => { const v = Math.max(0, Math.min(24 * 60, m)); setHours(Math.floor(v / 60)); setMins(v % 60); };
  const pct = o.plannedMinutes ? Math.min(100, Math.round((total / o.plannedMinutes) * 100)) : null;

  async function save() {
    await logOccurrence(o!.id, outcome, total);
    toast(outcome === 'done' ? 'Marked finished' : outcome === 'partial' ? 'Logged as partially done' : 'Time logged');
    onClose();
  }

  const choice = (v: Outcome, icon: React.ReactNode, label: string, sub: string) => (
    <button
      onClick={() => setOutcome(v)} aria-pressed={outcome === v}
      className={`flex-1 rounded-[20px] p-3.5 text-left transition active:scale-[0.97] ${outcome === v ? 'bg-fg text-bg' : 'glass'}`}
    >
      <span className="block">{icon}</span>
      <span className="block text-[14px] font-medium mt-2">{label}</span>
      <span className={`block text-[11px] mt-0.5 ${outcome === v ? 'text-bg/70' : 'text-muted'}`}>{sub}</span>
    </button>
  );

  return (
    <Sheet open onClose={onClose} title="How did it go?" footer={<button className="btn-primary w-full" onClick={save}>Save</button>}>
      <div className="text-[20px] font-light tracking-tight leading-snug">{o.title}</div>
      <div className="text-[13px] text-muted mt-1">
        {o.plannedMinutes ? `Planned ${fmtMinutes(o.plannedMinutes)}` : 'No planned time'}
        {opts.addedMinutes ? ` · this session added ${fmtMinutes(opts.addedMinutes)}` : ''}
      </div>

      <div className="flex gap-2 mt-5">
        {choice('done', <Check size={18} />, 'Finished', 'Counts fully')}
        {choice('partial', <CircleDashed size={18} />, 'Partially', pct !== null ? `Counts ${pct}%` : 'Counts half')}
        {choice('planned', <Timer size={18} />, 'Not yet', 'Just log time')}
      </div>

      <div className="eyebrow mt-7 mb-3 px-1">Time spent</div>
      <div className="flex items-center gap-3">
        <button className="icon-btn glass shrink-0" aria-label="5 minutes less" onClick={() => setTotal(total - 5)}><Minus size={18} /></button>
        <div className="flex-1 flex items-center justify-center gap-2">
          <input aria-label="Hours" type="number" inputMode="numeric" min={0} max={23} className="field w-[76px] text-center text-[22px] font-light px-2"
            value={hours} onChange={(e) => setTotal(Math.max(0, Number(e.target.value) || 0) * 60 + mins)} />
          <span className="text-muted text-[14px]">h</span>
          <input aria-label="Minutes" type="number" inputMode="numeric" min={0} max={59} className="field w-[76px] text-center text-[22px] font-light px-2"
            value={mins} onChange={(e) => setTotal(hours * 60 + Math.min(59, Math.max(0, Number(e.target.value) || 0)))} />
          <span className="text-muted text-[14px]">m</span>
        </div>
        <button className="icon-btn glass shrink-0" aria-label="5 minutes more" onClick={() => setTotal(total + 5)}><Plus size={18} /></button>
      </div>
      <div className="flex flex-wrap gap-2 mt-3 justify-center">
        {o.plannedMinutes ? <button className="chip h-8" onClick={() => setTotal(o.plannedMinutes!)}>All planned ({fmtMinutes(o.plannedMinutes)})</button> : null}
        {[15, 30, 60].map((m) => <button key={m} className="chip h-8" onClick={() => setTotal(total + m)}>+{fmtMinutes(m)}</button>)}
        {total > 0 && <button className="chip h-8" onClick={() => setTotal(0)}>Clear</button>}
      </div>
      {pct !== null && (
        <div className="mt-5 px-1">
          <div className="h-[5px] rounded-full bg-muted/15 overflow-hidden"><div className="h-full rounded-full bg-steel transition-all" style={{ width: `${pct}%` }} /></div>
          <div className="text-[12px] text-muted mt-1.5">{fmtMinutes(total)} of {fmtMinutes(o.plannedMinutes!)} · {pct}%</div>
        </div>
      )}
      {o.status === 'planned' && opts.addedMinutes === undefined && (
        <button className="text-[13px] text-muted mt-6 underline underline-offset-4 px-1" onClick={() => { onClose(); openFocus(o); }}>Start a focus session instead</button>
      )}
      <div className="h-4" />
    </Sheet>
  );
}
