import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileText, Lock, ShieldCheck } from 'lucide-react';
import { LegalFooter } from '../components/ComplianceChrome';
import { Logo } from '../components/Layout';
import { Alert, Button, ErrorAlert } from '../components/ui';
import { ApiError, api } from '../lib/api';
import { sanitizePlainText } from '../lib/sanitize';

function LegalShell({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string;
  subtitle: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#fafafa] text-zinc-900 dark:bg-[#050507] dark:text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-[#08080b]/95">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <Logo className="h-7 w-7" />
            <span className="text-base font-bold tracking-tight">Dove</span>
          </Link>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link to="/terms" className="hover:underline">
              Terms
            </Link>
            <Link to="/privacy" className="hover:underline">
              Privacy
            </Link>
            <Link to="/dmca" className="hover:underline">
              DMCA
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-zinc-900 hover:bg-zinc-100 dark:border-white/15 dark:bg-white/[0.06] dark:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              Back to App
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-300 bg-white text-zinc-900 dark:border-white/15 dark:bg-white/[0.06] dark:text-white">
            {icon}
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {title}
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{subtitle}</p>
          </div>
        </div>

        <article className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-6 text-sm leading-relaxed text-zinc-800 shadow-xs dark:border-white/10 dark:bg-[#0c0c10] dark:text-zinc-200">
          {children}
        </article>

        <LegalFooter />
      </main>
    </div>
  );
}

export function TermsOfServicePage() {
  return (
    <LegalShell
      title="Terms of Service"
      subtitle="Effective Date: December 3, 2026 · Version 2026-12"
      icon={<FileText className="h-5 w-5" aria-hidden />}
    >
      <Alert tone="warning" title="Important Pre-Launch Legal Review Notice">
        <p>
          These Terms of Service are provided as a structured baseline. Consult a licensed attorney
          in your jurisdiction before launching commercially or relying on any legal text herein.
        </p>
      </Alert>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          1. Acceptance &amp; Eligibility (COPPA 13+)
        </h2>
        <p>
          By creating an account or using Dove (&ldquo;Service&rdquo;), you agree to these Terms of
          Service and our Privacy Policy. You must be at least <strong>13 years of age</strong>{' '}
          (or the minimum age required in your jurisdiction) to register or use Dove. Accounts
          registered by anyone under 13 are prohibited and subject to immediate deletion.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          2. Accounts, Passwords &amp; Security
        </h2>
        <p>
          You are responsible for safeguarding your account credentials and choosing a strong
          password. Dove enforces rate limiting, strict password complexity, and Row-Level Security
          (RLS) isolation across user records. Automated email notifications are dispatched when your
          password, email address, or billing settings change.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          3. Paid Subscriptions, Recurring Billing &amp; Cancellation
        </h2>
        <p>
          Paid plans (Mid, Plus, and Ultra) renew automatically on a monthly or annual recurring billing
          cycle until cancelled. All payment processing is handled strictly by Stripe or another
          PCI-DSS compliant payment processor—credit card numbers never touch Dove servers. You may
          cancel your paid subscription at any time with one click inside Settings or Plans.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          4. AI Disclaimer (No Legal, Medical, or Financial Advice)
        </h2>
        <p>
          Dove includes AI-assisted coaching, habit planning, workout suggestions, and simulated
          market testing. AI-generated outputs may be inaccurate, incomplete, or unsuitable for your
          specific situation and must <strong>never</strong> be relied upon as legal, medical,
          psychological, tax, or financial advice.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          5. Acceptable Use, Content Reporting &amp; Blocking
        </h2>
        <p>
          You agree not to submit unlawful, harassing, infringing, or harmful content. Users can
          report abusive content or block accounts/sources directly within the interface. Dove
          reserves the right to remove violating content or suspend offending accounts.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          6. Disclaimer of Warranties (&ldquo;AS-IS&rdquo;) &amp; Limitation of Liability
        </h2>
        <p>
          THE SERVICE IS PROVIDED &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo; WITHOUT
          WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A
          PARTICULAR PURPOSE, OR NON-INFRINGEMENT. TO THE MAXIMUM EXTENT PERMITTED BY LAW, DOVE AND
          ITS OPERATORS SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR
          PUNITIVE DAMAGES.
        </p>
      </section>
    </LegalShell>
  );
}

export function PrivacyPolicyPage() {
  return (
    <LegalShell
      title="Privacy Policy"
      subtitle="Effective Date: December 3, 2026 · GDPR, CCPA & COPPA Aligned"
      icon={<Lock className="h-5 w-5" aria-hidden />}
    >
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          1. Information We Collect
        </h2>
        <p>
          We collect information you provide directly: account name, email address, hashed password
          (never plaintext), timezone, habit schedules, check-ins, workout logs, calendar busy
          blocks, and optional voice transcripts when you activate microphone input.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          2. Cookies &amp; Non-Essential Tracking
        </h2>
        <p>
          Essential authentication tokens and offline sync state are required to operate the app.
          Non-essential tracking or analytics scripts are blocked by default until you explicitly
          click &ldquo;Accept&rdquo; in our Cookie Consent Banner.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          3. Your GDPR &amp; CCPA Rights (Export &amp; Permanent Deletion)
        </h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Right to Access &amp; Portability:</strong> Visit{' '}
            <Link to="/settings" className="font-semibold underline">
              Settings → Privacy &amp; Data
            </Link>{' '}
            and click <strong>Download My Data</strong> to export all stored records as clean JSON or
            CSV.
          </li>
          <li>
            <strong>Right to Erasure (&ldquo;Delete My Account&rdquo;):</strong> Click{' '}
            <strong>Delete My Account and All Data</strong> in Settings to permanently wipe your
            user record, habits, check-ins, workouts, calendar blocks, and logs from our database.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          4. Children&rsquo;s Privacy (COPPA)
        </h2>
        <p>
          Dove does not knowingly collect personal information from children under 13 years of age.
          Our signup flow includes an age gate blocking users under 13. If you believe a child
          under 13 has provided personal data, contact{' '}
          <a href="mailto:privacy@mirodove.app" className="font-semibold underline">
            privacy@mirodove.app
          </a>{' '}
          for immediate removal.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          5. Security &amp; Row-Level Isolation
        </h2>
        <p>
          All secrets and API keys remain strictly on server-side environment variables. PostgreSQL
          Row-Level Security (RLS), HTTPS transport, strict Content-Security-Policy (CSP) headers,
          and input sanitization protect your records against unauthorized access, XSS, and SQL
          injection.
        </p>
      </section>
    </LegalShell>
  );
}

export function DmcaPolicyPage() {
  const [claimantName, setClaimantName] = useState('');
  const [claimantEmail, setClaimantEmail] = useState('');
  const [workDescription, setWorkDescription] = useState('');
  const [infringingLocation, setInfringingLocation] = useState('');
  const [goodFaithStatement, setGoodFaithStatement] = useState(false);
  const [accuracyStatement, setAccuracyStatement] = useState(false);
  const [signature, setSignature] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!goodFaithStatement || !accuracyStatement) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.submitDmca({
        claimantName: sanitizePlainText(claimantName),
        claimantEmail: claimantEmail.trim(),
        workDescription: sanitizePlainText(workDescription),
        infringingLocation: sanitizePlainText(infringingLocation),
        goodFaithStatement: true,
        accuracyStatement: true,
        signature: sanitizePlainText(signature),
      });
      setReferenceId(res.referenceId);
    } catch (err) {
      setError(err as ApiError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LegalShell
      title="DMCA Copyright Policy"
      subtitle="Digital Millennium Copyright Act (17 U.S.C. § 512) Takedown & Counter-Notice Procedure"
      icon={<ShieldCheck className="h-5 w-5" aria-hidden />}
    >
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          1. Submitting a DMCA Takedown Notice
        </h2>
        <p>
          Dove respects intellectual property rights. If you believe content hosted or generated on
          Dove infringes your copyright, send a written notice containing all elements required under{' '}
          <strong>17 U.S.C. § 512(c)(3)</strong> to our Designated Copyright Agent:
        </p>
        <div className="space-y-1 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-white/10 dark:bg-white/[0.04]">
          <p className="font-semibold">Designated DMCA Copyright Agent — Mirodove / Dove OS</p>
          <p>Agent: Legal Compliance Officer, Mirodove Technologies</p>
          <p>Mailing Address: Ndola, Copperbelt, Zambia (attn: DMCA Agent)</p>
          <p>Email: dmca@mirodove.app</p>
          <p>Subject line: &ldquo;DMCA Takedown Request&rdquo;</p>
          <p className="pt-1 text-[11px] text-zinc-600 dark:text-zinc-400">
            Notice under 17 U.S.C. § 512(c)(2): Safe-harbor eligibility for user-uploaded images
            requires maintaining an active Designated Agent registration in the U.S. Copyright Office
            DMCA Directory.
          </p>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-xs">
          <li>Physical or electronic signature of the copyright owner or authorized agent.</li>
          <li>Identification of the copyrighted work claimed to have been infringed.</li>
          <li>Identification of the allegedly infringing material and its exact URL or location.</li>
          <li>Your contact information (full name, mailing address, phone number, email).</li>
          <li>A statement of good-faith belief that the disputed use is not authorized.</li>
          <li>
            A statement under penalty of perjury that the notice is accurate and you are authorized
            to act on behalf of the copyright owner.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          2. Counter-Notification &amp; Repeat Infringer Policy
        </h2>
        <p>
          Users whose content is removed may submit a written counter-notice under 17 U.S.C. §
          512(g)(3) to <strong>dmca@mirodove.app</strong>. Dove terminates accounts of repeat
          copyright infringers in appropriate circumstances.
        </p>
      </section>

      <section className="space-y-3 border-t border-zinc-200 pt-5 dark:border-white/10">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          3. Online DMCA Takedown Form
        </h2>
        {referenceId ? (
          <Alert tone="info" title="DMCA Notice Received">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
              <span>
                Your takedown request was logged under reference ID <code>{referenceId}</code>.
              </span>
            </div>
          </Alert>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <ErrorAlert error={error} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="dmca-name">
                  Full Legal Name
                </label>
                <input
                  id="dmca-name"
                  className="input"
                  required
                  value={claimantName}
                  onChange={(e) => setClaimantName(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="dmca-email">
                  Email Address
                </label>
                <input
                  id="dmca-email"
                  type="email"
                  className="input"
                  required
                  value={claimantEmail}
                  onChange={(e) => setClaimantEmail(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="dmca-work">
                Description of Copyrighted Work
              </label>
              <textarea
                id="dmca-work"
                className="input min-h-20"
                required
                minLength={10}
                value={workDescription}
                onChange={(e) => setWorkDescription(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="dmca-loc">
                URL or Location of Infringing Material
              </label>
              <input
                id="dmca-loc"
                className="input"
                required
                minLength={5}
                value={infringingLocation}
                onChange={(e) => setInfringingLocation(e.target.value)}
              />
            </div>
            <label className="flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={goodFaithStatement}
                onChange={(e) => setGoodFaithStatement(e.target.checked)}
                required
                className="mt-0.5 h-4 w-4 accent-[#151717]"
              />
              <span>
                I have a good-faith belief that use of the material in the manner complained of is
                not authorized by the copyright owner, its agent, or the law.
              </span>
            </label>
            <label className="flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={accuracyStatement}
                onChange={(e) => setAccuracyStatement(e.target.checked)}
                required
                className="mt-0.5 h-4 w-4 accent-[#151717]"
              />
              <span>
                Under penalty of perjury, the information in this notification is accurate and I am
                the copyright owner or authorized to act on the owner&rsquo;s behalf.
              </span>
            </label>
            <div>
              <label className="label" htmlFor="dmca-sig">
                Electronic Signature (type full legal name)
              </label>
              <input
                id="dmca-sig"
                className="input"
                required
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
              />
            </div>
            <Button type="submit" loading={submitting}>
              Submit DMCA Takedown Notice
            </Button>
          </form>
        )}
      </section>
    </LegalShell>
  );
}
