import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { Category, Priority } from '../db/types';
import { CatIcon } from '../lib/icons';
import { PACE_LABEL, type PaceStatus } from '../lib/stats';

// ---------- Bottom sheet ----------
export function Sheet({ open, onClose, title, children, full, footer }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; full?: boolean; footer?: ReactNode;
}) {
  const startY = useRef<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  // swipe-down to dismiss from the grab handle / header
  const onTouchStart = (e: React.TouchEvent) => { startY.current = e.touches[0].clientY; };
  const onTouchMove = (e: React.TouchEvent) => {
    if (startY.current === null || !panel.current) return;
    const dy = Math.max(0, e.touches[0].clientY - startY.current);
    panel.current.style.transform = `translateY(${dy}px)`;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (startY.current === null || !panel.current) return;
    const dy = e.changedTouches[0].clientY - startY.current;
    panel.current.style.transform = '';
    startY.current = null;
    if (dy > 90) onClose();
  };
  return (
    <div className="absolute inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink/50 anim-fade" onClick={onClose} />
      <div
        ref={panel}
        className="relative w-full max-w-lg anim-sheet rounded-t-[28px] bg-bg border-t hairline shadow-2xl flex flex-col transition-transform"
        style={{
          // never taller than the space below the status bar, and lifted above the keyboard
          [full ? 'height' : 'maxHeight']: 'calc(100% - max(var(--sat), 16px) - 10px - var(--kb, 0px))',
          marginBottom: 'var(--kb, 0px)',
        }}
      >
        <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} className="shrink-0 pt-2.5 px-5">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-muted/30" />
          {title !== undefined && (
            <div className="flex items-center justify-between pt-3 pb-2">
              <div className="text-[17px] font-medium">{title}</div>
              <button className="icon-btn -mr-2 text-muted" onClick={onClose} aria-label="Close"><X size={20} /></button>
            </div>
          )}
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4 no-scrollbar">{children}</div>
        {footer && <div className="shrink-0 px-5 pt-3 border-t hairline" style={{ paddingBottom: 'max(var(--sab), 16px)' }}>{footer}</div>}
        {!footer && <div className="shrink-0" style={{ height: 'max(var(--sab), 12px)' }} />}
      </div>
    </div>
  );
}

// ---------- Segmented control ----------
export function Segmented<T extends string>({ value, options, onChange, size = 'md' }: {
  value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; size?: 'sm' | 'md';
}) {
  return (
    <div className={`pill p-1 w-full ${size === 'sm' ? 'h-10' : 'h-12'}`} role="tablist">
      {options.map((o) => (
        <button
          key={o.value} role="tab" aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 h-full rounded-pill text-[13px] font-medium transition ${value === o.value ? 'bg-fg text-bg' : 'text-muted'}`}
        >{o.label}</button>
      ))}
    </div>
  );
}

// ---------- Progress ring ----------
export function Ring({ value, size = 168, stroke = 10, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  const angle = (v / 100) * 2 * Math.PI - Math.PI / 2;
  const dx = size / 2 + r * Math.cos(angle), dy = size / 2 + r * Math.sin(angle);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="block">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--line) / var(--line-a))" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--fg))" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.6s cubic-bezier(0.2,0.9,0.3,1)' }}
        />
        {v > 0 && v < 100 && <circle cx={dx} cy={dy} r={stroke * 0.85} fill="#B8D0DE" style={{ transition: 'all 0.6s' }} />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

// ---------- Pace pill ----------
const PACE_TONE: Record<PaceStatus, string> = {
  ahead: '#7FB0A0', on: '#B8D0DE', slightly: '#D3B27C', behind: '#C99486', none: '#7394AC', complete: '#7FB0A0',
};
export function PacePill({ status, small }: { status: PaceStatus; small?: boolean }) {
  return (
    <span className={`pill whitespace-nowrap ${small ? 'h-7 px-3 text-[12px]' : 'h-9 px-4 text-[13px]'} font-medium`}>
      <span className="w-2 h-2 rounded-full" style={{ background: PACE_TONE[status] }} />
      {PACE_LABEL[status]}
    </span>
  );
}
export const paceTone = (s: PaceStatus) => PACE_TONE[s];

// ---------- Category bits ----------
export function CategoryBadge({ cat, size = 'sm' }: { cat?: Category; size?: 'sm' | 'xs' }) {
  if (!cat) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 ${size === 'xs' ? 'text-[11px]' : 'text-[12px]'} text-muted`}>
      <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: cat.color }} />
      {cat.name}
    </span>
  );
}

export function CategoryChips({ categories, value, onChange, allowNone = true }: {
  categories: Category[]; value?: string; onChange: (id?: string) => void; allowNone?: boolean;
}) {
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 pb-1">
      {allowNone && (
        <button className={`chip ${!value ? 'chip-on' : ''}`} onClick={() => onChange(undefined)}>None</button>
      )}
      {categories.map((c) => (
        <button key={c.id} className={`chip ${value === c.id ? 'chip-on' : ''}`} onClick={() => onChange(c.id)}>
          <span style={{ color: value === c.id ? undefined : c.color }}><CatIcon name={c.icon} size={14} /></span>
          {c.name}
        </button>
      ))}
    </div>
  );
}

export const PRIORITY_LABEL: Record<Priority, string> = { none: 'None', low: 'Low', medium: 'Medium', high: 'High' };
export function PriorityMark({ p }: { p: Priority }) {
  if (p === 'none') return null;
  const n = p === 'high' ? 3 : p === 'medium' ? 2 : 1;
  return (
    <span className="inline-flex items-end gap-[2px] h-3" aria-label={`${p} priority`} title={`${PRIORITY_LABEL[p]} priority`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={`w-[3px] rounded-full ${i <= n ? 'bg-fg/70' : 'bg-muted/25'}`} style={{ height: 4 + i * 3 }} />
      ))}
    </span>
  );
}

// ---------- misc ----------
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mt-8 mb-3 px-1">
      <div className="eyebrow">{children}</div>
      {action}
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-10 px-6">
      {icon && <div className="mb-4 text-muted">{icon}</div>}
      <div className="text-[16px] font-medium">{title}</div>
      {body && <div className="text-[14px] text-muted mt-1.5 max-w-xs leading-relaxed">{body}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="block mt-5" role="group" aria-label={label}>
      <div className="eyebrow mb-2 px-1">{label}</div>
      {children}
      {hint && <div className="text-[12px] text-muted mt-1.5 px-1">{hint}</div>}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="panel p-4">
      <div className="eyebrow">{label}</div>
      <div className="text-[28px] h-display mt-2">{value}</div>
      {sub && <div className="text-[12px] text-muted mt-1.5">{sub}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative w-[52px] h-8 rounded-full transition ${checked ? 'bg-fg' : 'bg-muted/30'}`}
    >
      <span className={`absolute top-1 w-6 h-6 rounded-full bg-bg shadow transition-all ${checked ? 'left-[24px]' : 'left-1'}`} />
    </button>
  );
}
