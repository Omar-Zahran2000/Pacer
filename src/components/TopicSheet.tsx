import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { Sheet, SectionTitle } from './ui';
import { db } from '../db/db';
import type { Occurrence, Reflection } from '../db/types';
import { ReflectionCard, reflectionText } from '../screens/Reflections';
import { useCategoryMap, useToday } from '../lib/hooks';
import { relativeDay } from '../lib/dates';
import { answersByRole } from '../lib/reflectionPrompts';
import { goalConsistency } from '../lib/stats';

/** Everything recorded about one topic (tag, category, or word) in one view. */
export function TopicSheet({ topic, onClose }: { topic: { tag?: string; categoryId?: string; query?: string } | null; onClose: () => void }) {
  const cats = useCategoryMap();
  const today = useToday();
  const refs = useLiveQuery(() => db.reflections.orderBy('createdAt').reverse().toArray(), [], [] as Reflection[]);
  const occ = useLiveQuery(() => (topic?.categoryId ? db.occurrences.where('date').belowOrEqual(today).filter((o) => o.categoryId === topic.categoryId).toArray() : []), [topic?.categoryId, today], [] as Occurrence[]);
  const matches = useMemo(() => {
    if (!topic) return [];
    return refs.filter((r) =>
      topic.tag ? r.tags.includes(topic.tag)
        : topic.categoryId ? r.categoryId === topic.categoryId
          : topic.query ? reflectionText(r).toLowerCase().includes(topic.query.toLowerCase()) : false);
  }, [refs, topic]);
  if (!topic) return null;
  const cat = topic.categoryId ? cats.get(topic.categoryId) : undefined;
  const title = topic.tag ? `#${topic.tag}` : cat ? cat.name : `“${topic.query}”`;
  const takeaways = matches.flatMap((r) => answersByRole(r.answers, r.type, 'takeaway').map((t) => ({ t, r })));
  const next = matches.flatMap((r) => answersByRole(r.answers, r.type, 'next').map((t) => ({ t, r })));
  const goals = goalConsistency(occ, today).sort((a, b) => b.planned - a.planned).slice(0, 6);

  return (
    <Sheet open onClose={onClose} full title={title}>
      <div className="text-[13px] text-muted">{matches.length} {matches.length === 1 ? 'reflection' : 'reflections'}{cat ? ` · ${occ.filter((o) => o.status === 'done').length} goals completed` : ''}</div>
      {goals.length > 0 && (
        <>
          <SectionTitle>Goals in this area</SectionTitle>
          <div className="panel p-4 space-y-2">
            {goals.map((g) => <div key={g.goalId} className="flex justify-between text-[14px]"><span className="truncate">{g.title}</span><span className="text-[12px] text-muted">{g.done}/{g.planned} · {g.rate}%</span></div>)}
          </div>
        </>
      )}
      {takeaways.length > 0 && (
        <>
          <SectionTitle>Key takeaways</SectionTitle>
          <div className="panel px-4 py-1">{takeaways.map(({ t, r }, i) => <div key={i} className="py-2.5 border-b last:border-0 hairline"><div className="text-[14px]">{t}</div><div className="text-[11px] text-muted mt-1">{relativeDay(r.date)}</div></div>)}</div>
        </>
      )}
      {next.length > 0 && (
        <>
          <SectionTitle>Next steps recorded</SectionTitle>
          <div className="panel px-4 py-1">{next.map(({ t, r }, i) => <div key={i} className="py-2.5 border-b last:border-0 hairline"><div className="text-[14px]">{t}</div><div className="text-[11px] text-muted mt-1">{relativeDay(r.date)}</div></div>)}</div>
        </>
      )}
      <SectionTitle>All entries</SectionTitle>
      <div className="space-y-2.5">{matches.map((r) => <ReflectionCard key={r.id} r={r} />)}</div>
      {!matches.length && <div className="text-[14px] text-muted px-1">No reflections yet.</div>}
      <div className="h-6" />
    </Sheet>
  );
}
