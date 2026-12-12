# Timing and voice refinement plan

User asked for more than 50 moments, less lag, improved timing, and investigation of audible shimmer.

The new 60-moment library will use a continuous native-speed synthesis per scene (not separately warped sentences). No post-synthesis pitch shifting or tempo stretching in its default path. Modest gain, outer-silence trimming and short outer fades only. The approved amused laugh is reused rather than regenerated.

A same-source native vs tempo-processed comparison isolates one plausible contributor to shimmer; no assertion that this removes every model artifact. Lossless native references distinguish codec effects from synthesis/processing effects.

Mouth timings must derive from the actual final waveform. Audio envelopes can modulate aligned phonemes; non-verbal laughter and failed phoneme alignments are explicitly labelled energy-driven. Expression changes can have a short configurable visual lead, but audio phrase boundaries remain unmodified. Manual lip-sync offset is bounded and changes the sampled audio time, never the audio itself.

Playback work: isolate the fast face/player subtree from the 60-moment search/list; render near display cadence rather than 30 Hz; reduce mouth-opening interpolation; clear stale playback on source changes; preserve actual pauses, seek behavior and synchronous interruption. Do not claim zero end-to-end latency or perceptually perfect alignment from unit tests.
