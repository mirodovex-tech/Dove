# Dove fullscreen face and floating action menu

## Scope and provenance

Official Swishy Floating Action Menu (Copy) installer was run with `SWISHY_DIR=src` and Node22, adding the entry/scene/types while preserving shared runtime files. All18 menu-associated vendor file hashes match the installer lock. React/ReactDOM19 are already installed. No vendor scene/player rewrite or Remotion; no package/dependency change. Fonts are disabled with `loadFonts={false}` and the existing application font is supplied.

The requested Morphing Line Face installer encountered the three existing customized files and correctly wrote nothing. Blinking, expressions and actual-audio mouth performance are preserved. Application wrappers, not vendor files, implement interaction and responsive sizing.

## User experience

- Full viewport face on the cream background, with only the floating menu button initially visible. Listening/speech indicators are available on that button and accessible status text.
- Menu sections: Talk, Today, Activity, Settings. Real mic/done/stop, text composer/transcript, navigation, replay, pending connected-app review, gender/mute/passing-thought preferences, conversation clear and Close Dove remain reachable. Connected-app proposals retain exact-detail review and final explicit confirmation.
- Floating menu scene is decorative, controlled-frame, inert/aria-hidden; real buttons/tabs provide >=44px targets, keyboard arrows/Home/End, Tab containment, Escape, focus restoration, reduced motion and viewport-constrained scrollable panels. Text overlay is inert while the modal menu is open.
- Opening says exactly **What would the boss like done?** using browser/device speech (no model or provider request), then listens only after actual speech start AND end events. Browser speech does not expose PCM/viseme timing, so the opening does not pretend to have speech-synchronized lips; actual reply-audio performance remains intact.
- Explicit mute skips spoken opening. Unsupported/blocked/error/timed-out speech gives a menu Speak/type recovery instead of automatically capturing. Menu opening cancels an unfinished greeting; closing, text mode, tab hiding and unmount invalidate stale callbacks and stop capture/playback. Direct `/talk` entry is guarded by the same browser speech availability/autoplay recovery.
- A real-API browser regression exposed a pre-existing frontend/backend response identity mismatch: frontend accepted only `dove-1`, backend emits `dove-3`. The parser now explicitly accepts those two known identities only, retaining all version/schema/expression/phrase checks. A unit test constructs a real backend plan to prevent recurrence; unknown identities remain rejected.

## Verification

- Node22 TypeScript/Vite production build passed; existing chunk-size warnings remain.
- All65 frontend unit tests passed, including greeting lifecycle, unexpected-end protection, actual backend-plan compatibility, vendor hash/dependency integrity.
- Immersive browser suite:6/6 at320x850,374x850,390x480,768x850,1280x850 and390x850 reduced motion. Full viewport/single initial button, end-only greeting handoff, keyboard/focus containment, panel bounds, text, voice selection, stale callback cancellation, speech failure/manual recovery, hidden-tab cancellation and explicit mute passed. All APIs mocked,0real provider calls,0page errors.
- Existing live-audio suite passed four widths; reply timing, stopping, late responses, text-no-autospeech and mic denial/recovery retained. Composer suite passed five viewport/motion combinations. Presence preferences/transparency check passed.
- Memory browser passed against an isolated migrated in-memory database and the real backend routes, with only an injected AI stand-in: consent/save/reload/edit/forget/revoke, valid response plan, clear conversation and mobile overflow. No live provider calls.
- Screenshots inspected at374x850 face and390x480 menu. Fullscreen face uses wrapper faceSize1.5; short-screen menu has fixed heading/footer and a scrolling content body.
- Backend implementation unchanged. Earlier659 backend test pass is historical, not a fresh whole-backend run for this frontend release.

## Deployment gates and rollback

Authorized target is main Sevalla app `5c33b8a2-7a1f-41ab-a531-95326625fe27`, https://dove-vqpqz.sevalla.app. Normal fast-forward push only. Known-good rollback code `73acc7cdf0ac0ea44dd1005404c97a0419226661`, deployment `d98474a6-97b0-47e0-ae74-4d2fe547282a`. Deployment success is not assumed: verify exact cloud commit, health/readiness and hosted JS/CSS bytes, then exercise hosted UI with all APIs mocked and non-GET non-API requests blocked. No production AI/chat/write/load tests, purchases, billing/data/key changes or Supabase cutover. Paid test quota remains exhausted.

Verbose logs and screenshots are under `.cache/dove-fullscreen-release`; small identity/rollback/hosted verification receipts are retained under `.config/dove-deploy/release-receipts`. Final release receipt records actual deployed identity and verification outcome.
