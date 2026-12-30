> **ABOUTME:** An independent audit, read from the code on 2026-12-30/31, of the API's soundness:
> the client HTTP API, the core↔node protocol and the local interfaces, with extra care for the
> work merged since 2026-12-29 18:00. It also checks whether the fixes from the previous day's audit
> landed. A proposal; nothing is built from it.

# An independent audit of the API's integrity, 2026-12-31

- **Status:** Proposal for the owner. Nothing here is decided, and no code was changed.
- **Method:** Read from the code, not from the design documents. Where a document, a decision or a
  `doc.go` invariant and the code differ, the code is taken. A finding is **proven** when a test
  shows it. The test is quoted here and was not committed. A finding that no test showed is marked
  **suspected**, with the reasoning. Paths are relative to the repository root.
- **Severity:** **Critical**: a person or a stranger gains what they must not have. **High**: a
  party inside the system breaks another's integrity, or the system's own data can be corrupted.
  **Medium**: a latent failure under realistic conditions. **Low**: defence in depth, or a gap
  that needs access the attacker should not already have.

## Summary

No Critical finding. One High finding, proven: any enrolled node can record results about files it
does not hold and was never asked about, and the core acts on them. Among other things, it merges
another node's files as copies. One Medium finding: an item of the previous audit thought fixed is
not. The rest are Low.

| # | Severity | Finding |
| --- | --- | --- |
| 1 | High (proven) | A node's result is recorded before the core checks that the work was given to that node; several recorders ignore the node entirely |
| 2 | Medium | The together socket still drops a member after 45 s of silence: the previous audit's item 5 is unfixed |
| 3 | Low | One global setup-code limiter: anyone can lock out restore-by-setup-code, and `POST /setup` is not limited at all |
| 4 | Low | The local pairing code enrols under any name, and revokes the secret of an existing node of that name |
| 5 | Low | Admin pairing codes for nodes have no failure limiter |
| 6 | Low (suspected) | The node enrolment memory is read once and never again |
| 7 | Low | Admin-only response fields are judged from memory, not the database, contrary to D893 §2 |
| 8 | Low | Every admin request rereads every session, person and role under the write lock |
| 9 | Low | A session revoked by the server's own write stays usable until the reread after the commit |
| 10 | Low | The setup restore folder listing echoes filesystem error text |

## Findings

### 1. High (proven): node results are recorded across nodes

- **Where:** `internal/core/nodes/exchange.go:264-285` (`Exchanges.Deliver`). Recorders that take
  the node's id and ignore it (`_ int64`):
  - `internal/core/library/copies.go:215` (`Copies.Record`)
  - `internal/core/trickplay.go:306`
  - `internal/core/chunks/job.go:445` (`recordEnd`)
  - `internal/core/readthrough.go:649`
  - `internal/core/repeats.go:403`
  - `internal/core/subtitles/record.go:25`
- **What:** `Deliver` calls the result kind's recorder first. Only afterwards does `attemptOf` check
  that the attempt token names an attempt given to this node. The order is on purpose: a resend
  after the job ended must still be kept (S81). But nothing else checks who sent the result. The
  scans recorder (`isInProgress(nodeID)`), system videos, fields found and probe read do check the
  node; the six above do not. Each of the six trusts the file id the echoed `Work` names.
- **How it is reached:** an enrolled node posts a result on the node channel
  (`nodes/channel.go` `takeResult`). The handler checks only that the node id is known, then calls
  `Deliver`. The node invents a `Work` naming any file id and a result for it.
- **Impact:** a node holding no file of the library, and given no work, writes facts about another
  node's files. For copies, the core then merges the files: one is retired as a copy of the other,
  and watching state, choices and subtitles fold onto the survivor. Trickplay, chunk ends, readthrough,
  repeats and subtitles are suspected to be open the same way (the same signature and the same call
  path; not each proven). The design's own working notes call a node semi-trusted and say to assume
  compromise. Today a node is reached only through a 0600 Unix socket, so the attacker is a
  compromised or buggy node, not a stranger. Once nodes are separate machines (D894), this is a
  remote node corrupting the whole library.
- **Evidence:** this test, put in `internal/core/library/`, fails on main with
  `node 1000, holding neither file and asked nothing, merged node 1's two files: copy|1|0`:

  ```go
  // Audit proof (not for commit): a node that holds neither file, and was given no read, records whole
  // hashes for two files of another node's, and the core merges them as copies.
  func TestAudit_ANodeRecordsAnotherNodesFilesAsCopies(t *testing.T) {
  	t.Parallel()
  	bench := newCopiesBench(t)
  	bench.sweep()
  	stranger := bench.nodeID + 999
  	same := strings.Repeat("ab", 32)
  	for _, each := range []struct {
  		fileID     int64
  		modifiedAt int64
  	}{{bench.first, 5}, {bench.second, 7}} {
  		work := nodeproto.Work{Type: nodeproto.CommandHashWhole, HashWhole: &nodeproto.HashWhole{
  			File: nodeproto.BytesFile{FileID: each.fileID, PayloadHash: "0e"},
  		}}
  		result := nodeproto.Result{Work: &work, WholeHash: &nodeproto.WholeHash{
  			SHA256: same, SizeBytes: 100, ModifiedAtMs: each.modifiedAt,
  		}}
  		if err := bench.copies.Record(t.Context(), stranger, result); err != nil {
  			t.Fatal(err)
  		}
  	}
  	if got := bench.row(bench.second); got == "copy|"+itoa(bench.first)+"|0" {
  		t.Errorf("node %d, holding neither file and asked nothing, merged node %d's two files: %s",
  			stranger, bench.nodeID, got)
  	}
  }
  ```

- **Proposed fix:** make the check one mechanism in `Deliver`, not one per recorder. Before
  recording, require that the work's target belongs to the sending node: either a job of this
  kind was ever given to that node for that file (an attempt, live or ended, kept long enough for
  S81's resends), or the file's place is on that node. Then pass only checked results to recorders.
  Add a `TestArch_` test that no recorder is reached for a node the work was not given to. Size: M.

### 2. Medium: the together socket drops hidden tabs

- **Where:** `internal/core/api/together_socket.go:52-57` (`clientPingEvery = 15 * time.Second`,
  `silenceLimit = 3 * clientPingEvery`), and the web client's `pingEveryMs = 15_000`.
- **What:** item 5 of `audit-api-networking-2026-12-30.md` asked for a silence limit above 120 s.
  Chrome throttles timers in a hidden tab to about once a minute, so a member who switches tabs is
  dropped from the session. Only the live socket was raised, to 75 s (the commit "fix(live): a
  device's live socket waits 75 s of silence, not 45 s"). The together socket still waits 45 s.
- **Evidence:** the constants above, on main.
- **Proposed fix:** as the earlier audit proposed: a silence limit of at least 150 s for the together
  socket, with a test at the boundary. Size: S.

### 3 to 10: Low

3. **Setup-code limiter.** `internal/core/auth/setup.go`: `CheckSetupCode` uses one global key,
   `setupCodeLimitKey = "setup-code"`. Past the limit even the right code is refused
   (`TestSetup_CheckSetupCodeIsLimitedOnItsOwnAndEndsWithTheFirstAccount` asserts this). So anyone
   who reaches the server can lock out restore-by-setup-code for the window. Meanwhile
   `CompleteSetup` (`POST /setup`) is not limited at all, so the limiter protects nothing; the code's
   60 bits are what protect it. Fix: count only wrong codes per network, with a global ceiling, and
   put `CompleteSetup` under the same limiter. Size: S.
4. **Local pairing code takes over a name.** `internal/core/nodes/enrolment.go`: `whoseCodeLocked`
   accepts the local code for any name. `tradeLocked` enrols the name and then forgets the existing
   node's secret, so the holder of the code becomes that node. A node row is also made before the
   hello's protocol check refuses. And a retired local node re-enrols at its next hello, because the
   agent sends the local code every time. The code file is 0600, so only the core's own user can do
   this. Fix: bind the local code to the local node's name, enrol after the protocol check, and
   refuse a retired name until an admin restores it. Size: S.
5. **Admin pairing codes are not limited.** A node pairing code is 40 bits, lives an hour, and a
   wrong one is not counted. The channel is a 0600 Unix socket today. Once nodes connect over a
   network (D894), add a failure limiter per connection before that ships. Size: S.
6. **Enrolment memory is never reread (suspected).** `loadEnrolmentLocked` loads once
   (`known.loaded`). Nothing outside the server writes node secrets today, so this is not reachable;
   a command such as `reset-admin` that changes them later would not be seen. Fix: reread on
   `FollowOutsideWrites`, as principals do. Size: S.
7. **Admin-only fields judged from memory.** `rights.go:31`, `libraries.go:554` and `:580`,
   `item.go:242`, `session.go:520` and `:542` call `administersHere` with the memory principal.
   Only `requireAdmin` reads the database (`principalNow`). A demoted admin still sees roots, paths
   and versions for up to about 1 s after a write from outside the server. D893 §2 says "refused at
   once". Fix: read these fields' admin check through `principalNow`, or state the second's window
   in D893. Size: S.
8. **Admin request cost.** `AuthenticateFromDatabase` (`internal/core/auth/principals.go:224`)
   rereads all sessions, people and role libraries under the principals' write lock on every admin
   request. That blocks every other request's `Authenticate` meanwhile. An admin page that polls
   costs the server's throughput. Fix: read only the one session and its person, and replace only
   those in memory. Size: S.
9. **Write-then-reread gap.** `service.write` rereads memory after the commit (`defer`). Between the
   commit and the reread, a session just revoked by the server still authenticates non-admin
   requests. The window is milliseconds. Fix: drop the revoked session from memory inside the write's
   lock, before the commit returns. Size: S.
10. **Error text echoed.** `restore_setup.go` `listSetupRestoreFolder` returns
    `invalidRequestAt(422, "body.path", err.Error())`, which can carry filesystem detail. Its caller
    holds the setup code and may list any folder (D888), so little is revealed. Fix: map the known
    errors to fixed text. Size: XS.

## By design, noted

- The holder of the setup code may list any folder on the machine (D888).
- `POST /scan-paths` is unauthenticated from home: home only, no `Origin`, a body limit, and a
  limiter per address (D619 §2).

## Surfaces checked and found sound

- **Authorization:** every route behind `capabilityAdmin` calls `requireAdmin`, and nothing else
  does. Every `limit` query has a maximum. Library reach is checked on the folder browsing reads.
- **Watching together:** joining, ICE and leaving all authenticate by the membership credential.
- **Device pairing:** the code is server-made, 8 safe32 characters, lives 10 minutes, and is
  limited per network and per site. Failed claims count against the person. The session is taken
  once. A claim for another person needs `principalNow` and `administersHere`.
- **Unauthenticated endpoints:** `/link-proof` is limited per address with a 32-byte nonce. Stranger
  problem reports are bounded and always answered 204.
- **Home and away:** home is the home address on a port not exposed, never the away port. Over
  WebRTC, `rtcapi.IsDirectlyFromHome` decides.
- **The node channel:** a Unix socket at 0600 in a 0700 directory
  (`internal/platform/unixsocket/listen.go`). The per-node secret is 32 bytes, kept as its SHA-256.
- **Slow request logs:** they log `rtcapi.LoggedPath`, so grant tokens are redacted (the earlier
  audit's item 14).

## The previous audit's items

Fixes for items 2, 3, 4, 7, 8, 12, 13, 14 and 15 were found in commits. Item 11 was kept as POST
(D892). Item 1 is covered by an oldest-protocol test (D891 §4). Not every fix was re-verified line
by line. **Item 5 is not fixed** (finding 2).

## Not covered

WebRTC signalling beyond a skim of `discovery/signal.go` (offers are proved by an HMAC over the
DTLS fingerprint, and answers are signed), Connect, the service worker and the web SDK were not
audited in depth. A later audit should cover them.
