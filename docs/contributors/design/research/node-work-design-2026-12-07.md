# Node Work Recorded Once

> A design proposal for [the architecture audit](architecture-audit-2026-12-05.md)'s item 4 (2026-12-05) and D636 §6: "a node's work
> is recorded in four places". It changes no code. Written 2026-12-07 from the worktree at main's
> "perf(web): a kept page lays out only the rows of posters near the screen".

- **Status:** DECIDED and phases 0 to 7 BUILT, recorded as [D639](../../decisions/working-notes.md#d639--node-work-one-record-one-lease-one-preemption-one-limits-table-one-progress)
  (2026-12-07). What it leaves unbuilt is listed there. The text below is the proposal as written,
  kept as history: §1.3's timer table and the four records are what it replaced.
- **Decisions it rests on:** D231 (the queue, cache.db discardable), D233 §9 (exact protocol
  version), D234 §2–§7 (one path for a node's word, assigned state), D238 §3 (the node holds work
  in memory), D240 §5–§6 (window, pause), D248 (work lost), D250 §6 (runs kept faster than
  playback), D255 (tiers, quick pass, last reader), D324 §5 / D582 §3–§4 (hold back, take room),
  D511 (three failure classes), D540 (unheld running), D572/D573 (measuring hold), D581, D636 §5
  (D329 disk scheduling not pursued).
- **Not re-opened here:** who schedules a disk (D329, deferred by D636 §5), the byte socket (D327,
  D359 §2), the node holding its work in memory (D238 §3).

## 0. Recommendation

**Candidate A: consolidate in place. No new queue, no new transport.**

1. **The job row is the one record of an assignment.** Its holder (attempt token, node, node start,
   priority, play-driven, sent) is written in the *same* transaction that moves it to `assigned`.
   `node_attempt` becomes that child row, or columns on `job`; the separate `keep` write goes.
2. **Everything in memory is derived from it** and rebuilt from it on start: Exchanges' `attempts`
   map, chunks' `runTracker` run list. The priority a restart loads is the job's, not 0.
3. **One lease replaces the hand-tuned graces where they judge the same thing**: `assigned_until`
   renewed by the node's status/progress; unsent, stopping, unheld-running and silence become one
   rule ("the lease lapsed and the node does not list it").
4. **Every node kind records its result before the queue resolves it** (a Recorder per command
   type, checked by an arch test), so a late or resent result is never dropped and the work never
   done twice.
5. **One preemption vocabulary owned by `internal/core/nodes`** (pause, hold, cancel-for-room);
   chunks' keep-runs-fast asks through it instead of cancelling on its own. One progress field
   for every kind, and one "failed, run again" for every kind on the jobs page.

Why A: every node kind *already* goes through one mechanism (jobqueue → Exchanges → an Assignee →
the node's workList by token). The defects are in the seams between its four records, not in
the model. B and C (§4) each break a decision the code is built on and buy little more.

## 1. What exists

### 1.1 The one path every node kind already shares

`jobs.Enqueue` → a kind's runner claims the row (`internal/platform/jobqueue`) → its handler calls
`nodes.Exchanges.Assign` (`internal/core/nodes/assign.go:88-149`) → the command goes on the
node's long-poll `commands` → the node's `workList` (`internal/node/agent/working.go`) runs it by
priority then arrival within slots and device readers → progress and result come back on
`progress`/`result` (`internal/core/nodes/service.go:194-201`) → `Exchanges.Deliver`
(`exchange.go:243-271`) → the kind's Recorder (if any) and Assignee → the queue resolves the row.

### 1.2 The kinds

Concurrency in the core is 1 runner per kind (`internal/core/assembly/jobs.go:85-185`); the real
limit is the node's slot/reader window. "Kept by" is `givenUp` in the same table. "Recorder" is
whether `Exchanges.Deliver` records a result for an attempt it no longer holds.

| Kind (`jobs/queue.go:28-69`) | Who asks | Node slot (`nodeproto/commands.go` `Slot()`) | Reader | Progress | Failure kept by | Recorder |
| --- | --- | --- | --- | --- | --- | --- |
| make_chunks | a play; interest (D309) | encode/remux by capacity | yes | `progress_fraction` (`chunks/job.go:385`) | its item | **no** |
| read_through (loudness, picture timeline, keyframe index) | sweep; a play (D581) | readThrough | yes | `progress_fraction` (`readthrough.go:536`) | nothing | yes (`readthrough.go:106`) |
| trickplay | sweep; a play's scrub bar | trickplay | yes | own sheet path (`trickplaySheet`) | nothing (cache.db `trickplay`) | yes (`trickplay.go:108`) |
| make_artwork_sizes (incl. frame stills, D362) | sweep | artwork | **no** for a still (`commands.go:136`) | none | its item | yes (`artwork/service.go:106`) |
| extract_subtitle | sweep; a play | extract | yes | none | its item | yes (`subtitles/service.go:72`) |
| convert_fetched_subtitle | a fetch | extract | — | none | its item | yes (same) |
| scan (List) | sweep; a person; watcher | none | — | none | its item | **no** |
| examine (probe) | a scan | none | yes | none | its item | **no** |
| hash_whole_file | sweep | readThrough | yes | none | nothing | **no** |
| find_repeats | sweep | readThrough | yes | none | nothing | **no** |
| make_system_videos | start | encode | yes | none | nothing | **no** |

Core-only kinds (fetch_metadata, backup, renew_certificate) share the queue but not the node path;
they are out of scope except where §3 changes the queue.

**Outside every queue, and staying there:** the byte socket (direct-play reads, place probes
D327, folder lists D359 §2, recent log, held results; `internal/node/byteserver/doc.go`, opens
through `diskwatch.Gate` only); speed trials (node-local, idle class, yield to chunk runs,
`internal/node/speedtrial/doc.go`); watcher notices; `diskschedule` (not wired, D636 §5).

### 1.3 The four records of one assignment

| Record | Where | Written | Survives core restart |
| --- | --- | --- | --- |
| job row, state `assigned`, `assigned_until`, `progress_fraction` | cache.db `job` | by the runner, *after* `Assign` returns (`AssignThen`) | yes |
| attempt (token, node, node start, work) | cache.db `node_attempt` (`schema.sql:202-216`) | in `Assign`'s `keep` (`assign.go:240-260`), its own write | yes, **without priority, play-driven, yieldsTo** |
| `attempts` map, `stopping`, `heldBackUntil`, `measuringUntil`, `fasterWorkAt` | Exchanges, memory (`exchange.go:83-115`) | each event | rebuilt partly by `Load` (`assign.go:326-362`) |
| chunk runs: `storeByDir`, `evictedOnAt`, `heldBackOnAt`, `cancelledAtByJob` (1 h), samples | `chunks/runs.go:10-80`, memory | each event | **no** |

And the graces that bridge them, each tuned against the others (D9 below):

| Timer | Value | Where |
| --- | --- | --- |
| fasterWorkKeepsTheLastReader | 5 s | `nodes/lastreader.go` |
| quickPassRecheckEvery | 30 s | `nodes/quickpass.go:32` |
| GivenBackDelay | 30 s | `jobqueue/held.go:32` |
| FirstProbeDelay | 30 s | `jobqueue/destination.go:71` |
| nodeSilentAfterSeconds | 30 s | settings `registry.go:230` |
| unsentGrace | 1 min | `nodes/send.go:93` |
| UnheldRunningGrace | 1 min | `jobqueue/held.go:36` |
| stoppingGrace | 2 min | `nodes/reconcile.go:89` |
| nodeWorkMaxSilence | 5 min | `assembly/assembly.go:211` |
| MovementWindow | 30 min | `nodes/exchange.go:173` |
| cancelledMarkKeptFor | 1 h | `chunks/runs.go` |
| assignedJobLimitHours | 24 h | settings `registry.go:234` |

### 1.4 Differences: by reason, and by accident

**By reason (keep):**

- Slots per kind (encode by capacity, one each of the rest): D193 §2, D240 §5.
- Tiers fast/slow/person's and the quick pass: D255. Play-driven work pauses background (D240 §6).
- Failure kept by its item vs by nothing: a scan's or a subtitle's failure is a fact of the file
  (D231 §4); a hash or a trickplay is redone by a sweep. The *rule* is reasoned; *where* each fact
  is kept is not (D6).
- Artwork's own retry schedule (D213 §5).
- Byte reads outside the queue: a direct play cannot wait behind a queue (D327, D329 deferred).
- Limits checked on both sides (core window and node workList): D240 §5 — the node is the
  authority, the core avoids sending what will wait. Keep, but from one table (D10).

**By accident (fold):** D1–D7, D9 below.

## 2. Defects, with evidence

Each is verified by reading the code unless marked. None was reproduced by a run.

- **D1. A core restart makes every held play-driven attempt look like background.**
  `Attempt.Priority` is "0, the lowest, for one taken back after a restart, which cache.db keeps
  none of" (`assign.go:33-34`); `Load` rebuilds without it (`assign.go:326-362`). Then
  `takeRoomFor` (`bump.go:43`, `tierOf(held.Work, held.Priority)`), `isBumpedBefore`
  (`bump.go:116-136`), `isBackgroundTrickplay` (`bump.go:101`) and `parkBesidePlaying`
  (`playing.go`, `held.Priority >= jobs.PriorityPlayNow`) misjudge it: a played chunk run can be
  chosen to give room, and a software node can be sent a second encode beside a played one. The
  node still protects it ("yields to none", `commands.go:46`), so core and node disagree until
  the attempt ends. The job row *has* the priority; the attempt copy lacks it. No test found that
  restarts the core with a played attempt held (UNVERIFIED that none exists).
- **D2. The attempt and the job's `assigned` state are two transactions.** `keep` writes
  `node_attempt`; the runner writes `assigned` afterwards (`assign.go:88-149`). A crash or failed
  write between them leaves an attempt for a queued/running job or the reverse. It is bridged by
  `unsentGrace`, Overdue/`OnOverdue`, `GiveBackUnheld` and `SweepUnheldRunning` (D540 §6) —
  four repairs for one missing transaction. The fix history shows the seam: "fix(jobqueue): a
  claimed job is never left running, and a record that wrote nothing is a cancel", "fix(nodes): an
  attempt whose command is not queued yet is on its way, so no status judges it lost", "fix(agent):
  a status never says a command was taken before it lists the work, so none is judged lost",
  "fix(nodes): work an answer carried to the node is cancelled when its job ends, not withdrawn as
  never sent". 105 of 359 commits since 2026-10-01 to jobqueue, jobs, nodes, chunks and the agent
  are `fix`.
- **D3. Six of eleven node kinds drop a result that arrives for an attempt the core no longer
  holds.** `Deliver` records through a Recorder only when one is registered, else logs at info and
  drops it (`exchange.go:262-268`). Registered: trickplay, subtitles, read-through, artwork.
  Not: make_chunks' end report, scan, examine, hash_whole_file (a whole-file read), find_repeats (a
  season's decode), system videos. After a core restart or a lapsed grace that work is done again.
  The node resends until acknowledged, so the only missing piece is the core keeping it.
- **D4. Three preemption policies for one aim (play first).** Chunks' `keepRunsFast` *cancels* a
  slow run (`chunks/capacity.go:183-245`, D250 §6); nodes' `takeRoomFor` *pauses* one
  (`bump.go`, D582 §3); HoldBack and the measuring hold *pause all unplayed* work (D324 §5, D572).
  Their state is split: `heldBackOnAt`/`evictedOnAt` in chunks, `heldBackUntil`/`measuringUntil`
  in Exchanges. Each is called from a different place (chunks' progress handler, `chunks/job.go:
  380-400`; Assign; a play). Whether two can act on one run at once is not tested that I found
  (UNVERIFIED).
- **D5. Progress is uneven.** `progress_fraction` is written by chunks and read-through only;
  trickplay reports by its sheet path; the other kinds say only waiting/running/paused, so the jobs
  page cannot say how far a whole-file hash or a season's find_repeats has got.
- **D6. Failure facts live per kind and run-again has no one door.** Four tables plus cache.db's
  trickplay failures (code-debt row 36); D535 §9 forgets them "each by the package that keeps
  them"; failing-files.md's open trickplay entries wait on "how their failed jobs are run again".
- **D7. A frame still takes no device reader** (`commands.go:136`, code-debt row 22, D362 §3), so
  a still can read a disk beside a whole-file read that the reader limit was meant to keep alone.
- **D8 (by decision, noted only).** Direct-play byte reads and speed trials are counted in no
  slot or reader, so a direct play does not pause background reads on its disk. D636 §5 defers
  this; this design keeps room for it (§3.5) and changes nothing.
- **D9. Ten timers tuned against one another** (§1.3). Several judge the same question, "does the
  node still have this?": unsent (1 min), unheld running (1 min), stopping (2 min), silence
  (5 min), node silent (30 s). A change to one has needed a fix in another (the commits in D2).
- **D10. The reader/slot limits are spelled twice.** The default reader limit of 1 is set in
  `exchange.go:62-66` and again in the agent. They agree today; nothing checks they stay so
  (UNVERIFIED that no test compares them).
- **D11 (question, not a defect).** Work lost to a node's restart costs an attempt (D248,
  `UnansweredOutcome`, `exchange.go:183`); a node that restarts five times in a day fails a
  file's job. The queued-db-performance notes list "never count lost work against a film, stop
  retrying after repeated losses and show it on System" as for later. Q4 asks. **Answered and
  built (the owner, 2026-12-07):** a loss costs no attempt and five in a row give the job up, shown
  on System, recorded as [D640](../../decisions/working-notes.md#d640--work-a-node-lost-costs-no-attempt-and-five-losses-in-a-row-give-the-job-up-shown-on-system).

## 3. The target (candidate A)

### 3.1 One record

- `job` keeps its row; its **holder** is a child row `job_holder` (rename of `node_attempt`) with
  `job_id` as a foreign key and primary key (one holder per job), plus `attempt_token`, `node_id`,
  `node_start_id`, `work_json`, `priority`, `play_driven`, `takes_room_of`, `sent_at`,
  `lease_until`.
- **jobqueue gains `AssignTo(jobID, holder)`**: one transaction moves the row to `assigned` and
  writes the holder; `Resolve`/cancel/give-back delete it in the same transaction that changes the
  state. `nodes` never writes cache.db itself. A priority change (D324 demotion, a play's raise)
  updates `job.priority` and the holder's copy together, or the holder reads `job.priority` (better:
  no copy; Q1).
- Exchanges' `attempts` and chunks' run list become **indexes rebuilt from the rows**: `Load`
  reads holders joined to jobs, so priority, play-driven and kind are exact after a restart (D1).
  What stays memory-only is what may be lost: measured speed samples (re-measured) and
  `cancelledAtByJob` (an hour's memo; Q5).

### 3.2 One lease

- `lease_until` = now + `nodeWorkLease` (proposed 2 min; **as built, the owner, 2026-12-07:** three
  status intervals and never under 30 s, so 30 s by default, kept in memory, since `Load` renews
  every lease after a restart), renewed by each status that lists the token and each progress. The node's status already lists held tokens (D234 §6).
- One sweep replaces unsent, stopping and unheld-running: a holder whose lease lapsed and whose node
  does not list it is **lost** (ErrWorkLost, D248) — or, while the node is away, **parked** on the
  node's destination (as today). `MovementWindow` stays: it judges a stall, a different question.
  `assigned_until`'s 24 h becomes the lease's hard ceiling or goes (Q2).
- Kept apart, with reasons: the 5 s last-reader hold and the 30 s quick pass (D255 scheduling, not
  liveness); destination probing (D231 §5).

### 3.3 Every result recorded once

- Each node command type registers a Recorder; **`TestArch_EveryNodeCommandHasARecorder`** walks
  `nodeproto`'s command types against the registry. A Recorder is idempotent by content (the item,
  the file's identity), so the resend that follows a restart is recorded once.
- `Deliver` for an unknown token: record, then acknowledge. Never drop.

### 3.4 One preemption vocabulary

- `nodes` owns three verbs on a holder: **pause** (TakesRoomOf, D582 §3), **hold** (HoldBack and
  the measuring hold, D324 §5, D572 — one `heldUntil` per node with a reason), **cancel for
  room**. Chunks' `keepRunsFast` (D250 §6) calls `nodes.CancelForRoom(token, reason)` instead of
  cancelling through the queue itself, and its `heldBackOnAt`/`evictedOnAt` move to nodes.
- `TestArch_OnlyNodesPreemptsNodeWork`: no package but nodes cancels or holds an assigned job for
  room. Whether "cancel a slow run" should become "pause" is a behaviour change (B4).

### 3.5 One progress, one run-again, one limits table

- `progress_fraction` for every kind, sent on the one `progress` path; trickplay's sheet path
  stays for sheets but its fraction goes through `progress`. Each node command says how it measures
  (bytes read, frames, chunks).
- A **failed-jobs view** reads the failure facts through one interface each kind implements
  (`FailureFacts.List/Forget`); the jobs page gets one "run again" (D6, code-debt 36). The facts
  stay in their tables (they are persistent.db facts of the item, D231 §4).
- **`nodeproto.Limits`** holds slot and reader defaults; the core and the agent both read it
  (D10). A frame still gets a reader (D7, B5).
- Room left for D329: holders carry their device; a future direct-play reader would be one more
  holder with no job. Not built.

### 3.6 The wire

- The protocol version is matched exactly (`nodeproto/hello.go:26-30`, D233 §9): any change
  raises it from 89, and an older node is refused at hello and its work parks until it is
  updated. That is today's rule; no mixed-version support is proposed.
- Changes: `progress` gains a fraction for every command type; the status lists every held token
  with its state (already true for most; checked by a test); `Limits` is shared. Phases 1–3 need
  **no** wire change; phases 4 and 6 do (one version bump each, or folded into one, Q6).

### 3.7 The store

- cache.db is "versioned by discard" (`schema.sql:2`, migrations.md): a schema change raises the
  cache schema version (60 now) and the cache is discarded on start, losing timing only (D231 §3,
  `TestScenario_S78_DiscardingCacheDBLosesOnlyTiming`). The append-only migration rule (AGENTS
  rule 8) is persistent.db's and is **not touched**: no fact moves.
- A discard at deploy drops held attempts; the node keeps running them and their results arrive
  for unknown tokens — which §3.3 makes safe. So **phase 3 must land before or with phase 2's
  discard**, or the deploy redoes in-flight work once (acceptable, said for the owner).
- `make generate` for the new queries; `internal/store` stays the only SQL.

### 3.8 Tests

- Fake FFmpeg and `clocktest` as today; a core restart in a test is `Exchanges.Load` over the
  same cache.db (the pattern of `TestScenario_S78`).
- New `TestArch_…`: `OnlyTheQueueWritesWhoHoldsAJob`, `EveryNodeCommandHasARecorder`,
  `OnlyNodesPreemptsNodeWork`, `CoreAndNodeReadOneLimitsTable`.
- New scenario tests: a core restart with a played run held keeps it unbumped (D1); a crash between
  claim and send leaves no orphan (D2); a result for a forgotten token is recorded (D3).

## 4. Candidates

- **A. Consolidate in place** (above). Wire unchanged until phase 4; cache discard only; every
  decision kept. Size: L in total, in S/M phases. **Recommended.**
- **B. The node keeps its work durably** (a node-side store; the core asks it what it holds).
  Survives a node restart, which today loses work (D248). Contradicts D238 §3, adds a second
  durable record on a machine that may be a NAS with a sleeping disk, and leaves the core's four
  records as they are. Rejected unless node restarts prove costly (Q4).
- **C. Pull: the node claims work under a lease** from a core-side queue (the core never pushes).
  Removes the core-side window (D240 §5) and the unsent state entirely, and is the cleanest model.
  But it moves the bump/hold/play-first logic, which needs the whole picture of every node, into a
  claim query, rewrites the long-poll protocol, and re-opens D255 and D582. XL; most of its gain
  (one lease, one record) A gets by §3.1–3.2. Not recommended now; A leaves the door open.

## 5. Phases

Each lands alone with the gate green. "Red-on-revert" names the test that fails when the phase
is reverted. `Refactor-Only` phases carry characterisation tests written first.

### Phase 0. Pin today — S — `Refactor-Only`

- **What:** characterisation tests: a core restart with each kind held (what priority, what the
  bump picks); a result for an unknown token per kind (dropped or recorded, as today); the three
  preemptions on one node at once; every timer in §1.3 named by one test that shows what it
  guards. A test that pins a defect names it ("D1, awaiting phase 2").
- **Walk:** none.

### Phase 1. Every kind records its result — M

- **What:** Recorders for make_chunks, scan, examine, hash_whole_file, find_repeats, system videos;
  `Deliver` never drops; `TestArch_EveryNodeCommandHasARecorder`.
- **Red-on-revert:** a hash result arriving after a core restart is kept and the job not run again.
- **Behaviour:** B1. **Wire:** none.
- **Could go wrong:** a late scan result applied over a newer scan; each Recorder compares the
  file's identity and the scan's generation.

### Phase 2. One record, written once — L

- **What:** `job_holder` with priority and play-driven; `jobqueue.AssignTo` in one transaction;
  Exchanges and chunks' runs rebuilt from it; `keep` and `AssignThen` go;
  `TestArch_OnlyTheQueueWritesWhoHoldsAJob`. Cache schema version up (discard).
- **Red-on-revert:** the D1 scenario (restart, played run held, a background job is bumped, not
  it); the D2 scenario (a failed write between claim and send leaves neither orphan).
- **Behaviour:** B2. **Wire:** none. **Walk:** staging: restart the core during a cast; the play
  continues and the jobs page shows the run at play priority.

### Phase 3. One lease — M

- **What:** `lease_until`, renewed by status and progress; one lapse sweep; unsentGrace,
  stoppingGrace, UnheldRunningGrace and nodeWorkMaxSilence go where the lease covers them.
- **Red-on-revert:** an attempt the node never listed is lost after one lease, not after the
  slowest of four graces.
- **Behaviour:** B3. **Wire:** none (status already lists tokens; a test pins it).
- **Could go wrong:** the node's status interval vs the lease; the lease is set at three status
  intervals and a test ties them.

### Phase 4. One preemption — M

- **What:** pause/hold/cancel-for-room in nodes; chunks' keepRunsFast asks through it; the hold
  state moves; `TestArch_OnlyNodesPreemptsNodeWork`.
- **Red-on-revert:** two preemptions on one run at once do one thing.
- **Behaviour:** B4 (if the owner chooses pause). **Wire:** none if cancel stays; a version bump
  if a slow run is paused by a new command field.

### Phase 5. One limits table, a still takes a reader — S

- **What:** `nodeproto.Limits`; core and agent read it; `MediaFile()` returns the still's file.
- **Red-on-revert:** a frame still waits behind a whole-file read on its disk (D7).
- **Behaviour:** B5. **Wire:** version bump. **Walk:** none (fake FFmpeg shows it).

### Phase 6. One progress, one run-again — M

- **What:** a fraction for every node kind on `progress`; `FailureFacts` per kind; the jobs page's
  "run again" for failed jobs of every kind; closes code-debt 36 and failing-files' open
  trickplay entries.
- **Red-on-revert:** a hash's progress shows on the jobs page; "run again" re-queues a failed
  trickplay and forgets its fact.
- **Behaviour:** B6, B7. **Wire:** version bump. **UI:** the interface standard's checklist
  (ui.md); the owner sees the page before it lands (design cycle).

### Phase 7. Clear away — S — `Refactor-Only`

- Remove the dead timers, `node_attempt` names, the per-kind progress paths; update each package's
  `doc.go` invariants; record the decision (a new D number, named by the owner's go).

Order: 0 → 1 → 2 → 3 are the core of item 4 and should go together in one batch; 4, 5 and 6 are
independent of each other after 3.

## 6. Behaviour changes, for the owner

None is built without the owner's word; each is its own commit, red-on-revert.

- **B1.** Work finished while the core was restarting is kept, not done again (a whole-file hash,
  a season's find_repeats, a scan). Proposed.
- **B2.** After a core restart, a played run keeps its play priority: it is never the one bumped,
  and no second software encode is sent beside it. Proposed (a bug fix, D1).
- **B3.** A lost attempt is noticed after one lease (≈2 min) in every case, where today it is
  between 30 s and 5 min by path. Proposed. **Built (2026-12-07)** with a lease of 30 s; before it,
  a status not listing an attempt lost it at once, and silence took 5 min.
- **B4.** A run of chunks slower than playback is **paused** for the played run rather than
  cancelled (today D250 §6 cancels, and the work so far is kept but the run starts again).
  Question (Q3).
- **B5.** A frame still waits for its disk's reader like every other read. Proposed (D362 §3's
  intent).
- **B6.** The jobs page shows a fraction for every running node job. Proposed.
- **B7.** The jobs page can run again any failed job, of any kind, forgetting its kept failure.
  Proposed; who may (admin only) is Q7.

## 7. Questions only the owner can answer

1. **The holder's priority: a copy kept in step, or read from `job.priority`?** Recommend: read it
   (no copy); the bump code then reads the job row through the index.
2. **`assignedJobLimitHours` (24 h):** keep as the lease's ceiling (work held a day is ended) or
   drop it, since a lease renewed by a live node means the node still works on it? Recommend: keep
   as a ceiling, set by kind's longest honest run.
3. **A slow run of chunks: pause it (B4) or keep cancelling (D250 §6)?** Pausing keeps its
   FFmpeg's state but holds a slot; cancelling frees it. Recommend: keep cancel, through nodes'
   verb; revisit with evidence.
4. **Work lost to a node restart:** keep counting it as an attempt (D248), or count no attempt and
   give up only after N losses in a row, shown on System (the "for later" list)? This decides
   whether B is ever needed. Recommend: no attempt, a run-of-losses limit, shown on System.
   **Answered (the owner, 2026-12-07):** "Work lost to a node restart counts no attempt, and is
   given up only after several losses in a row, shown on System." Built as D640, five in a row.
5. **The one-hour memory of a cancelled run** (`cancelledAtByJob`): may a core restart forget it
   (today's behaviour), or does it belong on the row?
6. **Protocol bumps:** one bump for phases 4–6 together, or one per phase? Each bump means every
   node is updated with the core. Recommend: phases 5 and 6 share one.
7. **Run again (B7):** admin only, or anyone who sees the jobs page?
8. **Batch:** phases 0–3 as one batch before other work, or after the playback-assembled-once
   batch (D636 §1)? They touch different code (core/nodes vs web) and could run in parallel
   worktrees.

## 8. Out of scope

- Who schedules a disk, direct-play reads in the reader limits (D329; D636 §5).
- The byte socket's questions (D327, D359 §2) and speed trials (node-local by design).
- Core-only kinds (fetch, backup, certificate) beyond sharing `AssignTo`'s transaction rules.
- A node-side durable store (candidate B) and a pull model (candidate C).

## 9. What was not verified

- That no test restarts the core with a played attempt held (D1); that no test compares the two
  reader defaults (D10); that two preemptions on one run are untested (D4).
- The exact transaction boundaries inside `internal/store`'s job storage were not read line by
  line; D2's "two transactions" rests on `assign.go`'s order and the separate `cache.Write` in
  `keep`.
- That the node's status lists *every* held token in every state (phase 3 depends on it; phase 0
  pins it).
- The proposed 2 min lease is a starting number, not measured. The owner chose 30 s with a floor
  of 30 s (2026-12-07).
