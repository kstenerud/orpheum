> **ABOUTME:** The web half of the architecture audit of 2026-12-05: the packages' boundaries and the
> places where the client works around an earlier choice, by file and line.

# Architecture audit: `web/packages/sdk`, `web/packages/player`, `web/apps/web`, `web/apps/cast-receiver`

- **Status:** Merged into [architecture-audit-2026-12-05.md](architecture-audit-2026-12-05.md), which [D636](../../decisions/working-notes.md#d636--the-architecture-audits-design-items-what-is-mended-and-in-what-order) decides on.

Nothing was edited and no tests or network calls were run. I did not read `node_modules`. Media appears by id only, and no secrets are printed. Decisions are cited by id and commits by subject.

## A. Where the architecture holds

- **The network boundary is enforced.** Only the sdk touches the network.
  - `no-restricted-globals` enforces this (web/eslint.config.js:89, 271-278).
  - So do the dependency-cruiser rules `sdk-not-to-react-or-player`, `package-not-to-app` and `app-not-to-other-app`.
  - In 400 commits I found no fix that bypasses the rule.
- **Services are injected.** `services.tsx` has 21 fields and is used from 141 files. Tests swap one object (`test-services.tsx`) instead of mocking modules.
- **Reads and writes go through one path each.** Reads use `useResource` (use-resource.ts, 54 files, with the tab cache of D476/D478). Writes use `useRequest` (50 files). Pages use `use-pages`.
- **Strings go through one gate.** They pass lint (eslint.config.js:109-118) and a catalogue split by area that loads on demand. locales/catalogue.test.ts:38-56 checks each key against the words its file imports. The cast receiver is the one exception (B1).
- **Menus are one family.** Popover, ListBox, ModalDialog and DropDown cover them, and the fixes land in one place.
- **Browser storage is centralised** in browser-storage.ts. The owned-key list in client-keys.ts is guarded by client-keys.test.ts.
- **One playback target serves the controls.** `PlaybackTarget` and `PlayerSource` (playback-target.ts, 13 files, D555 §8) put the local video and the castee behind the same controls. This is the right seam, and B2 should build on it.
- **Cross-language rules share golden vectors** for compat, key encoding and realm (sdk compat.test.ts, key-encoding.test.ts). B9 is the exception.
- **Pull-not-push holds for page state (D325).**

## B. Workarounds for an earlier wrong choice (ranked by maintenance cost)

### B1. Playback is put together three times, and the domain calls live in the apps

1. **Statement.** The Play page, the browser receiver and the Google Cast receiver (including its guest part) each wire playback themselves. Shared parts exist, but report sending, retry rules, up-next, cast play/accept and failure reports are each written twice and have drifted.
2. **Original choice.** The sdk was scoped as transport plus a typed client, not domain operations; I found no decision for that. D555 §3 later said that "a browser receiver and the Google Cast receiver share the playing code with the Play page". The owner is quoted there as worried about "independent code paths".
3. **Evidence.**
   - apps/web/src/play-state.ts:56-82 is `sendReport`. It keeps a sequence number in a module-level Map (:105-115), reads `stop` and `lowerQuality` from the answer, and decides retries with `mayPass` (apps/web/src/reopen.ts:26-45).
   - apps/cast-receiver/src/play-reports.ts:34-57 is a second `sendReport`. It decides by HTTP status (`isRefusedForGood`) and ignores the answer.
   - packages/sdk/src/rtc-reopen.ts:112 is a third `isRefusedForGood`.
   - apps/cast-receiver/src/device.ts:300 and :386 call the cast routes. apps/web/src/cast.ts:159 and :170 call the same routes.
   - apps/cast-receiver/src/up-next.ts:31-39 hand-copies the English catalogue strings ("Episode", "Season").
   - apps/cast-receiver/src/sound-panel.ts re-derives track choice that apps/web/src/ladder-sound.ts already does.
   - Count of API call sites: apps/web 216 in 98 files, receiver 6, sdk 5.
4. **Cost today.**
   - The receiver README says it "does not yet move to the lower quality".
   - The guest part (guest-part.ts) has no play reports, no subtitles and no stall reports.
   - Commits that exist only to restore parity:
     - "fix(cast-receiver): the Google Cast receiver reports the playback it plays"
     - "fix(cast-receiver): a Chromecast names subtitle tracks as the player does"
     - "fix(cast-receiver): a Chromecast lets go of its film's playback as the film goes, as the Play page does"
     - "fix(web): one failureText tells a failure, and a cast receiver's notes carry the API problem's code"
   - Fix counts: 87 in cast files and 80 in sdk together files.
5. **Corrected design.** Add a framework-free sdk `playback` module that owns the session for one played file: requesting playback, reports with sequence numbers and answers, the retry rule, stall reports, up-next, and track choice. The Play page, the browser receiver and the Google Cast receiver become thin views over it. The receiver's strings come from the same catalogue.
6. **Size and risk.** L. Risk is medium to high, because the Chromecast runs Chromium 90 and is checked on the device.
7. **Confidence.** High. I read the duplicated functions and the README gaps. "Drift will continue" is my inference.

### B2. Who paused, and why, is worked out from the video element

1. **Statement.** There is no player controller holding what playback should do (play or pause, the position, and the reason). The code reads `.paused` and attributes each pause through timed "own move" marks.
2. **Original choice.** No decision found. The start gate and the leader/follower model grew over D246's 11 revisions.
3. **Evidence.**
   - packages/sdk/src/together-follow.ts: `isOwnPause` and `ownMarkLastsMs`, 11 uses.
   - together-own-moves.ts (7 uses), together-leader.ts (6) and together-follow-correction.ts (6).
   - apps/web/src/play.tsx:420-440, `usePersonsPause`, with the comment "A video still loading reads paused…".
   - Direct `.paused` reads: 22 in web, 18 in the sdk, 17 in the player.
4. **Cost today.** At least eight fixes over the same ambiguity:
   - "a cast keeps the caster's own pause, not a video still loading"
   - "a Watch Together session's first film plays, its pause its start gate's, not a person's"
   - "a Watch Together session started over a paused film stays paused"
   - "a host's play no longer pauses itself"
   - "a film whose load failed shows ▶, not Pause, whatever its start gate still holds"
   - "a cast's remote shows Pause through a seek, and a pause pressed then lands paused"
   - "fix(sdk): a guest's film ending pauses no one; only the host's end pauses the group"
5. **Corrected design.** Add an explicit controller, a state machine or reducer in the player package, holding `{wanted: playing|paused, cause: person|gate|load|remote|end, atMs}`. Only the controller drives the video element, and media events only report back what the element did. Attribution then becomes a field, not a race against a timer.
6. **Size and risk.** L. High risk: it touches follow/lead, the start gate and casting.
7. **Confidence.** High that the pattern exists and keeps costing fixes. The shape of the fix is my inference.

### B3. Cast credentials are issued at every hand-over and echoed back by the client

1. **Statement.** The client keeps one credential per cast and sends them all back on every request in the `Orpheum-Cast-Memberships` header. The server used to issue a new credential at every hand-over.
2. **Original choice.** D434 and D465 (a guest receiver is refused the person's routes, D465 §2).
3. **Evidence.**
   - apps/web/src/cast.ts:28-58 builds the header.
   - apps/web/src/together-storage.ts:147-210 keeps the credentials in tab storage.
   - internal/core/api/cast_memberships.go:15 and :25 read them on the server.
   - apps/web/src/cast-remote-keep.ts:31-43 decides who keeps the sound and subtitle choices by receiver kind.
4. **Cost today.**
   - agent-failures A112: a Chromecast went black for 5 s, and three tests pinned the wrong behaviour.
   - Three same-week fixes:
     - "fix(core): a cast's remote keeps its credential while its cast stays in its session"
     - "fix(core): a receiver keeps its credential while its cast stays in its session"
     - "fix(core): a receiver is handed the session its cast is in…"
   - The first of these commits says each page load minted another credential and pushed the oldest out of the eight a cast keeps.
5. **Corrected design.** Give each cast one stable credential held on the server's side, bound to the sender's device credential. The client should not carry a bag of credentials. The rule for who keeps choices should follow from rights, not from receiver kind.
6. **Size and risk.** M. Medium risk: the server and both clients change.
7. **Confidence.** Medium to high. I read the client code and the commits; the server side I only skimmed.

### B4. Connection lifetimes are tied to React mounts, and two socket clients each write their own reconnect loop

1. **Statement.** Sockets live inside components and routes. Remounts drop or duplicate them. live-connection and together-connection each implement reconnecting.
2. **Original choice.** No decision found.
3. **Evidence.**
   - packages/sdk/src/live-connection.ts (637 lines) has its own `#reconnectLater`.
   - packages/sdk/src/together-connection.ts:718 has another `#reconnectLater`.
   - The two share only `ShownCheck`, `whenPageChanges` and `nextReconnect`.
4. **Cost today.**
   - "fix(web): a signed-in guest keeps the session and the call across the group's next episode". It added GuestSessionHolder above the routes, and its body mentions keeping together-viewer.tsx under the size limit.
   - "fix(web): a signed-in guest joins in one connection, not three". It carries a `Test-Weakened` trailer.
   - "starting a session from the film no longer remounts the page".
5. **Corrected design.** Add one sdk connection manager keyed by (realm, session) with reference counts, created outside React. Components subscribe to it and do not own it. Both socket protocols sit over one reconnecting channel.
6. **Size and risk.** M. Medium risk.
7. **Confidence.** High for the commits. The fact that the two loops overlap I read; that they are equivalent I infer.

### B5. The start position is chosen at several entry points

1. **Statement.** Several entry points each decide where a film starts (resume, 0:00, the cast's position, the session's position). A missing `atMs` falls through to resume.
2. **Original choice.** D385 §2, D549 and D610 (Trakt resume) each added one cause.
3. **Evidence.**
   - apps/web/src/router.ts:67-79, :262 and :380.
   - apps/web/src/play.tsx:780-798 (`firstAskOf`).
   - apps/web/src/cast-to.tsx:504-624 (`hereFrom`, 21 position fields).
   - apps/web/src/up-next.tsx:220 and title.tsx:287 (`atMs: 0` added by hand).
   - apps/web/src/watching.ts:165-210.
4. **Cost today.** Two fixes on 2026-12-04:
   - "fix(web): next, previous and Up next start an episode at 0:00"
   - "fix(web): a cast's remote's previous starts the episode before at 0:00" (the server route had no position)

   Also: "a Chromecast is handed the film where it stands as the TV is ready, not where it stood at the press".
5. **Corrected design.** Every entry asks with an explicit start cause, such as `{cause: resume|fromStart|castOver|session|external, atMs?}`. One resolver in the playback module (B1) turns the cause into a position. The type then makes it impossible to leave the start unstated.
6. **Size and risk.** S to M. Low risk.
7. **Confidence.** High.

### B6. Five separate "reload once" guards, plus version-skew branches across releases

1. **Statement.** The loader, client, service worker, core and receiver ship on separate schedules. Each reload reason has its own guard key, and the interface code carries per-minor branches.
2. **Original choice.** D308 (the loader at a fixed origin; each core serves its own client), revisited by D319, D467, D485 and D486. Also D586 §2.
3. **Evidence.**
   - apps/web/src/app-update.ts:67.
   - part-load.ts:52 and :55.
   - newer-client.ts:36 and :138.
   - loader-at-client-origin.tsx:393-437. This guard works around a real Chrome service-worker behaviour.
   - loader-interface.ts:56-160 has eight "Since minor N" branches.
   - 34 "older core/loader/sender" comments in 21 files.
4. **Cost today.**
   - 38 fixes on loader files, including "the client runs under a loader older than it, whose session lacks what the client's has gained".
   - e2e/cross-release.spec.ts exists because one client release under the previous loader release drew a black page.
5. **Corrected design.** Use one `reloadOnce(reason, version)` helper with one storage key. Negotiate capabilities once at boot as a feature set, not minor numbers checked at each use. Set a minimum supported loader version and delete branches below it.
6. **Size and risk.** M. Low to medium risk.
7. **Confidence.** High for the sites. Whether the minors can be retired is an inference.

### B7. Focus helpers exist, but about 39 direct `.focus()` calls bypass them

1. **Statement.** focus-navigation.ts offers `focusAndShow`, `focusAfterNoPress` and the arrival marks, but components call `.focus()` themselves with their own timing.
2. **Original choice.** D407 §6, D410 and D411, by citation in the code. I found no decision on a single focus API.
3. **Evidence.**
   - apps/web/src/player-overlay.tsx:543-560 (its own `moveFocus`) and :660-680 (`useFocusOnceDrawn` calls `.focus()` directly).
   - page-controls.tsx:94 and :249; cast-start.tsx:116 and :119; still-watching.tsx:102; your-devices.tsx:209 and :255.
   - The focus modules total about 4k lines.
   - There is no lint rule for focus.
4. **Cost today.** About 84 fix subjects mention focus, the ring, arrows or Back, for example:
   - "the picture never shows the focus ring"
   - "a focusin on what already has focus no longer ends a page's arrival"
   - "focus goes back to the video only while its player is there"
   - "the next episode's Play takes focus when Next puts its page…"
5. **Corrected design.** All focus moves go through one API, `focusTo(target, {when: now|drawn|afterPress, ring})`. A `no-restricted-syntax` rule bans `.focus()` outside focus-*.ts.
6. **Size and risk.** M. Medium risk: TV checks are on the device.
7. **Confidence.** High for the counts. That the bypasses cause the repeat fixes is partly inferred.

### B8. State lives in four places, with no rule for which to use

1. **Statement.** Contexts, module singletons, storage keys and hand-written listener sets all hold state. The known item, about 37 hand-written `new Set<() => void>()` listener sets with no shared store helper, is counted here once.
2. **Original choice.** No decision found.
3. **Evidence.**
   - 86 `createContext` in apps/web, including nine guest and mode contexts such as GuestHoldContext and CommandRightsContext.
   - 94 module-level mutable bindings in 51 files.
   - screen-load.tsx:234-250, `resetOnEachTestMount`, a test-only registry used by 14 modules.
   - 44 `orpheum.*` storage keys.
4. **Cost today.** play-state.ts keeps `lastSeqByToken` in a module so it survives remounts. Guest mode is spread over nine contexts, so each guest fix touches several of them.
5. **Corrected design.** Add one `createStore` helper with subscribe, snapshot and reset, used through useSyncExternalStore. Write a rule that session-lifetime state lives in sdk stores and render-lifetime state in contexts. Combine the guest contexts into one role object.
6. **Size and risk.** M. Low risk.
7. **Confidence.** Medium. The counts are read; the cost is inferred.

### B9. The up-next and credits rule is hand-copied between Go and TypeScript

1. **Statement.** The client keeps its own copy of the server's credits rule, with no shared test vectors.
2. **Original choice.** No decision found. The code comment calls the two "twins" that "change together".
3. **Evidence.**
   - packages/sdk/src/up-next-lead.ts:40-70.
   - internal/core/library/segments.go:189 and home.go `believesItsCredits`.
4. **Cost today.** "fix(core): credits said to start before half of a file are not believed" changed the Go copy. Nothing makes the TS copy fail when the two drift.
5. **Corrected design.** Use golden vectors read by both test suites, as compat and keys already do. Better still, have the server send `creditsStartMs` with the answer.
6. **Size and risk.** S. Low risk.
7. **Confidence.** High.

### B10. Captions: decisions changed on the same day, and the receiver has only part of the renderer

1. **Statement.** Covered briefly, as the brief asked. The receiver draws only WebVTT and has no styled renderer; the web player has two renderers and three styles (D616).
2. **Original choice.** D137, D254, D611, then D612 the same day, then D616.
3. **Evidence.**
   - packages/player/src/page-caption.ts.
   - apps/cast-receiver/src/picture-panel.ts:17 and :219.
4. **Cost today.** Four caption fixes on 2026-12-03, for example "a Chromecast's caption is lifted by transform…".
5. **Corrected design.** Belongs inside B1: one caption module with a capability check per device.
6. **Size and risk.** M. Medium risk.
7. **Confidence.** High.

## C. Right choices that have outgrown their first shape

- **The 800-line cap and a flat directory of 1,094 files.**
  - The cap was right. But 12 web files are at 783-800 lines and the sdk's together/rtc files are at 779-799.
  - Splits now follow the lint, not the design: "refactor(web): split the D475 and D476 hooks so web-lint passes again", and "…so the film player stays under 800 lines".
  - Tests sit at the cap too (together-viewer.test.tsx 800, cast-receiver.test.tsx 798).
  - Fix: folders by feature (`play/`, `cast/`, `together/`, `focus/`) with an index boundary each, so a split follows a seam. S to M, low risk.
- **README invariants have become history and specification at once.**
  - apps/web README is 1,410 lines with 117 invariants.
  - Its "Read before changing" omits D555, the current playing and casting model.
  - architecture-map.md:172 still calls the receiver a "stub until M6".
  - Fix: split the README per feature folder and add D555. S.
- **useResource has grown into a custom SWR-style cache.**
  - It is 534 lines and holds the D476/D478 tab cache.
  - It is still sound, but it now needs its own invariants and tests as a cache: expiry, deduplication, and the order of revalidation.
- **The WebRTC transport is HTTP rebuilt over SCTP.**
  - 15 files and 5,287 lines; 46 fixes in 88 commits.
  - D614 cut the connections from four to two.
  - It works, but it is a protocol stack and should be owned like one: a separate package, fuzz and golden tests, and a written state diagram.
- **The sdk boundary sits at transport, not domain.** The rule was right for safety, but it left 216 API call sites in the app. This is the root of B1.
- **D325 (pull) has unstated exceptions.** The live connection and Together sockets push casts, devices and sound choices. D337 implies the exception and D327 revisited D325, but nothing states the push carve-out where D325 is read.
- **Time is not injected.** There are 109 timers in 64 web files and 70 in the sdk, with only `CompatTimers` as a seam, and 131 test files use `vi.useFakeTimers`. Several test commits are waits added under load ("…its waits hold under load"). A shared clock interface would follow the Go side's `clocktest`.

## Suspected, not confirmed

- **A useLatest race.** The navigation plan (around line 2050) says the passive-effect latest-value race may recur in cast-receiver.tsx, popover.tsx, cast-dialog.tsx and up-next.tsx. useLatest is used in 36 files. I did not verify any race.
- **"First frame" fixes as a symptom.** 15 such fixes, mostly in one sweep on 2026-11-28, suggest that loading and layout states lack a shared model (a Suspense-like boundary). This is an inference.
- **Effects that repair state.** The 11 effects in cast-receiver.tsx and 13 in film-player.tsx may include effects that correct state after the fact. I did not trace them.
- **Guest-part gaps from start-up paths.** The guest part's missing reports may come from device.ts and guest-part.ts having separate start-up paths, not from an unfinished part E2.
- **A double-counted report.** The commit "a Watch Together viewer's play is reported as an own play's is" suggests the reporting split in B1 also exists inside apps/web.

## What I did not look at

- idiosyncrasies.md in depth; the player's ABR internals (abr-ceiling.ts, chunked.ts); voice and the internals of the WebRTC media path; the service worker code; sdk discovery.
- Most of the web README's 117 invariants; the e2e specs beyond cross-release; CSS and tokens.
- The Go server beyond the cast-memberships header.
- Measured test durations and flake rates. No tests were run.