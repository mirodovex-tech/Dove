# Dove password recovery

## User flow

- Sign in → **Forgot password?**, or visit `/forgot-password` directly.
- Enter the email on the existing Dove account. The API returns a uniform response for known/unknown addresses; the screen does not claim delivery is confirmed.
- Follow the recovery email to `/reset-password#token=...`. The page keeps the credential in component memory and removes the fragment from the current history entry. It does not save the token/password in localStorage/sessionStorage or auto-submit a reset. Refreshing after the fragment was scrubbed requires reopening the email link.
- Enter and confirm a new password: 8–128 characters with uppercase/lowercase/number/symbol, matching the existing backend requirements.
- Successful reset consumes the existing backend one-use, SHA-256-hashed, 30-minute token, updates the password and revocation timestamp, revokes existing sessions, and clears this browser's local auth state. Existing account data and ID remain unchanged. Sign in normally afterwards; no account creation or automatic Google linking occurs.

Old `/?resetToken=...` email links and `/reset-password?resetToken=...` links are routed to the new screen and scrubbed client-side for compatibility. An old query credential still reaches the initial web-server/proxy request; new emails use fragments to avoid that leak. The HTML includes a `no-referrer` meta policy. No claim is made that tokens already present in old URLs or previously shared in chat can be removed from third-party history/logs.

## Current deployment email configuration

Creator requested configuring a provided Resend sending key. It was sent directly to Sevalla's secret environment-variable API as runtime-only `RESEND_API_KEY`, not written into the repo, docs, journals or a local credential file. **A key pasted into chat must be treated as exposed.** Rotate it in Resend and replace the Sevalla runtime secret securely; deploy the replacement before revoking the old key to avoid interruption. Do not print or screenshot key values.

Other runtime settings:

- `RESEND_FROM_EMAIL`: `Dove Security <onboarding@resend.dev>`
- `APP_PUBLIC_URL`: `https://dove-vqpqz.sevalla.app`

This is Resend's limited testing sender, **not public production email delivery**. Delivery is limited to the email address associated with the Resend account. For recovery to reach the existing Dove user, the Dove account email must be that allowed recipient and the user must still control the inbox. Arbitrary recipient addresses require a verified sender domain. Sending-only API credentials are sufficient; no email-content access or provider-administration permission is needed.

The API intentionally returns the same response for known/unknown users, provider outages or delivery restrictions. Do not treat HTTP200 as proof that email arrived. Check the actual inbox/spam and, if necessary, the Resend dashboard delivery logs. Avoid repeated requests because a new recovery request invalidates earlier links. Do not disclose tokens in screenshots/support chat or use database/admin access to bypass inbox ownership.

No actual account recovery was requested or completed by the agent during implementation; the creator must submit their own address and confirm delivery/login. No live email was sent by the agent to a guessed recipient. Google and Meta connector acceptance remains a separate outstanding task.

## Changes and verification

The existing backend token/security flow is reused rather than replacing it. Changes add the missing public request/reset screens, sign-in recovery link, legacy email URL handling, fragment-based new email URLs, and referrer policy. Backend/email code tests mock provider delivery; browser tests mock the API.

- Backend typecheck/build and full38files/466tests PASS (includes existing password-reset security tests and new email-link test).
- Frontend build/44units PASS.
- Chromium390/1280 recovery tests: request confirmation, missing token, validation/mismatch, expired token, success/local logout, query/fragment scrub, legacy URL, no overflow PASS.
- Existing Google sign-in, explicit account linking and connector browser regressions PASS.
- `cd frontend && npm run test:recovery:browser`
- Reports `/home/user/dove-check/password-recovery-*`.

No physical-device/Safari certification, public email deliverability guarantee, or Gmail/Drive/Calendar live account acceptance is implied.
