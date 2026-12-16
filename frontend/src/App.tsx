import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppLayout from '@/components/AppLayout';
import { DoveLoader } from '@/components/DoveLoader';
import { DoveQuestions, hasAnsweredQuestions } from '@/components/dove/DoveQuestions';
import AuthPage from '@/pages/AuthPage';
import PasswordRecoveryPage from '@/pages/PasswordRecoveryPage';
import GoogleCompletePage from '@/pages/GoogleCompletePage';
import LandingPage from '@/pages/LandingPage';
import TodayPage from '@/pages/TodayPage';
import { NotFoundPage, SettingsPage } from '@/pages/PlaceholderPages';
import HabitsPage from '@/pages/HabitsPage';
import RigLab from '@/pages/RigLab';
import ExpressionLab from '@/pages/ExpressionLab';
import SpeechLab from '@/pages/SpeechLab';
import TalkPage from '@/pages/TalkPage';
const ReactionLab = lazy(() => import('@/pages/ReactionLab'));
const BrainLab = lazy(() => import('@/pages/BrainLab'));
const MomentsLab = lazy(() => import('@/pages/MomentsLab'));
import { useAuth } from '@/context/AuthContext';

/**
 * The gate into the app.
 *
 * Three things happen before a signed-in screen is shown: the session is
 * checked, the loader covers the wait, and - only the first time, right after
 * signing in - Dove asks his five questions.
 */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  const [asked, setAsked] = useState(() => hasAnsweredQuestions());
  const [settled, setSettled] = useState(false);

  // Give the loader a moment to read as a moment rather than a flicker.
  useEffect(() => {
    if (status === 'loading') {
      setSettled(false);
      return undefined;
    }
    const t = window.setTimeout(() => setSettled(true), 850);
    return () => window.clearTimeout(t);
  }, [status]);

  if (status === 'loading' || !settled) return <DoveLoader />;

  if (status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (!asked) return <DoveQuestions onDone={() => setAsked(true)} />;

  return <>{children}</>;
}

function RecoveryRoute({ mode }: { mode: 'request' | 'reset' }) {
  const location = useLocation();
  return <PasswordRecoveryPage key={mode + location.key + location.hash} mode={mode} />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/auth/google/complete" element={<GoogleCompletePage />} />
      <Route path="/login" element={<AuthPage />} />
      <Route path="/register" element={<AuthPage />} />
      <Route path="/forgot-password" element={<RecoveryRoute mode="request" />} />
      <Route path="/reset-password" element={<RecoveryRoute mode="reset" />} />

      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/talk" element={<TalkPage />} />
        <Route path="/today" element={<TodayPage />} />
        <Route path="/habits" element={<HabitsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      {import.meta.env.VITE_DOVE_REACTION_PREVIEW === '1' && (
        <Route
          path="/reactions"
          element={
            <Suspense fallback={<DoveLoader />}>
              <ReactionLab />
            </Suspense>
          }
        />
      )}
      <Route path="/rig" element={<RigLab />} />
      <Route path="/expressions" element={<ExpressionLab />} />
      <Route
        path="/moments"
        element={
          <Suspense fallback={<DoveLoader />}>
            <MomentsLab />
          </Suspense>
        }
      />
      <Route
        path="/brain"
        element={
          <Suspense fallback={<DoveLoader />}>
            <BrainLab />
          </Suspense>
        }
      />
      <Route path="/speech" element={<SpeechLab />} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
