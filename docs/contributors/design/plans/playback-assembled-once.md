> **ABOUTME:** The build plan for D636 §1: the Play page, the Watch Together guest's page and the
> Google Cast receiver assemble one played file's playback from one module. Read before moving
> any of their playback code.

# Playback Assembled Once

- **Status:** PARTLY SPECIFIED — 2026-12-07. Mapped from the code on that day; §4 and §5 wait on
  the owner, and no phase starts before the owner's go
  ([D636](../../decisions/working-notes.md) Consequences).
- **Depends on:** —
- **Decisions:** [D636](../../decisions/working-notes.md) §1 (this batch), §2 to §4 (later
  batches it leaves room for); [D555](../../decisions/working-notes.md) §3 (the castee is the
  ordinary player, sharing the Play page's playing code).

The audit of 2026-12-05 (item 2, with its corrections) said playback is assembled three times.
This plan checked each lead against the code; §1 says what held.

## 1. What exists

**There are four assemblies, not three, and the browser receiver is not one of them.** A browser
receiving a cast is the Play page: `play.tsx` `PlayerView` renders `FilmPlayer` and
`usePlayState` as for a person alone, and adds `PlaysAlong` / `CastReceiver`
(`cast-receiver.tsx`) for the cast's session and its ends. The four:

- **P, the Play page** (a person alone, a session's host, a browser receiver):
  `apps/web/src/play.tsx`, `watching.ts`, `play-state.ts`, `film-player.tsx`,
  `ladder-playback.ts`.
- **W, the web guest's page** (a Watch Together guest by link): `together-viewer.tsx`,
  `together-playback.ts`. It shares `FilmPlayer` and `startPlayReports` with P and wraps them
  differently.
- **C, the Google Cast receiver's regular cast:** `apps/cast-receiver/src/device.ts`
  `CastDevice`, `play-reports.ts`.
- **G, the Google Cast receiver's guest part:** `apps/cast-receiver/src/guest-part.ts`
  `GuestPart`.

Paths below drop `web/apps/web/src/` (P, W) and `web/apps/cast-receiver/src/` (C, G).

| Job | P | W | C | G |
| --- | --- | --- | --- | --- |
| Ask for a playback | `watching.ts` `requestPlayback` over sdk `requestPlayback`, adding data caps (D493), late Web Audio (D436), the start window (D633), `pageStarts`, `preferredDelivery` | `together-playback.ts` `useGroupFilmDecision` → sdk `requestTogetherPlayback` | `device.ts` `CastDevice.ask` → sdk `requestPlayback` (file, item, formats, cause only) | `GuestPart` → sdk `requestTogetherPlayback` |
| Direct / own picture / ladder | `film-player.tsx` `PlayedFilm`: `DirectFilm` or `ChunkedFilm` | same `FilmPlayer` | always the ladder: `receiverFormats` asks with no container | same as C |
| Attach | `<video src>` (`Stage`) or `ladder-playback.ts` `useChunkedPlayback` → player `playChunked` | same as P | `CastDevice.load` → `playChunked` | `GuestPart` → `playChunked` |
| Start gate | `film-player.tsx` `useStartsWithEnoughAhead` (sdk `startGateOf`); a session's follower | sdk `followGroup` (its gate) | sdk `followGroup` | sdk `followGroup` |
| Start place | `router.ts` `PlayStart`, `start-window.ts` `startWindowOf` (D633) | the group's (`together-start.ts`) | `atMs ?? decision.resumePositionMs` | the group's position |
| Play reports | `play-state.ts` `usePlayState` → `startReporting` → `startPlayReports`, `sendReport` | `play-state.ts` `useViewerReports` → `startPlayReports`, `sendReport` | `play-reports.ts` `reportPlaying`, its own `sendReport` | missing |
| Report numbers | `reportSeqCounter`, kept per token across remounts | same | a counter per `reportPlaying` call | — |
| Server's answer: `stop` | `startReporting` pauses, `onStopped` | ignored, by design (doc comment of `useViewerReports`) | ignored: `sendReport` returns nothing | — |
| Server's answer: `lowerQuality` | `MovingDown` (`moving-down.ts`) → `useMoveToLowerQuality` | `MovingDown` → `onLowerQuality`; on a ladder `staysOnTheLadder` | ignored, but see §1.2: never sent | — |
| Stalls | `watchForReport`: player `watchStalls`, standstills, picture freezes, unplayable | same | `reportStalls`: `watchStalls` alone | missing |
| What else a report carries | steadiness, link spread, link notes, frames, link speed, page contexts, decision times, flush on hide | same minus page leave reopen | frames and link notes only | — |
| Refused for good | `reopen.ts` `mayPass` (by problem code) → `ReportRefused` | same | `isRefusedForGood` (by HTTP status) | — |
| Playback lost (server restart) | `watchForLoss` → `onPlaybackGone`, reopened by `play-start-timing.ts` `askUntilAnswered` | missing (UNVERIFIED that nothing else re-asks) | missing | missing |
| Interest (`PUT /playback/{token}/wants`, D309) | `interest.ts` `sayInterestOf` | missing | missing | missing |
| Let go of the playback | `startReporting` stop → `leavePlayback("left")`; `Watching` "replaced" | none (a guest lets go of nothing) | `reportPlaying` stop → sdk `leavePlayback` | none, as W |
| Give-up paths | `whenCopyGivenUp` (own picture, own sound) → `onCopyGivenUp` asks again | none found | none (always on the ladder, so no own picture) | none |
| Sound | `ladder-sound.ts`, `SoundPanelContext` | `together-guest-tracks.tsx`, `ownTrackPlaying` | `sound-panel.ts` `ReceiverSoundPanel` | range alone (`rangeAlone`) |
| Subtitles, captions | `subtitles.tsx`, player `page-caption`, `fullscreen-captions` | `GuestsTracks` | `picture-panel.ts` `ReceiverPicturePanel`, WebVTT by `drawPageCaption` | missing |
| Up next | `up-next.tsx`; sdk `up-next-lead`, `NextWarmUp` in `Watching` | `up-next.tsx` where the link gives it | `up-next.ts` `UpNextCard`; sdk `NextWarmUp`, `playOnWarmUp` | missing |
| Film's end | `up-next.tsx` `LeavesAtTheEnd`; receiving: `cast-receiver.tsx` `readyForTheNext` (`POST /me/casts/{id}/play`) | the group's | `CastDevice.waitsReadyAtTheEnd`, its own `POST /me/casts/{id}/play` | the group's |
| Errors shown | `playbackFailureText`, `usePlaybackFailure`, `StatusNote` (catalogue) | same | a log line (`note`), `reportPlayerFailed` | same as C |
| Logging | sdk `reportFailure`, `decision-times.ts`, corner notes | same | `log.ts` notes on screen on request, `failure-reports.ts` | same as C |

### 1.1 What is duplicated

Counted on 2026-12-07:

- **Two report senders**: `play-state.ts` `sendReport` and `play-reports.ts` `sendReport`, each
  with its own copy of `bodyOf`.
- **Two report assemblies**: `startPlayReports` (P, W) and `reportPlaying` (C), the second a
  subset of the first.
- **Two rules for "refused for good"** of a report: `mayPass` and `isRefusedForGood(status)`.
  The audit's third copy is `sdk/src/rtc-reopen.ts` `isRefusedForGood`, which judges a WebRTC
  offer, not a report: a different question, not a duplicate.
- **Two callers of each cast route** the receiver needs: `device.ts` and `cast.ts` both
  `POST /me/casts/{id}/play` and `/accept`.
- **Two hand copies of catalogue strings**: `up-next.ts` `placeWords` ("Episode", "Season") and
  `picture-panel.ts` (play.subtitles.*).
- **Three track choosers**: `ladder-sound.ts`, `sound-panel.ts`, the guest's tracks.
- **Two asks for a playback beside the shared one**: `watching.ts` `requestPlayback` wraps sdk
  `requestPlayback` with five additions C does not send.

Already shared, as the audit's correction said: sdk `requestPlayback`,
`requestTogetherPlayback`, `leavePlayback`, `startGateOf`, `followGroup`, `NextWarmUp`,
`playOnWarmUp`, `isNearItsEnd` (with shared vectors, `up-next-lead.test.ts`); player
`PlayReporter`, `watchStalls`, `playChunked`, `drawPageCaption`.

### 1.2 Differences in behaviour, and what each is

1. **C never moves to a lower quality, and need not.** The core offers a lower quality only to
   a playback off the ladder (`internal/core/playback/report.go` `offerFor` returns none when
   `playback.isOnLadder`), and C always plays on the ladder. **The audit's headline finding is
   wrong in effect**: the receiver ignores an answer it is never given. The README's "does not
   yet move to the lower quality" is stale. Decision, not bug.
2. **C ignores the admin's stop.** P pauses and says the message; a stopped Chromecast plays on.
   Bug, I believe: nothing records a choice to exempt a cast.
3. **W ignores the admin's stop.** Its doc comment says so on purpose. Decision.
4. **W reports stalls after its player failed** (`hasFailed: () => false`), where D533 §3 says a
   page that failed reports none. Bug.
5. **C's reports lack** steadiness, link spread, link speed, standstills, picture freezes and
   unplayable qualities; the core remembers link speed for the next start (D257, cited in
   `report.go` `rememberReported`), so a Chromecast's next start learns nothing from its last.
   Bug by omission, I believe.
6. **G sends no play reports, no stall reports and shows no subtitles**, as the receiver README
   says ("part E2"). Unfinished, not decided. Its subtitles are built in phase 4 (B4).
7. **C, W and G never reopen a playback the server lost.** P does. Bug for C at least: after a
   core restart its reports are refused for good and its chunks fail. UNVERIFIED on a device.
8. **Only P tells the core its interest** (D309). A receiver's runs are stopped only by its
   leave or the idle drop. Bug by omission, I believe; ask (§4 B6).
9. **C asks with no start window, data cap or late-sound flag.** The start window is D633's for
   "a person's start"; whether a cast's first film is one is the owner's (§5 Q5).
10. **C numbers reports from 1 per `reportPlaying` call; P per token across remounts.** Harmless
    while every load takes a new token (it does today); a hazard once one session holds a
    playback across re-attachment.
11. **Refused for good differs at the edge**: C gives up on any 4xx but 408 and 429; P on any
    problem whose code is not in `passingRefusalCodes`, and passes a `mediaUnreachable` with
    reason `nodeAway`. Which status that problem carries is UNVERIFIED; if a 4xx, C gives up
    where P waits. Bug in C if so.

**The 216 API call sites** (210 in 95 files by this plan's count) are almost all outside
playback: the playback routes are called from five places. The count does not measure this
batch, and it does not shrink by it.

## 2. The target

**One framework-free `PlaybackSession` in `packages/player` owns one played file's session**,
from the ask to the leave. It lives in the player, not the sdk: the sdk may not import the player
or React (`sdk-not-to-react-or-player`, `web/.dependency-cruiser.cjs`), and the session attaches
`playChunked`. Rules that need no player (the report sender, the refusal rule, the move-down rule)
go to the sdk, where the session and any future caller use them.

```ts
/** How the file is asked for: a person's own playback, or a session's film by a membership. */
type PlaybackAsk =
  | { kind: "own"; fileId: number; itemId?: number; cause: StartCause; startsAtMs?: number;
      extras?: OwnAskExtras } // data caps, late sound, start window: the web's today
  | { kind: "group"; credential: string; start: ViewersStartAsked; sound?: SoundChoice };

interface PlaybackSessionOptions {
  api: Api; // the connection is given, never opened (D636 §2's seam)
  video: HTMLVideoElement;
  ask: PlaybackAsk;
  formats: PlayableFormats;
  media: { authorization?: string; fetch?: typeof fetch; headers?: Record<string, string> };
  /** Extra report fields only the web page has (decision times, page contexts). */
  reportContexts?: ReportContexts;
  /** Whether a lost playback is asked for again, and the admin's stop obeyed: §4 settles each. */
  rules: { reopensWhenGone: boolean; obeysStop: boolean; sendsInterest: boolean;
           letsGoAtEnd: boolean };
  nowMs: () => number;
  note: (line: string) => void;
}

type PlaybackState =
  | { phase: "asking" }
  | { phase: "playing"; decision: PlaybackDecision; delivery: "direct" | "converted";
      movedDown?: LadderOffer }
  | { phase: "reopening"; at: ReopenAt }
  | { phase: "stopped"; message: string } // the admin's stop
  | { phase: "refused"; cause: unknown }
  | { phase: "failed"; failure: PlaybackFailure; said?: string };

interface PlaybackSession {
  readonly state: PlaybackState;
  subscribe(listener: (state: PlaybackState) => void): () => void;
  chooseSound(choice: SoundChoice): void; // asks again where the choice needs it (D598 §3)
  chooseSubtitles(choice: SubtitleChoice): void;
  warmNext(next: { fileId: number; itemId?: number }): void;
  reportNow(): void;
  end(leftFor: LeftFor): void;
}
```

**What the session tells the view is state, not words.** Failure, stop and refusal come as
values; each view says them in its own words from the catalogue (§5 Q2 for the receiver).

**What stays in each view.** P: layout, overlay, menus, AirPlay (D523), `PlaysAlong` and the
cast's ends, the Up next card. W: the guest's shell and rights (D555 §10). C and G: CAF, the
idle close, the remote's panels protocol (sdk `receiver-panels.ts`), the cast's session and
hand-offs (`CastDevice.actOn`), the on-screen log. All: following the group (sdk `followGroup`
stays the follower; the session plays what it is told).

**What the session must not own yet, and the seam left for each:**

- **The connection** (D636 §2): the session takes `api` and `fetch`; it opens no socket and
  keeps no outbox. The manager later hands the same two.
- **Who paused and why** (D636 §3): the session never calls `play()` or `pause()` for a person
  or a group; the start gate and `followGroup` keep doing so. It reports the video's events as
  today. Its one pause, the admin's stop, is a state the view acts on, so the controller can
  take it over.
- **A cast's ownership** (D636 §4): the session knows no cast. A view ends it with a `LeftFor`
  that the cast's code chose.

## 3. Phases

Each phase lands alone on main with the gate green. "Red-on-revert" names the test that fails
when the phase is reverted; `Refactor-Only` phases carry characterisation tests written first,
which pass before and after. Device walks use the lead's devices (orpheum-ops `machines.md`,
"Devices for testing"): the Chromecast (3rd generation, Chromium 90; cast from the Pixel's
Chrome, read its reports in staging's log), the Pixel 3a, the Fire TV stick .150, the iPhone 11
Pro Max.

**The Chromecast's limits.** The receiver builds with `target: "chrome90"`
(`apps/cast-receiver/vite.config.ts`): syntax is lowered, methods are not. `old-engine.ts` fills
`at`, `findLast`, `findLastIndex`, `toSorted` and `AbortSignal.timeout`; its comment says a
missing method "is found by the build's scan", and no such scan was found in `scripts/`, the
`Makefile` or `web/` (UNVERIFIED that one exists). Every phase that moves code into the receiver
bundle risks a method Chromium 90 lacks; §5 Q3 asks for the guard.

### Phase 0. Characterisation tests — S — `Refactor-Only`

- **What:** tests that pin each assembly's report traffic today, with one fake `Api`: what P, W
  and C send for start, pause, seek, stall, end and leave; what each does with a `stop`, a
  `lowerQuality`, a 404 `playbackGone`, a 503 `migrating`, and a `mediaUnreachable`/`nodeAway`.
  The differences in §1.2 become named expectations, so a later phase that changes one changes a
  line in a test on purpose.
- **Covered today:** `play-state.test.ts`, `play-state-video-events.test.ts`,
  `together-viewer-reports.test.tsx`, `play-reports.test.ts`, `device-leave.test.ts`,
  `reopen.test.ts`, `moving-down.test.ts`.
- **Missing:** C against a `stop` and a `playbackGone`; W against a failed player's stall; the
  refusal edge of §1.2 item 11.
- **Walk:** none.
- **Could go wrong:** the tests pin bugs as behaviour; each such expectation says "§1.2 item n,
  awaiting §4" in its name.

### Phase 1. One report sender, in the sdk — S — first into the Chromecast

- **What moves:** `play-state.ts` `sendReport`, `bodyOf`, `answerOf`, `reportSeqCounter`;
  `reopen.ts` `mayPass` and `passingRefusalCodes` into `packages/sdk` (`playback-report.ts`).
  C's `sendReport` and `isRefusedForGood` go; C calls the sdk's and drops its answer, as today.
- **Why first:** the smallest change that puts shared playback code new to the receiver into the
  Chromium 90 bundle, proven on the device before anything larger.
- **Red-on-revert:** the §1.2 item 11 edge, if the status proves a 4xx: C keeps reporting through
  a `nodeAway`. Otherwise `Refactor-Only`.
- **Walk:** Chromecast: a cast plays, staging's log shows its reports, numbered and accepted.
- **Could go wrong:** `ApiProblem` decoding in the receiver: C read only `response.status`; the
  sdk's `throwIfRefused` reads the body. A body the receiver's `fetch` over WebRTC (`reach.ts`)
  delivers differently would surface here.

### Phase 2. One report assembly, in the player — M

- **What moves:** `startPlayReports`, `reportPlayerOf`, `watchForReport`, `reportWhilePlaying`,
  `tellUnplayable` and the framework-free part of `play-state-video-events.ts` into
  `packages/player` (`play-reports.ts`); `MovingDown` into the sdk. The web's own contexts
  (`decision-times.ts`, `seek-timing.ts`, `start-needed.ts`, `startup-sound.ts`,
  `seek-ahead.ts`) are passed in as `ReportContexts`. `usePlayState` and `useViewerReports`
  become thin hooks over it; C's `reportPlaying` goes.
- **Behaviour:** C's reports gain the fields of §1.2 item 5 (§4 B2). Red-on-revert: a
  `play-reports.test.ts` case that a receiver's report carries steadiness and link speed.
- **Walk:** Chromecast: a whole film's reports in the log, no error lines, its CPU steady (the
  picture-freeze watcher is new to it); Fire TV and Pixel: a play, a seek, a stall forced by the
  debug link cap, each in the log as before.
- **Could go wrong:** the picture-freeze and standstill watchers on a weak device; a
  `visibilitychange` flush on CAF, which may never hide.

### Phase 3a. The session, on the Google Cast receiver — M — built (2026-12-07)

- **What moves:** `PlaybackSession` (§2) built in `packages/player`; `CastDevice.load`,
  `decisionFor`, `ask`, `letGoOf` and `GuestPart`'s load become calls to it.
- **Covered today:** `device*.test.ts`, `guest-part.test.ts`, `play-reports.test.ts`.
- **Missing, first:** the session's own unit tests (ask, attach, report, leave, warm next,
  re-ask on a sound range) against the fake `Api` and a stand-in `playChunked`.
- **Behaviour:** none unless §4 says so; `Refactor-Only` with `rules` set to today's C and G.
- **Walk:** Chromecast: regular cast, the next episode by Up next (warm), a sound range chosen on
  the remote, Stop; a guest's cast.
- **Could go wrong:** the warm-next handover (`playOnWarmUp`) moving owner; a film put on while
  another's decision is pending (`filmsStopped` today) must keep letting the stale one go.

### Phase 3b. The session, on the web guest's page — M

- **What moves:** `useGroupFilmDecision`, `ReportsPlay`, `useReportedPlay` and W's
  `FilmPlayer` wiring over the session (`kind: "group"`).
- **Behaviour:** §1.2 item 4 fixed (D533 §3). Red-on-revert: `together-viewer-reports.test.tsx`
  "a failed guest page reports no stall".
- **Walk:** iPhone and Pixel as guests by link; a stall under the debug cap; a sound change.
- **Could go wrong:** the guest's sound re-ask (`round`) and the session's `chooseSound` must
  agree on when a new decision is asked.

### Phase 3c. The session, on the Play page — L

- **What moves:** `watching.ts` `requestPlayback` (its additions as `OwnAskExtras`),
  `usePlayState`, `watchForLoss` and the reopen in `play-start-timing.ts`, `whenCopyGivenUp`,
  `useMoveToLowerQuality`'s state; `film-player.tsx` keeps rendering, reading the session's
  state.
- **Covered today:** `play-state*.test.ts`, `watching*.test.ts`, `play-start-timing.test.ts`,
  `film-player*.test.tsx`, `ladder-playback.test.tsx`, `cast-receiver*.test.tsx`, the e2e
  `cast.spec.ts`.
- **Behaviour:** `Refactor-Only`.
- **Walk:** every device as a person alone: start, resume, seek, a quality change, a server
  restart mid-film (reopen), the original chosen; a browser receiving a cast (Fire TV); AirPlay
  from the iPhone.
- **Could go wrong:** React effects that repair state after the fact (the audit's B-section notes
  thirteen in `film-player.tsx`, not traced); `Watching`'s preload and warm-ups, which outlive a
  mount; AirPlay's hand-off inside `useChunkedPlayback`.

### Phase 4. Tracks — M — built (2026-12-08)

- **What moves:** the sound choice (`ladder-sound.ts` `chooseSoundInPlace`,
  `ladderStartingAudio`, `playTrackChosen`) into the player; `ReceiverSoundPanel` and the guest's
  tracks call it. The subtitle track choice by device capability behind
  `chooseSubtitles`; `ReceiverPicturePanel` keeps drawing WebVTT alone (D616's styled renderer on
  the receiver is not this batch).
- **Missing, first:** shared vectors for "which sound plays for this decision and choice", run by
  the web and the receiver's tests alike.
- **Walk:** Chromecast and Fire TV: switch sound mid-film; subtitles on, off, another language.
- **Could go wrong:** `canSwitchSoundInPlace` differs by engine; the Chromecast's Web Audio.

**Phase 4 as built (2026-12-08).** Four commits:

1. *test(player): shared vectors of which ladder sound plays for a decision and a choice*:
   `packages/player/testdata/sound-choice.json`, read by the web app's and the receiver's
   `sound-choice.test.ts` alike.
2. *refactor(player): which ladder sound plays is the player's, the receiver's sound panel calling
   it*: `chooseSoundInPlace`, `ladderStartingAudio` and `playTrackChosen` are
   `packages/player/src/ladder-sound.ts`'s; the web's tracks and the receiver's `ReceiverSoundPanel`
   call them. `canSwitchSoundInPlace` stays each engine's own, passed in; nothing of the
   Chromecast's Web Audio moved.
3. *refactor(sdk): the subtitle track a playback starts showing is one rule, the Play page's and a
   Chromecast's*: `startingSubtitleKey` in the sdk. **Not as planned:** there is no
   `PlaybackSession.chooseSubtitles`. The session would hold nothing: the choice is the core's and
   the sender's, and each view draws its own way (React's `<track>` on the web, `ReceiverPicturePanel`
   on the receiver, WebVTT alone, D616 not this batch). The one rule both shared is which track a
   playback starts with, and that is what moved.
4. B4, a behaviour change: a guest part shows subtitles, its own commit with its VQ item.

Differences kept as they are, each a question for the owner rather than a move: the receiver's
starting sound, where the decision names none, is the first converted ladder track, the web's
track 0; with the boost on and no boosted mix, the web says the boost on, the receiver off; a choice
that cannot switch in place updates the web's sound but not the receiver's; and the Play page asks
for the film again on it, a receiver and a guest playing on.

### Phase 5. The film's end, Up next and the receiver's words — S — built (2026-12-07)

- **What moves:** "the cast plays nothing" (`readyForTheNext`, `CastDevice.waitsReadyAtTheEnd`)
  into one sdk call; `up-next.ts` `placeWords` and `picture-panel.ts`'s track words from the
  catalogue as §5 Q2 settles.
- **Red-on-revert:** a test that the receiver's episode place equals the web's for the same
  vectors.
- **Walk:** Chromecast: a series' episode to its end with and without autoplay.

### Phase 6. Clear away — S — `Refactor-Only`

- The emptied modules go; the receiver README's invariants and the player and sdk READMEs say
  where the session lives; a dependency-cruiser rule that no app module posts a play report
  (a gate: the owner's, §5 Q4).

**Phase 6 as built (2026-12-08).** The earlier phases removed their emptied modules as they went
(`play-state.ts` and `interest.ts` in 3c, the receiver's `placeWords` and `trackWords` in 5, the
web's `ladder-sound.ts` choice in 4), and their READMEs say where the session lives, so phase 6 is
the rule and the record. The rule is a lint, not dependency-cruiser's, which sees a module and not
the name imported from it: in `web/eslint.config.js`, no module of an app but a test may import
`sendReport` from `@orpheum/sdk`. It does not see an app posting the report's route by the client
directly; `idempotent.test.ts` lists the web app's own POSTs, where one would show. That the four
pages share one session is [D644](../../decisions/working-notes.md) (§5 Q8).

**The batch walked on staging's devices (2026-12-08, phases 3c, 4 and 5).** `make check-pr` passed
over the batch. On the Pixel's Chrome the Play page started, resumed, sought far, changed quality,
sound, boost and subtitles, and played on through a restart of the node with no failure page. A
cast to the Fire TV started with cause `castOver` near the phone's place, followed the remote's
pause, play and seeks within a second, and on Stop casting the phone played on from the TV's place
(VQ479 steps 2 and 3). A cast to the Chromecast started mid-film at the phone's place, switched
sound and boost, and sent each subtitle choice; a last episode's end left it playing nothing and
still connected. A guest by link on the Pixel followed a headless host's pause, play and seek
within two seconds, cast to the Chromecast, and chose subtitles there (VQ480 steps 1 to 4 by the
phone's menu and the core's log). Not seen: what the Chromecast draws, which no camera here shows,
so VQ480 and the subtitles on a regular cast stay the owner's to look at; AirPlay, not walked. With
autoplay on, a Chromecast's episode ended and waited for the phone's Up next, as D471's table has
it (a Chromecast shows the offer and takes nothing), where up-next.md §8 has a receiver count down
and move on, which the web receiver does: asked of the owner.

## 4. Behaviour changes that fall out, for the owner

None is built without the owner's word. Each would be its own commit after the phase that makes
it possible, red-on-revert, with a VQ item where only a device shows it.

- **B1. A Chromecast obeys the admin's stop** (§1.2 item 2): pauses and shows the message.
  Proposed. Built in phase 3a, then removed with the admin's stop itself
  ([D643](../../decisions/working-notes.md) §2): no player obeys a stop, and none is sent.
- **B2. A Chromecast's reports carry what a browser's do** (§1.2 item 5), so its next start uses
  its remembered link. Proposed, in phase 2.
- **B3. A Google Cast guest part sends play and stall reports** under its membership's headers,
  as the web guest does (§1.2 item 6). Question: should it, given a guest by link keeps no
  watching (D243 §2, D191 §2)? The core decides whose watching it is either way.
- **B4. A Google Cast guest part shows subtitles.** Built in phase 4 (2026-12-08): chosen on the
  guest's cast's controls, relayed by the session, carried out by the receiver's picture panel.
- **B5. A receiver, and the web guest, ask again for a playback the server lost** (§1.2 item 7).
  Proposed for C; question for W and G.
- **B6. Every player says its interest** (`/wants`, D309) (§1.2 item 8). Question: is the
  receiver's absence chosen?
- **B7. A cast's first film asks the start window by its cause** (D633), as a person's start
  does (§1.2 item 9). Question.
- **B8. A failed web guest page reports no stalls** (§1.2 item 4). A bug against D533 §3;
  proposed in phase 3b.

## 5. Open questions for the owner

1. **The session lives in `packages/player`, its player-free rules in `packages/sdk`.** The sdk
   may not import the player. Recommend: yes, as §2.
2. **Where do the receiver's words come from?** It has no catalogue and hand-copies two sets.
   Recommend: the English words for an episode's place and a track's name move into the sdk
   beside `placeCode`, and the web catalogue's test checks its keys give the same words, so one
   copy is checked; a full catalogue on the receiver waits until it speaks another language.
3. **A guard for Chromium 90** before phase 1: a build-time scan of `dist/cast` for methods the
   engine lacks, or a lint (`eslint-plugin-compat` would be a new dependency). Both are gates,
   so the owner's. Recommend: a scan in `scripts/` against a short list, failing the build.
4. **A rule that apps do not post play reports** once phase 6 lands (a dependency-cruiser or
   lint rule). Recommend: yes.
5. **Is a cast's first film "a person's start"** for D633's window? Recommend: yes, cause
   `resume` or `placePicked` as the caster's start was.
6. **B1 to B8**: each yes or no. Recommend: B1, B2, B5 (for C), B8 yes; B3, B4, B6, B7 the
   owner's call, my lean yes for B3 and B6.
7. **The order: the Chromecast first** (phases 1, 2, 3a before the Play page). Recommend: yes;
   it is the device least able to be debugged and the smallest assembly.
8. **D555 §3's Proven by** names the tests of the shared code; once phase 3c lands, should D555
   gain a line that the four share one session? Recommend: a new decision note amending nothing,
   recorded when phase 6 lands.

## 6. Out of scope

- One connection manager (D636 §2), the pause-cause controller (D636 §3), the hub owning a cast
  (D636 §4): their own batches. This plan leaves the seams of §2.
- The receiver's styled caption renderer (D616) and its catalogue in other languages.
- AirPlay (D523): stays P's, local.
- The remote's panels protocol (sdk `receiver-panels.ts`) and the cast's credentials.
- The rest of the app's API call sites, which are not playback.
- Where a film starts at each entry (the audit's item 6): built as `PlayStart` and D633; the
  session takes the start it is given.

## 7. The owner's answers (2026-12-07, "Go with your recommendations")

The batch starts at phase 0. Of §4: B1, B2, B5 for the receiver, B7 and B8 are built, each after
the phase that makes it possible; B3 and B6 are built too (the lead's lean, taken with the rest);
B4, and B5 for the web guest and the guest part, had no recommendation and stay questions. Of
§5: 1 yes; 2 yes; 3 yes, a scan in `scripts/` failing the build, which is a gate and so carries
the owner's `Gate-Changed:` trailer; 4 yes, after phase 6; 5 yes; 7 yes; 8 yes, when phase 6
lands.

Later the same day ("those recommendations are accepted"): B4 is built in phase 4, chosen from
the phone as for a regular cast; B5 is built for the web guest and the guest part too, once
phase 3b has checked that nothing else already recovers a web guest, so there is one rule and
not two.

Phase 1 as built (2026-12-07) changed one thing the plan had not listed, and the owner agreed to it
the same day ("Agreed"): the receiver's regular cast, which judged a refused report by its status
alone and resent, now gives up for good where the Play page does, on a foreign answer that is no
gateway's and on a refusal of the core's with a 5xx status whose code is not one that passes. §1.2
item 11's guess of a 4xx was wrong: `mediaUnreachable`, `nodeAway` with it, is a 503.

Phase 2 as built (2026-12-07) differs from its plan in these ways, none a behaviour the owner had
not agreed to:

- `MovingDown` moved into the player (`packages/player/src/moving-down.ts`), not the sdk: its
  rule reads `linkShareForQuality`, which stays in the player's `abr-choice.ts` (the core's
  settings test reads it there), and the sdk may not import the player. The web's `moving-down.ts`
  keeps only `startOn`, so a film's page still loads no reporting code (`home-imports.test.ts`).
- The assembly is `play-reports.ts` (`startPlayReports`, `tellUnplayable`) beside
  `play-video-events.ts` (the events, their contexts and the start's times), not one file, as the
  web had them in two. The web's `play-state-video-events.ts` now hands the
  web's own contexts (`pageReportContexts`) and its resume seek (`seekWhereItResumes`).
- The resume seek stays the web's, passed in as `resumeAt`: the receiver starts its player where
  the film resumes, and the web's tests fake `isStartedByItsPlayback` at the player's door.
- The receiver keeps what phase 0 pinned of it: its reports numbered from 1 for each
  `reportPlaying` (§1.2 item 10, the assembly's `numbering`), and every seek reported, none taken
  for a resume (`resumePositionMs` 0, `startPositionMs` where it stands until it holds media).
- Beyond §1.2 item 5, the receiver's reports gain, from the one assembly, each event's context
  (the web's `eventContextOf`: whether the page was visible, the person active, the media session's
  action) and a flush when its page is hidden or goes (`visibilitychange`, `pagehide`). It gains a
  picture-freeze watcher (a `requestVideoFrameCallback` per frame, listeners on five video events
  and one `visibilitychange`), a standstill watcher (a check each second, telling one of 5 s), and
  a listener for the qualities its player gives up as unplayable.

Phase 3a as built (2026-12-07) differs from §2 and its phase in these ways:

- **The session's door.** `openPlaybackSession(options)` gives a `PlaybackSession` with `state`,
  `subscribe`, `started` (where the first playback started, or undefined), `chooseSound` (a
  dynamic range alone), `warmNext`, `reportNow` and `end(leftFor)`. Its `ask` is a `PlaybackAsk`
  (`own`, by file, title and cause; or `group`, by a membership's credential and range); `media`
  carries the chunks' authorization and path; `starting(decision, startPositionMs)` lets the view
  ready its panels and give the sound a player starts with; `warmUps` is the view's `NextWarmUp`,
  outliving each session; `rules` are four: `shouldReopenWhenGone`, `shouldObeyStop`,
  `shouldSendInterest`, `shouldLetGoAtEnd`. Subtitles stay the view's until phase 4, and a lower
  quality the core offers is not handled (§1.2 item 1), so `MovingDown` waits for 3b and 3c.
- **One session per film, kept across its re-asks.** A range chosen on the remote and a lost
  playback are asked for again inside the session, its reports numbered from 1 again. A regular
  cast's re-ask at a range no longer passes through the receiver's no-film state between (no
  `tellsNoFilmHere`, no Up next taken off), as it did when it loaded the film again.
- **A lost playback is asked for again where the reports last placed it** (the assembly's
  `lastPositionMs`), as the Play page does, not where the video stands.
- **Moved to the sdk, for the session to use:** the reopen waits (`playback-reopen.ts`, from the
  web's `reopen.ts`) and the interest (`playback-interest.ts`, from the web's `interest.ts` and
  `film-waits.tsx`); the web re-exports them, its press-keeping pause handed in.
- **Behaviour (§4):** B1, B5 and B6 for the regular cast (`castRules`); B3 and B6 for the guest
  part (`guestRules`), which asks no lost playback again (B5 for it waits on 3b, §7; built there), takes no
  admin's stop (B1 names the regular cast), and lets go of nothing. B7 is not built here: the start
  window's cause lives in the Play page's assembly, so it comes with 3c.
- **Tests moved with the code, none weakened:** `play-reports-answers.test.ts` drives the session
  by `castRules`, leaving its first ask and its interest out of what it compares; `device.test.ts`
  runs in happy-dom, the cast's load reading the browser's formats as it starts; `guest-part.test.ts`'s
  decision gains a media token and its stand-in player a link estimate.
- **Where phase 2 shaped code to its tests (the owner, 2026-12-07: code lives where §2 says; a test
  in the way moves):** the resume seek, passed into the assembly as `resumeAt` by the web because
  its tests fake `isStartedByItsPlayback` at the player's door, belongs in the player's assembly,
  the web's `play-state-video-events.test.ts` reworked to drive a real start; and `MovingDown`
  belongs in the sdk (§2), which needs `linkShareForQuality` moved from the player's `abr-choice.ts`
  to the sdk and the core's `TestRegistry_TheWebPlayersShareBeforeAnOfferSaysIsTheLinkShareSettingsStart`
  (`internal/core/settings/settings_test.go`, a gate) repointed at the sdk's file, by the owner's
  `Gate-Changed:`. Neither is touched by 3a; both fit 3c, where the Play page's assembly moves.

Phase 3b as built (2026-12-07) differs from its phase in these ways:

- **The web guest's page plays in the session** (`useGroupFilmPlayback`, `together-film-session.ts`),
  by the rules `guestPageRules`: B5 (a lost playback asked for again), B6 (interest), the admin's
  stop not obeyed (§1.2 item 3), nothing let go at the end. `useGroupFilmDecision`, `ReportsPlay`,
  `useReportedPlay`, `useViewerReports` and the web's `requestTogetherPlayback` wrapper are gone.
  Nothing else recovered a web guest's lost playback (checked before B5 was built): its reports
  stopped, and the film played on unreported.
- **The view attaches its own player** (`viewsPlayer` as built in 3b; since 3c, the
  `ViewsPlayback` it attaches its video with). The phase is silent on who attaches W's player; here
  the page's `FilmPlayer` still plays the decision and tells the session its link and its failure
  (`GuestsPlayerSeen`). The session
  starts no player then, and runs `MovingDown` for a film off its ladder, its `playing` state
  carrying the lower quality ready (`movedDown`), which the page plays as before. `MovingDown` and
  `linkShareForQuality` did not move.
- **§1.2 item 4 fixed (B8):** a failed guest page reports no stall, the session reading the
  player's failure. `together-viewer-reports.test.tsx` "a failed guest page reports no stall".
- **B5 for the guest part too** (`guestRules.shouldReopenWhenGone`), `guest-part.test.ts`.
- **One rule for a sound re-ask** (§Could go wrong): the guest's `round` is gone; its sound choices
  go to `chooseSound`, which asks again for a range other than the one playing, and for the dialogue
  boost turned on over a film off its ladder that has not moved down (what `useGuestsBoost`'s
  `round` did); the group ask carries the guest's range, boost and start (`viewersStartOf`, read at
  each ask).
- **A group's re-asks start where the view says** (`startAtMs`, the decision's resume position),
  the core having started it where the group is, not where the video stood. This changes the
  receiver's guest part's re-ask at a range too.
- **The decision times** (D631 §1) are told by the session (`decided`), timed around its ask.
- **Changed on purpose, so seen:** while a sound's or a lost playback's film is asked for, the page
  keeps the film shown (it showed its loading note while asking); a report's numbers count from 1
  per playback, as the session numbers them; a remount of the player no longer flushes a report.


B1, as built in phase 3a (`shouldObeyStop`, the session's `stopped` state, `castRules` pausing the
film), and the web guest's page's rule not to obey it (3b), were removed with the admin's stop by
[D643](../../decisions/working-notes.md) §2: a report's answer carries no stop, so `PlaybackRules` has
three rules (3c adds a fourth, `shouldReopenWhenCopyGivenUp`), and the Play page no pause at one.

Phase 3c as built (2026-12-07):

- **The Play page plays in its playback session** (`usePlaySession`, `play-opened.ts`), by the
  rules `playPageRules`, as it played before (`Refactor-Only`). `requestPlayback`'s additions are
  the sdk's one own-ask body (`ownPlaybackAsked`, `OwnAskExtras`), which `watching.ts` and the
  player's `askOnce` both ask by. The session asks by the page's own asking (`asks`, by
  `askPlayback`, for `Watching`'s timing, warm-ups and preload, which outlive a session), each
  start told why it was asked (`SessionAsk`); it opens again a lost playback paused as the person
  left it (`watchPersonsPause`), a copy of the film's own picture or sound given up
  (`shouldReopenWhenCopyGivenUp`, `whenCopyGivenUp`), and a film whose media is back, with the
  load-failed backstop (`LoadFailedAsks`); it says its interest, the press kept for the start said
  of nobody (`isNoPersonsPause`); and its `playing` state carries a stall's lower quality ready
  (`movedDown`), which the page plays as before. `usePlayState`, `watchForLoss`, the reopen's
  `openPlayback`, `play-state.ts` and `interest.ts` are gone; `film-player.tsx` keeps rendering.
- **The session takes its view's video at each attach** (the owner's choice of the two below):
  a view attaches each video with its playback (`attach(video, ViewsPlayback)`), and releases it
  as the video goes, so the page keeps (1) a video per playback, `PlayView` keyed by the media
  token, the old held on screen while a lost playback is asked for; (2) reports per way of
  playing: a move to a lower quality sends `left` and starts its reports again, and every unmount
  sends `left`; (3) the bare player unreported, as it attaches nothing; (4) a lost playback's new
  start read where the old video has got to as the core answers. Two rules hold what differs from
  the receiver and the guest: `shouldReportUntilItsVideoGoes` ((2) and (4); else a re-ask sends
  `replaced` at once and a lost one starts where its video stood at the refusal) and
  `shouldSeekToTheStart` (its reports seek the video to where the playback starts as its media
  loads; else the player has put it there). Each is true for the Play page alone.
- **Tests moved to the page.** The tests that mounted `PlayView` with a decision mount `Play`,
  its ask answered by the stand-in server; a lost playback's new start and its pause are read on
  the video the page shows, and the decision times a warm-up notes are noted as `Watching.decide`
  takes it. `PlayView` stays exported for `play-original.test.tsx`'s tries of the original, whose
  measured link the page's own player gives.
- **Phase 2's test-shaped code undone.** `MovingDown` and `linkShareForQuality` are the sdk's
  (`moving-down.ts`, with `link-share-start.test.ts`), which the player's session and the web
  both use. The seek to where a playback resumes is the player's report assembly's
  (`play-video-events.ts`, `seekWhereItResumes`), no option the page hands it; its test drives
  the assembly with the real mark a chunked playback's attach sets (`play-video-events-resume.test.ts`).
- **B7 built:** the start window rule (D633) is the sdk's (`start-window.ts`), and the player's
  `askOnce` asks every own playback by it. A cast receiver's first film asks from its sender's
  place as `castOver` (a place picked), and the web's received cast does too (`firstAskOf`); a
  re-ask sends where the film plays (`startsAtMs`) and its window. Before, both asked `playPage`,
  the receiver with no window.
- **The backstop built** (a 503 `nodeSilent` ending hls.js's loading): a load failure whose film
  the core says can be read is told to the Play page as `loadFailed`, which asks its playback
  again where the video stood by the media-back reopen (`mediaBack`), at most
  `loadFailedAsksAtMost` (3) times in the film's opening, at once after one that played on for
  `reopenAtMostEveryMs`, else after `mediaBackAfterFailureMs`; then the failure stands. Its bound
  and waits are the player's `LoadFailedAsks`, which the session asks by;
  `playback-failure.ts` tells it.

Phase 5 as built (2026-12-07) differs from its phase in these ways:

- **The receiver's words, as §5 Q2's yes says:** the English for an episode's place and a subtitle
  track's name is the sdk's (`englishPlaceWords` beside `placeCode`, `englishSubtitleTrackWords`
  beside `subtitleTrackLabel`); `up-next.ts`'s `placeWords` and `picture-panel.ts`'s `trackWords`
  are gone. One set of vectors, `web/packages/sdk/testdata/english-words.json`, is read by the
  receiver's `english-words.test.ts` (its Up next line, its remote's track names) and the web's
  `english-words.test.tsx` (the catalogue's words, by `placeCode` and `useTrackLabel`), so a word
  changed on one side alone fails (D642). No word a person sees changed.
- **Aired's code is among the vectors** (a season's and a special's), the vectors file listed in
  `scripts/media_names.allow` for its season-and-number marker.
- **"The cast plays nothing" is the sdk's `castPlaysNothing`** (`cast-plays-nothing.ts`), asked by
  `CastDevice.waitsReadyAtTheEnd` and by the web's `readyForTheNext` through `cast.ts`'s
  `playNothingInCast`, which carries the tab's cast memberships and a click's key as it did; the
  Chromecast carries neither, as before. `playInCast` now always plays a film. Each receiver keeps
  its own rule for when the end leaves nothing next and its own answer to a refusal: the call
  moved, not the choice, which is each view's (§2).
- **Left as found:** the second caller of `POST /me/casts/{id}/accept` (§1.1), which the phase does
  not name; and an idempotency key made two ways, the web's `newIdempotencyKey` and the receiver's
  own in `CastDevice.receive`.
