> **ABOUTME:** An audit of what each side logs when playback fails (2026-11-29): which failures are a
> file's fault, and how a client's errors reach the server.

# What each side logs of its errors today (audit, 2026-11-29)

- **Status:** Decided as [D590](../../decisions/working-notes.md#d590--which-of-a-players-failures-are-a-files-fault-and-how-a-clients-errors-reach-the-server) (the owner, 2026-11-29).

Read-only audit. Nothing was run, changed or committed. Paths are from the repo root. "Unverified" marks what I did not confirm.

## Verdict

The server logs its own unexpected errors well. Every handler that meets one goes through `logInternalError`, which logs at Error with the action and the cause (`internal/core/api/server.go:615-624`). FFmpeg's failures reach the core's log through the node's run report. The nodes keep their own recent log, and a problem report takes it.

The client side is thin. The only route by which a player's error reaches the server is `POST /client-problems`. It sends **one line of at most 500 characters**, **at most 20 per page load**, **only while signed in**, logged at Info. A fatal player error goes out as the **translated words the viewer saw**, not the error code. Nothing the page does not catch ever reaches the server: there is no `window.onerror` and no `unhandledrejection` handler anywhere in `web/`. The cast receiver sends nothing; its notes sit in a 150-line list on its own screen.

A problem report (D524) holds no client error log of its own. It holds the device's facts, the player's state, and the core's and nodes' recent logs. The player's errors appear in it only as those capped Info lines, kept 24 hours in the core's memory.

D583 §6's idea of keeping a fatal player error by file would rest on a code the player has but does not send today. The first step is to send it.

## 1. Client to server: every route

| Route | Which errors | Fields | Server does | In a report? | Evidence |
|---|---|---|---|---|---|
| `POST /client-problems` | Anything the page passes to `reportFailure(...)`: 25 call sites in `apps/web/src`, 4 in `packages/sdk/src`, none in the player package or the receiver. Fatal play failures, API failures, the page freezing, a service worker note, the client failing to start, WebRTC refusals and slow connects. | `message` (max 500), `page` (max 200), optional `level: "debug"`, plus the user agent, user id and device id | Info line "a page reported a failure", event `pageFailed` (`internal/core/api/client_problems.go:47-61`). Not stored in the database. | Only as a line in the core's recent log: 24 hours at Info, 20,000 lines at most. | `web/packages/sdk/src/problem.ts:134-139,195`; `web/apps/web/src/failure-reports.ts:25-42` |
| Same route, `level: "debug"` | Notes from `noteForTheLog`: hls.js loads that stopped and are asked again, decode recoveries, a live message that cannot be read, forms submitted on a checkbox | as above | Debug line "a page noted", event `pageNoted` | In the report only if made within 30 minutes (debug lines are kept 30 min). | `load-again.ts:55-60`, `decode-recovery.ts:90-105`, `live-connection.ts:483` |
| `POST /playback/{token}/report` | No errors. It carries events, spans, stalls, unplayable qualities (with `lastError`), seeks, standstills, dropped frames, link notes, path moves. It has **no field for a fatal player error**. | `internal/core/api/report.go:19-60` | Info lines such as "a player found a quality its device cannot play" (`report.go:500`) | In the 24-hour Info log. | `report.go:439-598` |
| `POST /client-paths` | Not errors: how the page chose its path to the core (WebRTC pairs, names raced, outcomes) | `client_problems.go:75-130` | One Info line per reach | Same | |
| `POST /problem-reports` | A person's words, device facts (max 30), page, and the player's state (position, quality, state). **No error list.** | `internal/core/api/problem_reports.go:23-60`; `web/apps/web/src/problem-report.tsx:137-147` | Stored in `problem_report` as `gathered_json`, together with the core's and nodes' recent logs | Yes (this is the report) | `internal/core/problemreport/doc.go` |
| Live socket and Watch Together socket | The client sends hello, ping and state. It sends **no error message**. A message the page cannot read is only noted (the debug route above). | `live_socket.go`, `together_socket.go` | The server logs connect and disconnect at Info, and a failed sign-in check at Error (`together_socket.go:86`, `live_socket.go:66`) | Server lines only | |
| Cast sender to receiver messages | The receiver answers `failed` with a reason to the sender (`guest.ts:125-128`, `227`). Nothing goes to the core. | | | No | |

Dropped on the floor:

| What | Evidence |
|---|---|
| **Unhandled exceptions and promise rejections.** No global handler exists. Only React render errors reach the log, through `ClientBoundary` (`client-failed.tsx:288`, via `tellTheLog`). The screen boundary at `screen-load.tsx:379` only renders. | grep of `web/` finds no `unhandledrejection` or `window.onerror` (checked in `apps`, `packages`, `e2e`) |
| **The error code of a fatal play failure.** `usePlaybackFailure` logs `the player failed: <seen> (<whatFailed>)`, where `seen` is `playbackFailureText(t, failure)`, the translated sentence in the viewer's language. The code (`network`, `decode`, ...) is lost. | `film-player.tsx:553-559`; `playback-failure.ts:30-45` |
| **A direct-play media element error.** Only the MediaError code is read, and it becomes the translated sentence. `MediaError.message` is dropped and no `whatFailed` is passed. | `film-player.tsx:526-528` |
| **Non-fatal hls.js errors.** The diagnosis keeps only the last one (`lastError`) and the step list. They go into a log only if a quality is later given up as unplayable. Retries are a debug note. | `diagnosis.ts:284-287` |
| **Failures met signed out.** Dropped on purpose. Only up to 5 debug notes are held. | `failure-reports.ts:20-41` |
| **Everything after the 20th line of a page load.** One loop that fails repeatedly uses up the budget. | `problem.ts:166-171` |
| **Failures to send a failure** are swallowed on purpose (`.catch(() => undefined)`). | `failure-reports.ts:30` |
| **Swallowed `catch`es.** `apps/web/src`: 42 `.catch(() => undefined)` and 28 empty `catch` blocks. `packages/sdk/src`: 19 and 26. `packages/player/src`: 4 and 6. Most are harmless (cache, close, cleanup). The counts are rough, from a pattern grep. Examples worth a look: `page-interest.ts:27,33`, `interest.ts:132`, `kept-path.ts:137`, `castee-session.tsx:416`, `cast-receiver.tsx:113,334`, `player-commands.ts:48` (a `video.play()` rejection). | grep, sampled |
| **The service worker's errors** (`sw.ts`). Not read in detail. | Unverified |

## 2. Server side

How I sampled: grep over `internal/core`, `internal/node` and `cmd`, tests excluded, for log calls at Warn and Error, `logInternalError(`, `newError(`, `_ =`, `nolint:errcheck`, `go func` and `recover()`. Then I read the chunk, node and playback paths.

| Measure | core | node | cmd |
|---|---|---|---|
| Error-level log calls | 31 | 2 | 26 |
| Warn-level log calls | 117 | 41 | 23 |
| `logInternalError` call sites | 67 | 0 | 0 |
| `_ =` discards | 55 | 16 | 6 |
| `nolint:errcheck` | 106 | 36 | 24 |
| Goroutines (`go func` or `go f(`) | 31 | 19 | 4 |

The `nolint:errcheck` reasons I tallied are nearly all harmless: closing, read-only, a test's end, a zero when unset. I read the 7 core discards without a `nolint`: five are `CastPuts` or `EndCast` results (`api/casts.go:285-299`, `api/together.go:522`, `assembly.go:316,348`) and one is an OpenSubtitles body (`client.go:345`). I did not read the goroutines one by one.

Facts that hold:

- **Unexpected errors are logged once, at Error, with the cause.** `logInternalError` is the single mechanism. A client that went away is logged at Debug, not as a failure (`server.go:615-624`).
- **Expected refusals are not logged at the handler.** There are 189 `newError`, `newDetailedError` and `invalidRequestAt` sites in `internal/core/api`. Only 8 are 5xx. The other 4xx answers (401, 403, 404, 409, 422, 429, 507) are returned silently. There is no per-request access log; `loggingSlow` logs only requests slower than 1 s or larger than 1 MiB (`slow_requests.go:27-40`).
- **FFmpeg's failure is logged once, late.** The node returns `RunFailed` with the cause (`node/agent/chunks.go:279`). The core marks the job permanent (`chunks/job.go:437-439`) and logs a Warn **only when the same chunk has failed enough times to give up** (`chunks/failures.go:96-105`). The 422 that a player then receives is not logged itself (`api/chunks.go:365`).
- **The node reports through the core.** Most node failures travel as `Failure` or `Refusal` fields in results the core logs. That is why the node has only 2 Error sites: `agent/answer.go:169` (could not encode an answer) and `agent/agent.go:528` (its own code crashed; the recover is at `working.go:152`).
- **The node's byte socket answers 4xx and 5xx without a log of its own** (`byteserver.go:199-226`: for example a 500 "the file cannot be read" and the 409 for a changed file). Whether the core logs each on its side I did not confirm. Unverified.
- **Handler panics.** No `http.Server.ErrorLog`, `Recoverer` or `recover()` appears in `cmd/orpheum` or `api/server.go`. A handler panic would probably be printed by net/http to stderr, outside slog and outside the recent log. I did not check whether huma or a wrapper recovers first. Unverified.
- **Subtitle extraction failure** returns 502 with the node's text and logs nothing at that spot (`api/subtitle.go:127`). The job probably logs it. Unverified.

## 3. The cast receiver (`web/apps/cast-receiver`)

| What | Where it goes | Kept where | In a report? | Evidence |
|---|---|---|---|---|
| Notes: its own failures (could not start a file, could not take the cast, the guest's part ended, CAF did not start, up-next read failed), the video element's events including `error`, and memory each minute | `ReceiverLog.note`: a 150-line list on the receiver's screen, shown only when a sender asks (a "Show cast log" debug tool) | The page's memory only. Lost when the receiver reloads. | No | `log.ts:13-22,59-70`; `device.ts:251,331,467`; `main.ts:49-50` |
| A fatal player failure (`startsFilm`'s `onFailed`) | `note("failed: <code>")`. Only the code is kept; `whatFailed` (the hls.js type, status and carried-by line) is dropped. | Same screen list | No | `device.ts:447-449`, `guest-part.ts:150-152` |
| Play reports | The same `PlayReporter` and route as the web page: stalls and unplayables travel, errors do not | Core Info lines | In the 24-hour log | `play-reports.ts:43-53` |
| A failed play report | Thrown inside the reporter; no line sent | Nowhere | No | `play-reports.ts:50` |
| Page errors, unhandled rejections | None caught | Nowhere | No | no handler in the app |
| `/client-problems` | Not used. `reportFailure` is never called in the receiver. | | | grep |

The core sees the receiver's device through its live connection (connect and disconnect lines at Info), but not why it failed. Whether the receiver holds a session that could call `/client-problems` I did not check. Unverified.

## 4. What a problem report holds, and what it misses

Holds (`internal/core/problemreport/doc.go`, D524 §3):

- The person's words, the page's path, up to 30 device facts, and the player's state (position, quality, state).
- The core's recent log: every line for 30 minutes, Info and above for 24 hours, 20,000 lines at most of each kind (`internal/platform/slogx/recent.go:24-27`).
- Each connected node's recent log, asked for when the report is made. A node that does not answer is named absent with the reason.
- The played file's path, size and kept probe.

Misses:

1. **A client error list.** The report carries no page-side list of errors, so a page's error that was dropped (over the 20-line cap, or met signed out) is nowhere in it.
2. **Fatal player errors by code, and non-fatal hls.js errors.** The diagnosis (`lastError`, steps) exists in the page but is not in the report body.
3. **Anything older than 24 hours**, any Debug note older than 30 minutes, and everything before a core restart (D524 §3).
4. **The cast receiver's side.** A report made on the sender never holds the receiver's notes.
5. **A Watch Together guest by link** makes no report (D524 §2).
6. **Handler panics** (section 2, unverified).

## 5. Fatal player failures: whose fault?

The player reports one of nine `PlaybackFailure` codes (`web/packages/player/src/failure.ts:8-40`). The mapping from hls.js is at `failure.ts:151-163` and from HTML's MediaError at `failure.ts:62-67`.

| Code | Arises when | My judgement | Notes |
|---|---|---|---|
| `hlsUnsupported` | No MSE and no native HLS in the page (`chunked.ts:528`, `hls.ts:587`) | **Device** | Sure. |
| `aborted` | MediaError 1, direct play: loading was stopped | **Unclear**, leaning person or network | Usually the page left or the source changed. It should not count against a file. |
| `network` | hls.js `NETWORK_ERROR` that gave up, on a playlist or chunk load, any status but 422, 429, 507; also MediaError 2 | **Network** | Also covers the core's 404 and 503, which the page treats on their own (gone, unreachable). A 503 is the file's disk or machine, a 404 is the playback being gone. The status is in `whatFailed`, so they can be told apart once the detail is sent. |
| `tooBusy` (429) | The node has no room to make this quality as fast as it plays | **Server load**, none of the three | D250 §6 |
| `diskFull` (507) | The node's prepared directory is full | **Server** | D543 |
| `cannotMake` (422) | FFmpeg failed at the same chunk each time | **File** | The surest sign of a file's fault, and already logged at Warn on the server. |
| `decode` | hls.js `MEDIA_ERROR` or `MUX_ERROR`, or MediaError 3 | **Device or file, unclear** | A bad stream, or a decoder the device lacks. One recovery is tried first (`decode-recovery.ts`). I would call it the file's only when other devices fail on the same file. The core could count devices. |
| `unsupported` | MediaError 4, direct play: the browser does not play this format | **Device** (the format), sometimes the file | Direct play only; the ladder is the fallback. |
| `unknown` | hls.js `KEY_SYSTEM_ERROR` or `OTHER_ERROR`, or a MediaError with no code | **Unclear** | Needs the detail line (type, details, status, carried-by), which today is in the Info log text only. |

A rule I would put to the owner: the file's fault is `cannotMake` always, and `decode` only when two or more devices failed on the same file. `network`, `aborted` and `tooBusy` never are. `unsupported` and `hlsUnsupported` are the device's. `unknown` waits for more detail.

## Holes, worst first

1. **The fatal error's code never reaches the server.** The Info line carries a translated sentence in the viewer's language. Fix: add optional `code` and `whatFailed` fields to `/client-problems` and send them from `usePlaybackFailure` and the receiver. D583 §6's table needs this first. (`film-player.tsx:553`, `playback-failure.ts:36`.)
2. **No global error handler.** Unhandled exceptions and rejections vanish; on a phone or a TV no one sees them. Fix: `error` and `unhandledrejection` listeners at start-up that call `reportFailure`, inside the existing 20-line budget.
3. **The cast receiver reports nothing.** Its failures live on its own screen. Fix: send each failure note and each video `error` through `/client-problems` where it has a session, and pass `whatFailed` in its `onFailed`.
4. **The 20-per-page-load cap has no priority.** One flapping loop can use all of it before the real failure. Fix: merge equal texts with a count, and keep places for the player's fatal failure.
5. **Direct-play errors lose `MediaError.message`.** (`film-player.tsx:526`.) Fix: pass it as `whatFailed`.
6. **Failures met signed out are dropped.** A sign-in that fails because of a script or network fault says nothing. Fix: hold the first few failures as notes are held, and send them after sign-in. A small rate-limited unauthenticated route would hear more, but it opens a route, so that is the owner's choice.
7. **Handler panics may bypass the log** (unverified). Fix, if confirmed: a recovery middleware that logs at Error through slog, and `http.Server.ErrorLog` set to slog.
8. **The chunk path's 422, 429 and 507 answers are not logged per request.** The Warn at give-up is once per chunk. Fix: one Info line each time a player is answered with one, naming the playback, the file id and the code. That also gives the by-file record D583 §6 wants.
9. **A report holds no client error list.** Fix: a small list in the page (last 50 errors, with time, code and status) sent with the report as a new field. It would hold what the cap and the signed-out rule dropped.
10. **The node's byte-socket errors (500, 409, 504) are not logged at the node**, and the core's handling is unconfirmed. Fix: confirm the core logs each; else log at Warn at the node, naming the root's id.

## Open questions for the owner

1. Is a fatal error kept in the database by file (D583 §6, one migration), or is the Info line with the code enough, given its 24-hour life and loss at restart?
2. May the page send a failure while signed out, by a small rate-limited route? It is the only way to hear of a sign-in that cannot start.
3. Do you accept the table above for "the file's fault"? In particular, is `decode` the file's fault on one device, or only when a second device fails on it too?
4. Should the cast receiver send its notes to the core on its own, or only when a sender shows the cast log?
5. Are 500 characters and 20 lines per page load the right bounds once errors carry a code and a detail line?
6. Should a report hold a client error list, scrubbed in the shareable form as the log's free text is (D524 "How")?
