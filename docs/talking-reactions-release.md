# Talking reactions + occasional gentle banter — production release

## Authorization and scope
After reviewing the talking-reaction file, the user asked to finish and deploy, chose occasional gentle banter (no separate opt-in mode), and chose WhatsApp as the next integration. This release concerns reactions ONLY. No WhatsApp account is connected, no Meta API/actions are enabled, and no billing/data/key/Supabase changes are included.

Eight optional presentation cues: smart_glasses, lightbulb, detective, confetti, boss, knowing_wink, raised_brow, playful_challenge (plus none). Existing expression vocabulary/blinking continues. The three banter cues are small additive face dials, not insults or autonomous taunts. Most replies should remain unadorned. No claim of perceptual perfection or proven live model cue-selection quality.

## Implementation
- Backend optional model delivery.reaction enum, checked envelope preservation, response-plan field and semantic system instructions. Known choices only; no arbitrary code/assets/styles from model strings.
- Safety judgment suppresses cues in care, humor-off and repair. Sensitive expression or serious phrase suppresses the whole cue; action drafts suppress cues; banter only in conversational positive/playful/curious/neutral delivery. Confetti requires positive expression and instructions require a reported/verified win. These presentation guards do not prove truth, grant actions or replace existing confirmation.
- Frontend validates the enum and routes it from the real chat response to companion playback and the fullscreen face. Continuous accumulated CLIP MEDIA time prevents repeated entrances at queued-clip handoff. Stop/mute/hide/clear/close invalidate playback and remove cues. Browser/device fallback mouth timing is not fabricated.
- An app-owned SVG overlay mirrors the unmodified scene's exact fill geometry. A shared transform moves head and props together. Wink/brow/tilt act on the drawing, never the speech-mouth controls. Stable viewport-aware framing fits props without zooming when a reaction changes. Confetti stays in bounds, reduced motion stays static. No vendor scene/player edits, Remotion, dependencies or external font requests.
- Main voice/text functions and connected-app final approvals preserved. The opening greeting still uses browser/device speech and waits for actual end before mic.
- The lab route is enabled ONLY by `VITE_DOVE_REACTION_PREVIEW=1`. Production is built WITHOUT that flag. The isolated synthetic routing server is a developer script, not mounted in the production API. The self-contained offline review file embeds recorded audio and prevalidated synthetic plans; it works without a sandbox link and is not a live AI integration.

## Verification
- Frontend typecheck/default production build PASS; backend typecheck/build PASS. Existing large frontend chunk warnings remain.
-70 frontend unit tests PASS, including vendor integrity, explicit frontend/backend enum parity, drawing-only gestures, reduced motion, media-clock sampling and responsive geometry.
-Full backend suite665tests/49filesPASS. An additional serious-phrase guard test was then added and all7reaction tests rerun PASS; no backend implementation changed after the full run.
-32 fullscreen chat-to-face browser cases:8reactions ×4viewport/motion configurations PASS (374x850,390x480,1280x850,390x850 reduced motion). Actual backend parser/judgment/plan builds the synthetic responses. All browser APIs mocked; synthetic audio is media-decoded by the real app. Checks actual scene/prop SVG matrices during speech, in-bounds prop geometry, wink/brow, stop/exit, and cumulative queued-clip time with no repeated entrance.
-24 lab study cases:8 × desktop male/mobile female/short-screen reduced motion PASS; recorded speech, pause, seek, replay, interruption, no overflow/page errors/external requests.
-Existing4-width voice/text lifecycle,5composer cases and6immersive cases PASS on default production build. Fixed a pre-existing test-helper route-mount race (wait for menu button OR dialog before branching); no application change for that timing failure.
-Glasses, detective, Boss and wink screenshots inspected. Zero paid AI/provider calls; no production chat/mic/actions used. Hosted checks must mock APIs and block non-GET non-API writes.

## Deployment gates / rollback
Main Sevalla app `5c33b8a2-7a1f-41ab-a531-95326625fe27`, https://dove-vqpqz.sevalla.app. Normal fast-forward push only after remote main remains `1dbe1e42a8b386b1e1c748668ef83bf83a8009e4`. Known-good rollback: that commit / `661bbf62-96db-4b5d-b1a9-f367c9a063cb`. Verify exact cloud commit/status, health/readiness and hosted JS/CSS byte identity, then run mocked hosted reaction tests. Code rollback is not data rollback.

Actual deployment/hosted verification identity is recorded separately in restricted `release-receipts/reactions-*.json`. Logs/screenshots under `/home/user/.cache/dove-reaction-release`; prior lab evidence under `/home/user/.cache/dove-reaction-preview`.
