# Google sign-up and sign-in

Dove uses a server-side OpenID Connect authorization-code flow, alongside native email/password and optional Clerk authentication. Google API tokens are neither retained nor sent to the frontend. Scopes are only `openid email profile` (no Gmail, Calendar or Drive access).

## Deployment settings

Create a Google OAuth **Web application** client with:

- JavaScript origin: `https://dove-vqpqz.sevalla.app`
- Exact redirect URI: `https://dove-vqpqz.sevalla.app/api/v1/auth/google/callback`

Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` in Sevalla as **runtime-only** variables. Mark the secret secret/masked. The Client ID is the bare value ending in `.apps.googleusercontent.com`, without `https://`. Do not put secrets in frontend `VITE_` settings, source control, screenshots or logs. Redeploy to apply settings.

While the Google app is External / Testing, add intended testers under Google Auth Platform → Audience → Test users. Workspace administrator restrictions can also block consent. Publishing/verification status is managed in Google, not by Dove's deployment.

## Flow

1. Both Google buttons navigate to `GET /api/v1/auth/google/start`.
2. Server generates independent cryptographic state, nonce and PKCE verifier. A purpose-bound AEAD-encrypted HttpOnly, SameSite=Lax cookie (Secure in production) expires after ten minutes. Google receives only the S256 challenge, never the verifier/secret.
3. Callback checks the browser-bound state before exchanging the code server-side, then validates the ID token with Google's JWKS: RS256 signature, issuer, audience, required subject/iat/expiry/nonce/email claims; additionally matching nonce and a verified email are mandatory.
4. A short-lived encrypted HttpOnly pending-identity cookie carries the verified subject to `/auth/google/complete`. No access token is placed in a redirect, query or fragment. All Google auth route responses are no-store, and app request logging skips those routes to avoid logging callback codes.
5. Completion requires an exact matching Origin, including when no Dove access cookie exists. New users explicitly confirm age 13+ and terms/privacy acceptance. User plus `(google, sub)` mapping are inserted in one transaction. Returning Google users are identified by stable Google subject, not mutable email.
6. Email collision with a password or other-provider account is blocked with instructions to use the original method. Automatic email-based linking is intentionally NOT implemented. Existing password-account owners can explicitly link from Settings after password reconfirmation; see [Google account linking](google-account-linking.md).
7. The JSON completion response issues a native Dove session. AuthContext deliberately adopts its bearer token and user, so refresh and authenticated app requests work through the existing native mechanism.

Google cookies are short-lived browser credentials: protect HTTPS and the app's encryption/JWT keys. Deleting a cookie is not server-side revocation of a copied cookie; the pending cookie remains valid until its ten-minute expiry. Google authorization codes themselves are one-use at Google's token endpoint. The initial sign-in implementation required no migration; explicit Settings-based linking adds migration `0009_google_account_linking` (no new dependencies).

## Checks

- `cd backend && npm run typecheck && npm run build && npm test`
- `cd frontend && npm run build`
- Start Vite preview on port 5173, then `npm run test:google:browser`.
- Backend tests cover PKCE, state, cancellation, verified email/nonce, token failures, actual RSA verification and tampering, issuer/audience/expiry/algorithm checks, age/terms enforcement, existing-account collision, Origin/expiry/plaintext-cookie rejection, session adoption, returning Google users, config secrecy and throttling.
- Browser tests at 390/1280px cover navigation, error rendering, explicit age/terms checks, native-token adoption and reload, returning-user completion and visible email collision. Google/API transport is mocked. They do not certify real Google consent or physical-phone behavior.
- Production smoke check `/api/v1/auth/config` → `googleEnabled: true`, Google start → 302 to Google with exact callback, and malformed callback → safe login error without a session.
- Final real-account acceptance is a creator/test-user action. Never automate entering their Google password or ask them to share it.

## Existing limitations, not silently changed here

- Existing password accounts can now use the explicit Settings → Google sign-in flow described in [Google account linking](google-account-linking.md). The login button never silently links by email.
- Age is self-attested, not identity/age-document verification.
- The app has no published Terms/Privacy document routes in this repository. This change records explicit consent flags but does not write or certify legal policies; creator-approved accessible policy documents remain a launch follow-up.
- Existing frontend token storage, token lifetime/refresh and local-only logout behavior remain unchanged. Linking specifically requires the initiating Bearer token again at completion, not only a leftover auth cookie. This change is not a broader session-management or legal-compliance audit.
