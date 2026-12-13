# Transparent Dove, passing thoughts and a stable Speak action

Creator decisions: remove both the yellow face plate and the floating card;
idle remarks are quiet text bubbles, not spoken whispers. The reported
spark/speak control issue was inside the full-screen conversation.

## Appearance and idle behavior

Customer-facing floating, full-screen, text-header, signed-in-header, Today and
Habits faces use a transparent background, including the scene's inner canvas.
The floating wrapper has no surface, border, shadow or backdrop. Rehearsal
appearance is preserved. The tiny drag affordance and keyboard movement remain.

Passing thoughts are authored local strings, not AI calls or surveillance. They
include "Humans are so weird. Fascinating, though." and "We appear to be staring.
Excellent teamwork." No microphone or camera is used to decide that a user is
staring; the trigger is only input inactivity. First eligibility: 60 idle seconds.
Visible for 7 seconds; 3-minute cooldown; maximum 3 per mounted app session.

Only on Today/Habits, while visible, not typing, not inside a dialog and not in a
conversation or playback. Navigation/activity dismisses the bubble. Thoughts
change Dove's expression but do not synthesize speech or change conversation
history. Passing thoughts can be turned off in Conversation settings; the
preference persists locally. Reduced-motion continues to suppress the hover.

## Speak control

The original central microphone was a toggle. Since opening already starts
listening, tapping the same button ended capture. That is a concrete source of
the reported impression that the speak control dismissed itself; a literal
sparkle control has not been identified from a device screenshot.

The central Speak to Dove action now keeps the same accessible name, location
and microphone icon. Tapping during requesting/listening/transcription does not
cancel, restart or close it. Done speaking ends the utterance; Cancel microphone
cancels setup/transcription. Closing the screen and Type instead still cancel
capture immediately. Space is reserved for status/error copy so the central
button does not jump away when native recognition ends without speech.

This fixes the observed toggle/UI lifecycle, not a claim to have reproduced every
possible physical-phone permission or recognition-provider failure. Native
recognition may still end because of silence, permission denial, network errors
or its bounded capture limit; the screen/control stays with actionable feedback.

## Journal continuity

Original journals: `/home/user/mirodove-journal/BUILD_JOURNAL.md` and
`DEVELOPMENT_LOG.md`. Prior character and mobile releases were documented in repo
notes but had not been appended there. The v26/newest-first continuation entries
explicitly identify retrospective catch-up, verified commit/test/deployment
receipts and remaining limitations. No credential values were copied.

## Validation

Production frontend build; 44 unit tests including idle policy and microphone
cancellation; full-screen browser checks at 374/390/768/1280px; dedicated 390px
fake-clock presence test for transparent inner/outer backgrounds, no surrounding
card, bubble timing/expiry/cooldown, no audio requests, persistent off switch,
no thoughts in a conversation, repeated Speak taps not cancelling capture,
no full-screen dismissal after an empty utterance and stable microphone position.
Shared speech browser regression is rerun. Recognition and API transport are
mocked in UI tests; media decoding/playback are real. Device feedback remains
necessary to identify any different spark control or OS-specific issue.
