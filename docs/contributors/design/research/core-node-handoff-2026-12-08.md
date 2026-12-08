> **ABOUTME:** A proposal for how the core hands work to its nodes: what parks and unparks it today, the races left open, three redesigns and a recommendation.
> **ABOUTME:** Research for the owner, not a decision. Line numbers are at "docs(research): the codebase audit of 2026-12-08, its size, its fragile seams, and sharing with React Native".

# The hand-off of work from core to node

Status: proposal, for the owner's choice. Nothing here is decided.

Marks used below: **verified** means read in the code or seen in a test named here.
**Inferred** means reasoned from the code, with no test or log that shows it.

## 1. What exists

### 1.1 The mechanism

The generic queue (D231) knows destinations as strings. A handler that cannot do its work returns
a `Parking`. The queue then holds every job on that destination until the destination comes back.

- `Parking` has `Destination`, `Reason`, `Since`, `ProbeAt`, `AwaitsSignal`, `IsProbeFailure` and
  `IsBackPressure` (`internal/platform/jobqueue/destination.go`). Verified.
- Parked state lives **in memory only**: the `parkedBy` map and the `signalledAt` map
  (`destination.go:98-111`). The package's doc says so and that review enforces it. Verified.
- The job's row in cache.db keeps the destination it last parked on. `runner.park` writes
  `Destination: cmp.Or(parking.Destination, claimed.row.Destination)`
  (`internal/platform/jobqueue/runner.go:335-364`). Verified.
- A claim is one SQL statement, run under `claimMutex` (`runner.go:244-286`). It skips the
  `Unclaimable` list, which holds every parked destination whose probe is not due
  (`destination.go:326`). Verified.
- A parking with `AwaitsSignal` is never probed. Only `Unpark` brings it back
  (`TestRunDue_ADestinationThatAwaitsASignalIsNeverProbedAndResumesWhenUnparked`). Any other
  parking is probed, backing off from 30 s to an hour. Verified.
- `Unpark` (`destination.go:241-262`) deletes the parking and always records
  `signalledAt[dest] = now`. If the destination was parked, it wakes the runners, and for a
  parking that is not back-pressure it logs `destinationBack` and asks for the sweeps. Verified.
- `park` (`destination.go:152-205`) first asks `takeSignalFor(dest, lookedAt)`
  (`destination.go:226-233`). That call **deletes the signal whenever it is asked** and answers
  whether the signal came at or after `lookedAt`. If it answers yes, the parking is dropped and the
  runners are woken (the D540 §7 rule, "a signal that comes before its parking is kept for it").
  Verified.
- `lookedAt` is the claim's time (`claimed.at`, `runner.go:361`). For `ResolveBy` it is `taken`,
  read before the handler decides (`runner.go:164-186`). For an outside caller of `Queue.Park` it is
  zero, so any signal not yet taken answers. Verified.
- A wake is a `nudge` on a buffered channel of one per runner (`queue.go:460-494`). Each runner
  also ticks once a second (`cmd/orpheum/metadata.go:61`). There is one runner per kind
  (`internal/core/assembly/jobs.go:85-185`). About eight kinds send work to nodes, so several
  handlers can look at one node at the same moment. Verified.

### 1.2 Each kind of destination

The constructors and prefixes are in `internal/core/jobs/destination.go:50-94`. `PartsOf`
(`destination.go:115-146`) parses a string back into a struct of seven `IsX` booleans
(`destination.go:97-112`).

| Destination | Parked by, on what | Unparked by, on what | Kind | State lives in |
| --- | --- | --- | --- | --- |
| `node:N` | `Send`/`ParkUnlessConnected` (`nodes/send.go:17-37`) and `Assign` (`nodes/assign.go:98`) when the node is not connected; `Unanswered` (`send.go:41-50`) when an answer finds it not connected; `ParkOnNodeNeedingUpdate` (`assign.go:398`, `jobs/destination.go:199`) | `unparkOnHello` (`nodes/enrol.go:95-121`) only | AwaitsSignal | memory (node state in `nodes.Service`) |
| `anyNode` | artwork when `ConnectedNodeID` finds none (`core/artwork/service.go:200`) | `unparkOnHello` only | AwaitsSignal | memory |
| `slot:N:<work>` | `parkIfWindowFull` (`assign.go:~157-215`), `parkBesidePlaying` for encode (`nodes/playing.go:30-54`) | `unparkRoomFor` when an attempt is forgotten (`assign.go:243-252`, `306-314`); `unparkOnHello` for every slot; a raise to play (`core/interest/raise.go:277-300`) | AwaitsSignal, back-pressure | memory (attempts in `Exchanges`) |
| `reader:N:<device>` | `parkIfWindowFull` | `unparkRoomFor` only if the node is connected; `unparkOnHello` for each device and for devices gone; a raise to play | AwaitsSignal, back-pressure | memory |
| `prepared:N` | a run refused for no room (`core/chunks/job.go:483`), through `ResolveBy` | every status that shows room (`nodes/facts.go:166`) | AwaitsSignal, but in effect level-triggered by the status cadence | memory; the status is memory only |
| `playing:N` | `parkBesidePlaying` (`playing.go:30-54`) | its `ProbeAt` (the hold's end); `EndHoldToMeasure` (`playing.go:93`) | probed at a time, back-pressure | memory |
| `lastReader:N:<device>` | `nodes/lastreader.go:49` (D255 §4) | its `ProbeAt` (`keptUntil`); a raise to play | probed at a time, back-pressure | memory |
| `quickPass:N:<root>` | `nodes/quickpass.go:66` | its `ProbeAt` (now plus 30 s); a raise to play | probed, back-pressure | memory |
| `root:N:<path>` | `ParkOnMissingRoot` (`jobs/destination.go:215`) from a disk stall (`nodes/disk.go:82`) and `ParkIfUnder` (`core/library/playable.go:230`) | `OnPathsFound` (`core/assembly/nodes.go:168`) | AwaitsSignal | memory |
| `tmdbApi`, `tmdbImages`, `opensubtitles` | `providers.inJob` and, outside a job, `Park` (`core/providers/service.go:340-365`, `parkingFor` at `377-396`) | a success outside a job (`service.go:364`); `CredentialsChanged` (`431-440`); the probe | probed; AwaitsSignal for missing or refused credentials | memory |
| `coreStorage` | the storage handlers | the probe | probed | memory |

Retiring a library or a folder calls `Forget` on its destinations
(`TestCancelWhere_CancelsTheOpenWorkOfWhatIsRetiredAndForgetDropsItsDestination`). Verified.

Readers of parked state: the jobs view (`internal/core/jobs/view.go:74`), the attention page
(`internal/core/api/needs_attention_pages.go:317`), the disk-full check
(`internal/core/chunks/disk_full.go:20`), identification (`internal/core/api/identification.go:235`)
and providers (`service.go:246`, `360`, `436`, `549`). Verified.

### 1.3 Restarts, reconnects, leases and preemption

| Event | What happens to parked work | Evidence |
| --- | --- | --- |
| Core restart | Both maps are empty. Every queued job is claimable again and its handler looks afresh. Every node is "awaiting hello" until it says hello again, so the first looks park on `node:N`. Attempts come back from cache.db (`Exchanges.Load`, after `assign.go:314`). | Verified by reading; D234 §7 |
| Node restart | Its hello names a new start. Attempts given to the old start are interrupted, and the work is lost and tried again (D238 §3, D640). `unparkOnHello` brings back `node:N`, `anyNode`, every slot and every reader. | `TestHello_ANodeThatStartedAgainInterruptsTheJobsWaitingOnIt`, `TestHello_BringsBackTheWorkParkedOnTheNodeAndOnAnyNode` |
| Node reconnect with hello | As for a restart, without the interruption. | `TestHello_BringsBackTheWorkParkedOnADeviceTheNodeNoLongerNames` |
| Node heard again without hello | `answersAgainLocked` (`nodes/connection.go:132-139`) logs `nodeAnswersAgain` and **unparks nothing**. A node says hello only when its own request fails (`TestAgent_SaysHelloAgainAfterLosingTheCore`). | Verified by reading |
| Node silent | After `nodeSilentAfterSeconds` (30 s by default) with no open poll, the node is not connected. New sends park on `node:N`. | `TestNodeConnection_IsConnectedWhileItPollsOrWasHeardLatelyAndSilentOtherwise`, `TestSend_ACommandToANodeNotConnectedParksItsJobAndSendsNothing` |
| Lease lapse | One sweep settles the attempt. If the node went away, the job parks on `node:N`; otherwise the work is lost and tried again (D639). | `TestWatch_AnAttemptIsSettledWhenItsLeaseLapsesAndNotBefore`, `TestExchange_ASilenceTellsTheNodeToStopAndParksOnlyWhenItWentAway` |
| Preemption | A play's work bumps background work on its device (D240 §6, D580). The bumped attempt is forgotten, which runs `unparkRoomFor`. | "fix(nodes): two preemptions judged at once on one node do one thing"; verified by reading `assign.go:306-314` |

### 1.4 Races and stuck states

Each pair is an observation that parks and an event that unparks. "Closed" names the test that
proves it.

| Pair | Status | Evidence |
| --- | --- | --- |
| One handler looks at a node before a hello and parks after it | Closed | `TestRunDue_ASignalToAParkedDestinationAnswersAParkingThatLookedBeforeIt` (`destination_test.go:210`) |
| One handler finds a slot full; the room is freed before it parks | Closed | `TestPark_RoomMadeBetweenTheLookAndTheParkIsNotLost` (`nodes/cancel_window_test.go:36`) |
| **A. Two or more handlers look before a hello and park after it** | **Open** | Verified by reading. `takeSignalFor` deletes the one signal. The first parker takes it. The second parks `node:N` with `AwaitsSignal` and waits for the next hello, which may never come while the node stays up. No test has two parkers. |
| **B. A node is judged silent, a handler parks `node:N`, then the node is heard again without a hello** | **Open** | The parking is verified by reading (`send.go:28-50`); the missing unpark is verified (`connection.go:132-139`). The node shows as connected while its work waits. That a node is heard again without a hello is inferred: a poll that outlives the silence setting would do it. |
| C. An outside caller parks a provider while an old signal waits | Open, heals itself | Verified by reading. `Queue.Park` passes a zero `lookedAt`, so any old signal cancels it. Providers unpark on every success outside a job (`service.go:364`). Cost: one extra failing call. |
| D. A hello unparks a slot with nothing held; the job that takes the signal then fails elsewhere; a second job parks on the slot | Open, rare | Inferred. Room comes back only when an attempt is forgotten or on the next hello. Usually other held work ends soon and frees it. |
| E. Two handlers both find no room in `prepared:N` | Closed by construction | Every status unparks it (`facts.go:166`), so a lost signal costs one status period. `TestStatus_ShowingRoomBringsBackTheRunsParkedOnThePreparedDirectory` |
| F. `playing`, `lastReader`, `quickPass`, outside hosts | Closed by construction | They are probed at a time and cannot stay stuck past their `ProbeAt`. |
| G. Missing or refused credentials | Open by design | Only `CredentialsChanged` brings them back. That is the intent: only a person can fix it. |

Race A matters most. Its window is widest at the core's start. Every node is awaiting hello, about
eight runners each tick once a second, and each parks `node:N` on its first look. Production
showed one straddler at v0.8.35's start: the node was parked 8 ms after its hello. The fix
"fix(jobqueue): a signal to a parked destination answers a parking that looked before it" closed
one straddler, not two. Verified by reading the fix and `takeSignalFor`.

### 1.5 The fixes this seam has needed

`git log --format=%s --since=2026-10-01 -- internal/platform/jobqueue internal/core/jobs internal/core/nodes`
lists 218 commits, 54 of them `fix`. Grouped by cause (my grouping; some fit two groups):

1. **An edge-triggered wake-up was lost or came too late (5).** "fix(jobqueue): a signal to a
   parked destination answers a parking that looked before it"; "fix(interest): work a person waits
   on brings back the room it waits for at every pass, not once"; "fix(nodes): a root whose disk
   answers again comes back before its scan"; "fix(jobqueue): a busy destination with room again
   asks for no sweep"; "fix(library): the scan that brings an unavailable root back goes first".
2. **A wait was classed wrongly: down, back-pressure or failure (8).** "fix(jobs): a node's full
   window is back-pressure, logged at debug, not a destination down"; "fix(nodes): work waiting for
   a scan's quick pass of its disk is back-pressure, not a destination down"; "fix(nodes): work
   waiting for a disk's readers says so, where it named a blank slot"; "fix(core): a wait for room
   never spends a job's attempt nor fails it"; "fix(core): a wait keeps a job's last failure and
   says itself apart"; "fix(core): a job's failing alone counts only on the destination where it
   was shown"; "fix(jobqueue): a failed probe hands the next to another job, and a job failing alone
   parks nothing"; "fix(nodes): a prepare stalled on its prepared directory's disk parks there, and
   its media stay available".
3. **Who holds an attempt, and when it is lost (15).** Among them "fix(nodes): work is lost only on
   its node's word, a status that does not list it"; "fix(nodes): two preemptions judged at once on
   one node do one thing"; "fix(nodes): one lease bounds every attempt given to a node, and one
   sweep settles it"; "fix(nodes): who holds a node's work is written with its job's assignment, in
   one transaction"; "fix(nodes): two bumps at once bump two attempts, not one twice";
   "fix(nodes): an attempt whose command is not queued yet is on its way, so no status judges it
   lost"; "fix(nodes): a node is sent its work only once its job is recorded assigned (4c.1)".
   D639 rebuilt this part; it now has one record, one lease and one sweep.
4. **Admission policy: who may take room (7).** For example "fix(nodes): a look gives its film's
   work its place in the queue and no claim on room"; "fix(node): one person's play-driven work
   never waits for another's slot"; "fix(nodes): play-driven work is never held back in the core for
   its disk's readers"; "fix(nodes): slow work leaves a disk's last reader to faster work that came
   for it lately".
5. **Other (about 19):** progress shown, logging, configuration, the library's roots.

Groups 1 and 2 come from one design choice: the queue holds a copy of each destination's state and
learns of changes by edge-triggered signals. Group 3 had the same shape, and D639 fixed it by giving
the attempt one owner. Groups 1 and 2 have not had that treatment yet.

## 2. Options

The measure: no duplicated work, no drift between two copies of a fact, and no wait a person can
feel. Every option keeps D231's parking for outside hosts and storage, where the queue cannot ask
anyone and a probe is the right tool.

### Option A: one source of truth, asked at claim time (level-triggered)

The queue stops holding a copy of node state. Before each claim it asks the owner of each
destination kind whether that destination can take work now.

- **Typed sum.** `jobs.Destination` becomes a closed sum: `Node{ID}`, `AnyNode`, `Slot{Node, Work}`,
  `Reader{Node, Device}`, `Prepared{Node}`, `Playing{Node}`, `LastReader{Node, Device}`,
  `QuickPass{Node, Root}`, `Root{Node, Path}`, `Host{Name}`, `CoreStorage`. It is still stored as a
  string in cache.db and parsed once. The seven booleans of `DestinationParts` and the
  `//nolint:errcheck` parse in `PartsOf` go. A switch over the sum that misses a case fails the
  lint, if the owner adds `gochecksumtype` (a gate change, so the owner's).
- **The question.** jobqueue gains an interface, say `Authority` with one method
  `Unclaimable(now) []Destination`. The nodes package implements it for every node-side kind from
  its own state: nodes not connected, windows full, readers busy, holds running. The claim joins
  that list to the probed parkings it already sends. Nothing is parked on node kinds, so nothing
  can be stuck there.
- **Capacity.** The window stays counted in `nodes`, as it is now (`takeRoomFor`). A handler that
  finds no room returns "wait", and the job goes back to queued with its destination. It is
  claimable again exactly when the authority says room exists.
- **Restarts.** Core restart: the authority starts empty and says every node is not connected;
  each hello changes the answer. Node restart: as today for attempts (D640); the claim sees the node
  connected at once. Reconnect without a hello: "connected" is the answer, with nothing to signal.
  Lease lapse and preemption: the attempt is forgotten, the window count drops, and the next claim
  sees the room.
- **Cost per claim.** One call under the nodes mutex, building a list of the destinations that
  cannot take work: a few entries per node. The SQL claim already takes such a list. Not measured;
  inferred to be microseconds beside the SQL claim.
- **Wake-up.** Any change in the authority's state calls `Wake` (the nudge exists). The 1 s tick
  stays as the bound: a lost wake costs at most one tick, never forever.
- **Latency.** Hello to running: today milliseconds when the signal lands, unbounded in races A
  and B. After: milliseconds through the nudge, at most one second through the tick. A freed slot:
  the same.
- **Observability.** A log event when a destination's answer changes (`destinationOpen`,
  `destinationClosed`, at debug for capacity), a measure of how long queued work waited for each
  kind, and a System-page line such as "Node N connected; its work waits for room since 12:04"
  (or "for nothing", which would mean a fault).
- **What it removes.** `AwaitsSignal` and `signalledAt` for node kinds; `unparkOnHello`
  (`enrol.go:95-121`); `unparkRoomFor` (`assign.go:243-252`); the room unparks in
  `interest/raise.go:277-300`; the unpark in `facts.go:166`; the D540 §7 rule for node kinds. The
  audit [audit-go-2026-12-08.md](audit-go-2026-12-08.md) §3.4 estimates 300 to 600 lines.
- **Risk.** It changes how every node-bound job waits. The jobs view and the attention page read
  parked state today and must read the authority instead.

### Option B: versioned state per destination, capacity as permits

The queue keeps parking, but each destination has a generation number, and capacity becomes a
counted semaphore inside jobqueue.

- **Typed sum.** As in A.
- **Parking.** A handler's look records the generation. `Unpark` increments it and never
  consumes it. A parking whose recorded generation is older than the present one is dropped. Any
  number of straddlers are then answered, which closes race A.
- **Capacity.** `slot:` and `reader:` become permits: acquired at the claim, released when the
  attempt is forgotten. A claim for a destination with no free permit is skipped in SQL.
- **Restarts.** Core restart: permits are rebuilt from the attempts cache.db holds. A node heard
  again without a hello still needs an explicit `Unpark`, so race B stays a duty to remember.
- **Cost, wake-up, latency.** As today, plus a counter. A forgotten `Unpark` still strands work.
- **What it removes.** The consumed signal and `unparkRoomFor`. It keeps two copies of capacity,
  the permits and the node's own window, which can drift.

### Option C: the smallest change that makes the present scheme correct

1. Replace the consumed signal with a generation per destination (the parking half of B). This
   closes races A and C.
2. `answersAgainLocked` unparks `node:N` and `anyNode`, as a hello does. This closes race B.
3. A safety net in the sweep: every `sweepCheckEvery` (one minute, `cmd/orpheum/metadata.go:26`),
   unpark any `node:N` whose node is connected, and log `parkedWhileConnected` at warn when it
   finds one. Any lost signal not yet found becomes a bounded wait, and visible.

- **Typed sum.** None in this step.
- **Latency.** Hello to running: milliseconds. In a case not yet found: at most a minute, logged.
- **What it removes.** Nothing. It adds about 60 lines plus tests.

### Recommendation

Do **C now** and **A as the target**.

C closes the two open races with small, testable changes, and its safety net bounds anything
missed. It fits before the next release.

A is correct by construction. Nothing on the node side can be stuck, because nothing is parked
there: each claim asks the one owner of the facts. It removes a copy of node state, which groups 1
and 2 of the fixes show is where the bugs come from. B fixes the signal but keeps a second copy of
capacity and still depends on callers remembering to unpark. It is the wrong middle.

## 3. How it is proven

- **Deterministic interleaving test (clocktest).** Drive two handlers by hand: both look while the
  node awaits hello, then the hello, then both park. Assert both jobs are claimable at the next
  `RunDue`. Variants: silence, park, heard again without a hello; a full slot, two lookers, one
  forgotten attempt. These fail against today's code (races A and B), so they are revert-red.
- **Model test of orderings.** Enumerate every ordering of a small set of steps: look 1, look 2,
  hello, park 1, park 2, silence, heard, forget an attempt. For each, run the real queue and the real
  `nodes.Service` with the fake clock and assert the invariant from the audit: a connected node with
  free room and claimable work is given it within one tick. Eight steps give at most 40,320
  orderings; dropping those that break causality leaves far fewer. Run time is inferred to be
  seconds.
- **Architecture claims (`TestArch_`), for A:** no `Parking` outside jobqueue names a node kind;
  only the nodes package answers for node destinations; no code outside `jobs/destination.go`
  parses a destination string by prefix. For C, the interleaving test proves more than an
  architecture test could.

## 4. Migration

Each step ships alone and leaves the system working.

| Step | Touches | Size | Risk | Staging walk | Before the next release? |
| --- | --- | --- | --- | --- | --- |
| 1. A generation instead of a consumed signal, with the two-parker test | `platform/jobqueue/destination.go` | about 40 lines and a test | low | restart the core with a node attached; every kind runs within seconds | yes |
| 2. `answersAgainLocked` unparks `node:N` and `anyNode`, with a test | `core/nodes/connection.go` | about 15 lines and a test | low | cut a node's network for 40 s, restore it, watch its work resume without a hello | yes |
| 3. The sweep's safety net and the `parkedWhileConnected` log | `core/nodes`, the sweep | about 30 lines | low | none beyond step 1; check the log stays quiet | yes |
| 4. Measures and the System-page line | `core/api`, the web System page | medium | low | read the line during a busy scan | can wait |
| 5. The typed sum for destinations, no behaviour change | `jobs/destination.go` and its callers | medium, wide | low | none; the tests carry it | do not rush |
| 6. The authority for `node:N` and `anyNode`; stop parking them | the jobqueue claim, `core/nodes`, `jobs/view.go`, the attention page | medium | medium | restart core and node in both orders; pull a node's cable | no |
| 7. Capacity kinds to the authority; delete `unparkRoomFor`, the hello's slot loop and the raise's unparks | `core/nodes`, `core/interest` | large | medium | play during a scan on one disk; play on two devices at once | no |
| 8. Remove `AwaitsSignal` for node kinds and the D540 §7 rule for them | jobqueue | small | low once 6 and 7 hold | none | no |

Steps 1 to 3 go before the next release. Steps 6 and 7 change every node-bound wait. They should
get their own batch, with the model test in place first.

## 5. Questions for the owner

1. **Is option A the target?** Recommend yes: it removes the second copy of node state, where
   groups 1 and 2 of the fixes came from.
2. **Steps 1 to 3 in the next release?** Recommend yes. Race A can happen at every core start,
   which is every release.
3. **Add `gochecksumtype` to the lint configuration** for the destination sum? It is a gate change
   and yours. Recommend yes, at step 5.
4. **Keep the 1 s tick as the bound**, or lengthen it once wakes are level-triggered? Recommend
   keeping it: the cost is small and it bounds every missed wake.
5. **Should missing credentials keep waiting until a key changes** (race G)? Recommend yes, with
   the attention item it already has.
6. **The System-page line:** show it only when work has waited on a connected node for more than a
   minute? Recommend yes, so normal back-pressure never shows it.
