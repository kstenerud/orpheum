> **ABOUTME:** An audit of what casting and Watch Together tell whom, how often and with what
> overlap (2026-12-31): a table of each piece, ranked findings and the D903 questions re-judged.

# Casting and Watch Together: who needs to know what (2026-12-31)

- **Status:** Research. Nothing here is built. Each recommendation needs the owner's go; the list
  move this audit assumes is D905, which the owner chose from it with the core sending the lists
  (way 1 below); this document calls it "the list move" (the track lists leave the playback report,
  and a remote gets them from the core).

What you asked: "Are we using it efficiently? Who actually needs to know what?" The answer: no, not
quite. The core passes every player's full playback report to every device in a session, and most of
what it passes no one reads. Six fixes, ranked below, remove most of it. One of them (F1) is a
correctness bug as well as a size one.

**How to read it.** **Verified** means read in the code at the line given, or measured. **Inferred**
means reasoned from the code but not run. Line numbers are at the commit "test(web): the client's
build is the built-pages tests' setup, not their first test's".

## The answer

1. **The roster carries every device's whole playback report to every device** (F1, F2, F5). Only a
   cast's remote reads one, and only its castee's. Send a device's playback only in its own person's
   cast session, or only for castees.
2. **A castee repeats its whole report every 5 s** (F4) although it changes only on a quality switch
   or a remote's choice. Liveness needs the beat, not the report.
3. **A Chromecast receiver sends each panel change twice** (F3): as a state with the playback and as a
   playback message, on the same connection.
4. **Two roster fields have no reader** (F6): `rttMs` and, outside the debug panel, `leadsBecause`.
5. **The list move removes most of the bytes and fixes D903 §6's room.** It needs a way the core does not have
   yet: no route returns a playback's lists by id (see "What the list move needs").
6. **D903 question (2) is a lost choice**, which the list move does not fix: the remote's own "already playing"
   guard drops a press. Remove it; the receivers already guard.

## Sizes (verified by computation)

Measured as compact JSON in UTF-8. The realistic shapes have plain language names and short titles.
The at-bound figure comes from the size test
`TestTogetherMessage_APlaybackAtEveryBoundFitsInOneChannelMessage`
(`internal/core/api/together_message_size_internal_test.go`), as D903's note records it.

| Report | Playback | Without the lists | A state carrying it |
| --- | ---: | ---: | ---: |
| 1 audio track, 2 subtitles | 469 B | 285 B | 595 B |
| 3 audio, 10 subtitles | 895 B | 285 B | 1,021 B |
| 4 audio, 25 subtitles | 1,478 B | 285 B | 1,604 B |
| 8 audio, 40 subtitles | 2,297 B | 285 B | 2,423 B |
| Every bound (64 + 64, longest text) | 47,034 B | about 300 B (inferred: the choices alone) | the channel's room is 49,152 B |

- A state without any playback is 114 B. With only `{playbackId, delivery, qualityKbps, linkKbps}`
  it is 206 B.
- Upstream, a castee reporting every 5 s for an hour sends about 1.1 MB with a 4 + 25 report. Without
  the playback in its state it sends about 80 KB.
- A two-member roster with two players' 3 + 10 reports is 2,261 B, and 1,041 B without the lists.
  With 4 + 25 reports it is 3,427 B against 1,041 B. That roster goes to every device of every member.
- **The cap that matters is 64 KB per data-channel message** (`rtcapi.MaxMessageBytes`,
  `internal/core/rtcapi/rtcapi.go:30`; SCTP's maximum message size is set at `rtcapi.go:424`). The
  size test counts one report. A roster can carry several.

## Who needs what

| Information | Produced by | Read by | Cadence now | Goes to | Also available from | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| Track lists (`audioTracks`, `subtitles`) | each receiver's panels, from the playback decision | the cast's remote (the 💬 menu, `target-tracks.ts`) | every castee state (5 s), every playback message, every roster change | every device in the session, and in the person's Watch Together session too (F2) | the core: the decision's `Tracks`, `AudioTracks` and `Subtitles` (`internal/core/api/playback.go:113–162`) | **Move to core** (the list move) |
| Current track and subtitle key, offsets, boost, channels, range | receiver panels | the cast's remote | as above | as above | nowhere else | **Keep. Send on change only**, and only in the cast session |
| `delivery`, `qualityKbps`, `linkKbps` | `PlaybackTold.report()` (`together-leader.ts:283–339`) | the remote's "how it plays" for its castee (`target-menus.tsx:43`) | every leader state (5 s playing) and every castee state | every device of every member (F5) | nowhere else | **Send to fewer**: castees only. **Send on change**: it changes only at a quality switch |
| `playbackId` | each playing player | the remote's choices and keeps | as above | as above | the cast's grant and play start | **Keep**, with the playback |
| `DeviceView.rttMs` | every state (`hub.go:384–412`) | no client (verified by grep); the core reads its own copy (`group.go:357–361`) | each roster | everyone | the core's own field | **Drop from the roster** |
| `DeviceView.leadsBecause` | the core | `together-debug.tsx` alone | each roster | everyone | nothing | **Keep**. It is short and the debug panel needs it |
| `castState`, `isCastee` | the castee / the core | `castee-target.ts`, `cast-state.ts`, the people UI | on change (`together-connection.ts:295–311`) | everyone | nothing | **Keep** |
| `isSendingVoice`, `isLinkPoor`, `cannotKeepUp` | each device | the voice, people and news UI | on change | everyone | nothing | **Keep**. Every member shows them |
| Position, playing, buffering | each state | the core's group; the leader's state places the group | 60 s, 5 s when leading or a castee (`together-connection.ts:67–95`) | the core | nothing | **Keep**. A castee's 5 s beat is its liveness (D555 §3) |
| `CastSending` live message: film, name, duration, poster | the core | sender UI outside the session | on cast start and change | the person's devices | partly the group (`fileId`, `filmName`, `durationMs`, poster) | **Keep** (inferred: it reaches devices not in the cast session) |
| Cast SDK namespace: guest request, ready or failed, done | sender / receiver | the other end | once per cast | one device | nothing | **Keep**. It is minimal |

## Findings, ranked by worth

### F1. A roster with two full reports can exceed the channel's room (correctness, bytes)

**Verified:**

- `roster()` puts `attached.playback` in every `DeviceView` (`internal/core/together/roster.go:31–37`).
- `broadcast` sends that roster to every device of every member (`roster.go:82–89`).
- One report at the bounds is 47,034 B (D903's note).
- The channel's room is 64 KB (`rtcapi.go:30`).
- `channelSocket.writeJSON` sends with no size check (`internal/core/api/together_socket.go:501`;
  `rtcapi/message.go:108` calls `SendText`).

**So two castees, or two receivers in one session, with large reports exceed one message.** That
happens with a guest receiver and a host's receiver (D465), or with a castee and a leader on a browser
receiver (F2). The size test checks one report, not a roster.

**Inferred:** pion refuses a message over the SCTP maximum. The write error at
`together_socket.go:417` then ends that member's connection, every time the roster is sent.

**Fix.** The list move removes the bulk. With F2 and F5 also done, a roster carries a playback only for a
person's own castee, in that person's cast session.

### F2. A browser receiver puts its whole report in the person's Watch Together session (correctness, bytes)

**Verified:** `web/apps/web/src/cast-receiver.tsx:100–145` gives `useLeadingPlayer` the led
connection, which may be the person's Watch Together session, with `readSound` and `readPicture`. So
every 5 s leader state there carries the lists, offset, channels and range. The core stores the report
(`hub.go:397`) and sends it in the roster to every guest. No guest's client reads another person's
receiver's report: the only readers are the castee readers in `castee-target.ts`, `cast-page-hooks`
and `guest-cast-page-hooks`.

This is what D434 rules out, and what the owner said on 2026-11-06 (quoted at
`internal/core/together/messages.go`, `MessagePlayback`, and `cast-receiver-sound.ts:55–62`): "It
shouldn't be watch together's business at all which TV has what offset or playback characteristics".

**Fix.** In the led session send no playback, or `delivery` alone. Send the full report only on the
cast session.

### F3. A Chromecast receiver sends each panel change twice (messages, bytes)

**Verified:** `web/apps/cast-receiver/src/device.ts:700–745` calls `workedByTheRemote(…, {cast:
together, led: together})`. `workedByTheRemote` (`web/packages/sdk/src/receiver-panels.ts:43–57`)
calls both `led.reportState()` and `cast.reportPlayback()`. So one offset step sends a state with the
whole playback and a playback message with it again, on one connection. The browser receiver passes
`cast: undefined` when the two are the same (`cast-receiver.tsx`), so it sends once.

**Fix.** Pass `led` alone when the connections are one, as the browser receiver does. A test would
count the messages one choice sends.

### F4. A castee repeats its unchanged report every 5 s (bytes upstream)

**Verified:**

- A castee's state cadence is `castReportEveryMs` (5 s; `together-connection.ts:81`, used at
  `device.ts:460`).
- Each state carries `playback` (`together-connection.ts:329–356`; `together-follow.ts:154, :191`).
- The report changes only at a quality switch (`together-leader.ts:283–339` reads the last switch) or
  a panel change.
- The core's `sendRosterIfChanged` (`roster.go:75–79`) keeps the repeat from reaching others. The
  castee's upload, the core's decode and the core's `DeepEqual` over the whole roster are paid every
  5 s regardless.

**Fix.** Send the playback by the playback message on change (`reportPlayback`, `:322–327`). Keep the
5 s state for position and liveness (D555 §3) without it. With the list move the saving shrinks to a few
hundred bytes a beat, so this ranks below F1–F3. Its gain is one path for the report, not two.

### F5. Every leader's delivery and quality go to everyone, read only for castees (bytes)

**Verified:** host and own-session players pass `delivery` and `playbackId` to `useLeadingPlayer`
(`together-host.tsx:90–98`, `together-own.tsx:73–84`). So `{playbackId, delivery, qualityKbps,
linkKbps}` rides each 5 s leader state and each roster. The only readers show it for a castee
(`target-menus.tsx:43` → "how it plays"). The guest viewer sends none (`together-viewer-following.ts:76`).

**Fix.** Send it only from a castee. Note that `ownCasteeSays` and `casteePlaybackIn`
(`castee-target.ts`) take the first device with a playback as the castee. That is safe today only
because non-castee leaders are the only others that report (inferred). With this fix it would be safe
by construction.

### F6. Roster fields with no reader (bytes, complexity)

**Verified by grep of `web/`, excluding tests and the gallery:**

- `DeviceView.rttMs` has no reader. The SDK uses its own `minimumRttMs`, and the core uses its own
  field for placement (`group.go:357–361`). Drop it from the roster.
- `leadsBecause` is read only by `together-debug.tsx`. Keep it.

### F7. The remote's duplicate "already playing" guard (correctness)

**Verified:**

- `target-tracks.ts` (`casteeTracksOf`) sends a choice only when it differs from the last report.
- The receivers already do nothing for the track playing: the web receiver at `picture-panel.ts:61–69`,
  and the cast receiver's panels too (D903 §3).
- The two guards differ when a report lags. That gap is question (2) below.

### F8. Overlap of `CastSending` with the group (minor)

`CastSending` (`web/packages/sdk/src/live-messages.ts:68–87`) repeats the group's film, name,
duration and poster. It reaches devices outside the cast session (inferred), so it is not a duplicate
path. Keep it.

## What the list move needs

**Verified:** there is no route that returns a playback's lists. The routes are `POST /playback`,
`PUT /playback/{token}/wants`, `DELETE /playback/{token}`, `POST /playback/{token}/report` and
`POST /together/playback` (`internal/core/api/playback.go`). A sender's remote has the lists from its
own play start. A guest receiver's remote (D465) has no decision of its own.

Two ways, for the owner:

1. **The core keeps the lists once per playback and sends them on the cast session once**, keyed by
   `playbackId`. This is a new message or a group field, sent when the playback starts.
2. **A `GET` of a playback's tracks by id**, which the remote calls when the report's `playbackId`
   changes.

Either way:

- **The audio list must be the receiver's:** only tracks with a ladder rendition
  (`web/apps/cast-receiver/src/sound-panel.ts:120–128`). The core knows the ladder from the decision's
  `Tracks`, so it can filter the same way.
- **Subtitles with no key stay out** (D903 §2).
- **The labels move to the remote, in the viewer's language.** D903 §6 then costs nothing in the
  report's room.

## The D903 questions, re-judged

These are the questions left after D903 was built.

**(1) `PlayerMenus`' optional `tracks`.** `player-menus.tsx:63–68` falls back to `useHereTracks()`
when no `tracks` are given. Only `target-menus.tsx:53` passes them. **Recommend: make `tracks`
required, and have each caller pass its target's.** That leaves one way (rule 11). The list move does not change
this, but it does remove the castee's special mapping, so every target's tracks come from one shape.

**(2) The remote's guard loses a press (verified by reading).** The person chooses track A while the
report still says B. The receiver starts A. The person chooses B again before the report shows A: the
guard compares with the report's B and sends nothing. The receiver ends on A, and `useKeptOnceShown`
(`cast-remote-keep.ts`) keeps A, so the last press is lost. The list move does not fix this, since the current
track still comes from the report.

**Recommend: remove the remote-side guard and always send.** The receivers already do nothing for the
track playing, which keeps D903 §3. `useKeptOnceShown` then holds the latest choice. A test: choose A,
then B, before a report moves, and expect two sends.

**(3) `"keyboard"` in `SoundAskedBy`** (`web/packages/player/src/hls.ts:37`). No track choice passes
it. The keyboard calls in `player-commands.ts:221, :283` use `SoundChangeCause`, a different type.
**Recommend: drop it until a key chooses a track.** Unchanged by the list move.

**(5) The subtitle Off row's `"off"` key** (`subtitles-hooks.ts:23`). This is a menu row's key, not
the wire's: Off is `""` on the wire. Track keys are always `f<n>` or `s<n>`
(`packages/sdk/src/subtitle-track.ts:19–30`), so the two cannot collide. **Keep it.** Unchanged by
the list move.

**(6) `useSubtitlesWorkedByARemote`'s mapping** (`subtitle-choice.ts:169–188`) nearly duplicates
`hereSubtitlesOf` (`target-tracks.ts`), and exists only to put the list in the receiver's report.
**Recommend: delete it with the list move's change rather than merge it now.** When the list leaves the report,
the mapping has no use.

## Recommended order

1. **The list move, with F1 and F2:** the lists leave the report, and the full report stays on the cast
   session. Add a size test of a roster with two castees.
2. **F3**, one send per panel change, and **question (2)**, the lost press. Both are small, each with
   its revert-red test.
3. **F4, F5 and F6** together, as one "the roster says only what someone reads" change.
4. **Questions (1), (3) and (6)** fold into the above. Question (5) stays as it is.
