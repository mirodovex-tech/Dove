/**
 * Sign in / sign up.
 *
 * The signup scene runs on the left and shows what the form does - the fields
 * fill themselves in, the button becomes the confirmation - while the working
 * controls sit on the right. On phones the scene stacks on top and the form
 * comes first in the tab order.
 */
import { Navigate, useLocation, Link } from 'react-router-dom';
import { AuthForm } from '@/components/AuthForm';
import { DoveFace } from '@/components/dove/DoveFace';
import { Project202612111445 } from '@/components/swishy/project-2026-12-11-1445';
import { useAuth } from '@/context/AuthContext';

export default function AuthPage() {
  const { status } = useAuth();
  const location = useLocation();
  const mode = location.pathname === '/register' ? 'register' : 'login';

  if (status === 'signedIn') return <Navigate to="/today" replace />;

  return (
    <div className="flex min-h-screen flex-col bg-cream text-ink">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
        <Link to="/" className="flex items-center gap-2.5">
          <DoveFace size={34} mood="idle" loadFonts={false} />
          <span className="text-lg font-extrabold tracking-tight text-sage">Dove</span>
        </Link>
        <Link to="/" className="text-sm font-semibold text-sage hover:underline">
          Back home
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-5 pb-16">
        <div className="w-full max-w-[880px] lg:flex lg:items-center lg:justify-center lg:gap-10">
          {/* The scene draws its own inputs. `inert` keeps them out of the
              tab order and the accessibility tree - it is an illustration of
              the form, not a second copy of it. */}
          <div
            inert
            aria-hidden="true"
            className="mx-auto mb-6 w-full max-w-[300px] shrink-0 sm:max-w-[340px] lg:mb-0 lg:mx-0"
          >
            <Project202612111445
              fit="contain"
              style={{ width: '100%', borderRadius: 24, overflow: 'hidden' }}
              params={{
                headline: mode === 'register' ? 'Sign up' : 'Sign in',
                ctaText: mode === 'register' ? 'Create account' : 'Continue',
                confirmationText: mode === 'register' ? 'Account created' : 'Welcome back',
                googleSignInText: 'Continue with Google',
                nameLabel: 'Name',
                emailLabel: 'Email',
                ageLabel: 'Age',
                nameValue: 'Alex Morgan',
                emailValue: 'you@example.com',
                ageValue: '24',
                groundColor: '#FAF6EE',
                inkColor: '#1F2421',
                accentColor: '#2E5E4E',
                successColor: '#2E5E4E',
                surfaceColor: '#FFFDF9',
                onSurfaceColor: '#1F2421',
                slimeColor: '#d9ff45',
                slimeHighlightColor: '#f0ffb0',
                scale: 0.94,
              }}
            />
          </div>

          <div className="w-full lg:w-[420px] lg:shrink-0">
            <AuthForm mode={mode} />
          </div>
        </div>
      </main>
    </div>
  );
}
