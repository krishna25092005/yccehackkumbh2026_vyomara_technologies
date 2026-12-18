import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Box,
  Cpu,
  Dna,
  FlaskConical,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { fetchHealth } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Avatar, Button, Field, Input, Modal } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

const LAB_NAV: NavItem[] = [
  { to: '/app', label: 'Overview', icon: <BarChart3 className="h-4 w-4" />, end: true },
  { to: '/app/sequences', label: 'Sequence Lab', icon: <Dna className="h-4 w-4" /> },
  { to: '/app/tropism', label: '3D Organ Twin', icon: <Activity className="h-4 w-4" /> },
  { to: '/app/simulation', label: 'Simulation Lab', icon: <FlaskConical className="h-4 w-4" /> },
  { to: '/app/targets', label: '3Dmol & BioNeMo', icon: <Box className="h-4 w-4" /> },
  { to: '/app/evaluation', label: 'Evaluation & Audit', icon: <ShieldCheck className="h-4 w-4" /> },
  { to: '/app/chat', label: 'Researcher Chat', icon: <MessageSquare className="h-4 w-4" /> },
];

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <img src="/favicon.svg" alt="" className="h-8 w-8" />
      <span className={cn('text-xl font-semibold tracking-tight', light ? 'text-white' : 'text-ink')}>
        Pathoscope<span className="text-brand-600">.</span>
      </span>
    </span>
  );
}

function Brand({ to }: { to: string }) {
  return (
    <Link to={to} className="flex min-w-0 items-center gap-2.5">
      <img src="/favicon.svg" alt="" className="h-9 w-9 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold leading-tight tracking-tight text-ink">PATHOSCOPE</span>
        <span className="block text-[11px] font-medium text-ink-soft">MED-02 · Vyomara</span>
      </span>
    </Link>
  );
}

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="space-y-1">
      {LAB_NAV.map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          end={i.end}
          onClick={onNavigate}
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
  );
}

function ScienceCard() {
  return (
    <div className="relative mt-6 overflow-hidden rounded-3xl bg-brand-gradient p-4 text-white">
      <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10" />
      <p className="text-sm font-semibold">Research Scope</p>
      <p className="mt-1 text-xs leading-relaxed text-white/80">
        Strict pre-cutoff <strong className="text-white">2021-10-31</strong> holdout. Outputs model entry tropism &amp; kinetics, not clinical diagnosis.
      </p>
    </div>
  );
}

export function AppShell() {
  const { user, setToken, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [authModal, setAuthModal] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [verifying, setVerifying] = useState(false);

  const health = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval: 30_000,
  });

  const h = health.data;

  const handleTokenSave = async () => {
    setVerifying(true);
    try {
      await setToken(tokenInput);
      setAuthModal(false);
      setTokenInput('');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-surface">
      <aside className="sticky top-0 hidden h-screen w-[272px] shrink-0 p-3 lg:block">
        <div className="no-scrollbar flex h-full flex-col overflow-y-auto rounded-4xl bg-white p-4 shadow-soft">
          <div className="mb-6 px-1 pt-1">
            <Brand to="/" />
          </div>
          <p className="mb-2 px-4 text-[11px] font-medium uppercase tracking-wider text-ink/40">Surveillance Labs</p>
          <SideNav />
          <div className="mt-4 px-1">
            <Link
              to="/"
              className="flex items-center gap-2 rounded-full px-3 py-2 text-xs font-medium text-ink-soft transition hover:bg-surface hover:text-ink"
            >
              <Sparkles className="h-3.5 w-3.5" /> Back to Overview Site
            </Link>
          </div>
          <div className="mt-auto">
            <ScienceCard />
          </div>
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 bg-brand-950/40 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)}>
          <aside
            className="m-3 flex h-[calc(100%-1.5rem)] w-[min(18rem,calc(100vw-1.5rem))] flex-col overflow-y-auto overscroll-contain rounded-4xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
          >
            <div className="mb-6 flex items-center justify-between">
              <Brand to="/" />
              <button
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-surface"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <SideNav onNavigate={() => setOpen(false)} />
            <div className="mt-auto">
              <ScienceCard />
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between gap-2 bg-surface/80 px-3 backdrop-blur-md min-[380px]:px-4 sm:px-6 lg:pl-3">
          <div className="flex items-center gap-2">
            <button
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white shadow-soft lg:hidden"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              aria-expanded={open}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2.5 rounded-full bg-white px-4 py-2 text-[13px] font-medium text-ink shadow-soft md:flex">
              <span className="relative flex h-2 w-2">
                <span
                  className={cn(
                    'absolute inline-flex h-full w-full animate-pulse-ring rounded-full',
                    h?.artifacts_ready ? 'bg-emerald-500' : 'bg-amber-500',
                  )}
                />
                <span
                  className={cn('relative inline-flex h-2 w-2 rounded-full', h?.artifacts_ready ? 'bg-emerald-500' : 'bg-amber-500')}
                />
              </span>
              <span>{h ? `${h.esm2_model.split('/').pop()} · ${h.db_backend.toUpperCase()}` : 'Connecting API…'}</span>
              {h?.gpu_available && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                  <Cpu className="h-3 w-3" /> GPU
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {user ? (
              <>
                <div className="hidden items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 shadow-soft sm:flex">
                  <Avatar name={user.full_name || user.email || user.user_id} size="sm" />
                  <div className="text-left">
                    <p className="max-w-[140px] truncate text-[13px] font-semibold leading-tight text-ink">
                      {user.full_name || user.email || 'Researcher'}
                    </p>
                    <p className="text-[11px] text-ink-soft">{user.role}</p>
                  </div>
                </div>
                <button
                  onClick={() => void signOut()}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink-soft shadow-soft transition hover:bg-ink-black hover:text-white"
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setAuthModal(true)}
                  className="hidden h-10 w-10 items-center justify-center rounded-full bg-white text-ink-soft shadow-soft transition hover:bg-ink-black hover:text-white sm:flex"
                  aria-label="Paste a researcher JWT"
                  title="Paste a researcher JWT"
                >
                  <KeyRound className="h-4 w-4" />
                </button>
                <Link to="/sign-in">
                  <Button size="sm" variant="outline">
                    Sign in
                  </Button>
                </Link>
              </>
            )}
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-3 pb-12 pt-2 min-[380px]:px-4 sm:px-6 lg:pl-3">
          <Outlet />
        </main>
      </div>

      <Modal
        open={authModal}
        onClose={() => setAuthModal(false)}
        title="Connect Supabase Researcher JWT"
        footer={
          <>
            <Button variant="outline" onClick={() => setAuthModal(false)}>
              Cancel
            </Button>
            <Button loading={verifying} onClick={() => void handleTokenSave()} disabled={!tokenInput.trim()}>
              Verify &amp; Attach Session
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-soft">
            Public lab access works automatically when <code>AUTH_REQUIRED=false</code>. Paste a Supabase Auth Bearer JWT below to verify via JWKS (<code>ES256</code>) and scope jobs to your researcher profile.
          </p>
          <Field label="Bearer JWT Token" required>
            <Input
              type="password"
              placeholder="eyJhbGciOiJFUzI1NiIs..."
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
