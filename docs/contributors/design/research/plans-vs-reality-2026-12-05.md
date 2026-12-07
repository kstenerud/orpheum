> **ABOUTME:** An independent, read-only check of the plans and the lead's reports against the code
> (2026-12-05): what each document says that the code contradicts, or leaves unrecorded.

# Plans against the code, 2026-12-05

- **Status:** Nothing decided. The plans were corrected in "docs: the state against the code of D329 and eleven plans, and the lead's walk of the sign-outs"; the architecture audit's Corrections follow it.

An independent check, read-only. I read the code, the git history and the documents. I ran no
test. I did not trust the lead's reading. Where I disagree with a document, including the
lead's two reports of today, I say so.

Labels:
- **CONTRADICTED**: a document says X; the code shows not X.
- **STALE**: a document is out of date, but a reader is unlikely to build on the error.
- **UNRECORDED**: the code does something no document records.
- **CONFIRMED**: checked and true.

"Verified" means I read the code or ran a grep over it. "Inferred" means I reasoned from
partial evidence.

## The short answer

1. **D329 is decided, and almost none of it runs.** Its only code is a simulation bench and a
   disk decider. Both were committed on 2026-10-22, the day it was decided. Neither has been
   touched since. Only the bench imports the decider. Every later scheduling decision
   (D572, D573, D580, D581, D582) was built on the older design (D240, D255, D324) and never
   names D329.
2. **Three package docs and three decision banners describe D329 as if it were running.**
   These are the misleading part. The architecture map and the 2026-10-27 inventory tell the
   truth: "not yet wired into the node"; "decider is written and simulated, not wired". So
   the fact was on record. It was on record only where a planner would not look.
3. **The claim that "two schedulers" decide a disk is false.** In production, one scheme
   decides each disk: D240/D255's. The core keeps a window, a bump and a quick pass. The
   node holds the work and enforces the core's reader limits and priority numbers. D329's
   node decider runs only inside the test bench.
4. **Many plan files have a Status line the code has overtaken.** Eight say "nothing is
   built", "not built", PROPOSED or PLANNED where the code holds the feature. The worst for
   casting: `playing-casting-together-rework.md` says "not built", while D555 says "decided
   and built" and the code cites D555 in 125 files.
5. **Most of the lead's audit holds when checked against the code.** It has three problems.
   Item 5 understates D329 (the gap is nine phases, not one paragraph). Item 2's root cause,
   "the sdk was scoped as transport", is wrong. Item 1's "D555 said one mechanism and the
   registry's copy stayed" leaves out that D555 §2 itself gives the registry the hand-off.

## Ranked contradictions

The ranking is by how much each could mislead someone planning the coming architectural work.

| # | Area | Finding | Section |
| --- | --- | --- | --- |
| 1 | node work and scheduling | D329 recorded as decided; phases 1 to 9 unbuilt; later decisions built on what it replaced | §1 |
| 2 | node work and scheduling | the `diskschedule` and `fdproxy` docs say the node schedules reads through D329's decider; it does not | §1.3 |
| 3 | node work and scheduling | the D240/D255/D324 banners say in the present tense what D329 changed ("the quick pass goes") | §1.4 |
| 4 | casting / Watch Together | `playing-casting-together-rework.md`: "not built"; D555: "decided and built" | §2 |
| 5 | web sdk and player | the audit's "the sdk was scoped as transport; 216 call sites live in the app" omits the domain code already in the sdk and player | §5 |
| 6 | node work and scheduling | the hindsight report's "two schedulers a reader must hold in mind" is false | §5 |
| 7 | play log | `internal/core/playback/doc.go:265`: "play state is an append-only event log". It is not. (The audit already found this.) | §4 |
| 8 | node work and scheduling | `interest-priority.md`: PLANNED, yet built and extended by D581/D582; `trickplay.md` depends on D329 for pieces, but trickplay was built on D255's bump (D580) | §2 |
| 9 | casting | audit item 1 is right in substance, but misquotes D555 §2's scope | §5 |
| 10 | other | `trakt.md` "nothing is built"; household discovery "PROPOSED" but built; `proposals-2026-12-02.md` "Nothing here is built" | §2 |

---

## 1. D329

### 1.1 What D329 decides

Source: `docs/contributors/decisions/working-notes.md`, the D329 entry. It revises D240 §5–6,
D255 §2–3 and D324 §2 and §4. It decides the following:
- "Numeric priorities and the play-driven flag go" (§1).
- "The node decides its disks and its encoders … The core's window, bump and quick pass go" (§3).
- Playback is admitted (§4).
- Four tiers order work (§5).
- Long work is made of pieces, and "preemption happens only at a piece boundary and throws
  nothing away" (§6).
- FFmpeg reads through the node (§7, revised by D330).
- Quiet hours (§8).

Its Status line reads "Decided 2026-10-22; §7 on its tests the same day. Phases in
work-scheduling.md §16". The plan's Status line reads "PLANNED". That label is accurate.

### 1.2 Each phase against the code

| Phase | What the plan says | What the code shows | Verdict |
| --- | --- | --- | --- |
| 0 | Simulation, "Begun 2026-10-22" | `internal/schedtest` exists. Git shows one commit, "test(schedtest): the scheduling bench, with today's work list as its baseline", and nothing after. The encoder, the uplink and the scenarios X1–X3 are not there. Only tests import it (its doc says so). | Begun, then left. Verified. |
| 1 | Decider "Begun 2026-10-22"; then the node's read path through the disk scheduler, with tiers, pieces of reads and latency feedback | `internal/node/diskschedule` exists (two commits, both 2026-10-22). **Its only importer is `internal/schedtest`.** My import scan over every Go package found it is the only package with no production importer, apart from `internal/store/storesources`, which holds only tests by design. FFmpeg does read through the node (`internal/node/fdproxy`, D330, pinned in `scripts/fetch_ffmpeg.py:45`). Those reads go through `diskwatch.Gate` (`internal/node/fdproxy/filesource.go:26,48`). That gate is a stall guard: it ends an operation that has gone past its time window. It does not order reads. SIGSTOP pausing, which this phase was to replace, is still the mechanism (`internal/node/execx/pause.go:88,131`). | Decider unwired. The FFmpeg-reads-through-the-node half is built, under D330. The scheduler half is not. Verified. |
| 2 | Wants, tiers and work keys; numeric priorities, `IsPlayDriven`, interest raising, window, bump and quick pass go | All still present and in use. `jobs.PriorityPlayNow` and `PriorityPersonsRequest` are at `internal/core/jobs/queue.go:156,172`. `PriorityLookedAt` is at `internal/core/jobs/interest.go:26`. The play-driven flag goes to the node on every command (`internal/nodeproto/commands.go:40-43`). The core's window is `parkIfWindowFull` (`internal/core/nodes/assign.go:137-151`). The bump is `internal/core/nodes/bump.go`; the quick pass is `internal/core/nodes/quickpass.go`. The node orders by priority (`internal/node/agent/working.go:228-252`). | Not built. Verified. |
| 3 | Pieces for long work: read-through coverage map, subtitle extraction, trick-play, prepare by segments | There is no coverage map anywhere. Trick-play resumes at its first unmade sheet (`internal/node/trickplay/doc.go:5-18`). That is a piece-like mechanism, but it was built under D580/D582, not D329. Work in the way is paused with SIGSTOP (D582) instead of being preempted at a piece boundary. | Not built as designed; one partial analogue. Verified. |
| 4 | Admission: encoder and disk shares; uplink admission; floor and choice | No admission code in the core outside the cast and invitation API's own sense of the word. Encoder slots are counted by the core's window (`nodes/doc.go`, "encode and remux slots … added up"). | Not built. Verified by grep; inferred for the uplink. |
| 5 | One read, two consumers | The subtitle package's "one read" is D340: one FFmpeg read serves all of a video's subtitle tracks. It is not this phase. | Not built. Inferred. |
| 6 | Quiet hours, value over cost, deficit round robin | No match for quiet hours or round robin in the code. | Not built. Verified by grep. |
| 7 | Writer-gate tiers; provider tiers and a quota reserve | The writer gate still has two classes, a person and the background (`internal/store/writer_gate.go:11-21`). Providers already hold back part of a host's rate for people (`internal/core/providers/importance.go`). That came from D231 §5 and predates D329, and it reads the numeric priority (`importance.go:66`). | Not built as designed. Verified. |
| 8 | Waiting states, miss ratios, wake log | `internal/core/waits` exists, built on D255 and D324. There are no miss ratios and no wake log. | Not built as designed. Verified. |
| 9 | The client's side | Not checked in depth. | Not checked. |

### 1.3 Documents that say D329 runs

- **CONTRADICTED.** `internal/node/diskschedule/doc.go:10-12` says the bench "runs the same
  code in virtual time that the node runs in real time, through Device". The node does not
  run it. Nothing outside `internal/schedtest` imports the package. Confidence high; verified.
- **CONTRADICTED.** `internal/node/fdproxy/doc.go:5-7` says reads are "read through the node's
  turn on the film's disk … every read is the node's to schedule, hold or refuse". Its line
  70 says "D329: the disk scheduler a Source reads through". In fact a `FileSource` reads
  through `diskwatch.Gate` (`filesource.go:20-48`). That gate answers a read as stalled
  when it passes its time window. It does no ordering, has no tiers and has no rate.
  Confidence high; verified.
- **CONTRADICTED, mildly.** `docs/contributors/design/architecture-map.md:122` says "a pure
  decider the node and `internal/schedtest` both drive; not yet wired into the node". The
  first half is wrong. The second half is right.
- **CONFIRMED honest.** `inventory-2026-10-27.md:223` (G-1) says "its decider is written and
  simulated, not wired … partly (phase 0, phase 1's decider)". So the true state was in the
  inventory given to the owner on 2026-10-27.

### 1.4 The decisions D329 revised still read as if D329 runs

- **CONTRADICTED.** In D255, the banner reads "§2 and §3 revised by D329: … preemption
  happens at a piece boundary and throws no work away; the quick pass goes". It is written
  in the present tense, as fact. The quick pass is in `nodes/quickpass.go`. D582 (2026-11-29)
  amended D255 §2 again, on the bump D329 removed.
- **CONTRADICTED.** In D240, the banner reads "§5 and §6 revised by D329 (2026-10-22): the
  node decides its disks and encoders from the wants the core sends". The core decides.
- **CONTRADICTED.** In D324, the banner reads "interest is a source of wants … numbers are no
  longer raised". Numbers are raised (`internal/core/interest/raise.go:146,162`), and D581
  extended the raising.
- **STALE.** D255's body has "(added 2026-10-23, until D329's node-side disk scheduler replaces
  bumping)". This is honest that bumping is temporary. Nothing tracks the "until".
- **STALE.** `interest-priority.md:10` says raising "gives way to tiers, admission and
  pieces". It did not.

### 1.5 Later decisions on scheduling, priorities, bumping, the node's disk or the encoder

I searched the decisions after D329 for these subjects. Only D330 names D329.

| Decision | Built on | Names D329? |
| --- | --- | --- |
| D330 (FFmpeg reads through the node) | D329 §7 | Yes. It revises §7. Its Status ("waits on published builds") is STALE: fdproxy 8.1.3-1-2 is pinned. |
| D335, D340, D349, D357, D362, D507, D571 | D324 raising, the background priority | No |
| D457 (speed trial at the node's start) | the node's encoder trial | No; outside D329's scope |
| D531 (probe hand-off) | D231 queue priority | No |
| D540, D544 (queue audit fixes) | D231/D234 queue | No |
| D572 (hold back for a fair speed reading) | D324 §5's hold-back | No |
| D573 | D572; `displaceForPlayedTrickplay` in `nodes/bump.go` | No |
| D580 (trickplay is a part of playback) | D240 §6 play-driven, D255 §3–4 quick pass and kept reader | No. It sends work play-driven, which D329 §1 removes. |
| D581 | amends D324; works with the bump and quick pass | No |
| D582 (pause instead of stop) | amends D324, D255 §2, D240, D573; core-side bump kept | No. It reaches the "no work lost" of D329 §6 by another route (SIGSTOP pause). |

The decisions index shows D329 as "revisited by D330" only. Every one of these was built on
D240, D255 and D324 as amended. None says it departs from D329.

### 1.6 My reading

D329 was decided, a bench and a decider were written that day, and the work stopped. The
inventory of 2026-10-27 says so honestly. The code since then grew the older design further.
Three package docs and three decision banners describe the decided design as if it were in
place. Answering only D329 §3, as the audit proposes, would leave §1, §2 and §4–§8 recorded
as decided and unbuilt. It would also leave `diskschedule` as a package nothing runs.

---

## 2. Plans in docs/contributors/design/plans/

I read each plan's Status line and checked the ones with a testable claim. The rest are
under "Not checked" at the end.

**CONTRADICTED (the Status line says unbuilt; the code holds it):**
- `playing-casting-together-rework.md:3`: "agreed by the owner (2026-11-25); not built". The
  D555 entry says "decided and built; phases 0 to 5 of the plan … are on main". The code
  cites D555 in 125 files, every section from §1 to §12. Verified by grep. High misleading
  risk for casting work.
- `trakt.md`: "SKETCH … nothing is built". `internal/core/providers/trakt/` exists: client,
  history, links, resume. There are 16 commits about Trakt. D610 is decided. Verified.
- `household-discovery.md`: "PROPOSED". D603 and D608 are decided. `orpheum discovery`
  exists (`cmd/orpheum/main.go:120`, `cmd/orpheum/own_discovery.go:87`), from the commit
  "feat(cmd): orpheum discovery runs a household's own discovery, and its key subcommand"
  (2026-12-01). The plans README (Sequence) still lists it as "Proposed … for the owner to
  decide". `household-relay.md` is in the same state with D604. I did not check what the
  relay builds for one household.
- `discovery-mode.md`: "the command and its web serving (W4b.8, W4b.5) come" later. The
  command exists (see above).
- `proposals-2026-12-02.md`: "PROPOSED. Nothing here is built". The code cites E1, E3a,
  E3b, E3c, E4 and E5 as built (`internal/core/problemreport/report.go:72-147`,
  `internal/core/api/together_signin.go:21`, `internal/core/nodes/doc.go`). Verified.
- `player-overlay.md`: "Nothing here is built". D407 is cited in 54 web files, for example
  `web/apps/web/src/player-overlay-state.ts`. Verified.
- `interest-priority.md`: "PLANNED". It is built (`internal/core/interest/raise.go`) and
  extended since by D581 and D582. Verified.
- `start-quality-by-node-speed.md`: "PROPOSED". Its own text says S1 and S2 are built, and
  D572 and D573 name its code. The label is wrong.
- `b1.md`: "PROPOSED … Phase A is built". Its body marks phases A to F **Built**, trick-play
  included. `b2.md` is similar, with Phase A built. Verified from the file; trickplay
  verified in the code.

**CONTRADICTED (a plan that depends on a design that was not used):**
- `trickplay.md:14,30` depends on D329 for "a Background kind, cut into pieces … yields when
  an encode's lead falls". As built, trick-play is raised by D324 interest, sent play-driven
  by D580, and paused with SIGSTOP by D582. It works, but not on the design the plan names.

**STALE (labels the code has overtaken; unlikely to mislead an architect):**
- `cut-a.md`, `schema.md`, `migrations.md`, `closed-beta.md`, `b0.md`, `library-model.md`,
  `scanner.md`, `web-client.md`, `stream-service.md`, `play-state.md`, `identification.md`:
  all "PLANNED". The things they describe are built and shipped. `cut-a.md` calls itself
  "the record of intent", which is defensible.
- `README.md` (plans), Sequence: "Cut A's design is frozen (D193 §8)". AGENTS.md rule 1 says
  it no longer is.
- `settings.md` is "IMPLEMENTED" and still in plans/. The README says an implemented plan
  moves to the archive.
- `chunks.md`: "Replaces nothing yet: direct play and prepare stay as they are". Prepare is
  retired (D344; `retire-prepare.md` is BUILT; `internal/node/prepared/doc.go:9`).
- `artwork.md`: "BEING BUILT (M2)".
- `m4.md`: "IN-PROGRESS". M4 shipped with Cut A; only its acceptance run is open.
- `up-next.md`: the Status line says §9 is built and, in the same sentence, "left, §9".
- `navigation-and-widgets-answers-2026-10-27.md`, the 2026-11-30 list (lines 5520-5573):
  item 4 is marked **Built (D599)**, and the summary below it says "4 waits on the owner's
  word". The same list's item 7 says the discovery command is "not" built. It is now built.
  Item 6 (uptime checks, in Connect) is "not started"; I did not check Connect.
- `architecture-map.md:172`: `web/apps/cast-receiver` is an "R9 (stub until M6, after Cut A)".
  The receiver is a full app with its own tests. The audit found this too.
- D330's Status ("waits on two things: published patched builds to pin") is out of date.
  `scripts/fetch_ffmpeg.py:45` pins ffmpeg-fdproxy 8.1.3-1-2.

**CONFIRMED.** `navigation-and-widgets`, "Next batch" entries since 2026-11-30: the items
marked built or not built that I checked agree with the code. The receiver's guest part
still has no stall reports, as the log says.

---

## 3. Decisions that say something goes, is removed, replaces or is the one way

(A second read-only agent sampled these. Scheduling claims were left out of its sample;
they are covered in §1 above. Its findings follow.)

46 claims were checked against the code by grep, and by reading the code where a grep was not
enough. 44 hold. Two do not.

**CONTRADICTED, in part: D555 §12.** It says "The device lab's pages go, with the separate cast
remote, the guest's cast page and the separate session viewer, their parts folded into the one
Play page."
- The cast remote went. `/casting` is only an old address that redirects
  (`web/apps/web/src/router.ts:147-150,245`).
- The guest's pages stayed. `web/apps/web/src/together-viewer.tsx` (800 lines) still has
  `TogetherViewer` (:121, the link guest's page) and `GroupFilmPage` (:203, the signed-in
  guest's page). Both are routed (`app.tsx:51,122,501`; `later-screens.tsx:180`).
  `together-guest-cast.tsx` (283 lines), `together-guest-tracks.tsx` and
  `together-guest-play.tsx` are still in use.
- The rework plan's built note (around line 253) says "The guest's player, tracks and Cast
  stay". So the plan records the change. No decision does. D557 says the guest's page is
  built from the Play page's parts, but it is still a separate page.
- Confidence medium-high. Verified.
- This matters for casting and Watch Together work: D555 reads as if the guest has no page of
  their own.

**Possibly CONTRADICTED: D416 §2.** It says "`/titles` and `/collections` as paths are gone."
- The API has no such routes. The web app's title page is still at `/titles/{id}`
  (`router.ts:178,497`).
- Whether this counts depends on whether §2 covers web addresses. §4 does cover a web address.
- Confidence low. Verified in code.

**CONFIRMED (44 claims), among them:**
- D344: prepare is gone.
- D371: the old Watch Together settings and fields are gone.
- D386 and D389: the old cast endings are gone.
- D416: no `/admin` prefix; the socket is at `/socket`.
- D426: table renames and drops.
- D493: direct delivery only.
- D555: a castee is gone at 20 s; no second session for a cast; `cast-uncontrolled.ts` is gone.
- D571: all `frame.go` files are gone.
- D199/D26: the core does not import `os/exec`.
- D231: one work queue.
- D238: the node opens no database.

**UNRECORDED:**
- Two 90-second cast timeouts (`live/registry.go:67`, `together/cast_handed.go:161`). They were
  added at the owner's request on 2026-11-03 and cite principles §28. D358 and D364 say "a
  minute".
- `live/registry.go:69-70` still describes a cast as "a session with that device", citing D337
  and D364. D555 amends both.

---

## 4. The architecture map and package docs

**Named tests.** I extracted every `Test…` and `Fuzz…` name from every `doc.go` under
`internal/`, `pkg/` and `cmd/`: 2,730 names. I checked each against the test functions that
exist. All exist. The only misses are three intentional prefixes (`TestArch_`,
`TestScenario_S7b_`). I also checked every `*.test.ts(x)` file named in the sdk, player, web
app and cast receiver READMEs (57, 61, 256 and 17 names). All exist. **CONFIRMED.**

**Statements about what a package does.** I read the claims in these packages:
`node/diskschedule`, `schedtest`, `node/fdproxy`, `node/diskwatch`, `node/agent`,
`node/execx`, `node/prepared`, `node/trickplay`, `node/readthrough`, `core/nodes`,
`core/live`, `core/together`, `core/playback`, `core/jobs`, `core/interest`, `core/chunks`,
`core/waits`, `core/trickplay`, `core/readthrough`, `core/providers`, `store`,
`store/storesources`, `web/packages/sdk`, `web/packages/player` and `web/apps/cast-receiver`.

- **CONTRADICTED.** `node/diskschedule` and `node/fdproxy`; see §1.3.
- **CONTRADICTED.** `internal/core/playback/doc.go:265`: "D81: play state is an append-only
  event log". `internal/store/queries/play.sql:139` and `:186` delete play events, by
  person and by purged file. `:224` re-keys them to a replacing file. The audit found this
  too. Verified.
- **CONFIRMED.** The live node and core packages state their real basis honestly.
  `node/agent/doc.go` names D240 §6 and D582 for its work list. `core/nodes` names D240 §5
  and D255. `core/chunks` names D572, D573 and D582. Each describes the code as it is. The
  false beliefs sit in the decisions and plans, and in the two packages above.
- **CONFIRMED.** Only `internal/store` imports a SQL driver or `database/sql` (grep across
  `internal`, `cmd` and `pkg`).
- **CONFIRMED.** No core package imports a node package.
- **CONFIRMED.** `core/live/doc.go:8-9` says "A cast's control is not here". The registry keeps
  a `heldCast` (the cast, which connection holds it, and its hand) and the casting rules
  (who may cast to whom, loops). It does not keep what the cast plays
  (`internal/core/live/registry.go:148-175`). The doc is accurate. See §5, item 1.

---

## 5. The lead's two reports of today

### [architecture-audit-2026-12-05.md](architecture-audit-2026-12-05.md)

| Item | Claim | Finding |
| --- | --- | --- |
| What holds | the core never runs FFmpeg; only the store touches SQLite | CONFIRMED (§4) |
| 1 | the registry has its own `heldCast` and a 90-second constant beside the hub's | CONFIRMED: `live/registry.go:151`, `live/registry.go:67` (`UnansweredAfter`), `together/cast_handed.go:161`. Nuance: the registry's constant is for a guest receiver, set equal to the hub's on purpose (`registry.go:64-66`). |
| 1 | open and end are two calls with a compensation step in the handlers | CONFIRMED: `internal/core/api/casts.go:282-307`. The hub's `OpenCast`, then `Live.Cast`, then `EndCast` when the second fails. |
| 1 | "D555 said 'one mechanism' and the registry's copy stayed" | **Partly wrong.** D555 §2 says "The live registry keeps which devices are connected **and the hand-off**, and no cast's control". The registry keeping a cast record for the hand-off is what D555 decided, not a leftover. The two-owner problem is real, but it is D555's own split. Reversing it needs a decision that amends D555 §2. Confidence high; verified. |
| 2 | two `sendReport` functions; the receiver's ignores the answer | CONFIRMED: `web/apps/cast-receiver/src/play-reports.ts:39` returns `Promise<void>`; `web/apps/web/src/play-state.ts:59`. |
| 2 | "the sdk was scoped as transport" | **CONTRADICTED.** `web/packages/sdk/src/` holds the Watch Together client's following, leading, drift and voice (`together-*.ts`), the start gate (`start-gate.ts`), Up next's rules (`up-next-lead.ts`, `up-next-offer.ts`), cast state, playback timing and the step-down foresight. `web/packages/player/src/` holds reports (`report.ts`), stalls (`stalls.ts`), the resume position and adaptive bitrate. The cast receiver depends on both packages (its `package.json`). A framework-free shared layer already exists. The finding is that the three assemblies share it unevenly. That changes the remedy: it moves the remaining logic into packages that exist and are already shared; no new module needs creating. Confidence medium-high; verified by listing and reading heads of files. I did not count the 216 call sites. |
| 3 | `.paused` read at 57 sites | Close: I count 59 outside tests. |
| 7 | "about 37" nil-silent setters | **Not reproduced.** I count 65 exported `Set…` methods in `internal/core` outside tests. Not every one is a hook. The figure is plausible as a subset; I could not confirm it. |
| 8 | 48 lock sites, 6,600 lines, 68 invariants, one mutex | CONFIRMED: 48 `.Lock()` calls, 6,569 non-test lines, 68 invariant bullets, one `sync.Mutex` (`together/hub.go:104`). |
| 11 | 36 direct `.focus()` calls | Close: 39 `.focus(` calls outside tests, helper included. |
| 12 | 86 contexts | Close: 88 `createContext` calls. |
| 13 | the play log is not append-only | CONFIRMED (§4). |
| Outgrown | `api`: 110 files, `Dependencies` of 47 fields | CONFIRMED: 110 non-test files, 47 fields. |
| Outgrown | about 15 real-clock loops in `cmd/orpheum` | CONFIRMED: 15 ticker, sleep and after calls. |
| Documents | the architecture map "dates from 2026-10-04 and still calls the receiver a stub" | Half right. Its header says re-derived 2026-10-04, and the receiver row is stale. But rows are kept up: one was edited today, for D621. |
| **5** | "D329 §3 says the core's window, bump and quick pass go. They did not … or D582 reversed it and D329 needs the amendment … the second costs a paragraph" | **Understated.** The first half is right. But D329 is not one section. §1 (priorities and play-driven go), §2, §4 (admission), §5 (tiers), §6 (pieces), §8 (quiet hours) and phases 2 to 9 are all unbuilt (§1.2). D580 to D582 built on what §1 and §3 removed. Docs in two packages say the decider runs. "A paragraph" would leave all of that recorded as decided. |

### [architecture-hindsight-2026-12-05.md](architecture-hindsight-2026-12-05.md)

- **Item 5, "The cost is two schedulers a reader must hold in mind": CONTRADICTED.** Only one
  design decides a disk in production: D240/D255, extended by D572–D582. The core's window
  sends work to a node within per-device reader counts (`nodes/assign.go:137-151`). It
  bumps by priority (`nodes/bump.go`) and holds back for a scan's quick pass
  (`nodes/quickpass.go`). The node's work list holds that work and starts it within the
  same reader limits, which the core sends it (`node/agent/agent.go:386,482`). It orders
  by the same priority numbers (`working.go:228-252`) and pauses background work for
  play-driven work. That is one scheme split across two processes, as D240 designed it:
  "the core keeps the smarts … the node enforces its devices' limits". The second
  scheduler, D329's, runs only in the test bench. A reader planning from the report would
  think a D329 node scheduler is live and needs reconciling. It is not. Confidence high;
  verified.
- **"D582 then extended the core's side"**: CONFIRMED.
- **Item 2, "The sdk is transport"**: CONTRADICTED; see above.
- **Item 1, "That is D555, said a year into the design"**: D555 was decided on 2026-11-25. The
  project's decisions begin in 2026-09, so "a year" is wrong by about ten months. A small
  point, but it overstates how long the first model stood.
- **Item 4, "45 fixes touch chunks"**: I did not recount this.
- **"The server is close to what the expert would have advised … items 1, 4, 7 and 8 … none
  blocks a plan"**: this leaves out D329. The owner's own scheduling redesign is unbuilt.
  Later decisions built against it. On my reading, that is the largest decided-but-absent
  piece of server architecture.

---

## 6. Code that only tests use, and docs that say something runs when it does not

- **`internal/node/diskschedule`**: imported only by `internal/schedtest`. My scan of every Go
  package's importers found no other production package without a production importer.
  `internal/store/storesources` is the other test-only package; its doc says it holds only
  tests. Verified.
- **Docs that describe as running what no production path wires**:
  - `diskschedule/doc.go:10-12`
  - `fdproxy/doc.go:5-7` and `:70`
  - `architecture-map.md:122` ("the node … drive")
  - the D240, D255 and D324 banners
- **UNRECORDED.** No document I found says that D580 to D582 deliberately departed from D329.
  The code's comments cite D240, D255 and D324 as the live rules (for example
  `nodes/assign.go:137-150`).
- **UNRECORDED.** Phase 3's "pieces" partly exist as trick-play's resume at a sheet
  (`node/trickplay/doc.go:6-18`), built under D582. No plan connects it to D329 §6.

---

## What I did not check

- Phase 9 of D329 (the client's side: abortable posters, the windowed grid, re-declaring on
  reconnect).
- The audit's commit counts: 7 cast fixes, 45 chunk fixes, 84 focus fixes, 46 WebRTC fixes.
- The audit's "216 API call sites", "141, 54 and 50 files", "39 listener sets", "94
  module-level variables", the five reload guards, and the "three copies of 'refused for
  good'". The phrase is in five non-test files, in more than one sense.
- Audit items 4, 6, 9, 10 and the configuration's three homes, beyond the counts above.
- The plans not named in §2: accessibility, airplay, api-compatibility, audio-presentation,
  audio-switch, auth, backup-restore, batch-2026-10-30, bug-reports, client-from-core,
  content-safety, data-timeliness, deployment-ease, device-lab, discovery-core,
  episode-orderings, external-lists, google-cast (status only), hosted-relay,
  info-page-revamp, integrations-groundwork, app-keys spec, internationalisation,
  jellyfin-api-shim, jobs-rebuild, lan-origin, library-browsing, loop-playback, m5,
  mac-app, media-kinds-and-sets, media-segments, observability, offline-download,
  parental-controls, performance-targets, play-statistics, playback-redesign,
  playback-survey, profiles-pins-parental-controls, public-release, release,
  remote-access, repoint-library, retire-prepare, rules-engine, scenarios,
  security-updates, setup-simplification, sharing-model, subtitle-acquisition,
  testing-strategy, threat-model, toolkit, transcoding, tv-client, tv-device-tests,
  upload-budget, vq-triage, watch-together, webrtc-transport.
- `navigation-and-widgets-answers-2026-10-27.md` before 2026-11-28. Its "next batch" sections
  from 2026-10-28 to 2026-11-27 (about thirty) were not checked one by one.
- Web package exports used only by tests: I scanned Go packages only.
- Connect, ops, the site and ffmpeg-fdproxy's own repository.
- Whether the household relay is built.
