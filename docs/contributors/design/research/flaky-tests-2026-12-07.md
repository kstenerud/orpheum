> **ABOUTME:** The four flaky tests the research inventory's R23 names, each diagnosed: its symptom,
> its cause by file and line, how it was reproduced and how often it failed before and after, and the
> mend, or why there is none yet and what would settle it.

# Four flaky tests, diagnosed (R23)

**Status:** two causes found and mended in the tests (both the test's own fault, no product race);
rtcapi's not reproduced and Firefox's reproduced under load but its cause not settled; nothing
changed for those two, and the evidence that would settle each is written down.
**Read from:** `main` at the commit "docs(plans): the owner's word on a take-back's start, and what
the page-state research found". **Standard:** [testing.md](../../standards/testing.md) (a flaky
test is a defect to diagnose, never retried, skipped or loosened).

| Test | Seen | Cause | Before | After |
| --- | --- | --- | --- | --- |
| `TestSession_TheLastHolderIsAdmittedAtOnceAndAnotherWaitsItsWindow` | `make check`, 2026-12-04 | the test's wait matched the first connection's log line | 10 of 10 with a 50 ms delay injected; 0 of 600 without | 0 of 10 injected, 0 of 100 under `-race` |
| `TestPortBinds_RefusesAPortHeldAndHoldsNoneItTried` | `make check`, 2026-12-07 | the test never checked the UDP port of the number it found free for TCP | 23 of 200 with 4000 UDP sockets held | 0 of 1200 under the same load |
| `rtcapi`'s `TestAnswer_TellsAConnectionPastItsNetworksShareWhy` | an agent's commit hook, 2026-12-04 | not reproduced; a likely one found | 0 of 140 | unchanged |
| Firefox `up-next-place.browser.test.tsx`, "is put away by the player's own Back" | `make check`, 2026-12-05 | reproduced, not settled: the click hit the link's heading, then the overlay hid | 0 of 30 alone; 1 of 4 in a group under load | unchanged |

## 1. The last holder's session test (`discovery/single`)

- **Symptom:** in `make check`, "another installation while the holder answers got 409 holderAway;
  want anotherInstance"; fifteen runs alone then passed. The plan blamed the 200 ms the holder's ping
  is given (`holder_test.go:85`); that would show as a 200, the copy admitted, not as holderAway.
- **Cause:** `answering` (`discovery/single/holder_test.go:59`) dialled the signalling connection and
  then waited for the log line "the core's signalling connected". The test calls it twice, and the
  first connection had already written that line, so the second call returned as soon as its dial
  did. A dial returns once the server has answered the WebSocket handshake, which is before
  `Signal.Accept` takes the connection as the core's (`discovery/single/signal.go:64` to `:72`). The
  holder's first connection had just been dropped (a deploy's restart, `session.go:154`), so a session
  asked in that gap found no holder online (`Signal.Standing`, `signal.go:55`), and `holderAway`
  (`session.go:119`) told the other installation to wait its window. The product is right to: until
  the new connection is taken, the holder is away.
- **Reproduced:** `go test -run 'TestSession_TheLastHolderIsAdmittedAtOnceAndAnotherWaitsItsWindow$'
  -count=300 ./discovery/single/`, and again under `-race` with `GOMAXPROCS=1` and six CPU burners:
  0 of 600, the gap being microseconds. A 50 ms sleep put in `Signal.Accept` before it takes the
  connection (not committed) failed it 10 of 10 with the gate's exact message.
- **Mend (the test):** `answering` counts the line before it dials and waits for one more, through
  the new `testutil.Log.AwaitLines` and `CountLines` (`internal/testutil/log.go`, tested by
  `TestLog_AwaitLinesWaitsForTheCountthLine`). With the 50 ms sleep still in, 10 of 10 passed; without
  it, 100 of 100 under `-race`. Commit "test(discovery): the holder's test waits for its second
  connection, not the first's line".
- **Left as it is:** the 200 ms ping wait is real time, and a ping the holder answers late under load
  would admit the copy. No run showed it; lengthening it is what the plan ruled out, and a held clock
  cannot bound a WebSocket ping. Watch for "got 200" from the same line.

## 2. portBinds' test (`cmd/orpheum`)

- **Symptom:** in `make check`, "address already in use" on the port the test had just found free;
  the next run passed. The plan guessed another test's listener took the TCP port in the moment
  between the test letting it go and binding it again.
- **Cause:** the test (`cmd/orpheum/start_test.go:468`) found a TCP port free on 127.0.0.1, then had
  `portBinds` (`cmd/orpheum/ports.go:28`) bind that number for TCP **and for UDP** on every address,
  as the WebRTC port. Nothing had checked the UDP port. Ephemeral TCP and UDP ports come from the same
  range (32768 to 60999 here), and the gate's own WebRTC tests, its DNS lookups and anything else on
  the machine hold UDP ports there for the whole run, so the UDP bind could fail with no race at all.
  The TCP window the plan named is real but microseconds long; the UDP one lasts as long as the
  other socket does.
- **Reproduced:** with a process holding 4000 UDP sockets on ephemeral ports (a scratch program,
  about a seventh of the range), `go test -run 'TestPortBinds_RefusesAPortHeldAndHoldsNoneItTried$'
  -count=200 ./cmd/orpheum/` failed 23 of 200, every one "the WebRTC port N will not bind: listen
  udp :N: bind: address already in use". Without the load, 0 of 3000.
- **Mend (the test):** `heldPort` takes a port free on every address for both TCP and UDP and holds
  both while the test checks the refusal, now of each protocol; it lets both go just before the
  free-port check. Under the same 4000 sockets: 0 of 200, and 0 of 1000 under `-race`. Commit
  "test(orpheum): portBinds' test holds its port's UDP twin too, not only the TCP port". The
  microsecond window between letting go and binding again remains: the test asks whether `portBinds`
  holds nothing after, which only a free port can show.

## 3. A connection past its network's share (`internal/core/rtcapi`)

- **Symptom:** the plan's 2026-12-04 note: `TestAnswer_TellsAConnectionPastItsNetworksShareWhy`
  failed once in an agent's commit hook and passed on the next run. The failure's text was not kept.
  (The other rtcapi failure, CI's race detector on 2026-12-05, was pion's `GetStats` against `Close`,
  mended by moving to pion/webrtc v4.2.29; idiosyncrasies.md.)
- **Not reproduced:** `-count=60 -race` with `GOMAXPROCS=2`, `-count=20 -race` with `GOMAXPROCS=1`,
  and 60 runs of it with its two neighbours: 0 of 140.
- **Ruled out:** the two clients counted under different networks (one over `::1`, one over
  127.0.0.1, which `sourceOf` would count apart, `rtcapi.go:653`): with the address printed in
  `holdWithinItsSourcesShare` (not committed), all 140 connections were 127.0.0.1. The first
  connection not yet counted when the second connects: the test reads the first one's verdict, which
  is decided after its source is recorded (`rtcapi.go:618` to `:646`), and waits for the count.
- **Likely cause, unconfirmed:** a connection turned away is closed `turnedAwayClosesWithin` (2 s of
  the real clock, `verdict.go:31`) after its verdict is decided, and the test must open its request
  channel inside those 2 s. With a 2.1 s sleep put before `Begin` (not committed), 5 of 5 failed at
  `relayed_test.go:262` (a line on, with the sleep): "InvalidStateError: connection closed", from
  `Begin`'s `CreateDataChannel` on the closed connection; at 1.99 s, 10 of 10 passed. A commit hook's load stalling the test's
  goroutine for 2 s is rare but possible.
- **What would settle it:** the failure's text. If it is "connection closed" from `Begin` (or the
  verdict arriving late), the mend is to run the 2 s close on the server's clock (`server.clock`) so
  the test holds it, a product change for the owner to take; if it is another line, this hypothesis
  is wrong. Nothing changed.

## 4. Up next put away by the player's own Back (Firefox)

- **Symptom:** in `make check` on Firefox, "is put away by the player's own Back, the film playing
  on, whose next press leaves the film" failed: a click timed out after 35 s waiting for its element
  to be stable. The next run of the same tree passed.
- **Reproduced in a group, not alone:** `npm --prefix web run test:browser -- --project firefox
  apps/web/src/up-next-place.browser.test.tsx`, 0 of 30 alone. With the seven other Play-page files
  in the same run (`up-trail`, `play-next-full-screen`, `segments`, `over-the-film`,
  `player-overlay-layout`, `input-player`, `player-widgets`) and twelve CPU-bound loops beside it,
  1 of 4 runs failed this test, at its first click (`up-next-place.browser.test.tsx:239`); one
  group run without the loops passed 125 of 125.
- **What the call log shows:** the wait was not for a moving box. Playwright found the way up
  (`.player-overlay__up`, the "Film" link) visible, enabled and stable, scrolled, and clicked; the
  click's point then hit `.player-overlay__heading`, the link's own container
  (`player-overlay.tsx:322`), so "intercepts pointer events"; on the retry the link was "not
  visible", and stayed so for every retry until the timeout. So between the stability check and
  the click the link moved or shrank inside its heading (the heading is a grid whose second line,
  `.convenience-area__ends`, `player-overlay.css:170` and `:211`, can change), and by the retry the
  overlay had hidden. "Waiting for the element to be stable" in the 2026-12-05 report is the same
  retry loop's earlier line.
- **Cause, not settled:** what moved the link at that moment, and what hid the overlay after (its
  own hide timer under the load, or the click that landed on the heading counting as a press on
  the picture). Both are in the product's overlay, so a mend could be the product's and is not
  the test's to guess.
- **What would settle it:** the same group run with the loops, the overlay's shown state and the
  link's box logged at each retry (`shown()` and `getBoundingClientRect()` from inside the test),
  and the overlay's hide timer's source (real clock or the test's). If the box shifts as the ends
  line arrives, the test should wait for that line before clicking, or the heading should hold the
  line's room; if a click on the heading hides the overlay, that is a product question for the
  owner. Nothing changed.
