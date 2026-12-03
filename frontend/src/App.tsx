import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { ToastProvider } from './context/ToastContext';
import { VoiceProvider } from './context/VoiceContext';
import AuthPage from './pages/AuthPage';
import ChatPage from './pages/ChatPage';
import CoachPage from './pages/CoachPage';
import CustomerTestPage from './pages/CustomerTestPage';
import HabitDetailPage from './pages/HabitDetailPage';
import HabitsPage from './pages/HabitsPage';
import NewHabitPage from './pages/NewHabitPage';
import OnboardingPage from './pages/OnboardingPage';
import PlansPage from './pages/PlansPage';
import SettingsPage from './pages/SettingsPage';
import TodayPage from './pages/TodayPage';

/** Sends signed-out visitors to the sign-in page. */
function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Checking your session" />
      </div>
    );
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

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <VoiceProvider>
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
                  <Route path="customer-test" element={<CustomerTestPage />} />
                  <Route path="plans" element={<PlansPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </VoiceProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
