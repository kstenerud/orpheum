> **ABOUTME:** A drill, 2026-12-01: fourteen vague reports a beta tester might send, and what the
> logs of that day could answer for each. History: what was built from it is in the plan file.

# Vague-report drill: what the logs answer (2026-12-01)

## Summary
1. On any single path (start, chunks, stalls, freezes, casts, Watch Together joins), the core's ring finds the event by `playbackId`, `castId` or `sessionId`. The tester's report doesn't carry the id that starts the hunt: no playbackId, no deviceId of the reporting device, and no device clock.
2. The weak causes are the ones that cross a process: core→node (no shared id), the core's own discovery and relay (not in the report), the cast receiver before its session, and Connect (no ids, not in the report). The same goes for anything that kills or restarts the core (no ErrorLog, no crash output, no "last run ended uncleanly" line).
3. Most reports come out "partly". Report 12 ("server down this morning") is "not", even with the capped file, and so are subtitles (report 5).

---

## Per report

### 1. Froze on the TV stick
**Trace.**
- The stick's start: "a playback started" (api/playback.go:315, `who` at 296-301, which carries userAgent, deviceId and playbackId) then "a playback started playing" (report.go:550).
- Cause A, a network stall: stallsReported (report.go:519) and positionStoodStill (report.go:644), plus chunkWaited at 2 s or more (chunks.go:340-362).
- Cause B, the decoder or page freezing: pictureStoodStill (report.go:702) and framesDropped (report.go:665). Then no further reports. The only end mark is "a playback ended" with outcome `idle` (playback/ended.go:66-75), logged only once the token idles out.
- Cause C, the node too slow: "queued a run of chunks" (chunks/ensure.go:124-131), then the node's run lines (node/agent/chunks.go:55-71).

**Answers.**
- (a) Partly. You'd find it by the stick's userAgent on "a playback started", then follow its playbackId. The report gives no playbackId (problem-report.tsx:226-237 omits it). If the report was made from a phone, "made a problem report" (keeper.go:184) has no deviceId to tell the two apart.
- (b) A and B separate well. C can't be joined to the node's lines (see the node section).
- (c) You'd still have to ask "which film, about when?" A playbackId plus device clock in the report would have answered that.

**Verdict: partly.**

**Gaps.**
- web/apps/web/src/problem-report.tsx:231-236 — send playbackId (the API accepts it, problem_reports.go:64,226) — S — 1
- internal/core/problemreport/keeper.go:184 — add the reporting deviceId to "made a problem report" and to the report's device section — S — 1
- internal/core/playback/ended.go:41-49 — add an outcome `failed` (or `lastReportAgoMs`) so an idle end after a freeze isn't read like a quiet walk-away — S — 2

### 2. Wouldn't start; spun
**Trace.**
- Refused: logPlaybackRefused (playback.go:306/310 → 479).
- Waiting on conversion: "a playback started" (315), then "queued a run of chunks" (ensure.go:124), then chunkWaited at 2 s or more (chunks.go:340). "a playback started playing" never comes.
- Direct read broken:
  - A stalled root answers mediaUnreachable with no line (playback.go:630-634).
  - Any other node status is refused with no line (639-643). The closure at 560-564 turns a node 500 into fileNotThere.
  - The node's byteserver refuses silently (node/byteserver/byteserver.go:202-229, including the 500 at 219).
  - A copy error mid-stream is dropped (playback.go:656).

**Answers.**
- (a) Yes for the first two causes, by userId/deviceId and time.
- (b) No for the third. A spinner on a direct play leaves only "a playback started" and silence.
- (c) You'd ask "did an error show?" A WARN line on the relay's refusal and copy-error paths would have answered that.

**Verdict: partly.**

**Gaps.**
- internal/core/api/playback.go:630-643 — log WARN "a direct read was refused" with nodeStatus, fileId, playbackId and nodeId before refusing — S — 1
- internal/core/api/playback.go:656 — log the io.Copy error (INFO unless it's the client's cancel) with bytes copied and elapsedMs — S — 1
- internal/node/byteserver/byteserver.go:202-229 — log refusedOpen at WARN for 500s and INFO for the rest, with the reason — S — 1

### 3. Stopped halfway, back to the menu
**Trace.**
- Player error: "a page reported a failure" (client_problems.go:117) with code and whatFailed, sent from playback-failure.ts:46. Then "a player left its playback" (leave.go:49, reason).
- Node read error: nodeReadError WARN (playback.go:600).
- Session ended elsewhere: "a session was not accepted" (server.go:545-558, outcome only). The sign-out, device removal or sign-out-elsewhere that caused it is not logged (session.go:416-426; devices.go:257, 259-266).
- Admin stop: playbackEnded `stoppedByAdmin` (ended.go:44).

**Answers.**
- (a) Yes, by time and userId.
- (b) Mostly. The player failure doesn't carry playbackId (playback-failure.ts:46 passes code, whatFailed and fileId only; this is C1's client half, still open). A session-ended refusal can't be explained.
- (c) You'd ask "did anyone sign you out or remove the device?" Lines for sign-out and device removal would have answered that.

**Verdict: partly.**

**Gaps.**
- internal/core/api/devices.go:257-266 and session.go:416-426 — log INFO "a device was removed", "signed out elsewhere" and "signed out", with byUserId, deviceId and sessions ended — S — 1
- internal/core/api/server.go:545-558 — add deviceId (when the token names one) and userAgent to "a session was not accepted" — S — 2
- web/apps/web/src/playback-failure.ts:46 — pass playbackId — S — 1

### 4. No sound, or sound out of sync
**Trace.**
- playbackSound (report.go:556-562): codecs, mapping, isThroughWebAudio and the latencies.
- soundOffsetSet (api/devices.go:199-201).
- Muted or volume 0 shows only on positionStoodStill (report.go:636). Watch Together has its own "the browser played the film with sound" (together/player_log.go:304).

**Answers.**
- (a) Yes, by playbackId.
- (b) Codec or mapping versus a manual offset, yes. Muted or autoplay-muted on a solo player, no. Drift during play, no: no line measures A/V offset after start.
- (c) You'd ask "was it muted, which output (TV, BT)?" isMuted, volume and the output device kind on playbackSound would have answered that.

**Verdict: partly.**

**Gaps.**
- internal/core/api/report.go:556-562 (plus the StartupBody sound) — add isMuted, volume and wasAutoplayMuted — S — 2
- internal/core/api/report.go (no site) — add a line when the client's measured A/V offset leaves a band — M — 3

### 5. Subtitles didn't show
**Trace.**
- Extraction failed: api/subtitle.go:127 answers 502 CodePrepareFailed. The only core line is the DEBUG "answered with an error" (errors.go:133-155). The node logs "a job was refused or failed" WARN with jobId (node/agent/subtitle.go:90). The core's runner logs "a job failed" (platform/jobqueue/runner.go:525).
- Fetch or draw failed in the page: subtitles.tsx:367-370 shows it on screen only, with no reportFailure.
- Track never chosen: the choice is kept, but no line marks it.

**Answers.**
- (a) Only within 30 minutes, at DEBUG.
- (b) No.
- (c) You'd ask "which file, which track, what did the screen say?" A pageFailed from subtitles.tsx and a core INFO line on the extraction failure would have answered that.

**Verdict: not.**

**Gaps.**
- web/apps/web/src/subtitles.tsx:367-370 — reportFailure with fileId, track key and code — S — 1
- internal/core/api/subtitle.go:125-128 — log INFO "a subtitle could not be extracted" with fileId, track, playbackId (token) and the failure — S — 1

### 6. Can't sign in (local, and through Connect)
**Trace.**
- Local: "a sign-in was refused" (server.go:580-585), with action and outcome. userId and userAgent are still missing (A3 leftovers, not repeated as gaps here).
- Remote through the realm: discovery/realm.go:26,30 log a refusal or "taken" with no offerId, event key or person hash. The early return at realm.go:21-23 refuses silently.
- Through Connect: orpheum-connect/internal/core/auth/signin.go:57 "a sign-in failed" (site, err). That's in Connect's own log, never the core's report, and Connect has no request ids.

**Answers.**
- (a) Local yes, by time. Realm partly. Connect not without Connect's operator.
- (b) Wrong password versus rate limit, yes. Realm versus Connect versus local, only if the user says which page they used.
- (c) You'd ask "which address were you on?" An event key on the realm lines plus the request host (already on startPlayback as `host`) would have answered that.

**Verdict: partly** (local), **not** (Connect).

**Gaps.**
- internal/core/discovery/realm.go:21-30 — log the silent refusal, and add an event key, offerId and outcome — S — 1
- orpheum-connect (all handlers) — add request ids and log them on "a sign-in failed" — M — 2

### 7. Works at home, not when out
**Trace.**
- No way through: "discovery: a client found no way to the core" (discovery/single/client.go:249, with cause, tried and seenOver). That's in the discovery process's log only; the core gets a count.
- Offer refused: signal.go:459/477 WARN with offerId. A successful offer logs no offerId, so it can't be joined to the connection line (rtcapi/path.go:100-127).
- Relay failed: relayFailureReported (signal.go:438-439).
- Port mapping: portmap.go:264/268. Reachability check results are not logged at all (internal/core/reachability, api/reachability.go).

**Answers.**
- (a) Partly. The core sees "nothing arrived".
- (b) No. "Blocked by the network" and "the offer never came" look the same.
- (c) You'd ask "which network, phone data or Wi-Fi?" The dead-end cause relayed to the core, or reachability results logged, would have answered that.

**Verdict: partly.**

**Gaps.**
- internal/core/reachability (results) — log INFO on change of the check's outcome (reachable from outside: yes/no, by which way) — S — 1
- internal/core/discovery/signal.go (accepted offer) and rtcapi/path.go:100-127 — log offerId on acceptance and carry it on clientConnected — S — 1
- discovery/single/client.go:249 — send the dead-end reason to the core over signalling, so the core's ring holds it — M — 2
- discovery/single/client.go:342-363 — log the refused offers — S — 2

### 8. Slow or poor quality away from home
**Trace.**
- clientConnected path, types and relayedWhy (path.go:100-127).
- uploadMeasured (playback/upload.go:115).
- stallsReported and lower quality offered (report.go:519/523).
- chunkWaited, with no stream or rung (chunks.go:340-362; StoreFile.StreamName() exists at chunks/files.go:105).
- The relay's "a relayed allocation ended" (relay/ledger.go:262-274, peakKbps) is in the relay's log and has no connection or offer id.

**Answers.**
- (a) Yes.
- (b) Relayed versus direct, yes. Relay capacity versus the house's upload, no.
- (c) You'd ask "was it relayed through your relay?" A relay allocation id on clientConnected would have answered that.

**Verdict: partly.**

**Gaps.**
- internal/core/api/chunks.go:340-362 — add `stream` (the rung) to chunkWaited — S — 2
- internal/relay/ledger.go:262-274 — carry the TURN username or allocation id that the core also logs on clientConnected — M — 2

### 9. New files don't show up
**Trace.**
- "a node's watcher saw a change; scanning the folder" (library/schedule.go:198), then scanListingSent (scans.go:524), then "a node finished a scan" (scans_records.go:211-215, with listed, examined and error counts), then identify "matched an item" (identify/match.go:672).
- Root unreadable: scans_records.go:152 and complete.go:48.
- Watcher not firing: node/watch/watcher.go:152,250 and inotify_linux.go:181.

**Answers.**
- (a) Yes, by time.
- (b) "Not seen" versus "seen but unmatched" only by reading counts. No line says how many items were new or removed, and there's no scanId or libraryId.
- (c) You'd ask "which folder and file name?" New and removed counts plus a scanId on the finished line would have answered that.

**Verdict: partly.**

**Gaps.**
- internal/core/library/scans_records.go:211-215 — add scanId, libraryId, newCount, removedCount and changedCount — S — 1

### 10. Casting didn't work
**Trace.**
- Core: casts.go:225/301/407/453/539/582, each with castId; guest_receivers.go:118-188.
- Receiver fails before its guest session: guest.ts:136 calls reportFailure before failure-reports.ts:23-34 has a sink. The failure is lost.
- Receiver fails later: the receiver's reason reaches the sender as GuestCastFailure (google-cast.ts:418-420). It is rethrown at chromecast-entry.tsx:185-190 and reported as pageFailed (use-request.ts:137), without a castId.
- The Watch Together membership path (takeGuestsPart) sends no failures.

**Answers.**
- (a) Yes, if a cast line exists.
- (b) "Never reached the receiver" versus "the receiver failed" can't be told apart for the first cast in a page load.
- (c) You'd ask "what did the TV show?" Queueing receiver failures until the sink exists would have answered that.

**Verdict: partly.**

**Gaps.**
- web/apps/cast-receiver/src/failure-reports.ts:23-34 — buffer failures until a sink exists, then send them — S — 1
- web/apps/web/src/chromecast-entry.tsx:185-190 — attach castId to the rethrown failure's report — S — 2
- web/apps/cast-receiver/src/guest.ts (takeGuestsPart) — set the sink on the Watch Together path too — S — 2

### 11. Watch Together out of step, or a friend got kicked
**Trace.**
- Drift: "a follower caught up to its leader" (together/player_log.go:158), "a player began holding its group up" (261), and group stall lines (group.go:271/297).
- Kicked:
  - The host removed the member: api/together.go:691, with no event key.
  - The upload couldn't carry everyone: "sent away the newest member" (playback/upload.go:203), with sessionId and memberId but no deviceId or event key.
  - The outbox overflowed: "a device fell too far behind; closing it" (api/together_socket.go:99) carries no sessionId, memberId or deviceId. The `device` slice is built after it, at 108-110.
  - Disconnected: "a device disconnected" (126) carries why.
- Viewer reports have no deviceId (report.go:760-767).

**Answers.**
- (a) Yes, by sessionId.
- (b) The overflow kick can't be tied to the friend.
- (c) You'd ask "which friend, which device?" sessionId, memberId and deviceId on line 99 would have answered that.

**Verdict: partly.**

**Gaps.**
- internal/core/api/together_socket.go:99 — move the `device` slice above `send` and log it on the overflow line, with an event key — S — 1
- internal/core/playback/upload.go:203 — add an event key and deviceId — S — 2
- internal/core/api/together.go:691 — add an event key — S — 3

### 12. Server down this morning
**Trace.**
- If the process died: nothing in the ring (lost on restart). The HTTP and HTTPS servers set no ErrorLog (cmd/orpheum/serve.go:96-99, https.go:206-209; only own_discovery_tls.go:52 does). There's no debug.SetCrashOutput anywhere, so a panic's stack goes only to container stderr.
- If it hung: no heartbeat line exists. Resource use goes to the database (resourceuse/recorder.go:153 is the only log).
- If a node went silent: connection.go:127/139.
- After the restart: "ready" (serve.go:149) with processStarted.

**Answers.**
- (a) No. Even with the in-progress capped file, a panic or OOM kill leaves no line saying the previous run ended badly.
- (b) No.
- (c) You'd ask "when exactly, did the box reboot?" An "the last run ended without stopping" line at start would have answered that: a stop marker written on clean exit and checked at start.

**Verdict: not.**

**Gaps.**
- cmd/orpheum/serve.go:96-99, https.go:206-209 — set ErrorLog to a slog logger (WARN) — S — 1
- cmd/orpheum/serve.go (start) — debug.SetCrashOutput to a file in the instance dir, logged at the next start — S — 1
- cmd/orpheum/serve.go:149-152 — write a clean-stop marker, and at start log WARN "the last run did not stop cleanly" with its version and last-alive time — M — 1

### 13. Broke after the update
**Trace.**
- "ready" (serve.go:149) with version and commit (process_start.go:22-45).
- Migration lines: serve.go:463, 503, 516.
- Node build: nodeHello (nodes/enrol.go:61-66). Node protocol refused: enrol.go:140 WARN.
- Page reload for a newer client: reload-note.ts via app-update.ts:57-61.
- Client failures (client_problems.go, attributes around 117-128) carry no client build, though client-failed.tsx:36-55 knows it.

**Answers.**
- (a) Partly. The previous version is gone with the ring.
- (b) Core versus client mismatch, no.
- (c) You'd ask "which version were you on before?" A "this run's version differs from the last run's" line, plus clientScript on each page failure, would have answered that.

**Verdict: partly.**

**Gaps.**
- internal/core/api/client_problems.go:117-128 (+ sdk withFacts) — send and log clientScript and pageBuild — S — 1
- cmd/orpheum/serve.go:149 — log previousVersion when the stored last-run version differs — S — 1

### 14. "Something went wrong"
**Trace.**
- The copyable text (client-failed.tsx:75-96) holds page, failure, builds and browser. It has no requestId, no time and no deviceId.
- The pageFailed line carries failedRequestId (client_problems.go:128). The server's error answer is DEBUG only (C5, first audit, still open), so the join dies after 30 minutes.
- If it was a 500: "request failed" (server.go:699), with requestId.

**Answers.**
- (a) Partly, by time and userId.
- (b) Only if it was a 500.
- (c) You'd ask "what screen, when?" The time and failedRequestId inside the copyable text would have answered that.

**Verdict: partly.**

**Gaps.**
- web/apps/web/src/client-failed.tsx:84-95 and what-happened.tsx — add "At: <ISO with zone>" and the failed requestId when known — S — 1

---

## Cross-cutting

**Time zone and clocks**
- Every line and the heading are in UTC (problemreport/markdown.go:15, 136, 266).
- Client failures are stamped with the device's clock and also shown as UTC (client_failures.go:75-77). Nothing marks them as device time.
- The report sends the device's time zone (problem-report.tsx:48-58) but no device clock reading, so skew can't be computed.
- The core logs the machine's zone, not the house's chosen zone (serve.go:527).
- The user says "this morning" in house-local time. Nothing in the report states the house zone next to the UTC times.
- Fixes:
  - Send `deviceNowMs` with the report and print the skew (S, priority 1).
  - Print the house zone and offset in the heading (S, priority 2).

**Who: device naming in logs versus the UI**
- No core log line carries a device name; lines carry deviceId only (grep: `"deviceName"` appears only in pairing JSON, api/pairing.go:75,105).
- The report shows the reporting device's name (markdown.go:110, keeper.go:145), not its id. "made a problem report" lacks deviceId (keeper.go:184). So the tester's own device can't be found in their own report's lines.
- Viewer (Watch Together) reports have no deviceId (report.go:760-767).
- Fix: add a device table to the report, mapping deviceId to name, kind and last userAgent for ids that appear in the gathered lines (M, priority 1).

**What the user can quote**
- Nothing with an id.
- The failure page copies builds and the message (client-failed.tsx:84-95).
- The player failure shows translated words (playback-failure.ts).
- The report's id appears only after a report is made.

**Node**
- Its RecentLog is in the report when connected (keeper.go:214-232, 5 s wait). Otherwise it is named absent, with last-heard time. `orpheum bugreport` asks no node (bugreport.go:177-178).
- Detail is at the core-set level (connection.go:149-157).
- Biggest gap: no core→node id. The node's run lines (agent/chunks.go:55-71) carry jobId and storeDir only. The core's queued line (ensure.go:124-131) has no jobId (C4's leftover). storeDir is tagged in the safe form (fields.go:20-47). There's no requestId or playbackId in nodeproto (grep empty).
- New, beyond C4: put fileId, stream and chunkStoreId on the node's run lines (agent/chunks.go:55-71) — S — 1.

**Cast receiver**
- Its log is on screen only (cast-receiver/src/log.ts, 150 lines). It reaches the core only through the guest session's failure reports.
- Biggest gap: failures before the session are lost (failure-reports.ts:23-34, guest.ts:136).

**Discovery and relay** (own processes)
- Not in the problem report at all.
- Biggest gaps: dead ends (discovery/single/client.go:249) and relay allocations (relay/ledger.go:262-274) can't be joined to the core.

**orpheum-connect**
- Not in the report. No request ids (grep empty). Many refusals are bare http.Error (clients/clients.go, cores/cores.go:291).
- Biggest gap: request ids, and a reference the user can quote on its sign-in failure page.

**Structural gaps**

*Event names missing:*
- rtcapi.go:492, 650, 685
- discovery/realm.go:26, 30
- library/scans_records.go:51
- identify/match.go:672
- report.go:688 (link notes; the folding is in progress, but the event key isn't part of it)
- together.go:691
- upload.go:203
- together_socket.go:99

*Inconsistent keys:*
- `code`: the client player's code versus the error answer's code versus `problemCode`.
- `requestId` versus `failedRequestId`.
- `rootPath` versus `path` versus `storeDir` (C8 covers roots only).
- `nodeName` appears on some node lines but not others.

*Levels:*
- Staging shows "port mapping: a way failed" at INFO 105 times a day (portmap.go:268; this is B3 from the first audit).
- No new level issues beyond those already listed above.

*Error chains:*
- The node byteserver and direct relay drop the cause (above).

*Ms durations:*
- Good almost everywhere.
- `idleFor` is a string (together/lifetimes.go:56); should be `idleForMs` (S, priority 3).

*Sampling:*
- Staging counts (an older build): link notes 354 a day, uploadMeasured 182.
- Staging shows no "a playback ended" line against 3 starts. That fits a build older than main.

*Correlation ids:*
- client→core: requestId exists, but the SDK side is C5, still open.
- core→node: none.
- core→discovery and relay: none on success.
- Connect: none.

---

## Priority 1, smallest first
1. together_socket.go:99 — session, member and device ids on the overflow kick (S)
2. problem-report.tsx:231-236 — send playbackId (S)
3. playback-failure.ts:46 — pass playbackId (S)
4. keeper.go:184 — deviceId on "made a problem report" (S)
5. subtitles.tsx:367-370 — reportFailure (S)
6. subtitle.go:125-128 — INFO on extraction failure (S)
7. realm.go:21-30 — log the silent refusal, and add an event key and offerId (S)
8. scans_records.go:211-215 — scanId, libraryId, new/removed counts (S)
9. playback.go:630-643 — WARN on refused direct reads (S)
10. playback.go:656 — log the copy error (S)
11. byteserver.go:202-229 — log refusedOpen (S)
12. devices.go:257-266, session.go:416-426 — log sign-out and device removal (S)
13. serve.go:96-99, https.go:206-209 — ErrorLog on both servers (S)
14. serve.go — SetCrashOutput (S)
15. client_problems.go:117-128 — clientScript and pageBuild on page failures (S)
16. client-failed.tsx:84-95 — time and requestId in the copyable text (S)
17. reachability — log outcome changes (S)
18. signal.go and path.go:100-127 — offerId on accepted offers and clientConnected (S)
19. Report — device clock and skew (S); device table deviceId→name (M)
20. serve.go:149-152 — clean-stop marker, "the last run did not stop cleanly" and previousVersion (M)