import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { Button, Field, Input } from '@/components/ui';

type Mode = 'sign-in' | 'sign-up';

const COPY: Record<Mode, { title: string; subtitle: string; action: string; footer: string; link: string; to: string }> = {
  'sign-in': {
    title: 'Sign in to PATHOSCOPE',
    subtitle: 'Researchers, reviewers, and platform administrators.',
    action: 'Sign in',
    footer: 'New researcher?',
    link: 'Create an account',
    to: '/sign-up',
  },
  'sign-up': {
    title: 'Create researcher account',
    subtitle: 'Your analyses and simulation runs are attributed to this account.',
    action: 'Create account',
    footer: 'Already registered?',
    link: 'Sign in',
    to: '/sign-in',
  },
};

const PROMISES = [
  'Blind FASTA threat vs decoy screening',
  'Strict pre-cutoff temporal holdout',
  'Organ tropism, kinetics and docking in one place',
];

/** Decorative half of the page: the hero image with the product promise over it. */
function HeroPanel() {
  return (
    <div className="relative hidden overflow-hidden rounded-3xl lg:block">
      <img
        src="/images/auth-hero.webp"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover"
      />
      {/* Darkened so white type stays legible wherever the photo is bright. */}
      <div className="absolute inset-0 bg-gradient-to-b from-brand-950/60 via-brand-800/30 to-brand-950/90" />
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
      />

      <div className="relative flex h-full flex-col justify-between p-10">
        <div className="flex items-center gap-2.5">
          <img src="/opas-icon.png" alt="" className="h-9 w-9 rounded-xl" />
          <span className="text-[22px] font-semibold tracking-tight text-white">PATHOSCOPE</span>
        </div>

        <div>
          <h2 className="max-w-md text-[2.6rem] font-semibold leading-[1.08] tracking-tight text-white">
            Predictive pathogen escape
            <span className="block text-white/55">&amp; zero leakage.</span>
          </h2>
          <ul className="mt-7 space-y-3">
            {PROMISES.map((promise) => (
              <li key={promise} className="flex items-center gap-3 text-[15px] text-white/90">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                {promise}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default function AuthPage({ mode }: { mode: Mode }) {
  const copy = COPY[mode];
  const isSignUp = mode === 'sign-up';
  const { user, loading, configured, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Where the gate sent us from, so a deep link survives the detour.
  const from = (location.state as { from?: string } | null)?.from ?? '/app';

  if (!loading && user) {
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (isSignUp) {
      if (password !== confirm) {
        setError('Both passwords must match.');
        return;
      }
      if (password.length < 8) {
        setError('Use at least 8 characters.');
        return;
      }
    }

    setBusy(true);
    const result = isSignUp
      ? await signUp(email, password, fullName)
      : await signIn(email, password);
    setBusy(false);

    if (!result.ok) {
      setError(result.message ?? 'Something went wrong. Try again.');
      return;
    }
    if (result.needsEmailConfirmation) {
      setNotice('Check your inbox to confirm the address, then sign in.');
      return;
    }
    navigate(from, { replace: true });
  }

  return (
    <div className="min-h-screen bg-surface p-3 sm:p-5">
      <div className="mx-auto grid min-h-[calc(100vh-1.5rem)] max-w-[1500px] gap-5 lg:grid-cols-2 sm:min-h-[calc(100vh-2.5rem)]">
        <HeroPanel />

        <div className="flex flex-col items-center justify-center px-2 py-8 sm:px-6">
          <div className="mb-6 w-full max-w-[460px]">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-medium text-ink shadow-soft transition hover:bg-ink-black hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              {isSignUp ? 'Back to sign in' : 'Back to home'}
            </Link>
          </div>

          <div className="w-full max-w-[460px] rounded-3xl bg-white p-7 shadow-soft sm:p-9">
            <img src="/opas-icon.png" alt="" className="mb-6 h-12 w-12 rounded-2xl" />

            <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight text-ink">
              {copy.title}
            </h1>
            <p className="mt-1.5 text-sm text-ink-soft">{copy.subtitle}</p>

            {!configured && (
              <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[13px] leading-relaxed text-amber-900">
                Sign-in is not configured on this build, so the workspace is open without an
                account. Set the auth environment variables to switch it on.
              </p>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {isSignUp && (
                <Field label="Full name" required>
                  <Input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ada Lovelace"
                    autoComplete="name"
                    required
                  />
                </Field>
              )}

              <Field
                label="Email address"
                required
                hint={isSignUp ? 'Used to confirm your account.' : undefined}
              >
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@lab.org"
                  autoComplete="email"
                  required
                />
              </Field>

              <Field
                label="Password"
                required
                hint={isSignUp ? 'At least 8 characters.' : undefined}
              >
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSignUp ? 'Create a strong password' : 'Enter your password'}
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    className="pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center text-ink-soft transition hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>

              {isSignUp && (
                <Field label="Confirm password" required>
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    required
                  />
                </Field>
              )}

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] leading-relaxed text-red-700"
                >
                  {error}
                </p>
              )}
              {notice && (
                <p className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[13px] leading-relaxed text-brand-800">
                  {notice}
                </p>
              )}

              <Button type="submit" loading={busy} className="w-full rounded-full py-3.5">
                {copy.action}
              </Button>
            </form>

            <p className="mt-6 flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-soft">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              Never share your password or verification code with anyone.
            </p>
          </div>

          <p className="mt-6 text-sm text-ink-soft">
            {copy.footer}{' '}
            <Link to={copy.to} className="font-semibold text-brand-600 hover:underline">
              {copy.link}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
