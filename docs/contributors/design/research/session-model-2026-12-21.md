> **ABOUTME:** A proposal (2026-12-21) to make every directly controlled device run its own play
> session, a cast a delegate taking part in its controller's session, and Watch Together the opening of
> that session to others: what it replaces of D88 and D555, the questions it leaves, and the order
> of the build.

# One session per controlling device, casts as delegates (2026-12-21)

- **Status:** decided as [D771](../../decisions/working-notes.md#d771--each-controlling-device-runs-its-own-play-session-a-cast-is-its-delegate-and-watch-together-opens-that-session-to-others-amending-d88-d372-8-and-9-and-d555-2-and-7)
  (the owner, 2026-12-21), with the owner's answers to the questions below: a device joins another
  session only when its person makes it; a signed-in guest gets a guest by link's interface and
  leaves to wander; the host's return takes back ownership and the lead. Not built: the build comes
  after the UI revamp and its release (the owner, 2026-12-21).

## What you asked for

After two cast bugs in a day (the guest stalled while the host's cast loaded; ending Watch Together
reloaded the Chromecast and left the bar unable to pause it), you asked whether the cast's logic is
bespoke or part of the ordinary session model. You described the model you had in mind (the owner,
2026-12-21):

> Each device directly controlled by a human (browser, app) normally runs its own session. That
> device can delegate tasks to other devices (in this case casting), whereby they are indirectly
> controlled, and thus participate in the controller's session rather than their own. Any session
> they did have is suspended for the duration that they are indirectly controlled.

and earlier the same day: starting Watch Together opens the play session to others; ending it removes
everyone else and voids every invite; and a session perhaps always exists.

## What the code does now

**Shared by every player.** The Chromecast follows a session with the SDK's follower, as the Play
page and the browser receiver do (D555 §3). It joins by a membership credential and takes a device
role (D120), and the remote works its panels as any device's.

**Bespoke to casts.** A device playing alone has no Watch Together session: the Play page plays its
film directly, and only Start Watch Together calls `Hub.Open`. A cast needs something to follow, so
it gets a hidden session of one of its own (`openAlone`, D88, D555 §2). Because the person's ordinary
playback and their Watch Together session are different sessions, the cast moves between them:

- into the person's part as they start or join a session (`moveIntoPart`), telling its devices
  CastMoved and handing the receiver a new credential;
- out to a new session of one as the session ends or they leave (`moveCastAlone`, `onCastMoved`,
  `tellMovedDevices`);
- with the bookkeeping the moves need: `handed` places with `putSeq`, `anchor` and `follow`,
  `movedDevices`, `castsFollowIn`, the end reasons `castMoved` and `sessionEnded`, and guest casts
  that end with the session (`guest_cast.go`).

The code is spread over 10 files of `internal/core/together`, with about 90 references to
`isCast`, `isOwn`, `movedDevices` and `castMoved`. On the receiver, a move is a reconnect under a new
credential (`web/apps/cast-receiver/src/device.ts`, `actOn`'s `join` and `moveOn`). Both of the
day's bugs were in the moves: see the commits `fix(together): a guest plays on while the host casts
the session's film` and `fix(cast): a cast plays on, and its bar keeps it, as its Watch Together
session ends`.

## The model proposed

1. **Every directly controlled device runs its own play session.** A browser or an app, signed in
   or a guest by link, has one session from the moment it connects. What it plays is what that
   session plays. The device's session plays alone in exactly the way it does now: the device
   leads (D371), and nothing waits on anyone.
2. **A device may delegate to others, which take part in its session.** A cast is the controller
   delegating playback (the video role) to another device. The delegate joins the controller's
   session as one of its devices, under the controller's membership, and plays what that session
   plays. There is no cast session and nothing to move: whatever the controller's session does
   next, the delegate is already in it. Voice on another device (D120's panel and both roles) is
   the same mechanism with another role.
3. **A delegate's own session is suspended while it is controlled.** A browser receiver or a TV app
   playing its own film keeps that session, paused where it stood. As the delegation ends, the
   device takes its own session back: see question 3 for what it shows then.
4. **Watch Together opens the controller's session to others.** Start makes an invite link and lets
   other people's devices join, with nothing restarted and nothing moved. The host is the person
   whose device's session it is.
5. **Ending Watch Together closes it again.** Every other person's devices are removed, every link
   and invite is voided, and every membership credential given to someone else is refused from that
   moment, including one held by a guest's delegate. The host's own devices and delegates play on
   untouched.
6. **A session ends only with its device.** No person ends one. It ends when its controller has been
   gone, with nothing attached, for the idle end (D346), and its delegates are released as it
   does. "Ending" a session, in the interface, means closing Watch Together (point 5).

**Cost.** I raised the cost of every playback going through the hub. You answered that playback
needs the server anyway. That is right: the session adds one connection and a state report, beside
a playback that already reports its position, and a solo playback depends on nothing it does not
already depend on. Pre-downloaded playback will later need an offline session (the owner,
2026-12-21), and that is left for then.

## Questions the model leaves

I propose an answer for each; each is yours to decide.

1. **Several devices of one person in someone else's session.** Today one membership is the
   person's, and their phone and laptop both attach to it (D372 §8: one session per person).
   Under the model the joining device is what joins. *Proposed:* joining joins the device you join
   from, with its delegates. Another device of yours joins only if you join from it too, and it
   then plays with the group. This replaces D372 §8's one session per person with one session per
   device, which also allows two films in two rooms.
2. **A guest who wanders (D372 §9).** A signed-in guest may play another film that only they see,
   and come back to catch up. *Proposed:* while they wander, their device plays in its own session,
   which is suspended while it is in Watch Together. They stay a member of the other session. Going
   back to it suspends their own session again and catches them up. This is point 3 applied to the
   device itself.
3. **What a delegate shows when its delegation ends.** Today the receiver goes home (D385, D389).
   *Proposed:* a device whose own session was playing a film shows that film paused where it stood.
   A Chromecast, or any device with nothing of its own, goes home as now.
4. **The host's device gone while guests remain.** Today host rights are the person's, the lead
   passes to the longest-present player (D372 §1), and the session lasts until its idle end. Under
   point 6 the session is the host device's, so its end would cut the guests off as soon as that one
   device goes. *Proposed:* the host's rights stay the person's, and any device of theirs that comes
   back takes the session back. The session lasts while anyone is attached, and reaches its idle
   end only when everyone has gone, as now.
5. **A guest's cast.** A guest's right to the host's film comes from the session, so a guest's
   delegate plays only through it (D555 §7, D518). *Proposed:* as the host closes Watch Together,
   the guest's delegate is released with the guest's device. It does not carry the host's film back
   into the guest's own session. If the guest has rights to the film, they put it on again
   themselves.
6. **The session's identity across reloads.** A browser reloading a page is the same device, and
   must find its session again, as a cast's sender does now (D555 §6). *Proposed:* the session is
   keyed by the device's registered id (the live registry), so a reload, or a new connection after
   one is lost, finds it. A guest by link uses the browser's kept membership, as now.

## What the build changes

- **Goes:** `openAlone`, the cast's session of one, `moveIntoPart`, `moveCastAlone`,
  `onCastMoved`, `tellMovedDevices`, `movedDevices`, `castsFollowIn`, the `castMoved` end reason,
  the receiver's `join` and `moveOn` reconnects, and most of `handed`'s tracking. A cast becomes a
  delegate's attachment to its controller's session.
- **Stays:** the follower, the leader (D371, D372 §1–7), roles, membership credentials, D555 §4–6's
  cast states and ends, and the Play page (D555 §8–12).
- **New:** a session opened for every controlling device as it connects; Start Watch Together as
  making a link on the existing session; Watch Together ended as removal and revocation rather than
  `endSession`; a delegate's suspended session (point 3).

**Order, each step leaving main shippable:**

1. Every controlling device opens its session as it connects, and the Play page plays through it
   alone. Casts are unchanged. This step proves the solo path on the hub before anything depends on
   it.
2. A cast attaches its receiver to the controller's session instead of opening one of its own. The
   moves go, with their tests, replaced by tests that the cast plays on through Start, join, leave
   and end.
3. Start and end of Watch Together become open and close (points 4 and 5), with revocation tested
   against a guest's live connection and a guest's delegate.
4. Suspended sessions on browser receivers and TV apps (point 3, question 3).

Each step is a batch of its own with a staging walk; step 2 carries VQ items for the Chromecast.

## Not tried

- No code was written for this proposal. The size of each step is an estimate from reading
  `internal/core/together` and `web/apps/cast-receiver/src/device.ts`, not a measurement.
- How the native apps (decided, not built) delegate was not considered beyond their being
  controlling devices.
- AirPlay stays local to its device (D555 §3) and was not reconsidered.
- The offline session for pre-downloads was left for when it is built.
