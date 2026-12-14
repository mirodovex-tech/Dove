# Dove latency pass v1 — remove serial waits, bound overload

## Why the complaint was justified

The prior synthetic live captures recorded provider requests at roughly **11–34 seconds** each (including content generation/response transfer in the harness), before the fullscreen client started speech synthesis. Those saved observations are not a fresh benchmark, provider-internal breakdown or production p95.

Source inspection also found avoidable application waits: native recognition held already-final text until `onend`; fullscreen voice always used Auto; ordinary chat history length alone triggered high complexity; synthesis/decode blocked on up to 1,200 characters; each next voice chunk was requested only after playback ended; unrelated chat could run deep habit analytics; router failures could cascade across the fleet; HTTP admission happened after DB awaits and released on browser abort/SSE headers while real work could continue.

The old latency audit's raw-speech streaming statements are historical. Fullscreen currently posts `/ai/chat` and speaks only a final validated response plan. That boundary stays intact. No provisional model tokens are spoken just to make the UI appear faster.

## Implemented changes

### Native microphone

- Commit a non-continuous utterance immediately when recognition supplies final text with no unfinished trailing segment. Do not wait for the separate `onend` event.
- Keep final segments by recognition index, so repeated final notifications do not duplicate words.
- Never auto-submit an interim hypothesis. A final prefix plus an interim suffix waits.
- Completion/cancellation are idempotent; cached late callbacks cannot send a second request. Stop capture on commit, close or text switch; no background microphone.
- This cannot accelerate the browser vendor's recognition service, permission dialog or initial microphone acquisition. Recorder/upload fallback silence/recognition thresholds were not shortened; they need separate real-device evaluation.

### Conversation routing

- Short voice turns default to Fast. Longer turns (>220 characters) or bounded English hints for detailed/deep/planning/comparison/research/calculation work retain Auto. Text mode retains Auto.
- This is a lexical heuristic, not a universal complexity classifier. Non-English or implicit demanding requests can be missed; explicit voice speed/depth controls are a sensible follow-up.
- Ordinary chat no longer becomes high complexity merely at eight history messages. Long/complex requests, explicit Deep and existing check-in behavior remain eligible for deeper routing.
- No model catalog, subscription price/usage entitlement or safety/authorization change.

### Checked voice playback

- First packet is at most **220 characters**, versus the previous 1,200 ceiling. Subsequent packets are at most **600 characters**. Every word remains in order; this is not an answer truncation.
- After preparing the current clip, prefetch exactly one next clip during playback. Do not synthesize the whole response in parallel.
- Stop/mute/close/mode/voice changes abort queued preparation. Late results cannot restart playback. Playback still uses the decoded audio clock and measured energy timeline, not a fabricated word/phoneme clock.
- Voice preparation has a 12-second per-fetch/decode-abort window instead of the old 25-second fetch abort timer. Browser audio decode itself is not preemptible; stale results are discarded afterward. A voice failure still leaves the text reply and an explicit phone-voice fallback choice.
- Trade-off: smaller packets can increase voice endpoint requests/clip quota use and prosody boundaries. One prefetched clip can be unused if interrupted; cancelling a fetch is not proof the server/provider did no synthesis. Existing quotas still apply. No extra speculative model requests are introduced.

### Backend preparation and overload

- Independent memory, check-in input and active-habit reads overlap. Mutating tools do not run in parallel.
- Deep habit reports are preloaded for check-ins or bounded habit/progress/schedule-related context, not unrelated chat merely because an account has habits. The model can still request the report through existing allowed tools. The lexical relevance hint can miss an implicit reference; this is not semantic memory.
- Router slot fallback is bounded to **two slots in Fast, three in Auto/Deep** per logical router operation. This bounds fleet walking, not complete turn latency or total HTTP requests: provider compatibility handling, formatting repairs, tools and subsequent rounds can add work. Provider timeouts are unchanged.
- Per-route-instance admission allows at most **eight active AI HTTP workflows**, one per user, acquired before DB/quota awaits. It covers these spending routes, not all app traffic, the voice route or a global distributed deployment.
- Full admission fails quickly (503 `AI_BUSY`, `Retry-After: 2`); an already-running user request gets 429. There is no hidden unbounded queue or automatic retry.
- The lease lasts through actual work, including SSE completion and browser disconnect. Removing a 95-second stale-lock expiration avoids overlapping an older still-running action. A genuinely stuck worker remains a capacity problem until its underlying call settles; no unsafe early release is claimed as a timeout solution.
- Eight workflows is not eight provider calls: simulation/tool workflows may fan out internally. A provider-wide semaphore/rate budget, distributed coordination and measured capacity sizing remain follow-up work.
- Non-streaming chat exposes `Server-Timing: assistant;dur=...` for the assistant section. This excludes earlier authentication/admission/quota preparation; it is not provider-only latency or end-to-end voice onset.

## Validation and bounded evidence

- Backend typecheck/build and **599 tests across 45 files pass**.
- Frontend build and **50 unit tests pass**.
- Built-artifact conversation browser checks at 374/390/768/1280 pixels pass, with mocked API/recognition, real synthetic-audio decode/playback and zero page errors. Presence checks also pass.
- The recognition mock deliberately supplies final text without `onend`; the client sends once. Local browser final-event-to-fetch dispatch was under 100 ms at every width; actual values are saved in `speed-fullscreen-dove-browser-report.json`. That excludes real recognition/network/model/TTS time and is not a production speech latency claim.
- Long checked speech in that test began with a **207-character** request. Exactly one next packet was requested while the first played, not a full fan-out. Word preservation, lookahead failure and stale-result cancellation have unit coverage.
- Actual HTTP tests hold ordinary and SSE model work pending, reject overlapping user requests, keep the lease after SSE browser abort, and admit new work after true completion.
- A pure admission test offers 1,000 synthetic identifiers synchronously: eight admitted, 992 rejected, no leaked/double-released leases. **This is an overload-guard unit test, not a 1,000-user HTTP/provider/database load test.**
- No new provider/model calls, real external actions, infrastructure purchase, database migration, credentials or production environment change during implementation/testing. Previous operator live-test allowance remains exhausted.

## What remains before saying “fast at scale”

1. Obtain a new bounded live-test approval to measure actual microphone-final → dispatch → checked text → first audible speech, with p50/p95 and failure rates. Include real target phones and vendor recognition, not just mocks.
2. Compare genuinely low-latency provider/model options under the same prompts/settings and enforce an upstream rate/concurrency budget. Current free-labelled upstream behavior has no latency SLA or independent billing/identity attestation here.
3. Run approved synthetic HTTP/database/provider-stub load tests on an isolated production-like environment, then a separately bounded provider test. Distinguish registered users, concurrent sessions and simultaneous generations.
4. Size compute/connections, shared admission/rate limits and cost against measured throughput. Local load shedding protects an instance; it does not create capacity or remove a provider queue.
5. Profile long-conversation UI/frame rendering and STT recording fallback separately. Do not silently remove safety checks, speak provisional action claims or activate background listening to hit a speed target.

Evidence: `/home/user/dove-check/speed-{backend-typecheck,backend-build,backend-tests,backend-targeted,frontend-build,frontend-tests,browser-live,browser-presence}.log` and `speed-fullscreen-dove-browser-report.json`. Brain/cache version is `dove-brain-8`; character is `dove-3`. Deployment outcome is recorded in the separate release receipt, not implied by this implementation document.
