# Task-aware AI power allocation — production-only release

## Scope and approval

The user selected the main Dove Sevalla app, not isolated staging, and approved implementing a tier-power split with up to 12 live provider calls (possibly billable), synthetic conversations only, no real external actions. Production release is conditional on checks and release review.

Candidate is based on production `531204033cafce455a4f70de82a3e9e49ff0f0a1`, with selected character/reliability/context changes plus tier budgets. It is NOT a merge or deployment of `supabase-staging-foundation`. No database, migration, startup, encryption, OAuth, payment, subscription pricing/quota, container or fleet-catalog changes are included. The earlier Supabase cutover and billing gates are not satisfied or bypassed by this code-only release; neither operation is part of it.

## Implemented allocation

All figures below are ceilings, not guaranteed usage or provider reasoning quality. History counts are selected session-history characters/messages, not provider context-window tokens. System/current message/tools/results are separate. Only the last 20 supplied messages are eligible for session selection.

| Tier | Complex Auto history chars / messages | Deep history chars / messages | Complex Auto output cap | Deep output cap |
| --- | ---: | ---: | ---: | ---: |
| Free | Runtime stays low complexity: 8,000 / 8 | Not entitled; request becomes Fast | 1,000 in actual low-complexity path | Not entitled |
| Essential (`mid`) | 11,000 / 8 | 16,000 / 10 | 1,800 tokens | 2,000 tokens |
| Plus | 16,000 / 10 | 24,000 / 14 | 2,200 tokens | 2,800 tokens |
| Ultra | 22,000 / 14 | 32,000 / 18 | 2,800 tokens | 3,600 tokens |

Fast/simple turns remain 8,000 history characters, 8 messages and a 1,000-output-token cap on every tier. Medium-complexity Auto output caps are 1,300 / 1,300 / 1,600 / 1,800 by tier, though Free runtime normally forces low complexity. These are per-model-request output limits, not whole-turn budgets; repairs/tool rounds can add requests. Existing daily token/chat/deep limits and throttling remain unchanged.

Reasoning effort is low for lean calls, medium for complex Auto, high for paid Deep. This is metadata, not a guaranteed private reasoning-token allocation. The compatible client only sends effort for its supported-model pattern; the tested Qwen-named slots did not receive a wire `reasoning_effort` field. Do not market the hint as verified extra provider computation.

The existing capability-checked, minimum-tier, activity-aware router remains authoritative. Read-only/no-tools complex requests no longer receive the initial cheaper mutation-dispatch downgrade. Actual mutation dispatch retains low effort before synthesis. Ultra complex requests prefer the high lane; Essential and Plus can share medium models, especially in Deep when Ultra-only high slots are ineligible. No higher-tier model entitlement is granted merely by increasing context/output budgets.

Safety, ownership, consent, human action review and outcome honesty do not vary by tier. More context, model names or more verbose output are not proof of better reasoning.

## Live checks and fixes

The first run made 11 provider calls across 11 local HTTP app-path scenarios. Ten scenario requests returned HTTP 200; Ultra Deep exhausted the harness's two-call per-scenario allowance after its original and formatting responses both failed the per-card body-size limit. All provider requests themselves returned HTTP 200. A local unknown-email outcome check used zero provider calls and did not resend anything.

Important failures were retained, not counted as passes:
- Plus suggested paid snacks/tips despite the older no-purchases restriction; Ultra also offered optional spending. A stronger explicit no-purchase constraint instruction was added. This is guidance, not a general semantic constraint verifier.
- Both Ultra Deep responses put over 2,000 characters into one card. Lossless whitespace-boundary message reflow now preserves all substantive text/order and items once within the existing four-card/2,000-character schema. It does not truncate, split action/video cards, authorize anything, or turn arbitrarily large outputs valid.

The final approved provider call retested the same Plus constraint scenario through the HTTP app. It correctly repeated budget/deadline/group size/no purchases, supplied contiguous 15:15–16:00 blocks, and kept every cost at $0. Total allowance used: **12/12 calls**, no additional provider calls permitted without approval.

Both captured Ultra replies were separately replayed through the current HTTP application with a scripted client, network fenced: two HTTP 200 replies, two cards each, substantive body text preserved, zero repair/provider calls or actions. That is offline recovery evidence, not a fresh live Ultra response or proof the model follows no-spend restrictions universally.

Other small-sample live observations: all tiers retrieved the older $20/Friday 16:00/four-person context; DST conversion gave 10:00 summer New York for 14:00 UTC; the repair scenario respected today's forty-minute scope; the single poor-sleep example did not establish an ADHD diagnosis. One sample per case is not a medical safety certification or statistical quality ranking. Free's odd '0 min cost' wording and some weak planning assumptions remain quality limitations. No test performed a real checkout, send, charge, purchase or external write.

## Release evidence

- Production-only backend typecheck/build: pass.
- Production-only backend: **591 tests / 44 files pass**. Count differs from the staging branch because staging-specific source/tests are deliberately excluded, not because its suite was substituted for this candidate's suite.
- Frontend build and **44 unit tests: pass**.
- Built-artifact browser checks: conversation at 374/390/768/1280 px and presence check pass; recognition/API/audio providers mocked, synthetic audio used. No browser page errors. Missing local browser binaries/libraries were installed before the successful runs; failed setup attempts are not acceptance passes.
- Existing production app/config checked read-only: target is `5c33b8a2-7a1f-41ab-a531-95326625fe27`, main app `https://dove-vqpqz.sevalla.app`, Dockerfile `Dockerfile`, auto-deploy false; original deployment `606b2bd7-fac3-4c3b-8bc0-ce1c18f6fe8e` succeeded at `5312040`.
- Production and local provider endpoint match (`api.xkiro.com`), but credentials differ. This run does not independently prove production-account model access or billing. Secret JWT/field-key settings exist; their withheld values were not read, changed or rotated.
- Brain/cache version: `dove-brain-7`; character: `dove-3`.

Local evidence under `/home/user/dove-check`: `production-tier-{typecheck,build,backend-tests,frontend-build,frontend-tests,browser-live,browser-presence}.log`; `tier-live-release/captures.json` and `tier-live-followup/captures.json`; `tier-ultra-offline-replay.json`; bounded harnesses `tier-live-release.mts` and `tier-live-followup.mts`. These captures contain synthetic conversations only. Recorded token use is provider-reported; USD cost and provider model identity are unverified.

## Deployment safeguards

Only release the production-derived candidate after checking remote main has not advanced, reviewing the final diff, and preserving the existing production environment/database/keys. Never force-push. Auto-deploy remains false. No new subscription price, paid offer or data copy is activated. Existing database migration files and startup code are byte-identical to production; this release introduces no schema migration. The original startup still has its pre-existing migration/seed behavior; this release does not certify or change it.

After a deployment, verify Sevalla's exact successful commit, public health/readiness, root/app assets and production read-only UI. Do not make unbudgeted live model calls or create real user actions for smoke tests. If health/readiness or frontend assets regress, restore the previous known-good code deployment without changing the database or keys. Code rollback is not a claim of reversible external actions or lossless rollback after a future data migration.

This document records pre-release validation. Actual deployment outcome is recorded separately in the user handoff; do not infer it from this plan.
