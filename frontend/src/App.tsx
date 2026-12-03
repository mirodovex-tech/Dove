import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AppLoadingSplash } from './components/AppLoadingSplash';
import Layout from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { ToastProvider } from './context/ToastContext';
import { VoiceProvider } from './context/VoiceContext';
import AuthPage from './pages/AuthPage';
import ChatPage from './pages/ChatPage';
import CoachPage from './pages/CoachPage';
import EcosystemPage from './pages/EcosystemPage';
import HabitDetailPage from './pages/HabitDetailPage';
import HabitsPage from './pages/HabitsPage';
import NewHabitPage from './pages/NewHabitPage';
import OnboardingPage from './pages/OnboardingPage';
import PlansPage from './pages/PlansPage';
import SettingsPage from './pages/SettingsPage';
import TodayPage from './pages/TodayPage';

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
            <Route index element={<TodayPage />} />
            <Route path="habits" element={<HabitsPage />} />
            <Route path="habits/new" element={<NewHabitPage />} />
            <Route path="habits/:habitId" element={<HabitDetailPage />} />
            <Route path="coach" element={<CoachPage />} />
            <Route path="chat" element={<ChatPage />} />
            <Route path="ecosystem" element={<EcosystemPage />} />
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

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <VoiceProvider>
          <AppRoutes />
        </VoiceProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
