/**
 * The sign-in / sign-up form, styled to the signed-off design.
 *
 * Pale-yellow fields with a soft border, labels above, one dark-green button
 * and the Google button under it. Age is collected the way the design shows it
 * and converted to a birth year for the backend, which is what it stores.
 */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

type Mode = 'login' | 'register';

const FIELD =
  'w-full rounded-xl border border-[#DCE5DF] bg-[#F4FBE1] px-4 py-3 text-[15px] text-ink placeholder:text-ink/35 outline-none transition focus:border-sage focus:bg-[#EEF9D4] focus:ring-4 focus:ring-sage/10';

const LABEL = 'text-[13px] font-bold text-ink';

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-[18px] w-[18px] shrink-0">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M20.5 12.2c0-.6-.1-1.2-.2-1.7H12v3.3h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.6-3.9 2.6-6.5Z"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 21c2.4 0 4.4-.8 5.9-2.2l-2.9-2.2c-.8.5-1.8.9-3 .9a5.2 5.2 0 0 1-4.9-3.6H4.1v2.3A9 9 0 0 0 12 21Z"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M7.1 13.9a5.4 5.4 0 0 1 0-3.4V8.2H4.1a9 9 0 0 0 0 8l3-2.3Z"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 6.6c1.3 0 2.5.5 3.4 1.3l2.5-2.5A9 9 0 0 0 4.1 8.2l3 2.3A5.2 5.2 0 0 1 12 6.6Z"
      />
    </svg>
  );
}

export function AuthForm({ mode }: { mode: Mode }) {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(() => {
    const reason = params.get('google_error');
    if (!reason) return null;
    if (reason === 'cancelled') return 'Google sign-in was cancelled. You can try again.';
    if (reason === 'expired') return 'Your Google sign-in expired. Please try again.';
    return 'Google sign-in could not be completed. Please try again or use email.';
  });
  const [busy, setBusy] = useState(false);

  const isRegister = mode === 'register';

  const passwordRules: [string, boolean][] = [
    ['at least 8 characters', password.length >= 8],
    ['one uppercase letter', /[A-Z]/.test(password)],
    ['one lowercase letter', /[a-z]/.test(password)],
    ['one number', /[0-9]/.test(password)],
    ['one symbol, like ! ? or @', /[^A-Za-z0-9]/.test(password)],
  ];
  const passwordOk = passwordRules.every(([, met]) => met);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (isRegister && !passwordOk) {
      setError('Your password does not match the rules below it yet.');
      return;
    }

    const ageNumber = age.trim() ? Number(age.trim()) : null;
    if (
      isRegister &&
      ageNumber !== null &&
      (!Number.isInteger(ageNumber) || ageNumber < 13 || ageNumber > 120)
    ) {
      setError('Age needs to be a whole number, 13 or over.');
      return;
    }

    setBusy(true);
    try {
      if (isRegister) {
        await register({
          email,
          password,
          name: name.trim() || undefined,
          // The backend stores a birth year; the design asks for age.
          birthYear: ageNumber !== null ? new Date().getFullYear() - ageNumber : undefined,
        });
      } else {
        await login(email, password);
      }
      navigate('/today', { replace: true });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {isRegister && (
        <label className="mb-4 block">
          <span className={LABEL}>Name</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            placeholder="Alex Morgan"
            className={`mt-1.5 ${FIELD}`}
          />
        </label>
      )}

      <label className="mb-4 block">
        <span className={LABEL}>Email</span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
          placeholder="you@example.com"
          className={`mt-1.5 ${FIELD}`}
        />
      </label>

      {isRegister && (
        <label className="mb-4 block">
          <span className={LABEL}>Age</span>
          <input
            type="number"
            inputMode="numeric"
            min={13}
            max={120}
            value={age}
            onChange={(event) => setAge(event.target.value)}
            placeholder="24"
            className={`mt-1.5 ${FIELD}`}
          />
        </label>
      )}

      <label className="block">
        <span className={LABEL}>Password</span>
        <span className="relative mt-1.5 block">
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            required
            placeholder="At least 8 characters"
            className={`${FIELD} pr-16`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((shown) => !shown)}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md px-1.5 py-0.5 text-[13px] font-semibold text-sage hover:bg-white/70"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </span>
      </label>

      {isRegister && password.length > 0 && !passwordOk && (
        <ul className="mt-2 space-y-0.5 text-[12px]" aria-live="polite">
          {passwordRules
            .filter(([, met]) => !met)
            .map(([label]) => (
              <li key={label} className="text-ink/55">
                · needs {label}
              </li>
            ))}
        </ul>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-700"
        >
          {error}
        </p>
      )}

      {!isRegister && (
        <p className="mt-4 text-right text-sm">
          <Link to="/forgot-password" className="font-bold text-sage underline">
            Forgot password?
          </Link>
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="mt-6 w-full rounded-xl bg-sage px-4 py-3.5 text-[15px] font-bold text-white transition hover:bg-[#255043] active:scale-[0.995] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? 'One moment…' : isRegister ? 'Create account' : 'Sign in'}
      </button>

      <button
        type="button"
        onClick={() => {
          window.location.assign('/api/v1/auth/google/start');
        }}
        disabled={busy}
        className="mt-3 flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#DCE5DF] bg-[#F4FBE1] px-4 py-3.5 text-[15px] font-bold text-ink transition hover:bg-[#EEF9D4]"
      >
        <GoogleMark />
        Continue with Google
      </button>

      <p className="mt-5 text-center text-[14px] text-ink/60">
        {isRegister ? 'Already have an account? ' : 'New here? '}
        <Link
          to={isRegister ? '/login' : '/register'}
          className="font-bold text-sage underline-offset-2 hover:underline"
        >
          {isRegister ? 'Sign in' : 'Create one'}
        </Link>
      </p>
    </form>
  );
}
