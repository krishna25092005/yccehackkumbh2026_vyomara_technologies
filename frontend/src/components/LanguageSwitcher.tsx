import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { cn } from '@/lib/cn';
import { INDIAN_LANGUAGES, getLanguageMeta } from '@/lib/translate';
import { useOpasStore } from '@/store/useOpasStore';

interface LanguageSwitcherProps {
  /** Use light text on transparent dark hero navbars before scrolling. */
  light?: boolean;
  className?: string;
}

export function LanguageSwitcher({ light = false, className }: LanguageSwitcherProps) {
  const language = useOpasStore((s) => s.language);
  const setLanguage = useOpasStore((s) => s.setLanguage);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const current = getLanguageMeta(language);
  const trimmed = query.trim().toLowerCase();
  const filtered = trimmed
    ? INDIAN_LANGUAGES.filter(
        (l) =>
          l.name.toLowerCase().includes(trimmed) ||
          l.native.toLowerCase().includes(trimmed) ||
          l.code.toLowerCase().includes(trimmed),
      )
    : INDIAN_LANGUAGES;

  return (
    <div ref={containerRef} className={cn('notranslate relative', className)} translate="no">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Change language (current: ${current.name})`}
        title={`Language: ${current.name}`}
        className={cn(
          'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition',
          light
            ? 'bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/25'
            : 'bg-white text-ink shadow-soft ring-1 ring-black/[0.06] hover:bg-surface',
        )}
      >
        <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="max-w-[84px] truncate">{current.native}</span>
        <ChevronDown className={cn('h-3 w-3 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Select website language"
          className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-2xl"
        >
          <div className="border-b border-black/[0.06] p-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Indian languages..."
              aria-label="Search languages"
              className="w-full rounded-xl bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-brand-500/40"
            />
          </div>
          <div className="max-h-72 overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-ink-soft">No matching language</p>
            ) : (
              filtered.map((lang) => {
                const active = lang.code === language;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      setLanguage(lang.code);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition',
                      active
                        ? 'bg-brand-50 font-semibold text-brand-700'
                        : 'text-ink hover:bg-surface',
                    )}
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{lang.native}</span>
                      {lang.native !== lang.name && (
                        <span className="ml-1.5 text-[11px] text-ink-soft">({lang.name})</span>
                      )}
                    </span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-brand-600" aria-hidden />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
