import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, BookOpenText, CalendarDays, CircleDot, Target, X } from 'lucide-react';
import { AppCtx, type AppApi, type GoalFormOpts, type ReflectionOpts, type Tab } from './components/AppContext';
import { GoalForm } from './components/GoalForm';
import { GoalActions } from './components/GoalActions';
import { ReflectionEditor } from './components/ReflectionEditor';
import { DaySheet } from './components/DaySheet';
import { TopicSheet } from './components/TopicSheet';
import { Sheet } from './components/ui';
import { Today } from './screens/Today';
import { Goals } from './screens/Goals';
import { Reflections } from './screens/Reflections';
import { Insights } from './screens/Insights';
import { History } from './screens/History';
import { SettingsSheet } from './screens/Settings';
import { LogSheet, type LogOpts } from './components/LogSheet';
import { FocusScreen, TimerPill } from './components/Focus';
import { startTimer, timerElapsedMs } from './db/actions';
import { useSettings, useTimer, useToday } from './lib/hooks';
import { reconcileAll } from './db/actions';
import { collectDueReminders, showSystemNotification, type DueReminder } from './lib/reminders';
import type { Occurrence } from './db/types';

const TABS: Array<{ id: Tab; label: string; icon: typeof Target }> = [
  { id: 'today', label: 'Today', icon: CircleDot },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'reflections', label: 'Reflect', icon: BookOpenText },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
  { id: 'history', label: 'History', icon: CalendarDays },
];

export default function App({ updateAvailable, onUpdate }: { updateAvailable?: boolean; onUpdate?: () => void }) {
  const settings = useSettings();
  const today = useToday();
  const [tab, setTab] = useState<Tab>('today');
  const [goalsSegment, setGoalsSegment] = useState<AppApi['goalsSegment']>('scheduled');
  const [goalForm, setGoalForm] = useState<GoalFormOpts | null>(null);
  const [actionsFor, setActionsFor] = useState<Occurrence | null>(null);
  const [reflection, setReflection] = useState<ReflectionOpts | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [topic, setTopic] = useState<{ tag?: string; categoryId?: string; query?: string } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toastState, setToast] = useState<{ msg: string; undo?: () => void; id: number } | null>(null);
  const [dialog, setDialog] = useState<{ title: string; body?: string; confirm?: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const [reminders, setReminders] = useState<DueReminder[]>([]);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [logFor, setLogFor] = useState<LogOpts | null>(null);
  const [focusOpen, setFocusOpen] = useState(false);
  const { timer, elapsedMs } = useTimer();
  const announced = useRef<string | null>(null);

  // Let you know once when a session reaches its planned time (while the app is open).
  useEffect(() => {
    if (!timer?.plannedMinutes || !timer.runningSince) return;
    if (announced.current === timer.startedAt) return;
    if (elapsedMs >= timer.plannedMinutes * 60000) {
      announced.current = timer.startedAt;
      navigator.vibrate?.([120, 80, 120]);
      setToast({ msg: `Planned time reached: ${timer.title}`, id: Date.now() });
    }
  }, [timer, elapsedMs]);
  // A session that was already past its plan when the app opened shouldn't buzz.
  useEffect(() => {
    if (timer?.plannedMinutes && timerElapsedMs(timer) >= timer.plannedMinutes * 60000) announced.current = timer.startedAt;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer?.startedAt]);
  const scroller = useRef<HTMLDivElement>(null);

  // Theme
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101820' : '#F0F5F7');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme]);

  // Recurring goals are generated when the app opens / returns, not in the background.
  useEffect(() => { reconcileAll(today); }, [today]);

  // Reminders: checked on open, when returning to the app, and every minute while open.
  useEffect(() => {
    const check = async () => {
      const due = await collectDueReminders();
      const inApp = due.filter((r) => !showSystemNotification(r));
      if (inApp.length) setReminders((cur) => [...cur.filter((c) => !inApp.some((x) => x.key === c.key)), ...inApp]);
    };
    check();
    const id = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', check); };
  }, []);

  useEffect(() => {
    const on = () => setOffline(false), off = () => setOffline(true);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const toast = useCallback((msg: string, undo?: () => void) => setToast({ msg, undo, id: Date.now() }), []);
  useEffect(() => {
    if (!toastState) return;
    const t = setTimeout(() => setToast(null), toastState.undo ? 4500 : 2200);
    return () => clearTimeout(t);
  }, [toastState]);

  const api = useMemo<AppApi>(() => ({
    tab, goalsSegment,
    go: (t, opts) => {
      if (opts?.goalsSegment) setGoalsSegment(opts.goalsSegment);
      setTab(t);
      scroller.current?.scrollTo({ top: 0 });
    },
    openGoalForm: (o) => setGoalForm(o ?? {}),
    openGoalActions: (o) => setActionsFor(o),
    openReflection: (o) => setReflection(o ?? {}),
    openDay: (d) => setDay(d),
    openSettings: () => setSettingsOpen(true),
    openTopic: (t) => setTopic(t),
    toast,
    openLog: (o) => setLogFor(o),
    openFocus: async (o) => { if (o) await startTimer(o.id); setFocusOpen(true); },
    ask: (o) => new Promise<boolean>((resolve) => setDialog({ ...o, resolve })),
  }), [tab, goalsSegment, toast]);

  const closeDialog = (v: boolean) => { dialog?.resolve(v); setDialog(null); };
  const reminderAction = (r: DueReminder) => {
    setReminders((x) => x.filter((y) => y.key !== r.key));
    if (r.key === 'goals') api.go('today');
    if (r.key === 'reflection') api.openReflection({ type: 'daily' });
    if (r.key === 'backup') setSettingsOpen(true);
  };

  return (
    <AppCtx.Provider value={api}>
      <div className="relative h-full w-full overflow-hidden">
      <div className="ambient" />
      <div className="status-scrim" />
      <div className="relative z-10 mx-auto max-w-lg h-full flex flex-col">
        {offline && <div className="safe-top text-center text-[11px] text-muted pb-1">Offline · everything still works</div>}
        <main ref={scroller} className={`flex-1 overflow-y-auto no-scrollbar ${offline ? '' : 'safe-top'}`}>
          {reminders.length > 0 && (
            <div className="px-5 pt-2 space-y-2">
              {reminders.map((r) => (
                <div key={r.key} className="panel flex items-center gap-3 px-4 py-3 anim-rise">
                  <button className="flex-1 text-left text-[14px]" onClick={() => reminderAction(r)}>{r.message}</button>
                  <button className="text-muted" aria-label="Dismiss" onClick={() => setReminders((x) => x.filter((y) => y.key !== r.key))}><X size={16} /></button>
                </div>
              ))}
            </div>
          )}
          {updateAvailable && (
            <div className="px-5 pt-2">
              <button className="panel w-full px-4 py-3 text-[14px] text-left" onClick={onUpdate}>A new version of Pacer is ready. <span className="underline underline-offset-4">Update now</span></button>
            </div>
          )}
          <div key={tab} className="anim-fade pb-6">
            {tab === 'today' && <Today />}
            {tab === 'goals' && <Goals />}
            {tab === 'reflections' && <Reflections />}
            {tab === 'insights' && <Insights />}
            {tab === 'history' && <History />}
          </div>
        </main>

        {/* in normal layout flow, not position:fixed, so iOS viewport bugs can't move it */}
        <nav className="relative z-40 shrink-0" aria-label="Main" style={{ paddingBottom: 'max(calc(var(--sab) - 14px), 8px)' }}>
          {!focusOpen && <TimerPill onOpen={() => setFocusOpen(true)} />}
          <div className="px-4">
            <div className="glass rounded-[28px] h-[68px] flex items-stretch px-1.5 shadow-[0_10px_40px_-10px_rgb(16_24_32/0.35)]">
              {TABS.map((t) => {
                const on = tab === t.id;
                const I = t.icon;
                return (
                  <button key={t.id} onClick={() => api.go(t.id)} aria-current={on ? 'page' : undefined}
                    className="flex-1 flex flex-col items-center justify-center gap-1 transition active:scale-90">
                    <span className={`flex items-center justify-center w-12 h-8 rounded-pill transition ${on ? 'bg-fg text-bg' : 'text-muted'}`}><I size={19} strokeWidth={on ? 2 : 1.75} /></span>
                    <span className={`text-[10px] tracking-wide ${on ? 'text-fg font-medium' : 'text-muted'}`}>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>
      </div>

      <GoalForm open={!!goalForm} opts={goalForm ?? {}} onClose={() => setGoalForm(null)} />
      <GoalActions occ={actionsFor} onClose={() => setActionsFor(null)} />
      <DaySheet date={day} onClose={() => setDay(null)} onChange={setDay} />
      <TopicSheet topic={topic} onClose={() => setTopic(null)} />
      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ReflectionEditor open={!!reflection} opts={reflection ?? {}} onClose={() => setReflection(null)} />
      <FocusScreen open={focusOpen} onClose={() => setFocusOpen(false)} />
      <LogSheet opts={logFor} onClose={() => setLogFor(null)} />

      <Sheet open={!!dialog} onClose={() => closeDialog(false)}>
        {dialog && (
          <div className="pt-5 pb-2">
            <div className="text-[20px] font-light tracking-tight">{dialog.title}</div>
            {dialog.body && <p className="text-[14px] text-muted mt-2 leading-relaxed">{dialog.body}</p>}
            <div className="flex gap-3 mt-6">
              <button className="btn-ghost flex-1" onClick={() => closeDialog(false)}>Cancel</button>
              <button className={`${dialog.danger ? 'btn-danger' : 'btn-primary'} flex-1`} onClick={() => closeDialog(true)}>{dialog.confirm ?? 'OK'}</button>
            </div>
          </div>
        )}
      </Sheet>

      {toastState && (
        <div key={toastState.id} className="absolute z-[60] inset-x-0 flex justify-center px-4 pointer-events-none" style={{ bottom: `calc(var(--sab) + ${timer ? 140 : 90}px)` }}>
          <div className="anim-rise pointer-events-auto rounded-pill bg-fg text-bg text-[14px] pl-5 pr-2 h-11 flex items-center gap-3 shadow-xl whitespace-nowrap max-w-full">
            {toastState.msg}
            {toastState.undo ? (
              <button className="h-8 px-3 rounded-pill bg-bg/15 font-medium" onClick={() => { toastState.undo!(); setToast(null); }}>Undo</button>
            ) : <span className="w-3" />}
          </div>
        </div>
      )}
      </div>
    </AppCtx.Provider>
  );
}
