import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';

type LinkStatus = { linked: boolean; canLink: boolean; passwordRequired: boolean };
type Pending = { googleEmail: string; accountEmail: string };
const button = 'rounded-xl border border-line px-4 py-2.5 text-sm font-bold disabled:opacity-50';
export function GoogleAccountPanel() {
  const [params] = useSearchParams();
  const location = useLocation(),
    navigate = useNavigate();
  const [status, setStatus] = useState<LinkStatus | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const review = params.get('google_link') === 'review';
  const success = params.get('google_link') === 'success';
  const callbackError = params.get('google_link_error');
  useEffect(() => {
    let active = true;
    setError('');
    setPending(null);
    api<LinkStatus>('/auth/google/link/status')
      .then(async (result) => {
        if (!active) return;
        setStatus(result);
        if (review && !result.linked) {
          const detail = await api<Pending>('/auth/google/link/pending');
          if (active) setPending(detail);
        }
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [review, retry]);
  function updateResult(value?: 'success') {
    const next = new URLSearchParams(params);
    next.delete('google_link_error');
    next.delete('google_link');
    if (value) next.set('google_link', value);
    navigate(
      {
        pathname: location.pathname,
        search: next.toString() ? '?' + next.toString() : '',
        hash: location.hash,
      },
      { replace: true },
    );
  }
  async function start(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ authorizationUrl: string }>('/auth/google/link/start', {
        method: 'POST',
        body: { password },
      });
      setPassword('');
      window.location.assign(result.authorizationUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google linking could not start.');
      setBusy(false);
    }
  }
  async function finish(cancel = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(cancel ? '/auth/google/link/cancel' : '/auth/google/link/complete', {
        method: 'POST',
        body: cancel ? {} : { confirmed: true },
      });
      setPending(null);
      if (!cancel) setStatus({ linked: true, canLink: false, passwordRequired: true });
      updateResult(cancel ? undefined : 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google linking could not be completed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="rounded-3xl border border-line bg-paper p-6"
      aria-labelledby="google-account-title"
    >
      <h2 id="google-account-title" className="text-lg font-extrabold">
        Google sign-in
      </h2>
      <p className="mt-2 text-sm text-muted">
        Link Google to this existing Dove account. Your Dove email, password, habits and saved
        information stay unchanged. This does not give Dove access to Gmail, Calendar or Drive.
      </p>
      {status?.linked && (
        <p role="status" className="mt-4 text-sm font-bold text-sage">
          {success
            ? 'Google linked successfully. You can now sign in with Google or your existing method.'
            : 'Google is linked to this Dove account.'}
        </p>
      )}
      {callbackError && !status?.linked && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {callbackError === 'cancelled'
            ? 'Google linking was cancelled. Nothing was linked.'
            : callbackError === 'expired'
              ? 'Google linking expired. Start again below.'
              : 'Google linking could not be completed. Start again below.'}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 break-words text-sm text-red-700">
          {error}
        </p>
      )}
      {!status && !error && <p className="mt-4 text-sm text-muted">Checking Google connection…</p>}
      {status && !status.linked && pending && (
        <div
          className="mt-4 rounded-2xl border border-line bg-cream p-4"
          role="group"
          aria-label="Confirm Google account link"
        >
          <p className="text-sm font-semibold">Link these accounts?</p>
          <dl className="mt-3 space-y-3 text-sm">
            <div>
              <dt className="text-xs text-muted">Selected Google account</dt>
              <dd className="mt-1 break-all font-bold">{pending.googleEmail}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Your existing Dove account</dt>
              <dd className="mt-1 break-all font-bold">{pending.accountEmail}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-muted">
            Only confirm if both accounts belong to you. Existing Dove accounts will not be merged.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className={`${button} bg-sage text-white`}
              disabled={busy}
              onClick={() => void finish()}
            >
              {busy ? 'One moment…' : 'Confirm Google link'}
            </button>
            <button className={button} disabled={busy} onClick={() => void finish(true)}>
              Cancel linking
            </button>
          </div>
        </div>
      )}
      {status && !status.linked && !pending && !review && status.canLink && (
        <form className="mt-4 space-y-3" onSubmit={start}>
          <label className="block text-sm font-semibold" htmlFor="google-link-password">
            Confirm your current Dove password
          </label>
          <input
            id="google-link-password"
            className="block w-full rounded-xl border border-line bg-cream px-4 py-3 text-sm"
            type="password"
            autoComplete="current-password"
            value={password}
            maxLength={1024}
            onChange={(event) => setPassword(event.target.value)}
            disabled={busy}
            required
          />
          <p className="text-xs text-muted">
            This password is checked by Dove, never sent to Google. You’ll choose a Google account,
            then review it here before anything is linked.
          </p>
          <button
            type="submit"
            className={`${button} bg-sage text-white`}
            disabled={busy || !password}
          >
            {busy ? 'Opening Google…' : 'Link Google account'}
          </button>
        </form>
      )}
      {status && !status.linked && !status.canLink && (
        <p className="mt-4 text-sm text-muted">
          Linking currently requires an existing Dove password. Sign in using your original
          provider. Accounts already created with Google are linked automatically.
        </p>
      )}
      {error && (
        <div className="mt-3 flex flex-wrap gap-3">
          <button className={button} disabled={busy} onClick={() => setRetry((value) => value + 1)}>
            Retry connection check
          </button>
          {review && (
            <button className={button} disabled={busy} onClick={() => void finish(true)}>
              Cancel and start again
            </button>
          )}
        </div>
      )}
    </section>
  );
}
