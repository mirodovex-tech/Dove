# Talking reactions — original review notes

> Historical preview notes. Superseded for deployment by `talking-reactions-release.md`; the review itself was not deployed at this point.

## Approved scope
User selected the suggested five (smart glasses, lightbulb, detective, confetti, Boss Mode) and explicitly chose a working preview before deployment. Current main production remains commit `1dbe1e4` / successful deployment `661bbf62-96db-4b5d-b1a9-f367c9a063cb`. This preview's source changes are uncommitted; no push or deployment was made.

## Rendering
`DoveReactionFace` composes the existing unmodified Swishy face with a noninteractive SVG accessory layer. Both use exactly the scene's fill-layout pixel dimensions, centre, scale, expression head scale and tilt. A shared parent carries the small acting nod. Glasses fit the eyes/nose bridge, hats sit above brows, and the Boss tie has a collar below the maximum speech-mouth opening. No independent floating/bobbing props. No vendor source edits or Remotion.

A pure sampler uses media time for a restrained entrance/hold/exit, nod, lens glint and single confetti burst. Pause freezes time, seek resamples, replay restarts, and interruption removes the cue and rests the mouth. Blink and expression controls remain independent of actual speech. Reduced motion supplies static props and follows the existing reduced-motion audio-face policy. Browser/device fallback voice has no measured mouth clock and does not pretend otherwise.

## AI response path
- Optional checked `delivery.reaction`: none, smart_glasses, lightbulb, detective, confetti, boss.
- Persona/JSON instructions ask for sparse semantic selection, never spoken acting tags or keyword heuristics.
- Real envelope parsing preserves only known choices; turn judgment suppresses props during care, humor-off or repair. Response-plan builder rejects sensitive expressions/action drafts and limits confetti to positive expression. These are conservative presentation guards, NOT proof of truth or task completion; the prompt still requires a user-reported or independently verified win.
- Frontend response parser checks the enum. Live conversation/companion code carries the cue into the same wrapper, with cumulative clip media time so split-clip responses do not restart the entrance. Stop/hide/mute/clear removes it. Existing permissions and final connector approvals remain untouched.
- No new model routing/provider, quota, billing, tools, data, secrets or auth change.

## Preview
Build with `VITE_DOVE_REACTION_PREVIEW=1` (the lab route is absent from ordinary production builds). Run Node22 from backend: `node --import tsx scripts/reaction-preview.ts`. Server binds0.0.0.0:5180, redirects `/` to `/reactions`, serves built frontend and existing recorded voice assets. `/__preview/reaction` exercises the actual envelope parser, turn guide, safety judgment and response-plan builder on synthetic model envelopes. It initializes NO provider client, DB, auth or action tools, and `/api/*` is explicitly disabled. This is not a claim that live model selection was tested.

Review UI has five studies, existing male/female recordings, actual aligned mouth performance, play/pause/seek/replay/interrupt, slow-motion review, reduced motion, accessory toggle, captions and a routing inspector. The preview uses old recorded dialogue, not newly generated answers. Automated timing is honestly labelled, not described as perceptually perfect.

## Verification
- Node22 frontend typecheck and preview production build PASS. Backend typecheck PASS.
-68 frontend unit tests PASS (including vendor hashes and reaction validation/sampling/geometry).
-61 targeted backend tests PASS across reaction, brain and conversation files. Tests verify model-choice preservation, unknown enum handling, absence/backward compatibility, sensitive-turn suppression and action-draft/confetti guards. Whole backend suite not rerun.
-15 browser study cases PASS: five each at1440x1100 male,390x850 female,390x480 reduced motion. Actual SVG matrices match at rest AND during speech; measured audio mouth motion, frozen pause, seek, replay, interrupt, no horizontal overflow or page errors; no external requests; live API disabled.
-Existing four-width live speech/text lifecycle browser regression PASS, all provider responses mocked. Zero real provider calls or production mutations.
-Screenshots inspected: glasses, detective cap and Boss outfit. Fixed a subpixel overlay mismatch by matching the scene's integer pixel dimensions; fixed cached metadata readiness; selected a non-care detective rehearsal so safety suppression is respected, not bypassed.

Logs/screenshots: `/home/user/.cache/dove-reaction-preview`. Minimal durable status receipt: restricted deployment config `release-receipts/reaction-preview-status.json`.

## Review still required
User should judge voice/acting naturalness on Windows/Edge. No automated test proves pitch-perfect animation or natural live model choices. Fullscreen live viewport accessory framing and longer queued-clip reaction transitions require further visual review before deployment; this build is intentionally a review stage, not a production release gate completion.
