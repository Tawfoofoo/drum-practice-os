# Acoustic dataset V1 — local handoff
Keep original recordings outside this public repository. Do not upload raw recordings without permission.
Training classes: Kick, Snare, Snare cross stick, Snare rim shot, Close hihat, Open hihat, Tom1, Tom2, Floor tom, Crash1, Ride bow, Ride bell.
Holdout recordings: Hihat groove, Ride Groove, Tom fill, Ghost note groove, Simultaneous hits, Room noise.
Use original M4A files; decode with FFmpeg, retain original sample rate metadata. Do not peak-normalize each hit before measuring dynamics.
For browser compatibility the existing worklet emits 28 features: three normalized band energies, 24 square-root normalized FFT band energies and normalized low-frequency peak. Offline extraction must reproduce the worklet window, timing and sample rate before importing profiles. Keep feature schema versioned.
Evaluation: annotate reference onset times and instrument labels independently; match within a fixed 30 ms tolerance one-to-one per instrument; report precision, recall, F1 and confusion matrix. Simultaneous hits require multiple labels; room noise measures false positives per minute. Split by recording session, not random neighboring hits. One recording per class is insufficient for independent generalization estimates.
Velocity is relative to microphone and instrument calibration, not measured MIDI velocity.
Do not merge experimental branch until build and real-audio tests pass.
PC handoff: retain stable Drum Transcription AI editor V4.2; exchange versioned onset events (time_ms, instrument, confidence, relative_level) and map MIDI notes using existing kit configuration, not guessed tom assignments.
