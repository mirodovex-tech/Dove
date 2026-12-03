import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { CheckCircle2, Compass, Flame } from 'lucide-react';
import { Logo } from '../components/Layout';
import { TypingLoader } from '../components/TypingLoader';
import { Button, cx, ErrorAlert } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';

const DEMO = { email: 'demo@example.com', password: 'Demo1234!' };

const HIGHLIGHTS = [
  { icon: Flame, text: 'Streaks calibrated to your weekly schedule' },
  { icon: Compass, text: 'Guided onboarding and daily routines built from your goals' },
  { icon: CheckCircle2, text: 'One tap to check in, on any device' },
];

export default function AuthPage() {
  const { status, login, register } = useAuth();
  const location = useLocation();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  if (status === 'authenticated') {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />;
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => (mode === 'login' ? login(email, password) : register({ email, password, name })));
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
  };

  return (
    <div className="flex min-h-screen">
      <div className="hidden w-1/2 flex-col justify-between bg-stone-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <Logo className="h-7 w-7" />
          <span className="text-lg font-semibold">Dove</span>
        </div>

        <div className="max-w-md">
          <h1 className="text-4xl font-semibold tracking-tight">Small steps, every day.</h1>
          <p className="mt-4 text-stone-300">
            Check in, keep your streaks, learn new skills, and test business ideas with Dove —
            your personal goal companion and business assistant.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-stone-300">
            {HIGHLIGHTS.map((item) => (
              <li key={item.text} className="flex items-center gap-3">
                <item.icon className="h-4 w-4 shrink-0 text-amber-400" aria-hidden />
                {item.text}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-stone-500">Free, Plus, and Business plans available inside.</p>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo />
            <span className="text-base font-semibold text-stone-900">Dove</span>
          </div>

          <h2 className="text-2xl font-semibold tracking-tight text-stone-900">
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p className="mt-1 text-sm text-stone-500">
            {mode === 'login'
              ? 'Sign in to check in on your habits.'
              : 'It takes a few seconds. No email confirmation needed.'}
          </p>

          <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-stone-200/70 p-1">
            {(['login', 'register'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => switchMode(value)}
                className={cx(
                  'rounded-lg py-2 text-sm font-medium transition',
                  mode === value
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900',
                )}
              >
                {value === 'login' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label className="label" htmlFor="auth-name">
                  Name
                </label>
                <input
                  id="auth-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  placeholder="Alex"
                  required
                />
              </div>
            )}

            <div>
              <label className="label" htmlFor="auth-email">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                className="input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </div>

            <div>
              <label className="label" htmlFor="auth-password">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                className="input"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'register' ? 'At least 8 characters' : ''}
                minLength={mode === 'register' ? 8 : 1}
                required
              />
            </div>

            <ErrorAlert error={error} />

            <Button type="submit" className="w-full" disabled={busy}>
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>

            {busy && (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-stone-200 bg-stone-50/90 py-4 text-center">
                <TypingLoader label={mode === 'login' ? 'Signing in' : 'Creating your account'} />
                <p className="text-xs font-medium text-stone-600">
                  {mode === 'login' ? 'Signing you in…' : 'Creating your Dove account…'}
                </p>
              </div>
            )}
          </form>

          <div className="mt-6 border-t border-stone-200 pt-5">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              disabled={busy}
              onClick={() => void run(() => login(DEMO.email, DEMO.password))}
            >
              Try the demo account
            </Button>
            <p className="mt-2 text-center text-xs text-stone-500">
              90 days of sample habits and check-ins.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
