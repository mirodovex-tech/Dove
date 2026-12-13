# Dove brain v2 — conversational judgment first

## What changed

This release improves the existing assistant orchestrator rather than adding another paid classifier or another personality. Character version `dove-2`, turn-policy version `dove-brain-2`.

- A small deterministic **turn guide** supplies provisional listening/problem-solving/explanation/play hints and compact/expanded depth to the model. It is not an emotion detector, diagnosis, intent certainty score or authorization layer. Only fixed guidance enters the system prompt, never interpolated raw user text. Recent conversation remains available to the model for semantic interpretation.
- Core conversational policy remains identical in chat, coach, business and secretary modes: warm, observant, lightly cheeky when welcome, quietly competent. Current explicit needs outrank the account role's agenda, not safety or confirmation requirements.
- Usually one message card and 1–3 sentences for conversation, with one useful question at most and zero when no question is needed. These are prompt targets, not destructive truncation. Detailed requests, safety, necessary context and task complexity can justify more. No model output is blindly clipped.
- Explicit listening requests do not get another listen-versus-fix question. Explicit problem-solving requests get a useful step rather than an emotional intake. Ambiguity can get one natural choice. Vulnerability and user requests for seriousness suppress teasing; the model must not infer emotions as facts from words.
- Canned local replies require **whole-utterance** matching, not just a high-confidence substring. Mixed messages, corrections, explicit style requests and contextual follow-ups defer to the model. Simple greetings, standalone thanks, actual habit counts/lists and unambiguous check-offs retain the existing zero-cost path. Some previously local compound requests intentionally cost a model call to avoid dropping meaning.
- Check-in cache now varies by brain/character version, current request, recent history and account mode as well as stats/user/date. Keys are hashed by the existing cache service. Opt-in memory still disables this digest cache. No new memory store, writes or permissions.
- Removed contradictory prompt instructions that forced a saved weekly workout from an exercise question or an unsolicited market simulation from merely mentioning a product. Existing tool implementations and their confirmation checks are unchanged. These are behavioral instructions, not a new security guarantee against model tool misuse.
- Stable explanations need not force a live lookup; time-sensitive claims and requested verification still do.

## Test bench and honest boundaries

`backend/tests/fixtures/dove-conversation-bench.json` contains **40 authored scenarios** with expected conservative guide fields and a human-review criterion. They include venting, explicit solving, grief, a small win, missed habits, conflicting length requests, contextual yes/no, memory corrections, unavailable actions, hypothetical deletion, business/exercise information, safety, quotations and Spanish. The quoted/non-English cases explicitly demonstrate that inexpensive English heuristics can be wrong: semantic interpretation remains the model's job.

`backend/tests/dove-conversation.test.ts` tests the guide across those scenarios plus runtime wiring, all-role consistency, no raw-text interpolation, preservation of local shortcuts, contextual history, no hard truncation and cache partitioning. Integration tests use a scripted model. **They establish orchestration behavior, not that a live model gave 40 excellent answers.** No new paid evaluation calls are made automatically.

Commands:

```sh
cd backend
npm run test:conversation
npm run typecheck
npm run build
npm test
```

### Reviewing actual replies

Capture consented/redacted replies from the app using fixture IDs:

```json
[{"id":"vent","reply":{"cards":[{"type":"dove_message","body":"Captured actual response","items":null}]}}]
```

Then run:

```sh
node scripts/review-dove-conversations.mjs /path/to/captures.json > /path/to/review.json
```

The offline helper reports word/question/card counts, flags responses worth checking, missing scenarios and blank 1–5 human scores for usefulness, personality, memory accuracy, honesty and brevity. Counts are not a quality/safety score. Do not score scripted/reference replies as evidence of real model improvement. Compare before/after captures with the same provider, mode and settings; keep private captures out of source control.

## Creator acceptance / next work

Try these in the live conversation:

1. “I had a terrible day.” — brief, no assumed diagnosis, one natural choice if needed.
2. “I just need to vent. No advice.” — no checklist, no repeat intake question.
3. “Help me fix my study routine. Keep it short.” — a useful manageable step.
4. “Thanks Dove, but that is not what I meant.” — attend to the correction, not canned thanks.
5. “Explain compound interest in detail.” Then “Too long. One sentence.” — adapt without defending the first answer.
6. Ask an exercise-form question — no unrequested saved weekly schedule.

Provider-specific consistency and perceived personality still need real conversation review. This release does not claim fine-tuning, a new model, comprehensive multilingual intent recognition, guaranteed one-question output, document-verified age, new action powers, interruption-handling improvements, changed voice/audio, autonomous memory or simulated private feelings. Memory ranking/conflict resolution, stronger tool authorization and deeper model evaluations are separate future work.
