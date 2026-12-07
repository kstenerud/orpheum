> **ABOUTME:** An exploration of how many WebRTC connections a client opens and how large the parts of a
> chunk are (2026-12-03), measured on a rig, with a recommendation.

# WebRTC: how many connections, and how large the parts (2026-12-03)

- **Status:** Decided as [D614](../../decisions/working-notes.md#d614--a-client-opens-two-webrtc-connections-at-most-not-four) (the owner, 2026-12-04): two connections, not four.

What you asked for: an exploration on my devices of the connection count and part sizes D613
introduced, with research and a recommendation. Nothing here is built; the recommendation needs
your go and would be recorded as a new decision amending D613.

## The answer

1. **Four connections, today's fixed count, is the wrong default.** It is the best count only
   on a lossy path. On a long clean path and behind a rate cap it is worse than one.
2. **Two is the best fixed count** of those measured: at or above one connection in nine of
   ten conditions, and it takes most of what four gains under loss.
3. **An adaptive count (start at 2, at most 4) fits the data better than any fixed one**, since
   the best count differs by path: 1–2 behind a cap, 2 on a long path, 4 or more under loss.
4. **Part size is not a lever.** A first part of 128 KiB or 2 MiB instead of 512 KiB changed
   nothing I could tell from noise.
5. **A lower retransmission-timeout floor (400 ms for 1 s) is not a lever either**, on these
   paths. It also cannot ship as a bump: the setter is only in pion/webrtc v5, a release
   candidate.

**Recommended:** change the fixed count from 4 to 2 now (one constant, already covered by
D613's tests), and decide separately whether the adaptive rule is worth building.

## What was measured

Headless Chrome on the sandbox host playing film 88 from staging over WebRTC, the path shaped
with netem on the way: startup, then seeks across the film, at the top rendition where the path
allows. "Mbit/s" is the bytes of the large chunks over the time they took. Each run is about
100 s. The count was set per run by a trial switch that exists only on staging.

Median Mbit/s by connections; in brackets, runs that stalled out of runs made, where any did.

| Path | 1 | 2 | 3 | 4 | 6 | 8 |
| --- | --- | --- | --- | --- | --- | --- |
| 20 ms each way, clean | 164 | 176 | 56 | 165 | 82 | 172 |
| 50 ms, clean | 94 | 95 | 93 | 85 | 82 | 79 |
| 100 ms, clean | 51 | 56 | 55 | 32 | 13 [1/1] | 12 [1/1] |
| 20 ms, 0.5% loss | 17 | 23 [2/4] | 26 | 28 [1/4] | 33 | 36 |
| 40 ms, bursty loss | 22 | 27 [1/4] | 29 | 32 | 33 | 30 |
| 100 ms, 1% loss | 2.0 | 2.0 | | 2.5 | | none played |
| 50 Mbit cap, 50 ms, 0.3% loss | 9 | 12 [1/4] | 13 | 13 [2/4] | 15 [1/1] | 15 |
| 20 Mbit cap, 250 kB queue | 14 | 12 [3/3] | 13 [1/1] | 10.5 [1/3] | 10 [1/1] | 10 [1/1] |
| 20 Mbit cap, 2.5 MB queue | 14 [2/3] | 16 [2/3] | 15 [1/1] | 15 [3/3] | 15 [1/1] | 14 [1/1] |
| 8 Mbit cap, 30 kB queue | 3.4 [3/3] | 3.8 | 2.9 | 2.8 | 3.2 | 2.7 |

Runs per cell: 3 or 4 for 1, 2 and 4 connections; **one** for 3, 6 and 8, and one for the 1% loss
row. The single runs are a shape, not a number: the two low cells on the clean 20 ms row (3 and
6 connections) sit between high ones and are most likely noise.

What the table says:

- **Loss is where connections pay.** At 0.5% loss one connection carries 17 Mbit/s on a path
  that carries 164 clean; each added connection adds a few Mbit/s, still rising at 8.
- **On a long clean path they cost.** At 100 ms, four connections gave 32, 30 and 57 in three
  runs against a steady 51 for one; six and eight collapsed to 12–13 and stalled.
- **Behind a cap with a shallow queue they cost.** At the 20 Mbit cap every run with two
  connections stalled once and none with one did: the connections fill the queue and lose
  together.
- **At 8 Mbit one connection stalled in every run** and two or more in none. I have not found
  why; it is the one place one connection is clearly the worst.

## Part sizes

A first part of 128 KiB and of 2 MiB, with 2 and 4 connections, over four conditions (one run
each):

| Path | 2 conn, 128 KiB | 2 conn, 2 MiB | 4 conn, 128 KiB | 4 conn, 2 MiB |
| --- | --- | --- | --- | --- |
| 100 ms, clean | 62 | 61 | 64 | 17 |
| 20 ms, 0.5% loss | 23 | 25 | 30 | 33 |
| 20 Mbit cap, 250 kB queue | 13 | 13 | 10.5 | 11 |
| 8 Mbit cap | 3.0 | 3.9 | 2.8 | 3.4 |

All within what the same setting gives run to run, the 17 included (that cell swings between
30 and 64 at the standard size too).

## The retransmission-timeout floor

The research suggested the 1 s floor in pion's SCTP would dominate under loss. Tried on staging
with pion/sctp's current main and the floor at 400 ms:

| Path | 1 conn: before → 400 ms | 2 conn | 4 conn |
| --- | --- | --- | --- |
| 20 ms, 0.5% loss | 17 → 18 | 23 → 24 | 28 → 31 |
| 40 ms, bursty loss | 22 → 23.5 | 27 → 27 | 32 → 31 |
| 50 Mbit cap, 0.3% loss | 9 → 9 | 12 → 11 | 13 → 15 |
| 100 ms, 1% loss | 2.0 → 1.6 | 2.0 → 2.3 | 2.5 → 2.8 |

No effect beyond noise (one run each). So the bound under loss is the congestion window's
recovery, not the timeout. I ran no control with the new library at 1 s, there being no effect
to separate. Shipping the floor would in any case need pion/webrtc v5 (now rc.5) or a patched
pion/sctp: v4.2.29, the newest v4, pins an sctp without the setter. **Not recommended.**

## What the research says

Full notes with sources: `/yoloai/cache/webrtc-rig/research.md` (170 lines; say if you want it
in the files directory). In short:

- Parallel flows multiply throughput only while each is limited by its own window: under loss.
  Where the path's capacity or a queue is the limit they only add loss; GridFTP's curves rise,
  peak and fall, as the table above does.
- Others: reports of Netflix's clients range from 2 to 11 connections, commonly 2–4; aria2 and BitTorrent use a piece queue with
  re-request of a stalled last piece rather than equal parts.
- pion's congestion control is Reno-shaped with an initial window near 4 packets (Chrome's own
  SCTP uses 10) and no cubic growth: that, not the browser, is why 0.5% loss costs nine tenths
  of the rate.
- RFC 8085 asks that an application's flows together behave no worse than one TCP flow would
  expect of several: an argument for a small ceiling.

## Options

- **A. Fixed 2** (recommended now). One constant. Gives up 5–9 Mbit/s of 28–36 on lossy paths
  against 4; removes the long-path and capped-path harm. With 2, the 20 ms and bursty-loss runs ended on the top
  rendition; the capped lossy path ended on the 3 Mbit one in two runs of four, with 2 and
  with 4 alike. No count rescues the 1% path.
- **B. Adaptive, start 2, at most 4.** Grow by one when a chunk's download took over half its
  duration and the last added connection raised the rate by 15% or more; shrink when it did
  not, twice running. Browser-side only, from per-part rates. Perhaps two days with tests, and
  a rig pass to tune. Worth it only if lossy paths matter enough to you to pay for the 5–9 Mbit/s.
- **C. Leave 4.** Not recommended: it is what stalls behind a 20 Mbit cap and swings at 100 ms.

## Not done

- **Fairness against a TCP download** on the same path: the rig has no competing flow yet.
- **The core's congestion step** (8/32/64 KiB) with the new counts: earlier trials at 64 and
  256 KiB showed no gain at 100 ms.
- **A piece queue** in place of equal parts, and the adaptive rule itself: designs, not built.
- **Real devices.** All of it is desktop Chrome over a shaped path. A Fire TV or Chromecast
  with a slower CPU may favour fewer connections still; the Pixel's WebRTC walk is also owed.
- **Why one connection stalls at 8 Mbit**, and why 100 ms with four swings between 30 and 57.

Raw results: `/yoloai/cache/webrtc-rig/sets/` (p1–p5, rto400), summarised by
`node summary2.mjs <set...>` there.

## From the Mac over a real path (2026-12-04)

Chrome on the M4, away from home, playing the same film from staging: direct over IPv6, about
15 ms from the core. Three runs for each count, alone and then beside a TCP download over the same
route (through Tailscale). Rates are the large chunks', in Mbit/s.

| Connections | Alone (three runs) | Beside TCP | TCP beside it |
| --- | --- | --- | --- |
| 1 | 7.9\*, 8.2, 7.1 | 8.8\*, 6.8, 9.8 | 26.8\*, 12.4, 9.2 |
| 2 | 9.7, 9.7\*, 23.4 | 8.7, 9.3, 13.1 | 13.6, 8.8, 12.9 |
| 4 | 10.4, 11.1, 24.2 | 8.8, 8.4, 11.1 | 14.6, 13.9, 10.9 |

TCP alone carried 24 to 30. \* marks a run whose picture froze after its first seek (three of
eighteen, a fault of the Mac's headless Chrome, at one and at two connections); its rate is of
what it fetched up to there, and the TCP figure beside the frozen run is of a nearly idle WebRTC.

- **Two and four differ little here**, and both are above one. This agrees with choosing two.
- **No count starves TCP or is starved by it:** together they share the path roughly evenly.
- **WebRTC alone carries about a third of what TCP does on this path**, whatever the count (one
  run in three reached 23 to 24). The count does not mend that; why is not diagnosed.
- **Not known:** whether Tailscale carried the TCP flow directly or through a relay, so "the same
  route" is approximate. Nine runs a column is too few to rank two against four.
