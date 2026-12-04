import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, hasSession, setSession, setSessionExpiredHandler } from '../lib/api';
import { browserTimezone } from '../lib/dates';
import { resetAiStatus } from '../lib/hooks';
import type { PrimaryModeId, User } from '../lib/types';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

type OptionalProfileExtras = {
  avatarId?: string | null;
  bodyWeightKg?: number | null;
  heightCm?: number | null;
  primaryMode?: PrimaryModeId;
  useCases?: string[];
};

type AuthValue = {
  status: AuthStatus;
  user: User | null;
  login: (email: string, password: string, extras?: OptionalProfileExtras) => Promise<void>;
  register: (input: {
    email: string;
    password: string;
    name: string;
  } & OptionalProfileExtras) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (user: User) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);

  // On first load, resume the session if tokens are stored.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      resetAiStatus();
      setUser(null);
      setStatus('anonymous');
    });

    if (!hasSession()) {
      setStatus('anonymous');
      return () => setSessionExpiredHandler(null);
    }

    const controller = new AbortController();
    api
      .me(controller.signal)
      .then((result) => {
        setUser(result.user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSession(null);
          setStatus('anonymous');
        }
      });

    return () => {
      controller.abort();
      setSessionExpiredHandler(null);
    };
  }, []);

  const login = useCallback(async (email: string, password: string, extras?: OptionalProfileExtras) => {
    const result = await api.login({
      email,
      password,
      ...(extras?.primaryMode ? { primaryMode: extras.primaryMode } : {}),
      ...(extras?.useCases ? { useCases: extras.useCases } : {}),
    });
    resetAiStatus();
    setSession(result);
    let nextUser = result.user;
    if (
      extras &&
      (extras.avatarId !== undefined ||
        extras.bodyWeightKg !== undefined ||
        extras.heightCm !== undefined)
    ) {
      const patch: OptionalProfileExtras = {};
      if (extras.avatarId !== undefined) patch.avatarId = extras.avatarId;
      if (extras.bodyWeightKg !== undefined) patch.bodyWeightKg = extras.bodyWeightKg;
      if (extras.heightCm !== undefined) patch.heightCm = extras.heightCm;
      if (Object.keys(patch).length > 0) {
        const updated = await api.updateProfile(patch);
        nextUser = updated.user;
      }
    }
    setUser(nextUser);
    setStatus('authenticated');
  }, []);

  const register = useCallback(
    async (input: { email: string; password: string; name: string } & OptionalProfileExtras) => {
      const result = await api.register({ ...input, timezone: browserTimezone() });
      resetAiStatus();
      setSession(result);
      setUser(result.user);
      setStatus('authenticated');
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // The local session is cleared either way.
    }
    setSession(null);
    resetAiStatus();
    setUser(null);
    setStatus('anonymous');
  }, []);

  const updateUser = useCallback((next: User) => setUser(next), []);

  const value = useMemo(
    () => ({ status, user, login, register, logout, updateUser }),
    [status, user, login, register, logout, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

/** The signed-in user. Only for components inside a protected route. */
export function useUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error('useUser must be used inside a protected route');
  return user;
}
