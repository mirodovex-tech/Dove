# Floating Dove and live speech

Signed-in pages share one companion provider and one HTMLAudioElement. The movable
Dove stays present between routes. His existing final direct-gaze override remains
in force. Drag the handle, use arrow keys, or minimize him; reduced-motion disables
the hover animation. The narrow-screen navigation wraps rather than overflowing.
The Talk header reserves space for him. A shrinking visual viewport minimizes him
for the on-screen keyboard. Physical handset behavior still needs user feedback.

## Mobile sound

A fresh session requires an explicit Enable sound or Test voice tap. This resumes
the AudioContext and primes the same media element from a user gesture. Live Talk
requests `/api/v1/voice/speak` with existing bearer authentication and a male/female
preference. This is the configured server voice, NOT the offline M5/F5 voices.
No secrets were added to the frontend or repository.

Returned audio is decoded locally. A measured 25ms RMS energy track drives mouth
openness using the media playback clock. It respects real silent pauses, stops,
interruption and buffering. This is audio-energy fallback, not forced phoneme
alignment; semantic expression comes from the response plan. No fabricated word
or punctuation alignment is claimed. Long replies queue bounded audio requests
without dropping the ending. Queues may have network gaps between clips and use
one existing daily voice allowance per clip. No new billing or provider is enabled.

A rejected autoplay attempt stays visibly actionable instead of its error being
cleared by subsequent media events. Replay is a direct-tap retry. A service failure
offers explicit device speech fallback if supported. That fallback has no reliable
mouth timing and the UI says so. Voice style selection cannot guarantee a specific
device voice; server voice selection uses the existing provider's gender mapping.

Stop cancels pending fetches and queues; responses arriving after cancellation
cannot resume speech. Mute disables automatic speech. Backgrounding the tab stops
playback. Signing out tears down media resources. Clear conversation also clears
retained replay audio/text. Only voice gender is saved in localStorage, not clips.

## Validation

- Frontend production build and 34 unit tests pass.
- Chromium at 374, 390, 768 and 1280px: actual decode/media-clock playback, mouth
  movement, silent gaps, stop, movement, minimized/expanded state, route persistence,
  voice-service errors, delayed request cancellation, no console errors or overflow.
- Additional 374px checks: rejected autoplay + replay recovery, multi-clip reply
  reaching its second clip. Synthetic waveform assertions are not human listening.
- Real Edge TTS smoke: authenticated Hono route on isolated migrated PGlite returned
  HTTP 200, audio/mpeg, 41,184 bytes. No production test users were created.
- Real resulting MP3 decoded/played in a 390px browser and drove open and closed
  mouth samples. Network transport was stubbed for this browser-only smoke.
- Existing speech browser regression is rerun for shared hook changes.
- Physical iPhone/Android playback and speaker-perceived synchronization are not
  certified by emulation. WebKit could not run in this sandbox due to missing
  shared libraries; no Safari test-pass claim is made.

Opt-in live-provider smoke: `cd backend && npx tsx scripts/smoke-live-voice.mts`.
Normal frontend checks: `npm run test:live` and `npm run test:live:browser`.
