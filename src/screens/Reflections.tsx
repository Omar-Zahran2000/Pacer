import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Bookmark, BookOpenText, Link2, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { db } from '../db/db';
import type { Reflection, ReflectionType } from '../db/types';
import { useApp } from '../components/AppContext';
import { Empty } from '../components/ui';
import { useCategories, useCategoryMap, useSettings } from '../lib/hooks';
import { PROMPTS, TYPE_LABEL } from '../lib/reflectionPrompts';
import { formatTime, fromKey, monthName, relativeDay } from '../lib/dates';

const TYPES: ReflectionType[] = ['learning', 'project', 'personal', 'daily', 'general'];

export function reflectionText(r: Reflection) {
  return [r.title, r.body, ...Object.values(r.answers ?? {}), r.goalTitle, ...(r.tags ?? []).map((t) => '#' + t)].filter(Boolean).join(' ');
}

export function Reflections() {
  const app = useApp();
  const cats = useCategories();
  const all = useLiveQuery(() => db.reflections.orderBy('createdAt').reverse().toArray(), [], [] as Reflection[]);
  const [q, setQ] = useState('');
  const [type, setType] = useState<ReflectionType | null>(null);
  const [cat, setCat] = useState<string | null>(null);
  const [marked, setMarked] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const filtered = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((r) =>
      (!type || r.type === type) && (!cat || r.categoryId === cat) && (!marked || r.bookmarked) &&
      (!from || r.date >= from) && (!to || r.date <= to) &&
      (!terms.length || terms.every((t) => reflectionText(r).toLowerCase().includes(t))));
  }, [all, q, type, cat, marked, from, to]);

  const groups = useMemo(() => {
    const m = new Map<string, Reflection[]>();
    for (const r of filtered) { const k = r.date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [filtered]);

  const activeFilters = [type, cat, marked || null, from || null, to || null].filter(Boolean).length;

  return (
    <div className="px-5">
      <header className="flex items-end justify-between pt-2">
        <h1 className="text-[34px] h-display">Reflections</h1>
        <button className="icon-btn bg-fg text-bg" aria-label="New reflection" onClick={() => app.openReflection()}><Plus size={22} /></button>
      </header>

      <div className="flex gap-2 mt-5">
        <div className="relative flex-1">
          <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input className="field pl-11 h-12 py-0" placeholder="Search your reflections" value={q} onChange={(e) => setQ(e.target.value)} type="search" />
        </div>
        <button className={`icon-btn w-12 h-12 relative ${showFilters || activeFilters ? 'bg-fg text-bg' : 'glass'}`} onClick={() => setShowFilters(!showFilters)} aria-label="Filters">
          <SlidersHorizontal size={18} />
          {activeFilters > 0 && <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-steel text-[11px] text-white flex items-center justify-center">{activeFilters}</span>}
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 mt-3">
        <button className={`chip ${marked ? 'chip-on' : ''}`} onClick={() => setMarked(!marked)}><Bookmark size={13} /> Saved</button>
        {TYPES.map((t) => <button key={t} className={`chip ${type === t ? 'chip-on' : ''}`} onClick={() => setType(type === t ? null : t)}>{TYPE_LABEL[t]}</button>)}
      </div>

      {showFilters && (
        <div className="panel p-4 mt-3 anim-rise">
          <div className="eyebrow mb-2">Category</div>
          <div className="flex flex-wrap gap-2">
            {cats.map((c) => (
              <button key={c.id} className={`chip ${cat === c.id ? 'chip-on' : ''}`} onClick={() => setCat(cat === c.id ? null : c.id)}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: c.color }} />{c.name}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 mt-4">
            <div><div className="eyebrow mb-2">From</div><input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
            <div><div className="eyebrow mb-2">To</div><input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          </div>
          {activeFilters > 0 && (
            <button className="text-[13px] text-muted mt-4 inline-flex items-center gap-1" onClick={() => { setType(null); setCat(null); setMarked(false); setFrom(''); setTo(''); }}>
              <X size={13} /> Clear filters
            </button>
          )}
        </div>
      )}

      {all.length === 0 ? (
        <Empty icon={<BookOpenText size={28} strokeWidth={1.5} />} title="Your journal starts here"
          body="Capture what you learn, how projects move, and how you see things. Over time this becomes your personal knowledge base."
          action={<button className="btn-primary" onClick={() => app.openReflection()}><Plus size={18} /> Write a reflection</button>} />
      ) : filtered.length === 0 ? (
        <Empty title="No matches" body="Try a different word or clear the filters." />
      ) : (
        groups.map(([month, list]) => {
          const d = fromKey(month + '-01');
          return (
            <div key={month}>
              <div className="eyebrow mt-8 mb-3 px-1">{monthName(d.getMonth())} {d.getFullYear()} · {list.length}</div>
              <div className="space-y-2.5">{list.map((r) => <ReflectionCard key={r.id} r={r} />)}</div>
            </div>
          );
        })
      )}
      <div className="h-8" />
    </div>
  );
}

export function ReflectionCard({ r }: { r: Reflection }) {
  const app = useApp();
  const cats = useCategoryMap();
  const settings = useSettings();
  const cat = r.categoryId ? cats.get(r.categoryId) : undefined;
  const firstAnswer = PROMPTS[r.type].map((p) => r.answers?.[p.key]).find(Boolean);
  const preview = r.body?.trim() || firstAnswer || '';
  return (
    <button className="w-full text-left panel p-4 active:scale-[0.99] transition" onClick={() => app.openReflection({ reflection: r })}>
      <div className="flex items-center gap-2 text-[12px] text-muted">
        {cat && <span className="w-1.5 h-1.5 rounded-full" style={{ background: cat.color }} />}
        <span>{TYPE_LABEL[r.type]}</span>
        <span>·</span>
        <span>{relativeDay(r.date)}, {formatTime(r.createdAt, settings.timeFormat)}</span>
        {r.bookmarked && <Bookmark size={12} fill="currentColor" className="ml-auto text-fg/70" />}
      </div>
      {r.title && <div className="text-[16px] mt-1.5 font-medium">{r.title}</div>}
      {preview && <div className="text-[14px] text-fg/80 mt-1 line-clamp-3 leading-relaxed whitespace-pre-line">{preview}</div>}
      {(r.goalTitle || r.tags.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2.5 text-[12px] text-muted">
          {r.goalTitle && <span className="inline-flex items-center gap-1"><Link2 size={11} />{r.goalTitle}</span>}
          {r.tags.map((t) => <span key={t}>#{t}</span>)}
        </div>
      )}
    </button>
  );
}
