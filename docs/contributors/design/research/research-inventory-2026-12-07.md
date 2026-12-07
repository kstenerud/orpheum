# Research inventory, 2026-12-07

This inventory covers the owner's order of 2026-12-07: "Verify all outstanding research tasks and then schedule them as they best fit."
It was verified by reading files only. No code was changed.

An item counts as open only after two checks:
- its entry's last status word was read;
- a later decision, commit or note that would close it was searched for and not found.

Evidence is given as a file and a heading or line, or as a commit subject.
"The plan" means `docs/contributors/design/plans/navigation-and-widgets-answers-2026-10-27.md`.
"The audit" means [architecture-audit-2026-12-05.md](architecture-audit-2026-12-05.md).
Rows from the older inventory (2026-10-27) were checked by a subagent; their evidence is as it reported.

Column key:
- **Agent alone?** means an agent can do it without a device or the owner.
- **Size:** S is about an hour or less, M is a few hours, L is a day or more.

## 1. Verified open

| # | What it is | Kind | Blocks / who feels it | Needs | Agent alone? | Size | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R1 | A node's work is recorded in four places; one design pass before any build | design pass | blocks every later D636 build; the lead plans it first | code reading | yes | M | working-notes D636 §6; the audit, item 4 |
| R2 | The lifetime rule for state held on a page is not written (no rule exists; grep finds none) | design pass | D636 §7 says to apply it "as code is touched", so every web change now | code reading, then the owner's review | yes | S | D636 §7; the audit, item 12; handoff memory 12-07 13:40Z "owed" |
| R3 | "Audit what was left out": library, identify, the relay, discovery, the node's internals, the service worker, voice, the WebRTC media path | audit | later D636-style decisions; nothing breaks today | code reading | yes | L (split by area) | the audit, "Audit what was left out" |
| R4 | The audit's item 13 leftovers: five reload-once guards, policy in handlers, cast credentials in a header, configuration's three homes, the outdated architecture map and web README | audit | contributors (the map and README mislead) | code reading | yes | M | the audit, item 13 (only the play-log wording is done) |
| R5 | Which HTTP status `mediaUnreachable` and `nodeAway` carry | diagnosis | phase design of playback-assembled-once | code reading | yes | S | playback-assembled-once.md, research item 11 (check that the running P0+P1 agent did not already answer it) |
| R6 | Whether the cast receiver (C), the web player (W) and a guest (G) ever reopen a playback the server lost after a core restart | diagnosis | every viewer during a core restart or upgrade | staging (restart the core) + Chromecast for C | partly | M | playback-assembled-once.md, research item 7 |
| R7 | Starts disagree on where they begin: a library's folders pass the list's resume place as a given place; an address's `paused=1` without `at` is ignored; a castee's move to a new episode opens it resuming where Up next starts from the beginning | diagnosis | a person resuming at the wrong place | code reading | yes | S | the plan, "The night of 2026-12-06", item 6 list. D633's "feat(player): a person's start asks its window by what caused it" touched the causes; whether these three moved is unconfirmed |
| R8 | Go and TypeScript twins differ: a link note is cut by UTF-16 units in the player and by characters on the server; `highestSteadiness`, the skip-unmade rule and the schema's length bounds are not twinned | audit | a long note past the Basic Multilingual Plane; drift | code reading | yes | S | the plan, "The night of 2026-12-06", item 9 list |
| R9 | `traktTitleRefused` for works 3701 and 3702 (no provider id): which case the line means, and why those two episodes have no id | diagnosis | a linked person's plays not reaching Trakt | staging database + code | yes | S | the plan, line ~6447; the line in `internal/core/providers/trakt/writes.go` still logs only `workId` |
| R10 | Trakt ignores a pause sent late in a title (422 at 85 %): what Trakt takes late in a title, and what a late pause should send | external research, then an owner decision | linked people's resume points | the web; the owner | partly | S | "docs(plans): a pause sent to Trakt after a film's end is filed for the next batch" |
| R11 | Where a play's start time goes, for direct-play starts: not measured (the stick's chunked starts were measured and fixed by D626–D628 and D633) | measurement | every start that plays the file as it is | staging + Pixel, then the stick | partly | M | the plan, "where a play's start time goes" (the owner, 12-05) |
| R12 | Film 219: why the stick's Silk refuses its own picture (H.264 Main 4.1, played as it is). Playback now avoids that picture, but the cause is not known | diagnosis | stick viewers of similar files | Fire TV stick | partly | M | failing-files.md "Open", row 219 |
| R13 | Whether the core remembers, per device, a picture that device refused | owner decision | as R12 | the owner | no | S | the plan, film 219 note citing D266 §4 |
| R14 | The television counts no frames (`framesNotCounted` absent); needs another measure, such as a still picture | design pass + measurement | judging cast smoothness on the away TV | Chromecast "Attic TV" to try; the away TV to confirm | partly | M | the plan, "from the cast on production (2026-12-07)" |
| R15 | A cast ended 2 s after the phone's page came back (Android lock-screen controls suspected); idea: log the Cast SDK's end detail | diagnosis | the owner, casting from their phone | Pixel + Chromecast | partly | M | the plan, 12-07 list; handoff memory: the "cast-taken-back cause" agent is still to launch |
| R16 | A seek made while the page is hidden stays stuck (Pixel's own player, 7 of 10 tries) | diagnosis | phone viewers using lock-screen controls | Pixel | partly | M | the plan, 12-07 list |
| R17 | A 404 on a just-opened WebRTC connection (production, 12-07) | diagnosis | relayed viewers | code + production log (read only) | yes | S | the plan, 12-07 list; no later commit names it |
| R18 | Whether WebRTC transports on the kept path close on a `pagehide` that is not persisted; to be measured on the Pixel alongside VQ477 (owner accepted) | measurement | phone viewers coming back to a page | Pixel + Chromecast | partly | S | the plan, line ~6702 |
| R19 | Small 12-07 web findings: `isSendingToldNow` is briefly true after a reconnect; `isDrawn` in `test-walk.tsx` sees hidden elements; a Play page code-load error note shows over the kept page | diagnosis | walk scripts that are wrong; a stray note | code reading | yes | S | the plan, line ~6702 |
| R20 | The stick was sent to sign in with its household called "gone" (seen once): what the stick held, and whether a household kept with no sign-in should be told "gone" at all | diagnosis, then an owner decision | a returning TV viewer | stick + code | partly | M | the plan, "The night of 2026-12-06", "Seen once" |
| R21 | Five 12-04 walk items "none investigated": a cast paused itself at 665.6 s of file 3231; an offer card with no buttons stayed on the remote; a playback started from the title page after a cast stopped; a guest's resume shows only on a fresh visit; rejoining by the same link did nothing | diagnosis | cast and Watch Together users | staging + Chromecast / headless browsers | partly | M (each S) | the plan, walks of 12-04 (line ~6265); no later commit names any of them |
| R22 | The Network page at 400 px scrolls sideways (document 488 px wide); cause unknown | diagnosis | phone admins | code + a headless browser | yes | S | the plan, 12-04 night (line ~6290) |
| R23 | Flaky tests not diagnosed: `TestSession_TheLastHolderIsAdmittedAtOnceAndAnotherWaitsItsWindow` (discovery/single); `TestPortBinds_RefusesAPortHeldAndHoldsNoneItTried` (cmd/orpheum); Firefox `up-next-place.browser.test.tsx`; a possible `rtcapi` flake | diagnosis | every gate run; check-pr reruns | code + repeated runs | yes | M | the plan, 12-04 night and 12-07 lists; `discovery/single/holder_test.go` and `cmd/orpheum/start_test.go` unchanged since November |
| R24 | Staging libraries 3 and 4 keep a root the node is not given | diagnosis | staging walks of those libraries | staging | yes | S | the plan, 12-04 night |
| R25 | A scripted seek on file 1285, then stalls and a picture standing still for two minutes ("to look at") | diagnosis | viewers who seek | staging + a headless browser | partly | M | the plan, owner answers of 12-04 (line ~6165) |
| R26 | The owner's phone drops 4–8 % of its frames; this does not happen on the Pixel. WebRTC delivery, the data cap and subtitles were tested and ruled out | diagnosis | the owner | the owner's phone | no | M | handoff memory 12-07, "hypotheses tested" |
| R27 | Smaller drawing costs left after the thinning was dropped: `focusThePicture` 67 ms, the history's writes 41 ms | measurement | stick start feel | Fire TV stick | partly | S | the plan, lines ~6486–6539 |
| R28 | A pause the follower did not make, seen once on the stick: D630 guards against it, but the cause is not known | diagnosis | Watch Together on the stick | stick | partly | M | the plan, line ~6554; D630 |
| R29 | The signed-in guest's join form shows an empty name (the field's first focus fixes it before `/me` loads): which should win | owner decision | signed-in guests | the owner | no | S | the plan, "a signed-in guest joins, leaves and joins again", "Open, a design question" |
| R30 | A guest by link never lets go of the playback | owner decision | hosts | the owner | no | S | the plan, "Next batch of 11-30" (no decision found) |
| R31 | E1 leftovers: a path inside an error's text; `foldersListRefused` logged at WARN | audit (small) | admins reading logs | code | yes | S | the plan, 12-04 night |
| R32 | The kept page takes 1.4 s on the stick: remeasure once the scroll-after-paint and content-visibility agent lands | measurement | stick users leaving a film | Fire TV stick | partly | S | the plan, 12-07 list; handoff memory (agent running) |
| R33 | Whether Quick Sync or NVENC is the first device to support | owner decision | GPU households | the owner | no | S | the plan, "six things soon" (asked, no answer found) |
| R34 | Mac tester: item 4 (an admin by script, an API key) and item 6 (the first scan looks hung) are owner design. Check whether app-keys-read-api-spec-2026-12-05.md already covers item 4 | owner decision | Mac beta tester | the owner | partly | S | the plan, Mac tester list (line ~5600) |
| R35 | D341, a hidden tab's interest: still only "Reserved", and the code differs from the owner's rules. `page-interest.ts` drops interest as soon as the tab hides, with no 30 s grace and no "unless it plays" | design pass | phones and background tabs losing their place | code reading, then the owner | partly | M | working-notes D341; `web/apps/web/src/page-interest.ts` (old inventory A-14) |
| R36 | D345, sweeps as job kinds: still "Reserved"; partly overtaken by the read-through sweep's batching | design pass | sweep scheduling | code reading, then the owner | partly | M | working-notes D345; "perf(jobs): the read-through sweep queues its files 500 to a write…" (C-6) |
| R37 | The playback survey: never started | measurement | evidence for the device floor | a tool to write, staging, Chrome, Safari (iPhone), Chromecast | partly | L | playback-survey.md "PLANNED"; closed-beta.md B3 "Not started" (A-9) |
| R38 | The quality controller's constants: each still "to be measured" | measurement | ABR on weak links | network profiles on nuc13 or staging + devices | partly | M | D352 "Values"; VQ24 unchecked (A-15) |
| R39 | WebRTC W5: set-up time at several round trips, and failure rates by kind of network (throughput was measured 10-28) | measurement | relayed viewers | staging with shaped links; beta data | partly | M | answers log "Reaching the core at home, and WebRTC's cost"; D293 §7 (E-14) |
| R40 | Diagnostics page design sketch: parts are built (sound test, kept problem reports) but there is no sketch for the page or its guided tests | design pass | beta support | the owner | partly | M | D435 §6, D524; standing-orders.md queues it "only then" (F-1) |
| R41 | The device lab's §0a/§8: how many presses and how much delay other services' TV apps take, and choosing the device floor | measurement | the device floor | TV hardware + the owner | no | L | device-lab.md "PLANNED" since 09-18 |
| R42 | The 10-25 audit's design items still without an answer: C4/S6, R2b, N7, C14/G10, W4, R13, R9, N13, R8; the gate items G6, G7, G13, S7, S8, W12, W14; the three ad-hoc settings caches | owner decisions | each its own | the owner | no | M | old inventory G-3 (G12, G3 and five others are done or decided) |

Device walks that are owed (verification, not research, but they use the same devices):
- VQ476 (stick)
- VQ477 (Pixel and Chromecast)
- VQ478 (back from a film)
- VQ472: the second half of step 3, and the phone
- VQ473: steps 3 to 6, and Full's frame cost
- VQ470, VQ471, VQ474
- VQ367 and VQ368 (AirPlay)

All of these are open in `verification-queue.md`. VQ475 waits for the away TV.

## 2. Closed, deferred by decision, or waiting on the outside world

| Item | State | Evidence |
| --- | --- | --- |
| Queued database performance (memory thread) | closed | "perf(settings): settings are held in memory, read again after each write"; the statement cache (11-19); design/research/database-access-audit-2026-10-15.md. The memory index still lists it as a thread |
| Runtime log levels (memory thread) | closed | D525, D529 built |
| iPhone as a test device | closed | the lead's since 2026-11-29 (machines.md, "Devices for testing") |
| D600: does VideoToolbox work on the Mac with nobody signed in? | closed | "docs(plans): VideoToolbox works on the Mac with nobody signed in, measured on the M4" |
| The AirPlay spike | closed | airplay.md "BUILT", lab runs 11-13; D473, D523. Only VQ367 and VQ368 remain |
| The seven unused aliases of v0.3.0 | closed | "refactor(api): the seven unused aliases of v0.3.0 are gone" |
| OnSessionEnded | closed | removed (the audit; morning note §1 answered) |
| The relay flake `TestService_LeavesAFailingRelayOutAndTakesItBackAtThePass` | closed | "test(ownrelay): a relay closed and started again keeps the core's TURN port behind a forwarder" |
| Whether Trakt revokes a token on unlink | closed | "fix(trakt): the device link, a refresh and a revoke are asked at Trakt's sign-in host"; D622 (the revoke takes up to a minute to show) |
| The cast icon stayed lit after the phone was locked | closed | "fix(sdk): a page put away reconnects its live connection however it is shown again"; "fix(web): the tray's cast icon is dimmed while the server's word on it is stale" |
| "Phone still casting" | closed | D634; "fix(cast): a Chrome Cast session of no cast is ended once the server says none is sent" |
| A receiver's last reports refused at Stop casting | closed | the plan, "Found / Built" |
| A guest leaves and rejoins at each next episode; a guest joins twice on arrival | closed | the plan, both "Built" |
| The wrong-chunk start; film 219's repeated step-up | closed | the plan ~6486; D629 |
| Main-thread thinning; D627 proposals 2 and 4 | dropped by the owner / likely moot | the plan ~6486 (drawing about 60 ms, translations 25 ms; thinning dropped). The lead should confirm 2 and 4 |
| Focus rings | closed (built) | "fix(web): the page's own moves of focus draw no ring…"; "refactor(web): one helper for focusing a place on the page" |
| m5 question 6 (a specimen screen) | overtaken | the UI gallery is built |
| The device registry | deferred | D635 decided, "for later" |
| Household discovery, relay, and profiles/PINs designs | research done | the designs are written; D603 and D604 hold the owner's answers. Building them is not research |
| Integrations groundwork | settled | D619–D621. Left: ask the two beta households what they run (the owner, outside) |
| Mac launchd and daemon measurements on the M4 (SMAppService, start before sign-in, folders read without a prompt, a swap by a non-admin) | deferred by the owner | proposals-2026-12-02 A: "We'll test this later"; mac-app.md |
| make check-mac (B), E3 d, D598 §3 | agreed, not built | build work, not research |
| The dependency audit (G-4, D220); the optimisation sweep (G-14); HDR tone-mapping scoping | deferred until after the closed beta | closed-beta.md "After the closed beta"; B3 |
| A sweep of other servers' test suites; tracker modules and arcade music | deferred | old plan, until most features are in / after the beta |
| FFmpeg 9.x | waiting on the outside world (jellyfin-ffmpeg 9.x); the web was not checked | old inventory G-15 |
| Sound late on the TCL TV (A-16; Web Audio adds 400–500 ms) | waiting on the owner at the TCL | idiosyncrasies "unverified"; VQ269, VQ275, VQ345 |
| Failing files 2542/2546/2554/2556/2558, 2893, 15103 | waiting: confirm on production once a node with the fix runs there | failing-files.md "Open" |
| VQ475 (far seek on a cast; a switch to a resumed file) | waiting on the away TV | handoff memory |
| Mac tester item 2 | waiting on the tester's problem report | the plan, Mac tester list |
| Competitor ideas (a demo server and others) | "for later" | the plan ~6233 |
| UX rewrite, one server per account, split devices/native, Rust, test-regime audits | deferred or conditional | memory threads; D298; A104 |
| The Chromium-90 scan; B5 phase 3b | in progress (the lead; the P0+P1 agent) | playback-assembled-once.md |

## 3. Could not classify

- **12-04 walk: logs show `userId=0`.** Probably fixed by "feat(log): Watch Together's lines name the signed-in user". No walk confirms it.
- **12-04 walk: no abandoned or completed report.** Probably fixed by the receiver-goodbye fix. Its "Left" note still names one gap: the sender ends the Google Cast session before the receiver's goodbye.
- **`firstAskOf` logs every given place with cause `castOver`.** D633's "feat(player): a person's start asks its window by what caused it" probably fixed this. It is not confirmed in the code.
- **Whether two plays sent far apart stay two at Trakt.** idiosyncrasies.md covers only a second stop sent soon after the first (409). No measurement of the far-apart case was found.
- **Start quality by node speed** (start-quality-by-node-speed.md, PROPOSED 11-27). Its proposal 2 was held "until GPU decode measured". The GPU choice is built, but no GPU decode measurement was found.
- **Uptime checks ("six things soon").** Not started. Unclear whether this is research or ops work.
- **The Sync Fig clip remake** (memory sync-fig-recipe). Its owner and urgency are unknown.
- **Episode orderings** (plan BUILDING since 10-25). Steps 1–4 are built. Three flagged points are owner questions with no answer found; whether any build remains is not checked.
- **m5 questions 4 and 7–11.** No recorded answer; they are owner questions, not research.

## 4. Proposed order

**A. Parallel now: code-reading agents, no device and no owner.** These run alongside the lead's R1, at most three at a time.
- **R1:** the lead runs this first.
- **R2.** Q: what is the lifetime rule for state a page holds, and where does each kind live? Start from D636 §7, the audit's item 12, `web/apps/web/src/app.tsx` and the kept-page code. Deliverable: the written rule as a standard draft for the owner.
- **R35, then R36.** Q: what should a hidden tab's interest be, given `page-interest.ts` today, and is "sweeps as job kinds" still needed after the batching? Start from D341, D345, `page-interest.ts` and the jobs package. Deliverable: two proposed decisions for the owner.
- **R5 + R19.** Q: which statuses do `mediaUnreachable`/`nodeAway` carry, and are the three 12-07 web oddities real? Start from `internal/core/api`'s errors, `web/packages/sdk/src/shown-page.ts` and `test-walk.tsx`. Deliverable: a findings note with a fix proposal for each.
- **R7 + R8.** Q: do the folder, address and castee start paths still differ, and what do the untwinned rules disagree on? Start from `play.tsx` (`firstAskOf`) and the twin-vector test. Deliverable: a list of differences, each with a failing-test idea.
- **R9 + R17.** Q: why were works 3701 and 3702 refused, and what makes a just-opened WebRTC connection 404? Start from `trakt/writes.go`, the staging database, `internal/core/rtcapi` and production's 12-07 log (read only). Deliverable: a cause for each, or the next measurement.
- **R22 + R24 + R31.** Q: what widens the Network page, why do libraries 3 and 4 keep that root, and which E1 leftovers remain? Start from the Network page component and staging's library roots. Deliverable: causes with a one-line fix for each.
- **R23.** Q: why do the four flaky tests flake? Start from `discovery/single/holder_test.go`, `cmd/orpheum/start_test.go`, `up-next-place.browser.test.tsx` and the `rtcapi` race note in idiosyncrasies.md. Deliverable: a reproduction count and a cause (the ownrelay fix's port forwarder is the model).
- **R10 (web part).** Q: what does Trakt's documentation say a scrobble pause takes late in a title? Deliverable: the answer with sources, for the owner's choice.
- **R4, then R3.** Q: what remains of the audit's item 13, and what does an audit of the left-out areas find? Split R3 by area. Deliverable: audit tables like the 12-05 audit's.

**B. Device walks, one at a time, in this order:**
1. **Pixel + Chromecast:** VQ477 with R18, then R15 and R16 (all phone-and-cast, one setup).
2. **Fire TV stick:** VQ476, R32 once its agent lands, then R27, R12 and R20 (and R28 if it recurs).
3. **Chromecast "Attic TV":** R14's new measure, then R6's C case and the R21 cast items.
4. **Staging + headless browsers:** R11 (direct-play starts, then the Pixel), R25, R21's guest items, VQ470, VQ471, VQ474.
5. **Larger measurements, when the walks above are done:** R38, R39, then R37 (the survey needs a tool first).
6. **The away TV, when the owner reaches it:** VQ475 and R14's confirmation.

**C. Owner first:**
- Questions with no answer yet: R13, R29, R30, R33, R34, R42.
- R10's late-pause choice, once the web answer is in.
- Whether D627 proposals 2 and 4 are closed.
- R40 and R41.
- R26, which needs the owner's phone.
