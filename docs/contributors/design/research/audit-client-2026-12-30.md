> **ABOUTME:** An independent audit, read from the code on 2026-12-30, of the TypeScript client
> (`web/`): whether it can become a React Native client, how well the web-only parts are isolated,
> where UI functionality is still drawn twice, and which bespoke widgets a primitive would absorb.
> A proposal; nothing is built from it.

# An independent audit of the client code, 2026-12-30

- **Status:** Proposal for the owner. Nothing here is decided.
- **Questions (the owner's):** "Is it capable of being converted to react native? Is the
  web-specific stuff sufficiently isolated that we can maintain both web and RN cleanly? Are we
  still duplicating functionality in our UI components like we've discovered many times in the
  past? Are we building lots of bespoke widgets that could be composed of common components if
  we'd just build them?"
- **Method:** Read from the code at the commit "docs(research): an independent audit of the APIs
  and the networking, and the day's spot audit". No app was run and no test was run. Line and
  file counts come from small classifier scripts that sort each non-test, non-generated `.ts` file
  by whether it names a DOM, hls.js or React symbol; a regex classifier over-counts and
  under-counts at the edges, so treat the shares as **estimates (±5 points)**, not measurements.
  Paths are under `web/` unless they start with `docs/` or `scripts/`.
- **Related:** [audit-shared-clients-2026-12-08.md](audit-shared-clients-2026-12-08.md) (it found
  the SDK about 85% portable and the player the least),
  [components-as-views-2026-12-08.md](components-as-views-2026-12-08.md),
  [ui-duplicates-audit-2026-12-23.md](ui-duplicates-audit-2026-12-23.md),
  [widget-scaling-across-devices-2026-12-13.md](widget-scaling-across-devices-2026-12-13.md),
  [ui-widgets-audit-2026-10-27.md](ui-widgets-audit-2026-10-27.md). The governing decisions are
  [D10](../../decisions/working-notes.md) (a React Native shell), [D28](../../decisions/working-notes.md)
  (keep the exit from React Native cheap), [D193](../../decisions/working-notes.md),
  [D538](../../decisions/working-notes.md) (one standard, one set of parts) and
  [D584](../../decisions/working-notes.md) (native apps start when the owner says the web client
  has settled).

## Short answers

1. **Convertible to React Native: yes for the logic, no for the views, and the player is the
   hard part.** The SDK is close to wholly portable. About a quarter of the app's behaviour code
   carries over unchanged and another seventh behind adapters; every view, every CSS rule and
   most of the player is rewritten. That is the expected shape for a React web app, and better
   than most: the ports already exist where they matter least to get wrong (network, storage,
   WebRTC, navigation, Cast), and are missing where they matter most (the video element).
2. **Isolated enough to keep both: not yet.** The package boundaries are clean and gated. Inside
   `apps/web` the `HTMLVideoElement` travels through 90 files, styling and form-factor layout live
   in CSS selectors, and 152 hooks sit inside view files. Each is fixable without a rewrite; none
   is fixed.
3. **Duplicated functionality: much less than before.** The 2026-12-23 audit's guest-player
   duplicates are gone. What remains is smaller: the transport buttons drawn twice (the bar and
   the remote pad), a hand-rolled "dismissed once" notice state, byte-identical card CSS, and a
   hand-rolled stepper.
4. **Bespoke widgets: fewer than feared at the widget level, many at the layout level.** Menus,
   dialogs, notes, switches and fields are shared and well used. There is no Card, no list-row
   and no typed Button primitive, so each page draws its own surfaces and rows in CSS.

## Ranked findings

Impact is to the owner's two goals: a native client later, and one way to do each job now.
Effort: S under a day, M a few days, L a week or more. Risk is of regressions on the devices.

| Rank | Finding | Section | Impact | Effort | Risk |
| --- | --- | --- | --- | --- | --- |
| 1 | The player and app are bound to `HTMLVideoElement`; the SDK's `MediaElement` port goes unused by the player | §1.3 | High | L | Medium |
| 2 | Media over WebRTC depends on a service worker intercepting browser loads; a native player cannot use it | §1.4 | High (native only) | L | High |
| 3 | Design tokens and form-factor layout exist only as CSS | §2.3 | High (native only) | M | Low |
| 4 | 152 hooks are defined inside `.tsx` view files | §2.1 | Medium | M | Low |
| 5 | No Card, list-row or typed Button primitive; each page styles its own | §4 | Medium | M | Low |
| 6 | Play/Pause, Step and Previous/Next drawn twice (bar and pad) | §3.1 | Medium | S | Low |
| 7 | `browserStorage()` called directly from 21 files, not through `Services` | §1.3 | Medium (native only) | S | Low |
| 8 | "Dismissed once" notice state hand-rolled per note | §3.3 | Low | S | Low |
| 9 | Magnification hand-rolls a stepper; raw checkboxes beside `Checkbox` | §3.4, §4 | Low | S | Low |
| 10 | The cast receiver's strings are English in code | §1.5 | Low | S | Low |
| 11 | Two vocabularies for the player's controls | §3.2 | Low | S | Low |

## What is good

Said first, because most of it is the reason a native client is feasible at all.

- **The SDK is a real platform-free core.** `packages/sdk/README.md` names no DOM type; the SDK
  compiles without the DOM library, and browser adapters live in `@orpheum/sdk-web`, reached
  through ports (`NewPeer`, `page`, `MediaElement`, `VoiceMicrophone`, `StringStorage`,
  `runtimeGlobal`). `web/.dependency-cruiser.cjs` enforces it (`sdk-not-to-sdk-web`,
  `sdk-not-to-react-or-player`), along with `behaviour-not-to-view`, `app-not-to-other-app` and
  `package-not-to-app`. This is the single most valuable property for React Native, and it is
  gated rather than hoped for.
- **Views are views.** `web/eslint.views.config.js` bans effects, listeners, page globals,
  storage, timers, refs, measurement and server calls in `apps/**/*.tsx`, and
  `scripts/views.allow` is empty: every view complies. A React Native view layer can take the
  same behaviour hooks.
- **Small dependency surface.** `apps/web` depends on `react`, `react-dom`, `i18next`,
  `react-i18next` and `qrcode-generator`; no router, UI kit or state library. All of them, bar
  `react-dom`, run on React Native. `react-dom` itself is imported in 4 files (`createPortal` in
  `debug-tools.tsx:16`, `together-over-the-film.tsx:9`, `reopening-note.tsx:7`; `flushSync` in
  `use-pages.ts:5`).
- **hls.js is confined to the player** (0 imports in `apps/web`), and loaded only by a page that
  plays (`packages/player/README.md`).
- **Seams already in place:** `Services` (`apps/web/src/services.ts:59`) is a DI container;
  `Navigation` (`apps/web/src/navigation.ts:13`) is a typed route interface, and `pushState`
  appears only in `navigation.ts`, `navigation-held-entries.ts` and `client-origin-run.ts`;
  `PlayerSource` and `PlaybackTarget` (`apps/web/src/playback-target.ts:16`, `:61`) make the
  controls indifferent to whether the film plays here or on a castee; `cast-sdk.ts` is a narrow
  adapter used by 3 files; `RTCPeerConnection` is constructed only in `sdk-web` and two app
  files; `control-set.ts` is the one decider of which playback controls show, with three views of
  it.
- **Focus is one engine.** `apps/web/src/focus-engine.ts` (627 lines) is a geometric
  spatial-navigation engine behind a narrow `Box`/`Placed<T>` interface; input is normalised to
  commands in `input-buttons.ts` and `input-commands.ts` ("Pages hear commands and releases,
  never keys", `input-commands.ts:1-9`). Pages never parse keys.
- **Menus and dialogs are composed, not bespoke.** `list-box.tsx` exports `ListBox` (`:76`),
  `ListOption` (`:107`), `ListEntry` (`:170`), `ListNote` (`:195`), `ListSubmenu` (`:231`) and
  `PickerScreen` (`:291`); the player's menus, the cast remote's choices and the sound menu share
  `SoundMenuOf`, `VolumeEntries` and `ChoicesSubmenu`. Only `modal-dialog` and `popover` render a
  `<dialog>`. Live regions go through `StatusNote` (122 uses in 83 files).
- **The 2026-12-23 duplicates are resolved:** `GuestTopBar` (`together-guest-controls.tsx:21`) is
  now a visually hidden heading, `ByLinkPanel` and `GuestsCastEntry` are gone, `GuestsUpNext`
  (`together-guest-controls.tsx:101`) adapts `TargetUpNext`, and `PlayersOffers`
  (`up-next.tsx:351`) goes through the shared `SkipOrUpNext`.
- **The cast receiver shares rules, not code paths:** its up-next timing comes from the SDK
  (`packages/sdk/src/up-next-lead.ts:65`, `creditsStartOf`).

## 1. Is it capable of being converted to React Native?

### 1.1 Size and shape

Non-test lines, generated code excluded, 2026-12-30:

| Package | Files | Lines |
| --- | --- | --- |
| `packages/sdk` | 124 | 23.2k |
| `packages/sdk-web` | 15 | 3.2k |
| `packages/player` | 110 | 24.0k |
| `apps/web` | 951 | 135.8k |
| `apps/cast-receiver` | 21 | 4.1k |

`apps/web/src` is one flat directory: 359 view `.tsx` files, about 528 `.ts` files and 124 CSS
files of about 10k lines.

### 1.2 What carries over, what needs an adapter, what is rewritten

| Package | Unchanged | Adapter | Rewrite |
| --- | --- | --- | --- |
| `sdk` | ~100% (its DOM-looking matches are false positives; it has no DOM library) | | |
| `sdk-web` | ~10% | | ~90%: it is the browser adapter, replaced by an `sdk-native` |
| `player` | ~20% (decision logic, ~5k lines) | | ~80%: hls.js, MSE, captions, the video element |
| `apps/web` behaviour (`.ts`) | ~32k lines: DOM-free logic and React-only hooks | ~19k: video, storage, lifecycle, location, Cast, WebRTC | ~14k: focus, pointer, measurement, service worker |
| `apps/web` views and CSS | | | 57k of `.tsx` and 10k of CSS |
| `apps/cast-receiver` | | | stays web: a Cast receiver is a web page |

Of `apps/web` as a whole, roughly a quarter carries over unchanged, a seventh behind adapters,
and the remainder (views, CSS, input and layout behaviour) is rewritten. With the SDK and the
player's logic, about 55k lines of a 190k-line client carry over as they are.

The DOM-touching `.ts` files of `apps/web`, by their first web dependency:

| Dependency | Files | Lines | Disposition |
| --- | --- | --- | --- |
| The video element | 66 | 10.0k | Adapter, once a port exists (§1.3) |
| Focus and keys | 42 | 8.7k | Rewrite against the native focus system |
| Location and history | 12 | 4.1k | Adapter: `Navigation` already is one |
| Page lifecycle (visibility, fullscreen, unload) | 12 | 2.4k | Adapter: `AppState` and orientation |
| Layout and measurement | 17 | 2.2k | Rewrite: `onLayout` replaces `getBoundingClientRect` |
| Generic DOM | 19 | 2.0k | Mostly rewrite |
| Pointer | 13 | 1.9k | Rewrite: the gesture system |
| Storage | 7 | 1.5k | Adapter (§1.3) |
| Service worker | 4 | 1.4k | Rewrite or drop (§1.4) |
| Canvas | 2 | 0.2k | Rewrite |
| Other | 25 | 5.6k | Mixed |

### 1.3 The web-only dependencies, where they live, and whether a port covers them

| Dependency | Where | Behind a port? |
| --- | --- | --- |
| `HTMLVideoElement` and MSE | `packages/player/src/playback-session.ts:65,155,200,223,523,553`; `chunked.ts:718` (`playChunked(video: HTMLVideoElement, …)`); `stalls.ts:28`; `report.ts:227`; in `apps/web`, 90 files, 25 of them views (most in `film-stage-video.ts`, `play-handover.ts`, `play-video.ts`, `video-standing.ts`, `play.tsx`, `player-commands.ts`) | **No.** `packages/sdk/src/media-element.ts:17` defines a `MediaElement` port, but the player does not take it and only 11 app files do. `together-guest-controls.tsx:131` passes the raw element into a hook |
| hls.js | the player, 30 files | Yes, by package boundary; but the boundary hands out the element |
| Captions and subtitles (`page-caption*`, karaoke, jassub) | the player | No; web-only by nature. A native player renders its own text tracks; ASS styling would need a native renderer or burn-in |
| Service worker | `client-origin-run.ts`, `kept-path.ts`, `screen-code-load.ts`, `loader-start.ts`, `client-start.ts`, `worker-bypassed-note.ts`; `sdk-web` `page-build.ts`, `rtc-media.ts`, `worker-control.ts` | Partly: in `sdk-web`. §1.4 |
| `localStorage` | `apps/web/src/browser-storage.ts:58` (`browserStorage()`), called directly from 21 files; `client-start.ts:252,265,312-313` hands storages to `createSession` | Half: the SDK takes `StringStorage`, the app's own reads do not go through `Services`. The port is synchronous, so React Native needs MMKV, not AsyncStorage |
| WebRTC | `sdk-web` (`browser-peer.ts`, `together-voice-browser.ts`, `rtc-loopback.ts`, `device-report.ts`); `apps/web` `together-ice.ts`, `has-microphone.ts` | Yes: `packages/sdk/src/rtc-types.ts` ports; `react-native-webrtc` implements the same surface |
| Cast sender | `apps/web/src/cast-sdk.ts`, 3 users | Yes, narrow. The native Cast SDKs differ in shape; the adapter is rewritten, its users are not |
| Focus and keys | `focus-engine.ts`, `input-commands.ts`, `input-buttons.ts`, `focus-memory.ts`, `focus-own-arrows.ts`, `key-listening.ts`; 13 `.ts` files add `keydown` listeners | The command layer is a port in all but name; the engine is DOM-bound (§2.4) |
| Location and history | `navigation.ts`, `navigation-held-entries.ts`, `client-origin-run.ts` | Yes: `Navigation` |
| Portals and `flushSync` | 4 files (above) | No, but small |
| CSS and tokens | `tokens.css`, 124 CSS files | No (§2.3) |

### 1.4 The largest native risk: media over WebRTC

`packages/sdk-web/src/rtc-media.ts:1-30` explains the design: loads the browser makes itself
(images, video bytes, hls.js chunks, subtitles) cannot be told to use a data channel, so a service
worker intercepts them and relays them through the page's transport (`:730`,
`navigator.serviceWorker`). A native player (ExoPlayer, AVPlayer, through `react-native-video` or
a native module) fetches over HTTP and has no service worker. A native client reaching a server
only over WebRTC needs either a loopback HTTP server in the app relaying to the data channel, or
a native data-source plug-in per platform (ExoPlayer's `DataSource`, AVPlayer's
`AVAssetResourceLoaderDelegate`). Both are native code, outside JavaScript, and neither is
designed. Clients that reach the server directly over HTTP are unaffected.

**Recommendation (f):** before native work starts, write the plan for media over WebRTC on
native, choosing between the loopback proxy and per-platform data sources. Effort L, risk high;
it is the one item here that could change the native client's scope.

### 1.5 The cast receiver

It stays a web page, which is right: a Cast receiver is one. Its strings are English in code
(`apps/cast-receiver/src/up-next.ts`, `upNextLines`: "Up next: …", "Choose it on your phone or
computer"), and it builds its DOM by hand (11 `createElement`/`innerHTML`/`textContent` uses).
**Recommendation (j):** give it the app's i18next catalogue for its handful of strings. Effort S.

### 1.6 Seams that exist and seams that are missing

Exist: the SDK's ports, `Services`, `Navigation`, `PlayerSource`/`PlaybackTarget`, `cast-sdk.ts`,
the command layer, `control-set.ts`, the views gate.

Missing:

- **A playback-engine port.** **Recommendation (a):** the player takes a `PlaybackEngine` (or the
  existing `MediaElement`, widened to what `PlaybackSession` needs) instead of `HTMLVideoElement`;
  `apps/web` passes the session or the port, never the element, outside one adapter file. Effort
  L, risk medium: the play path's device behaviour (VQ items on the TVs) rests on the element's
  event order. Do it a caller at a time, the player first.
- **Storage through `Services`.** **Recommendation (b):** `Services.storage: StringStorage`, and
  the 21 direct callers take it from there. Effort S, risk low.
- **Tokens and form factor as data** (§2.3).

## 2. Is the web-specific code isolated enough to keep web and native both?

### 2.1 Behaviour and views

The rule holds at the gate (§What is good), but the split is by file kind, not by file: 152
hooks are defined inside `.tsx` files, against 715 in `.ts` files (`up-next.tsx` alone has 7).
They pass the views lint because they call only other hooks, but a native view layer cannot
import a `.tsx` that also renders DOM. **Recommendation (e):** move every exported or
non-trivial hook out of `.tsx` into a sibling `.ts`, and add the rule to the views lint so it
stays. Effort M (mechanical), risk low.

Several views are large enough that their logic is probably mixed with drawing: `play.tsx` (704
lines), `play-group-film.tsx` (568), `up-next.tsx` (519), `film-player.tsx` (463),
`cast-remote-choices.tsx` (459). Splitting them follows from (e).

### 2.2 One codebase, not a fork

Share the SDK, the player's decision logic and the app's behaviour hooks; write native views.
Do not adopt `react-native-web` to share views: the web views are built on semantic HTML, CSS
`:has()` and the platform's focus, and rewriting them onto React Native primitives would cost the
web client its accessibility and its TV performance (the Fire TV `<button>` cost behind
`button-by-role.tsx:20`) for a share of views that a TV-first native layout would not want
anyway. This agrees with
[audit-shared-clients-2026-12-08.md](audit-shared-clients-2026-12-08.md). The prerequisite is a
workspace package for the shared app behaviour (today it is inside `apps/web/src`, and
`app-not-to-other-app` forbids a second app importing it): **move the DOM-free behaviour into a
`packages/app-core`** once (a) and (e) are done. Effort M.

### 2.3 Styling and form factor

- `apps/web/src/tokens.css` holds 161 custom properties (colour, space, duration, layer, font
  size, radius, size, easing); `colour-tokens.test.ts` keeps colours there. Outside `base.css`
  there are 1780 `var(--…)` uses, but also 49 hex colours, 23 `rgb()`, 213 `px` and 279 `rem`
  literals. React Native cannot read CSS.
- Form factor is decided in TypeScript (`device-on-root.ts:44` `useDeviceForm()`,
  `navigation-places.ts:17` `NavigationForm = "rail" | "tabs" | "television"`) but laid out in
  CSS: `[data-input]` 49 times, `[data-form]` 32 times, `:has(` 46 times. That layout knowledge
  is lost on native.

**Recommendation (c):** a `tokens.ts` the build turns into `tokens.css` (one source; the test
then checks the generated file), so a native theme reads the same values. Effort M, risk low.
**Recommendation (d):** where a `[data-form]` or `[data-input]` selector changes structure rather
than spacing (which controls show, rail or tabs), move the choice into the behaviour hook as a
value the view reads. Effort M, risk low. Leave spacing-only variants in CSS.

### 2.4 TV and remote focus

The command layer (`input-commands.ts`) is the right seam: a native driver posts the same
commands from `react-native-tvos`'s remote events. The focus engine is not portable: it measures
the DOM and moves DOM focus. On Android TV and tvOS the platform's focus engine moves focus, and
an app steers it (`nextFocus*`, `TVFocusGuideView`) rather than computing it. Expect to rewrite
the 42 focus files' behaviour (8.7k lines) rather than adapt it, and keep `focus-memory.ts`'s
rules (what regains focus after a dialog or a page change) as the specification the native one
must meet. Commands dispatched as DOM `CustomEvent`s (`input-commands.ts:61`, `:92`) are a web
transport; a native one would need an emitter with the same "offer to what has focus first"
semantics.

## 3. Duplicated UI functionality

What `dupl` misses is the duplication of shape: two components with the same job and
different names, props and CSS. The cases found:

### 3.1 The transport buttons, drawn twice (rank 6)

- `apps/web/src/remote-pad.tsx:221-260` (`PlayRow`, with `PadButton` at `:315`) and
  `apps/web/src/player-controls.tsx:262-305` (`PlayButton`, `StepButton`) both draw
  Play/Pause and the ±step buttons for a `PlayerSource`.
- `remote-pad.tsx:184-218` (`MovesRow`) and `player-controls.tsx:319` onward
  (`SequenceMoveButton`) both draw Previous and Next.
- They already share `seekStepped` (`player-controls.tsx:311`) and `PlayerSource`, but have
  drifted: the bar disables on `!source.isReady`; the pad passes `isUnavailable={isDisabled}` and
  its own sizes (`"pad"`, `"padPlay"`).

**Merge:** one module exporting `PlayPauseButton`, `StepButton` and `MoveButton`, each taking a
`size` and the same unavailability rule; the bar and the pad compose them. Effort S, risk low.

### 3.2 Two vocabularies for the controls (rank 11)

`control-set.ts:16` `Control` and `player-control.ts:11` `PlayerControl` name overlapping sets
(`"play"` and `"steps"` against `play`, `seekBack`, `seekForward`), translated by `barControlsOf`
(`control-set.ts:154`). **Merge:** the bar takes `Control` directly. Effort S.

### 3.3 "Dismissed once" notes (rank 8)

`local-network-note.tsx` and `plain-http-note.tsx` each read a key
(`"orpheum.localNetwork.isNoteDismissed"`, `"orpheum.plainHttp.isNoteDismissed"`) with
`useState(() => browserStorage().getItem(key) === "1")` and write `"1"` on dismiss; the same
pattern recurs in `debug-tools.tsx:29,49` and `watching.ts:155`. `security-update-note.tsx`
snoozes instead. **Merge (i):** `useDismissed(key)` (and `useSnoozed(key, ms)` beside it) in one
`.ts`, over `Services.storage` once (b) lands. Effort S, risk low.

### 3.4 Smaller cases

- **A hand-rolled stepper:** `magnification-setting.tsx:16` defines a local `Step` over
  `ButtonByRole` and lays out −, + and "default" in a `Cluster` (`:49`), while `Stepper` serves
  five other settings. Use `Stepper`. Effort S.
- **The "told" live region by class, not component:** `file-picker.tsx:77` and
  `library-folders-view.tsx:121` both render `<output className="file-picker__told"
  aria-live="polite">`. Use `StatusNote`, or name the shared part. Effort S.
- **Byte-identical card CSS:** `jobs.css:11-23` (`.jobs__job`) and `failed-files.css:11-23`
  (`.failed-files__file`). See §4.
- **The together-viewer frame:** `together-viewer.css` still styles a frame beside `.play`
  (`play-group.tsx`, `play-group-film.tsx`, `together-viewer-tap.tsx`,
  `together-viewer-outside.tsx`). Whether the two frames still diverge needs a look on a device;
  **UNVERIFIED** here.

Not duplicates, though they look it: the `*-code.tsx` files (`now-playing-code`,
`player-hand-over-code`, `start-dialog-code` and the rest) are lazy code-split boundaries.

## 4. Bespoke widgets and the primitives that would absorb them

### 4.1 Primitives in use

Uses in views, tests and the UI gallery excluded, 2026-12-30:

| Primitive | Uses (files) |
| --- | --- |
| `StatusNote` | 122 (83) |
| `ConfirmButton` | 34 (26) |
| `ModalDialog` | 31 (27) |
| `ButtonByRole` | 25 (16) |
| `IconButton` | 21 (17) |
| `SubmitButton`, `TextField`, `BusyGroup` | 15 to 17 each |
| `CopyButton`, `PasswordField`, `Pill`, `Switch`, `Section` | 10 to 11 each |
| `FormRow`, `ListOption`, `WarningSign`, `Field`, `SettingLine`, `CentreNote` | 6 to 8 each |
| `Stepper`, `ActionRow`, `Popover`, `GridList`, `ListEntry`, `Spinner` | 4 to 5 each |
| `Checkbox`, `ListBox`, `ListChips`, `NoticeNote`, `FoldedText`, `RadioRows`, `PickerScreen`, `ListNote` | 1 each |

The dialog, menu, note and form primitives are the backbone and are used. The weak ones:

- **`Checkbox` has one user** while 7 other files render `type="checkbox"` themselves
  (`create-library.tsx:389`, `debug-tools.tsx:168,200`, `confirm-button.tsx:162`,
  `library-offer.tsx:165`, `roles-section.tsx:143`, `system-problem-reports.tsx:199`).
- **`<button>` is the button primitive.** 170 raw `<button>`s in 98 files; 132 carry no class
  and take their look from `base.css:87-106`; variants are class strings (`button.main` at
  `base.css:143`, `.quiet`, `.irreversible` at `:249`, `:255`). This works on the web and
  is why the button count looks bespoke when it mostly is not, but it gives a native port no
  `variant` to map, and a misspelt class fails silently.
- **No Card or Surface.** `jobs.css:11-23` and `failed-files.css:11-23` are identical; near
  copies with different padding are `libraries.css:14` (`.libraries__library`),
  `libraries.css:64` (`.library__folder`), `title.css:23` (`.title__file`), `series.css:18`
  (`.series__episode`), `cast-hand-over-note.css:5`, `banner.css:12`,
  `credentials-form.css:24` and `qr-code.css:6`. 26 CSS files use the card radius.
- **No list row.** Lists of records are drawn per page: `your-devices`, `jobs`, `failed-files`,
  `local-devices-list`, `attention-list`, `library-rows`, `users`, with row classes
  `.local-devices__row`, `.libraries-list__row`, `.your-libraries__row`, `.listed-pages__row`,
  `.home__row`, `.file-picker__row`, `.navigation__row`; 70 `<ul>`s in 55 files, and 22 CSS
  files reset `list-style`. `GridList` exists and is used by 5 pages; the others do not use it.

### 4.2 Proposed primitive set

Existing and kept: `ModalDialog`, `Popover`, the `ListBox` family, `DropDown`, `StatusNote`,
`Switch`, `Checkbox`, `Field`/`TextField`/`PasswordField`, `Stepper`, `SettingLine`,
`ConfirmButton`, `IconButton`, `Spinner`.

To add, each with one web view and, later, one native view:

| Primitive | Replaces | Effort |
| --- | --- | --- |
| `Button` with a typed `variant` (`"main" \| "plain" \| "quiet" \| "irreversible"`) and `ButtonByRole`'s TV rule inside it | raw `<button className="main">` and its siblings | M |
| `Card` (or `Surface`) with a `padding` of `"compact" \| "normal"` | the card rules above | S |
| `RecordList` and `RecordRow` (title, detail, actions) | the per-page lists, or widen `GridList` to them | M |
| `useDismissed`/`useSnoozed` with a `DismissibleNote` | §3.3 | S |
| The transport buttons | §3.1 | S |

Each new primitive is worth it only if the pages move to it in the same change; a third way to
draw a card is worse than two (AGENTS.md rule 11). The UI gallery (`ui-gallery.css`) is where
each should appear first.

## Recommendations, in order

| Order | Recommendation | Effort | Risk |
| --- | --- | --- | --- |
| 1 | (g) Merge the transport buttons | S | Low |
| 2 | (i) `useDismissed`, (b) storage through `Services`, the stepper and checkbox cases | S | Low |
| 3 | (h) `Card`, then `RecordRow`, then the typed `Button`, each with its pages moved | M | Low |
| 4 | (e) Hooks out of `.tsx`, with a lint to keep them out | M | Low |
| 5 | (c) Tokens as TypeScript generating the CSS; (d) structural form-factor choices into hooks | M | Low |
| 6 | (a) A playback-engine port for the player and the app | L | Medium |
| 7 | (f) A plan for media over WebRTC on native | L | High |
| 8 | (j) The cast receiver's strings into i18next | S | Low |

1 to 4 pay off on the web now, whether or not a native client is built. 5 to 7 are native
preparation; under [D584](../../decisions/working-notes.md) they wait for the owner's word, but
(a) and (f) are the ones to start thinking about first, because they decide the native client's
size.

## Not tried

- No app was run on any device; nothing here was measured on a TV, a phone or a browser.
- No React Native code was written or built; portability is judged from imports and symbols,
  not from compiling against `react-native-tvos`.
- The line shares come from regex classifiers; a file that names a DOM symbol only in a type or
  a comment is counted as DOM-touching.
- The player's decision logic (~5k lines) was sized, not read file by file.
- Accessibility of the web views and the CSS's correctness on each form factor were not audited.
- The together-viewer frame's divergence (§3.4) was not checked on a device.
