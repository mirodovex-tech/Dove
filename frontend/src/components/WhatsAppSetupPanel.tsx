import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
type TestSetup = {
  userId: string;
  operatorPinned: boolean;
  ready: boolean;
  receiveOnly: true;
  callbackPath: string;
  assets: { phoneNumberId: string | null; wabaId: string | null } | null;
  connections: {
    id: string;
    phoneNumberId: string;
    wabaId: string;
    status: string;
    expiresAt: string | null;
  }[];
  lastEventReceivedAt: string | null;
};
type Status = {
  state: string;
  connected: boolean;
  connectionEnabled: boolean;
  sendingEnabled: boolean;
  plan: {
    tier: string;
    maxBusinessNumbers: number;
    dailyAiOperations: number;
    personalDraftHandoff: false;
    personalInboxRead: false;
    personalAutomaticSend: false;
  };
  notice: string;
  setupSteps: string[];
  testSetup?: TestSetup;
};
export function WhatsAppSetupPanel() {
  const [state, setState] = useState<Status | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [approved, setApproved] = useState(false);
  useEffect(() => {
    let alive = true;
    api<Status>('/whatsapp/status')
      .then((value) => {
        if (alive && value.plan) setState(value);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, []);
  async function refresh() {
    setBusy(true);
    setError('');
    try {
      setState(await api<Status>('/whatsapp/status'));
      setApproved(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not refresh setup.');
    } finally {
      setBusy(false);
    }
  }
  async function act(action: 'connect' | 'disconnect') {
    if (action === 'connect' && (!approved || !state?.testSetup?.assets)) return;
    setBusy(true);
    setError('');
    try {
      await api(`/whatsapp/${action}`, {
        method: 'POST',
        body: action === 'connect' ? { approveReceiveOnly: true, ...state!.testSetup!.assets } : {},
      });
      setState(await api<Status>('/whatsapp/status'));
      setApproved(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Setup action failed.');
    } finally {
      setBusy(false);
    }
  }
  const test = state?.testSetup,
    canConnect = !!state?.connectionEnabled && state.plan.maxBusinessNumbers > 0;
  // Customer-facing status must not read like an operator installation guide.
  // This is presentation only; backend owner pinning remains authoritative.
  if (!state)
    return (
      <section
        className="ws-card"
        style={{ padding: 24 }}
        aria-labelledby="whatsapp-heading"
        data-testid="whatsapp-setup"
      >
        <h2 id="whatsapp-heading">WhatsApp Business</h2>
        {error ? (
          <>
            <p role="alert">We couldn’t check availability. Please try again.</p>
            <button
              type="button"
              className="ws-button"
              disabled={busy}
              onClick={() => void refresh()}
            >
              {busy ? 'Checking…' : 'Try again'}
            </button>
          </>
        ) : (
          <p role="status">Checking availability…</p>
        )}
      </section>
    );
  if (!test?.operatorPinned && !state.connected && !test?.connections.length)
    return (
      <section
        className="ws-card"
        style={{ padding: 24 }}
        aria-labelledby="whatsapp-heading"
        data-testid="whatsapp-setup"
      >
        <div className="ws-card-heading">
          <h2 id="whatsapp-heading">WhatsApp Business</h2>
          <span className="ws-pill">Not available yet</span>
        </div>
        <p className="settings-help">
          WhatsApp Business isn’t available to connect on this account yet. There’s nothing you need
          to configure.
        </p>
        <p className="settings-help">
          Personal WhatsApp chats aren’t supported. Dove cannot send WhatsApp messages or schedule
          them.
        </p>
        {error && <p role="alert">We couldn’t refresh availability. Please try again.</p>}
        <button type="button" className="ws-button" disabled={busy} onClick={() => void refresh()}>
          {busy ? 'Checking…' : 'Check availability'}
        </button>
      </section>
    );
  return (
    <section
      className="rounded-3xl border border-line bg-paper p-6"
      aria-labelledby="whatsapp-heading"
      data-testid="whatsapp-setup"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="whatsapp-heading" className="text-lg font-extrabold">
          WhatsApp Business
        </h2>
        <span className="rounded-full border border-line bg-cream px-3 py-1 text-xs font-bold">
          {state?.connected ? 'Test connected · receive only' : 'Setup required · not connected'}
        </span>
      </div>
      <p className="mt-3 text-sm text-muted">
        Business numbers only. Customer onboarding, reviewed messages and optional trusted-contact
        rules are planned. Personal inbox access and personal-account sending are not included.
      </p>
      {error && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          WhatsApp setup: {error}
        </p>
      )}
      {state && (
        <>
          <p className="mt-3 text-sm">
            <strong className="capitalize">{state.plan.tier}</strong> allocation:{' '}
            {state.plan.maxBusinessNumbers} business number
            {state.plan.maxBusinessNumbers === 1 ? '' : 's'} · up to {state.plan.dailyAiOperations}{' '}
            AI-assisted WhatsApp operations/day once enabled.
          </p>
          <p className="mt-2 text-xs text-muted">
            Existing Dove AI/token limits also apply. Meta usage charges are separate. No billing is
            activated by viewing this page.
          </p>
          <details className="mt-4 rounded-xl border border-line p-3">
            <summary className="cursor-pointer text-sm font-bold">How setup will work</summary>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted">
              {state.setupSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
        </>
      )}
      {test && (
        <div className="mt-4 rounded-xl border border-line p-4 text-sm">
          <strong>Limited receive-only test</strong>
          <p className="mt-2 text-muted">Your signed-in Dove user ID (not a password):</p>
          <code className="mt-1 block break-all select-all" data-testid="whatsapp-user-id">
            {test.userId}
          </code>
          <p className="mt-2 text-xs text-muted">
            The operator must pin this exact ID in server settings. An email address alone cannot
            claim a business connection.
          </p>
          {!test.ready && (
            <p className="mt-3 text-muted">
              Operator configuration is incomplete or this account is not enabled for the limited
              test.
            </p>
          )}
          {test.assets && (
            <dl className="mt-3 space-y-1">
              <dt className="font-bold">Configured Phone number ID</dt>
              <dd className="break-all">{test.assets.phoneNumberId ?? 'Not configured'}</dd>
              <dt className="font-bold">Configured WhatsApp Business Account ID</dt>
              <dd className="break-all">{test.assets.wabaId ?? 'Not configured'}</dd>
            </dl>
          )}
          {canConnect && !state?.connected && (
            <label className="mt-4 flex items-start gap-3">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
                disabled={busy}
                className="mt-1"
              />
              <span>
                I authorize Dove to verify access to these exact Meta test assets and receive their
                test events for up to 24 hours (or token expiry). Events are encrypted and
                quarantined for up to seven days plus cleanup delay. No AI processing, replies,
                outgoing messages, scheduling, billing activation or number migration.
              </span>
            </label>
          )}
          {test.connections.map((connection) => (
            <p className="mt-3 break-all text-xs" key={connection.id}>
              Test asset {connection.phoneNumberId}: {connection.status}
              {connection.expiresAt
                ? ` · authorization ends ${new Date(connection.expiresAt).toLocaleString()}`
                : ''}
            </p>
          ))}
          <p className="mt-3 text-xs">
            Latest stored test event:{' '}
            {test.lastEventReceivedAt
              ? new Date(test.lastEventReceivedAt).toLocaleString()
              : 'None yet'}
          </p>
          <p className="mt-3 text-xs text-muted">
            Callback URL (configure only after server setup is enabled):
          </p>
          <code className="block break-all text-xs">
            {window.location.origin}
            {test.callbackPath}
          </code>
        </div>
      )}
      <div className="mt-4 rounded-xl bg-cream p-4 text-sm">
        <strong>Trusted rules won’t mean unrestricted sending.</strong>
        <p className="mt-2 text-muted">
          A rule will name one business connection, one recipient, allowed message categories, a
          daily cap and an expiry. It must be explicitly approved and can be revoked. Other requests
          need review; Meta restrictions and cost checks still apply.
        </p>
      </div>
      {!state?.connected && (
        <button
          type="button"
          disabled={!canConnect || !approved || busy}
          onClick={() => void act('connect')}
          className="mt-4 min-h-11 rounded-xl border border-line px-4 py-2.5 text-sm font-bold disabled:opacity-50"
        >
          {canConnect
            ? 'Verify and connect receive-only test'
            : 'Connect WhatsApp Business — awaiting setup'}
        </button>
      )}
      {test && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void refresh()}
          className="ml-2 mt-4 min-h-11 rounded-xl border border-line px-4 py-2.5 text-sm font-bold disabled:opacity-50"
        >
          Refresh test status
        </button>
      )}
      {test?.connections.some((c) => c.status !== 'revoked') && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void act('disconnect')}
          className="ml-2 mt-4 min-h-11 rounded-xl border border-line px-4 py-2.5 text-sm font-bold disabled:opacity-50"
        >
          Disconnect test and delete stored events
        </button>
      )}
      <p className="mt-3 text-xs text-muted">
        {state?.notice ?? 'Setup status loading.'} Message sending, rule editing and scheduling are
        disabled. Never paste passwords or access tokens into a chat.
      </p>
    </section>
  );
}
