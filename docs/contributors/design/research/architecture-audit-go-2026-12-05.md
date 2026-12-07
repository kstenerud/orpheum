> **ABOUTME:** The Go half of the architecture audit of 2026-12-05: the server's boundaries and the
> places where one fact has two owners, by file and line.

# Orpheum Go architecture audit (read-only, 2026-12-05)

- **Status:** Merged into [architecture-audit-2026-12-05.md](architecture-audit-2026-12-05.md), which [D636](../../decisions/working-notes.md#d636--the-architecture-audits-design-items-what-is-mended-and-in-what-order) decides on.

Scope: `cmd/`, `internal/` and parts of `pkg/` and `discovery/`. Nothing was edited, no tests were run and no network calls were made. D621 (typed topic events) is left out, apart from what its §7 leaves in place. Media is referred to by id only. All paths are relative to the repository root.

Overall: the boundaries the lint rules and arch tests enforce still hold. The expensive workarounds sit where the code keeps state in memory: casts, node attempts and the Watch Together hub. In each, one fact has two or more owners, and fix commits keep reconciling them.

## A. Load-bearing claims that hold

1. **The core never runs FFmpeg or parses media.**
   - Enforced by depguard `core-boundary` at `.golangci.yml:319-348`. It denies os/exec, `internal/node`, image libraries and media parsers.
   - Exception: `core-no-image` at `:353-360` exempts `internal/core/artwork` (D212).
   - `internal/archtest/rules_test.go:89` exempts only modernc.org/libc from the exec rule (D199).
   - Confidence: high (rules read).
2. **Only the store touches SQLite.**
   - Enforced by `TestArch_OnlyStoreImportsDatabaseSQL` and `TestArch_EachTableHasOneWritingPackage` (`internal/archtest/doc.go`). The api imports no `sqlcgen`.
   - About 20 core packages import `sqlcgen` directly. This is allowed by design, but it means schema changes ripple widely (library 44 files, identify 32, auth 14).
3. **A read request does not write.**
   - Enforced by D303 / DL10 through `internal/store/reader_writes.go:17-36`. Tests fail on a write that isn't on the list, and the server logs one as a warning.
   - The list has six entries, each with a reason (D202, D234 §3, D250 §5, D363 §8). None still names D303, which the file says would mark a defect.
4. **The core reads home and restore files in one place only.**
   - `internal/archtest/home_test.go:19` (D619).
   - The core's only `os.Open` is `internal/core/instancedir/archive.go:260` (the restore archive).
5. **Background work is derived by sweeps (D231).**
   - `internal/core/assembly/jobs.go:359,375,458`.
   - Exception: about 15 real-clock loops in `cmd/orpheum/metadata.go:63-153` (see C3).
6. **Some invariants are enforced by review only, with no test:**
   - the hub has no goroutine and its Sender never blocks: `internal/core/together/doc.go:23-24`;
   - the relay imports nothing from the core: `internal/relay/doc.go:80`;
   - `internal/core/turn/doc.go:21` and `internal/core/live/doc.go:18`;
   - the play log is append-only (D81, `internal/core/playback/doc.go:265`). This one does not hold: see B7.

   The relay rule could become a depguard rule at almost no cost.
7. **The event publisher allowlist** (`internal/archtest/events_test.go:16`) covers one topic so far (SessionsEnded, published from auth). That is consistent with D621 §7's order.

## B. Workarounds for earlier choices, most costly first

### B1. A cast has two owners: `live.Registry` and `together.Hub`
- **Original choice:** D337 put casts in the presence registry. D364 and D555 later made a cast "a session of one" in the hub. D555 §2 claims "one mechanism", but the registry was never taken out. D337 has 4 revisits, D364 has 9, and D555 amends 13 decisions.
- **Evidence:**
  - `internal/core/live/registry.go:67`: `UnansweredAfter` duplicates `together.CastUnansweredAfter` at `internal/core/together/cast_handed.go:161`.
  - `registry.go:151-160`: `heldCast` holds a `hand` copied from the hub.
  - `registry.go:178` and `:530-545`: the registry calls the hub's `hands` and `handed` while holding its own lock.
  - `internal/core/api/casts.go:285-315`: opening a cast is CastPuts then `Live.Cast`, with `Together.EndCast` as compensation on error. `:540-560`: ending a cast pairs `Live.End` with `Together.EndCast`.
  - `internal/core/assembly/assembly.go:335-404`: castMoved and castMovedAlong pair `hub.EndCast` with `EndHubEnded` and `HandAgain`.
  - `cmd/orpheum/casts_gone.go`: the sweep for gone casts has to end a cast in both owners.
- **Cost today:**
  - agent-failures A112 (a Chromecast went black for 5 s because each hand made a new credential; three registry tests had pinned that behaviour).
  - At least seven fix commits, for example "a cast's remote keeps its credential while its cast stays in its session", "a receiver is handed the session its cast is in…", "a cast leaving its Watch Together part is not ended by a failed read of its caster's rights", and "a device gone since its cast left a session is sent nothing at the cast's end".
  - debt-audit-2026-12-02 rows 9 and 10.
  - Every cast feature has to change both packages and the code that keeps them in step.
- **Corrected design:**
  - The hub owns the cast entirely: its credential, its session and its timeout.
  - The registry keeps only connections and devices. It delivers the hub's receive and sending messages through a delivery interface and keeps no `heldCast`.
  - Open and end become one hub call each, with no compensation step.
- **Size:** L. **Risk:** the receiver hand-off path, during migration; the receiver and remote socket tests protect it.
- **Confidence:** high. I read the code and the fix commits.

### B2. Node work state is kept in four places
- **Original choice:** D234 §7 (attempts persisted in cache.db), D231, D240 and D247 (11 revisits).
- **Evidence:**
  - `internal/core/nodes/exchange.go:78-115`: `attempts` "mirroring cache.db's", plus maps for stopping, heldBackUntil, measuringUntil and fasterWorkAt.
  - `internal/core/chunks/runs.go:14-31`: runTracker and `cancelledMarkKeptFor = time.Hour`.
  - `internal/core/chunks/job.go:300-348`: requeuedUnlessDone.
  - `internal/platform/jobqueue/held.go:34-36` (`UnheldRunningGrace`) and `storage.go:85-88`.
  - Grace windows tuned against one another: `internal/core/nodes/reconcile.go:89` (2 min) and `send.go:93` (1 min).
- **Cost today:**
  - The 2026-11-23 queue audit (`docs/contributors/design/plans/navigation-and-widgets-answers-2026-10-27.md:4935-4975`) says "the queue cannot tell that its record wrote nothing". Its fix was another backstop sweep.
  - 45 fix commits touch chunks, including "a run whose job is cancelled as it is given is forgotten…", "a run whose job ran out of time ends its hold to measure…" (debt row 11), and "the queue audit's smaller holes in giving work to nodes are closed".
- **Corrected design:**
  - The jobqueue row is the only record of who holds a job.
  - An attempt is a column or a child row of that job, written in the same transaction as the hand-out.
  - Chunks and nodes derive their in-memory views from the queue and discard them freely. The grace timers become a single lease expiry.
- **Size:** L. **Risk:** the hot path of play-driven chunk runs; restart reconciliation.
- **Confidence:** high on the duplication; medium on the remedy, because I did not read jobqueue storage in depth.

### B3. The core still schedules disks and slots after D329 §3 said it would stop
- **Original choice:** D329 §3: "The node decides its disks and its encoders … The core's window, bump and quick pass go."
- **Evidence:**
  - `internal/core/nodes/doc.go:171-240` still documents the core's window ("nodeJobsBeyondFreeSlots"), its bump (D255 §2) and its quick-pass wait.
  - `internal/core/nodes/bump.go:119` (`tierOf`).
  - The reader limit is defaulted twice: `internal/core/nodes/exchange.go:62-66` and `internal/node/diskschedule/schedule.go:140`.
  - The node has its own `Tier` at `schedule.go:12`.
- **Cost today:**
  - Two schedulers decide the same disk, which is the situation D329 was written to end.
  - D582 then added the bump-and-pause behaviour ("takes the room of") to the core side, so the core's scheduler grew after it was meant to go.
- **Corrected design:**
  - Finish D329 §3: the core sends work with its tier and deadline, and the node's scheduler decides reader slots and preemption.
  - Or record a decision that reverses §3 for the beta.
- **Size:** L. **Risk:** playback starvation during the switch.
- **Confidence:** medium. D582 may intentionally keep the core bump. I found no decision saying so.

### B4. Wiring through nil-means-silent hook setters
- **Original choice:** no decision found.
- **Evidence:**
  - 37 `On*`/`*By`/`Use*` setters in the core and 42 "nil tells nothing / when set" comments, for example `internal/core/together/hub.go:82-101`, `internal/core/nodes/assign.go:52-57`, `internal/core/library/scans.go:77` and `internal/core/auth/auth.go:190`.
  - Some hooks are set outside assembly: `cmd/orpheum/metadata.go:53-55`.
- **Cost today:**
  - debt-audit row 18 counts 62 hooks wired two ways.
  - A hook nobody sets fails silently, and no test notices.
  - D621 §5 keeps asks, wakes and in-write calls as hooks, so most of these setters will survive D621.
- **Corrected design:**
  - Required collaborators go into constructors as interfaces.
  - Optional ones get an explicit no-op that the caller has to choose.
  - All wiring happens in assembly. An arch test can forbid calling setters from `cmd/`.
- **Size:** M. **Risk:** construction-order cycles, which are what the setters currently hide.
- **Confidence:** high.

### B5. The hub tells its listeners after unlocking, method by method
- **Original choice:** D88 and the hub's rule of no goroutine (`internal/core/together/doc.go:23-24`).
- **Evidence:**
  - `internal/core/together/parts_told.go` (unlockTelling, partsChanged).
  - The hub has 48 `mutex.Lock()` calls: 37 end with a plain unlock and 11 with `unlockTelling`. Which one a method uses is decided case by case.
  - The invariants at about `doc.go:170-185`.
- **Cost:**
  - Each new method has to pick the right unlock. Get it wrong and a listener misses a change, or a deadlock follows (the registry calls into the hub under its own lock, see B1).
  - Consequence for D621: the hub can only publish events after it unlocks, and only through this mechanism.
- **Corrected design:**
  - Each mutating method returns a list of effects, and one wrapper applies them after unlocking.
  - Or every lock goes through a single `withLock(func) effects` helper.
- **Size:** M. **Risk:** low; the change is mechanical.
- **Confidence:** medium-high.

### B6. Each device has two live sockets, each with its own outbox
- **Original choice:** D416 §11 and D425 §3.
- **Evidence:**
  - `internal/core/api/live_socket.go:1-10,93-124,165-169`.
  - `internal/core/api/together_socket.go:31-37,60-62,296`.
  - debt row 8.
- **Cost:**
  - Ordering between the two sockets is not guaranteed. Cast and session changes cross both (see B1).
  - Back-pressure and reconnect logic exist twice.
- **Corrected design:** one socket per device with typed channels inside it, and one outbox.
- **Size:** M. **Risk:** web and receiver clients.
- **Confidence:** medium. I did not read the web side.

### B7. Play state is keyed by file, which breaks the append-only play log
- **Original choice:** D81 (append-only play log).
- **Evidence:**
  - `internal/store/queries/play.sql:139` deletes a user's play events.
  - `:186` deletes the play events of purged files.
  - `:224` rewrites `play_event.file_id`.
  - Callers: `internal/core/playback/purge.go:18,41,48`, wired at `internal/core/assembly/jobs.go:280`.
- **Cost:**
  - The claim at `internal/core/playback/doc.go:265` is false as written.
  - Watch history survives a purge only through a fold into `purged_watching`.
- **Corrected design:**
  - Key play events by item, with the file as an attribute.
  - Purging removes the file reference and leaves the event.
  - Or reword D81 to say what is actually guaranteed.
- **Size:** M (migration). **Risk:** history continuity and the Trakt sync.
- **Confidence:** high on the code; the intent is inferred.

### B8. Policy lives in API handlers and `cmd/`
- **Original choice:** the api's own doc claim (`internal/core/api/doc.go:3-6`: "the decisions belong to the packages it calls"). No decision ID found.
- **Evidence:**
  - The cast compensation code in B1.
  - `internal/core/api/together.go:735-745` (`endCastsOfSeatMoved`).
  - castMovedAlong takes `*api.Dependencies` (`internal/core/assembly/assembly.go:364`).
  - `cmd/orpheum/casts_gone.go`.
- **Cost:**
  - Every api test builds the whole server through `assembly.Build` (`internal/core/api/api_test.go:191`).
  - test-weight entry 30: a change anywhere reaches 295 of 311 api tests, and probes take 32-81 s.
- **Corrected design:** move these multi-step flows into domain services (cast, session), so handlers only translate requests and responses.
- **Size:** M. **Risk:** low.
- **Confidence:** medium-high.

### B9. One-release aliases still present
- **Original choice:** D425 §3 (decided 2026-11-05: "goes next batch").
- **Evidence:**
  - `internal/core/api/together_socket.go:31-37` (registered at `server.go:356`).
  - `internal/core/api/interest.go:40-47`.
  - `internal/core/api/pairing.go:145-155` (`/activations`).
  - code-debt row 13 still describes the web as using `/interest`.
- **Cost:** a small maintenance load on two paths, and stale docs.
- **Fix:** remove them once the web no longer calls them.
- **Size:** S. **Risk:** a client still on an old build.
- **Confidence:** high.

### B10. Configuration has three homes
- **Original choices:**
  - D200: TOML holds only what must exist before the database opens (`docs/contributors/decisions/working-notes.md:15796`).
  - D462 §2: `network.toml`.
- **Evidence:**
  - `cmd/orpheum/config.go` has 55 keys. Several of them are tunables, not needed before the database opens.
  - `internal/core/settings/registry.go` has about 99 keys.
  - `cmd/orpheum/network_settings.go:18-60` writes `network.toml` into the config at every start.
- **Cost:**
  - Admins have to know which home owns which knob.
  - The architecture map already lists "the admin's tunables" as having two owners.
- **Corrected design:** apply D200 strictly. Bootstrap settings stay in TOML and everything else goes to settings.
- **Size:** M. **Risk:** upgrading existing configs.
- **Confidence:** medium.

## C. Right choices that have outgrown their first shape

1. **The `together` hub**: 6.6k production lines and 68 invariants.
   - Sessions, casts, parts, seats, guests and credentials share one mutex.
   - Splitting cast handling out of it is the natural seam, and it pairs with B1.
   - Size: M-L.
2. **The `api` package**:
   - 110 files and 22.7k lines, `Dependencies` with 47 fields (`internal/core/api/server.go:77`), 97 invariants, and 11 `require*` authorisation helpers.
   - Splitting it into route groups, each with a narrow dependency set, would also shrink test reach (test-weight entry 30).
   - Size: M.
3. **Real-clock loops in `cmd/orpheum`**:
   - `cmd/orpheum/metadata.go:63-223`, about 15 loops plus `casts_gone.go:18` (`castsGoneEvery = time.Second`).
   - Architecture-map F4 said these would become sweeps. They are still constants.
   - Of the 13 test files that call `time.Sleep`, one is in `cmd/orpheum`; most are in the node.
   - Size: M.
4. **The architecture map** (`docs/contributors/design/architecture-map.md`) was last re-derived on 2026-10-04. It predates D555, D582 and D621, and several of its two-owner rows have since changed.
   - Size: S.
5. **The store's writer machinery** (`writer_gate.go`, `derive.go`, `tally.go`, `reader_writes.go` in `internal/store/`) is sound.
   - The list of allowed reader writes is the one to watch: every entry is a GET that has to write. Most come from play-driven queueing, which is part of B2's state.

## Suspected, not confirmed

- **B1's lock nesting:** `live.Registry.handOff` calls `registry.hands` (which goes into the hub) while holding the registry mutex (`registry.go:530-545`). If a hub listener calls back into the registry, that could deadlock. I did not trace the full call graph.
- **Background loss in castMovedAlong:** castMovedAlong drops errors (debt row 9), so a cast moved along may be left in one owner and not the other until `casts_gone` sweeps it.
- **A known flaky test:** `TestSession_TheLastHolderIsAdmittedAtOnceAndAnotherWaitsItsWindow` (plan line about 6332). It may come from real-clock timing in the hub, or from B2-style grace windows.
- **A port clash** in `listeners_test.go` (inventory H-10). It may point to fixed ports in production listener setup.
- **Which D582 means:** D582 may silently override D329 §3 (B3). If the owner meant that, B3 is a documentation gap rather than a workaround.
- **Policy beyond the api:** `library` and `identify` (92 and 84 invariants, the two largest domain packages) probably carry B8-style policy as well. I did not verify it.

## What I did not look at

- `library` and `identify` internals, apart from fix-commit subjects.
- `discovery/`, `internal/relay`, `pkg/`.
- Node internals in depth: agent, execx, the chunk maker, fdproxy.
- `auth`, `rtcapi` and the playback service, beyond purge.
- Store migrations and `invariants.sql` content.
- The web, `idiosyncrasies.md` and `principles/`.
- Anything at runtime: no tests, profiles or logs were run.