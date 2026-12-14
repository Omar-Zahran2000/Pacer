import { createContext, useContext } from 'react';
import type { DateKey, Goal, GoalKind, Occurrence, Reflection, ReflectionType } from '../db/types';

export type Tab = 'today' | 'goals' | 'reflections' | 'insights' | 'history';

export interface GoalFormOpts { goal?: Goal; kind?: GoalKind; date?: DateKey; title?: string }
export interface ReflectionOpts { reflection?: Reflection; type?: ReflectionType; goalId?: string; categoryId?: string; date?: DateKey }

export interface AppApi {
  tab: Tab;
  go: (t: Tab, opts?: { goalsSegment?: 'scheduled' | 'recurring' | 'backlog' }) => void;
  goalsSegment: 'scheduled' | 'recurring' | 'backlog';
  openGoalForm: (o?: GoalFormOpts) => void;
  openGoalActions: (o: Occurrence) => void;
  openReflection: (o?: ReflectionOpts) => void;
  openDay: (d: DateKey) => void;
  openSettings: () => void;
  openTopic: (t: { tag?: string; categoryId?: string; query?: string }) => void;
  toast: (msg: string, undo?: () => void) => void;
  /** Ask how a goal went (finished / partial / time). */
  openLog: (o: { occurrenceId: string; addedMinutes?: number }) => void;
  /** Start (or reopen) a focus session. With an occurrence, starts timing it. */
  openFocus: (o?: Occurrence) => void;
  ask: (o: { title: string; body?: string; confirm?: string; danger?: boolean }) => Promise<boolean>;
}

export const AppCtx = createContext<AppApi>(null as unknown as AppApi);
export const useApp = () => useContext(AppCtx);
