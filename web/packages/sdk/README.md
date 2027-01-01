# @orpheum/sdk

The client side of the API, usable from a plain web page: generated API types and client,
probe-and-pick, the Watch Together client. MPL-2.0. It holds the API client, the
playable-formats probe (what this browser can play), the wait for a file the server is still
making, the reading of refusals, and the Watch Together client: a device's connection to its
session over the session WebSocket (cut-a §5.1), and a player following its group.

It checks the core's Ed25519 signatures in any browser, an old Chromecast's included
(`src/ed25519.ts`).

It is the one implementation every client shares, the web client's and a React Native client's
alike, so it names no DOM type and constructs no browser object. What only a browser has reaches
it through ports its callers hand in (`NewPeer` for a WebRTC peer connection, the `page` a
connection follows, a `MediaElement` and a `VoiceMicrophone`), implemented by
[`@orpheum/sdk-web`](../sdk-web/README.md), or as an optional global it reads through
`runtimeGlobal` (`src/runtime-global.ts`: a tab's session storage, `navigator`'s facts). What
remains is the runtime every client has: `fetch` and its types, `URL`, `crypto.subtle`, timers,
events, streams and `WebSocket`.

## Invariants

- **A player's interest and a lost playback's asking again are said once, here, for every player**
  (`src/playback-interest.ts`' `sayInterestOf`, D309; `src/playback-reopen.ts`'
  `askUntilAnswered`, `isPlaybackGone`, `reopenAtMostEveryMs`, and where a playback is opened
  again from, `ReopenAt`, with the wait before a load that failed again is asked again,
  `mediaBackAfterFailureMs`; playback-assembled-once.md phases 3a and 3c): every player's
  playback session, the Play page's too, says them by these. A pause a view says is its own
  (`isNoPersonsPause`, the web's press kept for the start) is said of nobody, and a pause made
  with a seek (a following player's hold at its host's seek) is said once, by that seek's seeking.
  `apps/web/src/interest.test.ts`, `src/together-follow-interest.test.ts`, `apps/web/src/reopen.test.ts`,
  `apps/cast-receiver/src/device-answers.test.ts`.

- **Every call of the API client is revalidated, timed and sent again by one mechanism**
  (`src/client-answers.ts`, D891 §3): a GET names the ETag of the answer it had and reads a 304 as
  that very value, so a reader tells an unchanged answer by its identity; a GET waits
  `getTimeoutMs` for its answer; a GET, and a POST with an Idempotency-Key, is sent once more when
  it fails to arrive, and never one its caller gave up. `src/client-answers.test.ts`.

- **Names no DOM type and imports nothing browser-only**: the browser's adapters live in
  `@orpheum/sdk-web`, which imports the SDK and is never imported by it (`sdk-not-to-sdk-web`,
  `web/.dependency-cruiser.cjs`). The SDK's own shapes stand in for the browser's objects
  (`src/rtc-types.ts`, `src/media-element.ts`, `src/shown-page.ts`, `StringStorage`), which the
  browser's satisfy as they are; `npx tsc -b` checks that where the web client hands them in.
- **No React, React DOM or player import.** `sdk-not-to-react-or-player`
  (`web/.dependency-cruiser.cjs`) and `no-restricted-imports` for `packages/sdk/**`
  (`web/eslint.config.js`).
- **A page load keeps its last `recentFailuresMost` (20) failures for a problem report** (D590 §2),
  each with its code, what failed and when, kept by `reportFailure` alone whether or not it could be
  sent on (signed out, or past the bound of those sent), each text one line within the core's bound:
  `recentFailures`. `src/recent-failures.test.ts`.
- **A page load sends its lines to the core's log within bounds of their own** (`reportsSentMost`):
  failures and notes, the page's freezes, and a player's fatal failures, so a page that froze often
  cannot spend the bound a fatal failure needs; a line past its bound is dropped and counted, and the
  count goes with the next line sent (`droppedBefore`). A refusal's line carries the refused
  request's ID from its answer's `X-Request-ID` (`ApiProblem.requestId`, D347), over HTTP and WebRTC
  alike, as the core's lines for that request carry it (the logging audit, 2026-12-01).
  `src/problem.test.ts`.
- **A page's log entries wait in the browser's storage until the core takes them** (D901 §3):
  `keepLogEntry` keeps at most `entriesWaitingMost` (200) under `orpheum.log.entriesWaiting`, shared
  by the browser's pages, the oldest dropped and counted past it, the count going with the next
  upload. `uploadLogEveryHalfMinute` uploads the oldest, at most `archiveEntriesMost` (50), every
  30 s while some wait and the page has a session or membership to upload as (D901 §4), one page of
  the browser at a time under the Web Locks API where it has one. An upload that fails is kept and
  sent again as the same request under the same Idempotency-Key (D244 §4), its entries never dropped
  meanwhile; one taken is removed; one refused for good (400, 409, 413, 422) is removed and counted
  as dropped, so it holds back none after it. `src/log-archive.test.ts`.
- **A socket message is read by its kind's Valibot schema, and one that does not fit is refused
  whole** (audit-web-2026-12-08 F5): `readSocketMessage` (`src/socket-message.ts`) reads the text by
  the schema its type names, each schema the contract with its Go sender, a default only where that
  sender omits the field (`omitempty`, named beside it). A message not JSON, naming no type or not
  fitting is never handed on, nothing in it guessed; `refusalReporter` reports each kind of failure
  once, by its type and the schema's path, never a value in it (D194). A type the client does not
  know is the socket's own to treat: the live connection notes it at the debug level, and the
  session socket passes it over unsaid. `src/live-connection.test.ts` (`readLiveMessage`, and
  "refuses whole a message that does not fit its schema"), `src/together-connection.test.ts`
  (`readTogetherMessage`, and "refuses whole a message that does not fit") and
  `src/together-connection-leader.test.ts` (`refusalOf`).
- **The only code that talks to the server.** `fetch`, `WebSocket`, `EventSource` and
  `XMLHttpRequest` are banned everywhere else by `no-restricted-globals` and
  `no-restricted-properties`; this package is the one exemption.
- **The device report decides nothing and never ends early**: a probe that throws is no answer,
  and an old WebView's odd answers are reported as they are; the Fire TV line is a hint from the
  user agent, never the answer. `src/device-report.test.ts`, `src/rtc-loopback.test.ts`.
- **The question that never changes is read as the oldest asker must read the newest answer**
  (D586 §3, §7): `askCompat` asks for version 1 of the answer at `/.well-known/orpheum/compat`, passes
  over keys it does not know, reads a verdict it does not know as unknown, and never throws: a fetch
  that fails, a status not 200 or a body not JSON comes back as could not ask. It reads Go's golden,
  `discovery/compat/testdata/golden/compat-v1.json`. `src/compat.test.ts`.
- **A core's key is read as Go's `proof.ParseKey` reads it** (D617 §1, §3): exactly 32 bytes are
  Ed25519, any other length two SSH strings with nothing after them, a typed `ed25519` is no key, and
  a word this build does not know is refused by name with the words a person is shown; its
  fingerprint is the SHA-256 of its encoding, and a signature is checked only under a key so read.
  It reads Go's vectors, `discovery/proof/testdata/key-encoding.json`. `src/key-encoding.test.ts`.
- **A link is read and derived from as Go reads and derives it** (D776 §1, §12): `readLink` takes
  its origin, one kind's letter and a secret of 29 safe32 characters in either case, its
  confusables folded, and refuses the old form, another path, a query and a bad secret; the
  link's root, its locate hash, its offer's key and its proofs of the core's key, over an answer
  and to a direct path (`directProofOf`), are the Go code's. It reads Go's vectors,
  `discovery/proof/testdata/link-v2.json`. `src/link.test.ts`.
- **An answer reached by a link is taken only under the key the link proves, and a key pinned is
  never replaced** (D776 §11, §12): `isProvenByLink` takes an answer whose SDP carries exactly one
  SHA-256 fingerprint, whose signature holds and whose `keyProof` the link's answer key makes over
  it; it pins that key on first contact (`keyPins`), and refuses another once one is pinned unless
  the core's chain follows to it (D618 §4), the pin kept. `src/discovery.test.ts` ("by a link").
- **A module is imported by its own path, and there is no barrel.** `exports` in `package.json`
  maps `@orpheum/sdk/<module>` to `src/<module>.ts` (the API's generated types are
  `@orpheum/sdk/gen/api`), and nothing else: a bare `@orpheum/sdk` does not resolve, and a test
  file or a `test-*` helper is not exported. An importer so loads only the modules it uses, and a
  change to one module reaches only the tests of what imports it (the dependency graph's audit of
  2026-12-20, step 4). `not-into-another-package-by-path` and `no-barrel-files` stop other routes
  in.
- **Watch Together keeps no shared clock** (D66): a playing group's expected position is its
  position plus the local monotonic time since what placed it was sent, the time since it arrived
  and half a round trip, times its rate: that of the pong that is off by least now, half its round trip
  and, as it ages, 50 ppm of its age, which says where the group is, or until one has, the group
  message's, half the shortest round trip (D264, D268 §1), and a pong that cannot agree with that
  placing, off by more than both may be, places the group anew, the server having moved it (D587
  §4); a device that leads and plays says where it is every 5 s (`leaderStateEveryMs`, D587 §1);
  a new timeline is pinged each second
  three times, and each pong is noted with its residual; a group that starts playing moves on from
  when it was told, with no moment named to start at and no run-up, a follower held while its group
  stood for its leader playing at once and catching up (D371 §2); drift within `leaveDriftUpToMs` is left, up to
  `seekDriftBeyondMs` nudged for about a second by at most `nudgeMostPercent` of the rate, beyond
  it sought across (D250 §1); each of these the welcome's tuning, from the settings. For `settleAfterChangeMs` after it starts
  playing, lands a seek or changes its rate, a player is not nudged, as Safari's position stands
  still then (D250 §7); a drift to seek across is still sought across at once. A player learns
  what its rate going back to the group's costs it, some 220 ms on an iPhone (WebKit 163433), and a
  nudge goes on past the group by that much, so it lands on it rather than nudging again. Once
  `returnsBeforeSeeksOnly` returns cost it more than `leaveDriftUpToMs`, it corrects by seeks alone,
  beyond `seekOnlyLeaveDriftUpToMs`, each aimed past the group by what its seeks have learned to lose
  (D268 §2). While its film plays on a wireless receiver, AirPlay's (`isOnWirelessTarget`, the
  player's reading), its drift is left alone, by nudges and seeks alike, up to the welcome's
  `receiverLeaveDriftUpToMs`, about 2 s (`followedTuning`, D522 §2). Each state tells the core the
  one number its corrections leave alone now, the rate's, the seeks' or the receiver's
  (`DriftCorrector.leavesDriftUpToMs`, `leavesDriftUpToMs`), which `driftCorrection` and
  `seekOnlyCorrection` act on, so the core judges it in step by the drift it is left at (D911 §1).
  `src/together-follow-devices.test.ts`, `src/together-drift.test.ts`,
  `src/together-follow.test.ts`, `src/together-follow-receiver.test.ts`.
- **A player its session's roster names as its leader is never steered** (D371 §1): it plays as a
  device plays a film alone, loading as it would, never held, sought to the group's place, run up or
  nudged, and the server places the group by its state. Each change of its group another device made,
  a remote's or a guest's pause, play or seek, it carries out once, as its own press, sending no
  command; it takes the place of a group under way far from it once, as it begins to lead, a group
  held for want of a player and resumed on its return among them (D375 §2, D377 §4), and joins a
  film it put on where it is; it says it buffers only while it cannot play on, and tells its state
  each second while it does, so the server hands its lead on once its stall outlasts the grace, the
  group playing on, for no one's stall holds a Watch Together group (D373 §1, §2); a stall its
  group played on through that ends while it still leads, it catches up after as a follower does,
  nudged or sought forward to the group, telling its state each second, the group never stepping
  back for it (D374); the core alone says when that is over, by its roster device's `isCatchingUp`,
  and the page follows while it is and leads uncorrected, at its group's rate, once it is not,
  whatever its own projection says (D908, D909 §1; `isCatchingUpOf`, `LeaderCatchUp`;
  `src/together-leader.test.ts`, "follows its group while the core says it catches up"), a leader
  that corrects by seeks alone told it is over within the drift its seeks leave alone (D911 §1;
  "250 ms off is told its catch-up is over"); and it tells its
  session how it plays the film, its delivery, the quality it began and the link it chose it on, for
  a cast's remote to show (D371 §4), in a playback apart from its state, said only as it changes
  (`setPlayback`, `reportPlayback`, D905 §4), and, where its page reads it (`readSound`), how its film sounds:
  the dialogue boost, levelling, the audio track among the file's own and each channel's level and
  mute, the film's alone so far (D440 §2) (`PlaybackSound`), which the
  remote changes by `chooseSound`, the server relaying each choice to the person's own devices that
  play (`subscribeToSoundChoices`). Its person's own moves are commands, as any player's. A follower
  whose session another device leads follows the group as above. `src/together-leader.test.ts`,
  `src/together-connection-leader.test.ts`.
- **One way to put a leading player's film on for its session** (D555 §3): `putOnCommands`, the
  film's `changeItem` at its position as the title it was opened as, then `pause` where it waits
  paused; the web app's leading player and the Google Cast receiver both send these, each at its own
  time. `src/together-put-on.test.ts`.
- **One way to ask how a film plays** (D555 §3): `requestPlayback` (POST /playback, by the
  player's session, its body what the player says of itself) and `requestTogetherPlayback` (POST
  /together/playback, by a viewer's membership's credential in place of a session, D246 §3), used by
  @orpheum/player's playback session for the web guest's page and the Google Cast receiver alike;
  what each says of itself is its own.
  `src/playback-request.test.ts`. One way to let a playback go, `leavePlayback` (DELETE
  /playback/{token}, saying why), the same file.
- **One sender of play reports, and one rule for a report refused for good**
  (playback-assembled-once.md phase 1): `sendReport` (POST /playback/{token}/report) answers a
  lower quality and nothing else (no stop, D643), and rejects with `ReportRefused` a refusal `mayPass` does not
  pass, judged by the core's code and never the status; the Play page, the guest's page and the
  Google Cast receiver all send theirs through it. `reportSeqCounter` numbers a playback's reports
  on from its last. `src/playback-report.test.ts`.
- **One verdict on a failure, read once, for every caller** (D805): `verdictOf` reads any failure as
  the path's loss (by what: unreached, unanswered, unconnected, timeout), the server's refusal (a
  `Refusal`), an answer not the server's own (`NotTheServersOwn`), the page's abort, or other; its
  own known kind wins over its cause, and an AggregateError is lost only when every alternative is.
  Whether a path moves (`PathKeeper`), a play report may pass (`mayPass`), a page waits for the
  network, blames it, or says the server was not reached, each derives from that verdict and from
  nothing else. `src/failure-verdict.test.ts`.
- **One rule for when a stalled player moves to its lower quality** (D253; playback-assembled-once.md
  phase 3c): `MovingDown` asks again until the reports' answers say the lower quality is ready and
  moves once, only if the player still cannot keep up by the share of the link a quality may take
  (`linkShareForQuality`, the core setting's starting value, held to it by
  `internal/core/settings/testdata/client-starts.json`, which the core's test reads too, D642).
  `src/moving-down.test.ts`, `src/link-share-start.test.ts`.
- **A start asks its window by what caused it, by one rule** (D633, D628 §5): `startWindowOf`
  (`src/start-window.ts`) from the cause every ask states by type (`startWindowCauseOf`,
  exhaustive over `StartCause`, so a new cause cannot compile without its window), and from the
  start's place where it is known: a resume 3 s behind; a place picked 3 s behind, never behind a
  skip's end it lands at; a restart in the middle of play 0.5 s behind; one after a stall 3 s
  behind, nothing ahead; within 3 s of the film's start back to 0 and 0.5 s ahead; within 0.5 s of
  its end nothing ahead. `windowAskedFor` is what a playback request sends, so the Play page and
  the player's own asks (a cast receiver's first film from its sender's place, as `castOver`; a
  reopen where the film plays) ask by the same rule. `src/start-window.test.ts`.
- **One way to warm a film up and play on it** (D258 §1, D260 §1; the owner, 2026-11-27): the next
  episode's decision asked as Up next shows, at most one kept, a different next replacing it, the
  next played taking it and anything else played letting it go (`NextWarmUp`), the film playing's
  playbacks left alone; and a warm-up played on only fresh (under `warmUpKeptMs`) and on the film's
  ladder, else asked again saying why (`playOnWarmUp`: `warmUpStale`, `warmUpOffLadder`,
  `warmUpFailed`). The web app's `Watching` and the Google Cast receiver both use them.
  `src/warm-up.test.ts`.
- **One way to choose Up next** (D555 §3): where it shows, from its credits' start or within
  `upNextLeadMs` of the end (`isNearItsEnd`, D139, D339); whether it shows and counts down, by the
  person's dismissal and stop and autoplay (`offerState`); and whether an episode before or after
  can be played (`isPlayableNext`): the Play page's, the cast's remote's and a Chromecast's Up next
  all choose by these. `src/up-next-offer.test.ts`. Where a file's credits start
  (`creditsStartOf`) and whether they are believed (`believedCreditsStartMs`) are twins of the
  server's, and both sides read one set of vectors,
  `internal/core/library/testdata/credits-rule.json`. `src/up-next-lead.test.ts`.
- **One way to have a cast play nothing at its film's end** (D364 §5): `castPlaysNothing`
  (`src/cast-plays-nothing.ts`) asks the cast's route with no film, carrying only what its page gives
  (the web app's tab memberships and a click's key; a Chromecast's, nothing); a browser receiver
  (the web app's `readyForTheNext`) and a Chromecast (`CastDevice`) both ask it so
  (playback-assembled-once.md phase 5). `src/cast-plays-nothing.test.ts`,
  `apps/cast-receiver/src/device-end.test.ts`, `apps/web/src/cast-receiver.test.tsx`.
- **One way to say an episode's place and a subtitle track's name, in words handed in**: an
  episode's place in its ordering and its group's name (`placeCode`, `groupName`,
  episode-orderings.md §7 Q8), and a subtitle track's key and name (`subtitleTrackKey`,
  `subtitleTrackLabel`), each in the words its caller gives: the web app's catalogue's, or, on a
  device with no catalogue (a Chromecast), the SDK's English (`englishPlaceWords`,
  `englishSubtitleTrackWords`, playback-assembled-once.md §5 Q2), the one hand copy of the
  catalogue's English. The receiver's tests and the web app's read one set of vectors,
  `testdata/english-words.json`, so a word changed on one side alone fails.
  `src/episode-place.test.ts`, `src/subtitle-track.test.ts`,
  `apps/cast-receiver/src/english-words.test.ts`, `apps/web/src/english-words.test.tsx`.
- **One rule for the subtitle track a playback starts showing** (`startingSubtitleKey`,
  playback-assembled-once.md phase 4): the person's choice for the file where it names a track
  offered, else none, which the Play page's subtitles and a Chromecast's picture panel both start
  from, each drawing the track its own way (the page by JASSUB or its own caption, the Chromecast by
  the video's WebVTT track). `src/subtitle-track.test.ts`.
- **A group held for want of a player is a paused group** (D375): everyone's screen gone, the server
  holds it `paused` where it stood, and `isHeldPlaying` says whether it was playing, to play on as a
  screen comes back (event `resumedOnReturn`); a player follows it as any paused group, its clock
  still. `apps/web/src/together-events.test.ts`.
- **A player that has played its film with its group has a position of its own** (D377 §3, §4), said
  in each state it tells (`remembersPlace`), on that connection and every one after on its page, and
  in the device's own session its video plays on in once the Watch Together session it led ends here
  (`hasPlayedAlong`, R25); a page loaded afresh has none until it plays along. On each new connection it keeps where it was
  until its roster names a leader, then takes the leader's position as any follower does, so its
  first state tells its own position, which the server takes as the group's should it be chosen to
  lead a group no one leads. `src/together-own-position.test.ts`,
  `src/together-connection-state.test.ts`.
- **A player that played its group's film to its end says so** (`isAtTheEnd`, D516), in the state
  it tells as it ends, host's or guest's, leading or following; nothing before. The server stops the
  group where it leads and nothing plays next. `src/together-film-end.test.ts`,
  `src/together-connection-state.test.ts`.
- **A refill after a seek a player made to hear another sound says so** (`isSwitchingSound`, D906):
  a player that marks its own seek as a sound switch (`playerMovedItselfEvent`, `"soundSwitch"`)
  says it in each buffering state until it plays or stops seeking, and in none other; the server
  gives such a stall a longer grace before it hands the lead on. A `"hole"` or `"nudge"` says
  nothing. `src/together-lead.test.ts`.
- **Every state a player tells says the film it has** (`fileId`), by which the server counts it a
  contender for its session's lead; a page whose film went to a cast's receiver, its connection
  kept, says it has none (`tellsNoFilmHere`), so it never leads in its receiver's place (D374 §1).
  `src/together-connection.test.ts`, `src/together-follow.test.ts`; the guest's page,
  `apps/web/src/play-group-cast.test.tsx`.
- **Where a following player is in correcting its drift is one phase**: following, nudging,
  returning to the group's rate, skipping, or waiting ahead, moved only by `nextPhase`; what holds
  beside any phase (refilling, a command awaiting the group, settling, correcting by seeks alone)
  are the follower's facts, not phases (the sync review, 2026-10-08). `src/together-phase.test.ts`.
- **A Watch Together player holds no one up until it has once been where the group is** (D246
  §6), and only the host's own play, pause and seek become commands, never its following's: a
  move it makes itself is marked, and a mark whose event has not come within `ownMarkLastsMs` is
  given up and noted (D268 §4); on a wireless receiver, a pause or play its element fires within
  `receiverAnswersWithinMs` of its own seek, play or pause is the receiver's answer, never its
  person's (D522 §2). Its film's end pauses a playing group from the host's player alone: a guest's
  sits at its end and follows the group on (the owner, 2026-11-27).
  `src/together-follow.test.ts`, `src/together-own-moves.test.ts`,
  `src/together-follow-receiver.test.ts`, `src/together-lead.test.ts`.
- **A pause or a play is its person's only when something says so** (D630): a command of the page's
  marks it as it acts (`personsMovesOf`, one `OwnMoves` kept for each video, its mark lasting
  `ownMarkLastsMs` and noted `personsMarkExpired` when unused), or the film is shown where the page's
  controls are not (`FollowOptions.hasControlsBeyondThePage`: a wireless receiver, an iPhone's
  full-screen player, picture in picture), where an unmarked one stays its person's. Any other that
  would have been the group's command is its device's, on a follower and a leader alike: sent to
  nobody, the player put back where its group is at once (a leader's undone, unless its page is
  hidden), and noted `devicesMove` with the page's hidden, focus and activation. Seeks are as before.
  A device alone in its own session (`FollowOptions.isOwnSession`, no other player in its roster, a
  panel no player) takes an unmarked one for its person's too (D840).
  `src/together-devices-move.test.ts`, `src/together-own-alone.test.ts`.
- **After a stall a following player is ready again only with `refillAheadMs` loaded ahead, and after
  a seek once what it loaded outlasts its next chunk's expected load by `readyAheadOfNextChunkPercent`**
  (`readyAheadOf`, `src/ready-ahead.ts`: the one rule every player starts by, its player telling the
  next chunk's load, `refillAheadMs` where it cannot; the owner, 2026-10-28), the film's end, or all
  the browser will load, read on across a hole no wider than
  `playedAcrossHoleSeconds`, which hls.js steps over as the video plays and a paused one never does (the
  owner's cast to Firefox, 2026-10-28, whose group waited for good on a hole of 60 ms); a player
  holding its group up says why, as it begins to while the group plays and once for each wait it
  holds (`HoldingNotes`). `src/together-refill.test.ts`. Ready again is read from what it has
  loaded as it is asked, not at its player's next event, which a short film all loaded never fires
  (`src/together-follow.test.ts`). It corrects nothing while it is still loading; a catch-up seek aims ahead by how long its last seek took to load, up to
  `aimAheadAtMostMs`, and once its link's speed is measured, further, by how long the link takes to
  load `refillAheadMs`, up to `waitAheadAtMostMs`, where a viewer waits paused for the group to
  arrive (D250 §4); the link's speed is measured by its last `chunksMeasuredAtMost` chunks of
  picture loaded, where its player tells them, from each one's ask to its last byte, so a link that
  was down measures nothing, and by how fast its buffer grew only where its player tells none, and
  the last seek's load counts no more than `aimAheadAtMostMs` there too: a minute without Wi-Fi read
  as a link that loads nothing, and the owner's Chrome, back 15 s behind its group, jumped a minute
  ahead of it (staging, 2026-10-29; VQ134). Its note says the aim's parts (`CatchUpAimNote`). While
  the group waits it reports its state at every check, so the server can end the wait on time (D250
  §3). `src/together-follow.test.ts`, `src/together-load-speed.test.ts`.
- **A player that is not a follower, alone, a cast's receiver or a session's leader, starts, and
  plays on after a seek, only once what it loaded ahead outlasts its next chunk's load by the same
  rule** (`readyAheadOf`), waiting before its `play()`, never playing, pausing and playing again: one
  start gate for each element (`startGateOf`, `src/start-gate.ts`), shared by its page and its
  leader, which plays a start or a seek's hold once enough is loaded, pauses a playing element as it
  seeks to where too little is (`isOwnPause`, so no pause is told or sent for it), plays at once
  where the browser loads no more while paused, gives its wait up to a person's own play and to a
  group's pause, never to a play already paused again as it is heard (the web app's press kept for
  its start), and stands aside while its element follows a group, which it does only once its
  session's welcome says so: before it, a play waits as a leader's does (a Fire TV's cast played at
  once, with nothing loaded, and then led). It makes no play while its element stands before
  where its playback starts it by a seek of its own (`startsAt`, set by the player's chunked
  playback): the chunk's start loaded before that place is not where the film starts. A leader says it buffers, and does not play, while its
  start waits. A paused element is asked to play (`isAskedToPlay`) while its gate's play waits or
  while it follows a group that plays or waits, and only then is its slow load a stall (the
  player's `watchStalls`). `src/start-gate.test.ts`, `src/together-refill.test.ts`.
- **A page's live connection** (D337 §2) is the session socket's address with a hello of its own,
  the session token in the hello alone; the hello says whether the tab is in front, and the page
  says it again as that changes (D338 §2); it keeps the person's devices connected now, those with a
  tab in front, and the cast handed to it until taken, pings, and connects again with a growing wait, but not after the server
  refused the sign-in. Once told the devices it pings once, and knows by the answer, which the server
  sends only after anything it hands a connection as it connects, that no cast was handed
  (`isReceiveKnown`, D383 §2). `src/live-connection.test.ts`. **The core's welcome, the hello's
  answer, is read as it: connected** (D675 §4), the welcome given it exactly as the core sends it,
  from the shared vectors `internal/core/api/testdata/live-welcome.json`, whose Go side
  `TestLive_TheWelcomeIsTheFrameTheClientReads` holds the core to (D642).
  `src/live-connection.test.ts`. A key the core refused in one of its
  messages (an `error` that does not end, `unknownKey`, D673, D675 §8) is answered as a Watch Together one is, once per key on
  the page (`heardUnknownKey` with the channel `live`, whose report names a live message); refused in
  the hello, the server closes the socket for policy and it connects no more, as it would be refused
  for ever. `src/live-connection.test.ts`. The core's word that a guest receiver this device
  asked a grant for is ready (`guestReady`, D684 §1) is handed to those hearing it then
  (`hearGuestReady`) and kept nowhere. `src/live-connection.test.ts`. The device's own session
  (D829 §1), handed on each connection to a signed-in device, is kept in the snapshot
  (`ownSession`), its credential a secret held in memory alone; one with no credential is refused.
  `src/live-connection.test.ts`. **It hears its page as the session connection
  does, by the same mechanism** (`whenPageChanges`, `src/shown-page.ts`; `ShownCheck`): shown again,
  or the way to the core back, it pings at once and drops a socket that does not answer within
  `shownAnswerWithinMs`, and one waiting to connect again connects then; its own pings waited out
  their silence limit after a phone was unlocked (the S23: 20 s, VQ126's run, 2026-10-29).
  `src/live-connection-shown.test.ts`.
- **The session connection sends whole numbers, the credential only in its hello, and connects
  again with a growing wait after a drop**, but not after the server ended the session or refused
  the hello. `src/together-connection.test.ts`. Each wait, the growing one and `unreachedRetryMs`
  alike, is shortened at random by up to `reconnectJitter` of it, so the devices of a core that
  restarts do not connect again in lockstep (D891 §3); the live connection waits the same
  (`nextReconnect`). `src/together-connection-reconnect.test.ts`. A castee handed its cast again by a newer credential
  (`sayHelloBy`) says its next hello by it, the socket open going on: the hub keeps only a cast's
  newest few. `src/together-connection-hello.test.ts`. **Its page shown again, it pings at once and drops
  the socket as dead, the one way its pings drop one, unless answered within `shownAnswerWithinMs`**,
  and one waiting to connect again connects then: an S23 unlocked sat 20 s on a socket that heard
  nothing (the owner's VQ105, 2026-10-29). The page's session connection, which its voice rides too
  (`HeldVoiceConnection`), is given the page, and so is its live connection (`src/live-connection.ts`).
  `src/together-connection.test.ts`. **Its page left** (`pagehide`: navigated away, perhaps into the
  back/forward cache, where its socket stayed open and the core counted it present, leading, until
  its silence limit), **it closes its socket at once**, as closing the tab does, so the lead passes,
  and connects nothing until the page is shown again, when it connects at once, once, and notes
  `reconnected` `why=left`; the live connection does the same (the owner, 2026-10-29). **Shown again
  is any word of it** (`whenLeftOrReturned`): a `pageshow`, persisted (back from that cache) or not, or
  the page turned visible, since a phone's browser can put a page away with a `pagehide` and hand it
  back with no persisted `pageshow`, and a connection waiting for one stayed shut until a reload (the
  owner, 2026-12-06: a phone's Cast sign stayed blue). A page unloaded, or kept in that cache, runs
  nothing, so nothing connects while it is away. `src/together-connection-shown.test.ts`,
  `src/live-connection-shown.test.ts`, `apps/web/src/now-playing-returned.test.tsx`; in a browser,
  VQ170, VQ477.
- **A follower whose page is shown again is put where its group is at once** (`apply`, as each change
  of its group puts it), not left paused where it was hidden; a refusal of any kind of its play
  before it plays again, while it still follows a playing group, is noted (`playRefused`) and answered
  as a refused sound is, played muted and offered at its page's tap (`playedMutedEvent`), whose play
  it then catches up as any. `src/together-shown-again.test.ts`; on a phone, VQ125.
- **Voice attaches a second device of the membership with the `voice` role** (D120), and keeps
  one call with every other person's `voice` or `both` device in the roster, never its own
  person's; the lower device id makes the offer; a device leaving the roster ends its call, and a
  new welcome makes every call again. `src/together-voice.test.ts`. Whether two browsers hear each
  other only a device can show: VQ21.
- **The API over WebRTC sends each request on a data channel of its own** (D273 §8): a text head,
  the body in messages of at most 64 KiB, an empty message ending it; the response's body is
  handed to its reader only as it reads, each 16 messages read granting the core 16 more, so a
  film never sits whole in memory; a channel that closes first fails the request. A request whose signal aborts fails with its
  reason, as fetch does: at once, opening nothing, if it aborted before it was sent; out of the
  queue if it waits for room; otherwise with its channel closed, which ends its work in the core
  (rtcapi's `TestChannel_AChannelTheClientClosesEndsItsRequest`), its room given back when the
  close comes. Nothing waits on the core for good: a request that hears nothing for
  `silentAtMostMs` (40 s, past the core's longest hold of a chunk) while it waits for its head
  (one with a body once all of it has left the browser, its buffered amount drained: a Play page's
  playback, a POST, otherwise said "Loading…" for good), for the end of a response with no body, or
  while its reader waits for its body fails with a `SilentRequestError`, its channel closed; so does
  one whose body has not all left the browser within `silentAtMostMs` of its being made (D565: on a
  connection stalled while it said it was connected, a guest's check of their invitation, its page's
  only request, waited for good; the API's bodies are small JSON, so such a body is stuck, not slow;
  `src/rtc-request-silence.test.ts`, `src/rtc-transport-carrier.test.ts`,
  `apps/web/src/together-join-stalled.test.tsx`); a reader that does not read waits unbounded. A body read whole
  (`json()`, `text()`, `arrayBuffer()`, `blob()`) fails with the body's own failure, not the
  browser's: Chromium said "TypeError: Failed to fetch" and Firefox an AbortError of a playback whose
  head came and whose body never did, which was not asked again (the owner's Mac Chrome, staging,
  2026-10-30; idiosyncrasies.md). `src/rtc-request-silence.browser.test.ts`, in both browsers. A
  request given up for its silence names its channel's SCTP stream in what `carrierOf` says, as the
  core's log names the channel (`src/rtc-transport-carrier.test.ts`). Requests go to the connection
  with the fewest under way that can carry them (`canCarry`: neither its connection's nor its ICE's
  state `disconnected`, `failed` or `closed`); while none can, a request waits for one back or new,
  as with none up, so a read asked again after a phone's network changed is not failed at once on
  the connections dying together (production, 2026-11-26; `src/rtc-network-loss.test.ts`,
  `apps/web/src/ask-after-network-change.test.ts`). A switchable fetch moves the API's requests to a new path while the
  app runs, saying so in the console. `src/rtc-transport.test.ts`; in a real
  browser against a real core, `web/e2e/webrtc.spec.ts`.
- **A WebRTC transport holds one connection, and more only while its requests crowd it or a film
  plays**: another opens, one at a time up to `clientConnections`, while every one up carries
  `growWhenEachCarries`, a request waits for room, or a chunk longer than `firstPartBytes` came
  within `idleClosesAfterMs` (D613); one beyond the last closes once it has carried
  nothing, and held no socket, for `idleClosesAfterMs`; one gone before `settledAfterMs` is replaced
  only after a wait that doubles. The core holds 16 per network, and four per tab filled them with
  four tabs (staging, 2026-10-25). A connection counts as up only once the core's verdict holds it
  (rtcapi's `Verdict`); one the core turns away fails with `TurnedAway`, which `isTurnedAway` reads.
  A connection is replaced as one gone when a request on it heard nothing for `silentAtMostMs` and
  nothing of any request came over it for as long, or when it opens no channel: its data channels
  can stop while it stays connected, and every request after them waited in the same silence (the
  owner's Chrome, throttled and unthrottled, staging, 2026-10-29; VQ125).
  `src/rtc-transport.test.ts`, `src/rtc-connect.test.ts`.
- **A film's large chunk over WebRTC is fetched in parts over the connections up** (D613): one SCTP
  association's congestion window bounds what one connection carries over a long or lossy path. A
  GET of a chunk (`isSpreadable`: a `.m4s` of the chunk route, asked for whole and not paced) on a
  transport of two connections or more asks for its first `firstPartBytes` by Range, learns its
  length from the answer's `Content-Range`, and asks for the rest in as many parts as connections
  up, each on the one with the fewest under way; the parts are read as they arrive and handed on in
  order as one 200 with the whole's `Content-Length`. Once a rendition's chunk has come
  (`ChunkLengths`), its next is asked for in every part at once, sized by that length, the last to
  the chunk's end, with no wait to learn its length; a part past a shorter chunk's end is refused
  (416) and holds nothing. A chunk no longer than the first part, an
  init, a playlist, an API call and an image go whole on one connection, as does any chunk on a
  transport of one. An answer to the first part that is no part (a 425, any failure, a core that
  sends the whole) is the response as it came; a later part that fails before its head fails the
  chunk with its error or its answer, and one that breaks off fails the chunk's body, so the
  player's failure handling sees what one request would have shown it. A chunk longer than
  `spreadMostBytes` is fetched in two parts read only in turn, so no film is held in memory.
  `src/rtc-spread.test.ts`; the core's side, the chunk route answering Range,
  `TestChunks_AChunkIsAnsweredInThePartItsRangeAsksFor` (internal/core/api).
- **A WebRTC transport gives a freed room to what a person waits on before what is cosmetic**
  (D479; the client-server audit of 2026-11-13, finding 6): a request's rung is read from its path (`rungOf`), an image
  (`artPathPrefix`) and an interest note (`/interest/`) on the cosmetic rung, every other request,
  an API read, a press's, a film's bytes, above it. A freed room goes to the highest rung waiting,
  first-come within each; the cosmetic hold `cosmeticRoomsPerConnection` (6 of 12) of each
  connection up at most, so a read never waits behind a screenful of posters. The core's side of
  the channel (its credit, D273 §8) has no rungs. `src/rtc-transport.test.ts`.
- **A WebRTC connection's offer carries a video m-line that only receives** (`offerWith`), beside
  its negotiation channel: Chrome grows a connection's socket receive buffer from 64 KiB only for
  one with video, and with the small one dropped the core's packets above about 80 Mb/s before its
  data channels read them (idiosyncrasies.md; D397). The core answers it and sends nothing on it.
  `src/rtc-connect.test.ts`.
- **A WebRTC connection that never connects says how far it got** (`RtcUnconnected`): its ICE
  state, its connection's state and the kinds of the pair ICE selected, from `getStats`, never an
  address; `isSecureUnfinished` reads one whose ICE got through and whose secure connection (DTLS)
  never completed, which a page says as that, not as a network with no way to the core (the
  owner's Firefox 158, 2026-11-07; D441). `src/rtc-connect.test.ts`.
- **A WebRTC offer says what it gathered, and one with nothing past this device is gathered once
  more** (`gatheringText`, `isPastThisDevice`): its "offer sent" step names its candidates by kind
  and family ("1 host (mDNS), 1 srflx IPv4") and the errors gathering met by scheme and code
  ("turn 486"), never an address, a name or a credential; an offer holding no server-reflexive,
  relayed or literal-address host candidate is made again on a new connection, within what is left
  of `connectTimeoutMs`, and the second sent as it is, never a third (the owner's phone on a bus's
  Wi-Fi offered only mDNS host candidates, which the core drops, 2026-11-26).
  `src/rtc-connect.test.ts`.
- **A WebRTC connection asks a relay only once it has not connected without one, and the relay's
  UDP address before its others** (D559 §1, D561 §2): where its ICE servers name a TURN server, it
  climbs a ladder of attempts, each started beside those before it: first with every TURN URL taken
  out (`withoutRelayServers`); then with the relays' UDP URLs alone (`withUdpRelaysAlone`, a `turn:`
  URL that does not say `transport=tcp`), once the first has not connected `relayAfterMs` (3 s)
  after the core's answer, or at once when it fails after the answer; then with them all, once the
  UDP attempt has not connected `relayAfterMs` after it started (not after an answer: on a network
  that blocks UDP its gathering may take long before its offer goes), or at once when it fails. A
  configuration with no UDP relay URL has no UDP rung, and one with no other relay URL no last one.
  The first attempt the core holds is the connection and every other is closed. A first attempt
  whose offer reached no core, or any the core turned away, starts no rung after it; where all fail,
  the last rung tried tells the failure. A page's later connections start at the rung its network
  last connected through (`forgetRelayNeeded` resets that for tests). The hosted relay has few
  ports, and a browser allocates at each relay URL for each of its addresses: a phone with three
  addresses took six allocations a connection, and four connections passed the relay's 16 a
  credential, the TLS ones carrying nothing (production, 2026-11-26).
  `src/rtc-connect-relay.test.ts`.
- **A rung that asks a relay offers credentials good then** (D564 §3): a transport holds its ICE
  servers in `RelayCredentials`, and before a rung that asks a relay it fetches them again
  (`iceServersAgain`, the discovery's `/paths` by what the device holds by then, `connectThrough`)
  where they are within `relayCredentialMarginMs` of their expiry, which a TURN REST username states
  (`<expiry>:…`) and is otherwise `relayCredentialLifeMs` (15 min) after the fetch. The rung without
  a relay waits on no fetch; one that fails leaves those held offered. The page read them once, at
  load, so a page whose network changed past their life onto one only the relay carries could not
  reconnect (the owner's phone, production, 2026-11-26). `src/rtc-connect-relay.test.ts`,
  `src/core-target.test.ts`.
- **A WebRTC transport connects again within a bound once the network is back, in every browser**:
  a connection is gone when its connection's or its ICE's state is `failed` or `closed`, its
  signalling `closed`, or either state `disconnected` for `disconnectedGraceMs`, judged at each of
  their events and every `peerLookEveryMs` besides (`watchGone`), since Firefox does not move them
  together, and at once when the browser says its network changed (`navigator.connection`'s
  `change`, where it has one; a burst within `networkChangeBurstMs` is one sign, `onWayBack`),
  when one disconnected then or within `disconnectedGraceMs` after is gone without its grace and
  one connected is left; a try to replace it is given up after `openTryMostMs`, its signaller's post aborted;
  failures are tried again after a wait that doubles up to `replaceMostMs` (10 s), and at once on
  the browser's `online` event, which gives up a try under way; a try whose offer reached no server
  (`Unreached`: the signaller's post failed as fetch does with no network) after `unreachedRetryMs`
  (2 s), its wait started over, since Firefox on the desktop fires no `online` and came back ~45 s
  after the Wi-Fi did (VQ139's run; VQ197). The one replacement path is the
  transport's own (`gone`). A connection up after a time with none reports how long the page had
  none, why it took the last as gone and how its tries went, and the transport tells `onBack` then
  and on `online`; the session connection, given it as `pathBack`, connects again at once, as when
  its page is shown again. The owner's Firefox never connected again after a minute without Wi-Fi,
  and Chrome's session waited 28 s more, out of step (staging, 2026-10-29; VQ130).
  While its page is hidden, the transport's tries are paced (`HiddenPace`, `src/rtc-reopen.ts`;
  D482): one every `hiddenTryEveryMs` (10 s) at the soonest for `hiddenTriesForMs` (2 minutes),
  then none until the page is shown, when one is made at once; a page whose app says it needs its
  connection hidden (`isNeededHidden`, given to `connectRtc` or `connectThrough`) keeps the shown
  schedule. While it tries no more and holds no connection, a request is refused at once
  (`TriesNoMoreHidden`), as are those waiting as the tries stop, since waiting would last as long
  as the page stays hidden (D674). `src/rtc-network-loss.test.ts`, `src/together-connection-shown.test.ts`,
  `src/rtc-connect.test.ts`, `src/core-target.test.ts`.
- **A page's main-thread freezes are found one way** (`src/main-thread-freezes.ts`,
  `watchFreezes`): a long task of `mainThreadStallAtLeastMs` (1 s) or more where the browser
  reports them, else a timer's lateness on a page shown as it was set and as it ran. The player's
  notes of a playback and the web app's reports of every page's freezes both go through it; it is
  here so the app's home page watches without loading the player. Where the browser has long
  animation frames (Chromium 123 on, Silk 138) they are read in place of long tasks, and a freeze's
  report says what took its time: the frame's longest script, by what ran it, its function, file and
  place, the layout it forced, and the rendering (`longTasksOf`, `causeOfFrame`).
  `src/main-thread-freezes.test.ts`, `apps/web/src/page-freezes.test.ts`,
  `packages/player/src/main-thread.test.ts`.
- **An offer the core refuses as unproven is sent once more under what the device holds now, and
  then no more**: the discovery's signaller sends it again under its `fallback` (else its own key,
  when what was refused was `latest`'s), and what is answered proves the offers after; a second
  refusal is `KeyRefused`, a `RefusedForGood`, after which the transport tries no more, fails the
  requests waiting, reports it and tells `onRefused`. A signed-in Watch Together guest's offers were
  proven by the host's spent link for good, refused every 10 s (the owner's Firefox, staging,
  2026-10-29; VQ131). `src/discovery.test.ts`, `src/rtc-network-loss.test.ts`.
- **A load says what carries it, for a stuck chunk's log**: a transport names the connection
  carrying each request under way (`carrierOf`), its number among the page's connections, how long
  it has been up, what it carries and how long since bytes of any request came over it, and, for one
  it ended itself for its silence, why (`ended`), until that URL is asked for again; the page's
  media says it of a load by URL (`mediaCarrierOf`): that connection, the other origin it is
  carried over, or "http" (the owner, 2026-10-29: the logs are to show whether stalls are
  per-connection); under a discovery's loader, by the loader's word (`readMediaCarrierFrom`),
  except where that word comes back to this copy, as it does when the loader and the client are one
  build sharing it, which is answered from this copy's own state: asking itself, it ran the stack
  out inside hls.js's handling of each chunk that failed, a fatal "Maximum call stack size
  exceeded" (the owner's Chrome offline, staging, 2026-10-29; VQ134). `src/rtc-transport.test.ts`,
  `src/rtc-media.test.ts`.
- **On the WebRTC path, what the browser loads by itself goes over the transport too** (W2b): the
  service worker (`apps/web/src/sw.ts`, built on its own as one classic script) answers a WebRTC
  page's loads under `/api/v1/` by asking the page over a message port, and the page answers
  through its transport, signed in with its token; every other load, and every page on HTTP, goes
  as it would. The body is relayed ahead of the worker's reader, in order, up to
  `relayedAheadBytes` (1 MiB) in flight and queued, the worker granting room a quarter of it at a
  time, each piece's buffer moved rather than copied; one piece for each round trip through a busy
  page carried a Fire TV's chunks at 15–18 Mb/s (staging, 2026-10-28). The relay stays because the
  worker is the one way every load the browser makes by itself (images, a video's bytes, subtitle
  tracks, the client's files under a discovery's loader) reaches the core over the page's path.
  What the page's own code loads, hls.js's playlists and chunks among them, goes by the page's path
  directly (`sendOwnMediaLoadsBy`, `ownMediaLoadsSender`, which follows the path the page names at
  each load, D627 §4), signed as the relay signs: through the worker it was sent only once the
  page's code ran, 400–500 ms late on a Fire TV as the Play page drew (staging, 2026-12-06). A reader that gives the
  body up, as a seek does, cancels the page's load, and so does a load the browser aborts before its
  head came, as hls.js's of a chunk it gave up, where the browser tells the worker (its request's
  signal). `src/rtc-media.test.ts`, `web/apps/web/src/sw.test.ts`; through the real
  worker in Chromium and Firefox, `web/apps/web/src/sw.browser.test.ts`; in Chromium and Firefox,
  `web/e2e/webrtc.spec.ts` plays a film with no API request reaching the network; the Fire TV's
  speed, VQ115.
- **A worker keeps only a page's answer on its path, never its silence** (`askPathOf`,
  `loadAfterAsking`): a page on its core's own origin answers "http" (`sayMediaGoesOverHttp`), one
  under a loader says nothing until it carries its media, and one carrying it says so again to each
  worker that takes it over. Kept as HTTP, a silence sent every later poster of a tab still finding
  its core to its client origin's 404 (the owner's Mac, staging, 2026-10-29). Where the worker sent
  a page's media, and why, it tells the page (`PathNoteMessage`), which reports each note once
  (`reportPathNotes`); a page no live worker controls within `controlWaitMs` of asking is refused
  (`PageNotControlled`). Only the worker answers `workerProbePath`, so a page whose probe the
  network answers, or nothing does, knows developer tools bypass its worker (`isWorkerBypassed`,
  agent-failures A51). `src/rtc-media.test.ts`, `src/worker-control.test.ts`,
  `web/apps/web/src/sw.test.ts`.
- **A page and its service worker of different releases still carry every load, both ways**:
  `skipWaiting` and `clients.claim` hand a page still open to a newer worker, and a reloaded page is
  controlled by the worker before until the newer one claims it. The page's head says
  `relay: "credit"` and the worker grants room only to a page that says so, pulling a piece at a time
  from any other; the page answers a bare "pull" with one piece. A relay that spoke only its new
  protocol hung every load across a deploy and left staging's pages black (2026-10-28). A change to
  the relay's messages keeps answering the release before's. `src/rtc-media.test.ts`; against a
  frozen copy of the release before (`web/apps/web/src/test-pull-relay.ts`) through real workers,
  `web/apps/web/src/sw.browser.test.ts`; on devices, VQ115.
- **On the WebRTC path the session socket is a data channel** (W3): it asks to become a WebSocket,
  opens on 101, carries one text message per message both ways, and closes with the code the core's
  binary close message names, or 1006 when the channel just ends. `src/rtc-together.test.ts`; in
  both browsers, `web/e2e/webrtc.spec.ts` runs a session whose host opens no WebSocket.
- **A call's own Authorization wins over the session token**: a Watch Together member's
  requests carry their membership credential (D246 §3). `src/client.test.ts`. The generated
  types have no `Authorization` parameter: the document says it as each operation's security
  (D425 §6), so a call passes its own in `headers`.
- **Generated code under `src/gen/` is never edited by hand**; it is excluded from lint and
  formatting and regenerated from `api/openapi.json` (`make generate`).

## Read before changing

[D28](../../../docs/contributors/decisions/working-notes.md), [D66](../../../docs/contributors/decisions/working-notes.md), [D80](../../../docs/contributors/decisions/working-notes.md),
[D85](../../../docs/contributors/decisions/working-notes.md), [D154](../../../docs/contributors/decisions/working-notes.md),
[D120](../../../docs/contributors/decisions/working-notes.md),
[D191](../../../docs/contributors/decisions/working-notes.md), [D193](../../../docs/contributors/decisions/working-notes.md) §4, §6,
[D246](../../../docs/contributors/decisions/working-notes.md);
for Watch Together:

- [D250](../../../docs/contributors/decisions/working-notes.md#d250--a-watch-together-group-stops-only-at-its-own-sync-points-a-members-trouble-is-theirs-to-catch-up-on-from-what-is-already-being-made):
  the group stops only at its sync points; drift, catching up and the welcome's tuning.
- [D262](../../../docs/contributors/decisions/working-notes.md#d262--voice-keeps-working-on-a-bad-link-measured-honestly-sent-to-survive-loss-and-the-film-gives-way-to-it):
  voice on a bad link: its statistics, its codec settings, and the film giving way to it.
- [D264](../../../docs/contributors/decisions/working-notes.md#d264--a-follower-places-its-group-by-the-pong-with-the-shortest-round-trip-which-carries-where-the-group-is):
  a follower places its group by a pong.
- [D267](../../../docs/contributors/decisions/working-notes.md#d267--a-watch-together-membership-is-kept-by-the-browser-that-joined-or-by-the-account-of-whoever-is-signed-in-and-one-member-may-be-on-several-devices):
  hello's `sessionToken`: a signed-in person's membership follows their account.
- [D268](../../../docs/contributors/decisions/working-notes.md#d268--a-watch-together-player-corrects-drift-as-its-device-measures-it-places-its-group-by-recent-pongs-starts-at-a-moment-the-server-names-and-its-hosts-moves-are-taken-at-the-controls):
  a placing ages, drift is corrected as the device measures it, the group starts at a named
  moment, and a follower's own moves are marked.
- [D587](../../../docs/contributors/decisions/working-notes.md#d587--a-watch-together-leader-says-where-it-plays-every-5-s-and-its-best-placed-report-of-the-last-15-s-places-the-group):
  a leader reports every 5 s, and a pong that says the group moved places it anew.
- [D371](../../../docs/contributors/decisions/working-notes.md#d371--a-session-has-a-leader-that-plays-as-a-device-plays-alone-everyone-else-catches-up-to-it-and-a-cast-takes-its-senders-part):
  a session's leader plays as a device plays alone, and everyone else catches up to it.
- [D373](../../../docs/contributors/decisions/working-notes.md#d373--no-ones-stall-holds-a-watch-together-group-a-leader-stalled-past-a-short-grace-passes-the-lead):
  no one's stall holds a Watch Together group; a leader stalled past a short grace passes the lead.

[cut-a.md](../../../docs/contributors/design/plans/cut-a.md) §5;
[watch-together.md](../../../docs/contributors/design/plans/watch-together.md), Sync;
[standards/typescript.md](../../../docs/contributors/standards/typescript.md).

## Where to change

- The public surface: every module of `src/` but tests and `test-*` helpers, each by its own
  path (`exports` in `package.json`).
- The API types and client: regenerate; never edit `src/gen/`. The client's setup:
  `src/client.ts`; a GET revalidated by its ETag, its timeout, and a request sent once more
  (D891 §3): `src/client-answers.ts`.
- What this browser can play: `src/playable-formats.ts`.
- What a receiver of a cast does with its remote's choices of sound and picture, and how it tells
  the cast's session its film plays (`workedByTheRemote`, `toldTheCastHowItPlays`), apart from any
  framework (D555 §3), each change told once, in its playback (D905 §4): `src/receiver-panels.ts`.
- Waiting for a file the server is still making (`whenReady`, `textWhenReady`): `src/ready.ts`.
- How much a player waits to have loaded before it plays: `src/ready-ahead.ts`; the wait itself,
  before a start or a seek plays: `src/start-gate.ts`.
- Reading a refusal (`ApiProblem`, `dataOrThrow`, `throwIfRefused`), and writing a failure's
  cause to the console (`reportFailure`, the one place the client logs), with a player's failure's facts
  for the core's log and that log's body (`FailureFacts`, `clientProblemOf`, D590 §2), its upload in
  one log archive (`keepLogEntry`, `uploadLogEveryHalfMinute`, D901): `src/log-archive.ts`; the page's
  recent failures a problem report holds (`recentFailures`), and a stranger's reduced body for a
  page signed in to nothing (`strangerProblemOf`, D590 §3): `src/problem.ts`;
  a failure's stack trace, its entries in the client's own scripts alone (`traceOf`, D590 §3): `src/trace.ts`;
  what a page does not catch, reported as a caught failure is (`reportUncaught`): `src/uncaught.ts`.
- Watch Together: the wire messages and the browser's socket, `src/together.ts`; the
  connection (hello, ping and the minimum round trip, where the group is placed, state reports,
  commands, reconnecting),
  `src/together-connection.ts`, its socket checked as its page is shown again,
  `src/shown-check.ts`; who its roster says leads and follows, `src/together-roster.ts`; following
  the group with a video element,
  `src/together-follow.ts`, by where the group is and what a drift calls for,
  `src/together-drift.ts`, or leading it, `src/together-leader.ts`, its film put on by `src/together-put-on.ts`; voice's calls, `src/together-voice.ts`, its microphone, opened again as its device goes, `src/together-voice-microphone.ts`, each voice played at its own gain scaled by the device's Voices ↔ Film balance (`src/together-voice-gain.ts`, D768 §2), over the
  browser's microphone, RTCPeerConnection and Web Audio in `src/together-voice-browser.ts`.
