import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppLayout from '@/components/AppLayout';
import AuthPage from '@/pages/AuthPage';
import LandingPage from '@/pages/LandingPage';
import TodayPage from '@/pages/TodayPage';
import { CoachPage, HabitsPage, NotFoundPage, SettingsPage } from '@/pages/PlaceholderPages';
import { useAuth } from '@/context/AuthContext';

/** Anything behind this waits for the session check before deciding. */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="grid min-h-screen place-items-center bg-cream">
        <p className="text-sm font-semibold text-muted">Opening your day…</p>
      </div>
    );
  }

  if (status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<AuthPage />} />
      <Route path="/register" element={<AuthPage />} />

      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/today" element={<TodayPage />} />
        <Route path="/habits" element={<HabitsPage />} />
        <Route path="/coach" element={<CoachPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
