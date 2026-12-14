# WhatsApp / Meta — discovery, not connected

User chose WhatsApp first after the reaction release. No Meta connector is supplied by the conversation tool platform (lookup returned unsupported). A Dove product integration therefore needs official Meta platform setup, not a claim that a chat connector has been linked.

## Blocking product clarification
1. Is this Dove drafting/reviewing messages for the user's business number, or making general-purpose Dove conversations available inside WhatsApp?
2. Is it for a single owned business or a platform where many Dove users connect their own businesses?
3. Existing Meta developer/business portfolio and business messaging number, or starting from scratch?

Do not ask for tokens/passwords in chat. Later secrets belong only in approved server secret configuration; do not activate billing, register/migrate a number or send live messages without explicit approval.

## Policy gate
Official current Meta Terms for WhatsApp Business Platform section4.7 restricts AI Providers offering general-purpose AI as the primary WhatsApp experience, with country-specific exceptions. Dove's general-purpose assistant use case cannot be presumed eligible. Clarify intended function and target markets, verify the exact applicable official policy/exception, and obtain eligibility confirmation before promising a launch. Do not relabel an unrestricted assistant as customer support to bypass the rule, or automate a personal WhatsApp account through unofficial sessions.

Sources reviewed:
- https://www.whatsapp.com/legal/business-solution-terms (redirected to https://www.facebook.com/legal/Meta-Terms-for-WhatsApp-Business-Platform; last-modified September23,2026)
- https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started
- https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens/
- https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint

## Proposed technical path, subject to scope/eligibility approval
Official WhatsApp Business Platform/Cloud API. Distinguish own-business direct setup vs multi-customer embedded signup. Start with test assets and synthetic tests; no live provider/WhatsApp send is authorized by this document.

Need business portfolio, eligible messaging assets/phone-number ID and appropriate server-side access scopes. Use least privilege; never expose tokens to the browser. Verify TLS webhook challenge and validate POST signatures over raw bytes using app secret; size/rate limits, ownership/tenant binding, idempotency and deduplication before ingestion. Inbound messages remain untrusted content, not action instructions.

AI drafts should display exact recipient, sender business, message, template/media and any cost implication before final approval. Never treat read/delivery/provider acceptance states as interchangeable. No blind resends after timeout; reconcile supported provider/local receipt state first. No unsolicited bulk messages; honor opt-in, opt-out, message-template/customer-service-window policies and clear human escalation paths. Separate inbound consent, provider processing, retention/deletion and model-training restrictions must be reviewed.

First implementation can remain disabled until account setup and verified eligibility. The reaction release does not contain WhatsApp features, account changes or billing activation.

## Decisions supplied after reaction deployment

User wants own-business messaging AND a multi-customer feature, not general-purpose chat with Dove inside WhatsApp. Also wants personal messaging help. Starting Meta setup from scratch.

Approved allocation, with no subscription price or existing AI-budget change:
- Free: no API-connected number; manual drafts use existing Dove chat allowance.
- Mid:1business number,25daily AI-assisted WhatsApp operations.
- Plus:1business number,75daily operations.
- Ultra:3business numbers,250daily operations.
All operations also consume existing shared AI/token allowances. Meta fees are separate; billing is not activated.

`backend/src/integrations/whatsapp/entitlements.ts` contains this policy as an unmounted decision helper.13unit tests and backend typecheck passed. It does NOT reserve quota atomically, enforce a live route, connect any account or enable a sender; those pieces still need implementation. Server-side effective-tier lookup, transactional reservation and tenant authorization are mandatory at integration time. Personal inbox read and personal automatic send are false at every tier.

User-described behaviour: “write a goodmorning message today at11” should draft, show, and schedule after approval; direct requests such as an apology should prepare/send at the allocated time without repeated confirmation. Exact permissions for AI-generated direct sends are NOT yet resolved. Do not treat this example as an actual recipient, live send or scheduled job.

## Scheduling design constraints (not implemented)

1. Resolve exact sender business/phone-number ID, owned connection and recipient number/contact, not a guessed name such as “uncle.” Bind every record and provider webhook to the owning tenant.
2. Require an unambiguous timestamp and user timezone. “11” alone needs AM/PM resolution. Display the full local date/time and timezone; past times require correction. Do not silently reinterpret local time or execute an overdue job.
3. Persist generated draft and immutable approved payload hash. Approval is for exact sender, recipient, content/template, schedule and stated costs. Editing invalidates approval. “Yes” must refer to exactly one visible pending proposal, not any text in an inbound message.
4. Exact user-provided text with a clear explicit send instruction can be treated as direct authorization only after the approved product mode is settled. For AI-written direct messages, default to preview; any trusted-contact auto-send mode needs a separate explicit rule, limited sender/recipients/categories and revocation. Never infer a global auto-send rule from one message.
5. At execution, recheck connection ownership/consent, token validity, opt-out, effective tier, applicable service window/template approval and cost guard. Do not promise arbitrary free-form scheduled sends outside Meta's window. Failure must not silently change message wording, recipient or timing.
6. Transactional durable scheduling, atomic claim/lock, cancellation, expiry/late policy and idempotent local/provider receipt handling. On uncertain network outcome do not blindly resend. Track scheduled, submitting, provider-accepted, delivered, read, failed and unknown separately.
7. Personal WhatsApp: draft/reminder/deep-link handoff only. User sends in WhatsApp; Dove cannot claim automatic submission, inbox access or delivery confirmation. Business Cloud API sender is visibly the business, not an impersonation of a personal account.

Official current business messaging policy reviewed: https://business.whatsapp.com/policy (opt-in, service window, approved templates, automation/human escalation). Official personal handoff: https://faq.whatsapp.com/5913398998672934. Official business coexistence: https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/. Do not use unofficial linked-device scraping or personal-account automation to evade these limits.

## Finalized scope for phase1 (supersedes personal-handoff proposal)

User chose **business connections only** and **optional trusted-contact rules** for AI-written business direct messages. Personal messaging/handoff is excluded at all tiers. No general-purpose chat with Dove inside WhatsApp.

Implemented locally, not deployed:
- Read-only authenticated `/api/v1/whatsapp/status` exposes the verified effective tier's proposed allocation and honest disabled setup state. Client tier/connection query parameters do not grant access. No connection/rule/message/job exists.
- `/api/v1/whatsapp/connect` returns503/setup-required without any outbound request or saved token. No send/schedule/rule-edit endpoint exists. No migrations, persisted grants or live provider configuration added.
- Settings includes `WhatsAppSetupPanel`: business-only setup card, allocation, explicitly planned trusted rules, disabled connection button and no credential inputs.
- Strict bounded trusted-rule schema and policy evaluator: exact owner/connection/recipient/category/version, explicit authenticated-user request, positive bounded cap, approval/expiry/revocation and explicit future timestamp. Unsolicited/inbound-triggered requests, ambiguous time, past schedules and scope changes fail closed. No blanket autonomous permission.
- This evaluator is NOT transactional authorization, quota reservation, content understanding or a production sender. Rule persistence/approval UI, atomic reservations, scheduling/outbox worker, provider onboarding/token custody, webhook verification, consent/opt-out/template enforcement, cost guard and receipt reconciliation remain to implement after account setup. No launch-readiness claim.

Verification: backend typecheck,frontend typecheck/buildPASS; full backend701tests/52filesPASS; all70frontend unit testsPASS;8real-isolated-API/database UI cases (four tiers ×390/1280 widths)PASS,0provider calls,0browser errors. Artifacts `/home/user/.cache/dove-whatsapp-foundation`. No production deployment or live WhatsApp mutation for this groundwork.

## Webhook transport groundwork (local, not deployed)

User confirmed the original Meta token revoked; later supplied a Sevalla API key in chat. That key was not used/saved; revocation advised, not yet confirmed. No exposed credential may be used for deployment. User authorized continuing local preparation.

Added public `/api/v1/whatsapp/webhook` transport routes with explicit `WHATSAPP_WEBHOOK_VERIFICATION_ENABLED=true` opt-in (default false), 32–256 character base64url/hex verification token, constant-time comparison, singleton query validation, bounded numeric challenge and no-store responses. Meta POST signature helper validates HMAC-SHA256 over raw bytes with constant-time comparison. Route payload bound100KiB; global application request logging skips webhook paths to avoid query-token leakage. Hosting/access log redaction is still an operator requirement; app logging exclusion cannot control proxy logs.

IMPORTANT: authenticated event POSTs intentionally return503 `WHATSAPP_EVENT_INGESTION_NOT_READY`; no durable ingestion exists and no event is acknowledged/discarded. Do not subscribe Meta webhook fields yet. This is handshake/signature groundwork, not a functioning receiver or launch-ready connection. No real credentials read, used or persisted by this work; no live Meta requests or deployment. Example env names added; test metadata IDs remain reserved, not consumed or treated as tenant authorization. No access-token setting required/consumed yet.

Verification after this change: backend typecheckPASS and46WhatsApp tests/4filesPASS (11new webhook tests). Earlier701full-backend/70frontend results predate this increment; full suite not rerun for this increment.

## Durable inbox preparation — local only

User confirmed both Sevalla API key revocation and that ID environment-variable changes are still pending/unapplied; no deployment authorized/executed in this increment.

Prepared migration `drizzle-pg/0011_whatsapp_inbox.sql` and journal entry plus schema tables for server-owned business asset mappings and encrypted quarantined events. Migration was applied ONLY to isolated in-memory test databases. Existing encryption helper/keys/algorithms unchanged. Connection phone asset globally unique; composite FK enforces event owner matches connection owner. RLS follows existing app service-context convention (null context is trusted service); this is NOT proof that arbitrary DB roles are tenant-safe.

Internal `quarantineWhatsAppWebhook` independently verifies exact-byte signatures and bounded payloads; derives each owner from locked active exact WABA+phone server records, ignores supplied owner hints, inserts full batch transactionally, uses per-event unique keys for retries/rebatched events and stores delivery lifecycle steps separately without executing/replying. No registration endpoint exists, no real asset mapping has been created. Parsed payload stores individual event only, not whole multi-tenant envelopes. Unknown/disabled/revoked assets fail closed. Retention metadata is seven days plus explicit purge primitive; NO automated cleanup is running. Retention approval/cleanup wiring required before production ingest. Purging removes dedupe rows too; persistent tombstones would be needed for indefinite replay suppression. No exactly-once execution claim (there is no execution).

Public webhook POST remains503 even for authentic events. Internal durable service deliberately not wired until verified onboarding, event-purpose/retention review and operator rollout approval. No Meta field subscriptions should be enabled yet. No live credentials, provider requests, external messages, migrations or deployments performed.

Validation: backend typecheckPASS;58WhatsApp tests/5filesPASS, including12new inbox cases (encryption-at-rest raw SQL check, owner mapping/FK, replays/concurrent inserts, batch atomicity, lifecycle ordering, invalid signatures/payloads, expired purge and cascade). Test fixture duplicate-email issue corrected; no live account data involved. Full backend suite not rerun at this increment.

## Quarantined HTTP intake wiring (still local/disabled)

User supplied intended Dove login email (recorded only in the local operator handoff) for the test connection. This is only an intended identity, NOT authentication, account-ID verification, signed-in approval, verified Meta asset control or a created binding. Do not activate a mapping based on an email or client-provided IDs alone. No production account lookup was performed.

Moved raw signature helper to `integrations/whatsapp/webhook-auth.ts`. Public POST now has a durable inbox adapter behind BOTH explicit `WHATSAPP_WEBHOOK_INTAKE_ENABLED=true` and `WHATSAPP_INBOX_RETENTION_ENABLED=true`, in addition to verification/app-secret config and server-active exact asset mappings. Defaults remain false. Success response occurs only after inbox transaction commit; unknown assets/storage failures503, invalid payload400, invalid signature401. Error details/SQL payloads are not logged or returned. Existing read-only status continues disconnected/sending disabled; no ownership activation route exists yet.

Server startup contains opt-in expired-inbox purge and nonoverlapping five-minute cleanup timer, cleared on shutdown; initial cleanup failure prevents server startup when retention explicitly enabled. No timer has been started on production. Seven-day retention plus cleanup interval is proposed for the test quarantine; needs rollout acceptance and maintenance failure monitoring before activation. This does not constitute a complete data-retention policy.

Backend typecheck and62WhatsApp tests/5filesPASS, including four new HTTP/durable boundary tests (commit+replay, unknown-asset refusal, independent gates, sanitized storage failure). Full backend regression launched; initial command returned shell_error while process continued, so do not report a full result until final log checked at `.cache/dove-whatsapp-foundation/backend-intake-all-tests.log`. No provider calls, messages, account mutation, production migration or deployment. Pending Sevalla variables remain user-controlled/unapplied.

## Approved receive-only rollout release candidate

User explicitly approved finishing/testing/deploying the limited test connection and its new database tables, with no sending, billing, migration of real numbers, AI replies or scheduling. Implemented signed-in consent and operator-pinned exact Dove user-ID authorization; email is only intended identity, not permission. Added read-only Meta app/token/WABA-phone access verification with explicit runtime Graph version, bounded GET-only calls, and temporary authorization capped24hours/token expiry. Added transactional plan-number enforcement/recheck, cross-owner takeover denial, and durable approval-generation cancellation against disconnect races. Active inbound mappings must be unexpired. Owner disconnect remains available with config disabled or Free tier and deletes owned quarantine data. UI shows accountID, exact assets, explicit consent, receive-only state/expiry/latest receipt, refresh/disconnect; no secret input fields.

Final checks: backend typecheck+production build,frontend typecheck/build,744backend tests/55files,70frontend tests,8tier/screen cases and2approval/connect/disconnect screen casesPASS. Provider verification mocked in all tests;0live provider/model calls. Browser initial host-library dependency issue fixed by installing Chromium system dependencies. No full WhatsApp completion claim.

Deployment API access check returned401Unauthorized for the PRE-EXISTING saved credential (not the keys pasted in chat); no production mutation occurred. Plan is publish approved tested code via repository credential, then user-triggered Sevalla dashboard deployment if no automatic deploy occurs. Do not retry unauthorized API or ask for a replacement key in chat. Operator guide: `docs/whatsapp-test-rollout.md`. Pending runtime variables remain unapplied by assistant. All new flags defaultfalse; initial rollout should keep themfalse until exact account pin and runtime secrets are ready.
