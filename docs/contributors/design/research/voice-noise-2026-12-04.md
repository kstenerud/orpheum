> **ABOUTME:** Why Watch Together's voice carries so much background noise, and more the longer the
> other side is silent: the microphone path read in the code, what Signal, WhatsApp and the browsers
> do, and a ladder of proposals from a setting to an in-page noise suppressor.

# Background Noise in Watch Together's Voice (2026-12-04)

The owner's report, 2026-12-04: in Watch Together the microphone picks up a lot of background noise,
worse when the other side has not spoken for a while; WhatsApp and Signal handle it much better. A
finding and proposals: nothing here is built, and no decision is amended.

Each statement about our code is marked **verified** (read in the code at the commit this document
lands in, file and line named) or **inferred** (reasoned from the code or from outside knowledge, not
run). Outside claims carry their source; **UNVERIFIED** marks what no source confirmed. No test was
written or run for this document. The earlier research this builds on is
[voice-apps.md](voice-apps.md) (2026-10-07) and [voice-bad-links.md](voice-bad-links.md) (2026-10-07).

## 1. The plain answer

By default the browser's echo cancelling, noise suppression and gain control are all off, and our own
gain control takes their place. Ours raises anything louder than −54 dBFS as if it were speech, by up
to 30 times, toward a speaking level, and raises it again about 2.4 s after each word. So in every
pause a room's hum, a fan, or the film from the speakers is lifted to about the level of the voice:
the longer the silence, the louder the noise, until the person speaks and the gain drops at once.
Signal and WhatsApp run echo cancelling, noise suppression and a gain control that adapts only on
speech and caps noise; we run none of these. **First step:** measure it (log the gain), then try the
browser's noise suppression and gain control on Chrome, where it costs no "call", and fix our own gain
control to hold in silence everywhere else.

## 2. What we do today

### 2.1 The microphone as asked for

- **Constraints.** `{ audio: { echoCancellation, noiseSuppression, autoGainControl }, video: false }`,
  the first from `shouldCancelEcho`, the other two both from `shouldLevel`; the same for every browser
  (verified: `web/packages/sdk/src/together-voice-browser.ts:34-43`). The two come from the welcome's
  tuning (verified: `web/apps/web/src/together-voice.tsx:291-296`), which comes from the server
  settings `shouldTogetherVoiceCancelEcho` and `shouldTogetherVoiceBrowserLevelMicrophone`, **both
  `false` by default** (verified: `internal/core/settings/registry.go:343-359`; the client's own
  starting values the same, `web/packages/sdk/src/together.ts:250-251`).
- **Why off.** Echo cancelling on Android puts the phone in a call: the film turned down, the volume
  buttons taken (the owner's test, 2026-10-06); gain control and noise suppression do the same on
  Firefox for Android (the owner's test, 2026-10-07) but not on Chrome for Android (verified: the
  comment at `together-voice-browser.ts:27-33`, `registry.go:347-358`; idiosyncrasies.md, "Android:
  echo cancellation puts the phone in a call" and "Firefox on Android makes a 'call' of gain control
  and noise suppression").
- **Read back: never.** Nothing calls `getSettings()` or `getConstraints()` on the microphone's track,
  so what a browser applied is neither checked nor logged (verified: no match for either in
  `web/packages/sdk/src` or `web/apps/web/src` outside tests). Safari's audio session is set to
  `"auto"` as the microphone opens and `"playback"` as it closes (verified:
  `together-voice-browser.ts:735-748`, `page-audio.ts`).

### 2.2 From the microphone to the peer connection

With `shouldLevel` off, and an `AudioContext` present (every browser we run), the microphone goes
through our own levelling before it is sent (verified: `together-voice-browser.ts:691-696`):

```text
microphone ─► MediaStreamSource ─┬─► AnalyserNode (reads the raw level every 100 ms)
                                 └─► GainNode (1×–30×) ─► DynamicsCompressor (−6 dB, 20:1, a limiter)
                                       ─► MediaStreamDestination (mono) ─► RTCRtpSender
```

(verified: `web/packages/sdk/src/together-voice-level.ts:149-204`.) The gain is set each 100 ms by
`nextVoiceGain` (verified: `together-voice-level.ts:36-42`, constants at `:9-28`):

- a raw level (RMS) below `voiceSpeechFloor` = 0.002 (−54 dBFS) holds the gain where it is;
- anything at or above it counts as speech: the gain moves toward `0.1 / level` (a target of −20
  dBFS), between 1 and 30 (+29.5 dB); it falls at once, and rises by at most ×1.15 per look, which is
  ×4 (12 dB) a second, 1× to 30× in about 2.4 s.

There is no high-pass filter, no noise gate, no voice-activity detection and no noise floor in it
(verified: the whole graph is the four nodes above). While the context does not run (iOS interrupts
it as the microphone opens) the raw track is sent instead, unlevelled (verified:
`together-voice-level.ts:180-187`). With `shouldLevel` on, our levelling is skipped and the browser's
gain control and noise suppression run instead (verified: `together-voice-browser.ts:691-694`).

Mute sets the track's `enabled` to false (verified: `web/packages/sdk/src/together-voice.ts:274-283`),
which sends silence; Talk opens the microphone and leaves it open (D281). There is no push-to-talk and
no mute-while-silent.

### 2.3 Codec and SDP

- **Munged:** each side's own description gets Opus `useinbandfec=1; usedtx=1;
  maxaveragebitrate=40000`, the rest of the `fmtp` line kept (verified:
  `web/packages/sdk/src/together-voice-codec.ts:9-13, 42-66`; applied in `takeOwn`,
  `together-voice-browser.ts:321-325`). No `stereo`, `ptime`, `cbr` or `maxplaybackrate` is set
  (verified: same lines); the levelled track is mono (verified: `together-voice-level.ts:165-167`).
- **RED** is listed first where `setCodecPreferences` exists (Chrome, Safari; Firefox lists none)
  (verified: `together-voice-codec.ts:78-87`, `together-voice-browser.ts:293-303`).
- **Priority:** the sender's encodings are marked `priority` and `networkPriority` `"high"` (verified:
  `together-voice-browser.ts:310-318`). All of this is D262 §3.

### 2.4 From the remote track to the speakers

Each remote voice plays through an `<audio>` element and, while the `AudioContext` runs, through a
`MediaStreamSource ─► GainNode (mono) ─► destination`, the element muted then so it is never heard
twice (verified: `together-voice-browser.ts:178-287`). The gain is the listener's slider for that
person, 0 to `partnerGainMost` = 4 (verified: `together-voice.ts:115, 285-290`). No compression,
limiter or noise processing on the receiving side (verified: the same lines).

### 2.5 The film's sound while a call is up

- The film plays from its `<video>` element; where its level is raised past the element's own volume
  it plays through Web Audio instead (`createMediaElementSource ─► GainNode ─► destination`) (verified:
  `web/packages/player/src/gain.ts:152-168`, D226 §4).
- **Nothing ducks the film while a voice is heard** (verified: no "duck" in `web/packages` or
  `web/apps` outside tests). D63's rule was ducking with headphones only; it was never built. D262 §2's
  "the film gives way" is about the network (its quality and pacing), not its volume.
- **Can an echo canceller know of the film?** Today none runs: `echoCancellation` is false by default
  (§2.1), so the film from a speaker reaches the microphone and is sent (verified, from the setting).
  With it on: desktop Chrome's echo canceller takes all of Chrome's playback to the output device as
  its reference (`kChromeWideEchoCancellation`), and on Windows and macOS the system's loopback too
  ([voice-apps.md](voice-apps.md) §2.2, from Chromium's `media_switches.cc`), so the film's element
  would be cancelled; whether the Web Audio route is in that mix is inferred (it is Chrome's playback
  to the same device). On iOS, Apple's voice processing cancels and also ducks "other audio"
  (voice-apps.md §2.3). On Android it is the platform's canceller, and the phone becomes a call
  (§2.1). Firefox's reference was not researched (UNVERIFIED).

### 2.6 What idiosyncrasies.md says about audio, by browser

- **Chrome on Android:** echo cancelling makes a call (`MODE_IN_COMMUNICATION`); with all processing
  off, capture is quiet ("quiet, sometimes silent, streams", Chromium's own comment); a remote stream
  plays into Web Audio only while an element holds it too.
- **Firefox on Android:** any of the three switches makes a call (bug 1711032's reading of
  `passThrough = !(aec || agc || noise)`); `AudioContext.resume()` stays pending until sound is
  allowed; no RED.
- **iOS Safari:** the context is suspended or interrupted as the microphone opens; with the microphone
  open call audio goes to the earpiece (WebKit 230902); the silent-switch session heal (WebKit 323104).
- Nothing in the file is about noise or about what the browsers' noise suppressors do (verified:
  searched for "noise").

## 3. Why it gets worse while the other side is silent

| Candidate | Likely today? | How a measurement tells it apart |
| --- | --- | --- |
| **A. Our own levelling lifts the room in every pause.** Any level ≥ 0.002 is treated as speech; in silence the gain climbs to `min(30, 0.1/noise)`, so noise between −50 and −20 dBFS is sent at about −20 dBFS, the speaking level, and noise at −54 to −50 dBFS at 30× its level | **Yes: the code makes it near-certain** wherever the room's noise is above −54 dBFS (a fan, traffic, a laptop's own microphone hiss: inferred) and the levelling runs (every browser while its `AudioContext` runs) | Sent level in silence rises over ~2.4 s after the last word to a plateau near 0.1 and drops the instant the person speaks. Log the gain and the raw level (§5, step 1); or toggle `shouldTogetherVoiceBrowserLevelMicrophone` on Chrome: the rise should vanish. A recording at the far end shows a ramp, not a constant hiss |
| **B. The film from the person's own speakers**, with no echo canceller, enters the microphone and is lifted by A | Yes, for anyone without headphones (D63 makes headphones the supported set-up, but people use speakers) | The plateau follows the film's loudness; it disappears with headphones; the far end hears its own film, late |
| C. The browser's gain control raising the gain in quiet | No by default (off). With it on, Chrome's AGC2 adapts only on detected speech and keeps output noise under −50 dBFS (libwebrtc defaults, §4.3) | Toggle the setting; read `getSettings().autoGainControl` |
| D. Noise suppression re-estimating its noise profile | No by default (off) | As C |
| E. DTX and comfort noise at the far end | Possible but minor: with A lifting the noise to speech level, Opus's own voice detection should seldom see silence, so DTX rarely starts (inferred) | `outbound-rtp` `packetsSent` per second in silence: ~50 (20 ms frames) means no DTX; ~2–3 means DTX. Remove `usedtx` and compare a recording |
| F. Our ducking releasing | No: we duck nothing (§2.5) | — |
| G. The listener's device | Unlikely: the listener's slider is a fixed gain (×0–4), nothing on the receiving side adapts (§2.4) | The listener's `playedLevel` against the sender's sent level |

A also explains "WhatsApp and Signal do better": their gain control does not climb on non-speech, and
their noise suppressor removes the steady part of what remains (§4).

## 4. What the good ones do

### 4.1 Signal

Read from RingRTC at commit 01fa420 (2026-12-02), <https://github.com/signalapp/ringrtc>, and
Signal's WebRTC fork:

- **Processing:** high-pass filter, echo cancelling, noise suppression and gain control all on by
  default (`AudioConfig::default`, `src/rust/src/webrtc/peer_connection_factory.rs:262-270`), set on
  libwebrtc's audio processing as `high_pass_filter`, `echo_canceller`, `noise_suppression` and
  `gain_controller1` ([signalapp/webrtc
  `ringrtc/rffi/src/peer_connection_factory.cc`](https://github.com/signalapp/webrtc/blob/main/ringrtc/rffi/src/peer_connection_factory.cc)).
  No noise-suppression level is set, so libwebrtc's default, `kModerate`; `gain_controller1`'s default
  mode is adaptive analog, target −3 dBFS, 9 dB compression, limiter on ([libwebrtc
  `api/audio/audio_processing.h`](https://webrtc.googlesource.com/src/+/refs/heads/main/api/audio/audio_processing.h)).
  Transient suppression is not set (deprecated in libwebrtc).
- **Android:** the platform's hardware echo canceller and noise suppressor by default, the software
  ones as a switch (`useSoftwareAec`/`useSoftwareNs` default false, `src/android/api/org/signal/ringrtc/AudioConfig.java:19-20`,
  `CallManager.java:291-302`). Desktop can toggle all three (`setVoiceProcessingEnabled`,
  `src/node/ringrtc/Service.ts:2119-2135`; CHANGELOG v2.69.0 "Add support for toggling AGC/AEC/NS on
  desktop (macOS)").
- **No neural noise suppressor** in RingRTC (verified: no match for rnnoise, krisp, denoise,
  deepfilter in its source). Its Opus configuration has fields for Opus 1.5's DRED and neural weights
  (`dred_duration`, `dnn_weights`, `src/rust/src/webrtc/media.rs:448-472`), off by default.
- **Opus:** 60 ms packets, constant 32 kbit/s, complexity 9, FEC on, **DTX on**
  (`media.rs:448-472`; voice-bad-links.md §1).

So Signal's advantage over us is ordinary libwebrtc processing, all of it on, with the phone's own
processors on Android, not anything exotic.

### 4.2 WhatsApp and others

- **WhatsApp:** no engineering write-up on its call audio processing was found. Press reports (2025)
  say Meta added an on-device machine-learning noise cancellation to WhatsApp calls, run before
  encryption ([BetaNews](https://betanews.com/article/whatsapp-now-has-noise-cancellation-for-audio-and-video-calls/))
  (UNVERIFIED from a primary source). Meta's codec work (MLow) is in voice-apps.md §3.
- **Google Meet:** a machine-learning denoiser on the sender's side, first run in Google's cloud
  ([VentureBeat, 2020](https://venturebeat.com/ai/google-meet-noise-cancellation-ai-cloud-denoiser-g-suite));
  where it runs now is UNVERIFIED.
- **Jitsi Meet:** RNNoise compiled to WebAssembly, run in an `AudioWorklet` off the main thread, its
  WASM inlined and compiled synchronously, buffering the worklet's 128-sample blocks into RNNoise's
  480-sample (10 ms) frames; a button turns it on ([Jitsi blog,
  2022-07-28](https://jitsi.org/blog/enhanced-noise-suppression-in-jitsi-meet/);
  [`NoiseSuppressorWorklet.ts`](https://github.com/jitsi/jitsi-meet/blob/master/react/features/stream-effects/noise-suppression/NoiseSuppressorWorklet.ts)).
  Users found it ate words and one measured ~10% CPU (voice-apps.md, "Noise suppression: welcome until
  it eats words").
- **Discord (Krisp), Zoom, Teams, FaceTime voice isolation:** proprietary neural suppressors; no
  technique beyond "a trained model on the sender" was confirmed this session (UNVERIFIED).
- **SharePlay and others for the film:** Apple's voice processing ducks "other audio" more while
  someone talks and less when nobody does (WWDC23 10235, voice-apps.md §2.3); Mumble attenuates other
  applications; the common pattern is a voice levelled at the sender and the competing sound ducked at
  the receiver (voice-apps.md §3, §5).

### 4.3 What a browser gives a page

| Control | Chrome (desktop) | Chrome (Android) | Firefox | Safari (macOS, iOS) |
| --- | --- | --- | --- | --- |
| `noiseSuppression` | libwebrtc NS at **`kHigh`** | the same in software, no call (owner's test, idiosyncrasies.md) | libwebrtc NS; pref `media.getusermedia.noise` = 2 (high) since Firefox 96 ([arkenfox diff](https://github.com/arkenfox/user.js/issues/1327)) | Apple's voice processing, together with echo cancelling (voice-apps.md §2.3); a separate switch UNVERIFIED |
| `autoGainControl` | AGC2 adaptive digital (speech-gated, 6 dB/s, noise capped at −50 dBFS) | AGC2 **fixed 6 dB**, no adaptation | AGC2 forced on since Firefox 96 (same arkenfox diff, secondary) | as above |
| `echoCancellation` | AEC3; reference all of Chrome's playback, and system loopback on Windows/macOS; `"all"`/`"remote-only"` values since Chrome 141 | the platform's, which makes a call; `"remote-only"` compiled out | libwebrtc AEC; reference UNVERIFIED | Apple VPIO, which ducks other audio |
| `voiceIsolation` | Chrome 121+, effective only where the OS has it (some ChromeOS devices) | no effect | no | no position ([WebKit standards-positions #314](https://github.com/WebKit/standards-positions/issues/314), open, no reply) |

Sources: Chromium [`media/webrtc/helpers.cc`](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/media/webrtc/helpers.cc)
(NS level `kHigh` unconditionally; desktop `gain_controller2.adaptive_digital`; Android, iOS and Cast
`fixed_digital.gain_db = 6`, adaptive off); libwebrtc `audio_processing.h` (AGC2 defaults: headroom
5 dB, max gain 50 dB, initial 15 dB, 6 dB/s, `max_output_noise_level_dbfs = -50`);
[blink-dev, Intent to Ship echoCancellationMode](https://www.mail-archive.com/blink-dev@chromium.org/msg14462.html)
and [Chrome 141 beta](https://developer.chrome.com/blog/chrome-141-beta);
[Chrome Platform Status, VoiceIsolation](https://chromestatuslite.com/feature/5106413661847552);
voice-apps.md §2.1–2.3 for Android and iOS. Whether Apple's user-chosen "Voice Isolation" microphone
mode (Control Center) applies to Safari's WebRTC capture is UNVERIFIED.

`"remote-only"` cancels only what came from peer connections, the voices, not the film: for our case
`true` (`"all"`) is the useful mode.

### 4.4 What a page can add itself

| Option | Licence | Size, cost, latency | Runs on |
| --- | --- | --- | --- |
| **A speech-gated level control** (our levelling, fixed: hold the gain when no speech, cap noise) | ours | a few lines; nothing measurable | everywhere the levelling runs today |
| **A noise gate / downward expander** in Web Audio or a small AudioWorklet | ours | negligible; clips word starts and ends if tuned hard (voice-apps.md §1.4, users on voice-activation thresholds) | every browser with AudioWorklet (inferred: Chrome, Firefox, Safari 14.1+, Silk) |
| **RNNoise** in an AudioWorklet (WASM) | BSD-3-Clause ([xiph/rnnoise](https://github.com/xiph/rnnoise)) | 10 ms frames at 48 kHz; ~10% CPU reported by one user (HN, voice-apps.md); size and phone cost unmeasured | as above; Jitsi's packaging is `@jitsi/rnnoise-wasm` |
| **DeepFilterNet3** in an AudioWorklet | MIT/Apache-2.0 (code and weights, per the paper and a model card; check upstream) | real-time factor 0.19 single-threaded on a laptop i5, 40 ms algorithmic latency ([Schröter et al., 2023](https://arxiv.org/abs/2305.08227)); browser ports report 1–6 ms to ~32 ms per 10 ms frame (project claims, e.g. [friendspeak #72](https://github.com/nickolaiposs/friendspeak/issues/72)), the latter not real time | desktop likely; phones and a TV stick doubtful (inferred) |
| **Insertable Streams** (encoded transform) | — | works on encoded frames, so no use for denoising; `MediaStreamTrackProcessor` (raw frames) is Chrome-only (inferred) | — |

**No noise suppressor removes the film.** RNNoise, DeepFilterNet and the browsers' suppressors keep
speech and remove steady noise; a film's dialogue is speech and its score is not steady, so they keep
most of it (inferred from how they are trained; xiph/rnnoise says nothing of music). Only an echo
canceller with the film as its reference, or headphones, keeps the film out of the microphone.

### 4.5 The watch-together problem a call does not have

Both ends play the same loud film. With headphones there is no acoustic path (D63). With speakers:

- an echo canceller with the film in its reference removes it: desktop Chrome has that (§2.5); iOS's
  voice processing cancels the page's own output and ducks it (voice-apps.md §2.3); Android's costs
  a call;
- without one, the person's microphone hears their film; their partner hears it late against their
  own copy, and our levelling lifts it in every pause (§3, B);
- products that live with speakers duck the film around speech (SharePlay's advanced ducking,
  voice-apps.md §2.1) and offer push-to-talk (D63's "guaranteed answer for the speakers case").

## 5. Proposals, smallest first

None is decided; the owner chooses. Each is measured by the same rig (step 1).

1. **Measure.** Add to the `voiceMeasured` log (`internal/core/together/player_log.go:341-348`) the
   levelling's gain now and its highest in the last 10 s, the raw microphone level, and what the
   browser applied (`track.getSettings()`: `echoCancellation`, `noiseSuppression`,
   `autoGainControl`). Today's `sentLevel` is a whole-call average and `ringLevel` a single look, so
   neither shows a pause's ramp. *Cost:* small. *Risk:* none. *Helps:* every platform, as evidence.
   *Measure:* a scripted rig the lead runs alone: two of its devices in a call, a recorder (or the
   receiving page's `playedLevel`) at one end; the sending end speaks 5 s, is silent 30 s, in a quiet
   room, then with a fan, then with the film on its speakers. Predicted today: the silent stretch
   ramps to ~0.1 within ~2.5 s.
2. **Fix our levelling to hold in silence** (no new dependency). Raise the speech floor well above a
   room's noise or, better, track the noise floor (the lowest level over the last few seconds) and
   count as speech only what stands some 10–15 dB above it; never let the gain lift that floor above
   about −50 dBFS (AGC2's own cap); rise no faster than ~6 dB/s (AGC2's). *Cost:* small, in
   `nextVoiceGain`, with tests. *Risk:* a quiet talker in a loud room is raised less. *Helps:* every
   platform where the levelling runs (desktop Chrome, Firefox, Safari, Android Chrome and Firefox,
   iOS while its context runs). *Measure:* the rig: the silent stretch stays at the room's level ×
   the speech gain at most, and sits ≥ 15 dB below speech.
3. **Use the browser's own noise suppression and gain control where they cost no call**: Chrome and
   Edge on desktop and on Android, Safari on macOS (inferred), not Firefox on Android. Today it is one
   server setting for every browser; this makes it per browser. *Cost:* small (a per-platform tuning
   value, or a client rule). *Risk:* Chrome on Android's AGC2 is a fixed +6 dB, not adaptive, so
   quiet phones stay quiet (§4.3): keep our fixed levelling after it there, or check by measurement;
   noise suppression can thin a voice. *Helps:* most of the owner's devices. *Measure:* the rig, and
   `getSettings()` from step 1 proves it applied; VQ: the film stays on media volume on the Pixel.
4. **Echo cancelling where it is free.** On desktop Chrome, `echoCancellation: true` removes the film
   from a speaker set-up without a call (§2.5). Offer it per platform, or let the person say
   "speakers" (voice-apps.md §7, item 6). *Cost:* small. *Risk:* cancellers distort a little with
   headphones, where none is needed; on iOS it turns the film down while anyone speaks (Apple's
   ducking). *Helps:* desktop speakers; iOS if the ducking is wanted. *Measure:* the rig with the
   film on speakers: the far end's level of the film during silence, with and without.
5. **A gate after the levelling**: a downward expander that lowers the sent signal by 10–20 dB while
   no speech is detected (100–300 ms release, a few ms attack). *Cost:* small to medium. *Risk:*
   clipped word starts (voice-apps.md §1.4). *Helps:* everywhere. *Measure:* the rig, plus a listening
   check of first syllables.
6. **Duck the film while someone speaks** (D63's headphones rule, SharePlay's technique): a few dB on
   the film's own gain while a partner's played level shows speech. Does not cut the noise; makes the
   voice stand out over it. *Cost:* medium. *Risk:* iOS ignores `video.volume` (voice-apps.md §2.3);
   breaks the canceller's reference only if the film moves to a Web Audio route the canceller does not
   see (D63). *Helps:* listeners. *Measure:* the rig: the film's level at the listener while a voice
   plays.
7. **A neural noise suppressor in the page** (RNNoise first: small, BSD-3-Clause, a known browser
   path in Jitsi). A **new dependency, the owner's decision** (rule 3): *name* `@jitsi/rnnoise-wasm`
   (or xiph RNNoise built by us), *job* remove non-stationary noise (keyboard, dishes, traffic) that
   the browsers' suppressors leave, on the platforms where theirs cannot run without a call (Firefox
   on Android, iOS while its echo canceller is off), *licence* BSD-3-Clause (Apache-2.0 for Jitsi's
   wrapper, UNVERIFIED), *why the platform cannot*: no browser offers a neural suppressor to a page,
   and `voiceIsolation` works only on some ChromeOS devices. *Cost:* medium to large (a worklet, its
   loading, a switch, tests). *Risk:* CPU on phones (~10% reported), eaten words, the film's dialogue
   kept anyway (§4.4). *Measure:* the rig with recorded noise, CPU from the browser's task manager on
   the Pixel and the iPhone. DeepFilterNet is the larger alternative, desktop only.
8. **Push-to-talk** as an option for speakers (D63). *Cost:* small UI. *Risk:* a design change of the
   Talk button, the owner's. *Helps:* speakers, every platform.

**Recommended first step:** 1 and 2 together. Step 1 confirms (or refutes) mechanism A on the lead's
own devices in an afternoon; step 2 removes it on every platform with no dependency and no setting,
and is the likeliest single fix for "worse when the other side is silent". Step 3 is next, for the
devices where the browser's processing is free.

**Built, 2026-12-04:** steps 1 and 2, in "feat(together): a voice call's report says what the
microphone's levelling and the browser did" and "fix(sdk): a voice call's levelling holds its gain
while only the room is heard". The levelling counts as speech only a level 12 dB above the room's
floor (the lowest of the last 3 s), rises at most 6 dB a second, and never lifts that floor above
−50 dBFS; since its gain is never below 1, a room already louder than −50 dBFS is sent as it came,
not lowered. A fan turned on just after speech still counts as speech until it becomes the floor,
3 s at most. Verified on devices by VQ463.

## Not tried

- No code was run and no device was measured: mechanism A is read from the code, and its size
  depends on real rooms' noise levels, which were not measured.
- The staging and production logs' `voiceMeasured` lines were not read.
- Firefox's echo-canceller reference and its current processing prefs were not read from source (the
  Firefox 96 values come from a secondary diff).
- Whether Safari honours `noiseSuppression` and `autoGainControl` apart from `echoCancellation`, and
  whether macOS or iOS "Voice Isolation" reaches Safari's capture.
- RNNoise's and DeepFilterNet's CPU cost on the Pixel, the iPhone or a Fire TV (which has no
  microphone for a page, so it only listens: inferred).
- WhatsApp's processing from a primary source; Krisp, Zoom, Teams and FaceTime beyond press.
- Whether Opus DTX engages at all on our levelled track (§3, E).
