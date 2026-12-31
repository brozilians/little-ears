# Little Ears
A small browser-based musical listening room. It plays isolated educational pitches, major/natural-minor scale degrees and diatonic triads.

## Run locally
Run `bash prepare.sh` to assemble the static app and restore its licensed audio assets. Serve the `dist/` directory with a static HTTP server. No build, backend, credentials, microphone or third-party requests are needed. Node 20+ can run `npm test` from the repository root.

## GitHub Pages
The deployed app consists entirely of files inside `dist/`; all asset URLs are relative so the application also works beneath a project subpath. To publish from a GitHub repository, use Actions to upload `dist/` as the Pages artifact, or place its contents in the selected Pages branch/folder. Install via the home-screen menu or Install app button. Select Download for offline to cache every app file and audio sample (~16 MB); wait for Offline ready. Manual phone lock or leaving the page still pauses audio. Browser storage may be reclaimed.

## Audio
- FluidR3 Mono GM sampled instruments, rendered with FluidSynth; MIDI pitch and nearest sample anchor are used with estimated tuning compensation. Instrument ranges outside their native range are digitally extended and labelled.
- Neural note announcements generated locally with Kokoro-82M v1.0; only generated waveforms are shipped.
- See `dist/credits.html` and the licence notices shipped with the audio assets.
- Low default playback level, adjustable by a supervising adult. The volume slider is digital gain, not a measure or guarantee of safe physical loudness.

No educational exercise is a guarantee of absolute pitch. No account is needed. No microphone, analytics, tracking scripts, or external audio calls. Preferences stay in local browser storage. GitHub hosts the public static site; external links to credits and references are optional.

## Pitch audit
The steady-pitch mode uses 151 measured and accepted anchors. Run `tools/pitch_audit.py` with NumPy, SciPy and FFmpeg to remeasure the decoded samples and regenerate stabilised files into a working copy; do not overwrite a published version until rechecked. The published `dist/steady-v4/pitch-audit.json` contains pre/post harmonic-phase estimates, and `spectral-check.json` records a separate harmonic FFT cross-check after final rate correction. The browser only selects verified steady anchors. Five violin samples were excluded from steady mode. These estimates concern digital sustained pitch, not a physical phone speaker or perfect-pitch learning outcomes.

- Keep screen on while playing (Screen Wake Lock API; on by default, releases when paused, stopped, finished or hidden). If unsupported or denied, the player remains usable and shows the reason. Manual screen lock and backgrounding still pause audio; no background audio promise.

## Release
Run `bash prepare.sh` after source or audio assets change; then `npm test`. The repository contains the app source and test suite; audio-bank.zip contains the audio assets, tuning audit and corresponding licence notices. The GitHub Pages workflow unpacks them, regenerates the service worker, runs tests and deploys dist/.
