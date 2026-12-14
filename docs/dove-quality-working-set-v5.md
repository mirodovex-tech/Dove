# Dove quality v5: a clearer job for budget models

## Aim and scope

Improve the application around smaller/free-labelled upstream models rather than claim a different model is running or promise high-end parity. This pass changes context preparation, request-sized capability exposure and routing boundaries—not personality, provider pricing, model weights, product subscriptions or saved memory.

Local branch only: `supabase-staging-foundation`. Character stays `dove-3`; brain/cache version is `dove-brain-5`. No new live provider calls, model enrolment, external integrations, database migration, hosted configuration changes or deployment.

## 1. Session working set

`selectConversationContext` replaces the runtime positional history compressor. The old exported `compressHistory` remains only for compatibility/regression comparisons.

- Input is at most the most recent 20 supplied conversation messages.
- The latest two messages are always selected. Short messages are unchanged; long ones may be explicitly excerpted.
- Older messages are ranked using current-request word overlap, narrow English constraint hints and recency; spare slots fill by recency.
- Older user messages are not automatically rewritten as facts. Selected source excerpts keep their original user/assistant roles and original chronological order.
- An excerpt can include beginning, a relevant middle window and end, separated by explicit omission markers. It never invents a summary or resolves conflicting values into a newly asserted fact.
- Current corrections outrank old data in the policy. Both old and corrected source values may remain visible in chronological order rather than being silently merged.
- Explicit English topic-reset prefixes prevent retrieval of older anchors, retaining only the latest pair as context.
- No cross-user/session cache, extraction model, database save or automatic preference memory is involved.

History character ceilings (excluding the separate current request, system prompt, tools, memory and later tool results):

| Mode | History characters | Selected messages |
| --- | ---: | ---: |
| Fast / low complexity | 8,000 | up to 8 |
| Other Auto | 11,000 | up to 8 |
| Deep | 16,000 | up to 10 |

Character counts are not token counts. Selection is lossy: lexical matches can be irrelevant, synonyms/languages can be missed, corrections may conflict, and a window can omit important qualifications or parts of long technical/code messages. Do not treat this as complete constraint tracking, durable project memory, semantic understanding or authorization. Omitted content is not recovered beyond the supplied last-20-message history.

### Cache consistency

The existing check-in cache key now covers the supplied last 20 history messages and prompt-relevant profile fields (name, mode, focus areas, timezone/week start, waking/sleep times and tier), rather than just the last eight messages and mode. Otherwise a newly retrieved older correction could be ignored by a cached reply with the same recent tail. Cache keys remain hashed by the existing cache implementation; TTL, consent-memory bypass and stored reply handling are unchanged. A regression checks that the same context hits cache, while an older budget correction or changed focus areas does not.

## 2. Right-sized tool and instruction profiles

`toolProfileFor` produces a restricted profile using bounded English hints. Double-quoted/code examples are removed from this heuristic input; it is not a complete quotation/negation parser.

- `none`: explicit no-tools requests advertise no tools.
- `read_only`: explicit suggestions-only/no-change restrictions and simple explanation/comparison requests without action verbs use a positive allowlist of read-only tools.
- `full`: other/ambiguous requests retain the existing tool set and its authorization/review requirements. This profile itself grants no permission to act.

Read-only mode retains arithmetic/timezone verification, live lookup, consent-gated reads, local action-status checks and habit/report reads. It excludes saved workout plans, habit mutations, prepared outward actions, market simulations and future unknown tools not added to the positive read-only list. Network reads can still cost time/traffic and require existing consent; read-only does not mean local-only.

The prompt removes irrelevant simulation/write instructions on restricted turns and makes the current request outrank the account-role agenda. Core character, content/schema rules, uncertainty, source-trust and action-safety instructions remain. The default/full prompt retains the existing specialized instructions for valid action requests.

Deterministic local handlers, including the earlier action-status safety path, still run before model tool profiles. The profile controls the model round, not all internal database reads in the application.

### An execution boundary, not just prompt advice

`runAssistant` checks every model-generated tool name against that round's actually advertised tools before parsing/executing it. A model cannot bypass read-only/no-tools restrictions merely by emitting an unadvertised function name. It also cannot trigger a further mutation in a tools-free synthesis round after a successful mutation closed the tool phase. Rejected calls receive a truthful no-execution error; the existing tool/ownership/review checks still apply to allowed calls.

This does not prove that an allowed mutation is semantically authorized by every possible natural-language request. It is an additional hard capability boundary, not a complete intent/consent classifier. Existing round caps and fallback behaviour are unchanged; no extra critic/planner model call is added to ordinary responses.

## 3. Capability-aware routing fails closed

Previously, an empty tier-eligible pool could fall back to all configured slots, and an empty capability-compatible pool could fall back to incompatible slots. Those fall-open branches are removed. If no eligible compatible candidate exists, the router returns `AI_NO_COMPATIBLE_SLOT` before invoking a slot.

- Explicit `supportsTools: false` cannot receive a tool-requiring call.
- Explicit `supportsJson: false` cannot receive a JSON-requiring call.
- Known minimum-tier metadata remains enforced even when there is no eligible fallback.
- A single configured slot now passes through the same checks instead of bypassing the router.
- Dove sets `meta.requiresJson` to express its response-contract need even when JSON is requested through its prompt rather than a provider `response_format`. This does not introduce a new provider formatting flag or automatically add JSON-based quality retries.
- Compatible eligible failover, existing tier allocation, per-slot cooldowns, model pinning, lane order and retry limits remain.

Unknown legacy capability metadata is still allowed for backward compatibility. Configured capabilities are declarations, not fresh provider probes. The model catalog's free labels are not verified billing receipts; these changes do not enforce a global upstream-free-only pricing policy or change app subscription access.

## Offline measurements

Source: `/home/user/dove-check/quality-offline-benchmark.json`, produced with scripted replies and a network fence, not a provider model.

Two synthetic reading-routine questions in Fast mode, one full-profile and one explanation/read-only profile, on the same local fixture:

| Request component | Full | Read-only |
| --- | ---: | ---: |
| Advertised tools | 19 | 10 |
| Tool schema characters | 13,081 | 5,176 |
| System characters | 18,746 | 16,343 |
| System + schemas | 31,827 | 21,519 |
| Scripted logical model calls | 1 | 1 |
| Output cap | 1,000 tokens | 1,000 tokens |

System-plus-schema text is **32.4% smaller in this sample**. This is not a before/after whole-app token bill, a general savings rate, measured latency or a quality score. Prompt content and advertised services depend on the request/configuration. This fixture has external connector services disabled.

A deliberately targeted 16-message history probe puts a $20 budget and Friday 16:00 deadline in the middle of an older user turn. The legacy positional window drops them; the new working set passes the source excerpts to the model. It selects 8 messages and 1,069 characters from 2,698 source characters. That demonstrates context delivery, not actual model comprehension or general memory accuracy.

On a separate 20-long-message fixture, selected history is bounded at 8,000 characters versus 16,728 for the legacy fast window. Typical histories may instead grow if retaining an older relevant anchor is worthwhile; no universal prompt-size reduction is claimed.

Provider calls: **zero**. Scripted logical calls: two. Denied network attempts: zero. The offline benchmark explicitly closes its in-memory database and exits.

## Tests and release gate

New tests cover source retention, role/order preservation, bounded excerpts, explicit topic reset, no cross-invocation state, read-only/no-tools positive lists, actual assistant context wiring, valid-argument blocked mutations, tools-free post-mutation rounds, incompatible-slot rejection and single-slot enforcement. Existing delivery, action-outcome, numeric, memory, consent and pricing/security tests remain required.

The first full-suite attempt hit a 15-second PGlite/test-setup timeout while the separate embedded-database benchmark overlapped it; the following test then hit registration interference after the timed-out setup. Another overlapping run was interrupted. Do not count those attempts as passing. The final verification must run in isolation without increasing test timeouts.

No live-model quality or high-end-equivalence claim follows from these tests. Before deployment, obtain a fresh bounded live-test budget (the earlier 24-call budget remains exhausted), exercise the actual app composition paths, and compare constraint use, answer usefulness, tool decisions and error calibration on the same model/settings.


## Final verified local result

- Backend typecheck/build and **665 tests across 49 files: pass** in the final isolated run, with the existing 15-second per-test timeout unchanged.
- **41 new tests**: 31 working-set/cache/tool-profile tests and 10 router-boundary tests.
- Frontend production build and **44 unit tests: pass**. No frontend source changes in this pass. Browser regressions were not rerun; earlier local browser acceptance is historical, not new evidence for this change.
- The network-fenced offline benchmark completed with two scripted logical calls and zero provider/network calls; its in-memory database was closed.
- No fresh live-model score, hosted acceptance, latency/cost claim, provider-pricing verification or deployment sign-off.
