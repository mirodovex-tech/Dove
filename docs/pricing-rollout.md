# Approved pricing — staging catalogue rollout

## Prices (USD)

| Tier (stable internal ID) | Standard monthly | Standard annual | Launch monthly | Launch annual, first year |
|---|---:|---:|---:|---:|
| Essential (`mid`) | $19.99 | $199.90 | $13.99 | $139.90 |
| Plus (`plus`) | $29.99 | $299.90 | $19.99 | $199.90 |
| Ultra (`ultra`) | $59.99 | $599.90 | $43.99 | $439.90 |

Annual equals ten relevant monthly payments; annual charges are upfront. Free remains free. Internal IDs, ownership and feature quotas are unchanged. Integer-cent constants are authoritative; conversions to cents round explicitly.

Approved offer: enrollment during the first30days of the paid launch; qualifying monthly discounts last12months from signup while the subscription remains active; annual discount covers the first year. Later renewal is at the disclosed standard rate, with at least30days notice. No extra coupons stack. Applicable taxes must be shown at checkout. Cancellation stops renewals with access through the paid period. Existing contracts must be honoured.

## Deliberately not live billing

This change is a **catalogue/UI preview on isolated staging**, not the start of a launch or an operational recurring-discount system. There is no launch timestamp or fake countdown. Buttons are disabled. The catalogue is available through the outer staging gate at exact GET `/api/v1/subscriptions/plans`; all other staging billing routes remain blocked. The normal production checkout route also fails closed with `PRICING_ROLLOUT_PENDING` pending billing acceptance. Non-production legacy payment/coupon tests remain simulations, not proof of founding-price billing.

**Do not deploy this branch to production as a pricing-only change.** It contains earlier database startup/TLS changes needing separate acceptance, and intentionally closes new purchases. Live production remains unchanged. Never update an existing provider subscription merely because this catalogue changed.

## Before enabling purchases

- Independently approve a real launch boundary, eligibility rules and policies for cancellation/rejoining, upgrades/downgrades, proration, refunds and failed payments.
- Configure/review versioned provider prices and recurring discount schedules: standard renewals after12months for monthly offers and after the first annual period. Existing configured price IDs may still represent old values; a new amount in the catalogue cannot override a provider price ID.
- Verify charges and webhooks against each transaction/subscription's persisted contracted price/version, not the latest catalogue. Existing legacy verification/fallback paths require that review before release; catalogue changes are not invoice migrations.
- Persist offer eligibility/expiry and renewal notices through a reviewed schema-aware migration if needed. Do not use client flags, chat memory or a newly computed quote as proof of an existing entitlement.
- Enforce no stacking for founding offers. The legacy non-production coupon path does not implement that offer; keep it separated/disabled for release until reviewed.
- Complete actual gateway sandbox acceptance, idempotency/reconciliation and authenticated management/recovery flows. Test annual/monthly tax/currency/refund displays and the30day notice delivery path (sender delivery remains a separate blocker).
- Obtain explicit production approval. This work authorises neither a new provider product/charge nor production deployment.

## Memory polish in the same staging update

The existing explicit preference panel adds a load-retry control, confirmed success/error feedback, character/limit guidance, last-updated provenance, focus on editing and a cancellable confirmation before forgetting an individual entry. Existing opt-in, active-store deletion and encryption semantics are unchanged. No automatic extraction, project-memory schema, background worker, notification or autonomous external action was added.


## Staging acceptance

Runtime `d7fca35`, deployment `b6ff0dd4-c00b-4c04-a5b2-77f905b2b1db`, succeeded on the existing isolated staging app. All12paid price amounts, period switch, preview terms and blocked checkout passed actual hosted browser checks at390/1280px. Existing explicit memory enable/save/reload/edit/cancel/confirmed-forget/forget-all/disable flows passed, including encrypted raw storage. Original signup/login/habit/user-isolation/integration-denial checks also passed. Six synthetic users were cleaned up;26private tables verified empty. Role/history/gate negative checks passed. No real payments, provider-price edits, existing-subscription changes, schema migrations or new project.

Backend typecheck/build and559tests/45files; frontend build and44unit tests passed. Payment lifecycle tests deliberately mock a future checkout-enabled policy to retain legacy regression coverage; they do not certify the unimplemented founding recurring offer. No new hour-long expiry wait, load/outage, live-provider or offsite-retrieval acceptance is claimed. Production remains5312040/606b2bd7,health200,configuration unchanged. Do not enable launch or deploy production without separate billing and full release acceptance.
