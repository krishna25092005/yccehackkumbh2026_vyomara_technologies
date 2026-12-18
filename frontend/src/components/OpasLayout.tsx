import { Suspense, useEffect, type ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Dna,
  FlaskConical,
  HeartPulse,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { PageSkeleton } from '@/components/ui';
import { useOpasStore } from '@/store/useOpasStore';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

export const OPAS_NAV: NavItem[] = [
  { to: '/app', label: 'Dashboard', icon: <BarChart3 className="h-4 w-4" />, end: true },
  { to: '/app/sequence-lab', label: 'Sequence Lab', icon: <Dna className="h-4 w-4" /> },
  { to: '/app/organ-explorer', label: 'Organ Explorer', icon: <HeartPulse className="h-4 w-4" /> },
  { to: '/app/simulation-lab', label: 'ODE Simulation', icon: <Activity className="h-4 w-4" /> },
  { to: '/app/evaluation', label: 'Temporal Audit', icon: <ShieldCheck className="h-4 w-4" /> },
];

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn('notranslate inline-flex items-center gap-2', className)} translate="no">
      {light ? (
        <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 shadow-soft">
          <img src="/opas-logo.jpg" alt="OPaS" className="h-6 w-auto object-contain" />
        </span>
      ) : (
        <img src="/opas-logo.jpg" alt="OPaS" className="h-8 w-auto object-contain mix-blend-multiply" />
      )}
    </span>
  );
}

function Brand() {
  return (
    <Link to="/" className="flex min-w-0 items-center gap-2.5">
      <img src="/opas-icon.png" alt="OPaS icon" className="h-9 w-9 shrink-0 rounded-full object-contain" />
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold leading-tight tracking-tight text-ink">
          OPaS
        </span>
        <span className="block truncate text-[11px] font-medium text-ink-soft">
          Organism Pathogen Simulation
        </span>
      </span>
    </Link>
  );
}

function ScopeCard() {
  return (
    <div className="relative mt-6 overflow-hidden rounded-3xl bg-brand-gradient p-4 text-white">
      <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10" />
      <p className="text-sm font-semibold">Temporal Discipline</p>
      <p className="mt-1 text-xs leading-relaxed text-white/85">
        Pre-cutoff split enforced at <strong className="text-white">2021-10-31</strong>. Research simulation only.
      </p>
    </div>
  );
}

export function OpasLayout() {
  const { cutoffDate, mutations, backendOnline, backendLabel, checkBackendHealth } = useOpasStore();
  const threatCount = mutations.filter((m) => m.tier === 'THREAT').length;

  useEffect(() => {
    void checkBackendHealth();
  }, [checkBackendHealth]);

  return (
    <div className="flex min-h-screen bg-surface">
      {/* Desktop white floating rounded sidebar (Swasth ClinicLayout) */}
      <aside className="no-print sticky top-0 hidden h-screen w-[256px] shrink-0 p-3 lg:block">
        <div className="flex h-full flex-col rounded-4xl bg-white p-4 shadow-soft">
          <div className="mb-6 px-1 pt-1">
            <Brand />
          </div>
          <nav className="space-y-1" aria-label="OPaS workspace navigation">
            {OPAS_NAV.map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-full px-4 py-2.5 text-[13px] font-medium transition',
                    isActive
                      ? 'bg-ink-black text-white shadow-[0_8px_20px_-10px_rgba(0,0,0,0.6)]'
                      : 'text-ink-soft hover:bg-surface hover:text-ink',
                  )
                }
              >
                {i.icon}
                {i.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto">
            <ScopeCard />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 bg-surface/80 backdrop-blur-md">
          <div className="flex h-[72px] items-center justify-between gap-2 px-3 min-[380px]:px-4 sm:px-6 lg:pl-3">
            <Link to="/" className="shrink-0 lg:hidden" aria-label="OPaS home">
              <img src="/opas-icon.png" alt="OPaS" className="h-9 w-9 rounded-full object-contain" />
            </Link>

            <span className="hidden rounded-full bg-white px-4 py-2 text-[13px] font-medium text-ink shadow-soft lg:inline-flex lg:items-center lg:gap-2">
              <FlaskConical className="h-4 w-4 text-brand-600" />
              Predictive Pathogen Escape Host Entry and In-Body Tropism Simulator
            </span>

            <div className="flex shrink-0 items-center gap-2">
              <span
                className={cn(
                  'hidden rounded-full px-3 py-1.5 text-xs font-semibold ring-1 sm:inline-flex',
                  backendOnline
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                    : 'bg-amber-50 text-amber-800 ring-amber-200',
                )}
              >
                {backendLabel} · Cutoff {cutoffDate}
              </span>
              <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink shadow-soft">
                {threatCount} Threats Active
              </span>
              <Link
                to="/app/sequence-lab"
                className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_-8px_rgba(52,91,214,0.6)] transition hover:bg-brand-700"
              >
                <Upload className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Upload Blind FASTA</span>
                <span className="sm:hidden">FASTA</span>
              </Link>
            </div>
          </div>

          {/* Mobile scrollable pills */}
          <nav className="no-scrollbar flex gap-1 overflow-x-auto px-3 pb-2 min-[380px]:px-4 sm:px-6 lg:hidden" aria-label="Mobile sections">
            {OPAS_NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-medium shadow-soft',
                    isActive ? 'bg-ink-black text-white' : 'bg-white text-ink-soft',
                  )
                }
              >
                {n.icon}
                {n.label}
              </NavLink>
            ))}
          </nav>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-6xl px-3 pb-10 pt-2 min-[380px]:px-4 sm:px-6 lg:pl-3">
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
