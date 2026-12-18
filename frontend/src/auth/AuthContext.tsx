import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchAuthMe, getStoredToken, setStoredToken } from '@/lib/api';

export interface AuthUser {
  user_id: string;
  email: string | null;
  role: string;
  full_name: string | null;
}

interface AuthState {
  user: AuthUser | null;
  token: string;
  loading: boolean;
  setToken: (token: string) => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthState>({
  user: null,
  token: '',
  loading: false,
  setToken: async () => {},
  signOut: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string>(() => getStoredToken());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const verify = useCallback(async (tok: string) => {
    if (!tok) {
      setUser(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const profile = await fetchAuthMe();
      setUser(profile);
    } catch {
      setStoredToken('');
      setTokenState('');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      void verify(token);
    }
  }, [token, verify]);

  const setToken = useCallback(
    async (next: string) => {
      setStoredToken(next);
      setTokenState(next.trim());
      await verify(next.trim());
    },
    [verify],
  );

  const signOut = useCallback(() => {
    setStoredToken('');
    setTokenState('');
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, token, loading, setToken, signOut }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
