> **ABOUTME:** The lead's merge of two read-only architecture audits (2026-12-05): where the
> architecture holds, and where the code works around an earlier choice. Read it before a D636 build.

# Architecture audit, 2026-12-05

- **Status:** Decided on: [D636](../../decisions/working-notes.md#d636--the-architecture-audits-design-items-what-is-mended-and-in-what-order) (the owner, 2026-12-07) orders its design items; its Corrections section, of the same day, follows [plans-vs-reality-2026-12-05.md](plans-vs-reality-2026-12-05.md).

You asked where the architecture still holds and where we work around an earlier wrong choice.
Two read-only agents read the code: one the Go server, one the web client. Their full reports
are beside this file ([architecture-audit-go-2026-12-05.md](architecture-audit-go-2026-12-05.md), [architecture-audit-web-2026-12-05.md](architecture-audit-web-2026-12-05.md)),
with evidence by file and line. This file is my merge. Nothing is built from it.

**How far to trust it.** I checked the claims marked *checked* by grep. The rest is the agents'
reading. No test was run. Counts of "fix commits" are from commit subjects, which shows an area
is fixed often, not why.

**Not audited:** Connect, ops, the site; in this repo `library`, `identify`, `auth`, the relay,
discovery, the node's internals, the service worker, voice and the WebRTC media path.

## The pattern

The boundaries we enforce by lint or an architecture test hold. The trouble is where one fact
has two owners that code must keep in step: a cast (hub and registry), a node's work (four
records), playback on a page (three assemblies), who paused (the video element and timers).
Each has a long tail of fixes that restore agreement. The remedy is the same each time: one
owner, and the others derive or ask.

## What holds

| Claim | Held by |
| --- | --- |
| The core never runs FFmpeg or opens media | depguard, with one reasoned exception (artwork, D212) |
| Only the store touches SQLite; each table has one writing package | architecture tests |
| A read request does not write (D303) | a list of six reasoned exceptions; tests fail on any other |
| Playback's bus is the database (D81, D165, D231) | Trakt was added without touching a producer |
| Only the sdk touches the network (web) | lint and dependency rules; no bypass in 400 commits |
| Services injected, one read path (`useResource`), one write path (`useRequest`) | used in 141, 54 and 50 files |
| Strings through one catalogue | lint and a catalogue test; the cast receiver is the exception |
| One family of menus; browser storage in one module | fixes land in one place |
| One playback target behind the controls (D555 §8) | the right seam to build on |

## Wrong choices we are working around, in my order of cost to maintenance

Size: S about a day of agent work, M several, L a week or more.

### 1. A cast has two owners (server) — L — *checked*
The Watch Together hub and the live registry both hold a cast. D555 said "one mechanism" and
the registry's copy stayed: it has its own `heldCast` record and its own 90-second constant
beside the hub's identical one. Opening and ending a cast are two calls with a compensation
step in the API handlers. The audit counts at least seven fix commits and A112 against it.
**Corrected:** the hub owns the cast whole (credential, session, timeout); the registry keeps
only connections and delivers. Open and end are one call each.
**This bears on work in flight.** D621 step 2, building now, makes the two owners agree by an
event. It does not remove the second owner. Its context threading and the `CastEnded` topic
are wanted either way, but the hand pairings it removes would go anyway under one owner.

### 2. Playback is assembled three times (web) — L — *checked in part*
The Play page, the browser receiver and the Google Cast receiver each wire playback. There are
two `sendReport` functions (the receiver's ignores the server's answer, so it never moves to
lower quality) and three copies of "refused for good". The receiver hand-copies catalogue
strings, and the guest part has no play reports, subtitles or stall reports. The root: the sdk
was scoped as transport, so 216 API call sites live in the app. D555 §3 already says these
share the playing code, and quotes your worry about independent code paths.
**Corrected:** a framework-free `playback` module in the sdk owns one played file's session
(asking, reports, retry rule, stalls, up-next, track choice, captions by device capability).
The three become thin views. Risk: the Chromecast's old Chromium, checked on the device.
Items 6 and 9 below fold into this.

### 3. Who paused, and why, is guessed from the video element (web) — L
No controller holds what playback should do. The code reads `.paused` (57 sites) and attributes
each pause by timed "own move" marks. The audit lists eight fixes of the same ambiguity
(a loading video reads as paused; the start gate's pause taken for a person's; and so on).
**Corrected:** one controller holding wanted state, its cause (person, gate, load, remote,
end) and position; only it drives the element. High risk: it touches follow/lead, the start
gate and casting. Best done after item 2, on the same module.

### 4. A node's work is recorded in four places (server) — L
The queue's row, the nodes' attempts, the chunk run tracker and several grace timers tuned
against one another. The 2026-11-23 queue audit found "the queue cannot tell that its record
wrote nothing" and was answered with another backstop sweep. 45 fix commits touch chunks.
**Corrected:** the queue row is the one record of who holds a job; an attempt is written in
the hand-out's transaction; the in-memory views derive from it; the timers become one lease.
Risk: the hot path of play-driven work. The agent did not read the queue's storage in depth,
so this one wants a design pass before a build.

### 5. Does the core or the node schedule a disk? (server) — a decision, then L or S — *checked*
D329 §3 says "The core's window, bump and quick pass go". They did not, and D582 §3
(2026-11-29) builds on the core's bump "as before" without amending D329. So either D329 §3
is still the aim and unfinished, or D582 reversed it and D329 needs the amendment. I need
your word on which; the second costs a paragraph.

### 6. Where a film starts is decided at several entries (web) — S to M
A missing position falls through to "resume". Two fixes on 2026-12-04 added `atMs: 0` by hand.
**Corrected:** every entry states a start cause (resume, from the start, cast over, session,
external) and one resolver turns it into a position; the type makes omission impossible.

### 7. Hooks where nil means silent (server) — M
About 37 setters; one nobody sets fails silently. Most are asks or wakes, which D621 keeps.
**Corrected:** required collaborators go into constructors; optional ones take an explicit
no-op; an architecture test forbids wiring outside assembly. Risk: the construction cycles
the setters hide.

### 8. The hub picks its unlock by hand (server) — M
48 lock sites; 11 end by telling listeners, 37 do not, chosen method by method.
**Corrected:** each change returns its effects and one wrapper applies them after the unlock.
Mechanical. It pairs with item 1 and with splitting casts out of the hub (6,600 lines, 68
invariants, one mutex).

### 9. Rules copied by hand between Go and TypeScript, and between app and receiver — S — *checked*
The credits rule is a "twin" in both languages with no shared vectors; one side was fixed
without the other being made to fail. **Corrected:** shared golden vectors as the key code
has, or the server sends the answer.

### 10. Two sockets per device, two reconnect loops, lifetimes tied to React mounts — M
Seen from both sides. Order between the two sockets is not guaranteed and casts cross both.
Fixes include "a signed-in guest joins in one connection, not three".
**Corrected:** one connection manager outside React, one reconnecting channel, one outbox.

### 11. Focus: a helper exists and 36 direct `.focus()` calls go round it (web) — M — *checked*
About 84 fix subjects mention focus, the ring or Back. **Corrected:** one focus call, and a
lint rule refusing `.focus()` elsewhere. TV checks are on the device.

### 12. State on the page has four homes and no rule (web) — M — *checked*
39 hand-written listener sets, 86 contexts (nine for guest mode), 94 module-level variables.
**Corrected:** one store helper, a written rule for which lifetime lives where, one role
object for a guest.

### 13. Smaller, each real
- **The play log is not append-only as its doc says** (*checked*): events are deleted with a
  purged file and re-keyed when a file is replaced. Key events by item, or reword D81. M.
- **Five "reload once" guards and eight per-minor branches** for loader and client skew. One
  helper, capabilities agreed once at start, a minimum loader version. M.
- **Policy in API handlers and `cmd/`** (cast compensation, the casts-gone sweep). It makes
  295 of 311 API tests reach everything. Largely goes with item 1. M.
- **Cast credentials echoed by the client in a header.** The hand-over minting is fixed; the
  bag of credentials the page carries remains. M; the agent only skimmed the server side.
- **Configuration has three homes**; D200 says TOML holds only what precedes the database. M.
- **One-release aliases still present** (D425 §3 said "goes next batch"). S. Whether the web
  still calls the old paths I have not checked.

## Right choices that have outgrown their shape
- `api`: 110 files, a `Dependencies` of 47 fields. Split by route group.
- The 800-line cap with a flat directory of about 1,100 web files: 12 files sit at the cap and
  splits follow the lint, not a seam. Folders by feature.
- About 15 real-clock loops in `cmd/orpheum`; the web has no injected clock at all (179
  timers, 131 test files on fake timers, several "waits hold under load" test commits).
- The WebRTC transport is HTTP rebuilt over SCTP (5,300 lines, 46 fixes). It works; it should
  be owned as a protocol stack: its own package, a state diagram, fuzz and golden tests.
- Documents: the architecture map dates from 2026-10-04 and still calls the receiver a stub
  (*checked*); the web README is 1,410 lines and does not list D555; D325's push exceptions
  are stated nowhere near it.

## What I recommend
1. **Decide item 1 now**, because an agent is building beside it. My recommendation: let step 2
   land (it is correct and small beside the rest), then design "the hub owns the cast" as its
   own decision, with casts split out of the hub and the hub's effects wrapper (item 8) in
   the same piece of work.
2. **Answer item 5** (D329 against D582). It is a question, not a build.
3. **Then item 2, with 6 and 9 inside it, then item 3.** They are the largest source of
   repeated fixes on the web and every cast or guest feature pays for them.
4. **Item 4 wants a design pass first**; I would not build from the audit's sketch.
5. **The small ones** (9, the aliases, the documents, D81's wording) can go to an agent at any
   time without touching the rest.
6. **Audit what was left out** before treating this as whole: `library` and `identify` are the
   two largest domain packages and neither was read.

None of this should hold the release you are waiting on Trakt for, except by your choice.

## Corrections (2026-12-05, after an independent check: [plans-vs-reality-2026-12-05.md](plans-vs-reality-2026-12-05.md))

- **Item 5 is wrong as written.** There are not two schedulers. Production runs one design (D240,
  D255, D324, extended by D572 to D582). D329 is decided but built only as a bench and a disk
  decider the node does not use; its phases 2 to 9 are not started. Mending the documents is not "a
  paragraph": the question is whether D329 is still the aim.
- **Item 2, "the sdk was scoped as transport", is wrong.** The sdk and the player already hold
  shared domain code (Watch Together's client, the start gate, Up next's rules, reports, stalls),
  and the cast receiver uses both. The finding that stands: three assemblies of playback, two
  `sendReport`, 216 call sites in the app. The mend is to move the assembly into the shared
  packages that exist, not to draw a new boundary.
- **Item 1:** the live registry keeping the hand-off is what D555 §2 decided, not a leftover. A
  single owner needs a decision amending D555 §2.
- Counts the checker got differently: `.paused` 59 sites, `.focus(` 39, contexts 88. The 37
  nil-silent setters were not reproduced (65 exported setters, not all hooks).
