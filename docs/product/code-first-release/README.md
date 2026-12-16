# Code-first daily planner — production-targeted release

## Owner instruction and release scope

Owner asked to reduce dependence on AI APIs, make code handle everything deterministic within today's day-planning focus, add offline hello/hi replies, finish/polish that focus, then push for phone website testing. When asked which website, owner explicitly selected **Main public website**.

This release starts from freshly fetched production `origin/main` **9816f7a**, not the staging-derived feature branch. Only the Today reliability foundation, reviewed daily-plan save, guided planning handoff and this code-first work were brought across. No staging runtime, Dockerfile, resource/configuration, load harness, historical migration edits, credential files or staging commits were imported. Normal production startup/build/security configuration remains unchanged.

## What code handles instead of AI

| Capability | Implementation | Network required? | AI required? |
|---|---|---|---|
| Standalone hi/hello/hey and time-of-day greetings | Pure allowlisted browser reply | No, in an already loaded signed-in tab | No |
| Standalone thanks/goodbye | Pure allowlisted browser reply | No, same limitation | No |
| How daily planning works | Fixed accurate help reply | No, same limitation | No |
| Same pure replies from JSON/SSE API clients | Authenticated, validated code middleware | App backend only | No credentials/provider needed |
| Read current habits, actual date and saved plan | Owned app API + PostgreSQL | Yes | No |
| Ask minutes/priorities, keep stage and reject ambiguity | Deterministic guided state machine | No extra requests between questions | No |
| Parse minute/hour phrases and phone-pasted steps | Explicit code grammar | No | No |
| Calculate suggested timeboxes and unallocated minutes | Arithmetic, maximum 80% default allocation | No | No |
| Validate names/durations/repeats/overlap | Existing client and server schemas | Client local; server rechecks save | No |
| Edit/review/cancel a proposal | Existing React editor/state | No write until confirmation | No |
| Save tasks/routines and prevent duplicate save | Scoped atomic DB transaction, unique keys, durable receipt | Yes | No |
| Verify save, recover a lost reply, view history | Authenticated GETs; no automatic POST resend | Yes | No |
| Task completion/undo and honest Today totals | Versioned owned endpoint + readback | Yes | No |
| General open-ended advice/reasoning | Existing AI path, unchanged | Yes | Potentially yes |
| Speech input/output outside this text-first flow | Existing browser/provider paths | May require network/provider | Not certified offline by this release |

**Offline does not mean the entire app is a PWA.** Initial loading, sign-in, refreshing server data and saving still need a connection. No fabricated offline progress, queued automatic saves or invented availability. The demonstrated supported planning flow needs **zero AI/voice requests**; that is not a promise that all free-form conversation or every feature is provider-free. No invented percentage/billing savings is claimed.

## New zero-API replies

`frontend/src/lib/codeReplies.ts` is pure code with no fetch, storage, clock, DB, tool or model dependency. The byte-identical backend module is checked by a parity test; the separate locations preserve the unchanged frontend/backend Docker build boundaries. Whole-turn allowlisting prevents silently dropping attached questions, actions or sensitive statements. For example `hi` is local, but `hi, delete my habits`, `hello I need help now`, quoted `"hello"`, `yes` and `confirm` are not intercepted as greetings. Neutral, non-joking copy avoids banter in sensitive context.

The browser resolves a supported standalone turn before `/ai/chat`, switches to visible text, and does not call provider TTS. A notice says it was answered on-device. Guided-planning session input has precedence, so a step name or answer cannot accidentally become a social reply instead of the requested planning input. Local social/guided turns are not injected into model history.

Backend `/ai/chat` and `/ai/chat/stream` return equivalent validated reply envelopes **before** AI configuration, admission, quota and token-budget checks for these pure turns only. Authentication and payload validation remain required. `intent: check_in` and attached actions are not swallowed. Code replies use no AI usage rows, mutate no habit/reward state, and deliberately skip `onChatReply` because that callback can prewarm provider speech. Ordinary reasoning still traverses the unchanged paid-path safeguards. Existing local tool usage accounting remains separately tested; server usage stats cannot measure replies completed entirely in the browser, and this release does not pretend otherwise.

The existing backend already had some local helpers, but the route still required AI to be configured and spent admission/quota first; Deep mode could also bypass those helpers. This release fixes the pure social/help boundary without exposing the broader legacy mutating check-off handlers as an offline action system.

## Day-planning polish

The complete reviewed planner from the prior local feature work is included on this production baseline:
- One to three explicit focus steps; Today-only by default, with an explicit routine choice in the editor.
- Current owned Today/plan reads before guidance and freshly before opening the editor.
- Already-saved daily plans are not overwritten or duplicated.
- Explicit budget parser understands `30 minutes`, `half an hour`, `an hour`, `1 hour and 15 minutes`, `2h 30m`, and bounded supported word forms. Ambiguous ranges, unknown language and out-of-range values are rejected rather than sent to a model.
- Step names can be separated by semicolons **or new lines**, including numbered/bulleted phone paste. Normalized names remain visible/editable before confirmation.
- Equal timeboxes leave at least 20% unallocated by default. They are suggestions, not estimates that work will definitely finish; no calendar availability claim.
- A chat yes never saves. Edit → Review → Confirm & save uses the same atomic, idempotent receipt path.
- Lost replies remain unconfirmed until readback; no blind automatic write retries.
- Task completion/undo stays separate from habits, rewards and streaks. Unfinished one-off tasks stay on their original date, reachable through plan history.
- Plan content uses existing encryption and personal export/deletion paths. No encryption/key changes.

Remaining: general natural-language intent coverage, genuinely grounded/adaptive duration estimates, saved-plan edit/removal, reviewed carry-forward and authorized proactive reminders. These are not silently enabled or claimed finished. Unsupported planning wording still uses ordinary chat; use the exact supported prompt for a no-AI test.

## Validation on this clean release tree

- **781/781 backend tests PASS across 60 files**, complete suite on this release tree, including 21 reviewed-plan cases, five code-reply endpoint cases and one additive-upgrade rehearsal.
- **134/134 frontend unit tests PASS**, including pure reply parity, unsafe/mixed-input non-interception, bounded minute/hour grammar and phone-paste cases.
- **11 guided/offline browser checks PASS**, one explicit synthetic plan POST, zero AI/voice requests, zero uncaught errors. Browser networking was actually switched offline for hi/hello/thanks/planning help, and the request count did not increase.
- **12 reviewed-save browser checks PASS**, five synthetic plan/task writes, zero providers/errors.
- **11 Today browser checks PASS**, seven synthetic check-in writes, zero providers/errors.
- **Six current fullscreen conversation viewport/motion cases PASS**, mocked normal-chat/device speech/mic only, zero real providers.
- Backend and frontend typechecks/builds **PASS**. Existing Vite oversized-bundle warning remains.

Functional browser tests route actual local Hono handlers to disposable PGlite PostgreSQL and block external traffic. Fullscreen regression uses fixture responses. No live model, STT/TTS, real external action, hosted write/load test, billing change or new resource was used. These are not hosted concurrency/capacity or real voice-quality certification.

Corrections retained: an initial backend run was 779 PASS / 2 FAIL because greeting copy changed and pure replies lacked the existing local routing metadata; copy compatibility and metadata were restored. Usage accounting now explicitly asserts no AI log for a pure greeting and separately exercises the existing local-tool hit accounting. Full final rerun is 781/781. An initial callback-spy fixture tried to add a Hono route after its matcher was built; fixed the fixture to test a fresh route instance. Test-only execute-result type casts were made explicit after typecheck flagged union/unknown returns. A couple of command invocations used the wrong relative cwd and performed no intended test/edit; corrected with absolute paths. No product timeout, authentication or real-AI quota protection was weakened.

## Migration and deployment handoff

New additive migration **0012_reviewed_day_plans.sql** creates only the day_plans table, owner/date/request uniqueness, version constraint, user-delete cascade, strict user-context RLS and revoked PUBLIC/browser-role table grants. Historical migrations/journal entries are unchanged. Candidate baseline is **13 migrations / 29 application tables**.

The local upgrade test builds the existing public 12-migration baseline, registers a synthetic user and habit, snapshots users/habits/checkins/token ledger and historical migration hashes, then applies normal pending migrations. It verifies preservation, a successful new plan save, and a second migration run that neither duplicates the migration nor loses the receipt. It is a local production-shape rehearsal, not an inspection/backup of the actual hosted DB.

**Normal production startup already runs pending Drizzle migrations before serving traffic** (`backend/src/index.ts`); this release does not change that behaviour. Deploying the complete release applies the additive migration through that existing path. Do not run staging private-schema baseline/alignment scripts or apply a second manual copy of this migration. If startup reports permission/history/schema drift, stop and investigate; do not reset/drop/reapply or bypass checks.

The owner should verify the existing production database backup/recovery point in their host before deploying. No backup is claimed created or verified by this agent. A git push is not evidence of a successful hosted deployment or migrated database. Phone checks should wait for the host's successful deployment status and the expected new UI.

## Phone check — use real small work, not throwaway production data

1. After deployment succeeds, refresh/sign in on the phone and open Talk → Type instead. Keep tests text-only so no STT/TTS provider is needed.
2. Type `hello`. It should reply and show the on-device/no-AI notice. With the tab already loaded, temporarily turn phone networking off and try `hi` or `thanks`; turn networking back on afterward. Do not expect offline reload/login/save.
3. Send exactly `Dove, help me plan my day`.
4. Give `half an hour`. Enter one or two genuinely useful small steps, one per line. Default is Today-only.
5. Open Edit proposed plan. Check names/minutes and repeat choices. Edit if needed, Review, then Confirm & save once. The first version saves one focus plan per day, so do not create disposable test clutter on your real account.
6. Verify the plan appears in Today, refresh, complete one real one-off step, then undo if appropriate. Existing habit counts should still explicitly count habits.
7. If any save is uncertain, use Check save status or Today; do not start unrelated repeated saves. No reminder should be promised or arrive from this flow.

## Rollback

Before deployment, simply do not deploy the release. After an additive migration/code release, restore the prior compatible application build **9816f7a** if needed while retaining the new table and durable receipts; the old code ignores the additive table. Do NOT drop the table or delete receipts: they carry personal data and replay safety. Do not restore an old DB snapshot over new legitimate user writes without an owner-reviewed recovery plan. In-flight requests may finish after a client closes; inspect status first.

The initial single release commit has production main9816f7a as its direct parent; no staging ancestry is needed. Push/deployment outcomes are recorded separately after the operation, not assumed in this pre-push document.
