> **ABOUTME:** The closed beta's milestones B0–B5 (D313): what each holds, in what order, what each
> stands on, and the acceptance each ends with; then what is placed after the beta, what is a maybe,
> and what is not wanted. The plan that comes after Cut A's M0–M4.

# The closed beta

- **Status:** PLANNED — 2026-10-18, from [D313](../../decisions/working-notes.md#d313--the-closed-betas-milestones-joining-between-episodes-the-library-and-its-people-every-file-plays-well-the-ui-revamp-then-the-living-room),
  the owner's marks on every feature in the
  [milestone reassessment](../research/milestone-reassessment-2026-10-18.md), and D310–D312. Each
  milestone is phased, as [m4.md](m4.md) was, when it starts; the acceptance lines below are the
  agent's proposals, confirmed by the owner then.
- **Depends on:** [cut-a.md](cut-a.md) (M0–M4, built), [discovery-core.md](discovery-core.md),
  [discovery-mode.md](discovery-mode.md), [media-segments.md](media-segments.md),
  [play-state.md](play-state.md), [m5.md](m5.md), [tv-client.md](tv-client.md)

Who it is for (the owner, 2026-10-18): closed-beta households, each free for life (D310 §2), each
reaching its server through the paid service at app.orpheum-app.com (D310). B0 comes whole before
the first outside household, though the owner may open earlier as circumstances suggest. The UI
revamp waits until the features are in, and the TV comes last, "once we have the other features in
and can test properly". Music is left out until the closed beta ends.

Every phase, as in M4: behaviour changes carry tests that fail when reverted; a decision's Status
changes only once its clauses are read back against the code; `make check-pr` passes at each
phase's end.

Each item's status (the tables' Status column, and the bold word ending each Next batch entry)
was checked against the code, the decisions and the verification queue on 2026-11-29, and is
brought up to date at each batch's close, for the items the batch touched (lead.md §9). A
decision's own Status line can lag the code; where they disagree the code is what the status
says.

## B0 — joining the beta

Phased in [b0.md](b0.md).

A household goes from an invitation to watching, alone. Nothing here is new to the owner's own
household; nothing after it reaches anyone else without it.

| Item | Source | Size | Notes | Status |
| --- | --- | --- | --- | --- |
| The service's accounts: username and password, sessions, the account's panel with its server and *Generate key* | D310 §3, §11, §13; orpheum-connect's service.md P2 | L | The password sign-in's own design (hashing, the breached-password check, throttling, the idle limit: D312 §6, §8, §9) is written and built (D315) | **Built** (orpheum-connect; b0.md B.1–B.2, C.1; D315) |
| Passkeys for the service's accounts | D312 §7 | M | WebAuthn | **Built** (orpheum-connect, `internal/core/auth/passkeys.go`) |
| The operator's panel and invitations | D310 §10, D312 §4 | M | Over WireGuard only, with a passkey; invitations as URLs and QR codes with notes | **Built** (orpheum-connect's console: invitations, accounts, servers; its operator-console.md) |
| Enrolment by a one-use key | D310 §5, §8, §9; D311 §5; D312 §5 | M | 16 safe32 characters, an hour to use; a new key removes the old core | **Built** (b0.md C.1–C.2, C.6) |
| The accounts' safeguards | D312 §1–§3, §10–§17 | L | Re-confirmation and a record; the household told when its core changes; recovery done as recovery; timing-safe sign-in | **Built** (b0.md C.4–C.5; D318) |
| Every code to one pattern | D311 | M | The core's invitations, Watch Together's links, device codes: what each made, and the escape hatch | **Built** (b0.md phase D; D318, migration 0053) |
| A core that is very simple to install | D310 §5 | L | *Undesigned*: an image and steps a household follows without help, on a NAS, a mini PC or a VPS, needing no tunnel | **Built** (b0.md A.1–A.3: the image and `install-script`; D588, D589); a friend's OpenMediaVault install has run; the Mac routes' gaps are under Next batch |
| The identity key's recovery code | D292 §4 (K8a) | M | | **Later** (deferred by the owner 2026-10-20, b0.md E.1: a new key from the account page is the beta's recovery) |
| Connections that heal on network changes | discovery-core K3b, K4 | M | Replacing a failed connection is built (W2d); ICE restart and change events are not | **Partly**: replacing a failed connection is built; ICE restart and change events deferred by the owner (b0.md E.2) |
| The System page in plain words | discovery-core K12, K16 | M | First-run form, home address, counting where people get stuck | **Built** (b0.md E.3; VQ44 passed) |
| The paid service made whole | service.md M-S1–M-S4, M-S6 | L | Probe, names and certificates, caps, client integrity and kill switch, lapse | **Partly**: the probe, the zone writer, the kill switch (VQ374 passed), lapse (VQ371) and the backup (VQ372) are built; M-S6's Litestream, uptime checks and status page are not (orpheum-connect's service.md) |
| Bug reports from inside the app | [bug-reports.md](bug-reports.md); D74, D524 | M | Being built (2026-11-19) | **Built** (`internal/core/problemreport`, `web/apps/web/src/problem-report.tsx`; D524, D591), though D524's Status still says "to build" |
| Log levels changeable while running | the owner, 2026-10-15; D347 | M | The core's (D347), the nodes' (D525 §1) and connectd's (D529) are built; per-part levels come later (D347 §4) | **Built** (D347, D525 §1, D529); per-part levels **Later** (D347 §4) |
| Terms, privacy policy, Impressum | service.md P13 | ? | Placeholder pages only (orpheum-connect's panel), no lawyer's read. After the basics: the first outside household is a friend, "so the legal stuff isn't as important as getting the basics going" (the owner, 2026-11-19) | **Partly**: placeholder pages are built in orpheum-connect (`internal/panel/legal.go`; b0.md phase F, the owner 2026-11-27); a lawyer reads them later |

**Order:** the install and the service's accounts first, since everything else is reached through
them; then enrolment and the safeguards, which are one design; then the codes' pattern across the
core; then recovery, healing connections and the System page; bug reports and log levels whenever
a phase has room, as they help the rest be tested.

**Accepted when (proposed):** a household that has only an invitation link, on a machine it has not
set up before, gets from nothing to playing a film at app.orpheum-app.com with no help from the
operator. A second invitation for the same account hands it over and ends the first's sessions. A
new key removes the old core and the household's pages say so. A failed sign-in for an unknown
name, an unknown realm and a wrong password take the same time. A bug report from the app reaches
the household's admin with the logs that explain it, one a maintainer can triage without asking
for anything else (D524 §1).

## B1 — between episodes

Phased in [b1.md](b1.md) (proposed, 2026-11-20).

| Item | Source | Size | Notes | Status |
| --- | --- | --- | --- | --- |
| Next Up: the Home row and a series' next episode | [play-state.md](play-state.md); cut-a §1 | S–M | | **Built** (`internal/core/api/home.go`, `web/apps/web/src/home.tsx`; b1.md A) |
| Intros and credits detected | [media-segments.md](media-segments.md); D82; the owner, 2026-10-18 | L | Chapters first, then audio fingerprints across a season | **Built** (chapters: `internal/core/library/segments.go`; fingerprints: `internal/core/repeats`, b1.md D) |
| Skip intro, recap and credits | D82 | S | | **Built** (`web/apps/web/src/segments.tsx`); its TV walk, VQ373, is open |
| The next-episode countdown, which a person can turn off | D82, D139; the owner's note | S | Autoplay is the countdown's ending, with its setting | **Built** (D339; it starts at the credits where a segment says so, `up-next.tsx`) |
| Scrub-bar thumbnails (trickplay) | D102, D114 | M | No plan file yet | **Built** (trickplay.md F1–F3: `internal/core/trickplay`, `web/apps/web/src/scrub-pictures.tsx`); VQ423 open |
| A Watch Together group carried from episode to episode | D121, D135 | M | Needs Next Up | **Built** (D339, up-next.md §10); b1.md E.2's two-member Playwright run is in `web/e2e/together.spec.ts`; its device walk, VQ70, open |
| The host's media keys and lock screen move the group | D268 §4 | M | | **Built** (`watchMediaSession` in `player-commands.ts`; b1.md E.1); its device walk, VQ373, is open |
| Chapters in the player | media-segments.md | S | Only if it comes easily, else the open beta (the owner) | **Not started** (no chapter marks or list in `web/apps/web/src` or `web/packages/player`) |

**Order:** Next Up, then the segment table and detection, then the controls that read it (skip,
countdown, chapters), then Watch Together's episode-to-episode, then thumbnails.

**Accepted when (proposed):** on a test season with known intro and credits times, detection finds
each within a second, and skip lands there. Watching an episode to its credits counts down and
plays the next, or does not, as the person's setting says. Next Up names the right episode after
watching out of order. A Watch Together group plays on into the next episode together.

## B2 — the library and its people

Phased in [b2.md](b2.md) (proposed, 2026-11-21).

| Item | Source | Size | Notes | Status |
| --- | --- | --- | --- | --- |
| Genres on the title page and as a filter | D95 (the owner: genres first) | M | Cast, crew and ratings later | **Built** (b2.md A, `GenreLinks` in `title-head.tsx`; the filter by D417, D480 §1) |
| Browse filters and more sorts | the feature-standing audit | S–M | | **Partly**: genre, decade, unwatched and five sorts are built (D366, D480); b2.md E's languages, resolution, runtime and date watched are not |
| Watched marks, and marking watched | the owner's note | S | One more icon in the poster's tray, which a person can toggle | **Built** (D370), marked on the pages rather than in the tray (b2.md question 3, the owner 2026-11-27) |
| The watchlist | D140 §3, D150 §3 | S | ~~Its tables exist~~ It has no table yet (b2.md, 2026-11-21) | **Not started** (b2.md C; no table or handler) |
| Episode orderings | D96, D210 | M | | **Built** for B2 (the viewing order; b2.md B's refresh and the files' order); a person's own ordering waits for B4 (b2.md question 2) |
| Missing episodes | D187 | S–M | | **Not started** (b2.md D) |
| Disc images (ISO, VIDEO_TS) | D306 §4–§5 | M | Filed as not supported today | **Partly**: an ISO is read (`internal/node/disc`; D350, D404; VQ73–VQ75 open); VIDEO_TS folders are still skipped (`SkipDiscFolder`, b2.md F) |
| Profiles: who's watching, a PIN to switch | D150 | M | The profile picker is unplanned | **Not started** (b2.md H) |
| A second factor on the core's own accounts | F47 | M | | **Not started** (b2.md G; nothing in `internal/core/auth` checks one) |

**Accepted when (proposed):** genres from TMDB filter the films page; a film marked watched shows
it in its tray and moves out of Continue Watching; a series in DVD order plays in that order; a
missing episode is listed as missing; an ISO plays; switching profile asks for its PIN; a core
account with a second factor cannot sign in by its password alone.

## B3 — every file plays well

| Item | Source | Size | Notes | Status |
| --- | --- | --- | --- | --- |
| The playback survey | [playback-survey.md](playback-survey.md) | M | First: it aims the rest | **Not started** (playback-survey.md is PLANNED; no results under `design/research/`) |
| HDR tone mapping to SDR | transcoding.md | M | Scoped before it is committed to; deferred if large (the owner) | **Not started** (no tone-mapping filter in `internal/node`) |
| VAAPI and AMD encoding | transcoding.md | S–M | | **Built** (`internal/node/encode` encodes by `h264_vaapi`; an AMD RX 6600 XT passed in deploy/hwtest, D332) |
| Caption style controls | D90, D137 | M | | **Not started** (no caption style setting in `web/apps/web/src` or `internal/core/preferences`) |
| Language defaults per person; forced subtitles | D23, D24, D138 §7 | M | | **Partly**: the last language chosen follows a series (D230, `internal/core/preferences`) and a forced track is a kind of its own; no per-person default language found |
| Night mode | audio-presentation.md | M | Dynamic range compression, beside the dialogue boost | **Built**, to walk (VQ447): the Sound menu's Dynamic range, kept per device, made by `acompressor` in `internal/node/encode/mix.go` (D336 §2, §5) |
| HEVC played as it is where the browser can | the owner's note | S–M | Prepares stay H.264 for the beta | **Built** (`internal/core/decide` places `hevc-sdr` and `hevc-hdr10`; the client reports them, `web/packages/sdk/src/playable-formats.ts`) |

**Accepted when (proposed):** the survey's results are recorded and name the next format to support.
An HDR film on an SDR screen shows its test pattern's tones within a stated tolerance. A film plays
with its subtitles in the person's style and language without a choice. Night mode measurably
narrows the loudness range of a test film.

## B4 — the UI revamp

D245's M5 ([m5.md](m5.md)), over the features above: one skinned interface from the research
already done, a UI principles document, and an architecture that lets one screen change without the
rest. m5.md's open questions are answered when it starts.

## B5 — the living room

| Item | Source | Size | Notes | Status |
| --- | --- | --- | --- | --- |
| TV mode for a TV's own browser | m5.md Q5 | M–L | Remote-control navigation and a layout for across the room; Fire TV's browser already plays (the owner) | **Partly**: remote-control focus navigation is built (`focus-engine.ts`, `focus-navigation.ts`; walked on the Fire TV); no layout for across the room |
| TV sign-in by a code the TV shows, through the paid service too | D93, D288; discovery-core K15 | M | | **Built** (b0.md E.4; VQ46 passed) |
| Google Cast | cut-a M6; D88, D135–D137; D226 §4 | L | A receiver page registered with Google, no app store | **Built** (`web/apps/cast-receiver`; VQ287 passed, VQ286 open); any Cast device on the network under a grant is built too (D465, google-cast.md; VQ302, VQ303 passed) |
| AirPlay from Safari | [airplay.md](airplay.md) | M | A playlist the TV fetches itself and a grant lasting the film; the spike first | **Built** (airplay.md; D473, D523); VQ367 and VQ368 open |
| "Get this ready" and the session-start prepare | cut-a M6 | S | | **Dropped** (the owner, 2026-11-29: "I don't see much value in it now that we've implemented a full interest system"): the whole-film prepare it named was retired by D344, and what a person shows interest in is made ahead already |
| Voice on a second device as the same person | watch-together.md; D120 | M | The film on the TV, voice on the phone | **Partly**: the `voice` and playback roles are built (D120, `internal/core/together`); a second device joining as the same person is not (watch-together.md) |

**Accepted when (proposed):** cut-a's M6 acceptance, on the TV the beta's households actually use:
with the film on the TV and voice on the phone, a whole film completes with no manual
resynchronisation; a prepared rendition plays without stalling over the "congested" profile;
resuming at home continues from the remote position.

## Next batch (filed 2026-11-29)

From the owner's answers on D583 and the Mac trials of the install (an Intel Mac on Docker 19.03,
an M4 on OrbStack and on Docker Desktop 4.43.1):

- **D583's gaps are closed now, so that no later migration is needed** (the owner): a `version` on
  each fact of a file's bytes that keeps a failure, and a time on the scrub-bar pictures' fact.
  **Built** (step 0102 and cache schema version 60; D583 §2).
- **Failures the player met go on the list of files that failed** (the owner; D583 §6). Which
  errors of a client count as the file's fault is put to the owner with the build.
  **Built** (D590 §1): a signed-in page's report of a chunk the server could not make lists its
  file as its play at once, a failure to decode once a second device has failed so on the file, and
  no other code; kept in step 0103's `player_failure`, which `internal/core/failedfiles` writes.
- **An error either side meets is recorded in the logs** (the owner: "We should also in general be
  recording errors that either side has in the logs"): the player's and the server's alike, so a
  report holds both. What each side logs today is audited first.
  **Built**: the audit, then D590 §3 as D591 amends it (a client's failures reach the core's log,
  a stranger's reach Connect's, and a problem report holds them).
- **The core is unhealthy on Docker Desktop for Mac with the compose file as written.** Its health
  says "the node channel could not start: make /run/orpheum/core/core.sock mode 0600: chmod …:
  invalid argument": `/run/orpheum` is a folder of the Mac shared into the VM, and a socket there
  takes no chmod. OrbStack takes it. **Built**, and walked on the Intel Mac's Docker Desktop 2.3 (2026-11-29: both healthy, the sockets in the volume, port 8441 answering on the Mac's loopback alone, the setup page offering the Mac's address); a current Docker Desktop is VQ442: the `mac` route's compose file,
  `deploy/mac/compose.yaml` (D589 §2), with `/run/orpheum` a named volume both containers mount and
  the core's ports published in place of the host's network, and the quirk in idiosyncrasies.md. Walked
  on the M4's Docker Desktop 4.43.1 and OrbStack (2026-11-29): healthy. An arm64 image played a film on the
  test phone from the M4's OrbStack (VQ442, passed). Who is at home on a Mac, and the router's port
  mapping there: **Built** (D593 §1–5): the file publishes an away port, 8445, the router's mapping
  forwards to it at the address at home, and a request on it is away whatever its address, the
  router having to be named on the System page; when the discovery's outside probe comes in by the
  home HTTPS port instead, a forward made by hand, nothing counts as at home and the Network page
  tells the admin to point it at 8445 (§5). The install guide tells a forward
  made by hand the same (§6, built). **To do**: a walk on a Mac
  behind a router that maps ports (VQ443), and freezing the file with the release that first names a
  Mac supported.
  **The install guides, for Mac and Windows** (the owner, 2026-11-29: "Once we have all of this
  verified, I want the install guides updated so that windows and mac users can easily install and
  use orpheum"). **Built**: a `windows` route, `deploy/windows/compose.yaml` (D594), Docker's VM as
  on a Mac (the shared `RunsInDockersVM`), its data in a named volume and its media at `/media/1` to
  `/media/4`; the guide's Mac and Windows parts, which D593 §6's hand-made forward is now part of.
  The Windows file as generated is walked on the VM (VQ444, 2026-11-29: installed by the guide,
  played, kept its data), and the release attaches `orpheum-mac.yaml` and `orpheum-windows.yaml`
  (`.github/workflows/release-image.yml`). **Built since** (2026-11-30): the Update page shows
  Windows `docker compose pull` and `docker compose up -d` as two lines, as PowerShell 5.1 does not
  read `&&`; the setup page on Windows says the code is in the core's log; and the Windows file
  mounts a `backups` folder beside it at `/backups`, where `start --backup-copies` writes a copy of
  each backup, with the server's keys (the owner, 2026-11-30), which `restore --from /backups` takes
  the newest of, so the volume's loss loses nothing (compose file version 4). **Walked** on the VM
  (VQ444 parts 7, 8, 10, 11, 2026-11-30: the volume deleted and restored twice by the guide's
  steps), which found a deleted folder made again as root's and unwritable, mended by
  `orpheum-folders` giving it to the server's user (D595 §7). **To do**: the Update page's two
  lines on a release's image (VQ444 parts 5 and 9); freezing both files with the release that first
  names them supported. **Built** on the owner's go (2026-11-30): the System page's Backups on
  Windows name the folder, say its copies hold the keys, and say when the last copy failed (D595
  §8).
- **A file with no picture in a video library is a problem for the admin, not a film** (the owner,
  2026-11-29, media-kinds-and-sets.md §11.2): it became a film, and failed where it must be
  converted. **Built**: a file of a video's extension whose read finds no picture is filed skipped
  for having none (`internal/core/library`'s `fileNoPicture`, reason `noPicture`), so no kind of
  library files it: not browsed, identified, searched or worked on, and a film made of it before
  leaves the shelf at the next scan; a later read with a picture makes it a video. Files that failed
  lists it as its scan, "This file has no picture, so it is not shown as a video.", counted once in
  Needs attention (`internal/core/failedfiles`). A file of a non-video extension (an .mp3 among a
  film's extras) is never read nor listed. Every library kind today is one of videos.
- **The address at home is the Docker VM's** on every Mac route (172.18.0.2, 192.168.139.2,
  192.168.65.x): the setup links the log prints and "Address at home" are wrong.
  **Built** (D588 §1–5: the setup page offers the address the admin's browser reached; and for the
  `mac` route D592: its core guesses none and learns the Mac's address a request at home names,
  though it does not hold it, `internal/core/home`'s `MachineIsAVM`, set in
  `cmd/orpheum/address_at_home.go`, and its discovery is told that address). Walked on the Intel Mac and on
  the M4's Docker Desktop and OrbStack (2026-11-29, VQ442 parts 1 and 2).
- **Docker 19.03's seccomp profile aborts the node's tools** (`seccomp=unconfined` let them run),
  and the core too since the 2026-11-29 image (`pthread_create failed`: it refuses clone3;
  idiosyncrasies.md). The guide asks a Mac for a current Docker Desktop or OrbStack (D594).
  **To do**: the DS218 checked for the same; no shipped file turns seccomp off.
- **A library made on the welcome page is `changeDetection: "manual"`.** **Built**: it watches for changes (D589 §1).
- **The install guide:** Docker Desktop needs published ports; an old Intel Mac; and the log's
  `orpheum setup-code` line needs `--instance /var/lib/orpheum/core`. **Built**: the guide's On a Mac and On Windows (D593 §6, D594), and the
  log, doctor and start-over name the command with its folder (`Instance.setupCodeCommand`,
  `cmd/orpheum/instance.go`). The log's sentence now reads "printAgain prints both again", the
  command in a field of its own, as the log's lint wants one fixed message: the wording is the
  owner's to judge.
- **An answer through a relay could hold no candidate at all and no error**, when gathering ended
  before the relay's wait, as it does for a core with no address of its own (found as a flaky test,
  2026-11-29). **Built**: `awaitRelay` fails it however gathering ends
  (`internal/core/rtcapi/relay_failed.go`).
- **A resume after a pause of about a minute takes about four seconds; after a short one it is at
  once** (the owner, 2026-11-29, on staging). The browser's: Chromium lets go of a paused
  player's decoders after about 15 seconds and makes them again at the resume (idiosyncrasies.md;
  0.2 s against about 1 s in headless Chromium, nothing asked of the server).
  **Closed**: the owner's four seconds were on a very old laptop (the owner, 2026-11-29), where making
  the decoders again is slow; nothing of ours waits.
- **Files that failed is long to walk with a remote** (the walk of VQ440 on the test Fire TV): a
  row showed its error whole, which for FFmpeg's account of a file is up to eight thousand
  characters, so ten rows took some fifty presses of Down, the focused button off the screen
  between them; and after Back from the page the focus was on the page's body, not on the line
  that led there. A fold to the first four lines was built and walked first, then replaced on the
  owner's word (2026-11-30): "a short summary per line and a button to pop up the details rather
  than fold a huge chunk of data out on the page". **Built** (VQ445; steps 1 to 5 walked on the
  test Fire TV, 2026-11-30, with one-line errors; an error of many lines, step 6 at a computer and
  step 7 are still to see): a row shows the
  error's first line, cut by an ellipsis; "Show the whole error" opens it whole in the app's
  dialog (`ModalDialog`), its text scrolled inside the dialog by a remote's Up and Down
  (`readThroughMark`, focus-navigation.ts), Copy for the report above it as in the row, Done, Back
  and Escape closing it with focus back on the button. **Built** too (VQ445 step 7), on the
  owner's word (2026-11-30): where Back returns to a page that no longer draws what had focus, focus
  goes to the page's usual landing place, as a fresh visit has it, once the page has drawn what it
  will and only while focus is on nothing (input-layer.tsx `startOnEntry`); Needs attention's
  arrival is its first section's first line. **Built** on the owner's go (2026-11-30): a row
  whose error is one line of at most 200 characters shows it whole, wrapped, and offers no "Show
  the whole error", whose dialog showed that same line.

- **A Chromecast forgets its dynamic range between casts** (VQ451 step 8, the lead's walk,
  2026-11-30). The range is kept on the receiving device (D598 §3, D336 §5), and a Chromecast's
  device lives for one cast (D465 §1): Night mode chosen on its remote holds until that cast ends,
  and the next starts at Full range. An Orpheum cast device and a Fire TV keep theirs. Proposed,
  for the owner to choose: (a) the core keeps the range by the person and the Chromecast's name,
  which the grant already carries, and gives it to the device it makes for the next cast (a
  migration step; two Chromecasts of one name share it); or (b) each cast to a Chromecast starts
  at Full range, said in D598 and VQ451. The lead recommends (a): Night mode is chosen for a room,
  and the room's Chromecast is what a person thinks they set. **Proposed**. The owner chose (a)
  (D602 §1). **Built** (VQ452), with no migration step: the ranges are one preference of the
  person's, by the Chromecast's name.

- **A television's margin is the person's to set** (the owner, 2026-12-22, for a batch after the
  release): "I'd like a way to control the margin size on a TV. Right now the fire tv interface
  looks a little wonky with the big margins because the TV doesn't do any overscan shenanegans."
  The television's safe margins (D788) assume a set that overscans; the owner's Fire TV does not,
  so the frame stands well in from the screen's edges. **The owner's direction** (2026-12-22): "We
  could do something similar to what the Amazon fire tv does, and put it in the device submenu".
  Fire TV's own display calibration draws arrows at the screen's four edges and corners over a
  dark screen, says to press Up and Down until the arrows are wholly visible, and offers Cancel,
  Reset and Accept. Ours would do the same for the app's margin, opened from the device's menu,
  kept by device. **To propose with the build**: the steps (none up to today's margin, which
  Reset restores), which menu is "the device submenu" today, and whether a cast receiver offers
  it. **Settled** (2026-12-23): the designer's slice, four margins each
  set alone, from This device's Screen edges on a whole-screen page (D814); **Built** (VQ543).

- **A series its `tvshow.nfo` identified has its provider's images too** (the owner, 2026-12-25:
  "put the fix in for series as well, in a later batch"). D849 gives a film its NFO identified, in
  a library of NFO files first, then TMDB, the provider's images by the NFO's id; a series so
  identified still asks nothing, and shows only what is beside its media and its episodes' frame
  stills. The same for a series: owed the provider's answer for its own images (and its seasons'),
  by the `tvshow.nfo`'s TMDB, IMDb or TVDB id, its details kept the NFO's (D849 §4). **To build**.

## After the closed beta

- **Before the open beta:** the discovery a household runs on its own VPS (D310 §7; possibly during
  the closed beta if a tester wants it).
- **The picture the later kinds and sets are placed by:**
  [media-kinds-and-sets.md](media-kinds-and-sets.md) (a sketch; the owner, 2026-11-29).
- **Revisited when the closed beta ends:** music ([music-opensubsonic-2026-10-18.md](../research/music-opensubsonic-2026-10-18.md));
  with it, tracker module files (MOD, XM, S3M, IT) are to play too (the owner, 2026-11-29). Open:
  rendered by the server or played by the client. The clients of an API that already exists play
  no module, which speaks for the server; the node's FFmpeg build reads them, by
  libopenmpt (checked 2026-11-29 on staging with a module made for the test: probed as 7.68 s of
  48 kHz stereo and encoded to AAC, named `mod.<name>` or `<name>.mod` alike; the owner's own
  modules were out of the sandbox's reach).
  The owner also wants the displays a tracker's player shows (2026-11-29: "extract data from the
  mods such that we could simulate the effects people are used to seeing client-side"). The lead's
  proposal, not decided: the server renders the sound and, beside it, a timeline read from the
  module (each row's time, and each channel's note, instrument and volume), from which our own
  client draws the scrolling pattern and the channels' meters; a spectrum needs no data, the
  browser reads it from the sound it plays. FFmpeg gives the sound alone: the timeline needs libopenmpt's own interface, in a tool of the node's.
  Much later, arcade machines' music too (the owner, 2026-11-29). A first look, nothing decided: the
  player the owner remembers, M1, plays from the machines' ROMs and has not been released since
  2008; the kept form today is the VGM file, a log of what the game wrote to its sound chips,
  which a player library (libvgm, unchecked) renders. The node's FFmpeg build has no reader for
  either.
- **Later** (the owner's marks): cast, crew and ratings; collections; external lists; NFO write;
  the metadata editor; play statistics; parental controls and the rules engine; limits per role;
  the sharing page; scoped API keys; bigger Watch Together groups and reactions; bitmap subtitles
  (sooner if people ask); fetched subtitles checked automatically; wider prepared outputs; an
  external player; audio description; playback speed; store apps for TVs; a Jellyfin-compatible
  API; DLNA; native apps, which start at the owner's word that the web client has settled (D584);
  offline downloads; small player extras; a metrics endpoint; a second media node; several cores per account; billing; plugins; other languages;
  accessibility as a release gate; the dependency audit; and an optimisation sweep once most
  features are in (the owner, 2026-10-18: first loads after a deploy pay one-off costs, and the
  regular timings are acceptable); and, at the same point, a sweep of other media servers' and
  players' test suites for tests we have not thought of and should have (the owner, 2026-11-03:
  "Mine other similar codebases for tests we haven't thought of but should be doing. We'll do this
  after we have the majority of the features in"), its findings joining
  [testing-strategy.md](testing-strategy.md) as the 2026-09-21 source sweep's did.
- **Future, unscheduled** (the owner, 2026-11-03): a theater mode, a mode icon beside Watch
  Together's and cast's that keeps the browser in full screen on every page, so the device behaves
  as near a native app as it can; the open question the owner named is a playing film leaving its
  own full screen for the page's view without taking the browser out of full screen.
- **Within the next few batches** (the owner, 2026-12-02, D610): Trakt, [trakt.md](trakt.md), and
  a play count.
- **Maybe:** OIDC or LDAP; recommendations; trailers; Watch Together's text chat; each
  viewer's own subtitles and audio; our own relay.
- **Not wanted:** the API's compatibility gate for now (the owner: *"First we build out the
  functionality, then we can think about making an API"*); live TV; photos.
