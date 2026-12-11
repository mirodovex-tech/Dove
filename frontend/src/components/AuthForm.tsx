/**
 * The sign-in / sign-up form.
 *
 * One component, two modes, because the two screens differ only in a heading
 * and one extra field. Validation mirrors the backend's rules so a user never
 * learns the password policy from a red toast.
 */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

type Mode = 'login' | 'register';

export function AuthForm({ mode }: { mode: Mode }) {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isRegister = mode === 'register';

  const passwordIssues = (() => {
    if (!isRegister || !password) return [];
    const issues: string[] = [];
    if (password.length < 8) issues.push('at least 8 characters');
    if (!/[A-Z]/.test(password)) issues.push('one uppercase letter');
    if (!/[a-z]/.test(password)) issues.push('one lowercase letter');
    if (!/[0-9]/.test(password)) issues.push('one number');
    return issues;
  })();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (isRegister && passwordIssues.length > 0) {
      setError(`Password needs ${passwordIssues.join(', ')}.`);
      return;
    }

    setBusy(true);
    try {
      if (isRegister) await register({ email, password, name: name.trim() || undefined });
      else await login(email, password);
      navigate('/today', { replace: true });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="w-full rounded-3xl border border-line bg-paper p-6 shadow-sm sm:p-7"
      noValidate
    >
      <h1 className="text-2xl font-extrabold tracking-tight">
        {isRegister ? 'Create your account' : 'Welcome back'}
      </h1>
      <p className="mt-1.5 text-sm text-muted">
        {isRegister ? 'Dove needs a name and a password. Nothing else yet.' : 'Dove has kept your place.'}
      </p>

      {isRegister && (
        <label className="mt-5 block">
          <span className="text-sm font-semibold">Name</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            placeholder="Alex Morgan"
            className="mt-1.5 w-full rounded-xl border border-line bg-cream/60 px-4 py-3 text-[15px] outline-none transition focus:border-sage focus:bg-white"
          />
        </label>
      )}

      <label className="mt-4 block">
        <span className="text-sm font-semibold">Email</span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
          placeholder="you@example.com"
          className="mt-1.5 w-full rounded-xl border border-line bg-cream/60 px-4 py-3 text-[15px] outline-none transition focus:border-sage focus:bg-white"
        />
      </label>

      <label className="mt-4 block">
        <span className="text-sm font-semibold">Password</span>
        <span className="relative mt-1.5 block">
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            required
            placeholder={isRegister ? 'At least 8 characters' : 'Your password'}
            className="w-full rounded-xl border border-line bg-cream/60 px-4 py-3 pr-16 text-[15px] outline-none transition focus:border-sage focus:bg-white"
          />
          <button
            type="button"
            onClick={() => setShowPassword((shown) => !shown)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-sage hover:bg-sage-pale"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </span>
      </label>

      {isRegister && password.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs" aria-live="polite">
          {[
            ['at least 8 characters', password.length >= 8],
            ['one uppercase letter', /[A-Z]/.test(password)],
            ['one lowercase letter', /[a-z]/.test(password)],
            ['one number', /[0-9]/.test(password)],
          ].map(([label, met]) => (
            <li key={String(label)} className={met ? 'text-sage' : 'text-muted'}>
              {met ? '✓' : '·'} {label}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="mt-5 w-full rounded-xl bg-ink px-4 py-3.5 text-[15px] font-bold text-white transition hover:bg-sage disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? 'One moment…' : isRegister ? 'Create account' : 'Sign in'}
      </button>

      <p className="mt-4 text-center text-sm text-muted">
        {isRegister ? 'Already have an account? ' : 'New here? '}
        <Link
          to={isRegister ? '/login' : '/register'}
          className="font-semibold text-sage underline-offset-2 hover:underline"
        >
          {isRegister ? 'Sign in' : 'Create one'}
        </Link>
      </p>
    </form>
  );
}
