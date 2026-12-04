import { Component, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AppLoadingSplash } from './components/AppLoadingSplash';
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
import NewHabitPage from './pages/NewHabitPage';
import OnboardingPage from './pages/OnboardingPage';
import PlansPage from './pages/PlansPage';
import SettingsPage from './pages/SettingsPage';
import TodayPage from './pages/TodayPage';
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

/** Mode-adaptive landing view for "/" */
function ModeHomeView() {
  const { user } = useAuth();
  const mode = user?.primaryMode ?? 'coach';
  if (mode === 'chat' || mode === 'business') {
    return <ChatPage />;
  }
  if (mode === 'coach') {
    return <CoachPage />;
  }
  return <TodayPage />;
}

/** In Chat-only mode, non-chat workspace routes gently stay inside the chat experience. */
function NonChatOnlyGuard({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.primaryMode === 'chat') {
    return <Navigate to="/" replace />;
  }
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
            <Route path="plans" element={<PlansPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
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
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#050507] px-6 text-center text-zinc-100">
          <div className="max-w-sm space-y-4 rounded-2xl border border-white/10 bg-[#0c0c10] p-6">
            <h1 className="text-lg font-semibold text-white">Dove hit an unexpected error</h1>
            <p className="text-xs text-zinc-400">
              {this.state.error.message || 'Please reload to continue.'}
            </p>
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
