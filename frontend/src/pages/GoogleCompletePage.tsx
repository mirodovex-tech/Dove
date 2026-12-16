import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthCard } from '@/components/AuthCard';
import { DoveLoader } from '@/components/DoveLoader';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';

export default function GoogleCompletePage() {
  const { completeGoogle } = useAuth();
  const navigate = useNavigate();
  const [requiresSignup, setRequiresSignup] = useState<boolean | null>(null);
  const [isAtLeast13, setAge] = useState(false);
  const [acceptedTerms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    api<{ requiresSignup: boolean }>('/auth/google/pending', { auth: false })
      .then((result) => {
        if (active) setRequiresSignup(result.requiresSignup);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);
  async function finish(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await completeGoogle({ isAtLeast13, acceptedTerms });
      navigate('/today', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
      setBusy(false);
    }
  }
  if (requiresSignup === null && !error) return <DoveLoader />;
  return (
    <main className="flex min-h-screen items-center justify-center bg-cream px-4 py-12 text-ink">
      <AuthCard
        title={requiresSignup ? 'One last thing' : 'Welcome back'}
        subtitle={
          requiresSignup
            ? 'Google confirmed your identity. Confirm these before creating your Dove account.'
            : 'Your Google account is ready. Continue to Dove.'
        }
      >
        <form onSubmit={finish} className="space-y-5">
          {requiresSignup && (
            <>
              <label className="flex items-start gap-3 text-sm">
                <input
                  className="mt-1"
                  type="checkbox"
                  checked={isAtLeast13}
                  onChange={(event) => setAge(event.target.checked)}
                />
                I confirm I am at least 13 years old.
              </label>
              <label className="flex items-start gap-3 text-sm">
                <input
                  className="mt-1"
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(event) => setTerms(event.target.checked)}
                />
                I agree to Dove’s Terms of Service and Privacy Policy.
              </label>
            </>
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
          {requiresSignup !== null && (
            <button
              type="submit"
              disabled={busy || (requiresSignup && (!isAtLeast13 || !acceptedTerms))}
              className="w-full rounded-xl bg-sage px-4 py-3.5 font-bold text-white disabled:opacity-50"
            >
              {busy
                ? 'Signing you in…'
                : requiresSignup
                  ? 'Create my Dove account'
                  : 'Continue to Dove'}
            </button>
          )}
          <Link to="/login" className="block text-center text-sm font-semibold text-sage underline">
            Back to sign in
          </Link>
        </form>
      </AuthCard>
    </main>
  );
}
