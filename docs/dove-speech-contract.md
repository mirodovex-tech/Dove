# Audio-driven Dove: integration contract and current status

## Implemented, local only

Public workshop route: `/speech`. Not deployed; no voice provider, speech-to-text, or microphone capture is connected.

- `src/lib/doveSpeech.ts`: validated, provider-independent timing format and deterministic face/mouth sampling.
- `src/lib/useDoveAudio.ts`: audio playback is the sole clock (`HTMLAudioElement.currentTime`). Play, pause, stop, seek, playback-rate changes, buffering, ended, errors, and manual interruption are handled.
- `DoveFace` accepts an optional `performance` frame. This bypasses text-duration estimates and the scene's baked mouth oscillator. It does not change legacy text previews elsewhere in the app.
- The actual scene supports direct jaw openness, lip width, and vowel roundness independently of brows, gaze, head tilt, and automatic blinking.
- Expression transitions are sampled from the same audio clock. Interrupted transitions start from their current blended face. Seeking is deterministic, not dependent on previously rendered frames.
- Silence gaps, rest cues, and MBP close the mouth completely; pauses/buffering also stop mouth motion. A manual interruption stops audio and returns Dove to a neutral listening face.
- Reduced motion suppresses speech animation and expression tweening while audio remains playable.
- Unknown expression IDs fall back to neutral with a warning. Invalid visemes and malformed/overlapping cue times are rejected. Local file/JSON replacement stops the old performance.
- Workshop can use local audio and timing JSON; it does not upload recordings. Audio/timeline duration mismatches are warned about, not stretched automatically.

## Voice API adapter: required output

The backend should call the chosen voice service using server-side credentials. The frontend must not receive API keys. The backend/adapter will provide an audio URL or blob plus a validated timeline:

```json
{
  "version": 1,
  "text": "One step, together.",
  "durationMs": 2400,
  "visemes": [
    { "startMs": 120, "endMs": 250, "shape": "WQ" },
    { "startMs": 250, "endMs": 420, "shape": "AA" },
    { "startMs": 420, "endMs": 500, "shape": "L" }
  ],
  "expressions": [
    { "atMs": 0, "expression": "concerned", "transitionMs": 0 },
    { "atMs": 1100, "expression": "encouraging", "transitionMs": 350 }
  ]
}
```

The numbers above illustrate the format ONLY, not accurate alignment to that sentence.

### Timing rules

- All offsets are **milliseconds into the exact delivered audio**, including leading silence.
- Visemes: `rest`, `MBP`, `FV`, `L`, `WQ`, `I`, `U`, `E`, `O`, `AA`.
- Viseme cues must be sorted, have positive durations, and not overlap. Start inclusive, end exclusive. Gaps mean silence/closed mouth. The adapter must map the provider's phoneme/viseme IDs to these stylized shapes.
- Expression IDs: the canonical 16 in `doveExpressions.ts`. Strictly increasing `atMs`, transition duration 0–2000 ms (default 250).
- No punctuation pauses are fabricated by the animation engine. The voice must speak with appropriate prosody; its actual silent intervals become alignment gaps. Do not add a face-only comma pause over continuing speech.
- Word timestamps alone do not provide phoneme-accurate lip-sync. Use phoneme/viseme timestamps or an alignment service; mark any within-word estimation as approximate.
- No automatic total-duration scaling: a recording with a different speaking rhythm needs its own alignment.
- The JSON validator caps duration at 30 minutes, 30,000 visemes, 1,000 expressions, and 30,000 transcript characters. Workshop file limits: audio 50 MB, JSON 3 MB.

### Playback integration

```tsx
const audioPerformance = useDoveAudio(audioElement, validatedTimeline);
<DoveFace
  mood={audioPerformance.frame.expression}
  performance={audioPerformance.frame}
/>
```

Use `audioPerformance.play/pause/stop/seek/interrupt` for controls. Handle source replacement with a new media source and matching timeline. The workshop demonstrates object-URL cleanup, validation, and blocked playback errors.

## What is NOT proven or connected yet

- Natural spoken lip-sync: mechanical tests use a deliberately **silent WAV**, not a hidden or selected voice. Illustrative fixture timings are not forced alignment.
- Audio quality, accent, emotional prosody, provider latency, streaming, cross-browser/mobile codec support, and real-world alignment quality.
- Automatic expression selection by backend conversations/events. The engine accepts expression cues; deciding when to request them is still a separate integration phase.
- Automatic voice interruption/barge-in. There is a manual interruption control; microphone/VAD, speech recognition, echo handling, canceling remote generation, and conversational turn management remain future work.
- Legacy `speech` previews are still text-estimated and remain compatible. Production conversations must deliberately opt into the new audio-clock path.

## Voice selection brief

Warm, playful, a little cheesy/quirky, clear and unhurried. It must also be capable of quiet sincerity; constant excitement would undermine concerned/apologetic moments.

Prioritize a provider with phoneme/viseme timestamps, expressive delivery, punctuation-aware prosody, low response latency, usable streaming/alignment support, a supported audio format, and clear licensing/costs. Word timestamps are a fallback, not full lip alignment. Keep credentials on the backend.

## Verification

- `npm run test:speech`: 14 automated tests covering input validation, prototype-key expression fallback, all 16 expressions, closed lips and rounded vowels, silence, seeking determinism, overlapping transitions, reduced motion, and the silent WAV fixture.
- `npm run test:speech:browser` (server required, default `http://localhost:5173`; override with `DOVE_TEST_URL`). Install browser dependencies once with `npx playwright install --with-deps chromium`.
- Browser test uses actual media playback of a silent WAV, not a fake advancing JS clock. Checks the 300 ms comma gap, 700 ms full-stop gap, three expression states, actual mouth path changes, pause/resume, seek, playback speed, ended, manual interruption, invalid replacements, duration mismatch, local audio replacement, reduced motion, neutral fallback, and mobile layout. Buffer underrun handling is exercised with a synthetic `waiting` event, not a real network outage.
- Test artifacts default to `/tmp/dove-speech-tests`; override `DOVE_TEST_ARTIFACT_DIR` to preserve them elsewhere. `npm run build` is the production compile check.

## Optional measured strength (backward-compatible v1 addition)

A viseme cue may include `strength: number` in [0, 1]. It scales opening from
measured audio amplitude; omission preserves the previous shape's full opening.
Nonfinite/out-of-range strengths are rejected. It does not move phoneme times,
open a closed MBP cue, or continue mouth motion into an alignment gap. See
`dove-timing-v2-results.md` for the 60-moment implementation and limitations.

`useDoveAudio` accepts an optional `{ offsetMs }`, clamped to ±200 ms at the hook
boundary. The new UI exposes only ±150 ms. This changes the audio-relative
sampling position, never media playback time. Default offset is zero. The face
refresh target is up to 60 fps, with explicit resync on visibility changes.
