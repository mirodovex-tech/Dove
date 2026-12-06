import { Component, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AppLoadingSplash } from './components/AppLoadingSplash';
import { CookieConsentBanner } from './components/ComplianceChrome';
import Layout from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { VoiceProvider } from './context/VoiceContext';
import { WakeWordProvider } from './context/WakeWordContext';
import AuthPage from './pages/AuthPage';
import ChatPage from './pages/ChatPage';
import CoachPage from './pages/CoachPage';
import HabitDetailPage from './pages/HabitDetailPage';
import HabitsPage from './pages/HabitsPage';
import { DmcaPolicyPage, PrivacyPolicyPage, TermsOfServicePage } from './pages/LegalPages';
import NewHabitPage from './pages/NewHabitPage';
import OnboardingPage from './pages/OnboardingPage';
import PlansPage from './pages/PlansPage';
import SettingsPage from './pages/SettingsPage';
import TodayPage from './pages/TodayPage';
import TokensPage from './pages/TokensPage';
import WorkoutsPage from './pages/WorkoutsPage';

const BOOT_SPLASH_KEY = 'dove.bootSplashShown';

function shouldShowBootSplash(): boolean {
  try {
    return sessionStorage.getItem(BOOT_SPLASH_KEY) !== '1';
  } catch {
    return false;
  }
}

function markBootSplashShown() {
  try {
    sessionStorage.setItem(BOOT_SPLASH_KEY, '1');
  } catch {
    // ignore storage failures
  }
}

/** Sends signed-out visitors to the sign-in page. */
function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <AppLoadingSplash statusLabel="Checking your session…" />;
  }
  if (status === 'anonymous') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return <Outlet />;
}

/** Home always opens directly to the user's daily Activities feed. */
function ModeHomeView() {
  return <TodayPage />;
}

/** Allow habits/activity management across all modes. */
function NonChatOnlyGuard({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** The signed-in area. New accounts complete onboarding cards first. */
function AuthenticatedLayout() {
  const { user } = useAuth();
  if (user && !user.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }
  return (
    <DataProvider>
      <Layout />
    </DataProvider>
  );
}

function AppRoutes() {
  const { status } = useAuth();
  const [bootSplash, setBootSplash] = useState(shouldShowBootSplash);

  useEffect(() => {
    if (!bootSplash || status === 'loading') return;
    const timer = window.setTimeout(() => {
      markBootSplashShown();
      setBootSplash(false);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [bootSplash, status]);

  if (status === 'loading' || bootSplash) {
    return (
      <AppLoadingSplash
        statusLabel={status === 'loading' ? 'Loading your workspace…' : 'Preparing your day…'}
        onContinue={
          status !== 'loading'
            ? () => {
                markBootSplashShown();
                setBootSplash(false);
              }
            : undefined
        }
      />
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<AuthPage />} />
        <Route path="/terms" element={<TermsOfServicePage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/dmca" element={<DmcaPolicyPage />} />
        <Route element={<RequireAuth />}>
          <Route path="onboarding" element={<OnboardingPage />} />
          <Route element={<AuthenticatedLayout />}>
            <Route index element={<ModeHomeView />} />
            <Route
              path="today"
              element={
                <NonChatOnlyGuard>
                  <TodayPage />
                </NonChatOnlyGuard>
              }
            />
            <Route
              path="habits"
              element={
                <NonChatOnlyGuard>
                  <HabitsPage />
                </NonChatOnlyGuard>
              }
            />
            <Route
              path="habits/new"
              element={
                <NonChatOnlyGuard>
                  <NewHabitPage />
                </NonChatOnlyGuard>
              }
            />
            <Route
              path="habits/:habitId"
              element={
                <NonChatOnlyGuard>
                  <HabitDetailPage />
                </NonChatOnlyGuard>
              }
            />
            <Route
              path="workouts"
              element={
                <NonChatOnlyGuard>
                  <WorkoutsPage />
                </NonChatOnlyGuard>
              }
            />
            <Route
              path="coach"
              element={
                <NonChatOnlyGuard>
                  <CoachPage />
                </NonChatOnlyGuard>
              }
            />
            <Route path="chat" element={<ChatPage />} />
            <Route path="customer-test" element={<Navigate to="/chat" replace />} />
            <Route path="tokens" element={<TokensPage />} />
            <Route path="plans" element={<PlansPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <CookieConsentBanner />
    </BrowserRouter>
  );
}

function clearCorruptLocalCache() {
  try {
    localStorage.removeItem('dove.offline.state.v1');
    localStorage.removeItem('dove.floating_pos_v1');
    sessionStorage.removeItem(BOOT_SPLASH_KEY);
  } catch {
    // ignore storage errors
  }
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#fafafa] px-6 text-center text-zinc-900 dark:bg-[#050507] dark:text-zinc-100">
          <div className="max-w-sm space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#0c0c10]">
            <h1 className="text-lg font-semibold text-zinc-950 dark:text-white">
              Dove hit an unexpected error
            </h1>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              {this.state.error.message || 'Please reload to continue.'}
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  this.setState({ error: null });
                  window.location.href = '/';
                }}
                className="btn btn-primary w-full"
              >
                Reload Dove
              </button>
              <button
                type="button"
                onClick={() => {
                  clearCorruptLocalCache();
                  this.setState({ error: null });
                  window.location.href = '/';
                }}
                className="btn btn-secondary w-full"
              >
                Reset Local Cache & Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <VoiceProvider>
              <WakeWordProvider>
                <AppRoutes />
              </WakeWordProvider>
            </VoiceProvider>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}
