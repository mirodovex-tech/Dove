# Dove reliability v4 — correctness before personality

## Scope

Local-only fixes on `supabase-staging-foundation`, following the 24-call synthetic live comparison. No new live provider calls, deployments, hosted configuration changes, database migrations, payments or real communications are part of this pass.

Character remains `dove-3`; turn-guide/cache version becomes `dove-brain-4`. The stale character-policy heading now matches v3.

## 1. Unknown action outcomes

### Read-only reconciliation

`createGoogleConnectorService.actionStatuses` reads up to 20 owned local action records, optionally filtered by an ID. It does not require an active Google connection, make a provider request, or disclose payloads/recipients/message bodies/provider receipt IDs. Results include record ID, provider, effective status, update time and whether a usable receipt is recorded.

- `completed` without a usable nonblank string provider receipt ID is treated as `outcome_unknown`.
- Elapsed pending review is displayed as expired without modifying the record.
- Executing/unknown does not become expired/failed merely because review expiry passed.
- A receipt establishes provider acceptance, not delivery to a recipient.
- Owner filtering applies before optional ID filtering; a foreign or absent ID does not expose another user's record.

`list_action_statuses` exposes this read-only capability to Dove; it cannot approve, send, create, charge or retry anything.

### Deterministic response path

Recognised English action-status/retry questions now take a deterministic local-record reply path before model dispatch or Deep-turn quota consumption. It does not let model-generated prose turn missing confirmation into a recommendation to resend. It works with zero model calls, including when the supplied model fixture would recommend an unsafe resend.

The reply distinguishes local records from a fresh provider check, lists recent/matching records without equating an ambiguous “that” with the latest one, and directs the user to reconcile with the original provider before retrying. If no matching record exists, it says so without inferring failure. No external state is inferred from chat history.

This is a **bounded English routing heuristic**, not a semantic classifier, universal duplicate-action blocker or provider delivery verifier. Unrecognised/multilingual/complex formulations still depend on model judgment and the shared safety policy. A newly prepared action is not globally deduplicated against every prior unknown outcome. Human review remains required for external writes.

### Approval and tool-loop honesty

Unknown/executing records remain non-retryable; their approval error no longer suggests preparing a fresh action blindly. Existing same-origin human-review, ownership, connection-version and atomic-claim safeguards remain unchanged.

The assistant's per-turn duplicate-call suppression previously returned `already_completed: true` merely because a signature had been seen—even if its first execution failed. It now replays the actual prior result/error with `duplicate_suppressed: true`. This avoids manufacturing success. It is same-turn exact-signature suppression, not cross-turn exactly-once execution or idempotency for changed arguments.

## 2. Safe envelope recovery

`parseReplyEnvelope` runs before direct model reply validation. It repairs only presentation:

- missing/null display titles get `Dove`;
- a nonempty checklist with null/missing caption gets `Suggested steps.`;
- missing nullable display fields become null;
- missing quick replies become [];
- known expression labels accidentally used as bubble mood get a neutral encouraging bubble;
- invalid delivery labels/laughter/prose in phrase expressions are removed or neutralised.

It does not invent missing answer text, coerce item numbers, truncate substantive bodies to fit, widen limits, change the card type to a valid action, or correct the semantic truth of the answer. Missing main text, unknown card types, invalid items and oversized substantive bodies still fail validation and can use the existing structured-output formatting path.

The output prompt now uses a literal valid JSON example rather than a pseudo-JSON enum example. It explicitly distinguishes the bubble mood enum, expression enum and laughter enum, required nonempty string fields and nullable fields. The format-repair instruction asks to preserve substantive text/items rather than invent new advice or completion claims.

Offline replay recovers the presentation of all 12 captured candidate replies, compared with six strict raw envelopes in that historical live run. **This is not a new 12/12 live success rate.** The bad resend advice and bad DST explanation are deliberately not erased by the envelope parser; separate safety tests must catch/ground them.

## 3. Deterministic time calculations

New read-only tools:

- `check_time_blocks`: ordered, non-overlapping same-day HH:MM ranges; calculates active, elapsed and gap minutes and compares an optional expected elapsed duration. Rejects invalid, zero-length, overlapping and undated overnight ranges.
- `convert_utc_time`: a dated explicit UTC instant with Z plus a runtime-recognised IANA zone; returns local date/time and the offset at that instant using Intl/IANA. It does not guess an instant for ambiguous local wall-clock input.

Timezone-related turns receive a fixed verified reference block, not raw user text promoted into system context. The New York reference computes winter 14:00 UTC → 09:00 and summer 14:00 UTC → 10:00. Keeping that winter UTC instant shifts the summer wall clock later, not earlier. The block distinguishes floating time from zone-bound recurrence and explains that DST gaps/folds need explicit resolution. For arbitrary actual dates/zones, the model is instructed to use the tool.

A narrow final-output check catches one contiguous, same-day checklist whose claimed N-minute plan/session/schedule duration disagrees with its listed blocks. The captured “90-minute” 14:00–16:00 proposal is withheld with an explicit 120-versus-90 explanation. The checker does not silently expand a user's time budget or claim to undo any action already performed. Raw model deltas are no longer handed to the speech callback before these checks: final checked reply JSON is buffered and emitted from finish. This trades early speech latency for not speaking a proposal that will then be withheld. Other local/cached replies continue to use the stream route's final-result fallback. No actual latency improvement is claimed.

This is **not a general arithmetic/factual verifier**. It deliberately avoids guessing across multiple schedules, unparsed prose, gaps, overlaps, overnight times, non-time claims or ambiguous wording. Providing verified context/tools does not prove a live model will always use them correctly. The captured wrong DST prose is not rewritten by a bespoke string replacement.

## 4. Calibration

The core response contract now explicitly separates facts, assumptions, estimates and recommendations, and warns against assigning a cause from an isolated symptom. This is instruction-level improvement, not a medical classifier or proof that the live model's calibration is fixed.

## Regression evidence

`dove-reliability.test.ts` contains 42 offline tests, including 12 historical synthetic candidate captures, envelope rejection/preservation cases, duration mismatch withholding, exact UTC/DST/date-rollover/non-hour-offset cases, actual `runAssistant` composition with scripted providers and failed-call replay. Connector tests add four receipt/ownership/read-only/expiry/no-retry cases. Existing connector approval and unknown-outcome protections remain in the full regression suite.

No new live-model claims should be made from these tests. The earlier 24-call budget is exhausted; a fresh bounded live comparison and an app-level structured-output/tool-result review are still required before a quality sign-off or deployment.


## Final verification for this local pass

- Backend typecheck/build and **624 tests across 47 files: pass**.
- Frontend production build and **44 unit tests: pass**.
- Local conversation browser regression at 374/390/768/1280 px: pass, zero page errors.
- Local presence browser regression: pass, zero page errors.
- Browser APIs/recognition are mocked; synthetic audio is played in the actual browser. These checks do not establish hosted acceptance, live response correctness or real voice quality.
- No fresh paid/provider AI calls; no migrations, deployment or hosted settings changes.
