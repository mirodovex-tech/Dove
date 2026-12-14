# WhatsApp receive-only test rollout

## Scope and authorization

User approved the limited production test rollout, including the new database tables, after an explicit choice. This is NOT authorization for sending, automatic AI replies, scheduling, billing, real-number migration or customer onboarding. No exposed Meta or Sevalla credential may be used. User confirmed both exposed keys revoked.

The release is safe to deploy with all feature flags OFF. No external request is made at startup or by reading setup status. Migration0011 is additive and runs in existing server startup migrations. It creates empty asset-mapping and quarantined inbox tables; no data is backfilled and no owned asset is automatically bound.

## What is implemented

- Approved tier allocation; effective DB tier enforced at connection approval and rechecked under user lock before allocation. No prices or shared AI/token budgets changed.
- Authenticated setup status shows the exact signed-in Dove user ID; an email cannot claim assets. Operator pins that exact ID in runtime settings.
- Strict consent for exact configured WABA/phone IDs, receive-only quarantine, seven-day retention plus cleanup interval and maximum24hour (or earlier token-expiry) authorization.
- Read-only Meta debug/access verification: correct app ID, valid token, management scope, token expiry and phone membership in the exact WABA. Only GET to fixed graph.facebook.com origin, explicit version from operator, redirects disabled, bounded responses and timeouts. Raw provider error details are neither returned nor logged.
- Server-only temporary access token is never accepted from browser requests or persisted in DB. No phone registration, send or subscription API call exists.
- Atomic owner/number allocation, no takeover of another owner's phone asset; approval-generation check prevents in-flight verification from undoing a concurrent disconnect, including across instances.
- Signed webhook batches commit encrypted per-event quarantine records before200ack. Exact owner/asset mapping, active unexpired authorization and dedupe required. Unknown, expired, revoked or storage-failed events fail closed. Rebatched messages dedupe; delivery lifecycle events remain separate. No AI/model processing occurs.
- Disconnect revokes all owned test bindings and deletes that owner's quarantined events even after downgrade or setup disablement. Does not alter Meta assets.
- Startup purge and five-minute retention timer behind explicit retention flag; failure monitoring/retry warnings do not reveal payloads. Seven-day retention is quarantine behavior, not a general production privacy policy. Deleting dedupe rows permits replay insertion if the same event is later submitted while an authorization is active; there is no execution worker and no exactly-once action claim.

## Deploy now with flags OFF

1. Deploy the tested main commit from Sevalla's dashboard. Existing deployment API credential returned401; do not paste a replacement in chat.
2. Keep `WHATSAPP_TEST_CONNECTION_ENABLED`, `WHATSAPP_WEBHOOK_VERIFICATION_ENABLED`, `WHATSAPP_WEBHOOK_INTAKE_ENABLED` and `WHATSAPP_INBOX_RETENTION_ENABLED` all `false` for initial deployment.
3. Verify health/ready and authenticated Settings. In Dove Settings → WhatsApp Business copy **your signed-in Dove user ID**.

## Configure directly in Sevalla runtime settings (never in chat)

| Runtime key | Value/source |
|---|---|
| WHATSAPP_TEST_OWNER_USER_ID | Exact signed-in ID displayed by Dove; not the email or Meta user ID |
| WHATSAPP_META_APP_ID | 2207890926480668 |
| WHATSAPP_PHONE_NUMBER_ID | 1606975415822153 |
| WHATSAPP_BUSINESS_ACCOUNT_ID | 952892317789426 |
| WHATSAPP_GRAPH_API_VERSION | Supported version displayed in Meta API Setup; no default is assumed |
| WHATSAPP_APP_SECRET | Meta App settings → Basic → App Secret |
| WHATSAPP_TEST_ACCESS_TOKEN | Fresh token for this test app with whatsapp_business_management access; secret directly in runtime settings |
| WHATSAPP_WEBHOOK_VERIFY_TOKEN | Independently generated64character value saved in password manager |

Do not change existing Dove encryption keys, AI settings or billing settings. No `VITE_` secret variables. Test tokens may expire quickly; do not repeatedly regenerate without replacing the server value.

## Enable the limited test, then verify

After initial deployment, ID pinning and secure values are complete, set all four WhatsApp flags above to `true` and apply the approved runtime configuration. This does not enable sending. In signed-in Dove Settings review exact IDs and consent, then click **Verify and connect receive-only test**. A Free account is not eligible; no subscription or paid tier is silently granted.

Configure Meta's webhook callback:

`https://dove-vqpqz.sevalla.app/api/v1/whatsapp/webhook`

Use the SAME independently generated webhook verify token. This callback is a planned path until the release has actually deployed; do not claim verification before Meta confirms it. Review hosting/proxy access-log handling for `hub.verify_token`; application webhook request logging is suppressed but proxy logs are outside application control.

Only after the binding and callback succeed, subscribe to the necessary test `messages` webhook field in Meta. If additional app/WABA subscription is required, complete the official test-account flow explicitly; no subscription API mutation is implemented here. Use a synthetic test event (no personal/private conversation) and check **Latest stored test event** in Dove. Do not infer inbound delivery merely because Meta's earlier outgoing dashboard test reached WhatsApp. No outgoing test send is authorized by this release.

## Validation for this release

- Backend typecheck PASS.
- Frontend TypeScript build + Vite build PASS (existing large-chunk warnings).
- Full backend744tests/55files PASS, including78WhatsApp tests.
- Frontend70unit tests PASS.
- Eight disabled-setup browser tier/viewport cases PASS against a real isolated migrated API/database.
- Two mobile/desktop explicit approval → connect → disconnect browser flows PASS against a real isolated API/database, provider verification mocked. Zero live Meta/model calls in tests.
- Full logs: `/home/user/whatsapp-evidence/`; browser tier artifacts `.cache/dove-whatsapp-foundation/`.

## Remaining outside this milestone

Customer Embedded Signup/Meta review, production eligible-number onboarding, token refresh/custody for customer tenants, approved message drafts, recipient opt-in and template/window handling, transactional AI quotas, trusted-rule management, outgoing outbox, scheduling, receipts/reconciliation, and live end-to-end test confirmation. No claim that full WhatsApp integration is complete.

## Rollback

Previous application commit: `a1d3295d3330b0b6e9ae0e1937c6dc0215246ac6` (reaction release). First disable the four WhatsApp flags and stop Meta test subscriptions if activated, then redeploy the previous application commit if needed. Leave additive tables in place rather than dropping user data as part of code rollback. No existing encryption/migration is reversed.
