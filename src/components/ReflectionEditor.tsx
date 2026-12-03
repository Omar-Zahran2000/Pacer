import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bookmark, ChevronDown, Link2, Trash2, X } from 'lucide-react';
import { Sheet, CategoryChips, Field } from './ui';
import { db } from '../db/db';
import { deleteReflection, saveReflection } from '../db/actions';
import type { ReflectionType } from '../db/types';
import { useCategories } from '../lib/hooks';
import { PROMPTS, TYPE_LABEL, TYPE_HINT } from '../lib/reflectionPrompts';
import { formatTime, relativeDay, todayKey } from '../lib/dates';
import { useApp, type ReflectionOpts } from './AppContext';
import { useSettings } from '../lib/hooks';

const TYPES: ReflectionType[] = ['learning', 'project', 'personal', 'daily', 'general'];

interface Draft {
  type: ReflectionType; title: string; body: string; answers: Record<string, string>;
  categoryId?: string; goalId?: string; tags: string[]; bookmarked: boolean; date: string;
}

const draftKey = (id?: string) => `pacer:draft:${id ?? 'new'}`;
function readDraft(id?: string): Draft | null {
  try { const s = localStorage.getItem(draftKey(id)); return s ? JSON.parse(s) : null; } catch { return null; }
}
function writeDraft(id: string | undefined, d: Draft | null) {
  try { if (d) localStorage.setItem(draftKey(id), JSON.stringify(d)); else localStorage.removeItem(draftKey(id)); } catch { /* storage unavailable */ }
}

export function ReflectionEditor({ open, opts, onClose }: { open: boolean; opts: ReflectionOpts; onClose: () => void }) {
  const cats = useCategories();
  const settings = useSettings();
  const { toast, ask } = useApp();
  const existing = opts.reflection;
  const [d, setD] = useState<Draft | null>(null);
  const [restored, setRestored] = useState(false);
  const [guided, setGuided] = useState(true);
  const [tagInput, setTagInput] = useState('');
  const [pickGoal, setPickGoal] = useState(false);
  const loaded = useRef(false);

  const goals = useLiveQuery(() => db.goals.filter((g) => !g.archived).toArray(), [], []);
  const goalTitle = useMemo(() => goals.find((g) => g.id === d?.goalId)?.title ?? existing?.goalTitle, [goals, d?.goalId, existing]);

  useEffect(() => {
    if (!open) { loaded.current = false; return; }
    const base: Draft = existing
      ? { type: existing.type, title: existing.title ?? '', body: existing.body, answers: { ...existing.answers }, categoryId: existing.categoryId, goalId: existing.goalId, tags: [...existing.tags], bookmarked: existing.bookmarked, date: existing.date }
      : { type: opts.type ?? 'general', title: '', body: '', answers: {}, categoryId: opts.categoryId, goalId: opts.goalId, tags: [], bookmarked: false, date: opts.date ?? todayKey() };
    const saved = readDraft(existing?.id);
    // restore an unsaved new-entry draft only when opened without a specific context
    const useSaved = saved && (existing ? saved : !opts.goalId && !opts.type);
    setD(useSaved ? saved : base);
    setRestored(!!useSaved && hasContent(saved));
    setGuided(true);
    loaded.current = true;
  }, [open, existing, opts]);

  // autosave draft locally on every change
  useEffect(() => { if (open && loaded.current && d) writeDraft(existing?.id, hasContent(d) ? d : null); }, [d, open, existing?.id]);

  if (!open || !d) return null;
  const set = (p: Partial<Draft>) => setD({ ...d, ...p });
  const prompts = PROMPTS[d.type];

  async function save() {
    if (!d || !hasContent(d)) return;
    const answers = Object.fromEntries(Object.entries(d.answers).filter(([, v]) => v.trim()));
    await saveReflection({ id: existing?.id, ...d, title: d.title.trim() || undefined, body: d.body, answers, goalTitle: undefined });
    writeDraft(existing?.id, null);
    toast(existing ? 'Reflection updated' : 'Reflection saved');
    onClose();
  }
  async function remove() {
    if (!existing) { writeDraft(undefined, null); onClose(); return; }
    if (!(await ask({ title: 'Delete reflection?', body: 'This entry will be removed permanently.', confirm: 'Delete', danger: true }))) return;
    await deleteReflection(existing.id);
    writeDraft(existing.id, null);
    toast('Reflection deleted');
    onClose();
  }
  function addTag() {
    const t = tagInput.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-');
    if (t && !d!.tags.includes(t)) set({ tags: [...d!.tags, t] });
    setTagInput('');
  }

  return (
    <Sheet
      open={open} onClose={onClose} full
      title={
        <span className="flex items-center gap-2">
          {existing ? 'Edit reflection' : 'New reflection'}
          <span className="text-[12px] text-muted font-normal">{relativeDay(d.date)}{existing && ` · ${formatTime(existing.createdAt, settings.timeFormat)}`}</span>
        </span>
      }
      footer={
        <div className="flex gap-3">
          <button className="btn-ghost w-12 px-0" aria-label="Bookmark" aria-pressed={d.bookmarked} onClick={() => set({ bookmarked: !d.bookmarked })}>
            <Bookmark size={18} fill={d.bookmarked ? 'currentColor' : 'none'} />
          </button>
          {(existing || hasContent(d)) && <button className="btn-ghost w-12 px-0 text-[#C46A60]" aria-label={existing ? 'Delete' : 'Discard draft'} onClick={remove}><Trash2 size={18} /></button>}
          <button className="btn-primary flex-1 disabled:opacity-40" disabled={!hasContent(d)} onClick={save}>Save</button>
        </div>
      }
    >
      {restored && <div className="text-[12px] text-muted mb-2">Unsaved draft restored.</div>}
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 py-1">
        {TYPES.map((t) => (
          <button key={t} className={`chip ${d.type === t ? 'chip-on' : ''}`} onClick={() => set({ type: t })}>{TYPE_LABEL[t]}</button>
        ))}
      </div>
      <div className="text-[12px] text-muted mt-2 px-1">{TYPE_HINT[d.type]}</div>

      <input
        className="w-full bg-transparent text-[22px] font-light tracking-tight outline-none pt-5 pb-2 placeholder:text-muted/60"
        placeholder="Title (optional)" value={d.title} onChange={(e) => set({ title: e.target.value })}
      />

      {prompts.length > 0 && (
        <div className="mt-2">
          <button className="flex items-center gap-1.5 text-[13px] text-muted py-1" onClick={() => setGuided(!guided)}>
            <ChevronDown size={15} className={`transition ${guided ? '' : '-rotate-90'}`} /> Guiding questions (optional)
          </button>
          {guided && prompts.map((p) => (
            <div key={p.key} className="mt-3">
              <div className="text-[14px] font-medium mb-1.5 px-1">{p.q}</div>
              <textarea
                rows={2} className="field text-[15px] leading-relaxed"
                value={d.answers[p.key] ?? ''} onChange={(e) => set({ answers: { ...d.answers, [p.key]: e.target.value } })}
                onInput={autoGrow}
              />
            </div>
          ))}
        </div>
      )}

      <div className="mt-4">
        {prompts.length > 0 && <div className="text-[14px] font-medium mb-1.5 px-1">Free writing</div>}
        <textarea
          rows={prompts.length ? 4 : 9} className="field text-[15px] leading-relaxed"
          placeholder="Write freely…" value={d.body} onChange={(e) => set({ body: e.target.value })} onInput={autoGrow}
        />
      </div>

      <Field label="Category"><CategoryChips categories={cats} value={d.categoryId} onChange={(v) => set({ categoryId: v })} /></Field>

      <Field label="Linked goal">
        {d.goalId && goalTitle ? (
          <span className="pill h-10 px-4 text-[14px]"><Link2 size={14} />{goalTitle}
            <button aria-label="Unlink goal" onClick={(e) => { e.preventDefault(); set({ goalId: undefined }); }}><X size={14} /></button>
          </span>
        ) : !pickGoal ? (
          <button className="chip" onClick={(e) => { e.preventDefault(); setPickGoal(true); }}><Link2 size={14} /> Link to a goal</button>
        ) : (
          <select className="field" defaultValue="" onChange={(e) => { const g = goals.find((x) => x.id === e.target.value); set({ goalId: g?.id, categoryId: d.categoryId ?? g?.categoryId }); setPickGoal(false); }}>
            <option value="" disabled>Choose a goal</option>
            {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        )}
      </Field>

      <Field label="Tags">
        <div className="flex flex-wrap gap-2 mb-2">
          {d.tags.map((t) => (
            <button key={t} className="chip" onClick={(e) => { e.preventDefault(); set({ tags: d.tags.filter((x) => x !== t) }); }}>#{t} <X size={12} /></button>
          ))}
        </div>
        <input
          className="field" placeholder="Add a tag and press return" value={tagInput} enterKeyHint="done"
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }}
          onBlur={addTag}
        />
      </Field>

      <Field label="Date">
        <input type="date" className="field" value={d.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
      </Field>
      <div className="h-6" />
    </Sheet>
  );
}

function hasContent(d: Draft | null) {
  if (!d) return false;
  return !!(d.body.trim() || d.title.trim() || Object.values(d.answers).some((v) => v.trim()));
}
function autoGrow(e: React.FormEvent<HTMLTextAreaElement>) {
  const el = e.currentTarget;
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 2 + 'px';
}
