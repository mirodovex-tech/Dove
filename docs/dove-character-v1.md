# Dove character v1 — local implementation

## Approved direction
- One stable character, adaptive between casual conversation and focused work.
- Warm backbone, calm confidence, dry wit, curiosity; not automatic agreement.
- Champions honest effort, follow-through, discovery, recovery and worthwhile rest.
- Challenges harmful choices or ineffective plans, never a person's worth.
- No guilt for rest, closing the app, or declining a suggestion. No human dependency claims.
- Signature laugh: the user-approved genuinely amused take. M5 and F5 remain audition choices, not a final voice selection.
- Long-term memory is explicit opt-in, visible, editable and forgettable. In this version entries are manually saved, not extracted from chat.

## Implementation
- `backend/src/integrations/ai/persona.ts`: canonical character policy and response-plan builder. Model selects delivery as part of composing the reply; no keyword emotion classifier.
- `dove.ts`: policy in all role prompts, optional validated delivery metadata for backward compatibility, preserved through normalization.
- `assistant.ts` and `cost-control.ts`: response plans on model, check-in-cache and local paths. Social local greetings/goodbyes do not force productivity audits or invent completion status.
- `/api/v1/ai/chat` returns `response_plan`; SSE emits `performance_plan`. Legacy sentence offsets are explicitly estimate-only and provisional. Never use those offsets for lip-sync.
- `/talk`: authenticated live AI text and planned expression, stop/clear, no chat persistence in browser storage. It does NOT yet play live aligned M5/F5 audio. Stop discards a late result; it does not promise to undo server-side tool actions already performed.
- `frontend/src/lib/dovePerformance.ts`: validates the response plan; binds its expressions to matching, actual audio phrase spans. Audio timelines cannot independently choose a conflicting mood. Missing/mismatched alignment is not invented from punctuation.
- `/brain` and `/home/user/dove-brain.html`: six scripted speaking scenes in M5 and F5. Audio uses the existing Supertonic trial, not a newly selected production voice. Laugh reuses the exact approved amused solo MP3, decoded and combined with new dialogue.

## Memory
Migration `0008_dove_memory.sql`; tables `dove_memory_settings` and `dove_memories`. Settings default off. Preferences use existing encrypted text storage, user foreign keys, per-user query predicates and matching project RLS policies. RLS follows the existing trusted-service convention (unset user context permitted); application authorization remains essential.

`/api/v1/memory`: GET review, POST save, DELETE forget all. `/consent`: PATCH enabled. `/{id}`: PATCH edit, DELETE forget one. Auth required. Maximum 30 entries, 300 characters each. Mutations and snapshots serialize on the owning user row to keep consent and writes consistent. Turning off deletes active entries; re-enabling starts empty.

Only opted-in preferences enter model context, explicitly labelled untrusted data. Current requests override stale preferences. Model cannot write memory from chat. Check-in digest caching is disabled when memory is on, avoiding derived preference text in that cache; memory-off cache keys include character version. Local social turns use fixed character-consistent replies and do not consult saved preferences.

Forgetting cannot unsend an in-flight provider request or remove facts from previous conversation messages, account/habit records or backups. The Settings UI says this. Do not claim permanent deletion from all systems.

## Rehearsal audio and limitations
`backend/scripts/build-brain-scripts.ts` creates semantic fixtures using the actual response-plan builder. `/home/user/dove-voice-trial/build_brain_rehearsal.py` synthesizes the phrases, applies mild tempo shaping, then runs offline PocketSphinx forced alignment on the final waveform. PCM WAV preserves sample origin without MP3 encoder delay. Phrase gaps are actual inserted audio silence; internal pauses come from alignment gaps.

Five phrases failed subword alignment. They are explicitly labelled audio-energy fallbacks and use simple audio-driven opening rather than fabricated phonemes. Nonverbal laughter also uses an audio-energy envelope, not phoneme labels. Automated alignment, audio decoding and natural acting are separate quality questions. Human listening and visual review remain required.

The large embedded-audio rehearsal bundle is lazy-loaded; it is not included in the ordinary app entry bundle. The standalone HTML is roughly 10 MB and makes no network requests.

## Verification completed before final resource exhaustion
- Backend production build and complete TypeScript check passed (including small typing corrections to existing test fixtures).
- First full backend suite: 341 passed, one expected OpenAPI route-list assertion failed after adding the memory routes. Assertion updated; focused system + brain rerun: 13 passed. One additional bounded-memory/concurrent-revocation test was subsequently added.
- Focused brain + speech suite before that: 19 passed.
- Frontend build passed. Speech + performance adapter tests: 18 passed, including all 12 WAV durations, matching phrase plans, pause rest, silent gaps, invalid input rejection and the approved laugh lead-in.
- Standalone browser rehearsal verified all 12 takes: real media clock advancement, pause, interruption, voice switching and natural end. Zero page errors, zero network requests, mobile width 374/374. Report: `/home/user/dove-check/brain-browser-report.json`.
- A final full backend rerun and a real-Hono/PGlite-backed Settings UI browser test were started in parallel. The workspace became unresponsive; their outcomes could not be retrieved. Do not describe those final runs as passing. Inspect `/home/user/dove-check/brain-full-backend-tests.log` and `memory-browser.log` when the workspace recovers. A process termination request was attempted but timed out, so liveness is unknown.

## Remaining work
- Inspect the two unfinished final test runs and stop any surviving workers.
- Connect the selected production M5/F5 profile and a reliable alignment provider to live `/talk`; expose expressive delivery controls only where the provider actually supports them.
- Human review of timing, perceived acting, and supportive disappointment.
- Review migration and production data-encryption configuration before deployment.

No push, production migration or deployment was performed.
