# Signed-in workspace redesign — local review only

## User request / release gate

User reported the WhatsApp test release deployed, then requested a substantial improvement to the app after sign-in, particularly the main screen and hard-to-find main menu. User explicitly requires seeing the design BEFORE giving deployment approval. This redesign has NOT been pushed, committed or deployed. The separate WhatsApp rollout authorization does not authorize deploying this frontend change.

## Implemented direction

- Permanent labelled desktop sidebar: Home, Talk to Dove, Habits and Settings; active route treatment, account and sign-out.
- Mobile Menu button, accessible modal drawer and persistent four-destination bottom navigation. Drawer has focus containment, Escape/close/scrim dismissal, focus restoration, inert background and body-scroll restoration. Large text labels and at-least44px primary controls.
- Real home dashboard at existing `/today` sign-in destination: personal greeting, Dove hero, direct conversation CTA, habits/connected-app/settings shortcuts, actual daily habit check-ins/progress, purposeful empty and retry states. No fabricated metrics, fake connected status, calendar or unimplemented destinations.
- Connected-app shortcut resolves to the actual Settings section via hash.
- Duplicate draggable face removed from Home because it could cover the Menu. Dove remains in the hero; default passing thoughts are integrated into the note card with dismissal and existing preference respected. Elsewhere the draggable companion remains, constrained away from top/bottom navigation.
- Named Home/Menu controls at the top of the immersive conversation. Existing face geometry, scene files, reaction engine, microphone end detection, greeting wording and animated dock are preserved. Main-menu navigation stops capture first.
- All normal Talk links prepare the existing voice entry on the user gesture. A component lifecycle generation check avoids development StrictMode teardown/restart of the greeting while retaining same-microtask teardown on genuine departure; explicit Home/Close/visibility paths still stop synchronously. No voice-engine or scene/player rewrite.
- Dove cream/forest/sage palette retained. No new runtime dependency, external image/font request, vendor file change, backend API or paid model call.

## Review deliverable

`/home/user/dove-concepts/dove-workspace-redesign.html` — 247952byte self-contained visual review with Desktop, Phone, Phone menu, Conversation and Full mobile page tabs. Actual captures of the local React implementation, not generated mockups. Images show a synthetic Alex account and habits, not live user data. Tab controls work; controls within screenshot images are not interactive. It makes no API/microphone/network requests. Original PNGs/report under `/home/user/dove-concepts/workspace-review/`.

## Validation

- Frontend TypeScript project check and production build PASS (existing large-chunk warnings).
- All70frontend unit tests PASS.
- New `workspaceRedesign.browser.mjs`: six widths320/390/640/768/1280/1440 PASS against real isolated migrated API/database. Tests signed-in login→home landing, real persisted optimistic check-ins, visible navigation, mobile drawer keyboard trap/Escape/focus restore, actual Habits routing, connected-app anchor, empty/error/retry states, horizontal overflow and blocked provider traffic. No live provider calls.
- Updated existing immersive browser suite: six viewport/reduced-motion profiles PASS. The old one-visible-button assertion is intentionally replaced by Home+Menu+legacy dock. Preserves full-viewport face, one opening question, no microphone before actual greeting end, cancellation/error recovery, explicit mute, manual microphone, keyboard tabs/focus, text-only synthetic chat and no provider synthesis. Added visible main-menu/Home navigation checks and capture stop assertions. Only synthetic/mock AI responses used.
- Offline review: five views load, no script errors or HTTP requests.
- Backend unchanged in this task; no new production load/model tests, account operations, migrations or deployment.

## Before release

Obtain explicit design approval. Then recheck source/test/build and deployment authorization/Sevalla dashboard access; the previous saved Sevalla credential returned401. Do not request secrets in chat. Re-run the final browser cases if design feedback changes structure. Keep existing WhatsApp setup gates and production configuration untouched.

## Release approval

User subsequently explicitly requested “push to Sevalla”. Design/deployment approval is now granted for this frontend redesign. Final frontend typecheck,70unit tests and production build were rerun successfully before publication. Pre-release production health/ready returned200 and assets matched the WhatsApp test-setup release (`index-ClCGNXNV.js`); rollback application commit78afd677e35309223886624f724ac13197c62140. No WhatsApp runtime setting, backend source or database migration is changed by this release. Deployment outcome is recorded separately in the local release receipt/handoff rather than assumed from a repository push.
