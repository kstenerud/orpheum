# @orpheum/cast-receiver

Our Google Cast receiver: a second Vite app over the same SDK and player, served by the core under
`/cast/`. MPL-2.0. CAF's receiver with our player in place of CAF's, taking a regular cast from the
app's own pages under a grant for that cast (D465 §2, D555 §3); the device lab's sender it once
answered is gone (D555 §12).

## Invariants

- **Imports packages by name, never the web app.** `app-not-to-other-app`
  (`web/.dependency-cruiser.cjs`).
- **Served under `/cast/`**, built inside the web client's `dist/cast/`, which the binary embeds:
  `base` and `outDir` in `vite.config.ts`; the core answers its addresses with its page under a
  policy that allows CAF from www.gstatic.com and the Cast platform's socket on the device
  (`internal/core/webclient`, `TestHandler_ServesTheCastReceiverUnderCast`,
  `TestHandler_OnlyTheScreensAndTheReceiverMayLoadGooglesCastSDK`).
- **Says its name and release in each hello** (D675 §6): `orpheum-cast`, and its build, which
  `vite.config.ts` names in its page's `orpheum-build` meta as the web client's build names its own
  (`ORPHEUM_BUILD`, else `git describe --tags --always`, by `@orpheum/sdk-web`'s `buildOf` and
  `describedCheckout`). `src/receiver-name.test.ts`.
- **Never closed by CAF for being idle, with CAF's players not loaded**: our player replaces CAF's,
  which would otherwise see a receiver playing nothing (casting-review-2026-10-25.md §4). `src/caf.ts`;
  only a device shows it: VQ58.
- **Holds a CAF media session over its video, for the device's remote** (the owner, 2026-12-25): a
  Google TV's remote and the Cast platform's controls reach a receiver only as media commands to
  CAF's session (docs/contributors/idiosyncrasies.md). Each film is told to CAF as it loads, at its
  position, with CAF's loading kept off the video (`src/caf-video.ts`); the remote's play, pause and
  seek work the video, which the cast's session follows; a load anyone else asks is refused. A stop
  (Android's cast notification, the Google Home app, the TV's own controls, the Assistant) ends the
  cast at once, as every Cast app's Stop does (D851 §2): at the core as `stopped`, as its remote's
  stop would, its sender told; then, that end answered or given up after five seconds, the receiver
  goes home. Each film is named to CAF as the core decided it (D851 §3): an episode's name with its
  series, season and number, a film's by its name, for the cast notification and the Google Home app.
  Each playback it holds, a load CAF failed, each remote command's first in a page load and a stop go
  to the core's log, for a tester's remote to be diagnosed from the server. `src/caf-media-session.test.ts`,
  `src/caf-video.test.ts`, `src/regular-cast.test.ts`, `src/guest-taken-over.test.ts`,
  `src/device-names-film.test.ts`, `src/guest-part.test.ts`; only a device with a remote shows it:
  VQ570, VQ572.
- **Closes itself, by CAF's stop, after 20 minutes not playing, its film paused, ended or taken off
  at its end, or 5 with no film ever put on it** (the owner, 2026-11-17 and 2026-11-18), timed by its video from when it came to stand so; playing,
  it stays, but a film stalled counts as paused (D823 §2), read by its clock, not by the video's
  `waiting`, which a frozen decoder need not fire: every 5 s (`stallReadEveryMs`) its playing
  film's time is read, and a time where it was at the reading before is a stall from that reading,
  ended by the time moving on. `src/idle.test.ts`, `src/main.test.ts`; only a device shows the
  whole: VQ359, VQ549.
- **Takes its film off once it has heard nothing on its cast's session's connection for as long as
  the core ends a cast after** (`castSilentAfterMs`, the core's `CastSilentAfter`, D555 §3; D823
  §1): timed from the last message heard, as the core times the receiver's silence from its last
  word, not from its pings noticing the drop; the core has ended the cast unheard, so the receiver
  ends it too and its idle screen shows; each message within it, a connection back's welcome among
  them, times it again. `src/lost-cast.ts`, `src/device-lost.test.ts`, the SDK's
  `src/cast-state.test.ts`; only a device shows the whole: VQ549.
- **Shows Orpheum's wordmark and "Waiting for something to play" while nothing is on its video**
  (D821): as it starts with no film, and once one is taken off at its end; drifting slowly, so that
  nothing stands still on a TV. The wordmark is `@orpheum/sdk-web`'s, the web app's own.
  `src/idle-screen.test.ts`, `src/main.test.ts`; only a device shows its look: VQ548.
- **Has its cast play nothing at its film's end with nothing next**, as a browser receiver waits
  ready (D364 §5): its black screen shows, still connected, for the next video cast, until its idle
  close; a guest receiver too, the core taking that of it for its own cast alone. Where an episode
  that can be read plays next, the caster's Up next moves the cast on (D471). It tells the cast by
  the SDK's `castPlaysNothing`, as a browser receiver does. `src/device-end.test.ts`;
  only a device shows the whole: VQ359.
- **Plays only a path on its own core, or on its sender's core reached through the sender's
  discovery** (its own names, else WebRTC, as the web client reaches it: `src/reach.ts`, the 11-05
  batch's item 10), signed in by what its sender's grant trades for, and answers only a launch on
  `urn:x-cast:org.orpheum.cast` (`src/regular-cast.ts`, D555 §3), noting any other. It tries the
  core's own names first and takes them where the core answers its API to the receiver's page, which
  a core lets the loader's origin call from D467 on; a core before it answers that origin its health
  alone, and the receiver goes over WebRTC. `src/reach.test.ts`, `src/log.test.ts`.
- **Takes a cast as a device of its sender's person**: by the session a cast's grant traded for, it
  connects as a device (D337), takes a cast handed to it at once, and plays in the cast's session
  (D434): the film each hand names, which it puts on the session it leads (in a cast the receiver
  leads, so the group has no film until it plays one), then the session's play, pause and position
  by the SDK's follower (`followGroup`), as the Play page and a browser receiver do (D555 §3): it
  keeps no follower of its own, and tells the session its buffering, loaded chunks and quality as
  they do. Handed the same cast in another session (its person started, joined or left a Watch
  Together session, D555 §7), it leaves the one it played in and joins that one, telling the move by
  the session the core names (`sessionId`), not by the credential: the core keeps the credential
  across hands while the cast stays in its session, but makes a new one too where it no longer admits
  the last, so a new one alone is no move. Handed again in the same session, by a connection come back
  or the next film, it keeps its session and its film (or puts the next on, on the decision warmed for
  it), its session's next hello saying the newest credential (the Chromecast on production, v0.8.26,
  went black and loaded its film again at every hand); from a core naming no session, by the
  credential. `src/device-follow.test.ts`
  ("keeps its film and its session as its cast is handed again in the same session by a new
  credential", "puts the next film handed by a new credential in the same session on, keeping its
  session"), `src/device-warm-next.test.ts`. Its sockets go the way its requests go, by the core's name or over WebRTC (`src/reach.ts`). It
  tells the sender it is a cast target only once the core has welcomed its live connection, and
  tells it the core's words where the core refuses (`isReady: false` with a `refusal`; the 11-24
  batch's item 3). It pairs no device and keeps no session of its own: D288's pairing, which only the
  lab's sender asked for, is gone (D555 §12). `src/device.test.ts`, `src/device-follow.test.ts`, `src/guest.test.ts`; only a
  device shows the whole: VQ286, VQ287.
- **Reports the playback it plays, as a Play page playing alone does** (cut-a §5): it plays, so it
  reports (cast-to-device.md §4, its Q2; D555 §1, §3), on the playback the core's decision named,
  which the core takes from a cast receiver (D465 §2): its starts, pauses, seeks and end, where it
  is every report interval while it plays and when its page is hidden, and, as its film goes, that
  it was left where it last was. So the core hears the film played and raises its work to a play's
  (D324 §2); a Chromecast that reported nothing left its film's work at the background's for the
  whole cast (staging, 2026-11-28). Its reports are the player's one assembly, the Play page's
  (`startPlayReports`, playback-assembled-once.md phase 2), so each carries what its player says of
  itself and its link, as a browser's: its steadiness, the link's speed (its player's
  `estimateKbps`) and spread, its notes and frames, with its standstills, picture freezes and
  unplayable qualities (§1.2 item 5). `src/play-reports.test.ts`; only a device shows the whole.
- **Reports each stall of its own playback, by the Play page's watcher** (`watchStalls`, D247 §2;
  proposals-2026-12-02.md C, step 1), so the core's lines and diagnosis cover a receiver as a
  browser; none once its player has failed (D533 §3). It does not yet move to the lower quality
  the core answers with (step 2, waiting on a report of a receiver stalling in real use). A Watch
  Together guest's part reports its play and stalls too, by the guest's membership
  (playback-assembled-once.md §4 B3). `src/play-reports.test.ts`, `src/guest-part.test.ts`.
- **Plays each film in the player's playback session, by the Play page's answers to its reports**
  (`PlaybackSession`, playback-assembled-once.md §2, phase 3a; `castRules`): it plays on whatever a
  report's answer says, no player obeying a stop (D643); a playback the core lost is
  asked for again where its reports last placed it, at most once a minute (B5); it says what it
  wants of the chunks as it plays, pauses and seeks (B6, D309), as a guest's part does too
  (`guestRules`, which asks no lost playback again until phase 3b). `src/device-answers.test.ts`,
  `src/play-reports-answers.test.ts`, `src/guest-part.test.ts`; only a device shows the core
  hearing it: the walk in the plan's phase 3a.
- **Lets go of its film's playback as the film goes, as the Play page does** (D258 §2, D309 §7), by
  the SDK's `leavePlayback`: `replaced` where it goes on to another film (the sender's, Up next's,
  or the same film again in another session), `left` where its cast plays nothing, ends, or the
  receiver stops; a playback decided after another film was put on is let go of too. So the core
  ends the film's work at once, not at its idle drop. A Watch Together guest's part lets go of
  nothing, as a guest's page does not. `src/device-leave.test.ts`; only a device shows the core
  hearing it: VQ446.
- **Warms its next episode as its Up next shows, and plays on that decision** (the owner,
  2026-11-27: a Chromecast's next episode started cold, 10 to 20 s), as a browser's Up next warms
  its own: by the same rule (`isNearItsEnd`, from the credits), it asks the next episode's playback
  with cause `upNext`, so the core starts making its chunks, leaving the film playing's alone, and
  preloads nothing; once the cast moves on to it, by the remote or at the film's end, it plays on
  that decision, asked again only where it is stale, off the ladder or failed, or asked as another
  title. A different film played, or the cast ended, lets the warmed playback go. The SDK's
  `NextWarmUp` and `playOnWarmUp`, which the web app's `Watching` uses too.
  `src/device-warm-next.test.ts`; only a device shows the gain: VQ420.
- **Has its cast's remote work its sound and subtitles, as a browser receiver's** (the owner,
  2026-11-26: "Anything it can do, I want"): it says, in its state, the file's audio tracks its
  ladder has a mix of, the dialogue boost where its track has a boosted mix, levelling, its sound's
  timing, and the core's subtitle tracks with their timing; a choice the remote sends it carries out
  as the Play page's control would, and keeps none itself: a guest receiver is refused the person's
  routes (D465 §2), so its sender keeps each of the person's choices it sends (the web app's
  `src/cast-remote-keep.ts`), as the Play page keeps it, and a later cast starts with them. A track switches
  in place, which sound plays the player's rule as the Play page's is, both held to one set of
  vectors (`@orpheum/player`'s `testdata/sound-choice.json`, `src/sound-choice.test.ts`;
  playback-assembled-once.md phase 4); levelling and the timing are Web Audio's, made only once the sound needs them; subtitles
  are the video's own WebVTT track, hidden, its cues drawn by the receiver as the page's caption
  (D612 §7), low on the picture, always in the Simple style (D658 §5, `simpleLinesOf` read from the
  track's ASS: places, alignment, windows, colours and karaoke, moved with the cues by the timing),
  never by JASSUB; where the ASS cannot be read, the cues are drawn plain at the foot and the
  receiver notes it; a track's text still being extracted is waited for, as the Play page waits
  (`src/picture-panel.test.ts`). Its words, a track's name here and an episode's place in
  its Up next, are the SDK's English, which the web app's English catalogue is held to by one set of
  vectors both apps' tests read (`src/english-words.test.ts`; playback-assembled-once.md §5 Q2). Its own words, the idle screen's and the Up next card's, are its i18next catalogue's (`src/i18n.ts`, `src/locales/en.ts`, `src/words.test.ts`; D895 §1). It offers no original (it asks for no container of a file's
  own). It says its device's dynamic range,
  the core's for it, and a range chosen, which the sender keeps for the device (PUT
  /me/devices/{id}) before the choice comes, asks for the film again where it plays (D598 §3;
  `src/device-range.test.ts`); taking a guest's part it says the range alone (below).
  `src/sound-panel.test.ts`,
  the web app's `src/cast-remote-keep.test.tsx`,
  `src/picture-panel.test.ts`, `src/device-follow.test.ts`; only a device shows the whole: VQ407.
- **Says the Cast device's own volume as its film's channel, and sets it as its remote chooses**
  (D557 §5): CAF's system volume, its level and mute (`src/caf.ts`'s `systemVolumeOf`), said in its
  state and again at each `SYSTEM_VOLUME_CHANGED`, so a change made with the TV's remote shows on the
  caster's pad; a channel the remote sends sets it. The volume goes through the cast's session as
  every other control does, not the sender's own Cast session, which Chrome on Android leaves unable
  to send once the phone's network has dropped and come back (`docs/contributors/idiosyncrasies.md`,
  the owner, 2026-11-27). `src/device-follow.test.ts`; only a device shows the whole: VQ414.
- **Casts under a grant with nothing kept** (D465 §2): on `urn:x-cast:org.orpheum.cast`, a sender's
  launch carries a grant for one cast and its core's reach, with no session. The receiver reaches the
  core through the discovery, its first offer proven by the grant (`targetOfGuestGrant`), trades the
  grant at `POST /guest-receivers`, answers `ready` with its device or `failed` with why, and takes
  the cast as a device of the guest's person (`src/device.ts`), its later offers proven by the guest's session. It keeps no session
  in storage (only its log's waiting entries, D901 §5), and stops once the core refuses the guest, whose device is gone when its cast ends.
  `src/guest.test.ts`; only a device shows the whole: VQ302.
- **Stops only for the sender it serves** (D661, D686 §3): a sender finished with its Cast session
  sends `{type: "done", deviceId}`, naming the device the receiver answered `ready` as, and leaves
  the session without stopping the application. The receiver goes home (CAF's stop) at once where it
  serves that device or takes no cast; where it takes another device's cast (a second person cast to
  it since) it notes so and stays; a `done` naming no device stays while it takes a cast. Its
  guest's part ended by the core, it leaves its stopping to its sender's page for two seconds
  (`leavesItsStopToItsSenderMs`) and then goes home itself, unless it takes a cast by then: a page
  the core told to stop it does so in that moment, and a receiver gone home first would have the
  page's stop fail and Chrome keep its entry. It answers a sender nothing: whether a sender stops
  the application instead, as a stop by the person does, is the core's word to the page (D686 §1).
  A cast the core ended with no `done` heard leaves it up until its idle close (`src/idle.ts`).
  `src/regular-cast.test.ts`.
- **Refused for its version, ends its cast and says why** (D675 §9): the core refusing its device's
  live connection, or a guest's part, for its version, before it answered `ready` or after, it
  answers `{type: "failed", reason, code: "versionMismatch"}` and goes home (CAF's stop), the TV
  idle. Its sender says "Casting stopped. Cast again.", and refused again on the page, that the
  versions differ (the web app's `cast-version-stop.ts`); a sender that knows no code reads a plain
  failure before `ready`, and nothing after, the session's end a plain end. `src/guest.test.ts`;
  the sender's `cast-version-stop.test.tsx`. Before that, a cast taken is ended at the core
  (`CastDevice.endAtCore`; the owner, 2026-12-11): where its film stood is reported, the
  report's answer awaited for up to a second, and then its end said, `receiverRefusedForVersion`,
  so its sender is told by the core at once and takes the film back from there, not after 20 s of
  silence; its cast's session refusing its hello for its version is such a refusal too.
  `src/device-version-end.test.ts`, `src/guest.test.ts`; the core's
  `TestCast_AReceiverRefusedForItsVersionEndsItsCastAtOnceAfterItsLastReport`.
- **Taken by another sender, ends the cast it leaves at the core at once** (D804): a launch heard
  while it takes a cast ends that one at the core, `receiverTakenByAnother`, with where its film
  stood, read as the launch is heard and asked with no report first (`CastDevice.endAtCore`); its
  film is let go of at once, so the new cast's start waits on nothing, and its way to the old core
  is closed once the end is answered or after five seconds. Its sender is told by the core at once
  that another device took the TV over, not after 20 s of silence (D555 §3, which stays the end
  of a receiver that cannot say so). `src/regular-cast.test.ts`, `src/guest-taken-over.test.ts`,
  `src/device-version-end.test.ts`; the core's
  `TestCast_AReceiverTakenByAnotherSenderEndsTheCastItLeavesAtOnce`.
- **Takes a Watch Together guest's part by their membership** (D518): a grant a guest by link asked
  for trades for a credential of their membership, not a session. The receiver then joins their
  session as another device of theirs, answers `ready` once welcomed, follows the group and plays its
  film through `POST /together/playback`, its chunks read by that credential, asking for no route a
  guest's membership is refused. It takes no cast, shows no up next and has no Stop; told the guest
  was removed or the session ended, it goes home (CAF's stop). `src/guest-part.test.ts`,
  `src/guest.test.ts`; on a device:
  VQ360. Its dynamic range is the guest's (D598 §3): the launch carries the range the guest's
  browser keeps for a Chromecast of its name (`soundRange`, none for the film's own), which it asks
  `POST /together/playback` for; a range the guest's remote chooses, relayed by the session as a
  `sound` message, asks for the group's film again at it from where the group is, the group told
  nothing. It says the range its film was made at, and nothing else of its sound, so the remote offers
  Dynamic range alone. It keeps nothing. `src/guest-part.test.ts`, `src/guest.test.ts`; on a device:
  VQ456. Its subtitles are worked from the guest's remote as a person's cast's are
  (playback-assembled-once.md §4 B4): the tracks the core offers with the group's film, said on its
  state, and a choice the session relays carried out by the same picture panel
  (`src/picture-panel.ts`), its text read by the membership. Each film starts with none shown, a
  guest keeping no choice (D469 §4). `src/guest-part.test.ts`.
- **Shows its log on screen only once a sender asks** (the owner, 2026-11-12): it keeps noting
  lines from its start (its video's events, the page's refusals, its memory each minute), the screen
  hidden, until a launch under a grant carries `showsLog: true` (its sender's person shows debug
  tools and ticked Show cast log; a launch without the field, as an older sender's, keeps it hidden).
  Once shown it stays for the page's life. It makes no device report and no call of its own: the
  report's WebRTC check played through the TV as a trill (the owner, 2026-11-12), and went with the
  lab's sender (D555 §12). `src/log.ts`, `src/log.test.ts`.
- **Sends its failures to the core's log by its cast's guest session** (D590 §4), as a page does
  (`reportFailure`, within the SDK's bounds): its player's fatal failure with its code, what failed
  and its file, a file it could not start, a grant it could not cast under, and what it did not catch.
  A Watch Together guest's part sends them by the guest's membership, as a guest reports by the
  grant it holds (D590 §3): its player's failure with its playback too, and a film of the group's it
  could not start. They wait in its storage and are uploaded every 30 s in one log archive, as the
  web client's are (D901 §5): what it meets with no cast or part, or after one ends, waits for the
  next, and an upload that fails is kept and sent again under its key. `src/failure-reports.ts`,
  `src/failure-reports.test.ts`, `src/guest.test.ts`, `src/guest-part.test.ts`.
- **Runs on Chromium 90**, the 3rd-generation Chromecast's: the build lowers syntax to it
  (`vite.config.ts`'s target) and `src/old-engine.ts`, imported first, fills the methods the bundle
  calls that it lacks. `src/old-engine.test.ts`, `src/main.test.ts`; only a device shows the whole: VQ58.
- **Server calls go through `@orpheum/sdk`.** `no-restricted-globals`.

## Read before changing

[D124](../../../docs/contributors/decisions/working-notes.md), [D188](../../../docs/contributors/decisions/working-notes.md) §3,
[D192](../../../docs/contributors/decisions/working-notes.md), [D193](../../../docs/contributors/decisions/working-notes.md) §6;
[cut-a.md](../../../docs/contributors/design/plans/cut-a.md) §2, §8;
[web-client.md](../../../docs/contributors/design/plans/web-client.md).

## Where to change

- The entry point: `src/main.ts`. CAF, reached without types: `src/caf.ts`. A sender's launch, the
  regular cast it asks for: `src/regular-cast.ts`. The log, its memory notes and when it shows:
  `src/log.ts`. The receiver as a cast target (its live connection, the cast it follows):
  `src/device.ts`. A cast under a grant:
  `src/guest.ts`; a Watch Together guest's part: `src/guest-part.ts`. Its failures' way to the core's log:
  `src/failure-reports.ts`.
- The CAF receiver SDK script tag: `index.html`.
