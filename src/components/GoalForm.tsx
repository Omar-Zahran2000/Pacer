import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Sheet, Segmented, CategoryChips, Field, PRIORITY_LABEL } from './ui';
import { useCategories, useSettings } from '../lib/hooks';
import { createGoal, deleteGoal, updateGoal, backlogToRecurring } from '../db/actions';
import type { Goal, GoalKind, Priority, Recurrence, RecurrenceKind } from '../db/types';
import { addDays, todayKey, weekday, relativeDay } from '../lib/dates';
import { describeRecurrence } from '../lib/recurrence';
import { fmtMinutes } from '../lib/stats';
import { useApp, type GoalFormOpts } from './AppContext';

const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const PRESETS = [15, 30, 45, 50, 60, 90, 120];

export function GoalForm({ open, opts, onClose }: { open: boolean; opts: GoalFormOpts; onClose: () => void }) {
  const cats = useCategories();
  const settings = useSettings();
  const { toast, ask } = useApp();
  const editing = opts.goal;
  const today = todayKey();

  const [kind, setKind] = useState<GoalKind>('one-time');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [priority, setPriority] = useState<Priority>('none');
  const [date, setDate] = useState(today);
  const [rKind, setRKind] = useState<RecurrenceKind>('daily');
  const [weekdays, setWeekdays] = useState<number[]>([1, 3, 5]);
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [interval, setInterval] = useState(2);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');
  const [more, setMore] = useState(false);
  const [minutes, setMinutes] = useState<number | undefined>();
  const [customTime, setCustomTime] = useState(false);

  useEffect(() => {
    if (!open) return;
    const g = opts.goal;
    setKind(g?.kind === 'backlog' && opts.kind === 'recurring' ? 'recurring' : g?.kind ?? opts.kind ?? 'one-time');
    setTitle(g?.title ?? opts.title ?? '');
    setDescription(g?.description ?? '');
    setCategoryId(g ? g.categoryId : settings.defaultCategoryId);
    setPriority(g?.priority ?? 'none');
    setDate(g?.date ?? opts.date ?? today);
    const r = g?.recurrence;
    setRKind(r?.kind ?? 'daily');
    setWeekdays(r?.weekdays ?? (r?.kind === 'weekly' ? [weekday(today)] : [1, 3, 5]));
    setDayOfMonth(r?.dayOfMonth ?? Number(today.slice(8)));
    setInterval(r?.interval ?? 2);
    setStartDate(r?.startDate ?? today);
    setEndDate(r?.endDate ?? '');
    setMore(!!(g?.description || (g && g.priority !== 'none')));
    setMinutes(g?.plannedMinutes);
    setCustomTime(!!g?.plannedMinutes && !PRESETS.includes(g.plannedMinutes));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, opts]);

  const recurrence = (): Recurrence => ({
    kind: rKind, startDate, endDate: endDate || undefined,
    weekdays: rKind === 'weekdays' ? weekdays : rKind === 'weekly' ? [weekdays[0] ?? weekday(startDate)] : undefined,
    dayOfMonth: rKind === 'monthly' ? dayOfMonth : undefined,
    interval: rKind === 'interval' ? interval : undefined,
  });

  const valid = title.trim().length > 0 && (kind !== 'recurring' || rKind !== 'weekdays' || weekdays.length > 0);

  async function save() {
    if (!valid) return;
    const base = { title, description, categoryId, priority, plannedMinutes: minutes ?? null };
    if (editing) {
      if (editing.kind === 'backlog' && kind === 'recurring') {
        await updateGoal(editing.id, base);
        await backlogToRecurring(editing.id, recurrence());
      } else {
        await updateGoal(editing.id, { ...base, date: kind === 'one-time' ? date : undefined, recurrence: kind === 'recurring' ? recurrence() : undefined });
      }
      toast('Goal updated');
    } else {
      await createGoal({ ...base, kind, date: kind === 'one-time' ? date : undefined, recurrence: kind === 'recurring' ? recurrence() : undefined });
      toast(kind === 'backlog' ? 'Added to backlog' : kind === 'recurring' ? 'Recurring goal created' : `Added for ${relativeDay(date).toLowerCase()}`);
    }
    onClose();
  }

  async function remove() {
    if (!editing) return;
    const msg = editing.kind === 'recurring'
      ? 'Stop this recurring goal? Past records stay in your history.'
      : 'Delete this goal? Completed records stay in your history.';
    if (!(await ask({ title: editing.kind === 'recurring' ? 'Stop recurring goal?' : 'Delete goal?', body: msg, confirm: editing.kind === 'recurring' ? 'Stop goal' : 'Delete', danger: true }))) return;
    await deleteGoal(editing.id);
    toast('Goal removed');
    onClose();
  }

  const kindLocked = !!editing && editing.kind !== 'backlog';
  const kindOptions = editing?.kind === 'backlog'
    ? [{ value: 'backlog' as const, label: 'Backlog' }, { value: 'recurring' as const, label: 'Make recurring' }]
    : [{ value: 'one-time' as const, label: 'One-time' }, { value: 'recurring' as const, label: 'Recurring' }, { value: 'backlog' as const, label: 'Backlog' }];

  return (
    <Sheet
      open={open} onClose={onClose} title={editing ? 'Edit goal' : 'New goal'}
      footer={
        <div className="flex gap-3">
          {editing && <button className="btn-ghost w-12 px-0 text-[#C46A60]" onClick={remove} aria-label="Delete"><Trash2 size={18} /></button>}
          <button className="btn-primary flex-1 disabled:opacity-40" disabled={!valid} onClick={save}>{editing ? 'Save' : 'Add goal'}</button>
        </div>
      }
    >
      <input
        autoFocus={!editing} className="w-full bg-transparent text-[24px] font-light tracking-tight outline-none py-3 placeholder:text-muted/60"
        placeholder="What do you want to do?" value={title} onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()} enterKeyHint="done"
      />

      {!kindLocked && <div className="mt-2"><Segmented value={kind} onChange={setKind} options={kindOptions} size="sm" /></div>}

      {kind === 'one-time' && (
        <Field label="When">
          <div className="flex gap-2 mb-2">
            {[0, 1].map((n) => {
              const k = addDays(today, n);
              return <button key={n} className={`chip ${date === k ? 'chip-on' : ''}`} onClick={() => setDate(k)}>{n === 0 ? 'Today' : 'Tomorrow'}</button>;
            })}
          </div>
          <input type="date" className="field" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
      )}

      {kind === 'recurring' && (
        <>
          <Field label="Repeats">
            <div className="flex flex-wrap gap-2">
              {([['daily', 'Daily'], ['weekdays', 'Selected days'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['interval', 'Every N days']] as const).map(([v, l]) => (
                <button key={v} className={`chip ${rKind === v ? 'chip-on' : ''}`} onClick={() => setRKind(v)}>{l}</button>
              ))}
            </div>
          </Field>
          {(rKind === 'weekdays' || rKind === 'weekly') && (
            <div className="flex justify-between mt-4">
              {WD.map((l, i) => {
                const on = rKind === 'weekly' ? weekdays[0] === i : weekdays.includes(i);
                return (
                  <button
                    key={i} aria-label={['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]} aria-pressed={on}
                    className={`w-11 h-11 rounded-full text-[14px] font-medium transition ${on ? 'bg-fg text-bg' : 'glass text-muted'}`}
                    onClick={() => setWeekdays(rKind === 'weekly' ? [i] : on ? weekdays.filter((x) => x !== i) : [...weekdays, i].sort())}
                  >{l}</button>
                );
              })}
            </div>
          )}
          {rKind === 'monthly' && (
            <Field label="Day of month" hint="Months without this day use their last day.">
              <input type="number" min={1} max={31} inputMode="numeric" className="field" value={dayOfMonth} onChange={(e) => setDayOfMonth(Math.min(31, Math.max(1, Number(e.target.value) || 1)))} />
            </Field>
          )}
          {rKind === 'interval' && (
            <Field label="Every how many days">
              <input type="number" min={1} max={365} inputMode="numeric" className="field" value={interval} onChange={(e) => setInterval(Math.max(1, Number(e.target.value) || 1))} />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts"><input type="date" className="field" value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} /></Field>
            <Field label="Ends (optional)"><input type="date" className="field" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></Field>
          </div>
          <div className="text-[13px] text-muted mt-3 px-1">{describeRecurrence(recurrence())}{editing && ' · changes apply from today; past days stay as they were.'}</div>
        </>
      )}

      <Field label="Time (optional)" hint={minutes ? `About ${fmtMinutes(minutes)}. You can log partial time and run a focus timer.` : undefined}>
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 pb-1">
          <button className={`chip ${!minutes && !customTime ? 'chip-on' : ''}`} onClick={() => { setMinutes(undefined); setCustomTime(false); }}>None</button>
          {PRESETS.map((m) => (
            <button key={m} className={`chip ${minutes === m && !customTime ? 'chip-on' : ''}`} onClick={() => { setMinutes(m); setCustomTime(false); }}>{fmtMinutes(m)}</button>
          ))}
          <button className={`chip ${customTime ? 'chip-on' : ''}`} onClick={() => setCustomTime(true)}>Custom</button>
        </div>
        {customTime && (
          <div className="flex items-center gap-2 mt-3">
            <input aria-label="Hours" type="number" inputMode="numeric" min={0} max={23} className="field w-20 text-center"
              value={Math.floor((minutes ?? 0) / 60)} onChange={(e) => setMinutes(Math.max(0, Number(e.target.value) || 0) * 60 + ((minutes ?? 0) % 60) || undefined)} />
            <span className="text-muted text-[14px]">h</span>
            <input aria-label="Minutes" type="number" inputMode="numeric" min={0} max={59} className="field w-20 text-center"
              value={(minutes ?? 0) % 60} onChange={(e) => setMinutes(Math.floor((minutes ?? 0) / 60) * 60 + Math.min(59, Math.max(0, Number(e.target.value) || 0)) || undefined)} />
            <span className="text-muted text-[14px]">m</span>
          </div>
        )}
      </Field>

      <Field label="Category">
        <CategoryChips categories={cats} value={categoryId} onChange={setCategoryId} />
      </Field>

      {!more ? (
        <button className="text-[14px] text-muted mt-5 px-1 underline-offset-4 underline" onClick={() => setMore(true)}>Add details or priority</button>
      ) : (
        <>
          <Field label="Priority">
            <div className="flex gap-2">
              {(['none', 'low', 'medium', 'high'] as Priority[]).map((p) => (
                <button key={p} className={`chip ${priority === p ? 'chip-on' : ''}`} onClick={() => setPriority(p)}>{PRIORITY_LABEL[p]}</button>
              ))}
            </div>
          </Field>
          <Field label="Description">
            <textarea className="field min-h-[96px]" placeholder="Optional notes" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </>
      )}
      <div className="h-4" />
    </Sheet>
  );
}

export type { Goal };
