import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import { getSettings } from '../db/actions';
import { DEFAULT_SETTINGS, type Category, type Settings } from '../db/types';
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
