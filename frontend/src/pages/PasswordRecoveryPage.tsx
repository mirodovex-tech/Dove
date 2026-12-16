import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthCard } from '@/components/AuthCard';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';

const field =
  'mt-1.5 w-full rounded-xl border border-line bg-[#F4FBE1] px-4 py-3 text-ink focus:outline-none focus:ring-2 focus:ring-sage';
const button = 'mt-5 w-full rounded-xl bg-sage px-4 py-3 font-bold text-white disabled:opacity-50';
export default function PasswordRecoveryPage({ mode }: { mode: 'request' | 'reset' }) {
  const { logout } = useAuth();
  const [token, setToken] = useState(() => {
    if (mode !== 'reset') return '';
    return new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const validToken = token.length >= 16 && token.length <= 256;
  useEffect(() => {
    // Keep the recovery credential in component memory only, not browser history/storage.
    if (mode === 'reset' && window.location.hash)
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
  }, [mode]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    setError('');
    if (mode === 'reset') {
      if (!validToken) {
        setError('This recovery link is missing or invalid. Request a new one.');
        return;
      }
      if (
        password.length < 8 ||
        password.length > 128 ||
        !/[A-Z]/.test(password) ||
        !/[a-z]/.test(password) ||
        !/[0-9]/.test(password) ||
        !/[^A-Za-z0-9]/.test(password)
      ) {
        setError(
          'Use 8–128 characters with an uppercase letter, lowercase letter, number and symbol.',
        );
        return;
      }
      if (password !== confirm) {
        setError('The passwords do not match.');
        return;
      }
    }
    lock.current = true;
    setBusy(true);
    try {
      if (mode === 'request')
        await api('/auth/forgot-password', {
          method: 'POST',
          auth: false,
          body: { email: email.trim() },
        });
      else {
        await api('/auth/reset-password', {
          method: 'POST',
          auth: false,
          body: { token, newPassword: password },
        });
        setToken('');
        setPassword('');
        setConfirm('');
        logout();
      }
      setDone(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not complete the request. Please try again.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen bg-cream px-4 py-8 text-ink sm:py-14">
      <AuthCard
        title={mode === 'request' ? 'Forgot your password?' : 'Choose a new password'}
        subtitle={
          mode === 'request'
            ? 'Let’s get you back into your existing Dove account.'
            : 'Use a new password that you do not use elsewhere.'
        }
      >
        {done ? (
          <div role="status" className="space-y-3 text-sm">
            <p>
              {mode === 'request'
                ? 'If an account exists for that email and delivery is available, you’ll receive a recovery link. Check your inbox and spam folder. The link expires after 30 minutes; requesting another invalidates the previous link.'
                : 'Your password has been reset. Your account data is unchanged, and existing sessions have been signed out. Sign in with your new password.'}
            </p>
            {mode === 'request' && (
              <>
                <p>
                  During the current test setup, delivery is limited to the email address registered
                  with Dove’s configured Resend account.
                </p>
                <button
                  type="button"
                  className="font-bold text-sage underline"
                  onClick={() => {
                    setDone(false);
                    setError('');
                  }}
                >
                  Request another link
                </button>
              </>
            )}
          </div>
        ) : mode === 'reset' && !validToken ? (
          <p role="alert" className="text-sm">
            This recovery link is missing or invalid. If you refreshed this screen, reopen the link
            from your email or request a new one.
          </p>
        ) : (
          <form onSubmit={submit}>
            {mode === 'request' ? (
              <label className="block text-sm font-bold">
                Dove account email
                <input
                  className={field}
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                />
              </label>
            ) : (
              <>
                <label className="block text-sm font-bold">
                  New password
                  <input
                    className={field}
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy}
                    aria-describedby="password-rules"
                  />
                </label>
                <p id="password-rules" className="mt-2 text-xs">
                  8–128 characters, including an uppercase letter, lowercase letter, number and
                  symbol.
                </p>
                <label className="mt-4 block text-sm font-bold">
                  Confirm new password
                  <input
                    className={field}
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    disabled={busy}
                  />
                </label>
                <p className="mt-2 text-xs">
                  Resetting signs out existing sessions. Your habits and other account data stay in
                  place.
                </p>
              </>
            )}
            {error && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {error}
              </p>
            )}
            <button type="submit" className={button} disabled={busy}>
              {busy ? 'One moment…' : mode === 'request' ? 'Send recovery email' : 'Reset password'}
            </button>
          </form>
        )}
        <nav
          className="mt-5 flex flex-wrap gap-4 text-sm font-bold text-sage"
          aria-label="Recovery navigation"
        >
          <Link to="/login" className="underline">
            Back to sign in
          </Link>
          {mode === 'reset' && !done && (
            <Link to="/forgot-password" className="underline">
              Request a new link
            </Link>
          )}
        </nav>
        <p className="mt-4 text-xs text-ink/60">
          Never share your password or recovery link in chat. Dove will not ask you to send either
          to support.
        </p>
      </AuthCard>
    </main>
  );
}
