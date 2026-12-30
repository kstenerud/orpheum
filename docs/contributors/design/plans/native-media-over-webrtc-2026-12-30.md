> **ABOUTME:** The plan for how a native client (React Native, D584, D895) plays a film whose bytes
> arrive over WebRTC, where the web client uses a service worker a native player cannot have: the
> ways compared, the one proposed, and the owner's decisions it waits on. Read before any native
> playback work.

# Media over WebRTC on a native client (2026-12-30)

- **Status:** SKETCH — 2026-12-30. Written for the owner's decisions by
  [D895](../../decisions/working-notes.md) §2, the client audit's recommendation (f)
  ([audit-client-2026-12-30.md](../research/audit-client-2026-12-30.md) §1.4). Nothing is built,
  and nothing is built before the owner answers §7.
- **Depends on:** [webrtc-transport.md](webrtc-transport.md) (the transport this carries),
  [airplay.md](airplay.md) (the path grant a player outside the page already uses).

[D895](../../decisions/working-notes.md) §2 asks for this plan before anything is built, as
[D891](../../decisions/working-notes.md) §5 asked for
[separate-nodes-2026-12-30.md](separate-nodes-2026-12-30.md). The native app itself still starts at
the owner's word ([D584](../../decisions/working-notes.md); D895 §3).

## 1. What the web client does today

- **Every request over WebRTC is an ordinary HTTP request to the core's own handler**
  ([D273](../../decisions/working-notes.md) §8; webrtc-transport.md, "The shape"): one data channel
  per request, a JSON head (method, path, headers), the body in messages of at most 64 KiB
  (`maxMessageBytes`, `web/packages/sdk/src/rtc-request.ts`), an end message, and the core's
  answer the same way back. The core sends a response only as far as the client's credit allows
  (`{"credit": …}` messages, 4 MiB ahead), so a film never sits whole in memory
  ([D397](../../decisions/working-notes.md) §2).
- **The transport is TypeScript in the SDK**, platform-free behind the `rtc-types.ts` ports:
  `rtc-request.ts`, `rtc-transport.ts`, `rtc-spread.ts` and `rtc-connect.ts` (the answer's
  signature checked against the core's key, [D292](../../decisions/working-notes.md) §4). It keeps
  at most two connections ([D614](../../decisions/working-notes.md)), spreads a large chunk across
  them by `Range` ([D613](../../decisions/working-notes.md)), puts what a person waits on before
  images ([D479](../../decisions/working-notes.md)) and asks for gzip on reads
  ([D483](../../decisions/working-notes.md)).
- **What the browser loads itself cannot use a data channel**, so a service worker takes those
  loads (the video's bytes, hls.js's chunks, images, subtitles) and asks the page, which holds the
  connections, to fetch each through its transport (`web/packages/sdk-web/src/rtc-media.ts`, the
  header comment; webrtc-transport.md W2b). The page signs each load with the session's bearer
  token and, for a Watch Together viewer, `Orpheum-Viewer` (`signMediaLoad`,
  `web/packages/sdk/src/media-credentials.ts`).
- **The media a player loads is HTTP and HLS**, under `/api/v1/bytes/media/`:
  `chunks/{token}/master.m3u8` and `chunks/{token}/{stream}/{file}` (a stream's playlist, its
  `init.mp4`, its `NNNNN.m4s` chunks, a `Range` honoured, D613 §2); `direct/{token}` for direct
  play by byte range; `sub/{token}/{file}` for subtitles; `g/{grant}/…` for a path grant
  (`internal/core/api/chunks.go`; the OpenAPI document). A chunk not made yet is a `425` with
  `Retry-After`, which hls.js honours; AVPlayer does not, so a grant's requests are held up to 30 s
  instead (airplay.md, "The grant"). Requests may carry `Orpheum-Sought`
  ([D284](../../decisions/working-notes.md) §2) and `Orpheum-Pace-Kbps`
  ([D262](../../decisions/working-notes.md) §2, [D736](../../decisions/working-notes.md)).
- **A player outside the page already plays Orpheum's media:** an AirPlay receiver is given a path
  grant, `…/bytes/media/g/<grant>/master.m3u8`, with relative URLs in every playlist so the grant
  carries through, and no session credential in any URL
  ([D154](../../decisions/working-notes.md); airplay.md). It is the shape a native player wants.

A client that reaches the core directly over HTTPS (at home, over IPv6, through a mapped port) has
none of this problem: its player fetches the core's URLs itself. The problem is the baseline path,
WebRTC through the discovery, which [D274](../../decisions/working-notes.md) makes the one every
core is reached by, and which the native apps use by default
([D273](../../decisions/working-notes.md) §4).

## 2. What a native client changes

- **The player fetches by URL, in native code.** AVPlayer (iOS, tvOS), Media3 ExoPlayer (Android,
  Android TV, Fire TV) and libmpv ([D10](../../decisions/working-notes.md)'s second engine) each
  open a URL with their own HTTP stack; none has a service worker, and none can be told to use a
  data channel.
- **The WebRTC connection lives in a native library** reached from JavaScript.
  `react-native-webrtc` implements the browser's `RTCPeerConnection` surface, so the SDK's ports
  are met as they are (audit §1.3); but its data channel hands JavaScript each binary message as
  base64 across the bridge (its iOS source, `WebRTCModule+RTCDataChannel.m`, seen 2026-12-30; the
  current release's cost is **UNVERIFIED**), and its own feature table marks data channels
  unsupported on tvOS (its README, 2026-12-30: "Data Channels" ticked for Android and iOS, "-" for
  tvOS).
- **The playback-engine port** (the audit's recommendation (a), built now by D895 §1) gives the
  player a seam to a native engine; it does not say where that engine's bytes come from. This plan
  does.

## 3. The ways

### 3.1 A loopback HTTP proxy in the app

**How it works.** The app listens on `127.0.0.1` at a port of its choosing and gives the player
`http://127.0.0.1:<port>/<secret>/api/v1/bytes/media/chunks/<token>/master.m3u8`. Each request the
player makes is sent over the WebRTC transport as the web page sends a service worker's load:
signed with the bearer token and the viewer header, its `Range` passed through, the response
streamed back as the transport's credit admits it. The core's playlists name their chunks by
relative URL, so every later request comes back to the proxy with no playlist rewritten.

- **Byte ranges and HLS:** carried as they are; D613's spread happens in the transport behind the
  proxy, invisible to the player. Direct play's ranges pass through.
- **425:** the proxy asks again itself after `Retry-After`, up to a bound, so AVPlayer sees a slow
  answer rather than an error it does not honour, as a grant's 30 s hold does for AirPlay. A held
  chunk is counted by the player as download time, which hls.js once took for a slow link
  ([D250](../../decisions/working-notes.md) §5); AVPlayer's and Media3's estimators are to be
  watched for the same.
- **Headers a player cannot set** (`Orpheum-Sought`, `Orpheum-Pace-Kbps`): the proxy adds them
  from the playback session's state, which the engine port knows.
- **Auth on the loopback:** any process on the device can connect to `127.0.0.1`. The path's first
  segment is a random secret made at each start, refused if absent, so another app cannot use the
  proxy; the session's token is added by the proxy and never appears in a URL (D154).
- **Every engine takes a URL**, so AVPlayer, Media3 and libmpv are served by the one mechanism, and
  a Watch Together guest's player, downloads and subtitles go the same way.

**Where the transport runs.** Two placements, the proxy's HTTP face the same in both:

- **(a) In JavaScript:** the native proxy hands each request to the SDK's existing transport and
  takes the body back. Nothing in the transport is written again: signature checks, D613's spread,
  D479's rungs and the credit all carry over. Each byte crosses the bridge twice (in as base64 from
  `react-native-webrtc`, out to the proxy), at the rate of the film: D614 measured WebRTC at about
  10 to 24 Mb/s on a real path, which is roughly 1.3 to 3 MB/s, some 20 to 50 messages of 64 KiB a
  second. Whether a weak TV stick sustains that beside the interface is the open question
  (**UNVERIFIED**; §5's spike measures it).
- **(b) In native code:** a media transport in Swift and in Kotlin over the libwebrtc that
  `react-native-webrtc` already links, so the bytes never enter JavaScript. It reimplements the
  request protocol, the credit, D613's spread and the answer's signature check once per platform:
  the SDK's transport is some 3,000 lines of TypeScript (2026-12-30), and a second and third copy
  of it are what rule 11 warns of.

**Native code per platform.** iOS and tvOS: a minimal HTTP/1.1 server on `Network.framework`'s
`NWListener` (GET and HEAD, `Range`, a streamed body), and the bridge to JavaScript; no library
needed. Android: the same on `java.net.ServerSocket` or a coroutine socket. A small server of our
own is preferred to a library: it serves one client, the app's own player, and its whole surface is
the proxy's.

**React Native libraries (each the owner's decision, rule 3):** `react-native-webrtc` (or a
maintained fork, such as `@livekit/react-native-webrtc`); a player: `react-native-video`, or a
native player module of our own as D10 foresees. No HTTP server library. A pure-JavaScript server
over `react-native-tcp-socket` is possible but sends the bytes through the bridge a third time, and
is not proposed.

**Platform limits.**

- **iOS ATS:** a plain-HTTP load to the loopback needs an exception; `NSAllowsLocalNetworking`
  lifts ATS for "unqualified domains" and `.local` names (Apple's `NSAppTransportSecurity`
  reference, 2026-12-30). Whether it covers `127.0.0.1` as well as `localhost` is reported both
  ways in Apple's forums (thread 6205; thread 66417) and is **UNVERIFIED**; the spike tries both.
  An Apple engineer says loopback is exempt from the local-network privacy prompt (thread 650810).
- **iOS background:** an app is suspended in the background unless a background mode keeps it;
  the audio mode keeps it while its audio session genuinely plays, and "if your app gets
  suspended, network connections simply tear" (Apple forums, thread 750136 and others, 2026-12-30;
  forum answers, not documentation). So a film playing in the background or in picture in
  picture keeps its proxy and its connections; one paused in the background loses both when the
  app is suspended, and reconnects on return, as a hidden web page does
  ([D482](../../decisions/working-notes.md), [D484](../../decisions/working-notes.md)). Keeping
  the app awake without playing is against the App Store's rules and is not proposed.
- **Android cleartext:** since Android 9 cleartext HTTP is refused by default and ExoPlayer fails
  with "Cleartext HTTP traffic not permitted" (Media3's troubleshooting page, 2026-12-30); a
  network security configuration with a `domain-config` for `127.0.0.1` and `localhost`,
  `cleartextTrafficPermitted="true"`, allows the loopback alone. Background playback holds the
  process through Media3's `MediaSessionService`, a foreground service of type `mediaPlayback`.
- **AirPlay from the app:** a receiver given `127.0.0.1` fetches from itself, not the phone
  (Apple forums, 2026-12-30). AirPlay is therefore handed the path grant at a name the receiver can
  reach, as the web's AirPlay is (airplay.md), never the proxy's URL; where the phone reaches the
  core only over WebRTC, AirPlay is not offered, as on the web. Google Cast is unaffected: its
  receiver fetches from the core itself.
- **TV platforms:** Android TV and Fire TV are Android, and take the proxy as a phone does. Apple
  TV has no data channel in `react-native-webrtc` (§2), and D584 §4 leaves its route open; see §6.

**Risk.** Medium. The protocol and the player are unchanged; the new parts are a small server and,
in (a), the bridge's throughput, which the spike settles before anything else is built.

**Size.** (a): M per platform for the proxy and its bridge, plus the spike. (b): L per platform on
top, and the transport kept in step three times after.

### 3.2 A data source per platform

**How it works.** The player is given a custom URL scheme (`orpheum-rtc://…`) and the app answers
each of its loads itself: on iOS and tvOS through `AVAssetResourceLoaderDelegate` on the
`AVURLAsset`; on Android through a Media3 `DataSource` (its `DataSource.Factory` given to
`HlsMediaSource.Factory` or `DefaultMediaSourceFactory`, Media3's customisation guide,
2026-12-30). No socket is opened.

- **iOS cannot serve HLS this way.** Apple's staff answer in the developer forums that AVFoundation
  does "not support custom URLs for media files, and only accept[s] custom URLs that return
  redirects"; playlists and keys may be served by the delegate, chunks may not, and a chunk under
  a custom scheme fails with CoreMediaErrorDomain -12881 (Apple forums, threads 113063 and
  796631, 2026-12-30). A delegate could serve the playlists and redirect each chunk to a
  loopback server, which is §3.1 with more parts. Direct play by byte range through the delegate
  is supported, but Orpheum's films mostly play as chunks.
- **Android serves everything this way**, HLS included: a `DataSource` opens a request over the
  transport and reads its body. With `react-native-video` 6, a plugin's
  `overrideMediaDataSourceFactory` swaps the factory (its plugin documentation, 2026-12-30); its
  iOS hook, `overridePlayerAsset`, could set a resource loader, which iOS's limit above makes moot.
- **libmpv** would need its own stream callback (`mpv_stream_cb_add_ro`) as a third adapter.
- **Auth, 425 and the headers** are handled in each data source, as the proxy would.

**Native code per platform.** Android: a `DataSource` (M), over the transport in JavaScript or in
Kotlin as §3.1 (a) or (b). iOS and tvOS: not possible for chunks.

**React Native libraries:** as §3.1; `react-native-video` 6 or later for its plugin hooks, or our
own player module.

**Risk.** High on Apple's platforms (it does not work for HLS), low on Android.

**Size.** Android M; iOS falls back to §3.1 regardless, so the total is §3.1's plus Android's
source.

### 3.3 A native transport library in Go

**How it works.** The client's WebRTC transport is written once in Go on pion, the library the
core already runs (`internal/core/rtcapi`), and built for iOS and Android with `gomobile bind`; it
serves the player through a loopback proxy of `net/http` (§3.1's face) and may carry the API too.
The bytes never enter JavaScript, and one implementation serves both platforms, tested against the
core in Go.

- **No tvOS:** `gomobile`'s targets are `ios`, `iossimulator`, `macos` and `maccatalyst`; tvOS
  support is an open request (golang/go issue 65251, 2026-12-30).
- **A language the client does not have**, against [D29](../../decisions/working-notes.md)'s
  preference for no shared core beside the native clients, and a second transport beside the
  SDK's TypeScript one the web keeps (rule 11).
- **pion's throughput to a pion core** is the server's own pairing and is untried on a phone
  (**UNVERIFIED**); the web's figures (D614) are Chrome's.

**React Native libraries:** none for WebRTC; a player as §3.1. The Go side adds `golang.org/x/mobile`
to the build. **Risk** medium-high (build chain, binary size, tvOS); **size** L.

### 3.4 Direct paths first

A native app is not bound by the browser's rules on reaching an address: it may connect to the
core's LAN address or its IPv6 address over TLS and pin the core's identity, where a page at the
discovery's origin cannot (webrtc-transport.md W2c; D300). Where any direct path answers, the
player fetches the core's URLs itself, with the session's header, or with a path grant, and no
WebRTC carries media at all. This is D274's order (direct paths are upgrades), not a replacement
for WebRTC: a phone away from home behind carrier NAT still has only WebRTC. It is proposed beside
§3.1, not instead of it, and it is how an Apple TV, which stays at home, plays until its route is
chosen (§6).

### 3.5 A relay

The relay of [D558](../../decisions/working-notes.md) carries a WebRTC connection that cannot be
punched (TURN), so its media still arrives over a data channel and needs §3.1 like any other. An
HTTP relay a native player could fetch from directly would make the service the carrier of the
film, which D273 §2 and D274 §2 turned down and D558 allows only as WebRTC, capped. Not proposed.

## 4. The proposal

1. **A loopback proxy (§3.1) is the one way a native player receives media over WebRTC**, on every
   platform and for every engine, behind the playback-engine port.
2. **The transport stays the SDK's, in JavaScript (§3.1 (a)), if the spike shows the bridge
   carries the films the weakest device plays.** If it does not, the proxy's byte path moves into
   native code (§3.1 (b)), the proxy's HTTP face unchanged, so the player never notices.
3. **Direct paths first (§3.4):** the native app races its paths as the web does, and a player on
   a direct path fetches the core itself.
4. **AirPlay is given the path grant at a reachable name, never the proxy.**
5. **Per-platform data sources (§3.2) are not built** for playback: iOS cannot serve HLS through
   one. Android's may come later only if the proxy is measured to cost something it removes.

## 5. The order of the work, once decided

1. **The spike**, at the native app's start (D584): a bare React Native app on the weakest
   Android TV or Fire TV device the beta has and an older iPhone, `react-native-webrtc`'s data
   channel feeding a loopback proxy feeding the platform player, against staging over WebRTC.
   Measured: sustained throughput through the bridge against a plain HTTP fetch on the same link,
   the JavaScript thread's load while playing, the ATS keys that let AVPlayer load `127.0.0.1` and
   `localhost`, and AVPlayer's and Media3's behaviour on a held chunk.
2. **The proxy on each platform** behind the playback-engine port, with its loopback secret, the
   425 hold and the added headers; tests at the proxy's HTTP face with a fake transport.
3. **Direct paths in the native client's race**, with the core's identity pinned.
4. **AirPlay by grant** from the native app.
5. **A device walk** on each platform: a film played over WebRTC away from home, a seek, a move
   from Wi-Fi to mobile data, the app sent to the background playing and paused.

## 6. Apple TV

`react-native-webrtc` has no data channel on tvOS, `gomobile` builds nothing for it, and D584 §4
leaves Apple TV's route unchosen. A TV stays in the house, where a direct path answers (D29's
reason why a TV needs no offline download applies here too). So until the route is chosen, an
Apple TV plays over direct paths alone; a native route that carries WebRTC on tvOS (libwebrtc built
for tvOS, or the route D584 §4 picks) is that decision's to make.

## 7. The owner's decisions

1. **Which mechanism carries media over WebRTC to a native player?** (a) a loopback HTTP proxy in
   the app (§3.1); (b) a data source per platform (§3.2), which on iOS cannot serve HLS and so
   still needs the proxy there; (c) a Go library on pion built with `gomobile` (§3.3). The plan
   proposes (a).
2. **Where does the transport run behind the proxy at first?** (a) in JavaScript, the SDK's own,
   with native code only if the spike shows the bridge too slow; (b) in native code from the
   start, Swift and Kotlin. The plan proposes (a), with the spike's bar the owner's to set
   (proposed: the highest quality the device plays, with half again to spare).
3. **Which React Native libraries may the spike and the app take?** `react-native-webrtc`
   (upstream, or the `@livekit/react-native-webrtc` fork); for the player, `react-native-video` 6
   or later, or a native player module of our own (D10). Each is a dependency; the plan proposes
   upstream `react-native-webrtc` and leaves the player to the playback-engine port's work.
4. **Does the native client take a direct path first, pinning the core's identity, where the web
   cannot?** (a) yes, WebRTC the fallback (D274's order); (b) WebRTC always, as through the
   discovery today. The plan proposes (a).
5. **Until Apple TV's route is chosen (D584 §4), how does an Apple TV play?** (a) over direct paths
   only; (b) wait for the route before any Apple TV build; (c) build libwebrtc for tvOS ourselves.
   The plan proposes (a).
6. **A film paused in the background on iOS:** (a) accept that the app is suspended and its
   connections end, reconnecting on return as a hidden web page does; (b) look for a sanctioned
   way to keep them (none is known). The plan proposes (a).
7. **When does the spike run?** (a) as the native app's first step, at D584's word; (b) now,
   before the native app starts, to size the work ahead of it. The plan proposes (a); (b) costs a
   throwaway app and two new dependencies in a spike branch now.

## Sources

Read 2026-12-30; forum answers are not Apple's documentation.

- Apple, `NSAppTransportSecurity` and `NSAllowsLocalNetworking`:
  <https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity>
- Apple Developer Forums on ATS and local addresses:
  <https://developer.apple.com/forums/thread/6205>, <https://developer.apple.com/forums/thread/66417>;
  on loopback and the local-network prompt: <https://developer.apple.com/forums/thread/650810>
- Apple Developer Forums on HLS chunks through `AVAssetResourceLoaderDelegate`:
  <https://developer.apple.com/forums/thread/113063>,
  <https://developer.apple.com/forums/thread/796631>
- Apple Developer Forums on background execution and network connections:
  <https://developer.apple.com/forums/thread/750136>,
  <https://developer.apple.com/forums/thread/798468>
- Apple Developer Forums on AirPlay and a resource loader or local proxy:
  <https://developer.apple.com/forums/thread/28101>
- Android, Media3 troubleshooting ("Cleartext HTTP traffic not permitted"):
  <https://developer.android.com/media/media3/exoplayer/troubleshooting>; network security
  configuration: <https://developer.android.com/privacy-and-security/security-config>; Media3
  customisation (`DataSource.Factory`):
  <https://developer.android.com/media/media3/exoplayer/customization>; background playback:
  <https://developer.android.com/media/media3/session/background-playback>
- `react-native-webrtc` README, feature table (data channels not on tvOS):
  <https://www.npmjs.com/package/react-native-webrtc>
- `react-native-video` 6 plugins (`overrideMediaDataSourceFactory`, `overridePlayerAsset`):
  <https://docs.thewidlarzgroup.com/react-native-video/docs/v6/other/plugin>
- gomobile and tvOS: <https://github.com/golang/go/issues/65251>
