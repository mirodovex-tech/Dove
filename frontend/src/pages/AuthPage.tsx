/**
 * Sign in / sign up.
 *
 * On the first visit to this browser, the welcome sequence runs full screen
 * first - Dove introduces himself, the explainer card runs, then the three
 * ability cards - and only then does the card appear. After that he goes
 * straight to the card, because nobody wants the pitch twice.
 */
import { useCallback, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { AuthCard } from '@/components/AuthCard';
import { AuthForm } from '@/components/AuthForm';
import { DoveFace } from '@/components/dove/DoveFace';
import { DoveWelcome, hasSeenWelcome } from '@/components/dove/DoveWelcome';
import { useAuth } from '@/context/AuthContext';

export default function AuthPage() {
  const { status } = useAuth();
  const location = useLocation();
  const mode = location.pathname === '/register' ? 'register' : 'login';

  const [showWelcome, setShowWelcome] = useState(() => !hasSeenWelcome());
  const finishWelcome = useCallback(() => setShowWelcome(false), []);

  if (status === 'signedIn') return <Navigate to="/today" replace />;

  return (
    <div className="flex min-h-screen flex-col bg-cream text-ink">
      {showWelcome && <DoveWelcome onDone={finishWelcome} />}

      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-4">
        <Link to="/" className="flex items-center gap-2.5">
          <DoveFace size={32} mood="idle" loadFonts={false} />
          <span className="text-[17px] font-extrabold tracking-tight text-sage">Dove</span>
        </Link>
        <Link to="/" className="text-sm font-semibold text-sage hover:underline">
          Back home
        </Link>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pb-14 pt-2 sm:items-center sm:pt-0">
        <div className="w-full">
          <AuthCard
            title={mode === 'register' ? 'Create your account' : 'Welcome back'}
            subtitle={
              mode === 'register'
                ? 'Dove needs a name and a password. Nothing else yet.'
                : 'Dove has kept your place.'
            }
          >
            <AuthForm mode={mode} />
          </AuthCard>
        </div>
      </main>
    </div>
  );
}
