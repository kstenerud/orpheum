# @orpheum/player

Playback in the browser: hls.js, JASSUB and the subtitle layer, shared by the web app and the
cast receiver. MPL-2.0. It plays a prepared rendition with hls.js where the page has MSE, and
with the element's own HLS where it has only that, as on an iPhone (`src/hls.ts`), and levels a
film's loudness with a gain after the element's volume (`src/gain.ts`, D226).

## Invariants

- **A debug tool's cap and drop shape every chunk load of the tab in the player's own fetch**
  (`src/link-shaping.ts`, D380): with a cap, a load's bytes are let through no faster than it, one
  load after another as one link carries them, its stats saying the bytes as they come, so the
  bitrate controller sees a slow link as it would, over WebRTC and HTTP alike; while the tab is
  dropped, each load fails as a lost network's does. Nothing shapes a tab that sets neither.
  `link-shaping.test.ts`.

- **A played file's play reports are assembled once, here, for every player that reports**
  (`src/play-reports.ts`' `startPlayReports`, `src/play-video-events.ts`; D191, D243 §2, D555 §3;
  playback-assembled-once.md phase 2): the web's Play page, its Watch Together viewer's and the
  Google Cast receiver's regular cast each start the same reports, with the same stalls,
  standstills, picture freezes, unplayable qualities, steadiness, link speed and spread, notes and
  frames. What only a page knows (what asked a seek, how long each took, the start's decision times,
  sound and start gate, its path moves) comes in as `ReportContexts`, which the receiver hands none
  of; what the core's answers do is each sender's own. The seek to where a playback resumes is the
  assembly's too, made only where its playback does not start the video there itself
  (`isStartedByItsPlayback`, D626; phase 3c): `src/play-video-events-resume.test.ts`. A stalled player's move to a lower quality
  (`MovingDown`, D253) is the SDK's, with the share of the link a quality may take
  (`linkShareForQuality`) that this package's bitrate controller starts from too (phase 3c).
  `apps/web/src/play-reports-today.test.tsx`, `apps/cast-receiver/src/play-reports.test.ts`,
  `apps/cast-receiver/src/play-reports-answers.test.ts`.

- **A wait for data is watched over the chunks it waits on, as they come over the link**
  (`src/link-wait.ts`, the owner, 2026-11-17): from when the page's spinner shows, every picture
  and sound chunk on its way then or asked for after, a start's second picture chunk among them
  (D502 §2), its bytes come against the length its answer's head said (Content-Length), a chunk
  all come kept, one that failed waited on no more; it says nothing only while the core makes a
  chunk of it, its answer a 425 (until that chunk's head comes, or 5 s pass with no 425 again), and
  a request no answer of which has come is the link's, the core answering at once (D506 §4); its
  clock runs from the watch's start or the server's last chunk made. `link-wait.test.ts`, `chunked.test.ts`,
  `fetch-loader.test.ts`.

- **AirPlay is WebKit's own handover, and the wireless flag alone says whether it plays**
  (`src/airplay.ts`, `src/airplay-hls.ts`, D523): a playback offers the grant's master as the
  element's HLS `<source>` alternative each time hls.js attaches (hls.js removes every source as it
  does), and stops hls.js loading as the target becomes wireless; hls.js 1.7.4 detaches itself as
  WebKit moves the element to the alternative, and the playback's listeners then stop, so nothing it
  runs acts on the element during AirPlay. AirPlay is on as the flag rises and off only once it has
  stayed false `airPlayOffSettlesMs`, so WebKit's 100–150 ms flicker at its switch is no end. A
  sound changed during AirPlay is reloaded on the receiver where the film stands, playing or paused
  as it was. `airplay.test.ts`, `airplay-hls.test.ts`.

- **A chunked playback says whether it loads its lowest quality** (`isAtLowestRung`, D506 §3): the
  quality it loads, not the one playing, which a film waiting at its start has none of, at or
  below the lowest the bitrate controller may choose; never before it loads one, nor where the
  browser chooses its qualities itself. `chunked.test.ts`.

- **A page that does not play loads no hls.js** (the web audit of 2026-12-08, F1): it reads the
  player from its second entry, `@orpheum/player/without-hls` (`src/without-hls.ts`), which names
  only modules that reach neither hls.js nor JASSUB. The package's own entry, `src/index.ts`, is for
  a page that plays: whatever reaches it reaches every module it names, and the bundler places a
  module by what reaches it, not by what is used of it, so a page that took two small functions
  from it loaded hls.js. `apps/web/src/home-imports.test.ts` builds the client and holds the pages
  that load hls.js before they run to those that play.

- **Never imports an app.** `package-not-to-app` (`web/.dependency-cruiser.cjs`).
- **Its play report is the API's own shape**: `PlayReport`, `PlayEvent` and `PlaySpan` are
  derived from the SDK's generated types (`src/report.ts`), so a field the API renames fails
  `tsc -b` here instead of drifting from a hand copy.
- **Talks to the server only through the SDK**: a playback session asks, reports, says its
  interest and lets go by the SDK's calls, and its player is handed URLs the SDK produced.
  `no-restricted-globals` bans `fetch` and `WebSocket` outside `packages/sdk`. (hls.js's
  own requests for media segments are the library's, not ours.)
- **A played file's playback is one session** (`src/playback-session.ts`' `PlaybackSession`,
  `src/playback-ask.ts`; playback-assembled-once.md §2, phase 3a): it asks the core (a person's own
  playback, or a Watch Together film by a membership), takes the warmed next episode where it is
  the file's, attaches the player where its view says, reports, re-asks at a chosen dynamic range
  (and a group's at a dialogue boost turned on over a film off its ladder, which has no boosted mix),
  and lets go as its view ends it; a lost playback and interest it handles by its view's
  `PlaybackRules`. It gives state, never words, and never plays or pauses the video; no answer of
  the core's stops it (D643). A decision for an ask overtaken, or for a session
  ended, is let go of where the session asked for it (a view's own `asks` keep theirs). Its view
  attaches each video to it (`attach`, which hands back the `Attachment` the view releases as the
  video goes): the receiver once, for the session's own player to play each playback in. A group's re-ask starts where its view says (`startAtMs`), the core having
  started it where the group is. An own ask asks its start window by its cause and place, as a
  person's start does (`askOnce` by the sdk's `windowAskedFor`; D633, B7): the receiver's first film
  from its sender's place as a place picked (`castOver`), a re-ask where the film plays. A view that
  plays a playback in its own player attaches its video with it (`ViewsPlayback`, the web's
  pages) and gets none started: the session reads that player's link and failure as the view
  tells its `PlayerSeen`, a failed one reporting no stall (D533 §3), and says in its `playing`
  state where a stall's lower quality is ready (`movedDown`, D253). Each start is where the view's
  `startAtMs` says, told the ask (`SessionAsk`: why it was asked again, from where, and whether it
  opens one again). A lost playback is opened again paused or playing as the person left it
  (`watchPersonsPause`, the owner's test, 2026-10-18), a pause its view says is its own said of
  nobody (`isNoPersonsPause`). For the Play page (3c) it also takes the view's own asking (`asks`),
  opens the playback again where its copy of the film's own picture or sound was given up where its
  rules say so (`shouldReopenWhenCopyGivenUp`, `whenCopyGivenUp`; D323 §2, D533 §2), and where its
  media is back (`mediaBack`), a load that failed for good while its film could be read at most
  three times in a session (`LoadFailedAsks`); a playback's reports run on its view's video until
  the view lets it go, a lost one asked for again from where that video has got to as the core
  answers (`shouldReportUntilItsVideoGoes`), and its reports seek a video to its start as its media
  loads (`shouldSeekToTheStart`). The Google Cast receiver, the web guest's page (3b) and the Play
  page (3c) play in it, each by its own `PlaybackRules`. `playback-session.test.ts`, `load-failed-asks.test.ts`,
  `persons-pause.test.ts`, the receiver's `device-answers.test.ts` and `guest-part.test.ts`, and
  the web's `play-reports-today.test.tsx` and `play-group-reports.test.tsx`.
- **Says no words.** A failure is a code (`PlaybackFailure`, `src/failure.ts`), never English or
  the browser's or hls.js's text; the app puts each in the viewer's words. Beside it goes what
  failed, for the core's log alone, never the viewer (`PlaybackFailed`): hls.js's error type,
  details, whether fatal, its message, the answer's status and what carried the load
  (`hlsFailureText`, `src/diagnosis.ts`), where the page's words alone said "the browser gave no reason"
  (staging, 2026-10-29). `failure.test.ts`, `load-again.test.ts`, and the app's `play.test.tsx` for
  the words and `play-failure.test.tsx` for the report.
- **A player playing a file as it is measures its link from how fast its buffer grows**, times
  the file's average bit rate, counting only time the element spends loading, never the pauses
  between loads, and starting afresh at a seek elsewhere; the estimate is the lower of two moving
  averages, so it falls fast and rises slowly (D247 §1; slow-links.md §2). `link.test.ts`.
- **A stall is a wait for data, while playing, of at least `stallAfterMs`, after the player has
  played since its last seek**: a seek's loading, a first load and a brief wait are not
  (D247 §2); and a load that has left it unable to play for each `slowLoadAfterMs`, counted only
  while the wait is the link's: never while it is paused and nothing asks it to play
  (`isAskedToPlay`, @orpheum/sdk: a film page's hidden player is not asked), nor while its chunk
  on its way waits on the core, which answered 425 (`isAwaitingTheCore`). `stalls.test.ts`,
  `chunked.test.ts`.
- **A chunked playback's every choice of quality is a bitrate controller of our own inside
  hls.js** (`src/abr.ts`, set inside hls.js by `src/abr-controller.ts`, its rules in
  `src/abr-choice.ts`; D265), choosing by its own estimate of the link, the centre in log space of
  the last five chunks that measured it, each counted once, Huber's, a sample further than two
  spreads from it counted as if that far, so no one sample rules it (`src/link-estimate.ts`;
  hls.js's estimator is still fed, for hls.js's own readers; D352 §2, revised 2026-10-29), the link
  its device last measured on its network, as its offer says it, counted among them as up to two
  samples, fewer as it ages, until two of its own agree against it or its own fill the five (P2),
  and the spread it reports with its speed kept by the core beside it for the next start: a playback's
  own start on its ladder chooses its first quality before anything loads from that remembered link,
  by the rule every later choice plays by (`steadyLevel`, nothing loaded ahead), so the first chunk is
  of the quality it plays and no switch lands as playback begins (`shouldStartByRememberedLink`; D381,
  a Fire TV blinking black as a low first rung switched to the top at play); a player that remembers
  nothing, a stalled player's lower quality and a start the page chose itself start at the quality
  given (D257 §2), never probing the lowest first, whose chunks are made only for a player that needs
  them (D247 §10), `abr-start.test.ts`;
  a start its node's speed held below its link and upload, as its offer says
  (`isStartHeldByNodeSpeed`; start-quality-by-node-speed.md §2), starts at the quality given, its
  remembered link notwithstanding, and, once `jumpsWithAheadSeconds` (10 s) is loaded ahead and the link has
  a confident estimate, starting or not, raises its ceiling once, its holds skipped, to the highest
  quality the step-up would call the link's (`highestCarried`), under a quality unplayable here and
  the data cap; a link carrying nothing higher then spends the jump; a stall, a chunk given up or a
  quality found unplayable after the jump lowers the ceiling back to where it jumped from, once, the
  jump a step up and so its failure a swing, and the step-up climbs from there a quality at a time by
  its holds; a start not held never jumps (`src/start-jump.ts`; §4, S4), `abr-jump.test.ts`;
  while starting, until the video played 20 s and its samples settle the ceiling (it is the same
  with any one left out, P5) or four measured the link, a choice below the ceiling is the next
  chunk's alone, and only a chunk given up or a stall lowers the ceiling, which
  at the end becomes the highest quality the confident estimate carries, no higher than the start
  (D352 §1), the confident estimate being the estimate's lower bound for a choice held over many
  chunks, e^(centre − z × spread / √n), z 1.28 with nothing loaded ahead, 0.84 at 10 s and 0 from
  20 s (`boundDeviationsByAheadSeconds`), where it was the estimate over one plus its largest recent error
  (P4); holds the quality loading against any reading of the link, the
  next chunk's choice and the ceiling alike, while `holdsQualityAheadSeconds` (20 s) is loaded ahead,
  noting the hold (D352's revision of 2026-10-28); gives up a slow chunk on its
  way, playing or not, by that chunk's own rate, for the highest quality below it the link's estimate
  carries, its sample counted in it, never by that one chunk's rate (D382 §1), the lowest too, a sample of the link only while its bytes were
  arriving (within `arrivingWithinMs`, and `measuresFromBytesAtLeast` of them after its first
  arriving piece), over the time from that piece to the give-up, and one stuck, or with only its
  first piece, no sample (D382 §2), and never one whose arrival a long task of the page overlapped
  (the browser's own, of 50 ms and more, where it reports them; `src/abr-busy.ts`), which is no
  sample either, as a loaded one is not, each such chunk noted with the task's length (D382 §3), lowering the ceiling to the quality it is given up for,
  one below its own at least, down to the lowest, while starting too, a stuck one as one measured
  (D506 §2, amending P3's "no further than the estimate carries"), a drop either way, and noted always; takes a share of the link that rises with what
  is loaded ahead; steps up after its steadiness level's hold with `stepUpBufferMs` loaded ahead,
  as far as the confident estimate carries at the level's headroom, several qualities at once only
  at level 0 with samples that agree (D352 §2); raises its level, which doubles the hold, at a climb
  that falls back within twice its hold and at a second drop (a chunk given up or a stall) within
  ten minutes, and relaxes it one level for each ten minutes with neither, each Watch Together
  player its own (`src/steadiness.ts`; D352 §3–§4), starting at the level its offer says, the one
  its device last ended at on its network as the core remembers it (D352 Q2); holds the film to half the link while voice is
  live; and counts neither a chunk from the browser's cache, as its Resource Timing says or, where
  it does not, a load under 10 ms, nor one its pace held back as a measure of the link, and counts a
  chunk that does by its bytes after its first arriving piece, its load's first progress
  (`src/first-piece.ts`), from that piece to its last byte, never the wait for its first (D247 §9):
  a transport that delivers in pieces brings the first with the first byte, and a Fire TV's chunk
  given up with only its first 128 KiB measured a 20 Mb/s link at 680 kb/s (D382 §2); and counts
  a chunk under `measuresFromBytesAtLeast` only with others of its quality each asked for within
  `backToBackWithinMs` of the last one's end, as one sample once their bytes reach it, in its own
  estimate and not hls.js's (`SmallChunkRun`, D414 §3; `abr-choice.test.ts`, `abr-measure.test.ts`). It
  reports its estimate as the link's speed, never a bound of it and never from a lone first sample
  (D352 §1), with its spread, and its steadiness level, with every play report (D352 Q2, P2); and notes each choice with what it rests
  on, and its last five samples in every stall's and seek's report, in their own `linkSamples`
  beside the steps (D352 §5), and tells each switch of quality why it was chosen, with the samples
  then, for a Watch Together player's note (`whyChose`); and with every play report its notes on its
  link since the last, which the core logs (`linkNotes`): its prior, each sample with the time the
  estimate before it expected and its next-chunk bound's, "below" when slower than the bound, so the
  bound's calibration can be read from the log, and each chunk given up or stuck with the transport
  and WebRTC connection that carried it and how long since that connection last delivered bytes
  (P6; the owner, 2026-10-29), and each of its quality steps, as `step: …`, so a solo play's steps
  reach the core's log as a Watch Together player's do (D382 §4). A quality whose video, asked to play, stands still while its chunks arrive is
  given up as one the device cannot play, with every quality above it, and reported (D266); its
  standing still counts only while the video holds `standsWithAheadAtLeastSeconds` (1 s) of what it plays
  ahead, picture and sound, by its own buffered ranges, never hls.js's picture alone, and while its
  loads arrive, afresh at each chunk that fails, sticks or is given up, at each ask to load on after
  hls.js stopped its loading, and while the browser is offline; each quality judged unplayable, and
  each long standing still not judged, is noted with why. A minute's outage stood a video 0.07 s short
  of the end of what it held, hls.js saying 33.9 s loaded ahead, and the top quality was given up for
  good (a local reproduction, 2026-10-29; VQ135). A chunk of the film's own picture, copied, that the core
  cannot make (422) gives the copy up so too, where a quality is below it, rather than being stepped
  over (`skipChunksNotMade`): the core offers the twin in its place, and the page reopens there
  (D323 §2); file 17099's copy was refused at the bounds of every run, each chunk stepped over in turn
  (staging, 2026-11-16; D500 §2; `skip-unmade.test.ts`, `abr-decoding.test.ts`). A chunk of a
  track's own sound, copied, that the core cannot make (422) is not stepped over either, nor does
  it end the playback: the player stops loading and sends its video a `playerOwnSoundGivenUpEvent`
  from where it stands, once, for the page to start the playback again there, which the core offers
  the sound it makes (film 20597 on staging, 2026-11-22, its 404 failing the page before; D533 §2;
  `skip-unmade.test.ts`). `abr-outage.test.ts`, `abr-choice.test.ts`, `abr.test.ts`, `abr-first-piece.test.ts`, `abr-given-up.test.ts`, `abr-busy.test.ts`, `abr-trust.test.ts`, `abr-measure.test.ts`,
  `cache-hit.test.ts`, `link-estimate.test.ts`, `steadiness.test.ts`, `step-up.test.ts`,
  `diagnosis.test.ts`, `chunked.test.ts`, `report.test.ts`.
- **A chunked playback never waits for good on a chunk stuck on its way**: one the core answered,
  nothing of it arriving for `asksAgainAfterMs` (8 s), is aborted and asked for again at whatever
  quality is chosen next, the lowest too, each time in a row waiting twice as long, up to
  `asksAgainAfterAtMostMs` (16 s), until a chunk loads; it is no sample and lowers nothing, a stuck
  transport being no slow link; each is noted with which time in a row it is, how long it waited
  and what carried it, and each chunk whose load failed or timed out is noted with what carried it.
  One not yet answered is hls.js's to time out, since the core may hold it while it makes it.
  Waited for, a chunk stuck after 19 bytes over WebRTC held the owner's Chrome, throttled and
  unthrottled, for good (staging, 2026-10-29; VQ125). `abr-stuck.test.ts`.
- **A chunk lost with its connection is asked for again at its quality**: a load nothing answered
  (`unansweredStatus`, 0) while the browser is online is asked again by hls.js `unansweredAskAgainCount`
  (4) times in a row, 250 ms, 500 ms, 1 s and then 2 s later, before hls.js takes it for its quality's failure and
  tries a lower one (`chunkLoadPolicy`); the transport holds it until a connection is up, so it goes
  on the one that replaced the lost. The core's own words, its 404, 422, 429 and 503, fail as before.
  Taken for its quality's failure, a chunk lost with its WebRTC connection forced the owner's Firefox
  from level 5 to 4 for a minute and left a 0.17 s hole (staging, 2026-11-12; idiosyncrasies.md).
  `load-again.test.ts`, `chunk-load-policy.test.ts`.
- **A chunk the core is making is asked for again on a flat wait**: after the core's 425, a chunk
  (or an init) is asked again every `chunkAskAgainFirstMs` (250 ms), the wait never growing and
  never lengthened by the other stream's 425s, for `chunkBeingMadeWaitMs` in all (`beingMadeRetry`,
  handed to hls.js by `ChunkErrorController`, the error controller `chunkedHlsConfig` gives it). The
  load still fails with its 425, for link-wait, the bitrate controller and the diagnosis. hls.js's
  back-off after it, doubling to 2 s with a count the picture's and the sound's chunks share, put a
  cold start's second stream's first chunk at 1.4–3.4 s, its node having it at 0.6–1.2 s (staging,
  2026-12-06; the owner, 2026-12-06; D623). `chunk-load-policy.test.ts`, `chunked.test.ts`.
- **A chunk the core is making is waited for beside its 425, and asked for again at the answer**:
  the stream controllers `madeWaitingControllers` gives hls.js send a HEAD of the chunk
  (`chunkMade`), which the core holds until it is made, for up to 30 s, and set hls.js's
  `retryDate` past the wait, then to now at its answer. The wait goes by no hls.js loader, so its
  bandwidth estimate never sees it; a seek, a change of quality or sound, a stop and hls.js's end
  abort it; a wait that fails or outlasts `chunkMadeWaitAtMostMs` falls back to the flat 250 ms for
  the rest of that chunk's wait, which stays `chunkBeingMadeWaitMs` in all. Link-wait counts the
  chunk the server's while its wait is held (`heldByTheCore`) (D625 §2). `chunk-made-wait.test.ts`,
  `link-wait.test.ts`, `chunked.test.ts`.
- **A chunked playback never ends at a load that failed**: a fatal hls.js error that only stopped its
  loading, any but the media's own (MEDIA_ERROR, MUX_ERROR) and the core's 429 and 503, which have
  their own answers (`isLoadStopped`, `src/failure.ts`), is marked recovered, so it is no failure,
  and hls.js is asked to load on from where the playback resumes (`resumePositionOf`,
  `src/resume-position.ts`): where the video stands, or, while a rebuild of its decoding has put the
  video at 0 and hls.js has not yet loaded enough to start, where the rebuild resumes from, which hls.js
  seeks the video to once loaded there; asked from 0, a film given up at 68 s started again from its
  beginning when the link came back (a local reproduction, 2026-10-29; VQ135); after the same waits as a chunk stuck
  on its way, in one count of times in a row (`ChunkOnItsWay.askingAgain`), and at once when the
  browser is back online (`loadOnAfterFailures`, `src/load-again.ts`); what is
  loaded plays on meanwhile, the page showing only its wait. Each is noted with what failed and what
  carried it, the time in a row and the wait, and each ask with why then. Taken as the end, a load
  that failed while the owner's Chrome was offline stopped its playback for good, though the link
  came back (staging, 2026-10-29; VQ125). `load-again.test.ts`, `resume-position.test.ts`.
- **A fatal decoding error (hls.js's MEDIA_ERROR) is recovered once before it fails the playback**,
  as hls.js's own guide asks: hls.js's decoding is built anew from where the playback resumes
  (`resumePositionOf`; `recoverMediaError`, `loadAgainFrom`, which also recovers a hole it cannot step over, D266) and
  the error marked recovered, so failOnFatal passes it by (`recoverFromDecodingErrors`,
  `src/decode-recovery.ts`); a second one within `decodingRecoveryWindowMs` (30 s) of the last
  recovery, the rebuild not having mended it, gives a chunked playback's quality loading up as one
  the device cannot play (D266, `canGiveUpLoading`, `giveUpLoading`), loading again below it, which
  has a recovery of its own: a TCL TV's browser said it played HEVC and failed to decode the film's
  own HEVC picture at every rebuild, each playback failing though H.264 qualities were below it (the
  owner's test, staging, 2026-11-06; `abr-decoding.test.ts`, VQ268). At the lowest quality, or a prepared
  copy's, it is not recovered again, and fails as today, and
  v1.7.3's guide no longer recommends `hls.swapAudioCodec()` first ("should no longer be required
  and is not recommended"). MUX_ERROR is left to fail as today too: the guide's own sample code has
  no case for it either. Each attempt and its outcome is noted (the owner, 2026-10-29).
  `decode-recovery.test.ts`. A chunk of picture the browser refuses to append, which hls.js does not
  make fatal but recovers itself, switching down and rebuilding the media, leaves its quality, with
  every one above it, never chosen again in that playback (`isAppendRefused`, `appendRefused`), and
  is reported as a quality given up is, so a film's own picture refused is not offered that device
  again (D629): a Fire TV stick refused film 219's own picture and stepped back up to it 42 s later,
  to be refused again (staging, 2026-12-06; `abr-refused.test.ts`). The video's own decoding
  error (a MediaError of code 3), which hls.js only logs, gives the film's own picture up at once
  where the video stands, by the standstill's give-up, when it is the quality playing and loading
  (`recoverFromDecodingErrors` given the video, `giveUpLoading`); the browser's pause at the error
  is no person's (`watchPersonsPause`), so the playback opened again plays on: Chrome on a Mac paused
  file 59121 at its picture coded as fields, nothing being appended, until a press and the
  standstill gave it up 17 s later (staging, 2026-12-11; `abr-undecodable.test.ts`, VQ487). A ladder
  quality's is recovered once, then given up at a second within the window, in the same window and
  count as hls.js's fatal decoding error: one fault both tell, the video still in the error taken,
  counts once (the owner, 2026-12-11). Every rebuild of the media in place (`recoverMediaError`:
  ours, at a decoding error, a standstill, a hole, a chunk judged unplayable or a chunk not made;
  hls.js's own, at a refused append) leaves the video paused with no pause event, so a video the
  person had playing plays on once rebuilt, through its start gate, and a person's pause stays a
  pause (`playOnAfterEachRebuild`, `src/play-on-rebuilt.ts`, `play-on-rebuilt.test.ts`). A quality given up already is never given up, told or rebuilt again
  (`#dropFrom`, every give-up's one way), as a refusal hls.js tells twice would otherwise be.
- **A chunked playback keeps its sound's place as its quality moves between audio groups**: the
  top of a film's ladder plays its own sound in a group of its own, every group in one order
  (D368 §3), and the rendition playing, or chosen, is set again in each new group before hls.js
  matches one by name and channels, in the form of the sound loaded, so hls.js keeps the sound
  loaded and loads the new one on from its end; and a sound the person chooses, the dialogue boost
  turned on or off, is the one way a sound changes as the film plays, a prepared rendition's too: the
  sound loaded plays on while the new one's chunk at the playhead is asked for, starting the server
  making it, and the new one is heard from that chunk once it has loaded, each choice noted with its
  cause and again as it is heard; a boost turned on at the top of a film's ladder, the sound loaded
  thrown away, froze it 2.2 s (staging, 2026-10-29) (`keepAudioRendition`, `src/hls.ts`; D368's
  revision of 2026-10-28; idiosyncrasies.md). Another audio track chosen cuts in at the choice
  instead, the sound loaded thrown away and the picture waiting there for the new one's chunk: the
  old language played on 1 to 3 s and the new one cut in with a gap at the seam, which the owner
  does not accept where a wait at the choice is fine (Chrome on staging, 2026-11-01; D400). A
  choice's `onHeard` is told only once its sound switched in, so a gain of its own is applied then,
  never to the old sound still playing; the element's own HLS says it cannot switch in place
  (`canSwitchSoundInPlace`), and the page asks again (audio-switch-and-retiming-2026-11-01.md §1.2).
  A Chromecast's receiver seeks to where it plays as another track is heard, its decoder otherwise
  playing on the old track's sound it had queued, told first as the player's own move so Watch
  Together takes it for no person's (`seekWhereItPlays`, `src/sound-switch-seek.ts`; the owner's
  Chromecast, staging, 2026-12-31; idiosyncrasies.md). `hls.test.ts`, `sound-switch-seek.test.ts`,
  the receiver's `sound-panel.test.ts`.
- **Which of a film's ladder sounds plays is decided here, once, for every view** (`src/ladder-sound.ts`,
  playback-assembled-once.md phase 4): a sound is its ladder rendition by its place among the
  decision's sounds, each track's standard mix then its boosted one, the original's none; a film
  starts on the boosted mix where the boost is on and the track has one, else on its master
  playlist's default (`ladderStartingAudio`); another track chosen plays its boosted mix only where
  the boost is on and it has one (`playTrackChosen`); and a choice switches in place only where the
  ladder has the sound and the player can (`chooseSoundInPlace`), else nothing is switched and the
  view decides (the Play page asks for the film again; a guest's page and a receiver play on). The
  web's Play page, its guest's page and the cast receiver's sound panel all call it, and their tests
  hold each to the same vectors, `testdata/sound-choice.json` (D642): the web app's and the
  receiver's `src/sound-choice.test.ts`. `src/ladder-sound.test.ts`.
- **A file played as it is switches its own track in place only where the element lists its
  tracks** (`audioTracks`, Safari's; Chrome and Firefox keep it behind a flag), found by the
  feature, never the browser's name (`switchOwnTrack`, `src/own-tracks.ts`; the owner's answers of
  2026-10-31). `own-tracks.test.ts`.
- **A player that is not a follower, alone, a cast's receiver or a session's leader, starts, and
  plays on after a seek, only once what it loaded ahead, picture and sound both, outlasts its next
  chunk's expected load by `readyAheadOfNextChunkPercent` (150 to start)** (the owner,
  2026-10-28): a chunked playback tells the SDK how long its next chunk is expected to take, the
  chunk after what is loaded on the quality hls.js loads, its byte range's size, else its length at
  that quality's average rate, over its controller's next-chunk bound, e^(centre − z × spread ×
  √(1 + 1/n)) at what is loaded ahead, plus the median wait of its samples' first bytes: from the
  link its offer says its device last measured on its network (D257 §1) alone before any chunk,
  and blending in each chunk after, never the first chunk alone (D352 §1: a Fire TV's first chunk
  at 28 Mb/s on a 9.6 Mb/s link started it with 1 s loaded, and two samples outvoting a link
  remembered at 17 Mb/s started one on 753 kb/s, staging, 2026-10-28; P5), each start's and seek's
  wait saying which it rested on (`nextChunkLoadFrom`) (`src/next-chunk.ts`); one with nothing
  remembered and nothing measured waits for `refillAheadMs`. A heavy next chunk is waited for by
  its size too, its bits over `heavyChunkLoadKbps` (20 Mb/s) where that is more, never more than
  `refillAheadMs` nor what hls.js loads ahead: the testing Fire TV started with 3.2 s loaded, its
  24.4 MB next chunk reckoned at 2 s took 8.8 s, and it stood 1.3 s (staging, 2026-11-12; the
  11-25 batch's item 5). The
  wait comes before the `play()`, never as a play, a pause and a play: the page's video has no
  autoplay attribute, and its start gate plays it (the SDK's `start-gate.ts`), pausing a playing
  video as it seeks to where too little is loaded, before it can play there. A Fire TV played at
  canplay with 1.6 s loaded and stalled (idiosyncrasies.md). `next-chunk.test.ts`, the SDK's
  `start-gate.test.ts`, the app's `start-gate-play.test.ts`.
- **A playback's start asks for its second picture chunk as it asks for its first** (D502 §2):
  hls.js loads one chunk of a kind at a time, asking for the next once the last is appended, and a
  Fire TV's first frame waited on chunk 1, asked 115–200 ms after chunk 0 arrived
  (start-chain-2026-11-16.md). The chunk loader's read-ahead (`src/start-read-ahead.ts`) loads the
  chunk after the start's first on its quality, once; hls.js's next ask takes it, the load under
  way or its answer kept, and an ask for another chunk gives it up. hls.js 1.7.3 has no setting
  for it, and a longer first chunk would change every film's grid and help only a start from 0.
  `start-read-ahead.test.ts`, `chunked.test.ts` ("a playback's chunk loader").
- **The playlists a playback's start was answered with are handed hls.js as loaded** (D502 §3):
  its playlist loader (`src/loaded-playlists.ts`) answers the master and the starting quality's
  and sound's playlists from the offer's `playlists`, once each, and asks the core for any other,
  so the start's first request is its first chunk's. `loaded-playlists.test.ts`.
- **A playback's first chunks are asked for as its start is answered** (D627): the answer's
  playlists name each stream's init and the chunk where it starts, and the page asks for them at
  the answer (`askStartAhead`, `src/start-asks.ts`, which reads no hls.js), not once the player is
  drawn and hls.js made. The chunk loader takes each for hls.js's own ask of it
  (`src/start-asks-loader.ts`), the load under way or its answer; one that failed, a chunk still
  being made (425) among them, is hls.js's to ask, and one never taken is given up after 15 s.
  The build keeps the asks a chunk of their own, loaded before the player's (the app's
  `home-imports.test.ts`). `start-asks.test.ts`; the app's `watching.test.ts` ("a playback's first chunks").
- **Where the page carries its media, every load hls.js makes goes by the page's own path** (D627
  §4): the app hands the player the SDK's `ownMediaLoadsSender()` as its `fetch`, and
  `src/fetch-loader.ts` makes each playlist, init and chunk load by it, past the service worker,
  which would only ask the page for it again and be answered once the page's code runs. Its loads
  are timed out, retried by their policy, measured (first byte, bytes come, end, bandwidth) and
  their numeric headers read (a 425's `Retry-After`) as hls.js's own `XMLHttpRequest` loader does,
  so stalls, give-ups and the choice of quality read them alike. Where the page carries none, at
  its core's own address, hls.js loads by `XMLHttpRequest` as before. `fetch-loader.test.ts`; the
  app's `ladder-playback.test.tsx` and `watching-preload.test.ts`.
- **Every play report carries the frames the video showed and dropped since the last**, as its
  browser counts them (`src/frames.ts`), none where it counts none; the core logs a report that
  dropped more than 1% of them. `frames.test.ts`.
- **A film's player holds a screen wake lock while its video plays on a shown page**, lets it go
  when the video pauses or ends, asks again when the page is shown, and plays on without one
  where the browser gives none (D287). `wake.test.ts`.
- **A chunked playback keeps `keptBehindSeconds` (30 s) of what it played in the browser's buffer**, not
  hls.js's everything, so a weak device's memory holds no film's played minutes (the efficiency
  audit's finding 5). `chunked.test.ts`.
- **A chunked playback loads ahead `loadsAheadBelowTopSeconds` (30 s) below the top quality it may load
  and `loadsAheadAtTopSeconds` (60 s) at it**, the top being the ladder's below any quality found
  unplayable, never a ceiling of the moment; **no further than a third of the browser's memory for
  its picture** at the quality's average rate (`videoLimitBytes`: Chromium's 150 MiB, 30 MiB on a
  Chromecast, on a Fire TV by its model code, or where `navigator.deviceMemory` says 1 GB or less,
  about 100 MiB in Firefox, 100 MB in WebKit; or the limit worked out from what the device has shown, if lower), **nor than a third of its memory for its sound** at the sound's own rate, read from its
  chunks as they load (`soundLimitBytes`: Chromium's 12 MiB, 2 MiB on the same weak devices, about
  30 MiB in Firefox, 100 MB in WebKit; a film's own copied 5.1 ran a Fire TV's full twice, staging,
  2026-10-29), but never below 20 s for either, a floor whose bytes the buffer cannot hold being
  noted and left to hls.js's cut; and no further than its Watch Together group's runway
  (D285 §2), hls.js's own cut after the browser refused a chunk for its memory, which nothing undoes,
  a runway lifted included, or what its page says (the film page's preload). hls.js's 60 MB never
  stretches it, as it did to ten minutes of 360p. With each play report its notes on its link say
  the target at each change, with its bytes and what bounds it, each buffer run full with what was
  loaded, the device's memory and the limit assumed, and how long each step up took to show
  (`src/forward-buffer.ts`; forward-buffer-2026-10-29.md P1, P2 and P6, accepted by the owner
  2026-10-29, "Agreed with your recommendations"; its P3, replacing loaded low quality on a step up,
  is not to be built). `forward-buffer.test.ts`, `chunked.test.ts`, `hls.test.ts`,
  `abr-trust.test.ts`.
- **A chunked playback steps down only the chunk of picture that does not fit** (D464): each chunk
  is counted by its own bytes at each quality (its playlist's `EXT-X-BITRATE` on the film's own
  picture, else its average, a made quality's peak over the chunk and its encoder's 2 s,
  `madeBufferSeconds`), and a chunk loads at the quality chosen where it and the chunk held before it fit
  in `roomShareOfBufferLimit` (90%) of the picture buffer's limit, else at the highest below that
  fits, else at the lowest, each quality judged by the chunk loaded next: the one after the chunk the
  picture loaded ends in where any quality holds that one, else it (`nextChunkOf`); a switch of
  quality, up as well as down, loads no chunk again that it holds at another (D503 §4; a Fire
  TV's switch loaded a held chunk again at 22.8 MB, file 1504, 2026-11-15; idiosyncrasies.md;
  `src/no-chunk-again.ts`, `no-chunk-again.test.ts`). A stepped-down chunk asked again, as after
  a 425, is asked at the quality it stepped down to, never higher, while less than its length is
  ahead (D503 §3, `StepDown`). hls.js's echo of the step-down is no quality forced (D266). The picture
  is loaded ahead no further than lets the next chunk, at the quality chosen, fit beside what is
  held, even below the 20 s floor, read again at each chunk of picture buffered. **The limit is
  worked out from evidence, never kept** (D651): the device keeps, in the browser's storage for its
  user agent alone, the most picture it has held at once, which only rises, and its eight latest
  refusals, each what was held as it came and the chunk refused, a bound the buffer is smaller
  than. A refusal bounds the rest of its playback at once, never below the most held; across
  playbacks, the limit is the second-tightest bound of refusals of two playbacks or more, a refusal
  the most held contradicts, or no less than the table's, being noted and not kept; one whose
  refusals have grown a week old (`refusalsTestedAfterMs`) is tested a step above
  (`testedShareAboveLimit`), held past and dropped, or refused and renewed (`src/picture-evidence.ts`,
  `picture-evidence.test.ts`). Each step-down is noted, and said
  as why its quality was chosen. The first chunk past the next that will step down, over as many
  chunks as the buffer holds and at least `foreseenChunksAtLeast`, is told the video by its
  quality's stream and start (`playerForesawStepDownEvent`, the sdk's, which a page reads without
  the player), for its page to tell the server, which makes it ahead (D532 §1; `foreseenStep`,
  `src/step-foresight.ts`). The sound's buffer is as above. `src/picture-room.ts`;
  `picture-room.test.ts`, `step-foresight.test.ts`, the sdk's `step-down-foresight.test.ts`,
  `forward-buffer.test.ts`; only a device shows the whole: VQ300, VQ376.
- **A film loads deeper ahead once its link was out** (D487): the page's outages
  (`pageLinkOutages`, which the web app gives each film's playback) run from the first sign that
  the link was lost (a chunk of picture failed or stuck on its way, hls.js's loading stopped, the
  browser offline; never a chunk given up for its slowness) to the next chunk of picture buffered
  or the end of the playback that waited. After one of `deeperAfterOutageAtLeastMs` (10 s) or more,
  every playback of the page loads `loadsAheadAfterOutageSeconds` (480 s) ahead, at any quality, but no
  further than lets all it holds, the 30 s behind and a chunk with it, fit in
  `deeperShareOfBufferLimit` (two thirds) of the picture's memory and of the sound's, never less
  than it would have, and still lowered by the room, hls.js's cut, the runway and the page; until
  its link has stayed good `deeperForMs` (10 min), an outage under way stopping that count. It
  chooses no quality for depth. Its notes on its link say when it went deeper, for which outage,
  and when it came back. `src/link-outage.ts`; `link-outage.test.ts`, `forward-buffer.test.ts`,
  `abr-link-lost.test.ts`; only a device on a real dead zone shows the whole: VQ330–VQ333.
- **No choice passes the device's data cap** (D488): `ChoosingOptions.dataCapKbps`, read at each
  choice, holds the first quality, each next one, the step-up's top and `topLevel` to the highest
  rung whose average rate, its sound's with it, is within it, or the lowest where none is
  (`underDataCap`), the film's own picture one more rung (D491). A cap that appears mid-film
  lowers the ceiling at the next chunk with its step note; one lifted is climbed back by the
  step-up. The rungs a cap is chosen from are the master playlist's, each with its picture's
  height where its RESOLUTION says one (`offeredRungsOf`, `playerOfferedRungsEvent`; D774 §5). `src/abr-ceiling.ts`, `src/offered-rungs.ts`; `abr-data-cap.test.ts`;
  only a device shows the data a film uses: VQ334–VQ336.
- **The server's ceiling (`Orpheum-Ceiling-Kbps`, D286 §5) is read from each chunk's answer, and
  from a 425 that names one** (D662 §2): the core answers a chunk whose run is slower than playback
  at once with the quality below; a 425 naming none lifts nothing. `src/chunked.ts`;
  `chunked.test.ts`.
- **A chunked playback notes each stall of its page's main thread of `mainThreadStallAtLeastMs`
  (1 s) or more**, with its linkNotes, naming the player's last events before it (a seek, a quality
  or sound begun, a buffer flushed or run full), at most `mainThreadStallNotesAtMost` a playback:
  from the browser's long tasks where it reports them (Chromium, Silk), else from a timer's
  lateness while the film plays on a shown page. A Fire TV's page froze about 10 s after a skip
  back, its picture then running fast to catch up, and nothing said so (staging, 2026-10-29;
  VQ121). How a freeze is found is the SDK's `watchFreezes`, the one way for the whole page: the
  web app reports every page's freezes through it too (its `page-freezes.ts`). `main-thread.test.ts`,
  `chunked.test.ts`.
- **A playing video's picture that stands still for `pictureFreezeAtLeastMs` (250 ms) or more while
  its clock runs is reported** with the next play report (`pictureFreezes`, the longest
  `pictureFreezesSentAtMost` (5), the rest counted), with what the player read as the next frame
  came: the frames' gap and media jump, what the video and, played in chunks, its picture's and
  sound's buffers held around it, the chunk on its way and the last loaded and appended, the playing
  quality's rate and codec, the longest long task across it, how late the main thread heard of the
  frame, and the script heap. Found by `requestVideoFrameCallback`, across two frames presented
  one after the other, the video not paused, seeking, ended or waiting, at readyState 3 or more, its
  page shown, its position moved on, and the browser's count of frames shown
  (`getVideoPlaybackQuality`, less those dropped) not risen across the gap as a playing picture's
  (over `shownPerSecondInFreezeAtMost`, 10 a second): a Chromecast's browser tells of a frame after
  a seek and of none in plain play, and each such gap was reported as a freeze (measured,
  2026-12-09). Where the count rises and no frame was told of within `countedFreezeAtLeastMs`
  (2 s), the count alone is watched at each `timeupdate`, and a freeze is the clock run on by that
  long while the count stood, reported without `frameCallbackLateMs`; that browser moves its count
  once a second, so no shorter freeze shows there. A browser with neither the callback nor the
  count is watched for none, which the start's report says (`isPictureWatched`), with the device's
  memory and processors. It reads only.
  A Fire TV's picture stopped for half a second now and then, the sound playing on, and no report
  said so (the owner, 2026-12-01). `picture-freeze.test.ts`, `report.test.ts`.
- **A video asked to play that stands still for a second in a hole of at most `widestHoleSeconds` (1 s)
  in what it has loaded is stepped over it**, in both hls.js players, as its own move
  (`playerMovedItselfEvent`, "hole"), and noted with its linkNotes (`stepOverHoles`,
  `src/holes.ts`): hls.js steps a hole only within a piece it still tracks, and after the browser's
  bufferFullError and its flush a Fire TV stood 0.12 s short of its next picture for good (the
  owner's, 2026-11-11; VQ298). A paused or seeking video is left to its own. `holes.test.ts`.
- **A chunked playback's requests carry an Authorization only where one is handed in**, for a page
  with no media cookie on the core's origin, such as a cast receiver's.
  `chunked.test.ts`.
- **One public entry.** `exports` in `package.json` exposes only `src/index.ts`.
- **One library per job:** hls.js for HLS and JASSUB for ASS/SSA; alternatives are named in
  `no-restricted-imports` (`web/eslint.config.js`).
- **A sound at the level never passes through Web Audio**; one to raise or lower does, once for
  the element's life, with every channel kept. And where a page cannot set the volume, as on iOS,
  no gain is applied, since there Web Audio follows the silent switch (D226 §4): `gainAfterVolume`
  checks the element itself. `gain.test.ts`.
- **A film playing its own file on a device whose kept Web Audio latency is over
  `webAudioLateAboveMs` (100 ms) takes no Web Audio for levelling** (D436); a chunked playback keeps
  Web Audio, its sound's chunks moved earlier instead: a lowering is the element's own volume, times the volume the person
  chose, which `heardVolumeOf` and `setHeardVolume` read and set; a raise is left to the server's
  ladder. A device not yet measured levels through Web Audio and learns. `gain-late.test.ts`.
- **A sound through Web Audio is moved earlier by the latency its device remembers until one is
  measured, and a measured latency moves it again only when it differs from the one in effect by
  `soundLatencyChangeIgnoredMs` or more**, which is then kept in the memory the app hands in
  (`SoundLatencyMemory`; the package reads no storage itself), so a device's later playbacks start
  with no sound thrown away. **A latency is read only as the element's sound plays through Web
  Audio** (its `playing`, or a route made while it already plays): one read as the context has just
  started is short of its own, and moved a Fire TV's cast off the remembered latency and back.
  Every move is told the element, from where to where, why, what moved it to where it moved from,
  the latency remembered and whether it threw the sound away (`playerMovedSoundEvent`), for a Watch
  Together player's log (the owner, 2026-10-28; idiosyncrasies.md, the TCL TV's entry).
  `gain-latency.test.ts`.

- **A track whose styling does not matter is drawn by the page as text, never by JASSUB, wherever
  the browser has text tracks** (`src/subtitle-styling.ts`, `src/subtitles.ts`,
  `src/page-caption.ts`, D611, D612): one rule, `doesStylingMatter`, reads the ASS text: an
  override tag other than plain emphasis, more than one style, a style whose `Angle` turns its
  lines, an event's own margins or effect, or text it cannot read keep JASSUB; anything else (SubRip and WebVTT as FFmpeg converts them, unless
  placed or coloured) is a small element beside the video showing the cues of its WebVTT
  `<track>` due at the video's steady time, which stays `hidden`, with the offset applied; never the
  cue's text as markup. The steady time (`src/steady-time.ts`, D708 §1) is `currentTime` counted on
  by the page's clock at `playbackRate`, read anew at a seek, play, pause, change of rate or wait for
  data, whenever `currentTime` is ahead of it (a `currentTime` that stands is behind the video, never
  ahead; also at a `timeupdate`, the caption drawn again if that moved it by more than the clock's
  step) or more than 0.3 s behind it, set back by the least it has led the readings over two
  seconds, standing while the video's time stands
  and falling back to `currentTime` once that has read the same for half a second while playing; the
  caption reads it once per draw. A cue is due from its `startTime` to before its `endTime`, read from
  the track's list of cues by the caption itself (`dueCuesOf` in `src/due-cues.ts`, D708 §2), not
  from `activeCues`; a `cuechange` still draws it, as cues load. `steady-time.test.ts`,
  `page-caption-due.test.ts`. It
  stands against the picture's own rectangle, a margin above its foot, and stays there while the
  page's controls show over it (D701 §4), takes no pointer or focus and is
  `aria-hidden`. Where the video has no `textTracks` or a `<track>` no `track`, JASSUB draws every
  track. In the video's own fullscreen the browser shows the track instead, for either kind (D254).
  `subtitle-styling.test.ts`, `subtitles-shown.test.ts`, `page-caption.test.ts`,
  `fullscreen-captions.test.ts`; the app's `player-widgets.browser.test.tsx` for its place over the
  scrim. That is the Automatic style; the person may choose another (D616 §1, `SubtitleStyle`,
  `isPageCaption`): Full is always JASSUB, Simple always the page's caption where the browser has
  text tracks (JASSUB where it has none). `subtitles-shown.test.ts`.
- **JASSUB's worker starts from the bundled worker's own address, through a Trusted Types policy**
  (`jassubWorkerAddress`, `src/subtitles.ts`): the address Vite gives the worker (`?worker&url`,
  the one worker asset JASSUB's own reference builds too), through the policy `jassubWorker`, which
  gives it and refuses any other (`@orpheum/sdk-web`'s `trustedScriptAddress`), so the client's
  `require-trusted-types-for 'script'` notes nothing as it starts, and refuses nothing once
  enforced. `subtitles.test.ts`, `subtitles-trusted-types.browser.test.ts`.
- **Simple draws a line placed by `\pos` or `\move` at its (first) place, at most eight at once,
  and leaves out a drawing** (`simpleLinesOf` in `src/subtitle-styling.ts`, `CaptionLook`'s
  `simple` in `src/page-caption.ts`, D616 §3): the WebVTT cue keeps no place, so each cue is found
  in the ASS by its length in centiseconds and its words (`simpleLineKey`), which the subtitle
  offset does not change. A drawing (`\p` above 0) or a Dialogue with an effect of its own is left
  out; one with `\move(` goes evenly from its first point to its second, the browser animating it
  (`PlacedLine`'s `move`, `src/line-move.ts`, D690, D699); one that changes as it shows
  (`\t(`) is drawn as its tags before any transform say, unless the transform takes its alpha to
  or from `&HFF&`, when it blinks on at the start (t1) of a transform that reveals it and off at the
  end (t2) of one that hides it, and is left out if never seen (D654); one that is karaoke
  (`\k`, `\K`, `\kf`, `\ko`) stays still, at the foot or at its place, and lights by syllable (D656
  §2, below); one that fades is drawn from its fade-in's start until its fade-out's end: a `\fad(`
  line its whole time, a `\fade(` line from t1 to t4, left out when that is empty (`SimpleLine`'s
  `shown`, D654), and inside it fades evenly, the browser animating it (`SimpleLine`'s `fade`,
  `fadeChangeOf` in `src/line-fade.ts`, D689, D699, below); a line shown or hidden at an instant is
  drawn at the clock's step, a twentieth of a second of the video's time, at or after it (D691,
  D693): a timer waits for the video's time to reach the next blink, the next cue's start or a due
  cue's end while the video plays, also while none is shown (D708 §2), and a seek, pause, play or
  change of rate works it out anew from the steady time,
  never each frame; one with
  `\pos` is an element of its own, `<class>--placed`, its `\an` point (2 unless named) at its share
  of the script's frame (PlayResX by PlayResY, libass's defaults where unnamed) on the picture, the
  caption's size, where it stays while the controls show; a ninth placed at once is left out (D654); every
  other line is drawn at the foot as in Automatic. `subtitle-styling.test.ts`,
  `page-caption.test.ts`.
- **Simple stands a line with no `\pos` where its alignment puts it, unless that is the bottom's
  middle** (`alignedPlaceOf` in `src/subtitle-styling.ts`, `stylesOf` in `src/subtitle-styles.ts`,
  D659): its alignment is its first `\an` or legacy `\a` (SSA's numbering), whichever comes first, as libass takes it, else its style's `Alignment` (an SSA `[V4 Styles]`
  numbering read as `\an`'s), else 2; its place the edge or corner of the frame that names, inset by
  its own margins where not 0, else its style's, the centre column halfway between the left and right
  margins. Such a line counts among the eight placed and is kept on the picture; a bottom-centre line stays
  at the foot, and `doesStylingMatter` is unchanged. `subtitle-styling.test.ts`,
  `page-caption.test.ts`.
- **Simple stands a placed line at its file's point, moved clear of nothing** (`placeLines` in
  `src/page-caption.ts`, D700): a line placed by `\pos` or `\move` lies over any other placed line
  and over the foot caption's speech where its file sets it, as the Full style draws it; only moved
  onto the picture. Lines placed by their alignment alone (`PlacedLine`'s `isByAlignment`) stack at
  their place in the track's order, downward from the top and middle rows, upward from the bottom's
  corners (D659 §4), a line still shown keeping its place; lines at the foot stack as before.
  `page-caption.test.ts`, `page-caption-same-point.test.ts`.
- **Simple draws each line in its file's colours as the line starts, at the foot and placed alike**
  (`stylesOf` in `src/subtitle-styles.ts`, `lineLookOf` in `src/subtitle-colours.ts`, `SimpleLine`'s `look`, D656 §1): its
  style's `PrimaryColour` and `OutlineColour` (an SSA script's `TertiaryColour`), read from
  `[V4+ Styles]` by its Format line, `&HAABBGGRR` or decimal, overridden by the `\c`/`\1c`, `\3c`,
  `\alpha`, `\1a` and `\3a` tags before its first words, none inside a transform; a colour tag in
  mid-line colours its part alone (D702, below), the line keeping its first. The page's caption sets the line's `color`,
  and its `text-shadow`, the stylesheets' edge in the outline's colour in place of their dark one; a
  line whose style is not read keeps the caption's own, and emphasis stays. `subtitle-styling.test.ts`,
  `page-caption.test.ts`.
- **Simple draws a part of a line in the colour and size its tags give it from there on** (D702 §1;
  `LineLook`'s `parts`, `partsOf` in `src/subtitle-colours.ts`, `drawLineParts` in
  `src/caption-runs.ts`): `\c` and `\1c` colour the words after them, `\fs` sizes them, a bare one
  the style's, and `\r` returns both to the line's style's, or to the colour and size of the style it
  names. A part's colour is drawn in the line's alpha, and its size as a share of its style's
  Fontsize in em, so it scales with the line by the picture's height. Set once as the line is drawn:
  no colour or size over time (`\t`, D702 §2). The cue's words are matched to the parts as a karaoke
  line's to its syllables, by `splitIntoRuns`, the one way of matching; a line whose words differ is
  drawn whole, and a karaoke line's lit and unlit colours stand over its parts' colours.
  `line-parts.test.ts`, `subtitle-styling.test.ts`.
- **Simple draws a line's edge as wide as its file says at the file's point, and no thinner than
  its own elsewhere; its shadow and a boxed style's box as the file says** (D703, D705;
  `LineLook`'s and `LinePart`'s `edge`, `edgeOf` in `src/subtitle-colours.ts`, `drawEdge` in
  `src/caption-edge.ts`): the style's Outline and Shadow, or the `\bord` and `\shad` before the
  line's first words, as shares of the style's Fontsize in em, in its outline's and its
  BackColour's colours. A line the file gives a point (`\pos`, `\move`) is drawn with that width,
  none for none; a line at the foot or placed by its alignment alone keeps at least the caption's
  own edge. BorderStyle 3 draws a box behind the words, the Outline its padding. Tags after the
  first words give their part its own edge. A width that cannot be read keeps the caption's own.
  `line-edge.test.ts`.
- **Simple draws a run of back-to-back lines of the same words and look as one line** (D704;
  `joinedRuns` in `src/line-run.ts`, `PlacedLine`'s `run`): a sign set one frame of the film at a
  time keeps one element through its cues (`isLineOf` in `src/page-caption-lines.ts`), stepped
  along the run's points by the browser (`placedChangeOf`), by the run's start. `line-run.test.ts`.
- **Simple fades a line by its alpha's transform, draws a line of unseen words for its edge, and
  draws a plain drawing** (D706; `transformFadeOf` in `src/line-fade.ts`, `simpleLinesOf`,
  `lineShapeOf` in `src/line-shape.ts`): a drawing with a curve or a second figure, and one not
  placed, is left out. A drawing's line with an edge has it as the drawing's outline, eight
  copies of the figure moved out under it (D710, `drawShape`). `line-fade.test.ts`,
  `line-edge.test.ts`, `line-shape.test.ts`.
- **Simple gives a line's size and colour changing over time, and karaoke's sweep, to the browser**
  (D707; `lineGrowOf` in `src/line-grow.ts`, `recolourOf` in `src/subtitle-colours.ts`,
  `recolourChangesOf` in `src/line-recolour.ts`, `sweepIn` in `src/karaoke-sweep.ts`): one `\t`
  before the words of `\fs` is a `transform` scale put on an inner element of the line's words,
  about its alignment's point, so it never meets the move, turn or anchor the line's own element
  carries, and never animates `font-size`; of `\c` or `\1c` an animated `color`, of `\3c` an
  animated `textShadow` (a box keeps its first colour); `\kf` and `\K` lay the syllable's lit copy
  in an `overflow: hidden` window, the two moved against each other by `transform`. Where the
  browser animates nothing each is drawn as it stands at each draw. `\fscx`, `\fscy`, `\2c`, two
  transforms of one property, and one inside the words are left out. `line-grow.test.ts`,
  `line-recolour.test.ts`, `karaoke-sweep.test.ts`.
- **Simple lights a karaoke line syllable by syllable, each whole at its start** (`LineLook`'s
  `karaoke` in `src/subtitle-colours.ts`, `src/karaoke-caption.ts`, D656 §2–3): `\k`, `\K`, `\kf`
  and `\ko` each start a syllable at the clock and add their centiseconds to it, `\kt` sets it, and
  words before the first are lit from the start; each syllable is drawn in its secondary colour
  (`SecondaryColour` or `\2c`) until its time, then in its text's colour to the line's end, with
  no sweep for `\k` and `\ko` (D707 §3 sweeps `\kf` and `\K`). The cue's words are split into the syllables' runs by their length with breaks and runs of
  spaces as one space (`normalisedIndexes`); a line whose length differs is drawn whole in its text's
  colour. The caption's timer waits for the next syllable too, and a seek, pause, play or change
  of rate lights the right ones at once from the steady time; none waits while paused.
  `subtitle-styling.test.ts`, `page-caption.test.ts`.
- **Simple turns a line about the screen's axis by its file's rotation, and over its time as its
  `\t(` say** (D687, D699) (`SimpleLine`'s `turn`, `src/line-turn.ts`, `placedLineIn` in
  `src/page-caption.ts`): its degrees are the last `\frz` or `\fr` in the blocks before its first
  words, else its style's `Angle`, counter-clockwise as ASS has them (CSS's `rotate()` negated);
  each `\t(` in those blocks with a `\frz` or `\fr` turns it on from there, over the line's time or
  from t1 to t2, by its acceleration, in order, as libass does (`turningsOf`, `degreesAt`); `\frx`
  and `\fry`, which tilt it out of the screen, and colour or size over time are not drawn. A placed line turns
  about its own point (`transform: rotate(…) translate(…)`, `transform-origin` that point, the
  element's top left corner) or its first `\org`'s, and is kept on the picture by the upright box
  it takes turned; a line at the foot turns about its bottom's middle and stacks
  by its level box. A level line's transform is as before, with no origin of its own. A track whose
  only styling is a turned style counts as styled (`doesStylingMatter`). `subtitle-styling.test.ts`,
  `page-caption-turn.test.ts`, `line-turn.test.ts`.
- **Simple hands a line's fade, move and turn over its time to the browser, once, as it is drawn,
  kept to the video's time** (D699, `src/line-animation.ts`): each is one Web Animation of `opacity`
  or `transform` alone (no `translate` or `rotate` property, which Chrome 90 lacks), its keyframes
  along the line's time (an uneven turn sampled at eight points), `fill: both`; a placed line's move
  and turn are one `transform`, by how far it goes from where it stands as it is drawn, which is
  where it is placed, never again as it goes. A line's animation is aimed at
  the video's time since its line's start as the line is first drawn, and again only where the
  video's time and the wall's clock can part (a seek, pause, play, wait for data, change of rate:
  `TimeWake`'s `"video"`), its `playbackRate` the video's, paused while the video is paused or short
  of data; never at a cue's change or the timer's wake, which would stand a running line back a
  little and it would jump. A cue still shown keeps its line, the same elements and the same
  animations, across every draw: only a newly shown cue's line is made, and only a gone one's is
  taken away, its animations cancelled (`showLines` in `src/page-caption-lines.ts`); a resize of the
  picture places the placed lines again, and the caption's removal cancels everything. No
  timer wakes while a line only fades, moves or turns. Where `element.animate` is missing the line is
  drawn as it stands at each draw, still between. `line-animation.test.ts`,
  `page-caption-animation.test.ts`, `page-caption-fade.test.ts`, `page-caption-move.test.ts`.

## Read before changing

[D3](../../../docs/contributors/decisions/working-notes.md), [D11](../../../docs/contributors/decisions/working-notes.md),
[D50](../../../docs/contributors/decisions/working-notes.md), [D189](../../../docs/contributors/decisions/working-notes.md),
[D193](../../../docs/contributors/decisions/working-notes.md) §6;
[D265](../../../docs/contributors/decisions/working-notes.md) and
[D352](../../../docs/contributors/decisions/working-notes.md) for choosing a quality;
[forward-buffer-2026-10-29.md](../../../docs/contributors/design/research/forward-buffer-2026-10-29.md)
for how far ahead it loads, and [D487](../../../docs/contributors/decisions/working-notes.md)
for how far after its link was out; [D523](../../../docs/contributors/decisions/working-notes.md) for AirPlay;
[D611](../../../docs/contributors/decisions/working-notes.md) and
[D612](../../../docs/contributors/decisions/working-notes.md) for which subtitles the page draws as text;
[D488](../../../docs/contributors/decisions/working-notes.md)
for the device's data cap, and [D491](../../../docs/contributors/decisions/working-notes.md) for
the film's own picture under it;
[cut-a.md](../../../docs/contributors/design/plans/cut-a.md) §1, §3;
[standards/typescript.md](../../../docs/contributors/standards/typescript.md).

## Where to change

- The public surface: `src/index.ts`. Levelling's gain: `src/gain.ts`; the volume the person set and what else of the sound is read without loading hls.js: `src/heard-volume.ts`; the film's own channel of a receiver's sound, as its remote reads and sets it (`hearFilmChannel`, `chooseFilmChannel`, D555 §3): `src/film-channel.ts`. Measuring the link: `src/link.ts`. Counting stalls: `src/stalls.ts`. Playing chunks: `src/chunked.ts`; how a chunk's load waits and is asked for again: `src/chunk-load-policy.ts`;
  choosing their quality: `src/abr.ts`, `src/abr-choice.ts`, `src/step-up.ts`; its estimate of the
  link: `src/link-estimate.ts`; its steadiness: `src/steadiness.ts`; its place inside hls.js:
  `src/abr-controller.ts`; what it reads of its video's position, how long it played and where it
  stood still: `src/abr-video.ts`; the chunk on its way it judges: `src/abr-on-its-way.ts`; how long its next chunk is expected to take: `src/next-chunk.ts`; how far ahead it loads: `src/forward-buffer.ts`; the room its picture's buffer has for the next chunk, and the step-down of one that does not fit: `src/picture-room.ts`; noting its page's main thread's stalls: `src/main-thread.ts`; a playing picture's freezes and what is read at them: `src/picture-freeze.ts`; loading on after a load that failed: `src/load-again.ts`; where a playback resumes after its decoding is rebuilt: `src/resume-position.ts`. The
  frames a video showed and dropped: `src/frames.ts`. HLS playback:
  `src/hls.ts`. The play events a player reports: `src/report.ts`. The subtitle layer drawn
  over the video: `src/subtitles.ts`. Keeping the screen awake: `src/wake.ts`. AirPlay: `src/airplay.ts`, and
  hls.js's part in its handover: `src/airplay-hls.ts`.
