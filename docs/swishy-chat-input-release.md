# Swishy AI Chat Input — Dove integration

## Scope and vendor provenance

User requested the Swishy AI Chat Input, adapted to Dove's colours, and deployment to the main app. Ran the reviewed vendor shell installer from `frontend` with `SWISHY_DIR=src`, Node >=20 and no force flag. It added the entry, scene and declaration; the shared runtime's other 15 files were already present and unchanged. The installer updated `frontend/src/swishy.lock.json`. All 18 vendor files match the lock hashes; no scene/player rewrite, Remotion, package.json edit or lockfile dependency change. Existing React / React DOM 19 satisfy the requirement.

## Real composer, not a demo pretending to work

The exported scene is an animation, not a textarea/form API. `DoveChatComposer` therefore renders the unmodified scene as a decorative surface under genuine Dove controls, using supported props. The application wrapper supplies the responsive spring-like pill-to-box focus expansion, accessible textarea and real actions; it does not play an autonomous fake conversation.

- Paper `#fffdf9`, cream surrounding screen, deep-green text/send action and pale-sage microphone.
- Controlled frame40, no autonomous player loop, `loadFonts={false}` and existing Manrope font stack. No new external font request.
- Demo prompt/placeholder hidden; no pretend attachment, model or effort selector. Fake cursor/glyphs hidden only in the decorative wrapper, not by editing generated files. Surface is `aria-hidden`, inert and pointer-transparent.
- Real textarea, label, IME-safe Enter submit, Shift+Enter newline, 2,000-character cap and bounded textarea scrolling. No stretching of real text/hit targets.
- Microphone when empty, send when nonempty, stop while busy. Existing Talk instead control and voice lifecycle retained. Existing submit/cancel/error/retry semantics are unchanged; text replies do not auto-speak.
- Focus retained across async updates; reduced-motion CSS respected. ResizeObserver is disconnected on unmount. No application animation clock/background task/network request added for the composer.

## Verification

- Frontend Node22 typecheck/build passed; existing large-chunk warning remains.
- All55 frontend unit tests passed, including two new vendor integrity/dependency tests.
- New mocked browser suite:374x850,390x480 (short/keyboard-like viewport),768x850,1280x850,390x850 reduced-motion. Focus expansion, empty mic/nonempty send, Enter, Shift+Enter, IME, 2,000-character cap, long-text scrolling,44px hit targets, microphone switch, no horizontal overflow, no extra font requests or page errors passed. Synthetic API only; no real provider calls.
- Existing full voice/text lifecycle browser suite passed at374/390/768/1280: checked speech/prefetch, no mic duplicate/feedback, text-no-autospeech, error restores editable draft without retry, Stop suppresses late reply, close cancels capture, permission failure recovery. One expectation now checks empty composer microphone instead of an empty disabled send button.
- Backend is unchanged; the prior659-test backend pass remains historical evidence, not a fresh backend rerun for this frontend-only release.

Generated screenshots and verbose logs stay under `.cache/dove-chat-release`, not the persistent workspace root. Small deployed identity/rollback receipts live under `.config/dove-deploy/release-receipts`. This preserves the preceding workspace cleanup.

## Deployment gates

Normal fast-forward push to remote main only if it is still `db330fad7db2492b803fcc1c1f8bc614cc73c404`. Main Sevalla app `5c33b8a2-7a1f-41ab-a531-95326625fe27`; prior known-good deployment `b3ab2f64-c871-456e-a12e-2062f7f98f07`. Retain that rollback identity. No purchases, data/key/billing changes or real-model tests. Confirm actual successful cloud deployment commit and hosted asset bytes. Hosted UI controls may be tested with all API requests mocked and non-GET writes intercepted; do not exercise real production chat/microphone/providers. Deployment status is recorded in the final receipt, not assumed here.
