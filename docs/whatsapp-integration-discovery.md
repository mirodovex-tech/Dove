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
