import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cookie, Scale, ShieldAlert } from 'lucide-react';
import { cx } from './ui';

export const COOKIE_CONSENT_KEY = 'dove.cookieConsent.v1';
export type CookieConsentStatus = 'accepted' | 'essential' | null;

export function getCookieConsent(): CookieConsentStatus {
  try {
    const val = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    if (val === 'accepted' || val === 'essential') return val;
    return null;
  } catch {
    return null;
  }
}

/**
 * Gate for any non-essential analytics or tracking script.
 * Strictly returns `false` until the user explicitly clicks "Accept".
 */
export function hasNonEssentialTrackingConsent(): boolean {
  return getCookieConsent() === 'accepted';
}

export function openCookiePreferences() {
  window.dispatchEvent(new CustomEvent('dove:open-cookie-banner'));
}

export function CookieConsentBanner() {
  const [status, setStatus] = useState<CookieConsentStatus>(() => getCookieConsent());
  const [forceOpen, setForceOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setForceOpen(true);
    window.addEventListener('dove:open-cookie-banner', onOpen);
    return () => window.removeEventListener('dove:open-cookie-banner', onOpen);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    (window as unknown as { __DOVE_TRACKING_ALLOWED__?: boolean }).__DOVE_TRACKING_ALLOWED__ =
      status === 'accepted';
    window.dispatchEvent(
      new CustomEvent('dove:cookie-consent-changed', {
        detail: { nonEssentialAllowed: status === 'accepted' },
      }),
    );
  }, [status]);

  const saveChoice = (choice: 'accepted' | 'essential') => {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, choice);
    } catch {
      // ignore storage errors
    }
    setStatus(choice);
    setForceOpen(false);
  };

  if (status !== null && !forceOpen) return null;

  return (
    <aside
      role="dialog"
      aria-label="Cookie consent preferences"
      aria-live="polite"
      className="fixed inset-x-0 bottom-3 z-50 mx-auto w-[calc(100%-1.5rem)] max-w-3xl rounded-2xl border border-zinc-300 bg-white p-4 shadow-2xl dark:border-white/20 dark:bg-[#101016] dark:text-zinc-100"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 text-zinc-900 dark:border-white/15 dark:bg-white/10 dark:text-white">
            <Cookie className="h-4 w-4" aria-hidden />
          </span>
          <div className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
            <p className="font-semibold text-zinc-950 dark:text-white">
              Cookie &amp; Privacy Choices
            </p>
            <p className="mt-0.5">
              We use strictly necessary cookies/storage for authentication and offline sync. All
              non-essential analytics or tracking scripts remain blocked until you explicitly click{' '}
              <strong>Accept</strong>. Read our{' '}
              <Link to="/privacy" className="font-semibold underline underline-offset-2">
                Privacy Policy
              </Link>
              .
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => saveChoice('essential')}
            className="rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-900 transition hover:bg-zinc-100 dark:border-white/20 dark:bg-white/[0.06] dark:text-zinc-100 dark:hover:bg-white/12"
          >
            Essential Only
          </button>
          <button
            type="button"
            onClick={() => saveChoice('accepted')}
            className="rounded-xl bg-[#151717] px-4 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            Accept
          </button>
        </div>
      </div>
    </aside>
  );
}

export function AiDisclaimerBanner({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      role="note"
      aria-label="AI accuracy disclaimer"
      className={cx(
        'flex items-start gap-2 rounded-xl border border-zinc-300 bg-zinc-100/90 text-zinc-800 dark:border-amber-500/25 dark:bg-amber-500/[0.08] dark:text-amber-100',
        compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2.5 text-xs',
        className,
      )}
    >
      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <p className="leading-snug">
        <strong>AI Disclaimer:</strong> Dove AI responses may be inaccurate or incomplete and are
        provided for general informational purposes only—do not rely on them for legal, medical, or
        financial advice.
      </p>
    </div>
  );
}

export function LegalFooter({ className }: { className?: string }) {
  return (
    <footer
      aria-label="Legal notices and policies"
      className={cx(
        'mt-10 border-t border-zinc-200 pt-5 pb-6 text-xs text-zinc-600 dark:border-white/10 dark:text-zinc-400',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-medium">
          <Link to="/terms" className="hover:text-zinc-950 hover:underline dark:hover:text-white">
            Terms of Service
          </Link>
          <Link to="/privacy" className="hover:text-zinc-950 hover:underline dark:hover:text-white">
            Privacy Policy
          </Link>
          <Link to="/dmca" className="hover:text-zinc-950 hover:underline dark:hover:text-white">
            DMCA Copyright Policy
          </Link>
          <button
            type="button"
            onClick={openCookiePreferences}
            className="cursor-pointer hover:text-zinc-950 hover:underline dark:hover:text-white"
          >
            Cookie Preferences
          </button>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
          <Scale className="h-3.5 w-3.5" aria-hidden />
          Dove · Open-Source UI &amp; Assets
        </span>
      </div>
      <p className="mt-3 leading-relaxed text-[11px] text-zinc-600 dark:text-zinc-400">
        <strong>Warranty &amp; Legal Notice:</strong> This application and all content are provided
        &ldquo;as-is&rdquo; and &ldquo;as-available&rdquo; without warranties of any kind, express
        or implied. Consult a licensed lawyer to review all generated legal policies and compliance
        disclosures before commercial launch.
      </p>
    </footer>
  );
}
