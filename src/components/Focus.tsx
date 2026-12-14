import { useEffect, useRef } from 'react';
import { Pause, Play, Square, X } from 'lucide-react';
import { Ring } from './ui';
import { cancelTimer, endTimer, pauseTimer, resumeTimer } from '../db/actions';
import { fmtClock, useTimer } from '../lib/hooks';
import { fmtMinutes } from '../lib/stats';
import { useApp } from './AppContext';

/** Full-screen focus session: big timer, pause / resume, end. */
export function FocusScreen({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { timer, elapsedMs, running } = useTimer();
  const { openLog, ask, toast } = useApp();
  useWakeLock(open && running);

  if (!open || !timer) return null;
  const planned = timer.plannedMinutes ? timer.plannedMinutes * 60000 : 0;
  const pct = planned ? Math.min(100, (elapsedMs / planned) * 100) : 0;
  const over = planned && elapsedMs >= planned;

  async function end() {
    const r = await endTimer();
    onClose();
    if (r) openLog({ occurrenceId: r.occurrenceId, addedMinutes: r.addedMinutes });
  }
  async function discard() {
    if (await ask({ title: 'Discard this session?', body: 'The time from this session will not be logged.', confirm: 'Discard', danger: true })) {
      await cancelTimer(); toast('Session discarded'); onClose();
    }
  }

  return (
    <div className="absolute inset-0 z-50 bg-bg flex flex-col anim-fade" role="dialog" aria-modal="true" aria-label="Focus session">
      <div className="ambient" />
      <div className="relative flex items-center justify-between px-5 safe-top">
        <button className="text-[14px] text-muted h-11" onClick={discard}>Discard</button>
        <div className="eyebrow">Focus session</div>
        <button className="icon-btn glass" onClick={onClose} aria-label="Minimise"><X size={19} /></button>
      </div>

      <div className="relative flex-1 flex flex-col items-center justify-center px-8 text-center">
        <div className="text-[22px] font-light tracking-tight leading-snug max-w-xs">{timer.title}</div>
        <div className="text-[13px] text-muted mt-1.5">
          {timer.plannedMinutes ? `Planned ${fmtMinutes(timer.plannedMinutes)}` : 'No planned time'}
        </div>
        <div className="mt-10">
          <Ring value={planned ? pct : running ? 100 : 0} size={260} stroke={8}>
            <div className={`text-[56px] h-display tabular-nums ${running ? '' : 'anim-breathe'}`}>{fmtClock(elapsedMs)}</div>
            <div className="text-[13px] text-muted mt-3">
              {!running ? 'Paused' : over ? 'Planned time reached' : planned ? `${fmtMinutes(Math.ceil((planned - elapsedMs) / 60000))} left` : 'Focusing'}
            </div>
          </Ring>
        </div>
      </div>

      <div className="relative px-6 pt-4 flex items-center justify-center gap-5" style={{ paddingBottom: 'max(var(--sab), 20px)' }}>
        <button className="btn-ghost h-16 w-16 px-0 rounded-full" onClick={end} aria-label="End session"><Square size={20} /></button>
        <button className="h-20 w-20 rounded-full bg-fg text-bg flex items-center justify-center active:scale-95 transition"
          onClick={() => (running ? pauseTimer() : resumeTimer())} aria-label={running ? 'Pause' : 'Resume'}>
          {running ? <Pause size={28} /> : <Play size={28} className="ml-1" />}
        </button>
        <div className="w-16 text-[11px] text-muted leading-tight">{running ? 'Tap square to end' : 'Paused'}</div>
      </div>
    </div>
  );
}

/** Small bar above the tabs while a session runs and the focus screen is closed. */
export function TimerPill({ onOpen }: { onOpen: () => void }) {
  const { timer, elapsedMs, running } = useTimer();
  if (!timer) return null;
  return (
    <div className="px-4 pb-2">
      <div className="glass rounded-pill h-12 flex items-center pl-4 pr-1.5 gap-3 shadow-lg anim-rise">
        <span className={`w-2 h-2 rounded-full bg-steel ${running ? 'anim-breathe' : ''}`} />
        <button className="flex-1 min-w-0 text-left" onClick={onOpen}>
          <span className="block text-[13px] truncate">{timer.title}</span>
        </button>
        <span className="text-[14px] tabular-nums text-muted">{fmtClock(elapsedMs)}</span>
        <button className="icon-btn w-9 h-9 bg-fg text-bg" onClick={() => (running ? pauseTimer() : resumeTimer())} aria-label={running ? 'Pause' : 'Resume'}>
          {running ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
        </button>
      </div>
    </div>
  );
}

/** Keep the screen on during a running session, where the browser allows it. */
function useWakeLock(active: boolean) {
  const lock = useRef<{ release: () => Promise<void> } | null>(null);
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (!active || !nav.wakeLock) return;
    let cancelled = false;
    const get = () => nav.wakeLock!.request('screen').then((l) => { if (cancelled) l.release(); else lock.current = l; }).catch(() => undefined);
    get();
    const vis = () => document.visibilityState === 'visible' && get();
    document.addEventListener('visibilitychange', vis);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', vis); lock.current?.release().catch(() => undefined); lock.current = null; };
  }, [active]);
}
