import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, Download, FileText, HardDrive, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { Sheet, Segmented, Field, Toggle } from '../components/ui';
import { useApp } from '../components/AppContext';
import { useCategories, useSettings } from '../lib/hooks';
import { archiveCategory, ensureSeeded, saveCategory, updateSettings } from '../db/actions';
import { exportBackup, importBackup, markBackedUp, reflectionsAsText, shareOrDownload, validateBackup, wipeAll, type Backup } from '../db/backup';
import { CATEGORY_COLORS } from '../db/defaults';
import { CATEGORY_ICONS, CatIcon } from '../lib/icons';
import { todayKey, relativeDay } from '../lib/dates';
import { PERIOD_PACE_RULE } from '../lib/stats';
import type { Category } from '../db/types';
import { notificationsSupported, requestNotificationPermission } from '../lib/reminders';

export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useSettings();
  const cats = useCategories();
  const { toast, ask } = useApp();
  const [editCat, setEditCat] = useState<Partial<Category> | null>(null);
  const [storage, setStorage] = useState<{ usage?: number; quota?: number; persisted?: boolean }>({});
  const [pending, setPending] = useState<{ backup: Backup; counts: Record<string, number> } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    (async () => {
      const est = await navigator.storage?.estimate?.().catch(() => undefined);
      const persisted = await navigator.storage?.persisted?.().catch(() => undefined);
      setStorage({ usage: est?.usage, quota: est?.quota, persisted });
    })();
  }, [open]);

  const set = (p: Parameters<typeof updateSettings>[0]) => updateSettings(p);

  async function doExport() {
    const b = await exportBackup();
    const r = await shareOrDownload(`pacer-backup-${todayKey()}.json`, JSON.stringify(b, null, 2), 'application/json');
    if (r !== 'cancelled') { await markBackedUp(); toast('Backup saved'); }
  }
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const v = validateBackup(JSON.parse(await f.text()));
      if (!v.ok) { toast(v.error!); return; }
      setPending({ backup: v.backup!, counts: v.counts! });
    } catch { toast('That file could not be read as a Pacer backup.'); }
  }
  async function restore(mode: 'replace' | 'merge') {
    if (!pending) return;
    if (mode === 'replace' && !(await ask({ title: 'Replace all data?', body: 'Everything currently in Pacer on this device will be replaced by the backup.', confirm: 'Replace', danger: true }))) return;
    await importBackup(pending.backup, mode);
    setPending(null);
    toast(mode === 'replace' ? 'Backup restored' : 'Backup merged');
  }
  async function persist() {
    const ok = await navigator.storage?.persist?.().catch(() => false);
    setStorage((x) => ({ ...x, persisted: !!ok }));
    toast(ok ? 'Storage marked as persistent' : 'The browser declined. Installing to the Home Screen helps.');
  }
  async function wipe() {
    if (!(await ask({ title: 'Delete all data?', body: 'All goals, history, reflections and settings on this device will be erased. Export a backup first if you might want them.', confirm: 'Delete everything', danger: true }))) return;
    if (!(await ask({ title: 'Are you sure?', body: 'This cannot be undone.', confirm: 'Yes, delete', danger: true }))) return;
    await wipeAll();
    await ensureSeeded();
    toast('All data deleted');
    onClose();
  }

  const mb = (n?: number) => (n === undefined ? '–' : n < 1e6 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1e6).toFixed(1)} MB`);

  return (
    <Sheet open={open} onClose={onClose} full title="Settings">
      <Group title="Preferences">
        <Row label="First day of week"><MiniSeg value={String(s.weekStart)} options={[['1', 'Mon'], ['0', 'Sun']]} onChange={(v) => set({ weekStart: Number(v) as 0 | 1 })} /></Row>
        <Row label="Date format"><MiniSeg value={s.dateFormat} options={[['us', 'MM/DD'], ['eu', 'DD/MM'], ['iso', 'ISO']]} onChange={(v) => set({ dateFormat: v as 'us' })} /></Row>
        <Row label="Time format"><MiniSeg value={s.timeFormat} options={[['12', '12h'], ['24', '24h']]} onChange={(v) => set({ timeFormat: v as '12' })} /></Row>
        <Row label="Default category">
          <select className="bg-transparent text-[14px] text-muted text-right outline-none max-w-[160px]" value={s.defaultCategoryId ?? ''} onChange={(e) => set({ defaultCategoryId: e.target.value || undefined })}>
            <option value="">None</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Row>
      </Group>

      <Group title="Pace">
        <div className="py-3">
          <div className="flex justify-between text-[15px]"><span>Target completion</span><span className="text-muted">{s.paceTarget}%</span></div>
          <input type="range" min={50} max={100} step={5} value={s.paceTarget} onChange={(e) => set({ paceTarget: Number(e.target.value) })} className="w-full mt-3 accent-[#7394AC]" aria-label="Target completion" />
          <div className="text-[12px] text-muted mt-1 leading-relaxed">{PERIOD_PACE_RULE(s.paceTarget)}</div>
        </div>
        <Row label="My day runs">
          <span className="flex items-center gap-1 text-[14px] text-muted">
            <HourSelect value={s.dayStartHour} onChange={(v) => set({ dayStartHour: Math.min(v, s.dayEndHour - 1) })} /> –
            <HourSelect value={s.dayEndHour} onChange={(v) => set({ dayEndHour: Math.max(v, s.dayStartHour + 1) })} />
          </span>
        </Row>
        <div className="text-[12px] text-muted pb-3 leading-relaxed">Today's pace compares the share of goals done with the share of your day that has passed.</div>
      </Group>

      <Group title="Categories">
        {cats.map((c) => (
          <button key={c.id} className="w-full flex items-center gap-3 py-3 text-left" onClick={() => setEditCat(c)}>
            <span className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: c.color + '26', color: c.color }}><CatIcon name={c.icon} size={15} /></span>
            <span className="flex-1 text-[15px]">{c.name}</span>
            <ChevronRight size={16} className="text-muted/60" />
          </button>
        ))}
        <button className="w-full flex items-center gap-3 py-3 text-[15px] text-muted" onClick={() => setEditCat({ name: '', color: CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length], icon: 'circle' })}>
          <span className="w-8 h-8 rounded-full glass flex items-center justify-center"><Plus size={15} /></span>New category
        </button>
      </Group>

      <Group title="Appearance">
        <div className="py-3"><Segmented size="sm" value={s.theme} onChange={(v) => set({ theme: v })} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'Automatic' }]} /></div>
      </Group>

      <Group title="Reminders">
        <ReminderRow label="Daily goals" value={s.goalReminder} onChange={(v) => set({ goalReminder: v })} />
        <ReminderRow label="Daily reflection" value={s.reflectionReminder} onChange={(v) => set({ reflectionReminder: v })} />
        <div className="text-[12px] text-muted py-3 leading-relaxed">
          Reminders appear when Pacer is open or brought back to the screen after the set time. Without a server, an installed web app can't reliably wake itself on iPhone, so Pacer doesn't pretend to.
          {notificationsSupported() && ' You can also allow notifications for a system banner while the app is running.'}
        </div>
        {notificationsSupported() && typeof Notification !== 'undefined' && Notification.permission === 'default' && (
          <button className="btn-ghost w-full mb-3 h-11" onClick={async () => toast((await requestNotificationPermission()) ? 'Notifications allowed' : 'Notifications not allowed')}>Allow notifications</button>
        )}
        <Row label="Backup reminder"><MiniSeg value={String(s.backupReminderDays)} options={[['0', 'Off'], ['7', '7d'], ['14', '14d'], ['30', '30d']]} onChange={(v) => set({ backupReminderDays: Number(v) })} /></Row>
      </Group>

      <Group title="Your data">
        <ActionRow icon={<Download size={17} />} label="Export full backup" sub={s.lastBackupAt ? `Last backup ${relativeDay(s.lastBackupAt.slice(0, 10)).toLowerCase()}` : 'No backup yet'} onClick={doExport} />
        <ActionRow icon={<Upload size={17} />} label="Import or restore backup" sub="Choose a Pacer .json file" onClick={() => fileRef.current?.click()} />
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
        {pending && (
          <div className="panel p-4 my-2">
            <div className="text-[14px] font-medium">Backup from {new Date(pending.backup.exportedAt).toLocaleDateString()}</div>
            <div className="text-[12px] text-muted mt-1">{pending.counts.goals} goals · {pending.counts.occurrences} history records · {pending.counts.reflections} reflections · {pending.counts.categories} categories</div>
            <div className="flex gap-2 mt-3">
              <button className="btn-primary flex-1 h-10 text-[14px]" onClick={() => restore('replace')}>Replace</button>
              <button className="btn-ghost flex-1 h-10 text-[14px]" onClick={() => restore('merge')}>Merge</button>
              <button className="btn-ghost h-10 px-4 text-[14px]" onClick={() => setPending(null)}>Cancel</button>
            </div>
            <div className="text-[11px] text-muted mt-2">Merge adds records from the backup without creating duplicates.</div>
          </div>
        )}
        <ActionRow icon={<FileText size={17} />} label="Export reflections as text" onClick={async () => { await shareOrDownload(`pacer-reflections-${todayKey()}.txt`, await reflectionsAsText(), 'text/plain'); }} />
        <div className="flex items-center gap-4 py-3.5">
          <span className="w-9 h-9 rounded-full glass flex items-center justify-center text-muted"><HardDrive size={17} /></span>
          <div className="flex-1">
            <div className="text-[15px]">Storage on this device</div>
            <div className="text-[12px] text-muted">{mb(storage.usage)} used{storage.quota ? ` of ${mb(storage.quota)} available` : ''} · {storage.persisted ? 'persistent' : 'may be cleared by the browser'}</div>
          </div>
          {!storage.persisted && 'storage' in navigator && <button className="chip h-8" onClick={persist}>Protect</button>}
        </div>
        <ActionRow icon={<Trash2 size={17} />} label="Delete all data" danger onClick={wipe} />
      </Group>

      <Group title="Privacy">
        <div className="flex gap-3 py-3 text-[13px] text-muted leading-relaxed">
          <ShieldCheck size={18} className="shrink-0 mt-0.5 text-fg/70" />
          <div>
            Everything you enter is stored only on this device, inside your browser's local database. Nothing is sent to a server, there are no accounts and no tracking. The website only delivers the app itself.
            <br /><br />
            Because of that, your data is not synced between devices, and it can be lost if you delete this site's data in Safari settings, remove the app, lose the device, or the browser clears storage. Export a backup regularly and keep it in Files or iCloud Drive.
          </div>
        </div>
      </Group>
      <div className="text-center text-[12px] text-muted py-6">Pacer 1.0 · Your life. Your goals. Your pace.</div>

      <CategoryEditor cat={editCat} onClose={() => setEditCat(null)} onDelete={async (id) => {
        if (await ask({ title: 'Remove category?', body: 'Existing goals and history keep their category; it just won’t be offered for new items.', confirm: 'Remove', danger: true })) {
          await archiveCategory(id); setEditCat(null);
        }
      }} />
    </Sheet>
  );
}

function CategoryEditor({ cat, onClose, onDelete }: { cat: Partial<Category> | null; onClose: () => void; onDelete: (id: string) => void }) {
  const [c, setC] = useState<Partial<Category> | null>(cat);
  useEffect(() => setC(cat), [cat]);
  if (!cat || !c) return null;
  return (
    <Sheet open onClose={onClose} title={cat.id ? 'Edit category' : 'New category'} footer={
      <div className="flex gap-3">
        {cat.id && <button className="btn-ghost w-12 px-0 text-[#C46A60]" aria-label="Remove category" onClick={() => onDelete(cat.id!)}><Trash2 size={18} /></button>}
        <button className="btn-primary flex-1 disabled:opacity-40" disabled={!c.name?.trim()} onClick={async () => { await saveCategory({ ...c, name: c.name!.trim() }); onClose(); }}>Save</button>
      </div>
    }>
      <Field label="Name"><input className="field" value={c.name ?? ''} onChange={(e) => setC({ ...c, name: e.target.value })} autoFocus={!cat.id} /></Field>
      <Field label="Color">
        <div className="flex flex-wrap gap-2.5">
          {CATEGORY_COLORS.map((col) => (
            <button key={col} aria-label={col} className={`w-10 h-10 rounded-full transition ${c.color === col ? 'ring-2 ring-offset-2 ring-offset-bg ring-fg' : ''}`} style={{ background: col }} onClick={() => setC({ ...c, color: col })} />
          ))}
        </div>
      </Field>
      <Field label="Icon">
        <div className="grid grid-cols-6 gap-2">
          {Object.keys(CATEGORY_ICONS).map((k) => (
            <button key={k} aria-label={k} className={`h-11 rounded-2xl flex items-center justify-center ${c.icon === k ? 'bg-fg text-bg' : 'glass'}`} onClick={() => setC({ ...c, icon: k })}><CatIcon name={k} size={18} /></button>
          ))}
        </div>
      </Field>
      <div className="h-4" />
    </Sheet>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (<section className="mt-7"><div className="eyebrow px-1 mb-1">{title}</div><div className="divide-y hairline border-y hairline">{children}</div></section>);
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 py-3 min-h-[52px]"><span className="text-[15px]">{label}</span>{children}</div>;
}
function ActionRow({ icon, label, sub, onClick, danger }: { icon: ReactNode; label: string; sub?: string; onClick: () => void; danger?: boolean }) {
  return (
    <button className={`w-full flex items-center gap-4 py-3.5 text-left ${danger ? 'text-[#C46A60]' : ''}`} onClick={onClick}>
      <span className="w-9 h-9 rounded-full glass flex items-center justify-center">{icon}</span>
      <span className="flex-1"><span className="block text-[15px]">{label}</span>{sub && <span className="block text-[12px] text-muted">{sub}</span>}</span>
    </button>
  );
}
function MiniSeg({ value, options, onChange }: { value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  return (
    <div className="pill p-0.5 h-9">
      {options.map(([v, l]) => <button key={v} onClick={() => onChange(v)} className={`px-3 h-full rounded-pill text-[12px] font-medium ${value === v ? 'bg-fg text-bg' : 'text-muted'}`}>{l}</button>)}
    </div>
  );
}
function HourSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <select className="bg-transparent outline-none text-fg" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
    </select>
  );
}
function ReminderRow({ label, value, onChange }: { label: string; value?: string; onChange: (v?: string) => void }) {
  return (
    <Row label={label}>
      <span className="flex items-center gap-3">
        {value && <input type="time" className="bg-transparent text-[14px] text-muted outline-none min-h-0" value={value} onChange={(e) => onChange(e.target.value || undefined)} />}
        <Toggle label={label} checked={!!value} onChange={(on) => onChange(on ? (label.includes('reflection') ? '21:00' : '08:00') : undefined)} />
      </span>
    </Row>
  );
}
