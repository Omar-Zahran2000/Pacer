// Core data model for Pacer. All records use stable string ids and ISO timestamps.
// Dates without time are stored as local "YYYY-MM-DD" strings (DateKey).

export type DateKey = string;
export type Priority = 'none' | 'low' | 'medium' | 'high';

export interface Category {
  id: string;
  name: string;
  color: string; // hex
  icon: string;  // lucide icon name (see lib/icons.ts)
  order: number;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RecurrenceKind = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'interval';

export interface Recurrence {
  kind: RecurrenceKind;
  weekdays?: number[];   // 0=Sun..6=Sat, for 'weekdays' and 'weekly'
  timesPerWeek?: number; // optional flexible target, e.g. exercise 3x/week (informational)
  dayOfMonth?: number;   // for 'monthly' (1..31; clamps to month end)
  interval?: number;     // for 'interval': every N days
  startDate: DateKey;
  endDate?: DateKey;
}

export type GoalKind = 'one-time' | 'recurring' | 'backlog';

export interface Goal {
  id: string;
  kind: GoalKind;
  title: string;
  description?: string;
  categoryId?: string;
  priority: Priority;
  date?: DateKey;            // one-time goals
  recurrence?: Recurrence;   // recurring goals
  plannedMinutes?: number;   // optional time the goal should take (e.g. 50, 90)
  archived?: boolean;        // recurring goal stopped / deleted (history kept)
  syncedThrough?: DateKey;   // recurring: occurrences generated up to this date
  createdAt: string;
  updatedAt: string;
}

export type OccurrenceStatus = 'planned' | 'done' | 'partial' | 'skipped';

// One scheduled instance of a goal on a day. Holds a snapshot of the goal's
// title/category/priority so history stays accurate after edits or deletion.
export interface Occurrence {
  id: string;
  goalId: string;
  scheduledDate: DateKey; // date the rule (or the one-time goal) originally produced
  date: DateKey;          // date it currently sits on (differs after a reschedule)
  status: OccurrenceStatus;
  completedAt?: string;
  title: string;
  categoryId?: string;
  priority: Priority;
  plannedMinutes?: number; // snapshot of the goal's planned time
  minutesSpent?: number;   // time logged on this day (timer + manual)
  recurring: boolean;
  createdAt: string;
  updatedAt: string;
}

/** One focus-timer session (a run of work, possibly with pauses) on an occurrence. */
export interface Session {
  id: string;
  occurrenceId: string;
  goalId: string;
  date: DateKey;
  title: string;        // snapshot
  startedAt: string;
  endedAt: string;
  seconds: number;      // focused time, pauses excluded
}

/** The running focus timer, persisted so it survives closing the app. */
export interface ActiveTimer {
  occurrenceId: string;
  goalId: string;
  title: string;
  plannedMinutes?: number;
  startedAt: string;          // when the session began
  runningSince?: string;      // set while running; undefined while paused
  accumulatedMs: number;      // time banked before the current run
}

export type ReflectionType = 'learning' | 'project' | 'personal' | 'daily' | 'general';

export interface Reflection {
  id: string;
  type: ReflectionType;
  title?: string;
  body: string;
  answers: Record<string, string>; // prompt key -> answer
  categoryId?: string;
  goalId?: string;
  goalTitle?: string; // snapshot
  tags: string[];
  bookmarked: boolean;
  date: DateKey;
  createdAt: string;
  updatedAt: string;
}

export interface Setting {
  key: string;
  value: unknown;
}

export interface Settings {
  weekStart: 0 | 1;
  dateFormat: 'us' | 'eu' | 'iso';
  timeFormat: '12' | '24';
  defaultCategoryId?: string;
  paceTarget: number;        // % completion considered "on pace"
  dayStartHour: number;      // for intraday pace
  dayEndHour: number;
  theme: 'light' | 'dark' | 'system';
  goalReminder?: string;     // "HH:MM"
  reflectionReminder?: string;
  backupReminderDays: number; // 0 = off
  lastBackupAt?: string;
  lastReminderShown?: Record<string, DateKey>;
  onboarded?: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  weekStart: 1,
  dateFormat: 'us',
  timeFormat: '12',
  paceTarget: 80,
  dayStartHour: 7,
  dayEndHour: 22,
  theme: 'system',
  backupReminderDays: 14,
};
