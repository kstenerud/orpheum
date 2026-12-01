> **ABOUTME:** An agent's audit of the logging code, 2026-12-01: what was missing, what was too
> much, what was wrong and what the problem report lost. The code cites its items (A1, C4, D2).
> History: what was built from it is in the plan file; it specifies nothing.

# The logging audit (2026-12-01)

I found 27 logging gaps, verified in the code and checked against 24 hours of staging counts. Edits: none, tests run: none, titles named: none. I read the staging logs only as message counts, not whole lines or values. I did not audit orpheum-connect.

**Summary**
1. A stall, a freeze or something not starting on a TV stick can't be put back together from today's logs. Playbacks have no shared id across their lines, no line says when a playback ends, and the cause of a stall (waiting for a chunk) is only logged at debug.
2. The noise is concentrated: "a player's notes on its link" is 28% of the core's 24-hour log on staging, and a few lines repeat on every retry or tick. Media tokens appear in logged paths, including at warn over WebRTC.
3. The problem report loses what diagnosis needs. The "safe" form turns diagnostic values into tags, the default Docker setup gives `orpheum bugreport` no core log, and page-freeze reports use up the client's 20 messages per page load.

## A. Missing

**A1.** `internal/core/playback/tokens.go:167-210`, `internal/core/api/now_playing.go:135`
- **Now:** idle playbacks are deleted silently when a new one is issued or a token is used. Stopped or unheld tokens are refused silently. An admin stopping a playback logs nothing. There is no "a playback ended" line anywhere; on staging there were 3 "started" lines and 2 "left" lines.
- **Wrong:** a playback that vanished can't be told apart from a restart or a stop. The client gets `playbackGone`, which is only logged at debug.
- **Change:** log one INFO "a playback ended" line from the token store with playbackId, reason (left, idle, stopped by admin, holder lost reach), how long it lasted, positionMs and hasPlayed.
- **Size:** M. **Priority:** 1.

**A2.** `internal/core/api/chunks.go:330-348` (`logChunkWait`)
- **Now:** "waited for a chunk not made yet" is DEBUG, with heldMs and isCovered.
- **Wrong:** this is the direct evidence of a server-side stall, and testers run at info.
- **Change:** log it at INFO when heldMs passes a threshold (for example 2 s), adding fileId, playbackId and the chunk index.
- **Size:** S. **Priority:** 1.

**A3.** `internal/core/api/server.go:515-562` (`authError`, `notSignedInError`), and `internal/core/auth` (no log calls at all)
- **Now:** bad credentials, rate limits, and ended or expired sessions become answers. The only log is the generic DEBUG "answered with an error".
- **Wrong:** a sign-in complaint leaves nothing at info. Only success is logged ("a session began", session.go:402).
- **Change:** log INFO "a sign-in was refused" or "a session was not accepted" with the reason (bad credentials, rate limited, ended, expired), userId when known, and userAgent.
- **Size:** S. **Priority:** 1.

**A4.** `cmd/orpheum/serve.go:122,149,151`
- **Now:** startup logs "listening" (address only) and "ready". Shutdown logs "stopping" with no reason. There is no line with the core's version or build; the node's build only shows up in "a node said hello".
- **Wrong:** you can't tell which build a tester ran, or why the core stopped (signal or error).
- **Change:** add version, commit, Go version, OS/arch, log level and destination, and node count to "ready"; add the signal or error to "stopping".
- **Size:** S. **Priority:** 1.

**A5.** `internal/core/nodes/connection.go:53-111`
- **Now:** whether a node is silent or connected is worked out only when asked. No line marks the change either way.
- **Wrong:** "nothing starts" because the node went silent can't be dated against playback lines.
- **Change:** log WARN "a node went silent" and INFO "a node answers again" (with silentForMs) when the state changes, through `slogx.Failing` or an explicit watcher.
- **Size:** M. **Priority:** 1.

**A6.** `web/packages/sdk/src/problem.ts:322-339` (`withFacts`) and `internal/core/api/client_problems.go` (`ClientProblemInput`)
- **Now:** `withCause` sets problemCode (line 200), but the signed-in path drops it; only strangers' reports carry it. The input has no problemCode, requestId or playbackId field.
- **Wrong:** "a page reported a failure" can't say which server error caused it.
- **Change:** add problemCode, requestId and playbackId to `ClientProblemInput` and send them from `withFacts`.
- **Size:** S. **Priority:** 1.

**A7.** `internal/core/api/report.go:25-75` (ReportInput)
- **Now:** the play report has no field for the current quality or rung. A rung change only shows up inside free-text "quality N …" link notes.
- **Wrong:** whether a stall followed a downswitch, or happened at the lowest rung, can't be read without parsing notes, and in the safe form those notes are scrubbed.
- **Change:** add the current rung or height and bitrate to the report, and log an INFO "a player changed quality" line when it changes.
- **Size:** M. **Priority:** 2.

**A8.** `internal/core/api/playback.go:714`
- **Now:** "a node did not answer a read of its bytes" is WARN with only `err`.
- **Wrong:** you can't tell which node, file or playback failed during a direct-play freeze.
- **Change:** add nodeId, fileId, playbackId, offset and elapsedMs.
- **Size:** S. **Priority:** 1.

**A9.** `internal/core/rtcapi/path.go:126`, `internal/core/rtcapi/rtcapi.go:509,492`
- **Now:** a failed WebRTC connection (`PathFailed`) is logged at INFO under the same message as a successful one. "closed a connection that did not connect in time" is also INFO.
- **Wrong:** "can't connect away from home" doesn't show up at warn, and failures look like successes when counted.
- **Change:** give the failure path its own WARN message ("a client's WebRTC connection failed") with the reasons it didn't connect directly and the candidate types tried.
- **Size:** S. **Priority:** 2.

**A10.** `web/apps/web/src/failure-reports.ts`, `web/packages/sdk/src/problem.ts` (`sendOn`)
- **Now:** a report that fails to send is swallowed, and lines past the cap are dropped with no count.
- **Wrong:** a page that lost reports looks the same as one that had nothing to report.
- **Change:** carry a "droppedCount" on the next report that does get through, and log it on the server.
- **Size:** S. **Priority:** 2.

## B. Too much

**B1.** `internal/core/api/report.go:690` (`logLinkNotes`)
- **Now:** INFO on every 10 s report, up to 20 notes of 200 characters each: 229 lines on staging, 28% of the core's log. With the 20000-line cap on the in-memory ring, a few hours of one player push other lines out of the report.
- **Wrong:** it drowns everything else, and one player alone can use the ring's capacity.
- **Change:** log link notes at DEBUG and keep INFO only for notes that mark a change (a rung change, an outage start or end).
- **Size:** S. **Priority:** 1.

**B2.** `internal/core/api/upload.go:115`
- **Now:** "the server's upload" is INFO: 118 lines in 24 hours.
- **Wrong:** this is periodic state, not an event.
- **Change:** log it at DEBUG, or at INFO only when the share changes noticeably.
- **Size:** S. **Priority:** 2.

**B3.** `internal/core/portmap/portmap.go:262-269`
- **Now:** every retry logs "port mapping: a way failed" at INFO (45 in 24 hours), and every renewal logs its success.
- **Wrong:** a lasting failure repeats; the standard's `slogx.Failing` isn't used.
- **Change:** wrap it in `slogx.Failing` per way, and log a renewal only when the mapping changes.
- **Size:** S. **Priority:** 2.

**B4.** `internal/core/discovery/house_networks.go:147`
- **Now:** "a device proven at home witnessed the house's network (D356)" is INFO on every connection proven at home (36 in 24 hours), even when nothing is new.
- **Wrong:** noise around connection lines.
- **Change:** log only when the witnessed network is new or its record is refreshed; otherwise use DEBUG.
- **Size:** S. **Priority:** 3.

**B5.** `internal/core/rtcapi/rtcapi.go:685` and `internal/core/rtcapi/ended.go:96`
- **Now:** two INFO end lines for each connection ("rtcapi: a connection ended" and "rtc connection ended").
- **Wrong:** this doubles the count and splits the facts across two lines.
- **Change:** merge them into one end line carrying cause, durationMs, requests and SCTP.
- **Size:** S. **Priority:** 3.

**B6.** `internal/node/agent/agent.go:344`
- **Now:** "lost the core; saying hello again at the next tick" is WARN on every tick (one third of the silence window).
- **Wrong:** during an outage the node's log fills with one line and pushes out the run lines before it.
- **Change:** use `slogx.Failing`, and log the recovery with failedForMs at "said hello to the core" (line 364).
- **Size:** S. **Priority:** 2.

**B7.** `cmd/orpheum/config.go:571-575`
- **Now:** "a request that only reads wrote to the database, as it may" is DEBUG (40 in 24 hours).
- **Wrong:** the ring keeps debug lines for 30 minutes no matter the log level, so it takes space in reports.
- **Change:** count these and log one total each hour, or drop the line.
- **Size:** S. **Priority:** 3.

## C. Wrong (level, correlation, privacy)

**C1.** `internal/core/api/report.go:743-747` (`reporter.logAttributes`) and `internal/core/api/playback.go:444-463` (`logPlaybackStarted`)
- **Now:** report, stall, startup, seek, standstill, dropped-frame and freeze lines carry only userId, deviceId and viewerOfFileId. "a playback started" has no playbackId, and `playback.Started` has no id field. The leave line (leave.go:45) has none either. upload.go:237 is the only line that logs playbackId.
- **Wrong:** two players on one device, or a restart, can't be told apart. Lines can't be joined into one playback's story.
- **Change:** carry playbackId and fileId in `logAttributes`, in the started and leave lines, and in the client's failure body.
- **Size:** S/M. **Priority:** 1.

**C2.** `internal/core/rtcapi/channel.go:147,162,365` and `internal/core/rtcapi/answer_watch.go:115-124`; `internal/core/api/errors.go:140-151`
- **Now:** over WebRTC, `request.URL.Path` is logged raw at WARN ("a response over WebRTC was cut short", "a response's channel stayed open long after…") and at ERROR (panic). Over HTTP, `logErrorAnswer` logs the path at DEBUG. Only the AirPlay grant is masked. These paths are `/playback/{token}`, `/bytes/media/chunks/{token}/…`, `/bytes/media/direct/{token}` and `/bytes/media/sub/{token}`.
- **Wrong:** live media tokens end up in the log and in the in-memory ring that problem reports copy, at debug and at warn. That contradicts "the token is never logged" (playback.go:441-443).
- **Change:** turn `withoutAirPlayGrant` into one path masker that replaces every media token, and use it at all four sites.
- **Size:** S. **Priority:** 1.

**C3.** `internal/core/rtcapi/held.go:41` and `internal/core/rtcapi/path.go:126`
- **Now:** a connection is named "c%d (client)" or "c%d (no sign-in yet)", so the string changes partway through its life. The path line has no connection id, userId or deviceId, and the rtc lines log without a context.
- **Wrong:** joining a WebRTC connection's lines to the playback that ran over it means parsing prefixes, and joining it to a user is impossible.
- **Change:** log `connectionId` (the number) and `isSignedIn` as separate keys, and add userId and deviceId once known.
- **Size:** M. **Priority:** 2.

**C4.** `internal/core/chunks/ensure.go:115`
- **Now:** "queued a run of chunks" (INFO) has storeDir, chunks and times, but no fileId, nodeId or jobId. The node's run line has jobId and storeDir.
- **Wrong:** a queued run can only be matched to the node's finished, cancelled or failed line through a path; staging showed 22 queued against 20 finished plus 2 cancelled.
- **Change:** add fileId, nodeId, jobId and playbackId, and leave out storeDir at INFO.
- **Size:** S. **Priority:** 1.

**C5.** `web/packages/sdk` (never reads `X-Request-ID`, which is set in internal/core/api/request_id.go:15)
- **Now:** the client can't quote the request id of the failed call.
- **Wrong:** a client failure can't be joined to the server's DEBUG "answered with an error" line.
- **Change:** have the SDK keep `X-Request-ID` on `ApiProblem` and send it with A6.
- **Size:** S. **Priority:** 2.

**C6.** `internal/core/api/report.go:555` ("a playback's sound")
- **Now:** this line builds its own attribute set instead of using `logAttributes`.
- **Wrong:** it drifts from the other report lines and will miss C1's ids.
- **Change:** build it from `logAttributes`.
- **Size:** S. **Priority:** 3.

**C7.** `internal/core/api/playback.go:480` (`logPlaybackRefused`) and `internal/node/agent/chunks.go:59-71`
- **Now:** a refused playback start is INFO. A run that didn't finish is WARN, with why, made from Failure, Refusal and stall, plus a 4 KB stderr tail.
- **Wrong:** "nothing starts" because a playback was refused doesn't show up at warn.
- **Change:** log refusals at WARN when the code is cannotConvert, tooSlowToConvert, diskFull, mediaUnreachable or nodeSilent, and keep INFO for ordinary refusals.
- **Size:** S. **Priority:** 2.

**C8.** `internal/core/nodes/enrol.go:61`; `internal/node/agent/disks.go:92-94` and `internal/node/agent/open.go:57,65`; `internal/core/library/scans.go:524` and `internal/core/library/scans_records.go:51,152,211`
- **Now:** "a node said hello" logs rootPaths and the byte socket path at INFO. Node disk and open lines log full media paths. Scan lines log rootPath and scopePath.
- **Wrong:** the safe report tags these, but a raw `docker logs` that a tester pastes leaks library paths, and paths can contain titles.
- **Change:** log rootPath only at hello, refer to roots by id elsewhere, and log scopePath at DEBUG.
- **Size:** M. **Priority:** 3.

Scan coverage itself is good: sent, listed, given up and finished are each logged with nodeId and counts.

## D. The bundle

**D1.** `internal/core/problemreport/fields.go` (`shapeKey`)
- **Now:** in the safe form every string field outside 11 keys becomes an opaque tag. That includes `delivery`, `profile`, `code`, `operation`, `status`, `notDirectReasons`, `cause`-like enums, `networkKind`, `readyState`, `lastError` and `linkNotes`. Each tagged value is also scrubbed out of free text wherever it appears as a whole word of five letters or more.
- **Wrong:** the form testers are told to share loses exactly the fields that say how something played and why it failed. For example, "playbackGone" or "mediaUnreachable" becomes a tag.
- **Change:** add the closed enum keys (code, delivery, profile, operation, reason, networkKind, status, isX booleans already pass, notDirectReasons) to `shapeKeys`, backed by a test that each listed key only ever carries values from a fixed set.
- **Size:** M. **Priority:** 1.

**D2.** `cmd/orpheum/bugreport.go:191-195`; deploy/omv/compose.yaml:100-104 and :156-160; docs/users/setup-problems.md:273-281
- **Now:** with the default stderr destination, `orpheum bugreport` gets no core log ("absent") and asks no node. Docker's json-file log keeps 10 MB × 3. The in-memory ring is lost on any restart or crash.
- **Wrong:** a core that crashed or restarted produces a report with no log, which is the case that matters most.
- **Change:** have the beta compose files set `log.destination` to a file in the instance directory with size-capped rotation, so `bugreport` and post-restart reports have the log. This is the only thing that survives a crash.
- **Size:** M/L. **Priority:** 1.

**D3.** `web/apps/web/src/page-freezes.ts:26,62` together with `web/packages/sdk/src/problem.ts` (`failuresSentMost = 20`, about line 262)
- **Now:** page-freeze reports go out as failures, at most every 5 s, from the same 20-per-page-load budget as notes and real failures. The player's fatal failure (playback-failure.ts:39) comes later.
- **Wrong:** on a TV stick that keeps one page load for hours, a few freezes use up the budget. The fatal failure is then dropped silently, which is the case testers will report.
- **Change:** give freezes their own small budget and merge repeats into one count, while always keeping room for at least one fatal failure.
- **Size:** M. **Priority:** 1.

**D4.** `web/packages/player/src/link-estimate.ts:581-597`
- **Now:** link notes are capped at 20 per report and 200 characters per note. Older notes are dropped with no count.
- **Wrong:** the report can't show that notes were lost during a burst, which is exactly around a stall.
- **Change:** send `omittedNoteCount` with the notes and log it.
- **Size:** S. **Priority:** 3.

**D5.** `internal/core/nodes/bytes.go:166-176` and `internal/nodeproto/recentlog.go`
- **Now:** a node's recent log is capped at 64 MB. An answer that is cut short fails to decode, so the whole node log is marked absent.
- **Wrong:** it is all-or-nothing, and it fails worst on the busiest node.
- **Change:** have the node send its newest lines up to the cap, so the core receives whole lines and never a truncated answer.
- **Size:** S. **Priority:** 3.

**D6.** `cmd/orpheum/log_level.go` (`setLogLevel`), and `agent.setLogLevel` via `nodeproto.Tuning.LogLevel`
- **Now:** a node takes a level change at its next poll. "the log's level changes" is logged at the old level.
- **Wrong:** right after a tester raises the level, the node's debug lines may be missing from the report.
- **Change:** log the change at WARN on both core and node so it is always visible, and say in the report which level each component was at.
- **Size:** S. **Priority:** 3.

## Priority 1, smallest first
1. C2: mask media tokens in every logged path, including the WebRTC warn and error lines (S).
2. A4: version and build in "ready", and a reason on "stopping" (S).
3. A3: sign-in and session refusals at INFO with a reason (S).
4. A2: chunk waits at INFO above a threshold (S).
5. A8: ids on "a node did not answer a read of its bytes" (S).
6. A6: problemCode, requestId and playbackId in `/client-problems` (S).
7. C4: fileId, nodeId and jobId on "queued a run of chunks" (S).
8. B1: link notes to DEBUG except for changes (S).
9. C1: playbackId and fileId on every playback, report and leave line (S/M).
10. A1: one "a playback ended" line with a reason, covering idle expiry and admin stop (M).
11. A5: a line when a node goes silent or answers again (M).
12. D3: a separate budget for freeze reports, with room always kept for a fatal failure (M).
13. D1: closed enum keys kept readable in the safe form (M).
14. D2: a rotated file log destination in the beta compose files (M/L).