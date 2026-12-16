import { useEffect, useState } from 'react';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';

type Provider = 'gmail' | 'google_drive' | 'google_calendar';
const names: Record<Provider, string> = {
  gmail: 'Gmail',
  google_drive: 'Google Drive',
  google_calendar: 'Google Calendar',
};
const button = 'rounded-xl border border-line px-4 py-2.5 text-sm font-bold disabled:opacity-50';
type Connector = {
  provider: Provider;
  enabled: boolean;
  status: string;
  email?: string;
  description: string;
};
type Pending = { provider: Provider; accountEmail: string; googleEmail: string; scopes: string[] };
export function ConnectedAppsPanel() {
  const [params] = useSearchParams();
  const location = useLocation(),
    navigate = useNavigate();
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const review = params.get('connector') === 'review';
  const callbackError = params.get('connector_error');
  useEffect(() => {
    let active = true;
    setLoaded(false);
    setError('');
    setPending(null);
    api<{ connectors: Connector[] }>('/connectors/status')
      .then(async (value) => {
        if (!active) return;
        setConnectors(Array.isArray(value.connectors) ? value.connectors : []);
        if (review) {
          const value = await api<Pending>('/connectors/pending');
          if (active) setPending(value);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [review, retry]);
  function clearReview() {
    const next = new URLSearchParams(params);
    next.delete('connector');
    next.delete('connector_error');
    navigate(
      {
        pathname: location.pathname,
        search: next.toString() ? '?' + next.toString() : '',
        hash: location.hash,
      },
      { replace: true },
    );
    setPending(null);
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the connection.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="rounded-3xl border border-line bg-white p-5 sm:p-6"
      aria-labelledby="connected-apps-heading"
    >
      <h2 id="connected-apps-heading" className="text-lg font-extrabold">
        Connected apps
      </h2>
      <p className="mt-2 text-sm text-muted">
        Choose a service, approve access with Google, then confirm the account here. This is
        separate from Google sign-in. Nothing is sent or created without your review.
      </p>
      {callbackError && (
        <p className="mt-3 text-sm" role="alert">
          {callbackError === 'cancelled'
            ? 'Google connection cancelled.'
            : callbackError === 'permissions'
              ? 'The required permissions were not granted. You can try again.'
              : 'Google connection could not finish. Start again or check provider setup.'}
        </p>
      )}
      {!loaded && (
        <p className="mt-3 text-sm" role="status">
          Checking your connections…
        </p>
      )}
      {error && (
        <div className="mt-3">
          <p className="text-sm text-red-700" role="alert">
            {error}
          </p>
          <button
            type="button"
            className={button}
            disabled={busy || !loaded}
            onClick={() => setRetry((v) => v + 1)}
          >
            Retry connections
          </button>
        </div>
      )}
      {notice && (
        <p className="mt-3 text-sm" role="status">
          {notice}
        </p>
      )}
      {pending && (
        <div className="mt-4 rounded-2xl border border-line p-4" data-testid="connector-review">
          <h3 className="font-bold">Review {names[pending.provider]} connection</h3>
          <p className="mt-2 text-sm break-all">
            <strong>Dove account:</strong> {pending.accountEmail}
          </p>
          <p className="mt-2 text-sm break-all">
            <strong>Google account granting access:</strong> {pending.googleEmail}
          </p>
          <p className="mt-2 text-sm">
            This grants service access only; it does not link sign-in accounts, merge data, or
            change your Dove login. Reconnecting replaces the previous connection for this service
            and cancels its pending actions.
          </p>
          <details className="mt-2 text-sm">
            <summary>Permissions</summary>
            <ul className="mt-2 space-y-1 break-all">
              {pending.scopes.map((scope) => (
                <li key={scope}>{scope}</li>
              ))}
            </ul>
          </details>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={busy || !loaded}
              onClick={() =>
                void run(async () => {
                  await api('/connectors/complete', { method: 'POST', body: { confirmed: true } });
                  clearReview();
                  setRetry((v) => v + 1);
                  setNotice('Service connected. Your Dove sign-in is unchanged.');
                })
              }
            >
              Confirm connection
            </button>
            <button
              type="button"
              className={button}
              disabled={busy || !loaded}
              onClick={() =>
                void run(async () => {
                  await api('/connectors/cancel', { method: 'POST' });
                  clearReview();
                  setNotice('Connection cancelled.');
                })
              }
            >
              Cancel connection
            </button>
          </div>
        </div>
      )}
      <div className="mt-4 space-y-4">
        {connectors.map((connector) => (
          <article key={connector.provider} className="rounded-2xl border border-line p-4">
            <h3 className="font-bold">{names[connector.provider]}</h3>
            <p className="mt-1 text-sm text-muted">{connector.description}</p>
            <p className="mt-2 text-sm break-all">
              {!connector.enabled
                ? 'Awaiting provider setup — not available yet.'
                : connector.status === 'connected'
                  ? `Connected: ${connector.email}`
                  : connector.status === 'reconnect_required'
                    ? 'Access needs reconnecting.'
                    : 'Not connected.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={button}
                disabled={busy || !loaded || !connector.enabled || Boolean(pending)}
                onClick={() =>
                  void run(async () => {
                    const value = await api<{ authorizationUrl: string }>(
                      `/connectors/${connector.provider}/start`,
                      { method: 'POST' },
                    );
                    const url = new URL(value.authorizationUrl);
                    if (url.origin !== 'https://accounts.google.com')
                      throw new Error('Unexpected authorization address.');
                    window.location.assign(url.toString());
                  })
                }
              >
                {connector.status === 'disconnected'
                  ? `Connect ${names[connector.provider]}`
                  : `Reconnect ${names[connector.provider]}`}
              </button>
              {connector.status !== 'disconnected' && (
                <button
                  type="button"
                  className={button}
                  disabled={busy || !loaded}
                  onClick={() =>
                    void run(async () => {
                      await api(`/connectors/${connector.provider}/disconnect`, { method: 'POST' });
                      clearReview();
                      setRetry((v) => v + 1);
                      setNotice(
                        'Disconnected in Dove. Saved tokens and pending actions were removed. To revoke Google-side consent too, use your Google Account’s third-party connections. Revocation there may affect other Google services connected to Dove.',
                      );
                    })
                  }
                >
                  Disconnect {names[connector.provider]}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted">
        Content you ask Dove to read may be processed by Dove’s AI provider. Connecting an app does
        not import everything automatically.
      </p>
      <details className="mt-3 text-sm">
        <summary>What each app can access</summary>
        <p className="mt-2 text-xs text-muted">
          Gmail availability depends on Google approval. Drive is limited to Dove-created or
          already-shared files, not your whole Drive. Calendar uses your primary calendar. These
          connections do not provide personal WhatsApp or Facebook inbox access.
        </p>
      </details>
      <ConnectorActionReview refreshKey={retry} />
    </section>
  );
}

type Payload =
  | { kind: 'send_email'; to: string[]; subject: string; body: string }
  | { kind: 'create_event'; title: string; description: string; start: string; end: string }
  | { kind: 'create_text_file'; name: string; content: string };
type PendingAction = {
  id: string;
  provider: Provider;
  connectionEmail: string;
  payload: Payload;
  expiresAt: string;
};
export function ConnectorActionReview({ refreshKey = 0 }: { refreshKey?: number }) {
  const [actions, setActions] = useState<PendingAction[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    api<{ actions: PendingAction[] }>('/connectors/actions')
      .then((value) => {
        if (active) setActions(Array.isArray(value.actions) ? value.actions : []);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, retry]);
  async function act(id: string, action: 'approve' | 'cancel') {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const value = await api<{ status?: string }>(`/connectors/actions/${id}/${action}`, {
        method: 'POST',
        body: { confirmed: true },
      });
      setNotice(
        action === 'cancel'
          ? 'Action cancelled. Nothing sent or created.'
          : value.status === 'completed'
            ? 'Google confirmed the action completed.'
            : 'Check the connected service for the outcome.',
      );
      setSelected(null);
      setRetry((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not process this action.');
      setSelected(null);
      setRetry((v) => v + 1);
    } finally {
      setBusy(false);
    }
  }
  if (!actions.length && !error && !notice) return null;
  return (
    <section
      className="mt-4 rounded-2xl border border-line bg-white p-4 text-ink"
      aria-label="Review connected-app actions"
      style={{ maxHeight: '48vh', overflow: 'auto', overflowWrap: 'anywhere' }}
    >
      <h3 className="font-bold">Review actions</h3>
      <p className="mt-1 text-sm">
        Nothing is sent or created until you review the exact details and press the final
        confirmation. Proposals expire after 15 minutes.
      </p>
      {error && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-2 text-sm" role="status">
          {notice}
        </p>
      )}
      {actions.map((action) => {
        const p = action.payload,
          open = selected === action.id;
        const label =
          p.kind === 'send_email'
            ? `Email: ${p.subject}`
            : p.kind === 'create_event'
              ? `Calendar: ${p.title}`
              : `Drive: ${p.name}`;
        return (
          <article key={action.id} className="mt-3 border-t border-line pt-3">
            <button
              type="button"
              className={button}
              disabled={busy}
              aria-expanded={open}
              onClick={() => setSelected(open ? null : action.id)}
            >
              {open ? 'Hide details' : `Review ${label}`}
            </button>
            {open && (
              <div className="mt-3 text-sm" data-testid="connector-action-details">
                <p>
                  <strong>Service:</strong> {names[action.provider]}
                </p>
                <p className="mt-2">
                  <strong>Connected account:</strong> {action.connectionEmail}
                </p>
                {p.kind === 'send_email' ? (
                  <>
                    <p className="mt-2">
                      <strong>To:</strong> {p.to.join(', ')}
                    </p>
                    <p className="mt-2">
                      <strong>Subject:</strong> {p.subject}
                    </p>
                    <pre className="mt-2 whitespace-pre-wrap font-sans">{p.body}</pre>
                  </>
                ) : p.kind === 'create_event' ? (
                  <>
                    <p className="mt-2">
                      <strong>Title:</strong> {p.title}
                    </p>
                    <p className="mt-2">
                      <strong>Start:</strong> {p.start}
                    </p>
                    <p className="mt-2">
                      <strong>End:</strong> {p.end}
                    </p>
                    <p className="mt-2">Primary calendar only. No guests will be invited.</p>
                    <pre className="mt-2 whitespace-pre-wrap font-sans">{p.description}</pre>
                  </>
                ) : (
                  <>
                    <p className="mt-2">
                      <strong>New file:</strong> {p.name}
                    </p>
                    <pre className="mt-2 whitespace-pre-wrap font-sans">{p.content}</pre>
                  </>
                )}
                <p className="mt-2 text-xs">
                  Expires: {new Date(action.expiresAt).toLocaleString()}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={button}
                    disabled={busy || Date.parse(action.expiresAt) <= Date.now()}
                    onClick={() => void act(action.id, 'approve')}
                  >
                    {p.kind === 'send_email'
                      ? 'Confirm and send email'
                      : p.kind === 'create_event'
                        ? 'Confirm and create event'
                        : 'Confirm and create file'}
                  </button>
                  <button
                    type="button"
                    className={button}
                    disabled={busy}
                    onClick={() => void act(action.id, 'cancel')}
                  >
                    Cancel action
                  </button>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
