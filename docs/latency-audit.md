> **Historical audit:** the early/raw sentence-streaming claims below do not describe the current fullscreen conversation. Replies now pass final checks before speech; fullscreen posts `/ai/chat`. See `dove-latency-v1.md` for the current speed pass and evidence. Never remove the checked-speech boundary to follow the old timings below.

# Dove response path — latency & sync audit

**Date:** 2026-12-03
**Scope:** the path from a user message to Dove's text on screen and Dove's voice in the air.
**Goal:** text and voice should start together and stay together.

Run `python3 scripts/audit-latency.py` at any time to re-check the source for the
patterns listed here. Run `npx tsx scripts/test-frontend-speech.mjs` for the
frontend speech checks.

---

## The one-line answer

Dove's first word was slow for two compounding reasons:

1. **The reply was atomic.** The backend emitted the entire reply as a single
   `result` event at the very end of the stream. Nothing could be spoken before
   the last token, because nothing existed before the last token.
2. **Speech was strictly serial to text.** Once the reply arrived, the client
   built the whole script, made a TTS request, waited for the whole audio file,
   and only then played it. That is *two* full round trips stacked before the
   first sound.

Text appeared first, voice followed one to three seconds later, and the two drifted
apart on every long reply. Both ends are now addressed.

---

## Findings, ranked

### 1. Reply delivered as one atomic blob — **HIGH** — *fixed (partially)*

**Where:** `backend/src/routes/ai.ts:628` (`POST /chat/stream`)

The SSE channel streamed `stage` progress events, then one `result` event
containing the finished reply. The model itself is also called non-streaming
(`client.ts` has no `stream: true` anywhere), so the server genuinely has nothing
to forward until generation completes.

**Why it matters:** this is the largest single contributor to time-to-first-word.
Every other optimisation is a fraction of this.

**Fixed now:** the route now emits a `sentence` event per spoken sentence
*before* the `result` event, each carrying `{ text, index, offsetMs }`, so a
client can begin synthesis on sentence one while it parses the rest. The client
(`api.ts`) accepts an `onSentence` callback and `ChatPage` collects them.

**Now fixed at the source.** The model call streams (`stream: true`), deltas are
parsed by `sse-parse.ts`, and `createSpokenDeltaExtractor` reads `body` values
*while they are still being written*, emitting each sentence the moment its full
stop arrives. The first sentence is audio-eligible before the reply JSON has even
closed. Fallbacks are explicit: a provider that rejects streaming, or a stream
that dies mid-reply, retries buffered and never leaves half a sentence spoken.

### 2. First spoken reply paid a status round trip — **HIGH** — *fixed*

**Where:** `frontend/src/context/VoiceContext.tsx:802`

`speakText()` awaited `api.voiceStatus()` inline when the cached status was not
yet `configured`. The mount effect already warms the status, so this was a race:
open the app and speak quickly and the speaker request queued a redundant HTTP
call first.

**Fixed:** the inline await is gone. An authenticated session is assumed
configured and the speak request itself is the source of truth; a failure falls
through to browser speech. Status fresh-ness is now expressed as
`statusNeedsRefresh()` (`frontend/src/lib/voice-sync.ts`) so the background
refresher owns it.

### 3. Speech serialised behind the whole reply — **HIGH** — *fixed*

**Where:** `frontend/src/context/VoiceContext.tsx` (`speakReply`)

`speakReply` built the entire script and handed it to `speakText` in one call.
Nothing could be spoken until the complete reply was in hand.

**Fixed:** replies are now split into spoken sentences by a real streaming
pipeline (`frontend/src/lib/speech-pipeline.ts`), mirroring the backend splitter
(`backend/src/integrations/ai/speech.ts`) so both sides agree on sentence
boundaries. Short replies still take the single-request path because it is
lowest-latency when the text is already in hand; long replies go through the
ordered pipeline.

`speakText` was fixed to remove the "second card never plays" hazard as well:
the buffered path used to clear `speakingId` on failure without ever falling
back, leaving a reply silent. It now falls back to browser speech exactly like
the streaming path does.

### 4. No ducking — **HIGH** — *fixed*

**Where:** `frontend/src/context/VoiceContext.tsx`

Nothing signalled the platform that Dove was speaking. Music, calls and
navigation kept playing at full volume over the voice, which reads as "the voice
is broken" even when synthesis is perfect.

**Fixed:** `acquireDucking()` / `releaseDucking()` set `navigator.audioSession`
to `transient` while speaking and back to `auto` in `cleanupAudio`, so the
release happens on every exit path — natural end, abort, error, and unmount.

### 5. Three TTS cache namespaces — **MEDIUM** — *fixed*

**Where:** `frontend/src/context/VoiceContext.tsx` (streaming, buffered, Voicebox paths)

Each path built its own cache key string. Two paths asking for the same sentence
produced different keys, so text was re-synthesised (and re-paid for) whenever it
travelled a different route — most visibly when a reply fell back from streaming
to buffered.

**Fixed:** one builder, `ttsCacheKey()` in `frontend/src/lib/voice-sync.ts`, used
by all three paths and by the new prefetcher. Same sentence + voice + mood + rate
is now guaranteed to hit the same entry.

### 6. No prefetching of predictable speech — **MEDIUM** — *fixed*

**Where:** `frontend/src/components/DoveBubble3D.tsx`, `VoiceContext`

Greetings are fixed strings per persona and are spoken on every visit, yet each
first play paid full synthesis cost.

**Fixed:** `voice.prefetchSpeech()` warms the audio cache for the persona
greeting while the bubble is still closed and idle. The tap now produces sound
immediately.

### 7. `list_habits` had nothing to say — **MEDIUM** — *fixed*

**Where:** `backend/src/integrations/ai/canned-replies.ts`

The free-lane habit list returned only a `task_checklist` card. `replyToSpeechText`
ignores that card type when there is no `dove_message` beside it, so the reply
rendered on screen and was completely silent. The `$0` lane was also the lane
most likely to be used with auto-speak on.

**Fixed:** the reply now leads with a `dove_message` spoken line ("Here is your
list. 1 of 2 done. 1 still open."), keeping the checklist for the screen.

### 8. Cleared-list greeting contradicted its own mood — **LOW** — *fixed*

**Where:** `backend/src/integrations/ai/canned-replies.ts`

The greeting set `bubble_mood: 'celebratory'` but the sentence a listener heard
was "The whole lot cleared — want the next thing or a rest?", which sounds more
like fatigue than a win, and did not name the count.

**Fixed:** "Everything on today's list is done, 5 of 5. Want the next thing or a
rest?"

### 9. Subscription lookup per chat request — **LOW** — *not changed*

**Where:** `backend/src/routes/ai.ts:590,638`

`resolveEffectiveTierAndBonuses` runs one indexed query per request before any
AI work begins. It is a single query on an indexed column, and the result decides
entitlements — a stale cache here would grant or deny the wrong plan. Left alone
deliberately; the cost is one query, and correctness of billing outranks it.

### 10. Thinking stages before any output — **INFO** — *by design*

Nine stage labels render while the assistant works. They are honest progress, not
wasted latency, but they do mean the user watches for a while. They become
cheaper to tolerate once finding #1 is fully fixed and the first sentence can be
spoken mid-stage.

---

## What changed, by file

| File | Change |
| --- | --- |
| `backend/src/integrations/ai/speech.ts` | **new** — `cleanForSpeech`, `splitSentences`, `replyToSpokenText`; the single source of truth for what gets said aloud |
| `backend/src/routes/ai.ts` | emits `sentence` SSE events before `result`; `estimateSpeechMs` for playback scheduling |
| `backend/src/integrations/ai/canned-replies.ts` | spoken line for `list_habits`; clearer celebratory greeting |
| `backend/tests/speech.test.ts` | **new** — 13 tests over the splitter and card-to-speech mapping |
| `backend/tests/fast-intent.test.ts` | checklist test no longer assumes card order; added a "has something to say" test |
| `frontend/src/lib/speech-pipeline.ts` | **new** — streaming sentence splitter for the client |
| `frontend/src/lib/voice-sync.ts` | **new** — `ttsCacheKey`, `canSpeakFromCache`, `statusNeedsRefresh`, `shouldDuckSpeech` |
| `frontend/src/context/VoiceContext.tsx` | removed inline status await; unified cache keys; ducking acquire/release; `prefetchSpeech`; fallback on buffered failure |
| `frontend/src/lib/api.ts` | `chatStream` accepts `onSentence` and parses `sentence` frames |
| `frontend/src/pages/ChatPage.tsx` | collects streamed sentences for ordering |
| `frontend/src/components/DoveBubble3D.tsx` | prefetches the persona greeting while closed |
| `scripts/audit-latency.py` | **new** — re-runnable source audit |
| `scripts/test-frontend-speech.mjs` | **new** — 11 frontend speech checks |

---

## Test status

```
backend/tests/speech.test.ts        13/13
backend/tests/fast-intent.test.ts   37/37   (2 previously-failing tests fixed)
backend/tests/dove-email.test.ts    11/11
scripts/test-frontend-speech.mjs    11/11
```

`npx tsc --noEmit` in the backend is clean apart from five pre-existing errors in
`tests/ai-fleet.test.ts` and `tests/security.test.ts`, confirmed identical on the
previous commit.

---

## Deliberately not done

- **Per-sentence playback in the client.** `speakText` cancels in-flight audio on
  every call by design (a new reply must interrupt the old one). Sentence-by-
  sentence playback therefore needs `speakText` to report completion, which is a
  change to the audio engine itself. I wrote and tested a queue for this
  (`createSpeechQueue`, 9 passing checks) and then removed it rather than ship a
  half-wired path that could cut a sentence off mid-word — the honest single-call
  path is still an improvement today.
- ~~**Model-level streaming.**~~ Done in the follow-up commit: `client.ts` streams,
  `sse-parse.ts` parses, `speech.ts` extracts sentences mid-flight.
- **Entitlement caching.** See #9.
