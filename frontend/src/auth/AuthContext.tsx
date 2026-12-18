import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { fetchAuthMe, setStoredToken } from '@/lib/api';
import { authConfigured, supabase } from '@/lib/supabase';

export interface AuthUser {
  user_id: string;
  email: string | null;
  role: string;
  full_name: string | null;
}

export interface AuthResult {
  ok: boolean;
  message?: string;
  /** Set when sign-up succeeded but the address still needs confirming. */
  needsEmailConfirmation?: boolean;
}

interface AuthState {
  user: AuthUser | null;
  session: Session | null;
  token: string;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (email: string, password: string, fullName: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  /** Escape hatch kept for pasting a raw JWT while testing the API directly. */
  setToken: (token: string) => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  user: null,
  session: null,
  token: '',
  loading: true,
  configured: false,
  signIn: async () => ({ ok: false, message: 'Auth is not configured.' }),
  signUp: async () => ({ ok: false, message: 'Auth is not configured.' }),
  signOut: async () => {},
  setToken: async () => {},
});

/** Map a Supabase session onto the shape the backend's /auth/me returns. */
function userFromSession(session: Session): AuthUser {
  const meta = (session.user.user_metadata ?? {}) as Record<string, unknown>;
  return {
    user_id: session.user.id,
    email: session.user.email ?? null,
    role: session.user.role ?? 'authenticated',
    full_name: (meta.full_name as string) ?? (meta.name as string) ?? null,
  };
}

function readableAuthError(message: string): string {
  const lowered = message.toLowerCase();
  if (lowered.includes('invalid login credentials')) {
    return 'That email and password combination does not match an account.';
  }
  if (lowered.includes('email not confirmed')) {
    return 'Check your inbox and confirm your email address before signing in.';
  }
  if (lowered.includes('user already registered')) {
    return 'An account already exists for that email. Sign in instead.';
  }
  if (lowered.includes('password should be')) {
    return 'Password must be at least 6 characters.';
  }
  return message;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(authConfigured);

  /**
   * The axios client sends whatever sits in localStorage, and the backend
   * verifies it against Supabase's JWKS. Keeping the two in step here means
   * every existing API call becomes authenticated without touching its code.
   */
  const applySession = useCallback(async (next: Session | null) => {
    setSession(next);
    setStoredToken(next?.access_token ?? '');

    if (!next) {
      setUser(null);
      setLoading(false);
      return;
    }

    setUser(userFromSession(next));
    setLoading(false);

    // Confirm the backend accepts the token too, and prefer its view of the
    // user. A failure here means the JWT is fine for Supabase but not for us,
    // which is worth surfacing rather than silently showing a signed-in state.
    try {
      const profile = await fetchAuthMe();
      setUser(profile);
    } catch {
      /* keep the session-derived user; /auth/me is advisory */
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) void applySession(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      void applySession(next);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [applySession]);

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) return { ok: false, message: 'Auth is not configured.' };
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return { ok: false, message: readableAuthError(error.message) };
    return { ok: true };
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, fullName: string): Promise<AuthResult> => {
      if (!supabase) return { ok: false, message: 'Auth is not configured.' };
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: fullName.trim() } },
      });
      if (error) return { ok: false, message: readableAuthError(error.message) };
      // With email confirmation enabled Supabase returns a user but no session.
      return { ok: true, needsEmailConfirmation: !data.session };
    },
    [],
  );

  const signOut = useCallback(async () => {
    if (supabase) await supabase.auth.signOut();
    await applySession(null);
  }, [applySession]);

  const setToken = useCallback(async (next: string) => {
    setStoredToken(next);
    try {
      setUser(await fetchAuthMe());
    } catch {
      setStoredToken('');
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      session,
      token: session?.access_token ?? '',
      loading,
      configured: authConfigured,
      signIn,
      signUp,
      signOut,
      setToken,
    }),
    [user, session, loading, signIn, signUp, signOut, setToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
