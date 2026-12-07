> **ABOUTME:** Each finding of the architecture audit of 2026-12-05 against what a greenfield expert
> would have advised: the gap, and what it costs now and against the plans.

# The audit's findings against a greenfield expert, 2026-12-05

- **Status:** Fed [D636](../../decisions/working-notes.md#d636--the-architecture-audits-design-items-what-is-mended-and-in-what-order) (2026-12-07), with the audit; corrected the same day by [plans-vs-reality-2026-12-05.md](plans-vs-reality-2026-12-05.md).

For each finding of [architecture-audit-2026-12-05.md](architecture-audit-2026-12-05.md): what someone with our hindsight would
have advised at the start, how far what we built is from it, what the gap costs now, and what
it will cost against the plans in `docs/contributors/design/plans/`.

This is my judgement, not a measurement. "Cost now" leans on counts of fix commits from the
audit, which the agents read from subjects. The plans I weighed against: the closed beta's B1
to B5 (B5 is the living room), the TV client, React Native apps once the UI settles and
another route for Apple TV, voice on a phone while the film plays on a TV, offline download,
profiles with PINs and parental controls, a household's own discovery and relay, the Mac app,
the Jellyfin API shim and the keyed read API, webhooks on Trakt's pattern, media kinds and
sets, loop playback, the rules engine and play statistics.

## Summary

| # | Finding | Distance from the advice | Hurts now | Hurts ahead | When |
| --- | --- | --- | --- | --- | --- |
| 1 | A cast has two owners | medium | high | high | now |
| 2 | Playback assembled three times | far | high | very high | before any new client |
| 3 | Who paused is guessed | far | high | very high | with 2 |
| 4 | A node's work in four records | medium | medium | medium | design first |
| 5 | Core or node schedules a disk | a decision apart | low | medium | decide now |
| 6 | Start position at many entries | near | medium | high | with 2 |
| 7 | Hooks where nil is silent | near | low | low to medium | as touched |
| 8 | Hub picks its unlock by hand | near | medium | medium | with 1 |
| 9 | Rules copied across languages | near | low | medium | any time |
| 10 | Two sockets, loops tied to mounts | medium | medium | high | before native apps |
| 11 | Focus goes round its helper | near | medium | high for B5 | before B5 |
| 12 | Page state has four homes | medium | low | high | before profiles |
| 13a | Play log keyed by file | medium | low | medium to high | before sets and statistics |
| 13b | Reload guards, version branches | near | medium | medium | before testers multiply |
| 13c | Policy in handlers, `api` too wide | medium | medium (test time) | medium | with 1 |
| 13d | Cast credentials carried by the page | medium | low since the fix | medium | with 1 |
| 13e | Configuration's three homes | near | low | low | leave, or at a config change |
| 13f | Aliases, stale documents | none | low | low | any time |

## One by one

### 1. A cast has two owners
**Advice.** "A cast is a session with one member that is a screen. The session service owns it
from the first day. The presence registry knows sockets and nothing else." That is D555, said
a year into the design instead of at the start.
**Distance.** Medium. We arrived at the right model and left the first one standing under it.
The hub is right; the registry's copy and the handlers' compensation code are the remainder.
**Now.** High: seven or more fixes, A112, every cast change edits two packages and their glue.
**Ahead.** High. Voice on a phone with the film on a TV is a second device in one person's
session, which is this model exactly. AirPlay, the TV client and a native app each add a kind
of receiver. Each would be written against two owners.

### 2. Playback is assembled three times
**Advice.** "You will have more than one client: a page, a receiver, a TV, a native app.
Put everything that is not drawing into a library with no framework in it: asking for
playback, reports, retries, stalls, what comes next, track choice. A client is a view." The
expert would have drawn the sdk's line at the domain, not at the network.
**Distance.** Far. The sdk is transport; 216 API call sites live in the web app, in React.
**Now.** High: the receivers lag the page feature by feature, and parity is restored by fixes.
**Ahead.** Very high, the highest here. React Native can reuse a TypeScript library with no
framework in it; it can reuse nothing written as React components for the browser. As built,
a native app is a fourth assembly and Apple TV a fifth. Offline download needs reports queued
and replayed, which wants one sender. This is the one I would not carry into a new client.

### 3. Who paused is guessed from the video element
**Advice.** "The element is an output. Keep the intent (play or pause, where, and on whose
word) in a controller, and let only the controller touch the element." Any team that had
built synchronised playback before would say this first.
**Distance.** Far. Intent is inferred from `.paused` at 57 sites with timers to attribute it.
**Now.** High: eight fixes of one ambiguity, and it is why Watch Together bugs are hard to
reason about.
**Ahead.** Very high. A native player has no `.paused` to read; the inference does not port.
Loop playback, the start gate for more than two people, and voice on another device all add
causes of a pause. With a controller each is a new value of one field.

### 4. A node's work is recorded in four places
**Advice.** "The queue row is the lease. An attempt is written with the hand-out. Everything
in memory is a cache of it." D231 says work is derived from state; the expert would have held
the node exchange to it as well.
**Distance.** Medium. The principle is ours already; the exchange grew its own records.
**Now.** Medium: 45 fixes touch chunks, and the queue audit ended in one more backstop sweep.
It mostly works, and the cost is in diagnosis time when it does not.
**Ahead.** Medium. More nodes (the Mac app, a tester's NAS beside a faster machine) multiply
the cases. No planned feature is blocked by it.

### 5. Core or node schedules a disk
**Advice.** "Decide once who owns a resource, and put the decider next to it." D329 §3 is that
advice. D582 then extended the core's side.
**Distance.** Unknown until you say which decision stands.
**Now.** Low in bugs. The cost is two schedulers a reader must hold in mind.
**Ahead.** Medium: start quality by node speed and a Mac node both add scheduling rules, and
each will ask "which side?".

### 6. Where a film starts
**Advice.** "Never let 'no position' mean something. Every way into the player states why it
starts where it does." **Distance.** Near: one type and one resolver.
**Now.** Medium: two fixes yesterday. **Ahead.** High for its size: loop playback, sets,
offline resume, Trakt resume and a session's position are all new causes.

### 7. Hooks where nil is silent
**Advice.** "Dependencies go in the constructor; a missing one does not compile."
**Distance.** Near. **Now.** Low; D621 took the ones that had caused faults.
**Ahead.** Low to medium: each new package adds a few. Fix as packages are touched.

### 8. The hub picks its unlock by hand
**Advice.** "A change returns its effects; one place applies them after the lock."
**Distance.** Near, mechanical. **Now.** Medium: it is the hazard under D621 step 2.
**Ahead.** Medium: every session feature adds hub methods. Do it with item 1.

### 9. Rules copied across languages
**Advice.** "A rule both sides apply has shared vectors, or one side asks the other." We do
this for keys already. **Distance.** Near. **Now.** Low. **Ahead.** Medium: a native app is a
third language's worth of copies unless the server sends the answer.

### 10. Two sockets, reconnect loops tied to mounts
**Advice.** "One connection per device, owned outside the interface, with channels in it."
**Distance.** Medium: D614 already cut four connections to two.
**Now.** Medium: remount bugs, ordering across sockets. **Ahead.** High: a native app has no
React mount to tie a socket to, and a household's own relay adds a path to reconnect over.

### 11. Focus goes round its helper
**Advice.** "On a TV, focus is state. One function moves it and nothing else may."
**Distance.** Near: the helper exists; 36 calls bypass it and no lint stops a new one.
**Now.** Medium: about 84 fixes mention focus. **Ahead.** High for B5 and the TV client, where
every screen is driven by a remote.

### 12. Page state has four homes
**Advice.** "One small store for what outlives a render, contexts for what does not, and a
rule saying which." **Distance.** Medium. **Now.** Low; it is friction, not faults.
**Ahead.** High: profiles, PINs and kids' profiles are a role every screen consults, and guest
mode already needed nine contexts. A store with no framework in it is also what a native app
can share.

### 13a. The play log is keyed by file
**Advice.** "People watch works, not files. Key a play by the work and note the file."
D157 chose the file knowingly, for positions. **Distance.** Medium (a migration).
**Now.** Low: a fold table keeps history across a purge. **Ahead.** Medium to high: play
statistics, webhooks, the Jellyfin shim and sets all read history by work, and Trakt already
has to map each way.

### 13b to 13f
- **Reload guards and version branches.** Advice: agree capabilities once at start, and set a
  floor. Near. It grows with every release testers do not take at once.
- **Policy in handlers.** Advice: handlers translate, services decide. It is why API tests are
  slow. Mostly falls out of item 1; splitting `api` by route group is the rest.
- **Cast credentials carried by the page.** Advice: the server keeps them, bound to the
  device. Do it inside item 1.
- **Configuration's three homes.** Near and low. Not worth a release of its own.
- **Aliases and stale documents.** No design gap. An agent can clear them any time.

## What I take from it

**The server is close to what the expert would have advised.** Its principles are the right
ones, enforced, and the gaps are places that predate a principle or were not held to it:
items 1, 4, 7 and 8. They are bounded and none blocks a plan.

**The web client is further away, and the distance is one decision: the sdk's line was drawn
at the network, not at the domain.** Items 2, 3, 6, 9, 10 and 12 all follow from it. It was a
defensible line for one browser client. The plans name at least three more clients. That gap
grows with each one, and it is cheapest to close before the first of them starts.

**So the order I would propose:**
1. Item 1 with 8, 13c and 13d, since work is already open there.
2. Items 2, 3 and 6 as one piece of design: a playback library in the sdk with a controller.
   This is the large one. It needs a decision of yours and a plan before a build, and device
   walks on the Chromecast and the stick.
3. Items 10 and 12 before native apps; item 11 before B5.
4. Item 5 answered now. Item 4 designed when a second kind of node is near.
5. The rest as packages are touched.

Open for you: whether item 2's rework comes before or after the Trakt release. It does not
touch Trakt, and it would hold the release if started first.

## Corrections (2026-12-05, after an independent check: [plans-vs-reality-2026-12-05.md](plans-vs-reality-2026-12-05.md))

- **Item 5:** "two schedulers a reader must hold in mind" is false; one runs. D329 is the largest
  decided-but-unbuilt piece of server architecture, which the summary ("the server is close to the
  greenfield advice") left out.
- **Item 2:** the sdk is not transport alone; see the audit's corrections. The distance from the
  greenfield advice is smaller than said: the shared layer exists and is under-used.
- **Item 1:** D555 was decided about two and a half months into the design, not a year, and its §2
  itself gave the registry the hand-off.
