# Link Google to an existing Dove account

## User steps

1. Sign in to Dove using the existing email/password method.
2. Open **Settings → Google sign-in**.
3. Enter the **current Dove password**, not a Google password, and choose **Link Google account**. The password goes only to Dove's same-origin API over HTTPS.
4. Select an account on Google's own page.
5. Back in Settings, review the selected Google email and the existing Dove email. Nothing is linked merely by returning from Google.
6. Choose **Confirm Google link** or **Cancel linking**.

After a successful link, both existing email/password and **Continue with Google** sign in to the same Dove user ID. Existing data, email, password, subscription, age/terms records and memory settings are not replaced. No account merge takes place. Google signup's existing-email collision now directs users to sign in normally and link from Settings.

This is sign-in linking only, not permission to read Gmail, Calendar or Drive. Scopes remain `openid email profile`. The callback stays `/api/v1/auth/google/callback`; no Google Cloud or Sevalla settings change is required if the original Google login is configured.

## Security design

- All `/api/v1/auth/google/link/*` endpoints require a valid Dove session.
- Password-backed accounts must reconfirm their current password before OAuth starts. Mutation endpoints require the exact configured application Origin plus an active Bearer token; a leftover access cookie after local logout cannot start/complete linking.
- A new database-backed one-use request binds the flow to user ID, a SHA-256 digest of the exact initiating Bearer token, and a digest of the account's password hash/email/token-revocation version. Password plaintext and bearer tokens are not saved in this table.
- Each request expires in ten minutes. A changed account, password, email or session causes rejection. Starting a new request invalidates the user's older requests. Successful confirmation and cancellation consume requests server-side, so copied pending cookies cannot be replayed after either operation.
- Existing OAuth state, PKCE S256, nonce, verified-email and signed ID-token checks are shared with normal Google sign-in. Google tokens/secrets remain server-side and are not retained. Normal sign-in and linking use distinct encrypted HttpOnly cookie purposes; one cannot be substituted for the other.
- Google callback produces only a review cookie and Settings redirect. It neither writes the account link nor adopts a different login session.
- Final linking locks the target user and request inside a database transaction, rechecks the current account version/session/expiry, checks ownership, inserts the mapping and consumes the ticket atomically. Database uniqueness prevents Google subject ownership by two users and enforces at most one Google identity per Dove user.
- A Google identity linked elsewhere, or a Google email belonging to another existing Dove user, is blocked without moving, combining or deleting records. A different Google email is allowed only when it does not belong to another Dove account and the signed-in user explicitly reviews it. Dove's original email stays unchanged.
- Authentication endpoints retain IP throttling; password confirmation also has a per-user five-attempt/minute cap. These in-memory limits are per process, not a distributed global brute-force prevention service.
- A security email is attempted to the original Dove email after successful linking and recorded by the existing email audit service. Actual delivery depends on configured Resend/sender delivery; notification failure does not turn a committed link into a reported linking failure.
- Expired requests are unusable immediately but are not promised to disappear from storage at expiry: expired rows are cleaned on that user's next link start; user deletion cascades them. A maintenance job for global periodic cleanup is not included.

## Endpoints

- `GET /link/status`: linked/canLink/passwordRequired flags, no credential or Google subject disclosure.
- `POST /link/start`: `{ "password": "..." }`, returns the Google authorization URL and sets the browser-bound OAuth transaction cookie.
- `GET /link/pending`: returns the two emails for explicit review only after user/session/version checks.
- `POST /link/complete`: `{ "confirmed": true }`; returns `{ "linked": true }`, without replacing the current session.
- `POST /link/cancel`: invalidates pending requests from that session and clears linking cookies.

All paths above are relative to `/api/v1/auth/google`. Responses are no-store; app request logging excludes OAuth routes. Never paste passwords, provider secrets or cookies into chat or source control.

## Tests and deployment

Migration `0009_google_account_linking` adds `oauth_link_requests`, indexes, user-scoped RLS consistent with existing auth infrastructure, and the partial unique Google-per-user index. Standard application startup runs the migration. The change adds no dependencies or runtime variables.

```sh
cd backend
npm run test:google
npm run typecheck
npm run build
npm test

cd ../frontend
npm run build
# With Vite preview serving the rebuilt dist on :5173:
npm run test:google-linking:browser
npm run test:google:browser
```

Backend tests use embedded PostgreSQL/PGlite and mocked Google token transport. They verify both login methods reach the original user, no account fields are replaced, explicit review, wrong/missing password, auth/Origin/session binding, cancellation, expiry, changed account, one-use/replay rejection, competing completions and ownership collisions. PGlite does not certify every production PostgreSQL concurrency/isolation condition; transactions plus database uniqueness provide the production invariants.

Chromium tests at 390/1280px verify password errors, navigation, both-email review, cancellation, success/reload, existing bearer preservation, conflicts and expiry. Google and API transport are mocked; a real creator Google consent/link/sign-out/Google-sign-in test is still required. No physical-phone/Safari certification is implied.

## Deliberate scope limits

No silent email-based linking, no account merging, no Google identity replacement/unlinking, and no email change. Other-provider-only accounts without a Dove password are not offered this password-reconfirmation flow. Accounts created using Google already have their Google identity linked and need no extra step. A different external provider's fresh reauthentication flow is separate future work.
