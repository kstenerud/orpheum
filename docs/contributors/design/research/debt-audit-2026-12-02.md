> **ABOUTME:** The debt run of 2026-12-02: three read-only audits (the Go code, the web code, the
> tests' duration), each finding with its place, its tax and its fix. History: what was built
> from it, and what waits for the owner, is in the last section and in `code-debt.md`.

# Debt audit: Go, web and test duration (2026-12-02)

Three agents read the code and the gates' kept timings; none ran a test. Each row was confirmed at
the place it names. The sections keep the agents' own numbering, which the commits and
[`code-debt.md`](../../code-debt.md) cite as "Go 4", "web 10", "test time 7".

## The Go code

This was a read-only pass. Nothing was built, tested or linted. Every row below was confirmed by reading the code at the place named.

| # | Where | What is wrong | The tax | The fix | Size | Kind | Needs the owner? |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | internal/core/assembly/assembly.go:407-411, used at :334-343 | `mayPlayBy` returns a bare bool and folds every failure into false: a `ReachOfUser` or `ReachFile` store error (busy, ctx ended) is treated as "the film is not the caster's". `castMoved` then ends the person's cast and logs `castEndedFilmNotCasters`, with reason `CastSessionEnded`. | A cast that should play on alone after a Watch Together session is stopped on the television by a transient store error, and the log names the wrong cause. | Return `(bool, error)`. On an error, log it and hand the cast on (`HandAgain`) instead of ending it. | S | bug | no |
| 2 | internal/store/open.go:291-302 | `readTransaction` has no deferred rollback. If `read` panics, the read-only tx stays open on a pooled reader. `transactHolding` (:357-368) guards the same case for writes; reads do not. | Under a context that never ends (the core's background work, which net/http does not recover), the connection leaks and the open snapshot pins the WAL, so checkpoints cannot truncate it. | Use the same `isDone` + deferred `Rollback` guard as `transactHolding`. | S | hazard | no |
| 3 | internal/core/api/playback.go:592-596 (INFO `path`); internal/core/library/copies.go:276-280 (INFO `path`, `firstPath`); internal/core/library/absent.go:57-58, 63-65 (WARN `path`); internal/node/execx/disc.go:63-65 (WARN `path`); internal/node/agent/agent_artwork.go:86-87 (WARN `path`); internal/node/byteserver/folders.go:31-33 (WARN `path`) | A media file's path, which holds its title and file name, is logged at INFO or WARN. go.md §10 says paths are never at INFO. byteserver.go:250-254 shows the intended split: an INFO line by id, then a DEBUG line with the path. | The capped recent-log files, and anyone reading the log, see what the household keeps. The shareable problem report scrubs paths, but the raw log does not. | Log ids at INFO/WARN and move each path to a paired DEBUG line, as byteserver does. | M | security | no |
| 4 | internal/core/home/address.go:324-326; internal/core/api/address_at_home.go:80-81 | `LearnName` adds every Host name a home request carries to `looked` and never removes it. Each new name also starts a fire-and-forget goroutine (`go ... context.WithoutCancel`) that does a DNS lookup. The name comes from the request's Host header. | Any device on the LAN can grow the map without limit and trigger one lookup per invented Host while the address is still being learned. The goroutines have no owner at shutdown (go.md §9). | Cap `looked` (or clear it once an address is known) and run the lookups on an owned worker with a WaitGroup. | S | security | no |
| 5 | cmd/orpheum/own_discovery_tls.go:50-53; cmd/orpheum/serve.go:107-110; cmd/orpheum/https.go:210-211 | Every front-door `http.Server` sets only `ReadHeaderTimeout`. None sets `IdleTimeout`, and there is no listener connection limit. One of these is the public own-discovery server. | Idle keep-alives and slow request bodies hold connections and file descriptors for as long as the client likes. The discovery server faces the internet. | Set `IdleTimeout` (and a body `ReadTimeout` where no stream is uploaded) on each front door. | S | security | yes (timeout values change what clients see) |
| 6 | internal/core/discovery/discovery_call.go:174; internal/core/discovery/document.go:284; internal/core/portmap/upnp.go:158, 290; cmd/orpheum/pair.go:170; internal/core/api/idempotency.go:74 | `platform/bounded.ReadAll` (read limit+1, fail with `ErrTooLarge`) already exists and 14 packages use it. These sites instead hand-write `io.ReadAll(io.LimitReader(.., N))`, which silently truncates. idempotency.go then passes the truncated body on to the handler as the request body. | An oversized answer surfaces as a misleading JSON or signature error rather than "too large". A POST with an Idempotency-Key over 1 MiB reaches its handler cut short. Two ways to do one job (rule 11). | Call `bounded.ReadAll` at each site; in `idempotent`, answer 413 for a body past the bound. | S | duplication | no |
| 7 | internal/node/agent/answer.go:163; internal/node/agent/agent.go:602; internal/core/api/address_at_home.go:81; discovery/strangerreport/taker.go:205; cmd/orpheum/own_relay.go:33 | Bare `go` statements that nothing waits for (go.md §9: every goroutine has an owner that waits for it, via `WaitGroup.Go`). taker.go:205 sleeps a whole `PeriodLogged`, so the last period's counts are never logged at a stop. | Shutdown races with in-flight posts and lookups, the race detector cannot see an end, and stop-time log lines are lost. | Give each its owner's `sync.WaitGroup` (`.Go`) and have `Close`/stop wait on it. | M | hazard | no |
| 8 | internal/core/api/live_socket.go:90-98, 160-167 vs internal/core/api/together_socket.go:60-87, 334-347 | Two hand-written per-socket outboxes: a buffered chan, a `sync.Once` cancel when it is full, and a writer loop. The together one logs `deviceFellBehind` (added 2026-12-01). The live one drops a lagging device with no log at all, and its `writeLive` keeps writing after a failed write. | A dropped live connection, and with it a remote's cast state, leaves no trace. Every future fix has to be made twice. | Write one generic `outbox[T]` (send, write loop, fell-behind log) and use it for both sockets. | S | duplication | no |
| 9 | internal/core/assembly/assembly.go:364-373 | `castMovedAlong` drops the errors from `ReachOfUser`, `WorkOfFile` and `CastPuts` without a log line, then logs `castFollowedSessionFilm` as if the move worked. | When the remote shows the old film after a session's next, the log gives no reason. | Log each failure at WARN with `castId`/`userId`, and log the success line only when `CastPuts` ran. | S | hazard | no |
| 10 | internal/core/live/registry.go:514-519 | `handOff` returns silently when `registry.credential` fails. The cast is left held by no connection, and the registry has no logger to say so. | A receiver that is never handed its cast is invisible in the log. | Give the registry a logger (or return the error to callers that have one) and log the failure. | S | hazard | no |
| 11 | internal/core/chunks/job.go:331-336 with run_speed.go:237-250 | `Answer`, `Unanswered` and `Cancelled` each call `measuring.takeWindow(token)`. `Overdue` does not, so a `windows[token]` entry noted by progress stays forever for every overdue run. | A slow leak in core memory for each overdue chunk run. Small per entry, but it never clears until restart. | Call `takeWindow` (and `endMeasuring`) in `Overdue`, as the other three outcomes do. | S | hazard | no |
| 12 | internal/core/identify/rescan.go:75-79, 358-388 | (a) The comment on `rescanWaitsBeforeGivingUp` says the sweep "runs about every ten seconds, so a minute or so". The sweep is `derivedWorkEvery`, whose default is 3600 s with a 60 s minimum (settings/registry.go:664), so six waits can take hours. Unverified: how often passes request extra sweeps. (b) `filesSayFor` caches a library's read only when it succeeds, so two rescans of a library that keeps changing re-read it in the same sweep and each counts its own waits. (c) An `endRescan` error from `wait` aborts `Advance` for every other library. | The comment misleads anyone tuning the give-up, and a busy library is read once per rescan instead of once per sweep. | Correct the comment, cache the "kept changing" outcome per library for the sweep, and log rather than return a single rescan's end failure. | S | naming | no |
| 13 | internal/node/agent/answer.go:231 (the agent holds `agent.clock`); internal/core/providers/opensubtitles/requests.go:219 (holds `client.clock`); internal/core/rtcapi/rtcapi.go:489, 587, 640 (holds `server.clock`) | These components take a `clock.Clock`, and `clock.Clock` has `NewTimer`, yet they arm real `time.NewTimer`/`time.AfterFunc`. | Their waits cannot be driven by `clocktest`, so tests shrink the durations or wait in real time, and two clocks are mixed in one type. | Use the held clock's `NewTimer` (and add `AfterFunc` to `clock.Clock` if rtcapi needs it). | M | idiom | no |
| 14 | internal/node/agent/answer.go:198-200; internal/node/execx/disc.go:65 | `answerRetried` is logged at INFO on every retry for as long as the core is down. go.md §10 says a repeating failure goes through `slogx.Failing`. Both lines also log a duration as a string (`wait.String()`, `"at"` a `time.Duration`) rather than `…Ms`. | Floods the capped recent log while the core restarts, pushing out the lines a problem report needs. | Wrap the retry in `slogx.Failing` and log `waitMs`/`atMs`. | S | idiom | no |
| 15 | internal/core/api/failed_files.go:105 and internal/core/api/subtitle_fetch.go:138 | The same function is written twice in package api: `unixMilliOrZero` (added 2026-11-29) and `unixMillisOrZero` (2026-09-28). The names differ by one letter. | Rule 11, and a reader picks between two look-alike names. | Delete one and call the other (or move it to `platform/ptr`'s neighbourhood). | S | duplication | no |
| 16 | internal/node/chunks/arguments.go:219; internal/node/artwork/still.go:107; internal/node/fingerprint/measure.go:82; internal/node/probe/dataend.go:40; internal/node/trickplay/make.go:173, 176 | FFmpeg "seconds to the millisecond" (`FormatFloat(.., 'f', 3, 64)`) is written five ways: three functions all named `seconds`, one taking ms and two taking a `Duration`, plus inline copies. | A change to FFmpeg time syntax or precision has to be found and made in five places. | Add one `execx.Seconds(time.Duration)` and use it everywhere. | S | duplication | no |
| 17 | internal/core/api/session.go:25, 116; internal/core/api/accounts.go:102, 133, 143-144 | The password fields of sign-in, setup and account changes have `minLength` but no `maxLength`. Only discovery.go:166 bounds a password, at 1024. These values go to argon2id. | An unauthenticated sign-in can hash a body-sized password, and the API is inconsistent about the bound. | Add `maxLength:"1024"` to each password field, as discovery.go has. | S | security | yes (API schema) |
| 18 | internal/core/assembly/assembly.go:536-553 and the 62 `On*`/`Use*`/`Set*s`/`*By` hooks in internal/ | Wiring after construction is done two ways. `live.Registry.TakesPartBy`/`HandsBy` take the mutex. `together.Hub.OnPartChanged` (parts_told.go:32) and `identify.Rescans.OnRequested` (rescan.go:111) write unguarded, and say only "called before use". | Nothing enforces that a hook is set before the first goroutine runs, and a late setter is a data race. | Pick one rule (hooks set in the constructor's parts struct, or always under the mutex) and apply it. | M | idiom | no |
| 19 | pkg/tokenbucket/tokenbucket.go:30-38 | The receiver is named `tokens`, the same as its field, so the code reads `tokens.tokens`. `ReadyAt` divides by `ratePerSecond`, and `New`/`SetRate` accept 0 (only capacity is floored), which gives +Inf/NaN as a `Duration`. Every caller floors the rate today. | A misleading name at every use, and a public API that invites a bad call. | Rename the receiver `bucket`, and floor or refuse a rate ≤ 0 in `New`/`SetRate`. | S | naming | no |
| 20 | internal/core/discovery/discovery.go (790), internal/core/api/together.go (787), internal/core/api/report.go (782), internal/core/identify/rescan.go (777), internal/core/playback/playback.go (776), internal/core/settings/registry.go (775), internal/node/execx/execx.go (771), internal/core/api/system.go (765) | Fifteen non-generated files are at 740 lines or more, within 60 of the 800 cap. Several are new to the list since the last audit (discovery.go, report.go, system.go, settings/registry.go). | The next change to each must split it first, in the middle of other work. | Split each at its seam (for example rescan.go's waits/give-up; report.go by section) before the change that needs it. | L | dead | no |

### 2026-11-21 findings still open in the code and not in code-debt.md

- **Smaller: `JobBody`'s target comment** (internal/core/api/jobs.go:38-42) still lists the kinds only up to `make_chunks` and `find_repeats`. It is missing `hash_whole_file`, `make_system_videos`, `trickplay`, `backup` and `renew_certificate` (internal/core/jobs/queue.go:28-69).
- **Smaller: `settings.fits`** (internal/core/settings/settings.go:402-417) still answers false for an unknown kind. The code is unchanged.
- **Finding 7, in part:** hub.go was split (795 → 699 lines), but serve.go (744), playback/playback.go (776) and api/playback.go (741) are still near the cap. `internal/core/library` is still 60 files and 13,545 lines, and `internal/core/api` is 102 files with 44 `Dependencies` fields. No owner decision on moving the job handlers out is recorded in code-debt.md.
- **Smaller: find_repeats `Target.FileID`:** not rechecked, because `internal/core/library/repeats.go` has moved. Treat it as unverified.
- Fixed since: the set-aside name now has one home (internal/core/instancedir/instancedir.go:29-34).

### Overall state

The Go code is disciplined. Every `doc.go` invariant names a test that exists (all were checked by grep). Errors are wrapped, `io.ReadAll` is almost always bounded, the backoff and pointer helpers have one home each, and the hub/registry lock order is documented and kept. The debt sits at the edges: callbacks wired in `assembly` that collapse errors into a bool or drop them, goroutines started without an owner, and log lines that put paths or repeated failures at INFO. go.md §§9-10 leave all of these to review, which is why they slip through. The structural tax is file size and package breadth: fifteen files near the 800-line cap and two packages (`api`, `library`) past one job. Small duplications also creep back inside a single package, as #15 and #16 show, below the `dupl` threshold.

## The web code

Scope: `web/` source, weighted to the files changed since 2026-11-21. Read-only: nothing was run or measured. Every row was checked by reading the code at the place. The README Invariants' cited test files and quoted test names were checked mechanically, and all exist. React is 19.3.0.

| # | Where | What is wrong | The tax | The fix | Size | Kind | Needs the owner? |
|---|---|---|---|---|---|---|---|
| 1 | web/apps/web/src/player-overlay.tsx:148,207-209 (useOverlay in OverlayOver); player-controls.tsx:400,443 (useStanding, shownStandingEvents) | The film's standing (`atMs`) is read in `OverlayOver`, the overlay's root, through `useVideoTarget`. While the overlay is shown and the film plays, every `timeupdate` (about 4 a second) renders the whole overlay again: all three rows, `TargetMenus`, `PlayerControls`, `ConvenienceArea`, the signs. `useVideoTarget` returns a fresh object with fresh closures each time, so nothing below can skip the render. Finding 7 of the efficiency audit fixed only the hidden case. | A Fire TV pays a full overlay render 4 times a second for as long as the controls show, which is exactly when the person is pressing keys. | Read the playing position only in the parts that show it (`TargetTimeline`, `EndsAt`), for example with a position hook or a store under the overlay, so the root renders only on play, pause, seek and duration. Measure first: with React Profiler on a Fire TV and the overlay shown, take the commit time per `timeupdate`, and in the Performance panel the long tasks over 10 s of playing. | M | performance | no |
| 2 | web/apps/cast-receiver/src/device.ts:443-498 (`load`) | After its `await`, `load` checks only `this.playingFileId !== fileId`. Two loads of the same file can overlap: Sound range chosen (line 468) re-loads the same `fileId` while the first decision is still pending, or the same file is handed again. Both then get past the check. The second overwrites `this.playback`, `this.stopReporting` and `this.panels` without stopping the first's (its `stopFilm` ran before the first had started anything). | On a Chromecast: two `ChunkedPlayback`s on one video, a report loop and a panel that are never stopped, and a playback the core never hears let go of. Unverified that it happens in practice: it needs a second load of the same file inside one decision's round trip. | Give each load a generation number, taken at its start and compared after each `await`, in place of the `fileId` comparison. | S | hazard | no |
| 3 | web/packages/sdk/src/rtc-loopback.ts:62; web/packages/sdk/src/problem.ts:525; web/packages/player/src/diagnosis.ts:205 | Three functions are named `failureText`. The SDK exports the loopback lab's version (index.ts:57), which writes an `ApiProblem` as `ApiProblem: message` without its code, and any cause that is not an `Error` as just "failed". `problem.ts`'s version keeps the code and the value but is internal. The cast receiver's notes (device.ts, up-next.ts, guest*.ts, reach.ts, picture-panel.ts) and `apps/web/src/reopen.ts` all use the weaker one. | A receiver log that says "could not start file N: failed" or names no API code. Someone reading `failureText` at the use site cannot tell which of the three it is. | Export `problem.ts`'s `failureText` as the one. Delete the loopback copy, and give the player's a name for what it writes (for example `hlsFailureText`). | S | duplication | no |
| 4 | web/packages/sdk/src/device-report.ts:14-100,129-377; web/packages/sdk/src/rtc-loopback.ts:14-60,143-233; index.ts:38-63 | The device lab was removed on 2026-11-26 ("feat(lab)!: the device lab goes..."), but its half in the SDK is still there and still exported. Nothing outside the SDK's own tests uses these: `labCodecs`, `labFeatureNames`, `LabFeature`, `nativeHlsTypes`, `codecAnswersFrom`, `deviceReportFrom`, `browserDeviceFacts`, `audioContextClass`, `measureAudioLatency`, `countAudioOutputs`, `fireTvHintOf`, `openLoopback`, `testLoopback`, `toneTrack`, `receivedLevelOf`. Only `isFireTv`, `fireTvPattern`, `mediaQueryAnswer` and `failureText` (row 3) are still used. | About 450 lines plus their tests, which are read, type-checked and run on every gate. The SDK's public surface promises tools that nothing calls. | Delete the lab-only code and its tests. Move the four live functions to modules named for what they do (for example `device.ts` and `problem.ts`). Check whether the Go side still serves a lab endpoint (the Go audit's job). | M | dead | no |
| 5 | web/apps/web/src/castee-session.tsx:263,328; web/apps/web/src/play-castee.tsx:121-126 | `CasteePlayOf` runs two 1-second tickers, one each from `useCastSession` and `useWhereItStood` calling `usePositionNow`. Each tick renders the whole remote page again (`CasteePlaying` and everything under it). `useCastSession`'s tick only refreshes `over.stood`, which matters only once the cast is over and which `useWhereItStood` already tracks. Because `over` is a new object every render, `useSwapsBackAtTheEnd`'s effect also re-runs every tick, held back only by its ref. | A phone or a Fire TV acting as a remote renders the full remote page twice a second for the whole cast. | Drop the ticker from `useCastSession`: have it give `over` without `stood`, and let the page take `stood` from `useWhereItStood`'s ref. | S | performance | no |
| 6 | web/apps/cast-receiver/src/up-next.ts:31-38,57-58 | The Chromecast's Up next card writes its episode place words by hand in English ("Episode N", "Season N", "Specials", "Part N", "Up next:", "Choose it on your phone or computer"). The comment calls them "the web client's English catalogue's" words (en.ts:421,433), but no test ties the two together. | A change to the catalogue's words silently drifts from what the TV shows. It is a second place to change for any wording or language. | Build `placeWords` from the web catalogue at build time, or add a test that renders both from the same episode and compares them. | S | duplication | no |
| 7 | web/packages/sdk/src/index.ts (export lists) | About 60 value exports of `@orpheum/sdk` are imported nowhere in `apps/`, `packages/player` or `e2e`, outside the SDK's own tests. Besides row 4's, these include `whenReady` (which the index's doc comment still describes as a feature), `isNetworkFailure`, `setPageAudio`, `parseTogetherMessage`, `expectedPositionMs`, `isLeaderOf`, `driftCorrection`, `masterRealm`, `realmKey`, `signallerOf`, `trickplayPathPrefix` and `workerProbePath`. `packages/player/src/index.ts` exports about 25 more that no app uses (`hlsErrorFailure`, `nextCap`, `moveSoundEarlier`, `playbackFailures`, ...). | Each one is part of the package's API: a rename or removal has to consider callers that do not exist, and readers take them for supported entry points. | Trim each index to what the apps import, keeping test-only helpers in their modules. Re-run the same grep at each audit. | M | dead | no |
| 8 | web/packages/player/src/hls.ts:564-617 (`preparedHlsConfig`, `playHls`) | `playHls`, the plain (non-ladder) hls.js start with its `startPosition: 0` config for "a prepared rendition", is used only by `hls.test.ts`, `failure.test.ts` and `decode-recovery.test.ts`. Every app plays through `playChunked`, `playNative` or a direct `src`. | Dead code that tests keep looking alive, and a second way to start hls.js next to `chunked.ts`. | Delete `playHls` and `preparedHlsConfig`, and move whatever those tests cover onto `chunked.ts`'s start. | S | dead | no |
| 9 | web/apps/cast-receiver/src/up-next.ts:64,91-95,155-185 (`draw`) | While the card shows, `draw` runs at every `timeupdate`. Each run rebuilds the card's `<p>` lines with `replaceChildren` and calls `onShown` again (which reaches `NextWarmUp.warm`, safe only because it de-duplicates). | DOM churn 4 times a second for the last minutes of every episode on a Chromecast, the weakest receiver. | Redraw only when shown or hidden changes, or when the lines change, and tell `onShown` once per next episode. | S | performance | no |
| 10 | web/apps/web/src/repoint-root.tsx:169-180 (`useRepointCheck`) | Answers can come back out of order. Check A, then choose B and check it: if A's answer comes back last, it replaces B's in `checked`. B's report is then hidden (`report` is undefined because `to` is A) until the person checks again. | An admin moving a library folder sees no result for the check they asked for last. Rare, but confusing. | Number each check and drop answers to older ones, or abort the earlier request. | S | bug | no |
| 11 | web/apps/web/src/latest.ts:11 (`useLatest`, 36 files) vs data-cap-choices.tsx:135 and original-waits.ts (`useEffectEvent`) | Two ways to get "the latest callback, read from an effect or a listener". React 19.2+ (here 19.3) has `useEffectEvent` built in. `useLatest` hand-rolls it with a layout effect, for a timing reason documented in latest.ts. Unverified whether `useEffectEvent`'s update, which happens before layout effects, meets that same Fire TV need. | Readers have to learn both. New code picks one at random. | Choose one (check `useEffectEvent`'s commit timing against latest.ts's case) and record it in standards/typescript.md. Migrate on touch. | M | idiom | no |
| 12 | web/packages/player/src/abr-controller.ts:283-286 (`passAHole`) | A `setTimeout(0)` calls `choosing.giveUpLoading` and `this.hls.startLoad` with no check that the controller or hls is still alive. A playback destroyed in the same tick, for example by a quality change or leaving the page right at a hole, gets `startLoad` on a destroyed hls.js. | An error thrown inside a timer, which the uncaught-error reporter then sends to the core's log. Unverified that hls.js throws there. | Keep the timer and clear it in `destroy`, or check `this.hls.media !== null` inside it. | S | hazard | no |
| 13 | web/apps/web/src/app-shell.tsx:97-117 (`useBannerHeight`) | The `ResizeObserver` callback reads `banner.offsetHeight`, which forces layout, instead of the entry's `borderBoxSize`. It writes a custom property on `<html>` on every callback, even when the height has not changed. | Each write restyles the whole document. Small, but it happens at start-up and on every banner reflow, which is when a Fire TV is slowest. | Read `entries[0].borderBoxSize`, and write only when the rounded height changes. | S | performance | no |
| 14 | web/apps/web/src/player-commands.ts:466-477 (`useFocusStaysOnTheVideo`) | The two `setTimeout(0)`s that put focus back on the video are never cleared. After the player unmounts, they focus a video that is no longer in the document. | Harmless today. A trap if the video is ever kept, as `keptVideo` already is elsewhere. | Collect the timers and clear them in the effect's cleanup. | S | hazard | no |

### Earlier audits' findings still open in the code and not in code-debt.md

- 2026-11-21, finding 7 (files at the 800-line cap): it is worse. 12 source files are now at 780 lines or more: `together-viewer.tsx` 800, `popover.tsx` 800, `play.tsx` 799, `sdk/discovery.ts` 798, `player/abr-ceiling.ts` 797, `film-player.tsx` 797, `sdk/together.ts` 793, `test-walk.tsx` 793, `player/chunked.ts` 792, `sdk/rtc-media.ts` 791, `discovery-gate.tsx` 789, `player-overlay.tsx` 782. `apps/web/src` is still one flat directory, now with 1074 entries including tests.
- 2026-11-10, Playback 6: Play still waits up to 3 s for the live connection's casts before it decides where to play (`cast-to.tsx:501` `sendingKnownWithinMs`, `useTimesOut` at :644). This is a design matter (D364 §3).
- 2026-11-10, Interaction 8, "Polls do not pause in a hidden tab": `shownAndEveryPoller` skips while hidden (`polling.ts:111`), but `backgroundChangesPoller` (`backingOffPoller`, `polling.ts:93`) has no visibility check. Home's and the lists' polls keep running in a background tab.
- 2026-11-10, Interaction 2 (held keys queue up) and Interaction 7 (CSS on a weak GPU): marked as the owner's, and not acted on in the code. Not re-checked in depth.

### Overall state

The web code is unusually disciplined. Effects clean up their listeners, timers and observers almost everywhere. There are no `any`s and no unexplained lint disables, the user-facing text comes from the catalogue (except on the Chromecast's card), and every test the READMEs cite exists. The debt that has built up is structural: a dozen files pressed against the 800-line cap, an SDK and player whose public surface still carries the removed lab and dead start paths, and small duplicates such as three `failureText`s. The main risk for the Fire TV complaint is render breadth, not leaks: whole trees (the overlay, the cast remote's page) render again on every tick or `timeupdate` when only one number changed. That should be measured with the React Profiler before and after narrowing it.

## The tests' duration

Sources, abbreviated below:
- **RUNS** = `.git/gate-logs/runs.jsonl` (1,677 runs; each keeps only its 6 longest steps)
- **PRSTEPS** = `.git/gate-logs/check-pr-verbose.steps`; **PRLOG** = `.git/gate-logs/check-pr-verbose.log` (the 1252 s run, 2026-12-01 22:45, its base v0.8.22's commit, 180 commits)
- **LT** = `.git/revert-red/last-timings` (that run's per-file probe times)
- **BG** = `.git/revert-red/background-probe.log`; **KR** = `.git/revert-red/known-red`
- **TT** = `.dev/test-timings/<suite>/*.json` (the last 20 runs of each suite)

### 1. Where the seconds go

#### spot (budget about 30 s)

Since 2026-11-25 (RUNS): 1,098 runs, median 23 s, **415 over 30 s**, max 130 s. Its `go test` step ran in 664 of them and took over 20 s in 202.

| Step | Seconds | Bound by | Source |
|---|---|---|---|
| go test, N packages | 27–61 s whenever `internal/core/api`, `cmd/orpheum` or `internal/core/identify` is reached | **The whole package runs** (`scripts/spot_check.py:333`, which runs whole packages so the result is cached for make check). api takes 42 s and cmd/orpheum 23 s median wall (TT go `files`), so either alone is over the budget. | RUNS; TT go |
| golangci-lint, N packages | 6–44 s | CPU; cold for a package it has not linted | RUNS |
| go vet, importers | 0–14 s | CPU | RUNS |
| web lint, N files | 3–17 s | eslint with types | RUNS |
| vitest, N files | 4–9 s | import graph | RUNS |
| docs gate | 4–6 s, on every docs change | fixed | RUNS |

#### make check (budget 90 s, makefile.md §4; last full run 247 s)

Last full run, 2026-12-01 23:06 (RUNS, `check-verbose.steps` for the shape):

| Step | Seconds | Started | Bound by | Source |
|---|---|---|---|---|
| test-e2e-reached → browser-tier | 138.6 | after everything else | **Serial by design.** It builds the web client and the Go binary, then runs both Playwright passes (3 workers, then the timing pass alone). | RUNS |
| web-test-browser-run (vitest browser mode) | 79.2 | after check-parallel | **Serial by design.** It starts Chromium and Firefox, with `maxWorkers = cores/2` pages each (`web/e2e/browsers.ts:33`), and holds the machine-wide browser-mode lock. | RUNS |
| web-format-check | 20.6 | in parallel | prettier over web/ (area-stamped) | RUNS |
| web-lint | 19.8 | in parallel | eslint | RUNS |
| go-test | 16.6 | in parallel | the api and cmd/orpheum packages | RUNS |
| (rest of check-parallel) | ≤ 15 | in parallel | — | RUNS |

Over the week (RUNS, 334 passing runs, 59,965 s in all; median 110.5 s; 176 over 90 s):

| Step | Runs where it was in the top 6 | Sum | Median |
|---|---|---|---|
| browser-tier (e2e-reached) | 150 | 23,046 s | 154 s |
| web-test-browser-run | 131 | 14,760 s | 106 s |
| go-vet | 266 | 10,026 s | 16 s |
| go-test | 259 | 8,969 s | 33 s |
| web-format-check | 160 | 8,011 s | 43 s |

**The two browser steps hold 63% of make check's week.** On a web turn they add about 260 s in series, three times the budget, before anything else is counted.

What runs twice:
- check's e2e-reached runs the whole browser tier (both passes) on the tree, and check-pr's `test-browser` runs it again over the batch. Nothing lets check-pr reuse a pass that check made on the identical tree.
- Each `browser-tier` call rebuilds the web client and the Go binary. check-pr calls it twice: once for acceptance-home and once for test-browser.

#### check-pr (budget 420 s, D607; last full run 1252 s)

From PRSTEPS and PRLOG:

| Phase (serial) | Seconds | Longest step inside, and its bound | Source |
|---|---|---|---|
| set-up (disk_guard, check_vulns, tree_state) | 8.7 | — | PRSTEPS (steps start at +8.7) |
| fast tier | 3.5 | check-test-weakening | PRSTEPS |
| medium tier | 109 | **web-lint-full, 103 s, the whole lint**: "web/package-lock.json may change any file's lint" (PRLOG:473). Beside it, the integration tier takes 77 s, of which `TestReferenceScale` alone is 75 s (it fills a 46 MB database, then migrates every step). | PRSTEPS, PRLOG:457-474, TT go-integration |
| test-acceptance-home | 47 | a 30 s run fixed by `ACCEPTANCE_HOME_MINUTES=0.5` (by design, D252), plus a build of both clients and the binary | PRLOG:759-768 |
| test-browser | 142 | pass 1: 35 tests, 3 workers, 78 s (the tail is spec tests of 13–16 s). Timing pass: 5 tests, 1 worker, 59 s (the voice test alone 21 s, a real talk period). Plus a second build. | PRLOG:1021-1344 |
| **check-revert-red-code** | **937** | Six trees and 3,466 s of probing. The critical path is one tree, wt-4, at 929 s; the other five were busy for about 510 s each. | PRLOG:1756-1798 |
| check-revert-red-browser | 6 | — | PRSTEPS |

Inside revert-red (PRLOG, LT):
- 348 files owed; **only 33 settled from the record** ("nothing that run read has changed since").
- By verdict: reds 2,368 s, claimed (Refactor-Only or Verified-By) 606 s, build breaks 480 s.
- `web/packages/sdk/src/together-refill.ts` alone took **426 s**, two `vitest related` runs of 152 s and 265 s. Its verdict is **"Refactor-Only"**, a claim that passes a file red or green, so the 417 s decided nothing.
- `continue-watching.css` took 147 s, one browser-mode related run.
- 11 Go reds took over 30 s each, 738 s together. Each was "found by the test that caught its revert before", in 63–80 s, while its confirming run with nothing reverted took 1–8 s. The median Go red took 1.1 s. 60 s is `testutil.ReceiveLimit` (`internal/testutil/receive.go:14`), so these reds are an awaited event that never comes, waited out for a minute.
- **Scheduling:** probes go to free trees in `git diff` order (`check_revert_red.py:769`). Replaying LT's per-file times on 6 trees: diff order gives 925 s (the actual was 931 s); **longest first gives 578 s**, which is the lower bound (sum ÷ 6).

#### Why revert-red grows with the number of commits, not the changed files

1. **The owed set** is every behavioural file changed in base..head: 348 for 180 commits. That part grows with distinct files, as it should.
2. **Reuse falls as commits are added.** A record's key is the file's base→head blobs plus the git tree of every directory the run read:
   - For Go, the whole `go list -deps -test` closure plus go.mod and go.sum (`revert_red_known.py:98-127`).
   - For a web green, the whole `web` tree.

   So every later commit that touches anything in a closure, or anywhere in web/, voids the keys behind it, and so does every new commit to the file itself. Result: 33 of 348 reused.
3. **The background probe falls behind.**
   - BG holds 644 runs: 290 were stopped (exit 143), with 33,209 s of probing in them; 176 ended clean (6,651 s); the rest ended red (30,080 s).
   - Every `make check` stops it (`gate_lock.py:91`, `STOPS_THE_PROBE` includes `check`). A stop loses the probes in flight ("nothing it was running is recorded").
   - A red it finds while a spot check ran beside it is not kept (`check_revert_red.py:283-289`).
   - It runs only 2 trees, at nice 19.
4. **Different bases.** The background probe uses the implicit base (the checked mark or the owner's mark; `background_probe.py:181`). The batch-end check-pr is given `BASE=<last tag>`. Keys carry the base blob, so a file changed between the two bases cannot reuse. Of the 781 KR keys for this batch's files, **402 carry a base blob other than that base's**.

#### Slowest tests (TT medians over 20 runs; Go times are wall, under parallel contention)

| Test | Median | Why slow (from its code) |
|---|---|---|
| `internal/store` TestReferenceScale (integration) | 75 s | Fills the reference-scale library (about 46 MB) at the baseline schema, then runs every migration and reads the plans. It is pure SQLite CPU and I/O, rebuilt on every run though the fill is deterministic. |
| `internal/core/identify` TestMatch_ASweepSearchesAgainTwoHundredTitlesFoundToMatchNothing (`match_test.go:470`) | 25 s (max 42) | 201 titles: one first match, then 3 sweeps, each followed by a re-match of all 201. That is about 800 store-backed match passes. CPU and SQLite; no wait. |
| identify TestPass_FromTheSnapshotWritesWhatAPassReadingAsItGoesWrites (`snapshot_test.go:38`) | 17 s | 3 scenarios run in turn, each on 2 libraries. After every step it compares all the identified tables with `storetest.QueryRaw(path)` on both databases, which opens a new connection per query (the §24 pattern). |
| identify TestPass_OverAnUnchangedLibrary… (`pass_cost_test.go:18`) | 14 s | 4 library shapes × 2 sizes, each filled by real scans and matches. |
| `internal/core/api` TestNeedsAttention_CountsASeriesUnplacedEpisodesPastFiveThousand | 11.6 s | 5,005 files, seeded in bulk already (§34). What is left is the harness and the query over 5,005 rows, under the package's parallel load. |
| `cmd/orpheum` TestRunNode_StartsAgainAndChoosesByTheCardAnAdminNames (`node_card_test.go:18`) | 11.9 s | A real `serve`, an in-process node and a fake FFmpeg. The node is restarted, and `pollUntil` (50 ms ticks) waits on the node's status, posted every **1 s of real time** (`fakeFFmpegSeams.statusEvery`, `node_test.go:315`). |
| cmd/orpheum TestPlayback_TheNodeKeepsTheChunkStoresByWhatThePlayersWant | 9.4 s | The same real server, node and fake-FFmpeg processes, with the same status cadence. |
| cmd/orpheum TestServe_OpeningTheFilmStillBeingReadsPageHasItRead, …ConfirmedFilmCopiedElsewhere… | 9–10 s | A real server per test (`startServing`) and a node scan. |
| assembly TestScenario_S25_ATMDBOutageOvernightParksAndMatchesAllByMorning | 8.7 s | A whole assembly scenario over a fake clock; CPU. |
| web `apps/web/src/app.test.tsx` "shows the screen each address names" | 8.6 s | Renders a page for every route in one test. |
| e2e `together.spec.ts` voice test (timing pass) | 21 s | `host.waitForTimeout(talkForMs)`: a real talk period, which is what it measures. |
| e2e `through-discovery.spec.ts` (×2 browsers) | 13 s each | A core and a discovery, a sign-in and a join, per test. |

#### Fixed waits in tests

The grep over `cmd internal pkg web/{apps,packages,e2e}` finds 247 hits.

Go (18 `time.Sleep`):
- 16 are 1–10 ms ticks inside bounded polls. They are fine.
- `execx/film_linux_test.go:64` sleeps a minute in a child that is killed; nothing waits on it.
- `rtcapi/lossy_link_internal_test.go:141` (`time.Sleep(lossFor)`) is a real wait. A fake clock could replace it only if pion's simulated network takes one, so it was left.

Web:
- 89 are `setTimeout(…, 0)`.
- The 3,000 ms and 3,500 ms waits (`ask-after-network-change.test.ts:119`, `play-unanswered.test.tsx:96`) run under `vi` fake timers. They are not real waits.
- Real waits in browser mode: `over-the-film.browser.test.tsx:154` and `player-overlay-layout.browser.test.tsx:153` (600 ms each), `film-waits.browser.test.tsx:198` (500 ms), `input-rows.browser.test.tsx:394` (300 ms), `film-stage.browser.test.tsx:110` (200 ms). Each could wait for an event (`expect.poll` on the state), but together they are under 3 s of a 106 s step.
- e2e: `cast.spec.ts:187` waits 1 s for an end that must *not* come (a negative wait; leave it). The `together.spec.ts:186` and `acceptance.spec.ts` waits are the measurement itself.

The larger real waits are not sleeps:
- `testutil.ReceiveLimit` = 60 s, met in full by every red that hangs.
- The 1 s node-status cadence in cmd/orpheum's node tests.

### 2. Proposals (ordered by seconds saved per hour of work)

| # | What | Where | Seconds saved | What it risks | Size | Gate change? |
|---|---|---|---|---|---|---|
| 1 | Hand revert-red's probes to trees **longest first**, by each path's seconds in `last-timings`. A path with no record is placed by kind: browser-mode, stylesheets and SDK/`vitest related` files first. | `scripts/check_revert_red.py:768-772` (`pool.map` over `owed` in diff order) | **About 350 s of check-pr** (LT replayed on 6 trees: 925 → 578 s, the sum÷6 floor) | Nothing; the same probes run. A stale timing only orders worse. | S | gate change |
| 2 | A file whose claim settles it either way (Refactor-Only, a checked Verified-By) takes only its narrow runs (the tests that name it, the importers' tests) and never `vitest related` or the package-wide run. | `scripts/check_revert_red.py:299-302`, the cheap path in `revert_red_attempts.py` | 606 s of tree time (claims), 417 s of it one file. **About 100 s of wall** after #1; up to 420 s without it. | Loses the "covered" note on a claimed file, which its verdict never used. | S | gate change |
| 3 | The background probe **uses check-pr's batch base**: the last tag, which is what the batch-end run is given. Better still, record each revert under both bases. | `scripts/background_probe.py:181-212` | Unmeasured, possibly most of revert-red: 402 of 781 record keys for this batch were against another base blob. | Longer background ranges (niced; no gate time). | S | gate change |
| 4 | **Pause, do not stop**, the background probe for a `make check`: SIGSTOP its own process group through the file signal it already watches, and SIGCONT after. Keep the reds found across a pause out of the record, as `ran_since` does now. | `scripts/gate_lock.py:91,549`, `scripts/background_probe.py` | 290 of 644 runs stopped, with 33,209 s of probing in them. If check-pr's reuse went from 33/348 to about 60%, revert-red's wall would fall by about 60% (about 300 s after #1 and #2). | Memory held while paused. A Go test paused mid-timer can time out on resume, so its red must not be kept (the same rule as now). | M | gate change |
| 5 | A narrower reuse key for **web greens**: the modules the run's tests import (`web_modules_read`, already used for reds) instead of the whole `web` tree. | `scripts/revert_red_known.py:114-131` | Part of the 280 s of the "vitest, an added file's importers" and related runs on files committed early; needs measure (§3). | A module read outside the import graph (`import.meta.glob`, fs reads) must keep the whole-tree key, as reds do. | M | gate change |
| 6 | make check runs **browser-mode vitest in Chromium alone**, with Firefox at check-pr (where both run). | `web/vitest.browser.config.ts:113-118`, `scripts/web_tests.py --browser` | About 40–50 s of the 106 s median on 131 web turns a week (about 5,500 s a week). An estimate from the halved page set; not measured. | A Firefox-only failure is found at the batch's end, not the turn's. | M | gate change |
| 7 | spot's Go step runs **the tests that name what changed** (revert-red's selector, §30) and those in changed test files, not the whole package; make check keeps the whole package. | `scripts/spot_check.py:279-282,333` | About 25 s on each of the 202 spot runs a week whose go test took > 20 s. It brings those inside 30 s. | A test reached indirectly fails at the turn's end instead of the commit. spot no longer warms make check's cache for those packages. | M | gate change |
| 8 | check-pr's `test-browser` **skips specs a whole-tier pass already passed on the identical tree** (e2e-reached's or the last tier's passed-tree stamps, a clean tree id that includes the server). | `Makefile:600-611`, `scripts/e2e_reached.py`, `scripts/browser_tier_needed.py` | Up to 142 s of check-pr when the batch's last make check ran the whole tier on HEAD's tree. How often is unmeasured. | A narrowed (`ORPHEUM_E2E_ONLY`) or dirty pass must never count. Only whole-tier, clean-tree passes do. | M | gate change |
| 9 | A Go red whose waited event never comes: a probe's runs use a shorter `Receive`/`pollUntil` limit through an env var (for example 15 s). A red that ends by that timeout stands only if its nothing-reverted run passes at the same limit. | `internal/testutil/receive.go:14`, `cmd/orpheum/playback_test.go:145`, `scripts/revert_red_commands.py` | 11 reds × about 45 s ≈ 500 s of tree time, **about 80 s of wall** after #1 | Load can fake a timeout. The confirming run guards it only partly, so this needs the owner's view. | M | gate change |
| 10 | A lockfile change runs the **whole** web lint only when eslint's closure (eslint, its plugins, typescript) changed in it; otherwise it runs the impact set. | `Makefile:458-465`, `scripts/impact.py web-lint` | Up to 26 s of check-pr's wall (the medium tier falls from 109 s to the integration tier's 77 s); about 100 s of CPU | A lint rule moved by a transitive bump outside that closure. | M | gate change |
| 11 | One build of the client and the binary per check-pr, shared by acceptance-home and test-browser (a stamp on its inputs). | `Makefile:681-684` | About 5–8 s | A stale build if the stamp misses an input. | S | gate change |
| 12 | cmd/orpheum node tests post the node's status on change or every 50 ms (`statusEvery`), not every 1 s, so `pollUntil` sees it at once. | `cmd/orpheum/node_test.go:315` | About 1 s per waited status in each node test. Small on the package's wall, which is CPU-bound. | None; the production cadence is tested apart. | S | no |
| 13 | identify snapshot test: query both databases through one open connection per library, not `QueryRaw(path)` per table per step. | `internal/core/identify/snapshot_test.go:52-60` | A few seconds of its 17 s (needs a profile) | None | S | no |
| 14 | `TestReferenceScale`: build the baseline-schema fill once, keyed by the fill code and the baseline migration, and copy it, as `storetest.OpenMigrated` copies the schema. | `internal/store/refscale_test.go:308` | Off check-pr's critical path today (the lint is longer). It matters once #10 lands: the fill share of 75 s is unmeasured. | A cached fixture's staleness ("Caches bring their own risk"). | M | gate change (cache) |
| 15 | e2e-reached in make check runs **pass 1 only**, with the timing pass left to check-pr. | `scripts/e2e_reached.py:84-91` | Up to 59 s on web turns whose reach takes a timing-tagged test | A stale timing spec is found at the batch's end. The owner ordered "both passes" (2026-11-24), so this is the owner's call. | S | gate change |

**What it adds up to:**
- **check-pr:** #1, #2 and #9 take revert-red from about 937 s to about 400–450 s, so check-pr goes from 1252 s to about 750 s. Its fixed part before revert-red is 310 s, so reaching 420 s needs revert-red at about 110 s. Only reuse (#3, #4, #5) gets there. That is the architectural point: **revert-red must be paid at commit time and only topped up at the batch's end.**
- **make check:** #6 and #15 take 60–110 s off a web turn (247 → about 140–190 s). The 90 s budget is not reachable while two browser stacks run serially in it. That is a tier question for the owner: e2e-reached was added on 2026-11-24, and the two browser steps now hold 63% of make check's time.
- **spot:** #7 brings its 202 heavy Go runs a week inside the budget.

### 3. What I could not measure, and the one run that would

1. **Why the record missed** 315 of 348 files, split into: no key; another base blob; head blob changed; or a tree changed, and which directory. KR was rewritten by that run itself. *Run:* one check-pr with a copy of `known-red` taken before it, or a one-line miss reason counted per file in revert-red's summary.
2. **How much of a stopped background run's work was lost** in flight and how much was kept. BG prints no per-file lines for stopped runs. *Run:* one batch with the probe logging each probe as it finishes.
3. **e2e-reached's reach** per make check: whole tier or narrowed, and why. Only the last log is kept. *Run:* record its "why" line in gate-runs.jsonl for a day.
4. **api package's CPU against its wall** (is 42 s CPU-bound, or held by a serial section?). *Run:* one `go test -json ./internal/core/api` with `/usr/bin/time -v`, alone.
5. **TestReferenceScale's fill against its migrations**: its `t.Logf` prints only with `-v`. *Run:* one `go test -tags integration -run '^TestReferenceScale$' -v ./internal/store`.
6. **vitest browser-mode per-file times**: TT `vitest-browser` gives about 65 s for nearly every file, which reads as the whole run's span, not each file's own time. *Run:* one browser-mode run with a per-file reporter, alone.
7. **How #6 (Chromium alone) changes the step's time.** *Run:* one `make web-test-browser-run` with Firefox removed from the instances, for comparison.
8. **How often check-pr's browser tier repeats a pass check already made on the same tree (#8).** *Run:* none; it needs the tree ids recorded by both for a week.

## Orpheum Connect

Read by an agent that changed nothing; none of it is verified by the lead or fixed. Paths are in
`orpheum-connect`. "Changes" says whether the fix alters what a person or a gate meets.

| # | Where | What is wrong | The fix | Size | Changes |
| --- | --- | --- | --- | --- | --- |
| 1 | internal/core/auth/limiter.go (the sweep) | one map of failures serves windows of five minutes to a day, and a sweep forgets by the window of the call that started it: a sign-in would cut the day-long limits to about five minutes | sweep each key by its own window, or one limiter per window; the same in Orpheum's copy if it has the fault | S | no (restores the limits meant) |
| 2 | internal/webauthn/challenges.go; the passkey begin routes | a passkey sign-in's start needs no sign-in and has no limit; the challenge store is shared and bounded, so a flood pushes out real sign-ins and registrations, an operator's too | a per-site limiter on the begin routes, a store of their own for sign-in challenges | M | yes (a new limit) |
| 3 | internal/zone/zone.go → cores/held.go | a DNS failure's error names the record, which carries the household's address, and the heartbeat logs it, against the file's own comment | name the core's id and the record's type | S | no |
| 4 | internal/zone/zone.go `create` | the record is made at the DNS provider, then saved; a failed save leaves a record nothing removes | remove it on a failed save, or write a pending row first | S | no |
| 5 | internal/zone/zone.go; cores/held.go | one lock for every core is held across the provider's calls, made inside the heartbeat request: a slow provider stalls every heartbeat | a lock per core, or publish from a queue | M | yes (design) |
| 6 | cmd/connectd/main.go (the server) | only `ReadHeaderTimeout` is set: no idle timeout, no bound on a body's read or on headers | set them, a request's read deadline through `http.ResponseController` | S | no |
| 7 | internal/health/health.go | a note holds the board's lock across a database write and drops its error; the page shows only the database's rows, so a failed write shows stale health | write outside the lock, log the error, correct the comment | S | no |
| 8 | cmd/connectd/open.go against relay.go | the relay's key files are refused when others can read them; the DNS and mail token files are read with no such check | one reader for every secret file | S | yes (a readable token file is refused) |
| 9 | internal/core/auth/reset.go | the reset mail is sent inside the request and answers are padded to two seconds: a slow mail provider makes a known address answer later | send in the background, or one fixed delay | S | no |
| 10 | internal/devicecodes; internal/clients | a callback runs under the store's lock, takes another lock and scans every token | call it after unlocking, index the tokens | S | no |
| 11–19 | several | a comment that claims a sweep it does not do; three request helpers copied between two packages, one answering with the decoder's words; a listener left open on a failed start; the console's server ending only logged; two dropped errors; six time formatters; seven files over 400 lines; the event key written both as a constant and as text | each as named | S | one (whether the console's end stops the service) |

## The gates' scripts

Read by the same agent; paths are in `scripts/`. Row 1 is mended (the commit `style(revert-red):
the probes' order is asked of the timings directly, keeping the script within its size`); the rest
are the owner's, every one a gate.

| # | Where | What is wrong | The fix | Size |
| --- | --- | --- | --- | --- |
| 1 | check_revert_red.py | 801 lines against the limit of 800: `make check` was red | **mended** | S |
| 2 | check_revert_red.py (its "blind spot" report) | where commits claiming a behaviour change touch files it cannot scope, it prints "a blind spot, not a pass" and passes | fail, or ask a trailer | S |
| 3 | check_test_weakening.py (its git helper, `main`) | git's failure is not looked at and the base is not checked: a wrong or unfetched base reads as "nothing weakened" | check the range first, as check_docs.py does | S |
| 4 | check_test_weakening.py | a renamed test file is compared with an empty old one, so what weakened in it is not seen; a gate file moved out of a guarded path likewise | compare by `--name-status -M`, both sides | S |
| 5 | check_pr_steps.py (the kept pass of the full web lint) | its key reads only `web/`: a change to its recipe or to the scripts that choose its reach keeps an old pass | add them to the step's inputs | S |
| 6 | check_pr_steps.py `toolchain` | no timeout, and a failure becomes an empty, stable key | a timeout; a failure keeps no pass | S |
| 7 | eleven private git wrappers | `check=False`, against the Python standard; whether each caller reads an empty answer as clean is not traced | one helper that fails and times out, a second only where failure is expected | M |
| 8 | about fifty scripts | subprocess calls with no timeout: a hung tool blocks the gate without a word | a default in the shared helper | M |
| 9 | impact.py; emitted_js.py; check_test_weakening.py | one git or node process per file | one `git cat-file --batch`, one node process | M |
| 10 | impact.py `changed` | leaves out untracked files in a working tree (right inside check-pr's own tree) | add `git ls-files --others` | S |
| 11 | gate_lock.py | 698 lines, nearing the limit | move the wait estimate to its own module | M |

## What was built of it, and what waits

Built overnight, each a commit on main with its test: the Go rows 1, 2, 9, 10 and 11 and the rows
the second Go agent's commits name; the web rows 2, 3, 5, 9, 10, 12, 13 and 14; the tests' duration
row 1 (the probes longest first). In Connect, the periodic jobs' lasting failures. Everything else
above waits for the owner: the morning note of 2026-12-03 lists it with a recommendation each.
