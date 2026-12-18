import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Loader2, RotateCw, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

// ---------------- Button ----------------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white shadow-[0_8px_20px_-8px_rgba(52,91,214,0.6)] hover:bg-brand-700 focus-visible:ring-brand-500',
  secondary: 'bg-ink-black text-white hover:bg-ink focus-visible:ring-ink',
  outline: 'border border-black/10 bg-white text-ink hover:border-black/20 hover:bg-surface-2 focus-visible:ring-brand-500',
  ghost: 'text-ink-soft hover:bg-black/5 hover:text-ink focus-visible:ring-brand-500',
  danger: 'bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-tight transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
        // Touch-friendly minimum heights (36 / 42 / 50px).
        'text-center',
        size === 'sm' ? 'min-h-[36px] px-3.5 py-1.5 text-xs' : size === 'lg' ? 'min-h-[50px] px-6 py-3.5 text-[15px]' : 'min-h-[42px] px-5 py-2.5 text-sm',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

// ---------------- Form controls ----------------
const control =
  // 16px text on phones stops iOS Safari from zooming into a focused field; 14px from sm up.
  'block w-full min-w-0 rounded-xl border border-black/[0.08] bg-surface-2 px-3.5 py-2.5 text-base text-ink sm:text-sm placeholder:text-ink/35 transition focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/15 disabled:opacity-60';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(control, className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, rows = 3, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={cn(control, className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cn(control, 'pr-8', className)} {...rest}>
      {children}
    </select>
  );
});

export function Field({ label, error, hint, children, className, required }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <label className={cn('block space-y-1', className)}>
      <span className="text-[13px] font-medium text-ink">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      {children}
      {error ? <span className="block text-xs text-red-600">{error}</span> : hint ? <span className="block text-xs text-ink-soft">{hint}</span> : null}
    </label>
  );
}

export function Checkbox({ label, description, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-black/20 text-brand-600 accent-brand-600 focus:ring-brand-500" {...rest} />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {description && <span className="block text-xs text-slate-500">{description}</span>}
      </span>
    </label>
  );
}

// ---------------- Layout primitives ----------------
export function Card({ className, children, title, actions }: { className?: string; children: ReactNode; title?: ReactNode; actions?: ReactNode }) {
  return (
    // min-w-0: a chart or wide child inside a grid/flex cell must not stretch the card past the viewport.
    <section className={cn('min-w-0 rounded-3xl border border-black/[0.05] bg-white shadow-soft', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pb-1 pt-4 sm:px-5 sm:pt-5">
          <h2 className="min-w-0 max-w-full shrink-0 break-words text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
          {actions}
        </header>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-7 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="break-words text-2xl font-semibold tracking-tight text-ink sm:text-[32px] sm:leading-tight">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {/* nowrap: button labels never break ("Onboard / hospital"); buttons wrap as whole units instead. */}
      {actions && <div className="flex flex-wrap gap-2 [&>*]:whitespace-nowrap">{actions}</div>}
    </div>
  );
}

const TONES = {
  gray: 'bg-surface text-ink-soft',
  blue: 'bg-sky-50 text-sky-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-700',
  teal: 'bg-brand-50 text-brand-700',
  dark: 'bg-ink-black text-white',
  purple: 'bg-violet-50 text-violet-700',
};
export function Badge({ tone = 'gray', children, className }: { tone?: keyof typeof TONES; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold', TONES[tone], className)}>{children}</span>;
}

export function StatusBadge({ status, map }: { status: string; map: Record<string, keyof typeof TONES> }) {
  return <Badge tone={map[status] ?? 'gray'}>{status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}</Badge>;
}

export function Spinner({ className, label = 'Loading…' }: { className?: string; label?: string }) {
  return (
    <div className={cn('flex items-center justify-center gap-2 py-10 text-sm text-ink-soft', className)} role="status">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {label}
    </div>
  );
}

// ---------------- Skeletons ----------------
// Placeholders shown while a section's data loads. Each one matches the size and shape of the content it
// stands in for (same card radius, padding, row heights), so nothing jumps when the data arrives.

/** One shimmering block. Size it with className (h-*, w-*, rounded-*). */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn('block animate-pulse rounded-lg bg-black/[0.06]', className)} />;
}

/** Wraps skeleton content with an accessible loading label. */
export function SkeletonGroup({ children, className, label = 'Loading…' }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Lines of text; the last line is shorter, like a paragraph. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn('h-3', i === lines - 1 && lines > 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  );
}

/** Matches <StatCard>: label + icon, big value, hint. */
export function StatCardSkeleton() {
  return (
    <div className="rounded-3xl border border-black/[0.05] bg-white p-4 shadow-soft sm:p-5">
      <div className="flex items-center justify-between">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-9 w-9 rounded-full" />
      </div>
      <Skeleton className="mt-4 h-7 w-16" />
      <Skeleton className="mt-2 h-3 w-28" />
    </div>
  );
}

export function StatGridSkeleton({ count = 4, className = 'grid grid-cols-2 gap-3 md:grid-cols-4' }: { count?: number; className?: string }) {
  return (
    <SkeletonGroup className={className}>
      {Array.from({ length: count }, (_, i) => (
        <StatCardSkeleton key={i} />
      ))}
    </SkeletonGroup>
  );
}

/** Matches <Table>: same frame and header, `rows` rows of `cols` cells. */
export function TableSkeleton({ cols = 5, rows = 6 }: { cols?: number; rows?: number }) {
  return (
    <SkeletonGroup className="overflow-hidden rounded-3xl border border-black/[0.05] bg-white shadow-soft">
      <div className="flex gap-6 border-b border-black/5 px-5 py-3.5">
        {Array.from({ length: cols }, (_, i) => (
          <Skeleton key={i} className="h-3 flex-1" />
        ))}
      </div>
      <div className="divide-y divide-black/[0.04]">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex items-center gap-6 px-5 py-4">
            {Array.from({ length: cols }, (_, c) => (
              <Skeleton key={c} className={cn('h-3.5 flex-1', c === 0 ? 'max-w-[11rem]' : c === cols - 1 ? 'max-w-[5rem]' : '')} />
            ))}
          </div>
        ))}
      </div>
    </SkeletonGroup>
  );
}

/** A stack of card-like rows (appointments, documents, reviews, history entries…). */
export function ListSkeleton({ rows = 4, avatar = true, className }: { rows?: number; avatar?: boolean; className?: string }) {
  return (
    <SkeletonGroup className={cn('space-y-3', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-3xl border border-black/[0.05] bg-white p-5 shadow-soft">
          {avatar && <Skeleton className="h-10 w-10 shrink-0 rounded-full" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Matches <Card> with a title and a body of text lines (or a chart area when `height` is given). */
export function CardSkeleton({ lines = 4, height, className, title = true }: { lines?: number; height?: string; className?: string; title?: boolean }) {
  return (
    <div className={cn('rounded-3xl border border-black/[0.05] bg-white shadow-soft', className)}>
      {title && (
        <div className="px-5 pb-1 pt-5">
          <Skeleton className="h-4 w-32" />
        </div>
      )}
      <div className="p-5">{height ? <Skeleton className={cn('w-full rounded-2xl', height)} /> : <SkeletonText lines={lines} />}</div>
    </div>
  );
}

/** Matches <PageHeader>. */
export function PageHeaderSkeleton() {
  return (
    <div className="mb-7 space-y-2">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-3.5 w-72 max-w-full" />
    </div>
  );
}

/** Generic page placeholder (header + content blocks): route chunks loading, detail pages. */
export function PageSkeleton({ variant = 'list' }: { variant?: 'list' | 'table' | 'detail' | 'dashboard' }) {
  return (
    <SkeletonGroup>
      <PageHeaderSkeleton />
      {variant === 'dashboard' ? (
        <>
          <StatGridSkeleton count={8} />
          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <CardSkeleton height="h-64" className="lg:col-span-2" />
            <CardSkeleton height="h-64" />
          </div>
        </>
      ) : variant === 'table' ? (
        <TableSkeleton />
      ) : variant === 'detail' ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <CardSkeleton lines={6} className="lg:col-span-2" />
          <CardSkeleton lines={4} />
        </div>
      ) : (
        <ListSkeleton />
      )}
    </SkeletonGroup>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-black/10 bg-white px-5 py-10 text-center sm:px-6 sm:py-14">
      {icon && <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">{icon}</div>}
      <p className="font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-soft">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry && (
        <button className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-white px-3 font-medium text-red-700 ring-1 ring-red-200 transition hover:bg-red-100" onClick={onRetry}>
          <RotateCw className="h-3.5 w-3.5" aria-hidden /> Retry
        </button>
      )}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone = 'teal' }: { label: string; value: ReactNode; hint?: string; icon?: ReactNode; tone?: keyof typeof TONES }) {
  return (
    <div className="group min-w-0 rounded-3xl border border-black/[0.05] bg-white p-3 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift min-[380px]:p-4 xl:p-5">
      <div className="flex items-start justify-between gap-1.5 min-[380px]:items-center min-[380px]:gap-2">
        {/* Wrap only between words: the global overflow-wrap:anywhere split labels like "Appointmen/ts" in narrow grid cells. */}
        <p className="flex-1 text-[11px] font-medium leading-snug text-ink-soft [overflow-wrap:normal] min-[380px]:text-xs">{label}</p>
        {icon && <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full min-[380px]:h-9 min-[380px]:w-9', TONES[tone])}>{icon}</span>}
      </div>
      <p className="mt-3 truncate text-xl font-semibold leading-none tracking-tight text-ink min-[380px]:text-2xl sm:mt-4 sm:text-[28px]">{value}</p>
      {hint && <p className="mt-2 text-[11px] text-ink-soft [overflow-wrap:break-word] min-[380px]:text-xs">{hint}</p>}
    </div>
  );
}

export function Avatar({ name, src, size = 'md' }: { name?: string | null; src?: string | null; size?: 'sm' | 'md' | 'lg' }) {
  const s = size === 'sm' ? 'h-8 w-8 text-xs' : size === 'lg' ? 'h-14 w-14 text-lg' : 'h-10 w-10 text-sm';
  if (src) return <img src={src} alt="" className={cn('rounded-full object-cover', s)} referrerPolicy="no-referrer" />;
  return <span className={cn('inline-flex items-center justify-center rounded-full bg-brand-50 font-semibold text-brand-700 ring-2 ring-white', s)}>{initials(name)}</span>;
}

// ---------------- Modal ----------------
export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'md' | 'lg' | 'xl' }) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Held in a ref so an inline onClose from the caller cannot re-run the effect
  // below on every render, which would keep yanking focus out of the dialog.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;

    const focusable = () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((el) => el.offsetParent !== null);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      // Tab must cycle inside the dialog: behind it the page is inert to the eye
      // but not to the keyboard.
      const items = focusable();
      if (items.length === 0) {
        e.preventDefault();
        panelRef.current?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = panelRef.current?.contains(active) ?? false;
      if (e.shiftKey && (active === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    // The panel itself takes focus first, so the title is read before any control.
    const focusTimer = window.setTimeout(() => panelRef.current?.focus(), 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      opener?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  // Rendered into <body>: a parent with backdrop-filter / transform (e.g. the sticky blurred header) would
  // otherwise become the containing block of this fixed overlay and push the dialog off-centre.
  return createPortal(
    // Clicking the backdrop is a pointer shortcut. Escape and the Close button
    // already close the dialog, so these handlers need no key equivalent.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-brand-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={onClose}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        className={cn('flex max-h-[92svh] w-full flex-col rounded-t-3xl bg-white shadow-2xl outline-none sm:rounded-3xl', size === 'xl' ? 'sm:max-w-4xl' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg')}
      >
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-5 sm:px-6">
          <h3 className="min-w-0 text-lg font-semibold tracking-tight text-ink">{title}</h3>
          <button onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface text-ink-soft transition hover:bg-surface-3 hover:text-ink" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-black/5 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---------------- Tabs ----------------
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="no-scrollbar mb-5 inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-white p-1 shadow-soft">
      {tabs.map((t) => (
        <button
          key={t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            'whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition',
            value === t.value ? 'bg-ink-black text-white' : 'text-ink-soft hover:bg-surface hover:text-ink',
          )}
        >
          {t.label}
          {t.count !== undefined && <span className={cn('ml-1.5 rounded-full px-1.5 text-xs', value === t.value ? 'bg-white/20' : 'bg-surface')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-3 text-sm text-ink-soft">
      <span className="whitespace-nowrap">
        Page {page} of {totalPages}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Previous
        </Button>
        <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-3xl border border-black/[0.05] bg-white shadow-soft">
      <table className="min-w-full text-sm">
        <thead className="border-b border-black/5">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-5 py-3.5 text-left text-xs font-medium text-ink-soft">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-black/[0.04] [&>tr:hover]:bg-surface-2/70">{children}</tbody>
      </table>
      {empty && <p className="px-4 py-10 text-center text-sm text-ink-soft">No records found.</p>}
    </div>
  );
}

export function Disclaimer({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800', className)}>{children}</p>;
}
