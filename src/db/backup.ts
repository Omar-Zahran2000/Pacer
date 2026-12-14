import { db, SCHEMA_VERSION, nowIso, type PacerDB } from './db';
import type { Category, Goal, Occurrence, Reflection, Session, Setting } from './types';
import { updateSettings } from './actions';
import { PROMPTS, TYPE_LABEL } from '../lib/reflectionPrompts';

export const BACKUP_APP_ID = 'pacer';

export interface Backup {
  app: typeof BACKUP_APP_ID;
  schemaVersion: number;
  exportedAt: string;
  data: {
    categories: Category[];
    goals: Goal[];
    occurrences: Occurrence[];
    reflections: Reflection[];
    settings: Setting[];
    sessions?: Session[]; // added in schema v2
  };
}

export async function exportBackup(d: PacerDB = db): Promise<Backup> {
  const [categories, goals, occurrences, reflections, settings, sessions] = await Promise.all([
    d.categories.toArray(), d.goals.toArray(), d.occurrences.toArray(), d.reflections.toArray(), d.settings.toArray(), d.sessions.toArray(),
  ]);
  return { app: BACKUP_APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: nowIso(), data: { categories, goals, occurrences, reflections, settings, sessions } };
}

export interface ValidationResult { ok: boolean; error?: string; backup?: Backup; counts?: Record<string, number> }

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const hasIds = (arr: unknown[]) => arr.every((r) => isObj(r) && typeof r.id === 'string' && r.id.length > 0);

/** Validate a parsed backup file before touching the database. */
export function validateBackup(raw: unknown): ValidationResult {
  if (!isObj(raw)) return { ok: false, error: 'This file is not a Pacer backup.' };
  if (raw.app !== BACKUP_APP_ID) return { ok: false, error: 'This file was not created by Pacer.' };
  const v = Number(raw.schemaVersion);
  if (!Number.isInteger(v) || v < 1) return { ok: false, error: 'The backup has no valid version number.' };
  if (v > SCHEMA_VERSION) return { ok: false, error: `This backup comes from a newer version of Pacer (v${v}). Update the app first.` };
  if (!isObj(raw.data)) return { ok: false, error: 'The backup has no data section.' };
  const data = raw.data as Record<string, unknown>;
  const tables = ['categories', 'goals', 'occurrences', 'reflections'] as const;
  const counts: Record<string, number> = {};
  for (const t of tables) {
    const arr = data[t];
    if (!Array.isArray(arr)) return { ok: false, error: `The backup is missing "${t}".` };
    if (!hasIds(arr)) return { ok: false, error: `Some ${t} records are missing an id.` };
    counts[t] = arr.length;
  }
  if (data.settings !== undefined && !Array.isArray(data.settings)) return { ok: false, error: 'Settings in the backup are malformed.' };
  if (data.sessions !== undefined && (!Array.isArray(data.sessions) || !hasIds(data.sessions))) return { ok: false, error: 'Focus sessions in the backup are malformed.' };
  counts.sessions = Array.isArray(data.sessions) ? data.sessions.length : 0;
  const occ = data.occurrences as Occurrence[];
  if (occ.some((o) => typeof o.goalId !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(String(o.date)))) {
    return { ok: false, error: 'Some goal history records are malformed.' };
  }
  return { ok: true, backup: raw as unknown as Backup, counts };
}

/** Remove duplicate ids (and duplicate goal/date occurrences) so a backup cannot create duplicates. */
function dedupe<T extends { id: string }>(rows: T[]): T[] {
  const m = new Map<string, T>();
  for (const r of rows) m.set(r.id, r);
  return [...m.values()];
}
function dedupeOccurrences(rows: Occurrence[]) {
  const m = new Map<string, Occurrence>();
  for (const o of dedupe(rows)) {
    const k = `${o.goalId}|${o.scheduledDate ?? o.date}`;
    const prev = m.get(k);
    if (!prev || (o.updatedAt ?? '') > (prev.updatedAt ?? '')) m.set(k, { ...o, scheduledDate: o.scheduledDate ?? o.date });
  }
  return [...m.values()];
}

/**
 * mode "replace": wipe and restore exactly the backup.
 * mode "merge": add/overwrite by id, keeping records not in the backup.
 */
export async function importBackup(b: Backup, mode: 'replace' | 'merge', d: PacerDB = db) {
  const data = b.data;
  await d.transaction('rw', [d.categories, d.goals, d.occurrences, d.reflections, d.settings, d.sessions], async () => {
    if (mode === 'replace') {
      await Promise.all([d.categories.clear(), d.goals.clear(), d.occurrences.clear(), d.reflections.clear(), d.settings.clear(), d.sessions.clear()]);
    }
    if (data.sessions?.length) await d.sessions.bulkPut(dedupe(data.sessions));
    await d.categories.bulkPut(dedupe(data.categories));
    await d.goals.bulkPut(dedupe(data.goals));
    let occ = dedupeOccurrences(data.occurrences);
    if (mode === 'merge') {
      // don't create a second record for a goal/day that already exists locally
      const existing = await d.occurrences.toArray();
      const keys = new Map(existing.map((o) => [`${o.goalId}|${o.scheduledDate}`, o.id]));
      occ = occ.filter((o) => { const id = keys.get(`${o.goalId}|${o.scheduledDate}`); return !id || id === o.id; });
    }
    await d.occurrences.bulkPut(occ);
    await d.reflections.bulkPut(dedupe(data.reflections).map((r) => ({ ...r, answers: r.answers ?? {}, tags: r.tags ?? [] })));
    if (mode === 'replace' && data.settings?.length) await d.settings.bulkPut(data.settings);
  });
}

export async function markBackedUp(d: PacerDB = db) {
  await updateSettings({ lastBackupAt: nowIso() }, d);
}

export async function wipeAll(d: PacerDB = db) {
  await d.transaction('rw', [d.categories, d.goals, d.occurrences, d.reflections, d.settings, d.sessions], async () => {
    await Promise.all([d.categories.clear(), d.goals.clear(), d.occurrences.clear(), d.reflections.clear(), d.settings.clear(), d.sessions.clear()]);
  });
}

/** Human-readable export of every reflection, newest first. */
export async function reflectionsAsText(d: PacerDB = db) {
  const [refs, cats] = await Promise.all([d.reflections.orderBy('createdAt').reverse().toArray(), d.categories.toArray()]);
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const lines: string[] = ['PACER — REFLECTIONS', `Exported ${new Date().toLocaleString()}`, ''];
  for (const r of refs) {
    lines.push('────────────────────────────────────────');
    lines.push(`${r.date}  ·  ${TYPE_LABEL[r.type]}${r.bookmarked ? '  ·  ★' : ''}`);
    if (r.title) lines.push(r.title.toUpperCase());
    const meta = [r.categoryId && catName.get(r.categoryId), r.goalTitle && `Goal: ${r.goalTitle}`, r.tags.length && r.tags.map((t) => '#' + t).join(' ')].filter(Boolean);
    if (meta.length) lines.push(meta.join('  ·  '));
    lines.push('');
    for (const p of PROMPTS[r.type]) {
      const a = r.answers?.[p.key]?.trim();
      if (a) { lines.push(p.q); lines.push(a); lines.push(''); }
    }
    if (r.body.trim()) { lines.push(r.body.trim()); lines.push(''); }
  }
  return lines.join('\n');
}

export function downloadFile(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Try the native share sheet first (lets iPhone save to Files / iCloud Drive), then fall back to download. */
export async function shareOrDownload(name: string, content: string, type: string) {
  try {
    const file = new File([content], name, { type });
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.canShare && nav.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'cancelled';
  }
  downloadFile(name, content, type);
  return 'downloaded';
}
