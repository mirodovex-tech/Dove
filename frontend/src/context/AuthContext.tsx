/**
 * Who is signed in.
 *
 * The backend hands back a bearer token on login/register, so this keeps the
 * token in localStorage and the user in memory. On boot it asks /auth/me once;
 * an expired token simply lands as "signed out" rather than an error screen.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, api, getToken, setToken } from '@/lib/api';

export type User = {
  id: string;
  email: string;
  name: string | null;
  timezone: string | null;
  weekStartsOn: number | null;
  subscriptionTier: string | null;
  primaryMode: string | null;
  avatarId: string | null;
};

type AuthState = 'loading' | 'signedOut' | 'signedIn';

type AuthContextValue = {
  status: AuthState;
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: {
    email: string;
    password: string;
    name?: string;
    birthYear?: number;
  }) => Promise<void>;
  completeGoogle: (input: { isAtLeast13?: boolean; acceptedTerms?: boolean }) => Promise<void>;
  logout: () => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

type SessionResponse = { user: User; accessToken?: string; token?: string };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthState>(() => (getToken() ? 'loading' : 'signedOut'));
  const [user, setUser] = useState<User | null>(null);

  const adopt = useCallback((session: SessionResponse) => {
    const token = session.accessToken ?? session.token ?? null;
    if (token) setToken(token);
    setUser(session.user);
    setStatus('signedIn');
  }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setStatus('signedOut');
      return;
    }
    try {
      const me = await api<{ user: User }>('/auth/me');
      setUser(me.user);
      setStatus('signedIn');
    } catch (error) {
      // A 401 means the token is gone or expired: that is a signed-out state,
      // not a failure worth shouting about.
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setToken(null);
        setUser(null);
        setStatus('signedOut');
        return;
      }
      setStatus('signedOut');
    }
  }, []);

  useEffect(() => {
    if (getToken()) void refresh();
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      const session = await api<SessionResponse>('/auth/login', {
        method: 'POST',
        body: { email, password },
        auth: false,
      });
      adopt(session);
    },
    [adopt],
  );

  const register = useCallback(
    async (input: { email: string; password: string; name?: string; birthYear?: number }) => {
      const session = await api<SessionResponse>('/auth/register', {
        method: 'POST',
        body: input,
        auth: false,
      });
      adopt(session);
    },
    [adopt],
  );

  const completeGoogle = useCallback(
    async (input: { isAtLeast13?: boolean; acceptedTerms?: boolean }) => {
      const session = await api<SessionResponse>('/auth/google/complete', {
        method: 'POST',
        body: input,
        auth: false,
      });
      adopt(session);
    },
    [adopt],
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setStatus('signedOut');
  }, []);

  // Security sign-out is not merely clearing the visible React state: the
  // server must clear its auth cookie and invalidate existing Dove sessions.
  const signOut = useCallback(async () => {
    try {
      await api('/auth/logout-current', { method: 'POST' });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
    }
    logout();
  }, [logout]);

  const value = useMemo(
    () => ({ status, user, login, register, completeGoogle, logout, signOut, refresh }),
    [status, user, login, register, completeGoogle, logout, signOut, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
