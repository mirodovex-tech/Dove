# Dove: app presence → full-screen conversation

## Customer-facing behavior

- Signed-in app: compact floating face with a separate drag handle. Tapping the
  face opens `/talk`, retaining the previous app route for the close action.
- `/talk`: full-viewport, face-led voice conversation. App navigation and the
  floating duplicate are hidden. Close returns to the previous route (Today for
  direct entry). Mobile visual viewport resizing keeps the text composer visible.
- No Test voice buttons, audition controls, developer timing labels, or rehearsal
  caveats appear in the customer conversation. Developer rehearsal routes remain
  separate. Preferences live behind Conversation settings.
- Voice is the initial mode. Opening Dove starts a microphone session; browser/OS
  permission is required and is never bypassed. The initial opening tap also
  primes spoken-reply playback. A deliberate mute is respected when reopening.
- Type instead is always available, including before microphone permission is
  granted. Switching cancels recognition/recording/transcription and pending
  spoken playback. Text replies are silent. Talk instead explicitly starts voice.
- A text choice is remembered for this signed-in session, so reopening does not
  surprise a user who opted out of talking. Mode is not stored as long-term memory.
- Final recognized text automatically sends one chat turn. Capture ends before
  requesting the reply, and never listens during Dove's speech. After the reply,
  the user taps the microphone for the next turn; there is no always-on background
  or wake-word microphone. Done speaking ends the current input; Stop cancels work.
- Thread and AI history stay in the signed-in provider across close/reopen, not in
  localStorage. Clear deletes the session thread, input, and retained reply audio.

## Input implementations and boundaries

Native SpeechRecognition / webkitSpeechRecognition is used where available. It
may use the browser vendor's remote speech service. Interim recognition is shown,
but only final text is submitted. Single-utterance capture has a 30s limit.

If native recognition is absent, the app checks the existing server transcription
status before asking for microphone access. Configured fallback uses getUserMedia
and MediaRecorder, bounded to 30s / 6 MiB. A measured silence detector ends an
utterance after speech; Done speaking remains available. Tracks stop before the
recording is uploaded to the existing authenticated `/voice/transcribe` endpoint.
Raw clips are not stored by the frontend. Existing provider retention policies
still apply; do not claim that speech never leaves the phone.

Denied permissions, missing APIs, absent server transcription and recognition
network errors have actionable copy and retain text mode. There is no automatic
retry/prompt loop. Close, route exit, switching to text, backgrounding, clearing
and sign-out abort owned capture and requests. Late permission grants release
tracks immediately; cancelled callbacks cannot submit a late message.

## Speech/output

The prior live server audio + audio-clock RMS mouth fallback remains unchanged.
It is not M5/F5 live inference or forced phoneme alignment. The new UI does not
present implementation details as customer-facing controls. It provides a simple
Listen recovery action if mobile autoplay or the server voice fails.

## Verification

Production build; 41 frontend unit tests; Chromium UI at 374/390/768/1280 px with
mocked recognition + API but real audio decoding/playback. Tests check full-screen
bounds, no diagnostic controls, single auto-start on open, no pre-open capture,
spoken final → chat → synchronized mouth, silent text mode, permission denial,
close/reopen thread, late callback cancellation, voice failure, preferences and no
horizontal overflow. Recorder unit tests check track release before upload,
cancelled final data events, and late permission grants after cancellation.
Physical handset permissions and real recognition accuracy still require device
feedback; emulation does not certify iPhone/Android hardware behavior.
