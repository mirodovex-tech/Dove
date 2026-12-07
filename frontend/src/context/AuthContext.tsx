import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import {
  api,
  hasSession,
  setExternalTokenGetter,
  setSession,
  setSessionExpiredHandler,
} from '../lib/api';
import { browserTimezone } from '../lib/dates';
import { saveUserLocale } from '../lib/countries';
import { resetAiStatus } from '../lib/hooks';
import {
  clearPreSignupOnboarding,
  loadPreSignupOnboarding,
} from '../lib/preSignupOnboarding';
import type { PrimaryModeId, User } from '../lib/types';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export const CLERK_ENABLED = Boolean(
  ((import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined) ?? '').trim(),
);

type OptionalProfileExtras = {
  avatarId?: string | null;
  bodyWeightKg?: number | null;
  heightCm?: number | null;
  primaryMode?: PrimaryModeId;
  useCases?: string[];
  acceptedTerms?: boolean;
  termsVersion?: string;
  isAtLeast13?: boolean;
  birthYear?: number;
};

type AuthValue = {
  status: AuthStatus;
  user: User | null;
  clerkEnabled: boolean;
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

function ClerkSessionBridge({
  onClerkSignedIn,
  onClerkSignedOut,
  signOutRef,
}: {
  onClerkSignedIn: () => void;
  onClerkSignedOut: () => void;
  signOutRef: { current: (() => Promise<void>) | null };
}) {
  const { isLoaded, isSignedIn, getToken, signOut } = useClerkAuth();

  useEffect(() => {
    signOutRef.current = async () => {
      await signOut();
    };
    return () => {
      signOutRef.current = null;
    };
  }, [signOut, signOutRef]);

  useEffect(() => {
    setExternalTokenGetter(isSignedIn ? () => getToken() : null);
    return () => setExternalTokenGetter(null);
  }, [isSignedIn, getToken]);

  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn) {
      onClerkSignedIn();
    } else if (!hasSession()) {
      onClerkSignedOut();
    }
  }, [isLoaded, isSignedIn, onClerkSignedIn, onClerkSignedOut]);

  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const clerkSignOutRef = useRef<(() => Promise<void>) | null>(null);

  const loadCurrentUser = useCallback(() => {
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
    return () => controller.abort();
  }, []);

  // On first load, resume the session if local tokens are stored.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      resetAiStatus();
      setUser(null);
      setStatus('anonymous');
    });

    if (!hasSession()) {
      if (!CLERK_ENABLED) {
        setStatus('anonymous');
      }
      return () => setSessionExpiredHandler(null);
    }

    const abort = loadCurrentUser();
    return () => {
      abort();
      setSessionExpiredHandler(null);
    };
  }, [loadCurrentUser]);

  const handleClerkSignedIn = useCallback(() => {
    loadCurrentUser();
  }, [loadCurrentUser]);

  const handleClerkSignedOut = useCallback(() => {
    setStatus('anonymous');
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
      const preSignup = loadPreSignupOnboarding();
      const result = await api.register({
        ...input,
        timezone: preSignup?.timezone || browserTimezone(),
      });
      resetAiStatus();
      setSession(result);
      let nextUser = result.user;

      if (preSignup?.completedPreSignup && preSignup.dreamsText.trim().length >= 5) {
        try {
          saveUserLocale(
            {
              countryCode: preSignup.countryCode,
              countryName: preSignup.countryName,
              flag: preSignup.flag,
              timezone: preSignup.timezone,
              languageCode: preSignup.languageCode,
              languageName: preSignup.languageName,
            },
            nextUser.id,
          );
          const completed = await api.completeOnboarding({
            gender: preSignup.gender,
            age: preSignup.age,
            educationLevel: preSignup.educationLevel,
            primaryMode: input.primaryMode ?? preSignup.primaryMode,
            useCases: preSignup.useCases,
            interestedSkills: preSignup.interestedSkills,
            dreamsText: preSignup.dreamsText,
          });
          nextUser = completed.user;
          clearPreSignupOnboarding();
        } catch {
          // If network/AI step temporarily fails, authenticated OnboardingPage will finish it
        }
      }

      setUser(nextUser);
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
    if (clerkSignOutRef.current) {
      try {
        await clerkSignOutRef.current();
      } catch {
        // ignore Clerk signOut errors
      }
    }
    setSession(null);
    resetAiStatus();
    setUser(null);
    setStatus('anonymous');
  }, []);

  const updateUser = useCallback((next: User) => setUser(next), []);

  const value = useMemo(
    () => ({
      status,
      user,
      clerkEnabled: CLERK_ENABLED,
      login,
      register,
      logout,
      updateUser,
    }),
    [status, user, login, register, logout, updateUser],
  );

  return (
    <AuthContext.Provider value={value}>
      {CLERK_ENABLED && (
        <ClerkSessionBridge
          onClerkSignedIn={handleClerkSignedIn}
          onClerkSignedOut={handleClerkSignedOut}
          signOutRef={clerkSignOutRef}
        />
      )}
      {children}
    </AuthContext.Provider>
  );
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
