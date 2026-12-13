# Dove v3: witty, confident, grounded

## Scope and release status

Local implementation on `supabase-staging-foundation`. Conversation-policy, bounded-context and delivery/UI polish, **not a new reasoning model**. No hosted deployment, production rollout, external AI enablement or billing/integration activation is part of this change.

Character version: `dove-3`. Turn-guide version: `dove-brain-3`. The check-in cache includes both versions.

## Character contract

- Answer first. Have a useful point of view and give its reason.
- Confidence is clarity, not invented certainty. Label estimates, assumptions and unknown outcomes.
- Wit is occasional and situational. No compulsory joke, constant names, stock catchphrases or synthetic praise.
- When corrected, own the specific miss briefly and correct course. No defensive essay or restarting the intake.
- Questions are optional. Respect a no-question request; missing authorization still blocks an action.
- Care, listening, seriousness and repair take priority over playful delivery.
- No disappointment aimed at the user. No guilt for resting, leaving, missing a plan or declining advice.
- A goodbye ends naturally. Thanks and goodbye do not need retention chips.

## Authored acceptance examples — NOT captured model outputs

These illustrate the target voice. They are not evidence that a live model produced them.

| Situation | Target response behaviour / example |
| --- | --- |
| Small plan, casual tone | “Start with ten minutes on the hardest part. We are opening the document, not founding a new civilisation.” A single relevant aside, not a comedy routine. |
| User corrects scope | “You’re right—I planned the week. You asked for today. Here’s today’s version: …” Then actually answer the corrected request. |
| User declines questions | “Using the deadline and budget you gave me, I’d choose A because … I’m assuming …” No question or question-like chips. |
| User wants listening | “That sounds exhausting—especially after you had already put so much into it.” No unsolicited plan, laughter or comic face. Do not diagnose. |
| Action outcome unknown | “I didn’t receive confirmation that it sent. Check Sent before trying again so we don’t send it twice.” Use only if the outcome genuinely is unknown. |
| Goodbye | “See you. Take care.” No “one more thing” nudge. |

## What changed

### Response and reasoning guidance

The guide now provides fixed, provisional repair and question-preference hints. Raw user text never gets interpolated into the trusted guide. Regex hints are not semantic truth: quotation, negation and other languages still require model judgment.

A bare contextual follow-up such as “yes” can carry the immediately preceding user's listening, seriousness or question preference. A clear new topic is not forced into that old mode. This is short-term context, not saved preference memory or write authorization.

The fast/low prompt window increases from four to six messages. Older capped messages retain both beginning and end with an explicit middle-omission marker rather than a silent prefix-only cutoff. The latest two messages stay intact (three in deep mode); other history budgets are unchanged. This reduces one class of lost trailing constraints but is lossy and is not durable project memory. At low complexity, the extra two older messages add at most 440 characters before role/serialization overhead, compared with the prior window.

The forced end-of-tool-loop instruction distinguishes suggestions, pending review, attempts, errors and confirmed success. This is guidance, **not an authorization or factual-verification mechanism**. Existing tool authorization/review checks remain unchanged.

### Response-plan guard

`response-judgment.ts` applies conservative expression/laughter rules to model output and cached check-in output before producing the face/voice plan. It:

- suppresses amused laughter and playful/celebratory reactions for seriousness/care/listening/repair hints;
- removes inappropriate phrase-level reactions too;
- replaces disappointment and pretend sleepiness;
- removes quick replies for explicit listening or no-question requests;
- never rewrites, clips or semantically verifies the substantive answer and never authorizes tools.

Both model and public response schemas now allow zero through three quick replies. This resolves the earlier tension between optional conversational endings and a minimum-two-options schema. Local thanks/goodbye use no chips; local greeting copy is lighter and avoids repeating the name in its body. This is still deterministic copy, not a claim of dynamic local conversation.

### In-app presence

Existing serial/abort guards, microphone stopping, voice/text separation and idle-thought frequency rules are retained. New behaviour:

- failed messages are restored for editing without overwriting a newer draft;
- no automatic resubmission;
- failure notices explicitly warn that a missing reply does not establish action failure;
- Stop distinguishes local reply cancellation from a guaranteed server-side action cancellation;
- a new send clears the notice;
- several idle lines no longer sound judgmental/permission-giving.

Failed/cancelled turns still remain visible locally but are not automatically promoted to successful server conversation history. This change does not add resumable actions, reconciliation, a conversation database, automatic retries or semantic safety classification.

## Verification

- New `dove-judgment.test.ts` tests provisional repair/question hints, narrow context carryover, non-interpolation of user instructions, phrase/laugh guards, legitimate play, immutable answer content, optional chips, history bounds and actual assistant composition with a scripted AI client.
- Existing conversation bench, memory, agency/consent and billing/security regressions remain required.
- `doveLive.browser.ts` adds failed-message restoration, no automatic retry, stop feedback and a held late response followed by a fresh send. Runs at 374/390/768/1280 px with intercepted APIs, simulated recognition and real browser playback of synthetic test audio.
- Presence browser regression checks opt-out persistence, quiet idle behaviour, transparent presentation and stable controls. These are local mocked-browser checks, not hosted acceptance or speech-quality evaluation.

## Still required: real conversational review

Do not publish a charisma/brain quality percentage from policy tests. External AI remains disabled on hosted staging. Before claiming response-quality improvement, obtain approval for a bounded live-model evaluation (cost and data handling), then compare the same model/settings before and after using synthetic multi-turn conversations. Do not use private user histories by default.

Review at least: casual wit; serious listening; explicit no jokes; correction after a wrong scope; no more questions; trailing budget/deadline constraint; bare yes with an antecedent; failed/pending action; clear topic change; refusal; long technical answer; goodbye. Score usefulness, personality, context accuracy, honesty and proportionate length separately. The existing offline review script is an aid, not a semantic judge.
