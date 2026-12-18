import { Suspense, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Activity, BarChart3, BookOpen, Bot, Dna, FlaskConical, GitCompare, HeartPulse, LogOut, MessagesSquare, Microscope, PanelLeftClose, PanelLeftOpen, ShieldCheck, Upload } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { cn } from '@/lib/cn';
import { PageSkeleton } from '@/components/ui';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { OpasAssistant } from '@/components/OpasAssistant';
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
  { to: '/app/identify', label: 'Identify Pathogen', icon: <Microscope className="h-4 w-4" /> },
  { to: '/app/organ-explorer', label: 'Organ Explorer', icon: <HeartPulse className="h-4 w-4" /> },
  { to: '/app/simulation-lab', label: 'ODE Simulation', icon: <Activity className="h-4 w-4" /> },
  { to: '/app/scenarios', label: 'Scenario Compare', icon: <GitCompare className="h-4 w-4" /> },
  { to: '/app/chat', label: 'Researcher Chat', icon: <MessagesSquare className="h-4 w-4" /> },
  { to: '/app/evaluation', label: 'Temporal Audit', icon: <ShieldCheck className="h-4 w-4" /> },
  { to: '/app/references', label: 'References', icon: <BookOpen className="h-4 w-4" /> },
];

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn('notranslate inline-flex items-center', className)} translate="no">
      <img
        src="/opas-logo.png"
        alt="OPaS"
        className={cn('h-8 w-auto object-contain transition', light && 'brightness-0 invert')}
      />
    </span>
  );
}

function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link to="/" className={cn('flex min-w-0 items-center', collapsed ? 'justify-center' : 'gap-2.5')}>
      <img src="/opas-icon.png" alt="OPaS icon" className="h-9 w-9 shrink-0 rounded-full object-contain" />
      {!collapsed && (
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold leading-tight tracking-tight text-ink">
            OPaS
          </span>
          <span className="block truncate text-[11px] font-medium text-ink-soft">
            Organism Pathogen Simulation
          </span>
        </span>
      )}
    </Link>
  );
}

function ScopeCard({ collapsed = false }: { collapsed?: boolean }) {
  if (collapsed) {
    return (
      <div
        title="Temporal Discipline: Pre-cutoff split enforced at 2021-10-31. Research simulation only."
        className="mx-auto mt-6 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-sm"
      >
        <ShieldCheck className="h-4 w-4" aria-hidden />
      </div>
    );
  }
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

/** Who is signed in, and the way out. */
function SignedInBadge() {
  const { user, signOut } = useAuth();
  if (!user) return null;

  const name = user.full_name || user.email || 'Researcher';
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <>
      <span className="hidden items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 shadow-soft sm:inline-flex">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">
          {initials}
        </span>
        <span className="text-left leading-tight">
          <span className="block max-w-[140px] truncate text-[12.5px] font-semibold text-ink">{name}</span>
          <span className="block text-[10.5px] text-ink-soft">{user.role}</span>
        </span>
      </span>
      <button
        onClick={() => void signOut()}
        aria-label="Sign out"
        title="Sign out"
        className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-ink-soft shadow-soft transition hover:bg-ink-black hover:text-white"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </>
  );
}

export function OpasLayout() {
  const checkBackendHealth = useOpasStore((s) => s.checkBackendHealth);
  const analyzeFastaFileUpload = useOpasStore((s) => s.analyzeFastaFileUpload);
  const isAnalyzing = useOpasStore((s) => s.isAnalyzing);
  const assistantOpen = useOpasStore((s) => s.assistantOpen);
  const toggleAssistant = useOpasStore((s) => s.toggleAssistant);
  const [navCollapsed, setNavCollapsed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  // The dashboard has three columns, so it gets more room than the other pages.
  const wide = location.pathname === '/app';

  async function handleHeaderFastaUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (location.pathname !== '/app/sequence-lab') {
      navigate('/app/sequence-lab');
    }
    await analyzeFastaFileUpload(file);
    const err = useOpasStore.getState().fastaError;
    if (err) {
      toast.error(err);
    } else {
      toast.success(`Analyzed ${file.name}`);
    }
  }

  useEffect(() => {
    void checkBackendHealth();
  }, [checkBackendHealth]);

  return (
    <div className="flex min-h-screen overflow-x-clip bg-surface">
      {/* First stop for a keyboard user, so the whole sidebar is not in the way of the page. */}
      <a
        href="#opas-main"
        className="no-print sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink-black focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:shadow-soft focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2"
      >
        Skip to main content
      </a>

      {/* Desktop white floating rounded sidebar (Swasth ClinicLayout) */}
      <aside
        className={cn(
          'no-print sticky top-0 hidden h-screen shrink-0 p-3 transition-all duration-200 lg:block',
          navCollapsed ? 'w-[84px]' : 'w-[256px]',
        )}
      >
        <div className={cn('flex h-full flex-col rounded-4xl bg-white shadow-soft', navCollapsed ? 'p-2.5' : 'p-4')}>
          <div className={cn('mb-6 pt-1', navCollapsed ? 'flex flex-col items-center gap-2' : 'flex items-center justify-between gap-2 px-1')}>
            <Brand collapsed={navCollapsed} />
            <button
              type="button"
              onClick={() => setNavCollapsed((c) => !c)}
              aria-label={navCollapsed ? 'Expand navigation' : 'Collapse navigation'}
              title={navCollapsed ? 'Expand navigation' : 'Wrap / collapse navigation'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface text-ink-soft transition hover:bg-surface-3 hover:text-ink"
            >
              {navCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>
          <nav className="space-y-1" aria-label="OPaS workspace navigation">
            {OPAS_NAV.map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.end}
                title={navCollapsed ? i.label : undefined}
                aria-label={i.label}
                className={({ isActive }) =>
                  cn(
                    'flex items-center rounded-full text-[13px] font-medium transition',
                    navCollapsed ? 'justify-center p-2.5' : 'gap-3 px-4 py-2.5',
                    isActive
                      ? 'bg-ink-black text-white shadow-[0_8px_20px_-10px_rgba(0,0,0,0.6)]'
                      : 'text-ink-soft hover:bg-surface hover:text-ink',
                  )
                }
              >
                {i.icon}
                {!navCollapsed && i.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={toggleAssistant}
              title={navCollapsed ? 'OPaS AI' : undefined}
              aria-label="OPaS AI"
              aria-pressed={assistantOpen}
              className={cn(
                'notranslate flex w-full items-center rounded-full text-[13px] font-medium transition',
                navCollapsed ? 'justify-center p-2.5' : 'gap-3 px-4 py-2.5',
                assistantOpen
                  ? 'bg-brand-gradient text-white shadow-[0_8px_20px_-10px_rgba(52,91,214,0.7)]'
                  : 'text-brand-700 hover:bg-brand-50',
              )}
              translate="no"
            >
              <Bot className="h-4 w-4 shrink-0" />
              {!navCollapsed && <span>OPaS AI</span>}
            </button>
          </nav>
          <div className="mt-auto">
            <ScopeCard collapsed={navCollapsed} />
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
              <LanguageSwitcher />
              <input
                ref={fileInputRef}
                type="file"
                accept=".fasta,.fa,.fna,.faa,.txt"
                onChange={(e) => void handleHeaderFastaUpload(e)}
                className="hidden"
                aria-label="Upload FASTA file"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isAnalyzing}
                className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_-8px_rgba(52,91,214,0.6)] transition hover:bg-brand-700 disabled:cursor-wait disabled:opacity-70"
              >
                <Upload className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{isAnalyzing ? 'Analyzing…' : 'Upload Blind FASTA'}</span>
                <span className="sm:hidden">{isAnalyzing ? 'Running…' : 'FASTA'}</span>
              </button>
              <SignedInBadge />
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
            <button
              type="button"
              onClick={toggleAssistant}
              className={cn(
                'notranslate flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-medium shadow-soft',
                assistantOpen ? 'bg-brand-gradient text-white' : 'bg-white text-brand-700',
              )}
              translate="no"
            >
              <Bot className="h-4 w-4" />
              OPaS AI
            </button>
          </nav>
        </header>

        <main
          id="opas-main"
          tabIndex={-1}
          className={cn('mx-auto w-full min-w-0 px-3 pb-24 pt-2 outline-none min-[380px]:px-4 sm:px-6 sm:pb-20 lg:pl-3', wide ? 'max-w-[1600px]' : 'max-w-6xl')}
        >
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <OpasAssistant />
    </div>
  );
}
