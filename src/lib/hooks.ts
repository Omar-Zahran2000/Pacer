import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import { getSettings, getTimer, timerElapsedMs } from '../db/actions';
import { DEFAULT_SETTINGS, type ActiveTimer, type Category, type Settings } from '../db/types';
import { todayKey } from './dates';

export function useSettings(): Settings {
  return useLiveQuery(() => getSettings(), [], DEFAULT_SETTINGS);
}

export function useCategories(includeArchived = false) {
  const all = useLiveQuery(() => db.categories.orderBy('order').toArray(), [], [] as Category[]);
  return useMemo(() => (includeArchived ? all : all.filter((c) => !c.archived)), [all, includeArchived]);
}

export function useCategoryMap() {
  const all = useCategories(true);
  return useMemo(() => new Map(all.map((c) => [c.id, c])), [all]);
}

/** Today's date key, updating at midnight and when the app returns to the foreground. */
export function useToday() {
  const [k, setK] = useState(todayKey());
  useEffect(() => {
    const tick = () => setK((prev) => (prev === todayKey() ? prev : todayKey()));
    const id = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return k;
}

/** Re-render every minute (for the intraday pace). */
export function useNow(ms = 60_000) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

/** The running focus timer (or null) plus its elapsed time, ticking every second while running. */
export function useTimer() {
  const timer = useLiveQuery(() => getTimer(), [], null as ActiveTimer | null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!timer?.runningSince) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    const vis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [timer?.runningSince]);
  const elapsedMs = timer ? timerElapsedMs(timer, Math.max(now, Date.now())) : 0;
  return { timer, elapsedMs, running: !!timer?.runningSince };
}

export function fmtClock(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}
