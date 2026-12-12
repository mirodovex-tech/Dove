# Dove — 60 moments, timing and voice pass

## Deliverable
`/home/user/dove-60-moments.html`: self-contained offline library, 19,591,547 bytes. Sixty distinct written situations, ten territories, all sixteen canonical expressions, M5 and F5: 120 takes. About 659 seconds of total audio. No push, deployment or production migration.

The app exposes the same library at `/moments`; the previous six-scene `/brain` remains available. The new route is lazy-loaded, and in the app only selected audio assets are loaded. The offline HTML embeds all required audio and makes no network requests.

## Voice work
The default path no longer applies post-synthesis Rubber Band pitch or tempo processing. Each moment is one continuous native-speed synthesis at 16 synthesis steps instead of separately processed sentence chunks. The only default signal changes are sample-rate conversion, DC removal, outer-silence trimming with margins, modest gain and 3 ms outer fades. Internal sentence/comma pauses are not guessed or cut out.

This removes one plausible source of phasey/shimmering texture; it does NOT establish that all shimmer is gone. Remaining texture may be from the synthesis itself, the codec, playback-speed processing, or the listener's device. A same-source native vs old 0.95x processing comparison is included for M5/F5, together with a lossless native WAV reference. Listen at 1x to avoid introducing browser time-stretching artifacts.

The library uses mono 128 kbps VBR Opus, chosen to keep 120 takes practical to load. Every file was decoded again, checked for exact sample count, and cross-correlated within a 20 ms window: decoded origins were within one sample of the uncompressed source. This is a codec-origin check, not proof of perceptual quality.

Approved amused laughter is reused from the previous audition's actual selected take, not regenerated. Only two safe humor scenes request laughter. Care, grief, health-related relief, setbacks, apologies and boundaries do not request it.

## Timing work
- Audio remains the only speech clock; no independent punctuation-driven timer.
- Player/face state updates at up to 60 fps rather than the old 30 fps cadence.
- Fast-updating player is a small memoized subtree; search/list filtering does not rerender every frame.
- Mouth-opening interpolation reduced from up to 35 ms to up to 20 ms.
- Optional validated `strength` (0–1) on v1 viseme cues scales opening from measured audio energy. Old timelines without strength remain unchanged.
- Quiet regions have no opening cues; pauses and M/B/P closures remain immediate. No interpolation through actual silent gaps.
- New moments use a 70 ms expression lead, bounded by the preceding phrase, and 120 ms expression transitions. Actual audio phrase/phoneme times do not move.
- User face offset is bounded to ±150 ms in this UI, sampled relative to audio. It does not alter the audio. Offset is retained across moment choices for that page visit.
- Visibility changes resynchronize sampling. Pause/interrupt/source changes stop the old audio and mouth. Comparison playback is mutually exclusive with the face player.

## Alignment transparency
98 takes have automated forced phoneme alignment plus measured audio strength. 22 takes explicitly use an audio-energy fallback because phoneme alignment failed. Two of those also have incomplete final-word alignment; they retain the measured final audio boundary rather than inventing the missing word's phoneme timing. These limitations appear on the selected take. Nonverbal laugh motion also follows audio energy, not phonemes.

Automated alignment is not perceptually certified lip-sync. No fallback is labelled phoneme-accurate.

## Library and review controls
- Search spoken/user text and direction notes.
- Filter by territory or any of the sixteen reactions.
- Next moment, pause/resume, interrupt, scrub, slow-motion review.
- Native/old-processing/lossless voice comparison.
- Flag shimmer, flag timing, or mark feels right; local page-only notes with export. No notes are sent to a service or stored in Dove's long-term memory.
- On mobile the player comes first, with a browse shortcut; selecting a different moment returns to the player.

## Verification
Completed on the final HTML:
- Frontend TypeScript and production Vite build passed.
- Speech + performance + new moment unit tests: **24 passed**. All 120 manifests, sample-strength validation, real audio existence, all sixteen expressions, silence closures, phrase binding, lead bounds, laughter safety and explicit fallback labels covered.
- New standalone browser test exercised **all 120 takes**: advancing media, matching DOM mouth samples, interruption, source switching, search/reaction/category filters, manual offset, pause, natural end, review notes and comparison exclusivity. **0 page errors; 0 network requests**.
- Mobile: viewport 374 px, document width 374 px, no horizontal overflow.
- Headless local browser measurements: HTML boot around 650 ms; median click-to-playing event 12 ms, p95 13 ms. Maximum DOM sample-age per take: median 17 ms, p95 20 ms, worst 25 ms. These are local media-event/paint measurements, NOT speaker-to-ear latency or guarantees for a user's hardware.
- Original speech browser regression passed, including comma/full-stop silence, pause, seeking, interruption, reduced motion and mobile.
- Focused backend brain, speech and system regression: **27 passed**, including consent revocation concurrent with a save. The previous full-suite resource-exhausted run is not reclassified as passing.

Reports: `/home/user/dove-check/moments-browser-report.json`, `moments-unit.log`, `moments-backend-smoke.log`, `speech-v2-browser.log`, and `/home/user/dove-voice-trial/moment-audio-report.json`.

## Rebuild
1. From `backend`: `npx tsx scripts/build-moments.ts` builds semantic plans from `scripts/dove-moment-scripts.json` using the canonical response-plan builder.
2. In `/home/user/dove-voice-trial`, with existing isolated model/runtime assets: `PYTHONPATH=/home/user/.cache/dove-supertonic/python python3 build_moments.py`. It resumes cached synthesis/alignment, writes actual public audio and the manifest. Runtime/model caches are excluded from snapshots; public audio is preserved.
3. From `frontend`: `npm run build`, `npm run test:moments`, `npm run build:moments:offline`, `npm run test:moments:browser`.

The standalone packer now reads the public assets directly instead of persisting a redundant 17 MB base64 scratch file. SHA-256 verified the resulting final HTML is byte-identical to the version browser-tested.
