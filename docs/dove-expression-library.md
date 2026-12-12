# Dove expression library — visual review

## Status

Sixteen draft expressions implemented in the actual app renderer and shared with the rig. User selected the extended 16-expression scope. Supportive disappointment revised to heavier eyes and a shallow frown at their request. Focus revised to nearly level brows and relaxed eyes after the user found the original too intense.

Speech work has since added `/speech`: a provider-independent audio-clock performance workshop; see `dove-speech-contract.md`. It is still not connected to a voice service or automatic backend expression selection.

Local review: `/expressions` (public workshop route, no sign-in required); optional `?expression=disappointed`. Technical workbench remains `/rig`.

Not deployed. API-driven selection is intentionally not integrated until the drawings have been reviewed. Existing app behavior and backend `bubble_mood` contract remain in place.

## Source of truth

- `frontend/src/lib/doveExpressions.ts`: canonical IDs, drawing overrides, labels, appropriate uses, sample lines.
- `DoveFace`: accepts canonical IDs in its mood prop in addition to legacy names. Custom drawings use the neutral frame's speaking window; legacy speaking windows are retained. Custom surprised mouths can close while speaking.
- `doveRig`: merges the same canonical drawings into rig poses; technical blink/wink/gaze poses remain for debugging.
- `ExpressionLab`: 16 actual-renderer thumbnails and an interactive selected face, silent lip-sync, explicit blink, automatic blink toggle, mobile layout.

| ID | Read / appropriate context |
| --- | --- |
| neutral | Listening / ready |
| happy | Everyday positive moment |
| celebrating | Completion or meaningful milestone |
| encouraging | Starting or trying again without pressure |
| focused | Task concentration |
| curious | Open question |
| confused | Dove needs clarification |
| surprised | Unexpected development |
| concerned | Acknowledge difficulty |
| disappointed | Shared setback, still supportive; never punishment |
| sleepy | Winding down, rest |
| playful | Lighthearted exchange only |
| thinking | Considering a response or plan |
| relieved | Tension passed |
| apologetic | Dove takes responsibility for its own error |
| reminding | Gentle invitation to return |

## Verification

- `npm run build` passes (existing chunk-size warning).
- Browser: all 16 select correctly, 16 distinct SVG drawings, no page exceptions.
- Every expression sampled during speech for 1.1 seconds: 5–9 path states, stable brows throughout. This confirms motion without expression drift, not phoneme-perfect audio synchronization.
- Explicit blink closes and reopens during speech.
- Auto-blink off still permits a manual blink. No continuous animation loop for disabled thumbnails.
- Reduced motion blocks blinks; changing the preference while the page is open is honored, and explicit blinks work again after restoring motion.
- Mobile at 390 px: document scroll width 390 px, no horizontal overflow.

## Next phase (proposed, not implemented)

1. Review and tune drawings with user.
2. Extend the backend response schema with an allowlisted expression ID; validate the value at the client boundary with `neutral` fallback. Keep legacy consumers working during migration.
3. Map application events (loading, focus, completion, reminders) and conversational responses to appropriate IDs. Agree on priority when events overlap; avoid automatically using disappointment for missed habits.
4. Keep expression selection separate from speech, gaze, and blink controls. Add smooth transition/duration rules rather than a random expression loop.
5. Test event selection, malformed/unknown IDs, interruptions, reduced motion, and production deployment.
