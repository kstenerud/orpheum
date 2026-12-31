> **ABOUTME:** Research for the owner's decisions on how a native client's player (AVPlayer,
> Media3) gets a film's bytes when the client reaches its core only over WebRTC: the ways compared
> on evidence, a recommendation, and what building it takes. Read with the plan it checks before
> any native playback work.

# Media over WebRTC on a native client: the evidence (2026-12-31)

- **Status:** Proposal for the owner. Nothing here is decided and nothing is built.
- **Asked by:** [D895](../../decisions/working-notes.md) §2, the client audit's recommendation (f)
  ([audit-client-2026-12-30.md](audit-client-2026-12-30.md) §1.4), in the form
  [D891](../../decisions/working-notes.md) §5 set for a plan written for decisions.
- **Checks:** [plans/native-media-over-webrtc-2026-12-30.md](../plans/native-media-over-webrtc-2026-12-30.md),
  written the day before for the same order. This document does not restate it: it verifies the
  claims it left **UNVERIFIED**, adds the ways and the questions it left out (App Review, tests,
  the TV devices, a hybrid placement, a web view), and states where its proposal should change.
  Its §7 decisions are the ones the owner answers; §5 below maps onto them.
- **Method:** read from the code at "docs(idiosyncrasies): the a11y plugin's patch that drops
  includeRoles, and npm's nested exact pins"; `react-native-webrtc` read from its source
  (`git clone --depth 1`, HEAD of 2026-12-30, version 155.0.2) and its WebRTC pod's published
  podspec; Apple's App Review Guidelines and forum threads read 2026-12-31. No app was built and
  no device was used.

## 1. Summary

**Recommendation: a loopback HTTP proxy in the app is the one way a native player receives media
over WebRTC, on every platform, as the plan proposes.** Three findings refine it:

1. **The proxy can speak the service worker's own relay protocol to JavaScript**, so the page side
   of today's relay, `answerLoad` and its credit (`web/packages/sdk-web/src/rtc-media.ts:306`),
   runs on native unchanged behind a bridge port, and the native proxy takes the service worker's
   part. What is shared unchanged is then the core's wire, the SDK's whole transport and the relay
   protocol; what is new per platform is a small HTTP server and its half of that protocol.
2. **If JavaScript proves too slow for the bytes, the fallback is a hybrid, not a second
   transport:** the native proxy opens its request channels on the peer connections JavaScript
   made, signed and keeps. The per-request framing is reimplemented natively; connecting, the
   answer's signature check and reconnecting are not.
3. **WebRTC on tvOS does not come from `react-native-webrtc`:** its WebRTC pod declares no tvOS
   platform (§3.4). An Apple TV plays over direct paths until its route is chosen, and the
   lab has no Apple TV to test one on.

Per-platform data sources stay unbuilt: AVPlayer will not take an HLS chunk from a resource
loader, so iOS needs the proxy regardless, and Android's `DataSource` would be a second way to do
the one job (rule 11).

## 2. What the web does, and what of it a native client can keep

- **The wire** (core's `internal/core/rtcapi`; `web/packages/sdk/src/rtc-request.ts`): one data
  channel per request, a JSON head, a body in binary messages of at most 64 KiB, an end message;
  the core sends only as far as the client's `{"credit": n}` allows (D397). It is platform-free.
- **The transport** (`rtc-transport.ts`, `rtc-connect.ts`, `rtc-spread.ts`, in
  `web/packages/sdk/src/`) is TypeScript behind the `rtc-types.ts` ports, which
  `react-native-webrtc` implements (audit §1.3). It exposes `send(Request) => Promise<Response>`.
- **The relay** (`web/packages/sdk-web/src/rtc-media.ts`) moves a browser's own loads onto that
  `send`. The service worker posts an `orpheum-fetch` message (URL, method, headers) with a
  port; the page answers on the port with a `head`, then `chunk`s while the worker grants
  `credit` up to `relayedAheadBytes` (1 MiB) ahead, then `end` or `error`; the worker may
  `cancel`. The page's half, `answerLoad` and `BodyRelay`, takes any `PortLike` (`postMessage`,
  `addEventListener("message")`, `start`; `rtc-media.ts:141`), not only a browser's `MessagePort`.
  The worker's half is `responseFromPort` (`rtc-media.ts:496`), used by `web/apps/web/src/sw.ts`.
- **Only the worker's half is browser-bound.** A native proxy that speaks the same messages over
  the bridge is, to the page's half, one more worker.

## 3. The ways compared

### 3.1 The table

"Shared unchanged" counts the wire, the SDK transport and the relay's page half (§2).

| Way | Work per platform | Shared unchanged | HLS on iOS | TV platforms | Battery and background | App Review | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A. Loopback proxy, transport in JavaScript | A small HTTP server and the relay's worker half, in Swift and in Kotlin (M each) | All three | Works: AVPlayer fetches plain HTTP from loopback; ATS key to settle (§3.3) | Android TV and Fire TV as Android; no tvOS (§3.4) | Each byte crosses the bridge as base64, in and out (§3.2): CPU in step with the bitrate, measured by the spike; lives only while playing | No guideline names it; see §3.5 | The page half's existing tests; a golden of the relay messages read by TypeScript, Swift and Kotlin; the proxy's HTTP face against a fake JavaScript side |
| B. Loopback proxy, native request channels on JavaScript's connections (hybrid) | A's server, plus the request framing and credit natively (M–L each); a patch to `react-native-webrtc` on Android | Wire; connecting, signature check, reconnect | As A | As A | Bytes never enter JavaScript | As A | As A, plus a framing golden (the core's `end.json` is the model) |
| C. Per-platform data source (Media3 `DataSource`; `AVAssetResourceLoaderDelegate`) | Android: a `DataSource` (M); iOS: cannot serve chunks, so A as well | As A on Android | **Fails for chunks** (§3.3) | Android yes; tvOS as iOS | As A or B | Nothing to review | Per-engine tests; two mechanisms to keep |
| D. Full native transport (Swift and Kotlin, or Go via `gomobile`) | L each, the transport kept in step two or three times | Wire only | As A | `gomobile` builds no tvOS (golang/go 65251, per the plan) | Bytes never enter JavaScript | As A | Each copy tested apart; D29 argues against a shared core in a fourth language |
| E. A web view running the web player and its service worker | Little code; a web view per platform | Everything | Not AVPlayer: hls.js on MSE inside WKWebView, which needs App-Bound Domains for a service worker | A web view on a TV is the experience D10 left | As the web | Common | The web's |
| F. HTTP through a relay | None on the client | Everything | Works | Works | Fine | Fine | Fine |

Ways E and F are listed to be closed: E gives up the native player that D10 chose the native
clients for ("playback cannot be shared JavaScript — it needs the hardware decoder, surface
compositing, PiP, media session, HDR passthrough and audio routing"), and F makes the service the
carrier of the film, which D273 §2 refused and [D558](../../decisions/working-notes.md) allows only
as a TURN relay of the WebRTC connection, whose bytes still arrive on a data channel. **Direct
paths** (the plan's §3.4) are not a way of carrying WebRTC but a way of not needing it, and stand
beside whichever way is chosen.

### 3.2 The bridge in `react-native-webrtc`

- **Binary messages cross the bridge as base64 in the current release**, verified: in 155.0.2 the
  receive side encodes each message (`ios/RCTWebRTC/WebRTCModule+RTCDataChannel.m:124`,
  `base64EncodedStringWithOptions`; `android/.../DataChannelWrapper.java:81`,
  `Base64.encodeToString`) and JavaScript decodes it (`src/RTCDataChannel.ts:207`); sends go the
  other way (`RTCDataChannel.ts:160`). A 64 KiB message is an 88 KB string and an event.
- **What that costs is UNVERIFIED.** D614's measured 10 to 24 Mb/s is 20 to 50 such events a
  second, decoded in JavaScript, then the body re-encoded to reach the proxy unless the proxy's
  bridge takes an `ArrayBuffer` through JSI. No published measurement of
  `react-native-webrtc` data-channel throughput was found (one search, 2026-12-31). The spike
  measures it on the weakest device.
- **Native code can reach JavaScript's peer connections**, the ground of way B: the iOS module
  publishes them (`WebRTCModule.h:33`, `peerConnections`, keyed by the id JavaScript holds); the
  Android module keeps `getPeerConnection` private (`WebRTCModule.java:130`), so Android needs a
  patch or a fork, which is a dependency decision (rule 3).

### 3.3 AVPlayer and HLS

- **A resource loader cannot hand AVPlayer an HLS chunk.** Developers report
  `CoreMediaErrorDomain -12881` "custom url not redirect" when chunks under a custom scheme are
  answered with data, playlists working; a responder in the same thread suggests HLS "vended from
  an HTTP server running on the device" (Apple forums thread 113063 and 796631, seen in search
  results 2026-12-31; the plan read them 2026-12-30). FairPlay plays no part: the films carry no
  DRM, and a resource loader's sanctioned HLS use is keys.
- **A loopback server needs no playlist rewritten:** the core's playlists name their chunks by
  relative URL (the plan §3.1, airplay.md).
- **ATS:** Apple's DTS says ATS applies to `URLSession` "and things built on it" (thread 747421,
  seen in a search result 2026-12-31). Whether `NSAllowsLocalNetworking` admits AVPlayer's
  plain-HTTP load from `127.0.0.1` as well as from `localhost` stays **UNVERIFIED**: reports
  disagree across iOS versions (threads 6205, 66417). The spike tries both names and an explicit
  `localhost` exception.
- **The 425 hold:** AVPlayer does not honour `Retry-After` (airplay.md), so the proxy waits and
  asks again itself, as a grant's 30 s hold does for AirPlay.

### 3.4 The TV platforms

- **Android TV and Fire TV are Android** and take the proxy and Media3 as a phone does. The
  lab's devices are Fire TV sticks (`../orpheum-ops/machines.md`, "Devices for testing"; one the
  lead drives by adb at any time), a Pixel 3a and an iPhone 11 Pro Max. The TCL television's
  operating system is not recorded there.
- **tvOS has no WebRTC from `react-native-webrtc` as published:** its podspec declares
  `:tvos => '16.0'` and its data-channel code has no tvOS guard, but its WebRTC dependency,
  `JitsiWebRTC` 155.0.1, declares only `"ios": "14.0"` and `"osx": "13.0"` (its podspec on the
  CocoaPods CDN, 2026-12-31). The README's "-" for tvOS data channels follows.
- **A tvOS route for WebRTC, if one is wanted later:** libdatachannel, a C++ WebRTC data-channel
  library supporting iOS and Android officially, with a third-party xcframework for tvOS 13 and
  later (HaishinKit's `libdatachannel-xcframework`; search result, 2026-12-31, not opened), or a
  libwebrtc built for tvOS by hand. Either is way B's or D's framing in native code. D584 §4
  leaves Apple TV's route open, and the lab has no Apple TV.
- **D10's order puts Android and Android TV first**, where every way works; the iOS questions
  (§3.3, §3.5) are not on the first platform's path.

### 3.5 App Review and the background

- **The App Review Guidelines name no rule on a loopback server** (read 2026-12-31). The ones that
  touch it: 2.5.4, "Multitasking apps may only use background services for their intended
  purposes: VoIP, audio playback, location, …", which the proxy meets by living only while a film
  plays; 2.5.5, IPv6-only networks, which loopback is untouched by.
- **Apple's DTS says a server running indefinitely in the background is "not supported"** and
  that no background mode is meant for one (thread 798468, read 2026-12-31). A proxy that stops
  with playback is not that case. A film paused in the background loses the app, the proxy and
  the connections at suspension, and reconnects on return, as a hidden page does (D482).
- **A fixed port is the reported rejection:** a developer's app was rejected repeatedly with
  "Connection to http://127.0.0.1:8888 refused" on the reviewer's device (thread 110206, seen in
  a search result 2026-12-31). The proxy binds an ephemeral port (port 0) and says the port it
  got; the path's per-start secret (the plan §3.1) keeps other apps out.
- **Android:** a network security configuration allowing cleartext to `127.0.0.1` alone, and
  Media3's `MediaSessionService` as a `mediaPlayback` foreground service for background play
  (the plan §3.1, Android's documentation read 2026-12-30).
- **Battery:** the proxy itself is a socket copy; the costs are WebRTC's (DTLS and SCTP in user
  space, the same in A, B and D) and, in A only, the bridge's base64 work. The spike measures the
  JavaScript thread's share while playing.

## 4. How the tests cover it

- **The relay's page half is tested already** (`web/packages/sdk-web/src/rtc-media.test.ts`,
  with a test `PortLike`), and keeps being tested for both clients.
- **A golden of the relay messages** (a head, chunks, credit, cancel, end, error), read by the
  TypeScript tests and by the Swift and Kotlin proxies' tests, holds the three halves to one
  protocol, as `internal/core/rtcapi/testdata/end.json` holds the core and the SDK to the end
  message.
- **The proxy's HTTP face** is tested natively (XCTest, JUnit) against a fake JavaScript side that
  replays the golden: a range passed through, a 425 held and asked again, a cancel when the
  player drops a request, the secret refused when absent.
- **The transport's fakes** (`web/packages/sdk/src/test-lost-transport.ts`, the `PeerLike` and
  `ChannelLike` fakes of `rtc-transport.test.ts`) cover the JavaScript side's losses unchanged.
- **End to end:** `web/e2e/webrtc.spec.ts` drives a browser against a real core over WebRTC; a
  native equivalent runs an Android emulator against the same e2e server on Linux. iOS needs a
  macOS machine, which CI does not have today (a decision, §5).
- **What only a device shows** (throughput on a Fire TV stick, AVPlayer on loopback, suspension)
  is a `VQ<n>` item each.

## 5. The owner's decisions

Numbered here; where one answers a decision of the plan's §7, it says which.

1. **The mechanism (plan §7.1):** a loopback proxy on every platform. Recommended: yes.
2. **Where the transport runs (plan §7.2):** JavaScript first, the spike's bar the plan's
   (the highest quality the device plays, with half again to spare). Recommended: yes, **with the
   fallback changed** from a full native transport to the hybrid (way B): native framing on
   JavaScript's connections, one copy of connecting and signing kept.
3. **The bridge protocol (new):** the native proxy speaks the service worker's relay messages, so
   `answerLoad` is shared unchanged and one golden holds all three halves. Recommended: yes.
4. **Libraries (plan §7.3):** upstream `react-native-webrtc` 155.x, knowing it moves binary as
   base64; no HTTP server library; the player left to the playback-engine port's work.
   Recommended: yes; a patch to its Android module only if way B is taken.
5. **Direct paths first (plan §7.4):** the native client races direct paths, pinning the core's
   identity, with WebRTC the fallback. Recommended: yes.
6. **Apple TV (plan §7.5):** direct paths only until D584 §4's route is chosen; libdatachannel is
   noted as the candidate if tvOS ever needs WebRTC, not `react-native-webrtc`. Recommended: yes,
   and an Apple TV added to the lab before any tvOS work.
7. **A film paused in the background on iOS (plan §7.6):** accept suspension and reconnect on
   return. Recommended: yes.
8. **When the spike runs (plan §7.7):** at D584's word, as the native app's first step.
   Recommended: yes.
9. **Where the iOS proxy's tests run (new):** a hosted macOS runner in CI, or the owner's Mac by
   hand before each release. Recommended: a hosted macOS runner, since a gate run by hand is a
   "remember to".
10. **The web view (way E) and an HTTP relay (way F) (new):** closed. Recommended: closed, by D10
    and D273 §2 and D558.

## 6. What building it takes, once decided

1. **The spike** (S–M): a bare React Native app on a Fire TV stick and the iPhone, against
   staging over WebRTC: `react-native-webrtc` feeding a loopback proxy feeding Media3 and AVPlayer.
   Measured: sustained throughput against a plain fetch on the same link, the JavaScript thread's
   load, the ATS keys AVPlayer needs, the 425 hold, suspension.
2. **The bridge port** (S): a `PortLike` over the native module, and `answerLoad` wired to it in a
   `sdk-native` beside `sdk-web`; the relay golden and its TypeScript test.
3. **The Android proxy** (M): ephemeral port, path secret, the relay's worker half, ranges, the
   425 hold, `Orpheum-Sought` and `Orpheum-Pace-Kbps` from the playback session, cleartext to
   loopback only; JUnit against the golden; the emulator end-to-end test.
4. **The iOS proxy** (M): the same on `NWListener`, its ATS keys; XCTest against the golden.
5. **Direct paths in the native race** (M), with the core's identity pinned.
6. **AirPlay by grant** from the iOS app (S), never the proxy's address.
7. **Way B** (M–L per platform), only if the spike fails its bar.
8. **Device walks** as `VQ` items: a film away from home over WebRTC, a seek, Wi-Fi to mobile
   data, backgrounded playing and paused, on the Fire TV stick, the Pixel and the iPhone.

## Sources

Read 2026-12-31 unless marked; forum posts are not Apple's documentation, and a thread "seen in a
search result" was not opened (Apple's forum answered 429).

- `react-native-webrtc` source, 155.0.2:
  <https://github.com/react-native-webrtc/react-native-webrtc> (cloned to
  `/yoloai/cache/native-rtc-media/react-native-webrtc`)
- `JitsiWebRTC` 155.0.1 podspec:
  <https://cdn.cocoapods.org/Specs/6/3/d/JitsiWebRTC/155.0.1/JitsiWebRTC.podspec.json>
- Apple, App Review Guidelines, 2.5.4 and 2.5.5:
  <https://developer.apple.com/app-store/review/guidelines/>
- Apple forums, a background HTTP service (DTS: "That's not supported"):
  <https://developer.apple.com/forums/thread/798468>
- Apple forums, seen in search results: loopback rejection,
  <https://developer.apple.com/forums/thread/110206>; HLS chunks and resource loaders,
  <https://developer.apple.com/forums/thread/113063>,
  <https://developer.apple.com/forums/thread/796631>; ATS in iOS 17,
  <https://developer.apple.com/forums/thread/747421>; ATS and local addresses,
  <https://developer.apple.com/forums/thread/6205>, <https://developer.apple.com/forums/thread/66417>
- libdatachannel: <https://libdatachannel.org/>; HaishinKit's tvOS build,
  <https://github.com/HaishinKit/libdatachannel-xcframework> (search result, not opened)
- `react-native-video` 7's Android plugin hook `getMediaDataSourceFactory` (beta), search result:
  <https://www.mintlify.com/TheWidlarzGroup/react-native-video/plugins/creating-plugins>

## Not tried

- No React Native app was built; no byte crossed `react-native-webrtc`'s bridge; every cost in §3
  is reasoned, not measured.
- No device was used: not the Fire TV sticks, the Pixel, the iPhone, the TCL or any Apple TV.
- AVPlayer's load from `127.0.0.1` under ATS, and its behaviour on a held chunk, were not tried.
- Media3's bandwidth estimator on a chunk the proxy holds was not looked at.
- libdatachannel's throughput, its tvOS build and its fit with the core's pion were not tried.
- Whether ManagedMediaSource runs in a WKWebView (way E) was not checked; the way is closed on
  other grounds.
- App Review's view was not asked; the guidelines are silent, which is not approval.
