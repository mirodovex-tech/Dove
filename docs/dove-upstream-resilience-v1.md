# Dove upstream resilience v1 — local candidate, not deployed

## Scope

Follow-up to the isolated capacity harness and its failure-amplification findings. This changes the local AI factory/router/HTTP clients and the harness; it does not change production configuration, subscription policy, database schema, billing, keys, speech-finality checks, action execution or admission's eight-worker limit. No real provider calls or new infrastructure are needed to validate it.

Base: production source `8a6beb5` plus harness-only commit `16f92aa`. Work is isolated on local branch `resilience-upstream-v1` in `/home/user/dove-capacity`. It must be reviewed and explicitly released separately; do not assume these protections are live.

## What changed

### 1. Group known shared failure domains

The configured client factory gives slots an opaque common identity when they use the **same URL origin and exact API credential**, even if models or base paths differ. SHA-256 lookup digests and domain objects are internal only; they are excluded from returned slot/routing/health metadata. No keys, endpoint URLs or credential fingerprints are exposed by the new aggregate snapshot.

This is conservative inference—not a verified provider-account identity. Different keys on the same account, different endpoint aliases for one provider, and quotas that are model/region/project-specific cannot be inferred reliably from this metadata. More keys are not assumed to buy independent capacity. Direct custom routed clients without a shared domain remain independent by default.

### 2. Avoid retrying aliases of the same failing group

Within a single routed operation, an auth/quota/rate-limit/unavailable failure prevents another attempt through sibling slots in the same group. Fallback can still reach a different eligible domain. Scanning the configured pool no longer truncates independent alternatives behind the first five sibling aliases.

The actual candidate attempt budgets remain **two for Fast, three for Auto/Deep**. Tier/tool/JSON capability filters apply before circuit decisions. A paused permitted provider never unlocks an out-of-tier or incompatible fallback.

Model-specific request errors and invalid output do not pause the whole group; a compatible peer model may still work. Structured-output compatibility/repair and multi-round workflows can still require multiple wire requests. This is not a whole-turn token/call/spend reservation system.

### 3. Process-local circuit breaker

| Failure | Behaviour |
|---|---|
| Rate limit | Open immediately; use normalized Retry-After, otherwise 60 seconds |
| Authentication or exhausted credits | Open immediately for 5 minutes |
| Unavailable/transport failure | Open after 3 failures in a 10-second window; successful calls reset the count; pause at least 15 seconds |
| Model/request-specific rejection or malformed output | Do not open the group solely for this |

Normalized upstream Retry-After supports numeric seconds or HTTP dates, with a 1–300-second bound. Raw headers and provider messages are not copied into public errors. For unavailable errors, a supplied longer bounded hint can extend the 15-second pause. Rate limits without a hint use 60 seconds.

After a pause, the group is **half-open**, not immediately healthy. Exactly one operation may probe; concurrent contenders skip that group. A successful probe closes it; a shared failure reopens it. A model/request-specific probe rejection establishes reachability and releases the probe without pretending the application request succeeded.

Generation-tagged permits prevent a late success or failure from an older generation from closing or extending a newly opened circuit. Permit completion is idempotent. Acquisition is synchronous before awaiting actual provider work. A breaker never cancels existing requests or releases an admission lease while actual work is still running.

If every compatible candidate is paused, return `503 AI_CIRCUIT_OPEN` with a bounded `Retry-After`. **That is still a failure to serve**, not a successful answer or a queue reservation. Existing callers receive an ordinary safe error message; this work does not introduce an automatic frontend retry queue.

### 4. Remove transport-level amplification where failure is explicit

Configured clients now disable hidden per-client transport retries, including when only one slot is configured; the router owns retry selection. Standalone explicitly constructed clients retain their configurable retry behaviour.

OpenAI-compatible streaming no longer retries buffered after an explicit auth/quota/rate-limit/5xx failure (except the explicit unsupported-protocol status 501), or after a fetch failure before headers. Known unsupported-stream statuses 400/404/405/415/422/501 retain buffered compatibility fallback.

**Preserved contract:** if an already-started stream breaks mid-reply, the existing one-buffered-recovery path remains. Partial deltas are not checked final replies. This recovery and JSON/schema repair may incur additional upstream work; do not claim the candidate budget is a hard wire-request cap. A trial change that removed mid-stream recovery failed the established streaming regression and was reverted; the original recovery behaviour is retained and checked.

### 5. Internal observability and honest harness outcomes

`getUpstreamHealth()` supplies aggregate process-local group counts (closed/open/half-open), blocked candidate-attempt count, openings and probe count. It performs no upstream ping and exposes no credentials. It is used by tests/harness; this change does not wire a new public readiness endpoint, dashboard or production alert.

Harness reports now count `circuit_rejected` separately from provider failures, admission rejections and useful answers. Both new and old fault profiles still correctly show zero useful replies when the only provider is unavailable.

## Test method and comparison caveats

Keep the original v1 baseline evidence unchanged. The revised harness retains the planned traffic profiles, synthetic actors, actual HTTP/auth/chat path, isolated PGlite and local stub provider. Before each independent phase it advances only the circuit/cooldown test clock, then sends a healthy preflight to establish recovery before injecting a different fault. Preflights and initial warmup are excluded from phase totals, but recorded separately; their calls are included in the total stub count.

Within each scenario, arrival spacing, request timeouts, stub delays and response latencies are real monotonic measurements. Between-scenario clock advancement avoids waiting minutes for synthetic cooldowns; **the recovery phase is not a measurement of real wall-clock production cooldown recovery**. State-machine tests separately check elapsed-time thresholds, single-probe recovery, re-opening and stale completions.

Fault call-count comparisons against the baseline are useful. Small differences in healthy latency or immediate-burst completions are not evidence of speed/capacity improvement: the driver shares a process with the API/stub/database, preflight warmup differs, and burst dispatch varies. No confidence intervals or long-duration soak are provided.

Useful answer fraction, overload errors and driver drops remain important. Reducing upstream calls during an outage does not make the affected chats successful, increase the eight-worker allowance, or prove 50k-user capacity.

## Validation commands

From `backend`:

```sh
npm run typecheck
npm run build
npm run capacity:typecheck
npx vitest run tests/upstream-circuit.test.ts tests/streaming.test.ts
npm test
npm run capacity
npm run capacity -- --profile standard
```

All new provider tests mock fetch or use the harness-owned loopback service; never supply real credentials or point the harness at a remote service. Existing paid/live call allowances remain exhausted.

Coverage includes immediate/threshold/windowed opening, successful reset, 100-contender single probe, failed re-probe, late completions, idempotent permits, bounded Retry-After, same-domain alias suppression, independent fallback beyond six siblings, 20 concurrent router contenders during a probe, hard tier/tool boundaries, generateObject protection, internal metadata redaction, configured-client single-attempt transport, streaming error/compatibility behaviour, and OpenAI/Anthropic header normalization.

## Risks and unfinished scaling work

- **Instance-local only:** replicas do not coordinate this breaker, eight-worker admission, quotas, token budgets or spend. No shared store was purchased or deployed.
- Grouping by origin/credential can be too broad for model-specific quotas, or too narrow for multiple credentials/aliases on one actual account. A 429 can therefore pause healthy sibling models conservatively. Verify real provider semantics before production release.
- Real provider failures/quotas/pricing were not measured. A five-minute auth/credit pause trades repeated failing calls for delayed detection of recovery, bounded by one probe after expiry; a restart resets local state.
- Already-started upstream requests can finish and potentially incur charges after a timeout or disconnect. No cancellation/billing-stop guarantee is made.
- Hidden compatibility/repair calls and retained mid-stream recovery are not a global call/token reservation system.
- No larger concurrency allowance, unbounded queue, production SLO, live speech improvement or restored useful availability is claimed.
- Dependency audit findings from the baseline remain separate; no dependency versions or lockfiles were changed.

Next: separately scoped shared admission/provider quota and cost reservations; monitoring wired to useful service; real PostgreSQL/replica sizing; then new explicitly budgeted upstream tests and a reviewed canary release.

## Selected measured result

Final standard run `2026-12-14T07-09-12-462Z-standard` (sandbox-clock identifier, not trusted calendar date) passed all 13 behavioural checks. Compared with preserved baseline `2026-12-14T06-33-57-846Z-standard`:

| Injected scenario | Chat requests | Baseline stub calls | Revised stub calls | Revised useful replies |
|---|---:|---:|---:|---:|
| Provider rate limit | 42 | 84 | 3 | 0 |
| Provider outage | 42 | 84 | 3 | 0 |
| Provider deadline | 6 | 12 | 6 | 0 |
| Malformed-output repair | 30 | 60 | 60 | 30 |

For both rate-limit and outage phases, 3 chats observed an upstream failure and 39 were explicitly circuit-paused. Health checks still succeeded; this did not restore useful availability. Call-count reduction was 96.4% in these two synthetic fault scenarios, not a measured reduction in production spend. The deadline phase still observed 6 late prepared stub responses after disconnect, not cancellation of provider work.

Steady traffic remained 60/60 useful chat replies; recovery was 42/42. The slow-provider phase still served 54/84 chats and rejected 30. The standard burst still sent only 64 requests (56 chat + 8 health), with 8 useful chats and 48 overload rejections; 128 extra planned arrivals were driver-dropped, not sent. No capacity gain is claimed.

Final build, normal typecheck and harness typecheck passed; full backend regression passed **638 tests / 47 files**, including **31 new circuit/integration tests**. Final quick and standard profiles passed; the separate HTTP-disconnect lease probe still passed. The streaming suite passed with its original mid-reply buffered recovery retained. No frontend runtime changes, dependency/lockfile updates, migrations, real provider calls or deployments were made.
