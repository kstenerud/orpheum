# Plan: casts in the device's own session, and Watch Together as opening it

Where it stands: [status.md](../../status.md), row `own-session-casts`.

Agreed by the owner, 2026-12-24, and recorded as D841 and D842. It builds D771's steps 2 and 3 as
one batch, with the part of step 4 that a join needs.

Depends on: D829 (each device's own session, built).

Blocks: D771's step 4, the rest of the suspended session.

Source: the proposal in
[`design/research/session-model-2026-12-21.md`](../research/session-model-2026-12-21.md), and a
reading of the code on 2026-12-24 (a plan agent's). Line numbers are from that day.

## 1. A cast's receiver attaches to the casting device's own session

- `casting` records `senderDevice`. Its `isOwn` flag (the cast's session of one) goes: a cast is home
  when its session is its sender device's own.
- `OpenCast` takes the sender's device id (`api/casts.go` passes `principal.DeviceID`; a sign-in with
  none is already refused there). A guest by link keeps `castIntoPart`, so its cast stays in the Watch
  Together part.
- Otherwise it finds or opens `ownSessionOf(person, senderDevice)` and adds the cast's credentials to
  that session's host member.
- **Goes:** `castAlone`, `openAlone`, the session's `isCast`, and its checks in `lifetimes.go`,
  `leader.go` and `playback.go`. `relayToOwnPlayers` relies on the receiver's playing role.
- **The casting tab is the cast's remote,** a panel, as today. Its Play page does not contend as a
  video player.
- `CastReady` takes the film off the session only while no other player of it plays the film.
  Otherwise the receiver just stands ready.
- **A cast's end** takes the cast out (`letCastGo`), and the own session lives on.

## 2. Start opens the own session; End closes it

**Start** (`own_open.go`):
- `Hub.Open` with a device id finds or opens the device's own session and sets `isOpen`. It adds
  Start's host credential beside the tabs' own credential, which stays valid.
- `isParty()` becomes "no own device, or open". Links, `placesOf`, `Mine` and the parts told follow
  from that.
- Guests reach the session by its unchanged id.
- **One open session per person** (D842 §1): Start on device B closes any open session of A's, and A
  plays on alone. Host here on B admits B into A's open session and moves nothing.

**End** (`own_close.go`) closes rather than ends:
- every member who is not the host's person is removed, sent `ended`/`hostEnded`, and their
  credentials refused;
- their casts are released;
- every link and invite is voided, and `isOpen` is cleared;
- the parts are told;
- the host's credentials, devices and casts are untouched.

`endSession` stays for parties and idle ends. An architecture test, to be written, holds
`own_close.go` to never calling it.

The receiver learns it is now in Watch Together, or no longer, through `Live.PartChanged`. Its hand
carries `IsPart` and `IsHost` (from `isOpen`), and the receivers apply them on a hand to the same
session with no reconnect.

## 3. Joining another's session takes the device and its cast along

- `Join` takes the device id. An open own session of that device is closed first, on the person's
  confirmation (D771 §9).
- `castsGoAlong(deviceID, into)` replaces `castsIntoPart(userID)`. It moves only the casts sent from
  that device, with the session's film put on (`castsFollowIn` shrinks to that).
- Leave, eject and the joined session's end call `castsComeHome(deviceID)`, which replaces
  `moveCastAlone`. The cast goes back into its sender's own session, and the hand gives the receiver
  that session's credential.
- The receiver's `join`/`moveOn` reconnects stay, now for join and leave only.
- **Suspension, minimal** (D842 §2): the own session is marked suspended while its device is in
  another's. It is not ended idle and not handed to tabs. Leaving clears the mark. The film shown
  paused on return is step 4's.

## 4. Hold paused and idle end (D841 §2)

- `leaderGone` holds the session paused only when no contender is left. A receiver contends, so a
  cast plays on as its tab goes.
- `EndStale` touches an own session while any device of any role is attached.

## 5. D840 once the session is open (D841 §3)

- The together welcome and roster carry `isOpen`, and the SDK's snapshot keeps it.
- `#isAloneInOwnSession` also asks `isOpen !== true`, so the device's other tabs in the opened session
  have D630 again.

## 6. What goes

| Goes | Stays, smaller |
| --- | --- |
| `openAlone`, `castAlone`, `isCast`, `letMovedGo`, `moveCastAlone` (replaced by `castsComeHome`) | `moveIntoPart`'s core, as `castsGoAlong` |
| | `castsFollowIn`'s putting the film on |
| | The receiver's `join`/`moveOn` |
| `handed`'s `anchor` and `leave` | `handed`'s `follow`, and `castsMoveAlong` |

The tests of what goes are deleted or rewritten, each with a test of what replaces it, and each
commit names them in `Test-Weakened:` (the owner, 2026-12-24).

## 7. Commits

1. A cast records the device it was sent from, and a session carries `isOpen` (no behaviour change).
2. Start opens the device's own session (and D842 §1).
3. End closes an own session, and the host's devices play on.
4. The roster says whether a session is open, and D840 follows it.
5. A cast plays in its sender device's own session (VQ: a Chromecast cast from a phone plays, pauses
   and seeks from its remote, through Start and End).
6. Hold paused and idle end.
7. Join takes the device and its cast, and an open own session closes first (VQ: the Chromecast
   follows its phone into a joined session and back).
8. ~~`castMoved` and its tracking go.~~ They stay (§8).
9. `doc.go` invariants and READMEs.

`make spot` runs at each commit, and `make check-pr` once at the end, before the staging walk.

## 8. Where it stands

- Commits 1–3, as one: Start opens the device's own session and End closes it, server side (`own_open.go`,
  `own_close.go`). A credential Start or Host here gives is marked `opened`, and closing takes those back,
  each device that came by one told `hostEnded`, so the web's hosting page falls back to the device's
  own session unchanged. A page with no registered device still gets a new session. `senderDevice` waits
  for commit 5, which first uses it.
- Commit 4: the together welcome and roster carry `isOpen` (the session's `isParty`), the SDK's
  snapshot keeps it, and D840's lone pause asks it, so a device's own session opened by Start is
  Watch Together's again.
- Commit 5: a cast plays in its sender device's own session (`castHome`, `cast_home.go`); a page
  with no registered device and no part is refused it (`ErrNoOwnDevice`). A cast's end lets its
  devices go and the session lives on; a cast leaving a part moves home (`moveCastHome`). Three things
  follow, folded in: `IsPart` follows `isParty`, so a home opened by Start is a part; `castsMoveAlong`
  takes home casts too, as an opened home's guests may put a film on; and a receiver's going holds a
  home cast paused, as any session's last player (commit 6's hold, in part). VQ557 is the device
  check.
- Commit 6: nothing left to build. `leaderGone` already held a session only with no contender, and
  commit 5's dropping `isCast` made a home cast's receiver one; `EndStale`'s attached rule came with
  commit 5. A test pins it: the device's player going, the cast plays on, and with every player gone
  the home is held paused.
- Commit 7: `Join` and `GuestHere` take the device joining (`member.fromDevice`), and a join takes
  along only that device's casts at home (`castsGoAlong`); a cast's part is the one its sender
  device takes part in (`partOfCast`), the held membership first, as before. The suspension is
  minimal and records nothing: an own session is suspended while another session holds a member
  from its device, so `OpenOwn` refuses it (`ErrOwnSuspended`, the live socket hands nothing) and
  `EndStale` keeps it; every way a part ends clears it. A party opened from no device (the API with
  no registered device, and the tests' stage) still takes its host's casts by person. VQ558.
- D842 §1's Host here, after commit 7, admitted the asking device beside the others; D867 §7
  replaced it: into a device's own session opened, `HostHere` moves the session to the asking device
  (`hostOwnHere`, `own_host_here.go`), whose own session it is from then on. The device it was on is
  cut off, told where it moved, and holds no own session until one is opened anew; the guests are
  told the host moved. A cast to an Orpheum receiver of the host's account follows, sent from the
  asking device now; any other ends, and the asking device's casts at home come along, as at a
  join. A party from no device still moves by `partHere`.
- D771 §9's close before a join was already built, by D372 §8's question: an own session opened is
  one its person hosts, so a join from any device of theirs is refused `inAnotherSession` (`IsHost`)
  until they say to leave it, and leaving it closes it (`hostEnds`, `closeOwn`); the device's own is
  then suspended. `TestOwn_AJoinFromAnOpenOwnSessionClosesItFirst` pins it. The question's words (D822 §7) said
  the session "ends for everyone in it"; they now say it closes and the guests are removed, as D771 §9
  has them (the owner, 2026-12-24: "Go ahead and change the wording").
- Commit 8: not built, for the owner. §6 has `castMoved` and its tracking go, but a join and a leave
  still move a cast between sessions (commit 7's `castsGoAlong`, and `moveCastHome` as a part
  ends), and `castMoved` is the one thing that tells its receiver and its remote to read their cast
  anew (`cast-receiver-session.ts`, `castee-cast-end.ts`, the receiver's `device.ts`); `OnCastMoved`
  also weighs, at a leave, whether the film is the caster's without the session. Removing them
  would leave a moved cast's devices holding a session it left. So `castMoved`, `OnCastMoved` and
  their tracking stay, for the join and the leave, the two moves left, and §6 no longer lists them
  (the owner, 2026-12-24: "Agreed").
- Commit 9: `doc.go` has an invariant for a device's one session at a time and its suspension, and
  one for End closing an own session, never ending it, pinned by
  `TestOwnClose_EndClosesItAndItsDevicePlaysOn` (an arch test reading `own_close.go` was refused by
  `check-tests-read-code`, D642, and dropped).
