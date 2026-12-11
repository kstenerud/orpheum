# Panic inventory, 2026-12-11

The owner, 2026-12-11: "We should make sure that nothing can bring the server down except for a
fundamental problem that makes continuing impossible. Stray panics anywhere need to be caught
intelligently", and "guard at work edges, like at the job boundary or other things shaped like
tasks". This note lists every place a goroutine starts, and every edge of a unit of work, in the
core, the media node, `cmd/orpheum` and the public discovery packages. For each, it says what unit
it is, whether a panic there was caught before, and how it is caught now. It also lists what no
`recover` can catch, and what covers that instead. The mechanism is `pkg/guard`. Its `doc.go`
holds the invariants and names the tests.

## Policy per kind

- **A work edge** is a unit of work run under `guard.Call` or `guard.Run`: a job, a sweep, one
  library's pass, a listener, a request, a socket's message, a callback. A panic fails that unit
  alone, as an error would. It is counted (`guard.Recovered`) and logged at error with the unit's
  name, the value and the stack. The caller then goes on to the next unit.
- **A one-shot goroutine** is started by `guard.Go`, `guard.Group.Go`, `guard.AfterFunc` or
  `guard.AfterContext`. A panic is logged (`panicRecovered`) and counted, and the goroutine ends.
  Whatever was waiting on it sees what it would see if the work had returned early, so each such
  site must hand its result over in a `defer` or tolerate the missing hand-over (see "State that
  may be unsound" below).
- **A needed loop** is started by `guard.Loop` or `guard.Group.Loop`. A panic is logged
  (`loopRestarting`) and counted. The loop is called again from the start after a wait that
  doubles from 1 s to 1 min, read from an injected clock. A run that lasted a minute starts the
  waits over. The loop builds its own ticker and working state inside the call, so a restart
  does not reuse state a panic left half written.
- **An HTTP server** is wrapped by `guard.HTTPServer`. A request that panics is logged
  (`requestPanicked`) with its method and path, and answered. The core's API answers in the D675
  §8 shape (`api.AnswerPanicked`: 500, `{"error":{"code":"internal","message":"internal error"}}`).
  Other servers answer a plain 500. net/http's own `http.ErrAbortHandler` is let through. A server
  with no `ErrorLog` gets one that writes to the program's logger. Before this change, net/http's
  per-connection recover already stopped a handler panic from killing the process. It dropped the
  connection with no answer, though, and wrote the stack to stderr, outside the structured log.
- **Fundamental** failures are those where continuing is impossible: the database cannot be
  opened, a listener cannot bind, the configuration is invalid. These still end the process,
  through `cmd/orpheum`'s `dispatch` returning a non-zero status and `main` calling `os.Exit`.
  None is a panic. The container restart policy brings the process back (see below).

## Starts and edges

"Before" says whether a panic there was caught before 2026-12-11. "Now" says how it is caught
after this branch. "Left" means not converted on this branch. Line numbers are at the branch's
point.

### Work edges

| Where | Unit | Before | Now |
| --- | --- | --- | --- |
| `internal/platform/jobqueue/runner.go` handler call | one job | yes, `jobqueue.Guard` (D233 §6) | `guard.Call`; `Guard` moved to `pkg/guard` |
| `internal/platform/jobqueue/sweep.go` | one sweep's round | yes, `jobqueue.Guard` | `guard.Call` |
| `internal/core/assembly/nodes.go` scan-ended hook | one scan's end | yes, `jobqueue.Guard` | `guard.Call` |
| `internal/core/identify` `IdentifyAll`, `IdentifyOwed` | one library's pass | no: a panic ended the sweep's round and the libraries after it | `guard.Call` per library (`identifyLibraryAlone`) |
| `internal/core/events/events.go` `tellOne` | one listener | yes, without the stack and not counted | `guard.Call`, with the stack, counted |
| HTTP: core API (`serve.go`, `https.go`) | one request | net/http's recover; no answer | `guard.HTTPServer` + `api.AnswerPanicked` (D675 §8) |
| HTTP: node channel (`nodes.go`), byte socket (`node.go`), discovery dev (`dev_discovery.go`), own discovery (`own_discovery_tls.go`) | one request | net/http's recover | `guard.HTTPServer`, plain 500 |
| `internal/core/rtcapi/channel.go` `serveGuarded` | one data-channel request | yes, its own recover | left: to move onto `guard.Call` |
| `internal/core/api/live_socket.go:113`, `together_socket.go:138` | a socket's reader goroutine, each message | no | left |
| `internal/core/nodes` node messages | one node message | inside the node channel's HTTP handler, so net/http's recover ended the whole channel | `guard.HTTPServer` on the channel; a per-message edge is left |
| `internal/node/agent/working.go:153` | one command | yes, its own recover | left: to move onto `guard.Call` |
| play session (core `playback`, node `execx`) | one session | no | left |
| provider calls (`internal/core/metadata`) | one call | inside a job, so the job's guard | covered by the job's edge |
| the repo's own `On…` subscriptions (`OnChange`, `OnPassOwed`, `OnCancel`, `OnOverdue`, …) | a callback | runs on the caller's goroutine | covered by the caller's edge; no own guard needed |

### Goroutine tops, `cmd/orpheum` (converted)

| Where | What | Kind | Before | Now |
| --- | --- | --- | --- | --- |
| `metadata.go` `startBackgroundLoops` | a job runner per kind | needed loop | no | `guard.Group.Loop` "jobRunner kind" |
| same | node leases (`Exchanges.Watch`) | needed loop | no | Loop "nodeLeases" |
| same | the sweeps (`Queue.Sweeping`) | needed loop | each round guarded; the loop no | Loop "sweeps" |
| same | demote unwanted, raise interest, Trakt, prune finished, discovery, port mapping | needed loops | no | Loop, by name |
| `metadata.go` `startUpkeep` | artwork cache upkeep, session uses, upload log, upload share, Together lifetimes, casts gone, resource use, problem reports' expiry | needed loops | no | Loop, by name, each with its own ticker (`everyTick`) |
| `serve.go`, `nodes.go`, `node.go` | `Serve` goroutines | one-shot | no | `guard.Group.Go` |
| `https.go` | `ServeTLS` goroutine | one-shot | no | `guard.Go` "httpsServe" |
| `listeners.go` `joinListeners` | one accept loop per listener | one-shot | no | `guard.Go` "acceptConnections" |
| `node.go` | folder watcher | needed loop | no | `guard.Group.Loop` "folderWatch" |
| `node_refused.go` | refused encoder retry | one-shot | no | `guard.Group.Go` |
| `own_relay.go` | own relay service | needed loop | no | `guard.Go` + `guard.Loop` "ownRelay" |
| `last_run.go` | run record kept alive | needed loop | no | `guard.Go` + `guard.Loop` "runRecord" |
| `dev_discovery.go`, `own_discovery_tls.go` | close on context end | one-shot | no | `guard.AfterContext` |
| `own_discovery_tls.go` | certificate renewal | needed loop | no | `guard.Go` + `guard.Loop` "discoveryCertificate" |

### Goroutine tops left to convert

Each of these is a bare `go`, a `sync.WaitGroup.Go`, a `context.AfterFunc` or a `time.AfterFunc`.
None was caught before. A panic in any of them still ends the process.

- **Core:**
  - `api/live_socket.go:113`
  - `api/together_socket.go:138`
  - `problemreport/keeper.go:254`, `:272`
  - `home/address.go:331`
  - `discovery/signal.go:110`, `:192`, `:193`, `:214`, `:366`
  - `discovery/discovery.go:515`
  - `ownrelay/pair.go:58`
  - `ownrelay/recentlog.go:54`
  - `portmap/upnp.go:98`
  - `portmap/pcp.go:108`
  - `reachability/reachability.go:268`
  - `rtcapi/rtcapi.go:244` (`go paced.run()`), `:489`, `:587`, `:641`
  - `rtcapi/channel.go:123`
  - `rtcapi/ended.go:105`
  - `rtcapi/relay_failed.go:165`
- **pion callbacks** (run on pion's goroutines):
  - `rtcapi/rtcapi.go:496` `OnConnectionStateChange`, `:517` `OnDataChannel`, `:583` `OnICECandidate`
  - `rtcapi/channel.go:113` `OnClose`, `:122` `OnMessage`
  - `rtcapi/ended.go:103` `OnClose`
  - `rtcapi/verdict.go:50` `OnOpen`
  - `rtcapi/writer.go:80` `OnBufferedAmountLow`
- **Media node:**
  - `agent/agent.go:428`, `:430`, `:432`, `:655`
  - `agent/answer.go:163`
  - `agent/subtitle.go:119`, `:135`
  - `agent/working.go:148`, `:189`
  - `byteserver/probe.go:48`
  - `byteserver/folders.go:107`
  - `chunks/trace.go:87`
  - `diskschedule/device.go:124`
  - `diskwatch/gate.go:110`, `:120`, `:130`, `:137`
  - `execx/process_linux.go:51`
  - `execx/execx.go:423`, `:447`, `:468`, `:520`, `:597`, `:657`
  - `execx/film.go:244`
  - `fdproxy/channel.go:175`, `:269`
  - `speedtrial/trials.go:96`
  - `watch/watcher.go:195`
  - `watch/inotify_linux.go:86`, `:90`
- **Shared:**
  - `store/checkpoint.go:123` (no logger: `guard.GoCall`)
  - `platform/outbound/dial.go:67`, `:72`, `:80`, `:85`, `:91` (no logger: `guard.GoCall`)
  - `platform/turnserver/allocate.go:32`
  - `relay/relay.go:166`, `:170`
  - `relay/household.go:201`, `:214`, `:247`
  - `relay/ledger.go:375`
- **Public discovery:**
  - `discovery/single/client.go:360`
  - `discovery/single/signal.go:115`
  - `discovery/strangerreport/taker.go:205`
- **Test support** (exempt from the gate, as tests are):
  - `core/nodes/nodestest/resolver.go:61`
  - `core/rtcapi/rtcapitest/client.go:538`, `:560`, `:573`
  - `testutil/fixturetree.go:194`

## State that may be unsound after a recovered panic

- **A needed loop's object** keeps state across a restart, though the loop's own ticker and maps
  are rebuilt. This applies to `Exchanges` (node leases), `Interest`, the Trakt client and the
  queue's sweeps. What these objects hold under a lock is released by `defer` in the paths read,
  but a panic between two writes of one logical change leaves the first written. Each loop must
  be read for this before it is trusted. That reading is not done on this branch.
- **A one-shot goroutine whose result a waiter needs** (the dialler's race, the checkpointer's
  done channel, the node's per-session readers) leaves its waiter waiting if it panics before the
  hand-over. `guard.GoCall` hands a panic over as the failure, and is meant for these. Until they
  are converted, such a panic kills the process instead.
- **Locks.** `identify/rescan.go`'s count lock is released by `defer`
  (`TestRescan_AnEndThatPanickedLeavesTheNextEndFreeToRun`). `IdentifyOwed` takes and drops
  `owed.mutex` around a loop without a `defer`. Nothing between its lock and unlock can panic
  (a map read and appends), so it is left. The other `Lock()`/`Unlock()` pairs without a `defer`
  across the module are not audited on this branch.

## What recover cannot catch

- **Runtime fatals:** a concurrent map write, out of memory, a stack overflow, a deadlock of every
  goroutine, `sync` misuse (unlock of an unlocked mutex). These end the process whatever guard
  runs. What covers them: the race detector, which every Go test run uses (`make check`), for the
  concurrent writes. The container restart policy covers the rest.
- **`os.Exit` and `log.Fatal`:**
  - `cmd/orpheum/main.go` calls `os.Exit` twice: the shim's status, and `dispatch`'s status at the
    end. Both are fundamental: the process's own end.
  - `cmd/release-record`, `cmd/discovery-sign` and `cmd/discovery-watch` are command-line tools,
    not servers.
  - The code has no `log.Fatal`, and depguard forbids the `log` package.
  - The only `panic(` in non-test code is `guard.Handler`'s re-panic of `http.ErrAbortHandler`,
    which net/http handles.
- **Goroutines a library starts:** net/http's connection goroutines (net/http recovers handler
  panics itself), pion's (its callbacks are left to convert, above), coder/websocket's, and
  SQLite's (none: it is pure Go and synchronous). A panic in a library's own code on its own
  goroutine cannot be caught from outside. The restart policy covers it.
- **cgo:** the module builds without cgo (`CGO_ENABLED=0` in the images), so there is no C crash
  to catch.
- **FFmpeg:** it runs as a child process (`internal/node/execx`). If it crashes, its signal comes
  back as `exec.ExitError` from `Wait`, which the node treats as the run's failure. It is never a
  panic in our process.
- **Restart policy:** in `deploy/` (omv, synology, mac, windows, the CasaOS catalogue), the core
  and the node run with `restart: unless-stopped`, and the discovery compose file's services too.
  Only the one-shot folders container is `restart: "no"`. A process that dies anyway is
  restarted by Docker.

## Gates (proposed, for the owner)

The proposed gate text, and how it was checked, is in the lead's report for this branch. It is
not edited into the lint configuration or `internal/archtest/`, which are the owner's (AGENTS.md
rule 2).
