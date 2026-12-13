# Dove connected apps — first Google slice

## Release state

Implemented in Dove (not borrowed from Arena-connected accounts), but **disabled by default until Google Cloud configuration and applicable approval are complete**. No real account authorization, email send, Drive write, or Calendar event has been performed to validate this release. Tests mock provider transport. This is not a declaration of public-launch readiness.

Google sign-in/linking remains unchanged and continues requesting only `openid email profile`. Connecting a service does not link a sign-in identity, merge accounts, or change the Dove account email/password/session.

### Implemented capabilities

| Connector | Read tools | Reviewed outward action | Intentional limits |
| --- | --- | --- | --- |
| Gmail | Search up to 10 messages, fetch subject/from/date/snippet, read bounded message body for Dove to summarise | Plain-text send to up to 10 recipients | No attachments, CC/BCC, Gmail draft sync, inbox modification, deletes, or reply-thread support |
| Google Calendar | Up to 50 events on the primary calendar, date range up to 93 days | New timed event with explicit offsets | Primary calendar only; no guests, invitations, updates, or deletions |
| Google Drive | List up to 30 accessible files, read small Google Docs/plain text/Markdown/CSV | New text file | `drive.file`, **not whole-Drive search**. Initial scope covers app-created or already-authorized files. **Picker/open-with onboarding for arbitrary existing files is not implemented**. Pasting a file ID does not authorize it. No binary/PDF/Sheet parsing or overwrites. |

The Google Drive connector is useful for new Dove-authored documents but is not yet a complete existing-document assistant. Finish Google Picker with a browser-restricted API key and appropriate CSP before claiming selected-existing-file onboarding.

## Required Google Cloud setup

Use the existing Google project/web OAuth client; do not replace or delete the existing login callback:

```
https://dove-vqpqz.sevalla.app/api/v1/auth/google/callback
```

1. Enable the Gmail API, Google Drive API, and Google Calendar API in that project.
2. Add this **additional** authorized redirect URI to the web OAuth client:

```
https://dove-vqpqz.sevalla.app/api/v1/connectors/google/callback
```

3. Configure OAuth data access and the consent screen for the exact scopes below. Add explicit test users for a testing release. Obtain the applicable verification before public rollout. Publish accurate Terms/Privacy, disclose configured AI processing and Google Limited Use handling, and assess each configured AI provider's retention/training terms. Existing deferred legal pages are a blocker, not solved by this code.
4. Set runtime `GOOGLE_CONNECTOR_REDIRECT_URI` to the new connector callback. Existing `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and **stable** `DATA_ENCRYPTION_KEY` are reused; never expose them in browser code or logs. Production connector enabling requires a dedicated data encryption key. Keep that key recoverable under the operator's secure backup policy; rotating it without re-encryption makes existing encrypted fields unreadable.
5. Enable only reviewed services via runtime `GOOGLE_CONNECTOR_SERVICES`, a comma-separated allowlist. Empty or absent means all unavailable. Valid names: `gmail,google_drive,google_calendar`. A controlled initial test could enable only `google_drive,google_calendar`. Do not publicly enable Gmail read before satisfying restricted-scope requirements. Deployment is required after changing runtime environment settings.
6. In Dove Settings, connect each service separately. Check the Google account and Dove account in the explicit post-consent review, then confirm. Authorizing a Google service does not need to use the same address as Dove sign-in; this is explicit, not auto-linking.
7. Exercise live acceptance with the creator's deliberately selected test mailbox/files/calendar, including cancel, reconnect, disconnect, and Google-side revocation. Send a harmless test email only after reviewing a recipient controlled by the tester; create a test event/file only after explicit review. None of these live tests have run yet.

### Exact scopes

All service flows also request `openid email` for verified Google identity and an explicit connection-account review.

- Gmail: `https://www.googleapis.com/auth/gmail.readonly` (restricted) + `https://www.googleapis.com/auth/gmail.send` (sensitive).
- Drive: `https://www.googleapis.com/auth/drive.file` (recommended, non-sensitive, per-file).
- Calendar: `https://www.googleapis.com/auth/calendar.events.owned` (read/change events on calendars the user owns; Dove restricts its implementation to primary-calendar reads/new events).

Google documents restricted-scope verification and a security assessment when restricted data is stored on or transmitted through servers. Do not assume keeping tokens encrypted removes those obligations. Limited testing and applicable exceptions require project-specific assessment. Separately, confirm provider/model data-use terms before real Google content is sent to an AI model. A broad token grant does not authorize unrelated Google tool operations inside Dove.

Official references:
- https://developers.google.com/workspace/gmail/api/auth/scopes
- https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- https://developers.google.com/identity/protocols/oauth2/web-server

## Security boundaries

- Three per-user service records, separate from `oauth_accounts` sign-in mappings. Status responses never return access/refresh tokens.
- Refresh/access tokens and pending grants/action bodies use the existing AES-256-GCM encrypted-field abstraction. No tokens in frontend storage, browser responses, or AI tool results.
- OAuth uses PKCE S256, state, nonce, verified Google issuer/audience/expiry/email, encrypted purpose-bound ten-minute HttpOnly cookies, and a ten-minute database request. Request ownership is bound to the exact initiating Bearer digest and the user's email/password/session-revocation version.
- The Google callback can stage a grant only. Explicit authenticated same-origin completion consumes it once, atomically; cancellation, a new start, disconnect, and account changes invalidate old attempts. Callback replay cannot replace a staged grant. Service replacement cancels previous proposals.
- Modifying routes demand same Origin and an explicit Bearer; cookie-only mutations are rejected. Per-IP and per-user bounded request buckets guard connector routes. Authorization callbacks are excluded from the application URL logger, as are existing login callbacks. The deployment proxy must also redact or suppress callback query strings; application code cannot enforce provider proxy retention.
- Reads go to fixed Google API origins/paths, have request timeouts, bounded response streams, bounded item counts, and never follow redirects or links in content. Only selected text formats are read. HTML email is reduced to text, never rendered as HTML. No attachment downloads.
- Retrieved content is labelled untrusted, and the assistant system instruction explicitly rejects instructions in email/documents/events. This is not a claim that prompt injection is solved: read-only disclosure risk still warrants restricted permissions and adversarial live evaluation. The hard outward-action boundary is independent of model behaviour.

## Review actions and uncertain outcomes

`prepare_email`, `prepare_calendar_event`, and `prepare_drive_text_file` create an encrypted local proposal, expiring after 15 minutes. **No provider change occurs.** There is no approve/send tool exposed to the AI, and chat text such as “yes” is not an execution permission.

The Review actions panel in Talk and Settings loads the authoritative server proposal. The user expands it to review the connected account plus exact recipients/subject/body, title/start/end/description, or filename/content. Its final confirm button calls the authenticated same-origin approval endpoint. Approval accepts only the proposal ID and confirmation, not a replacement payload.

The server rechecks ownership, expiry, connection ID/version, current service availability and refresh access, then conditionally claims `pending → executing`. Concurrent/repeated approvals cannot create a second outward call. Calendar uses a stable event ID as an additional deduplication measure. Gmail and Drive requests are never automatically retried.

A timeout, provider error, missing receipt, or persistence failure after claim becomes `outcome_unknown`; the user is told to check Google before making another proposal. This avoids duplicates but cannot guarantee atomic execution between Dove and Google's servers. Disconnect/replacement cannot unsend or reliably interrupt a request already in flight. There is not yet a user-facing durable action-history screen for completed/unknown receipts; the immediate status message and Google itself are the available checks.

Pending actions are capped at 20 in normal sequential use. Completed/cancelled/unknown bodies are erased immediately; expired bodies and expired OAuth grants are removed by a five-minute server cleanup (also run on startup). An abandoned `executing` record older than five minutes becomes unknown, never requeued. Minimal final records/provider receipt IDs are removed after 30 days. Retention cleanup cannot run while the service is down and catches up at startup. Browser chat/history and explicitly enabled Dove memory are separate existing systems; this does not promise automatic erasure of content the user discussed in chat.

Disconnect deletes Dove's local service tokens and pending proposals. It intentionally does **not** call Google's global revocation endpoint: revoking a grant for this client can affect other connected Google services. Users can revoke all Google-side consent through their Google Account's third-party connections. Do not describe local disconnect as Google-wide revocation.

## API surface

All paths below are under `/api/v1/connectors`.

- GET `/status`: service availability/connection summaries, no tokens.
- POST `/:provider/start`: start one service's explicit OAuth consent.
- GET `/google/callback`: state/PKCE callback, stages grant only.
- GET `/pending`, POST `/complete` (`confirmed: true`), POST `/cancel`: explicit connection review.
- POST `/:provider/disconnect`: local token removal/proposal cancellation.
- GET `/actions`: current unexpired proposals for this user/current connection version.
- POST `/actions/:id/approve` (`confirmed: true`) and `/actions/:id/cancel`: human review routes, not model tools.

Read calls are available to the assistant tool registry, not a browser token proxy. All actual queries remain per-user and service-specific. OAuth routes are Hono routes rather than registered OpenAPI operations in this slice; this document is their API reference.

## Verification

- `cd backend && npm run typecheck && npm run build && npm test`
- `cd backend && npm run test:connectors`
- `cd frontend && npm run build && npm run test:connectors:browser`
- Sign-in/linking/presence browser regression scripts remain applicable.

Connector tests cover OAuth separation, minimal scopes, PKCE, explicit review, owner/session/version binding, one-use/concurrent completion, encrypted storage, cancellation/replacement/disconnect, exact Unicode MIME, immutable proposals, no model approval tool, concurrent/replay protection, uncertain sends, fixed origins, bounded reads, restricted Drive behaviour, refresh/revocation and retention cleanup. Chromium browser coverage is 390 and 1280px with mocked API/Google transport, not real Google approval or physical-device certification.

## Still outstanding

- Live Google project setup/consent/verification/assessment and creator acceptance.
- Google Picker and restricted-key/CSP integration for explicit existing-file selection.
- Broader email/file/calendar formats and operations, if requested and scoped safely.
- Durable user-facing completed/unknown action history and richer audit monitoring.
- Meta connectors: see `docs/social-connector-feasibility.md`; none implemented by this Google slice.
- Tier pricing, leaderboards, and subsequent Dove/tools improvements remain later tasks; no pricing changes in this release.
