> **ABOUTME:** Checks that only a person with the hardware can do — a film on a television, a
> voice call across two houses. A fix that no automated test can turn red names its item here
> in a `Verified-By: VQ<n>` trailer; until it is ticked it is owed, which revert-red lists (D378).

# Verification queue

[D190](decisions/working-notes.md#d190--the-testing-strategy-devices-report-on-themselves-against-numbers-a-missing-capability-fails-every-check-first-shows-it-can-fail-and-the-lab-is-built-from-what-is-on-the-shelf)
requires every behaviour change to be able to turn a test red when reverted. A few cannot: the
symptom shows only on a device, a network or a room. For those, the change adds an item here,
someone does it, ticks it, and the commit carries `Verified-By: VQ<n>`.
`scripts/check_revert_red.py` refuses the trailer if the item is missing, and lists an unticked one as
owed, not a failure: the owner decides when a batch goes out with checks owed (D378). yoloAI's
free-text trailer was never used, because nothing checked it.

**Format**, one line per item, IDs never reused:

```
- [ ] **VQ<n>** — <what to do, on which device, and what "passes" means> (<commit or branch>)
- [x] **VQ<n>** — … — done <date> by <who>: <what was seen>
```

An item is ticked only by the person who did it, and only with what they saw.

Before writing an item, read "Devices for testing: who can drive what" in `orpheum-ops`'s
`machines.md`: a step the lead's own devices can show is walked by the lead and recorded in the
item, and the owner is given only the steps that table says the lead cannot do (the owner,
2026-12-03).

## Items

- [x] **VQ1** — On the development NAS (J3455), run
  `go test -run '^$' -bench HashPassword -benchtime 10x ./internal/core/auth` and read
  `BenchmarkHashPassword_DefaultParameters`. Passes at 500 ms/op or less
  ([D194](decisions/working-notes.md#d194--secrets-our-users-passwords-are-hashed-third-party-secrets-are-sealed-with-a-key-that-never-enters-the-database-and-nothing-reads-a-secret-back-out)
  §2); above it, the memory cost comes down to OWASP's 46 MiB, t = 1. For reference, an
  i3-N305 VM measured 50 ms. (M1) — done 2026-10-12 by the owner on the development NAS, two runs:
  `BenchmarkHashPassword_DefaultParameters-4 10 109870320 ns/op` and `10 118155167 ns/op`, 110 and
  118 ms, within the 500 ms; the parameters stay.
- [x] **VQ2** — In Firefox on the dev loop, play a prepared film or episode with sound in its
  centre (any dev-library MKV but the stereo ones), and tick and untick **Dialogue boost**
  while it plays. Passes when the change is heard within about a second of the click, with at
  most a moment's pause. Before this change it took two to four seconds whatever the segment
  length. (the seek after an audio switch in `web/packages/player/src/hls.ts`) — done
  2026-09-26 by the owner: *"Yup, works within about a second now."*
- [x] **VQ3** — On an Android phone in Chrome, and in desktop Firefox, on the dev loop, play
  **Remux Film (2021)** and choose **English** under **Subtitles**. Passes when the text
  appears over the picture, styled as its ASS says, inside the picture's area and not under the
  controls, within a few seconds of choosing it. Then press **Later** three times: the offset
  reads +0.3 s and the text moves at once, paused or playing. Leave and play the film again:
  it starts at +0.3 s. (JASSUB in `web/packages/player/src/subtitles.ts`) — done 2026-09-26 by the owner, on an Android phone in Chrome: *"Subtitles render, and I've
  observed the subtitles arriving later and earlier when I adjust the offset"*, and the offset
  was still set after the page reloaded. Desktop Firefox not yet seen.
- [x] **VQ4** — On an Android phone in Chrome, on the dev loop, play **Remux Film (2021)**, let it
  play past 0:20, pause, and leave the page. Play it again: it starts where it was paused, with no
  question asked. Then press **Start over**: it plays from 0:00. On a second device signed in as
  the same person, play it past 0:25 and leave; on the phone, play it again: it starts near 0:25,
  the later watching, not the earlier. (`web/apps/web/src/play-state.ts`) — done 2026-09-26 by the owner, on an
  Android phone in Chrome, after `5da8b69`: *"Yup works correctly with pause and without"*; the
  second device's part not yet seen.
- [x] **VQ5** — On an Android phone in Chrome, on the dev loop, play two films partway and leave
  each. Open the home screen (Films): **Continue watching** shows both, the last watched first,
  each with how far along it is, and touching one plays it from where it was left. Press **Hide**
  on one: it goes, with **Undo**, which brings it back. Hide it again and play it a little: it is
  back by itself. The row scrolls sideways and fits the phone's width.
  (`web/apps/web/src/continue-watching.tsx`) — done 2026-09-26 by the owner, on an
  Android phone in Chrome: *"Browser test on Android worked fine. With 3 partially viewed films
  the row showed a scroll bar that matched the width, so all looks good."*
- [x] **VQ6** — On an Android phone in Chrome, on the dev loop, play **Remux Film (2021)**,
  choose **Spanish** under **Subtitles**, and leave. Play it again: Spanish is chosen and drawn
  from the start. Choose **Off**, leave, and play it again: subtitles are off. Then switch apps for
  a while and come back: after the page reloads, the choice is still there.
  (`web/apps/web/src/subtitles.tsx`) — done 2026-09-26 by the owner, on an
  Android phone in Chrome: *"Verified on the phone."*
- [x] **VQ7** — On the dev loop, as owner on a computer, open **People**, add a person, and send
  the link shown to an Android phone. On the phone, open it: choose a password, and it signs in.
  On the phone, open **Your account**, name a device and make a code. On a television's browser
  (or a second browser), open the server, choose **I have a code**, and type the code in capitals
  with a space for the dash: it signs in as that person. The code does not work a second time.
  Back on the computer, **New link** for the person, and the old link no longer works. On the
  phone, **Your devices** lists the phone and the television; while a code is showing, let the
  phone sleep and wake it: the code is still there. **Remove** the television: its next page
  load asks it to sign in.
  (`web/apps/web/src/people.tsx`, `register.tsx`, `code-sign-in.tsx`, `account.tsx`) — done
  2026-10-12 by the owner; a removed device showed it was signed out only at its next click, which the
  owner wanted at once: since then a shown page asks every minute and as it is shown again
  (`web/apps/web/src/signed-out-watch.ts`).
- [x] **VQ8** — On the dev loop, on the Android phone, play a film: before it plays, it asks how
  the device plays sound. Choose **Headphones**; a film with 5.1 sound then plays through a
  prepared copy, saying the device plays stereo, with the **Dialogue boost** switch. Turn the
  boost on, go back, and play another 5.1 film: the switch starts on, and the voices are raised.
  Under the video, **Change** the sound to **Soundbar or receiver**: a film the browser can
  play plays as it is, with no switch; one prepared for its container or sound (an MKV, TrueHD)
  keeps the switch, and the boost works on it. In **Your account**, the device's sound shows the same and can be changed there
  (D222). (`web/apps/web/src/sound.tsx`, `play.tsx`, `your-devices.tsx`) — done 2026-09-27 by
  the owner, on an Android phone: *"Everything works as expected. when I select sound bar, I
  still see the dialogue boost button, and it boosts the channel"*; the receiver step was
  corrected to that (A11), and the owner kept the switch: *"Yes we keep the switch"*.
- [ ] **VQ9** — On the development NAS, with Landlock switched on at boot (`cat /sys/kernel/security/lsm` lists
  `landlock`), run `go test ./internal/node/confine/ -run TestEscape -v` from the tree: both
  escape tests pass, and neither is skipped. Then start the node there and open **System**:
  it says FFmpeg runs in its sandbox on the development NAS, and doctor's confinement
  finding is ok. M3's acceptance asks for the escape test green on the development NAS (cut-a §8, D112).
  (`internal/node/confine/`)
- [ ] **VQ10** — On the development NAS, start the node and open **System**, as admin. Under the machine,
  **Hardware encoding** says video is encoded on the GPU with Intel Quick Sync; **What it sees**
  lists `/dev/dri/renderD128` with its driver (i915 or xe) and says the server may open it; the
  Quick Sync trial worked, and doctor's hardware finding is OK. Play a film whose video the
  browser cannot play (HEVC 10-bit on a phone): it prepares and plays, `intel_gpu_top` shows the
  video engine busy meanwhile, and afterwards **Recent prepared copies** lists it made with Intel
  Quick Sync, faster than real time. With Landlock on (VQ9), all of it holds: the GPU is granted
  to the confined encode (cut-a §6, D225). (`internal/node/encode/encoder.go`, before D344 `internal/node/prepare/encoder.go`,
  `internal/node/hardware/`, `internal/node/confine/landlock_linux.go`,
  `web/apps/web/src/system.tsx`)
- [ ] **VQ11** — On the dev loop, as admin, open **Settings** and set the OpenSubtitles username
  and password. Play a film that has no German subtitles, and under the video choose **Find
  subtitles…**, pick German and **Search OpenSubtitles**: it says how many of the day's downloads
  are left (20 on a free account), says none is checked against the sound, and lists what
  OpenSubtitles has, a copy **made for this very file** first when there is one. **Download** one:
  the film plays again with it chosen, named "downloaded, unverified" in the menu, and the count
  is one lower next time. **Earlier**/**Later** move it. Play the film again: it starts with that
  subtitle. Set a wrong password: the search says OpenSubtitles refused the login.
  (`internal/core/providers/opensubtitles/`, `web/apps/web/src/subtitle-search.tsx`, D224)
  *Run by the lead on staging, 2026-11-02, Linux Chrome 156, file 241.* Passes but for
  one part unseen. A refused login (staging was first given the account's email address, which
  OpenSubtitles answers 400) now says OpenSubtitles refused it ("fix(opensubtitles): a login answered 400 is a refused login"). With the username: "20 of 20
  downloads left today", the note that none is checked, 11 German results; the download played on with
  it chosen as "German · … · downloaded, unverified", its 1,476 cues loaded; played again, it started with
  it; Later and Earlier moved its cues 0.1 s each way; the next search said 19 of 20. Unseen: a copy
  made for this very file first, as none of the results matched this file.
- [x] **VQ12** — On the dev loop, on the Mac, in Chrome and then in Safari: play *file 42*
  (director's cut) from the real films (`/play/42`) and then *file 59* (`/play/59`),
  once both are measured (the job view lists `measure_loudness` jobs until then). Under the video,
  **Level loudness** is on and says file 42 is raised about 13 dB; with the volume untouched, the
  two play at about the same level, and file 42's dialogue is clear with the Mac's volume where it
  is for other films. Turn **Level loudness** off: file 42 is quiet again at once, and the note says
  it plays as it was mixed; reload, and it stays off. Turn it back on. Play a film whose sound is
  prepared (one with 5.1 sound, on built-in speakers): it is levelled too, and switching the dialogue
  boost changes the voices, not the whole film's level (D226).
  (`web/packages/player/src/gain.ts`, `web/apps/web/src/levelling.tsx`,
  `internal/core/playback/loudness.go`) — done 2026-09-29 by the owner, on the Mac: *"Loudness
  works fine in chrome and safari"*.
- [ ] **VQ13** — On an iPhone, in Safari: play a measured film that plays directly, with the ring
  switch on silent: it plays with sound, and the note says this device sets its own volume. Play
  a measured film that is prepared after it was measured: it plays levelled (D226 §4).

- [ ] **VQ14** — On an iPhone, in Safari, on the dev loop after `make dev-reset`: play
  **TrueHD Film (2022)** (H.264 with TrueHD, so it is prepared on play), then **Remux Film (2021)**
  and choose **English** under **Subtitles** (its ASS track). Passes when each film's picture
  moves within 8 s of pressing play, the reason it is not played directly is on screen, and the
  ASS text appears over the picture. The dev library has no one file with H.264, TrueHD and ASS
  together; `web/e2e/play-timing.spec.ts` checks that file in Chromium and Firefox, and this item
  is its iPhone Safari half (cut-a §8, M3's acceptance). (`web/packages/player/`)
- [ ] **VQ15** — On the Mac, with Apple's HTTP Live Streaming tools installed: once VQ14 has
  prepared **TrueHD Film (2022)**, copy the rendition's directory (the one holding
  `master.m3u8` under `.dev/node/cache/prepared/`) to the Mac and run
  `mediastreamvalidator master.m3u8` in it. Passes when it reports no errors (cut-a §8, M3's
  acceptance: `mediastreamvalidator` passes on a prepared rendition).
  (`internal/node/prepare/arguments.go`, retired with the prepare, D344)
- [ ] **VQ16** — On the development NAS (Debian trixie), as your own user: install Docker Engine from Docker's
  Debian repository and add yourself to the `docker` group, clone the repository, and run `./dev
  make check`. Passes when the first run builds the development image (`deploy/Containerfile`)
  without an error and the gate passes inside it. Then run `ORPHEUM_DEV_PUBLISH=0.0.0.0 ./dev make
  dev` and open `http://<devnas.example's LAN address>:5173` from another machine's browser: passes when the
  dev library appears and a title plays. Also check that nothing but the clone changed on the host:
  `docker volume ls` shows the `orpheum-dev-*` volumes, and no Go, Node or FFmpeg was installed
  outside Docker. The launcher and the image were written in a sandbox without a container engine
  and have never been built or run
  ([D235](decisions/working-notes.md#d235--development-and-deployment-run-in-containers-one-image-family-one-command-each-built-by-goreleaser)
  §3). (`./dev`, `deploy/Containerfile`)

- [ ] **VQ17** — On the development NAS, after `./dev --stop` and `ORPHEUM_DEV_PUBLISH=0.0.0.0 ./dev make dev`
  with `ORPHEUM_DEV_MEDIA` on `/tank`: the core's log line `a node said hello` lists its
  `devices`. Passes when the media root's device is `zfs:tank`, its `disks` are the pool's data
  disks, and its `kind` is `spinning` (or `ssd` when every disk of the pool is one), and the
  `.dev` directories' device is the disk the clone is on, of kind `unknown` when it is behind USB
  and udev read no rotation rate from it (seen 2026-10-03: the USB SSD `sdc` was called spinning,
  the kernel's guess through its bridge, before that was set aside). The pool is followed to its disks through
  the host's `/run/udev`, which `./dev` mounts read-only into the container; no ZFS was at hand
  where this was written ([D240](decisions/working-notes.md#d240--the-core-keeps-the-smarts-a-scan-is-a-listing-the-core-compares-the-work-it-implies-is-the-cores-to-schedule-and-the-node-enforces-its-devices-limits-and-pauses-background-work-for-play) §5).
  (`internal/node/hardware/storage.go`, `./dev`)

- [ ] **VQ18** — In a desktop browser and on the iPhone, against the dev loop: start
  **Direct Play Film (2020)** (it plays the original), let it play a few seconds, then make its
  folder unavailable: move `.dev/media/movies` aside, then restart the node, so its hello no longer
  names it, or stop the node altogether. Then do the same with **Remux Film (2021)** (a prepared
  copy). Passes when, each time, the film either keeps playing to the end of what the browser holds
  or stops, and the page then says why in words, "This cannot be played now: the folder … on … is
  missing" (or "… is not connected"), never only a generic playback error. Whether a browser plays
  out its buffer after a failed fetch, above all in direct play, no test here can see
  ([D241](decisions/working-notes.md#d241--what-goes-missing-stays-listed-as-unavailable-until-an-admin-says-it-is-gone-and-a-play-of-it-fails-at-once) §7).
  (`web/apps/web/src/play.tsx`)
- [ ] **VQ19** — With the VPS and tunnel set up as `deploy/vps/README.md` says and `[turn] listen`
  on the tunnel's address, start a Watch Together voice call between the laptop at home and a phone
  on mobile data (not the house's Wi-Fi), with relay forced (`iceTransportPolicy: "relay"`). Passes
  when each hears the other, and the laptop's `chrome://webrtc-internals` shows the selected pair's
  local candidate as `relay` at the VPS's address. That proves the relay's replies and relayed
  media go back through the tunnel, and that the VPS sends a relay's packets to another
  allocation on the same relay back in (D243 §7, §8). (`internal/core/turn/relay.go`, M4 Phase F/G)
- [x] **VQ20** — On the iPhone, and in a desktop browser, against staging: look at the sign-in
  page, Films, a title's page, Watch Together with a link made (its QR code), the joining page a
  scanned link opens, the viewer's page, and Jobs. Passes when every page is dark with coral only
  on its main action and the current place, nothing is cut off or runs past the screen's edge,
  every field and button is the skin's and none the browser's default, and the QR code scans
  from another phone. Only an eye can say a page looks right
  ([D251](decisions/working-notes.md#d251--the-web-clients-first-skin-is-dark-with-one-coral-accent-the-system-typeface-and-slightly-rounded-corners)).
  (`web/apps/web/src/*.css`, `base.css`) — done 2026-10-06 by the owner: *"I've looked at
  everything on a browser and on a phone. I also scanned the QR code to test watch together.
  Everything works."*
- [ ] **VQ21** — Two people, each with headphones, against staging's public https address: the
  host on the laptop at home starts a session and plays a film; the other joins by link on a phone
  on mobile data (not the house's Wi-Fi). Each presses **Talk** and allows the microphone. Passes
  when each hears the other clearly while the film plays, the page says "Voice: connected to
  <name>", Mute silences the one who pressed it, the Partner slider changes only the other's voice
  and not the film, and "Leave voice" ends it on both sides. Then once more with the laptop in
  Firefox with `media.peerconnection.ice.relay_only` set to `true` in `about:config`: passes when
  they still hear each other and `about:webrtc` (or Chrome's `chrome://webrtc-internals` on the
  other end) shows the selected pair's local candidate as `relay`. Only two real browsers on two
  real networks show that the microphone, the calls, Web Audio's per-voice gain and the relay
  work together (D193 §4, D63 tier 1). (`web/packages/sdk/src/together-voice-browser.ts`,
  `web/apps/web/src/together-voice.tsx`)
- [ ] **VQ22** — An iPhone on iOS 17.1 or later follows a group the host plays on a laptop, against
  staging. Passes when, over five minutes of playing, with a pause, a play and a seek by the host,
  the iPhone keeps in step after each, and its sound does not stutter beyond the short skips VQ27
  allows. Its nudges are VQ27's, no longer this item's: since D268 §2 an iPhone whose returns to the group's rate cost it more than the drift
  left alone stops nudging and corrects by seeks alone, so it may log no `"nudged"` note after its
  first minute. If the sound skips at each nudge before then, set
  **shouldTogetherNudgeKeepPitch** to off on the Settings page, join again, and say whether the
  skips stop. Only a real iPhone shows whether
  Safari's still position just after a change, and its switch of pitch keeping, are answered
  (D250 §7; safari-versions.md §3, §4). (`web/packages/sdk/src/together-follow.ts`)
- [ ] **VQ23** — The host on an Android phone with headphones plays a film in a session against
  staging in **Chrome** and presses **Talk**, with **shouldTogetherVoiceCancelEcho** off and
  **shouldTogetherVoiceBrowserLevelMicrophone** on (it starts on since D747). Passes when the film stays at
  its usual loudness, the phone's volume buttons still change it while voice is on, and the other
  person hears the host clearly over their film with their Partner slider at 100%. Firefox on
  Android failed this (the owner's test, 2026-10-07: the volume buttons stopped working), which is
  why it starts off. Only a real Android phone shows that Chrome levels a microphone without echo
  cancelling in software, not as a call (voip research, 2026-10-07, from Chromium's source)
  (`web/packages/sdk/src/together-voice-browser.ts`)
- [ ] **VQ24** — `make test-acceptance` on D190's remote-household VM on nuc13 (device-lab.md), each
  of the two browsers behind its own netem profile rather than one shared loopback: passes when
  `ORPHEUM_ACCEPTANCE_MINUTES=30` holds the two within 200 ms 95% of the time and voice within its
  bounds under each profile, as in the development container (D252 §2; M4's audit).
  (`web/e2e/acceptance.spec.ts`)
- [ ] **VQ25** — Against staging, on an Android phone (Chrome or Firefox) and on an iPhone in
  Safari: play a film with English subtitles chosen, past the first line, then go fullscreen with
  the video's own button (the iPhone's player is fullscreen already). Passes when the subtitles
  still show in fullscreen, plainly styled, keep the offset set below the video, and go back to the
  drawn ones when fullscreen ends. Only a real phone shows that its fullscreen player draws a
  page's text track (D254). (`web/packages/player/src/fullscreen-captions.ts`)
- [ ] **VQ26** — Against staging, two people in a session, one on an Android phone in Firefox with
  `shouldTogetherVoiceBrowserLevelMicrophone` off, the other on an iPhone on its own speaker: before
  Talk, the iPhone shows the earpiece warning; both press Talk and speak for 20 s at a normal
  distance. Passes when each hears the other clearly at the partner volume's 100%, the log's
  `a voice call measured` lines show `receivedLevel` near 0.1 on both sides, and the Android
  phone's film stays at normal loudness; then the iPhone presses Leave voice and its film's sound
  is back on the speaker within a few seconds, not some 20 s later. Only real phones show a
  microphone's level, Android's call mode and iOS's earpiece (the owner's test, 2026-10-08).
  (`web/packages/sdk/src/together-voice-level.ts`, `together-voice-browser.ts`)
  **Amended by D747 (2026-12-18):** with the setting off, the Android phone in Firefox sent almost
  nothing, so the walk is now with it on, as it starts. Its Android half passed with a Mac in Chrome
  as the partner (the owner, staging): each heard the other, the film was not turned down and the
  volume buttons still worked. The iPhone half is still to walk.
- [ ] **VQ27** — Against staging, a host on a computer and a guest on an iPhone in Safari, both
  with sound, play a film for 5 minutes. Passes when the log shows the iPhone's `a player corrects
  by seeks alone` within its first minute, with `returnCostMs` above 150, and no `nudged` note
  from it after that line; the computer's player never logs it; and the guest hears no stutter
  after the first minute beyond one short skip at most every minute or so. Only a real iPhone
  shows what its rate's returns cost and how far its seeks land (D268 §2).
  (`web/packages/sdk/src/together-follow.ts`, `together-drift.ts`)
- [x] **VQ28** — Against staging, in a desktop browser and on a phone, as the admin: look at a
  library folder with a problem and open its yellow sign, a role that reaches no library, the
  System page's offline, waiting and unread lists and the reminder above the page, and press
  "Remove…" on a person's page and "This folder is gone for good…" so the red confirmation shows.
  Passes when every problem is the warning yellow `#ffcc00` with its triangle beside what it
  affects, every error message is that yellow and not crimson, each irreversible button is
  outlined in `#ff4d4d` and confirms filled in `#b91c1c` with white words, the consequence is in
  `#ff4d4d`, and none of the three reads as the coral accent. Only an eye can say the colours are
  the ones chosen and read as meant (D278 §4, §6).
  (`web/apps/web/src/tokens.css`, `base.css`, `browse.css`, `credentials-form.css`, `jobs.css`,
  `offline-reminder.css`, `title.css`) — done 2026-10-11 by the owner: *"Looks good."*
- [x] **VQ29** — Against staging, a host in a desktop browser and on a phone opens the Watch
  Together sign in the status tray; then two guests join, one by a link with every right, one by
  a link with both boxes cleared. Passes when the tray's pop-up opens wholly on screen, hanging
  left from the sign, at both widths; the guest with every right has the player's own controls,
  pauses and moves the position for everyone, and enters full screen from them; and the guest
  with none has no player controls but a Full screen button at the film's corner, which fills
  the screen, on an iPhone too. Only a browser lays out a dialog and shows its own full screen
  (D271 §4, D280). (`web/apps/web/src/status-tray.css`, `together-viewer.css`)
  Partly confirmed 2026-10-11 by the owner: the pop-up on screen on a desktop and on an Android
  phone, modal over the page; an iPhone guest with every right had the player's controls and left
  full screen by its X, the film playing on for everyone. Open: a guest with no rights and its Full
  screen button. — done 2026-10-12 by the owner: a Mac host with an iPhone and an Android phone as
  guests, each in turn with every right and with none, then the Android hosting: *"Each guest that
  had no rights (on iphone and android) could only fullscreen (which worked). Any guest with rights
  controlled pause/resume, and if they had rights, jump."* The Android host reloaded played muted
  with no way to turn the sound on, fixed by an earlier commit.
- [x] **VQ30** — Against staging, a host on a computer and a guest on an iPhone, neither pressing
  anything: the host presses Talk and speaks. Passes when the guest hears the host without pressing
  Talk; the guest's Talk is one round microphone button, solid blue while on on every phone, Firefox for
  Android's too, with a ring that grows as they speak: pressed again, it stops only the guest's voice reaching the host,
  the guest still hearing the host, and on the iPhone gives the film's sound back to the speaker; each person's voice slider in the host's pop-up changes only that person's loudness;
  the pop-up's Film volume moves the host's film on a computer; Invite and a person's row each open
  a modal dialog in the middle of the screen, the page darkened behind it and taking no press, as
  is the iPhone's one-line headphones notice with its OK; End the session stands clear below the people; and the
  guest's film title sits above the picture, not over it. Only real devices carry voice and show an
  iPhone's audio session (D281). (`web/packages/sdk/src/together-voice-browser.ts`,
  `web/apps/web/src/watch-together.css`, `together-viewer.css`)
  Partly confirmed 2026-10-11 by the owner, a Firefox for Android or Safari for Mac host with an iPhone
  guest: each heard the other without pressing Talk; Talk one toggle, solid blue, its ring following
  the voice on the iPhone and the Android phone; voice made again by itself after the host's phone
  was locked; the iPhone's headphones notice with its OK; Invite and a person's row in dialogs over
  a darkened page. Open: each person's voice slider, the pop-up's Film volume, and the guest's title
  above the picture.
  2026-10-12, the owner's four-device test (Firefox and Safari on a Mac, an iPhone, an Android
  phone), three microphones on: *"Everything works."* A voice slider set to 0 reached its call
  (the core's log, `partnerGain=0`). Still open: the pop-up's Film volume, and the guest's title
  above the picture. — done 2026-10-12 by the owner: *"On the mac, the extra volume slider for the
  film volume works, and both volume controls remain in sync, updating the other. The title is above
  the video in the guest"*. On an iPhone, where a page cannot set a film's volume, the slider is
  replaced by the phone's buttons (the owner's test, 2026-10-12).
- [x] **VQ31** — On an iPhone, in a Watch Together session: put a finger anywhere on a volume
  slider (a person's voice in the host's pop-up, Film volume, a guest's own volume) and slide it.
  Passes when the slider jumps to where the finger landed and follows it, the page not scrolling,
  without having to hit the slider's knob; on a computer the sliders move by mouse as before. Safari
  on an iPhone moves a slider only by a touch that starts on its knob, which no test browser
  reproduces (the owner, 2026-10-12). (`web/apps/web/src/volume-range.tsx`, `volume-range.css`)
  2026-10-12, the owner on an iPhone: *"the sliders are easy to use."* — done 2026-10-12 by the
  owner: *"the sliders on iphone jump to the position tapped"*; on the Mac the film's two sliders
  moved by mouse, each following the other (VQ30).
- [ ] **VQ32** — Against staging, a host and guests on a computer, an iPhone and an Android phone:
  put a film on from the start, twice in one session, then pause and play. Passes when the first
  start begins about two seconds into the film, the phones running up to it, and every later start
  (and every start in a later session on the same devices) begins with no phone nudged into step
  for seconds after, the core's log showing each player's `startLagMs` and few `nudged` notes after
  `everyoneReady`. Only real phones start late as the owner's did (D282).
  (`web/packages/sdk/src/together-start.ts`, `together-follow.ts`, `internal/core/together/group.go`)
  Partly seen 2026-10-12, the owner: *"Everything seems to work."* The log shows one start, a
  run-up (`startsInMs=2000`), the iPhone and the Mac's Firefox learning 43 ms and 17 ms, and one
  nudge in the whole session. The Android phone had left before the film started. Not yet seen: a
  second start using the learned lags, and the Android phone's start.
- [x] **VQ33** — On staging, host a Watch Together session on a computer and a phone. Passes when the
  status tray's Watch Together sign is the new one, a screen playing with two people before it, in
  the status blue, sharp at the tray's size on both. (`web/apps/web/src/status-tray.tsx`) — done
  2026-10-13 by the owner: *"I've already verified VQ33."*
- [ ] **VQ34** — Against staging: a Watch Together group of a computer, an Android phone and an
  iPhone jumps back and forward by half an hour, twice; then a computer alone jumps a few times.
  Passes when, in the group, the computers and the Android phone on the film's own picture are ready
  within about 4 s (the core's log: `player changed … buffering=false` after `event=seeked`), the
  iPhone no later than before, and no run of one chunk is queued for a run-up; and alone, each
  `a player's seek was ready to play` says where it came from and is not followed by `a player found
  a quality its device cannot play`. Only the owner's link and devices carry the timings (D283).
  (`web/packages/sdk/src/together-refill.ts`, `together-follow.ts`, `web/packages/player/src/hls.ts`)
- [ ] **VQ35** — Against staging, on an iPhone and an Android phone with the screen set to lock after
  30 s: a film plays, alone and in a Watch Together group, untouched for two minutes. Passes when
  neither screen locks while the film plays, and each locks as usual once the film is paused; and
  when an iPhone's screen is locked by its button in a group, the others play on (the core's log:
  no `a leading player sent a command … command=pause` from it). Only real devices lock their
  screens (D287).
  (`web/packages/player/src/wake.ts`, `web/apps/web/src/film-player.tsx`,
  `web/packages/sdk/src/together-follow.ts`)
- [ ] **VQ36** — Against staging, `serverUploadMbps` set low on purpose (3 or 4): a Watch
  Together group of a computer and two phones plays and jumps. Passes when the core's log shows the
  qualities lowered one at a time (`a playback's quality was kept within the server's upload`), each
  player then loading at or under its ceiling with no stall, two players of one film sharing a
  quality where they can; raised again a quality at a time some 30 s after room returns; and, with
  the setting at 1, the newest guest sent away (`sent away the newest member`), their page saying
  "The host's connection can't carry everyone right now." and Join again bringing them back. Only the
  owner's link and devices show whether the steps are right (D286 §4, §5).
  (`internal/core/playback/lowering.go`, `upload.go`, `web/packages/player/src/abr.ts`,
  `web/apps/web/src/together-viewer.tsx`)
- [ ] **VQ37** — Against staging, `serverUploadMbps` at your real upload: a Watch Together group
  of two phones outside the house plays while someone in the house starts a video call or a large
  upload. Passes when, within about half a minute, the core's log says "the films' share of the
  server's upload changed with the house's other traffic" with `isCrowded=true`, the phones' qualities
  step down and play on without stalling, and a minute or two after the call ends the share grows back
  and the qualities rise. Only the owner's house and its traffic show it (D286 §5).
  (`internal/core/playback/crowding.go`)
- [x] **VQ38** — Against staging, on an iPhone with its ring/silent switch set to silent: play a
  film, alone and as a Watch Together guest after its tap for sound; then put Safari in the background
  for a minute, come back, and play again. Passes when the film is heard each time without quitting
  Safari, and the voice of anyone talking in the session too; and the film falls silent, paused, while
  Safari is in the background, a guest's picking up with the group as Safari comes back. Only an iPhone has the switch and the GPU
  process that WebKit bug 323104 strands (design/research/ios-silent-switch-2026-10-12.md).
  (`web/packages/sdk/src/page-audio.ts`)
  Partly confirmed 2026-10-12 by the owner, an iPhone guest with its switch on: sound after its tap,
  silent and paused with Safari in the background, back with the group on its return (after
  An earlier commit): *"ok, that worked"*. — done 2026-10-12 by the owner: a film alone, the switch on, after
  a minute in the background with Safari not quit: *"it worked"*.
- [x] **VQ39** — Against staging: on a television's browser (or a second browser, or a private
  window) not signed in, choose **Get a code**; on a phone signed in, open **Your account** and, under
  **Activate a device**, enter the code with a name. Passes when both screens then show the same check
  code, the phone under the big warning to look at the device's own screen; **Yes, they match** signs
  the television in as you within a couple of seconds and lists it under **Your devices**; a reload of
  the television before that keeps its code; **They don't match** signs nothing in and the television
  shows a new code; and, as admin, entering a code on someone's page under People signs the device in
  as them. Only real devices show the codes are readable across a room and the warning is plain
  (D288). (`web/apps/web/src/code-sign-in.tsx`, `device-activation.tsx`, `internal/core/auth/pairing.go`)
  — done 2026-10-13 by the owner, against staging at an earlier commit: *"I just verified that vq39 worked."*
- [x] **VQ40** — Against staging, on an iPhone: (1) join as a new guest while nothing plays, with no
  other tap; then the host starts a film, someone talks, and later the host switches films. Passes
  when the film and the voices are heard with no tap after Join. (2) Reload the page: it shows only
  "Karl invited you to watch together" and Tap to continue, with no voices heard and no film shown
  until the tap, after which both play with sound. (3) Take a phone call while the film plays (or
  have one rung), and end it: if the sound does not come back on its own, a small "Tap to turn the
  sound back on" sits at the top of the film, and one tap brings back both. Only an iPhone keeps a
  tap's permission per video element, and only it interrupts a page's audio for a call (WebKit's
  `setMutedInternal`). (`web/apps/web/src/together-viewer-tap.tsx`, `film-player.tsx` `KeptVideo`,
  `web/packages/sdk/src/together-voice-browser.ts` `TapWaiting`)
  — done 2026-10-13 by the owner, against staging at an earlier commit, for (1) and (2): a new guest joined by
  Join or by the keyboard's Go with no other tap, and a reload showed only Tap to continue, sound
  after its tap: *"I tested the reload."* (3) not run: the test iPhone has no SIM to take a call;
  the owner: *"this should be good enough for using with my gf though"*.
- [x] **VQ41** — Against staging, on a phone over WebRTC (staging's direct names withdrawn, as for
  the relay test): play a film on Wi-Fi, then turn Wi-Fi off so the phone moves to mobile data.
  Passes when the film goes on after a short stall, at most about ten seconds, with no reload: the
  page replaced the connections the move left behind (plans/webrtc-transport.md W2d).
  — done 2026-10-14 by the owner, against staging at an earlier commit with the offer trimming that followed
  it, on Chrome for Android: a film played over four punched connections on Wi-Fi; Wi-Fi went off
  about 30 seconds in, and four relayed connections replaced them at 20:55:16–22 UTC with no reload.
  The buffer covered the gap, so no stall was seen: *"It's still playing (1:35) and hasn't suffered
  any hiccups or sound glitches"*.
- [x] **VQ42** — Against staging's `/ui-gallery`, in a desktop browser: the still-reading hourglass
  is on the status blue of the tray's signs, over every poster tone and on its own; and in "On a
  title's page", the warning triangle and the question-mark and hourglass icons beside their words
  look the same size, none smaller. Only a person judges a colour and a size by eye (the owner,
  2026-10-17: "the coral color is not good", "the rest are very small by visual comparison", then
  of the triangle: "visually smaller by a tiny amount").
  (`web/apps/web/src/still-reading.css`, `status-cues.css`)
  — colour done 2026-10-17 by the owner, against staging at an earlier commit: *"Color looks right now."*
  — sizes done 2026-10-17 by the owner, against staging at an earlier commit: *"ok, size looks good now"*

- [x] **VQ43** — On the production NAS, from a device at home that has IPv6 (the owner's Mac): sign in at
  `app.orpheum-app.com`, and once the core's log says the connection took `path=direct_ipv6` (or
  `punched_ipv6`) from the house's `/64`, the side menu's admin places show and **Libraries** lists
  the libraries and lets one be made. A connection's own public IPv6 candidate, which only a
  machine with public IPv6 gathers, is what marks its requests as from home, and no test machine
  here has one (the owner's Mac, 2026-10-19: admin menu shown, Libraries refused).
  (`internal/core/rtcapi/own_network.go`, `internal/core/api/home_network.go`)
  — done 2026-10-19 by the owner, on the production NAS built from main at an earlier commit, the Mac over
  `path=direct_ipv6` from the house's /64: *"I can add libraries, and am watching them update, so
  admin is fully functional"*

- [x] **VQ44** — On the production NAS, built with the home address: the account page shows **Your server at
  home** with a link and a QR code, and the link opens the server at home; System → Remote access
  shows the same address. `/me` reads the address from the live discovery, which only a claimed
  server with its certificate has, and no test machine here is one. (The away-from-home menu's
  line is the page's own, held by app-shell.test.tsx.)
  (`internal/core/api/session.go`, `cmd/orpheum/certificates.go`)
  — done 2026-10-20 by the owner, on the production NAS built from main at an earlier commit: *"the URL and QR code
  now show up in both places"*; *"When I clicked the link, it brought me to the login page for the
  server. I entered my name and pw and it showed me the films list"*

- [x] **VQ45** — On the production NAS (an Intel GPU, its render node passed through), on the image built
  with Intel's runtime: System → Hardware encoding says **Intel Quick Sync** works, and a film
  prepared then is encoded with `h264_qsv` (the node's log). The portable FFmpeg loads
  `libmfx-gen.so.1.2` and the iHD driver from the system, which only a machine with an Intel GPU
  can try; without a GPU the sandbox shows the same `-9` with the packages and without.
  (`deploy/Containerfile`)
  — done 2026-10-20 by the owner, on the production NAS built from main at an earlier commit: *"quick sync worked. I
  can also play films no problem."*

- [x] **VQ46** — With orpheum-connect repackaged from main and the production NAS built from main: on a TV's
  browser (or any browser with no household), open `app.orpheum-app.com`, choose **Get a code**;
  on the phone, Your account → Activate a device names `app.orpheum-app.com`; enter the TV's code
  there; both screens show the same check code; **Yes, they match** opens the films on the TV, and
  the TV is listed under Your devices. The code crosses the real service, and the outcome is sealed
  to a key only that browser made, which no test here runs end to end.
  (`web/apps/web/src/loader-device-code.tsx`, `internal/core/auth/devicecodes.go`, orpheum-connect
  `internal/devicecodes/`)
  — done 2026-10-20 by the owner, prod-api repackaged and the production NAS built from main at an earlier commit
  (an admin's code-activated device first reached no library, fixed there): *"I have access to the
  libraries and can play videos through a device code linked browser now."*

- [ ] **VQ47** — On a deployment with a VPS tunnel, built from main after the Plex-chain review's
  L2: `docker compose exec orpheum-tunnel ip rule` lists `iif wg0` blackholes for the private
  ranges at preference 20, the tunnel's own subnet at 10 and the local table at 100;
  `docker compose exec orpheum-tunnel ip route get <the tunnel's IPv4> from 192.168.1.5 iif wg0`
  is refused while `… from 203.0.113.9 iif wg0` says `local`; and a film still plays from away
  through the VPS. The test runs the script against a fake `ip`, and the sandbox's network
  namespace (a dummy wg0, 2026-10-20) is no real WireGuard tunnel with the VPS keeping sources.
  (`deploy/staging/tunnel.sh`)

- [ ] **VQ48** — With orpheum-connect repackaged from main and the production NAS built from main (D321): on a
  TV's browser (or any browser with no household) at `app.orpheum-app.com`, choose **Get a code**;
  the TV shows a QR code beside its code.
  1. Scan it with a phone signed in to realm `karlnas` by password: the phone opens Activate a
     device on the household's own page with no code to type, names the TV and how long ago it
     asked, shows no check code, and one tap on **Activate** has the TV ask "Sign this TV in to the
     household karlnas as ‹you›?"; **Yes** opens the films.
  2. Ask for another code, and type it under Activate a device instead: after a few seconds both
     screens show the same check code, which is not the one an earlier code showed.
  3. Scan a code with a phone whose browser has no household (a private window): the page offers
     **Copy link** and **Sign in here**, and signing in there lands on Activate a device with the
     code filled in.

  A real TV's browser, a phone's camera and both the paid service and a core from main meet only
  here. (`web/apps/web/src/loader-device-code.tsx`, `web/apps/web/src/loader-activate.tsx`,
  `internal/core/auth/devicecodes.go`, orpheum-connect `internal/devicecodes/`)

- [ ] **VQ49** — In Firefox at home (Local Network Access on), in a private window, sign in to staging
  through `app-staging.orpheum-app.com` and stay on the films for two minutes: the console says
  "requests now go over" once or twice, not again and again, every poster loads, and staging's core logs
  no "refused a request past a connection's limit". Firefox's Local Network Access failing a LAN name's
  preflighted requests while it answers a bare one only shows in Firefox on a real LAN.
  (`web/apps/web/src/kept-path.ts`)

- [ ] **VQ50** — On staging, with a film whose loudness is not measured (most are): open its page
  and play it on a laptop, and open the sound panel under the video. The note says "Its loudness is
  being measured, about N minutes" or "is waiting to be measured, about N minutes", N falls as you
  watch (it asks again every 15 s), and within a few minutes the switch says the film was raised or
  lowered to the level of other films. Then open a series you are partway through: within a minute
  its next three episodes' read-throughs are at priority 100 in Jobs (the System page's job view),
  the one you are partway through first, and the background's are at 0 or 1. Play a film a device
  needs prepared in software (an HEVC film in Firefox): the player says "Preparing this film for this
  device: about N minutes", and while it plays no other prepare runs on the node. A real player's
  reports, a real disk's speed and a real software encode meet only here (D324; I6 of
  `docs/contributors/design/plans/interest-priority.md`). (`internal/core/interest`,
  `internal/core/waits`, `internal/core/nodes/playing.go`, `web/apps/web/src/file-waits.ts`)
  *Run by the lead on staging, 2026-11-02, Linux Chrome 156 and Firefox 155.* The note part fails:
  a 306 s film said "waiting to be measured, about 55 minutes", was measured within 15 s, said "being
  measured, less than a minute" for about two minutes, then "not measured yet, so it plays as it is"
  until the page was opened again, when it said "Lowered 1.2 dB" (the player asks for the level only
  as it starts; the plan's item 8 of 2026-11-02, next batch). The series part cannot be checked as
  written: the job view shows no priority since D329 put tiers in place of numbers, and staging has no
  read-through left queued; it needs restating. The Firefox part needs a Firefox that cannot decode
  HEVC (the Mac's or Windows'): Linux Firefox 155 plays a film's HEVC as it is, unprepared.
  *Fixed 2026-11-03, to run again:* the 55 minutes was asked before the interest raiser's tick
  raised the playing film's read-through ("fix(waits): a film played now waits as the raise will rank its read-through"), and the player now takes up a level measured as
  the film plays from its waits, so the switch should say "Raised" or "Lowered" within 15 s of the
  measuring ending, with no replay ("fix(play): a film measured while it plays is levelled without playing it again").
- [x] **VQ51** — On a machine with an NVIDIA GPU and its driver: run a node built from this change
  and let it say hello; the System page's hardware lists h264_nvenc's trial with no failure, and an
  encode confined as a prepare is (`orpheum __confined-exec` with `usesGpu`) gives frames identical
  to the same encode run unconfined. CUDA's start meets a real driver only here (D331).
  (`internal/node/confine/landlock_linux.go`, `seccomp_linux.go`, `shim_linux.go`)
  — done 2026-10-22 by Claude on the GPU test machine (RTX 3090, driver 580.178.04, kernel 6.14), the shim
  built from this change and jellyfin-ffmpeg 8.1.2-5 with the ffstreamer patches: h264_nvenc and
  hevc_nvenc trials exited 0; a 10 s h264_nvenc encode of film.mkv, confined, gave a framemd5
  identical to the unconfined run's; the same run without GPU access still failed (exit 171). The
  build before it failed every confined NVENC run with `cuInit(0) failed ->
  CUDA_ERROR_OPERATING_SYSTEM`.
- [x] **VQ52** — On the owner's Intel box with its AMD card: run a node built from main and let it
  say hello; the System page's hardware shows each VAAPI or QSV trial, and any that fails names
  what it was refused. A confined VAAPI encode, if one works unconfined, gives frames as the
  unconfined run does. Mesa's start under confinement meets a real driver only here (D331 §3).
  — partly done 2026-10-23 by Claude on "amd" (Linux Mint 22.3, Radeon RX 6600 XT, kernel 7.0,
  Landlock on), in a Debian trixie container with `mesa-va-drivers` 25.0.7: a 10 s `h264_vaapi`
  encode of film.mkv confined with GPU access (the shim built from main) gave 240 decoded frames
  identical to the unconfined run's, and the same encode confined and reading through ffstreamer,
  given no path to the film, ended DONE OK with the same output; without GPU access it failed. The
  node then had no VAAPI encoder, and the image no AMD VA driver: D332 added both. A node built from
  main, with `confinement_policy = "require"`, in a container of the release image's GPU
  packages, chose `h264_vaapi` (usable: h264_vaapi, x264); Quick Sync's and NVENC's trials failed.
  Seen in the node's log, not on a System page, since no core ran; the page's rendering of a VAAPI
  node is tested (`system.test.tsx`). The same kit on the staging host (Iris Plus 640, Kaby Lake, Gen 9.5)
  found Quick Sync failing in the release image ("Error creating a MFX session: -9") and VAAPI
  working: confined and streamed encodes decoded to the unconfined frames, keyframes where asked.
- [x] **VQ53** — On a machine with an NVIDIA card, its driver and the NVIDIA Container Toolkit under
  rootful Docker, whose Docker has no CDI spec for the card: run the install script from main.
  It reports "an NVIDIA GPU: yes", `compose.override.yaml` reserves the `nvidia` driver with the
  gpu, compute, video and utility capabilities, and the node's log says it chose `h264_nvenc`.
  Docker's nvidia device driver meets a real toolkit only here (D333 §1).
  (`internal/deployment/templates/install.sh`, `internal/deployment/write.go`) The CDI route was
  verified 2026-10-23 by Claude on the GPU test machine (RTX 3090, driver 580.178.04, rootless Docker 29.9.2,
  a spec from `nvidia-ctk cdi generate`): the install chose CDI, and the node, confined under
  `require`, chose `h264_nvenc`.
  — done 2026-10-23 by Claude on the GPU test machine, rootful Docker 29.9.2 with the toolkit 1.20 from
  NVIDIA's apt repository, by `deploy/hwtest/hwtest.sh`: the toolkit wrote its own CDI spec, so the
  install chose CDI (8 of 8 films played, only `h264_nvenc` run); with the node's override switched
  by hand to the `nvidia` driver's reservation and the node recreated, it chose `h264_nvenc` again
  and 8 of 8 played. Docker 29 may satisfy that reservation through the same CDI spec, so a machine
  with the hook and no spec at all (a toolkit before 1.18) is not covered.
- [x] **VQ54** — On a machine with rootless Docker 29 (RootlessKit 3.3 or later): with the
  userland proxy on, the install script reports that it hides each device's address and gives the
  fix; after `modprobe br_netfilter` as root, `"userland-proxy": false` in
  `~/.config/docker/daemon.json` and `systemctl --user restart docker`, it reports the proxy off, and
  a sign-in from another machine at home logs `path="direct from home"` and may administer. Only a
  real rootless daemon shows whose address the core sees.
  (`internal/deployment/templates/install.sh`, `docs/users/setup-problems.md`)
  — done 2026-10-23 by Claude on the GPU test machine (rootless Docker 29.9.2, RootlessKit 3.3.0, the owner's
  `modprobe br_netfilter`), the install script and image from "fix(deployment): the install script names rootless Docker's hidden addresses and their fix": with the proxy on, the
  script reported it hid each address and, the module loaded, gave only the `daemon.json` step; a
  sign-in from the sandbox (192.168.1.199) logged `path="direct from away"` and `GET /users` was
  refused. With the proxy off and the daemon restarted, the script reported it off, the same sign-in
  logged `path="direct from home" isAdmin=true` and `GET /users` answered 200.
- [ ] **VQ55** — On each Fire TV stick at home, in Silk, signed in by a device code, open `/lab/device`
  and press **Run the sound and WebRTC tests** (plans/tv-device-tests.md H1). Passes when the page
  shows its report and **Sent as** a name, and the core's log holds that name's line with
  `probe=device`, the stick's codecs, its audio latency and the WebRTC call; note Fire OS or Vega OS
  (Settings, My Fire TV, About) beside it. (the device lab: `web/apps/web/src/lab-device.tsx`,
  `web/packages/sdk/src/device-report.ts`, `internal/core/api/lab.go`)
  *Run 2026-11-02 (agent, staging, by adb; not ticked: one stick of those at home, and signed in
  by password, not by a device code):* the Fire TV Stick 4K (AFTSSS), Fire OS 7.7.1.7, Silk 138.20.3
  (Chrome 138), signed in as lead-tests, showed its report and *Sent as NGYYG5QS*: screen 960 × 540 at
  2 device pixels per pixel, page 960 × 480; sound delay 43 ms base, 288 ms output, one output; the
  WebRTC call with itself connected in 160 ms, round trips 21.8, 6.1 and 3.2 ms, its sound arriving;
  H.264, HEVC, AV1, VP9 profile 0, AAC, HE-AAC, Opus and FLAC yes, VP9 10-bit, AC-3 and E-AC-3 no.
  The core logged it at 11:48:23Z (`a lab page sent its results`, `labResultId=NGYYG5QS
  probe=device userId=4 deviceId=110`) with the codecs, the audio latency and the call.
  Withdrawn 2026-11-26: the device lab is removed (D555 §12), and this page with it; nothing is left to walk.
- [ ] **VQ56** — On the iPhone, in a Safari tab and then as a home-screen app, and on an Android
  phone in Chrome, run `/lab/remote` with earphones for the runs of plans/tv-device-tests.md H4.
  Passes when each run's log reaches the core every 30 s (`probe=remote`) with its wake-lock,
  sound-flowing and page-stopped counts, whatever they show; what they show is the finding.
  (`web/apps/web/src/lab-remote.tsx`, `web/packages/sdk/src/rtc-loopback.ts`)
  Withdrawn 2026-11-26: the device lab is removed (D555 §12), and this page with it; nothing is left to walk.
- [ ] **VQ57** — On the Windows laptop extending to a TV (Win+K, Win+P Extend), in Chrome, open
  `/lab/extend`, **Find screens**, open the test film on the TV, drive it with play/pause and ±10 s,
  then play the two tones on two outputs (plans/tv-device-tests.md H3, H5). Passes when the test
  film opens on the TV's screen and goes full screen at a press, the laptop's page shows its position
  move with each command, and each tone is heard on the output chosen for it, or the page says
  plainly which API is missing. (`web/apps/web/src/lab-extend.tsx`, `lab-extend-player.tsx`)
  Withdrawn 2026-11-26: the device lab is removed (D555 §12), and this page with it; nothing is left to walk.
- [x] **VQ58** — (the owner, 2026-11-11, on staging, a 3rd-generation Chromecast at home: "it's playing now"; the receiver registered at the client origin's `/cast/` and the lab opened there, since at the loader's origin the core refuses the film's bytes, plan 11-23 item 3(d); CAF started, the reports reached the core's log as 2IVHOVHY and UZNLOXRD, the film played over the direct name.) With a Chromecast (or the TCL's built-in one) registered for development and our
  receiver registered at `https://<core's LAN name>/cast/` (plans/tv-device-tests.md §3), open
  `/lab/cast` in desktop Chrome at that name, **Cast to our receiver**, **Ask for its report**, and
  **Play the film on it** with the sign-in ticked. Passes when the TV shows the receiver's log with
  *CAF started* and no *blocked by the page's policy* line, the receiver's report reaches the core's
  log (`probe=receiver`), and the film plays on the TV; the report's WebRTC line, stalls and memory
  are the spike's findings. (`web/apps/cast-receiver/src/`, `web/apps/web/src/lab-cast.tsx`, the
  cast policies in `internal/core/webclient/webclient.go`)
- [ ] **VQ59** — On the TCL in TV Bro's direct mode, and on a Fire TV stick in Silk, open
  `/lab/input` and move across the tiles about 20 times in each mode (plans/tv-device-tests.md H2,
  B2). Passes when the page logs the remote's keys and measures each move; D190's line is our
  geometric search's worst key-to-focus at or under 250 ms, which the result records whether or not
  it is met. (`web/apps/web/src/lab-input.tsx`, `focus-engine.ts`)
  Withdrawn 2026-11-26: the device lab is removed (D555 §12), and this page with it; nothing is left to walk.
- [ ] **VQ60** — On a Fire TV stick in Silk's spatial mode and on a laptop's Chrome and Firefox,
  run `/lab/input`'s text field, both full-screen buttons and the 8BitDo SN30 Pro in each of its
  modes (plans/tv-device-tests.md H6–H8). Passes when the core's log holds the run's `fieldIn`,
  `fieldInput` (a length, no text), `fullscreenEnter` or `fullscreenRefused`, keys with
  `inFullscreen: true`, and a `pad` line per mode with its layout; what they show is the finding.
  (`web/apps/web/src/lab-field.tsx`, `lab-fullscreen.tsx`, `lab-pad-input.tsx`, `input-pads.ts`)
  Withdrawn 2026-11-26: the device lab is removed (D555 §12), and this page with it; nothing is left to walk.
- [ ] **VQ61** — On a Fire TV stick in Silk's spatial navigation mode, walk the app by the remote
  alone (plans/tv-device-tests.md H9): Films with Continue Watching, a film, a series and a season,
  search, the banner's menu, This device, Play and Watch Together. Passes when every control is
  reached by the arrows with its focus ring seen whole and the focused element on screen clear of
  the banner, OK presses it, Silk's Back returns to the page before with focus on what was left,
  focus never moves twice for one press (ours and Silk's), and on the video play/pause plays and
  pauses and Left and Right seek. (`web/apps/web/src/input-commands.ts`, `focus-navigation.ts`,
  `focus-memory.ts`, `player-commands.ts`)
  *Run 2026-11-02 (agent, staging, the Fire TV in Silk 138 by adb, as lead-tests; not ticked):*
  every place named was walked, and every control was reached by the arrows with its ring whole and
  clear of the banner, one focus move a press; OK pressed each; Back returned to the page before
  with focus where it was left (a film in Films). Two faults, fixed and checked on the stick:
  a series opened from far down the Series list opened scrolled 239 px down, its name hidden
  ("fix(web): a series opens at its top, its row of seasons scrolled sideways alone"); and on the video OK opened the hidden overlay with nothing focused, so a second OK
  paused nothing and no arrow reached its controls ("fix(web): OK on a television's hidden player overlay puts focus on play"). Since the fix OK opens it on Play,
  each further OK plays or pauses, Left and Right seek while it is hidden, and Back hides it, then
  leaves for the film. Still open: Back from a film opened from Films' search shows the whole list
  again, the search and the sort being held in the page, not its address (for the owner); and some
  arrows skip a nearer control for one in line with them, each reached the other way (Down from
  *‹ Series* to the season row past Play, Down from Rename past the game controller's choices, Right
  at a row's end into the banner), filed for the next batch.
- [ ] **VQ62** — On a laptop's Chrome and Firefox with the 8BitDo SN30 Pro in X-input mode, its OK
  chosen as the right button on This device, walk the same pages by the controller alone (H9).
  Passes when the D-pad and the left stick move focus, repeating while held, with focus shown as a
  key's is; A presses; B goes back, closing the banner's menu and a dialog first; Start plays and
  pauses; and B leaves the player's full screen before the page. (`web/apps/web/src/input-pad-poll.ts`,
  `controller-choice.ts`, `player-commands.ts`)
- [ ] **VQ63** — Once staging runs an earlier commit or later, open Orpheum on staging in the owner's four
  browser tabs (Firefox, Chrome, Safari on the Mac; Firefox on Linux), leave them a minute, then sign
  in on the Fire TV stick in Silk. Passes when the TV reaches the server, and the core's log
  (`docker logs orpheum-staging-orpheum-core-1 2>&1 | grep rtcapi`) shows the network holding about
  one connection per open page once each has been idle 30 s (`networkHeld` on the last "a connection
  is held" line), more only while a page loads posters or a film. Then, with the limit lowered on a
  test core or enough pages open, the TV's sign-in must say *This server is turning this device away:
  too many Orpheum pages are open on your network. Close some and try again.*, never *can't be
  reached from this network*, and the log must show one "turned a connection away" line per Try
  again, not one a second. (`web/packages/sdk/src/rtc-transport.ts`, `rtc-connect.ts`,
  `internal/core/rtcapi/verdict.go`, `web/apps/web/src/discovery-gate.tsx`)
- [ ] **VQ64** — Sign a Fire TV stick (Silk, in pointer mode and again in spatial mode), the TCL TV
  (TV Bro) and a phone in as the same person; open any Orpheum page on the TV. On the phone, play a
  film, press **Cast to another device** and choose the TV (D337, D338; plans/cast-to-device.md §4,
  §8 step 3). Passes when the TV is listed by its name with when it was last used, plays the film
  within a few seconds of where the phone stood, filling the screen with the TV's own player controls
  over it and *Controlled from ‹phone› · Back, or OK twice, to take control here*, which fades after
  about five seconds; with sound, or with **Sound on**, which OK starts;
  the phone shows the remote (no film playing on it), and its Play, Pause, Back 10 s, Forward 10 s and
  timeline move the TV within a second or two. (`web/apps/web/src/cast-to.tsx`, `cast-receiver.tsx`,
  `cast-remote.tsx`, `live.tsx`)
  Passed on the TCL TV (the owner, 2026-12-14, the 65 inch TCL TV in Berlin, TV Bro, staging). The Fire TV, in each of Silk's modes, is still to walk.
- [ ] **VQ65** — With the phone casting to the TV as in VQ64, on the Fire TV in Silk's spatial mode
  press Back once; cast again and press OK twice quickly; in pointer mode, press Back once, and again
  OK twice quickly; on the TCL, the remote's Back once, and OK twice (D338 §6; §6.1). Passes when each
  takes control back at once: the TV plays on as an ordinary player with its own controls, and the
  phone says *‹TV› took control back.* with **Play here from ‹position›**; a single OK, or two half a
  second or more apart, only works the TV's controls (opens them, presses what has focus) and the
  cast goes on. Then cast from the phone, then from a laptop: the
  phone must say another device now controls the TV, and the TV follow the laptop. Lock the phone:
  the TV plays on. (`web/apps/web/src/cast-receiver.tsx`)
  Walked on the TCL TV (the owner, 2026-12-14, the 65 inch TCL TV in Berlin, TV Bro, staging): "The select
  button on the remote does nothing when it's receiving a chromecast. Pressing home takes it
  back to the TV's home screen, and the phone notices and ends the cast." So OK twice takes no
  control back there, and a single OK opens no controls: TV Bro's remote moves a pointer, and
  its select is a click, not a key. Back was not reported. Filed in the plan file's next batch.
  The Fire TV, the laptop's cast and the locked phone are still to walk.
- [ ] **VQ66** — With the phone casting to the TV as in VQ64, press the Fire TV remote's play/pause
  key, and in Silk's spatial mode its Left and Right, and OK then (once the controls show) OK on
  play; on the TCL, its remote's play/pause (D337 §7; D338 §5; §6.4). Passes when the TV pauses and
  plays, and seeks 10 s, through its own controls, still controlled, and the phone shows *Paused* or
  *Playing* and the new position within a second or two.
  (`web/apps/web/src/cast-receiver.tsx`, `player-commands.ts`)
  Not walkable on the TCL TV (the owner, 2026-12-14, the 65 inch TCL TV in Berlin, TV Bro, staging): "The TV
  remote has no play or pause button." The Fire TV's keys are still to walk.
- [ ] **VQ67** — Sign the Fire TV stick (Silk, in spatial mode and again in pointer mode), the TCL TV
  (TV Bro) and a laptop's Chrome in as one person whose autoplay is on (Your account, *Playing*).
  Play an episode that is not its season's last, seek to a minute before its end and let it play
  (plans/up-next.md). Passes when, 30 s before the end, *Up next: S1E3 · ‹name›* shows with its still
  in the picture's top corner, leaving the picture's end in view; at the end it counts *Plays in 10 s*
  down and plays the next episode; done again, a press of Down stops the count and leaves the
  offer, OK on it plays it, and Back dismisses it; with the TV's overlay open (OK while it plays),
  Up from play reaches the offer and OK presses it. Then turn autoplay off and play to the end: the
  offer stays with no count, focused, and OK plays it. On the laptop the mouse does the same, and
  its × dismisses it. (`web/apps/web/src/up-next.tsx`, `tv-controls.tsx`)
  Walked on the TCL TV (the owner, 2026-12-14, the 65 inch TCL TV in Berlin, TV Bro, staging): the
  offer and its count work; "once again I have a virtual pointer so down doesn't work that way",
  so Down, OK, Back and Up by the remote were not walked there. The Fire TV and the laptop are
  still to walk.
- [ ] **VQ68** — With the phone casting an episode that is not its season's last to the Fire TV as in
  VQ64, autoplay on, seek the TV from the phone to a minute before the end (plans/up-next.md §8).
  Passes when the TV shows *Up next: ‹place› · ‹name›* 30 s before the end and, at the end, *Plays in
  10 s* counting down, then plays the next episode filling the screen, the phone's remote showing its
  title and length within a few seconds; then on the phone press **Up next**: the TV plays the one
  after. Turn autoplay off and let an episode end: the TV waits with the offer, and the phone's **Up
  next** plays it. Cast the season's last episode and let it end: the TV goes back to the page it
  showed before the cast (D338 §1) and the phone says the film ended. (`web/apps/web/src/up-next.tsx`, `cast-receiver.tsx`, `cast-remote.tsx`,
  `live.tsx`)
- [x] **VQ69** — On the Fire TV stick (Silk, spatial mode) and a laptop's Chrome, signed in with
  autoplay on, play an episode with at least four after it in its season, seeking each to a minute
  before its end and pressing nothing else, and let three play on by themselves (D339). Passes when
  the fourth's end shows *Still watching?* with Continue focused and no count; OK plays the next
  episode; done again, Stop (Right, then OK) leaves the film for the page before. Then, with two
  autoplayed, press any key or tap mid-episode: the next end counts *Plays in 10 s* as usual.
  Each episode must reach `ended`: one whose chunks join with a hole once stood a frame short of its
  end for good (idiosyncrasies.md, "hls.js never ends a stream with a hole behind the playhead";
  `web/packages/player/src/end-of-stream.ts`). (`web/apps/web/src/still-watching.tsx`, `up-next.tsx`)
  - Run 2026-11-02, the Fire TV as lead-tests: 5667→5670 played on by themselves and 5670's end showed
    *Still watching?* with Continue focused and no count; OK played 5671. 5674 then stood at 1299.97 of
    1300.06 s, never ended (the hls.js fault above), until the end was sent by hand.
  - Run again 2026-11-02 on the stick with "fix(player): an episode with a hole behind the playhead reaches its end", "fix(player): a video stalled at its end while seeking is ended too" and "fix(web): Right on a television's Still watching reaches Stop, not a seek" on staging: 5674 ended
    and 5675 played. Opened from the series page, 5683→5686 played on by themselves and 5686's end
    asked *Still watching?* with Continue focused; Right on Continue sought the film instead of going
    to Stop, so OK played on (fixed, "fix(web): Right on a television's Still watching reaches Stop, not a seek"); after the fix Right reached Stop and OK went back to
    the series page. With two autoplayed, Up pressed mid-episode: that end and the next counted
    *Plays in 10 s* as usual. The stick's part passes.
  - Run 2026-11-02 in a desktop Chrome 156 (1280×720, Linux) as lead-tests, opened from the series
    page: 5683→5686 played on, each counting, and 5686's end asked *Still watching?* with Continue
    focused; Enter played 5687. 5687→5690 played on, *Still watching?* again; Right reached Stop and
    Enter went back to the series page. With two autoplayed, Shift pressed mid-episode: the next two
    ends counted and played on. Passes on both; ticked.
- [ ] **VQ70** — Host Watch Together on a laptop's Chrome with a guest on another browser (a phone's
  or Firefox), both with sound, and play an episode that is not its season's last; seek to a minute
  before its end (D339). Passes when the host's *Plays in 10 s* runs out and both screens go to the
  next episode together, the guest's never showing the black stopped screen nor "Karl stopped the
  film" between, the group starting in step; done again with the host pressing Up next before the
  end, the same. (`web/apps/web/src/together-host.tsx`, `up-next.tsx`)
- [ ] **VQ71** — Sign a laptop's Chrome, the Fire TV stick (Silk) and a phone in as one person
  (D338 §1, §2). On the laptop open two Orpheum tabs, then bring a tab of another site to the front;
  on the phone, play a film and open **Cast to another device**. Passes when the laptop is listed
  with *Open, but no Orpheum tab is in front*, and choosing it says *‹laptop› has no Orpheum tab in
  front. Bring an Orpheum tab to the front on it, then cast again.*; bring the second Orpheum tab to
  the front, and within a second or two the list says *Open now*, and a cast plays in that tab, the
  first staying as it was. On the Fire TV open a title's page, cast to it from the phone, then press
  **Stop casting** on the phone: the TV goes back to that title's page, not paused on the film; cast
  to it from its home page, reload the TV's page while it receives, then stop again: it goes back to
  its home page. (`web/apps/web/src/live.tsx`, `cast-to.tsx`, `cast-return.ts`,
  `internal/core/live/registry.go`)
- [x] **VQ72** — On a Fire TV stick in Silk's spatial mode (D349, library-browsing.md §5.5), open the
  Libraries page from the top bar with two or more libraries, one of them an `other` library. Passes
  when Up from the grid's top row reaches the bar, Left and Right move among the library chooser, the
  view chooser (the `other` library only) and the sort chooser; OK on any of them opens its list of
  choices as a focusable overlay with focus on it at once, arrows move within it, OK on a choice
  follows it and closes the overlay, and Back closes it without choosing, returning focus to the
  chooser button; the alphabet rail at the grid's right shows only while sorted by name or file name,
  and Right from the grid's last column reaches it; opening the `other` library's Folders shows its
  subfolders and videos, Up leaves a folder, and one click reaches each from the bar.
  (`web/apps/web/src/library-browse.tsx`, `modal-dialog.tsx`, `focus-navigation.ts`)
  - Run 2026-11-02 on the stick as lead-tests, with Movies, Shows, Musicals and an `other` library
    "Musicals folders" (library 4, made over the musicals root for this, D363). The library chooser
    is now the bar's Libraries menu: OK on it opened its list with the first library focused, and
    one press of OK on a library opened it. Up from the grid's top row reached the bar (from the
    right-hand tiles by way of the page's buttons). Left and Right moved among View (the `other`
    library only), Configure, Search and Sort. OK on View and on Sort opened each list as an
    overlay with focus in it; arrows moved within it, OK on a choice followed it and closed it, and
    Back closed it with focus back on its button. The rail showed under Name and File name sorts in
    the All view and not under Recorded or Released ones, nor in Folders (by design,
    `library-browse.tsx`), and Right from the last tile reached it. Folders listed the six
    subfolders; OK on one listed its video, its "‹ Musicals folders" link above it, and OK on that
    went back up with focus on the folder left. On entering a folder nothing has focus; the
    first arrow goes to the page's first control, View (`startIn`, as on every page). Passes;
    ticked.
- [ ] **VQ73** — On staging, put a decrypted DVD image (`.iso`, a film of your own, made by MakeMKV's
  backup or a DVD ripper that decrypts) in a film library and scan it (D350). Passes when the film
  is identified by its file name, its page shows the main feature's length (not a trailer's) and
  its audio tracks with their languages, it plays from the start, and a seek to the middle plays from
  there with picture and sound in step. An encrypted image is instead listed as a file that could
  not be read, its message saying it is encrypted. (`internal/node/disc`,
  `internal/node/execx/disc.go`) *2026-11-02, by the agent in Chrome, with the musicals library's
  concert DVD:* it reads with the main feature's 2:27:45 and its English AC-3 track,
  and plays from the start; it is not identified, its file name, a disc's label, naming no film.
  A seek to the middle failed: the title's clock starts again at 1:28:39 (D404). Re-run the seek,
  to before and after 1:28:39, once D404 is on staging.
  *Re-run 2026-11-02 in Chrome, with D404 and D405 on staging ("fix(disc): a DVD title's clock is checked at every VOBU, with a frame's slack"):* seeks to 1:13:52, 1:50:48
  and 2:27:02 (past the title's last clock restart, D405 §1) each play on, picture and sound in step
  (within 12 ms), 2 to 5 frames dropped. Left: an encrypted image's message, and identifying a film
  by a file name that names one.
- [ ] **VQ74** — As VQ73 with a decrypted Blu-ray image whose film is one clip. Passes as VQ73 does,
  and the picture is copied, not re-encoded, on a browser that plays H.264 (the play's decision
  says remux). (`internal/node/disc/bluray.go`)
- [ ] **VQ75** — As VQ74 with a Blu-ray image whose main playlist joins several clips (a seamless
  branching disc, or one with a multi-angle or obfuscated playlist set). Passes when the right
  playlist is picked (its length matches the film's) and the film plays across the clips' joins;
  report what is wrong when it does not: which clip, at what time, and whether seeking across a join
  works. A DVD title with angles or seamless branching is refused as interleaved, saying so.
  (`internal/node/disc`)
- [x] **VQ76** — Cast a film from a laptop (Firefox on the Mac) to a Fire TV stick in Silk, then to
  Chrome on Linux, each with an Orpheum tab in front that was not pressed since it loaded (D358).
  Passes when each receiver shows "‹Laptop› wants to play ‹Film› here" with Play focused, the
  laptop saying "Asking ‹device›…" and its film playing on; on the Fire TV the remote's OK on Play,
  and on Chrome a click on it, starts the film there **with sound and full screen** (Silk's own bars
  gone), and only then does the laptop become the remote; staging's core log shows
  `logEvent=playedWithSound` and `logEvent=fullScreen answer=entered by=key` (Fire TV) or
  `by=click` (Chrome). Cast again and press Not now: the laptop says "‹device› declined." and plays
  on; cast again and leave it a minute: the prompt closes and the laptop says "‹device› did not
  answer.". Should a receiver still play muted (`logEvent=playedMuted`, whose `page=` says whether
  the page had been pressed), "Press OK to turn the sound on" shows over the film, and one OK (or
  any arrow) turns the sound on without pausing it (`logEvent=unmutedTap by=key`).
  (`web/apps/web/src/cast-asked.tsx`, `cast-to.tsx`, `cast-receiver.tsx`, `live.tsx`)
  Passed 2026-10-27 (the owner, staging): the Fire TV asked, and OK on Play played with sound full
  screen; cast from Firefox on Android to Chrome on the Mac, Not now and a minute unanswered each said
  so on the phone; the log holds `playedWithSound`, `answer=entered` and the declined and unanswered
  lines.
- [x] **VQ77** — As VQ76, a cast played full screen on the Fire TV, then on Chrome on Linux.
  Passes when **one** Back on the Fire TV takes control back (full screen left, the film playing on
  there), the laptop saying it was taken back, and staging's core log shows
  `logEvent=fullScreen answer=left`; on Chrome, Escape does the same. Stop casting from the laptop,
  and the film's end, return each receiver to its page with no "taken back" (the log saying
  `reason=stopped` or `filmEnded`, no `answer=left`). On Chrome, moving the mouse or clicking shows
  the player's controls, which hide again about 5 s after the mouse stops; a double click takes
  control back; with the sound refused, the first click turns the sound on and does nothing else.
  Chrome's receiver goes full screen at Play (D358 §2). On the laptop, after the receiver took
  control back at, say, 16:22, *Play here from 16:22* plays from 16:22, and the core log's
  `a playback started` line says `cause=castOver pageStartsAtMs=982…`, its `play state changed
  kind=started positionMs=` near it. (`web/apps/web/src/cast-receiver.tsx`, `tv-controls.tsx`,
  `cast-remote.tsx`, `play.tsx`)
  Passed 2026-10-27 (the owner, staging): Back on the Fire TV and Escape on Chrome took control
  back, the film playing on; Stop casting and the film's end returned the receiver to the series page
  it was on; a mouse move showed Chrome's controls; each side played on from the right place
  (`cause=castOver pageStartsAtMs=763013` at 14:07). Seen beside it, filed for the next batch: on
  Chrome's receiver neither a click on the video nor Space pauses it; only the pause button does.
- [x] **VQ78** — On Chrome on a computer, play a film on its ordinary Play page, click the video's
  own full-screen button, then press Space. Passes when Space pauses the film and Space again plays
  it, full screen staying as it is; Space on the video after a click on it does the same, and Space
  on a control under the player (a menu, a button) still presses that control. Then cast a film to
  Chrome on Linux and press Play there: a mouse's click on the film pauses it and another plays it,
  the controls opening; Space pauses and plays it with focus anywhere in the player (on the video,
  the overlay's play button or its scrub bar); a double click still takes control back with the film
  playing on; with the sound refused, the first click only turns the sound on.
  (`web/apps/web/src/player-commands.ts`, `cast-receiver.tsx`)
  Passed 2026-10-27 (the owner, staging): on a receiver a click pauses and plays, a double click takes
  control back; on a computer Space pauses after the full-screen button, once focus went back to the
  video after a press on its own controls (Chrome pressed the focused button before the page heard
  Space).
- [x] **VQ79** — On the Fire TV stick in Silk's spatial mode, open a film's Play page so it opens out
  of full screen (as a reload of the Play page does). Passes when the player's overlay offers a
  full-screen button the remote moves to beside Play, whose OK puts the film full screen (the
  button then says Leave full screen); with the overlay showing, moving down to the scrub bar and
  pressing Left and Right seek back and forward 10 s each, focus staying on the bar. Sign the Fire TV
  in as a new device (sign out first, or from a fresh Silk profile): *Your devices* names it "Silk on
  Fire TV". A device signed in before keeps its name until renamed. (`web/apps/web/src/tv-controls.tsx`,
  `full-screen-button.tsx`, `focus-engine.ts`, `device.ts`)
  Seen 2026-10-27 (the owner, staging): the button goes full screen and back; Left and Right on the
  scrub bar seek, in full screen and out. Its last part, the new device's name, moved to VQ84 so this one
  could be ticked for what was seen.
- [x] **VQ80** — On staging, D363's overlap: make a series library over a folder inside the films
  library's folder (or a films library over a parent of it). Passes when both are made, one scan of the
  outer folder lists the place once (staging's core log, at debug, says `a folder inside another library
  folder is scanned within it`), each library's page lists its own kind, *All libraries* and Home show
  each film and series once, and adding to the films library a folder beneath its own is refused as
  already covered. (`internal/core/library/scans.go`, `scanroots.go`, `libraryfolders.go`)
  Passed 2026-10-27 (the lead, on staging, as the owner asked): a films library over film 5056's
  folder inside Films' was made and scanned within it (`a folder inside another library folder is
  scanned within it`, scope the folder); both list it as item 5056, All films lists 325 films
  and no item twice; adding that folder to Films was refused (`the library already covers that
  path`); an other library over the same folder gave the file an other video of its own (5421).
- [ ] **VQ81** — On staging, D363's copies: copy a film byte for byte to a second folder that a second
  films library covers, and scan it. Passes when, after the copies' sweep (the pass after the scan, or
  within `readThroughSweepEveryHours`), the core log says `one file at two places from now on`, the
  film is listed once, the doctor's "files found at more than one place" names both paths, a person
  whose role reaches only the second library sees and plays the film (from the copy), and, the first
  folder's disk unplugged, a person reaching both still plays it, from the copy. A re-encode put
  there instead stays a film's second version, and a file of the same payload with other bytes is
  logged `and other bytes: they stay two files`. (`internal/core/library/copies.go`, `playable.go`)
  Seen 2026-10-27 (the lead, on staging): the copy merged within half a second (`one file at two
  places from now on`, copy 12304 into file 12168), each library lists the sync-test clip as item 5285, the
  doctor names both paths (and found two real pairs: two episodes of an animated series are one file, and
  two of the owner's other videos); a person whose role reached only the copy's library saw the
  film, no path, and played it, and with the copy renamed away was refused (404) though the original
  stood: only the reached place is read. Not seen: the fall-back to the copy. A file renamed away, or its library
  folder made to vanish, is not an unavailable place (only a node away, a root or disk missing or not
  answering is), so a play of the original's place answered 404 rather than reading the copy; and the
  vanished folder's scan was given up without marking the folder unavailable. Filed for the next
  batch. Owed: the owner's unplugged-disk case, on a disk.
  Fixed 2026-10-27, to see again: with the original renamed away, a play by a person reaching both
  places plays the copy (direct and from the ladder), the core log saying `a read found its file not
  at this place` and a scan of its folder following, and a person reaching only the original's place
  is still refused; with a library folder deleted, its scan lists it as unreadable (node log `a
  library folder could not be opened`), the Libraries page shows the folder unavailable, its films
  stay listed as unavailable, and they come back when the folder does and a scan reads it.
  (`internal/core/api/playback.go`, `internal/core/chunks/job.go`, `internal/core/library/absent.go`,
  `internal/node/agent/listing.go`)
  Seen again 2026-10-27 20:41 (the lead, staging, after earlier commits): with the original
  renamed away the admin's play read the copy (206; runs moved to the copy's place, logged), and the
  original's library folder made to vanish scanned as `unreadable`, nothing removed. Still owed: the
  owner's unplugged disk.
  **Not walked, 2026-12-14 (the lead's agent):** every scan of the Sync tests root (root 1) on
  staging is withheld, and was before the walk (09:38 UTC: `scanRemovalsWithheld wouldRemove=40001
  rootFileCount=40010`, the folder listing 9 files): the root keeps 40,000 files of a folder it no
  longer covers, so a library made under it is scanned and nothing of it is taken in. The disk
  case waits on those removals being accepted or the root being made anew, which the owner is asked.
  **Removals accepted, 2026-12-14 (the lead, on the owner's "Remove them"):** approved as an admin
  at 13:52 UTC; the scan that followed ended `outcome=complete removedCount=40005`, 9 files listed.
  The root scans whole again. The disk case is not the lead's to walk there: the NUC7 has one disk,
  the lead has no root on it to mount another, and the node's container binds its folders
  `rprivate`, so a disk mounted after its start is not seen inside. It needs the owner's hands and a
  second disk under a root.
- [x] **VQ82** — On the production NAS, when the owner next deploys, step 0060 carries production from 0059.
  Passes when the migration completes (no `D363 removes the mixed kind` refusal), every film and
  series is listed as before, the libraries keep their folders, and each person's Continue Watching
  and watched marks are as they were. (`internal/store/migrations/0060_…`)
  Passed 2026-10-27 (the owner, the production NAS at an earlier commit): Continue Watching looks the same as before.
- [x] **VQ83** — On staging and on the Fire TV stick, D366: on the Libraries page of a films library,
  the sort chooser offers *Name, A–Z* and *Z–A*, *Newest* and *Oldest released*, *Newest* and *Oldest
  added*, each reachable by the remote. Passes when *Name, Z–A* lists Z first, its address keeps
  `order=descending` across a reload and Back, its alphabet rail runs Z to A and a letter moves the
  list to that letter's first title in that order; *Newest released* lists the newest film first and
  those with no date last, also in *Oldest released*, after a pass has read each film's day (its NFO's
  `premiered` or TMDB's release date); and, on the person's own settings, leaving a library out of
  *Libraries on Home* takes its titles off Home's rows (Continue Watching, the new films and series)
  while Films and the Libraries page keep them. (`web/apps/web/src/library-browse.tsx`,
  `alphabet-rail.tsx`, `left-out-libraries.tsx`, `internal/core/library/lists_released.go`)
  Passed 2026-10-27 (the owner, staging): every sort both ways, release date, the rail's direction and
  Libraries on Home.
- [x] **VQ84** — VQ79's last part: sign the Fire TV stick in as a new device (sign out first, or from a
  fresh Silk profile). Passes when *Your devices* names it "Silk on Fire TV"; a device signed in before
  keeps its name until renamed. (`web/apps/web/src/device.ts`, `input-mode.ts`)
  Failed 2026-10-27 (the owner, the production NAS): signed out and in again on the Fire TV, it is still listed as
  "Chrome on Android". It signed in through the discovery's page over WebRTC, whose logged user agent is
  empty: the name likely comes from the discovery's sign-in, not device.ts. Fixed in this batch.
  Found 2026-10-27 (the lead's agent): the name is device.ts's alone, but the device is made by the
  realm sign-in or the code on the discovery's own page, the loader orpheum-connect serves from the web
  client it was packaged with; the bundle live at app.orpheum-app.com that evening named no Silk and no
  Fire TV (its browser list Edge, Firefox, Samsung Internet, Chrome, Safari), so it was packaged before
  An earlier commit. No code changes: to see again once orpheum-connect is packaged and deployed from an
  Orpheum with an earlier commit, signing in from the discovery's page.
  Passed 2026-10-28 (the owner, staging, signed in through staging's discovery once its connectd was
  rebuilt from an Orpheum with an earlier commit): "It now registers as Silk on Fire TV".
- [ ] **VQ85** — D369, the player's own controls on every device, on staging. Passes when: on a
  computer, the Play page shows the app's bar over the film and no browser controls; a mouse's move
  shows it and five still seconds hide it while the film plays; a click on the film pauses
  and plays it, a double click goes full screen and back; Tab and the arrows reach play, full screen,
  mute, the volume and the timeline (Down from the film goes to play), Left and Right on the
  timeline seek 10 s, Space plays and pauses wherever focus is in the player and never presses the
  button focused too, and the subtitle, audio, boost and sound controls under the film still work;
  on a phone (an iPhone and an Android), a tap shows the bar without pausing, a finger anywhere on
  the timeline moves the film there, the volume shows where the phone lets a page set it (not on an
  iPhone, whose mute alone shows), and full screen fills the screen; on the Fire TV, the overlay
  behaves as before with its icons drawn (play, pause, full screen) and its 2.75rem buttons readable
  across the room; and on a cast's remote (a phone casting to the Fire TV or a computer), the remote's
  play, pause, Back 10 s, Forward 10 s and timeline command the receiver, a drag sent once it rests.
  The status tray's signs, now 2.75rem wide, are looked at for how they feel (the owner, 2026-10-27).
  **Seeks shown before they are made (2026-10-29):** on the Fire TV, holding Right (overlay hidden or
  on the scrub bar) runs the marker and time ahead, faster after 2 s and again after 4 s, the film
  playing on where it was, and one seek, to the place shown, follows the release by about half a
  second (the core's log: one `kind=seeked` line, not one per repeat); Left the same backwards;
  pressing Right a few times in a row is one seek too; a click or tap on the timeline (a computer, a
  phone) moves the marker and time there at once and they stay there, not jumping back, until the
  film plays on from there; on a cast's remote, Forward 10 s pressed three times quickly moves the
  remote's time 30 s at once and the receiver seeks once; in Watch Together, a held Right on the
  host's player gives the guests one seek.
  (`web/apps/web/src/page-controls.tsx`, `player-controls.tsx`, `timeline.tsx`, `icon-button.tsx`,
  `tv-controls.tsx`, `cast-remote.tsx`, `seek-ahead.ts`)
  **The lead's check 2026-10-28 (headless Chromium on Linux, computer part only):** the app's bar in
  place of the browser's controls, hidden 5.05 s after a move; a click plays and pauses, a double
  click enters and leaves full screen (emulated); Tab and the arrows reach every control; Left and
  Right seek 10 s; Space plays and pauses from Mute, Full screen or the timeline without pressing
  them. Left for the owner: phones, the Fire TV, a cast's remote, the tray's feel.
  **The iPhone's full screen (2026-11-01):** it filled only the window under Safari's bars, as an
  iPhone has no element full screen; the full-screen button (and a double tap) now opens iOS's own
  player, with the chosen subtitles shown in it, and Done there returns to the Play page where the
  film was. The same in Watch Together's viewer. (`film-fullscreen.ts`)
- [x] **VQ86** — D368, on the production NAS or staging, in Chrome on the Mac at home: play a 5.1 film (AAC or
  E-AC-3) and a stereo one. Passes when each starts at the top on its own sound (the tracks note says
  "E-AC-3 5.1 (original)" or "AAC stereo (original)", and the core's `a playback started` line says
  `delivery=direct`, `isOnLadder=true`, `ladderQuality=picture`, `ladderSound=sound0-own`); a forced step down to a lower
  quality and back up (DevTools throttling; never "Bypass for network", which skips the service worker the app is loaded through: idiosyncrasies.md) switches the sound to
  the light stereo track and back, the same track and the same mix, with no jump in loudness; and the
  dialogue boost turned on at the top plays the boosted mix, kept as the quality steps. Note whether a
  blip is heard at each switch, and on which device. (`internal/core/chunks/ownsound.go`,
  `internal/node/chunks/arguments.go`, `web/packages/player/src/hls.ts`)
  **The lead's check 2026-10-28 (headless Chromium, Linux):** stereo 5662 and 5.1 5667 start at the
  top on their own sound, "(original)"; throttled to 400 kb/s the playback stepped down to 360p and
  the light stereo track, but had not stepped back up 50 s after the throttle was lifted (once it
  also sat still at 1231.3 s for 50 s; a second run played on: perhaps the throttling's own); the
  boost at the top switches to the boosted mix. Left for the owner: the Mac's Chrome, loudness and
  blips by ear, the boost kept across steps.
  **The owner's run 2026-10-29 (Chrome on the Mac, file 5682, over HTTP):** throttled
  to 3G it stepped down to the lowest quality with no hiccup heard; freed, it climbed one quality a
  minute (11:25:36 to level 1, 11:26:43 to level 2, each shown about 31 s after its step, the forward
  buffer's 30 s below the top), and was paused before reaching the film's own picture: one quality at a
  time after drops, as D352 §3 has it. Faster climbing after a clean recovery is filed with the
  step-up research for the next batch. Left: a 5.1 film's own sound (file 5712), the boost.
  **The owner's run 2026-10-29, file 5712, Chrome on the Mac over HTTP:** the top played the
  film's own 5.1 sound (`ladderSound=sound0-own`); throttled, it stepped down to the light stereo
  (`sound0-96k-ownlevel`) with no stall; freed, it climbed one quality a minute (as with 5682 above);
  the boost played the boosted mix and kept it across a step up, but turning it on froze 2.2 s while
  the server made the boosted mix (fixed in the batch: the loaded sound plays on until the boosted
  mix is ready). Levelling is the player's own gain and switches at once. Left: the boost fix seen.
  **The owner's run 2026-10-29 (Chrome on the Mac, file 5712):** turning the boost on switched
  to `sound0-boost-96k-ownlevel` before the server had made it, and the video froze 2.2 s; the boost
  then played and was kept across a step up. Fixed: also passes when turning the boost on (and off)
  plays on with no freeze, the other mix heard a moment later, and the core's log says `sound <n>
  chosen (boostOn)` then `sound <n> heard (boostOn)` in the playback's link notes.
  **Passed 2026-10-29 (the owner, Chrome on the Mac):** file 5712's own 5.1 sound at the top, the
  step down to the light stereo and back, and, through the discovery over WebRTC (device 30,
  13:55–13:56), the boost turned on and off five times with no freeze: each `sound n chosen (boostOn|
  boostOff)` then `heard`, no stall reported; levelling switched at once.
- [x] **VQ87** — On the Fire TV stick, signed in as the admin through the discovery's page (the core
  deployed, and orpheum-connect packaged, from this batch). Passes when: the banner's menu, opened by
  OK, scrolls within itself as the remote moves down it, in Silk's spatial mode too, every place in
  sight as it is reached, down to Sign out, whose OK signs the TV out; the TV then shows the
  discovery's own sign-in (app.orpheum-app.com), not the server's, and does not go back to the
  household by itself; and, signed in again, the TV removed under *Your devices* on a phone leaves
  its films for that same sign-in within a second or two, with nothing pressed on the TV. (The
  owner, 2026-10-27: no way to sign out on the TV; a removed TV kept its films until pressed; it
  landed on the server's sign-in.) (`web/apps/web/src/app-shell.css`, `live.tsx`,
  `loader-at-client-origin.tsx`, `loader-households.ts`, `internal/core/live/registry.go`)
  **The owner's finding on the Fire TV, 2026-10-29,** fixed and to check again: "When I sign out, it
  goes to the core's sign-in page for a while and then switches to the discovery's sign-in page.
  That would be confusing for a user": Sign out shows only "Signed out. Taking you to sign in…" until
  the discovery's sign-in replaces it, never the server's sign-in between (`web/apps/web/src/app.tsx`).
  **Passed 2026-11-02 (agent, staging, the Fire TV in Silk 138 by adb, as lead-tests, not the
  admin):** the menu opened by OK at its top, and each Down moved the focus one place, the list
  scrolling within itself with the focus ring whole, down to Sign out; OK there and on the question
  signed out to the discovery's sign-in (`orpheum.dev/?signedout=…`), which stayed, once "fix(web): a sign-out with its question open leaves for the discovery's sign-in"
  had fixed the leaving (VQ200). Signed in again and playing a film, the TV removed under *Your
  devices* from Chrome on the desktop as lead-tests left its film within about a second, by a link
  straight to that sign-in, with nothing pressed (the page's own events: only the app's home, then
  the sign-in's address).
- [ ] **VQ88** — On the production NAS in Chrome, play file 15102 (RealMedia, RealVideo 4 with cook sound) from
  its start, then seek to about the middle and near the end. Passes when it plays with sound from the
  start, in step with the picture, and after each seek; the node's log shows no "a run of chunks did
  not finish" for its sound, and the core's no run of it queued again every few seconds.
  (`internal/node/chunks/arguments.go`, `internal/core/chunks/job.go`, `failures.go`)
- [x] **VQ89** — D370, the watched check and marking by hand, on staging. Passes when: on a computer,
  a phone and the Fire TV, a film played past 90% shows a white check as the last icon of its poster's
  tray in Films, in its library and on Home's rows, readable over pale and busy art and never fading or
  greying the poster; a series whose every episode is watched shows the check on its poster, a partly
  watched one its progress bar and no check; a season's row and each watched episode's row on the
  series' page show the check; a screen reader (VoiceOver on the phone) reads "Watched" after the
  title's name. On the Fire TV with its remote alone, a season's page offers *Mark as watched*, reached
  by the arrows and pressed with OK: every episode's row shows the check at once, the season's row and
  the series' progress follow, and *Undo* puts each back as it was; on a film's page *Mark as watched*
  takes it out of Continue Watching and its next Play starts from the beginning, and *Mark as
  unwatched* leaves it as never watched. Restarting a finished film and stopping early leaves its check,
  and a series' Next Up does not step back. (`web/apps/web/src/watched-mark.tsx`, `status-cues.tsx`,
  `series.tsx`, `title.tsx`; `internal/core/playback/watched.go`, `internal/core/library/watched.go`)
  **Passed 2026-10-28 (the owner, on staging):** the check on posters in Films, a library and Home,
  readable on pale art (a film marked by hand), no fading; a series' check and progress; the
  season's and episodes' rows; Mark as watched / Undo / Mark as unwatched on the Fire TV by the remote;
  the restart and Next Up rules. VoiceOver's "Watched" not tried: the owner, "we'll do a more complete
  voiceover later once the UI is finalized". Seen: the check in a chooser's items looks poor (moot with
  season posters) and belongs over an episode's still (next batch).
- [ ] **VQ90** — D364, casting as a session, on staging: the Mac casting to the Fire TV (Silk), then
  the Mac casting to Chrome on Linux. Passes when: the banner has no Watch Together or Cast item, and
  the tray shows both signs white with nothing on; on a film's Play page on the Mac, Cast's sign leads
  to the devices, and choosing the TV asks "‹Mac› wants to use this device for playback" there, whose
  Use (OK on the remote) moves the film to the TV at its position, full screen with sound, and turns
  Cast's sign blue, gently pulsing, on every page of the Mac (note whether the pulse reads well or
  distracts); browsing to another film on the Mac and pressing Play plays it on the TV with no
  question and no press on the TV, the Mac showing the remote; a film's end with nothing after it, or
  the remote's "Play on this device instead", leaves the TV full screen on "Ready, controlled from
  ‹Mac›", and the next Play on the Mac starts there with sound; the Mac's sign leads back to the
  remote from anywhere, and the Mac loaded again, or woken from sleep, still shows the session;
  taking control back on the TV (Back, OK twice) plays the film on there as its own, or with nothing
  playing goes to its home page, the Mac told; Stop casting on the Mac returns the TV to the page it
  was on before the session and offers "Play here from ‹time›"; the TV switched off for two minutes
  ends the session, the Mac's sign going white. Then with Watch Together hosted on the Mac: its sign
  blue, leading to the session's page, which holds the film's controls, Back to the film and Stop,
  and, while casting too, Stop casting; Cast's sign then leads to that page; the film keeps playing
  for a guest while the host browses away from it; a signed-in guest sees Watch Together's sign blue
  and returns to the session by it. (`web/apps/web/src/status-tray.tsx`, `cast-remote.tsx`,
  `cast-to.tsx`, `cast-ready.tsx`, `cast-receiver.tsx`, `together-plays.tsx`, `live.tsx`,
  `internal/core/live/registry.go`, `internal/core/api/casts.go`)
  **The owner's finding on the Fire TV, 2026-10-29** (staging, device 68): the TV playing file 5664
  as its own, a cast put file 5682 on it; Stop casting on the Mac
  returned the TV to file 5664, and the TV's Back then played file 5682 as its own.
  Fixed, to check again: after Stop casting (or control taken back on the ready page), the remote's
  Back on the TV goes to the page before the one it returned to, never into a film the cast played.
  **The owner's finding, 2026-10-29 ~14:00** (staging, Firefox on the Mac casting a film
  to Chrome on the Mac): turning Watch Together on from Firefox while casting made a second session,
  which the phone joined; the receiver stayed in the cast's own, paused, and the casting page's way to
  Watch Together's page led to that second session, with no film and no controls. Fixed, to check
  again: casting a film, then turning Watch Together on from the sender, the receiver goes on with the
  same film from where it stood, paused if it was, now leading the Watch Together session (no second
  session: the receiver is handed the host's part in it, D364 §11, D372 §8); a guest invited then
  joins and sees that film; Watch Together's page shows the film with its controls, which play and
  pause the receiver, and the casting page leads there; Stop on Watch Together's page and Stop
  casting behave as above. And the reverse order still works: Watch Together on first, then cast,
  the receiver leading the session with the film played.
  **Closed, not walked (the owner, 2026-12-14):** superseded, casting having been rebuilt since.
- [ ] **VQ91** — D367, Back and Up, and a library's Configure, on staging. Passes when, on a computer
  or a phone, no page shows a Back of its own and each page below the top shows its trail
  (`Series › Show › S1E1 Pilot`), each part leading up: (1) Continue Watching on Home → play an
  episode → the browser's (or the gesture's) Back returns Home; played again, the trail's series
  shows the series at that episode's season, and Back from there returns Home, never to the player;
  (2) a series at season 1 → play its last episode and let Up next (or its button) go on into season
  2 → the trail's series shows season 2 with that episode focused, and Back leaves the series for
  the page before it; (3) a series' season picker, a sort or a search on the Libraries page add no
  step to Back; (4) on the Fire TV, reload on a playing film, then press the remote's Back at once,
  before any other key: it goes to the film's page, not out of Silk, and the player's overlay
  shows "‹ ‹film›" and Back, both reached by the arrows, each leaving the player (and, in TV Bro, its
  Back too, since its remote's never reaches the page); (5) a library's Configure on its Libraries
  page, opened by a click and by the remote's OK, shows Show in Films (or Series) for a films (or
  series) library and Show on Home, each changing that page and Home at once; Escape, the remote's
  Back and Close shut it, and the account page no longer lists libraries. On an iPhone's installed
  app, the edge swipe goes back, from the player too. (6) The owner's checks of 2026-10-28: on a
  film's page with a backdrop, on the computer, the phone and the Fire TV, the trail stands whole
  above the backdrop, nothing drawn over its words; playing an episode on the computer and the
  phone, its name, the trail's last part, is a link that leads to the episode's page in one press
  while it plays, and on a film's Play page its name before "Playing" does the same for the film
  (on the Fire TV the overlay's "‹ ‹film›" leads to the film's page); every chooser (the Libraries
  page's library, view and sort, a series' season) shows a down chevron at its button's end.
  (`web/apps/web/src/navigation.ts`, `upward.ts`, `up-trail.tsx`, `series.tsx`, `play-up.tsx`,
  `tv-controls.tsx`, `library-configure.tsx`, `title.css`, `route-chooser.tsx`)
  **The lead's check 2026-10-28 (headless Chromium, desktop and a 390×844 phone size):** (1), (2)
  (staging's test series has seasons 2–4: season 2's last episode into season 3's first), (3) (one Back still leaves the page, though
  the first choice adds a history entry), (5) by click, and (6) on the desktop and the phone size all
  hold. Left for the owner: (4), the remote's OK and Back, the iPhone's swipe, real phones.
  **The owner's findings on the Fire TV (Silk, remote only), 2026-10-29,** fixed and to check again
  there: (7) "I went to [a series]… navigated back into [that series]. The page started scrolled down
  (showing the episode list from ep 9 to 12), so I can't see what button is highlighted": a series
  chosen far down the Series list, and any page a link or OK opens, shows from its top (title,
  backdrop, Next Up's Play, the season picker), the first arrow starting on its first control, even
  after an episode of that series was played from Continue Watching; only Back or Up from one of its
  episodes shows that episode's season with it focused. (8) "Pressing back from the [a series] page
  brought me back to the top of the series list. It should bring me back to the point in the list
  where [that series] is, still highlighted": the remote's Back from a series or film opened far down
  Series, Films or a library's list (past its first 60 titles too) returns to the list with that
  title focused and in view. (9) "The note about the browser asking for permission is persistently
  showing so I've dismissed it", which came back after each reload: on the Fire TV through the
  discovery, the note on the browser's local-network prompt, once dismissed, stays away after a
  reload and on every page (`web/apps/web/src/local-network-note.ts`).
- [ ] **VQ92** — a remote's commands reach its receiver at once, on staging. Passes when, with the Mac's
  Firefox casting to the Mac's Chrome and Watch Together on (the receiver the host's player), the
  receiver's window behind or beside the remote's: (1) the remote's Pause pauses the receiver's
  sound at once, never seconds later; (2) Play plays it again within a second, and a step forward
  or back moves it at once; (3) the same with Watch Together off; (4) a Watch Together guest on a
  computer whose browser window is behind another follows the host's pause and play at once; (5)
  an iPhone guest whose browser goes to the background still pauses its film, plays nothing
  there, and rejoins the group when shown. In the core's log each player's `groupFollowed` line
  says `heldBy=atOnce` with an `afterChangeMs` of tens of milliseconds, and the iPhone's
  `heldBy=hidden` while it was away. (`web/apps/web/src/handheld.ts`, `together-host.tsx`,
  `together-viewer.tsx`; `web/packages/sdk/src/together-follow.ts`, `together-followed.ts`;
  `internal/core/together/player_log.go`)
- [ ] **VQ93** — a cast to the Fire TV plays smoothly, on staging. Passes when, the Mac casting to the
  Fire TV (Silk) with Watch Together off, a converted film (a ladder) played for five minutes from
  its middle: (1) the picture and sound never stutter or stop after the start; (2) the core's log
  for the cast's session has no `nudged` note and no `sought` note with `why=hold` while it plays,
  and its `followedOnlyPlayer` lines step the group by tens of milliseconds, not hundreds; (3) a
  pause and a play from the remote pause and play it where it was, with no jump; (4) any
  `playerBuffering` line says what held it (`why`, `readyState`, `loadedAheadMs`,
  `sinceRateChangeMs`): note them in the item, as they say whether Silk stalls after a rate
  change on its own. Then (5) with an iPhone guest in a Watch Together session the Fire TV plays
  in, the Fire TV's `nudged` notes and its `playerBuffering` lines are noted too: a stall a few
  hundred ms after each nudge is the platform's, for the idiosyncrasies. (`internal/core/together/group.go`,
  `player_log.go`; `web/packages/sdk/src/together-follow.ts`, `together-refill.ts`)
- [ ] **VQ94** — a Chromium page on WebRTC measures its link, on staging. Passes when, the Mac's
  Chrome and then the Fire TV (Silk, cast to from the Mac) each playing a converted film (a ladder)
  over WebRTC for a minute from its middle: (1) a seek's report in the core's log
  (`a player's seek was ready to play`) carries `linkSamples` of chunks that finished, each of
  128 KB or more, not only a chunk given up, and its `linkKbps` is not 0 once two chunks loaded;
  (2) in a Watch Together session the Fire TV plays in, its first `qualitySwitched` note has no
  `fromQualityKbps` and no `linkEstimateKbps` of 5000, and any later one names the quality it came
  from. Before the fix both showed no finished chunk in `linkSamples` and `linkKbps=0` in every
  report (staging logs, 2026-10-27 and 28). (`web/packages/player/src/cache-hit.ts`, `chunked.ts`,
  `hls.ts`; `internal/core/together/player_log.go`)
- [ ] **VQ96** — a cast to the Fire TV after its first starts with no stall, its sound in step, on
  staging. Passes when, the Mac casting to the Fire TV (Silk) a converted film (a ladder) with
  levelling on, once to teach the device its latency and then three times more, from its start and
  from its middle: (1) the second and later casts start and play on with no wait, and no
  `playerBuffering` line with `loadedAheadMs=0` in the core's log in their first 20 s; (2) the sound
  is in step with the lips from the start; (3) the core's log has the first cast's `soundMoved`
  line, `why=measured` with `flushed=true` and a `latencyMs` of about 330, and for a later cast no
  `soundMoved` line with `flushed=true` unless its `latencyMs` is 40 ms or more from what was kept
  (a later cast's `why=remembered` move, `flushed=false`, is logged only where the player had
  joined its session before it was made); each later cast's `soundMoved` line, where there is one,
  says `rememberedMs=` about 330, never `none`, and no line says `fromWhy=measured` with an
  `earlierFromMs` short of 300. Before the fix every start threw its sound away once or twice, a
  wait of about 2.5 s each (staging, 2026-10-28, 07:18); after the first fix each cast still moved
  its sound back to its latency from a latency read too early, `earlierFromMs` 83 to 259 (staging,
  2026-10-28, 07:47 to 07:51).
  (`web/packages/player/src/gain.ts`, `audio-shift.ts`; `web/apps/web/src/sound-latency.ts`;
  `internal/core/together/player_log.go`)
- [ ] **VQ97** — D367 §10, a remote's Back closes a chooser and the menu without leaving the page, on
  the Fire TV (Silk, spatial navigation on), on staging. Passes when: (1) on a series' page, the
  season picker opened by OK, the remote's Back closes its list, the series' page staying with the
  picker focused, and a second Back then goes back the way the person came; (2) the same for the
  Libraries page's library, view and sort choosers; (3) the banner's menu, opened by OK, closes on
  Back with its icon focused, the page staying; (4) Left or Right in an open chooser or the menu
  closes it, focus on its button; (5) each list's Close, a cross at its top-right that stays put as
  its places scroll under it, is reached by Up and closes it; (6) a season chosen, then Back, goes back past the series as the series' entry was
  replaced, and a library chosen, then Back, returns to the library before. The owner, 2026-10-28:
  "with the chooser widget I can only exit without choosing by pressing the back button, which
  actually brings me back a page." (`web/apps/web/src/navigation.ts`'s `holdBack`,
  `modal-dialog.tsx`, `drop-down.tsx`, `route-chooser.tsx`, `app-shell.tsx`) Changed after the
  owner's check of 2026-10-28 ("it shifted the page up before displaying it", "Left/right didn't
  close it", "the initial selected widget is the close button"): (7) a list opens on its current
  choice, else its first place, never its Close; (8) opening and closing a chooser on a series' page
  scrolled down, and Up to its Close, leave the page where it was, the picker in view after Back; (4)
  holds from the Close too; and should Left or Right leave a list open, the core's log has a client
  problem "a drop-down stayed open at …" saying which layer took the key: note it here. Then, the
  owner the same day ("try to make them overlap the chooser somehow, so that it's obvious what they
  belong to"): (9) on the Fire TV and a computer, a chooser's list opens at its button, its current
  choice over the button, inside the screen, for a chooser near the screen's bottom too; the menu
  at its icon; (10) on a phone, a chooser's list is a pop-up over its button, not the screen's
  middle; (11) the Films and Series pages' sort, and a library's files' Show, are the same chooser.
  **The lead's check 2026-10-28 (headless Chromium):** (7), (8), (10) (a 390×844 phone size), (11),
  and Left, Right, Escape, Close and Up to the Close then Left, each closing with focus on the button
  and no scroll, hold; (9) holds at 1920×1080 and 1280×720, while in a 1920×600 window the season
  list moves up 22 px to stay on screen, its choice no longer over the button's centre. Fixed by the
  owner's rule of 2026-10-29: (9) also passes when, in a 1920×600 window, a season picker near the
  screen's bottom opens with its list cut at the screen's edge, scrolling within itself, its current
  choice over the button; and a chooser so low that the cut list would keep less than half its height
  opens moved up whole, inside the screen. Left for the owner: everything on the Fire TV.
  **The owner's findings on the Fire TV, 2026-10-29,** fixed and to check again there: (12) "The
  menu opens up partially scrolled down (I see from Needs a match to Device tests) rather than
  showing from the top of the list": the banner's menu opens showing its top, its top at its icon,
  its first place focused, on any page, one of its own places too; the choosers still open on
  their current choice. (13) "The X button on the list partially obscures the first item, which
  looks ugly. You can see it partially covering the outline around the first item in the list": in
  the menu and every chooser, on the Fire TV and a computer, the Close covers no part of the first
  place or its focus ring, a first choice opened at a chooser near the screen's top too, and a place
  moved back up to stops below the Close. (14) "As I scroll down the menu, I notice the highlight
  around the current item is slightly cut off at the bottom of the menu canvas": moving down the
  menu and a long chooser to the last place, each place's whole ring shows at the list's bottom.
  **Walked 2026-12-14 (the lead's agent, the stick's Silk on staging; `~/walk/vq97.py` on the NUC7,
  22 of 31 cases), in part.** Passed: the banner's menu and the Libraries drop-down open on OK, close
  on Back, Left and Right with the opener focused and the page and its scroll unchanged, and a
  second Back leaves the page. Not as written: Sort and filter is now D417's pop-up, which opens on
  its "Name contains" field with Silk's keyboard up, so the first Back goes to the keyboard and Left
  and Right move the caret; a library chosen from the banner goes back in two Backs, the first to the
  Libraries opener (VQ375). Superseded: the season picker (a poster row, D379) and every Close (D408
  §2). Not done: the placement of step 9, by eye (`~/walk/vq97-*.png`); the log's "a drop-down
  stayed open at" was not searched. The entry needs rewriting for the pop-up before it can pass.
- [ ] **VQ98** — a cast from a phone to Firefox on a Mac starts playing, on staging. Passes when, the
  phone casting to the Mac's Firefox a converted film (a ladder) from its middle, where it was left
  partway, five times, with Watch Together off: (1) each starts playing within 10 s of Use and plays
  on, never left paused on its first frame; (2) the core's log has, for each, a `groupChanged` line
  with `event=everyoneReady` and `state=playing` after its `seeked`; (3) any `playerBuffering` line
  with `groupState=Waiting` says what held the wait (`why`, `readyState`, `loadedAheadMs`): note
  them in the item. Before the fix the cast's group waited for its receiver for good, the receiver
  held paused at 1549.673 s with 7 s loaded but a hole of 60 ms in its sound 1.5 s on, saying it
  buffered (staging, 2026-10-28, 07:51). (`web/packages/sdk/src/together-media.ts`,
  `together-buffering.ts`; `internal/core/together/player_log.go`)
- [ ] **VQ99** — a cast to the Fire TV starts playing once, on staging. Passes when, the Mac
  casting to the Fire TV (Silk) a converted film (a ladder) from where it was left partway, five
  times, with Watch Together off: (1) each starts with one play, never a play, a pause and a play,
  no frame or sound moving before the film plays on; (2) the core's log has no `playedWhileHeld`
  line for the cast's session, and its first `playerChanged` line with `playing=true` comes after
  its `groupChanged` line with `state=playing`; (3) the sound is on from the start, the log's
  `playedWithSound` line coming as it plays, or, where Silk refused it, a `playedMuted` line and the
  "Press OK" line over the film. Then (4), with the cast's Fire TV unplugged from the network just
  after Use, the group plays once its wait's 20 s are up (a `groupChanged` line with
  `event=continuedWithout`), and the film plays from where the Fire TV stands once it is back, its
  `followedOnlyPlayer` lines at debug placing the group where it is. (Its (4) is withdrawn by D371,
  which ended every wait but the leader's: VQ101 checks the cast as D371 built it.) Before the fix the browser's
  autoplay played the film as it loaded, its group still waiting, and the hold paused it again:
  `playedWithSound` at 09:08:06.398, the group's start at 07.207, playing again at 07.981 (staging,
  2026-10-28). (`web/apps/web/src/play.tsx`; `web/packages/sdk/src/together-followed.ts`;
  `internal/core/together/group.go`, `hub.go`, `player_log.go`)
- [ ] **VQ100** — a device whose key its core no longer has lands on the sign-in, not the dead end, on
  production (app.orpheum-app.com, after connect is repackaged with this client). Passes when, the
  Fire TV (Silk) signed in to the production NAS by its realm and then removed on the Devices page from another
  device: (1) opening app.orpheum-app.com on the Fire TV ends at the realm sign-in saying "This device
  needs to sign in again", never "Can't reach the server from this network"; (2) its "Copy what
  happened" text names "the offer's proof does not hold"; (3) signing in by the realm there reaches
  the production NAS and plays; (4) the production NAS's log has the one `an offer's proof does not hold; refused` line
  and the discovery counts no dead end for it. Before the fix the Fire TV showed the network dead end
  after its device was removed (the owner, 2026-10-28, 09:25). (`web/apps/web/src/discovery-gate.tsx`,
  `loader-at-client-origin.tsx`, `loader-at-loader-origin.tsx`; `web/packages/sdk/src/discovery.ts`)
- [x] **VQ101** — a cast alone to the Fire TV plays as the Fire TV plays a film alone (D371 §1, §4,
  §5), on staging. Passes when, the Mac casting to the Fire TV (Silk) with Watch Together off, five
  films one after another, converted ones (a ladder) among them, each played from the Mac: (1) each
  starts with one play, never a play, a pause and a play, and plays on with no stall it would not
  have played alone (the same film played on the Fire TV by itself for comparison); (2) the core's
  log, for the cast's session, has a `leaderChanged` line naming the receiver's device, no `nudged`
  and no `sought` note from it but `why=command` for the remote's seeks, and each `groupChanged`
  line names it as `leaderDeviceId`; (3) the remote's pause, play and a 10 s skip each move the TV
  once, as its own press would; (4) the casting page on the Mac says how the TV plays the film:
  "Plays the file as it is" for a direct one, "Plays it converted · Quality … · Link about …" for a
  converted one, the quality changing as the TV's does. Before D371 every cast of 2026-10-28 was
  steered: a 0.9× nudge loop, a hold's seek back, a run-up's jump, a play-pause-play start.
  (`internal/core/together/group.go`; `web/packages/sdk/src/together-leader.ts`;
  `web/apps/web/src/cast-remote.tsx`)
  **The lead's reading 2026-10-28 (staging's log, runs 11:06–18:20):** (2) holds (the receiver named
  leader on attach, no `nudged`, only `sought why=command`, every `groupChanged` naming it); the
  remote's seeks and pause move the TV once. Found: two of the TV's own 10 s skips were each followed
  ~200 ms later by a seek back to where it had gone, its group's change for its own skip taken as
  another device's; fixed, to be seen again.
  **Passed 2026-10-29 (the owner, staging):** five films cast to the Fire TV each started with one play
  and played on; one quirk filed for the next batch (seeking a 5.1 film: a jump back, then 2-3 s fast with no sound).
- [ ] **VQ102** — in Watch Together the host's screen leads and a guest catches up to it (D371 §2,
  §6), on staging. Passes when the Mac hosts a session, casting to the Fire TV (Silk), and the
  iPhone joins as a guest on mobile data: (1) as the host plays a film, the TV starts at once and
  plays on, never paused or sought for the iPhone, which starts as it can and is nudged or jumps
  into step; (2) with the iPhone's link throttled until it stalls, the TV plays on through each of
  its stalls, and the iPhone catches up to the TV once it has loaded; (3) the host's pause, play and
  a 2-minute jump from the Mac each move the TV once, and the iPhone follows; (4) the core's log
  names the TV's device as `leaderDeviceId` on each `groupChanged` line, and has a
  `followerCaughtUp` line at info for each of the iPhone's catch-ups, by seek or nudge, with how far
  behind it was (`behindMs`), and no `groupChanged` line for an iPhone stall. Before D371 the group
  waited for each player at a start, a play and a seek, and a stalled player was waited for or
  left behind with "continuing without". (`internal/core/together/group.go`, `player_log.go`;
  `web/packages/sdk/src/together-follow.ts`)
  **The owner's run 2026-10-29 (the Mac hosting, cast to the Fire TV, the owner's Samsung S23 in
  Chrome as the guest, on home Wi-Fi):** (1), (3) and (4) hold: one leader (device 17) named on every
  `groupChanged`, the S23 (device 7) caught up by nudges within 0.25 s (`followerCaughtUp`, 21 lines),
  no group change for a follower's stall; the owner saw everything work. Left: (2), the guest's link
  throttled until it stalls (the S23's mobile data is out until 2026-11-01; Chrome's remote debugging
  was too fiddly) — to do then, or with another phone.
  **Again 2026-10-29 23:07 (Mac Chrome casting to the Fire TV, the S23 as guest, pause, play and
  jumps from Chrome and then from the TV's remote):** the S23 stayed in step; one leader (device 64)
  on every `groupChanged`, the S23 (device 67) caught up by a seek at each jump and nudges to within
  0.5 s. (2) still left.
- [x] **VQ103** — a guest casting to a second device follows the group there (D371 §4), on staging.
  Passes when the Mac hosts a session playing a film and a guest, signed in on the iPhone as a
  person of their own, joins it, then casts from the iPhone (the tray's Cast) to a second device of
  theirs (the Fire TV or a computer's browser) and says Use there: (1) the second device plays the
  group's film, in step with the host's screen, and the iPhone's own page stops its film, saying
  "Playing on ‹Device›" with the group's controls its link gives; (2) the host's pause, play and a
  jump each move the second device, which catches up as a follower, never holding the group up; (3)
  the core's log has the second device attach as the guest's member with `role=video`, never named
  `leaderDeviceId`, and `followerCaughtUp` lines from it; (4) Back on the second device ends the cast
  and the iPhone's page plays the film again; Stop casting on the iPhone returns the second device to
  the page it was on. (`internal/core/together/cast.go`; `internal/core/live/registry.go`;
  `web/apps/web/src/cast-ready.tsx`, `together-viewer.tsx`)
- [x] **VQ104** — the lead passes to a guest while the host's screen is gone and comes back to it in
  step (D372 §1–§4, §7), on staging. Passes when the Mac hosts a session playing a film on its own
  player and two guests join, the iPhone first and a computer's browser a minute later: (1) the Mac
  leaving the Play page (to the library) leaves the film playing for both guests with no pause, the
  core's log saying `logEvent=leaderChanged why=leaderGone goneBecause=closed` naming the iPhone's
  device, with its `leaderSeniority` the earlier; (2) the iPhone's own pause is refused it (a link
  without play and pause) and its film plays on, a `sought` note `why=undone` for a refused jump;
  (3) the Mac opening the Play page again catches up as a follower, the guests' films never jumping,
  and the log says `why=hostInStep` with `offGroupMs` within 500 ms a few seconds later; (4) with
  every device's Play page closed, the group is Paused where it stood, "Everyone's screen left;
  paused at …" on the host's session page. (`internal/core/together/leader.go`;
  `web/packages/sdk/src/together-follow.ts`, `together-leader.ts`)
  **Passed 2026-10-29 (the owner: the Mac's Chrome hosting, the Samsung S23 and the Mac's Firefox as
  guests):** "it worked". Found: the host away from the film saw no way back to watching on the session's
  page (the link drawn as the primary action as a stopgap; the page's revamp is next batch).
- [x] **VQ105** — a locked phone's lead passes at once (D372 §2, §5), on staging. Passes when the
  iPhone, a guest, leads a session (the host put the film on, then browsed away from the session's
  page, D372 §6; a guest cannot choose the film) beside a computer's browser, a second guest that
  joined after it: (1) locking the iPhone hands the lead to the browser at once, the browser's film
  playing on without a stop, and the log says `goneBecause=hidden`; (2) unlocking the iPhone catches
  it up as a follower, and closing the browser's page then gives the lead back to the iPhone, its
  `leaderSeniority` the moment it was unlocked; (3) a stall of the leader's (its link throttled)
  holds the group (`waitingFor`) and does not move the lead. (`internal/core/together/leader.go`;
  `web/packages/sdk/src/together-follow.ts`, `together-connection.ts`)
  **Run 2026-10-29 (the owner, staging, sessions 45 and 61):** (1) passed: the S23 leading, locked,
  the lead went to Firefox at once (`goneBecause=hidden`), its film playing on; (2) the lead came back
  to the S23 when Firefox's page closed, and the host's Chrome returning caught up, then led
  (`hostInStep`); but the unlocked S23 sat paused ~20 s, deaf on its old connection until its silence
  limit reconnected it (fix being built); (3) the host's Chrome throttled stalled and held the group
  (`waitingFor`), the lead staying, but after a chunk given up as stuck it never fetched again (fix
  being built). Firefox's DevTools throttling does not slow its WebRTC path; Chrome's does.
  **Criterion (3) replaced by D373 (the owner, 2026-10-29):** no one's stall holds a Watch Together
  group, and a leader stalled past its 3 s grace passes the lead (`goneBecause=stalled`); VQ128
  checks the new rule, and (3) is no longer to pass as written.
  **Passed 2026-10-29 (the owner, staging):** (1) the S23 leading, locked, passed the lead at once (`goneBecause=hidden`); (2) unlocked, it came
  back in step (VQ126's fix); (3) replaced by D373 (VQ128 passed).
- [x] **VQ106** — a person is in one session at most (D372 §8), on staging. Passes when: (1) a
  guest by link alone on the iPhone, in the Mac's session, opens a link to a second session (another
  person hosting it on a computer's browser) in a new tab and is asked "Leave ‹host›'s session to
  join this one?"; Don't join leaves them in the first, Leave and join takes them out of it (the
  Mac's roster drops them) and into the second; (2) the Mac's host, signed in, opening a link to
  the second session is asked "Leave your own session to join this one? It ends for everyone in it."
  and, saying so, their guests' pages say the host ended it; (3) a host pressing Start a session
  while hosting one on another device of theirs (the session lost from this tab) ends the old one,
  its guests told it ended, and the core's log says `a person left a session for another`.
  (`internal/core/together/places.go`; `web/apps/web/src/together-join.tsx`)
  **Passed 2026-10-28 (the owner, on staging):** all three; the core's log has the `in_another_session`
  refusals (a host's own and "you are in tester's … session") and `a person left a session for another`
  for a host and for a guest.
- [x] **VQ110** — a player alone or leading starts, and plays on after a seek, only once what it
  loaded outlasts its next chunk's load, and its dropped frames reach the log (the owner, 2026-10-28),
  on staging. Passes when, the Mac casting to the Fire TV (Silk) with Watch Together off: (1) a
  series, resumed part way where its first chunk ends a second or two past the resume point
  (as at 1798.9 s on 2026-10-28), starts with one play and does not stall in its first 30 s; the
  core's log line "a playback started playing" for it has `loadedAheadMs` above `waitedForAheadMs`,
  and `waitedForAheadMs` about 1.5 times `nextChunkLoadMs`; (2) a 2-minute jump from the remote plays
  on with no stall after it, its "a player's seek was ready to play" line saying the same, and no
  pause told for it ("a player's play state changed" with `kind=paused`); (3) the same on the Mac
  alone, in Chrome, where a start with plenty loaded plays at once (`waitedForAheadMs` absent); (4)
  played for ten minutes, a report whose dropped frames passed 1% gives a line "a player dropped
  frames" with `droppedFrames` and `totalFrames` near when the picture stuttered, if it did, and a
  smooth one none. (`web/packages/sdk/src/start-gate.ts`, `ready-ahead.ts`;
  `web/packages/player/src/next-chunk.ts`, `frames.ts`; `internal/core/api/report.go`)
  **The lead's check 2026-10-28 (headless Chromium):** (3) as worded fails: no start was logged
  without `waitedForAheadMs`, even after the film page preloaded 12 s, though each played 160–300 ms
  after the page asked (whether "absent" is the right test is the owner's to say); the 2-minute seek
  holds (`readyAfterMs=307`, ~115 s loaded, no pause told).
  **Passed 2026-10-29 (the owner, staging):** a series cast to the Fire TV resumed with one play
  (`playingAfterMs=3333 loadedAheadMs=10025 waitedForAheadMs=881`); the jumps played on, the second
  with the fast silent play filed for the next batch (VQ101's quirk).
- [x] **VQ111** — a cast's receiver waits for enough loaded before its first play, whenever its
  session's welcome comes (staging, 2026-10-28: fileId 5664, cast from the Mac, played with
  `loadedAheadMs=0` and no `waitedForAheadMs`), on staging. Passes when, the Mac casting five films in
  a row to the Fire TV (Silk), Watch Together off: every "a playback started playing" line for device
  60 carries `waitedForAheadMs` or a `loadedAheadMs` at or above refillAheadMs (10000), none has
  `loadedAheadMs=0`, and no "a player began holding its group up … why=notReady" follows its group's
  `leaderPlays` within a second; and no `qualitySwitched` note from it jumps to the film's own picture
  while its `linkEstimateKbps` is below that picture's rate (2026-10-28: 1896 → 15635 kb/s on a 1.5
  Mb/s estimate, the leader kept the film's own picture as a follower would). (`web/packages/sdk/src/together-follow.ts`, `together-connection.ts`, `following-a-group.ts`)
  **Passed 2026-10-28 (the owner's casts, read by the lead from staging's log, runs 13:51–18:20):**
  every device-60 `a playback started playing` line for a cast carries `waitedForAheadMs`, none
  `loadedAheadMs=0` (the least 1067 against 980); no switch to the film's own picture above the
  estimate (the one later step up, 1896 → 9018, on 16556 kb/s).
- [x] **VQ112** — a Fire TV's second start says what came before it (staging, 2026-10-28: fileId 5670
  on the TV's own Play page logged `kind=started` twice 0.6 s apart, 9 s loaded, 6 of 21 frames
  dropped, and nothing between), on staging. Passes when, the Fire TV (Silk) playing three films from
  their Play pages, resumed part way: each "a player's play state changed" line with `kind=started`
  carries `startedAfter` (`play` for the first) and `stoodMs`, with `readyState` and both buffers;
  and, where a start comes twice again, the second's `startedAfter` says whether a wait for data
  (`waiting`) or a seek (`seeking`, with `skippedBy` on a `kind=seeked` line if hls.js made it) came
  between, which decides the cause the first commit could not. (`web/apps/web/src/play-state.ts`,
  `internal/core/api/report_context.go`)
  **Passed 2026-10-28 (the owner's runs, read by the lead from staging's log):** every device-60
  `kind=started` line carries `startedAfter`, `stoodMs`, `readyState` and both buffers; second starts
  name a wait (`startedAfter=waiting stoodMs=377`, `1172`) or hls.js stepping over a 40 ms hole in
  the sound (`skippedBy=hole`, then `startedAfter=seeking stoodMs=312`).
- [x] **VQ114** — a player's start rests on a lone first chunk no more (staging, 2026-10-28: device
  60, file 5766, its first chunk at 28384 kb/s gave `nextChunkLoadMs=653`, it played with 1.07 s
  loaded, its next chunk loaded at 9636 kb/s and it ran dry a second in, `startedAfter=waiting`), on
  staging. Passes when, the Fire TV (Silk) resuming three films part way from their Play pages, the
  first after it played another for a minute: the core's "a playback started" line carries
  `rememberedLinkKbps` near the link it measured; each "a playback started playing" line that has
  `waitedForAheadMs` carries `nextChunkLoadFrom`, `remembered` or `firstSample` (`none` for a device
  never measured on the network, with `waitedForAheadMs=10000`), never a start resting on the first
  chunk where that was faster than the remembered link; and no film stalls in its first 30 s
  (`startedAfter=waiting` absent on its second start). (`web/packages/player/src/next-chunk.ts`;
  `internal/core/playback/playback.go`)
  **Passed 2026-10-28 (the owner's casts, read by the lead from staging's log, runs 15:24 and
  18:20):** each start that waited carries `nextChunkLoadFrom` (`confident`, `remembered` or
  `firstSample`, the last only where slower than the remembered link); `rememberedLinkKbps` follows
  the film before; no `startedAfter=waiting`. Seen: the remembered link is 0 on the first start after
  each deploy (it is not kept across one), and one start waited 10 s on a confident estimate of 753
  kb/s (next batch: why the estimate was so low).
- [ ] **VQ115** — the WebRTC media relay carries every load across a deploy and loads chunks as fast
  as the LAN carries them, not one 64 KiB piece for each round trip through a busy page (staging,
  2026-10-28: on `path=direct_ipv4` the Fire TV loaded every chunk at 15–18 Mb/s at most, 1.5–5 Mb/s
  in a playback's first seconds; the first relay that sent ahead spoke only its own protocol, and
  across the deploy both the Fire TV and the Mac showed a black page), on staging. Passes when, on
  the Fire TV (Silk) and the Mac (Chrome), each on WebRTC through the discovery: a tab left open on a
  film's page while staging is redeployed with this change goes on loading (posters, a film played
  from it), then a reload opens the app and plays a film; and, on the Fire TV on the LAN's direct
  path, playing two films from their Play pages, the core's `playerNoted` lines with
  `kind=chunkLoaded` for device 60 carry `loadedKbps` well above 18000 for chunks of a megabyte or
  more, and the Mac seeks twice across a film with no stall and no error.
  (`web/packages/sdk/src/rtc-media.ts`)
  **The lead's reading 2026-10-28 (staging's log):** the Fire TV on the LAN's direct path (`host udp
  192.168.1.150 → 192.168.1.199:8443`) still loaded chunks of a megabyte or more at ~15.6 Mb/s on
  average, as before the change: the relay's credit window did not lift it. This fits VQ117's finding
  that Chromium's own WebRTC path is the limit (the Chrome fixes and the LAN-origin tab, next batch).
  **Not walked, 2026-12-14 (the lead's agent):** the stick could not be put on WebRTC from the
  discovery page (`?transport=webrtc` left no `orpheum.transport` and the log said `over=http`), and
  staging's log holds no `kind=chunkLoaded` or `loadedKbps` now, so the entry's measure has no line
  to read. Seen in passing over HTTP on the LAN name: `linkKbps=94644`.
- [x] **VQ116** — a Fire TV holds its quality while plenty is loaded, and a change of sound with a
  change of quality throws no loaded sound away (staging, 2026-10-28: device 60, file 5671, one
  slow sample of five, 376471 B in 1200 ms, lowered the ceiling from the film's own picture to
  q700k432p with 37.3 s loaded, `chose started, ceiling 3 to 1`, and the sound's change from the
  copied `sound0-own` to `sound0-96k-ownlevel` left 2.5 s of sound against 38.6 s of picture and
  stalled the TV 1172 ms, `startedAfter=waiting stoodMs=1172`), on staging. Passes when, the Fire TV
  (Silk) playing file 5671 for 2 minutes from where it was: no "chose … ceiling a to b" step
  down while 20 s or more is loaded ahead (a held lowering reads `held at`, with what was loaded);
  and, where the quality does change between the top and a lower one (a later step down below 20 s,
  or a step up), the stall and seek reports show the sound's buffer reaching as far as the picture's
  after the change, no `startedAfter=waiting` follows it, and the sound plays on across it with no
  gap or blip heard. (`web/packages/player/src/abr.ts`, `link-estimate.ts`, `hls.ts`)
  **The lead's reading 2026-10-28 (staging's log):** as written it holds (no lowering with 20 s or
  more loaded; the sound's buffer reaches the picture's after each change; no `startedAfter=waiting`
  after 15:24). But at 15:33:05 file 5671 dropped from 9018 to 696 kb/s 2.3 s into play on an estimate of
  69 kb/s while its picture chunks had loaded at 14–18 Mb/s, and stayed there 75 s: most likely a
  chunk given up, counted as a sample of the few bytes that came over the time waited, which a
  harmonic mean cannot outvote for five chunks. A quality switch's note now says why the controller
  chose it and its samples (`why`, `linkSamples`), so the next one says; how a given-up chunk counts
  is the owner's to decide (D352).
  **Passed 2026-10-29 (the owner, staging):** file 5671 on the Fire TV held its quality through seeks, and dialogue boost on and off played on with no
  hang (on the receiver's own controls, reached after taking control back: the cast's remote has none yet, filed).
- [x] **VQ117** — the Throughput probe measures where the WebRTC path's ceiling is on the owner's
  devices (webrtc-throughput-2026-10-28.md: in Chrome and Firefox here, one connection carried
  25–30 Mb/s at a 50 ms round trip against 240 and more over HTTP, its window cut by the browser's
  own UDP socket overflowing; the Fire TV saw 15–30 Mb/s), on staging with Device tests on. Do: on
  the Fire TV (Silk) and on the Mac (Chrome, then Firefox), each reached through the discovery on
  WebRTC, open Device tests, then Throughput, type the core's LAN address (its LAN name over HTTPS
  as the discovery publishes it, such as `https://192-168-1-199.<core id>.<zone>:8443`), press
  Run and note the three rates. Passes when each device's core log has its `a throughput test ran`
  line with all three legs (or a leg's failure in words) and three `a throughput test's body was
  sent` lines, and the lead has read them: the transport and the relay alike near 15–30 Mb/s on the
  TV with the LAN name several times faster confirms the WebRTC path as the limit (the research's
  §4, fixes 1 and 2); the relay well below the transport puts it in the relay; all three alike puts
  it in the TV's link. (`web/apps/web/src/lab-throughput.tsx`,
  `internal/core/api/lab_throughput.go`)
  **Passed 2026-10-28 (the owner's runs, read by the lead from the core's log):** old Fire TV over WebRTC
  36 / 29 Mb/s (transport / relay), at the LAN name over HTTPS 190–224; Mac Firefox over WebRTC 106 / 102;
  Mac Chrome over WebRTC 23 / 18; Mac Safari at the LAN name over HTTPS 108 / 80. The LAN leg was run from
  the LAN page rather than typed. Only Chromium browsers are slow over WebRTC: the path, not the devices
  (research/webrtc-throughput-review-2026-10-28.md; the fixes in the plan's last sections).
- [ ] **VQ118** — the efficiency audit's cheap fixes make a Fire TV's playback lighter
  (web-client-efficiency-audit-2026-10-28.md, findings 1, 2 and 3), on staging. Do, before the
  batch is deployed and again after, the same way each time: (1) cast from the Mac to the Fire TV
  (Silk) a converted film (a ladder) from where it was left, three times, Watch Together off, and
  note from the core's log each cast's `a player dropped frames` lines in its first two minutes and
  its `a playback started playing` line's `playingAfterMs`; (2) on the Fire TV reached through the
  discovery on WebRTC, open a converted film's page, wait 15 s, press Play, three films. Passes when
  (1) the casts after drop fewer frames than those before (fewer `a player dropped frames` lines,
  or smaller counts on them) and start no later; and (2) each film's `a playback started playing`
  line after has no `preloadSteps`, and the core's log (the requests at debug) has none of the
  film's first chunks asked for twice, once on its page and again after Play, as before it was
  (the preload's ~10 s fetched on the film page and again by the Play page). Note
  `playingAfterMs` before and after for (2) too. (`web/apps/web/src/watching.ts`,
  `frame-timing.ts`, `tv-controls.css`, `status-tray.css`)
  **The lead's reading 2026-10-28 (staging's log):** (1) not met on the data: five casts after the
  batch dropped 38 frames in 6 lines against 31 in 6 before, and started no sooner; the frame
  sampling changed in the same batch, so the counts compare roughly. (2) only one film went from the
  TV's film page to Play, one that starts on its own picture and never preloads, so it cannot show
  the fix.
  **Closed, not walked (the owner, 2026-12-14):** it cannot be done as written, needing a measure
  from before a batch that shipped on 2026-10-28.
- [x] **VQ119** — file 5667 plays from its start and from a resumed point (staging,
  2026-10-28: file 5667 on the Mac in Firefox, its own 5.1 sound copied failed chunk 0 twice, "raw
  00000.mp4 holds 0 to 12267 ms of the run, not its chunk's 10176 to 12262 ms", and the film could not
  play, `cannot_convert`; its first keyframe is before its start, discarded, so its grid starts
  10.176 s in), on staging once deployed. Passes when, on the Mac (Firefox or Chrome), file 5667
  plays from its start with its sound, the tracks note naming its own 5.1 sound, for a
  minute with no error, and again from a point resumed past the half hour; and the core's log has no
  `runs of chunks failed at the same chunk again` for `5667/chunks-sound0-own`. The same for one
  other film of the shape (file 5691, or file 5697).
  (`internal/node/chunks/arguments.go`, `maker.go`, `listed.go`; `internal/core/chunks/offer.go`)
  **Passed 2026-10-28 (the lead, headless Firefox on Linux against staging, and the owner's Firefox
  on the Mac):** 5667 played a minute from its start and from 2000 s, and 5691 a minute from its
  start, each on its own 5.1 sound (`ladderQuality=picture ladderSound=sound0-own`, the tracks note
  "AAC 5.1 (original)"); the node made chunk 0 of each own sound from the grid's start (10176 ms for
  5667) and logged no `did not finish`, no `same chunk again` and no `cannot_convert`. On the owner's
  Mac, Firefox refused 5667's own (HEVC) picture (`bufferAppendNoProgress`) and the player fell back
  to 800p with the server's stereo, as designed; why the Mac's Firefox refused it is filed for the
  next batch.
- [ ] **VQ120** — the chunked player's link estimate of 2026-10-29 (D352's revision, P1–P6 of
  research/bandwidth-sampling-2026-10-29.md) holds a Fire TV's quality through a stuck chunk, and a
  start after a deploy rests on the link remembered before it, on staging once deployed. Do: (1) on
  the Fire TV (Silk) over WebRTC, play a converted film (file 5671, or another whose top is
  its own picture) for ten minutes, Watch Together off; (2) let the core restart (the deploy itself
  will do), then start a film on the Fire TV within the hour. Passes when (1) no `ceiling … to …`
  step lowers the quality on a chunk given up without progress (its note says `stuck`) while its
  estimate stays near what its other chunks measured, the given-up chunk's note naming its transport
  and connection, and no switch to the lowest quality follows one; and (2) the start's `a playback
  started` line has a non-zero `rememberedLinkKbps` with `rememberedLinkSamples` 2 (or less, if over
  an hour old) after the restart, and its seek/start note says `nextChunkLoadFrom` `remembered` or
  `confident`, not `none`. (`web/packages/player/src/link-estimate.ts`, `abr.ts`, `next-chunk.ts`;
  `internal/core/playback/speeds.go`, step 0063). Through the discovery's page (its loader
  repackaged with loader minor 3), a stuck chunk's note names `WebRTC connection N`, not `http`,
  on the Fire TV (`web/apps/web/src/client-main.tsx`, `client-reaches.ts`, `kept-path.ts`).
  **Walked 2026-12-14 (the lead's agent, the stick on staging, film 5671 at 720p, 12:31 to 12:41
  UTC), over HTTP only:** ten minutes played, 4 frames dropped, one `linkNotes` line ("step:
  started, ceiling 3 kept; confident 86617 kb/s"), no stuck chunk and none given up. The WebRTC part
  is open, the stick not having been put on that path, and so is the part that restarts the core.
- [ ] **VQ121** — how far ahead the chunked player loads (research/forward-buffer-2026-10-29.md P1,
  P2 and P6, accepted by the owner 2026-10-29): the Fire TV's real limit for a page's picture, and a
  step up shown within about 40 s, on staging once deployed. Do: (1) the report's T4: on the Fire
  TV (Silk, the AFTSSS), play a film whose top is its own picture at 9 Mb/s or more (file
  5671) for three minutes from its start, Watch Together off; then the same on the Chromecast
  receiver (`apps/cast-receiver`); (2) on the Mac in Chrome, play a converted film held below its
  top (DevTools' throttling at about 0.6 Mb/s for a minute), then lift the throttling and play on
  for three minutes. Passes when (1) the play reports' `linkNotes` in the core's log carry the
  device's `device memory … video buffer … assumed` line and a `loads ahead … by …` line at the
  top, and either no `buffer full on video` line, or, where one comes, its seconds behind and ahead
  at its rate give the device's limit (about 31 MB: Chromium's low-end limit, which a
  `deviceMemory` of 1 assumed rightly; about 157 MB: the ordinary one, so the 30 MiB assumed is too
  low and the player loads less than it could), no stall follows it, and the `loads ahead … by cut`
  after it stays in force; and (2) the Mac's notes have a `loads ahead 30.0 s … by below top` line
  while held low, and a `stepped up to N shown after M ms` line with M at most about 40 000 (the
  30 s loaded below the top and a chunk), against the minutes seen before. Also on the Fire TV, at
  the top of a film whose own sound is 5.1 (file 5671's): the `device memory` line says `sound … MB
  assumed`, a `loads ahead … by sound bytes` or `by sound floor` line follows the first chunk of
  sound, and a `buffer full on audio` line, if one still comes, gives the sound's own rate, so its
  seconds give the sound buffer's real limit (about 2 MB: Chromium's low-end; about 12.6 MB: the
  ordinary one). And a skip back on the Fire TV's remote, three times during the film, shows no
  main-thread stall over 1 s: no `main thread stalled` line in the notes, or, where one comes, the
  events it names before it say what froze the page, and the picture plays at its own speed after.
  (`web/packages/player/src/forward-buffer.ts`, `main-thread.ts`, `chunked.ts`, `hls.ts`,
  `step-up.ts`)
- [x] **VQ122** — On the Fire TV, cast a film to it from a phone so its receiver is in controlled
  mode, then hold OK on its remote for two seconds. Passes when the receiver stays controlled (the
  *Controlled from* line does not end the session, the phone still controls it), and OK pressed
  twice quickly afterwards still takes control back. Before this change every repeat of the held
  key counted as another press, and Android's first repeat comes 400–500 ms after the press, inside
  the 500 ms window (`design/research/starts-chunks-remote-2026-10-29.md` §3.3).
  (`web/apps/web/src/cast-receiver.tsx`, `input-commands.ts`)
  **Passed 2026-10-29 (the owner, staging):** a held OK kept the cast controlled, and OK twice
  quickly took it back. The first two runs failed: Silk sends a held OK as unmarked presses with no key up
  (idiosyncrasies.md).
- [x] **VQ123** — In Chrome on the Mac, through staging's discovery, open the home page, then in
  DevTools tick "Bypass for network" (Application → Service workers; untick it again at the end:
  Chrome keeps it ticked for every later session) and open a film you have not
  opened since the page loaded. Passes when, after about a second, the page says "This page could not
  load." with Reload, Copy what happened, and the line that developer tools may be bypassing the
  service worker, never a black page; Reload with the box unticked opens the film's page; and the
  core's log has a "page reported a failure" line naming the screen and the file. Then, with the box
  unticked, open the home page in a tab after staging's connectd was rebuilt since that Chrome's last
  visit, and open a film: its page opens. (`web/apps/web/src/screen-load.tsx`, `sw.ts`)
  **Passed 2026-10-29 (the owner, Chrome on the Mac):** the first load through the discovery after the
  deploy (13:55, over WebRTC) opened a film's page and player with no failed screen.
- [x] **VQ124** — On the owner's Android phone, signed in, join a Watch Together session as a guest
  from a host on another device, and have the host end it. Passes when the phone's page goes to the
  home page (not "This session is over. You can close this page.") with a note at its top, "The host
  ended the Watch Together session.", that the × closes, and that goes on its own once another screen
  is opened. Then the same on the Fire TV signed in as a guest: the host ends the session, the TV
  goes home with the note, and the remote's arrows reach its × and OK closes it. A guest joined by
  link alone, not signed in, still sees the page that says the session is over.
  (`web/apps/web/src/together-viewer.tsx`, `notice-note.tsx`)
  **Passed 2026-10-29 (the owner, staging):** the session ended by the host: the S23 and Firefox went Home with the note.
- [x] **VQ125** — In Chrome on the Mac, over WebRTC through staging's discovery (the core's log says
  `over=webrtc`), play a film; it covers both ways a throttled load stopped playback for good. First,
  the stuck chunk: in DevTools' Network panel set a slow preset until the film stalls, wait half a
  minute, and set throttling back to none. Passes when playback resumes by itself within a few
  seconds of unthrottling, with no reload, and the core's log shows the player's link notes "asked
  again for a chunk of …, time n in a row" (or "failed to load" with the carrying connection) during
  the stall. Second, the load that failed: set Offline and hold it until the film stalls or the
  player's loading fails, then set throttling back to none. Passes when the page shows no failure
  ("The film could not play: …") at any point, only its wait, playback resumes by itself within a few
  seconds of going back online, with no reload, and the core's log shows the link notes "loading
  stopped: networkError … ; status …; carried …; asking again in 8000 ms, time 1 in a row" (then
  16000 ms, time 2 …) while offline and "asked again to load from … s, the browser back online" as
  it comes back; no "the player failed" line, and any that appears for another cause names hls.js's
  error after the words. Then Offline held for two minutes: it resumes within about forty seconds, a
  silent connection replaced. (`web/packages/player/src/abr.ts`, `chunked.ts`,
  `web/packages/sdk/src/rtc-transport.ts`, `rtc-request.ts`)
  **Passed 2026-10-29 (the owner, staging):** a film alone, Wi-Fi off until it stalled, on: it resumed by itself.
- [x] **VQ126** — a follower unlocked catches up at once, on staging. With the S23 (Chrome) following
  a Watch Together session that another device leads and plays, lock the S23 for about 30 s and
  unlock it, pressing nothing. Passes when, within about 3 s of the unlock, the S23's film plays at
  the group's place, not paused where it was locked; and the core's log, for the S23's video device,
  says how its socket was found: a `shownAgain` line (`socket=alive`, its `roundTripMs`), or a
  `playerNoted kind=reconnected … why=shown` line, then `followerCaughtUp`, and no ~20 s of silence
  before a `why=silent` reconnect, as on 2026-10-29. If instead the S23 shows its sound button (a guest's
  Sound back, the host's Sound on) over a paused or muted film and a `playRefused` line says why (with its `page` activation), that
  is acceptable: its tap plays it at the group's place; say which of the two happened. Repeat once
  with the S23's Wi-Fi off during the lock (mobile data) to see the reconnect path.
  (`web/packages/sdk/src/together-connection.ts`, `together-follow.ts`, `together-sound.ts`)
  **Passed 2026-10-29 (the owner, staging):** the S23 follower, locked and unlocked, played on in step
  without a press.
- [x] **VQ127** — a tab left open across a deploy keeps its posters, on staging. In Chrome on the
  Mac, open a household through staging's discovery and leave the tab on the home page; deploy
  staging so that the discovery is rebuilt (a new `sw.js`); then reload the tab once, ordinarily.
  Passes when every poster shows after the reload, none 404 in the Network panel (their remote
  address is never Cloudflare's), and the core's log for that page has no `the service worker sent a
  media load to the network` or `could not load a media file` line. If the log has a
  `no service worker controls the page … reloading the page once` line, the page reloaded itself
  and must show its posters after it. (`web/apps/web/src/sw.ts`, `web/packages/sdk/src/rtc-media.ts`,
  `web/apps/web/src/loader-at-client-origin.tsx`)
  **Passed 2026-10-29 (the owner, staging):** shown by VQ137's run: a tab left open across a deploy loaded its film at once, no 404s.
- [x] **VQ128** — no one's stall holds a Watch Together group (D373), on staging. With the Mac's
  Chrome as the host, leading a session that plays, and the S23 (Chrome) and Firefox following,
  throttle the Mac's Chrome in DevTools' Network panel (a slow preset, or Offline) until its film
  stalls. Passes when: (1) within about 3 s of its stall the lead passes (the core's log says
  `leaderChanged … why=leaderGone goneBecause=stalled … stalledMs=…`), and the S23 and Firefox keep
  playing with no pause and no "Waiting for" (no `waitingFor` in the log); (2) unthrottled, the
  Mac's Chrome catches up to the group as a follower and takes the lead back once in step
  (`why=hostInStep`), and a `stallNotWaitedFor` line says its stall and how long it lasted; (3) a
  follower stalling (the S23 on a slow link, or throttled) pauses no one, its own
  `stallNotWaitedFor` line saying `isLeader=false`. (`internal/core/together/leader.go`,
  `group.go`; `web/packages/sdk/src/together-follow.ts`)
  **Passed 2026-10-29 (the owner, staging):** Chrome leading stalled (Wi-Fi off): the lead passed to the S23 after the grace, the others played on.
- [x] **VQ129** — only a device playing the film leads, a lone player's stall is waited for, and a
  leader recovered within its grace catches up forward (D374), on staging. (1) With the Mac's
  Chrome hosting a Watch Together session that plays, and the S23 (Chrome) following, cast from the
  Mac to the Fire TV. Passes when, from the cast on, no `leaderChanged` line names the Mac's Chrome
  video device as leader while the Fire TV plays: the Mac's lead passes as its Play page is left
  (`goneBecause=closed`, or `noFilm` with `passedOver=<its id>:noFilm`), and the Fire TV takes it as
  the host's player (`why=attached` or `why=hostInStep`); stop the cast and play on the Mac again to
  see it lead (`why=putOn` or `attached`). If the TV can be throttled (Silk's developer tools, or the
  router), a 1–2 s stall of it while the S23 plays makes the TV catch up, below. (2) The Mac's Chrome
  hosting and leading, the S23 following: force a brief stall of the Mac's film, a quality switch
  (DevTools' Network panel, Fast 4G for a moment and back) or 1–2 s Offline. Passes when the Mac's
  player catches up forward, a `stallNotWaitedFor … isLeader=true … catchesUp=true behindGroupMs=…`
  line then `leaderCaughtUp … offGroupMs=… catchingUpMs=…`, keeps the lead, and the S23 never jumps
  back (no `followerCaughtUp` on the S23 with a negative `behindMs` near it, no stretch seen twice).
  (3) Lock the S23 (its page hidden, it contends no more) and stall the Mac's film as in (2), longer
  than 3 s. Passes when the group waits for the Mac (`groupChanged state=waiting event=waitingFor`),
  the lead does not pass, and the film plays on from where it stalled once the Mac loads, nothing
  skipped. (`internal/core/together/leader.go`, `group.go`;
  `web/packages/sdk/src/together-follow.ts`, `together-leader.ts`;
  `web/apps/web/src/together-viewer.tsx`)
  **Passed 2026-10-29 (the owner, staging, (1)):** cast from Chrome (host) during Watch Together: at 22:56:30
  Chrome's player closed and the S23 led; 22:57:06 the TV took the lead as the host's (`hostInStep`); stopping the
  cast, the S23 led (22:57:40), then Chrome (22:57:47); Chrome never led while the TV played.
- [x] **VQ130** — a page's WebRTC connection comes back after the network does, in every browser, on
  staging. With the Mac's Chrome and Firefox both in one Watch Together session over WebRTC through
  staging's discovery (the core's log says `over=webrtc` for each), and the S23 a third member, play a
  film. (1) Turn the Mac's Wi-Fi off for a minute, then on. Passes when both Mac browsers make a new
  WebRTC connection within about 15 s of Wi-Fi returning (the core's log shows an `rtcapi` offer from
  each, and each reports "a WebRTC connection to the core is back after … ms with none; the last was
  taken as gone because …"), their session sockets reconnect (`playerNoted kind=reconnected`), and both
  catch up with the group, Firefox's Play page with no spinner left. (2) In Chrome alone, Wi-Fi off
  until its film stalls completely, then on: its film plays again from where it stalled, and within
  about 5 s of playing again it is back in step with the S23 (its `kind=reconnected` line comes within
  a few seconds of its "is back after" line, never tens of seconds later).
  (`web/packages/sdk/src/rtc-transport.ts`, `rtc-peer.ts`, `rtc-reopen.ts`, `rtc-connect.ts`,
  `together-connection.ts`;
  `web/apps/web/src/kept-path.ts`)
  **Passed 2026-10-29 (the owner, staging):** Mac Wi-Fi off ~1 min with Chrome and Firefox in the session: both reconnected within a second
  of each other at 19:09:50 once it returned (with VQ131's run).
- [x] **VQ131** — a Watch Together guest who was signed in before joining by the host's link reaches
  the server again after a lost connection, on staging. On the Mac, Firefox signed in as tester at the
  household through staging's discovery (the core's log says `over=webrtc` for it), and Chrome as the
  admin hosting a Watch Together session; the host makes a link, and Firefox opens it and joins
  (`someone joined by a link … name=tester isSignedIn=true`). Play a film. Turn the Mac's Wi-Fi off for
  a minute, then on. Passes when Firefox makes a new WebRTC connection within about 15 s of the Wi-Fi
  returning (its "a WebRTC connection to the core is back after … ms with none" line), its session
  socket reconnects and it catches up with the group, and connectd's log has no "the offer's proof
  does not hold" for the page and the core's none of `an offer's proof does not hold` from the join
  on. (`web/packages/sdk/src/discovery.ts`, `rtc-transport.ts`;
  `web/apps/web/src/discovery-gate.tsx`, `loader-at-client-origin.tsx`, `kept-path.ts`)
  **Passed 2026-10-29 (the owner, staging):** Wi-Fi off ~1 min with both Mac browsers in the session; Firefox
  (`back after 69261 ms`) and Chrome (`58049 ms`) reconnected within a second of each other once it
  returned; the session had paused as everyone had gone (D372 §7, the S23 locked).
- [x] **VQ132** — Show debug tools, and Watch Together's leader debug view, on staging. On the Mac's
  Chrome (signed in as the host) and the S23 (a signed-in guest), turn on Your account → Testing →
  Show debug tools; reload neither. (1) A film on its ladder shows "Play the original file" under the
  player on both; turned off, it is gone, and a person who never turned it on never sees it. (2) The
  host starts a Watch Together session from Chrome, the S23 joins and both play the film. Passes when
  the host's session page, under the people, and the S23's page, under who is here, list each device
  with the one leading marked "▶ leading" and the one the page is on "this device", and a line under
  them says the group's state, the leader by device id and name, why it leads (`putOn`, `attached`…)
  and this device's id, matching the core's `leaderChanged` lines. (3) Join from the Mac's Firefox
  too, as a second guest playing the film, and leave the host's Play page for the session's page, so
  a guest's device leads (the S23's, joined first, `leaderGone:…`). Lock the S23: the mark moves to
  Firefox's device on the host's page and Firefox's, the why saying `leaderGone:hidden`; unlocked,
  the S23 follows. (4) Turn Show debug tools off on one device: the view is gone there,
  and from the other device of the same person after its next read of who they are (a reload).
  (`internal/core/preferences`, `internal/core/api/session.go`, `internal/core/together/leader.go`;
  `web/apps/web/src/debug-tools.tsx`, `together-debug.tsx`, `app.tsx`)
  **Passed 2026-10-29 (the owner, staging):** Show debug tools turned on for admin and tester; the leader view marked the leader and this device,
  the marks moved as the lead passed, and turning it off hid the view (the owner).
- [x] **VQ133** — a Watch Together follower's page offline for a minute neither overflows its stack
  nor comes back a minute ahead, on staging. With the Mac's Chrome following in a Watch Together
  session over WebRTC through its client origin (the loader and the client of one build, the core's
  log saying `over=webrtc`) and the S23 leading, play a film; turn the Mac's Wi-Fi off until Chrome's
  film has stalled, about a minute, then on. Passes when (1) the core's log has no "Maximum call stack
  size exceeded" for Chrome, its link notes naming what carried each chunk that failed ("carried
  WebRTC connection …" or "over …", never an `internalException`), and (2) Chrome comes back within a
  few seconds of the S23's place, never more than a few seconds ahead of it: its
  `followerCaughtUp … why=catchUp` line says `groupAtMs`, `aheadForLoadMs`, `aimedBy` (`fill` or
  `lastLoad`, not `mostAhead` on a fast link), `lastLoadMs` and `loadsFaster`, and the
  `playerChanged` after it a `behindGroupMs` no more negative than `aheadForLoadMs`, which on staging's
  link is a few seconds, never a minute. (`web/packages/sdk/src/rtc-media.ts`,
  `together-load-speed.ts`, `together-follow.ts`; `internal/core/together/player_log.go`)
  **Passed 2026-10-29 (the owner, staging):** Chrome back from a minute's outage near the group, no stack overflow.
- [x] **VQ134** — a Watch Together session left with no player keeps its playing state (D375), on
  staging. On the Mac, Chrome hosting a session and Firefox a guest, both playing the film; the S23
  in it too, then locked. (1) Turn the Mac's Wi-Fi off for about a minute, then on. Passes when the
  core's log has `groupChanged state=paused event=everyoneLeft … heldPlaying=true` as the last of
  them went, and as the first came back `groupChanged state=waiting event=resumedOnReturn` at the same
  `positionMs`, then `state=playing event=leaderPlays`; both browsers play the film on from about
  where it held, no one pressing Play. (2) Again, with the host having paused first. Passes
  when the log says `heldPlaying=false`, and both come back to the film paused where it was, until
  someone presses Play. (`internal/core/together/leader.go`, `group.go`;
  `web/packages/sdk/src/together.ts`, `web/apps/web/src/together-events.ts`)
  **Passed 2026-10-29 (the owner, staging):** held and played on with no press; the owner then asked that
  a returning leader's own position win (D376, built separately).
- [x] **VQ135** — a film's playback through a minute's outage neither restarts from the start nor
  condemns its top quality, on staging. With the Mac's Chrome playing a film alone at its top quality
  (the core's log saying the top level for it), turn the Mac's Wi-Fi off for about a minute, past
  where the film stalls, then on. Passes when (1) the film plays on from where it stood, never from
  0:00, the link notes' `asked again to load from` line, if any, giving that place; (2) the core's
  log has no unplayable quality for the playback, its link notes saying instead `quality <n> not
  judged unplayable, its loads not arriving` or `too little loaded ahead`; and (3) within a few
  minutes it climbs back to its top quality. (`web/packages/player/src/abr-video.ts`, `abr.ts`,
  `resume-position.ts`, `load-again.ts`)
  **Passed 2026-10-29 (the owner, staging):** the outage neither restarted the film nor dropped its top quality.
- [x] **VQ136** — a signed-in guest whose session the server lost goes home, on staging. On the Mac,
  signed in, join a Watch Together session as a guest from the S23 hosting it, and leave the guest's
  page on the session; restart staging's core. Passes when the Mac's page goes to the home page with
  the note "The Watch Together session is over." or "The Watch Together session is no longer
  there." at its top, never "This address has no invitation in it.", and the tray shows no Watch
  Together session; the S23's Watch Together page says "That session is over." with Start a session,
  no error. A guest joined by link alone, not signed in, whose page is reloaded after the restart, is
  told the session is over, not that the address has no invitation.
  (`web/apps/web/src/together-viewer.tsx`, `together-storage.ts`)
  **Passed 2026-10-29 (the owner, staging, core restarted 21:04:25):** Firefox (tester) went Home with "The
  Watch Together session is over."; Chrome (admin, host) played on alone, its Watch Together sign white.
- [x] **VQ137** — a page open across a deploy loads a screen it had not opened, on staging. On the
  Mac, in Chrome through staging's discovery, open the home page, and open no film's page; deploy
  staging with a client change, so its screens' files are renamed; then open a film's page. Passes
  when the page reloads once by itself and shows the film's page, at the film's address, never "This
  page could not load."; and the core's log has a "page reported a failure" line saying "the page
  reloaded for a newer client, once", naming the title screen and its file.
  (`web/apps/web/src/newer-client.ts`, `screen-load.tsx`)
  **Passed 2026-10-29 (the owner, staging, deploy 21:59):** a tab on Home across the deploy opened a
  film at once (22:00:11, playing in 298 ms), no error page. The run before (21:14) took ~1 min on
  "Loading..." with nothing in the log to say why; an earlier commit now reports a slow screen or start.
- [x] **VQ138** — a Watch Together host's Play page left for another site and come back by Back
  attaches its player, on staging. On the Mac, Chrome hosting a session on its Play page, Firefox and
  the S23 guests, the film playing. In Chrome go to google.com, then press Back. Passes when Chrome
  plays the film within a few seconds, in step with the others, and the core's log has a `role=video`
  device connecting for the host's member after its `a playback started … cause=playPage`; never
  "Loading…" for good. If its playback's answer was lost over WebRTC, the core's log has the page's
  `a request failed … nothing came for /api/v1/playback` and a second `a playback started`, then the
  `role=video` device. (`web/packages/sdk/src/rtc-request.ts`, `web/apps/web/src/play.tsx`,
  `reopen.ts`)
  **Passed 2026-10-29 (the owner, staging):** the host's Play page, away to google.com and Back, attached and played in step.
- [x] **VQ139** — who leads a Watch Together session, and from where (D377), on staging. On the Mac,
  Chrome hosting a session and Firefox a guest, the S23 a guest too, all playing the film. (1) Close
  the host's Chrome tab while it leads. Passes when the lead passes to the guest whose run started
  first, the core's `leaderChanged … why=leaderGone` line saying `positionFrom=core`, and no one's film
  jumps. (2) Lock the S23, then unlock it: the log has its `runEnded why=hidden` and, as it plays
  again, a new `runStarted`; it is now behind Firefox in line. (3) With the S23 locked, turn the Mac's
  Wi-Fi off for about a minute, then on. Passes when the log has `groupChanged … event=everyoneLeft …
  heldPlaying=true`, then, as the first browser comes back, `leaderChanged … why=noneLed …
  positionFrom=leader` with that browser's own `positionMs` and `groupChanged state=waiting
  event=resumedOnReturn` at it: the browser plays on from where it stood, never sought back to where
  the group was held, and the other takes its position. (4) Reopen the host's page with everyone else
  gone: its `leaderChanged` says `positionFrom=core`, and it plays from where the group was held.
  (5) Reopen Chrome's page while Firefox leads: Chrome takes Firefox's position, then the lead in step
  (`why=hostInStep`), no one's film jumping. (`internal/core/together/leader.go`,
  `web/packages/sdk/src/together-follow.ts`, `together-roster.ts`)
  **Passed 2026-10-29 (the owner, staging):** handover moved no one; the host took the lead back in step; with no one left, the first back resumed from its own place, and a pause stayed. Firefox took ~45 s to recover after the outage (Chrome quicker): filed for the next batch.
- [x] **VQ140** — On the Fire TV (Silk), playing a film on its own Play page with its controls shown
  (out of full screen), move down with the remote onto the scrub bar and press Down again. Passes when
  the film stays where it was (no step back a second at each Down) and focus stays on the scrub bar or
  moves below it. Before this change Down at the bottom of the controls fell to the browser, which steps
  a focused slider's value (the owner, staging, 2026-10-29). (`web/apps/web/src/input-commands.ts`)
  **Passed 2026-10-29 (the owner, staging):** Down from the Fire TV's scrub bar left the film where it was.
- [x] **VQ141** — a leading player never drops to the group's common quality at its own jump, on
  staging. Cast file 5671 from the Mac to the Fire TV and let it reach the film's own picture
  (the core's log: `qualitySwitched qualityKbps=9018`); seek with the remote a few times. Passes when
  no `qualitySwitched … why="its group's: the common quality after its group jumped"` line comes from
  the receiver (on 2026-10-29 one took it from 9018 to 1896 kb/s on a link of 18451 kb/s).
  (`web/packages/sdk/src/together-player-events.ts`, `together-follow.ts`)
  **Passed 2026-10-29 (the owner, staging):** file 5671 cast to the Fire TV held 9018 kb/s through six seeks of the remote; no common-quality step.
- [x] **VQ142** — a cast while Watch Together is hosted plays on the TV, and a device receiving a
  cast is no other device's target (D386 §1), on staging. (1) Host a Watch Together session from one
  admin device (the S23's Firefox) with a guest in it; from Chrome on the Mac, with nothing playing,
  cast to the Fire TV (Use on the TV), then play a film on Chrome. Passes when it plays on the TV,
  Chrome's Cast sign stays blue and its Play page shows the remote. (2) While the TV receives the
  S23's cast, Chrome's Cast dialog shows the TV unavailable ("Showing another cast"), its button
  disabled; a cast to it is refused with the message "Fire TV is showing another cast" (raced: open
  Chrome's dialog before the S23 casts); once the S23 stops casting, Chrome may cast to it. Before
  D386 Chrome's cast took the TV over (`replaced=1` in the core's log).
  (`internal/core/live/registry.go`, `web/apps/web/src/cast-to.tsx`)
- [x] **VQ170** — a Watch Together Play page navigated away gives up the lead at once, on staging.
  On the Mac, Chrome hosting a session on its Play page, Firefox a guest, the film playing, Chrome
  leading. In Chrome go to google.com. Passes when the core's log has Chrome's video device detached
  closed (`goneBecause=closed`, not `silent`) within a second or two and Firefox's `leaderChanged`
  right after it, not 45 s later; then press Back: Chrome's page connects again at once (its note
  `kind=reconnected … why=left`), catches up and takes the lead back in step (`why=hostInStep`). On
  the S23, a guest's Play page sent to another site and back the same way. Its live connection too:
  the core's log has the page's live device leaving and coming back.
  (`web/packages/sdk/src/together-connection.ts`, `live-connection.ts`, `shown-page.ts`)
- [x] **VQ171** — a phone's live connection is checked at once as its page is shown again, on
  staging. On the S23 (Chrome), signed in on any page, lock the phone for 35 s or more, then unlock it.
  Passes when the core's log has its live device connected again (or its socket answering) within a
  couple of seconds of the unlock, not the 20 s it took on 2026-10-29 (VQ126's run), and a cast to the
  S23 from the Mac right after the unlock finds it among the devices. (`web/packages/sdk/src/live-connection.ts`,
  `shown-check.ts`, `shown-page.ts`)
- [x] **VQ172** — a Watch Together guest away from the session's page (D372 §9–§10), on staging.
  (1) Signed in as tester on the Mac's Firefox, join Chrome's session by a link. Passes when the guest's
  page has the banner: the tray (Cast and Watch Together's blue sign), the menu with Your account
  (Show debug tools reachable there, and a cast from the tray, unblocking VQ103). (2) With a film
  playing for the group, go home in Firefox and play another film: it plays for Firefox alone, the
  host's page lists tester ", away" and Chrome's "Here:" says "tester (away)"; press the tray's Watch
  Together sign: Firefox is back on the session's page, catches up to the shared film and plays in
  step. (3) A guest by link alone (the S23's Chrome, not signed in): close the tab, open the same link
  again in that browser: back as the same member, no join asked; open it in another browser (Samsung
  Internet): the link is refused. (`web/apps/web/src/app.tsx`, `together-viewer.tsx`,
  `together-viewer-tap.tsx`, `together-people.tsx`, `together-news.tsx`)
- [x] **VQ160** — no local-network note on a Fire TV, on staging. On the Fire TV (Silk), clear the
  site's data (so a dismissal of the note is forgotten), open staging and reload it twice. Passes
  when "Your browser is asking to reach devices on your network" never shows, and the page reaches
  the server as before; on the Mac's Chrome, with the site's local-network permission reset, the note
  still shows while Chrome's prompt is up. Before this change the note showed on the Fire TV, where
  Silk asks nothing (the owner, 2026-10-28). (`web/apps/web/src/local-network-note.ts`)
- [x] **VQ161** — a title's and a series' rarely used actions under a vertical "…", on staging.
  (1) On the Mac's Chrome as admin, a film's page: Play is its first button, then Mark as watched and
  the "…"; the page shows no "Identified incorrectly", "Rescan this" or "Report filed wrongly" of its
  own. The "…" opens a list with "Identified incorrectly", which opens one dialog in the list's place
  (no list left behind it) offering Rescan, Enter manually and Report this; one click outside it is
  back on the page. (2) A series with more than one ordering (as tester): its "…" holds Order, whose
  dialog changes the ordering and closes. (3) On the Fire TV (Silk), the same film page by the
  remote: arrows reach the "…", OK opens it on "Identified incorrectly", OK opens its dialog, the
  arrows reach Enter manually and the works it finds, and Back closes it with focus on the "…".
  (`web/apps/web/src/more-actions.tsx`, `match-correction.tsx`, `modal-dialog.tsx`)
- [x] **VQ174** — a page says when developer tools bypass its service worker, on staging's client
  origin in Chrome on the Mac. (1) Open the home page with DevTools open and the posters shown; tick
  Application → Service workers → "Bypass for network" **without reloading**, then go to All Series:
  passes when the page shows "Developer tools are bypassing the service worker; media won't load"
  above the screen and the core's log has one client report saying "developer tools bypass the page's
  service worker". (2) Reload with the box still ticked: the client cannot load, and the loader's page
  says so with a line to untick "Bypass for network", then reload. (3) **Untick the box** (it stays
  ticked across DevTools sessions, agent-failures A51) and reload: the line is gone and the posters
  load. A reload with the box ticked never reaches the client, so the note shows only for a box ticked
  after the page loaded (the owner, 2026-10-30). (`web/apps/web/src/worker-bypassed-note.tsx`,
  `loader-client-failed.tsx`, `poster.tsx`)
- [x] **VQ175** — a cast's remote works the receiver's sound, on staging: cast a film with more than
  one audio track and a 5.1 track (so it has a boosted mix) from Chrome on the Mac to the Fire TV, Use
  on the TV. Passes when the casting page shows Dialogue boost, Level loudness and the Audio menu as
  the TV has them, and each change made there is heard on the TV within a couple of seconds (the boost
  and levelling at once; another track after the film is asked for again from where it stood), the
  remote's controls then showing what the TV says; the TV stays controlled throughout. While
  controlled the TV's own controls are play/pause, the scrubber and full screen alone (its sound
  controls hidden, cast-receiver.tsx); Back there leaves controlled mode, the film playing on, and
  its own controls then show the same sound choices (corrected after the owner's run, 2026-10-30).
  (`web/apps/web/src/sound-panel.ts`,
  `internal/core/together/hub.go`)
- [x] **VQ176** — a film starts on the quality it plays, on the Fire TV (Silk), staging: play a film
  whose ladder has nothing between 2.5 and 12.2 Mb/s, then another film, from their start, on the Fire TV alone (no cast). Passes when neither
  shows black frames as it begins, and the core's log has no quality switch within the first seconds
  of either: its first `qualitySwitched` names the rung its first chunk was of (the 12.2 Mb/s rung for
  the first on a link remembered near 12 Mb/s), why "first by the remembered link". Before D381 both showed
  2–3 black frames as a low first rung switched to the top at play (the owner, 2026-10-28).
  (`web/packages/player/src/abr-ceiling.ts`)
- [x] **VQ177** — the debug link caps and drops the tab's connection, on staging's client origin (over
  WebRTC) in Chrome on the Mac, Show debug tools on. (1) Play a film on its ladder and choose a cap of
  1 Mb/s under the player: passes when "Throttled to 1 Mb/s" shows above the screen, the player steps
  down within a minute to a quality within 1 Mb/s, and the core's log has its link estimate near
  1000 kb/s; set No cap and the badge goes and it climbs back. (2) Choose "Drop the connection for 30
  s": passes when the page counts down, the core's log shows the tab's live and Watch Together
  sockets closed and not back for 30 s, the film plays on what it had loaded and waits after, and
  within a few seconds of the end the sockets are back and the film plays on, with nothing reloaded.
  (`web/apps/web/src/link-debug.ts`, `web/packages/player/src/link-shaping.ts`)
- [x] **VQ180** — a series' seasons as a row of posters (D379), on staging. (1) On the Mac's Chrome,
  a series of several seasons with specials (or any with a season 0): above the episodes a
  row of season posters, the specials last, the season shown marked; no season choice box. Each
  season shows its still in its poster's place, or the series' poster where it has none. Choosing a
  poster shows that season's episodes below; the browser's Back then leaves the series, not the
  season. Open an episode of season 2 and come back: season 2 is shown with that episode focused.
  (2) On the Fire TV (Silk), by the remote: Down reaches the row, Left and Right move along it (the row
  scrolling sideways where it is wider than the screen), OK shows the season, and Down from the row
  lands on the season's first episode, not on its Mark as watched. (`web/apps/web/src/series.tsx`)
- [x] **VQ181** — the banner's Libraries icon as a menu of the person's libraries, on staging.
  (1) On the Mac's Chrome as admin (several libraries): the Libraries icon opens a list of the
  libraries by name, "All libraries" last, the one shown marked; choosing one opens its page, whose
  top has no library chooser (its view and sort choosers stay) and names the library. As tester, with
  access to one library only (or a household of one library), the icon goes straight to its page, no
  menu. (2) On the Fire TV (Silk), by the remote: OK on the icon opens the menu from its top; Down
  walks the libraries, the list scrolling within its height where they are more than the screen
  holds; Back closes it, as do Left and Right, focus back on the icon, the page unchanged.
  (`web/apps/web/src/app-shell.tsx`, `library-browse.tsx`)
- [x] **VQ185** — a series' seasons show their real posters (D379 §1), on staging after its deploy,
  which migrates to step 0064. (1) Before deploying, note a TMDB series already matched on staging
  (any with several seasons and specials), whose season cards show stills. Deploy and
  wait for the library's next pass (the start's sweep, or Scan library): the core's log shows
  make_artwork_sizes jobs for the series, and no fetch of its TMDB record (the season posters come
  from the record stored). Passes when its page's season cards show each season's own poster, the
  specials' too where TMDB has one, and the series' head and its card in Series still show the
  series' own poster, not a season's. (2) `sqlite3 persistent.db "SELECT season_number, source_ref
  FROM artwork WHERE item_id = <series id> AND removed_at IS NULL"` lists one row per season with a
  poster, and one with NULL, the series' own. (`internal/core/artwork/images.go`,
  `internal/core/library/art.go`)
- [x] **VQ186** — a season with no poster of its own, on staging. On the Mac's Chrome, a series
  whose TMDB record has a season with no poster (a new season, or a series TMDB lacks posters for) or
  one in a library that does not follow TMDB: passes when that season's card shows its first
  episode's still in its poster's place with no "No poster" caption, a season with neither its own
  poster nor a still shows the series' poster, and "No poster" shows only on a card with none of
  these. Then choose a DVD order on a series that has one: its discs show stills or the series'
  poster, never an aired season's poster. (`web/apps/web/src/series.tsx`, `poster.tsx`)
- [x] **VQ187** — the Fire TV keeps its quality through a chunk the page was too busy to read
  (D382), on staging: play file 5664 from its middle on the Fire TV alone; passes when it plays on
  its top or next rung throughout the first minute, and the core's log shows any give-up excused as
  stuck or busy, never `level 0`; each step as `step:` in its link notes.
  (`web/packages/player/src/abr-ceiling.ts`, `first-piece.ts`, `abr-busy.ts`, `chunked.ts`)
- [x] **VQ188** — a Watch Together host's Play page never dead-ends on a playback answer lost over
  WebRTC, on staging. On the Mac, Chrome hosting a Watch Together session on its Play page: open the
  Watch Together page, then go back to the film by its button, ten times. Passes when it plays each
  time within a few seconds, never "The server could not be reached", and any lost answer shows in
  the core's log as a retried request: the page's `a page reported a failure … SilentRequestError:
  nothing came for /api/v1/playback` (or the playback report's `nothing came for 40000 ms on stream
  <n>`), a second `a playback started` after it, and the core's `rtcapi: a response's channel stayed
  open long after the core's last byte for it … stream=<n>`, whose `bufferedAtClose`,
  `isHandedOverWhole` and `streamClosedBeforeMs` say where its bytes stopped: copy that line into
  the result. Needs a staging connect rebuilt from this commit, as its loader carries the client's
  requests. (`web/packages/sdk/src/rtc-request.ts`, `web/apps/web/src/reopen.ts`,
  `internal/core/rtcapi/answer_watch.go`)
- [x] **VQ189** — Back or Forward never starts a film, and a receiver with no controller goes to the
  film's page (D383), on staging, on the Fire TV (Silk). (1) Play film A, go home, play film B, then
  press the remote's Back twice: passes when each Back lands on a title's page (B's, then A's or the
  page before it), Play first, and no film starts (the core's log shows no `a playback started` for
  either). (2) Cast a film from the Mac's Chrome to the TV, press Use on the TV, then reload the TV's
  page (or redeploy staging): passes when the TV goes to the film's page within a few seconds, not a
  Play page playing with no controller; Back from it never starts the film.
  (`web/apps/web/src/navigation.ts`, `play-up.tsx`, `live.tsx`, `cast-receiver.tsx`)
- [x] **VQ190** — a cast that ends sends its receiver home, and the page cast from stays where it is
  (D384, D385), on staging. (1) The Fire TV receiving a cast from the Mac's Chrome, Use pressed on the
  TV with one OK: passes when the cast holds, never taken back by the OK that said Use (the core's log
  shows no `a cast ended … reason=takenBack` after the `a receiver said Use`); Stop casting on Chrome
  sends the TV to its home page; in a second cast, Back on the TV ends the cast: the TV goes home, and
  Chrome plays the film itself from where the TV stood, no "Play here from" offer; in a third, paused
  on the TV first, Chrome's film waits paused there. (2) The S23, a Watch Together guest on the group's film: Cast from the tray,
  choose the Fire TV: passes when the S23 stays on its page of the group's film, its video's area
  saying "Playing on Fire TV" with the group's controls; Stop casting plays the film on the S23
  again on that page, the TV going home. (3) The Mac's Chrome, a solo Play page: cast to the Fire
  TV and stop: passes when Chrome stays on its Play page throughout, the film playing there again
  from the TV's position. (4) Watch Together's sign opens a dialog over whatever page is shown;
  "Back to the film" goes to the Play page of the group's film; leaving it and coming back never
  shows a separate session page. (5) End the Watch Together session from its dialog: passes when the
  dialog closes and does not open again. (6) With a cast playing on the Fire TV, unplug its network
  (or turn its Wi-Fi off): passes when, within about three minutes (the core notices the TV silent
  after up to 45 s, then waits `ReceiverGoneAfter`'s two minutes, D364 §6), Chrome plays the film
  itself from about where the TV was, and the TV, once back on its network, is on its home page.
  (`web/apps/web/src/navigation.ts`, `cast-receiver.tsx`, `cast-remote.tsx`, `live.tsx`, `play.tsx`,
  `status-tray.tsx`, `watch-together.tsx`)
- [x] **VQ191** — a jump in Watch Together plays, on staging. A Watch Together session on a film,
  the S23's guest casting to the Fire TV, which leads, and the Mac's Chrome as host: from Chrome,
  jump far ahead into film not made yet. Passes when every player plays from there within a few
  seconds, and the core's log has a `queued a run of chunks` whose `firstChunk` is the chunk each
  player asked for after the jump (`waited for a chunk not made yet … isSought=true`), with no
  `planned no run of chunks: no player wants one from there` repeating for it. Repeat it a few
  times, as the jump that hung landed exactly on a chunk's start.
  (`internal/core/playback/interest.go`)
  **Passed 2026-10-30 (the owner, staging), without a cast:** far jumps, playing and paused, both devices played from the new point each time; the cast-led case follows VQ193's fix.
- [x] **VQ192** — a Watch Together session ended under a signed-in guest's film sends them home,
  and the cast remote brings a film back by Stop casting alone (D372 §9–§10, D384 §2, D388), on
  staging. (1) The Mac's Chrome hosts a session on a film; the S23, signed in, joins by its link and
  plays the group's film on its Play page; the host ends the session from its dialog: passes when
  the S23's film stops and its page goes home, in the shell (the top bar shown), with the
  session-ended notice, and reloading the S23 then shows its home page, no film starting (the core's
  log shows no `a playback started … deviceId=<the S23's>` after `the host ended the session`). Run
  it twice: once with the S23 signed in as a person of its own (tester2), once as the host's own person
  (admin) on its second device. (2) Cast a film from the Mac's Chrome to the Fire TV: passes when
  the remote on the Play page offers Stop casting and no "Play on this device instead", and Stop
  casting sends the TV home and plays the film on Chrome from where the TV stood.
  (`web/apps/web/src/together-guest-play.tsx`, `cast-remote.tsx`)
  **Passed 2026-10-30 (the owner, staging), part (1):** the S23 as tester2 and as admin went home, told, and stayed home on reload; part (2) (Stop casting alone) is checked with VQ193.
- [x] **VQ193** — a Watch Together guest who joins lands on the group's film, and a guest's cast
  follows the group (D364 §11, D371 §4, D384 §2), on staging. (1) The Mac's Chrome starts a session
  with nothing on; the S23, signed in, joins by its link: passes when the S23 shows its own page
  saying it waits for the host to start a film, with no Watch Together dialog open; Chrome starts a
  film: the S23 moves to that film's Play page and plays it in step. Chrome puts on another film:
  the S23 follows to its Play page. Repeat with a session already playing a film: the S23's join
  lands straight on that film's Play page. Repeat once with a private window, not signed in (a guest
  by link alone): its page waits, saying so, and plays each film as it starts. (2) The S23 on the
  group's film casts to the Fire TV from the tray: passes when the TV plays the group's film in step
  with Chrome (the core's log shows the TV's `a device connected sessionId=<the session's>
  … role=video`, not a session of the cast's own, and, for an S23 of a person of its own, no `the
  session's leader changed` naming the TV), the S23's page says "Playing on Fire TV" with the group's controls; pause, play and a jump
  from the S23 and from Chrome each move the TV with the group; Stop casting sends the TV home and
  the S23 plays the film again on its page. Run (2) twice: once with the S23 signed in as a person of
  its own (tester2), once as the host's own person (admin). (3) With the S23 casting the group's film to
  the Fire TV, end the session from Chrome's dialog: passes when the S23 goes home, told; the TV goes
  home; and Chrome, the host, goes home too, with no notice; the core's log has `cast: a cast ended …
  reason=sessionEnded` for it (D389 §1).
  (`web/apps/web/src/together-viewer.tsx`, `cast-dialog.tsx`, `internal/core/together/cast.go`,
  `internal/core/assembly/assembly.go`, `together-session-end.ts`)
- [ ] **VQ194** — the first visit after a deploy says nothing of developer tools: after
  the next the production NAS deploy, open the production page in Firefox on the Mac (the owner's, where it was
  seen on 2026-10-31) without reloading first, DevTools closed. Passes when no "Developer tools are
  bypassing the service worker" line shows, or one shows for a moment and goes as the new worker
  takes over, and posters load. With DevTools' "Bypass for network" ticked and the page reloaded,
  the line shows (the note still works). (`web/apps/web/src/worker-bypassed-note.tsx`)
  **Failed 2026-10-31 (the owner, production):** the line still showed after the deploy, and went at
  a reload: nothing asks the browser to update its worker, so a tab loaded while connectd restarted
  kept the old one (agent-failures A53). The fix, `registration.update()` before the note speaks, is
  next batch's; this item is checked again with it.
  **Built (11-01 batch):** a probe the network answers first asks `registration.update()`; a newer
  worker on its way is no bypass, and the note asks again as it takes over. Check again as above,
  after the deploy that carries it, in a tab left open across the deploy.
- [ ] **VQ195** — an admin sees a security update's banner on a real deployment
  (security-updates.md Part B): on staging, give the discovery a release record naming the core's
  version as needing a fix (`go run ./cmd/release-record --record <file> --version <newer tag>
  --digest sha256:<64 hex> --security "a test fix"` after a first run for the core's own tag), and
  restart the core. Passes when, signed in as the admin on the Mac's Chrome, every page shows "A
  security update is available (<tag>): a test fix." with the command and Update now leading to How
  to update; Snooze for a day hides it and a reload keeps it hidden; signed in as tester on Firefox,
  no banner shows; the settings page's Updates row names the newer version. Needs the paid
  service's `POST /release` (or Orpheum's own discovery) to serve the record, which the connect
  repository owes. (`web/apps/web/src/security-update-note.tsx`, `internal/core/discovery/release.go`)
  **Not walked, 2026-12-14:** it needs a release record served by the discovery naming the
  core's own tag, and staging runs an untagged build.
- [ ] **VQ196** — a GPU encodes under the node's read-only root (noexec step 1): deploy the next
  image to the production NAS (Quick Sync) and run `deploy/hwtest/hwtest.sh <image> --expect h264_qsv` on the
  amd box (`--expect h264_vaapi`). Passes when each run plays all its films with the expected
  encoder, the node's log has no "read-only file system" line, and `docker compose exec orpheum-node
  cat /proc/mounts` shows `/` `ro` and `/tmp` `noexec`. The sandbox has no GPU, so only software
  encoding was tried there. (`internal/deployment/templates/compose*.yaml`)
- [ ] **VQ197** — Firefox's page is back soon after the network, with no `online` event to tell it,
  on staging. On the Mac, Firefox over WebRTC through staging's discovery (the core's log says
  `over=webrtc` for it), playing a film. Turn the Wi-Fi off for about 20 s, then on. Passes when the
  page is back within about 5 s of the Wi-Fi returning: its "a WebRTC connection to the core is back
  after … ms with none" line comes within about 5 s of the Wi-Fi coming back, its tries' last failure
  naming "the offer reached no server", and the film plays on (its `kind=reconnected` line within a
  few seconds of it). Before this change Firefox came back about 45 s after the Wi-Fi (VQ139's run,
  2026-10-29). (`web/packages/sdk/src/rtc-transport.ts`, `rtc-reopen.ts`, `discovery.ts`)
- [ ] **VQ198** — a page's freeze is told to the core's log on any screen, on staging. On the Mac's
  Chrome, on a series' page with no film playing, open DevTools' console and run
  `setTimeout(() => { const t = Date.now(); while (Date.now() - t < 2000) {} }, 0)` (a loop typed
  straight into the console is no long task to Chrome: idiosyncrasies.md, the owner's run of
  2026-11-01). Passes when the core's log has, from
  that page, `the page froze 2.0 s (long task) on screen=series-page filmPlaying=false hidden=false`
  (a few tenths more is fine); run it three times within five seconds: one more line comes about five
  seconds after the first, saying `1 more since`. Then on the Fire TV, the next time its focus seems
  stuck, the log says whether its page froze and on which screen.
  **The Mac part passed (the owner, the production NAS, Chrome 156, 2026-11-01):** the core logged the freeze at
  13:39:30 and 13:39:37, then `1 more since, the longest 2.0 s` at 13:39:42, five seconds after; and
  again on staging (19:36:10, then `2 more since` at 19:36:14). The Fire TV part is still owed.
  (`web/apps/web/src/page-freezes.ts`, `client-main.tsx`; `web/packages/player/src/main-thread.ts`)
  **Seen again, 2026-12-14 (the lead's agent, headless Chrome 153 on staging, /series/325):** the
  core logged `the page froze 2.0 s (long animation frame: longest script user-callback
  TimerHandler:setTimeout 1999 ms) on screen=series-page filmPlaying=false hidden=false` at
  12:17:54 and 12:18:08, then the same with `1 more since, the longest 2.0 s` at 12:18:13, five
  seconds after. The words are "long animation frame" now, not "long task". On the stick (device
  1177, /films, 12:20:40) the log has `the page froze 1.0 s (long animation frame …
  #document.onkeydown…)` during a walk's key presses: the line the Fire TV part asks for, though
  not at a time its focus seemed stuck to a person.
- [x] **VQ199** — OK on a sign-in's checkbox ticks it and signs nothing in, on a Fire TV, on staging
  (the owner, 2026-10-30, VQ160's run: "As soon as I select the checkbox, it acts as though I'd
  pressed the log in button"). On the Fire TV (Silk), signed out, at the discovery's sign-in: fill in
  the realm, name and password by the remote, arrow to "This is my own device: remember my realm" and
  press OK. Passes when the box ticks and the page stays on the sign-in; OK again unticks it; then OK
  on Sign in signs in. Hold OK on the box for a second too: it ticks once, and nothing is submitted.
  Signed in after, the core's log has a debug line `a page noted … a form's OK on a checkbox input`
  for each OK pressed in the core's own sign-in, if one was used (the discovery's sign-in, at the
  discovery's origin, can tell only its console). (`web/apps/web/src/form-ok.ts`, `loader-main.tsx`,
  `input-commands.ts`)
  **Passed 2026-11-02 (agent, staging, the Fire TV in Silk 138 by adb):** at the discovery's sign-in
  on orpheum.dev, the realm remembered and the box ticked: OK on the box unticked it and ticked it
  again, the page staying; held OK ticked it once and submitted nothing; OK on Sign in signed in as
  lead-tests. The core's own sign-in was not used, so no debug line was looked for.
- [ ] **VQ200** — signing out lands on the discovery's sign-in however the household was reached, on
  staging (the owner, 2026-10-30: the Fire TV went to the discovery's sign-in, the S23 to the core's).
  (1) On the S23 (Chrome), the household reached by a link (your own link, or a fresh sign-in by a
  link), signed in: the menu's Sign out asks "Sign out of this device?"; Cancel keeps you in; Sign out
  goes to the discovery's sign-in, with no core sign-in drawn on the way. (2) The same on the Fire TV,
  by remote: the question takes focus, Back cancels it, OK on Sign out signs out to the discovery's
  sign-in. (`web/apps/web/src/app-shell.tsx`, `loader-at-client-origin.tsx`, `app.tsx`)
  **Run 2026-11-02 (agent, staging, Fire TV in Silk by adb as lead-tests):** (2)'s question took
  focus on Sign out and Back cancelled it, focus back on Menu; but OK on Sign out stayed on "Signed
  out. Taking you to sign in…" for good, as did Chrome 156 on the desktop. The question's held entry
  was stepped off after the page began to leave, which cancelled the leaving (idiosyncrasies.md).
  Fixed by the sign-out waiting for held entries to go (`signed-out-watch.ts`'s
  `signingOutWithNoneHeld`); (1) and (2) to run again on the fix.
  **Run on the fix ("fix(web): a sign-out with its question open leaves for the discovery's sign-in"), 2026-11-02 (agent, staging):** (2) passes on the Fire TV by remote:
  the question took focus on Sign out, and OK reached the discovery's sign-in
  (`?signedout=<core>`) within 4 s. Chrome 156 on the desktop, through orpheum.dev as lead-tests,
  reached it within 1.5 s. (1), on the S23 reached by a link, is the owner's still.
- [x] **VQ201** — the People page's three buttons, dialogs and pages work, on staging (the owner,
  2026-11-01: "The people page is just too messy"; D399). On the Mac's Chrome as admin, People.
  (1) Create Role, Create Account and Invite Someone sit side by side above Invitations, Accounts and
  Roles. (2) Invite Someone: write a note, choose a role, make the link: the invitation's dialog opens
  at once with its details, a QR code, the link and Withdraw at the bottom; Copy says "Copied." and
  pasting gives the link; close it, and the invitation is a row of note, role and date issued, which
  opens the same dialog again; there is no "Send another link" anywhere. (3) Open the link in
  Firefox and register: the row now says who used it, and its dialog shows the details and that
  person with no QR code, link or Withdraw. (4) Withdraw another invitation (it asks again): its row
  is gone. (5) Create Account makes a row of name, note and role and opens nothing; Create Role makes
  a row with 0 people and opens nothing. (6) An account row opens that person's page, where they can
  be changed. (7) A role row opens its role page: tick a library and a capability, reload the page,
  both are kept, and there is no Save button; Delete shows only for a role no one has (give the role
  to someone and it goes; never on Administrator or Can watch). Then on the Fire TV, by remote: the
  three buttons and each dialog (OK opens, Back closes) and the rows can all be reached and used.
  On the S23's Chrome, Copy on a waiting invitation's dialog copies its link.
  (`web/apps/web/src/people.tsx`, `invitations-section.tsx`, `people-dialogs.tsx`,
  `roles-section.tsx`, `role-page.tsx`; `internal/core/auth/invitations.go`)
  **Passed 2026-11-01 (the owner, staging):** "Everything worked as planned." Follow-ups in the
  plan file's 11-04 batch: a redeemed invitation leaves the list, and a role opens in a dialog.
- [ ] **VQ204** — another audio track chosen mid-film switches without stopping the picture, on
  staging, on the Mac's Chrome and on the Fire TV. A film of two or more audio tracks on its ladder
  (the tracks note says "transcoded" or names the top's own sound), playing a minute in. Choose the
  other track in the audio menu, then the first again; on the Fire TV, choose it from its cast's
  remote as well. Passes when the picture never goes black, any wait comes at the choice itself
  and the new language is heard from there with no gap or old language after it (D400, VQ237), the URL and the position stay as they were (no
  reload: the core's log has no second `POST /playback` with cause `audioChosen`), and the player's
  notes say `sound N chosen (trackChosen)` then `sound N heard (trackChosen)`. Note whether the cut
  between a copied 5.1 track and a made stereo mix, or AC-3 and AAC, is clean on each device. In a
  Watch Together session, the leader's choice leaves the guests' films playing undisturbed.
  (`web/apps/web/src/play.tsx`, `film-player.tsx`; `web/packages/player/src/hls.ts`)
  **Passed in part 2026-11-01 (the owner, staging), the Mac's Chrome.** Still owed: the Fire TV and
  the cast's remote.
- [x] **VQ205** — a film started on a track other than its main one plays at that track's own
  loudness, on staging. A file whose second track is much quieter or louder than its first, measured
  (its levelling note gives a number): choose the second track, then reopen the film so it starts on
  it. Passes when the levelling note under the film names the second track's gain, not the first's
  (the core's playback answer's `tracks.sounds[*].levelling` differs by track), and switching to the
  first track in place changes the note, and the loudness, only once the first track is heard.
  (`internal/core/playback/playback.go` `startingLevelling`, `internal/core/chunks/ownsound.go`
  `soundLevelOf`)
  **Passed 2026-11-01 (the owner, staging).**
- [ ] **VQ206** — Safari switches a file played as it is between its own tracks in place, on the
  Mac's Safari. A file of two audio tracks Safari plays as it is (the tracks note says "original"),
  chosen to play as the original. Choose the other track. Passes when the picture plays on and the new
  track is heard at once, the page does not reload (no second `POST /playback`), and the core's log
  has the interest's sound `sound1-own`; then throttle the link until it stalls: the lower quality it
  is offered plays the track chosen, not the first. On Chrome the same choice moves the film onto its
  ladder once, as before. (`web/packages/player/src/own-tracks.ts`, `web/apps/web/src/play.tsx`
  `DirectUnder`)
  **Passed in part 2026-11-01 (the owner, staging):** the switch in place works, with a slight gap in
  the sound at the switch, which the owner accepts. Still owed: the stalled link's lower quality,
  throttled by macOS's Network Link Conditioner (Safari has no throttle like Chrome's DevTools).
- [ ] **VQ207** — file 5667 (MP4, HEVC `hev1`, B-frames with every pts equal to its dts) plays at its
  own frame rate at the top of the ladder in Chrome, on staging (design/plans/
  audio-switch-and-retiming-2026-11-01.md, Part 2; the owner's answers of 2026-10-31). Deploy core and
  node together (node protocol 55), then have file 5667 examined again: a rescan does not probe a file
  unchanged on disk, so it needs a fresh examining (a new library over its folder on staging). First,
  its stored probe record's picture says `"needsRetiming":true`. Then on the Mac's Chrome, play it at
  the top quality for a minute, then jump to its middle and play another minute. Passes when motion is
  smooth throughout, `chrome://media-internals` shows no run of dropped frames, and its decoder is not
  in low-delay mode; and the core's log shows its picture's runs made, none refused. Also the qualities
  below the top play smoothly, with no frame stepped twice at chunk joins.
  (`internal/node/probe/parse.go`, `internal/node/chunks/arguments.go`, `internal/core/chunks/job.go`)
  **2026-12-14 (the lead's agent):** a full rescan of Shows again corrected nothing (see VQ215);
  the premise in doubt since 2026-11-02 stands, and the owner's answer on the Mac is still owed.
- [ ] **VQ215** — a full rescan corrects file 5667 on staging (D392; with VQ207). Deploy core and node
  together. On the Libraries page, open the library holding file 5667 and press "Full rescan". When it
  ends, the core's log has the line "a file read again differs from what was kept of it; what that
  touched is thrown out" for fileId 5667, its `differed` naming `video.needsRetiming: none → true` on
  its picture's stream and its `thrownOut` naming the picture's chunks, and the scan's totals line
  ("a scan compared the files it read again with what was kept"). Its stored probe record's picture
  says `"needsRetiming":true`. Then on the Mac's Chrome play file 5667 at the top quality for a minute
  and jump to its middle: passes as VQ207 does, smooth, no run of dropped frames, its picture's chunks
  made anew (the core's log shows its runs into a store not used before). Last, press "Full rescan"
  on the same library again: its totals say `"correctedCount":0` and nothing is thrown out.
  (`internal/core/library/derived.go`, `internal/core/chunks/streams.go`, `internal/core/identify/rescan.go`)
  *Run by the lead on staging, 2026-11-02: does not pass, and the item's premise is in doubt.* The
  full rescan of Shows (10:20, 10,568 files read again in 1,448 batches, 8 minutes) ended with
  `comparedCount=4925 correctedCount=0 thrownOutCount=0`; no line for file 5667, and its stored picture
  still lacks `needsRetiming`. File 5667 on staging, as in the old staging's database, an
  x265 720p release in Matroska: a Matroska file, not the MP4 (`hev1`) the item
  and the plan describe. The node's ffprobe gives its HEVC packets reordered display times (29 of the
  first 40 with pts unlike dts; the first two without a dts), so the probe's rule rightly does not mark
  it. The pts-equals-dts packets and the `hev1` tag were probably read from Orpheum's own MP4 copy, which
  would put the fault in the remux, where a scan-time mark cannot catch it. In Linux Chrome 156 it plays
  now at 24 fps with no frame dropped. Asked of the owner: does it still play choppily on the Mac?
  **Run again, 2026-12-14 (the lead's agent, staging):** the full rescan of Shows ended 13:12:02
  UTC, `comparedCount=4972 correctedCount=0 thrownOutCount=0 chunksCheckedCount=95717
  chunksDroppedCount=0`, `nodeScanFinished scanId=1782 … examinedCount=11045 errorCount=0
  outcome=complete`; no "differs" line for file 5667. As on 2026-11-02: nothing to correct.
- [ ] **VQ225** — a cast seeked on the Fire TV goes where it was sent, never back, and plays on at its
  own speed with sound (staging; the plan's entry for file 5680, 2026-10-29). Deploy, then cast a film
  from the Mac to the Fire TV (Silk), Watch Together off. Press Right on the Fire TV's remote twice, a
  second apart, then twice again quickly (under a second apart), then press the Mac remote's Forward
  10 s twice quickly. Passes when the film lands where the presses sent it each time and no step back
  follows; the core's log has, for every "a player's play state changed … kind=seeked" line of the
  receiver, a `soughtBy` (`right-key`, `seekForward-click`…) or a `sought` note with `why=command`, and
  no `soughtBy=left-…` or `seekBack-…` you did not press; and no seek plays its picture fast and silent.
  If a step back still comes, its line's `soughtBy` names what asked it: note it in the plan's entry.
  If the fast silent play still comes, repeat with levelling off (the play page's switch) and say
  whether it comes then too (`a playback's sound … isThroughWebAudio` says which path played).
  (`web/packages/sdk/src/together-leader.ts`, `web/apps/web/src/seek-ahead.ts`,
  `web/apps/web/src/play-state-video-events.ts`, `internal/core/api/report_context.go`)
  **Not walked, 2026-12-14 (the lead's agent ran out of its calls):** not checked against D675
  either.
  **Walked in part, 2026-12-14 13:59 to 14:01 UTC (the lead's agent; film 288 cast from the Pixel's
  Chrome to the stick, levelling off, Watch Together off; the stick's Right by adb, the Pixel's
  Forward 10 s standing in for the Mac's):** seven `kind=seeked` lines of the stick, five
  `soughtBy=right-key` and two by the sender's command (`playerNoted kind=sought … why=command`),
  each landing forward of where it left (104666→114011 … 231193→250500); no step back in 75
  samples half a second apart; after each seek the rate was 1.0 within a second, `soundAfterMs`
  143 to 275, `isThroughWebAudio=false`, decoded audio bytes rising. Two Rights milliseconds apart
  made one seek of 20 s. Not as written: adb's key presses take 1.5 to 3 s each, so "a second
  apart" was 3.5 s. Left: someone at the TV to hear the sound after a seek, and a real remote's
  spacing.
- [ ] **VQ226** — the first film cast to the Fire TV after a deploy starts and plays without freezes
  (staging; the plan's section "A first film after an update freezing on the Fire TV", file 5671). With
  the Fire TV on the discovery's page (under its loader) on the home page, deploy staging, let the Fire
  TV reload onto the new build, leave it on its home page for at least 15 s, then cast file 5671 from
  the Mac. Passes when its first minute plays with no freeze and its first 10 s report drops fewer
  than 5% of its frames ("a player dropped frames"), and the Play page's scripts were fetched before
  the cast: no page failure "the play screen's code took … ms to load" is reported for it, and its
  "a playback started playing" `firstDataAfterMs` is no worse than a cast's after a plain reload. Repeat once leaving the Fire TV on its
  home page for under 5 s before casting, to compare. (`web/apps/web/src/warm-play.ts`,
  `web/apps/web/src/home.tsx`, `web/apps/web/src/cast-ready.tsx`)
  **Not walked, 2026-12-14:** it begins at a deploy of staging; the lead walks it at this batch's
  deploy.
  **Walked in part, 2026-12-14 13:46 to 14:01 UTC (the lead's agent; the Pixel's Chrome casting to
  the stick's Silk, device 1177):** not shown: the first cast after a deploy. The stick's page was
  from 13:15, before the 13:38 deploy, and never reloaded by itself (the client's scripts have the
  same names in both builds); it was reloaded by hand at 13:52. Four films cast, by id 216 (direct),
  243, 238 (after a plain reload: the baseline) and 288 (under 5 s on the home page), each from the
  Pixel's place and none from 0 s. Shown for all four: the stick's place advanced at 0.98 to 1.02 a
  second through the first minute; dropped frames in the first 10 s were 2 of 157, 0 of 1607, 8 of
  about 203 and 4 of 186; `screenCodeMs=0` on each `playbackPlaying` line, the Play page's scripts
  parsed on the home page before the cast, and no "the play screen's code took" line.
  `firstDataAfterMs`: 4038, 1896, 3178 (the baseline), 2987. After a reload the stick waits at
  "Press OK to start" (`castState=waitingForOK`) and the remote's OK starts it. Left: the same at a
  deploy that changes the client's scripts, the stick's `liveDeviceConnected` naming the new
  release before the cast, a film cast from its beginning.
- [ ] **VQ230** — a damaged chunk is dropped and made again on staging (D392 §4). Deploy core and node
  together (node protocol 56). Play a film on the Mac's Chrome for a minute, note its file id, and stop.
  In the node's prepared directory (`<instance cache>/prepared/<file id>/chunks-<stream>/<store>/`), pick
  a chunk the minute made, say `00005.m4s` of the stream played, and damage it by hand: overwrite a
  few bytes in its middle (`printf 'xxxx' | dd of=00005.m4s bs=1 seek=1000 conv=notrunc`), and in a
  store of the sound played truncate one (`truncate -s 100 00007.m4s`). Play the film from its start again in a new
  private window, so the browser's day of caching does not answer for the server. Passes
  when playback goes past both without a stall longer than a chunk's making and with no picture or
  sound broken, the node's log has "dropped a chunk that did not match its record; it is made again
  when asked for" for each, at warn, naming the file id, the stream, the chunk and what differed (its
  CRC-32C, its size), and the core's log shows a run of that chunk alone made. Then damage another
  chunk the same way, press "Full rescan" on the film: the core's log has "chunks of a file read again
  were missing or damaged" for its file id, and the scan's totals line says `"chunksDroppedCount":1` and
  a `chunksCheckedCount` of every file of its stores. (`internal/node/prepared/records.go`, `internal/node/byteserver/byteserver.go`,
  `internal/core/chunks/files.go`, `internal/core/library/derived.go`)
  **Walked 2026-12-14 (the lead's agent, staging, file 12284), in part.** The node logged
  `mismatchedChunkDropped` at 12:22:16 UTC for the picture's chunk 5 (CRC-32C) and the sound's
  chunk 7 (size 100 against the record's 2,460), each made again when asked for. Not shown: the
  full rescan's line and `chunksDroppedCount` 1, the chunks having been remade by a play before
  the rescan ran (it said `chunksDroppedCount=0`); and nobody watched the play for a stall.
- [ ] **VQ231** — the release workflow writes the unsigned release record (D394 §8), at the first
  release after the owner's ceremony. Set the repository's variables `PUBLISHER_PLACE` (the origin
  serving the publisher's published files) and `PUBLISHER_ID`, then push an
  annotated tag whose message has a line `Security: <a test sentence>`, and approve the run. Passes
  when the run's "Write the release" step names the tag, the digest and the security line, its
  artifact `release-record` downloads, its digest matches the one the image push printed, and
  `discovery-sign release <version>` on the Mac shows the same release and signs it. Without
  `PUBLISHER_PLACE` the two steps are skipped and the image publishes as before.
  (`.github/workflows/release-image.yml`)
- [ ] **VQ232** — Chrome on the Mac reads over WebRTC near Firefox's rate (D397). Deploy the core and
  the web client together. On the Mac, run the Throughput probe over WebRTC in Chrome, then in
  Firefox, from the same network, three times each. Passes when Chrome's figure is at least 70% of
  Firefox's (before: Chrome a fraction of it), and the core's log has one `rtc connection ended` line
  per connection the probe used, with its path, `durationMs`, `bytesSent`, `cwndBytes`, `srttMs`,
  `rwndBytes` and `mtu`. Note the figures, Chrome's and Firefox's, and the end lines' `cwndBytes` and
  `srttMs`, in D397. In Chrome's `chrome://webrtc-internals` the connection shows a video
  transceiver that receives nothing. (`internal/core/rtcapi/pacer.go`,
  `internal/core/rtcapi/video.go`, `internal/core/rtcapi/ended.go`,
  `web/packages/sdk/src/rtc-connect.ts`)
  *2026-11-02, from the sandbox's Linux Chrome 156 and Firefox 155, not the Mac:* Chrome 238–247
  Mb/s both ways, Firefox 193–245 for the app's requests and 75–119 for a film's pieces; one
  `rtc connection ended` line per connection with every field (D397 §7). The Mac's run is still owed.
- [x] **VQ233** — a Fire TV reads over WebRTC faster than before (D397). Deploy the core and the web
  client together. On the Fire TV, run the Throughput probe over WebRTC three times. Passes when its
  figure is above the one noted before this change (record both in D397), playback of a film over
  WebRTC starts and plays as before, and the core's log has its `rtc connection ended` lines, as in
  VQ232. (`internal/core/rtcapi/pacer.go`, `internal/core/rtcapi/video.go`,
  `web/packages/sdk/src/rtc-connect.ts`)
  **Passed 2026-11-02 (agent, staging, the Fire TV in Silk 138 by adb, as lead-tests):** three runs
  over WebRTC: the app's requests 26.1, 36.1 and 33.6 Mb/s, a film's pieces 22.5, 33.3 and 28.6,
  above 15–18 before (figures in D397 §7); a film then played over WebRTC, 2 frames dropped in
  10 s; the core logged its `rtc connection ended` lines for user 4's device. Three earlier runs
  were made while the stick was signed in as admin, by mistake (A50).
- [ ] **VQ210** — staging's core enrols with staging's discovery by its issuer and identity (D391 §3,
  D393 §4). Owed first: staging connect publishes its root chain and a signed address document at
  its issuer's `/.well-known/` paths (connect's change, after VQ211's ceremony for staging's keys). On
  staging's System page as admin, Leave the discovery, then type staging's issuer (its name alone) and
  your password, and Connect. Passes when the page shows the discovery's name and an identity `od1-…`
  to compare, which matches the one `discovery-sign` printed for staging's genesis; "They are the
  same: connect" enrols, the page then shows the identity and the root keys' fingerprints, which match
  `ssh-keygen -lf` of the keys; the account key claims it as before; an invitation's link opens at the
  client origin the document names; `trust-discovery` in the core's persistent directory holds the
  chain and the document; and the core's heartbeat names root version 1. Then a wrong password
  refuses with "That isn't your password", and the suggested name refuses saying the server doesn't
  know its keys until `suggested.go` holds the genesis. (`internal/core/discovery/document.go`,
  `internal/core/api/discovery.go`, `web/apps/web/src/system-discovery.tsx`)
- [ ] **VQ211** — the owner's day-one ceremony with the YubiKeys, on the Mac (D393; the root key
  audit's §4). Follow docs/users/discovery-signing.md's "Day one" for staging's chains first. Passes
  when each `ssh-keygen -t ed25519-sk -O resident -O verify-required …` asks for the PIN and a touch;
  each genesis signed by every key `check`s; a signature made with a key whose credential was made
  without `-O verify-required` is refused by `check` ("made without the key's PIN"); each key's drill
  is named by `check --kind drill`; `ssh-keygen -Y verify` on a second machine accepts each genesis;
  `ssh-keygen -K` on that machine brings each key's stub back. Then a rotation: `root --remove
  e1.pub --add-everyday e3.pub`, signed by `e2` and `e3`, `check`s, and signed by `e1` alone is
  refused. (`cmd/discovery-sign`, `discovery/trust`)
- [ ] **VQ220** — a household installs through the bootstrap, which checks the release before running
  anything (D393 §8; the audit's §3.9), on the amd box from nothing. After VQ211 and a signed record
  published with a release: `curl -fsSL <the bootstrap's address> | sh -s -- --media /path/to/films`.
  Passes when it prints the SHA-256 the release page prints for the script (`sha256sum`), says
  "installing Orpheum <latest>, <repository>@sha256:…", the server comes up as with the install script
  alone, and `.env` names the image by that digest; then with the record's `.sig` replaced by another
  key's, it says "the release record's signature does not hold" and pulls nothing (`docker images`
  unchanged). (`cmd/discovery-sign/bootstrap.sh`)
- [ ] **VQ221** — the watcher tells the owner of a signature it did not make (the audit's F4), on
  the production NAS. Run `go run ./cmd/discovery-watch --expected ~/ledger/expected --place <staging's issuer>`
  after VQ210: it says every signature is the owner's. Then publish, by hand, a root statement or
  address document signed by a test key outside the ledger at one place. Passes when the next run
  exits non-zero naming that file, the key's fingerprint and its counter, and its timer's alert reaches
  the owner's phone. (`cmd/discovery-watch`)
- [ ] **VQ234** — Firefox's page is live again soon after the network on a core's own address, with
  no `online` event to tell it, on the production NAS. On the Mac, Firefox on the production NAS's direct HTTPS name, in a
  Watch Together session, then again with `?transport=webrtc` in direct mode (no discovery). Turn the
  Wi-Fi off for 20 s, then on. Passes when, each time, the page is live again within about 5 s of the
  Wi-Fi returning: the session shows connected and a pause by the other device reaches it (its
  `kind=reconnected` line within about 5 s), and on `?transport=webrtc` its tries' last failure names
  "the offer reached no server". (`web/apps/web/src/transport-choice.ts`,
  `web/packages/sdk/src/together-connection.ts`, `live-connection.ts`, `rtc-reopen.ts`)
- [ ] **VQ235** — a page on a network without IPv6 says so when it cannot reach its core (D398 §3).
  Deploy the production NAS's core with this build, and its discovery with it (connect, once it logs the reason,
  D398 §2). On a phone on mobile data with no IPv6 (or on a Wi-Fi whose router has IPv6 turned off),
  open the production NAS invitation's link, and sign in by the realm. Passes when each dead end's page says "This network seems to have no IPv6, and your server
  has no IPv4 way in yet, …" (the realm's opening "Your server was found, but"), the discovery's log
  has "a client found no way to the core" with `ipv6=no cause=noIpv6`, the ways tried and
  `seenOver=ipv4`, and no address; then the same link on a Wi-Fi with IPv6 reaches the core, or shows
  today's words if it does not. (`web/apps/web/src/dead-end-reason.ts`,
  `web/apps/web/src/discovery-gate.tsx`, `discovery/single/client.go`)
- [ ] **VQ236** — a timeline seek plays on without a second stop, on staging, on the Mac's Chrome
  (the owner's film at 29:04, 2026-11-01: the film started at 1744.0 s, played 1.2 s and waited
  2.1 s with 3.7 s loaded ahead). Play a film a minute or more at its top quality, then click the
  timeline far ahead, three times at different places. Passes when each seek starts and plays on
  with no second wait (no `kind=started … startedAfter=waiting` line soon after the seek's
  `startedAfter=play`). If one does wait, send the seek's and the wait's lines whole: their
  `videoBuffered` and `audioBuffered` (every range, not the first alone) and `steps`, which now say
  where each flush ends (`video flushed 0.00-957.29`, hls.js's trim behind the playhead) and how long
  ago each choice was made (`chose 502 s ago ceiling 0 to 1`); the 2026-11-01 report's step up was
  made 501 s before its seek and its flush was that trim, so neither caused the wait, whose cause is
  still unknown. (`web/packages/player/src/diagnosis.ts`)
- [ ] **VQ237** — another audio track chosen cuts in at the choice, with no gap after it, on staging,
  on the Mac's Chrome (the owner, 2026-11-01: the old language played on 1 to 3 s, then the new one
  cut in with a gap). A film of two or more audio tracks on its ladder, playing a minute in. Choose
  the other track in the audio menu, then the first again, then turn the dialogue boost on and off.
  Passes when each track choice stops the old language at once, the picture waits there for at most
  about the 1 to 3 s the old language used to play, and the new language plays on from there with no
  gap or stop later; the notes say `sound N chosen (trackChosen), cut in at the playhead over sound
  M` then `sound N heard (trackChosen)`. Note whether the boost's switch, which still plays the sound
  loaded on until the boosted mix arrives (D400 §2), has a gap at its seam too: that is the owner's
  next call. (`web/packages/player/src/hls.ts`)
- [ ] **VQ238** — a used invitation leaves the People page and a role opens in the one dialog that makes
  it, on staging, on the Mac's Chrome (the owner, 2026-11-01, after VQ201; D403). As admin, People.
  (1) Invite Someone, make the link, close the dialog; open the link in Firefox and register: reload
  People, the invitation's row is gone from Invitations (the section too, when it was the only one) and
  the new person is in Accounts with the note you wrote. (2) A waiting invitation's row still opens its
  dialog with QR code, link, Copy and Withdraw. (3) Create Role opens a dialog headed New role with the
  name, the capabilities and the libraries; give it a name, tick a library and a capability, Add the
  role: the dialog closes and the role is a row. (4) Click that role's row: the same dialog opens,
  headed with the role's name, with what you ticked ticked and no Add the role; tick another library,
  close and reopen it from the row: it is kept, and there was no Save button. Rename it by editing the
  name and leaving the field. (5) Delete shows only for a role no one has; on Administrator and Can
  watch it does not, and Administrator's capabilities cannot be changed. (6) Open `/roles/3` by
  address: it is not a page any more. (`web/apps/web/src/role-dialog.tsx`, `people.tsx`,
  `invitations-section.tsx`; `internal/store/queries/invitation.sql`)
  *Run by the lead on staging, 2026-11-02, as lead-admin in Linux Chrome 156 (registering in Firefox
  155), scripted.* All six pass: a used invitation's row left Invitations and its account
  (`vq238-…`, Can watch, left on staging) showed the note; the waiting invitation's dialog has two QR
  images, the link, Copy and Withdraw; New role made a row; reopened from its row it was headed by
  its name, kept a library ticked after closing, renamed on leaving the field, had no Add the role and
  no Save; Delete only on a role no one has (not Administrator or Can watch, whose capabilities are
  fixed); `/roles/3` is "There is nothing at this address". Not seen: the section going when its
  only row goes (the owner's invitation "o" stayed). The Mac's Chrome is the owner's to tick it on.

- [ ] **VQ239** — an episode in XviD AVI plays in step from its very start, on staging (the owner,
  2026-11-01: its audio was out of sync; measured, the sound half a second early for its first five
  minutes). After the deploy, play the episode from the start, the sound transcoded: its first run of
  sound chunks, made before the fix, is stored, so evict it or play it under a new sound ladder. Watch
  the lips over the first minute, then seek to about 4:50 and play across 5:00, where the first run
  meets the second. Passes when the speech is on the lips at the start and stays so across 5:00 with
  no jump or repeat. Do the same for any other XviD AVI from the start. (`internal/node/chunks/arguments.go`)

- [ ] **VQ240** — a link opened inside an app on an iPhone says to open it in Safari, with the link to
  copy (plan item 15, the Berlin guest's Telegram, 2026-11-02). On staging, send a Watch Together link
  by Telegram (and, if at hand, WhatsApp or Instagram) to an iPhone and open it there, in the app's
  own browser. Passes when the page is headed "Open this link in Safari", "Copy link" copies the link
  whole (fragment included) or, where the app refuses, shows it to select, and the copied link pasted
  into Safari joins the session. Note each app's user agent from "What happened". The same on Android
  in Telegram's own browser, headed "Open this link in Chrome". (`web/apps/web/src/open-in-browser.tsx`)

- [ ] **VQ241** — a Watch Together guest outside the house hears the host from the start, before
  pressing talk (D406; plan item 15, the Berlin guest's 90 s, 2026-11-02). After the deploy, on
  staging (no relay), the host joins from home and a guest on another network (a phone on mobile data,
  Wi-Fi off) joins by link and does not press talk or grant the microphone. Passes when the guest
  hears the host within a few seconds of joining, and the host's "What happened" shows the call
  connected at the first try, not a run of failures 5 s after "accepted". (`internal/core/turn/credentials.go`)

- [ ] **VQ242** — the button test records what the overlay's keys send (D407 §10; plans/player-overlay.md
  step 1). After the deploy, open Lab › Button test on staging and note its run name each time. On the
  Fire TV in Silk: put the full-screen test's box full screen, then press Menu (or `adb shell input
  keyevent 82`), Rewind (89), Fast forward (90) and Back, and the same with the page not full screen.
  On a Mac: press the ⏪ and ⏩ media keys with the tone on. On a computer: press +, =, − and the
  number pad's + and − on a Swiss German, a Turkish Q and a Japanese JIS layout. Passes when every
  press is a line in the core's log under its run, each key with its modifiers (`shiftKey`,
  `altGraph`, …), `location` and `isComposing` where set, and Menu either as a key or as a
  `contextmenu` line, or absent; note for each what arrived, as the input for steps 2, 9 and 10.
  (`web/apps/web/src/lab-key-table.tsx`)
  Withdrawn 2026-11-26: the device lab is removed (D555 §12), and this page with it; nothing is left to walk.

- [ ] **VQ243** — the player's overlay on a Fire TV walks its rows, seeks only where it should, and
  hides by Back (D407 §4–§7; plan item 17, Right seeking instead of reaching Full screen, 2026-11-02).
  On the Fire TV, in Silk, play a film. Passes when: it opens with the overlay showing, focus on ▶;
  Up and Down walk the rows (‹ and the title; the scrub bar; the buttons), a row returned to keeps the
  button left there; Right walks the buttons to ⤢ without seeking while the overlay shows; with the
  overlay hidden, Right held seeks ahead with the scrub bar alone showing, gone 1.5 s after; OK while
  hidden pauses with a pause sign, which hides 3 s later while the film stays paused, and OK plays
  again with nothing shown; Back with the overlay showing hides it, and the next goes to the film's
  page; the same Back walk with the stage in full screen (Silk then leaves full screen first, D407
  §7). Silk never delivers Rewind or Fast-forward, so those are not tried here. While playing, the
  overlay hides 3 s after the last press, so a slow walk can find it hidden and Right then seeks: that
  is the rule, not a failure. (`web/apps/web/src/player-overlay.tsx`, `player-overlay-state.ts`)

- [ ] **VQ244** — a computer's full screen is the overlay, and Space presses the focused button (D407
  §5–§7; plans/player-overlay.md step 6). On a computer, in Chrome, Firefox and Safari in turn, play a
  film on staging. Passes when: Tab to ⤢ and Space puts the film full screen, without playing or
  pausing it, and the controls are then the overlay (the scrub bar row and the ⏪ ▶ ⏩ … ⤢ row over the
  film); a mouse's move shows the overlay and, the film playing and the mouse still, it hides 3 s
  later; with focus on ▶ while paused, Space plays and focus goes to the video, so the overlay hides 3
  s later; Down from the buttons does the same; with focus on the video, Space plays and pauses;
  Escape leaves full screen and the bar is back over the film, the film where it was; a
  double click on the film goes full screen and back. Note anything that differs by browser.
  (`web/apps/web/src/page-controls.tsx`, `player-commands.ts`, `player-overlay.tsx`)

- [ ] **VQ245** — the overlay's 💬, 🎧 and ⁝ choose a film's subtitles, audio and the rest in full
  screen, and subtitles move up out of the overlay's way (D407 §1, §8; plans/player-overlay.md step 7).
  On the Fire TV, in Silk, play a film with two subtitle tracks and two audio tracks, full screen.
  Passes when: Right walks the buttons ▶ … 💬 🎧 ⁝ ⤢; OK on 💬 opens Off, the tracks and Find
  subtitles, Up and Down walk them, OK chooses one and the subtitles show; 🎧 likewise switches the
  sound; ⁝ holds Start over, the subtitle offset, the sound timing and levelling, and OK on a stepper
  keeps it open; Back closes an open menu and leaves the overlay showing; while a menu is open the
  overlay does not hide; with the overlay showing, the subtitles sit above its rows, and they move back
  down as it hides; Find subtitles opens its dialog, and fetching one closes it with the subtitle on.
  Repeat 💬 and ⁝ on a computer in full screen with a mouse. (`web/apps/web/src/player-menus.tsx`,
  `player-overlay.tsx`, `player-overlay.css`)

- [ ] **VQ246** — Up next and Still watching show alone in the overlay's convenience area, and OK
  takes them (D407 §3; plans/player-overlay.md step 8). On the Fire TV, in Silk, play an episode with
  a next one and let the overlay hide; seek near the end. Passes when: Up next shows at the top right
  with nothing else of the overlay and no scrim; OK takes it wherever focus is; Left and Right seek
  with the scrub bar showing and Up next staying; Up opens the whole overlay, Up next still in its
  corner, and Back then hides the overlay while Up next stays; Back with the overlay hidden dismisses
  Up next. Then let three episodes autoplay with no press: Still watching shows alone the same way, OK
  continues, and Stop is reached by Up into its row. With nothing on offer and the whole overlay
  shown, the corner says when the film ends. (`web/apps/web/src/convenience-area.tsx`,
  `player-overlay.tsx`, `up-next.tsx`)

- [ ] **VQ247** — a computer's media keys and the Mac's ⏪ ⏩ change the episode, and ⏮ ⏭ show only
  within a sequence (D407 §2, §10; plans/player-overlay.md step 9). First read what VQ242 recorded for
  the Mac's ⏪ and ⏩: they are expected to change the episode only if they arrived as
  `MediaTrackPrevious` and `MediaTrackNext` (or as `previoustrack` and `nexttrack`). On staging, in
  Chrome and Firefox on a computer with media keys, and on the Mac, play an episode with one before
  and one after it, and press each key once it has played a moment. Passes when: next plays the
  episode after it and previous the one before, as Up next plays, on each machine whose keys arrive
  so; Chrome's media controls (its toolbar's media button, or the system's) offer previous and next
  track for that episode, and only next for a series' first episode and only previous for its last,
  once the episode has played; a film offers neither. In full screen the overlay shows ⏮ and ⏭ around
  ⏪ ▶ ⏩ for the same episodes, and only the one there is at either end; on the Fire TV, a cast's
  receiver shows ⏭ alone, which moves the cast on. Note what each machine's keys did.
  (`web/apps/web/src/up-next.tsx`, `input-commands.ts`, `player-controls.tsx`)

- [ ] **VQ248** — + and − move the volume, and 🔈 opens it upright, in the overlay (D407 §10, Q11;
  plans/player-overlay.md step 10). On staging, in Chrome and Firefox on a computer, play a film in
  full screen and press + and − (with a US keyboard, = as well, unshifted), then Ctrl and Alt with
  them. Passes when: each press moves the volume 5 % and shows "Volume n %" in the middle of the film
  for 1.5 s after the last, whether the overlay is hidden or shown, and + turns a muted film's sound
  on; Ctrl and Alt with them are left to the browser's zoom. Repeat on a Swiss and a Japanese (JIS)
  layout, noting what the unshifted key and the numpad's + and − do. 🔈 shows first of the buttons' far group
  (🔈 💬 🎧 ⁝ ⤢) and opens the volume standing up, full at its top, with mute under it, both keeping
  it open. On the Fire TV and a phone there is no 🔈. 🎧 names the track playing, the film's first
  where none was chosen. (`web/apps/web/src/player-commands.ts`, `player-menus.tsx`,
  `player-overlay.tsx`)

- [x] **VQ249** — outside full screen the controls lie under the film, nothing over it (D407 §9;
  plans/player-overlay.md step 11). On staging, on a phone held upright and then on its side, open
  a film's Play page without full screen. Passes when: nothing covers the picture but subtitles;
  under it are the timeline, then ⏪ ▶ ⏩ (⏮ ⏭ around them in a series) and ⤢, then "Ends 9:41" or
  Up next and Still watching as ordinary buttons; a tap on the film neither pauses it nor shows
  anything over it; ⤢ puts it full screen with the overlay. On the Fire TV, play a film (it opens
  full screen with the overlay), then press Back until Silk leaves full screen. Passes when: the
  film then shows with the controls under it, focus on ▶, a ‹ to the film's page among them; Left
  and Right on the film seek, OK plays and pauses, Down reaches ▶; ⤢ returns to full screen; and,
  out of full screen, the next Back goes to the film's page. Note what each Back did.
  (`web/apps/web/src/page-controls.tsx`, `up-next.tsx`, `play.tsx`)
  **The owner, 2026-11-14, on the Android phone:** on its side the film fills the window with the
  overlay over it, as in full screen, "and as it should be, so that the maximal space is used for
  playback"; that is what passes on its side now. But a tap there only brought the overlay up and
  never took it down, as it does in full screen and upright: the overlay's box, in a window 308 px
  tall with the browser's bar showing, lay over three quarters of the film and a tap on it counted
  as one on a control. Now its ground is the picture's (D415 §1). Owed: on its side, a tap on the
  middle of the film hides the overlay and the next shows it. **Confirmed** by the owner, 2026-11-14,
  on the Android phone: "works".
- [ ] **VQ250** — a pop-up is not a dialog: no ✕, sized to what it holds, its list showing context
  (D408 §2–§3). On the Fire TV in Silk, play a film with several subtitle tracks and open the
  overlay's 💬, 🎧, ⁝ and 🔈 in turn, then the banner's menu, a library's sort and a title's ⁝.
  Passes when: none of them draws a ✕, and every dialog (Find subtitles, Identified incorrectly)
  still does; focus opens on the current choice with a choice above and below it in view where the
  list has them, and moving down or up keeps the next one in view; Back, Left or Right closes each
  without choosing, focus back on its button; 🔈's pop-up is no wider than its upright slider, and
  Up and Down move the volume while OK on mute mutes. Note any pop-up that opened on its first
  entry, not its current one.
  (`web/apps/web/src/popover.tsx`, `list-box.tsx`, `player-menus.tsx`)
- [ ] **VQ251** — a pop-up is as wide as its widest entry and keeps clear of the screen's edges
  (plans/toolkit.md items 8 and 9; the owner, 2026-11-03). On the Fire TV in Silk and on the phone,
  open the banner's menu (from the screen's top right), a library's sort and a title's ⁝. Passes
  when: no choice of the menu or the sort wraps where the screen is wide enough to hold it; the
  menu's "Signed in as …" line never widens the menu, wrapping to the width its choices set (the
  owner, 2026-11-03: it "is fine to wrap, since it's just informative content"); none of them covers
  the outermost half rem of the screen at any edge (a sliver of the page shows beyond it), the
  phone's status bar and rounded corners included; and on the phone, a choice wider than half the
  screen widens its pop-up to 16rem, about two thirds of the screen, before it wraps. Note any
  pop-up that wrapped a choice or met the screen's edge.
  (`web/apps/web/src/popover.tsx`, `popover.css`, `drop-down-place.ts`, `tokens.css`)
- [ ] **VQ252** — 🔈's pop-up grows out of its button (plans/toolkit.md item 11; the owner,
  2026-11-03). On a computer, play a film full screen and press 🔈. Passes when: the pop-up's mute
  speaker sits where 🔈 was, the button's size, the slider standing above it, so the button looks to
  have grown upward, focus on that speaker; it shrinks back to 🔈 at a press outside or Escape. Note
  anything that drew a gap, a pointer or a jump between the button and the pop-up. (The Fire TV and
  the phone show no 🔈.) (`web/apps/web/src/popover.tsx`, `drop-down-place.ts`, `player-menus.tsx`)
- [ ] **VQ254** — Cast and Watch Together open at once (plans/toolkit.md item 10). On staging, in a
  fresh tab of a phone and then of the Fire TV in Silk (after a deploy, so nothing is cached), open
  the home page, wait a few seconds, then press the tray's Cast sign; close it and press Watch
  Together's. Passes when: neither sign is ever replaced by "Loading…" and each dialog opens on the
  press. Note how long after the page showed the press came. (`web/apps/web/src/start-dialog-code.tsx`,
  `screen-load.tsx`'s `preloadableScreen`)
- [ ] **VQ253** — the menus that were native selects work by remote (plans/toolkit.md step 6). On
  the Fire TV in Silk, play a film with two audio tracks and several subtitle tracks out of full
  screen, and reach the Sound and Subtitles choosers under the film with the arrows; then open Find
  subtitles and its Language; then a series with two orderings and its Order. Passes when: OK
  opens each as a list on its current choice, an entry either side in view, the arrows move in it,
  OK on another chooses it (the sound or subtitles change, the search asks in that language, the
  series shows in that order), and Back closes it without choosing, focus back on its button.
  (`web/apps/web/src/audio-tracks.ts`, `subtitles.tsx`, `subtitle-search.tsx`, `series.tsx`)
- [ ] **VQ255** — a chunk the server cannot make is skipped (plans/toolkit.md, the owner's look at
  the batch, 2026-11-03). In Chromium driven against staging as lead-tests, play a film with its
  chunk requests for one stretch answered 422 by the browser: first one chunk, then eight in a row
  (over 15 s), then every chunk from a point (past two minutes). Then once full screen. Passes
  when: the film plays up to each stretch and on from its end, without a stall of more than a
  second; the bar under the film shows the warning sign from the first skip on, naming each
  stretch; the eight-chunk stretch, and the stretch it cannot go on past, put up a pop-up, in full
  screen too, and the last ends the playback saying so under the film. Then the owner looks at the
  sign's and the pop-up's words and places. (`web/packages/player/src/skip-unmade.ts`,
  `web/apps/web/src/skipped-parts.tsx`, `page-controls.tsx`)
  **The lead's run (2026-11-03, a film, Chrome against staging as lead-tests):** passed after two
  fixes it found (a ladder's 422 is never fatal; a stretch's chunks each stood the film 2 s). One
  chunk: 56.4 s to 67.0 s, still at most 0.25 s. Eight (56.96 to 130.8 s): one move, still 0.86 s,
  the pop-up "0:56–2:10", in full screen too. Every chunk on: moved to 174.3 s, then "The film cannot
  go on" and the words under the film. The sign named each stretch. Then, at the owner's word
  that a fault of the file is no reason to step down, the quality is kept: the film played its own
  picture before, through and after the skip. Owed: the owner's look.
- [ ] **VQ256** — a Chromecast away from home plays from the owner's core (the 11-05 batch's item
  10, the owner's test in Berlin, 2026-11-04). With a 3rd-generation Chromecast on a network that is
  not the core's, its serial registered for development in Google's Cast console and our receiver
  registered there at `https://orpheum.dev/cast/` (staging's loader, which serves it with CAF's
  policy), open `/lab/cast` in desktop Chrome at the staging client signed in as lead-tests on the
  same network as the Chromecast, **Cast to our receiver**, **Ask for its report**, and **Play the
  film on it** with the sign-in ticked. Passes when the TV shows *CAF started* and no *blocked by the
  page's policy* line, the receiver's log names the way it took (a direct name, or *connected over
  WebRTC*), the film plays on the TV, and its report reaches the core's log (`probe=receiver`); the
  way it took, its stalls and its memory are the test's findings. A failure says which step, from
  the receiver's log. (`web/apps/cast-receiver/src/reach.ts`, `old-engine.ts`,
  `web/apps/web/src/lab-cast.tsx`, the page's `throughDiscovery` handed to its services in
  `client-main.tsx`, `web/packages/player/src/fetch-loader.ts`; orpheum-connect's
  `internal/webclient`)
  Withdrawn 2026-11-26: the device lab is removed (D555 §12), and this page with it; nothing is left to walk.
- [ ] **VQ257** — the core records what it and each node use of their machines, once a minute
  (toolkit.md, "Core and node record their own CPU and memory use"; "feat(core): the core and each node record what they use of their machines"). The recorder and the
  node's reading are tested; only a server left running past its first minute shows the loop that
  records them is started (a minute's ticker, too long for the suite). On staging, after a deploy,
  wait two minutes and open System as admin. Passes when **Resource use** shows a summary and an
  hour for *The server* and for *Media node* with CPU and memory figures, not "Nothing is measured
  yet". (`cmd/orpheum/metadata.go`'s `startUpkeep`)
- [x] **VQ258** — a poster row's arrows show for a mouse alone (the owner, 2026-11-04: rows a mouse
  without a sideways wheel could not browse). The browser test hovers a headless desktop browser;
  what a real device's pointer reports is seen only on it. On staging: (1) on a computer with a
  mouse, Home's *New films* with more posters than fit: hovering the row shows a right arrow, a
  click moves the row about its width less one poster onto a poster's edge, a left arrow then
  shows, and neither shows with the pointer off the row; (2) on the Fire TV, Home and a series'
  seasons show no arrow, and Left, Right, Up and Down move along and between the rows as before,
  never stopping on an arrow; (3) on the Pixel, the rows show no arrow and swipe as before. Passes
  when all three hold. (`web/apps/web/src/poster-row.tsx`, `poster-row.css`)
  Part (1) passed on staging (the owner, 2026-11-04: "verified on staging and it looks good").
  **Passed 2026-11-04 (agent, staging, as lead-tests):** (2) on the Fire TV in Silk 138 by adb, Silk
  reports `hover: hover` but `pointer: coarse`, so Home's *New films* and *New series* and a series'
  eleven seasons each hold their arrow at `display: none`, out of the tab order; Right and Left took
  focus along *New films* to its last poster and along the seasons from 1 to 11 and back, Down and Up
  moved between the rows, and focus never landed on an arrow. (3) On the Pixel's Chrome (no hover, no
  fine pointer) no arrow showed; a swipe moved *New films* 600 px and the swipe back returned it to 0.
- [x] **VQ259** — a film whose first keyframe sits before its start plays from its start (the 11-06
  batch's item 1; the owner, 2026-11-04, accepting the first chunk's picture a few frames late). The
  keyframe readers and the chunks of a film cut so are tested with the pinned FFmpeg; a real film's
  first chunk in a real player is seen only on a device. On staging, once its keyframes are read again
  (the step that forgets the 17 films' lists, or a re-read): file 211 and
  file 241 from their starts, on a computer. Passes when each shows its first seconds (the studio's
  logo) instead of beginning about 10 s in, with its sound in step by the second chunk, and the join
  at the first chunk's end shows no jump or freeze. (`internal/node/container/keyframes.go`'s
  `StartingKeyframes`, `internal/node/readthrough/timeline.go`)
  - Run 2026-11-04, the owner, Firefox 157.0.1 on a Mac, staging: both played from their start.
- [x] **VQ260** — Firefox on a Mac starts an HEVC film at its twin, with no hiccup (the 11-06 batch's item 3,
  D413). The formats listed are tested; what the core makes of them in Firefox on a Mac is seen only on the
  Mac. On staging, in Firefox 157 on the Mac, with no other tab of it open and the core restarted (so no
  earlier give-up is remembered): file 5667, an episode, from its start, played past 0:20, then a
  seek to about 10:00. Passes when it plays throughout with no freeze, the core's log of the playback naming
  no HEVC own picture, and Safari on the same Mac still takes the film's own picture.
  (`web/packages/sdk/src/playable-formats.ts`'s `startsHevcOnlyAtIdr`)
  - Run 2026-11-04, the owner, Firefox 157 and Safari on a Mac, staging: Firefox played the converted
    copy throughout, Safari the film's own picture.
- [x] **VQ261** — Safari on a Mac says its picture timing is not measured, never a figure of millions of
  milliseconds (the owner, 2026-11-04). The figure's bound is tested; what Safari gives is seen only on
  the Mac. On staging, in Safari on the Mac, any film played past its first seconds. Passes when the play
  page's info says "Picture timing: this browser does not say." and Firefox on the same Mac still gives
  a figure under a second. (`web/apps/web/src/frame-timing.ts`'s `farthestBehindSoundMs`)
  - Run 2026-11-04, the owner, Safari and Firefox on a Mac, staging, film 451: Safari "this browser does not
    say", Firefox 0 ms after it is ready, 15 ms behind the sound.
- [ ] **VQ262** — A Watch Together follower on a link slower than its lowest quality stalls less often,
  for about as long in all (D414 §2). The rule's figures are tested; whether a minute's refill beats
  ten seconds' for a viewer is seen only on a device on a slow link. On staging, a group of two with the
  follower a computer whose link is throttled to 0.8× the film's lowest quality (the browser's network
  throttling, or `tc` on the lab's machine), a 10-minute run on a film with 2 s chunks, once on the
  batch before (10 s after each stall) and once after. Passes when the follower stalls fewer times, the
  total time stalled within a third of the earlier run's, and its log's refills after a stall say a
  figure near 60 s × (1 − r) rather than 10 s. (`web/packages/sdk/src/ready-ahead.ts`'s
  `refillAfterStallOf`)
  - Run 2026-11-04, the lead, staging, file 4443 (54:21; lowest quality 496 + 96 kb/s), leader a desktop
    Chromium, follower a Chromium in a network namespace held by `tc netem` to 475 kbit/s and 40 ms (0.8×
    the lowest), 10 minutes each. **Before ("test(e2e): the local-paths probe meets the web lint's return-await and template rules"):** the follower joined but never played: it took the
    2.0 Mb/s video and showed "loading the film" for all 9 minutes, its video never past readyState 0.
    **After (main, "refactor(web): the focus engine's nearest search takes its start and direction as one"):** it played 767 s of film with 9 stalls, 77.9 s stalled in all; the core's log
    gave refills of 30 s (`readyOnMs=30000`) at load ratios 1.1, 0.8 and 0.6. **Not passed as written:** the
    stall counts cannot be compared, since the earlier batch did not play at all on this link, and the
    refills were the 30 s cap rather than 60 s × (1 − r), which at r = 0.8 is 12 s, near the 10 s the item
    says to beat. Left open for the owner: the item's figures need restating before a rerun. Also seen:
    the follower's pong took 7–15 s on the full link, and the page said "Connection lost. Reconnecting…"
    while the film played.
- [x] **VQ263** — A finger's taps in full screen behave as D415 says: a tap on the picture clears the
  overlay, a tap brings it back, a double tap on a side seeks. The rules and their timing are tested
  with synthetic pointer events; whether a real finger's tap is told from a drag, whether the double-tap
  wait of 250 ms feels right, and whether Chrome on Android zooms or scrolls the page on a double tap are
  seen only on a phone. On staging, on the lab's Pixel 3a in Chrome, play a film in full screen. Passes
  when: (1) a tap on the picture while the overlay shows hides it, playing or paused; (2) a tap while it
  is hidden shows it and does not pause, and a paused film's overlay, tapped away and tapped back, stays
  up until tapped away again; (3) a double tap on the right third seeks 10 s forward and on the left
  third 10 s back, a third and fourth quick tap stack 10 s each, and none of them shows or hides the
  overlay; (4) a double tap in the middle third seeks nothing and the page does not zoom anywhere;
  (5) a tap on a button still does the button's own thing; (6) each double-tap seek shows "+10" (or
  "−10" on the left) on the side tapped, stacked taps show "+20", "+30", it fades shortly (about
  0.7 s) after the last tap, it does not show the overlay or catch a tap, and with Android's "Remove
  animations" on it appears and goes with no fade. Note whether it is big and quick enough to read
  without hiding the picture. Note whether the wait before a lone tap on a side shows or hides feels
  slow. (`web/apps/web/src/player-taps.ts`'s `useAnswersPictureTaps`;
  `doubleTapWaitMs`) — done 2026-11-14 by the owner, on an Android phone against staging: "Vq263 confirmed".
- [ ] **VQ264** — a game controller's held stick and held fast-forward trigger seek like a held remote
  arrow (the owner, 2026-11-04; starts-chunks-remote-2026-10-29.md §3.1). A controller's seek buttons
  (the triggers, 6 and 7 in the standard mapping) repeat while held at the stick's delay and interval,
  and the player seeks by the time held, once, after the release; the unit tests prove it with a
  faked pad, and only a real pad on the Fire TV's browser shows whether its triggers report as
  buttons that stay pressed. On the Fire TV, with a paired game controller, on staging, play a film
  of an hour or more. Passes when: (1) holding the stick right seeks like a held remote's right arrow:
  the place shown speeds up the longer it is held, and one seek is made after the release; (2) holding
  the fast-forward trigger does the same, and the rewind trigger the same backwards; (3) a quick tap
  on a trigger still seeks 10 s; (4) holding OK on the controller acts once, as before. Note whether
  a trigger the pad reports as an axis alone (no button) does nothing. (`web/apps/web/src/input-pad-poll.ts`'s
  `nextRepeats`; `input-holds.test.tsx`)
- [ ] **VQ265** — the hardware playback test runs against this batch's core (D416's API rename). It
  makes its library with the kind `movie` and finds its films by `GET /files?library=`, following
  `nextCursor`; it has no test in the suite, so only a run shows it still works. On any machine the
  hardware test has passed on before, run it as `deploy/hwtest/README.md` says, against a core built at
  or after this item. Passes when: (1) it makes its library, or finds the one it made, with no 4xx;
  (2) the scan finds every film it names; (3) the films play as many of N as the machine's last run.
  (`deploy/hwtest/hwplay.py`'s `library_of` and `files_of`)
- [ ] **VQ267** — Next and Previous keep full screen (the owner, 2026-11-05: "Pressing next or
  previous episode while in fullscreen removes fullscreen"). Full screen asked on the Play page is now
  the whole page's, not the film stage's, which the next episode's page drew afresh, so the browser
  left full screen as it went. A test proves what is asked to go full screen outlives the page drawn
  again; only a real browser's full screen shows the episode after it filling the screen. On staging,
  in Chrome or Firefox on a computer, and on a phone's browser where it has full screen, play an
  episode with a next and a previous one. Passes when: (1) after pressing Full screen, Next plays the
  next episode still full screen, with no flash out of it beyond the moment's Loading; (2) Previous
  does the same; (3) ⤢ and Escape still leave full screen, the film still filling the window;
  (4) arrows and the overlay's controls work in full screen as before, and a dialog opened over the
  film (Watch Together's, a menu) shows over it. (`web/apps/web/src/film-fullscreen.ts`'s
  `fillTheScreen`; `play-next-full-screen.browser.test.tsx`)
  **The owner, 2026-11-14, on the Android phone:** full screen holds through Next and Previous, "but
  whenever it switches to the next or previous video I see a brief flash of the orpheum top bar".
  Open until that flash is gone (plans' Next batch).
- [x] **VQ268** — A TCL TV in TV Bro that cannot decode a film's own HEVC picture plays the film on
  H.264 instead of failing (the owner's test, staging, 2026-11-06: "Failed to execute 'appendBuffer'
  on 'SourceBuffer': The HTMLMediaElement.error attribute is not null" on Sync HEVC Opus and Sync HEVC
  AAC). A second fatal decoding error within 30 s of the first's rebuild now gives the quality up as
  one the device cannot play (D266), and the core starts the film's next playback on the device at its
  H.264 twin (D266 §4, D323 §2). Tests drive hls.js's error by hand; only the TV's decoder shows that it
  fails as the error said. On the TCL TV in TV Bro, play Sync HEVC AAC and Sync HEVC Opus (staging
  library 5) from the start, several times each. Passes when: (1) no playback ends at the error; (2)
  within a few seconds of starting, the film plays on, its quality an H.264 one (the stats overlay, or
  the core's log's "unplayable" for the device); (3) a later playback of the same film starts on the
  twin with no hiccup; (4) an H.264 film plays as before. (`web/packages/player/src/decode-recovery.ts`'s
  `recoverFromDecodingErrors`; `abr-decoding.test.ts`)
  — passed 2026-11-06 by the owner, staging at "fix(web): the repoint dialog's Check press carries a click's key": *"The HEVC files play fine on the TCL tv
  now."*
- [ ] **VQ269** — the sound timing test finds a device's sound offset (the owner, 2026-11-06; the TCL
  TV plays sound some 400 ms late with Level loudness on, 200 ms with it off). Its beeps are a WAV
  made in the page, played through a video element and levelled as a film is, its flash drawn from
  the element's clock; tests prove the picture follows the player's moves, but only a device's
  speakers and screen show whether the beep and the flash meet as a film's sound and picture do. On
  staging, with Device tests on, on the owner's TCL TV in TV Bro (signed in by QR code), open This
  device → Sound timing test, press Start and move the sound until each beep comes with its flash,
  once with Level loudness on and once off. Passes when: (1) the page is reached from This device on
  the TV signed in by QR code; (2) the flash and the beep move together as the sound is moved earlier
  and later; (3) a film played after it, with Level loudness as in the test, has its speech in step
  with the lips; (4) on a computer's browser the two meet at 0, give or take 50 ms.
  (`web/apps/web/src/lab-sound.tsx`)
  Failed (3) 2026-11-06, the owner, staging at "fix(web): the repoint dialog's Check press carries a click's key": the test met at 0 ms on the TCL TV, but
  the library's sync clips need 200 ms (*"2 bars into the orange"*). Its flash is drawn by the page,
  so it misses the delay of the TV's video picture, which only a decoded film's frames carry.
  Corrected the same day (A62): the sync clips settle with the sound 300 ms *earlier*, Level
  loudness on or off, so the film's sound is the late one; the test still cannot stand for a film,
  whose sound and picture take a path the page-drawn flash does not.
  Superseded by VQ275: the page-made WAV it walks is gone; the sound timing test, kept as a page of
  This device's when the lab went (D555 §12), plays the server's clip as a film (`web/apps/web/src/sound-timing.tsx`).

- [x] **VQ270** — a film opened on a television in an Android WebView starts by itself (the owner's
  TCL TV in TV Bro, 2026-11-06: films opened paused, Level loudness on or off). Going full screen as
  the player opened used up the press, and the start gate's play about 3 s later was refused
  (`pressLive=false … fullScreen=true` in the core's log). The player now plays and at once pauses its
  video under the press, before asking for full screen, which unlocks the video in Chromium; a test
  proves the order, but only the WebView shows that the unlock lasts. On staging, on the TCL TV in TV
  Bro, open a film's page and press Play, once with Level loudness on and once off. Passes when:
  (1) the film goes full screen and starts by itself each time; (2) the core's log has no "the
  browser refused to start a film" line for either; (3) the Fire TV's Silk still starts a film at
  once, full screen, without a stall at the start.
  (`web/apps/web/src/start-refused.ts`, `web/apps/web/src/page-controls.tsx`)
  - Run 2026-11-06, the owner, the TCL TV in TV Bro, staging: (1) and (2) passed, levelling on and
    off. (3), the Fire TV's Silk, is not yet run.
  - Run 2026-11-06, the lead, the Fire TV Stick (AFTSSS) in Silk 138, staging, lead-tests: (3)
    passed. A film from its page's Play went full screen and played (`playingAfterMs=3507`), with
    no stall and no refused start in the core's log.
- [x] **VQ271** — a film resumed partway on the TCL TV, with Level loudness on, starts (the owner,
  2026-11-06: a film, resumed at about 28 minutes, never started with levelling on; with it
  off it played). VQ270's pause, which unlocks the video, was told to the server as the person's,
  paused at 0 before the resume moved the player, and a paused player is made only the half minute
  after where it paused: the levelled sound at 28 minutes was never made (`stopped at 0 ms` in the
  core's log, its chunks answered 425). That pause is no longer told. On staging, on the TCL TV in TV
  Bro, with Level loudness on, resume a film partway whose levelled sound has not been made there
  (one not played with levelling on before). Passes when the film starts by itself with sound within
  a few seconds, and the core's log shows no "planned no run of chunks: no player wants one" for its
  sound stream. (`web/apps/web/src/interest.ts`, `web/apps/web/src/start-refused.ts`)
  - Run 2026-11-06, the owner, the TCL TV in TV Bro, staging: the film resumed partway and
    started, Level loudness on and off.
- [ ] **VQ272** — a film the browser refuses to start says so in the core's log, with the page's press
  and full screen at that moment. Only a device whose browser refuses shows it: no test browser here
  refuses a start the player asks for. Seen once already: the owner's TCL TV in TV Bro on staging,
  2026-11-06, before VQ270's fix, logged "the browser refused to start a film (NotAllowedError …);
  pressLive=false … fullScreen=true", which found that cause. Passes when, on a device that refuses a
  start (a WebView with autoplay needing a press, opened without one), the core's log has that line
  with the press's age (`lastPress=… ms ago`) after the page saw a press. (`web/apps/web/src/start-refused.ts`,
  `web/apps/web/src/film-player.tsx`, `web/apps/web/src/client-main.tsx`)
- [x] **VQ273** — on a device whose Web Audio is late (D436), levelling keeps the sound in step.
  Only a device shows it: the lag is the device's own audio path, which no test browser has. On the
  owner's TCL TV in TV Bro, staging, Level loudness on, its kept latency over 100 ms: a loud film
  (one levelling lowers) plays its sound in step with the picture, and the volume bar shows the
  volume chosen, not the lowered one; a quiet film (one levelling raises) starts on its ladder, the
  core's log showing `levelling_raise`, and plays in step. Passes when both are in step to the eye
  and the ear, as the device lab's clips are. (`web/packages/player/src/gain.ts`,
  `web/apps/web/src/levelling.tsx`, `internal/core/playback/playback.go`)
  Not walked 2026-12-25 (the owner, on the TCL): "no longer relevant because we always level
  loudness now" — there is no Level loudness switch to turn on. Films the owner played on the TCL
  that day kept their sound in step; whether a loud one's volume bar shows the volume chosen was
  not reported. **Verified 2026-12-25** by the owner on the TCL: "The volume bar keeps its setting
  across plays of different videos", so it shows the volume chosen, not a lowered one; with the
  quiet film's 8 dB raise walked in step on 2026-12-14 (VQ274's note), both halves pass. The core's
  `levelling_raise` was not read: staging's log no longer holds those plays.
- [ ] **VQ274** — a node makes the server's own videos with the real FFmpeg (D435 §4). The tests run
  the fake FFmpeg, which writes no picture and no sound. On staging, with the node connected and no
  system library yet, ask for the sound timing clip (`GET /system-videos/sound-timing/h264-aac`, or the
  device lab's sound timing page). Passes when: (1) the node's log shows the make ending without a
  failure and `sound-timing.h264-aac.mp4` in its system folder; (2) a second ask, after the scan,
  answers `isReady: true` with a file; (3) the debug view lists the clip with its size, and its rebuild
  makes it again. (`internal/core/systemvideos/systemvideos.go`, `internal/node/systemvideo/`)
  Walked in part 2026-12-14 (the owner, the TCL TV in Berlin, staging, the device's offset at
  0 ms): "I turned level loudness on and off and it worked fine." Left open: whether the film
  was one levelling lowers or raises, the volume bar and the core's log were not looked at.
  Walked again 2026-12-14 (the owner, the same): "Tried it on a quiet movie that required 8db
  boost this time. It also worked. Setting the volume control persists across playbacks and
  films." Left open: a film levelling lowers, if the first was not one.
- [x] **VQ275** — the TCL TV plays the system clip from the sound timing test, and each beep lines up with its
  flash (D435 §6). Only a device shows its sound against its picture. On staging, on the TCL TV in TV
  Bro, open This device, then Sound timing test (`/this-device/sound-timing`), once VQ274 passes. Passes when the clip plays through
  the player as a film does, and each beep is heard with its flash, adjusting the player's sound
  offset if it must, the offset that lines them up noted here. (`internal/core/api/systemvideos.go`)
  Walked 2026-12-14 (the owner, the TCL TV in Berlin, staging): the clip plays and each beep is
  heard with its flash, the device's offset showing −300 ms. Left open: the player applied no
  offset until its Sound menu was opened (VQ494), so the offset that lines them up is not known
  to be −300 ms. To walk again with VQ494.
  Passed 2026-12-14 with VQ494's walk: the offset that lines each beep up with its flash on the
  TCL TV is 0 ms.
- [ ] **VQ276** — a tab moved to WebRTC by `?transport=webrtc` on the core's own origin tells its
  path, so its film page starts no preload (D260 §3's revision of 2026-10-28). The tests pass the
  move its path moves by hand; only the page's own start (`client-main.tsx`) hands it the page's.
  On staging, open the core's own address with `?transport=webrtc`, signed in, wait until the console
  says the media moved to WebRTC, then open a film's page. Passes when the page's elements show no
  hidden video and the core's log shows no chunk loaded twice when Play is pressed.
  (`web/apps/web/src/client-main.tsx`, `web/apps/web/src/transport-choice.ts`)
- [ ] **VQ277** — the overlay's 🔈 opens one row of sliders, the film's and each other person's, and
  Talk sits beside it, on each kind of device in a Watch Together session (D440 §2, §3). The tests
  draw the row and step it with commands in a DOM without layout, sound or a microphone. On staging,
  start a session with three people (the host on a laptop, the Fire TV and a phone joined), play a
  film full screen on each. Passes when, on each: 🔈 shows and opens the film's slider, marked by a
  film icon, then one slider per other person, each with their letter and their own colour, the
  same colour for a person on every device; on the Fire TV, Left and Right move the ring along the
  row with the focused person's name above, Up and Down change that voice's loudness audibly and
  nothing else, and Left from the film's slider or Right from the last closes it; on the phone, a
  drag moves each slider (an iPhone shows the volume buttons' note in the film's place, the people's
  sliders still working); Talk shows beside 🔈 on the laptop and the phone and not on the Fire TV,
  and turns the microphone on and off; and the host's dialog for a person, opened over the film,
  has no volume slider. Then, the session ended, play a film alone on each: 🔈 shows on the laptop
  and not on the Fire TV or the phone, as levels show only where there is mixing (the owner,
  2026-11-07). (`web/apps/web/src/volume-row.tsx`, `web/apps/web/src/player-menus.tsx`,
  `web/apps/web/src/together-voice.tsx`)
- [ ] **VQ278** — the film's level and mute on a cast's receiver are set from the phone (D440 §2,
  §5). Cast a film from the Pixel 3a to the Fire TV, its sound playing. Passes when the phone's cast
  page shows "The film's volume there, under the TV's own" with the film's slider at the TV's
  film volume; dragging it down lowers the film's sound on the TV audibly, the TV's own volume (its
  remote's buttons) untouched; Mute on the phone silences the film on the TV, and dragging the slider
  up turns it back on at the level dragged to, the film playing on throughout (a Chromium browser may
  pause a video unmuted by no press of its own: if the Fire TV pauses, record it in idiosyncrasies.md);
  and pressing Back on the TV to take control back, then casting again, starts at full volume, as the
  levels last for the session and are not saved. (`web/apps/web/src/cast-remote.tsx`,
  `web/apps/web/src/cast-receiver-sound.ts`, `internal/core/together/playback.go`)
- [ ] **VQ279** — a cast's remote chooses the receiver's subtitles, on a Fire TV from the Pixel, on
  staging. Cast a film with two subtitle tracks to the Fire TV and open the remote on the Pixel.
  Passes when the remote's Subtitles menu lists Off and both tracks, named as the TV's own menu names
  them, showing the one the TV shows; choosing a track shows it on the TV within a second or two and
  the remote's menu then shows it; Off takes the subtitles off the TV (D440 §5).
  (`web/apps/web/src/cast-remote-choices.tsx`, `web/apps/web/src/picture-panel.ts`)
- [ ] **VQ280** — a cast's remote plays the receiver's original, on a Fire TV from the Pixel, on
  staging, Show debug tools on. Cast a converted film to the Fire TV. Passes when the remote offers
  Play the original file, and pressing it has the TV play the file as it is, the remote's playback
  line then saying so; with Show debug tools off the remote offers no such button (D440 §5, D418 §4).
  (`web/apps/web/src/cast-remote-choices.tsx`)
- [ ] **VQ281** — a cast's remote's ⏮ plays the episode before, on a Fire TV from the Pixel, on
  staging. Cast the second episode of a season to the Fire TV. Passes when the remote's bar shows ⏮
  first, and pressing it has the TV play the first episode, the remote following it; cast a film or
  a first episode, and no ⏮ shows (D440 §5). (`web/apps/web/src/cast-remote-choices.tsx`)
- [ ] **VQ282** — a cast started from full screen leaves full screen for the cast's controls page,
  and that page carries Watch Together, the voices playing on across the change (D440 §5, §6, §8).
  The tests stub the Fullscreen API and a session's voice in a DOM without one. On staging, on a
  phone, host a session with the Fire TV's browser joined as a guest and the laptop joined, Talk on;
  play a film full screen on the phone and cast it to the Chromecast from the overlay. Passes when
  the phone leaves full screen and shows the cast's controls; the people's sliders (the laptop's and
  the Fire TV's person, each with their letter and colour) sit on the page and change their voices'
  loudness; Talk sits beside Watch Together's button and the laptop still hears the phone's voice,
  unbroken by the change; the button opens the dialog with the people and End, and no volume slider
  in it. Then on the laptop, as the guest, cast the film: its page shows the same row and button,
  the button's dialog holding Leave and no volume. Then, the session ended, on the phone the cast's
  controls show Watch Together's button alone. (`web/apps/web/src/together-on-the-remote.tsx`,
  `web/apps/web/src/cast-remote.tsx`, `web/apps/web/src/film-fullscreen.ts`)

- [x] **VQ283** — Firefox on the ThinkPad (Linux Mint, Firefox 158, wired) signs in to orpheum.cc
  (the owner, 2026-11-07, at 57f34e2d: "firefox now logs in and seems to work correctly. I also
  played a video for awhile"; Chromium on it played on across the deploy) after the deploy, five times in a row, with its WebRTC settings at their defaults (D441). Before,
  every attempt ended "can't reach the server from this network". Then Chromium on it and Firefox on
  the Mac still sign in. (`internal/core/rtcapi/rtcapi.go`)
- [x] **VQ284** — A hosted session stays on its device (D442) (the owner, 2026-11-07, on staging at "refactor(web): Watch Together's offers with no session here in one hook each": "VQ284: passed"). Start a session on the Mac, then open
  orpheum.dev on the phone, signed in as the same person: the phone does not host it, Cast on the Mac
  lists the phone, and the phone's Watch Together button says "Your session is on, on ‹the Mac's
  name›" with Move it here. Reload the Mac: it still hosts. Press Move it here on the phone: the
  phone hosts, and the Mac goes home saying the session moved to another of your devices.
  (`web/apps/web/src/together-mine.ts`, `internal/core/together/memberships.go`)
- [ ] **VQ285** — A Watch Together guest's full screen keeps our pieces over the film on Firefox for
  Android (the owner, 2026-11-07, the 11-20 batch's finding 1). The tests stub the Fullscreen API;
  only the device says whether Firefox for Android grants the stage's request made after leaving
  the video's own full screen, or fills the window instead. On staging, host a session on the Mac
  and join it on the Android phone in Firefox, signed in, as a member who may play and pause. Press
  the video's own controls' full-screen button: passes when the film ends full screen or filling the
  window with Full screen and Tap for sound over it, not Android's bare video. Then press our Full
  screen at the film's corner: the same, and pressing it again leaves full screen.
  (`web/apps/web/src/film-fullscreen.ts`, `web/apps/web/src/together-viewer.tsx`)
- [ ] **VQ286** — Our Cast receiver plays from away and becomes a cast target (the owner,
  2026-11-07: "initial chromecast support"; the steps: plans/navigation-and-widgets-answers-2026-10-27.md,
  "Chromecast test steps for the owner"). With the app registered at `https://orpheum.dev/cast/`
  and the Chromecast as its test device, from `/lab/cast` at the client origin the loader opens (`https://<core id>.orpheum-client-test.com/lab/cast`; `orpheum.dev` itself sends the browser on, and the core's own name sends the receiver no way to its core) in Chrome on the Mac:
  cast to our receiver, play a film on it with the sign-in sent (it plays from away, through the
  discovery, extending VQ58), then press Make it a cast target. Passes when the TV notes the check
  code this page shows, and after The TV shows the same both say it is a
  cast target; cast to our receiver again later and it is ready without pairing again. At home
  too, the TV's lines say it was served at `https://orpheum.dev`, not the core's client origin, and
  went over WebRTC, and the film plays (the 11-23 batch's item 3(d)).
  (`web/apps/cast-receiver/src/device.ts`, `web/apps/cast-receiver/src/lab.ts`, `web/apps/cast-receiver/src/reach.ts`,
  `web/apps/web/src/lab-cast-target.tsx`)
  The pairing passed at home (the owner, 2026-11-12, on staging, the 3rd-generation Chromecast, its
  Orpheum device removed first: "I saw the code, pressed \"they're the same\", and it now shows up
  in my device list. Playing a movie also works"). Still to do: the film played from away, through
  the discovery.
  Withdrawn 2026-11-26: the device lab is removed (D555 §12), and this page with it; nothing is left to walk. D288's pairing of a Chromecast through the lab goes too (the owner, 2026-11-25).
- [x] **VQ287** — A cast to the Chromecast plays and its remote works it (D434) (passed 2026-11-12 on staging at "fix(cast-receiver): a Chromecast takes the next cast after one is stopped", the owner's 3rd-generation Chromecast: play, pause and seek from the Mac's Chrome moved the TV, "it worked across multiple casts"; it took that fix and "fix(cast-receiver): a Chromecast plays the cast it leads, not only once its group says playing", and the loader's own copy of the receiver rebuilt, since `./staging quick` does not reach `orpheum.dev/cast/`). After VQ286, the
  lab's cast left running, open a film in another tab on the Mac, press Cast and choose the
  Chromecast. Passes when the film plays on the TV, the tab shows the cast's controls, play, pause
  and a seek there move the TV within a few seconds, and Stop casting stops it.
  (`web/apps/cast-receiver/src/device.ts`)
- [x] **VQ288** — A Fire TV ends a cast by its own Stop casting here (D446) (the owner, 2026-11-08, on staging at "chore(together): the removed CastMovedHere named as changing no behaviour": "VQ288 passes on the Fire TV"). Cast a film from a
  phone to the Fire TV, pause it there, then on the TV's remote press Up until Stop casting here is
  lit and press it; do it again with the film playing, and once on the ready page with nothing on.
  Passes when Stop casting here is never lit before an Up, the TV goes home each time, and the phone
  opens the film paused where it stood, plays on from there, or goes home with nothing on.
  (`web/apps/web/src/stop-casting-here.tsx`)
- [ ] **VQ289** — A cast started from a paused film opens paused on the Fire TV, and one press plays
  it (the owner, 2026-11-08: "We'll only keep it if it doesn't require a second press on the
  cast-to device"). On the phone, pause a film mid-way and cast it to the Fire TV; then cast one
  playing. Passes when the paused cast opens on the TV paused at the phone's place with its picture
  showing, a single Play on the phone's remote (and, separately, a single OK on the TV) plays it,
  with sound or the "Press OK to turn the sound on" note as any cast start gives; and the playing
  cast plays at once as before. (`web/apps/web/src/together-host.tsx`, `putOn`)
- [ ] **VQ290** — An admin reaches a library's settings from its gear (the owner, 2026-11-08). On
  staging as admin, open a library's contents and press its gear: passes when "Manage this library"
  stands below the dialog's choices with a clear space above it, not crowded against them, and
  pressing it opens that library's settings; signed in as a member who is not an admin, the gear's
  dialog has no such entry. (`web/apps/web/src/library-configure.tsx`, `library-configure.css`)
- [x] **VQ291** — The release image is built for amd64 and arm64 under one tag (the owner,
  2026-11-08, "do it now") (passed 2026-11-09 at `v0.3.2`: both architectures listed under the tag
  and `:latest`, amd64 run here, and the owner's Apple-silicon MacBook Air pulled the list by its
  digest and ran it natively, printing `v0.3.2`). Push the next version tag and approve its run. Passes when both
  architectures' jobs and the joining job pass, `docker buildx imagetools inspect
  ghcr.io/kstenerud/orpheum:<tag>` and `:latest` each list linux/amd64 and linux/arm64, and
  `docker run --rm --platform linux/arm64 ghcr.io/kstenerud/orpheum:<tag> --version` (on an
  arm64 machine, or a PC with QEMU) prints the tag. (`.github/workflows/release-image.yml`)
- [ ] **VQ292** — The server runs on a Synology DS218's Linux 4.4 and cgroup v1 (the owner,
  2026-11-09, the first Synology beta tester). On the DS218, DSM 7.2 or newer, with Container
  Manager installed by 007revad's ContainerManager_for_all_armv8 script, follow install.md's
  Synology section with v0.3.3. Passes when `uname -r` there says 4.4, all three containers come up
  (`orpheum-folders` exited 0, the other two healthy), the first admin is made with the setup code,
  a scan of a library of a few films finds them, a film the browser plays as it is plays from its
  start and after a seek, the System page names Landlock as the kernel's missing part of the sandbox
  (seccomp in force) and nothing else as failing, and the resource use the next hour shows the core
  and the node holding some memory, not none. Note how long a sign-in takes (argon2 at 64 MiB,
  three passes, on the A53s), and what a playback that needs an encode (a phone away from home, or
  Quality lowered by hand) does: stalls, a lower quality, or stops with a reason. Simulated on amd64
  under a seccomp filter answering ENOSYS to every call added after 4.4, where it all passed
  (2026-11-09). (`internal/platform/selfuse`, `docs/users/install.md`)
- [ ] **VQ293** — A machine too slow to convert says so, rather than stalling (the owner,
  2026-11-09, "put that in now because otherwise he won't know what's going on"; D457). On the
  DS218 of VQ292, with the release after v0.3.3, open the System page: passes when the node's
  Hardware encoding section says it converts video at some percent of the speed it plays, below
  110, with the warning that it is too slow to convert a film while it plays; the node's log at
  start has "this node measured how fast it encodes the lowest quality" with that percent, and the start
  took no more than a minute longer than before. Then play a film the browser plays as it is: it
  plays as before. Then play one that needs converting (HEVC in a browser without it): passes when
  the player says "This server can't convert this film fast enough to play it here" at once, with
  no stall and no encode running on the System page. Note the percent measured, and whether a film
  whose picture the browser plays but whose container it does not (an MKV of H.264) plays with its
  picture copied. (`internal/node/encode/speed.go`, `internal/core/chunks/offer.go`,
  `web/apps/web/src/system.tsx`)
- [ ] **VQ294** — A heavy stretch plays at full quality on a Fire TV with little memory (the owner,
  2026-11-11: "I just want to make sure we're not locking away full quality unnecessarily"; the
  11-22 batch's item 9). On staging, with the owner's Fire TV at .197, start /play/1504 afresh (a new
  playback, after the read-through has read its bytes in each second) and seek to about 3:15: passes
  when it plays past 3:25 at its 1080p rung without a stall, no bufferFullError in Silk's console,
  and the rung not stepped down; the chunks the player fetched around 200 s are each 5 MiB or less.
  (`internal/core/chunks/grid.go`, `internal/core/chunks/offer.go`)
  **Run 2026-11-11, 18:54 UTC, by the lead, on staging at "test(web): the Cast lab's test names
  Google's own CastContext and bare code to the lint": partly passes.** Played 3:15 to past 4:10 at
  1080p, no stall but the seek's own wait, no bufferFullError reported, the rung never stepped down,
  17 frames dropped of 1031. The grid is the sized one (pieces of 1.0 to 4.9 s where keyframes allow)
  but the source's keyframes stand about 10.4 s apart there, so pieces 34, 40, 41, 43 and 46 are one
  keyframe's run each, of 13 to 23 MB: the 5 MiB clause cannot be met by cutting at keyframes.
  Owed: the owner's call on that clause.
- [ ] **VQ295** — The banner's logo is drawn right after an iPhone turns (the owner, 2026-11-11: the
  laurel "stuck halfway between full and small mode"). On the owner's iPhone in Chrome, on staging:
  play a film, turn the phone sideways, go back home and turn it upright. Passes when the banner shows
  the laurel alone with the link's line under it alone, the places beside it and none under the tray;
  then turn it sideways: the wordmark, whole. (`web/apps/web/src/app-shell.tsx`)
- [x] **VQ296** — A film the browser will not start shows its controls, Play focused, and says why
  (the owner, 2026-11-11: "In Chrome it went black again"; the core's log: NotAllowedError,
  lastPress=581 ms ago) (passed 2026-11-11 on staging at "fix(web): an iPhone's Play page plays in
  the video its press readied", by its last clause: "It started automatically this time"). On the owner's iPhone in Chrome, on staging: open an episode's page and
  press Play. Passes when, should the film not start, the picture shows with the controls over it and
  the line "Paused — press Play to start.", and one press of Play starts it with its sound; where the
  film starts by itself, it passes too, and the line never shows. (`web/apps/web/src/player-overlay.tsx`)
- [x] **VQ297** — Chrome on an iPhone starts a film from its page's Play (the owner, 2026-11-11: "In
  Chrome it went black again") (passed 2026-11-11 on staging at "fix(web): an iPhone's Play page plays
  in the video its press readied": "It starts by itself on both browsers on iphone when I press play
  from the info page. With sound."). On the owner's iPhone in Chrome, on staging: open an episode's page
  and press Play. Passes when the film starts by itself, with its sound, and the line "Paused — press
  Play to start." does not show; then in Safari, the same. (`web/apps/web/src/video-pressed-for-play.ts`)
- [x] **VQ298** — A Fire TV stepped over a hole in what it loaded plays on (passed 2026-11-12 on staging
  at "feat(player): a heavy chunk of picture steps down alone, and the buffer is paced by bytes", by its
  first clause: no buffer-full flush at all; the run is under VQ300) (the owner's Fire TV,
  2026-11-11: stood still for good at 200.66 s, the next picture at 200.78 s, after a buffer-full
  flush). On the Fire TV at .197 in Silk, on staging, through its devtools
  (`adb forward tcp:9333 localabstract:amazon_silk_devtools_remote`): keep each SourceBuffer the page
  adds (`Page.addScriptToEvaluateOnNewDocument` wrapping `MediaSource.prototype.addSourceBuffer`),
  open a film's Play page, and once it plays, remove 0.12 s of the picture's buffer from 2 s ahead of
  the position. Passes when, reaching it, the film plays on within about 2 s, and the core's log of
  the playback notes "stepped over a 0.12 s hole". (`web/packages/player/src/holes.ts`)
  **Run 2026-11-11, 19:00 to 19:10 UTC, by the lead, on staging: does not reach holes.ts.** Silk
  ignored the new-document script (the native addSourceBuffer stayed); wrapping it in the live page
  and opening the film again from Continue watching kept both SourceBuffers. A remove 2 s ahead
  dropped 2.2 s (to the next keyframe), and one cut to end at a keyframe 6 to 7 s ahead left holes
  of 0.42 s and 0.33 s: each time the film played across without standing still, its frames there
  already read by Chrome's pipeline, so no "stepped over" note. One stall 3 s later, inside loaded
  picture, hls.js nudged (`skippedBy=nudge`), playing again 1.2 s on. A hole the pipeline has not
  read yet (10 s or more ahead) never coincided with a cut in the 14 s loaded ahead: a cut by hand is
  not how the flush made its hole. **Open until the 11-23 batch's item 4 is built** (the owner,
  2026-11-11: "leave VQ298 open for now and see how item 4 does"); then, on the test Fire TV stick,
  play film 1504, where the owner's stood still, through its stretch around 3:30.
  Passes when it plays on there: with no buffer-full flush at all, item 4's aim, or, where one still
  cuts a hole, holes.ts stepping over it within about 2 s with its "stepped over" note in the log.
- [x] **VQ299** — What the client's report-only Trusted Types policy would refuse reaches the core's
  log (the 11-22 batch's item 6) (passed 2026-11-11 on staging at "feat(web): the client's pages
  report what Trusted Types would refuse, to the core's log", in headless Chromium as `lead-tests`: run
  three times, the core logged "a page noted … the policy would refuse (require-trusted-types-for):
  Element innerHTML|<b>x</b>" once, page=/films). On staging, in Chromium or Silk, signed in as `lead-tests`: open
  /films, and in the console run `document.createElement("div").innerHTML = "<b>x</b>"`. Passes when
  the core's log carries "the policy would refuse (require-trusted-types-for): Element innerHTML|<b>x</b>"
  from the page, once however often it is run, and the page goes on working. The lines it logged
  before, unasked, are the sinks still to give a policy. (`web/apps/web/src/client-main.tsx`,
  `web/apps/web/src/policy-violations.ts`)
- [x] **VQ300** — A heavy stretch steps down only the chunks that do not fit, on a Fire TV with little
  memory (passed 2026-11-12 on staging, the Fire TV test stick and desktop Chrome) (the owner,
  2026-11-12, "yes agreed. Go ahead"; D464; the 11-23 batch's item 4, in place of
  VQ294's 5 MiB clause). On staging, with the owner's Fire TV at .197, over http (where Silk says no
  `deviceMemory`), start /play/1504 afresh and seek to about 3:15. Passes when it plays past 4:10
  without a stall but the seek's own wait and with no bufferFullError: the play report's link notes
  say "video buffer 31.5 MB … assumed (lowMemory)", "by room" as a heavy chunk nears, and either no
  step at all or "chunk N steps down from level …" for the few chunks of the 13 to 23 MB pieces, each
  quality switch back to the top within a chunk or two after it; the rest of the film plays at the
  1080p rung. Should a bufferFullError still come, passes when its note says "picture buffer refused:
  limit … lowered to …", and a second playback from 3:15 starts with "… learnt" in its first note
  and plays the stretch with no refusal. Then play the same stretch in desktop Chrome: no "by room"
  and no step-down. (`internal/core/chunks/playlists.go`, `web/packages/player/src/picture-room.ts`,
  `web/packages/player/src/forward-buffer.ts`)
  **Run 2026-11-12, 08:52 UTC, by the lead, on staging at "feat(player): a heavy chunk of picture
  steps down alone, and the buffer is paced by bytes": the Fire TV clauses pass, on the test stick at
  .150 (AFTSSS, Silk 138; .197 was off the network).** Seeked to 3:15 and played on to 6:38 with no
  stall, no bufferFullError and no refusal note; 28 frames dropped of 4976. The first note said
  "device memory unsaid, video buffer 31.5 MB, sound 2.1 MB assumed (lowMemory)". Chunk 40, held at
  the seek, is 22.8 MB alone, so the next two could not sit beside what was held in the room's
  28.3 MB: chunk 41 (21.3 MB) stepped down to level 3 and 42 (13.0 MB) to level 4, the forward
  buffer "by room" meanwhile; the picture showed 540p and 720p from about 3:21 to 3:38 and 1080p from
  3:39 on. Elsewhere chunk 2 (20.3 MB, at the film's start, to level 2) and chunk 62 (13.2 MB, to
  level 4) each stepped down alone. The owner, 2026-11-12, on the 17 s at 540p: "lowering quality to
  get through a bad stretch is preferable to stalls". **The desktop clause passes, 2026-11-12,
  09:16 UTC, by the lead, as `lead-tests`, in headless Google Chrome 156 on Linux (16 GB):** the first
  note said "device memory 16 GB, video buffer 100.0 MB … loads ahead 24.9 s (33.3 MB), by bytes";
  seeked to 3:15 and played to 5:12 at 1080p with no stall, no dropped frame, and no "by room" or
  step-down note.
- [x] **VQ301** — A staging deploy runs the staging directory's `after-up` once staging is up, so a
  loader's copy of the web client follows each deploy (the owner, 2026-11-12: "If we have changes that
  affect the orpheum-dev web client, we should be updating that as well"; the Chromecast had run the
  old receiver from the loader's copy after a deploy). Passes when `./staging quick`, with an
  executable `.staging/after-up` that rebuilds Connect's staging, prints "staging: running …/after-up",
  orpheum.dev's `/cast/` then serves the receiver this checkout builds, and without the file the deploy
  ends as before. (`staging`, after_up; `scripts/tests/test_staging.py`'s
  AfterUp tests)
  **Passed 2026-11-12, by the lead, on staging:** `./staging quick` brought staging up, printed
  "staging: running /home/karl/orpheum/.staging/after-up", and the hook rebuilt Connect's staging;
  orpheum.dev then served `/` and `/cast/` with the same bundles as this checkout's build. Called
  with no file, after_up returned 0; with a hook that exits 3, it said so and returned 3.
- [x] **VQ302** — A Chromecast chosen in Chrome's own picker plays the cast without a code (passed
  2026-11-12 on staging, the owner's attic Chromecast, after the receiver waited for its welcome) (D465 §2;
  google-cast.md §2, steps 2 and 3). On staging, with the owner's 3rd-generation Chromecast
  registered to staging's receiver application, open a film in Chrome on the Mac, press Cast, choose
  Chromecast under the separator, then the TV in Chrome's picker. Passes when the TV shows the film
  with no pairing code on either screen, the receiver's log there says "traded the grant: device …",
  play, pause and a seek in the tab move the TV within a few seconds, Stop casting stops it, and the
  TV is in none of Your devices' lists after. (`web/apps/cast-receiver/src/guest.ts`, `src/caf.ts`,
  `src/main.ts`)
- [x] **VQ303** — A Chromecast never registered to any application casts under production's
  application, which Google has published (passed 2026-11-12 on production, the owner: its
  registration removed and the Chromecast restarted, cast from Chrome on the Mac and from Chrome on
  the phone, over WebRTC through the discovery, once the receiver checked the core's answer without
  WebCrypto's Ed25519 and a request over a data channel ended without an empty message; orpheum.cc's
  page named `EF14EAE8`) (D465 §5; google-cast.md §2, step 5). With the owner's
  3rd-generation Chromecast's registration removed in Google's console, from Chrome on the Mac at
  production's loader, cast a film to it as VQ302 does. Passes when it plays as VQ302 passes, and the
  page's `orpheum-cast-receiver-app-id` is production's application, not staging's.
  (`orpheum-connect` `-cast-receiver-app-id`; `web/apps/web/src/discovery-page.ts`)
- [ ] **VQ304** — A TV with Cast built in, and a Chromecast with Google TV, cast under a grant (D465
  §2; google-cast.md §3, "Older receivers"). On staging, cast a film from Chrome on the Mac to an
  Android TV or Google TV set, then to a Chromecast with Google TV. Passes when each plays the film
  with no code, its receiver's report names the engine it runs, and play, pause and a seek move it as
  VQ302's do. (`web/apps/cast-receiver/src/guest.ts`, `src/old-engine.ts`)
- [x] **VQ305** — Chrome on Android casts to a Chromecast under a grant (passed 2026-11-12 on
  staging, the owner) (D465 §3). On staging, on the
  Pixel 3a in Chrome, open a film, press Cast, choose Chromecast, then the TV. Passes when the TV
  plays it with no code and the phone's controls move it, and the menu on Firefox on the same phone
  offers no Chromecast. (`web/apps/web/src/google-cast.ts`)
- [ ] **VQ306** — A Chromecast at a house that is not the core's casts through the discovery (D465 §2).
  With the Mac and a Chromecast on a network away from the core, Show debug tools on and the Cast
  menu's Show cast log ticked, cast a film as VQ302 does. Passes
  when it plays, and the receiver's log says it connected over WebRTC through the discovery, its
  first offer proven by the grant. (`web/apps/cast-receiver/src/guest.ts`, `src/reach.ts`;
  `web/packages/sdk/src/core-target.ts`)
- [ ] **VQ307** — A grant already traded buys nothing a second time (D465 §2; google-cast.md §3, "A
  listener on the network"). On staging, once a Chromecast plays a cast under a grant, take that
  grant from the sending tab's DevTools (the answer to `POST /me/casts/guest-grants`) and send it in
  a guest launch to a second Chromecast from a second Chrome on the same network. Passes when the
  second receiver answers that it failed, the first cast keeps playing, and no second device appears
  in the owner's devices. (`internal/core/api/guest_receivers.go`)
- [ ] **VQ308** — A cast to one's own browser receiver asks nothing there (D468). On staging, from
  the Pixel 3a, cast a film to the testing Fire TV's Silk, its Orpheum page pressed since it loaded
  (an OK on any of its buttons). Passes when the film plays there at once with sound, nothing asked,
  and the phone becomes the remote at once. Then reload the Silk page and, pressing nothing, cast
  again: "Press OK to start" fills the TV's screen, the phone already the remote; one OK starts the
  film full screen with sound (`logEvent=fullScreen answer=entered by=key`, `playedWithSound`), and
  an arrow pressed first leaves OK still starting it. (`web/apps/web/src/live.tsx`, `cast-start.tsx`)
- [ ] **VQ309** — A registered person's password is reset by a link from their page, one at a time,
  live an hour (D466). On staging, signed in as `admin`, open a tester's page (Users, then the
  person) and press New reset password link, then Make a reset link: the link and its QR code
  show, and the page says until when it is live, an hour on, with Cancel and Renew and no New
  reset password link. Reload the page: the time, Cancel and Renew stay, the link does not. Open
  the link on another device (the Pixel 3a, by the QR code) and set a new password: the tester's
  other sessions are signed out, the old password no longer signs in, the new one does, and the
  page no longer says a link is live. Make another, press Renew: a new link and QR code show and
  the first link, opened, says it does not work. Press Cancel: the page says no link is live and
  the renewed link does not work either. Last, set `passwordResetLinkLifeMinutes` to 2 in Settings
  (the advanced view, Accounts), make a link and open it after three minutes: it does not work,
  and the page no longer says one is live. Passes when each step reads so.
  (`internal/core/auth/accounts.go`, `web/apps/web/src/user.tsx`)

- [ ] **VQ310** — The AirPlay lab plays a film on the owner's Mac, each way, and Stop revokes it
  (airplay.md's spike). On staging, as admin, turn on Settings, Diagnostics, Offer the AirPlay lab
  (Show advanced settings), and Show debug tools on the account. On the Mac, turn on AirPlay Receiver
  (System Settings, General, AirDrop & Handoff). From Safari on the iPhone (or a second Mac), open
  the lab at the staging core's own address or through orpheum.dev, either way with the iPhone at
  home, reaching the core at its LAN name, which the Mac reaches too (over WebRTC alone the lab says
  AirPlay cannot work), and open Experimental, AirPlay. Pick a film, Play here, open the AirPlay menu and wait for "Grant:
  …", then press Way A and choose the Mac; Stop; Play here again, the menu, Way B and the Mac. Passes
  when, each way, the picker opens at the press, the Mac plays the film from about where it was,
  the log shows `webkitcurrentplaybacktargetiswirelesschanged, wireless true`, and Stop answers "1
  grant(s) revoked" and the Mac stops within a few chunks. Note which way worked, the sound the Mac
  played, and the log of each. (`web/apps/web/src/lab-airplay.tsx`, `src/lab-airplay-steps.ts`)
  **Run 2026-11-13, with the grant on the reached name** (the owner, iPhone to MacBook): Way B
  passes: the Mac (`AppleCoreMedia`, its own address) fetched the master, both streams and every
  chunk under the grant, all answered 200, and played. Way A fails: the iPhone's second element
  fetched and played the grant's chunks itself, and the Mac asked for nothing. At Stop the Mac
  stopped at once (a second Way B run). Open: Way A only, which the player does not need.
  **Second run, 2026-11-13 11:40 to 12:01** (airplay.md, "The lab's second run"): films 2, 8, 13, 27
  and 33 play with sound by Way B, seeking and pausing from the iPhone; the Mac plays on with the iPhone
  locked or in another app, and stops as Safari comes back (unlocking, or returning to it).
  Withdrawn 2026-11-26: the device lab is removed (D555 §12), and this page with it; nothing is left to walk.

- [ ] **VQ311** — Cast to this device signs a device in for one cast, and it is let go as the cast
  ends (D469). On staging, open orpheum.cc on a television's browser (the TCL or the Fire TV) and
  choose Get a code; scan its QR code with the phone, signed in. The phone offers Claim this device,
  Cast to this device and Cancel: press Cast to this device. Passes when the phone says it starts the
  cast and then shows its home page casting to the television; the television shows the cast's ready
  page, and a film chosen on the phone plays there with sound; the television is in no list of the
  person's devices. Then three ends, a new code each time: Stop casting on the phone; close the
  television's page; and pause the film for 30 minutes. Each time, the television's page is signed
  out within a minute or so (the third: a little after the 30 minutes), and the phone is told the cast
  ended. (`web/apps/web/src/device-activation.tsx`, `src/app.tsx`, `cmd/orpheum/casts_gone.go`)
  **Walked in part (the owner, 2026-12-14, the 65 inch TCL in TV Bro, staging):** a cast by code
  played there and the phone's remote worked it, and the television took control back at its Take
  back control button, clicked with TV Bro's pointer. The three ends were not reported, so the item
  stays open. Found on the walk: Mute and then Volume down on the phone's pad left Mute stuck and
  Volume down dead until Mute was pressed a few times (the plan file's "Next batch: Mute then
  Volume down sticks on a cast's remote").
  **Two of the three ends walked (the owner, 2026-12-14, the same):** "Stopping from the phone
  works. Closing the tab on the TV causes the phone to search for it for 30 seconds, and then it
  goes back to the phone, although the phone is now paused even though the tv was playing when I
  closed the tab." The film coming back paused is what D555 §5 decided for every end of a cast of
  a person alone; the owner is asked whether a receiver lost while playing should play on. Left
  open: the 30 minutes' pause, and whether the television's page was signed out after each end.
  **The 30 minutes' pause, not walked yet (2026-12-14):** the owner left "the cast paused on the
  TV" at about 19:31 UTC. Neither server held a cast then: staging's last began 18:25:27 and the
  hub ended it at 18:36:53, `why=receiverGone`, and production's log has no cast line from 18:20
  to 20:03. A phone opened staging at 19:28:07 for 36 seconds, its page reloading once onto the
  newer client, and cast nothing. So what stood paused on the television was a page whose cast had
  ended an hour before, and nothing of the pause was exercised; the third end stays open.
- [ ] **VQ312** — On a Fire TV, the films list's alphabet rail is reached at once, even while the
  list is still being drawn (the 11-24 batch's item 12). On the upstairs Fire TV, open Films, sorted
  by name, and as soon as the first row shows press Right along it to its last poster and once more:
  the highlight is on the rail's letter within a moment, not seconds later. Press Down a few times
  and Left back to the posters: each move follows its press, no press needing another to catch up.
  Again after the list has settled, a few minutes later. Passes when no move waits.
  (`web/apps/web/src/alphabet-rail.tsx`; idiosyncrasies.md, "Silk lays the page out each time a key
  focuses a button")
- [ ] **VQ313** — On a Fire TV, every button over a long list is reached at once, as the rail's
  letters are (the 11-25 batch's item 12). On the upstairs Fire TV, open Films and, while its
  posters are still being drawn, press Down past the last poster drawn into the blank ones, and Up
  to the banner: Libraries, the menu, and Sort and filter. Open Sort and filter and move through its
  name, Sort, the chips, Unwatched and Clear, and open Sort's choices. Each move follows its press,
  none taking a third of a second or more, the first after the page opens no slower; OK and Space
  still press each one. Passes when no move waits. (`web/apps/web/src/button-by-role.tsx`;
  idiosyncrasies.md, "Silk lays the page out each time a key focuses a button")
- [ ] **VQ314** — An encoded quality plays on from the copied picture with no hole at the step, and
  the node's Quick Sync encodes at the source's time base (the 11-25 batch's item 5). On staging,
  after the deploy (each encoded store is made again at its next play), play a Matroska film on the
  upstairs Fire TV from its start for ten minutes, on a link where it steps between its top quality
  and an encoded one (the finding of 2026-11-12 had nine holes in 563 s). Passes when the player's
  log shows no hole skipped at a step, the node's log shows the encodes made on Quick Sync, not
  fallen back to x264, and an MPEG-TS film's encoded quality plays as well.
  (`internal/node/chunks/arguments.go`, `encodeTimeBase`; idiosyncrasies.md, "The `segment` muxer
  repeats each picture once a tick of an encoder given the source's time base")
- [ ] **VQ315** — D473's AirPlay, from Cast's menu, plays on an AirPlay receiver with no lab
  setting, from the receiver's and the sender's addresses alone (D474), and comes back to the phone; a receiver that gives up
  is logged as gone. On staging, after the deploy, on the iPhone in Safari, play a film, open Cast
  and press AirPlay, and pick the MacBook; seek and pause from the iPhone, then let it wait 10
  minutes. Then play it again on the Mac, open Cast and press Stop AirPlay; then AirPlay again and
  choose the iPhone in the picker. Passes when it plays with no setting turned on; at Stop AirPlay
  and at choosing the iPhone, the film plays on in the iPhone's page from where the Mac stood,
  paused if it was paused, and the core's log shows no more requests under the grant from the
  iPhone; after Apple's idle drop the iPhone's page holds the film where it stood; the core's log shows each `airPlayRequest` from the Mac's address or the iPhone's alone (the
  iPhone's first, as Safari fetches the master before the Mac, which D474 serves), with no grant
  in it; a chunk not made yet is answered once made or after the 30 s hold, never 425 in under it;
  and a request the Mac gave up on is logged `clientGone`, not as answered 425 or 500. Then present
  the grant's master from another machine on the LAN: it is answered not found.
  (`internal/core/auth/airplay.go`, `admits`; `internal/core/api/airplay.go`, `loggingAirPlay`;
  `internal/core/api/chunks.go`, `relayChunkFile`; `web/packages/player/src/airplay.ts`,
  `playOnAirPlay`; `web/apps/web/src/airplay-entry.tsx`, `web/apps/web/src/ladder-playback.ts`)
  **Part seen 2026-11-29 (the lead, the test iPhone on iOS 18.5 driven through WebDriverAgent,
  signed in on staging, film 206, the receiver UxPlay 1.73 on the NUC7):** the walk's first try
  found Cast's menu offering no AirPlay at all on the Play page, on the direct path: the page's
  player was offered to AirPlay only "with controls", which no page composed (fixed, with
  `play-airplay.test.tsx`). After the fix: AirPlay is in Cast's menu with no setting on; a touch on
  it shows Safari's picker; picking the receiver, the page's film is wireless, its Cast button reads
  "Playing on AirPlay" and its menu "AirPlay controls" alone; the core logs the grant and the
  iPhone's fetches of the master and both playlists, 200, with no grant in them; AirPlay controls,
  then the iPhone, and the film plays on in the page from where it stood, Cast offering AirPlay
  again. **Still to see, on an Apple receiver:** the receiver's own playing, seeking and pausing,
  the idle drop, `clientGone`, and the master refused to another machine: UxPlay takes HLS from
  YouTube's app alone ("Unsupported HLS streaming format"), so it fetched nothing.
- [ ] **VQ316** — On a lossy network, the core's data link keeps answering within the page's 40 s:
  each SCTP resend waits at most 3 s and the send window stays at least four packets. On the next
  train (or a phone on a link that loses most full-size packets), after the deploy, play a film
  over the core's WebRTC path. Passes when the page keeps loading, slowly if it must, with no
  "nothing came for … in 40000 ms", and the core's "rtc connection ended" lines read `cwndBytes`
  of 4764 or more. (`internal/core/rtcapi/rtcapi.go`, `sctpResendCeiling`, `sctpLeastWindowBytes`;
  idiosyncrasies.md, "pion's SCTP backs its resends off to 60 s and narrows its window to one
  packet")
- [ ] **VQ317** — A phone's page back from another app draws at once. On the Android phone, Chrome
  and then Firefox, on mobile data, after the deploy: open Home over the core's WebRTC path, switch
  to another app for over a minute, and come back; then the same on a film's page. Passes when the
  page stays drawn, with no black and no "something went wrong that this app doesn't expect", and
  the page's steps say a connection gone because "its page went unrun for … ms" and another up within
  a few seconds. (`web/packages/sdk/src/rtc-peer.ts`, `coreHoldsSilentMs`;
  `web/packages/sdk/src/rtc-connect.ts`, `onWayBack`; idiosyncrasies.md, "A phone freezes a page in
  the background")
- [ ] **VQ318** — D482's exception reaches the transport from the app's own start. On the Android
  phone, Chrome, after the deploy, over the core's WebRTC path: with a film playing, then with the
  cast remote on screen, put the page in the background for over two minutes while the core drops
  its connection, and come back. Passes when the page's steps show tries on the shown schedule
  throughout, where the same page on Home shows tries 10 s apart and none after its first two
  minutes hidden. The wiring in `web/apps/web/src/client-main.tsx` (createHiddenNeed handed to the
  transport on the core's own origin and to the loader through setNeededHidden) runs as the module
  loads, with no seam a test can pass a fake through without mocking the app's own modules.
- [ ] **VQ319** — Subtitles leave the film showing on an Android phone. On the Android phone, Chrome,
  after the deploy: play a film with subtitles on, the overlay hidden, and wait for a subtitle. Passes
  when the film stays drawn under the subtitle, not black with a line of it showing. Only the phone's
  compositor shows the fault; the browser test checks the canvas's opacity
  (`web/apps/web/src/film-stage.browser.test.tsx`; idiosyncrasies.md, "Chrome on Android draws a playing
  video black under a fully opaque canvas over it")
- [ ] **VQ320** — A try to connect survives the page being shown again (D484 §2), and VQ317 still
  holds. On the Android phone, Chrome, on mobile data with a weak signal (or the netem flap profile),
  after the deploy, over the core's WebRTC path: make the core drop the page's connection, and while
  the page tries again switch to another app and back every few seconds for half a minute. Passes when
  the page's steps show a connection up within one connect's time of the drop, not a run of tries
  failed with "the browser came back online, or its page was shown again"; then VQ317's steps pass
  as before. Only a real phone's freezing and showing of a page plays both together; the unit tests
  play each apart (`web/packages/sdk/src/rtc-network-loss.test.ts`; `rtc-transport.ts`, `backOnline`).
- [ ] **VQ321** — Over WebRTC a read comes gzipped and the page inflates it (D483), on the devices
  that browse over WebRTC. On the Fire TV (Silk), the TCL TV (TVBro), the Android phone and the
  Chromecast, after the deploy, over the core's WebRTC path: open Home and a library, then a film's
  page. Passes when each shows as before, none of them blank or failing to read its answer, and,
  where the browser can be inspected (the phone's Chrome, remote debugging), `"DecompressionStream" in
  globalThis` is true there; a browser without it asks for no gzip and shows them as before. Only a real device's browser shows whether it has DecompressionStream
  and inflates a stream piped through it; the unit tests run Node's
  (`web/packages/sdk/src/rtc-request-gzip.test.ts`; `internal/core/api/rtc_test.go`).
  Passed on the TCL TV (the owner, 2026-12-14, the 65 inch TCL TV in Berlin, TV Bro, staging):
  "Nothing failed." The Fire TV, the phone and the Chromecast are still to walk.
- [ ] **VQ325** — On a link that is up and carries nothing, the loader's page opens as kept within
  about 2.5 s (D486). On the Pixel 3a, Chrome, open a household's link under staging's loader once
  on Wi-Fi, so its worker keeps the page; then on a link that drops every packet but stays up (the
  router's firewall dropping the phone's traffic to the discovery, or Android's network shaping at
  100% loss), open the link again. Passes when the connecting screen shows within about 3 s, not a
  white page, and once the link is back, the visit after opens the page the origin answered late.
  Only a real browser's navigation and worker lifetime show it; `sw.test.ts` checks the race
  (`web/apps/web/src/sw.ts`, `loaderPage`)
- [ ] **VQ330** — D487 on a real dead zone. On the Android phone, Chrome, after the deploy, over
  mobile data: play a film at the quality the link chooses, then take the phone where it has no
  signal (or turn mobile data off) for a minute, and back. Passes when the play report's notes on its
  link say "loads deeper ahead: its link was out …" with the outage's length and its first sign, then
  targets "by deeper" or "by deeper bytes" well past 30 s, and the stats show the buffer ahead
  growing past a minute while the film plays on; and when a second outage of a few minutes soon
  after plays through what was loaded, or stalls only once that runs out. The tests fake hls.js and
  the clock; only a phone shows the browser keeping the bytes and the link bringing them.
- [ ] **VQ331** — D487 holds within a 1 GB Fire TV's memory. On the Fire TV Stick, after the deploy:
  play a film, pull the network for 20 s and restore it, and play on for ten minutes. Passes when no
  "buffer full" note follows the "loads deeper ahead" note, or, if one does, one alone, its cut kept
  after, with no stall from it; the notes show the target the sound's memory allows (its limit,
  unshown, VQ121).
- [ ] **VQ332** — D487's ten minutes on a journey. On the Android phone over mobile data, on a train
  or car journey through known dead zones: play a film for half an hour. Passes when the notes show
  each "loads deeper ahead" after an outage and "loads ahead as before" only after ten minutes with
  none, and the person tells whether a dead zone came back within those ten minutes or after them,
  which says whether `deeperForMs` is long enough.
- [ ] **VQ333** — The node keeps up with a deep player. On staging, after the deploy, a film not yet
  made at the quality chosen: from the Android phone, drop its link for 20 s mid-film and restore it.
  Passes when the core's log shows the node's run following the player's requests past its usual 60 s
  ahead (chunkLookaheadSeconds), with no chunk answered 425 for long, and the player's notes show the
  target reached; if the node falls behind, the player waits on 425s where it should have loaded.
- [ ] **VQ334** — D488's cap holds a phone's data use. On the Android phone, Chrome, after the
  deploy, over mobile data: in ⋯ choose 0.6 GB per hour under "Data use on mobile data", then play a
  film from its start for 30 minutes. Passes when the stats show it playing the 1200k rung or lower
  throughout, never higher, its first chunk too; Android's data use for Chrome grows by about 0.3 GB
  (no more than a little over); and "Play the original file" is not offered. The tests fake hls.js;
  only a phone's own count shows the data a film uses.
- [ ] **VQ335** — A cap chosen mid-film, and lifted. On a laptop over Wi-Fi, a film playing at its top
  rung: choose the lowest figure in ⋯. Passes when the stats show the next chunk at the lowest rung
  and the play report's steps say "the device's data cap"; then, No limit chosen, the quality climbs
  back by the step-up within a minute or so, and "Play the original file" (debug tools shown) is
  offered again.
- [ ] **VQ336** — A phone moving between networks mid-film. On the Android phone, Chrome, with a cap
  of 0.4 GB per hour on mobile data and No limit on Wi-Fi: play a film at home on Wi-Fi at its top
  rung, then walk out of the Wi-Fi's reach (or turn Wi-Fi off) and back. Passes when ⋯'s line reads
  "Data use on mobile data" off the Wi-Fi, the next chunk drops to the 700k rung or lower with the
  step "the device's data cap", and back on Wi-Fi the line reads "Data use on Wi-Fi" and the quality
  climbs back by the step-up. Only Chrome on Android tells the kind of network; the tests fake it.
- [ ] **VQ337** — A film playing its own file when a cap starts to hold (D489). On the Android phone,
  Chrome, with a cap of 0.4 GB per hour on mobile data and No limit on Wi-Fi: on Wi-Fi, choose ⋯'s
  "Play the original file", then turn Wi-Fi off. Passes when the film, after a moment's hold, plays
  on from where it stood (not from its start) on its ladder at the 700k rung or lower, and ⋯ lists
  the caps again. Then play a film added minutes ago, before its ladder is ready, on mobile data:
  passes when it plays (its own file) rather than saying it cannot be converted.
- [ ] **VQ338** — ⋯'s Data use submenu on the TV's D-pad (D490). On the Fire TV, Silk, a film
  playing on its ladder: open ⋯, move to "Data use: No limit ›" and press OK. Passes when ⋯'s list
  is replaced by "‹ Data use", No limit and the rungs, with the highlight on the current choice and
  the whole list inside the screen; Left, then the remote's Back (which Silk sends as the browser's
  Back), each return to ⋯'s own list with the highlight on "Data use: …", ⋯ still open and the film's
  page not left; Right on the entry opens it again. A choice of a rung closes ⋯, and the entry then
  reads "Data use: 0.6 GB per hour ›" (or the rung chosen).
- [ ] **VQ339** — ⋯'s Data use submenu on a phone and a laptop (D490). On the Android phone, Chrome,
  and on a laptop's browser, a film playing on its ladder: tap or click "Data use: … ›" in ⋯. Passes
  when the submenu's list takes ⋯'s place inside the screen, its "‹ Data use" row returns to ⋯'s
  list, and on the phone the system Back returns from the submenu to ⋯ rather than closing ⋯ or
  leaving the film; Escape on the laptop closes ⋯ whole.
- [ ] **VQ340** — The film's own picture played under a cap at or above its rate (D491). On a laptop
  over Wi-Fi, debug tools shown, a film whose own picture the browser plays (an H.264 MP4, say) on its
  ladder: open ⋯'s data use. Passes when its list's first figure after No limit is the own picture's
  (above the 6000k rung's 2.7 GB per hour, for a film of a higher rate), and, that figure chosen, the
  stats show the film's own picture playing again within a minute or so; the next figure down
  chosen, the next chunk is the 6000k rung's or lower. Only a browser's own playback shows which
  picture hls.js loads; the tests fake it.
- [ ] **VQ341** — A phone playing a film's own file within a cap, moving to a lower one (D491). On
  the Android phone, Chrome, with a cap of 0.4 GB per hour on mobile data: on Wi-Fi, choose ⋯'s
  highest figure on a film of a high rate, then play a film whose file is of a lower rate (a smaller
  file of the same length). Passes when ⋯ offers its "Play the original file" (debug tools shown),
  which plays its own file with no move; then, Wi-Fi turned off, the film plays on from where it
  stood on its ladder at the 700k rung or lower.
- [ ] **VQ343** — A capped phone starts a new film on a rung under its cap (D493 §3). On the Android
  phone, Chrome, on mobile data with ⋯'s data use on mobile data at 0.4 GB per hour, debug tools
  shown: play a film not played on it before, whose ladder is ready. Passes when the stats show its
  first chunks at the 700k rung or lower from the start, not the top first, and the core's log's
  `playbackStarted` says `networkKind=mobile`, `dataCapKbps` the cap and a `ladderQuality` under
  it. Only a phone's own network says it is on mobile data; the tests fake it.
- [ ] **VQ344** — A cap holds after a reload and a core restart (D493 §2, §4). On the Android phone,
  Chrome, with a cap chosen on mobile data: reload the page, then have the core restarted (staging),
  and play a film on mobile data. Passes when ⋯'s data use shows the cap chosen, and the film starts
  under it as VQ343 has it. Then, on a browser whose cap was chosen before D493 (one kept only in
  its storage), the first sign-in page after the update keeps it on the core: the devices' list
  (or the log's `dataCapsSet`) shows it.
- [x] **VQ345** — The TV's sound delay survives (D493 §1). On the owner's TCL TV, whose sound delay
  was set before D492's revert: open a film. Passes when the player's and ⁝'s sound timing show the
  delay set on it, and the sound plays that much later, as before.
  Walked 2026-12-14 (the owner, the TCL TV in Berlin, staging): "Sound delay is still at -300ms
  and is synced with the video at this offset." The delay is kept. Left open: the same walk showed
  the film played no offset until its Sound menu was opened (VQ494), so the sound in step was the
  sound at no offset. To walk again with VQ494.
  Passed 2026-12-14: the delay set on the television had survived, and with VQ494's fix the film
  plays by it; the owner then set it to 0 ms, where the television is in step.
- [ ] **VQ346** — An own picture given up survives a core restart (D493 §5). On a device whose
  player gives a film's own picture up (the Fire TV on an HEVC film, say), debug tools shown: play
  the film until it moves to the twin, then have the core restarted (staging), and play it again.
  Passes when the stats show the twin's picture from the start, with no give-up again.
- [x] **VQ347** — No control of the overlay just shown takes a tap, in full screen too (the owner,
  2026-11-15, option a, widened to every control: "it only works in non fullscreen mode"). On the
  owner's Android phone, Chrome, on staging, a film playing full screen: tap the picture to show the
  controls and, at once, tap the scrub bar far from where the film stands; again with Play/Pause,
  Next, Forward, the ⋯ menu, the volume and Full screen; and drag along the bar at once. Passes when
  for 0.2 s after the controls show none of them does anything, the drag begun in it moves
  nothing to its end, and a tap or a drag on any of them a second or more after works as before. — done 2026-11-15 by the owner, on their Android phone at 0.2 s: *"0.2s feels right"*.
- [x] **VQ348** — Next and Previous in full screen show no flash of the top bar (the owner,
  2026-11-14, on VQ267). On the owner's Android phone, Chrome, on staging, an episode of a series
  playing full screen: press Next, then Previous, several times. Passes when the screen stays black
  between one episode and the next each time, with no glimpse of Orpheum's top bar, and each episode
  plays full screen as before.
  **Passed 2026-11-15 (the owner, the Android phone, Chrome, staging):** "it no longer flashes the
  top bar".
- [x] **VQ349** — A deploy leaves no black page at a client origin (the 11-26 batch's item 1). On
  the owner's Android phone, Firefox, with orpheum.dev opened on staging before: have staging
  updated by `./staging quick`, then type orpheum.dev and go on to the core. Passes when the client
  shows, with no reload by hand: at once, or after a black wait of up to half a minute while the new
  release's files come. If it took the wait, the core's log should show the reload's note, "the page
  reloaded, once: the code of its loader's role at a client's origin did not load, asked twice …";
  a page that stays black past a minute fails it (`part-load.ts`, fix(web): the page reloaded for
  its code asks on until it comes, under an address of its own).
  **Passed 2026-11-15 (the owner, the Android phone, Firefox, staging, after `./staging quick`):**
  "passed". The core's log holds the reload's note once in that time: the page took the reload and
  the asking after it.
- [x] **VQ350** — A page that waits for its code after a deploy shows Loading…, not a black page
  (the owner, 2026-11-15: "show loading"). On the owner's Android phone, Firefox, with orpheum.dev
  opened on staging before: have staging updated by `./staging quick`, then type orpheum.dev and go
  on to the core. Passes when, should the page wait for the new release's files (the core's log
  shows the reload's note, as in VQ349), it shows "Loading…" within about two seconds of opening
  and while it waits, not a black page, and the note goes as the client shows, leaving nothing of it
  on the client's page. A page that comes at once shows no note, nor a flash of one (`part-load.ts`
  loadRole, `partNoteAfterMs`). The same holds for the page's own first code, the loader's or the
  client's, which the shell waits for (`loadPart`, `shellNote`): with the core's own address
  opened in a second tab before the update, reload that tab after it; should it wait for its code
  (the core's log shows the reload's note for its part), it shows "Loading…" in English, whatever
  the page's language (the owner, 2026-11-15: "Untranslated is fine"), within about two seconds and
  while it waits, and the note goes as the page draws. — done 2026-11-15 on the Pixel 3a in Chrome 157 by the lead, with the wait forced over CDP (a deploy of the commit staging already ran left no file missing): the note came 2.0 s into each wait, the role's and the shell's, and went as the page drew; a quick page and a recovery after one failed ask showed none. The owner: *"I'd pass it"*.
- [ ] **VQ351** — Home left empty by a dropping link fills by itself once the connection is back
  (the 11-27 batch's item 1; the owner, 2026-11-15: "Yes have the home page reload"). On the
  owner's Android phone, Firefox, on staging, at the core's own address over WebRTC, as on VQ350's
  run: open it at Films in a new tab, so the tab holds no answer of Home's; turn mobile data and
  Wi-Fi off, go to Home and wait on the heading alone for about three minutes, until its read has
  failed; then turn Wi-Fi back on and touch nothing. Passes when Home's rows draw by themselves
  within a few seconds of the connection being back, with no reload by hand, the core's log showing
  "a WebRTC connection to the core is back after … ms" just before. Again as on VQ350's run, mobile
  data on: reload Home and turn Wi-Fi off and on a few times as it loads, ending on; the rows draw by
  themselves, and once drawn stay drawn (`use-resource.ts`'s readAgainIfFailed, `client-reaches.ts`'s
  ownOriginPathBack).
- [ ] **VQ352** — A held scrub bar holds the overlay (the 11-27 batch's item 3; the owner,
  2026-11-15: "The hide timer should not be running while I'm holding the scrubber bar"). On the
  owner's Android phone, Chrome, on staging, a film playing full screen: tap the picture to show the
  overlay, then hold the scrub bar and drag slowly along it for 5 s or more, resting the finger now
  and then. Passes when the overlay stays the whole time the finger is down, and hides about 3 s
  after the lift, or about 3 s after the film shows the new place where it takes longer to come.
  Then the same with the phone turned so the film fills the window without the browser's full
  screen (`held-down.ts`, `hideAfter`; fix(web): a held scrub bar holds the overlay, and its lift
  starts the overlay's time again).
- [ ] **VQ353** — The original chosen on a link too slow for it starts at once on a lower rung,
  then moves to the original by itself (the 11-27 batch's item 2; the owner, 2026-11-15: "Better
  to start on a lower rung and then go back up later"). On the owner's Android phone, Chrome, on
  staging, with Show debug tools on, over a link slower than about 1.4 Mb/s (mobile data held to
  it, or a throttled Wi-Fi): play staging film 279 (a 0.94 Mbps H.264 MP4) on its ladder for half
  a minute, so the link is measured, then choose "Play the original file". Passes when there is no
  long blank: the film goes on at once on a lower rung, under it and in ⋯ "Plays the original
  file once the link carries it"; then, with the link freed to a few Mb/s, within about a minute
  it moves to the original by itself from where it stands (⋯'s How it plays says the file as it
  is). With the device's data cap set under the file's rate it stays on the ladder (D489).
- [ ] **VQ354** — On a link too slow for even the lowest quality, a dialog says so once, and the
  film keeps trying (D506 §3, §5: the owner, 2026-11-17, replacing the 10 s note under the film this
  item first checked). On the owner's Android phone, on staging, a film playing on a link under its
  lowest quality (under about 500 kb/s, or the debug cap): about 10 s after it waits at its lowest
  quality, "Your connection isn't fast enough for even the lowest quality playback. The player will
  keep trying." shows with OK. Passes when no note shows under the film, OK closes the dialog, the
  spinner and its bar go on, and it does not come back in that playback
  (`too-slow-at-lowest.ts`).
- [ ] **VQ355** — A film getting ready to play shows Pause and a spinner, not ▶ (the owner,
  2026-11-15: "when I go from the info page to playing, it should show the pause button, not the
  play button, because it's trying to play ... We use the spinner to communicate that it's trying
  to play but can't yet"). On the owner's Android phone, Chrome, on staging, mobile data held slow
  enough that a start takes a few seconds: on a film's page press Play. Passes when, from the Play
  page's opening until the first frame plays, a turning ring shows in the middle of the picture
  (after about half a second) and a tap shows the overlay with Pause, not ▶; the ring goes as the
  picture moves. Then: pressing Pause while it is getting ready leaves it paused for good (▶
  shown, no ring, and it does not start by itself once loaded); a jump along the scrub bar to a
  place not yet loaded shows the ring and Pause until it plays on there; a stall mid-film shows
  the ring until it plays again; a pause asked for shows ▶ and no ring (`film-waits.tsx`,
  `start-gate.ts`'s startGateWaitChangedEvent).
- [ ] **VQ356** — One command signs and publishes a release (the 11-19 batch's item 1; the owner,
  2026-11-18: "It should show the SHA from both locations and then ask me to confirm yes or no";
  "attempt to push to orpheum-security, but don't fail the process if something breaks in the
  push"). At the next release, once its workflow has finished, check that its GitHub release lists
  `release-record` and the run's summary names the image and its digest. Then on the Mac, from the
  repository, run `go run ./cmd/discovery-sign release <the tag> --folder ~/Projects/orpheum-security`.
  Passes when it shows the version and two equal digests, the record's and the registry's; answering
  `yes` signs with the everyday key; the first time it asks where to copy to, and
  prod-api's `/srv/connect/published/` (orpheum-ops' machines.md) is taken; scp copies; it says "Read back from
  https://orpheum.cc"; and it commits "Release <the tag>" in the records folder and pushes it (or
  says the push failed and still ends well). The watcher then shows the new release. A second
  release asks no destination (`cmd/discovery-sign/release.go`, `outside.go`).
  **Run 2026-11-18, v0.8.5, all but the last part passed:** the GitHub release lists `release-record`,
  the owner signed it, gave prod-api's `/srv/connect/published/` as the destination, and it committed and
  pushed. orpheum.cc serves record sequence 4, latest v0.8.5. Still open: the watcher's view, and the
  next release asking no destination.
- [ ] **VQ357** — A playback whose first chunk was given up skips it, as a playing film does (the
  11-19 batch's answer 3; the owner, 2026-11-18: "skip it"). Needs a film on staging whose encoded
  picture's chunk 0 its node failed on twice: the core's log says "runs of chunks failed at the same
  chunk again" with `"chunk":0` for a `chunks-q…` store. In Chrome on a computer, on staging, play
  it from its start. Passes when it plays from the chunk after (about 2–10 s in), the warning sign
  under the film names the stretch stepped over, and no "Something went wrong on the server" shows;
  the core's log has `action="start a playback"` with no error for it. Pressing Play again starts
  it the same way (`internal/core/chunks/stall.go`'s startAt, `skip-unmade.ts`).
- [ ] **VQ358** — A film whose first picture is followed by a gap starts from its page's Play (the
  owner, 2026-11-18, choosing the fix at the node: an encoded chunk's first picture is decoded at
  its shown time). On staging, once the node runs this build and file 17477's encoded chunks are
  made anew (their stores emptied first, as chunks made before keep their times), open file 17477's
  page in Chrome and press Play, without skipping. Passes when the picture moves and the sound
  plays within a few seconds of the press, from the film's start; and when a normal film's encoded
  quality still starts from Play as before (`encodeStartDecodeTimes`, `internal/node/chunks/arguments.go`).
- [ ] **VQ359** — A cast's end on a Chromecast: black at a film's end with nothing next, closed 20
  minutes later; closed after 20 minutes paused; a guest receiver waits ready too (the plan file's
  "A film played to its end with nothing next goes back to its page", its cast part; the 11-19
  batch's answer 4). On staging, from the owner's Mac, Chrome, to the 3rd-generation Chromecast,
  cast as usual (under a grant): (1) cast a film with nothing after it, seek to a minute before
  its end and let it play out. Passes when, at its end, the TV shows a black screen, still
  connected, the Mac leaves the remote for the film's page at once, and 20 minutes later, not at
  5, the Chromecast goes back to its own home screen (the owner, 2026-11-18: "20 minutes for all of
  those chromecast cases"). (2) Cast a film and pause it from the Mac: passes
  when the Chromecast closes 20 minutes after the pause, not at 5, and does not close while a film
  plays for longer than 20 minutes. (`cast-receiver/src/idle.ts`, `src/device.ts`'s
  waitsReadyAtTheEnd, the web app's `cast-remote.tsx`.)
- [ ] **VQ360** — A Watch Together guest by link, signed in to nothing, casts to a Chromecast and
  it acts for them while they are in (D518; the owner, 2026-11-18). On staging, the owner signed in
  on the Mac opens a Watch Together session and makes a link; on the Pixel 3a, or a laptop's Chrome
  signed in to nothing (a private window), join by the link and, once the host puts a film on, press
  Cast in the Watch Together panel of the guest's page, then Chromecast in the dialog it opens, and
  choose the 3rd-generation Chromecast in Chrome's picker. Passes when (1) the TV
  plays the group's film in step with the host, the guest's page says it plays on the Chromecast,
  and play/pause on the guest's page pauses and plays the TV and the group as the guest's link
  allows (a guest given no pause right is refused, as on their phone); (2) Stop casting on the
  guest's page leaves the TV and plays on the guest's page again; (3) cast again, then the host
  removes the guest from the roster: the TV leaves the film for the Chromecast's home screen within
  a few seconds; (4) with a new link and a new cast, the host ends the session: the TV goes home
  the same way. (`POST /together/cast-grants`, `GuestCastPart`, the receiver's `guest.ts` and
  `guest-part.ts`, the web app's `together-guest-cast.tsx`.)
- [ ] **VQ361** — A Watch Together guest by link, signed in to nothing, AirPlays the group's film
  and it plays as their membership while they are in (D519 §1; the owner, 2026-11-18). On staging,
  the owner signed in on the Mac opens a Watch Together session and makes a link; on an iPhone's
  Safari, or a Mac's Safari in a private window, join by the link and, once the host puts a film on
  (one that plays on its ladder: AirPlay is offered for no film played as it is), press Cast on the
  session's panel, then AirPlay in its dialog, and pick the AirPlay TV in Safari's picker. Passes
  when (1) the TV plays the group's film, and follows the host's pause and seek; (2) Cast, then
  Stop AirPlay, leaves the TV and plays the film on the guest's page again; (3) AirPlay again, then
  the host puts on another film: the TV stops, and Cast, then AirPlay, plays the new film on it;
  (4) AirPlay again, then the host removes the guest from the roster: the TV stops within a few
  seconds, its next request refused; (5) with a new link, AirPlay again, then Leave: the TV stops;
  (6) one cast per sending device (D520 §1): AirPlay, then AirPlay again from the same page, picking
  the TV again: the TV plays the film once, as one AirPlay, and Stop AirPlay leaves it. A Chromecast
  cast replacing the same page's AirPlay grant cannot be had from one page, since Safari casts to no
  Chromecast and Chrome AirPlays to nothing, and a guest by link has one device, a new link for their
  place cutting off the last; a second device's cast playing on beside the first's, and a Chromecast
  refused a cast of its own, are proven by the server's tests alone.
  (7) AirPlay is offered whatever the link's controls (D520 §2): with a link that gives no
  controls, Cast, then AirPlay, plays the film on the TV; pausing or seeking on the TV's remote, or on
  the iPhone's lock screen, changes nothing on the host's page, and the TV goes back to where the
  group is within a few seconds.
  (`POST /together/airplay-grants`, `DELETE /together/airplay-grants`, `GuestAirPlayHold`, the web
  app's `together-guest-cast.tsx`.)
  Since D523 there is no Stop AirPlay: read it as Cast, AirPlay controls, and choosing the iPhone.
- [ ] **VQ362** — Stop AirPlay brings the film's sound back to the iPhone, and the next AirPlay plays
  on the receiver (the owner, VQ361, 2026-11-18: after Stop AirPlay the film came back to the
  iPhone's page and its sound went on playing on the Mac; the next AirPlay then played on the
  iPhone, its sound alone on the Mac, the core's log showing the Mac fetching nothing). On staging,
  on the iPhone in Safari, with Control Center's sound output on the iPhone, play a film (signed in,
  or a Watch Together guest by link), Cast, AirPlay, and pick the Mac; then Stop AirPlay; then
  AirPlay to the Mac again, and Stop again. Passes when, at each Stop, the film plays on in the
  iPhone's page from where the Mac stood, with its sound on the iPhone and nothing playing on the
  Mac, Control Center's output naming the iPhone; and the second AirPlay plays picture and sound on
  the Mac, the core's log showing its requests under the grant from the Mac's address.
  (`web/packages/player/src/airplay.ts`, `playOnAirPlay`'s end.)
  **Failed 2026-11-18 14:17 (the owner, staging, as a guest by link):** at Stop the picture came
  back to the iPhone and the sound went on playing on the Mac. The page cannot end AirPlay's sound
  route (idiosyncrasies.md); the fix waits on the owner's choice of how Stop ends AirPlay.
  Superseded by VQ363 (D521 §1).
- [x] **VQ363** — Stop AirPlay shows AirPlay's picker, and choosing the iPhone in it brings the
  film's picture and sound back to the iPhone's page (D521 §1; VQ362 failed: the page alone cannot
  end AirPlay's sound route). On staging, on the iPhone in Safari, play a film (once signed in,
  once as a Watch Together guest by link), Cast, AirPlay, and pick the Mac; then Cast, Stop AirPlay.
  Passes when the Cast menu closes and AirPlay's picker shows; choosing the iPhone in it, the film
  plays on in the iPhone's page from where the Mac stood, picture and sound on the iPhone, nothing
  playing on the Mac; and when, doing it again but closing the picker without choosing, the film
  plays on on the Mac, and Cast still offers Stop AirPlay. A second AirPlay after the first's Stop
  plays picture and sound on the Mac.
  (`web/packages/player/src/airplay.ts` `askToStop`, `web/apps/web/src/airplay-entry.tsx`.)
  **Passed 2026-11-18 ~15:00 (the owner, staging, iPhone to the Mac, the page opened afresh):**
  Stop AirPlay showed the picker, and choosing the iPhone brought the film back with its sound.
  (A tab opened before the deploy ran the old Stop, which showed no picker.) Found with it: the
  film came back playing the English sound while the page said "Sound: Japanese", the sound it
  had played before AirPlay.
- [x] **VQ364** — AirPlay plays the sound the page plays (D521 §2; the owner, staging, 2026-11-18: a
  guest by link chose the Japanese sound on the iPhone, AirPlayed to the Mac, and the Mac played
  another track, the core's log showing only `sound2-own` fetched). On staging, on the iPhone in
  Safari, with a film of two audio tracks or more: (1) as a Watch Together guest by link, choose
  a sound other than the film's first, then Cast, AirPlay, and pick the Mac; (2) signed in, play
  the same film, choose a sound other than its first, then Cast, AirPlay, and pick the Mac. Passes
  when, each time, the Mac plays the sound chosen on the iPhone, and the core's log shows the Mac
  fetching that track's sound under the grant. (`audioTrackIndex` of `POST /airplay/grants` and
  `POST /together/airplay-grants`; the web app's `airplay.ts`.)
  **Failed 2026-11-18 15:40 UTC (the owner, staging, a guest by link on the iPhone, an Android
  host):** the guest's page played `sound0-own` (Japanese), and the Mac fetched `sound2-own`
  (English) under the grant; at Stop AirPlay the iPhone came back playing the English, the page
  saying "Sound: Japanese". Staging served D521 §2, but the log could not say which track the page
  had asked with, or whether its tab ran the bundle from before the deploy. The grant's log line
  (`airPlayGranted`, `togetherAirPlayGranted`) now names it as `audioTrackAsked` (`unnamed` where it named none); run it again with
  every tab of the app closed first, and read that field.
  **Failed again 2026-11-18 16:03 UTC (the owner, every tab closed first):** the log said
  `audioTrackAsked=unnamed`: the page's bundle was the new one, and it named no track, so the
  grant fell back to the sound last fetched, the English the iPhone's own player had moved to
  under the grant. The page's track is lost before the request (being fixed). In this run the
  film also paused as it went to the Mac and played on only when the owner pressed play.
  **Passed 2026-11-18 about 18:40 UTC (the owner, staging, a guest by link, case 1), after D522:**
  the Mac played the Japanese sound, and the iPhone kept it at the hand-back (VQ365 case 1 too). Two new failures, filed
  as VQ366: changing the sound on the iPhone while AirPlaying did nothing until AirPlay ended, and
  Stop AirPlay left the page saying AirPlay played where the person did not choose the iPhone.
- [ ] **VQ366** — While AirPlay plays, the sound chosen on the page is the one the receiver plays, and
  the page says AirPlay plays only while it does (the owner, staging, 2026-11-18 about 18:40 UTC, after
  D522: "changing the audio track from the phone did nothing until I stopped casting. Also, the
  airplay control gets confused if I don't actually move control back to the iphone side when I tap
  'stop casting', thinking its casting when it's not"). On staging, on the iPhone in Safari, as a
  guest by link on film 215: (1) AirPlay to the Mac, then choose another sound on the page; (2) Cast,
  Stop AirPlay, and close the picker without choosing the iPhone. Passes when the Mac plays the new
  sound within a few seconds, and the page's Cast menu says AirPlay plays exactly while the Mac
  plays. Waits on the owner's choice of design (asked 2026-11-18).
  Superseded by VQ367 (D523 §3, §6: the sound reloads on the receiver, and Stop is AirPlay controls).
- [ ] **VQ365** — A film handed back from AirPlay plays the sound its page says (VQ363, 2026-11-18:
  a Watch Together guest by link on the iPhone, the page saying "Sound: Japanese", AirPlayed to
  the Mac, which played the English; at Stop AirPlay, choosing the iPhone, the film came back
  playing the English, the page still saying "Sound: Japanese"). On staging, on the iPhone in
  Safari, as a guest by link, on film 215: (1) start with a Japanese sound as the film's starting
  sound, Cast, AirPlay to the Mac, then Cast, Stop AirPlay, and choose the iPhone; (2) start with
  the English, choose a Japanese sound in Tracks as it plays, then the same. Passes when, each
  time, the film comes back playing the sound the page names, and the core's log shows the guest's
  playback wanting that sound's stream (`filmInterests`) after the hand-back, not the one the Mac
  played. Run it after D521 §2 is built, and once more with the Mac's sound differing from the
  page's if §2 leaves a way to, since §2 makes the Mac play the page's sound and would hide this.
  No cause was found in the web app or the player: real hls.js starts on the chosen place in both
  audio groups, the place is mapped as the master orders it, and the hand-back's playback is
  answered the start's own master again. The staging log of 14:56–14:57 UTC is the one sign: after
  the hand-back the guest's playback wanted `sound2-own` (the English), where it had played
  `sound0-own` (the Japanese) before AirPlay.
  (`web/apps/web/src/ladder-playback.ts` `useChunkedPlayback`, `web/packages/player/src/hls.ts`
  `startAndKeepAudio`.)
  Since D523 there is no Stop AirPlay: read it as Cast, AirPlay controls, and choosing the iPhone.
- [ ] **VQ367** — AirPlay is WebKit's own handover, and the page says AirPlay plays exactly while it
  does (D523; the owner, 2026-11-18). On staging, on the iPhone in Safari, with every tab of the app
  closed first, on film 215 (two sounds or more), once signed in and once as a Watch Together guest
  by link with an Android or Mac host:
  1. Play the film, choose a sound other than its first, press Cast, then AirPlay, and pick the Mac.
     Report: does the Mac play from where the iPhone stood, with the sound chosen, and no pause you
     did not press? Does Cast's sign over the film show a cast on?
  2. Press Cast. Report: does the menu say "Playing on AirPlay" with one button, AirPlay controls,
     no Stop, and no device or Chromecast listed?
  3. Press AirPlay controls, and close the picker without choosing. Report: does the menu close, the
     Mac play on, and Cast still say "Playing on AirPlay"?
  4. On the page, choose the other sound. Report: does the Mac play it within a few seconds, from
     where it stood?
  5. As the guest: pause and play from the Mac's own controls, then scrub on the Mac. Report: does
     the host's page follow, or come back (as the link's controls allow), with no second jump?
  6. Press Cast, AirPlay controls, and choose the iPhone. Report: does the film play on in the
     iPhone's page from where the Mac stood, picture and sound on the iPhone, nothing on the Mac,
     the page's sound the one chosen, and after a second or two does Cast offer devices and AirPlay
     again?
  7. Within about a second of step 6, pick the Mac again from Control Center's AirPlay. Report: does
     the Mac play on from where it stood?
  8. Press Cast, then AirPlay, and pick the Mac once more. Report: does the second AirPlay play
     picture and sound on the Mac?
  (`web/packages/player/src/airplay.ts`, `airplay-hls.ts`, the web app's `airplay.ts`,
  `ladder-playback.ts`, `airplay-entry.tsx`, `cast-to.tsx`, `together-guest-cast.tsx`.)
- [ ] **VQ368** — AirPlay started from Control Center, not from Cast's menu (D523, not covered). On
  staging, on the iPhone in Safari, play a film on its ladder, then open Control Center's AirPlay
  and pick the Mac. Report: what plays where (picture, sound, on the iPhone or the Mac); what Cast's
  menu says; and, choosing the iPhone again in Control Center, whether the film plays on in the page
  from where it stood. A fix follows from what it shows.
- [ ] **VQ369** — Linking a server says so on the discovery's page and stays there (D528 §2). On
  staging, sign in to a test account at the account site, then press Connect on a fresh test core's
  Remote access page and link it. Report: whether the account site's page names the server, says the
  household reaches it from anywhere at the loader, and links to the loader; whether it stays on that
  page rather than going back to the server's page at home; and, pressing Connect again on the same
  core, whether it links again with no question. orpheum-connect's own tests of the link page
  (internal/panel/link_test.go) cover it there, where this repository's gate cannot see them.
- [x] **VQ370** — connectd's log level is kept in its database and the running connectd follows it
  (D529). Passed (the lead, 2026-11-20, staging connectd at "feat(connectd): the log's level is set
  from the command line or the panel, and the running connectd follows it"): `serve -migrate` took
  the database to step 17 and the Overview printed `log level info`; `connectd log level set debug`
  in the container was logged `the log's level changes` from info to debug 8 s later, with no
  restart; setting info again was logged at DEBUG, the level it left; the Activity listed both, as
  the command line's, info to debug and debug to info. orpheum-connect's own tests cover it there
  (internal/loglevel, cmd/connectd/operate_log_test.go, the panel's Overview test); the panel's
  form is not yet pressed in a browser.
- [x] **VQ371** — The exit path, walked live (discovery-core K11; the paid spec §3.10). Passed (the
  lead, 2026-11-20, staging core at "fix(sdk): the service worker is registered with its updates
  fetched past the HTTP cache", staging connectd at D529's build): `connectd core lapse <id> grace`
  was logged by the core as claimed to grace at its next heartbeat, published and heartbeating;
  `core lapse <id> frozen` closed its signalling at once (policy violation, "the core was removed,
  disabled or lapsed"), its redials were refused 403 with a growing backoff, and its next heartbeat,
  4 m 48 s later, logged grace to frozen, after which it dialled no more; the core stayed healthy
  at home through it all; `core renew` and a restart of the core logged claimed, signalling open,
  and `core standing` said good standing, under the same id and realm. Released was not walked on
  staging, since it deletes the core's records; TestStep_TheExitPathWalksGraceFrozenAndReleasedAndARenewalRestoresTheCore
  covers it. Seen on the way: between the lapse and the heartbeat the core redials a signalling
  that refuses it, about six times in five minutes; asking the core's state on a 403 would end
  that at once (a proposal, not built).
- [x] **VQ372** — The discovery's first restore drill (the paid spec §7.1: a restore drill on
  staging before production). Passed (the lead, 2026-11-20, staging connectd at
  "feat(connectd): connectd backup keeps a copy of the database, made while it serves and checked
  whole"): `connectd backup /data/drill-2026-11-20.db` in the running container kept a copy at
  version 17, checked whole, while the core heartbeated; `core list` printed the same from the copy
  as from the live database; with connectd stopped, the live database moved aside and the copy put
  in its place, connectd started at version 17, the core reopened its signalling with its stored
  token 1.6 s after the restart, `core standing` said good standing, the Overview listed the
  claimed server and both accounts, and the loader and its `sw.js` answered 200. Litestream's
  replica is not built, so the drill restored the nightly snapshot alone. orpheum-connect's own
  tests (internal/store/backup_test.go, cmd/connectd/backup_test.go) cover the command there.
- [ ] **VQ373** — A Watch Together host's lock screen moves the group, and an episode's intro and
  credits chapters on a TV (D268 §4, B1 Phase E). On staging:
  1. On the Pixel 3a in Chrome, sign in as `admin`, play a film, open Watch Together and start a
     session; on the computer, open the link and join, and press Play there if asked.
  2. On the Pixel, lock the screen while the film plays for both, and press the lock screen's
     pause. Report whether the computer's film pauses within a second or two.
  3. Press the lock screen's play. Report whether the computer's film plays again, and whether the
     two stay together (within a second) once the Pixel is unlocked.
  4. On the Fire TV in Silk, play an episode whose file has an intro chapter, from its start.
     Report whether Skip intro shows alone over the film (no other controls), with focus on it,
     and whether OK skips past the intro.
  5. On the same TV, play an episode whose file has a credits chapter, and press Fast forward to
     a little before the credits. Report whether Up next is offered as the credits start, rather
     than 30 seconds before the end.
- [x] **VQ374** — The central client's kill switch brings a device on an old build to the build
  served now (the paid spec §7.1, C16; the owner's answer to question 1 of the B0 proposals,
  2026-11-20: all realms at once). Passed (the owner, 2026-11-21, Chrome then Firefox on a Mac, the
  steps below): after two minutes idle on build A, the first reload with build B served and the
  switch on loaded the library in about a second in Chrome (2–3 s in Firefox, as every reload
  there), without reloading itself and with no `#handoff=`; B's worker installed, waited a moment
  and activated within that second (DevTools' update cycle in Chrome) and kept the page through
  every later reload, the switch on and off; a new tab signed in and showed the library; the
  Activity listed off to on and on to off for each walk (the lead, `connectd activity`). Whether the
  asking again is what cured the five-minute wait is not shown: the hand walk passed with it, the
  headless one passed without it. orpheum-connect has no browser harness, so this is the
  proposal's Playwright run, walked by hand; connect's own tests (in internal/killswitch,
  internal/webclient, cmd/connectd/operate_client_test.go and the panel's Overview test) cover the
  switch and what sw.js is. On staging, with connectd at "fix(webclient): the kill worker asks again
  to take over until it does" and build B at "fix(web): the service worker asks again to take over
  until it does" (a waiting worker's `skipWaiting()` Chrome missed left it waiting five minutes and
  hung the reload that handed over, idiosyncrasies.md). The lead's headless walk passed this first
  (`deploy/staging/kill-switch-walk.mjs` in orpheum-connect, Chromium and Firefox, 2026-11-21);
  it passed with the fix taken out too, so only a hand walk tests the fix. Walk it in Chrome, then
  again in Firefox:
  1. Open https://orpheum.dev in a new window, and sign in.
     The lead has served build A. Report whether it shows the library.
  2. Reload the tab.
     In DevTools, Application, report whether Service workers shows `sw.js?build=` with build A's
     name activated, and whether Cache storage lists the client's caches.
  3. Leave the tab alone for two minutes, until the lead says go.
     Meanwhile the lead serves build B and turns the kill switch on (`connectd client kill on`).
  4. Reload the tab.
     Report whether the page loads within a few seconds, whether it then reloads itself once by
     itself, and whether Service workers shows `sw.js?build=` with build B's name activated within
     about 5 s. Report too whether the address bar holds a `#handoff=` (it should not).
  5. Reload the tab.
     Report whether it loads within a few seconds and shows the library, without reloading itself.
  6. Reload the tab.
     Report the same as step 5.
  7. Wait for the lead to say the switch is off (`connectd client kill off`), then reload the tab.
     Report whether it loads and Service workers still shows build B's worker activated.
  8. Reload the tab.
     Report the same as step 7, and whether the operator panel's Activity lists both changes, off to
     on and on to off.
  9. Open a new tab at https://orpheum.dev.
     Report whether it signs in and shows the library, not "Can't reach the server from this
     network" (the failure of 2026-11-21: Cloudflare kept the kill worker in the browser for hours,
     idiosyncrasies.md).
- [ ] **VQ375** — Back on a list takes focus up to the banner's place for it, on the Fire TV's
  remote (the owner, 2026-11-21). Silk's Back is a step of the history, which no test's browser
  sends as Silk does. On staging, with "feat(web): Back on a film list moves focus to the banner's
  place for it", on the Fire TV in Silk:
  1. Open Films from the banner, and press Down a few times, until a film's poster has focus.
     Press Back. Report whether focus moves to the banner's Films icon, its ring shown, and the
     page stays on Films.
  2. Press Back again. Report whether it leaves Films for the page before it, as Back did before.
  3. Open Series, press Down onto a series' poster, then Back, then Down onto a poster again and
     Back again. Report whether each Back takes focus up to the Series icon, staying on Series.
  4. Open one of the libraries from the banner's Libraries menu, press Down onto a poster, and
     press Back. Report whether focus moves to the Libraries icon, and whether a second Back leaves
     the page.
  5. On Films, open Sort and filter, choose another sort, then press Down onto a poster and Back.
     Report whether focus moves to the Films icon (not off the page).
  6. On Films, press OK on a poster to open its film, then Back. Report whether Films shows with
     that poster focused, and whether opening a film from the list felt any slower than before.
  Superseded by VQ497 (D722 §11): a television has no banner, and Back in a top-level page opens
  the navigation's panel.
- [ ] **VQ376** — Film 200 plays through on the Fire TV without the stalls it had (D532; the owner,
  2026-11-21). Only the Fire TV's buffer limit makes it step between the film's own picture and
  720p, which no test's browser does. On staging, with "feat(playback): a player says ahead of time
  that it will step down, and a quality just left keeps being made", on the Fire TV in Silk, signed
  in as yourself:
  1. Play film 200 from the start and let it play for 20 minutes, with nothing else playing on the
     server. Report how many times it stopped to load, and for how long each, roughly.
  2. Seek to about the middle of the film and let it play 10 minutes. Report the same.
  3. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ376". Report that you sent it, so I can read which chunks stepped down and whether their
     quality was made ahead.
- [x] **VQ377** — Film 20597 plays past its first 32 s with sound in a Mac's Firefox, its copied
  sound given up for the sound the server makes (D533 §2; staging, 2026-11-22). Passed (the owner,
  2026-11-22, after the page's Rescan read the file again): it plays, and the 30 s lag is gone; the
  sound is still 1.2 s late, the same across the whole file (in sync with the device's sound set
  1200 ms earlier). The file holds 11.5 s less sound than picture once its first packet's stretch is
  taken out, so it lost about 1.2 s of sound before the picture's start, which no timestamp says;
  D534's sound starting with the picture is right as far as the file can tell. Only that file's
  first sound packet, 31.9 s long, makes its node refuse the copy, which no test's film has. Since
  D534 that packet is taken as a wrong time: the sound is made, never copied, and starts with the
  picture. On staging, with D533 §1 and D534 built and film 20597 re-probed by a full rescan (I run
  it first), on the Mac in Firefox, signed in as yourself:
  1. Open film 20597 and press Play from the start. Report whether it plays, or shows "it could not
     be fetched from the server" or any other failure, and how long it took to start.
  2. Let it play to 0:45. Report whether it plays past 0:35 without stopping, whether there is
     sound from the start, in sync with the picture (lips match the voices).
  3. Seek to about 10:00 and let it play a minute. Report whether the sound stays in sync.
  4. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ377". Report that you sent it, so I can read that the playback started on the sound the
     server makes, for audioTiming, with no copied sound given up.
- [ ] **VQ378** — ⁝'s "Sound on this device" is a row of its own, its label with a stepper right
  beside it: − then the number and "ms" then +, one framed control, its words under it (the owner,
  2026-11-22: the stepper is the number input's next form; D538 §9). Only real devices say whether a
  finger hits − and + cleanly, whether moving onto the number by a remote's arrow opens a TV's
  on-screen keyboard, and whether its own spatial navigation leaves the row's Left and Right to the
  app, which no test's browser does. On staging, with "feat(web): the number input grows into the
  stepper, − and + either side and its words under it", signed in as yourself, play any film on
  each device and open the player's ⁝ (if ⁝ says the film's sound cannot be played earlier here,
  pick another film):
  1. On your phone, tap − three times. Report whether the number goes to −150 (with a minus sign),
     the words under it say "Sound on this device: 150 ms earlier", ⁝ stays open, and the sound
     moves earlier.
  2. Still on the phone, tap the number, type 200 on the keyboard and press its Done. Report whether
     the number becomes 200 and the words under it say "Sound on this device: 200 ms later".
  3. On a computer, click + until the number reaches 2000 (or type 1950 and press Enter, then click
     + once). Report whether + then looks faded, a further click does nothing, and the number stays
     2000.
  4. Still on the computer, click the number, press Tab, then Space. Report whether focus moved to
     + with the white ring round it and Space did nothing at 2000; then press Shift+Tab twice and
     Space, and report whether focus is on − and the number went down by 50.
  5. On the Fire TV in Silk, press Down until the row "Sound on this device" has focus. Report
     whether the label, −, the number, "ms" and + are on one row, and whether an on-screen keyboard
     opened as focus came onto the number.
  6. On the Fire TV, press Right until + has focus, then OK three times. Report whether the number
     goes up by 50 each press, the words appear under it once it is not 0, ⁝ stays open, and the
     sound moves later.
  7. On the Fire TV, press Left until − has focus. Report whether focus passed through the number
     on the way and never vanished.
  8. On the Fire TV, press Down, then Up. Report whether each leaves the row to the place below or
     above it, the number unchanged.
  9. On the Fire TV, on the number, press OK. Report whether the on-screen keyboard opens, and,
     typing -200 and pressing its Done, whether the number becomes −200.
  10. Open the menu that says who is signed in, choose Report a problem, and send one saying
      "VQ378". Report that you sent it.
- [ ] **VQ379** — The player's Sound menu holds every sound setting and ⁝ none, ⁝'s Quality a
  submenu of Automatic and the device's GB per hour, Play the original file last in it for a person
  showing debug tools, and a report's suggested sound timing applied to everyone from the System
  page (D537 §2, §5; D538 §8, §10). Only real devices say whether a TV remote's own navigation and a
  finger work the menus' submenus and steppers cleanly, which no test's browser does. On staging,
  with "feat(web): ⁝'s Quality picks Automatic or a data use, the original a debug tool in it" and
  "feat(web): a report's suggested sound timing applies to everyone at a confirmed press", play a
  film with two sound tracks on each device:
  1. On the Fire TV in Silk, open the player's Sound button. Report whether it lists the sound
     track, Level loudness, Dialogue boost, then "This device" and "This file", and whether focus
     shows its white ring on the first row.
  2. On the Fire TV, press Down through every row and back Up. Report whether focus stays on a row
     the whole way, never vanishing, and whether Down and Up leave each timing row to the row below
     or above.
  3. On the Fire TV, on the sound track row, press OK, pick the other track, then open Sound again.
     Report whether the other track plays and the row names it.
  4. On the Fire TV, close Sound and open ⁝. Report whether its rows read Start over, Quality, the
     subtitles' timing if the film has subtitles, Report a problem, then the line saying how it
     plays, and whether no sound setting is there.
  5. On the Fire TV, on Quality, press Right. Report whether its list replaces ⁝'s, its back row
     first, focus on Automatic; then press Down twice and OK, and report whether ⁝ closes and the
     picture's quality drops within half a minute.
  6. On the Fire TV, open ⁝ and Quality again, press Left. Report whether ⁝'s own rows come back,
     focus on Quality, and it now reads the GB per hour you chose. Choose Automatic again.
  7. On your phone, tap Sound, then tap "This file"'s + three times. Report whether the number goes
     to 150, Sound stays open, and "Make it everyone's" appears under it.
  8. On the phone, tap ⁝ and then Quality. Report whether its list fits the screen upright and
     turned on its side, and, with Show debug tools on in Your account, whether "Play the original
     file" is the last row (and is absent with it off).
  9. On the phone, signed in as dan, set "This file" to 150 and choose "Tell the admin", and send
     the report. Then, as yourself on a computer, open System's problem reports, open dan's, and
     report whether it says "Suggests file … plays 150 ms later, for everyone." with "Apply to
     everyone", whose question starts on Cancel; choose "Apply it" and report whether it says
     "Applied", and whether the film then plays 150 ms later for a person who set none.
  10. Open the menu that says who is signed in, choose Report a problem, and send one saying
      "VQ379". Report that you sent it.
- [ ] **VQ380** — The player's overlay as D538 §1, §6 and §7 and player-spec lay it out: a touch
  phone's previous, −10, play, +10 and next in the picture's middle, a tap of previous or next
  waiting a moment so two quick taps seek instead; the scrub bar ringed and never faded; Cast's and
  Watch Together's signs at the end of the buttons row; the subtitles lifted by the rows as drawn;
  a long stretch skipped told in a Pill, not a dialog; and the notes and prompts over the film as
  Pills (D538 §1). Only real devices say whether a finger's
  taps, a TV remote's own navigation and a real subtitle track behave, which no test's browser
  does. On staging, with "feat(web): a touch phone's overlay stands previous, the steps, play and
  next in the picture's middle" and "feat(web): a long stretch skipped is a Pill over the film,
  gone after five seconds", play an episode with subtitles in full screen on each device:
  1. On your phone, upright, tap the film to show the controls. Report whether previous, −10,
     play, +10 and next stand in a row in the picture's middle, the three between larger, and
     whether the scrub bar and one row of Sound, Subtitles, ⁝ and full screen sit along the bottom
     without wrapping.
  2. On the phone, turn it on its side and tap the film. Report whether the same layout shows, and
     whether nothing is cut off at the screen's edges.
  3. On the phone, tap next once. Report whether the next episode starts after a short pause. Go
     back to the first episode.
  4. On the phone, tap previous twice quickly. Report whether the film steps back 10 s (its sign
     shows) and the episode does not change.
  5. On the phone, with subtitles on, show the controls. Report whether the subtitles rise above
     the bottom rows and come back down as the rows hide.
  6. On the Fire TV in Silk, press OK to show the controls, then press Left and Right along the
     bottom row to its end. Report whether focus shows its white ring on each button, whether the
     row ends with ⁝, the cast or Watch Together sign if one shows, then full screen, and whether
     focus never vanishes.
  7. On the Fire TV, press Up to the scrub bar. Report whether it carries the same white ring and
     stays fully bright, then press Left to seek and report whether the picture follows.
  8. On the Fire TV, press Back. Report whether the controls hide and the next OK shows them again
     with focus on a button.
  9. On a computer, in Chrome, if staging has a film with a stretch the server cannot make (else
     skip this step), play it in full screen and let it play into that stretch. Report whether a
     line saying the player skipped over it shows in the picture's middle for about five seconds,
     with nothing to press, and then goes.
  10. On the phone, join a Watch Together session as a guest whose film starts muted. Report
      whether one pill at the top of the picture asks you to tap to turn the sound on (or to hear
      everyone's voices), and whether tapping it brings the sound.
  11. On the phone, with the session playing, have two people join and leave. Report whether each
      shows as its own pill at the bottom left, newest lowest, at most three, each gone after about
      five seconds, and whether the pills rise above the bottom rows while the controls show.
  12. Cast a film to the Fire TV. Report whether "From ‹the phone›" shows beside Stop casting here
      while the controls show, and whether Stop casting here, pressed with OK, ends the cast.
  13. On the Fire TV, show the controls, press Right along the bottom row to full screen, then press
      Up twice and Down twice. Report whether focus goes to the scrub bar, then to the top row's
      back link, then back down to the scrub bar and the bottom row, its ring showing each time.
  14. On the Fire TV, let an episode play into its end so Up next shows in the top-right corner,
      with no ✕ on it. Press Up until the card is ringed. Report whether Up reaches the card's play
      (not another button), and whether it carries the ring. Press Back until the controls hide,
      then Back once more. Report whether the card goes and the film keeps playing. Press Back again
      and report whether you leave the film.
  15. Open the menu that says who is signed in, choose Report a problem, and send one saying
      "VQ380". Report that you sent it.
- [ ] **VQ381** — Settings as D538 §11 and pages-spec-3 lay it out: an index whose search finds any
  setting, a page to each section and Keys and passwords, each change saved as it is made, walked
  on a phone, a laptop and a TV's remote. Only real devices say whether a finger's taps, a phone's
  keyboard and a TV remote's own navigation reach and save them, which no test's browser does. On
  staging, with "feat(web): Settings is an index, a page to each section and Keys and passwords,
  each change saved as made", signed in as an admin:
  1. On your phone, open Settings from the menu. Report whether Keys and passwords comes first,
     saying which keys are set, then each section with its one line, and whether nothing is cut off
     at the screen's edges.
  2. On the phone, tap General. Report whether its page opens with "‹ Settings" above its heading,
     and whether tapping that brings you back to the index.
  3. On the phone, type "time" in Search settings. Report whether the list gives way to Time zone
     with its section's name beside it, and whether tapping it opens General with Time zone in
     view.
  4. On a laptop, in Chrome, open Settings, then General, and press + on a number setting's
     stepper once. Report whether "Saved" shows under it at once, then press − to put it back.
  5. On the laptop, on General, change Time zone's text by one letter and press Enter. Report
     whether "Saved" shows; put it back, then click elsewhere on the page and report whether
     "Saved" shows again.
  6. On the laptop, change Time zone by one letter and, without pressing Enter or leaving the
     field, go back with the browser's Back button. Open General again and report whether Time
     zone kept its old value (nothing saved as the page closed).
  7. On the laptop, press the info button (ⓘ) beside a setting you changed and put back. Report
     whether its dialog says its name in the configuration and its default, with Done alone at its
     foot.
  8. On the laptop, open Keys and passwords. Report whether each key says Not set, Set, or Set,
     ending in its last four characters, and whether Remove… shows only beside a key that is set.
  9. On the Fire TV in Silk, open Settings. Press Down from the search to General and press OK.
     Report whether focus shows its white ring at each step, and whether it never vanishes.
  10. On the Fire TV, on General, press Down to a stepper's + and press OK. Report whether "Saved"
      shows, then press Up to "‹ Settings" and OK, and report whether the index comes back with
      focus on something.
  11. On the Fire TV, on the index, type "time" in the search with the remote's keyboard, press
      Down to Time zone and OK. Report whether General opens with focus on Time zone's field.
  12. Open the menu that says who is signed in, choose Report a problem, and send one saying
      "VQ381". Report that you sent it.
- [x] **VQ382** — The number control (revamp question 21): the Stepper redrawn as the design
  system's mock-up draws it, − and + the same square and the field between them with no gap the
  mock-up lacks, and beside it the browser's own number field, which Settings draws for a setting
  whose bounds are wide, so you can choose between them. Only real devices say how a finger, a
  phone's keyboard and a TV remote's own keys work each, which no test's browser does. One risk to
  walk on a TV: in a focused number field, Up and Down may change the number instead of moving the
  focus. On staging, with "fix(web): the Stepper is drawn as the design system's mock-up, beside the
  browser's number field in the gallery", open the UI gallery (`/ui-gallery`) and go to Form parts,
  "One number, drawn two ways":
  1. On your phone, upright, report whether "The stepper" and "The browser's number field" each
     show their name above them, whether − and + are the same size, and whether − and + touch the
     number's box with no gap and no empty space after +.
  2. On the phone, tap + three times and − once on the stepper. Report whether the number becomes
     22. Then tap the stepper's number, type 50 on the keyboard and tap Done. Report whether the
     phone gave you a number pad and whether it shows 50.
  3. On the phone, tap the browser's number field, type 50 and tap Done. Report whether the phone
     gave you a number pad, whether it shows 50, and whether the field shows arrows of its own (and
     if it does, whether tapping them changes the number).
  4. On a laptop, in Chrome, click + and − on the stepper, then click into the browser's number
     field and press Up and Down on the keyboard. Report what each does, and whether the field
     shows arrows of its own at its end.
  5. On the Fire TV in Silk, move the focus with the remote's Down to the stepper. Report whether −,
     the number and + each carry the white ring as you press Left and Right, whether OK on + raises
     the number, and whether Down then leaves the stepper.
  6. On the Fire TV, move the focus to the browser's number field. Press Up, then Down. Report
     whether the focus moved to the line above and below, or whether the number changed instead.
     Then press OK, and report whether a keyboard opens to type a number in.
  7. On the TCL TV, do steps 5 and 6 again with its remote, and report the same.
  8. Report which of the two you would rather have for a whole number on each device.
  9. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ382". Report that you sent it. — done 2026-11-23 by the owner, answering
  without the walk: *"The OS stepper component is inconsistent, so we can't use it. On phones and on
  the fire TV it renders as a text box that accepts only numeric input. We'll use the one designed
  by the agent instead."* Every whole number is now a stepper, Settings' wide ones too, and the
  gallery shows the stepper alone.
- [ ] **VQ383** — The play overlay as the 2026-11-23 design cycle left it: the middle's five
  buttons each keep their place whether or not previous and next are there, the menus open over the
  picture beside the button that opened them, and the line under the title says "On: ‹device›"
  while casting and "Ends: ‹time›". Only real devices say whether a finger's taps, a TV remote's
  own navigation and a phone's narrow screen place them as drawn, which no test's browser does. On
  staging, with "feat(web): the play overlay's buttons keep their places and its menus open over the video, and a cast's remote is led by the film's poster", play an episode with subtitles:
  1. On your phone, upright, tap the film to show the controls. Report whether previous, −10,
     play, +10 and next stand in the picture's middle, evenly spaced.
  2. On the phone, play a film (no previous or next). Report whether −10, play and +10 stay where
     they stood for the episode, with empty places at each end.
  3. On the phone, open the subtitles menu, then ⁝. Report whether each opens over the picture
     beside its button, wholly on screen, and closes with a tap outside it.
  4. On the phone, report the line under the title: whether it says "Ends: ‹time›".
  5. On a laptop, in Chrome, play the same episode full screen, open each menu with the mouse, and
     report the same as step 3.
  6. On the Fire TV, play the episode, and move with the remote to the subtitles button and press
     OK. Report whether the menu opens over the picture, the focus is on its first choice, and Back
     closes it with the focus on the subtitles button again.
  7. On the TCL TV, do step 6 again with its remote, and report the same.
  8. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ383". Report that you sent it.
  Step 7 not walked (the owner, 2026-12-14, the 65 inch TCL TV in Berlin, TV Bro): "This can't be
  tested on this tv because its browser uses a virtual pointer." Its remote moves a pointer, not
  focus; the step waits for a television whose browser hands the page its keys.
  Steps 3 and 4 walked on the TCL instead, by TV Bro's pointer (the owner, 2026-12-25, staging):
  the subtitles menu opens over the picture beside its button, wholly on screen, a click outside
  closes it, and the line under the title says "Ends: ‹time›". Pass.
- [ ] **VQ384** — A cast's remote as the 2026-11-23 design cycle left it (D545, D546): the film's
  poster, darkened, under the remote's buttons; the film's key frame at the receiver's place in
  its stead, a new one each 3 s while it plays; the player's skip offered on the remote at an
  intro or the credits; and Up next on the receiver from where the credits start. Only a real cast
  says whether the frame keeps up with the receiver, and whether a Chromecast and a TV's tab show
  Up next at the credits, which no test's browser does. On staging, with
  "feat(web): the play overlay's buttons keep their places and its menus open over the video, and a cast's remote is led by the film's poster", from
  your phone:
  1. Play an episode that has an intro and credits marked, and cast it to the Chromecast. Report
     whether the phone's remote shows the poster, darkened, under its buttons, then the film's
     picture in its stead, and the line under the title saying "On: ‹the Chromecast›".
  2. Watch the remote for 15 s. Report whether its picture changes about every 3 s, and how far it
     looks ahead of or behind the TV.
  3. Pause on the phone. Report whether the picture stays still and stops changing.
  4. Seek to just before the intro. Report whether the phone offers Skip intro as the intro
     starts, and whether pressing it moves the TV past it.
  5. Seek to just before the credits. Report whether the TV shows Up next as the credits start,
     and whether the phone offers it too.
  6. Do steps 1, 2, 4 and 5 again cast to the Fire TV's tab, and report the same.
  7. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ384". Report that you sent it.
- [ ] **VQ385** — The cast remote's own layout on a phone held upright (D548 §1, §2, §5): the bar,
  the receiver's picture in a 16:9 area at full brightness, the timeline with the time under it,
  then the pad and the menus at the bottom, in a thumb's reach. Only a real phone says whether the
  pad sits where a thumb reaches and whether its buttons are big enough to hit without looking. On
  staging, with "feat(web): the cast remote's own layout, its offer area, timeline, pad and menus",
  from your phone:
  1. Play a film and cast it to the Fire TV. Report whether the phone shows, from the top: the
     film's name with "On: ‹the Fire TV›" under it, the picture (not darkened), the timeline with
     the time under it, three rows of round buttons, and Subtitles, Sound and ⁝ at the bottom.
  2. Holding the phone in one hand, press Play, Back 10 s and Forward 10 s with that thumb. Report
     whether each was easy to reach and hit, and whether the TV did each.
  3. Cast an episode with an episode before it and after it. Report whether ⏮ and ⏭ show in the
     top row, and whether each moves the TV to that episode.
  4. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ385". Report that you sent it.
- [ ] **VQ386** — The cast remote on a phone on its side and on a computer (D548 §8): two columns,
  the pad's at the end. Only a real phone says whether its browser's own bars leave the three rows
  room. On staging, with "feat(web): the cast remote's own layout, its offer area, timeline, pad
  and menus":
  1. Cast a film to the Fire TV from your phone, then turn the phone on its side. Report whether
     the picture and timeline sit on the left, the round buttons on the right, and whether anything
     is cut off at the bottom or needs scrolling to reach.
  2. Turn the phone upright again. Report whether it goes back to one column.
  3. On a laptop, in Chrome, open the same film's page while it casts. Report whether it shows two
     columns, the buttons on the right, and how it looks with the window narrowed to half the
     screen.
  4. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ386". Report that you sent it.
- [ ] **VQ387** — The pad's volume on a real receiver (D548 §6): Volume down and up move the film's
  level a tenth, held they repeat, Mute shows pressed while muted, and a Pill says the level a
  moment. Only a real receiver says whether its sound follows quickly enough for a held press to
  feel right. On staging, with "feat(web): the cast remote's pad, its volume held repeating, and
  its keys", from your phone:
  1. Cast a film to the Fire TV. Press Volume down three times. Report whether the TV got quieter
     each press and the phone said "Volume 70 %" and so on in the middle of the picture.
  2. Hold Volume up for 3 s. Report whether the level kept rising while held and stopped when you
     let go.
  3. Press Mute. Report whether the TV went silent and Mute stayed lit. Press Volume up. Report
     whether the sound came back.
  4. Do steps 1 to 3 cast to the TCL TV's tab, and report the same.
  5. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ387". Report that you sent it.
  Step 4 passed (the owner, 2026-12-14, the 65 inch TCL TV in Berlin, TV Bro, staging).
- [ ] **VQ388** — The cast remote while the receiver is not reached (D548 §9): "Reaching ‹TV›…" with
  a turning ring, the pad and the menus greyed and taking no press, and after 15 s "‹TV› isn't
  answering" with Try again. Only a real receiver lost says how this reads. On staging, with
  "feat(web): the cast remote's own layout, its offer area, timeline, pad and menus", from your
  phone:
  1. Cast a film to the Fire TV, then turn the Fire TV's Wi-Fi off (or pull its power). Report
     whether the phone says "Reaching ‹the Fire TV›…" in the picture's middle with a turning ring,
     and the round buttons and menus look greyed out.
  2. Press Play. Report whether nothing happened.
  3. Wait 15 s. Report whether it says "‹the Fire TV› isn't answering" with Try again, and what
     pressing Try again does.
  4. Turn the Fire TV back on. Report whether the remote comes back by itself, and how long it
     took.
  5. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ388". Report that you sent it.
- [ ] **VQ389** — The cast remote's keys on a computer and Up next's ✕ (D548 §3, §10). Only a real
  keyboard and a cast reaching the credits say both. On staging, with "feat(web): the cast remote's
  own layout, its offer area, timeline, pad and menus", on a laptop in Chrome:
  1. Cast an episode with one after it to the Fire TV. Click on the page away from any button,
     then press Space, the Left arrow, the Right arrow, + , - and M. Report what the TV did for
     each.
  2. Seek to just before the credits. Report whether Up next shows at the picture's top-right with
     a ✕, and whether the ✕ puts it away on the laptop without changing the TV.
  3. Seek back a few minutes, then to the credits again. Report whether Up next shows again.
  4. Open the menu that says who is signed in, choose Report a problem, and send one saying
     "VQ389". Report that you sent it.
- [ ] **VQ390** — A cast's remote moving the file's own sound timing on the receiver (D537; the
  plan's "The cast remote's harder parts", item 1): only a real TV says whether the sound moves as
  the phone asks. On staging, with
  "feat(web): a cast's remote times the receiver's sound for its file and its subtitles, and finds subtitles for it", from
  your phone, signed in as a person who is not the admin:
  1. Play a film on the Fire TV's tab, and cast to it from the phone. Open the phone's 🎧 menu.
     Report whether Sound timing shows That device and This file, one under the other.
  2. Press This file's later button four times. Report whether the TV's sound now plays later than
     the picture, and what the phone's This file line says.
  3. Report whether Tell the admin shows under This file, and whether pressing it opens Report a
     problem on the phone saying the file's sound play later for everyone. Send it saying "VQ390".
  4. Sign in on the phone as the admin, cast the same film again, and open 🎧. Press This file's
     later button once, then Make it everyone's. Report whether Make it everyone's goes away.
  Withdrawn 2026-12-08: the remote's file sound timing is removed (the owner, 2026-12-08); nothing is
  left to walk.
- [ ] **VQ391** — A cast's remote moving the subtitles' timing on the receiver (the plan's "The
  cast remote's harder parts", item 2): only a real TV says whether its subtitles move. On
  staging, with "feat(web): a cast's remote times the receiver's sound for its file and its subtitles, and finds subtitles for it", from your phone:
  1. Play a film with subtitles on the Fire TV's tab, cast to it from the phone, and choose a
     subtitle track in the phone's 💬 menu.
  2. In the same menu, press Subtitles later three times. Report whether the TV's subtitles now
     show later than the speech, and whether the phone says "Subtitles show 0.3 s later".
  3. Press Subtitles earlier three times. Report whether the TV's subtitles are back in step.
- [ ] **VQ392** — Find subtitles on a cast's remote (the plan's "The cast remote's harder parts",
  item 3): only a real TV says whether the subtitle the phone fetched shows there. On staging, with
  "feat(web): a cast's remote times the receiver's sound for its file and its subtitles, and finds subtitles for it",
  from your phone:
  1. Play a film with no subtitle track on the Fire TV's tab, and cast to it from the phone.
     Report whether the phone's 💬 menu shows, offering Find subtitles….
  2. Choose Find subtitles…, search, and fetch the first one. Report whether the dialog closes and,
     within a few seconds, the phone's 💬 menu lists the new track.
  3. Choose that track on the phone. Report whether the TV shows its subtitles.
- [ ] **VQ395** — Report a problem from a cast's remote (D524 §2): the remote's ⁝ menu offers it, and
  the report says how the TV plays, not the phone.
  1. Cast a film to the Fire TV's tab from the phone and let it play a while. On the remote, open
     the ⁝ menu and report whether Report a problem is in it.
  2. Choose it, write "VQ395" and send. Report that it sent, and whether the report's playback
     line (in the problems list) names the TV's quality and the film's place, not the phone's.
  3. Pause on the remote, send another, and report whether its state says paused.
- [ ] **VQ396** — A Watch Together session started over a paused film stays paused (the owner,
  2026-11-23; A92).
  1. Play a film in the browser, press pause, and start a Watch Together session from the pause.
     Report whether the film stays paused, here and on the second device that joins.
  2. Press play. Report whether both play. Pause again, leave, and start another session from
     the playing film; report whether it plays on.
  3. Do step 1 again in Firefox, and report the same.
- [ ] **VQ397** — Stop from the cast's remote resumes where the receiver stood, never at 0:00 (D549):
  only a real Fire TV receiver says what the server's answer to Stop holds. From your phone:
  1. Play a film on the Fire TV's tab, let it reach about the 10-minute mark, and pause it on the
     phone's remote. Press Stop casting. Report where the phone's film starts, and that it waits
     paused there, not at 0:00.
  2. Cast again, let it play, and press Stop casting while it plays. Report whether the phone plays
     on from about where the TV stood.
  3. Cast, and stop the TV's tab itself (close it). Report whether the phone's film comes back, and
     where (not 0:00 unless it never played).
  4. If the remote ever shows every control disabled at 0:00, capture the Fire TV Silk browser's
     log (D549 §4) and send it with the time.
- [ ] **VQ398** — The remote's steppers and switches are as pressed until the receiver says (the owner,
  2026-11-24): only a real receiver answers at its own pace. From your phone, casting to the Fire TV:
  1. Open the phone's Sound menu and press "That device later" five times fast. Report whether the
     value climbs by five steps (250 ms) and settles there, with no flicker back, and whether the TV
     ends at the same value after you close and reopen the menu.
  2. Do the same with the 💬 menu's "Subtitles later". (The remote's "This file later" is removed,
     the owner, 2026-12-08.)
  3. Flip the loudness levelling switch twice quickly. Report whether it ends where you left it and
     the TV agrees.
- [ ] **VQ399** — The cast's remote reaches for a television that was switched off, and offers to play
  the film here (D550): only a real receiver that goes silent shows the server's own view. From your
  phone, casting to the Fire TV:
  1. Play a film on the Fire TV's tab and switch the television off at the wall or its remote. Within
     about a minute, report whether the phone's remote says "Reaching Fire TV…", its pad, timeline
     and menus take no press, and the time stops moving.
  2. Wait for "Fire TV isn't answering". Report whether it offers both Try again and Play here.
  3. Press Play here. Report whether the film plays on the phone from about where the TV stood.
- [x] **VQ400** — A page whose discovery requests are never answered leaves "Connecting" for its wait
  for the network (D551): only the owner's phone, with uBlock Origin, holds the requests. On the
  Samsung phone's Firefox for Android:
  1. Turn uBlock Origin back on for the site (undo the trusted mark or the disable).
  2. Open the client origin's link. Report whether, within about 15 s, the page leaves "Connecting"
     for "Waiting for the network", and whether it then tries again by itself (a new "Connecting",
     after 5 s, then longer waits), instead of staying at "Connecting".
  3. Press Try again. Report whether it tries at once.
  **Passed 2026-11-25 (the owner, staging, Firefox for Android with uBlock Origin on):** "FF android
  now works through a reload with ublock origin enabled again."
- [ ] **VQ401** — A cast whose receiver goes away ends with the remote kept, not the film played
  here by itself (D552 §1). On the phone, cast a film to the Chromecast, then switch the Chromecast
  off and wait:
  1. Within about a minute: Reaching, then "‹TV› isn't answering" with Try again and Play here over
     the dimmed picture. Leave them alone.
  2. About two minutes after the switch-off: report whether the note changes to "‹TV›
     unreachable" (D552 §4's wording) with Play here alone, the spinner gone, and whether the film
     stays on the remote (nothing plays on the phone by itself).
  3. Press Play here. Report whether the film plays on the phone as an ordinary play, and from
     about where the television stood when it went off, or a little before it (D552 §2: up to
     about half a minute behind, never ahead).
  Withdrawn 2026-11-26: the cast remote and its notes at an end are removed (D555 §5, §8); VQ406
  walks what an end does now.
- [ ] **VQ402** — A cast this phone did not stop ends with the remote kept, saying why, and Play here
  alone (D552 §4–5): only a real Chromecast's Cast session and a real receiver's take-back show it.
  On the phone's Chrome:
  1. Cast a film to the Chromecast and let it play a minute, then switch the Chromecast off at the
     wall. Within about a minute, report whether the remote says "‹TV› unreachable" with Play here
     alone over the dimmed picture, and whether nothing plays on the phone by itself.
  2. Press Play here. Report whether the film plays on the phone from about where the television
     stood when it went off.
  3. Cast to the Chromecast again, and end the cast from Chrome's own Cast control (the Cast icon
     in Chrome's menu or its notification, Stop casting). Report whether the film plays on the
     phone at once, as the remote's own Stop casting does.
  4. Cast a film to the Fire TV and take control back on it (Back, or OK twice). Report whether the
     phone's remote says "Fire TV stopped casting" with Play here alone, and nothing plays on the
     phone until you press it; then press it and report whether it plays from where the TV left it.
  Withdrawn 2026-11-26: the cast remote and its notes at an end are removed (D555 §5, §8); VQ406
  walks what an end does now.
- [ ] **VQ403** — A cast's end the sender did not ask for, alone and hosting Watch Together (D553):
  only a real Chromecast, a real Fire TV and a phone's real Wi-Fi show it. On the phone's Chrome:
  1. Cast a film to the Chromecast and let it play a minute, then switch the Chromecast off at the
     wall. Report whether the remote says "Reaching ‹TV›…", then "‹TV› isn't answering", then,
     within about two minutes, "‹TV› unreachable" with Play here, and whether nothing plays on the
     phone by itself.
  2. Switch the Chromecast back on and wait for it to show on the network. Report whether a Cast
     again button shows beside Play here (it is built for an Orpheum tab as the receiver alone, so a
     Chromecast should show none), and press Play here: report whether the film plays on the phone
     from about where the television stood.
  3. Host a Watch Together session on the phone and join it from a second device, then cast the
     session's film to the Chromecast and switch the Chromecast off at the wall. Report whether the
     phone plays the film by itself within about two minutes, saying "‹TV› unreachable. Playing here
     so your session goes on", and whether the second device carried on playing meanwhile.
  4. Cast a film to the Fire TV and take control back on it (Back, or OK twice). Report whether the
     phone's remote says "Fire TV took control" with Play here and Cast again, and nothing plays on
     the phone by itself; press Cast again and report whether the Fire TV plays the film from where
     it stood, paused, and the phone shows its remote again.
  5. Cast a film to the Chromecast, then switch the phone's Wi-Fi off for 20 s (no mobile data) and
     on again. Report whether the remote says "Can't reach the server" meanwhile, whether the
     Chromecast plays on, and whether the remote comes back working once the Wi-Fi is on.
  Withdrawn 2026-11-26: the cast remote and its notes at an end are removed (D555 §5, §8); VQ406
  walks what an end does now.
- [ ] **VQ404** — A receiver unheard for about 15 s is given up, Try again gone, and the host's
  notice closes on OK (D554): only a real Chromecast, a real Fire TV and a phone's real Wi-Fi show
  it. On the phone's Chrome:
  1. Host a Watch Together session on the phone and join it from a second device, then cast the
     session's film to the Chromecast and switch the Chromecast off at the wall. Report whether,
     within about 15 s, the phone plays the film itself with the notice "‹TV› unreachable. Playing
     here so your session goes on"; whether OK closes the notice and it stays closed; and whether
     the second device carried on playing.
  2. Alone, cast a film to the Fire TV and pull its power. Report whether, within about 15 s, the
     remote says "Fire TV unreachable" with Play here and no Try again, nothing playing on the phone
     by itself; then power the Fire TV on, open Orpheum on it, and report whether Cast again appears
     once it is back.
  3. Alone, cast a film to the Chromecast, then put the phone in airplane mode for 30 s and take it
     out again. Report whether the remote says "Can't reach the server" meanwhile, then returns to
     its controls, the Chromecast playing on, and whether nothing ends.
  Withdrawn 2026-11-26: the cast remote and its notes at an end are removed (D555 §5, §8); VQ406
  walks what an end does now.

- [ ] **VQ405** — The Play page's top bar and its controls upright and on its side (D555 §8–9): only
  a real phone's turning and a real browser's full screen show it. On the phone's Chrome, then on a
  computer's Chrome:
  1. Open any film and play it, the phone held upright. Report whether the top bar shows above the
     picture, the controls lie under the picture and never hide, and nothing lies over it.
  2. Turn the phone on its side. Report whether the controls go over the picture, hiding as it
     plays, and whether play and pause is larger than the buttons beside it.
  3. Press ⤢. Report whether the picture fills the screen with no top bar; press Next and report
     whether the next film stays full screen with no flash of the top bar; leave full screen and
     report whether the top bar comes back with the film in the page under it.
  4. On the computer, report whether the top bar shows above the film with the controls over it,
     and whether ⤢ and Escape go into and out of full screen the same way.
- [ ] **VQ406** — Every end of a cast puts the film back on the phone's Play page, with no note and
  no press asked (D555 §5–6): only a real Chromecast, a real Fire TV and a phone's real Wi-Fi show
  it. On the phone's Chrome:
  1. Cast a film to the Chromecast and let it play a minute, then switch the Chromecast off at the
     wall. Report whether, within about half a minute, the film is on the phone's Play page, paused,
     at or a little before where the television stood, with no note to press away.
  2. Cast a film to the Fire TV and press Back on its remote. Report whether the film stays on the
     television, the cast going on (nothing pressed there ends it). Then pull the Fire TV's power.
     Report whether, within about half a minute, the film is on the phone, paused where the Fire TV
     stood.
  3. Cast to the Chromecast again and end the cast from Chrome's own Cast control (Stop casting).
     Report whether the film is on the phone at once, paused.
  4. Host a Watch Together session on the phone and join it from a second device, then cast the
     session's film to the Chromecast and switch the Chromecast off at the wall. Report whether the
     phone plays the film on by itself within about half a minute, and whether the second device
     carried on playing meanwhile.
  5. Alone, cast a film to the Chromecast, then put the phone in airplane mode for 15 s and take it
     out again. Report whether the Chromecast plays on and the phone's Play page works it again once
     the phone is back, nothing ended.
- [ ] **VQ407** — The Chromecast's sound, subtitles and volume from the phone's Play page (the owner,
  2026-11-26: "Anything it can do, I want"): only a real Chromecast's Cast session, its Web Audio and
  its own drawing of a subtitle track show them. On the phone's Chrome, cast a film with two audio
  tracks and subtitles to the Chromecast. Then:
  1. Press the volume button on the pad. Report whether the slider and mute move the TV's sound,
     whether Mute shows pressed and a second press brings the sound back, and whether the phone's
     slider follows when the TV's own remote changes the volume.
  2. Open Sound: choose the other audio track, then Dialogue boost on, then Level loudness off and on.
     Report whether each is heard on the TV within a few seconds, the film playing on.
  3. In Sound timing, move the sound 500 ms later. Report whether the TV's sound moves.
  4. Open Subtitles: choose a track. Report whether it shows on the TV, how long it took, and
     whether moving its timing 2 s later moves it.
  5. Stop the cast, and cast the film again. Report whether the track, the boost and the subtitles
     you chose come back as you left them.
  6. Cast an episode with one after it, press Next episode on the pad, then load the phone's page
     again. Report whether the TV plays on in the next episode, not the one before.
- [ ] **VQ408** — A household behind a network that lets no direct path form plays through the
  hosted relay (D558 §7): only the two friends' own networks show it, the lead's walk having forced
  the relay in a browser on the home's network (plans/hosted-relay.md, Proof). Once a friend's
  server is installed and its account's "Hosted relay" mark is on, as it is from the start
  (D567 §7):
  1. On a phone on mobile data, Wi-Fi off, sign in to the friend's household and play a film for
     two minutes. Report whether it plays, and how long the first picture took.
  2. Tell the lead the time of day it played. The lead reads the server's log for that
     connection's path, and, where it was relayed, the relay's `relayAllocationEnded` line for the
     household: its transport, its seconds and its bytes.
  3. Repeat on a network known to block UDP, where one is at hand (an office's or a hotel's
     Wi-Fi). Report whether it plays; the relay's line should say `tls`.
  4. Where a step above played, open the page's problem report or tell the lead the time: the
     first connection on such a network asks the relay only 3 seconds after trying without it
     (D559 §1), so report whether the first page after sign-in took noticeably longer than the
     pages after it.
- [ ] **VQ409** — A phone on a network whose first gathering finds nothing past the device gathers
  once more, and its problem report says what it gathered: only such a network shows it (a bus's
  Wi-Fi over several mobile uplinks, the owner's Firefox on Android, 2026-11-26).
  1. On a bus's or a train's Wi-Fi, open Orpheum and use it as usual.
  2. When "Orpheum could not reach its server" shows, copy the report. Report its Steps: the
     line `WebRTC: offer sent with …` names what the phone gathered, and a line `gathered nothing
     past this device; gathering again` says the second try was made.
  3. Tell the lead the time of day. The lead reads the server's log for that connection.
- [ ] **VQ410** — A Watch Together guest's keys do what its buttons do (D557 §6): only a real
  remote, and a real keyboard's media keys, show it. Host a session on a computer, play a film,
  and make two links: one that gives play and pause and seeking, one that gives neither.
  1. Open the first link on the Fire TV. With the overlay hidden, press OK, then Left and Right,
     then the remote's play/pause. Report whether each pauses, plays or steps the film for
     everyone, as on the host's own player.
  2. Open the second link on the Fire TV. Press the same keys. Report whether the film goes on
     for everyone with nothing moved, and whether Back still leaves full screen.
  3. On a computer, open the first link. Press Space, Left, Right, −, +, M and F, and a
     keyboard's media play/pause key. Report whether each does what its button does: the group
     pauses, plays and steps; the volume and mute are this page's own; F puts the film full screen.
  4. Open the second link on the computer and press the same keys. Report whether only −, +, M
     and F do anything.

- [ ] **VQ411** — A Chromecast's volume shows as a number on the pad (the owner, 2026-11-26: "Yes,
  show a number"): only a real Chromecast's Cast session says its volume and its changes. On the
  phone's Chrome, cast a film to the Chromecast, the pad upright. Then:
  1. Press Volume up twice and Volume down once. Report whether "Volume ‹n› %" shows in the middle
     of the picture at each press, and whether the number matches the TV's own volume bar.
  2. Press Mute. Report whether it shows "Volume 0 %", and whether a second press shows the level
     again.
  3. Turn the volume with the TV's own remote, then press Volume up on the pad. Report whether the
     number starts from the level the TV's remote left.
- [ ] **VQ412** — The caster's pad shows a Chromecast's volume as the TV's own remote changes it
  (the owner, 2026-11-27): only a real Cast session says a change made at the TV. On the phone's
  Chrome, cast a film to the Chromecast, the pad upright, and press nothing on the pad. Turn the
  volume up and down with the TV's remote. Report whether "Volume ‹n› %" shows on the phone at
  each change and goes a moment after the last.
- [ ] **VQ413** — The caster's pad sets a Chromecast's volume again after the phone's Chrome was
  left and returned to (the owner, 2026-11-27: "When I leave the browser and then go back again,
  the volume buttons on the caster don't do anything anymore"): only a real phone shows whether
  Chrome reloads the tab or hands the page its Cast session back. On the phone's Chrome, cast a
  film to the Chromecast, the pad upright. Leave Chrome for another app for a minute, return,
  and press Volume up and Volume down. Then reload the page and press them again. Report, each
  time, whether "Volume ‹n› %" shows on the phone and the TV's volume changes.
- [ ] **VQ414** — A Chromecast's volume goes through the cast's session, the receiver saying the
  device's own (D557 §5; the owner, 2026-11-27: the pad's volume buttons did nothing once the phone
  had reconnected, and a change made with the TV's remote did not show on the pad). On the phone's
  Chrome, cast a film to the Chromecast, the pad upright. Press Volume up, Volume down and Mute on
  the pad: the TV's volume changes and "Volume ‹n› %" shows. Change the volume with the TV's own
  remote: the number shows on the pad, nothing pressed there. Turn the phone's Wi-Fi off for 40 s
  and on again, then press Volume down: the TV's volume changes. Report each.
  The lead walked the presses and the Wi-Fi step on staging, 2026-11-27 (a Pixel 3a, the
  Chromecast): each press changed the level the receiver says, none went through the phone's Cast
  session, and after the Wi-Fi was back, that session gone, Volume down, Volume up and Mute still
  did. The TV's remote is the owner's to press.
  The owner, on production, 2026-11-27: the presses and the reconnection pass ("I can reconnect the
  session and control the volume"); the remote's change did not show unless the number was already
  up. One cause found and fixed: a press here was shown again whenever the receiver came back to
  the volume it had said before the press. Owed again: press Volume down on the pad, wait for the
  number to go, then turn the volume up and down with the TV's remote: the number shows at each
  change, the TV's own. The steps on the pad are now 5 % (D562).
- [ ] **VQ415** — A cast this phone stops comes back as it was on the TV (D564 §1): only a real
  phone's Chrome shows whether it lets the film start again without a fresh press. On the phone's
  Chrome, cast a film to the Chromecast and let it play; press Stop casting on the pad: the film
  goes on playing on the phone from about where the TV was. Cast it again, pause it on the pad,
  press Stop casting: it comes back paused there. Then once more, playing, stopped with Chrome's own
  Cast button's Stop: it plays on the phone. Do the playing case with the Fire TV too. Report each,
  and whether the browser refused the start ("Paused — press Play to start." on the phone).
- [ ] **VQ416** — The caster's page says when the TV waits for its OK (D564 §2): only the devices
  show a Fire TV whose page was never pressed holding a cast. Reload the Fire TV's Orpheum page
  (or let it sleep and wake it), press nothing on it, and cast a film to it from the phone: the
  phone's cast page shows "Waiting for someone to press OK on ‹the Fire TV's name›" over the key
  frame while the TV shows "Press OK to start". Press OK on the TV's remote: the words go from the
  phone as the film starts. Report each, and how long the words took to go.
- [ ] **VQ417** — A page whose network changed long after it loaded reconnects through the relay
  (D564 §3; the owner's phone, production, 2026-11-26, could not reach the server for two
  minutes): only a real network that only the relay carries shows the relay admitting the
  credentials fetched again. On the phone's Chrome, open a film's page on production and leave it
  open for twenty minutes, the phone on Wi-Fi. Then turn the VPN on (one that leaves over IPv4
  alone) or move to a network with no IPv6, and open the Cast panel. Report whether the page
  reconnects within a minute, and, from the page's problem report, whether its steps say "the
  relay's credentials were stale; fetched them again" and a connection through the attempt that
  asked the relay.
- [ ] **VQ418** — The Cast panel says it is reconnecting while a page makes new connections (D564
  §4; the owner's phone, production, 2026-11-26, said the server could not be reached while it
  reconnected): only a real network change shows how long a page takes to connect again. On the
  phone's Chrome, open a film's page with the Fire TV's Orpheum tab in front, open the Cast panel,
  then close it. Turn the phone's Wi-Fi off (or the VPN on) and open the Cast panel again at once.
  Report whether it says "Reconnecting to the server…" with the Fire TV still listed and not
  pressable, whether the Fire TV becomes pressable once the page has connected again, and, if the
  page has not connected within thirty seconds, whether it then says the server could not be
  reached (by the clock alone, D564 §4 as amended 2026-11-27: on the first walk, with no read
  failed, it still said "Reconnecting…" at 38 s).
- [ ] **VQ419** — A page told its network changed judges its connections at once (plan
  item 10, option D; the owner's phone, production, 2026-11-26, held its dead connections for
  seconds before making new ones): only a real phone's Chrome fires `navigator.connection`'s change
  event and shows how soon its connections go disconnected after it. On the phone's Chrome, open a
  film's page, start the film, then turn the Wi-Fi off so the phone moves to mobile data. Report how
  many seconds pass before the film plays on, and before the Cast panel lists the Cast devices
  again; and, from the page's problem report, whether its steps say a connection is gone because
  "it went disconnected as the browser's network changed". Then, on Wi-Fi alone, let the film play
  for a few minutes: report any stall, which a change that is no move must not cause.
- [ ] **VQ420** — A Chromecast's next episode is warmed as its Up next shows, and starts on that
  decision (the owner, 2026-11-27: a Chromecast's next episode started cold, 10 to 20 s): only a
  real Chromecast and node show how soon the next starts. Cast an episode of a series, not the
  last, from a phone to the Chromecast, seek it to a minute before its end, and let it reach its Up
  next. Before pressing anything, read the core's log: report whether it shows the next file's
  playback asked with `cause=upNext` as the Up next showed, and its first chunk ready before the
  press. Then press Next on the phone's remote: report how many seconds the next episode takes to
  play, and whether the log shows no second playback asked for it (no `cause=playPage` for the
  next file). Then cast another episode, let its Up next show, and press Stop instead: report
  whether the log shows the warmed playback let go of.
- [ ] **VQ421** — A VAAPI node decodes and scales a quality on the GPU, and a film the card cannot
  decode still plays, decoded on the CPU (the owner, 2026-11-27: "We should be using the hardware
  available to us for as much as we can"). The sandbox has no card, so only a node whose System page
  shows `h264_vaapi` chosen (staging's NUC7, production's J3455) can show it. On that node's core,
  in a browser with the player's quality set to a ladder quality (not Original), play an HEVC film
  from its start and again after a seek to its middle. In the node's log, report the
  `chunkRunFinished` lines' `decodedOn` (want `gpu`) and `speed`, and the CPU the node used while
  it ran; then step between Original and the ladder quality and report any jump, stall or change of
  shape in the picture where the two meet. Then play a RealVideo film (or another codec FFmpeg has
  no VAAPI decoder for, such as MPEG-1 or Theora), and an H.264 High 10 film (a profile the card's
  decoder lacks), each at the ladder quality: report that each plays and that its runs say
  `decodedOn` `cpu`, and, for the High 10 film, how long its first chunk took (its first run fails on
  the GPU at its first picture and is made again on the CPU, logging `gpuDecodeFailed` with what
  FFmpeg said: report that line's `why`).
  **Walked on staging's NUC7 in headless Chromium (the lead, 2026-11-27):** HEVC Main (file 289)
  and Main 10 (file 279) ran `decodedOn=gpu` at 11 to 14 times real time from the start and after
  a seek, first chunks in 1.1 to 2.3 s, FFmpeg using 30 to 75 % of one core of four; the Main 10
  picture was clean and rightly coloured. H.264 High 10 (file 3131), RealVideo (17525) and MPEG-1
  (18253) ran `cpu` and played. Left for a hand: stepping between Original and a ladder quality,
  and nothing else: played again once the node logged it, the High 10 film's first run failed on the
  card as the source says ("Failed setup for format vaapi: hwaccel initialisation returned error",
  then "Impossible to convert between the formats supported by the filter…"), was made again at
  once and finished `decodedOn=cpu`.
- [ ] **VQ422** — A film cast to a Chromecast while it was still loading here goes to the TV playing,
  from where it stands as the TV is ready, not paused at its start (the owner, staging, 2026-11-27:
  the TV stayed black and paused, handed the film where it stood at the press). On an Android phone
  in Chrome, open a film from its page and press the Cast sign and Chromecast at once, before the
  picture starts; pick the Chromecast in Chrome's picker after a few seconds. Report whether the TV
  plays the film, and whether the core's log shows the receiver's `changeItem` at about where the
  phone stood as the cast was made (a few seconds past the resume position), with no `paused` group
  change after it. Then cast a film paused here mid-film: report what the TV shows (the standing
  picture, or black) while it waits paused, and whether the phone's remote plays it.
  *First half passed (the owner, staging, 2026-11-27: "the chromecast starts playing almost
  immediately now"); the cast made paused is still to walk.*
- [ ] **VQ423** — The scrub bar shows the picture of the place a remote's arrows step to, or a
  finger drags to, above its time (trickplay.md phase F3, for F4): only a real Fire TV and phone
  show whether the picture follows the press and drag, stays on the screen at both ends, and costs
  the film's start nothing. On staging, once a film's scrub-bar pictures are made (its
  `GET /files/{id}/trickplay` answers, not 404), open it on the Fire TV and let it start: report
  how soon it plays, as before. Show the controls, focus the timeline and press Right a few times,
  then hold Left: report whether each step's picture shows above the bar with its time, matches the
  place the film then plays from, and vanishes a moment after the last press; and whether at the
  film's first and last minutes the picture stays wholly on the screen. On a phone's Chrome, open
  the same film and drag the bar's marker slowly end to end: report whether the picture follows
  the finger without lag, and whether it is above the finger, not under it. Then cast the film from
  the phone and drag the remote's bar: report the same. Last, open a film whose pictures are not
  made yet: report that the bar shows the time alone, as before.
- [ ] **VQ425** — A node runs its start-up speed trials once, out of the way of a film playing, and
  says how fast it makes each kind of film (start-quality-by-node-speed.md §1, phase S1). The
  sandbox's machine is not a node in use, so only staging's NUC7 and production's J3455 can show it.
  On each, after the node starts on this build, leave it idle and read its log: report the
  `speedTrialsDone` line's `trials` (want 18) and `took`, and, with the node's log at debug, each
  `speedTrial` line's codec, height, made quality, `speedPercent` and `decodedOn`, and any
  `gpuDecodeFailure`, `notTried` or `failure`. Then play a film while a trial runs (the first ten
  minutes after a start): report that the film's first chunk comes as fast as without trials and
  that the trials end later. Restart the node unchanged: report that no `speedTrialsDone` line
  follows and that the core still holds the trials (the node's status carries them).

- [ ] **VQ424** — A cast being started says so on the cast's page, with Cancel, its controls waiting
  for the TV's first picture (D569). On an Android phone in Chrome, cast a film playing here to the
  Fire TV whose app is closed: report the words over the cast page's picture, in order ("Connecting
  to Fire TV…", then "Loading on Fire TV…"), whether Play, the seeks and Next take no press until the
  TV shows its picture while the volume steps work the TV, and whether the words go once it plays.
  Cast a film paused here: report whether the page says "Paused on Fire TV" with Play focused, and
  whether Play starts the TV. Cast again and press Cancel while it loads: report whether the TV stops
  and the film plays here where it stood. With the Fire TV's network unplugged, cast and wait 25 s:
  report whether the page says the TV is slow to start, Cancel still under it. Then cast to the
  Chromecast and report what the phone shows between the press and the TV's first picture.
- [ ] **VQ427** — A cast's remote shows the film's scrub-bar picture of the TV's place, not a key
  frame made on demand (D571). On an Android phone in Chrome, cast a film whose scrub-bar pictures are
  made to the Fire TV: report whether the picture over the cast page is the TV's place, whether it
  changes about every ten seconds as the film plays, and whether it is sharp enough to tell the place
  by or too soft. Seek forward a minute from the pad: report whether the picture follows once the TV
  is there, with no blank between. Do the same from a desktop's Chrome in a wide window, where the
  picture is drawn largest, and report sharp enough or too soft. Then cast a film just added, whose
  pictures are not made yet: report whether its still shows, and whether the picture replaces it as
  they are made during the cast.
- [ ] **VQ426** — A Chromecast being connected says so on the film's page, with Cancel, from the
  pick in Chrome's picker (D570). On a computer in Chrome, play a film, press Cast, then Chromecast,
  and close Chrome's picker with no TV picked: report whether the page changes at all. Press
  Chromecast again and pick the Chromecast: report whether "Connecting to ‹TV›…" shows over the
  film with Cancel at once, whether play/pause, the seeks, Next and their keys take no press
  meanwhile while the volume still steps, and whether the cast's page then takes over with no
  moment of the film's page alone. Cast again and press Cancel before the TV shows anything:
  report whether the TV's Orpheum app closes, no cast starts, and the film plays on here where it
  stood. Cast once more and, once the page says "Loading on ‹TV›…", click its Cancel with the
  mouse: report whether it takes the click and the film comes back here playing where it stood.

- [ ] **VQ428** — OK on a playing film shows the whole overlay and pauses nothing (D574). On the Fire
  TV, play a film and wait until nothing shows. Press OK: report whether the whole overlay shows
  with the scrub bar in focus and the film playing on. Press OK again within three seconds: report
  whether it pauses and the pause sign shows. Press Back once, so the paused picture shows alone,
  then OK: report whether it plays with nothing shown. Press the remote's play/pause button with nothing showing: report whether the
  pause sign and scrub bar show.

- [x] **VQ429** — A cast's picture fades to the next (the owner, 2026-11-28). On the phone, cast a
  film to the TV and watch the remote's picture for half a minute: report whether each new picture
  fades in over the one before in about a third of a second, with no blank or flash between, and
  whether a seek far ahead does the same. **Passed 2026-11-28 (the owner, staging):** "the fade
  looks good".- [x] **VQ430** — A Chromecast's film counts as played, and its pictures come (D580). On the phone,
  cast a film whose scrub bar has no pictures yet to the Chromecast, and watch the remote: report
  how long until its picture changes from the film's art to a frame of the film, and whether the
  film is in Continue Watching at the place it reached after the cast is stopped. **Passed 2026-11-28 (the lead, staging, the
  Pixel to the test Chromecast):** file 386, with no pictures, played on the Chromecast alone; its
  receiver reported "started" 3 s after the playback began, its trickplay job went to a play's
  priority and was done, and the remote showed a frame of the film, all within 45 s, during a scan's
  quick pass of its disk. **And 2026-11-28 (the owner, staging):** "I played an episode and went
  stright to chromecast, then saw the images appear about 20s later. I scrolled ahead and then went
  back to the home page, where it showed up in continue playing."
- [x] **VQ431** — OK on a television's "Up next" plays the next episode and stays there. On a Fire TV,
  play an episode from its title's page with the remote, go near its end, and press OK on the "Up
  next" offer, twice more after it: report whether the next episode plays, and whether the page
  ever goes to the title's. **Passed 2026-11-28 (the lead, staging, the test Fire TV):** before the
  change the page went to the title's page in three tries of three, Silk leaving full screen 80 ms
  after the next player's stage was put there; after it the whole page is what is full screen, the
  three presses left the next episode playing on its Play page, and Back still left the film.
- [ ] **VQ432** — the release workflow writes the record under the key list served, with no
  repository variable. At the next release's run of release-image, open the step "Write the release
  into the unsigned release record": passes when it ends without error and the attached
  `release-record` has a `root-version` line equal to the `version` line of
  `<PUBLISHER_PLACE>/.well-known/orpheum/publisher-root/latest`. The repository's variable
  `PUBLISHER_ROOT_VERSION` can then be deleted. (`.github/workflows/release-image.yml`,
  `scripts/key_list_version.py`)
- [ ] **VQ433** — Work in the way of a playback is paused, and goes on from where it was (D582 §3–5).
  Needs a core and a node both on node protocol 85. With a scan of a library running, or read-throughs
  queued so one runs, play a film that must be encoded in software until the Nodes page shows the
  node held back; then stop the playback. Report: (1) whether the Nodes page showed the scan's and the
  read-through's work as paused during the playback, not gone; (2) whether, within a minute of the
  playback ending, the same work was running again and its progress went on from where it was, not
  from the start; (3) whether the playback itself kept up. Then, with two read-throughs running on one
  disk, ask for a scan of a library on that disk from its page: report whether a read-through shows
  paused while the scan's examining runs, and runs on after it.
  **Part seen 2026-11-29 (the lead, staging, a rescan of a film library while headless Chromium
  played film 1 and sought four times):** each time the playback's run of chunks started, the
  examinings running on the node read "paused" in the jobs list, and they ran on within seconds of
  the run's end; none failed or was queued again; the playback gained 5.0 s of film every 5 s
  throughout. **More seen 2026-11-29 (the lead, the Intel Mac of the install trials, a 2011 Sandy Bridge, on
  this batch's build, three generated 40-minute HEVC films):** a scan's whole-file hash of a new
  film had run 17 s when a browser's playback of another film on the same disk started its
  encode; the hash read "paused" for the 69 s the playback lasted, under the same job, never
  queued again, and was running 1 s after the playback stopped. It then ended in 15 s, where the
  two hashes after it, unpaused, took 26 s and 25 s each: it went on from where it was. The
  playback gained 10.0 s of film every 10 s. **Still to see:** the node was never held back,
  since even that machine's software encode kept up; and a read-through pausing for a scan's
  examining, which there lasts under a second. Both need a node slower than any the lead has, or
  a film far heavier; the mechanism each rests on is the one seen here.
- [x] **VQ440** — Files that failed is reached and read with a remote, and its line goes when it is
  opened (D583). On staging, as an admin, with at least one file that has failed since the last
  look: (1) on a Fire TV, open Needs attention from the header's sign and report whether the line
  "N files failed since you last looked." is there; (2) press OK on it and report whether Files
  that failed opens, each row saying the file's id, what failed, when, how often and the version;
  (3) with the arrows alone, reach each row's "Copy for the report" and press OK: report whether it
  says it copied, or shows the text to select; (4) go back to Needs attention and report whether
  the line is gone and the header's sign with it, if nothing else needs you; (5) on a computer,
  press the same button and paste: passes when the text names the file by its id and holds no
  path, file name or title. (`web/apps/web/src/failed-files.tsx`, `internal/core/failedfiles`)
  **Passed 2026-11-29 (the lead, staging, the test Fire TV and headless Chromium, as an admin of
  the lead's own), after one fix:** on the TV the line was there, OK opened the list, every row's
  button was reached with the arrows and said it copied, and the line was gone on the way back (the
  sign stayed for other items). Step 5 failed at first: the copied text held the title two files
  carry in their own tags, in FFmpeg's account of them, which the scrubber now drops ("fix(problemreport):
  a report drops what a media file says of itself in FFmpeg's output"); after it, all ten texts
  copied in the computer's browser named the file by its id and held no path, file name or title.
  The page is long to walk with a remote: filed for the next batch (closed-beta.md).
- [x] **VQ441** — A cast's remote keeps its Pause through a seek (the owner, 2026-11-29, casting
  from Chrome on a Mac to a Fire TV: the button flipped to Play at each seek and back after). On
  staging, cast a film from a computer's browser to a Fire TV and let it play: (1) seek forward with
  the remote's scrub bar and with its step buttons and report whether the button stays Pause until
  the TV plays on; (2) seek again and press Pause before the TV plays on: report whether the TV
  stops paused at the new place and the button shows Play; (3) while paused, seek, and report
  whether the button stays Play and the TV stays paused at the new place.
  **Passed 2026-11-29 (the lead, staging, headless Chromium casting film 1 to the test Fire TV):**
  the button read every 50 ms, the TV's video every 250 ms. Playing, a scrub and three step presses
  left the button Pause in every sample (180 and 197) while the TV sought for 4 to 6 s and played
  on; Pause pressed 300 ms after a scrub left the TV paused at the new place and the button Play;
  paused, a scrub and a step left the button Play and the TV paused at the new place.
  (`web/apps/web/src/session-remote.tsx`, `web/packages/sdk/src/together-roster.ts`)
- [x] **VQ442** — A Mac's compose file starts on a current Docker Desktop (D589 §2). On a Mac with
  Docker Desktop 4.43 or newer and no change to its settings, start `deploy/mac/compose.yaml` in a
  folder of its own with a release that knows the route, and report: (1) whether `docker ps` shows
  orpheum-core and orpheum-node healthy; (2) whether `http://127.0.0.1:8440` opens the setup page,
  and which address it offers as the one at home; (3) whether a film plays in a browser on another
  device of the house. Walked by the lead on the Intel Mac's Docker Desktop 2.3 alone, which never
  showed the socket's refused chmod. **Parts 1 and 2 passed** (the owner, 2026-11-29, on the M4 with
  Docker Desktop 4.43.1, engine 28.3.0, and the lead on the same Mac's OrbStack, engine 29.8, both
  with main's x86 image under emulation): both containers healthy, and the first request naming the
  Mac's own address taught the server it, which the setup page then offered (D592). **Part 3 passed**
  (the lead, 2026-11-29): an arm64 image of main, built on the M4 and run on its OrbStack, made its
  admin and a library by the welcome page's one press, and a film of it, converted by the arm64
  FFmpeg, played in Chrome on the test Pixel over the house's network for 36 seconds with no error in
  either log. Not walked: an arm64 image on Docker Desktop itself, and a release's own pulled image.
  (`internal/deployment/templates/household.yaml`, `internal/deployment/mac_test.go`)
- [ ] **VQ443** — On a Mac, a request through the router is away and one at home is at home (D593).
  On a Mac behind a router that maps ports by UPnP, NAT-PMP or PCP, start `deploy/mac/compose.yaml`
  with a release that has D593, name the router on the System page, and report: (1) whether the
  System page's port mapping says the router forwards the HTTPS port outside to the Mac's address at
  home at 8445; (2) whether a browser at home on `https://<the LAN name>:8444` is offered the admin's
  pages; (3) whether the test phone off the house's Wi-Fi, opening the server's public name, plays a
  film and is offered no admin's page, the core's log naming its request "direct from away"; (4)
  with no router named, whether the System page says to name one. (`cmd/orpheum/https.go`,
  `cmd/orpheum/config_discovery.go`, `internal/core/api/home_network.go`)
- [ ] **VQ444** — Windows's compose file, as built, installs by the guide and plays (D594).
  On the Windows 11 VM with Docker Desktop and WSL 2, follow docs/users/install.md's On Windows
  with `deploy/windows/compose.yaml` and a `.env` naming `ORPHEUM_MEDIA` alone, then with
  `ORPHEUM_MEDIA_2` too, and report: (1) whether `docker compose ps` lists `orpheum-core` and
  `orpheum-node` healthy, and `docker volume ls` shows `orpheum_data`, `orpheum_run` and
  `orpheum_orpheum-empty`; (2) whether the first admin is made at `http://<the PC's address>:8440`
  from a phone at home with the code from `docker logs orpheum-core`; (3) whether a library made of
  `/media/1/<a folder>` scans, and a film plays on the phone; (4) whether `/media/2` is offered
  with `ORPHEUM_MEDIA_2` set and not without; (5) whether the Update page shows the Docker steps;
  (6) after `docker compose down` and `up -d`, whether the admin and the library are kept.
  **Passed but for part 5** (the lead, 2026-11-29, on the Windows 11 VM, Docker Desktop 29.9.3, the
  file as generated and an image of main, `APPUSER_PUID` and `APPUSER_PGID` left unset as the guide
  says): (1) both healthy at the first start, the three volumes there; (2) the admin made by typing
  the code on the page at port `8440`, from a headless Chromium on another machine of the network,
  not a phone; (3) the folder under `/media/1` made a library, scanned, and its film played at
  1080p; (4) `/media/2` offered with `ORPHEUM_MEDIA_2` set and not without; (6) the admin and the
  library kept. Part 5 is unseen: a development build's Update page shows no steps, so the first
  release's walk owes it. The setup page still names the data folder `appdata/orpheum`, which
  Windows has none of.
  **Parts 7 to 11, owed** (the backups folder and the two wordings, built 2026-11-30): with the file
  as now generated, in Windows PowerShell 5.1 (**Terminal**, not PowerShell 7), and report:
  (7) before the first admin, whether the setup page says the code is in the core's log,
  `docker compose logs orpheum-core`, and names no `SETUP-CODE.txt` or `appdata`; (8) after making
  the admin and waiting for the first scheduled backup (System, Backups), whether `dir backups` in
  the compose file's folder lists a `backup-<time>.tar.gz` of the same name; (9) on a release's
  image, whether the Update page shows `docker compose pull` and `docker compose up -d` as two
  lines, with no `&&`, and whether running each in turn updates it; (10) after
  `docker compose down -v` and the guide's "To put a backup back" steps 1 to 4, whether its step 3
  first names the newest file of `backups`, and after `--yes` and the start, whether the admin signs
  in with the old password, the library is there, and a secret set before (System, the TMDB key)
  still opens, not asking to be entered again; (11) with the `backups` folder deleted while the
  server runs, whether the next backup still shows as done on the Jobs page and the core's log has
  one `backup's copy could not be written` warning.
  **Parts 7, 8, 10 and 11 passed; 9 owes a release** (the lead, 2026-11-30, the same VM, Windows
  PowerShell 5.1 over ssh, an image of main): (7) the setup page says the link and the code are in
  the log and names `docker compose logs orpheum-core`, no file and no `appdata`; (8) the first
  start on the new file wrote `backup-<time>.tar.gz` into `backups` at once, and a fresh server
  with no admin wrote none; (10) twice over, after `docker compose down -v`: step 3 named the
  folder's newest file, and after `--yes` and the start the admin signed in with the old password
  and the library's posters were there (no TMDB key was set, so a sealed secret was not tried; the
  plan said `secret.key` is installed); (11) with the folder deleted, "Back up now" made the backup
  and the log had the one warning. Part 9: a development build's Update page shows no steps.
  **Found and mended (D595 §7):** after part 11, a restart had Docker make the folder again as
  root's, and every copy failed with `permission denied` until the folder was deleted with the
  server down; with `orpheum-folders` giving the folder to the server's user, the next
  `docker compose up -d` made it writable and a copy was written within seconds. Seen besides: the
  System page's Backups text on Windows said nothing of the `backups` folder or of a copy that
  fails; built since on the owner's go (D595 §8), its tests the proof, not walked on the VM.
  (`deploy/windows/compose.yaml`, `internal/deployment/templates/household.yaml`,
  `internal/deployment/household.go`)
- [ ] **VQ445** — A file's error on Files that failed is summed up in one line in its row and shown
  whole in a dialog (closed-beta.md, "Files that failed is long to walk with a remote"). The fold this
  item first walked is gone, replaced on the owner's word (2026-11-30): "a short summary per line
  and a button to pop up the details rather than fold a huge chunk of data out on the page". On
  staging, as an admin, with at least two files whose error runs to many lines (plays that failed in
  FFmpeg), on the test Fire TV:
  1. Open Files that failed and press Down from the first row's "Show the whole error" until focus
     is on the second row's. Report how many presses it took and whether the focused button stayed
     on the screen at each.
  2. Report whether each row shows its error as one line, cut with "…" where it runs past.
  3. Press OK on "Show the whole error". Report whether a dialog opens titled "File N's error" with
     the whole error in it, and the whole dialog on the screen.
  4. Press Down, then Up, a few times. Report whether the error scrolls a step at a time inside the
     dialog, and whether Down at its end reaches Done.
  5. Press Back. Report whether the dialog closes with focus on the "Show the whole error" that
     opened it.
  6. On a computer at the https address, open the same page, press "Copy for the report" in a row
     and paste it into a text editor, then open its dialog and do the same with its "Copy for the
     report". Report whether each paste holds the whole error, to its last line.
  7. On the test Fire TV, with files failed since you last looked, open Needs attention, press OK
     on "N files failed since you last looked.", then Back. Report what has focus (expected: the
     page's landing place, its first line, never nothing).
  (`web/apps/web/src/failed-files.tsx`, `web/apps/web/src/focus-navigation.ts`,
  `web/apps/web/src/input-layer.tsx`, `web/apps/web/src/needs-attention.tsx`)
  Walked by the lead on the test Fire TV, staging, 2026-11-30: steps 1 to 5 passed with one-line
  errors (one press a row, the focused button on the screen each time, the dialog whole on the
  screen, Back to the button that opened it). Not yet seen there: an error of many lines scrolling
  in the dialog (step 4; staging listed none), and step 7, which needs a file failed since the list
  was last looked at. Step 6 is the owner's, at a computer. Seen besides: Down from the banner
  reaches a row's "Copy for the report", the nearer button, not "Show the whole error"; and a row
  whose error is one line still offers "Show the whole error", which shows that same line.

- [ ] **VQ446** — A Chromecast tells the core at once that it left a playback, as the Play page
  does (D258 §2, D309 §7; navigation-and-widgets-answers-2026-10-27.md, "The receiver's play
  reports are a second wiring"): before, the core kept a cast film's work, its run on the node,
  until its idle drop. Only a real Chromecast and node show the core hearing it. On staging, from a
  phone, cast a film to the Chromecast and let it play a minute, then:
  1. On the phone, play another film to the same cast. In the core's log, report whether a line
     `a player left its playback` with `logEvent=playerLeft` and `reason=replaced` comes within a
     second or two of the press, and whether the node's log shows the first film's run stopped then,
     not minutes later.
  2. Seek the second film to a minute before its end (a film with nothing next) and let it end.
     Report whether the log shows `playerLeft` with `reason=left` as the screen goes black.
  3. Cast an episode with a next one, seek to its Up next, and press Next on the phone's remote.
     Report whether the log shows `playerLeft` with `reason=replaced` for the episode left.
  4. Cast a film again, let it play, and press Stop on the phone's remote. Report whether the log
     shows `playerLeft` with `reason=left` as the cast ends.
  Walked by the lead on the Chromecast from the Pixel's Chrome on staging (2026-11-30), the
  core's log read beside it; all four passed. Step 1: `playerLeft` with `reason=replaced` 0.26 s
  after the press. Step 2: `reason=left` as the film ended, the phone back on the film's page.
  Step 3: at Up next's offer, `reason=replaced` 0.5 s after the press, and 0.33 s after the
  remote's own Next episode. Step 4: `reason=left` 0.37 s after Stop casting, the guest receiver
  removed 0.6 s later. The node's half of step 1 was not shown: staging's films are made at some
  46 times their speed, so the first film's run had finished before the press and none was there
  to stop. A film whose run lasts minutes (a 4K one on the owner's node) shows it.
  (`web/apps/cast-receiver/src/device.ts`, `web/apps/cast-receiver/src/play-reports.ts`)

- [ ] **VQ447** — Night mode narrows a film's loudness range, kept for the device it is chosen on
  (D336 §2, §5). The compressor's settings are the builder's, not the owner's: report whether each
  sounds right. On staging, signed in, with a film that has quiet dialogue and loud passages (a
  battle, an explosion), at a computer in Chrome with headphones, and on the test Fire TV:
  1. In Chrome, play the film to a quiet scene that turns loud within a minute or so, open Sound
     (🎧). Report whether Dynamic range reads "Dynamic range: Full range", under Dialogue boost
     where the boost is offered.
  2. Press Dynamic range, then Night mode. Report whether the film starts again where it was within
     a few seconds, and the menu then says "Dynamic range: Night mode".
  3. Listen through the quiet scene into the loud one. Report whether the dialogue is about as loud
     as before and the loud passage clearly quieter than at the full range, and whether anything
     pumps (the background swelling and sinking around speech) or clips.
  4. Choose Light compression and listen to the same stretch. Report whether it sits between the
     two: the loud passage a little quieter than the full range, nothing pumping.
  5. Turn the Dialogue boost on with Night mode (a 5.1 film offers it). Report whether both are
     heard together, the dialogue raised and the loud passages held down.
  6. Reload the page and play another film. Report whether it starts with the range last chosen
     (the menu says so, and it plays from the server: the play line's reason is soundRange).
  7. On the test Fire TV, signed in as the same person, play the same film. Report whether Dynamic
     range there says "Full range" (the range is the device's, not the person's), then choose
     Night mode and report what is heard, as in step 3, from the television's speakers.
  8. Back in Chrome, choose Full range. Report whether the film plays its own sound again, as it
     did before step 2 (a stereo film from its own file).
  (`internal/node/encode/mix.go`, `internal/core/preferences/sound_range.go`,
  `internal/core/decide/decide.go`, `internal/core/chunks/streams.go`,
  `web/apps/web/src/sound-menu.tsx`, `web/apps/web/src/sound.tsx`, `web/apps/web/src/play.tsx`)

- [ ] **VQ448** — A card's "…" opens by a long press of OK, and is a badge over the poster only
  where a pointer or a finger is in use (D597). Only a real remote shows how long its OK is held and
  whether Silk repeats it, and only real screens show the badge over real posters. On staging, with
  at least two films partway watched, so Home shows Continue Watching:
  1. On the test Fire TV, open Home in a new Silk tab and press Down from the banner once. Report
     where focus is (expected: the first card's poster, with no "…" drawn over it and no stop
     before it).
  2. Report whether "Hold OK for more" shows on that card, and whether it reads on its poster.
  3. Press OK briefly. Report whether the film plays and no menu opens.
  4. Press Back to Home, then hold OK on a card for about a second and let go. Report whether the
     menu with Hide opens, focus on Hide, and whether the film did not play, neither at the hold nor
     at the release.
  5. Press Back to close the menu, open Home in a new tab, and press Down to a card. Report whether
     the hint no longer shows.
  6. On the Pixel 3a and on a desktop browser, open Home. Report whether each card in Continue
     Watching has a "…" badge at its poster's top right corner, readable over the poster, and
     whether tapping or clicking it opens the menu with Hide.
  Walked by the lead on the test Fire TV on staging (2026-11-30), its keys pressed through adb and
  the page read over Silk's devtools. Steps 1–3 passed: Down from the banner put focus on the
  first card's link, no "…" drawn, "Hold OK for more" on its poster in white on a black of 80%;
  a brief OK played the film and opened no menu. Steps 4–5 passed with OK held for a second over
  the devtools, which is not the remote: the menu opened within the second, focus on its one
  entry, Home still the page at the hold and after the release, and the hint gone from then on, in
  a new load of Home too. adb's long press is no hold (it played the film, as a brief press does),
  so **the real remote's held OK is left for the owner**, with whether the hint reads over a real
  poster; the hint was put back as unseen on the TV for it. Step 6 passed on the Pixel's Chrome
  and a headless desktop browser: each Continue Watching card had the badge, 44 px square at the
  poster's top right corner, and a tap or a click opened the menu with Hide, Home still the page.
  (`web/apps/web/src/card-hold.ts`, `web/apps/web/src/card-menu-hint.ts`,
  `web/apps/web/src/poster-card.tsx`, `web/apps/web/src/poster-card.css`)
- [ ] **VQ449** — A Watch Together guest chooses the dynamic range and the dialogue boost of their
  own sound, and hears it made for them alone (D598 §2). Only real ears hear night mode and the
  boost. On staging, with a film whose sound is 5.1 surround:
  1. On a desktop browser signed in as `admin`, open Watch Together and copy a guest link. Put the
     5.1 film on.
  2. On the Pixel 3a, in a private Chrome window signed in to nothing, open the link and join. Open
     the Sound menu. Report whether it has Dynamic range and Dialogue boost.
  3. Choose Dynamic range, then Night mode. Report whether the film plays on from where the group is
     within a few seconds, and whether loud scenes are quieter while speech stays clear.
  4. Report whether the host's sound on the desktop did not change.
  5. Turn Dialogue boost on. Report whether the voices are clearer.
  6. Have the host put another film on, then back. Report whether the Pixel's Sound menu still shows
     Night mode and the boost on.
  7. On the Fire TV, signed in as `admin`, join the same session as a guest and open the Sound
     menu. Report whether its range is the one the Fire TV's own films play at.
  Walked by the lead in two headless browsers on staging (2026-11-30): a guest by link chose
  Night mode, the page asked for the film again at that range, played on a second behind the
  host and kept the choice in the browser. The hearing, the boost and steps 6–7 are left.
  (`web/apps/web/src/together-sound.ts`, `web/apps/web/src/together-guest-tracks.tsx`,
  `internal/core/api/together.go`)
- [ ] **VQ450** — A node with two graphics cards encodes with VAAPI on the card an admin names on
  the System page, and falls back to the processor, said so, when that card fails (D599). Only a
  machine with two real cards shows each card's trial and an encode on the second. On a machine
  with two cards whose render nodes are passed to the node's container (`/dev/dri/renderD128` and
  `/dev/dri/renderD129`, or as `ls /dev/dri` lists them):
  1. Open the System page as the admin. Report what the node's part says under its trials (expected:
     one VAAPI trial for each card, each saying whether it worked) and what **Card for VAAPI** shows
     (expected: Automatic).
  2. Open **Card for VAAPI**. Report which choices it lists (expected: Automatic and each render
     node, and no `card0`).
  3. Choose the second card. Report whether "Saved" shows, and, after reloading the page a minute
     later, whether it says VAAPI encodes on the second card.
  4. Play a film that needs preparing, from its start. Report whether it plays, and what
     `cat /sys/class/drm/card1/device/gpu_busy_percent` (or `intel_gpu_top` for an Intel card) shows
     for the second card while it prepares.
  5. Stop the node's container, remove the second card's render node from its `devices`, start it
     again, and reload the System page. Report what it says (expected: the card chosen did not work,
     so video is encoded on the processor, and the choice reads as a card this machine no longer has).
  6. Choose Automatic, reload a minute later, and report the card VAAPI encodes on. Put the second
     card back in the compose file after.
  (`internal/node/encode/encoder.go`, `cmd/orpheum/node.go`, `internal/core/api/system.go`,
  `web/apps/web/src/system-card.tsx`)
- [ ] **VQ451** — A cast plays at the dynamic range chosen for it on the remote that casts, kept as
  the receiving device's own (D598 §3). Only real ears hear night mode, and only the devices show
  the remote working them. On staging, with a film whose sound is 5.1 surround:
  1. On the Fire TV, open Orpheum signed in as `admin` and leave it on the ready page. On a desktop
     browser signed in as `admin`, open the 5.1 film and press **Cast**, then choose the Fire TV.
  2. On the desktop, open the **Sound** menu. Report whether it shows **Dynamic range: Full range**
     after **Dialogue boost**.
  3. Choose **Dynamic range**, then **Night mode**. Report whether the Fire TV plays on from where
     it was within a few seconds, whether loud scenes are quieter while speech stays clear, and
     whether the desktop's Sound menu now says **Dynamic range: Night mode**.
  4. Stop the cast. On the Fire TV itself, play the film and open its **Sound** menu. Report
     whether it says **Night mode**; then on the desktop open the film without casting and report
     whether its own Sound menu still says **Full range**.
  5. Set the Fire TV back to **Full range** from its own Sound menu.
  6. On the desktop in Chrome, press **Cast** and choose the Chromecast. Open the **Sound** menu and
     report whether it shows **Dynamic range: Full range**.
  7. Choose **Dynamic range**, then **Night mode**. Report whether the TV plays on from where it was
     within a few seconds, and whether loud scenes are quieter.
  8. Stop the cast and cast the film to the Chromecast again. Report whether the Sound menu says
     **Night mode** from the start. Then choose **Full range** to put it back.
  Walked by the lead in two headless browsers on staging (2026-11-30), one the receiving device:
  the remote's Sound menu offered Dynamic range, Night mode made the receiver ask for the film
  again and play on from where it was, the receiver kept the range as its own preference, and the
  menu then said Night mode. Steps 1–5 walked by the lead on the real Fire TV on staging
  (2026-11-30, the TV's Silk driven over its devtools, a headless desktop browser the remote): the
  remote's Sound menu said Full range, Night mode had the TV playing on from where it was (13 s
  before, 28 s fifteen seconds later, never paused), the menu then said Night mode; the cast
  stopped, the TV's own Sound menu said Night mode while the desktop's own said Full range; set
  back from the TV's menu, it said Full range. Steps 6–8 walked by the lead on the Chromecast
  from the Pixel's Chrome (2026-11-30): the remote's Sound menu said Full range; Night mode had
  the Chromecast asking for the film again and playing on (0:27 before, 0:29 six seconds later,
  the remote's time reading 0:00 once between), the menu then Night mode. **Step 8 failed**: cast
  again, the menu said Full range. The range is kept on the Chromecast's device, which the core
  makes for each cast and removes at its end (D465 §1), so a Chromecast keeps it for one cast
  alone; the fix is proposed in the plan's Next batch. The hearing is left.
  (`web/apps/web/src/cast-remote-choices.tsx`, `web/apps/web/src/cast-remote-keep.ts`,
  `web/apps/web/src/player-tracks.tsx`, `web/apps/cast-receiver/src/sound-panel.ts`,
  `web/apps/cast-receiver/src/device.ts`, `internal/core/api/devices.go`)
  Step 8's failure is fixed by D602 §1: a Chromecast's range is kept by the person casting and the
  Chromecast's name, and walked again as VQ452.
- [ ] **VQ452** — A Chromecast keeps the dynamic range a person left it at for their next cast to
  it, and another person casting to it gets their own (D602 §1). Only the Chromecast shows its
  receiver made anew for each cast. On staging, with a film whose sound is 5.1 surround:
  1. On the desktop in Chrome, signed in as `admin`, open the 5.1 film, press **Cast** and choose the
     Chromecast. Open the **Sound** menu and report what **Dynamic range** says.
  2. Choose **Dynamic range**, then **Night mode**. Report whether the TV plays on from where it was
     within a few seconds.
  3. Stop the cast. Press **Cast** again and choose the same Chromecast. Open the **Sound** menu and
     report whether it says **Dynamic range: Night mode** from the start, and whether loud scenes
     are quieter.
  4. Stop the cast. Sign in as a second person on another browser (or a private window), open the
     same film, cast it to the same Chromecast, and report what the **Sound** menu's **Dynamic
     range** says (expected: that person's own, **Full range** if they never chose one on it).
  5. Stop that cast. As `admin` again, cast to the Chromecast, choose **Full range** to put it back,
     and report whether the Sound menu then says **Full range**.
  (`internal/core/preferences/sound_range.go`, `internal/core/api/devices.go`,
  `internal/core/api/guest_receivers.go`, `internal/core/live/guest.go`)
  Steps 1 to 3 and 5 walked by the lead on the Chromecast on staging from the Pixel (2026-12-01):
  the menu said Full range at the first cast; Night mode was chosen and the film played on from
  its place; the cast was stopped and made again, and the menu said Night mode from the start;
  Full range was chosen, and a third cast said Full range. Not walked: step 4, the second person
  (held by `TestGuestReceiver_ACastDevicesRangeIsKeptForThePersonsNextCastToItsName`), and
  nobody has listened to it.
- [ ] **VQ453** — A real core enrols from its Network page against a household's own
  discovery, run by the release binary, and is claimed by the key `orpheum discovery key` prints
  (D603). Only a core on a real network, reaching the discovery by its public name and
  certificate, does the whole enrolment. On a machine the core can reach at a name with a real
  certificate (here `discovery.example.org`; put the machine's own name everywhere it shows):
  1. Write `/srv/orpheum-discovery/discovery.toml` holding these lines, with the certificate's
     paths:
     `issuer = "discovery.example.org"`, `state_dir = "/srv/orpheum-discovery/state"`,
     `certificate = "files"`, `certificate_file = "/etc/ssl/discovery.pem"`,
     `key_file = "/etc/ssl/discovery.key"`.
  2. Run `orpheum discovery --config /srv/orpheum-discovery/discovery.toml`. Report whether it
     prints a recovery key, the discovery's identity and two keys' fingerprints, then keeps running.
     Copy the identity; keep the recovery key somewhere safe.
  3. Stop it with Ctrl-C and run the same command again. Report whether it prints nothing this
     time and keeps running, and what `ls -l /srv/orpheum-discovery/state` lists (expected:
     `chain.json`, `everyday-key` readable by its owner alone, `published`, and no recovery key).
  4. In another shell, run `orpheum discovery key --config /srv/orpheum-discovery/discovery.toml`.
     Report what it prints (expected: a key of sixteen letters and digits on one line, and a line
     saying to type it on the core's Network page, naming the issuer).
  5. On the core, open the Network page as the admin, choose **Link another way**, type
     `discovery.example.org` as the discovery's name and your password, and press **Connect
     here**. Report whether the page shows an identity to compare, and whether it is the one step 2
     printed.
  6. Press **They are the same: connect**. Report what the page then says (expected: waiting to be
     claimed, and a place for the key).
  7. Type a key one letter off the one step 4 printed, with your password, and press **Claim**.
     Report what the page says (expected: the discovery didn't accept that key).
  8. Type the key step 4 printed, with your password, and press **Claim**. Report what the page
     says (expected: Claimed: clients can find this server), and whether the page's wording about
     an account at the discovery fits a discovery with no accounts.
  (`cmd/orpheum/own_discovery.go`, `cmd/orpheum/own_discovery_keys.go`,
  `discovery/single/key.go`)
- [ ] **VQ454** — A phone away from home plays a film through the household's own relay, paired
  from the core's Network page by the code `orpheum relay code` printed (the household relay
  plan's R2). Only a real relay on a public address, and a phone on mobile data, show devices are
  given it and reach the server through it. On a machine with a public IP address (here
  `203.0.113.9`; put the machine's own everywhere it shows), with ports 443 and 3478 (TCP and UDP)
  and UDP 49152 to 65535 open to the internet:
  1. Write `/srv/orpheum-relay/relay.toml` holding these lines:
     `mode = "household"`, `state_dir = "/srv/orpheum-relay/state"`,
     `public_address = "203.0.113.9"`.
  2. Run `orpheum relay --config /srv/orpheum-relay/relay.toml`. Report whether it keeps running
     with no error.
  3. In another shell, run `orpheum relay code --config /srv/orpheum-relay/relay.toml`. Report
     whether it prints a code and a key's fingerprint.
  4. On the core, open the Network page as the admin. Report whether it has a section
     **Your own relay** saying **No relay is paired.**
  5. Type `203.0.113.9` in **Relay's address** and the code step 3 printed in **Pairing code**, and
     press **Pair**. Report the section's state line (expected: **Paired with the relay at
     203.0.113.9:443 since** a time, the fingerprint step 3 printed, and within a minute, on
     reloading the page, **Its last test passed at** a time).
  6. On the phone, with Wi-Fi off and on mobile data, open the web client, sign in, and play a film
     for a minute. Report whether it played.
  7. Stop the relay with Ctrl-C and wait two minutes, then reload the page. Report the state line
     (expected: **Its last test failed at** a time, said as needing fixing). Start the relay again.
  8. Press **Unpair**, then **Unpair** in the question. Report whether the section says **No relay is
     paired.**
  (`internal/core/ownrelay/service.go`, `internal/core/api/own_relay.go`,
  `web/apps/web/src/own-relay.tsx`)

- [ ] **VQ455** — A household's own discovery obtains its certificate from Let's Encrypt by
  TLS-ALPN-01 on its own port 443, the default `certificate = "acme"` (D603). Only a real CA,
  reaching the machine at its public name, checks the challenge. On a VPS whose name points at it
  (here `discovery.example.org`; put the machine's own name everywhere it shows), with TCP 443 open
  to everyone and nothing else listening on it:
  1. Write `/srv/orpheum-discovery/discovery.toml` holding these lines, with your own e-mail:
     `issuer = "discovery.example.org"`, `state_dir = "/srv/orpheum-discovery/state"`,
     `acme_email = "you@example.org"`.
  2. Run `orpheum discovery --config /srv/orpheum-discovery/discovery.toml` as a user allowed to
     take port 443 (root, or with `setcap cap_net_bind_service=+ep` on the binary). Report whether
     it keeps running and logs no "the certificate was not obtained" line within a minute.
  3. On another machine, run `curl -sv https://discovery.example.org/ -o /dev/null`. Report the
     `issuer:` line it prints (expected: Let's Encrypt's), and whether it ends with no certificate
     error.
  4. Run `ls -l /srv/orpheum-discovery/state`. Report the lines for `tls-certificate.pem`,
     `tls-key.pem` and `acme-account-key.pem` (expected: each `-rw-------`).
  5. Stop it with Ctrl-C and start it again as in step 2. Report whether step 3 still works and the
     log shows no new certificate obtained (it keeps the one it has).
  (`cmd/orpheum/own_discovery_tls.go`, `internal/core/certificate/certificate.go`)
- [ ] **VQ456** — A Chromecast taking a Watch Together guest's part plays at the dynamic range the
  guest chooses on their phone, kept for their next cast to it, the group's sound unchanged (D598
  §3). Only a Chromecast plays the film again at the range. On staging, with a film whose sound is
  5.1 surround, from the Pixel:
  1. On a desktop browser signed in as `admin`, open Watch Together and copy a guest link. Put the
     5.1 film on.
  2. On the Pixel, in a private Chrome window signed in to nothing, open the link and join. Press
     **Cast**, then **Chromecast**, and pick the Chromecast. Report whether the page says
     **Playing on** and the Chromecast's name, and whether the TV plays the film where the group is.
  3. Under the cast's controls, open the **Sound** menu. Report whether it has **Dynamic range:
     Full range** and nothing else.
  4. Choose **Dynamic range**, then **Night mode**. Report whether the TV plays on from where the
     group is within a few seconds, and whether loud scenes are quieter.
  5. Report whether the desktop's film did not jump or pause, and its sound did not change.
  6. Press **Stop casting**, then cast to the same Chromecast again as in step 2. Open the
     **Sound** menu and report whether it says **Dynamic range: Night mode** from the start.
  7. On the desktop, put another film on, then the 5.1 film again. Report whether the Pixel's
     **Sound** menu still says **Night mode**.
  8. On the Pixel, choose **Full range** to put it back, and stop casting.
  9. In another Chrome window on the Pixel, signed in as a second person (not `admin`), join the
     same session from the desktop's Watch Together invite, then press **Cast** in the status bar
     and pick the same Chromecast. Repeat steps 3 and 4 and report the same.
  10. Stop that cast and cast again to the same Chromecast. Report whether the **Sound** menu says
      **Dynamic range: Night mode** from the start; then choose **Full range** to put it back.
  (`web/apps/cast-receiver/src/guest-part.ts`, `web/apps/cast-receiver/src/guest.ts`,
  `web/apps/web/src/together-on-the-remote.tsx`, `web/apps/web/src/together-sound.ts`,
  `web/apps/web/src/google-cast.ts`)
- [ ] **VQ457** — The hosted discovery marks a server whose check-in names its household's own
  relay, and a phone away from home plays through that relay (D604, the relay plan's R3; built in
  orpheum-connect). Only a real relay on a VPS and a real phone show it. Needs VQ454's relay
  paired to the server, and the server on the paid discovery:
  1. On the server's **Network** page, under **Your own relay**, check that it says it is
     paired and that its test passes. Wait 5 minutes.
  2. In the operator's console, open **Servers**. Report whether your server's **State** reads
     `claimed, own relay`, and whether any other server says "own relay".
  3. Open your account's page there. Report whether **Its server** says
     **Own relay:** its last check-in named its household's own relay.
  4. On a phone on mobile data, not the home's Wi-Fi, open the household's link and play a film.
     Report whether it plays, and what the player's path says.
  5. On the relay's VPS, read the relay's log. Report whether it shows an allocation for the
     household at the time of step 4.
  6. Under **Your own relay** on the server, press **Remove**, and wait 5 minutes. Report whether
     **Servers** no longer says "own relay" and the account's page says
     **No own relay in its last check-in.**
  7. Repeat step 4. Report whether it still plays.
  (orpheum-connect: `internal/cores/turn.go`, `internal/cores/held.go`, `internal/panel/`)
- [ ] **VQ458** — A household's own relay runs beside its own discovery from
  `deploy/discovery/compose.yaml`, takes the discovery's certificate, and a phone on a network that
  lets only TLS out plays through it by `turns:` (the household relay plan's R4). Only a real VPS
  with a Let's Encrypt certificate, and a real restricted network, show it. On the VPS of VQ455
  running the discovery with Docker as `deploy/discovery/README.md` says (here
  `discovery.example.org` at `203.0.113.9`; put the VPS's own everywhere they show):
  1. Open UDP and TCP 3478, TCP 5349 and UDP 49152 to 65535 in the VPS's firewall. Follow
     `deploy/discovery/README.md`, "Your own relay", steps 1 to 4. Report whether
     `docker compose logs orpheum-relay` shows the relay started and no error.
  2. Run `openssl s_client -connect discovery.example.org:5349 -servername discovery.example.org
     </dev/null` on another machine. Report the `issuer=` line (expected: Let's Encrypt's) and the
     `Verify return code` line (expected: `0 (ok)`).
  3. Follow the guide's steps 5 and 6. Report the section's state line on the server's Network page
     (expected: **Paired with the relay at 203.0.113.9:5349**, the fingerprint step 5 printed, and
     within a minute, on reloading, **Its last test passed at** a time).
  4. On the server, run `docker compose logs orpheum | grep ownRelaySecured` (or the server's log
     however it runs). Report whether a line names `discovery.example.org:5349`.
  5. On a laptop on a network that lets only TCP 443 and 5349 out (or with its firewall blocking
     outgoing UDP and TCP 3478), open the web client from away from home, sign in and play a film
     for a minute. Report whether it played. In Chrome, `chrome://webrtc-internals` then shows the
     selected candidate pair: report whether its local candidate is a `relay` one over `tls`.
  6. Run `docker compose restart orpheum-relay` and wait two minutes. Report whether the section's
     last test passed again.
  (`deploy/discovery/compose.yaml`, `deploy/discovery/README.md`, `internal/relay/certificate.go`,
  `internal/core/ownrelay/secured.go`, `internal/core/turn/own_relay.go`)
- [ ] **VQ459** — A film whose subtitles are plain shows them as the browser's own captions, drops
  no frames on a Fire TV stick for them, and they stand above the player's controls while those show
  (D611). Only real devices show the frames dropped and where each browser draws a cue. On staging:
  1. On the Fire TV in Silk, play a film with a SubRip subtitle chosen for one minute, then the same
     minute with subtitles off. Report the dropped frames per minute of each in the player's stats
     (expected: about the same, near 1), and whether the captions read well: white, a dark outline,
     no box.
  2. Choose an anime's styled (ASS) subtitle with signs or lines at the top. Report whether its
     signs and lines stay where they were placed.
  3. Back on the plain subtitle, at a line of dialogue, press OK to show the controls on the Fire TV.
     Report whether the caption rises above the controls' rows, not under them, and whether it
     drops back to its place as they hide.
  4. Repeat step 3 on a phone in portrait (tap the picture) and on a computer (move the mouse).
     Report the same on each.
  5. On the computer, put the video full screen. Report whether the caption stands at the foot.
  (`web/packages/player/src/subtitle-styling.ts`, `web/packages/player/src/subtitles.ts`,
  `web/packages/player/src/fullscreen-captions.ts`, `web/apps/web/src/film-player.css`,
  `web/apps/web/src/overlay-measure.ts`)
- [ ] **VQ460** — A plain subtitle's caption is drawn by the page itself (D612): it stands on the
  picture, not in the black under it, rises above the player's controls without dimming while they
  show, and has no box behind it. Only real devices show the look. On staging, with a film whose
  SubRip subtitle is chosen:
  1. On the Fire TV in Silk, play a minute with the subtitle on. Report the dropped frames per minute
     in the player's stats (expected: near 1), and whether the caption reads well: white, a dark
     outline, no box, about the size the browser's own captions had.
  2. At a line of dialogue, press OK to show the controls. Report whether the caption rises above the
     scrub bar, stays bright (not dimmed with the picture), and drops back as the controls hide.
  3. On a phone held upright, play the same film. Report whether the caption stands on the picture,
     near its foot, not in the black under it; tap the picture and report whether it rises above the
     controls when they reach the picture.
  4. Turn the phone on its side and repeat step 3. Report the same.
  5. In Chrome on a Mac, play the same film. Report whether a dark box is drawn behind the caption.
     Then put the video full screen with the browser's own button, if offered, and report whether a
     caption still shows there.
  6. On the phone, choose an anime's styled (ASS) subtitle. Report whether its signs and lines stay
     where they were placed.
  (`web/packages/player/src/page-caption.ts`, `web/packages/player/src/subtitles.ts`,
  `web/packages/player/src/fullscreen-captions.ts`, `web/apps/web/src/film-player.css`)
- [ ] **VQ461** — The Chromecast's receiver draws a subtitle's caption itself, lower on the picture
  (D612 §7), and a phone's caption stands closer to the scrub bar (D612 §8). Only the devices show
  the look. On staging:
  1. Cast a film with a subtitle chosen to the Chromecast. Report whether the caption is white with
     a dark edge and no box, and whether its last line now stands about a line to a line and a half
     lower than before, clear of the picture's bottom edge.
  2. Watch a minute of it. Report whether the picture stays smooth while captions change.
  3. On the phone on its side, play the same film in the browser and tap the picture at a line of
     dialogue. Report whether the caption stands just above the scrub bar, not touching its knob.
  **Steps 1 and 3 passed** (the owner, 2026-12-03: "Phone looks better"; "Chromecast looks good
  now", after the Chromecast was restarted to load the new receiver). Step 2 is not yet reported.
  (`web/apps/cast-receiver/src/picture-panel.ts`, `web/apps/cast-receiver/index.html`,
  `web/apps/web/src/overlay-measure.ts`)
- [ ] **VQ462** — A signed-in guest stays in the session and the call as the group goes on to the
  next episode (the owner, 2026-12-04). On staging, with two devices, each signed in as a
  different person:
  1. On device A, host a session and start an episode of a series; join from device B as a
     signed-in guest and press its Play page's tap. Talk from each device and report whether each
     hears the other.
  2. On device A, skip to the episode's credits and let the next episode start. Report whether
     device A's list of people ever shows device B's person leave and join again, and whether the
     voices carry on with no gap.
  3. On device B, press Leave. Report whether device A shows them gone.
  (`web/apps/web/src/together-voice.tsx`, `web/apps/web/src/together-viewer.tsx`)
- [ ] **VQ463** — In a pause, a voice call's levelling holds its gain, so the room is not lifted to
  the voice's loudness (the research on the room's noise, 2026-12-04, §5 steps 1 and 2). Only a
  real microphone in a real room shows it. On staging, with two devices in a Watch Together call,
  device A an Android phone (whose levelling is the sender's own):
  1. In a quiet room, speak on device A for 5 s, then stay silent for 30 s. Report whether device B
     hears the voice at an even loudness and the pause as near silence, with no hiss rising in it.
  2. Repeat with a fan running near device A. Report whether the fan stays as quiet in the pause as
     it was under the voice.
  3. Repeat with the film playing from device A's room speakers. Report whether the film's sound
     in the pause stays no louder than under the voice.
  4. Afterwards, in the core's log, read the `voiceMeasured` lines for device A in each run and
     report `levellingGain`, `levellingGainHighest`, `microphoneLevel`, `noiseFloor` and the
     `hasEchoCancellation`, `hasNoiseSuppression` and `hasAutoGainControl` fields; the highest gain
     in a pause should stay near the gain under the voice.
  (`web/packages/sdk/src/together-voice-level.ts`)
- [ ] **VQ464** — A person links their own Trakt account by the code, and unlinks it (D610, stage
  a). Only the real Trakt shows it. On staging, signed in as a person whose role may link Trakt, with
  a Trakt account of your own:
  1. Open Your account. Report whether the Trakt card shows Link Trakt and the line "Orpheum uses
     Trakt but is not endorsed or certified by Trakt."
  2. Press Link Trakt. Report whether a code and trakt.tv's address show.
  3. Open the address on a phone, sign in to Trakt and enter the code. Report whether the card
     then says "Linked to Trakt as" your Trakt name, and how long it took.
  4. Press Unlink and confirm. Report whether the card offers Link Trakt again, and whether
     Orpheum is gone from your connected apps at trakt.tv.
  5. Press Link Trakt, then at trakt.tv press No. Report what the card says.
  6. As the admin, turn off Use Trakt under Settings, Metadata. Report what the card says.
  (`internal/core/providers/trakt/`, `web/apps/web/src/trakt-card.tsx`)
- [ ] **VQ465** — What a person plays reaches their own Trakt (D610, stage b; D615 §3). Only the
  real Trakt shows it. On staging, linked to a Trakt account of your own (VQ464), in a browser:
  1. Play a film that has a TMDB id for a minute, then pause. Report whether trakt.tv shows it as
     watching now, and then paused, within a few seconds.
  2. Seek to about 85 % of it and stop playing. Report whether trakt.tv's history has it (it
     should not: below the watched point only a pause is sent).
  3. Play it on to its credits, or its end. Report whether trakt.tv's history has it once, dated
     now.
  4. Mark an episode watched by hand. Report whether trakt.tv's history has it (it should not).
  5. As the admin, turn off Use Trakt, play an episode to its end, turn Trakt back on and wait a
     minute. Report whether trakt.tv's history has that episode (it should not).
  (`internal/core/providers/trakt/scrobble.go`)
- [ ] **VQ466** — What a person watched at Trakt is watched here, a rewatch is counted and sent,
  and a stop carries the real progress (D610, stage c and the owner's answers). Only the real
  Trakt shows it. On staging, linked to a Trakt account of your own (VQ464), in a browser:
  1. At trakt.tv, add to your history a film the staging library has, one you have not watched on
     staging. Open Home on staging, wait two minutes and open the film (Home asks Trakt what
     changed, at most once a minute; otherwise it is read within the hour). Report whether it
     shows watched.
  2. At trakt.tv, remove that film from your history. Open Home on staging, wait two minutes and
     open the film. Report whether it shows unwatched (D622 §5: the play whose entry is gone is
     retired).
  3. At trakt.tv, add it to your history again, and open it on staging as in step 1. Then open its
     ⋯ menu and press Mark unwatched. Report whether it asks first, saying the plays are removed
     at Trakt too, whether no Undo shows after, and whether trakt.tv's history has lost the film
     within a few seconds.
  4. Play another film to its credits and stop. Report the progress trakt.tv's history shows for
     it, if it shows one, and whether staging says nothing of a count (watched once).
  5. Play the same film again to its credits. Report how many entries trakt.tv's history has for
     it and what count staging's page shows: the two should agree (D622 §3: where Trakt replaces
     the earlier entry, staging holds one play too).
  6. In Settings, Trakt, press Unlink and confirm. Report whether the films above stay watched.
  (`internal/core/providers/trakt/watched_in.go`)
- [ ] **VQ467** — The core's certificate on a P-384 key is taken by the Fire TV and the Chromecast
  (the crypto-agility audit's proposal 9; Let's Encrypt's recommendation of 2026-12-03). Only the
  devices' own TLS stacks show it. First, the lead: deploy this build to staging, remove the
  staging core's kept `tls-certificate.pem` and `tls-key.pem` (each certificate's prefix with
  them) and restart it, so it asks for a new certificate at once; confirm with
  `openssl s_client -connect <the core's HTTPS name>:443 </dev/null | openssl x509 -noout -text`
  that the key is `ASN1 OID: secp384r1`. Then, on staging:
  1. On the Fire TV, in Silk, open the staging page, sign in and play a film for a minute. Report
     whether the page loads, and whether it plays, as before.
  2. On the Fire TV, in Silk, open the core's LAN name over HTTPS as the discovery publishes it
     (`https://<LAN address with dashes>.<core id>.<zone>:8443`). Report whether the page loads or
     Silk shows a certificate or connection error.
  3. From a phone or computer, cast a film to the Chromecast and let it play for a minute. Report
     whether the receiver starts and the picture plays, as before.
  4. If any step fails, report the error the device shows, and the time, for the core's log.
  (`internal/core/certificate/certificate.go`, `Obtain`)
  **The lead's part and walk, 2026-12-04:** staging's certificate is on `secp384r1`; steps 1 to 3
  passed on the lead's Fire TV (Silk), Pixel and Chromecast. The owner's own television and
  Chromecast are the walk still owed.
- [ ] **VQ468** — Where a person paused at Trakt is where a title resumes here, when that pause
  is newer, by Trakt's own time, than the last pause or play Orpheum sent of it (D622 §11, which
  replaces the rule of 2026-12-04). "Within the hour" below is sooner after opening Home. Only the
  real Trakt's `/sync/playback` shows it. On staging, linked to a Trakt account of your own (VQ464), in a browser:
  1. In another app that scrobbles to Trakt, play a film the staging library has, one you have not
     played on staging, to about a third, and stop. Within the hour, open it on staging. Report
     whether it offers to resume, and at about what time against the app's.
  2. Do the same with an episode. Report the same for it.
  3. On staging, play that film to about two thirds and stop. Then, in the other app, play it to
     about a tenth and stop. Within the hour, report where staging resumes it (it should be about a
     tenth: Trakt's pause is newer than the one staging sent).
  4. On staging, play the episode to about half and stop, and wait an hour without touching it at
     Trakt. Report whether it still resumes at about half.
  5. Report whether trakt.tv's history shows any new play or pause from staging for steps 1 and 2
     (it should not: nothing taken from Trakt is sent back).
  6. In Settings, Trakt, press Unlink and confirm. Report whether the film still resumes where it
     did.
  (`internal/core/providers/trakt/resume_in.go`)
- [ ] **VQ469** — An admin changes the server's key from the Network page, and its certificates
  follow, and a browser that knew the old key follows (D618 §1, §2, §4). **Pressing the button changes staging's key for good: it cannot be undone,
  and every device that knows staging must follow the change.** Only a real discovery and a real
  CA show it. On staging, signed in as `admin`, in a browser:
  1. Open System, Network. Report whether "Change this server's key" is under the fingerprint,
     with its explanation under the button, and write down the fingerprint shown.
  2. Press it. Report whether the confirm says "Change the key? This can't be undone: the old key
     stops working at once." with "Change key" and "Cancel". Press Cancel, and report whether the
     fingerprint is unchanged.
  3. Press it again and choose "Change key". Report what the page says, and whether the fingerprint
     shown is now a different one.
  4. Within ten minutes, report whether the core's log shows a new certificate obtained
     (`certificateObtained`) and a new ACME account (`certificateAccountRenewed`), and whether
     `https://` to the core's address still opens without a certificate warning.
  5. On a second device that used staging before, open staging as you usually do. Report whether
     it opens without asking for a new link (it should follow the change, D618 §4), and whether it
     still opens after a reload.
  6. If any step shows an error, report its words and the time, for the core's log.
  (`internal/core/api/discovery_rekey.go`, `internal/core/certificate/certificate.go`)
- [ ] **VQ470** — Sonarr, Radarr and Bazarr ask the server to scan what they changed, from home
  alone (D619). Only real tools, a library that is not watched and a request from away show it. On
  staging, with a library whose change detection is manual, in a browser signed in as `admin`, and
  with a Sonarr, a Radarr and a Bazarr that see the library's folders at the server's paths, on
  another machine in the house or on the host's network:
  1. Set each tool up as `docs/users/sonarr-radarr-bazarr.md` says. Report whether Sonarr's and
     Radarr's Test shows a green tick.
  2. In Radarr, rename a film already in the library (Movie, Organize). Within a minute, report
     whether staging shows it under the new name, and whether the core's log shows
     `outsidePathScanned` for that library's folder.
  3. In Sonarr, import an episode by hand (Wanted, Manual Import). Within a minute, report whether
     staging shows the episode.
  4. In Bazarr, download a subtitle for an episode already in the library. Within a minute, report
     whether staging's player offers that subtitle.
  5. In Sonarr, edit one series and set its path to a folder in no library, then import an episode
     into it three times. Report whether Settings, Needs attention says "A program at <Sonarr's
     address> asked to scan folders that are in no library, 3 times in a row."; then set the path
     back.
  6. From a machine outside the house (the VPS), run
     `curl -si -X POST -H 'Content-Type: application/json' --data '{"paths":["/"]}' https://<staging's away address>/api/v1/libraries/scan-paths`,
     then the same with `/api/v1/no-such-page` in place of `/api/v1/libraries/scan-paths`. Report
     whether the two answers are the same `404`.
  7. If any step shows an error, report its words and the time, for the core's log.
  (`internal/core/api/scan_paths.go`, `internal/core/library/scan_paths.go`)
- [ ] **VQ471** — Trakt not answering, and Trakt refusing this server's app, are each said once and
  end no one's link. The tests fake Trakt's answers from its documentation (403 for an app it
  refuses); only the real Trakt shows what it answers. On staging, with `admin` linked to Trakt:
  1. On the machine running staging's core, block Trakt for twenty minutes (for example
     `iptables -I OUTPUT -d api.trakt.tv -j REJECT`), play a film to its end, and remove the block.
     Report whether the core's log shows one `traktNotAnswering` and, after the block ends, one
     `traktAnswersAgain`; whether System, Needs attention said "Trakt has not answered since…"
     after a quarter of an hour; and whether the film shows as watched at trakt.tv within a few
     minutes of the block ending.
  2. While the block is on, open your account page. Report whether the Trakt card says "Trakt is
     not answering." and still says you are linked, and whether playback, Home and watched marks
     behaved as usual.
  3. Only if Trakt ever refuses the app (its registration deleted, or a test app deleted for the
     purpose): report the core's log line `traktAppRefused` and its `err`, whether System lists one
     item "Trakt refuses this server's app…", and whether the card's Link is greyed out while
     Unlink still works.
  (`internal/core/providers/trakt/health.go`)
- [ ] **VQ472** — A page left open on another device goes to sign in at once when its session ends
  some other way than removing its device (D621). The socket's close is tested; only a real page
  shows that it leaves for sign in, and nothing it showed stays. On staging, signed in as `admin`
  on a laptop and on a phone, both on the Home page:
  1. On the laptop, open Your account, and use Change password. Within five seconds, report
     whether the phone left for the sign-in page by itself, without a tap, and whether the laptop
     stayed signed in.
  2. Sign the phone in again with the new password. On the laptop, under Your devices, use "Sign out
     everywhere else".
     Report whether the phone left for the sign-in page by itself within five seconds.
  3. Sign the phone in again, then on the laptop sign out. Report whether the laptop's page went to
     sign in, and whether the phone stayed signed in.
  4. Change the password back on either device.
  5. If any step shows an error, report its words and the time, for the core's log.
  (`internal/core/auth/sessions_ended_test.go`, `internal/core/api/live_signed_out_test.go`)
- [ ] **VQ473** — The subtitle style, Automatic, Simple and Full (D616), looks right on a device and
  costs the Fire TV stick no frames. The choice, its keeping and which renderer draws are tested;
  only a screen shows where placed lines stand and whether playback stays smooth. On staging, signed
  in as `admin`, with a film or episode whose subtitle track has signs placed on the picture (an
  anime release's ASS track is the usual kind), and one with a plain SubRip track:
  1. On the Fire TV stick, play the placed-signs film, open 💬, choose its track, then
     "Subtitle style" and "Simple". Report whether spoken lines stand at the foot, whether signs
     stand near the things they label, whether any sign that slides is missing (it
     should be) and one that only fades shows without its fade, and whether the picture stutters while signs show.
  2. Open "Subtitle style" again and choose "Full". Report whether the subtitles now look as the
     author styled them (fonts, colours, moving signs).
  3. Stop, play the next episode of the same series (or the same film again). Report which style
     "Subtitle style" shows as current: it should be Full.
  4. Play the plain SubRip film, choose its track and "Full". Report whether it shows, and whether
     the picture stutters on the stick.
  5. On a phone held upright, repeat step 1. Report whether placed signs stand on the picture,
     not in the black above or below it.
  6. Choose Off in 💬. Report whether "Subtitle style" is gone from the menu.
  (`web/packages/player/src/page-caption.test.ts`, `web/apps/web/src/subtitle-style.test.tsx`)
- [ ] **VQ474** — The offer at linking, unlinking and a linked person's mark unwatched (D622 §9,
  §12) do at Trakt what they say. The queue, the offer and the unlink are tested against a fake
  Trakt; only the real one shows its history. On staging, signed in as `admin`, with the Trakt test
  account unlinked and a film watched here before linking:
  1. Link Trakt from Account. Report whether the Trakt card asks once whether to send what you
     watched here before you linked, with "Send it" and "Don't send".
  2. Play another film to the end. Report whether it shows at trakt.tv within a minute, and whether
     the earlier film does not yet.
  3. Press "Don't send". Report whether the card then says the earlier plays are not sent and offers
     "Send it now". Press it. Report whether the card says they are being sent, and whether, within
     a few minutes, the earlier film shows at trakt.tv once and the line is gone.
  4. On the film's page, open "…" and "Mark as unwatched". Report whether it asks first, saying it
     removes the plays from your Trakt history, whether no Undo shows after you confirm, and whether
     trakt.tv no longer lists it. While it was on its way, report whether the page said "Not at
     Trakt yet."
  5. Do the same for a season and a whole series. Report whether each asks first.
  6. Unlink. Report whether the films stay watched here, and whether trakt.tv still lists what was
     sent. Link again and report whether the card asks the question of step 1 again.
  (`internal/core/providers/trakt/offer_test.go`, `web/apps/web/src/watched-mark.test.tsx`,
  `web/apps/web/src/trakt-card.test.tsx`)
  **Walked 2026-12-06 (the lead, staging as `admin`, headless Chromium, the real Trakt; A115), with
  VQ464, VQ465 and VQ466's parts a browser and the server's own record show:** a film played to its
  end is one play holding Trakt's entry and time; played again, Trakt answers with the same entry
  and one live play stands; a pause at 30 % and a leaving at 85 % send no history entry; a linked
  mark unwatched asks first, shows no Undo and is sent in seconds; unlinking keeps every play and
  leaves none referencing Trakt; a new link asks the offer once, and "Don't send" leaves "Send it
  now"; Use Trakt off shows "Trakt is turned off on this server." and on shows the link again. An
  add, a removal and a pause made at Trakt from outside were walked on 2026-12-05 with a token.
  **Not seen:** trakt.tv's own pages (its history, watching now, the connected apps), step 5 here,
  and VQ464's step 5 (No at trakt.tv).
- [ ] **VQ475** — A cast to the television with Chromecast built in, away from home, plays on
  after a seek far ahead and after a switch to a file with a resume point (D632; the start gate's
  stretch just ahead). Neither showed on staging's Chromecast, and the television's log could not
  say its case, so only that television confirms them. It needs the discovery service deployed at
  v0.8.34's pin, since it serves the television's receiver. On production, casting from the phone:
  1. Cast an episode and, within its first minute, drag the remote's bar to near the end. Report
     whether the television plays from there within ten seconds.
  2. While it plays, open another series' episode you have watched part of and play it on the
     television. Report whether it starts within ten seconds or the television stays black. If it
     stays black, leave it 40 seconds before touching anything, then report the time.
- [ ] **VQ476** — A start's window follows what caused it (D633). The rule and each entry's cause
  are tested; how a restart feels on a slow device is not. On staging, on the Fire TV stick:
  1. Play a film a few minutes in and change its sound track. Report whether it goes on within
     half a second of where it was, repeating almost nothing, and how long the picture took.
  2. Change the quality by hand. Report the same.
  3. Open a film by an address carrying a place (`at`). Report whether it starts at or up to 3 s
     before that place, never after it.
  4. Choose "Start over" on a film part watched. Report whether it starts at 0:00.
  (`web/apps/web/src/start-window.test.ts`, `internal/core/api/ladder_test.go`)
- [ ] **VQ477** — A phone's Chrome lets go of a Cast session whose cast has ended (D634). The rule
  is tested against a fake Cast sender; only Chrome on a phone with a television shows its own
  notification. On staging, from the phone's Chrome, to a Chromecast:
  1. Cast a film, then lock the phone.
  2. End the cast from elsewhere: stop it from another device, or turn the television off.
  3. Wait 30 seconds, unlock, and bring the tab to the front. Report whether Chrome's casting
     notification ends within a few seconds, and whether the app's cast icon is unlit. If the
     icon stays lit, reload and report whether the notification ends then.
  4. Start a new cast. Report whether it plays, not ended at once.
  5. While it plays, reload the phone's page. Report whether the cast keeps playing.
  (`web/apps/web/src/google-cast-rejoin.test.tsx`)
- [ ] **VQ478** — Back from a film shows the page it was played from at once (D637). The keeping
  is tested in two browsers; only the stick shows whether its freeze of 1.7–2.8 s is gone. On
  staging, on the Fire TV stick:
  1. On Home, move down two rows and right three cards, and play that film from its card.
  2. Let it play 20 seconds, then press Back. Report how long Home takes to show (at once, or a
     count of seconds), whether focus is on the card played, and whether the page stands where
     it was, not at its top.
  3. Report whether Continue watching shows the film at its new place within a second or two.
  4. Open a title's page, play from it, press Back. Report the same three things for it.
  5. Open a series' page, play an episode, press Back. Report whether its page shows the season
     of that episode (this page is not kept, so a short wait here is expected).
  6. During a film, press each arrow ten times with the controls shown. Report whether focus ever
     disappears (it must never land on the hidden page).
  (`web/apps/web/src/kept-page.browser.test.tsx`)
- [ ] **VQ479** — A cast taken back to the phone plays on from half a second before where the
  television stood (D633, note of 2026-12-07). The cause and its window are tested; only a phone
  and a television show where the picture comes back. On staging, the Pixel's Chrome, to the
  Chromecast:
  1. Cast a film from its Play page and let it play a minute on the television.
  2. Stop the cast from the phone's remote. Report whether the phone plays on from where the
     television was, without a jump of seconds back or ahead, and how long until it plays.
  3. Read the core's log for that `playbackStarted`. Report whether its cause is `castTakenBack`.
  4. Cast again, pause on the television, and stop the cast from the phone. Report whether the
     phone comes back paused at the television's frame.
  5. Cast again and turn the television off. Report the cause of the phone's next
     `playbackStarted`: it must still be `castOver`.
  (`web/apps/web/src/start-window.test.ts`, `web/apps/web/src/play-castee-ends.test.tsx`)
- [x] **VQ480** — A Watch Together guest's Chromecast shows the subtitles chosen on the guest's
  phone (playback-assembled-once.md §4 B4, built in "feat(cast-receiver): a Watch Together guest's
  Chromecast shows the subtitles chosen on the guest's cast's controls"). The menu and the
  receiver's panel are tested; only a television shows the text. On staging, as a guest by link,
  join a session on the Pixel and cast to the Chromecast while the group plays a film with
  subtitles:
  1. On the phone's cast controls, open Subtitles. Report whether the film's tracks are listed
     with Off.
  2. Choose one. Report whether it shows on the television within a few seconds and the phone
     marks it as chosen.
  3. Choose another language, then Off. Report whether the television follows each time.
  4. With subtitles on, let the host move the group to the next film. Report whether the
     television starts it with none shown.
  (`web/apps/cast-receiver/src/guest-part.test.ts`, `web/apps/web/src/together-viewer-cast.test.tsx`)
  **Walked by the owner, 2026-12-13:** "I checked VQ480 last night and it looked good."
- [x] **VQ481** — A node on a machine with an Intel card chooses VAAPI from the released image
  (the libmfx removal took `libva-drm2` with it, and every VAAPI trial aborted). Only the image on
  a machine with a card shows it. On staging, after `./staging up`, the node's start line
  `nodeEncoderChosen` says `chosenEncoder=h264_vaapi`, and no `nodeEncodesInSoftware` warning
  precedes it. Passed (the lead, staging's NUC7, 2026-12-10).
- [x] **VQ482** — A page that gave up on a cast leaves no Cast session behind in Chrome on a
  computer (the 12-12 batch, item 3; built in "fix(cast): a page leaves a Cast session it gave up
  on before it asks for the next"). Neither fault recurs at will, so the walk watches for them.
  Only Chrome on a computer with a Chromecast shows it. On staging, with Chrome on the owner's Mac
  and the Pixel as a second sender:
  1. Cast a film from the Pixel. Then cast another from the Mac to the same Chromecast. Report
     whether the Mac's cast starts, and if it does not, whether the Mac's page says "the Google
     Cast device did not say it was ready in time".
  2. If it failed, open Chrome's own Cast menu on the Mac. Report whether it still shows "Stop
     casting" for the Chromecast.
  3. Without stopping it there, press Chromecast on the Mac's page again and pick the device.
     Report whether the cast starts.
  (`web/apps/web/src/cast-sdk.test.ts`)
  **Walked 2026-12-12 (the owner on the Mac, the lead on the Pixel), round 1: both faults showed, so
  the item stays open.** The Pixel cast file 213; the Mac's page then asked for the same Chromecast.
  The receiver left the Pixel's cast, signed in for the Mac and connected to the core within a second
  (`guestReceiverSignedIn`, `liveDeviceConnected`), yet the Mac's page stayed on "Connecting to …"
  and 60 s later reported "the Google Cast device did not say it was ready in time"; the receiver
  disconnected 10 s after that. Chrome's own menu still showed the Chromecast as casting; the owner
  stopped it there, and at the page's next ask Chrome's device chooser again showed a red "Stop
  casting" beside the device, which the owner pressed before the cast would start. So the page's
  leaving did not end the session as Chrome sees it, and the receiver's ready word never reached the
  page though the receiver was up. Staging's log of the round: the lead's cache, `vq482/`. On the
  next walk each answer of the receiver's is a `pageNoted` line (DEBUG) in the core's log reading
  "the receiver answered ready|failed at <UTC time> to every sender: N connected (<id's last 6
  characters> (<Mac|Android|…>), …); senders' comings and goings: <time> SENDER_CONNECTED …", which
  says whether the Mac's sender was connected as the ready went out: grep `the receiver answered`.
  And the Mac page's failure (`pageFailed`) carries in `whatFailed` its own Cast events, in ms from
  the ask: the session held before, the request, each session state with its session as `s<n>`,
  the session listened on, the message sent and each message type heard: grep `cast events`.
  **Round 2, 2026-12-12 (the same two, staging at "docs(web): the page ceilings say who raises one
  during the beta, and when a jump is looked into"): both faults showed again, and the cause of the
  first is narrowed to Chrome.** The Pixel's cast ran from 18:51:11 UTC. The Mac's sender connected
  to the receiver at 18:51:42, the receiver signed in for the Mac's page and answered ready at
  18:51:43 "to every sender: 3 connected", the Mac's among them. The Mac page's events: "+1 held
  none; +1 request; +1662 SESSION_STARTING none; +1663 SESSION_STARTED s1; +1663 current s1; +1664
  listen s1; +1724 sent guest s1; +61665 leave s1": one session, listened on and sent on, and no
  message heard in a minute. So the receiver sent its word to the Mac's sender and the page listened
  on the right session; Chrome on the Mac, having joined a receiver application already running for
  the Pixel, did not hand the page the receiver's message. After the page gave up, Chrome's own Cast
  menu still showed the device as casting with "Stop". Staging's log: the lead's cache,
  `vq482/round2.log`. The owner then pressed "Stop" in Chrome's menu: the cast on the television
  stopped, yet the menu still showed "Stop" for the device, and a second press cleared it; the page's
  next ask showed no "Stop casting" in Chrome's chooser. In round 1 it was the same in two places
  (the menu's stop, then the chooser's). So Chrome seemingly held two entries for the device after
  the failed cast, one stopping the receiver and one left over.
  **D684 is built** (the core tells the sender's page its guest receiver is ready, over the page's
  live connection, and the page takes that or the Cast session's word, whichever comes first): the
  next round on the Mac checks it, its page's Cast events then saying `heard ready (core)`.
  **Round 3, 2026-12-12, with D684 on staging: the Mac's cast started.** The Pixel cast file 213 from
  19:27:55 UTC; the owner cast from the Mac at 19:28:18: the guest receiver signed in for the Mac's
  page, the core told one page of the Mac's (`guestReadyTold`, `pagesTold=1`), and the cast started
  48 ms after (`castStarted`), the owner's film playing on the television. The receiver answered
  ready over Cast in the same second, to three senders; a cast that starts reports no Cast events,
  so the log does not say which word the page took. The Pixel's cast ended as the receiver went to
  the Mac's (`receiverGone`), as it should. The first fault did not recur; the second (Chrome
  keeping an entry after a page gives up) was not met, no cast having failed. Staging's log: the
  lead's cache, `vq482/round3.log`.
  **After round 3: Chrome kept the page's entry after its stop.** The owner stopped the Mac's cast
  from the page; the television went home at once, yet Chrome still offered "Stop casting" for the
  device and would not cast to it again. Chrome's `chrome://media-router-internals` log and its
  source give the cause: a launch that joins an application another sender started leaves the
  page's route to be removed by nothing but a stop the page asks for (idiosyncrasies.md, "Chrome on
  a computer may keep a Cast session its page left, and casts again only once it is stopped").
  D685 is built: a receiver that would stop asks its sender to stop it (`stopMe`), and the page
  stops the session with `endSession(true)`. The next round checks that a stop after a takeover
  leaves no entry in Chrome's Cast menu or its chooser, and that the page can cast again at once.
  **Round 4, 2026-12-12, with D685 on staging: Chrome kept the entry still.** The Mac took the
  Pixel's cast over (cast 5, 20:08:14 UTC) and the owner stopped it from Orpheum at 20:08:27.586;
  the receiver's connection closed 280 ms later, not the two seconds a receiver asking to be
  stopped waits. The receiver has a second way home, the end of its guest's part, which the core
  brings about as it ends the cast, and that way stopped the application at once; which of the two
  came first the log cannot say. That way now asks its sender too ("fix(cast-receiver): a receiver
  whose guest's part ended asks its sender to stop it"); the next round checks the same.
  **D686 is built** (round 5 showed the receiver's asking never reaches a page that joined a
  running application): the core says, in the message that ends a cast stopped while its guest
  receiver was connected, that the receiver was still its own, and the page then stops the session
  with `endSession(true)`; the receiver asks nothing. The next round checks that a stop from the
  page after a takeover leaves no entry in Chrome's Cast menu or its chooser, that the page can cast
  again at once, and that the core's log has the page's note "the core said its receiver was still this
  cast's: the session stopped".
  **The lead's walk, 2026-12-12, the Pixel alone (no takeover):** a cast stopped from the Pixel's
  page had the core log `castStoppedWithItsReceiver`, the page note those words, and Chrome on the
  Pixel end `NOT_CONNECTED`. A second note followed three seconds later, "its done failed (Error:
  the Cast SDK answered timeout): the session left": a second finish with the session already
  stopped, which changed nothing. The takeover on the Mac is the owner's round 6.
  **Round 6, 2026-12-14 (the owner on the Mac, the lead on the Pixel), recorded under VQ490:** the
  takeover started within a second, twice, so the cast that never starts did not recur (D684). The
  entry Chrome keeps after a takeover's stop did, and no stop of the page's can remove it.
  **Closed by the owner, 2026-12-14:** "we'll go with option 1 for now": it is left and reported
  to Chromium.
- [x] **VQ483** — A Chromecast refused for its version mid-cast tells the Pixel, which says
  "Casting stopped. Cast again." (D675 §9; built in "fix(cast): a sender notes for its log a
  receiver's word that it was refused for its version"). On the walk of 2026-12-11 the Pixel showed
  nothing after a mid-cast refusal, though it did at a refusal at the cast's start; the page's own
  pieces keep the words in a test, so the walk tells whether the receiver's message reaches the
  page at all. The lead's devices: the Pixel and the Chromecast, on staging.
  1. On a fresh Pixel page (loaded anew, no cast refused on it yet), cast a film to the Chromecast
     with its log shown, and once it plays make the core refuse the receiver for its version as the
     walk of 2026-12-11 did. Keep the Pixel's screen on and the page in front.
  2. Report whether the Pixel shows "Casting stopped. Cast again." once, and whether the TV stays
     about a second on its last screen before it goes home, and the TV log's last lines.
  3. File a problem report from the Pixel. Report which of these its log holds: "the core said the
     cast's receiver was refused for its version: casting stopped" (the core's end, the first road,
     since "fix(cast): the core tells a cast's sender why and where its receiver ended it"), and
     "the Cast receiver said the core refused it for its version: casting stopped" (the receiver's
     own word, the second road, which may be absent: the page has usually left the Cast session by
     then). Neither line: the play page never heard the core's end.
  4. Report how long after the refusal the Pixel took the film back, and where: within about 2 s,
     paused at the place the TV showed as it was refused (within a second), the receiver's own
     place carried with the end, not the core's resume place (on the walk of 2026-12-11 it came at
     0:00 or seconds behind); the film taken back once.
  5. Note whether a "Script error." page failure is logged at the end, as on 2026-12-11: a
     cross-origin error with no detail, most likely the Cast SDK's as its session ends, which stops
     nothing.
  (`web/apps/web/src/google-cast.test.tsx`, `web/apps/web/src/play-castee-ends.test.tsx`,
  `web/apps/cast-receiver/src/guest.test.ts`)
  **Walked 2026-12-12 (the lead's agent, the Pixel and the Chromecast on staging, film 8), passed:**
  the words once, 0.5 s after the core's refusal; the receiver's page up about 0.5 s more (read
  from the page, the TV's screen not seen); the core's line in the sender's log, read from the
  page's console and the core's `pageNoted` and not from a filed report, the receiver's own line
  absent as allowed; the film back paused 0.75 s after the refusal, taken back once, 1.3 s behind
  the TV's place, which the owner accepted (2026-12-12: "1.3 s gap: accept"); no "Script error.".
  The player's Report a problem did not stay open on the Pixel, a fault of its own being fixed.
- [ ] **VQ484** — A play of a film whose stream says progressive but is coded as fields where it
  plays moves itself to the film's twin (D676): only a real browser that copies the picture drops
  its frames so. Needs a film the scan read as progressive that turns interlaced between its
  sampled places (the lead makes one: progressive for its first fifth's middle and every sampled
  place, coded as fields from 15 s to 45 s), on staging, in Chrome on a computer.
  1. Play the film from its start and jump to 20 s. Report whether, within about 20 s of the jump,
     the picture stops juddering, the play going on from about where it was without a press, and
     whether the player's info said it played the file itself (direct) or its copied picture before
     the move: either moves (D676 §6).
  2. Report whether the core's log holds a `fieldSampleAsked` line for the play and a
     `fieldsFoundWhilePlaying` line for the file, and no second ask from the same play.
  3. Play the film again from its start. Report whether it plays without judder from 15 s on, its
     first play's finding kept (the twin offered from the start).
  4. Play a progressive film on the Fire TV stick for a minute. Report whether the log holds at
     most one `fieldSampleAsked` for the play and a `noFieldsFoundWhilePlaying` after it, and the
     play goes on unchanged.
  5. Start a scan of the film's library (keeping what was made), then play the film from its start
     again. Report whether it still plays without judder from 15 s on: a scan does not undo the
     finding (D676 §5).
  Step 4 passed (the lead, the Fire TV stick, 2026-12-11). Steps 1, 2, 3 and 5 could not be shown
  in Chrome on the owner's Mac (the owner's walk, 2026-12-11, file 59121): Chrome there raises a
  decode error on the part coded as fields instead of dropping frames, the player gives up the
  film's own picture within a tenth of a second and plays the ladder's, and no report ever counts
  a dropped frame, so D676 has nothing to ask about and keeps no finding. Still to find: a browser
  that plays such a picture with frames dropped; headless Chromium drops none either.
  (`internal/core/playback/fields_test.go`, `internal/core/library/fields_kept_test.go`)
  **Walked 2026-12-14 (the lead's agent, the Pixel's Chrome 159 on staging), steps 1 to 3 and 5 not
  shown:** a film made with fields from 15 s to 30 s, between the probe's places, was scanned
  progressive and played direct with no frame dropped of 1574, so no sample was asked (no
  `fieldSampleAsked`), as on the owner's Mac. One with fields from 15 s to 45 s was scanned
  interlaced, a probe's place falling inside. It needs a browser that drops frames on fields.
- [x] **VQ485** — A film asked for again mid-play (a sound range, another track, a subtitle burnt
  in) plays on with no black picture: the next is readied out of sight and takes over once it holds
  the film where the one on screen stands (the 12-12 batch, item B2; built in "fix(web): an
  asked-again playback takes over from the one on screen once it holds the film there, except on an
  iPhone"; the iPhone exception removed in "fix(web): an iPhone hands over a playback asked for
  again too, and keeps its own full screen across the ask", the owner, 2026-12-11: "Yes, build
  both"). An iPhone inline hands over as every browser does; in iOS's own full screen it asks again
  in its one video, kept in the document, so full screen holds (idiosyncrasies.md, "iOS ends a
  video's full screen once it is out of the document across a task"), the black second kept there.
  The lead's devices, on staging: Chrome on a computer, Chrome on the Pixel 3a, the test iPhone.
  1. In Chrome on the computer, play a film that plays on its ladder. Midway, choose Sound range →
     Night mode. Report whether the picture goes black at all, whether sound doubles or stops, and
     whether the film carries on from the same place.
  2. Pause it, then choose Full range again. Report whether it stays paused at the same place.
  3. Put it full screen and play it. Choose Night mode again. Report whether it stays full screen,
     with no black picture, playing on from the same place; then pause it, choose Full range, and
     report whether it stays full screen and paused at the same place.
  4. Choose another sound track, then a subtitle that is burnt in. Report the same as in step 1.
  5. On the Pixel, in Chrome, do steps 1–3.
  6. On the iPhone, opening the film from its Play button, play it in the page (not full screen).
     Midway, choose Sound range → Night mode. Report whether the picture goes black at all and
     whether it plays on from the same place.
  7. Put it full screen (iOS's own player). A person cannot reach the menu there, so ask again
     from the page by script, as the walk of 2026-12-11 did (Sound range → Night mode). Report
     whether it stays full screen (`webkitPresentationMode` "fullscreen") and plays on from the
     same place, a black second allowed.
  8. On the Pixel, in Chrome, play the film and, while it plays, choose Sound range → Dynamic range
     four times, reading the video's `currentTime` just before and just after each hand-over (the
     walk of 2026-12-11 replayed 0.3–0.45 s in two of four asks: the next's seek ended 0.4 s late
     while the one on screen played on; "fix(web): a hand-over while playing seeks again until the
     next stands where the one on screen has got to"). Report whether an ask while playing replays
     no film: time never goes back more than 0.1 s (the bound then; VQ488 takes over at no step back).
  Walked (the lead, staging, film 280, the ask being Sound → Dynamic range, 2026-12-11): steps 5–8
  passed on the Pixel and the iPhone (step 8: 14 asks, the worst step back 0.092 s). Steps 1–3
  passed in Playwright's Chromium (three runs) and Firefox (two): no moment without a picture, the
  sound never doubled, paused and full screen kept; two of eight asks while playing stepped back
  more than the bound (0.322 s in Chromium, 0.138 s in Firefox, each read every 50 ms). Step 4 asks
  nothing again on film 280: another sound track and its subtitles switch in place. In Playwright's
  WebKit the ask hands over as elsewhere, one video left after about 2 s and the player kept; the
  walk's first two runs there left the player by their own Escape, pressed with the controls
  hidden, which is Back. Step 4 again (the lead, staging, file 441, three sound tracks and picture
  subtitles alone, Playwright's Chromium, 2026-12-12): another sound track switches in place there
  too, one video throughout, no dark picture, no step back and the sound never doubled, to the
  track and back; the Subtitles menu offers none of the file's picture subtitles, and nothing in
  the server or the web burns a subtitle in, so step 4 has no ask to walk. Open: Safari on a Mac,
  the owner's.
  (`web/apps/web/src/play-handover.test.ts`, `web/apps/web/src/sound.test.tsx`,
  `web/apps/web/src/film-fullscreen.test.ts`, `web/apps/web/src/video-pressed-for-play.test.tsx`,
  `web/packages/player/src/hidden.test.ts`)
  - 2026-12-12, the owner: closed, Safari's paused and full-screen steps unwalked. "We can just
    close those. Even if they ended up 10 frames back I wouldn't care." (VQ488 has what Safari and
    Chrome on the Mac showed of a change while playing.)
- [x] **VQ486** — A phone's keyboard, opened by a dialog's field in the player, leaves the player's
  controls where they are and the dialog open (built in "fix(web): a phone held upright stays
  upright as its keyboard opens"). Before it, on the Pixel held upright, ⁝ → Report a problem
  showed for some 160 ms and went, with the Settings button: the keyboard made the window wider
  than tall (idiosyncrasies.md, a phone's keyboard turns the page's orientation). Only a phone's
  keyboard shows it. On staging, on the Pixel in Chrome, held upright, out of full screen:
  1. Play a film; press Settings (⁝) → Report a problem. Report whether the dialog stays open with
     the keyboard up, and whether the controls under the film stay under it.
  2. Type a few words, then Cancel. Report whether the controls are still under the film and ⁝
     opens again.
  3. Turn the phone on its side, then back upright. Report whether the controls move over the
     picture on its side and back under it upright.
  4. On a film whose file has a sound offset, press the Sound menu's Tell the admin. Report whether its Report a problem stays open.
  Steps 1–3 passed (the lead, the Pixel on staging, 2026-12-11): the dialog stayed open with the
  keyboard up, the window 675 → 383 high and its orientation query landscape while the screen's
  stayed portrait; the controls stayed under the film, went over it on its side and came back.
  Step 4 passed (the lead, the Pixel on staging, 2026-12-12): Tell the admin is offered once a
  person's own timing for the file differs from everyone's, so This file was stepped later once
  first; its Report a problem stayed open over six seconds with the keyboard up (the window 675 →
  383 high, its orientation query landscape, the screen's portrait), the controls under the film;
  Cancel closed it and nothing was sent; the file's timing was put back.
  (`web/apps/web/src/upright.test.tsx`)
- [x] **VQ487** — A video that errors decoding the film's own picture, nothing being appended,
  gives the picture up at once and plays on without a press (built in "fix(web): a video that
  errors decoding the film's own picture gives it up at once and plays on"). Before it, file 59121
  (progressive, then coded as fields from 15 s) jumped to 14 s in Chrome on a Mac paused by itself,
  and only a press of Play and 5 s of standing still gave its picture up (staging, 2026-12-11).
  Only Chrome on a Mac errors so (idiosyncrasies.md); which of its pause and error events comes
  first only it shows. On staging, in Chrome on the owner's Mac:
  1. Play file 59121 on its copied picture, let it load to about 75 s, then jump to 14 s. Report
     whether, within a second of the picture stopping, it plays on from about 14.6 s without a
     press, and whether the core's log holds `qualityUnplayable` then `playbackStarted
     cause=ownPictureGivenUp` within that second, with no `"a playing player's position stood
     still"` before them.
  2. Do it again, pressing Pause at 13 s, then jumping to 14 s. Report whether the playback
     opened again stays paused.
  (`web/packages/player/src/abr-undecodable.test.ts`)
  - 2026-12-11, the owner, Chrome on the Mac in a private window, staging, film 20997: passed. The
    video errored decoding at 14.651 s while playing; the own picture was given up in the same
    instant, the playback opened again 0.06 s later and played from 14.671 s half a second after the
    error, nothing pressed: "It hiccuped at 15s but continued playing."

- [x] **VQ488** — A film asked for again while it plays takes over with no step back: the next,
  readied out of sight, waits ahead of the one on screen until the one on screen reaches its place,
  and only then is the one on screen paused and the next played ("fix(web): a hand-over while
  playing waits for the one on screen to reach the next, so the film never steps back"). The owner,
  Safari 26.6 on a Mac, staging, file 208, 2026-12-11: every change between Night mode and Full
  range while playing stepped the film back by up to about 5 frames with a blip in the sound; never
  while paused, never in Chrome on the same Mac. Playwright's WebKit and Chromium, film 280, read
  each frame: the next stood 0.06–0.07 s (WebKit) and up to 0.125 s (Chromium) behind the last frame
  the one on screen showed. On staging, on the Mac, film 208 or 280:
  1. In Safari, play the film. Midway, choose Settings → Sound → Dynamic range → Night mode, then,
     a few seconds later, Full range; four times each. Report whether the picture ever steps back or
     shows black, and whether the sound repeats, stops or blips.
  2. Do the same in Chrome. Report the same.
  3. Pause, choose Night mode, then Full range. Report whether it stays paused at the same frame.
  (`web/apps/web/src/play-handover.test.ts`)
  - 2026-12-11, the owner, Safari 26.6 on the Mac, staging, file 208, Night mode and Full range
    chosen while it played: the step back is gone, "the video appears fine. The audio has a very
    slight click." The click is open: the one on screen is paused and the next played from paused,
    two sound tracks that differ by design meeting at a cut. Options are with the owner.
  - 2026-12-12, the owner, Safari and Chrome on the Mac, staging, film 280, Night mode and Full
    range chosen while it played: **failed.** Safari: a click and what looked like a black frame on
    every change. Chrome: the film looked to jump back about 2 frames each time. Not yet measured
    on the Mac; what the code allows is that the next starts from paused as the one on screen is
    paused, so it stands a start's length behind, and that it waits at opacity 0, which a browser
    may not keep a frame painted for.
  - 2026-12-12, the owner, on that: accepted as it is. "The slight glitching when changing sound
    modes isn't really a huge deal. People generally expect that on this sort of thing. I'd rather
    not do things that could hurt performance on weaker hardware. I'm happy with us doing a
    best-effort solution." So the hand-over stays as built: no second video playing beside the
    first, no further tuning. Closed.
- [x] **VQ489** — A pause only pauses (D701): it shows no overlay, a brief "Paused" mark instead;
  the overlay hides after its time paused or playing; JASSUB's subtitles stay their size under it;
  and a mouse shows it only over the video's frame ("feat(web): a pause only pauses, marked a
  moment, and the overlay hides on its time paused or playing"). On staging, any film with Full
  style subtitles, on the Fire TV and in a computer's browser:
  1. Fire TV: play the film and press the remote's ⏯. Report whether the overlay stays hidden and
     a pause mark (⏸ on a round, see-through backing, no word) pops up in the middle and
     fades from its first moment, quickly then slowly, gone within a second. Report whether a third of the screen's height suits its size.
  2. Press ⏯ again at once. Report whether the mark goes at once as the film plays.
  3. Pause by ⏯, then press OK. Report whether the overlay shows and the film stays paused. Leave
     the remote for 5 s; report whether the overlay hides while the film is paused.
  4. While playing, press OK, then an arrow, then OK on the scrub bar. Report whether the first two
     show the overlay without pausing, and whether the third pauses with the mark over the overlay.
  5. With Full style subtitles showing a line, show the overlay. Report whether the subtitles keep
     their size, darkened under the overlay, rather than being drawn smaller.
  6. Computer: play the film in a window, not full screen. Move the mouse over the page's bar and
     beside the player, then over the picture and its black bars. Report whether only the moves
     over the video's frame show the overlay.
  7. Let the overlay hide, then press the space bar. Report whether the mark shows and the overlay
     does not, and whether its see-through look and its half second suit you.
  8. With TalkBack or a screen reader on, pause. Report whether it says "Paused" once.
  (`web/apps/web/src/player-overlay-pause.test.tsx`, `web/apps/web/src/pause-mark.test.ts`,
  `web/apps/web/src/pause-mark-shown.browser.test.tsx`)
  **Walked by the owner, 2026-12-14:** "VQ489 looks good."
- [x] **VQ490** — A cast taken over by another sender and stopped from Orpheum's panel (D686), the
  case left of the rounds on the Mac. On staging, with the Chromecast, an Android phone and a
  Mac's Chrome:
  1. Phone: cast a film to the Chromecast and let it play.
  2. Mac's Chrome: open the same account, press Cast and take the Chromecast over with another
     film.
  3. Mac: press Stop in Orpheum's own cast panel. Report whether the television goes to the
     receiver's home within a few seconds, and whether Chrome's own Cast menu then shows no cast
     still running.
  4. Phone: report whether its cast button shows no cast.
  **Walked 2026-12-14 (the owner on the Mac, the lead on the Pixel), staging at "build(gates):
  check-pr's budget grows with the files revert-red probed": Chrome keeps the page's entry, and no
  stop of the page's can remove it.** Twice: the Pixel cast file 213, the Mac took the Chromecast
  over (the takeover started within a second both times, so VQ482's first fault did not recur), and
  the owner stopped from Orpheum's panel. The television went to the receiver's home, the Pixel's
  cast button showed no cast, the core logged the stop "with its receiver still its own" and the
  Mac's page noted "the core said its receiver was still this cast's: the session stopped": D686
  did all it was built to. Chrome's Cast menu still showed "Stop" for the device; one press cleared
  it. Left uncleared, the page's next ask showed a red "Stop casting" beside the device in Chrome's
  chooser, which the owner pressed, and the menu then showed none. Chrome's own log
  (`chrome://media-router-internals`, Logs) has each round the same: "Adding non-local route" for
  the Pixel's cast, the page's launch as a second route, and at the stop "Session removed by the
  receiver" for the non-local route alone. Its source says why
  (`chrome/browser/media/router/providers/cast/cast_activity_manager.cc`): a launch on a sink that
  already has a route marks that route as the one the next removed session takes with it, so the
  one removal the receiver's end brings removes the other sender's route and never the page's; and
  a page's own stop is only passed on to the receiver, removing no route. So D686's premise, that a
  stop the page asks for removes its route, does not hold. Staging's log: the lead's cache,
  `vq482/round6.log`.
  **Closed by the owner, 2026-12-14:** "we'll go with option 1 for now": the entry Chrome keeps is
  left as it is and reported to Chromium (D686's Status; the idiosyncrasy "Chrome on a computer may
  keep a Cast session its page left"). A line on the page saying so is the option kept for later.
- [x] **VQ491** — A television's text under a poster from a far seat (D697 §4), on the 65 inch
  television in Berlin, at the owner's next visit. On production or staging, on Films:
  1. Sit in the far seat. At the default poster size, report whether the titles under the posters
     read easily.
  2. Open the gear ("Display"), "Poster size", and press + to the fewest posters a row. Report the
     same.
  3. Press − to the most a row. Report whether the titles can still be read, or are too small.

  Passed (the owner, 2026-12-14, the 65 inch television in Berlin, staging): "Poster sizes look ok
  on the berlin tv (65 inch) from the couch", and "I tested the full range of poster sizes, and
  they are all readable."
- [x] **VQ492** — The Install button and the browser's prompt (D715), on the owner's Mac, in
  Chrome 158 or later, by the public address, once the build with the button is on staging:
  1. If Orpheum is already installed from Chrome's menu, leave it installed. Open the client in a
     Chrome tab, go to Settings, "This device". Report whether an "Install Orpheum" button shows.
  2. Press it. Report what Chrome asks: to install, or to open the app already installed. If it
     offers to open, the `id` kept the installed app the same; say so and stop here.
  3. Accept. Report whether Orpheum opens in its own window with its own icon in the Dock.
  4. In that window, open Settings, "This device". Report whether the button is gone.
  5. In Safari or Firefox, open the same page. Report whether the button is absent.
  6. In the Chrome tab, press the button again and cancel Chrome's prompt. Report whether anything
     on the page changes or any message shows (nothing should).
  Passed (the owner, 2026-12-14, their Mac, staging): every step, the cancelled prompt among them.
- [ ] **VQ493** — A look at the pixels (D721) on real films, on staging: only real films show
  whether idet's thresholds would convert progressive films needlessly (D721 §6). The look
  records and converts nothing (D721 §7).
  1. The lead: once the look's sweep has run, list from the core's log every `wovenFieldsFound`
     line, by file id, with its finding and field order.
  2. The owner: play each film listed, in Chrome on a computer, at a place with movement. Report
     for each id whether its picture shows comb lines on movement (really interlaced) or not (a
     false finding).
  Listed 2026-12-25 (the lead): 376 files, too many to play, so
  [woven-fields-found-2026-12-25.md](design/research/woven-fields-found-2026-12-25.md) sorts them
  into seven classes of picture and names 17 to play first. Each class's verdict stands for its
  files.
- [x] **VQ494** — A film plays at the device's sound timing from its start, and opening the Sound
  menu moves nothing (the owner, 2026-12-14, the TCL TV: "as soon as I bring up the audio menu,
  even without selecting anything inside, the sound is suddenly out of sync"). Only the
  television shows its sound against its picture. On the TCL TV in TV Bro, on staging, once the
  build with the fix is there:
  1. Open This device, then Sound timing test. Report whether each beep is heard with its flash.
  2. If not, open the Sound menu over the clip and press − or + under "This device" until they
     line up. Report the number it ends at.
  3. Play a film. Report whether the sound is in step from the start.
  4. Open the Sound menu and close it, choosing nothing. Report whether the sound stays in step.
  (`web/apps/web/src/player-tracks.tsx`, `web/apps/web/src/sound-delay.tsx`)
  Passed 2026-12-14 (the owner, the TCL TV in Berlin, staging at "fix(web): a film plays at its
  sound timing from its start, not from when its Sound menu first opens"): "Sound is now in sync
  at 0 on the sound test and when playing a film, and doesn't fall out of sync when opening the
  audio menu."
- [x] **VQ495** — Moving a library in the list of libraries (D722 §5) by a real mouse and a real
  finger: the tests drive pointer events on a page with no layout, and only a device shows a
  finger's held press against the browser's own scroll, text selection and link menu. On staging,
  once the build with the list is there, signed in as someone who reaches three libraries or more:
  1. In Chrome on a computer, press Libraries in the rail at the left. Report whether a list opens
     beside the rail, with a line "Only in this list" in it.
  2. Drag a row from below the line to above it with the mouse and let go. Report whether the row
     follows the pointer, whether the library appears in the rail at once, and whether a click on
     it afterwards is needed or the drop alone did it.
  3. Reload the page and open the list. Report whether the order is as you left it.
  4. Press a row's "…", choose Move, press Up or Down a few times, then Enter. Report whether the
     row moved with each press and stayed where Enter dropped it.
  5. On a phone held on its side, or a tablet, open the list, press a row and hold for a second
     without moving, then slide the finger up or down and lift. Report whether the row lifted,
     followed the finger and dropped; and whether the list scrolled, text was selected or the
     browser's own menu for a link opened instead.
  6. On the same device, tap a row without holding. Report whether it opens that library.
  (`web/apps/web/src/libraries-list-input.ts`, `web/apps/web/src/libraries-list.tsx`)
  **Steps 1 to 4 walked 2026-12-15 (the lead, a desktop Chromium at 1280 by 800 driven by
  Playwright's mouse and keys, on staging, signed in as someone who reaches six libraries), all
  passed:**
  1. Passed: the list opens 280 px wide beside the 76 px rail, the line "Only in this list" in it,
     the page behind staying Home.
  2. Passed: the row follows the pointer, the rail changes at once on the drop with no click
     after it, the page does not move on and the list stays open. The rail shows the first five
     of the six above the line.
  3. Passed: the order as it was left.
  4. Passed: the row moved with each of Down, Down and Up, Enter dropped it there, and the order
     was kept over a reload.
  **Steps 5 and 6 walked 2026-12-15 (the lead, the Pixel 3a's Chrome on its side and the iPhone's
  Safari upright, touches put in by adb and by WebDriverAgent, on staging), passed after one fault
  was fixed:**
  5. A press held for about a second lifts the row, which then moves from place to place under the
     finger and drops where the finger lifts; nothing scrolls, no text is selected and no menu of
     the browser's opens. **Failed at first on the Pixel where the row crossed the line:** the row
     was made anew on the line's other side, the touch's events went on to the element that had
     left the page, and Chrome took the gesture and cancelled it (idiosyncrasies.md, "A touch
     whose element left the page tells the page nothing more"). Fixed in "fix(web): a row carried
     by a finger across the list's line stays the element it was, and the drag goes on"; after it
     four drags across the line on the Pixel, two each way, each ended in the finger's lift with
     no cancel, the order kept over a reload. The iPhone's Safari carried a row across the line
     before the fix and after.
  6. Passed: a tap opens the library.
  A row dragged up keeps its hover's color on the Pixel after the drop until the next tap
  (Chrome's hover that stays after a touch): filed under the plan file's "Next batch".
  Since 2026-12-15 the moving is on the page Your libraries, reached by the list's Edit; VQ501
  walks it there.
- [ ] **VQ496** — A phone's tabs and drawer (D722 §1) on a real phone: the tests lay the bar out in
  desktop browsers at a phone's width, and only a phone shows it against the browser's own bars,
  the home indicator and a turn of the device. On staging, once the build with the tabs is there,
  on the Pixel 3a in Chrome and then on the iPhone in Safari, signed in as someone who reaches
  four libraries or more:
  1. Hold the phone upright and open Home. Report whether a bar of five tabs stands at the bottom
     (Menu, Home, two libraries, Libraries), whether anything of it is under the browser's bar or
     the home indicator, and whether the old banner at the top is gone.
  2. Scroll Home to its end. Report whether the last row is wholly above the bar.
  3. Tap a library's tab, and scroll. Report whether the alphabet at the right ends above the bar
     and whether its last letter can be tapped.
  4. Tap Menu. Report whether a drawer opens from the left and stops at the bar, whether the page
     beside it is dimmed, and whether the tabs can still be tapped with it open.
  5. With the drawer open, tap the dimmed page. Report whether the drawer closes and nothing else
     happens.
  6. Tap Libraries. Report whether a list opens over the bar with a line "Only in this list" in
     it; press a row for a second, slide it across the line and lift. Report whether the tabs
     changed at once.
  7. Turn the phone on its side. Report whether the bar gives way to a rail at the left, and
     whether anything is cut off or overlaps.
  8. Turn it upright again. Report whether the bar is back and the page is where it was.
  (`web/apps/web/src/navigation-tabs.tsx`, `web/apps/web/src/navigation-tabs.css`)
  **Walked 2026-12-15 (the lead, on staging: the Pixel 3a's Chrome, 392 by 675 CSS px upright, and
  the iPhone 11 Pro Max's Safari, iOS 18.5; real touches by adb and WebDriverAgent). Open on step
  8 on the iPhone; the rest passed, step 6 on the Pixel after a fix:**
  1. Passed on both: five tabs at the bottom, nothing under the browser's bar or the home
     indicator, no banner at the top. On the iPhone the bar stands from 646 to 718 CSS px.
  2. Passed on both: the last row ends above the bar, 80 px above it on the iPhone.
  3. Passed on both: the alphabet ends above the bar (94 px above on the iPhone) and its last
     letter takes a tap.
  4. Passed on both: the drawer, 300 px wide on the iPhone, opens from the left and stops at the
     bar, the page dimmed, the tabs still taking taps.
  5. Passed on both.
  6. The iPhone passed. **The Pixel failed at first:** the row stopped at the line and Chrome
     cancelled the touch (VQ495's step 5, fixed there); after the fix the row crosses both ways
     and the tabs change at once.
  7. The bar gives way to the rail on both, 76 px wide on the iPhone. The rail is taller than a
     phone on its side: on the Pixel it scrolls; on the iPhone, with Safari's bar showing, Account
     runs about 21 px past a window 364 px tall and the rail did not scroll. Filed under the plan
     file's "Next batch".
  8. The Pixel passed. **The iPhone failed:** a page left at 6000 px stood at 7548 px on its side
     and 7928 px upright again. Filed under the plan file's "Next batch"; it stops nobody.
- [x] **VQ497** — A television's rail and panel by the remote (D722 §11), on the Fire TV in Silk:
  Silk's Back is a step of the history, which no test's browser sends as Silk does, and only the
  stick shows what leaving the app does. The lead walks it on its own stick (.150) by adb's keys,
  a screenshot after each, on staging once the build with the television's rail is there, signed
  in as someone who reaches four libraries or more:
  1. Open Home. Report whether a rail of icons stands at the left with no names and no banner
     above, focus on the page and not on the rail, and nothing cut off at the screen's edges.
  2. Press Left until focus leaves the page. Report whether the panel opens with the places
     named, focus on Home's row, the page dimmed, and how many presses it took from the first
     poster.
  3. Press Right. Report whether the panel closes and focus is back on the poster it left.
  4. Press Back. Report whether the panel opens and the page stays Home. Press Back again. Report
     whether "Leave Orpheum?" is asked with Cancel focused. Press OK on Cancel, then Right. Report
     whether the page is as it was.
  5. Press Back twice and choose Leave. Report what Silk shows: the page before the app, an empty
     tab, or the app still.
  6. Open a library from the panel, press Down onto a poster in its third row or lower, then
     Left to the rail. Report whether the panel opens on that library's row. Choose Libraries,
     then press Back. Report whether the list closes to the panel and no question is asked.
  7. On Home, on a library's page and on This device, press Up from the topmost control. Report
     where focus goes on each.
  8. Open a film from a library and press Back. Report whether the library shows again with that
     poster focused, with no panel opened.
  9. With a trace recording, open and close the panel five times, and open three top-level pages
     one after another. Report the longest frame while the panel opens, and whether a page's
     arrival takes longer than on the build before it.
  (`web/apps/web/src/navigation-television.tsx`, `web/apps/web/src/navigation-television-input.ts`,
  `web/apps/web/src/focus-engine.ts`)
  **Walked 2026-12-15 (the lead, the stick's Silk, Chrome 138, on staging, adb's keys), passed after
  two faults were fixed, each now in the gate:**
  1. Passed: the rail at the left, no names, no banner, focus on Home's first poster, nothing cut.
  2. Passed: one Left from the first poster; the panel 256 px wide, focus on Home's row.
  3. Passed.
  4. **Failed at first:** the second Back left the app. Chromium's Back button skips an entry that
     pushed another with no press since a Back (idiosyncrasies.md), and the panel's entry was pushed
     again after the first Back. Fixed in "fix(web): a television's second Back asks to leave, the
     panel's entry gone forward onto and not pushed again"; after it the second Back asks with
     Cancel focused, five Backs running go panel, question, panel, and OK on Cancel then Right
     gives the page back as it was.
  5. In a tab whose first entry is the app's, Leave closes the question and the app stays, the
     panel open: a page can step back no further. With pages before the app's in the tab, Silk
     shows the one before the app. For the owner: whether the first is good enough.
  6. Passed in what it asks: one Left from a poster four rows down opens the panel on that
     library's row; Libraries opens the list, Back closes it to the panel with no question, Back
     again asks. **But the page jumped to its top** as the panel opened, and Right gave focus to a
     poster far below the window: the browser put the window back where the page's entry was left
     when the hold was laid. Fixed in "fix(web): a television's panel opens with the page where it
     was, not at its top"; after it Left, Right, Back, Right and Back each leave the page at 881 px
     and the poster in view.
  7. Home: Up from the first poster goes to the control at the page's top right and stays there.
     A library: to the chooser over the posters, and stays. This device: Up from its first button
     reaches the rail, so the panel opens on This device's row (the plan's interim choice).
  8. Passed: the library at the scroll it had, the poster focused, no panel.
  9. The panel's opening: the longest frame 134 ms the first time, 67 to 84 ms the next four; its
     closing 50 ms. A page's arrival: Home 617 ms for its longest frame; a library about 600 ms and
     then its list filling in pieces (in-pieces.ts) of 130 to 260 ms each for about five seconds,
     the layout forced in each growing from 45 to 87 ms. Not compared with the build before, which
     staging no longer runs; the pieces are the list's own, not the navigation's.
- [ ] **VQ498** — The bar of what plays elsewhere and its session card (D722 §6, §7) with real
  devices: the tests answer a cast and a session from a faked server, and only two devices show a
  press on the bar reaching the other, and the bar against a phone's own bars. The lead walks it
  on staging once the build with the bar is there: the Fire TV stick (.150) in Silk as the
  receiver, the Pixel 3a in Chrome and a desktop Chromium as senders, a second desktop browser as
  a guest, a screenshot after each step.
  1. On the desktop, open a film's page with nothing cast and no session. Report whether Play,
     "Play on…" and "Watch together" stand in one row, and no bar at the bottom.
  2. Press "Play on…" and choose the stick. Report whether the stick plays the film, the dialog
     closes, the page stays the film's, its Play now reads "Play on" with the stick's name, and
     "Play on…" and "Watch together" are gone.
  3. Go to Home. Report whether a bar stands along the bottom with the film's poster and name, a
     step back, pause, a step forward, a timeline that moves, and a sign with the stick's name.
  4. Press Pause on the bar, then Play, then drag the timeline forward. Report whether the stick
     follows each within a second or two.
  5. Press the sign with the stick's name. Report whether a card opens over Home, the page not
     moving, with what plays, Change device and Stop casting. Press Stop casting. Report whether
     the stick goes home, the card closes and the bar goes.
  6. On the Pixel, held upright, do steps 1 to 3. Report whether the bar stands just above the
     tabs with the film's name, "On" and the stick's name, and Pause; whether a thin line of
     progress shows; and whether anything of it is under the browser's bar or covers a tab.
  7. On the Pixel, tap the bar. Report whether the card opens as a sheet from the bottom. Tap
     "Back to the player". Report whether the Play page opens with the remote for the stick.
  8. On the Pixel, open a library and scroll. Report whether the alphabet at the right ends above
     the bar, and whether the last row of posters is wholly above it.
  9. Stop the cast. On the desktop, open a film's page, press "Watch together", then "Start a
     session", make a link and close the dialog. Report whether the dialog stayed open while the
     session started, and whether the page's Play now reads "Watch together".
  10. Join by the link in the second browser. On the host, press the film's "Watch together" to
     play it, wait for the guest to play, then go to Home. Report whether the bar shows the film,
     the controls and a sign with 2; press Pause on it and report whether the guest pauses.
  11. Press the sign with 2. Report whether the card names the guest and offers Invite; press
     Invite and report whether Watch Together's dialog opens with End the session in it.
  12. With the session on, cast from the host to the stick by the sign over the film. Report
     whether the bar on Home then shows both signs, and whether Play on another film's page
     reads "Watch together on" with the stick's name.
  (`web/apps/web/src/now-playing-bar.tsx`, `web/apps/web/src/now-playing-card.tsx`,
  `web/apps/web/src/title-starts.tsx`)
  **Steps 1 to 5 and 9 to 12 walked 2026-12-15 (the lead, a desktop Chromium at 1280 by 800 driven
  by Playwright as the sender and host, a second one as the guest, the stick's Silk as the
  receiver, on staging), passed after one fault was fixed:**
  1. Passed: Resume or Play, Start over, "Play on…" and "Watch together" in one row, no bar.
  2. The stick played at once, the dialog closed, the page stayed the film's, and Play read "Play
     on Silk on Fire TV". "Play on…" was gone; **"Watch together" stayed**, as
     `title-starts.test.tsx` holds it, where this step expects it gone. For the owner: which is
     meant. **Answered (the owner, 2026-12-19): gone while a cast is on.** The Play button of
     D740 §1 already had it so, "Watch together" being only in its picker, which shows the cast
     in place of its choices while one is on; pinned in "test(web): a title's page offers no
     Watch together while a cast is on, the owner's answer to VQ498".
  3. Passed in what it shows: the poster, the name, the three buttons, a moving timeline and the
     sign. **But the timeline ran past the window's foot:** the controls stood 100 px tall in a
     bar of 80. Fixed in "fix(web): the wide bar of what plays elsewhere holds its timeline, which
     ran past the window's foot", the bar now 96 px, where the handoff draws 80 with a thinner
     timeline: the owner's to trim.
  4. Passed: Pause and Play reached the stick in about half a second, and a drag of the timeline
     moved it at once. Whether it played on after the seek was not read.
  5. Passed: the card, 416 by 386 px, opens over Home with what plays, Change device and Stop
     casting; Stop casting sent the stick home, and the card and the bar were gone within 2.5 s.
  9. Passed: the dialog stayed open while the session started, and Play then read "Watch
     together", "Play on…" staying beside it.
  10. Passed: with the guest playing, the bar on Home showed the film, the controls and
     "Watching together, 2 in the session"; Pause on it paused the guest within 0.7 s.
  11. Passed: the card reads "Watching together with" the guest's name and offers Invite and Back
     to the player; Invite opens Watch Together's dialog with End the session in it.
  12. Passed: the sign over the film offered the stick; the bar on Home then showed both signs,
     and another film's page read "Watch together on Silk on Fire TV". The session was paused,
     so the stick was not seen playing it.
  **Steps 6 to 8 walked 2026-12-15 (the lead, the Pixel 3a's Chrome upright, 392 by 675 CSS px,
  real taps by adb, signed in as the stick's account), passed after one fault was fixed:**
  6. At a phone's width the film's buttons stand in two rows, Play and "Play on…" over "Watch
     together" and the menu; no bar. The cast: the dialog closed, the page stayed the film's, Play
     read "Play on Silk on Fire TV", "Play on…" was gone and "Watch together" stayed (step 2's
     question). The stick asked "Press OK to start", as Silk has it ask, and after OK stood paused
     for about fifteen seconds, until Play on the Pixel's bar; then it played. Filed under the plan
     file's "Next batch". On Home the bar, 377 by 64 px, stands from 531 to 595 px, the tabs from
     603 to 675: over no tab and under nothing of Chrome's. It shows the film's name, "On Silk on
     Fire TV" and Pause, and a line of progress 3 px tall along its foot, which moves.
  7. Passed: a tap on the bar opens the card as a sheet from the bottom, 393 by 384 px, with what
     plays, Pause, Change device, Stop casting, Back to the player and Done; Back to the player
     opens the Play page as the stick's remote.
  8. The last row of posters ends above the bar. **The alphabet did not:** it ran to 592 px, and
     its W, X and Y stood under the bar, out of reach. Fixed in "fix(web): the alphabet ends above
     the bar of what plays elsewhere, which covered its last letters", a wide window's too, where
     the same held. Stop casting sent the stick home and the bar went.
  Open on step 2's question, and on step 8 walked again on the Pixel with the fix on staging.
- [ ] **VQ499** — Attention and Manage (D722 §8, §9) on a real phone: the tests draw both at a
  phone's width in desktop browsers, and only a phone shows the mark on the Menu tab at its real
  size, and Manage's list against the browser's own bars upright and on its side. The lead walks
  it on staging once the build with Manage's page is there, on the Pixel 3a in Chrome and then on
  the iPhone in Safari, signed in as an admin, a screenshot after each step, with one thing
  needing attention (a library's place offline will do):
  1. Hold the phone upright and open Home. Report whether the Menu tab carries an amber mark, and
     whether it can be told from a tab with none at arm's length.
  2. Tap Menu. Report whether the drawer has an amber Attention row with a count, above Manage.
     Tap it. Report whether Needs attention opens and lists the thing.
  3. Tap Menu, then Manage. Report whether a page headed Manage lists the admin's pages, each a
     row as wide as the screen with an arrow, the last row wholly above the tabs, and which row
     carries a warning mark.
  4. Tap System. Report whether the page opens whole under "‹ Manage", with no list beside it.
     Tap "‹ Manage". Report whether the list is back.
  5. On the list, turn the phone on its side. Report whether the rail stands at the left with an
     amber Attention item, and the list still stands alone, nothing cut off.
  6. Tap Libraries in the list, then a library. Report whether its page has its own way up to
     Libraries and no "‹ Manage" above it.
  7. Clear what needed attention. Report whether the mark, the row and the rail's item go without
     a reload, and within how long.
  (`web/apps/web/src/listed-pages-frame.tsx`, `web/apps/web/src/navigation-tabs.tsx`,
  `web/apps/web/src/navigation-parts.tsx`)
  **Walked 2026-12-15 (the lead, on staging as an admin with six things needing attention: steps 1
  to 6 on the Pixel 3a's Chrome and the iPhone's Safari, step 7 in a desktop Chromium). Open on
  step 5 on the iPhone; the rest passed:**
  1. Passed on both: the Menu tab carries the amber mark, told from the others in a screenshot.
     Arm's length is a person's to judge.
  2. Passed on both.
  3. Passed on both.
  4. Passed on both.
  5. The Pixel passed, its rail scrolling. **The iPhone failed** as in VQ496's step 7: the rail's
     last item is cut off under Safari's bar and the rail does not scroll. The list stands alone on
     both.
  6. Passed on both.
  7. One of the six was cleared, by opening the files that failed since the admin last looked: the
     rail's item read five within a second, with no reload, and still five after one. A second
     tab left on Home read six for the twenty seconds watched: it reads the count again only when
     it next reads the server. All six cannot be cleared on staging without undoing what other
     checks need, so the mark's going at none was not seen on a device; the tests
     hold it (`navigation-tabs.test.tsx`, `navigation-rail.test.tsx`).
- [ ] **VQ500** — The new navigation under a person's own finger and eye (D722 §1, §5, §8): the
  lead's walks of VQ495, VQ496 and VQ499 put touches in by adb and WebDriverAgent and read
  screenshots, which show neither how a held row feels under a finger that trembles, nor a mark
  at arm's length, nor a motion's smoothness. The owner, on the Samsung S23 in Chrome, on staging:
  1. Hold the phone upright and open Home. Tap Libraries in the bar at the bottom, then Edit at the
     top of the list. The page Your libraries opens.
  2. Press a library's row, hold it for a second without lifting, then slide it across the line
     "Only in Libraries" and lift. Report whether the row lifted on the hold, followed the finger
     across the line, and whether the tabs at the bottom changed at once.
  3. Do the same three more times, quickly and slowly. Report any time the row was dropped early,
     the page scrolled instead, or the phone's own menu opened.
  4. Tap More at the far right of the bar, and tap the dimmed page to close the panel. Report
     whether its opening and closing looked smooth.
  5. Signed in as an admin while something needs attention: hold the phone at arm's length on
     Home. Report whether the More tab's amber mark can be told from the tabs with none.
  (`web/apps/web/src/library-order-input.ts`, `web/apps/web/src/navigation-tabs.tsx`)
  Rewritten 2026-12-15 for the navigation's second pass (the plan file,
  navigation-and-widgets-answers-2026-10-27.md): the moving left the list for the page Your
  libraries, and the phone's Menu became More, its last tab.
- [ ] **VQ501** — Your libraries (the navigation's second pass, item 4) on a real phone and a real
  mouse: VQ495 walked the moving where it was, in the list, and the page carries it by the same
  input with its keys now heard by the whole page. The lead, on staging, on the Pixel 3a and the
  iPhone, and a desktop Chromium:
  1. Open the libraries list and press Edit. Report whether Your libraries opens and the list
     closes.
  2. Carry a row across the line "Only in Libraries" by the mouse, and on each phone by a held
     finger. Report whether the rail or the tabs change at once.
  3. Press a row's "…", choose Move, press Down twice and Enter; then again and Escape. Report
     whether the row lands, and at Escape goes back.
  4. Turn a row's Show on Home off, open Home, and report whether the library's titles have left
     Home's rows (Home has no shelf a library; a library with nothing on Home shows no change);
     turn it on again.
  Walked on the Pixel 3a on staging (2026-12-15, the lead, the touches and keys sent through the
  browser's own input): 1 yes, the list closes; 2 a row held and carried lands under the line, and
  two favorites exchanged change the tabs at once; 3 the row lands two down at Enter and is back
  where it was at Escape; 4 two libraries of three tried took their titles off Home's rows and
  gave them back, the third had none there. The walk found a long name folded to three lines
  beside Show on Home at a phone's width: since then the name has its own line there
  (`your-libraries.browser.test.tsx`), seen on the Pixel and, read from the page, on the iPhone in
  Safari. Open: the iPhone's steps by a finger (its touch runner did not answer that night), and a
  desk's mouse.
  (`web/apps/web/src/your-libraries.tsx`, `web/apps/web/src/library-order-input.ts`)
- [ ] **VQ502** — Another's talking ring, measured where their voice plays (D742 §1), on a real call
  between two devices. Its level is read from the call's received audio, and, where Web Audio
  plays the voice, from Web Audio before the person's volume (Chrome reads the received level as 0
  while Web Audio plays it); a level over 0.03 rings the chip, held 400 ms after it falls
  (`heardTalking` in `voice-talking.ts`), first guesses to tune here. The lead, on staging, in a
  Watch Together session with voice, one person on a desktop Chromium and one on the iPhone in
  Safari, then the Pixel 3a in place of the desktop:
  1. Each device opens 🔈. While the other talks, report whether the other's chip under their
     slider is ringed, and whether it goes within about half a second of their stopping.
  2. Report whether the ring stays lit between words in a sentence, or blinks.
  3. Turn the other's slider to its lowest and talk again: report whether the ring still lights
     (it should: the level is read before the volume).
  4. On the iPhone, with its Web Audio stopped (a phone call taken and ended, the voices playing
     after a tap), report whether the ring still lights.
  5. Report whether background noise in a quiet room (no one talking) ever lights the ring.
  (`web/apps/web/src/voice-talking.ts`, `web/packages/sdk-web/src/voice-played.ts`,
  `web/packages/sdk/src/together-voice-call.ts`)
- [ ] **VQ503** — On a television every focus the app gives is drawn (D732 §3, D751 §3): the
  owner's walk of 2026-12-18 saw nothing ringed on entering Manage or Switch user until an arrow
  was pressed, which tests in a browser could not reproduce. `focusAndShow` now always asks for the
  ring on a TV. The owner, on staging, on the TCL TV in TV Bro and then a Fire TV in Silk:
  1. Open the panel and enter Manage: report whether its first row shows the ring at once, before
     any key.
  2. Open the panel and enter Switch user: report whether Switch household shows the ring at once.
  3. If either shows nothing, press Down in Manage or Right in Switch user, and report where the
     ring appears. On the page's first control rather than one step on means focus was on nothing,
     not hidden: a separate failure.
  (`web/apps/web/src/focus-navigation.ts`,
  `web/apps/web/src/television-arrival-ring.browser.test.tsx`)
- [ ] **VQ504** — The full-screen overlay's look (R59), its offers' place (R56) and its chips on a
  TV (D753): a 40% dim on a phone and 25% on a computer, a shade at the top and the bottom, a soft
  shadow under the buttons, ← and the times, and a solid grey unplayed track; Skip intro, Up next
  and Still watching? bottom-right above the control row, shown while the rest is hidden. The
  owner, on staging, on the Android phone on its side, a computer, and a Fire TV in Silk:
  1. Play an episode full screen and show the controls: report whether the title, ← and buttons
     read clearly over a bright scene and a dark one, and whether the dim looks too heavy or light.
  2. Seek to the intro, let the controls hide: report whether Skip intro sits bottom-right, readable
     on its own backing, and does not move when the controls show again.
  3. Seek near the end: report the same of Up next.
  4. On the Fire TV, press a d-pad key: report whether "Playing on" and "Watching with" stand after
     ← in the top row, and whether Up from the timeline reaches ←.
  (`web/apps/web/src/player-overlay.css`, `web/apps/web/src/tokens.css`,
  `web/apps/web/src/player-overlay.tsx`)
- [ ] **VQ505** — A phone's player as the phone turns (R58): on its side the film fills the screen
  without being asked, and turning it upright leaves the browser's full screen. Tests turn a desktop
  browser's window, whose shape stands for the phone's turn; only a phone shows whether its browser
  reports the turn and the window's size as they do. The owner, on staging, on the Android phone in
  Chrome and then the iPhone in Safari:
  1. Hold the phone upright, open a film: report whether it plays in the page, not filling it.
  2. Turn the phone on its side: report whether the film fills the screen, the page's header gone.
  3. Press full screen on its side, then turn the phone upright: report whether full screen is left
     and the page shows again around the film.
  4. Upright, press full screen: report whether it stays full screen, the phone not turned.
  (`web/apps/web/src/phone-turned.ts`, `web/apps/web/src/phone-width.ts`,
  `web/apps/web/src/phone-turned.browser.test.tsx`)
- [ ] **VQ506** — The session sheet (D752 §4) and a guest's control (R24, D752 §7) on real
  screens. Tests draw the sheet in a browser of one size; only real screens show its slide from the
  side or the bottom, and a guest's second device the switch's effect at once. The owner, on
  staging:
  1. On the computer, press the bar's output chip: report whether a sheet slides in from the right,
     the screen's full height, its focus on "Playing on".
  2. Press the company chip: report whether the same sheet opens with the focus on "Watching with".
  3. On the Android phone, press either chip: report whether the sheet rises from the bottom.
  4. Host a session, join from the phone by a link: report whether the phone shows no playback
     controls; on the computer, turn on Can control for the phone's guest: report whether the
     phone's controls show at once with "You can now control playback", and go when it is turned
     off.
  (`web/apps/web/src/session-sheet.tsx`, `web/apps/web/src/together-guest-controls.tsx`,
  `web/apps/web/src/cast-start-sign.test.tsx`)
- [ ] **VQ507** — Ending or leaving a session keeps the page (R25, amending D389 §1). Tests end a
  session in one browser; only two real devices show what each is left on. The owner, on staging:
  1. On the computer, host a session playing a film, the phone joined by a link as a signed-in
     guest. From the session sheet press End session for everyone, then End it: report whether the
     computer stays on the film's Play page, the film playing on there alone, and the phone goes home.
  2. Start again, and from the phone's sheet press Leave: report whether the phone stays on the page
     it was on, told "You left the Watch Together session.", and whether that page still plays or
     shows what it should for one who left (the host's film may not be the guest's to play).
  3. Report whether any page offers "Stop the film for everyone": it should be gone, pause being it.
  (`web/apps/web/src/together-session-end.ts`, `web/apps/web/src/together-plays.tsx`,
  `web/apps/web/src/together-over-the-film.test.tsx`)
- [ ] **VQ508** — The invite drawn in place, not a dialog over a dialog (D752 §4). Tests run it in
  a browser's window; only the television's remote and a phone's screen show how it reads. The
  owner, on staging:
  1. On the computer, open the session sheet by the company chip and press Invite someone: report
     whether the invite shows in Watching with's place, the sheet staying open with Playing on above,
     and Cancel brings Watching with back.
  2. Make a link: report whether its QR sits beside what to do with it, and Done brings Watching with
     back, the focus on Invite someone.
  3. On the television, from a film's Play picker choose Watch together and make a link: report
     whether the QR, Copy link and Done all show without scrolling, and what Back does from the
     invite (it now closes Watch Together whole, not the invite alone).
  (`web/apps/web/src/together-invite.tsx`, `web/apps/web/src/watch-together.css`,
  `web/apps/web/src/together-dialogs.browser.test.tsx`)
- [ ] **VQ510** — The Debug drawer on a TV (D755 §4, R72): debug tools are an admin's switch on
  this device, drawn in one drawer opened from the window's bottom-right corner. Tests press keys in
  a desktop browser; only a TV shows whether its d-pad reaches the corner and its Back closes the
  drawer rather than leaving the page. The owner, on staging, signed in as an admin, on the TCL TV
  in TV Bro and then a Fire TV in Silk:
  1. Open Server › Developer and tick Show debug tools on this device: report whether a Debug opener
     appears at the bottom-right, and whether it stays after a reload.
  2. From a title's page, move by the d-pad to the opener: report whether it is reached, and from
     which control.
  3. Press OK: report whether the drawer opens with focus inside it and its readouts legible from the
     couch.
  4. Press Back: report whether the drawer closes, focus returns to the opener, and the page stays.
  5. Sign in as a viewer on the same TV: report whether no opener shows.
  (`web/apps/web/src/debug-tools.tsx`, `web/apps/web/src/debug-tools.css`,
  `web/apps/web/src/developer.tsx`)
- [ ] **VQ511** — A title's cast on a phone (R70): a film's page shows its cast's first eight, with
  All cast and crew after them, and its files only to an admin. The owner, on staging, on the
  Android phone in Chrome and then the iPhone in Safari, upright:
  1. Open a film with a long cast: report whether eight people show, each name and role readable and
     none cut off, and whether All cast and crew follows them.
  2. Press All cast and crew: report whether everyone is listed.
  3. As a viewer, report whether no File information shows; as an admin, whether it does.
  (`web/apps/web/src/credits.tsx`, `web/apps/web/src/credits.css`, `web/apps/web/src/title.css`)
- [ ] **VQ512** — 💬 Audio & subtitles and 🔊 Sound (R61; Sound moved from ⚙ to 🔊 by D774 §12) under a real finger and remote. Tests
  click in a browser's window; only a phone and a TV show whether a held arrow repeats and the
  menus read as one. The owner, on staging, on the Android phone in Chrome and then the TCL TV:
  1. Play a film with two sound tracks and subtitles, open 💬: report whether Sound track and
     Subtitles show, and no subtitle timing while Subtitles is Off.
  2. Choose a subtitle and open 💬 again: report whether the timing shows, whether a press moves it
     0.1 s, whether holding an arrow (on the TV, holding OK on it) repeats the step, and whether
     Reset subtitle timing puts it back in step.
  3. Open 🔊: report whether it holds the boost and Dynamic range, and no This device timing.
  4. Cast to the TV and open the remote's 💬 and 🔊: report the same.
  (`web/apps/web/src/audio-and-subtitles-menu.tsx`, `web/apps/web/src/sound-menu.tsx`,
  `web/apps/web/src/stepper.tsx`, `web/apps/web/src/cast-remote-choices.tsx`)
  **Walked 2026-12-25** by the owner on the TCL in TV Bro (staging): steps 1 and 2 pass, holding
  select on − or + repeating the step. Step 3 then still sent them to ⚙, where Sound no longer is;
  they walked it in 🔊, where it passed. The Android phone and step 4 are still owed.
- [x] **VQ513** — This device's Audio delay (R62): the device's sound offset is set on This device,
  not in the player. Tests press its stepper in a browser; only the TV whose sound plays late shows
  whether the delay set there is the one the film plays with. The owner, on staging, on the TCL TV
  in TV Bro:
  1. Open This device: report whether Audio delay shows under the device's name, at the offset the
     TV kept (half a second later, 2026-10-24), and whether the d-pad reaches − and +.
  2. Press − once: report whether it says 50 ms less, and, after reloading the page, whether it
     kept it.
  3. Play a film: report whether its sound is in step with the picture at the delay set, and set it
     back.
  (`web/apps/web/src/this-device.tsx`, `web/apps/web/src/sound-offset-input.tsx`,
  `web/apps/web/src/device-sound-offset-keeping.ts`)
  **Verified 2026-12-25** by the owner on the TCL in TV Bro (staging), by its pointer: the delay
  shows under the device's name, − takes 50 ms off and a reload keeps it, and the film's sound is in
  step at it.
- [ ] **VQ520** — The phone's three tabs and You's list (D755 §1, R81, R82): a phone has Home,
  Libraries and You at the bottom and no drawer; You is the person's circle and leads to You's list.
  Tests draw the bar in a desktop browser; only a phone shows whether the circle reads as You and the
  bar sits clear of the home indicator. The owner, on staging, on the Android phone in Chrome and
  then the iPhone in Safari, upright:
  1. Signed in as an admin, look at the bar: report whether it shows Home, Libraries and You alone,
     You as your circle, all three the same height and none cut off.
  2. With something needing an admin (a failing file will do), report whether You carries the badge.
  3. Press You: report whether its list shows Server first, then Account, This device, Your
     libraries, Report a problem, Switch user or sign out, and About last, and whether You stays
     marked on each of those pages.
  4. Press Libraries: report whether the list of libraries opens, and closes at Libraries again and
     at the phone's Back, the page kept.
  5. Sign in as a viewer: report whether You's list has no Server and the bar no badge.
  (`web/apps/web/src/navigation-tabs.tsx`, `web/apps/web/src/navigation-tabs.css`,
  `web/apps/web/src/navigation-places.ts`)
- [ ] **VQ521** — The television's foot of Server and You (D755 §1): a television's rail ends in
  Server (an admin's) above You, the person's circle, with no Manage and no separate circle. Tests
  press keys in a desktop browser; only a TV shows whether the d-pad reaches the foot and the circle
  reads from the couch. The owner, on staging, signed in as an admin, on the TCL TV in TV Bro and
  then a Fire TV in Silk:
  1. From Home, move Left into the rail and Down to its foot: report whether Server and then You are
     reached, in that order, and nothing after You.
  2. Report whether You's circle is the size of the other icons and legible, and the open panel
     names it with who is signed in to which household.
  3. Press OK on You: report whether You's list opens with focus on its first row, and Back returns
     to the rail.
  4. Open Switch user or sign out from You's list: report whether Switch household is focused at once.
  (`web/apps/web/src/navigation-place-items.tsx`, `web/apps/web/src/navigation-rail.css`,
  `web/apps/web/src/navigation-places.ts`)
- [ ] **VQ522** — The player's ← with picture-in-picture (R41, D753 §2): a film playing alone on a
  computer goes to its picture-in-picture window as ← leaves the player for the page above it, its
  Play page kept hidden so the film plays on. Tests stand in a browser's window in happy-dom; only a
  real browser shows the order its window's events come in and whether a hidden page's video plays
  on in it. The owner, on staging, on the Mac in Chrome and then in Safari:
  1. Play a film alone and press ←: report whether the film plays on in its window, without a
     restart, the page above the player showing and the bar naming the film.
  2. Press the bar's film row: report whether the player shows again with the film where it stood,
     not loaded again, and the window gone.
  3. Press ← again, then the window's own way back to the tab: report the same.
  4. Press ← again and close the window: report whether the film stops, the bar goes, and Resume
     on the film's page starts where it stopped.
  5. Pause the film in the window, then take its way back to the tab: report what happens (it is
     taken as the window closed: the film stops, its place kept).
  (`web/apps/web/src/picture-in-picture-kept.ts`, `web/apps/web/src/kept-page.tsx`,
  `web/apps/web/src/player-back-press.ts`)
  Withdrawn 2026-12-21, obsolete by D773 §1: picture-in-picture is off in every browser until its
  redesign, and its code with it; nothing is left to walk.
- [ ] **VQ523** — The picture-in-picture window closed with Chrome on Android elsewhere (R41): the
  window's X, with the home screen or another app showing, stops the film and leaves the page above
  the player as it was. Chrome on Android tells the page the window left while the page is still
  hidden and the film still playing, and the page reads that as closed; a test can only stand in
  for that order. The owner, on staging, on an Android phone in Chrome:
  1. Play a film alone, press ←, then go to the home screen: report whether the film plays on in
     its window.
  2. Close the window with its X: report whether the home screen stays, Chrome not coming forward.
  3. Open Chrome again: report whether it shows the page above the player, the bar gone, and
     whether Resume on the film's page starts where it stopped.
  4. Press ← again, go to the home screen, and take the window's way back to the tab: report
     whether the player shows with the film playing where it stood.
  (`web/apps/web/src/picture-in-picture-kept.ts`)
  Withdrawn 2026-12-21, obsolete by D773 §1: picture-in-picture is off in every browser until its
  redesign, and its code with it; nothing is left to walk.
- [ ] **VQ524** — The film's own window in Chrome or Edge on a desktop (D764): the player's ← puts
  the film and its caption in a window of the page's own, and the window's two buttons are told
  apart by whether the browser brought the tab forward just before the window went. Chrome tells a
  page no reason, and Playwright keeps a page focused and visible, so only a desktop with a window
  manager shows the order; on Linux without one, back-to-tab brought the tab forward 2–7 ms first.
  The owner, on staging, on their Windows or Mac machine, in Chrome, then in Edge:
  1. Play a film with subtitles on, press ←: report whether a window opens with the film playing
     and the subtitles drawn as on the page, the page above the player in the tab.
  2. Drag the window larger and smaller: report whether the subtitles stay over the picture.
  3. Take the window's way back to the tab (its button at the top): report whether the player
     shows with the film playing where it stood, its subtitles still drawn.
  4. Press ← again, then close the window with its X: report whether the tab stays on the page
     above the player, the bar gone, and Resume on the film's page starts where it stopped.
  5. Press ← again, switch to another tab, and take the window's way back to the tab: report
     whether the film's tab comes forward on its player, still playing.
  6. Press ← again, switch to another tab, close the window with its X: report whether the other
     tab stays in front and, on going back to the film's tab, it shows the page above the player.
  7. Repeat 1 with a film whose subtitles are styled (Full): report whether they show in the
     window.
  (`web/apps/web/src/film-window.ts`)
  Withdrawn 2026-12-21, obsolete by D773 §1: picture-in-picture is off in every browser until its
  redesign, and its code with it; nothing is left to walk.
- [ ] **VQ525** — The bar of what plays, revised (D766): its four parts, its one pill and its ×, on
  real screens. The tests draw it in jsdom and in a browser's fixed windows; only a phone's own
  safe area, a real tab bar and a person's eye say it sits right. The owner, on staging, on a
  computer and on their iPhone:
  1. With nothing played yet, open Home: report whether the bar is the pill alone, "On This device
     · Alone", in a thin row at the foot.
  2. Play a film a minute, go back to Home: report whether the bar shows ×, its poster and title
     with "‹where› / ‹length› · Ends ‹time›" under it, ▶, and the pill; on the computer the ▶ centred
     on the window, on the phone ×, poster and title over ▶ and the pill, a faint line between.
  3. On the phone, then on the computer, press ▶ in the bar: report whether the film's Play page
     opens and plays from where it stopped (no window on either, D773 §1).
  4. Go back, press the bar's ×: report whether the bar shrinks to the pill alone, and whether the
     other device's bar does too, without a reload.
  5. On the phone, on a film's Play page, scroll to its foot: report whether every control shows
     above the bar, none behind the pill.
  6. Start Watch Together with another device in it, press the bar's × as the host: report whether
     "Stop for everyone?" asks first, Keep watching leaves the session on, and Stop for everyone
     ends it on both devices.
  (`web/apps/web/src/now-playing-idle.tsx`, `web/apps/web/src/now-playing-close.tsx`)
- [ ] **VQ526** — The bar's ▶ opens the film's window (D766 §2, B7). The tests fake the browser's
  windows; only a real one says it opens in the press, plays and pauses as it closes. The owner, on
  staging, on a computer, in Chrome, then in Firefox:
  1. Play a film a minute, go back to Home: press the bar's ▶. Report whether, in Chrome, a small
     window opens playing the film from where it stopped, the page staying on Home; in Firefox
     155 or later, whether the same window opens (D772 §2).
  2. In Chrome, then in Firefox, close the window with its X: report whether the film stops, and
     the bar shows ▶; then open it again and press its back-to-tab: report whether the Play page
     shows, playing.
  3. Press the bar's ▶ again: report whether the window opens again, playing.
  4. Press ⏸ in the bar: report whether the film pauses and the window stays.
  5. Cast to a television, then press the bar's ▶: report whether no window opens and the
     television plays.
  6. Start Watch Together with another device in it, press the bar's ⏸ then ▶: report whether
     both devices pause and play, and no window opens.
  (`web/apps/web/src/picture-in-picture-kept.ts`, `web/apps/web/src/now-playing-idle.tsx`)
  Withdrawn 2026-12-21, obsolete by D773 §1: picture-in-picture is off in every browser until its
  redesign, and its code with it; nothing is left to walk.
- [ ] **VQ527** — The Voices ↔ Film slider moves the voices and never the film on an iPhone
  (D768 §2). The tests fake the voice's calls; only Safari on an iPhone says the film does not dip
  as the voices are scaled, where a page cannot set the film's volume (D754 §1). The lead, on
  staging, the iPhone in Safari as a guest and a computer in Chrome as the host, both in voice:
  1. Play a film on the computer, join Watch Together on the iPhone, turn voice on at both, and
     talk at the computer: on the iPhone, open Watching with › Your sound and drag the slider to
     the Film end. Report whether the computer's voice falls silent and the film plays on at the
     loudness it had.
  2. Drag it to the Voices end: report whether the voice is louder than at the middle, and the film
     neither dips nor rises.
  3. Reload the page on the iPhone: report whether the slider is where it was left.
  4. On the iPhone, open the host's ⋮ › Voice loudness (D867 §10: no Reset), move it down, then
     back to the middle: report whether only that voice moves, and the middle brings it back.
  (`web/apps/web/src/voices-balance.ts`, `web/packages/sdk/src/together-voice-gain.ts`)
- [ ] **VQ528** — One quality for limited networks, and limited networks remembered for the person
  (D769). The tests fake the browser's network and the core's address; only a phone on a carrier,
  and two devices behind one router, say the judgment holds. The owner, on staging:
  1. On the Android phone in Chrome, on mobile data, play a film: open ⚙ › Quality. Report whether
     the row reads "Quality: 0.6 GB per hour · limited network" and "This network is limited" is on.
  2. Choose 0.4 GB per hour, then move the phone to the house's Wi-Fi and play again: report whether
     the row reads "Quality: Automatic", with 0.4 GB per hour still marked under "On limited
     networks".
  3. On the computer, on the same Wi-Fi, play a film: report whether 0.4 GB per hour is marked there
     too.
  4. On the phone, on Wi-Fi, turn "This network is limited" on. On the computer, reload and play:
     report whether the row says "· limited network", and "Remembered for this network · Forget"
     shows.
  5. Press Forget on the computer; on the phone, reload and play: report whether the network plays
     as unlimited on both.
  (`web/apps/web/src/data-cap.ts`, `web/apps/web/src/data-cap-choices.tsx`,
  `internal/core/api/limited_networks.go`)
- [ ] **VQ529** — A guest whose voice waits for a tap hears it from any tap on the page, on Firefox
  for Android (idiosyncrasies.md, "A finger's pointerdown does not let a page start its sound"). The
  tests fake the browser's audio; only Firefox on an Android phone says a finger's lift resumes it,
  and the silence came only now and then. The owner, on staging, the Mac in Chrome as the host and
  the Android phone in Firefox as the guest:
  1. On the Mac, play a film and start Watch Together; on the phone, open the link and join, and
     turn voice on at the Mac only. Talk at the Mac: report whether the phone hears it.
  2. Whenever the phone hears nothing of the Mac, tap once on an empty part of the phone's page,
     not on Talk: report whether the Mac's voice comes then.
  (`web/packages/sdk-web/src/together-voice-browser.ts`)
- [ ] **VQ530** — A guest plays on while the host casts the session's film (D555 §1). The tests fake
  the receiver's put-on; only a Chromecast's load time says the guest neither waits nor jumps back.
  The owner, on staging, the Mac in Chrome as the host and the Android phone in Firefox as the guest:
  1. On the Mac, play a film and start Watch Together; on the phone, join, and let both play a
     minute.
  2. On the Mac, cast to the Chromecast. While it loads, watch the phone: report whether it plays on
     without stopping or going back.
  3. Once the Chromecast plays: report whether it is at the phone's place, within a second or two.
  (`internal/core/together/group.go`, `internal/core/together/cast_handed.go`)
- [ ] **VQ531** — A cast plays on, and its bar keeps it, as the Watch Together session it was part of
  ends (D555 §7). The tests fake the receiver's player and the bar's connection; only a Chromecast
  says the film is not loaded again. The owner, on staging, the Mac in Chrome as the host and the
  Android phone in Firefox as the guest:
  1. On the Mac, play a film and start Watch Together; on the phone, join. On the Mac, cast to the
     Chromecast and let it play.
  2. On the Mac, end the Watch Together session: report whether the Chromecast plays on without
     going black or loading again.
  3. On the Mac, pause and play from the bottom bar: report whether the Chromecast pauses and plays.
  (`internal/core/together/cast.go`, `web/apps/cast-receiver/src/device.ts`)
- [ ] **VQ532** — The bar's ⏭ plays the next episode in the film's own window, the page staying
  (D772 §1). The tests fake the browser's Document picture-in-picture window; only Chrome says the
  window stays open and plays the next episode in it. The owner, on staging, the Mac in Chrome:
  1. Play an episode of a series that has a next one, then go Home.
  2. On the bottom bar, press ▶: report whether the episode's own window opens and plays it.
  3. On the bar, press ⏭: report whether the same window plays the next episode from its start, and
     whether the page behind stays on Home.
  4. On the bar, press ⏮: report whether the window plays the first episode again, the page staying.
  (`web/apps/web/src/picture-in-picture-kept.ts`, `web/apps/web/src/now-playing-bar.tsx`)
  Withdrawn 2026-12-21, obsolete by D773 §1: picture-in-picture is off in every browser until its
  redesign, and its code with it; nothing is left to walk.
- [ ] **VQ533** — The television's navigation panel closes at Right onto the page's control level
  with the row Right was pressed at (D775 §4), and an arrow's straight run keeps its place across
  (D775 §2). The browser tests drive a desktop's panel and fake the television's keys; only a Fire
  TV's Silk says its remote's Right does the same. The lead, on staging, the Fire TV stick .150 by
  adb keys, a screenshot after each:
  1. Open a library of films. Press Left from the first poster until the panel opens.
  2. Move Down to a row level with the posters, then press Right: report whether the panel closes
     with focus on a poster level with that row, not on the library's top tools.
  3. Press Left until the panel opens again, move Up to the panel's top row, and press Right:
     report whether focus lands on the library's top tools, not on the poster that last had it.
  4. From the fifth poster of a row, press Up to the tools above it and Down again: report whether
     focus is back on the fifth poster.
  (`web/apps/web/src/navigation-behaviour.ts`, `web/apps/web/src/focus-run.ts`)
- [x] **VQ536** — A television's remote reaches 🔊 and its OK opens it on the Sound rows (D774 §8,
  §12). The tests drive the menus by arrow keys in a headless browser; only Silk on a real stick says
  a remote's keys reach the button and open it. The lead, on staging, the Fire TV stick .150:
  1. Play a film, and press the remote's Down until the overlay's buttons show.
  2. Walk by Left and Right to 🔊: report whether it is drawn and takes focus with its ring.
  3. Press OK: report whether 🔊 opens, focus on its first row, and holds Dialogue boost and Dynamic
     range with no volume slider, and whether ⚙ holds no Sound.
  (`web/apps/web/src/player-menus.tsx`, `web/apps/web/src/control-set.ts`) — done 2026-12-24 by the owner,
  on staging: "confirmed ok."
- [x] **VQ537** — A phone's 🔊 holds its sliders lying across, dragged by a finger (D774 §8). The
  tests lay it out in a desktop browser's touch emulation; only a real phone says a finger drags
  it. The lead, on staging, the Pixel 3a's Chrome, in a Watch Together session with another person
  whose voice plays:
  1. Play the session's film, upright, and tap 🔊.
  2. Report whether its film slider and its Voices ↔ Film slider lie across, mute before the film's.
  3. Drag each slider by a finger: report whether it follows the finger and nothing scrolls.
  (`web/apps/web/src/volume-row.tsx`, `web/apps/web/src/volume-range.tsx`) — done 2026-12-24 by the owner,
  on staging: "confirmed ok."
- [x] **VQ538** — A cast's remote has its 🔊, holding the receiver's Sound rows, and its ⚙ no Sound
  (D774 §12). The tests fake the receiver; only a real cast says what it offers. The lead, on
  staging, the Pixel 3a's Chrome casting to the Chromecast "Attic TV":
  1. Cast a film from the Pixel, and on the Pixel's remote page tap 🔊.
  2. Report whether it opens with the receiver's Dynamic range, and no film volume slider (D548 §6).
  3. Choose Night mode: report whether staging's log has the receiver asking for the film again with
     it. Then open ⚙: report whether it holds no Sound.
  (`web/apps/web/src/target-menus.tsx`, `web/apps/web/src/cast-remote-choices.tsx`) — done 2026-12-24 by the owner,
  on staging: "confirmed ok."
- [ ] **VQ539** — A phone's camera opens a link QR written in upper case, `HTTPS://…/T#…` in QR's
  alphanumeric mode (D776 §3, §6). The tests read the QR back in a browser; only a real camera says
  it offers to open the address, and that the address opened works. A camera cannot be pointed by
  the lead, so the owner, on staging, with a Watch Together link shown on the computer:
  1. Point the S23's camera at the link's QR: report whether it offers to open it, and whether the
     page that opens joins the session.
  2. Do the same with the iPhone 11 Pro Max's camera (the lead's, on the NUC7's desk).
  3. Where either does not offer it, or opens a page that does not join, say which: the QR then
     falls back to byte mode in lower case, 41×41 for the production origin (§6 says 37×37;
     `qr-code.test.ts` measures 41), against mixed mode's 33×33.
  (`web/apps/web/src/qr-code.tsx`)
- [ ] **VQ540** — The Mac app's menu reads the server's version from the compatibility answer it
  now asks as version 2, `?answerVersion=2&role=native`, and from a server that still answers
  version 1 (D785 §3). Swift cannot be built where the change was written, so its tests have not
  run. The owner, on the Mac:
  1. In `mac/`, run `swift test`: report whether `ProbeTests` pass, among them
     `testAServerAnsweringVersion1StillHasARelease`.
  2. Build the app, point it at staging once it runs this change: report whether the menu shows
     the server running and its version.
  3. Point it at production while production still runs a release before D785: report whether it
     shows that version too.
  (`mac/Sources/OrpheumMenuCore/ServerAddress.swift`, `mac/Sources/OrpheumMenuCore/Probe.swift`)
- [ ] **VQ541** — A phone held upright turns to landscape as a film goes full screen in Chrome, and
  turns freely again as full screen ends (D801). The tests fake the screen; only a phone says it
  turns. The lead, on staging, the Pixel 3a's Chrome held upright, its rotation not locked:
  1. Open a film wider than tall, play it, and press Full screen: report whether the screen turns to
     landscape at once, with no button to press in a corner.
  2. Leave full screen: report whether the page goes back upright, the phone still upright.
  3. Do the same in Firefox on the Pixel: report whether it turns as it did before.
  (`web/apps/web/src/film-fullscreen.ts`)
- [ ] **VQ542** — A receiver that casts the film onward ends its sender's cast at once, the film back
  on the sender paused, and the sender has no part in the onward cast (D809). The tests fake both
  ends; only the devices say what plays where. The owner's case, on staging: the owner's TCL (or the
  lead's Fire TV .150) casting to the Mac's Chrome, which casts on to a Chromecast:
  1. Cast a film from the television to the Mac, then from the Mac to the Chromecast: report whether
     the television shows the film paused within about 2 s, saying the Mac cast it on, and never
     plays it again by itself.
  2. Stop casting on the Mac: report whether the film plays nowhere but the Mac, the television
     still paused, and nothing comes back to it.
  3. Cast on from the Mac while the film plays there, then again with it paused there: report
     whether the Chromecast starts it playing the first time and paused the second, each from about
     where the Mac stood (the owner's walk, 2026-12-24: it started paused though the Mac played it).
  (`web/apps/web/src/page-live.ts`, `web/apps/web/src/castee-cast-end.ts`,
  `web/apps/web/src/play.tsx`)
- [ ] **VQ543** — A television's person fits the app to what the set shows, one edge at a time, on
  a whole-screen page, and everything drawn stands inside it after (D814). The tests fake the screen,
  full screen and the remote; only a set says what it cuts off and what its browser's Back does. The
  owner, on staging, on the Fire TV in Silk with its pointer, again with spatial navigation on, and on
  the TCL in TV Bro:
  1. Open You → This device: report whether "Screen edges" and its "Calibrate display" button show
     (in TV Bro too: it is shown only where the app takes the browser for a television's).
  2. Press it: report whether the page takes the whole screen, with no toolbar over an edge. Reload
     it: report whether it says it needs the whole screen, and whether its Full screen button gets it.
  3. At each edge, move it until the line goes and the arrow's tip is whole, seen from the couch:
     report whether every button works by a click and by focus and OK, and whether any moves.
  4. Press Back: report what it does in each browser (it should leave the page, keeping nothing).
  5. Accept: report whether anything on Home, in the bar, over a film or in its subtitles is cut off,
     and on the Fire TV whether the wide margins are gone.
  6. Out of full screen, with the browser's bar showing: report whether the top of the page stands
     just under the bar, not a bar's height further down (the bar is measured, D814 §6).
  7. Restart the television: report whether the margins are still there.
  8. On the TCL alone, casting a film to it from the phone (D819): press Mute on the phone's pad,
     then Volume down. Report whether the sound comes back a step quieter, Mute no longer drawn
     pressed, and whether Volume down and up go on working at each press, nothing sticking.
  (`web/apps/web/src/calibrate-display.tsx`, `web/apps/web/src/display-calibration.ts`;
  step 8: `web/apps/web/src/receiver-film-sound.ts`, `web/apps/web/src/volume-step.ts`) — step 8 is walked after
  the release, not before it (the owner, 2026-12-24: "We can't test TCL before release, so it will
  happen after").
- [ ] **VQ544** — A computer's player fills the space above the bar, the picture and its controls
  together, with no frame and no band between it and the bar (D774 §9). The browser test lays out a
  film that never loads; only a real film in real browsers says how it looks. The owner, on staging,
  in Chrome on the Mac, then in Firefox and Safari, the window first wide, then narrow and tall:
  1. Play a widescreen film: report whether the picture runs from the window's top and sides down to
     the bar, with no rounded corners, no margin and no strip of page between it and the bar.
  2. Move the mouse over it: report whether the controls stand along the picture's foot just above
     the bar, readable, and whether anything of the page shows under or beside them.
  3. Play a film of another shape (4:3, or a widescreen one in the narrow window): report whether the
     room round the picture is black and the controls still span the whole width. In a window under
     600 px wide (D825), the controls stand under the picture: report whether the picture runs from
     the window's top and sides down to them, and the controls from side to side, with no margin
     and no rounded corners on either.
  4. Put it full screen and leave: report whether the page comes back as in step 1.
  5. Open a guest link to a session playing a film in another browser on the computer, and tap in:
     report the same as steps 1–3 for the guest's page (D816).
  (`web/apps/web/src/play.css`, `web/apps/web/src/app-shell.tsx`)
- [x] **VQ545** — Name this screen is asked once, on the phone, as a cast is taken by a screen of the
  person's own they never named (D773 §4, R22). Verify: the owner, on staging, from the iPhone to the
  Fire TV in Silk, then to a Chromecast:
  1. Cast a film from the iPhone to the Fire TV and press OK there: report whether the iPhone asks
     "Name this screen" with the Fire TV's name as it stands now filled in.
  2. Type a name and press Save: report whether Play on, and You → Your devices, show the new name at
     once, with no reload.
  3. Stop and cast to the Fire TV again: report whether it is not asked again.
  4. Cast to the Chromecast: report whether nothing is asked (it keeps its own name).
  5. On another screen never named, press Skip, or outside the dialog: report whether it keeps its
     name and is not asked at the next cast.
  Withdrawn 2026-12-25: D817 §2 removes the question; a screen is renamed from its cast's ⚙ instead.
- [x] **VQ546** — On the Fire TV in Silk, the remote reaches every button of Calibrate display and
  leaves each one, and a focus ring never covers the button beside it (D814 C7, C10; the owner,
  2026-12-24). Before this, You's list of pages stood unseen under the page and took Left. Verify: the
  owner, on staging, on the Fire TV in Silk, at You → This device → Calibrate display:
  1. Out of full screen: report whether the page shows only that it needs the whole screen, Full
     screen and Back (D814 §8), and whether Full screen opens the calibration and Back returns.
  2. In full screen, from each of the eleven buttons, press each arrow: report any arrow that does
     not go where D814 §7 says (the top and bottom pairs into the middle's centre, the far left to
     Accept, the far right to Cancel, Up and Down from the middle to the top or bottom pair), or
     moves the outline somewhere you cannot see.
  3. Reach both left buttons, then leave the right ones by Left and by Up and Down: report whether
     each works.
  4. Report whether the outline round one edge button stays clear of the button paired with it.
  (`web/apps/web/src/app-shell.tsx`, `web/apps/web/src/calibrate-display.css`,
  `web/apps/web/src/calibrate-display.tsx`) — done 2026-12-24 by the owner, on
  the Fire TV against staging: "I've tested the calibrate display on the fire tv and verified it
  works as I want it to."
- [ ] **VQ547** — Every press that ends a running cast asks first, and the asking works by a
  television's remote and a phone's touch (D822). Verify: the owner, on staging, casting a film from
  the iPhone to the Fire TV in Silk, then to a Chromecast:
  1. On the iPhone, press the × at the left of the bar: report whether "Stop casting?" asks, naming
     the screen and saying it disconnects, and whether Keep casting leaves the film playing there.
  2. Press the × again and Stop casting: report whether the film stops on the screen and it
     disconnects.
  3. Cast again, open the cast sheet and press Stop casting: report the same as steps 1 and 2.
  4. On the Fire TV, press Stop casting here (the player's overlay, then the ready page with nothing
     playing): report whether "Stop casting here?" asks with focus on Cancel, whether the remote's
     Back and Cancel close it with the cast still running, and whether the overlay stays shown
     while it asks.
  5. Press Stop casting here on its question: report whether the film goes back to the iPhone.
  (`web/apps/web/src/now-playing-close.tsx`, `web/apps/web/src/cast-dialog.tsx`,
  `web/apps/web/src/stop-casting-here.tsx`) — the Fire TV leg walked 2026-12-24 by the lead, on
  staging, from the test iPhone to the stick (both signed in as lead-tests), every step passing:
  1. The bar's × asked "Stop casting? The film stops playing on Silk on Fire TV, and Silk on Fire TV
     disconnects.", focus on Keep casting; Keep casting left the film playing on the stick.
  2. × then Stop casting stopped it, and the stick went home (castEnded, stopped).
  3. The cast sheet's Stop casting asked the same, and did the same.
  4. The player's overlay: "Stop casting here?" asked with focus on Cancel; the overlay stayed shown
     through 7 s of asking; Back and Cancel each closed it, focus back on its button, the cast still
     running. The ready page, a cast with nothing playing: the same. Its first walk found the cast
     ended by the core 20 s after its Use, the ready page never counted as heard; fixed by "fix(core):
     a cast's ready page keeps its cast, the device it was sent to heard by whatever it says", after
     which it held a minute and more.
  5. Confirming ended the cast, takenBack: from the overlay the iPhone took the film back at the
     stick's place, paused as it was there; from the ready page both went home.
  Owed: the Chromecast leg, from the Pixel. Seen on the way: with nothing playing, the ready page's
  question still says "The film stops playing here".
- [x] **VQ548** — A Chromecast cast to with nothing playing shows Orpheum's wordmark and "Waiting
  for something to play", not black (D821; a beta tester, 2026-12-24). Verify: the owner, on staging,
  from a computer's Chrome to the Chromecast:
  1. Connect to the Chromecast from Orpheum's cast button without playing anything: report whether
     the TV shows the wordmark and the words, legible and not glaring.
  2. Leave it a few minutes: report whether it has moved about the screen, slowly and smoothly.
  3. Play a film: report whether the screen goes and the film alone shows; pause it and report
     whether the film stays, with no wordmark over it.
  4. Play an episode to its end with nothing next, or a film's last minute: report whether the
     wordmark and the words come back.
  (`web/apps/cast-receiver/src/idle-screen.ts`, `web/apps/cast-receiver/index.html`) — done 2026-12-24
  by the owner, on staging: "Chromecast idle screen looks good."
- [x] **VQ552** — A Chromecast's idle screen starts in the centre of the TV, then drifts, and covers
  a film left at its end 30 s on (D821 §4, §5; the owner, 2026-12-24). Verify:
  the owner, on staging, from a computer's Chrome to the Chromecast: connect to it from Orpheum's
  cast button without playing anything, and report whether the wordmark and "Waiting for something
  to play" appear in the centre of the screen, then move slowly away from it (D821 §4). Then cast an
  episode with a next one, seek to its last minute and let it end without choosing Up next: report
  whether, about 30 s after the end, the idle screen covers the TV, Up next with it, and whether
  choosing Up next on the computer then plays the next episode (D821 §5).
  (`web/apps/cast-receiver/index.html`, `web/apps/cast-receiver/src/idle-screen.ts`)
  — done 2026-12-24 by the owner, on staging, from the Mac's Chrome to the Attic TV: the wordmark
  started in the centre and drifted away; about 30 s after an episode ended the idle screen covered
  the TV, Up next with it; Up next then played the next episode ("all worked as expected"; the core
  logged the cast moving along its sequence at 11:55:14).
- [ ] **VQ549** — A Chromecast that loses its connection while it plays a cast takes its film off
  and shows its idle screen, and one back within 20 s plays on (D823, D826; a beta tester,
  2026-12-24).
  Verify: the owner, on staging, from a computer's Chrome to the Chromecast, a film with subtitles
  on:
  1. Cast a film and let it play a minute, then unplug the Chromecast's network (or its router's
     cable, or block it at the router) for 30 s, and plug it back: report whether the computer goes
     back to "On this device" and whether, about 20 s after the unplugging, at much the same time
     as the computer, the TV takes the film and its subtitle off and shows the wordmark and
     "Waiting for something to play".
  2. Cast again, and unplug the network for 10 s only: report whether the film plays on, on the TV
     and on the computer's remote.
  3. Cast again, and block only the TV's reach of the core's media for a few minutes (the router,
     or the staging core's firewall), keeping its connection: report whether the film freezes (with
     a spinner or without) and, 20 minutes after it froze, the receiver closes and the TV goes back
     to its own screen.
  4. Cast again and leave it playing ten minutes untouched: report whether it plays on throughout,
     the receiver now pinging each 5 s (D826 §2), and, unplugging its network once more, whether the
     TV still takes the film off about 20 s after the unplugging.
  5. Cast again, and press "Stop casting" in Chrome's own Cast menu (not Orpheum's): report whether
     the computer goes back to "On this device" at once, with no "Connecting to" the TV between,
     the film paused where the TV left it (D826 §1).
  (`web/apps/cast-receiver/src/lost-cast.ts`, `web/apps/cast-receiver/src/idle.ts`,
  `web/packages/sdk/src/together-connection.ts`, `internal/core/api/together_socket.go`)
  Step 5 walked 2026-12-24 by the owner, on staging: the computer went straight to "On this device",
  no "Connecting to" between, the film paused where the TV left it (the core logged the cast ended
  `castStoppedWithItsReceiver`, 11:55:40). Steps 1–4 wait: the Chromecast is on Wi-Fi, with no easy
  way to cut its network for a set time (the owner: "we can figure this part out later").
- [x] **VQ550** — Orpheum's Cast button still works after Chrome's own Stop casting ends a cast
  (D824; a beta tester, 2026-12-24). Verify: the owner, on staging, from a computer's Chrome to the
  Chromecast:
  1. Cast a film from Orpheum's cast button and let it play.
  2. Stop it from Chrome's own Cast control (the toolbar's Cast icon, Stop casting).
  3. Press Orpheum's cast button and pick the Chromecast: report whether Chrome's picker opens and
     the film casts, without a reload. Where a press does nothing, press once more and report
     whether the second works, and send Show cast log's lines.
  (`web/apps/web/src/cast-sdk.ts`)
  — done 2026-12-24 by the owner, on staging, the Mac's Chrome to the Attic TV: after Chrome's own
  Stop casting, Orpheum's cast button opened Chrome's picker at the first press and the film cast
  without a reload (the core logged the next cast taken 19 s after the stop).
- [ ] **VQ551** — On a phone and a television the player's picture takes all the room the page
  leaves it, with no margin and no rounded corners (D825). The browser test lays out a film that
  never loads; only a real film on the devices says how it looks. Verify: the owner, on staging:
  1. On the iPhone, held upright, play a widescreen film: report whether the picture runs from the
     screen's top and sides down to the controls, black above and below the film, with no margin and
     no rounded corners, and whether the grey controls run from side to side, square, every button
     reached by a thumb and nothing scrolled.
  2. Turn the iPhone on its side: report whether the picture fills the screen with square corners,
     the controls over it.
  3. On the Fire TV in Silk, then the TCL in TV Bro, play a widescreen film: report whether the
     picture fills the screen to its edges, with no rounded corners and no margin round it.
  (`web/apps/web/src/play.css`)
  **Partly walked 2026-12-24** by the lead, on staging (the iPhone as admin, the Fire TV as
  lead-tests), measured from each page's script, the client v0.9.1-8. Step 1, the iPhone upright in Safari (a 4:3 film; 414×718 points
  of page): the picture's box runs from the top and sides, 414×425, its border radius, margin and
  padding 0 up to the page; the grey controls below it, 414 wide from 0, square; the page 718 high,
  nothing scrolled. Step 3, the Fire TV's Silk (a 1800×1080 film): the picture fills the 960×480 page
  from 0,0, its radius, margin and padding 0. Left to the owner: step 2, the iPhone on its side, and the
  TCL in TV Bro.
  Step 3's TCL in TV Bro passed (the owner, 2026-12-25, staging): the picture fills the screen to its
  edges, no margin, no rounded corners. Left: step 2, the iPhone on its side.
- [x] **VQ553** — A film playing while the server restarts keeps the bar's way back on its Play page,
  ‹ with its poster and title, and the page is never left with no way out (D787 §12; the owner,
  2026-12-24). The test stands in for the core's answers as it restarts; only a real restart shows
  the order they come in. Verify: the owner, on staging, from a computer's Chrome:
  1. Play a film from its title's page and let it play a minute.
  2. Restart the staging server while the film plays.
  3. Report whether the bar under the film keeps ‹ throughout, at least ‹ alone while the server is
     down, and whether its poster and title are there once the film plays again.
  4. Press ‹: report whether it goes back to the title's page.
  (`web/apps/web/src/now-playing-idle.tsx`, `web/apps/web/src/now-playing-device-film.ts`) — steps 1–3 walked 2026-12-24 by the owner, on staging, the film
  paused (core restarted 09:15:15 UTC): "The back button and poster stayed on this restart as they
  should." Step 4 walked the same day after the next restart: "the back button after a relaunch
  went to the film's info page, as expected." The film started playing as the server came back: the plan file's "Next
  batch: a server restart starts a paused film playing again".
- [x] **VQ554** — On an iPhone, a poster whose size the image cannot make shows the nearest size in its
  place, not a blank (D828; found 2026-12-24). Only Safari on an iPhone met the refused redirect. Verify:
  the owner, on staging, from the iPhone's Safari, signed in:
  1. Open Home and play the film whose bar poster was blank on 2026-12-24 (item 19637).
  2. Report whether the bar under it shows its poster.
  3. Open that film's title page: report whether its poster shows.
  (`internal/core/artwork/serve.go`, `internal/core/api/art.go`, `web/apps/web/src/kept-images.ts`)
  **Verified 2026-12-24** by the lead, on the test iPhone's Safari (staging, over USB from the NUC7;
  signed in, it turned out after, as the admin account, not lead-tests). Item 19637 is the title page, `/titles/19637`; its film plays at its own play
  link. Steps 1–2: the bar's poster loaded, 54 pixels wide: the portrait-s stand-in. The page's own
  fetches, with credentials: portrait-m.webp and portrait-l.jpeg answered 200 `no-store` with no
  redirect, and portrait-s.webp 200 `immutable`. Step 3: on the title page its poster loaded, 240 pixels
  wide, and the bar's, 54. Staging's core logged no 401 in the minutes after the deploy.
- [x] **VQ555** — A film on the Play page plays alone through its device's own session as it did
  before, and the session hears each play, pause and seek (D771 §1, D829). The tests stand in for a
  browser's video and the session socket; only a real device shows that the film still plays, pauses
  and seeks as before, and that two tabs and a reload behave as D829 §3 says. Verify: the lead, on
  staging, signed in as lead-tests, on the Pixel's Chrome, then the iPhone's Safari, then the Fire TV
  stick .150's Silk:
  1. Play a film from its title's page. Pause, play, and seek forward a minute.
  2. Report whether it played, paused and sought as before, and whether staging's core log shows the
     device's own session opened and its film put on, under the own sessions' prefix (D829 §10).
  3. Reload the page: report whether the film plays again and the log shows the same session.
  4. On the Pixel, open a second tab and play another film there: report whether the first tab's film
     pauses and stays paused, and whether the second plays on.
  5. Leave a film paused for a minute with no tab open: report that the log ends no session (D829 §5).
  The iPhone's lock pause (D829 §9) is not built and is not part of this item.
  (`web/apps/web/src/together-own.tsx`, `web/apps/web/src/cast-receiver.tsx`, `web/apps/web/src/page-live.ts`)
  **Pixel leg walked 2026-12-24** by the lead, on staging (client v0.9.1-31), the Pixel's Chrome 159
  driven over CDP from the NUC7, as lead-tests (user 15, device 1762); the iPhone and the stick are
  still to walk. Every line of session 7 below carries `ownSession=true` (D829 §10). The session
  opened as the page connected, before any play (`ownSessionOpened`, §1). Steps 1–2, film 206 opened
  at its play link rather than from its title page, sought to 20 s by script: it played at 1080p and
  dropped no frames, and the seek landed. The log shows `deviceConnected`, `leaderChanged` `putOn`,
  `changedItem` 206, `leaderPlays`, `seeked` 20000. A tap on Pause and then Play stuck (`paused`,
  `played`). A script's bare `video.pause()` did not stick: it is a device's move, undone at once
  (`devicesMove`, D630 §2). That is a finding for the owner: see below. Step 3: the reload kept session
  7, with no new open. It logged `everyoneLeft` paused at 164 s (§5), then `resumedOnReturn`. The page
  started the film again from its start: 164 s is under the 5% a position must pass to resume (here
  289 s), so this is the resume rule and not a fault. Step 4: a second tab opened on film 207 from the
  first (`window.open`). Session 7 logged `changedItem` 207 and `putOn` for the new tab, which played
  on. The first tab paused and stayed paused. An earlier run, its second tab hidden behind the first,
  saw the first tab pause while still visible, so the pause was the let-go (`usePausesOnceLetGo`) and
  not Chrome's pause of a background tab. Step 5: film 207 was paused by a tap at 74 s
  (`groupChanged paused`) and every tab closed. `everyoneLeft` was logged at 74 s and nothing more in
  the next 90 s: no session ended. One tab made over CDP stayed behind as a hidden target with no video
  loaded.
  **Finding, for the owner:** on a film played alone, a pause the device makes on a visible page is
  now undone (D630 §2), where before D829 it stuck. Android's pause when headphones are unplugged, or
  when another app takes the sound, would be undone as well. To propose: while a device is alone in
  its own session, its device's moves count as the person's, which widens §9 to every device pause.
  (Built as D840, VQ556.) **iPhone and stick legs walked 2026-12-24**, on staging client
  v0.9.1-34, as lead-tests, film 206 opened at its play link. The iPhone's Safari 18.5 (device 1759),
  driven over the Web Inspector from the NUC7, played in own session 1. The page's Pause and Play
  buttons, pressed by script, logged the leader's `pause` and `play` commands, and a script seek of a
  minute logged `seek` and landed. A reload kept session 1 and played again from the start (under 5%,
  as on the Pixel). Safari played it muted (`playedMuted`), as a page opened without a tap does. The
  stick .150's Silk (device 1756), woken by KEYCODE_WAKEUP, played in own session 14. The remote's
  play/pause key paused and played it (`pause`, `play` commands), and each right arrow sought 10 s
  (`seek`); its fast-forward key did nothing. A reload kept session 14 and played again. Silk froze
  1.4 s once while the page loaded (`pageFailed`, a long frame), and the picture stood still for 1 s
  at 6 s in (`pictureStoodStill`, 7 frames dropped); then it played on. Steps 4–5 were the Pixel's.
- [ ] **VQ556** — A device alone in its own session keeps a pause or play it made itself (D840 §1),
  and undoes one once another player is in the session (§2). The tests stand in for the video and the
  roster; only a device shows that its own pauses (a script's, headphones unplugged, another app
  taking the sound) now stick on a film played alone. Verify: the lead, on staging, signed in as
  lead-tests, on the Pixel's Chrome:
  1. Play a film from its title's page. Pause it by script (`video.pause()`) and, with headphones in,
     by unplugging them: report whether each pause sticks, and whether staging's core log shows a
     group `paused` and no `devicesMove`.
  2. Play it again by script (`video.play()`): report whether it plays and the log shows `played`.
  3. Host a Watch Together session on the same film from the Pixel, no one else joined, and pause it
     by script: report whether the pause is undone and logged `devicesMove` (§3).
  (`web/packages/sdk/src/together-follow.ts`, `web/apps/web/src/together-leading.ts`, `web/apps/web/src/together-own.tsx`)
  **Steps 1–2 walked 2026-12-24** by the lead, on staging just after the D840 deploy, the Pixel's
  Chrome driven over CDP from the NUC7, as lead-tests, film 206 opened at its play link. A script's
  `video.pause()` stuck: still paused 16 s later, and the core log shows the leader's command and
  `groupChanged paused`, with no `devicesMove`. A script's `video.play()` played on, logged as the
  leader's `play` command and `groupChanged playing`. Still to walk: the headphones' unplug in step
  1, which needs a hand at the Pixel, and step 3, which needs a guest link made in the invite dialog.
- [ ] **VQ557** — A cast plays in its sender device's own session (D841 §1), beside that device's
  own players, through Start and End. The tests stand in for the receiver and the remote; only a
  device shows a Chromecast playing a phone's cast in that session, commanded from its remote.
  Verify: the lead, on staging, signed in as lead-tests, on the Pixel's Chrome with the Chromecast:
  1. Cast a film from its title's page to the Chromecast. From the phone's cast bar, pause, play and
     seek: report whether the TV follows each, and whether staging's core log shows the cast in the
     Pixel's own session (`homeId`), with no session of its own.
  2. Press Start on the Pixel: report whether the cast plays on, uninterrupted, and the bar still
     commands it.
  3. Press End: report whether the cast plays on, the bar still commands it, and the TV says
     nothing about an end.
  (`internal/core/together/cast.go`, `internal/core/together/cast_home.go`)
- [ ] **VQ558** — A cast goes along with its sender device into a Watch Together session that device
  joins, and comes home with it as its part ends (D842 §2); a cast from another device of the
  person's stays home. The tests stand in for the receiver; only a device shows the Chromecast
  following the phone. Verify: the lead, on staging, with two lead-tests accounts, the Pixel's Chrome
  signed in as the second, the Chromecast, and a laptop's Chrome signed in as the first:
  1. On the Pixel, cast a film to the Chromecast. On the laptop, press Start and make a link; open it
     on the Pixel and join. Report whether the TV now plays the session's film, following the group,
     and whether the Pixel's cast bar still commands it.
  2. On the Pixel, leave the session. Report whether the TV keeps playing, at home again, the bar
     still commanding it, and whether the Pixel's own page shows its own session, not a new one.
  (`internal/core/together/own_suspended.go`, `internal/core/together/links.go`)
- [ ] **VQ559** — Network says each of its rare states on a device as the gallery draws them (slice 3,
  D834). The tests stand in for the browser's layout and focus; only a device shows the folds.
  Verify: the lead, on staging, an admin lead-tests account, the Pixel's Chrome
  and a laptop's Chrome:
  1. On the Pixel, off the home Wi-Fi, open Settings, Server, Network. Report whether the page fits
     the phone's width, with no admin's own "Administering from away" setting on it (D856 §2).
  2. On staging before a certificate is made, report whether the certificate line says "none yet".
  3. With the router refusing the port mapping, report whether the warning names it, with its action,
     and whether its raw text folds and unfolds by touch on the Pixel.
  (`web/apps/web/src/network.tsx`, `web/apps/web/src/network-warnings.tsx`)
- [ ] **VQ560** — Updates and backups works by remote and on a phone (slice 4, D835). The tests stand
  in for the layout and the focus order; only a device shows them. Verify: the lead, on staging, an
  admin lead-tests account, the stick's TV browser and the Pixel's Chrome:
  1. On the TV, open Updates and backups. Report whether the remote's arrows reach Back up now and
     whether its focus ring is seen.
  2. On the Pixel, open the Move to another machine dialog. Report whether it fits the width, and on
     the TV whether Left from its action reaches Cancel.
  3. On the Pixel held upright, report whether the page's heading wraps whole words and nothing
     overflows.
  (`web/apps/web/src/update-backups.tsx`)
- [ ] **VQ561** — Libraries shows what waits on its folders on a phone and a TV (slice 5, D832). The
  tests stand in for the layout; only a device shows the wrapping and the fold. Verify: the lead, on
  staging, an admin lead-tests account, the Pixel's Chrome and the stick's TV browser:
  1. With a scan held back on a folder, open Libraries on the Pixel. Report whether the files it
     would remove are listed by name, long names wrapping, none cut off.
  2. On the TV, report whether the filing reports' fold opens and closes by remote, and whether its
     rows take focus in order.
  (`web/apps/web/src/libraries.tsx`, `web/apps/web/src/libraries-to-fix.tsx`,
  `web/apps/web/src/library-root-states.tsx`)
- [ ] **VQ562** — You and Devices work by remote and on a phone (slice 8, D838). The tests stand in
  for the layout and the focus; only a device shows the wrapping, the example posters' size and a
  code typed by remote. Verify: the lead, on staging, a lead-tests account, the Pixel's Chrome and the
  stick's TV browser:
  1. On the Pixel, open You. Report whether Sign out is the last row, drawn as a dangerous row, and
     whether nothing arrives on it.
  2. On the Pixel held upright, open Library order. Report whether a short library name stays on one
     row with its controls and a 16-letter one goes on a line of its own, never cut (K75 amended).
  3. On the TV, open Devices. Report whether focus arrives in the code field and a code typed by
     remote adds a device.
  4. On the Pixel, open This device and move Poster size. Report whether the example posters change
     size as it moves and none takes focus.
  (`web/apps/web/src/devices.tsx`, `web/apps/web/src/account.tsx`,
  `web/apps/web/src/example-posters.tsx`)
- [ ] **VQ563** — The three problems slice 6a added read right on a real install (D838 §6a). The tests
  hold each kind to its count and its condition; only a real server shows whether the lines read
  well beside the others and whether a real stuck disk, a slow machine or a guesser raises them.
  Verify: the lead, on staging, an admin of lead-tests:
  1. Send more than 30 requests with a wrong link secret within an hour. Report whether Diagnostics
     lists "wrong link secrets came in the last hour" with the count, and the menu's count rises by
     one, not by the number of requests.
  2. On staging's node, make a library folder's disk stop answering (a FUSE mount that blocks, then
     a scan). Report whether "runs on … are stuck on a disk that does not answer" appears once for
     the machine, with its count, and goes when the mount answers.
  3. Report whether "too slow to convert films" stays absent on staging's NUC, which converts in
     time; and, if a slower machine is to hand, whether it appears there.
  (`web/apps/web/src/locales/en-attention.ts`, `internal/core/api/needs_attention_pages.go`)
- [ ] **VQ564** — Overview and Diagnostics on real devices (slice 6b, D838). The unit tests hold the
  list, the lines and the copy's text; only a device shows the fit, a real clipboard and a real
  locked machine. Verify: the lead, on staging, an admin of lead-tests, the Pixel's Chrome and a
  desktop browser:
  1. On the Pixel at 390×844, open Server's Overview with nothing needing the admin. Report whether
     "Nothing needs you" and the five At a glance lines fit without scrolling (K10).
  2. On the desktop, open Diagnostics and press Copy details. Report whether the clipboard holds the
     version, the machine and recent errors with no name of a person, video or folder; then, with the
     clipboard refused (the browser's site permission), whether the text is shown to select (K61).
  3. Lock staging's node (start it without its confinement's needs met). Report whether Overview's
     first line says so, whether its action opens This machine with what is missing, the risk and
     the safe fix, and whether "Run without confinement…" asks before it acts (K17).
  (`web/apps/web/src/overview.tsx`, `web/apps/web/src/diagnostics.tsx`)
- [ ] **VQ565** — Server and You's last walks, on a phone and by remote (Stage F step 3 of
  `design/plans/server-and-you-2026-12-24.md`). Four of its walks are VQ564's steps 1 and 3 (nothing
  wrong, a locked machine), VQ561's step 1 (held-back removals) and VQ562's step 3 (a TV added by
  code); these are the rest. Verify: the lead, on staging, an admin of lead-tests, the Pixel's Chrome
  and the stick's TV browser:
  1. With a throwaway core not linked to any discovery, open Network on the Pixel. Report whether it
     says plainly that the server is reached at home only, and leads to linking it, nothing in
     Connection details needed first.
  2. On the Pixel, open Devices and add a phone by its QR code, read with the iPhone's camera.
     Report whether the iPhone signs in and the new device is listed.
  3. On the TV, open Advanced settings past its warning, change one setting by remote and set it
     back. Report whether each change says Saved, and whether Back leaves the page where it was
     entered.
  4. On the TV, open Diagnostics → Activity. Report whether the crumb up to Diagnostics takes focus
     by remote, and whether the failed jobs, when there are any, come before the days.
  (`web/apps/web/src/network.tsx`, `web/apps/web/src/devices.tsx`,
  `web/apps/web/src/settings-advanced.tsx`, `web/apps/web/src/jobs.tsx`)
- [ ] **VQ566** — A cast whose sound moves earlier mid-play loads its sound again and plays on
  (idiosyncrasies.md, "A sound flushed mid-play is never loaded again"; the owner's TCL in Berlin froze
  half a second in, production, 2026-12-25). No test browser has a late audio path, so none measures a
  latency mid-play. Verify: the owner, once the fix is in production, on the TCL: 1. Cast a few
  films with Dialogue boost on, as on 2026-12-25. Report whether each plays on past its first seconds
  with sound. 2. The lead then reads the core's log for a `soundMoved` "measured" with `flushed:true`
  in those casts: a cast that remembered its latency never moves mid-play, and does not count.
  (`web/packages/player/src/audio-shift.ts`)
- [x] **VQ567** — No page brings up a television's keyboard by itself, and a field clicked keeps
  the keyboard it brings up (D845; the owner's TCL in TV Bro, 2026-12-25). TV Bro moves a pointer
  and hands the page no arrows (machines.md, "Devices for testing"). The owner found on 2026-12-25
  that Devices no longer brings the keyboard up by itself, and that a clicked field's keyboard came
  up and went at once; `keyboard-window.browser.test.tsx` holds the cause, the window shrunk under
  a phone's height. Verify: the owner, on staging, on the TCL in TV Bro: 1. Open Devices and click
  the code field. Report whether the keyboard comes up and stays, and whether a code typed and its
  Enter or Go submits it. 2. Open Settings, then Advanced settings past its warning, and click the
  search. Report whether the keyboard stays, and whether the warning comes back.
  (`web/apps/web/src/phone-width.ts`, `web/apps/web/src/focus-navigation.ts`)
  **Verified 2026-12-25** by the owner, on the TCL in TV Bro (staging): no page brings the keyboard
  up by itself, a clicked field's keyboard stays, and Advanced settings' warning does not come back.
- [ ] **VQ568** — An arrow into a text field keeps a television's keyboard down; OK brings it up
  (D846). Browser tests confirm the field takes `inputmode="none"` and OK gives it back without
  submitting; only a television's browser shows whether it honours that. TV Bro on the TCL hands
  the page no arrows, so this is a Fire TV's Silk in spatial mode. Verify: the lead, by adb and
  screenshots, on staging, on Fire TV .150 in Silk: 1. Open Devices and press Down into the code field. Report
  whether the keyboard stays down and Right moves on to the name. 2. Back in the code field, press
  OK. Report whether the keyboard comes up, and whether typing a code and its Enter or Go submits
  it. 3. Open Settings, then Advanced settings, and arrow into the search. Report whether the
  keyboard stays down until OK. (`web/apps/web/src/field-keyboard.ts`)
  Walked 2026-12-25, build v0.9.1-165: step 1 passed; step 2 failed, OK bringing no keyboard up,
  since Silk keeps OK on a text field and `inputmode="none"` stopped its keyboard (idiosyncrasies.md).
  D847 holds nothing on a television. Re-walked on staging with it, build of "a television's text
  field opens its keyboard on OK again": step 1 passed (keyboard down, Right to the name and Left
  back); step 2 passed: OK brought Silk's keyboard up, the code typed, and Activate submitted it. The
  Fire keyboard has no Go: its Next closes it and leaves focus in the field, Silk's own. Step 3
  still wants an admin (a tester's Advanced settings has no search).
- [x] **VQ569** — The example posters under Poster size have no frame drawn into them (the owner,
  2026-12-25: ten of the fourteen shared one cream frame, which looked artificial across their eras).
  The ten were cut inside their frames and stretched back to 400×600, a squash of about 3%. A
  picture's look is no test's to judge. Verify: the owner, on staging, any device: 1. Open This
  device → Poster size. Report whether any poster still shows a frame, and whether any looks
  squashed or loses a line at its edge. (`web/apps/web/src/example-posters/`)
  **Verified 2026-12-25** by the owner (staging): the posters look good, frameless.
- [ ] **VQ570** — A Chromecast with Google TV's remote works a cast film (the owner, 2026-12-25: a
  beta tester's remote did nothing while casting). The receiver now holds a CAF media session over
  its video, which the remote's buttons reach as media commands (idiosyncrasies.md). The lead's
  Attic TV has no remote: there, CAF's local PLAY, PAUSE and SEEK and Android's cast notification
  moved the film and the phone followed, and with the Pixel locked for over four minutes the film
  played on and took PAUSE and PLAY. Verify: the beta tester, on his server once released, his
  Chromecast with Google TV: 1. Cast a film from a phone and let it play. Report whether the
  remote's play/pause button pauses it and plays it again. 2. Press Right and Left on the remote's
  ring. Report whether the film skips forward and back. 3. Lock the phone and use the remote again.
  Report whether it still works, and whether the film plays on to its end.
  (`web/apps/cast-receiver/src/caf.ts`, `caf-video.ts`)
- [ ] **VQ571** — The Cast platform's Stop ends a cast at once (D851 §2; the owner, 2026-12-25: a beta
  tester's cast notification's Stop did nothing). The receiver ends the cast at the core as a stop on
  its remote would, then goes home. Verify: the lead, on the Attic TV with the Pixel, staging first:
  1. Cast a film from the Pixel and let it play. 2. Press ■ on Android's cast notification. Report
  whether the TV goes back to its own screen within a few seconds, and whether the phone's page says
  the cast ended and offers the film from where it stood. 3. Cast again and stop it from the Google
  Home app's device card. Report the same. (`web/apps/cast-receiver/src/caf.ts`, `regular-cast.ts`,
  `guest.ts`)
  **Walked 2026-12-25** by the lead (staging, v0.9.1-216, Attic TV, Pixel): steps 1 and 2 hold. The
  notification's ■ ended the cast at the core within 0.6 s ("a cast's guest receiver shut its
  connection, so the cast ended", then "a guest receiver was removed, its cast over"), and the
  Pixel's page took the film back, paused where the TV stood, "On This device". The TV's screen is
  not visible to the lead. Step 3, the Google Home app, remains.
- [ ] **VQ572** — The cast notification and the Google Home app name the film cast (D851 §3; the
  owner, 2026-12-25). Verify: the lead, on the Attic TV with the Pixel, staging first: 1. Cast an
  episode from the Pixel. Report what Android's cast notification and the Google Home app's device
  card show: the episode's name, its series, its season and number. 2. Cast a film. Report whether
  both show its name. 3. Press pause on the TV's remote, then play, then ■ on the notification, and
  read the server's log within 30 minutes. Report whether it has the playback held, the remote's
  PAUSE and PLAY, and the Stop. (`web/apps/cast-receiver/src/caf.ts`, `device.ts`, `guest-part.ts`)
  **Walked 2026-12-25** by the lead (staging, v0.9.1-216, Attic TV, Pixel): step 2 holds for
  Android's notification, which named the film, and the core logged the receiver's "CAF's media
  session holds playback 3, named, film" at info, and the Stop. Its second line is the stream's
  address, not a series or year. Step 1 (an episode), the Google Home app, and the remote's PAUSE and
  PLAY (the Attic TV has no remote) remain.
- [ ] **VQ573** — A phone's remote sets the Chromecast's quality, and the next chunks obey it (D850
  §3, §4). The remote's ⚙ has Data saver over the device cast to, its rungs read from the core, and
  a choice is kept by the core as the receiver's own and held from its next chunk. Verify: the lead,
  on the Attic TV with the Pixel, staging first: 1. Cast a film that plays converted from the Pixel
  and let it play. Open ⚙. Report whether its first row says "Data saver: Off", and whether its
  pop-up lists Automatic and the film's qualities. 2. Turn on This network is limited and choose the
  lowest quality. Report whether the row then says "Data saver: On" with that quality, and whether
  ⚙'s For testers shows the TV's quality falling to it within a few chunks, its log's chunks
  under it too. 3. Choose Automatic, then turn the switch off. Report whether the quality climbs
  back. 4. Cast a film that plays as it is. Report whether ⚙ has no Data saver row.
  (`web/apps/web/src/cast-remote-data-saver.tsx`, `internal/core/playback/data_cap.go`)
  **Walked 2026-12-25** by the lead (staging, v0.9.1-216, Attic TV, Pixel, film 206 converted):
  1 holds: "Data saver: Off", its pop-up Automatic and five qualities. 2 holds: the core logged
  both changes on the TV's device from the Pixel's, the TV's next link notes said level 0 under the
  496 kb/s cap within 4 s, and For testers went from "Converted 4.5 Mb/s" to "Converted 0.7 Mb/s"
  once its 41 s of buffer at the top had played out (the row's own words were not read). 3 holds,
  with 480p chosen rather than Automatic: the TV was back at level 4 within 14 s of the switch going
  off. Step 4, a film that plays as it is, remains.
- [ ] **VQ574** — Play pressed while a Chromecast connects sends the film to it, and a cast made with
  no film takes over the film playing here (D854; a beta tester, 2026-12-25: Play pressed while one
  connected played the film in the browser). Verify: the lead, on the Attic TV with the Pixel's
  Chrome, staging first: 1. On a film's page, pick the Attic TV in Cast, and press Play while
  "Connecting to Attic TV…" shows. Report whether Play reads "Play on Attic TV", whether the Play
  page says it is connecting with Cancel and plays nothing on the phone, and whether the film then
  starts on the TV from its start. 2. Do it again and press Cancel while it connects. Report whether
  the film plays on the phone. 3. Play a film on the phone to a minute in, then in another tab of the
  Pixel's Chrome start a cast to the Attic TV with nothing on it. Report whether the TV takes the
  film from that minute and the phone's page becomes its remote.
  (`web/apps/web/src/play-or-send-on.tsx`, `play-goes.ts`)
- [ ] **VQ575** — A computer casting works the receiver's volume in the remote's 🔊, and a phone's
  pad and 🔊 work the same level (D820; the owner, 2026-12-23: "When casting from a browser, there's
  no way to control volume on the casted-to device"). Verify: the lead, on the Attic TV, staging
  first: 1. From a computer's Chrome, cast a film to the Attic TV, outside Watch Together. Open the
  remote's 🔊. Report whether it holds mute and the film's slider alone, no Voices ↔ Film, and
  whether moving the slider and pressing mute change the TV's own volume within a second or two. 2.
  On the computer, press + and − with nothing focused. Report whether the TV's volume steps up and
  down a little each press, and whether a step from muted turns the sound on. 3. From the Pixel's
  Chrome, cast to the Attic TV. Report whether the pad's Volume down and up and the slider in 🔊
  both move the TV's volume, and whether each shows where the other left it.
  (`web/apps/web/src/cast-remote-choices.tsx`, `receiver-film-sound.ts`)
- [x] **VQ576** — Over an episode cast to a Chromecast, Android's own cast controls offer ⏮ and ⏭,
  which play the episode before and after; over a film both are grey (D858; the owner, 2026-12-25:
  "we don't have next and previous hooked up for when I'm watching a series"). Verify: the lead, on
  the Attic TV from the Pixel's Chrome, staging first: 1. Cast an episode with one before and one
  after it. Open the Google Home app's view of the Attic TV. Report whether ⏮ and ⏭ are enabled. 2.
  Press ⏭. Report whether the TV plays the next episode from its start and the phone's page follows.
  3. Press ⏮. Report whether it goes back. 4. Cast a film. Report whether both are grey.
  (`web/apps/cast-receiver/src/caf.ts`, `film-moves.ts`)
  **Verified 2026-12-25** by the lead (staging), steps 1–3: the Home app's view showed ⏮ and ⏭
  enabled over file 1200; ⏭ played file 1201 from its start and ⏮ file 1200, the receiver noting
  each as a QUEUE_UPDATE and its move. Step 4 is proven by `caf-media-session.test.ts`'s "offers ⏭
  and ⏮ only where the cast can move that way, each making its move", not by the device. The Pixel's
  notification shade shows Chrome's own card for the cast (Pause and Stop), not this one.
- [x] **VQ577** — In a window that already fills the screen, the Play page fills the window and asks
  the browser for no full screen, so Esc is Back; the full-screen button moves between the film
  filling the window and the page's layout (D862; the owner's Mac, 2026-12-14). Verify: the owner, on
  their Mac, staging first, in the installed client put in the Mac's own full screen: 1. Open a film.
  Report whether it fills the window with its controls over the picture. 2. Press the full-screen
  button. Report whether the page's smaller layout shows, the window still filling the screen. 3.
  Press it again. Report whether the film fills the window again. 4. Press Esc. Report whether it goes
  Back to the page before, the window still filling the screen. 5. Repeat 1 and 4 in Safari's own
  full screen. (`web/apps/web/src/film-fullscreen.ts`, `play-video.ts`, `full-screen.ts`)
  **Verified 2026-12-26** by the owner (staging): *"Full screen works, but it's a bit weird."* The
  button moved to the controls over the picture and back, and Esc was Back. Two findings, D865: Esc
  on the home page left the window's full screen (VQ578); Chrome and Firefox kept their address bars,
  their own setting (idiosyncrasies.md).
- [x] **VQ578** — In a window that fills the screen, Esc on the home page does nothing; it never
  leaves the window's full screen (D865 §1; the owner's walk of VQ577, 2026-12-26). Verify: the owner,
  on their Mac, staging first, in Chrome, Firefox and Safari, each put in the Mac's own full screen:
  1. Open the home page. Press Esc. Report whether the window stays in full screen and nothing else
  happens. 2. Open a film's page, then press Esc. Report whether it goes Back to the home page, still
  full screen. (`web/apps/web/src/input-commands.ts`)
  **Walked 2026-12-26** by the owner (staging): step 2 passed in all three; step 1 passed in Chrome
  and Firefox; **Safari left full screen** at the home page's Esc. Open: idiosyncrasies.md, "A Mac
  browser's window full screen is left by an Esc the page does not take".
  Cause found the same day: Safari's full-screen window under the Mac's notch is short of the screen,
  so the page judged it not full screen (idiosyncrasies.md, "Safari's full screen on a Mac with a notch
  is short of the screen"); fixed. **Owed:** step 1 again in Safari; and in Safari full screen, open a
  film: report whether it fills the window by itself (D862).
  **Walked again 2026-12-26** by the owner (staging), after the fix: *"behavior is now consistent
  across browsers"*.
- [x] **VQ579** — A film paused on its Play page, left for its title's page, and opened again by Play
  plays from where it was paused (the owner, 2026-12-26: *"pressing play there returns to the film
  paused. It should start it playing again"*). Verify: the owner, on their Mac, staging, any browser:
  1. Play a film, pause it, then go back to its title's page. 2. Press Play. Report whether it plays
  from where it was paused. (`web/apps/web/src/together-leading.ts`, `takeUpOwnSessionsFilm`)
  **Walked 2026-12-26** by the owner (staging): *"confirmed working"*.
- [ ] **VQ580** — Another person's change of status pops up in their talking circle for about 5 s
  (D867 §3, §12). Verify: on two real devices in one Watch Together session, "Show who's talking"
  on: 1. Drop one device's network. Report whether the other shows "Connection lost" and, when it is
  restored, "Back", with no "joined" note. 2. Throttle one device's link. Report whether "Connection
  poor" shows at each change from fine to poor. 3. Stop one device's audio while its call stays up,
  its microphone on. Report whether "Can't hear them" shows; and that nobody silent but unmuted is
  ever named so. 4. Leave on one. Report whether "Left" pops up and no corner note. 5. Turn "Show
  who's talking" off. Report whether nothing pops up. 6. Report whether the pop-up is legible over
  the picture on a phone and a TV. (`web/apps/web/src/status-pop-ups.ts`)
  **Walked 2026-12-26** by the lead (staging, desktop Chromium as host and as a guest by link, the
  guest's page closed for lost, as Playwright's offline cuts no WebRTC): steps 1, 4 and 5 passed:
  "Connection lost" popped at once and "Back" as the page came back, each for 5 s, with no corner
  note; Leave popped "Left" with no corner note; nothing popped with "Show who's talking" off. The
  walk found the guest who left told "This session is over."; fixed by "fix(web): a guest who leaves
  from the Play page is told they left, not that the session is over" and walked again. Steps 2, 3
  and 6 are the owner's: real devices, a throttled link, real sound.
- [x] **VQ581** — A guest's link moves their place to the device that opens it, asked first
  (D867 §4, §5, §9). Verify: on two real devices, staging: 1. Join a session as a guest by link on
  the first. 2. Open the same link on the second and choose Move here. Report whether the first says
  the place moved and stops, and the second keeps the guest's name and any control the host gave.
  3. Open it on the first again and decline. Report whether nothing moves.
  (`internal/core/together`, `web/apps/web/src/together-join.tsx`)
  **Walked 2026-12-26** by the lead (staging, two desktop Chromium contexts): the first device was
  told only "This session is over." as its place moved; fixed by "fix(web): a guest whose place moved
  away is still offered Take back after their Play page gives way", and walked again: steps 1–3
  passed, the second asked Move here or Decline and keeping the name; a Decline moved nothing. Control
  the host gave is the owner's to see on real devices.
  **Walked 2026-12-26** by the owner (staging, a guest signed in on a phone, the link opened on a Mac
  signed in as them): asked twice, Use it here and then the link's Move here; tried again, asked only
  Move here, whose press the server refused ("That clashes with something that already exists").
  Fixed by "fix(together): a signed-in guest's link opened on another of their devices asks once and
  takes the seat" (D869), and walked by the lead with two signed-in contexts of a second tester
  account: the second device, already showing Use it here, opened the link and was asked only Move
  here; pressed, it played the group's film, and the first said the place moved to it, with Use it
  here.
  **Walked 2026-12-27** by the owner (staging, hosting on a laptop, the guest signed in on an Android
  phone, the link opened in a private window signed in to nothing): passed; the private window kept
  the guest's name and the control the host gave. Done.
- [ ] **VQ582** — A moved place can be taken back, a host's own link is refused, and a place is
  whoever opened its link last (D867 §12, §13). Verify: on two real devices, staging: 1. As the
  host, signed in, open your own session's invite link on another device. Report whether it says
  this is your own session and offers Host from here, and whether pressing it hosts from there.
  2. As a guest by link, move your place to a second device, then press Take back on the first.
  Report whether the place comes back without a question and the second says it moved away.
  3. Join by a link signed in, then open it in a browser that isn't signed in and move it there.
  Report whether that account no longer shows the session. (`internal/core/together/links.go`,
  `web/apps/web/src/together-ended.tsx`)
  **Walked 2026-12-26** by the lead (staging, desktop Chromium, a phone-sized context): steps 1 and
  2 passed after the fix VQ581 names: the own link said "This is your own session." with Host from
  here, which hosted there; Take back brought the place back unasked, and the second said it moved
  away. Step 3 needs a second account: the owner's.
  **Walked 2026-12-26** by the lead (staging, lead-guest signed in on a phone-sized Chromium, a
  browser signed in to nothing): step 3 passed, the account no longer showing the session once the
  browser moved the place to itself. The phone went home in silence at first, its notice taken away
  as the Play page's held entries gave way; fixed by "fix(web): a notice told as a page holding
  entries goes home stays on home". Its Take back is walked in VQ586.
- [ ] **VQ583** — Host from here moves a session between your own devices, asking first only where a
  cast ends, and the device it left can take it back (D867 §7, §13). Verify: on staging, the same
  admin signed in on a laptop and a phone, and an Orpheum TV: 1. Start a session on the laptop and
  cast it to the TV. Report whether the phone's pill reads as with no session (D867 §14). 2. On the
  phone, press Invite someone in Watching with, then Host from here in the question it asks. Report
  whether it names no cast that ends, and whether the TV's cast follows the phone. 3. Cast from the phone to a Chromecast by Chrome's Cast, on a
  network the laptop is not on, then press Host from here on the laptop. Report whether the question
  names that receiver, its cast ends, and the laptop plays the film on its own screen (D873 §2). 4. On the laptop, report whether it says
  "Now hosting on ‹phone›." with Take back, and whether Take back moves it back without a question.
  5. Open your own session's link and press Host from here. Report whether you land on the film's
  Play page. 6. A signed-in guest's other device is walked in VQ584: their seat (D867 §14) replaced
  Take back in Watching with for them.
  (`internal/core/together/own_host_here.go`, `web/apps/web/src/together-watching-with.tsx`)
  **Walked 2026-12-26** by the lead (staging, lead-tests on a desktop and a phone-sized Chromium,
  no TV): step 1's pill passed, as no session; step 4 passed: "Now hosting on Chrome on Android."
  with Take back, which moved it back unasked; step 5 passed, landing on the film's Play page. Steps
  2 and 3 need a TV and another account's receiver: the owner's.
  **Walked 2026-12-27** by the lead (staging, lead-tests on a desktop Chromium as the laptop and on
  the Pixel's real Chrome as the phone, the lead's Fire TV stick in Silk as the TV): step 2 passed
  after "fix(web): a cast that follows its session to another device comes back paused here": the
  question named no cast that ends, the TV played on uninterrupted under the phone, and the laptop
  said "Now hosting on Chrome on Android." and paused; before the fix it played the film on its
  own screen as well. Step 3 could not be set up as written: Cast to lists only the account's own
  receivers, so a TV signed in to another account never shows on the phone. Its cast that ends was
  walked with a Chromecast instead, in VQ585 step 2.
- [ ] **VQ584** — A signed-in guest watches together from one device at a time, the seat (D867 §14).
  Verify: on staging, the admin hosting on a laptop, and a second account signed in on a phone and a
  tablet, and an Orpheum TV: 1. Join the admin's session by its link on the phone. Report whether the
  tablet then shows only "You're watching together on ‹phone›." with Use it here and Sign out, and
  no pages. 2. On the tablet press Use it here. Report whether it joins without a question, and
  whether the phone then shows "Your place in the session moved to ‹tablet›." with Use it here. 3.
  On the phone press Use it here. Report whether the place comes back without a question. 4. Cast
  from the phone to the TV, then press Use it here on the tablet. Report whether it asks first,
  naming the TV, and whether the TV's cast ends once confirmed. 5. Report whether the TV, receiving
  the phone's cast, ever shows the seat's screen. 6. On the laptop, report whether the admin's other
  devices stay usable. (`internal/core/together/seat.go`, `web/apps/web/src/together-seat.tsx`)
  **Walked 2026-12-26** by the lead (staging, the admin's stand-in lead-tests hosting on a desktop
  Chromium, lead-guest on a phone-sized and a tablet-sized context): steps 1, 2, 3 and 6 passed. Steps
  4 and 5 need an Orpheum TV: the owner's. Since D871 §10 the tablet's words are a guest by link's,
  Move here and Take back in place of Use it here; VQ588 walks them.
  **Walked 2026-12-27** by the lead, in VQ588 step 2's walk, with a real Fire TV stick in Silk
  receiving the phone's cast: step 5 passed, as the stick showed the film throughout and never the
  seat's screen. Step 4 is D871's now, and VQ588 step 2 walked it.
- [x] **VQ586** — Every device a guest's place moved away from is offered Take back, signed in or not
  (D870). Verify: on staging, the admin hosting, a second account signed in on a phone, and a browser
  signed in to nothing: 1. Join the admin's session by its link on the phone, then open the link in
  the browser and choose Move here. Report whether the phone pops up that the place moved, with Take
  back. 2. Press it. Report whether the place comes back without a question, and the browser pops up
  the same, with Take back. 3. Press it in the browser, then on the phone again. Report whether the
  place moves each time. (`internal/core/together/take_back.go`, `web/apps/web/src/notice-note.tsx`)
  **Walked 2026-12-26** by the lead (staging, lead-guest on a phone-sized Chromium, a desktop Chromium
  signed in to nothing): steps 1–3 passed, after "fix(web): a notice told as a page holding entries
  goes home stays on home". Whether a real phone's page shows it the same is the owner's to see.
  **Walked 2026-12-27** by the owner (the same devices as VQ581's): steps 1–3 passed on the real
  phone. Seen besides: the laptop's window played almost at once on taking the place back, the phone
  only after a few seconds. The logs show why: the laptop reached the server on the home network
  (first data in 0.55 s), the phone over the internet (3.4 to 3.9 s, its chunks 1.5 s each). Done.
- [ ] **VQ585** — Host from here on the host's other device is asked only at a Watch Together press,
  and Take back brings back the Google Cast or AirPlay cast the move ended (D867 §14). Verify: on
  staging, the same admin signed in on two devices: 1. Start a session on the first. On the second,
  report whether the pill and the session sheet look as with no session, then press Invite someone:
  report whether it asks "You have a session on ‹first›." with Host from here and Not now, and that
  Not now does nothing. 2. In Chrome on the second, cast to a Google Cast device, then press Host from
  here on the first: report whether the question names that device. On the second, press Take back:
  report whether the film plays on the second's own screen (D873 §3), or, once D871 §6 is built and
  both are on the Chromecast's network, whether the Chromecast plays on under the first.
  3. In Safari on an iPhone or Mac, play the session's film on AirPlay, then take the session to the
  other device. Report whether AirPlay stopped or played on (the page only pauses it). Press Take
  back: where AirPlay stopped, report whether "Cast to AirPlay again" shows and one press of it opens
  AirPlay's picker and plays there; where it played on, whether no such offer shows.
  (`web/apps/web/src/together-cast-back.ts`, `web/apps/web/src/together-host-elsewhere.tsx`)
  **Walked 2026-12-26** by the lead (staging, two desktop Chromium contexts): step 1 passed: no
  session shown, Invite someone asked "You have a session on Chrome on Linux." with Not now, which
  did nothing, and Host from here, which moved it. Where the first device's page had closed it said
  "another of your devices". Steps 2 and 3 are the owner's: Chrome's picker and AirPlay.
  **Walked 2026-12-27** by the lead (staging, lead-tests on the Pixel's real Chrome casting to the
  Chromecast by Chrome's Cast, and on a desktop Chromium as the first device): step 2 in part. Host
  from here moved the session, and the Pixel went home saying "Chrome on Linux took over your
  film" with Take back, after "fix(together): a device whose cast is taken over goes home and says
  which device took it". That dialog's Take back played the film on the Pixel's own screen. Chrome's
  picker did not open and nothing was cast again. Whether the question named the Chromecast was not
  read. After the Take back, the Pixel's Watching with read "Now hosting on Chrome on Android.",
  naming the Pixel itself. That is fixed by "fix(web): a session taken back by Take over is hosted
  here, not noted as hosted on this device". Step 2 stays open: since D872, the taken-over dialog's
  Take back plays the film on the device itself and does not cast again. Step 3 is the owner's.
- [ ] **VQ587** — A microphone whose device goes mid-call is opened again and heard (production,
  2026-12-27: a headset pulled out and put back left a guest's voice silent for minutes). Verify: on
  staging, in Chrome on a laptop with a wired headset, join a Watch Together session with voice on
  and another device listening: 1. Talk; report whether the other device hears you. 2. Pull the
  headset out; talk into the laptop's own microphone. Report whether the other device hears you
  within a few seconds, without touching the microphone button. 3. Plug the headset back in and
  choose it in the browser's site settings if needed; report whether you are still heard, and
  whether a mute pressed before step 2 stayed muted. (`web/packages/sdk/src/together-voice-microphone.ts`)
- [ ] **VQ588** — A seat's casts and rights on devices (D871). Verify: on staging, the admin hosting
  on a laptop, and a second account signed in on a phone and a tablet on the same network, an Orpheum
  TV and a Chromecast: 1. The second account joins by its link on the phone. Report whether the
  tablet then shows "You're in this session on ‹phone›. Move your place here? …" with Move here and
  Sign out, and whether no page of the tablet or the phone offers Home or a library until the host
  ends the session. 2. Cast from the phone to the Orpheum TV, press Move here on the tablet, then
  report whether the TV plays on uninterrupted, whether the tablet now controls it, and whether the
  phone shows "Your place in this session moved to ‹tablet›…" with Take back and controls the cast no
  more (§5, §10). 3. As 2, casting by Google Cast to the Chromecast from Chrome. Report whether the
  cast stays (§6). 4. As 2, by AirPlay from an iPhone. Report whether the cast ends at the move (§7).
  (`internal/core/together/cast_hand.go`, `internal/core/api/rights.go`,
  `web/apps/web/src/together-seat.tsx`, `web/apps/web/src/rights.ts`)
  **Walked 2026-12-27** by the lead (staging, lead-tests hosting on a desktop Chromium; lead-guest on
  the Pixel's real Chrome as the phone and a tablet-sized desktop Chromium as the tablet; the lead's
  Fire TV stick in Silk, signed in to lead-guest, as the TV; the Chromecast). Step 2 passed. The
  tablet read "You're in this session on Chrome on Android. Move your place here? …" with Move here
  and Sign out. The TV played on uninterrupted. The tablet became the cast's remote, its chip "On Silk
  on Fire TV · Together" at the TV's place. The phone went home with "Your place in this session
  moved to Chrome on Linux, so it ended here." and Take back, whose press brought back the place and
  the remote of the TV playing on. Step 3 failed as built. With the phone casting to the Chromecast
  by Chrome's Cast, Move here asked "Some casts from Chrome on Android can't follow the session
  here, and end.", and the cast ended at the move. Nothing cites D871 §6 in the code: it waits on a
  Chromecast confirming that the receiver plays on with no sender. Step 4 is the owner's.
- [ ] **VQ589** — A move offers again the cast it ended (D871 §8). Verify: on staging, the admin
  hosting on a laptop, a second device of the admin's own: 1. Cast from the laptop's Chrome to a
  Chromecast (Chrome's own Cast), so that the move ends it, then press Move here on a second device
  running Chrome. Report whether its session sheet's Watching with shows "Cast to ‹the Chromecast's
  name› again", whether one press opens Chrome's picker, and whether, picking that Chromecast, the
  film plays there from where the cast stood. 2. As 1, the second device Firefox on Android. Report
  whether it offers no cast again. 3. Cast from Safari on a Mac or an iPhone by AirPlay, then Move
  here on another Apple device in Safari. Report whether it shows "Cast to AirPlay again" and whether
  its press opens AirPlay's picker. (`internal/core/together/casting_word.go`,
  `web/apps/web/src/casting-made-here.ts`, `web/apps/web/src/together-cast-back.ts`)
- [ ] **VQ590** — A person's devices with a film open are listed in the pill's sheet, and any is
  taken over (D872). Verify: on staging, signed in as admin on the Mac's Chrome and the phone:
  1. On the Mac, play a film on its own screen. On the phone, open the pill's sheet. Report whether
  Playing lists the Mac with the film's poster, title and times, and whether pressing it shows
  the film, Playing or Paused, "Its own screen" and Last seen. 2. Press Take over. Report whether the
  phone plays the film from where the Mac stood, and whether the Mac pauses, goes home, and says the
  phone took over its film, with OK and Take back. 3. Press Take back on the Mac. Report whether the
  Mac plays it on from where the phone stood and the phone goes home saying so. 4. On the Mac, cast
  the film to the Chromecast with Chrome's Cast; on the phone in Chrome, open the sheet. Report
  whether the row reads "‹the Mac› on ‹the Chromecast›", and whether Take over opens Chrome's
  picker, and picking that Chromecast plays the film there from where it stood. 5. As 4, the phone in
  Firefox. Report whether Take over warns that this device can't reach the Chromecast, with Cancel
  and Play here instead, and whether Play here instead plays it on the phone and the Chromecast
  stops. (`internal/core/api/local_devices.go`, `web/apps/web/src/session-playing.tsx`,
  `web/apps/web/src/take-over.ts`, `web/apps/web/src/together-own-let-go.ts`)
  **Walked 2026-12-27** by the lead (staging, lead-tests on a desktop Chromium as the Mac and the
  Pixel's real Chrome as the phone, the Chromecast, and the lead's Fire TV stick in Silk): steps 1–3
  passed. Step 5 passed after "fix(together): a device whose cast is taken over goes home and says
  which device took it", with the Pixel casting to the Chromecast and a desktop Chromium, which
  cannot reach it, standing in for Firefox. It warned "This device can't reach Attic TV…" with
  Cancel and Play here instead. Play here instead played the film there and the Chromecast stopped.
  The Pixel went home saying which device took over, and its Take back worked. A take over of a
  cast to the Fire TV also passed. The row read "Chrome on Android on Silk on Fire TV". After Take
  over, the stick played on uninterrupted. The Mac became the cast's remote at the stick's place,
  and the Pixel went home saying "Chrome on Mac took over your film". Fixed on the way: "fix(web): the
  device taken over says so on the home page, its dialog kept as the bar is drawn", "fix(web): the
  taken-over dialog opens once home, after the player's held entry is stepped off" and "fix(together): a
  film taken over resumes where it stood at the move, not as its list was read". Step 4 needs a second
  real Chrome with Cast: the owner's.
  Steps 4 and 5 are replaced by VQ591: a Google Cast cast now follows a take over, and one that
  cannot follow plays on the device that took over, not in Chrome's picker (D871 §6, D873 §2).
- [ ] **VQ591** — A film taken over from a Google Cast cast follows it where it can, and otherwise
  plays on the device that took over, the cast offered again (D871 §6, D873 §2). Verify: on staging,
  signed in as one account on a desktop Chrome and the phone's Chrome, both on the Chromecast's
  network. 1. On the desktop, cast a film to the Chromecast with Chrome's Cast. On the phone, open the
  pill's sheet and press the desktop's row, which reads "‹desktop› on ‹the Chromecast›". Press Take
  over. Report whether the Chromecast plays on without a break, whether the phone's Play page is its
  remote, and whether the desktop goes home saying the phone took over its film. 2. Close the
  desktop's tab. Report whether the Chromecast still plays and the phone still controls it. 3. As 1,
  but with the phone off the Chromecast's network (on mobile data). Report whether Take over plays the
  film on the phone from where it stood, whether the Chromecast stops, and whether the Play page
  offers "Cast to ‹the Chromecast› again". (`internal/core/live/registry_follow.go`,
  `internal/core/api/local_devices.go`, `web/apps/web/src/google-cast.ts`,
  `web/apps/web/src/take-over.ts`)
- [ ] **VQ592** — Take over lists only the devices on the asking device's network, and Take back
  is offered only while the two share one (D874 §1, §8, §9). Verify: on staging, signed in as one
  account on a desktop Chrome on the home Wi-Fi and the phone's Chrome. 1. Play a film on the desktop.
  On the phone, on the same Wi-Fi, open the pill's sheet: report whether the desktop's row is listed.
  2. Turn the phone's Wi-Fi off, on mobile data, and open the sheet again: report whether the
  desktop's row is gone. 3. Back on Wi-Fi, take the film over on the phone; then turn the phone's
  Wi-Fi off. On the desktop, report whether the taken-over dialog says the phone took over, with OK
  alone and no Take back. (`internal/core/api/device_networks.go`,
  `internal/core/api/local_devices.go`, `web/apps/web/src/session-sheet.tsx`)
- [ ] **VQ593** — Where the device taking over and the one taken from both cast, the dialog offers
  "Continue on" each receiver (D874 §7). Verify: on staging, signed in as one account on a desktop
  Chrome and a second desktop or laptop Chrome, both on the home Wi-Fi with two Chromecasts. 1. Cast
  a film from each to a different Chromecast. 2. On the second, open the sheet and press the first's
  row: report whether the dialog shows two buttons, "Continue on ‹the first's Chromecast›" and
  "Continue on ‹the second's Chromecast›", and no Take over. 3. Press the first's: report whether
  that Chromecast plays on, the second's stops, and the second's Play page is its remote. 4. Repeat,
  pressing the second's own: report whether the film plays on the second's Chromecast from where it
  stood, and the first's stops. (`internal/core/api/together_join.go`,
  `web/apps/web/src/take-over.ts`)
- [ ] **VQ594** — A signed-in guest's seat is listed on their other device and taken over there
  (D872 §6). Verify: on staging, you host a Watch Together session on a desktop; your partner,
  signed in, joins on their laptop by your invite. 1. On your partner's phone, signed in as them, on
  the same Wi-Fi, open the sheet: report whether the laptop's row is listed under Playing. 2. Press it
  and Take over: report whether the phone joins the session where it plays, the laptop leaves it, and
  you, the host, see one seat for your partner throughout. (`internal/core/together/own_playing.go`,
  `web/apps/web/src/take-over.ts`)
- [ ] **VQ595** — A Chromecast picked but not reached is named (D875 §14). Verify: on staging, in
  Chrome on a desktop, unplug the Chromecast's power after it shows in Chrome's cast list, then pick
  it there at once. Report the words shown: they should read "Couldn't reach" and the Chromecast's
  name; "Couldn't reach the Chromecast." means Chrome did not name the device as it began, and the
  name should be taken from elsewhere. (`web/apps/web/src/cast-sdk.ts`,
  `web/apps/web/src/cast-version-stop.ts`)
- [ ] **VQ596** — While a device plays on AirPlay, Local devices offers AirPlay controls alone (D875
  §3.1). Verify: on staging, signed in on an iPhone in Safari and on a desktop, both on the home
  Wi-Fi with an Apple TV. 1. On the iPhone, play a film and send it to the Apple TV from the player's
  AirPlay button. 2. Open the pill's sheet: report whether this device's row offers AirPlay controls
  alone, and whether Find Chromecast… and Find AirPlay… are gone. 3. Press AirPlay controls: report
  whether the sheet closes and AirPlay's own picker opens. 4. Press the desktop's row: report whether
  its details say "Bring the film back here first." and offer AirPlay controls alone. 5. Repeat
  step 2 with AirPlay started from Control Center instead. (`web/apps/web/src/local-devices-list.tsx`,
  `web/apps/web/src/local-device-details.tsx`)
- [ ] **VQ597** — Take over cast keeps the receiver playing without a break (D875 §4). Verify: on
  staging, signed in as one account on a desktop Chrome and a phone, both on the home Wi-Fi with a
  Chromecast and a television with Orpheum open. 1. From the desktop, cast a film to the television.
  2. On the phone, open the sheet, press the desktop's row and Take over cast: report whether the
  television plays on with no pause or restart, whether the phone becomes its remote, and whether the
  desktop goes home saying the phone took over. 3. Repeat with the Chromecast in place of the
  television. (`web/apps/web/src/local-device-presses.ts`, `internal/core/api/local_devices.go`)
- [ ] **VQ598** — Move here of the device casting to this one keeps the film on this screen (D875
  §3.2). Verify: on staging, signed in as one account on a laptop and a television with Orpheum open,
  both on the home Wi-Fi. 1. From the laptop, cast a film to the television and press Use there.
  2. On the television, open the sheet, pick the laptop's row and press Move here: report whether the
  film carries on on the television from where it was, controlled there, with no trip home first
  (losing the cast sends a receiver home, which could race the Play page Move here opens), and
  whether the laptop has the film back paused. Repeat three times. (`web/apps/web/src/local-device-presses.ts`,
  `web/apps/web/src/cast-receiving-mark.ts`)
- [x] **VQ620** — *Done 2026-12-28: run on the owner's devices; the check was not built and the trial removed (same-network.md §3.7).* The browser check's bare trial (same-network.md §3.7, D875 §18). Verify: on staging,
  open `/this-device/local-check-trial` on two or more devices signed in as one person, press Check
  on one, then again with the microphone allowed, through the cases §3.7 lists. Each device shows
  "connected in … ms" or "no answer"; the core logs each side's result as event `localCheckTrial`,
  from which the lead records what each browser does and chooses. (`web/apps/web/src/local-check-trial.tsx`,
  `web/apps/web/src/local-check-trial-run.ts`, `internal/core/api/local_check_trial.go`)
- [x] **VQ621** — *Done 2026-12-28: walked by the lead on staging, an iPhone casting to desktop Chrome and a Pixel to the Fire TV stick, each waiting for its OK.* A receiver whose cast waited for its OK starts where the sender's film stands, not where its page began (D375 §2, D377 §4): its join seek runs as its video loads, which no unit test shows a browser taking. Verify: on staging, signed in as one account on a phone and a television with Orpheum open, both on the home Wi-Fi. 1. On the phone, play a film for a minute. 2. Cast it to the television and wait 30 s before pressing OK there. 3. Report whether the television starts within a few seconds of where the phone's film stood when OK was pressed, with no jump back a moment later. (`web/packages/sdk/src/together-leader.ts`)
- [ ] **VQ622**: on a Fire TV, the file picker's search field takes what Silk's keyboard types, and Back closes the keyboard before it leaves the search (file-picker.md §6). Only a device shows Silk's keyboard. Verify: on staging, on the Fire TV stick, signed in as an admin. 1. Open Settings, then a library's Add a folder. 2. Press the magnifier beside the path and type two letters of a folder's name with the on-screen keyboard. 3. Press Done, and report whether the list shows only folders whose names match. 4. Press Back once and report whether only the keyboard closes. 5. Press Back again and report whether the search ends with focus on the magnifier. (`web/apps/web/src/file-picker-search-view.tsx`)
- [ ] **VQ623**: on a television, Browse's path field, ‹ and search are reached and left with the remote alone (file-picker.md §12). Only a device's remote shows it. Verify: on staging, on the Fire TV stick, signed in as lead-tests. 1. Open a library's Folders and press Up from the first row: report whether focus reaches the path field. 2. Press Left: report whether focus reaches ‹. 3. Press the magnifier, type two letters of a nested folder's name and open a match: report whether that folder opens. 4. Search again and press Back: report whether the first Back ends the search and the next goes up one folder. (`web/apps/web/src/library-folders-view.tsx`)
- [ ] **VQ624**: on a phone, a path typed in Browse opens its folder, and the keyboard leaves the rows in sight (file-picker.md §12). Verify: on staging, on the Pixel, signed in as lead-tests. 1. Open a library's Folders and press the path. 2. Type a folder's path from the library's top and press Go on the keyboard: report whether that folder opens. 3. Report whether the keyboard, while open, hid the rows. (`web/apps/web/src/library-folders-view.tsx`)
- [ ] **VQ625**: on a wide screen, Browse's side panel shows the details of the video focus rests on (file-picker.md §12). Verify: on staging, in desktop Chrome at 1920 px wide, signed in as lead-tests. 1. Open a library's Folders and open a folder holding videos. 2. Move focus with the arrow keys onto a video's row: report whether the side panel shows that video's details and follows focus to the next row. (`web/apps/web/src/library-folders-view.tsx`)
- [ ] **VQ626**: a restore from the web, walked on a phone and with a TV remote (file-picker.md §9.1-§9.3). Only a device shows the keyboard over the question, and a remote's Back and OK in it. Verify: on staging, signed in as admin, after **Back up now** in Updates and backups. 1. On the Pixel, press **Restore a backup…**, choose the newest backup and press **Use this backup**: report whether "Reading the backup…" shows, and whether the question opens with focus on Cancel and no keyboard risen. 2. Press "Your own password": report whether the keyboard leaves the field and **Restore** in sight. 3. Type a wrong password and press Go on the keyboard: report whether "That isn't your password." shows at the field, the question kept. 4. Type the right one and press Go: report whether the wait page says the backup is restored. 5. On the Fire TV stick, open the question again and press Back: report whether it closes to the picker. 6. Open it again, move to **Restore** with the remote, type the password and press OK twice quickly: report whether one restore alone was asked, and whether Back did nothing while it was busy. (`web/apps/web/src/restore-question.tsx`)
- [ ] **VQ627**: what a password manager offers on a restore's two passwords (file-picker.md §9.1). Only a real manager shows it. Verify: on staging, signed in as admin, with a backup whose keys are sealed by the backups password, in desktop Chrome with its password manager holding admin's password, then on the iPhone with iCloud Keychain. 1. Open the question for that backup: report whether the manager offers admin's saved password on "Your own password". 2. Report whether it offers anything on "Backups password", and whether, after Cancel, it asks to save either. (`web/apps/web/src/restore-question.tsx`)
- [ ] **VQ628**: a new server restored from a backup on a phone, its setup code typed (file-picker.md §9.4, D864 §4). Only a device shows the keyboard over the setup page and the question, and a real restart of a server with no admin. Verify: a staging server reset to need setting up, with a backup of staging in its backups folder, on the Pixel. 1. Open the server's address (not the printed link), type a wrong setup code and press **Restore from a backup…**: report whether "That setup code is wrong" shows at the code's field, with no picker. 2. Type the right code and press it again: report whether the picker opens on the backups folder, and the keyboard has closed. 3. Choose the backup and press **Use this backup**: report whether the question asks no own password. 4. Press **Restore**: report whether the wait page says the backup is restored, and whether **Sign in** then signs in as the backup's admin. (`web/apps/web/src/set-up.tsx`)
- [ ] **VQ629**: the file picker's layout around a page's note, its **Use** spinner and its evidence panel (file-picker.md §6, §9.1). Only a screen shows a stylesheet's layout. Verify: on staging, in desktop Chrome at 1920 px wide and on the Pixel, signed in as admin. 1. Open **Updates and backups**, press **Restore from a backup…** and open the backups folder: report whether the note above the rows sits beside the rows, not over them, and the rows still scroll. 2. Choose a backup and press **Use this backup**: report whether the spinner sits inside the button, the label not shifting. 3. In **Libraries**, add a folder and open a folder that holds videos: report whether the evidence panel's lines sit beside the rows on the wide screen and below them on the Pixel, and whether a folder that cannot be used says why in its row. (`web/apps/web/src/file-picker.css`)
- [ ] **VQ630**: the restore's picker browses past the backups folder (D888). Only a real install shows what its process may read. Verify: on staging, signed in as admin, in desktop Chrome. 1. Open **Updates and backups**, press **Restore from a backup…**: report whether it opens in the backups folder. 2. Press **Up** until the root: report whether each folder lists, and a folder the server may not read says so. 3. Copy a backup to another folder the server can read (`/tmp` in the container), open it by the path field and choose it: report whether **Use this backup** is enabled for it and not for a file of another ending, and whether the check then asks "Restore this backup?". Press **Cancel**. (`web/apps/web/src/restore-flow.ts`, `internal/core/instancedir/restore_browse.go`)
- [ ] **VQ631**: a page's WebRTC connection restarts its ICE when the Mac's address changes under it, its requests carrying on (idiosyncrasies.md, "macOS's temporary IPv6 address renewed on a Wi-Fi rejoin"). Only a real network change shows the browser's states and gathering. Verify: on staging, on the Mac in Chrome, then in Firefox, over WebRTC, signed in as lead-tests. 1. Start a film playing and open Browse in another tab. 2. Turn the Mac's Wi-Fi off and on again within 5 s. 3. Report whether the film plays on within a few seconds without a reload, whether Browse's posters load, and whether the core's log shows `rtcICERestarted` and no new connection for that page (Firefox: or one `its ICE restart` gone and a new connection). (`web/packages/sdk/src/rtc-restart.ts`, `internal/core/rtcapi/restart.go`)
- [ ] **VQ640**: a Play page whose playback start goes unanswered, on a computer (the owner's Chrome, 2026-12-31). Only a real browser over a real connection shows a start that never answers, and the window's stand-in over the page. Verify: on staging, signed in as admin, in desktop Chrome on the Mac, a film played and stopped earlier so the bar holds it. 1. In DevTools' Network panel, set the throttling to Offline once the page has loaded, then open another film's Play page: report whether the bar shows the new film and its ‹, with no × and not the film before. 2. Wait ten seconds: report whether the page says "The server has not answered yet." with **Try again**. 3. Press the bar's ‹: report whether the film's page opens at once. 4. Open the Play page again, set throttling back to No throttling and press **Try again**: report whether the film starts. 5. From a playing film, set Offline and press **Next**: report whether the black stage gives way within three seconds to the page with its ways out. (`web/apps/web/src/play-opening-note.tsx`, `web/apps/web/src/now-playing-bar.tsx`, `web/apps/web/src/window-held.ts`)
- [x] **VQ641** — *Done 2026-12-31: walked by the owner on staging; its log held two `problemReportOpened` lines, then the report, and a `volumeChanged` line with `cause` `player`. The owner's one finding, that Send held the page while the server took 3.2 s, became D900.* Opening Report a problem marks the moment, and the sound's events in the log (D898, D899). Only a real browser over a real connection says whether the mark reaches the server before the report is sent or cancelled, and only a real browser's decoder says whether the sound's events fire. Verify: on staging, signed in as admin, in desktop Chrome on the Mac. 1. Play a film, open ⚙ and choose Report a problem, then cancel the report without sending it: report whether the server's log then holds one `problemReportOpened` line at that position with the player's last minute in `recentEvents`. 2. Open it again and send it: report whether a second `problemReportOpened` line comes as well as the report. 3. Mute with the button, then press the arrow-up key, then change the volume in the Mac's own controls: report whether the log holds three `volumeChanged` lines with `cause` `control`, `keyboard` and `browser`. 4. Scrub forward a minute and quickly back: report any `soundHole` or `soundWentQuiet` lines, and whether the sound played on through. (`web/apps/web/src/reported-playback.ts`, `web/packages/player/src/sound-report.ts`, `internal/core/api/report.go`)
- [x] **VQ642** — *Done 2026-12-31: walked by the owner on staging, on the Chromecast with film 215 and the boost: "all seems to be working now", the switches clean and the boost kept across a track with none. Step 4, Watch Together, was not reported on its own.* Another audio track chosen on a Chromecast is heard at once and clean (idiosyncrasies.md, "A Chromecast plays on the old audio track after a switch"). Only the device's decoder shows what it plays after a switch. Verify: on staging, signed in as admin, cast a film with two audio tracks to the Chromecast from desktop Chrome on the Mac. 1. Choose the other language from the cast's Sound menu: report whether, after a brief wait, the new language is heard clean, with no distortion and no return of the old one. 2. Switch back and forth five times, a few seconds apart: report each switch that was late, distorted or played the old language again. 3. Turn the dialogue boost on and off: report whether it switches without a pause. 4. Start Watch Together with the cast as a member and switch the language on the cast: report whether any other device in the group jumped or paused. (`web/packages/player/src/sound-switch-seek.ts`, `web/apps/cast-receiver/src/sound-panel.ts`)
- [x] **VQ643** — *Done 2026-12-31: walked by the owner on staging, on the Chromecast in Watch Together: "It worked as expected this time".* A Chromecast that leads Watch Together keeps the lead, and its remote its menus, while its person switches its audio track again and again (D906). Only the device shows how long its refill takes after each switch. Verify: on staging, signed in as admin, cast a film with two audio tracks to the Chromecast from desktop Chrome on the Mac and start Watch Together with a second account on another device. 1. Switch the language from the cast's Sound menu as fast as the menu lets you, ten times: report whether the volume, subtitle and settings buttons ever went. 2. Report whether the other device jumped, paused or took over at any point. 3. Report whether the last language chosen is the one heard within a few seconds. (`internal/core/together/leader.go`, `web/packages/sdk/src/together-follow.ts`)
- [ ] **VQ644** — On Chrome on an NVIDIA Shield, the Play page's full screen hides Chrome's address bar again, as it did on v0.9.0 (idiosyncrasies.md, "Chrome on Android TV has a window the screen's size, its address bar within"). The fix is inferred from the code and the beta tester's photographs; only the Shield shows it. v0.15.1's first fix failed (A159): the second judges by the pointer, a remote being no mouse. Before step 1, file a problem report from the Play page, which gives the Shield's screen, window and user agent. Verify: the beta tester, on production once the fix is released, in Chrome on the Shield. 1. Open any film and press the full-screen button (bottom right): report whether the address bar goes, the film filling the whole screen. 2. Press the button again: report whether the page comes back with the bar. 3. Go full screen again and press the remote's Back once: report where it took you. (`web/apps/web/src/input-mode.ts`)
- [ ] **VQ645** — On Chrome sideloaded onto an NVIDIA Shield, which asks for desktop sites, the page takes the Shield for a television and its remote's arrows move the focus (D912; idiosyncrasies.md, "Chrome sideloaded onto an NVIDIA Shield asks for desktop sites"). Inferred from how Chrome asks for desktop sites; only the Shield shows it. Verify: the beta tester, on production once the fix is released, in Chrome on the Shield. 1. Open the home page and press the remote's arrows: report whether a ring of focus moves from poster to poster. 2. Press the remote's centre button on a poster: report whether its page opens. 3. On the Play page, press the arrows: report whether the player's controls show and the focus moves among them. (`web/apps/web/src/input-mode.ts`, `web/apps/web/src/input-pad-poll.ts`)
- [ ] **VQ646** — No bar is drawn on a Play page, and the player carries its way back, the film named, the pill and Talk instead; the idle bar is the pill alone (D913). Verify: the lead, on staging once deployed, in Playwright's Chromium and on the Pixel; the owner judges the look. 1. On a computer, in a window, play a film: report whether the overlay shows ‹ with the film's name and the pill, and no bar stands under the page. 2. Leave the film for the home page: report whether the bar is gone, or the pill alone. 3. On the Pixel held upright, play a film: report whether the panel's top shows ‹ with the film's name and the pill. 4. Cast to the Chromecast from the Pixel and open the remote, upright and on its side: report whether each shows ‹, the pill and, in a session, Talk. (`web/apps/web/src/player-overlay.tsx`, `web/apps/web/src/phone-player.tsx`, `web/apps/web/src/app-shell.tsx`)
- [ ] **VQ647** — The Audio & subtitles button's icon is a speech bubble with two lines cut out of it, in place of the screen with lines of words (the owner, 2027-01-01, design A2b). Only a screen at its distance shows whether the lines read. Verify: the owner, on staging once deployed, on a television. 1. Play a film and show the controls: report whether the button beside Sound shows the bubble, its two lines clear, with the button not focused. 2. Move the focus to it: report whether the bubble and its lines are still clear on the focused button. 3. Cast to the television and open the remote on a computer: report whether its row shows the same bubble. (`web/apps/web/src/player-icons.tsx`)
- [x] **VQ648** — The cast remote offers Find subtitles in Audio & subtitles for any film cast, no longer waiting for the receiver to say what it shows (the owner, 2027-01-01: casting from Chrome on a Mac to a Chromecast, Find subtitles went away). Only a Chromecast shows when its report arrives. Verify: the owner, on staging once deployed, from Chrome on a computer. 1. Cast a film to the Chromecast: report whether Audio & subtitles shows Find subtitles… while it loads and once it plays. 2. Find and fetch a subtitle there: report whether the Chromecast shows it. Find subtitles… showed (the owner, 2027-01-01: "It shows now"); a fetched subtitle showed nothing, VQ649's. (`web/apps/web/src/cast-remote-choices.tsx`)
- [x] **VQ649** — A Chromecast told a subtitle was fetched on its cast's remote asks for its film again where it stands, and shows the fetched subtitle, the fetch having chosen it (the owner, 2027-01-01: a subtitle fetched over a Chromecast's film showed nothing; the receiver had ignored the fetch until its next film). Only a Chromecast shows the restart and the subtitle. Verify: the owner, on staging once deployed, from Chrome on a computer. 1. Cast a film to the Chromecast and let it play. 2. In Audio & subtitles, Find and fetch a subtitle: report whether the film resumes within a few seconds where it was, and the subtitle shows on the television. 3. Open Audio & subtitles again: report whether the fetched subtitle is listed and chosen. **Verified 2027-01-01** by the owner on staging: "OK that worked." (`web/apps/cast-receiver/src/picture-panel.ts`, `device.ts`)
- [ ] **VQ650** — Install Orpheum web app on Android's Chrome, by the browser's `beforeinstallprompt` offer (install-beyond-chrome-2027-01-01.md §5). Only a real Chrome judges the page installable and shows its prompt. Verify: the lead, on staging once deployed, in Chrome on the Pixel 3a, the client not installed (remove it first if it is). 1. Open the home page: report whether Chrome shows its own install bar at the bottom on arrival (it should not). 2. Press somewhere on the page, wait 30 seconds, then open Manage → This device: report whether **Install Orpheum web app** stands under the name with its line. If it never shows, read in DevTools' console whether `beforeinstallprompt` fired, and whether Application → Manifest lists an installability error (a service worker is the suspect, §2). 3. Press it: report whether Chrome's install prompt shows; dismiss it and report whether the button goes and the page says nothing. 4. Reload, wait, press it again and install: report whether the app's icon lands on the home screen, opens in its own window, and its This device shows no button. 5. The owner, on the S23 in Samsung Internet, steps 2 to 4 if the owner wishes. (`web/apps/web/src/install-offer.ts`, `web/apps/web/src/app-install.ts`, `web/apps/web/src/main.tsx`)
- [ ] **VQ652** — On the owner's ThinkPad (Linux Mint, Firefox), open the film page on staging, play a film and leave the keyboard and mouse alone past the screen's dim time. Passes if the screen does not dim or lock. If it does: open `about:support` and report the Firefox version (a wake lock needs 126 or newer), then start Firefox as `MOZ_LOG="LinuxWakeLock:5" firefox` and send the log, which shows whether the inhibit reached the desktop. Also report whether the desktop is MATE (see the MATE entry in `idiosyncrasies.md`). (`web/packages/player/src/wake.ts`)
