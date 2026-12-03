import Dexie, { type Table } from 'dexie';
import type { Category, Goal, Occurrence, Reflection, Setting } from './types';

export const DB_NAME = 'pacer';
/** Bump when the schema changes, and add a matching .version() block below. */
export const SCHEMA_VERSION = 1;

export class PacerDB extends Dexie {
  categories!: Table<Category, string>;
  goals!: Table<Goal, string>;
  occurrences!: Table<Occurrence, string>;
  reflections!: Table<Reflection, string>;
  settings!: Table<Setting, string>;

  constructor(name = DB_NAME) {
    super(name);
    // Version 1. Future migrations: add this.version(2).stores({...}).upgrade(tx => ...)
    // Never edit an existing version block; always add a new one so existing data is migrated, not destroyed.
    this.version(1).stores({
      categories: 'id, order',
      goals: 'id, kind, date, categoryId, archived, updatedAt',
      occurrences: 'id, goalId, date, scheduledDate, status, [goalId+scheduledDate], [date+status]',
      reflections: 'id, type, date, categoryId, goalId, bookmarked, *tags, createdAt',
      settings: 'key',
    });
  }
}

export const db = new PacerDB();

export const uid = () =>
  (globalThis.crypto && 'randomUUID' in globalThis.crypto)
    ? globalThis.crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export const nowIso = () => new Date().toISOString();
