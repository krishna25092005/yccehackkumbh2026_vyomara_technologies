import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '@/auth/AuthContext';
import { Button, Field, Input } from '@/components/ui';

type Mode = 'sign-in' | 'sign-up';

const COPY: Record<Mode, { title: string; blurb: string; cta: string; swapTo: string; swapLabel: string; swapCta: string }> = {
  'sign-in': {
    title: 'Sign in',
    blurb: 'Surveillance runs are attributed to your account and written to the audit log.',
    cta: 'Sign in',
    swapTo: '/sign-up',
    swapLabel: 'No account yet?',
    swapCta: 'Create one',
  },
  'sign-up': {
    title: 'Create an account',
    blurb: 'Accounts scope saved analyses, simulation runs, and the evidence trail to a named researcher.',
    cta: 'Create account',
    swapTo: '/sign-in',
    swapLabel: 'Already registered?',
    swapCta: 'Sign in',
  },
};

export default function AuthPage({ mode }: { mode: Mode }) {
  const { user, loading, configured, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const copy = COPY[mode];
  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/app';

  if (!loading && user) return <Navigate to={redirectTo} replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (mode === 'sign-up' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    const result =
      mode === 'sign-in' ? await signIn(email, password) : await signUp(email, password, fullName);
    setBusy(false);

    if (!result.ok) {
      setError(result.message ?? 'Could not complete that request.');
      return;
    }
    if (result.needsEmailConfirmation) {
      setNotice(`Account created. Confirm ${email.trim()} from your inbox, then sign in.`);
      return;
    }
    navigate(redirectTo, { replace: true });
  }

  return (
    <main className="min-h-screen bg-brand-950 px-4 py-10 text-white sm:px-6">
      <div className="mx-auto flex max-w-md flex-col gap-6">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-white/60 transition hover:text-white">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to overview
        </Link>

        <div className="rounded-3xl bg-white p-6 text-ink shadow-soft sm:p-8">
          <div className="mb-6 space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
            <p className="text-sm text-ink-soft">{copy.blurb}</p>
          </div>

          {!configured && (
            <p className="mb-5 rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
              Hosted accounts are not configured in this build, so sign-in is unavailable. Every lab
              still works without an account.
            </p>
          )}

          <form onSubmit={onSubmit} className="space-y-4">
            {mode === 'sign-up' && (
              <Field label="Full name" required>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  autoComplete="name"
                  placeholder="Ada Lovelace"
                  required
                  disabled={!configured || busy}
                />
              </Field>
            )}

            <Field label="Email" required>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="you@lab.org"
                required
                disabled={!configured || busy}
              />
            </Field>

            <Field
              label="Password"
              required
              hint={mode === 'sign-up' ? 'At least 6 characters.' : undefined}
            >
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                required
                disabled={!configured || busy}
              />
            </Field>

            {error && (
              <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-700">
                {error}
              </p>
            )}
            {notice && (
              <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {notice}
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!configured}>
              {copy.cta}
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-ink-soft">
            {copy.swapLabel}{' '}
            <Link to={copy.swapTo} className="font-semibold text-brand-600 hover:text-brand-700">
              {copy.swapCta}
            </Link>
          </p>
        </div>

        <p className="flex items-start gap-2 text-xs leading-relaxed text-white/50">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          Credentials are handled by the hosted auth provider. The browser only ever receives a
          short-lived access token, which the API verifies against the provider's public keys.
        </p>
      </div>
    </main>
  );
}
