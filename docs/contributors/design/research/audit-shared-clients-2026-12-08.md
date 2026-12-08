> **ABOUTME:** an agent's study of how the web code becomes packages a React Native client shares, and of the test client that would guard against drift; summed up in codebase-audit-2026-12-08.md.

# Shared components for the web and React Native clients: a study

Date: 2026-12-08. A read-only study. No repository file was changed, nothing was installed, and no test,
lint or build was run. Each claim is marked as follows:

- **[V]** I verified it today, in the code or in a primary source.
- **[I]** I inferred it.
- **[R]** It is from the repository's own earlier research and was not re-verified today.

Line counts exclude tests unless a table says otherwise. They come from a regex classifier I ran on the
worktree at "docs(decisions): D646 …". The classifier's script was `classify.py` in the session scratchpad.

---

## 1. Summary and recommendation

**Recommendation in one line:** share **logic, not views**. Give the web and React Native (RN) a set
of TypeScript packages with no DOM and no React DOM in them. Each platform writes its own thin views
on top. Make one Android RN test client, built from Expo SDK 58 with react-native-tvos 0.88, that runs
on the Fire TV stick and the Pixel 3a and builds in CI every time. Its build and its no-DOM type check
are the guard against drift.

The main findings:

1. **The SDK is already about 85% portable.** Of 36.8k lines, 24.5k are platform-free (this includes
   about 14k of generated client). The browser adapters are confined to 22 files (7.7k lines):
   - WebRTC.
   - WebSocket.
   - `crypto.subtle`.
   - The service worker.
   - Media Source Extensions (MSE) and `canPlayType` probes.
   - `sessionStorage`.

   The rest of the DOM use is thin glue (17 files): `addEventListener` on `AbortSignal` and injected
   interfaces. **[V]**
2. **The player is the least portable package.** 14.2k of its 18.2k lines are bound to hls.js, MSE or
   `HTMLMediaElement`. What can be shared is its decision logic: ABR, link estimate, steadiness and step-up
   (3.9k lines). The decision of October stands: on Android the player is native Media3, not RN-JS
   (D10, D28). **[V] for the counts, [R] for the player decision.**
3. **The web app is 97k lines, but only about 20k of it is portable.** That 20k is 12.7k platform-free
   plus 7.9k React without DOM: the router, overlay state, accounts, input pads, `use-resource` and
   `use-request`. Its 54k lines of views and its 7.6k lines of CSS cannot be shared with RN at reasonable
   cost. **[V]**
4. **Do not port the web views to RN via react-native-web or React Strict DOM.**
   - React Strict DOM has gone quiet: its last release, 0.0.55, was in January 2026.
   - Callstack's Samsung case found react-native-web on TV unstable.
   - Rewriting 54k lines of views to suit RN would be the largest change in the project's history, for
     the sake of a UI the owner has said is not yet settled. **[V]/[I]**
5. **The repository is already shaped for this.** Its interfaces already stand in for the platform:
   - `Pick<HTMLMediaElement,…>` ports (13 uses).
   - `Place`, `StringStorage`, `shown-page`.
   - A focus engine behind the `Box`/`Placed<T>` interfaces.

   The base tsconfig has no DOM library, and eslint already bans `fetch` and `WebSocket` outside the SDK.
   The work is mostly moving files and splitting packages, not rewriting. **[V]**
6. **Two technical gaps in RN.**
   - **Crypto.** The SDK uses ECDH P-256, AES-GCM, HMAC-SHA-256, PBKDF2, SHA-256 and an Ed25519 verify,
     all through `crypto.subtle`. Hermes does not provide `crypto.subtle`, and reports say
     `getRandomValues` is missing on Android Hermes.
   - **WebRTC data channels.** In react-native-webrtc, binary messages pass through base64 over the
     bridge, which is too slow for media chunks. The API is fine over it, but media over WebRTC needs
     native Kotlin, as October's research found.

   **[V] for the crypto algorithms in our code and for the react-native-webrtc source; [I] for what Hermes lacks.**
7. **Test client: Android, Expo 58 with react-native-tvos, built in Docker, installed with adb through
   the NUC7.**
   - It runs on the Fire TV stick .150 (AFTSSS, Fire OS) and the Pixel 3a.
   - It is driven by Maestro (which has Remote D-pad keys) or by `adb shell input keyevent`.
   - In CI it builds and runs in an Android TV emulator with KVM.
   - The brief's "Chromecast" is a third-generation device with no adb, not a Google TV, so it cannot host
     the client.
   - The first version plays over plain HTTP; WebRTC comes later.

---

## 2. Portability inventory

Classes:

- **a** — platform-free TypeScript.
- **b** — React with no DOM.
- **c** — DOM or CSS views: host JSX tags or a CSS import.
- **d** — browser-API adapters.
- **d-dom** — DOM glue only: `addEventListener`, `window.`, `document.`, `.focus()`, `CustomEvent`.

### 2.1 Lines and files per package (non-test)

| Package | a | b | c | d | d-dom | total lines |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `packages/sdk` | 69 f / 24,481 | – | – | 22 f / 7,685 | 17 f / 4,637 | 36,803 |
| `packages/player` | 22 f / 3,878 | – | – | 53 f / 14,234 | 2 f / 118 | 18,230 |
| `apps/web` | 118 f / 12,737 | 75 f / 7,900 | 232 f / 54,400 | 55 f / 10,801 | 50 f / 11,579 | 97,417 |
| `apps/cast-receiver` | 3 f / 320 | – | – | 9 f / 2,150 | 2 f / 394 | 2,864 |

Other sizes **[V]**:

- The SDK's generated code is about 14,039 lines, inside class a.
- The web app has 7,558 lines of CSS in 106 files and 147 distinct `var(--…)` tokens.
- Its locales are 3,963 lines in 24 files.
- `apps/web/src` is one flat folder of 1,120 files.

**Tests [V]:**

| Package | Test lines | Test files | Tests using the DOM |
| --- | ---: | ---: | ---: |
| SDK | 18,831 | 98 | 0 |
| Player | 14,711 | 75 | 12 |
| Web | 102,474 | 504 | 406 |

- Of the web's 504 test files, 406 use happy-dom, react-dom or `render(`.
- The web also has 92 `*.browser.test.*` files (20.4k lines), and `web/e2e` has 44 files.
- The SDK's tests run in Node with no DOM, so they would run unchanged against the shared core.

### 2.2 Taint

Taint means a file in class a or b that imports, directly or not, a class c or d file. Such a file is
portable in substance but not in its imports.

| Package and class | Tainted files | Lines |
| --- | ---: | ---: |
| SDK a | 40 | 8,138 |
| Player a | 7 | 1,893 |
| Web a | 41 | 5,211 |
| Web b | 55 | 6,343 |

The largest tainted files:

- **SDK:**
  - `together-connection.ts` 780.
  - `live-connection.ts` 654.
  - `together-follow.ts` 649.
  - `together-voice.ts` 597.
  - `rtc-spread.ts` 431.
  - `together-notes.ts` 397.
  - `rtc-transport-link.ts` 267.
  - `core-target.ts` 222.
  - `client.ts` 136.
- **Player:** `abr-ceiling.ts` 801, `abr.ts` 395, `abr-on-its-way.ts` 250, `index.ts`.
- **Web:** `player-overlay-state.ts` 498.

These import an adapter module (`rtc-*`, `together-voice-browser`, a type from an hls.js-bound file) or
an index. The fix is to import the port's type, not the adapter, which means moving types into the
core. **[V] counts, [I] the remedy.**

### 2.3 Tangled files: what has to be split, not just moved

**SDK adapters (d) [V]:**

- **WebRTC:** `rtc-connect.ts`, `rtc-request.ts`, `rtc-peer.ts`, `rtc-loopback.ts`, `together-voice-browser.ts`.
- **Service worker:** `rtc-media.ts`.
- **WebSocket:** `together.ts`.
- **`crypto.subtle`:**
  - `discovery.ts`: SHA-256 and HMAC.
  - `device-code.ts`: ECDH P-256, AES-GCM, HMAC and SHA-256.
  - `realm.ts`: PBKDF2, HMAC and SHA-256.
  - `ed25519.ts`: an Ed25519 verify.
- **MSE and `canPlayType`:** `device-report.ts`, `playable-formats.ts`, `follow-support.ts`.
- **`sessionStorage`:** `steps.ts`.
- **Other:** `playback-interest.ts`.

**Player [V]:**

- **Engine-bound:**
  - `playback-session.ts`, whose `attach(video: HTMLVideoElement)` is the seam.
  - `chunked.ts`, `forward-buffer.ts`, `abr-choice.ts`, `hls.ts`, `fetch-loader.ts`.
  - `diagnosis.ts`, `picture-freeze.ts`, `play-video-events.ts`, `report.ts`.
  - `gain.ts` (Web Audio), `audio-shift.ts` (tfdt rewriting for MSE).
  - `picture-room.ts`, which reads `localStorage`.
- **Platform-free:**
  - `abr-ceiling.ts` 801, `link-estimate.ts` 608, `abr.ts` 395, `abr-on-its-way.ts` 250.
  - `steadiness.ts`, `step-up.ts`, `playback-ask.ts`, `subtitle-styling.ts`.

**Web views with the most logic in them.** These are the files to thin before a second client copies them.
Figures are lines, effects and API calls **[V]**:

- `film-player.tsx` 795 lines, 11 effects.
- `play.tsx` 799, `library-manage.tsx` 787 (6 API calls), `player-overlay.tsx` 784, `together-voice.tsx` 756.
- `app.tsx` 653, `cast-receiver.tsx` 624.
- `server-settings.tsx`, `live.tsx`, `input-layer.tsx`, `system-discovery.tsx`, `file-browser.tsx`.
- `watched-mark.tsx`, `up-next.tsx`.

Across the app there are 210 API call sites in 96 files, 69 of them in `.tsx` views. **A view that calls
the API is logic that RN would have to copy.**

**Web DOM glue that holds portable rules [V]:**

- **Focus:** `focus-navigation.ts` 801, `focus-engine.ts` 597, `focus-memory.ts` 292.
- **Navigation:** `navigation.ts` 750, `use-pages.ts` 636 (react-dom), `kept-path.ts` 523.
- **Other:** `watching.ts` 581, `polling.ts`, `data-cap.ts`.
- **Web-only, stays:** `google-cast.ts` 658, `cast-sdk.ts`.

**Web code portable today:**

- **Class a:** `router.ts` 567, `player-overlay-state.ts` 498, `accounts.ts` 482, `input-buttons.ts` 306,
  `input-pads.ts` 263, `session.ts`, `path-choice.ts`, `part-load.ts`, `cast.ts`, and the locales.
- **Class b:** `use-resource.ts` 552, `use-request.ts`, `use-together.ts`, `play-opened.ts`,
  `sound-panel.ts`, `picture-panel.ts`.

### 2.4 Web-platform globals the shared code relies on (file counts in the SDK and player) [V]

| Global | Files | Available in RN 0.88 / Expo 58? |
| --- | ---: | --- |
| `performance.now` | 28 | yes **[I]** |
| `EventTarget` (types; mostly `Pick<>`) | 13 | needs a port or a tiny polyfill **[I]** |
| `CustomEvent` | 11 | not in Hermes; make it a port **[I]** |
| `URL` | 10 | yes (Expo 58 docs) **[V]** |
| `Headers` / `Response` | 6 / 5 | yes, via `expo/fetch` **[V]** |
| `new Event` | 5 | as `CustomEvent` **[I]** |
| `TextDecoder` / `TextEncoder` | 5 / 4 | yes; Hermes has `TextDecoder` from 0.88 **[V]** |
| `ReadableStream` | 3 | yes (Expo 58) **[V]** |
| `crypto.subtle` | 4 | **no** **[I]** |
| `getRandomValues` | 1 | reportedly missing on Android Hermes **[I]** |
| `AbortSignal.timeout` / `any` | 1 | unverified **[I]** |

---

## 3. Target layout

Everything stays under `web/` as npm workspaces. The RN app is one more workspace, so a change to a
shared package breaks its type check in the same `make check`.

```
web/packages/
  core/          @orpheum/core        a: SDK logic (client, generated types, transport protocol framing,
                                      session/together/live state machines, reports, steps, crypto via a port)
  sdk-web/       @orpheum/sdk-web     d: browser adapters (RTCPeerConnection, service worker, WebSocket,
                                      crypto.subtle, MSE/canPlayType probes, sessionStorage)
  player-core/   @orpheum/player-core a: ABR, link estimate, ceiling, steadiness, step-up, playback ask,
                                      PlaybackSession's engine-free half, report building
  player/        @orpheum/player      d: hls.js + MSE engine (today's package minus player-core)
  app-model/     @orpheum/app-model   a: router, page model, overlay state, accounts, input pads/buttons,
                                      focus *model* (containers, memory, arrival, Back rules), locales
  app-hooks/     @orpheum/app-hooks   b: React hooks with no DOM (use-resource, use-request, use-together,
                                      sound/picture panels, play-opened)
  tokens/        @orpheum/tokens      a: design tokens as TS data (colors, spacing, type scale, motion);
                                      web generates its CSS custom properties from it
web/apps/
  web/            unchanged views + CSS + DOM focus engine + DOM adapters
  cast-receiver/  unchanged
  tv/             new RN app (Expo 58 + react-native-tvos): RN views, RN adapters, native modules
```

### What each package may import

Enforce these with dependency-cruiser, plus a tsconfig `lib` and `types` setting per package.

| Package | May import | tsconfig `lib` |
| --- | --- | --- |
| core | nothing of ours. Allowed: `openapi-fetch`, the `@noble/*` packages | `ES2023` only, no DOM |
| sdk-web | core | `ES2023` plus DOM |
| player-core | core | `ES2023`, no DOM |
| player | core, player-core, hls.js, jassub | `ES2023` plus DOM |
| app-model | core, player-core, tokens | `ES2023`, no DOM |
| app-hooks | the above plus `react` (never `react-dom`, never `react-native`) | no DOM; types from `@types/react` only |
| tokens | nothing | no DOM |
| apps/web | everything except RN | DOM |
| apps/tv | everything except sdk-web, player, `react-dom` | RN types |

Platform services reach the shared code as **ports**, interfaces injected at start. The repository's
existing pattern, the `Pick<>` interfaces and `StringStorage`, is the one to keep (rule 11: one way).
The ports:

- `Crypto`
- `Storage`, which must be synchronous
- `PeerFactory`
- `SocketFactory`
- `Clock` (this already exists)
- `MediaProbe`
- `Events`

---

## 4. The big questions

### 4.1 Share views, or logic only?

**Options:**

- (a) **One view tree for both.** Either react-native-web for the web, or React Strict DOM.
- (b) **Shared logic and hooks, separate thin views per platform.**
- (c) **Share nothing.** RN starts from the SDK only.

**Evidence:**

- **React Strict DOM** is at 0.0.55 (2026-01-09). An April 2026 discussion says it has "gone quiet" and
  that its lead left Meta. **[V]**
- **react-native-web** is at 0.21.4, with 0.22 in rc. **[V]**
- **Callstack's case:** a Samsung TV rebuild on react-native-web had unstable navigation and poor
  performance, and was redone in RN. This is a vendor claim. **[V] the claim's existence.**
- **Amazon's sample** ("To Share or Not to Share") shares business logic plus most of the UI, with
  per-OS `.kepler.tsx` and `.android.tsx` variants. That works because both its targets are RN; ours
  are the DOM and RN. **[V]**
- **Our own weights:**
  - The web's views are 54k lines with 7.6k lines of CSS, and the UI is still being revamped (11-22 to 11-23).
  - The owner has decided on web-only until the UI settles.
  - The hindsight audit (2026-12-05, item 2) already says that RN can reuse a TypeScript library with
    no framework in it. **[R]**

**Recommendation: (b).** Moving the 20k portable web lines and 28k SDK and player lines into no-DOM
packages costs a few weeks. It also removes logic that now sits in views (210 API call sites), which
the web needs anyway. The cost of option (a) is the whole web UI.

**Cheaper alternative:** option (c) for the test client. Import only `@orpheum/core` and write the rest
in the app. It is acceptable for the first version, but drift then starts at once in the router and
overlay state.

### 4.2 Focus

**Options:**

- (a) The **native focus engine** of react-native-tvos: `TVFocusGuideView`, `nextFocus*`,
  `hasTVPreferredFocus`.
- (b) A **JS spatial library** in RN: react-tv-space-navigation or Norigin.
- (c) Port **our geometric engine** to RN, taking boxes from `onLayout` and `measure`.

**Evidence:**

- **react-native-tvos 0.88** has `TVFocusGuideView` with `destinations`, `autoFocus`, `trapFocus*` and
  `onFocusEnter`/`onFocusLeave` on both platforms. Its open focus issues are down to 4. #1162, on Android
  TV and Fire OS, is a focus that oscillates at about 5 Hz (2026-09-26). **[V]**
- **react-tv-space-navigation** is at 6.0.0-beta1 (2025-07-17), so it is stale. Its own README says to
  use native focus if web is not needed, that virtualized rows "do not work well", and that React 19
  with Expo is a work in progress. **[V]**
- **Norigin** is at 3.4.0 (2026-10-23). It is web-first, and on RN it needs measuring. **[V] version, [I] fit.**
- **The repository's 11-03 research** says to build our own widget and focus layer.
  `focus-engine.ts` was written so that `@bbc/tv-lrud-spatial` could drop in behind `Box`/`Placed<T>`. **[R]/[V]**
- **A practitioner point:** focus needs a history stack (memory per page) and a return-to-opener after a
  modal. Our `focus-memory.ts` and arrival rules already encode this. That is the model worth sharing.

**Recommendation:**

- Split the focus **model** from the focus **engine**. The model goes into `app-model`:
  - which containers exist;
  - what each remembers;
  - where focus arrives on a page change;
  - what Back does;
  - focus traps for overlays.
- RN uses the native engine (a) under that model. Each container maps to a `TVFocusGuideView`, and
  arrival maps to `hasTVPreferredFocus` or `requestTVFocus`.
- The web keeps its geometric engine.
- One spec per page, written as a list of D-pad presses and the focus each should reach, runs against
  both: Playwright on the web, Maestro on RN. That shared spec is the drift guard for focus.

**Cheaper alternative:** native focus only, with no shared model. That is fine for the test client's
two pages, but the remembered-focus and arrival rules would then be written twice.

### 4.3 Playback

**Options for Android:**

- (a) **react-native-video 6.20 (Media3)**, with its `RNVExoplayerPlugin`, which has
  `overrideMediaDataSourceFactory` and `onInstanceCreated(player)`. **[V]**
- (b) **expo-video 58.** Its `VideoDataSourceProvider` (PR #54429, a Media3 DataSource per source) was
  opened on 2026-11-27 and is not merged. **[V]**
- (c) **Our own Kotlin Media3 module** with no RN types at its core (D10, D28). It would carry:
  - an `ExoTrackSelection` port of the ABR;
  - a `DataSource` over native libwebrtc;
  - a gain `AudioProcessor`;
  - an offset media source;
  - libass. **[R]**
- (d) An HLS proxy on localhost in the app, fed by a JS WebRTC client. **[I]**

**Evidence:**

- react-native-video 7.0.0-rc.0 (2026-11-30) needs Nitro modules and the New Architecture. 6.20 is
  stable. **[V]**
- The plugin has no track-selector or audio-sink hook, so our ABR and gain cannot ride on option (a)
  unchanged. **[R]**
- react-native-webrtc 155.0.2 still base64-encodes binary data-channel messages on master **[V]**. At
  64 KiB messages and several megabits per second, base64 over the bridge in Hermes is a cost I would
  not put on the media path of a Fire TV stick. **[I]**
- The repository's architecture pieces that fix the shape:
  - `PlaybackSession` now lives in the player (playback-assembled-once, phases 3a to 6).
  - `fetch-loader` sends hls.js loads through `ownMediaLoadsSender()` (D627 §4).
  - The player's own ABR (`abr*.ts`, `link-estimate`, `abr-ceiling`) is plugged into hls.js.

**Recommendation:**

1. **Test client v1:** react-native-video 6.20 over plain HTTP, the core's own origin on the LAN, with
   our ABR off. This proves the shell, sign-in, the D-pad and playback.
2. **Then option (c).** This is October's plan, unchanged. The ABR math stays shared in two ways:
   - Either `player-core` runs in JS and posts its choice to the native module over a narrow
     interface: "here are the estimates, pick a level".
   - Or it is ported once to Kotlin, guarded by a golden-vector test that runs the same input traces
     through both.

   **[I] Prefer the first: one implementation, with JS called a few times a second, not per chunk.**
3. **The API, as opposed to media, over WebRTC:** react-native-webrtc is acceptable for text and the
   small JSON bodies. **[I]**

**Cheaper alternative:** option (d), a localhost proxy. A JS transport serves HLS to
react-native-video on 127.0.0.1, which reuses the whole TypeScript transport. It is cheap to build, but
the base64 bridge cost lands on every media byte. Measure it on the stick before choosing it. It is a
fair stopgap for remote play, not a destination. **[I]**

### 4.4 Routing

- **Web:** keep `router.ts` (567 lines, platform-free) and `navigation.ts` (DOM history glue).
- **RN:** use the same `router.ts` with a tiny stack adapter in place of browser history. Use neither
  expo-router nor React Navigation: either brings a second route model (rule 11). Expo's `with-router-tv`
  template exists, but we do not need it. **[I]**

### 4.5 Storage

`StringStorage` is synchronous, so RN needs synchronous storage.

- **react-native-mmkv 4.3.2** is synchronous and native. **[V] version, [I] fit.**
- **AsyncStorage 3.1** is asynchronous and would force the port to change.

**Recommendation:** MMKV. The cheaper alternative is an in-memory map, persisted on change through
AsyncStorage. It is fine for the test client.

### 4.6 Networking

`expo/fetch` gives a WinterCG `fetch` with streaming, `Headers`, `Response` and `ReadableStream` **[V]**,
so `openapi-fetch` and the HTTP transport should run unchanged **[I]**. Discovery and the relay ladder
stay in core. The `PeerFactory` port is browser `RTCPeerConnection` on the web and react-native-webrtc
(API only) or native code on RN.

### 4.7 Crypto

The SDK needs ECDH P-256, AES-GCM, HMAC-SHA-256, PBKDF2, SHA-256 and an Ed25519 verify. **[V]**

**Options:**

- (a) **react-native-quick-crypto 1.1.10** (2026-11-17). It is native (JSI) and has a `subtle`
  implementation. Its coverage of these algorithms is unverified. **[I]**
- (b) **Pure-JS `@noble/hashes`, `@noble/curves` and `@noble/ciphers`.** These are the same family as
  `@noble/ed25519`, which is already allowed. They need no native code, and the same code would run on
  the web too.
- (c) Keep `crypto.subtle` on the web and use (a) on RN, behind a `Crypto` port.

**Recommendation:** (c), the port, with (b) behind it on RN. It adds no native module and stays in the
dependency family the owner has already accepted. PBKDF2 in pure JS is slow on a stick. **[I] Measure
realm sign-in on the stick.** If it is too slow, (a) replaces (b) behind the same port.

**Separately:** `getRandomValues` must be provided, for example by `expo-crypto`, which is a new
dependency. **[I]**

### 4.8 Styling tokens

- The web has 147 tokens as CSS custom properties, spread over several CSS files. **[V]**
- **Recommendation:** `@orpheum/tokens` holds them as TS data. A script generates the web's
  `:root { --… }` from it, and RN reads the TS directly. A check fails if a CSS file defines a token not
  in the package.
- No NativeWind or Tamagui: each is a second styling system, contrary to rule 11.
- **Cheaper alternative:** copy the tokens by hand into the RN app now and unify them later. That
  begins drift on the first day.

### 4.9 i18n

- i18next 26 and react-i18next 17 run on RN. **[I] They are widely used there; not verified today.**
- The locales (3,963 lines) move to `app-model` or their own package.
- **Recommendation:** share the same JSON and the same keys. Run the existing key check on both apps.

### 4.10 Tests

- **Shared packages:** the SDK's tests already run in Node with no DOM, so keep vitest for every shared
  package. **[V]**
- **RN app:** Jest with `jest-expo` is the safe default. vitest-native supports RN 0.86–0.88 and
  vitest 5, but it is a community plugin.
- **Recommendation:** keep the RN app's own unit tests few. Logic lives in the shared packages and is
  tested there. The RN app gets Maestro flows: D-pad focus specs plus one play flow.
- **Note:** the lock rule ("one test run at a time") must cover Gradle, the emulator and Maestro. That
  is an owner's gate change.

### 4.11 Baseline: New Architecture, Hermes, Expo; Fire OS versus Vega

**Verified facts:**

- react-native-tvos 0.88.1-0 (2026-11-03) has only the New Architecture (from 0.82), Hermes by default,
  Android API 24+ and tvOS 15.1+.
- Expo SDK 58 is on RN 0.88. With SDK 56+, `react-native` is aliased to `npm:react-native-tvos@…`
  through `@react-native-tvos/config-tv`, and `EXPO_TV=1 npx expo prebuild`.
- The Expo TV guide was modified 2026-12-04. It says Dev Client is fully supported on Android TV.
- There is an experimental v0.88.101-tv.0 that makes tvOS a separate platform, and it is not for
  production.

**Recommendation:** Expo SDK 58, react-native-tvos 0.88, New Architecture, Hermes. Use development
builds (prebuild), not Expo Go.

**Fire OS versus Vega:**

- Fire OS is Android: the same APK, adb sideloading, and Media3. **[V] our stick runs Fire OS.**
- Vega is a separate OS:
  - It runs RN 0.83 with Vega SDK 0.24, and Vega 2.0 has been GA since 2026-10-29.
  - It has no sideloading.
  - Its playback is the W3C media API: `HTMLMediaElement` and MSE over GStreamer.
  - Its virtual device runs on a Mac.
  - The devices named as running Vega are the Fire TV Stick 4K Select, the Stick HD, and the Fire TV
    Streaming Media Player.
  - No source shows react-native-video on Vega. **[V]**
- Two points for later:
  - On Vega our **web** player stack (MSE) is closer than the Android one. Vega's WebView also runs on
    Chromium, so the web app in a Vega WebView shell is a cheap Vega route. **[I]**
  - The logic-only packages are what make a Vega RN app possible later, since the views would differ anyway.
- **Recommendation:** Fire OS and Android TV first. For Vega, decide later between a WebView shell
  around the web app and RN views with an MSE player.

---

## 5. Transition steps

Sizes are rough. Each step is one reviewable batch with `make check-pr`. No step changes behaviour, so
each step's guard is the existing tests plus the new import rules.

| # | Step | Size | Drift guard added |
| --- | --- | --- | --- |
| 0 | **Owner gate changes.** New tsconfigs per package, dependency-cruiser rules, eslint `no-restricted-globals` extended (`window`, `document`, `localStorage`, `crypto` in shared packages), `deps/*.allow` entries. | 1 day | the rules themselves |
| 1 | **`@orpheum/core` out of the SDK.** Move the 69 platform-free files; fix the 40 tainted ones by moving types into core and making adapters import core, not the reverse. Introduce the `Crypto`, `Storage`, `PeerFactory`, `SocketFactory` and `Events` ports. The 22 adapter files plus the 17 glue files become `sdk-web`. Behaviour stays the same. | 1–1.5 weeks (≈28k lines moved, ≈2k touched) | core compiles with `lib: ES2023`, no DOM |
| 2 | **`@orpheum/player-core`.** Move the 22 platform-free files, fix 7 tainted (`abr-ceiling`, `abr`, `abr-on-its-way`, `index`…), split `PlaybackSession` at `attach()` into an engine-free state machine and an hls.js binding. | 1 week | no-DOM tsconfig; golden traces for ABR (input → choice) |
| 3 | **`@orpheum/app-model` and `@orpheum/app-hooks` out of `apps/web`.** Move about 118 a-files and 75 b-files (≈20k lines). Fix 96 tainted files, mostly by moving `focus-memory`, arrival and Back rules out of their DOM files into the model. | 2 weeks | app-hooks may import `react` but not `react-dom` (dependency-cruiser); no-DOM tsconfig |
| 4 | **Thin the views.** Move the logic of the 69 `.tsx` files that call the API, plus the effects-heavy views above, into hooks or the model. Do it per area (play, library, settings, together), only where the RN client will need the page soon. | 2–4 weeks, spread out | a lint: `.tsx` may not import `@orpheum/core`'s client directly (calls go through app-hooks) |
| 5 | **Tokens and locales packages,** with the generated CSS. | 2–3 days | the check that CSS tokens equal the package's |
| 6 | **`apps/tv` test client v1** (§6). | 1–1.5 weeks | the RN app typechecks and builds in `make check-pr`; Maestro focus flows run on the emulator |
| 7 | **Native Media3 module** (October's spike steps 2–4): DataSource over libwebrtc, ABR bridge, gain, offset, libass. | 6–10 weeks **[R]** | the same playback report fields from both players; ABR golden traces |

Steps 1–3 can begin before RN exists. They pay off on the web (hindsight items 10–12: sockets tied to
mounts, focus bypassing its helper, page state in four homes). Step 6 can start after step 1, using
core only, if the owner wants proof early.

**Ongoing drift guards:**

1. Shared packages compile with no DOM lib and with `@types/react-native` absent.
2. dependency-cruiser enforces the import table in §3.
3. `apps/tv` typechecks in `make check`. Its APK builds in check-pr or CI, but only when the change
   touches shared code or the app (the build cost is in §6).
4. Shared focus specs run as Playwright on the web and Maestro on the emulator.
5. Shared golden vectors for ABR and the playback report.

---

## 6. The test RN client

### Platform: Android (Android TV and Fire OS)

- **Devices [V], from `orpheum-ops/machines.md`:**
  - The Fire TV stick .150 (AFTSSS, Fire OS, Silk 138) and the Pixel 3a are mine to drive, via adb
    through the NUC7.
  - The Chromecast is a third-generation device (Chrome 90) with no adb, not a Google TV, so it cannot
    run an APK. This corrects the brief.
  - The owner's Fire TV .197 may be used, with care.
- **Build host:** the sandbox has `/dev/kvm`, 12 CPUs, 31 GB of RAM and 509 GB free in the cache.
  The user is in the `docker` group, not `kvm`, so the emulator would run in Docker with
  `--device /dev/kvm`. **[V] hardware, [I] that it works.**
- **iOS and tvOS** need the MacBook, so they come later.

### Toolchain

- Node 24 (as now), Expo SDK 58, `react-native` aliased to `react-native-tvos@0.88.1-0`, and
  `@react-native-tvos/config-tv`.
- JDK 17, Android SDK 36 and NDK, Gradle via the prebuilt `android/` folder.
- The build image is `reactnativecommunity/react-native-android:v22.0` (2026-10-08, 1.85 GB). **[V]**

```
cd web/apps/tv
EXPO_TV=1 npx expo prebuild --clean --platform android
cd android && ./gradlew assembleRelease   # or assembleDebug + Metro for the dev loop
# on the NUC7:
adb connect <stick>:5555 && adb install -r app-release.apk
adb shell am start -n cc.orpheum.tv/.MainActivity
```

### Driving

- **Maestro** sends the Android TV remote keys: `pressKey: Remote Dpad Up/Down/Left/Right/Center`,
  plus media keys, Menu, and `back`. **[V]** Reports say `inputText` is unreliable on TV.
- **The fallback** is `adb shell input keyevent 19/20/21/22/23/4`. It reads state with
  `adb shell uiautomator dump`, which exposes `focused="true"`, and takes `adb exec-out screencap -p` for
  pictures. **[I]**
- **Accessibility labels:** set `testID` and `accessibilityLabel` on focusables, so both routes can
  assert which element holds focus.
- **Maestro** is a JVM tool, about 100 MB. It would be installed on the NUC7 or in the CI image. **[I]**

### Build times and download sizes [I], estimates from similar projects, not measured

| Item | Size or time |
| --- | --- |
| Android build image | 1.85 GB **[V]** |
| Gradle cache after the first build | ≈2–3 GB |
| Android TV system image (API 34 x86_64) | ≈1.5 GB |
| Emulator | ≈300 MB |
| First release build (cold) | 8–15 min on 12 cores |
| Incremental JS-only build in the dev loop | seconds (Metro) |
| Incremental native rebuild | 1–3 min |
| Release APK, one ABI (arm64-v8a or armeabi-v7a) | ≈25–40 MB, more with react-native-video and Media3 |

The Fire TV stick AFTSSS is 32-bit ARM. **[I] Build `armeabi-v7a` as well.**

### CI without a device

- The emulator image is `system-images;android-34;android-tv;x86_64`, run headless with KVM in Docker.
- Install the APK, run the Maestro flows, and point them at a fake core (the `orpheum` binary in test
  mode, as e2e uses now).
- This fits as a check-pr tier, run only when shared packages or `apps/tv` change.
- Playback of real HEVC is not proved on the emulator. That stays a `VQ` item on the stick.

### Scope of v1

1. Start, show the server-address page, and sign in to staging over plain HTTP. Sign-in uses core's
   client and the `Crypto` port. **This proves core runs on Hermes.**
2. List one library: a poster row and a grid, both virtualized with FlatList.
3. Move focus by D-pad, with focus memory per page and Back to the previous page through the shared
   router.
4. Open an item and play it with react-native-video 6.20 over HTTP. Post the playback report through core.
5. Lay out the locales and tokens from the shared packages.

**What v1 proves:**

- core, app-model and app-hooks run unchanged on Hermes.
- The ports are enough.
- The native focus engine fits the shared focus model.
- The build-in-CI drift guard works.

**What v1 does not prove:**

- WebRTC remote play.
- Our ABR on Media3.
- The loudness gain, the sound offset, and ASS subtitles.

Those are step 7.

### New dependencies for v1. All are the owner's decision (rule 3)

| Package | Version (date) | Job | Why not stdlib or an existing package |
| --- | --- | --- | --- |
| `expo` (and its required `expo-*` peers) | 58.1.1 (2026-12-02) | build and runtime baseline | RN needs a toolchain; Expo is the route react-native-tvos recommends |
| `react-native` → `react-native-tvos` | 0.88.1-0 (2026-11-03) | RN with TV focus | the only maintained TV fork |
| `@react-native-tvos/config-tv` | 0.1.7 (2026-09-29) | prebuild plugin for TV | required by the Expo TV route |
| `react-native-video` | 6.20.0 (2026-11-27) | Media3 playback | no player in RN core; v7 needs Nitro |
| `react-native-mmkv` (or AsyncStorage) | 4.3.2 | synchronous storage for `StringStorage` | no storage in RN core |
| `@noble/hashes`, `@noble/curves`, `@noble/ciphers` | current | crypto port on Hermes | no `crypto.subtle` in Hermes; same family as the allowed `@noble/ed25519` |
| `expo-crypto` (or quick-crypto) | 58.x | `getRandomValues` | reported missing on Android Hermes |
| `jest` + `jest-expo` (dev) | — | RN unit tests | vitest has no official RN support |
| Maestro (tool, not npm) | — | drive the D-pad in CI and on devices | adb `keyevent` scripts are the zero-dependency fallback |

**Later, for step 7:**

- `io.github.webrtc-sdk:android`, the LiveKit-maintained libwebrtc builds (latest seen 150.7871.10).
- `androidx.media3:*` 1.11.x.
- Possibly `react-native-webrtc` 155.0.2, for the API only.

**Not recommended:** react-native-web, react-strict-dom, react-tv-space-navigation, Norigin, NativeWind,
Tamagui, expo-router, React Navigation.

---

## 7. Risks and open decisions

Each decision is a question with a recommendation and its cheaper alternative.

1. **Logic only, or shared views?**
   - **Recommend:** logic and hooks shared, views per platform.
   - **Cheaper:** the RN app uses core only for now.
2. **When should the split (steps 1–3) start?** Before the UI settles, or after?
   - **Recommend:** start steps 1–2 now. They do not depend on the UI, and they fix hindsight items
     10–12. Do step 3 after the revamp's current cycle.
   - **Cheaper:** wait until the UI settles, accepting a larger move later.
3. **Should the test client be built now, as a drift guard, or with the RN app proper?**
   - **Recommend:** now, at v1 scope, building in CI. A guard that starts late finds drift already
     there.
   - **Cheaper:** only a no-DOM type check of the shared packages, with no app.
4. **Focus: native engine under a shared model, or a JS engine shared with the web?**
   - **Recommend:** native under a shared model.
   - **Cheaper:** native only, with no shared model.
   - **Risk:** react-native-tvos #1162, focus oscillation on Fire OS, is open. Test it on the stick in v1.
5. **Media over WebRTC on Android: native Kotlin DataSource, or a JS localhost proxy?**
   - **Recommend:** native (D10, D28).
   - **Cheaper:** the proxy, if a measurement on the stick shows base64 throughput is enough for the
     ladder's top rung.
6. **ABR on Android: JS `player-core` driving Media3 through a narrow bridge, or a Kotlin port with
   golden vectors?**
   - **Recommend:** the JS bridge, which keeps one implementation.
   - **Cheaper:** Media3's default ABR in v1 and v2, which loses our ceiling and link-estimate behaviour.
7. **Crypto on Hermes: noble, or quick-crypto?**
   - **Recommend:** the noble family behind a port.
   - **Cheaper:** quick-crypto is less code of ours but adds a native module.
8. **Expo, or bare react-native-tvos?**
   - **Recommend:** Expo 58 with config-tv. This is the route the fork recommends, and prebuild keeps
     `android/` generated.
   - **Cheaper:** none really. Bare RN is more native files to maintain.
9. **Vega: when, and how?**
   - **Recommend:** defer. When it comes, try a Vega WebView shell around the web app first.
   - **Risk:** Amazon's newer sticks ship Vega, so beta testers may own one.
10. **Gate changes.** These are the owner's:
    - dependency-cruiser rules, tsconfigs and eslint globals;
    - a check-pr tier for the RN build and emulator;
    - the test lock covering Gradle, the emulator and Maestro.
11. **Bus factor.** react-native-tvos rests largely on one maintainer at Expo. **[R]**
    - **Mitigation:** keep the native player module free of RN types (D28), so an exit to a
      Compose-for-TV shell stays cheap.

**Risks not covered above:**

- Hermes speed for PBKDF2 and ECDH on a 32-bit stick. **[I]**
- The flat 1,120-file `apps/web/src` makes step 3's moves noisy in review.

---

## 8. Sources

All were checked on 2026-12-08 unless another date is given.

**Repository [V]:**

- `web/packages/{sdk,player}/README.md`
- `web/package.json`, the tsconfigs, `eslint.config.js`, `.dependency-cruiser.cjs`, `vitest.config.ts`
- `docs/contributors/design/research/tv-apps-react-native-2026-10-24.md` **[R]**
- `…/research/architecture-hindsight-2026-12-05.md`
- `…/plans/playback-assembled-once.md`
- D10, D28, D29, D30, D193 §8, D273 §8, D613, D627
- `../orpheum-ops/machines.md`, "Devices for testing"
- `docs/contributors/idiosyncrasies.md`, for the AFTSSS model

**npm registry** (`registry.npmjs.org/<pkg>`; dates from its `time` fields): react-native-tvos,
react-native, react-native-video, expo, expo-video, react-native-webrtc, react-tv-space-navigation,
@noriginmedia/norigin-spatial-navigation, react-strict-dom, react-native-web,
@react-native-tvos/config-tv, react-native-mmkv, react-native-quick-crypto, @bbc/tv-lrud-spatial,
@amazon-devices/react-native-kepler.

**react-native-tvos:**

- README: https://github.com/react-native-tvos/react-native-tvos
- Issues (focus): https://github.com/react-native-tvos/react-native-tvos/issues?q=is%3Aopen+focus (#1162, 2026-09-26)

**Expo:**

- Building for TV (modified 2026-12-04): https://docs.expo.dev/guides/building-for-tv/
- SDK 58 and the native web globals: https://docs.expo.dev/versions/latest/sdk/expo/
- expo-video PR #54429 (opened 2026-11-27, unmerged 2026-12-01): https://github.com/expo/expo/pull/54429

**react-native-video:**

- `RNVExoplayerPlugin.kt` (v6.20.0): https://github.com/TheWidlarzGroup/react-native-video
- 7.0.0-rc.0 (2026-11-30, needs Nitro)

**react-native-webrtc:** `RTCDataChannel.ts` on master (base64 for binary):
https://github.com/react-native-webrtc/react-native-webrtc

**react-tv-space-navigation:** https://github.com/bamlab/react-tv-space-navigation

**Maestro:** `pressKey`: https://docs.maestro.dev/api-reference/commands/presskey

**Amazon and Vega:**

- React Native 0.83 for Vega OS (2026-10-27): https://developer.amazon.com/apps-and-games/blogs/2026/10/react-native-for-vega-os
- Vega WebView apps (0.24 docs): https://developer.amazon.com/docs/vega/0.24/develop-your-app-with-webview.html
- Vega W3C media player: https://developer.amazon.com/docs/vega/0.24/media-player
- Vega get started (2.0): https://developer.amazon.com/docs/vega/2.0/vega-get-started
- Vega 2.0 summary (third party): https://blog.w2bit.com/en/blog/vega-2-fire-tv-react-native-0-83-migration
- "To Share or Not to Share" (Amazon, dev.to, April; the year is not shown)

**Callstack:** the Samsung TV case and its TV guide: https://www.callstack.com/ebooks/the-ultimate-guide-to-react-native-tv-development (vendor claims)

**Media3:** HLS guide (media3 1.11.1): https://developer.android.com/media/media3/exoplayer/hls

**Docker Hub:**

- `reactnativecommunity/react-native-android` v22.0 (2026-10-08)
- `budtmo/docker-android` emulator_14.0 (2026-12-01)

**Community and practitioner sources:**

- Kanopy Labs, the RN TV guide: https://kanopylabs.com/blog/react-native-for-tv-apps-guide
- vitest-native (danfry1)
- The React Strict DOM "gone quiet" discussion (April 2026)
- The Hermes `getRandomValues` report (SDK 58)

These were read in search results, not opened in full **[I]**.
