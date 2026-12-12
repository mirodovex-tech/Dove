# Dove looks at the user

Standing user direction: the user is looking at the screen, so Dove must look at the user while speaking, not somewhere off-screen.

`withUserGaze` in `frontend/src/lib/doveFaceState.ts` applies centered pupil offsets (`px=0`, `py=0`, `spread=0`) as the final rendering override in `DoveFace`. This covers canonical expressions, legacy poses and audio performances. It remains applied during sentence pauses, buffering, idle/listening and interruption, so the eyes do not dart away every time a phoneme gap closes the mouth.

Only pupil direction is overridden. Eyelids, blinking, brow emotion, head tilt, mouth shape and audio timing remain intact. Authored expression geometry remains unchanged for reference; it cannot override the product's direct-gaze policy. No webcam, face tracking or cursor tracking is used.

The current `/home/user/dove-60-moments.html` was rebuilt with this change, as was the app. Audio was not regenerated. Older already-delivered standalone HTMLs are historical snapshots and were not rewritten.

Verification: frontend build passed; 26 speech/performance/moment unit tests passed; all 120 takes passed the browser run with checks on actual rendered pupil coordinates while audio advanced. Closed-eye blink clipping is allowed. Zero page errors, zero network requests, mobile width 374/374. See `/home/user/dove-check/gaze-unit.log`, `gaze-browser.log` and `moments-browser-report.json`.

This direct-gaze rule should remain in effect for future conversation and voice integration work. No deployment was performed.
