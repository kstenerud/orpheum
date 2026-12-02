> **ABOUTME:** The build plan for the Mac install: one signed app, a Swift menu-bar program
> around the server, run by launchd, upgrading itself.

# The Mac app

- **Status:** BUILDING, from step 1. Decided in [D601](../../decisions/working-notes.md), on
  [D600](../../decisions/working-notes.md).
- **Research:**
  [mac-hardware-encoding-2026-11-30.md](../research/mac-hardware-encoding-2026-11-30.md) (the
  trial on the M4),
  [mac-install-and-native-feel-2026-11-30.md](../research/mac-install-and-native-feel-2026-11-30.md)
  (how others install, and the plan this one builds).

## What a person meets

1. **Install.** Download `Orpheum.dmg` from the release, drag Orpheum to Applications, open it.
2. **First run.** A menu-bar icon appears and one window asks one thing: *Start Orpheum when
   this Mac starts?* Yes registers the server with launchd. The browser then opens at the
   server's own first-run page, where the admin and the folders are set as on any other install.
3. **Use.** The icon says running, starting, stopped or a problem. Its menu: Open Orpheum,
   Restart the server, Check for updates, the version, Quit. Quit closes the icon, not the
   server.
4. **Upgrade.** Checked daily, installed at a moment when nothing plays, with no password.
5. **Remove.** The menu's Remove Orpheum unregisters the server and says where the data is; the
   app then goes to the Bin as any app does.

## The pieces

| Piece | Where | What |
| --- | --- | --- |
| The server | `cmd/orpheum`, built for darwin/arm64 | core and node in one process tree, as the trial ran it |
| FFmpeg | the patched build, for macOS | VideoToolbox encoders; confined by a `sandbox-exec` profile |
| The menu-bar program | `mac/` (Swift, SwiftPM) | registers, shows, opens, restarts, keeps awake |
| The launchd job | `mac/`, a plist inside the app | runs the server as the person who installed it |
| The bundle | a script in `mac/` | lays out `Orpheum.app`, signs it, makes the disk image |

The menu-bar program knows the server only by what any client can: its address, its health
answer and its version. It reads no database and holds no secret. What the server lacks for it
(whether something plays or scans, for the quiet moment and for keeping the Mac awake) is added
to the server's own interface, not read around it.

## Steps

Each ends with something a person can run on the M4. A step that an unknown could change names
its test first.

1. **The menu-bar program, by hand.** A SwiftPM package in `mac/` that builds with the command
   line tools alone: the icon, the server's state from its health answer, Open, Quit. Run
   beside a server started by hand. *Test first:* none. **Built** (2026-12-01): `swift build`
   and its 22 tests pass on the M4, and the program starts and stays up; it also shows the
   server's version, and looks for the server at `127.0.0.1:8441` unless
   `ORPHEUM_MENU_ADDRESS` names another address. Left: the menu looked at by a person signed
   in at the Mac, and the owner's word on the port.
2. **The server as a launchd job of the person.** The plist, registered with `SMAppService`
   from the app; Restart; the state when the job is not registered. An ad hoc signed bundle on
   the M4. *Test first:* VideoToolbox from a job with nobody signed in (D601 §5): a job in the
   person's own launchd domain, one encode, the person signed out. **Half run** (the M4,
   2026-12-01): 30 s after the owner logged out, with no user at the console, a detached
   process of another user encoded H.264, HEVC and 10-bit HEVC with VideoToolbox, decoded HEVC
   with it into an encode, and encoded with software fallback forbidden: all five passed, the
   files the same sizes as with the owner signed in. So VideoToolbox needs no session at the
   screen. Not run: the same from a launchd job. launchd refused every job loaded into that
   user's domain from an ssh session (`Bootstrap failed: 5`, a bare `sleep` too), the reason
   unread without an admin. Two things it showed besides: the round set for two minutes later
   ran only once the owner was back, its `sleep` stretched from 120 s to over four minutes,
   so the Mac most likely slept at the login window (step 5 must hold it awake there too); and
   the Mac's Tailscale, the App Store variant, is gone while nobody is signed in, "VPN on
   demand" or not. **Run from launchd** (the M4 at its login window, nobody signed in,
   2026-12-01): launchd's own log gave the refusal's reason, `134: Service cannot load in
   requested session`: a plist with no `LimitLoadToSessionType` asks for the session at the
   screen (Aqua), and a signed-out person's domain has only the Background one. With
   `LimitLoadToSessionType` `Background` the job loaded, as the non-admin person and with no
   admin, and its five VideoToolbox runs passed three times over 50 minutes, the files the
   same sizes again. The Mac does sleep at the login window, on power: a heartbeat every 10 s
   stopped for 935 s within the first 25 minutes; under `caffeinate -i -s` it missed none in
   25 minutes, and the Mac slept again 75 s after the job ended. So a job of the person can
   serve with nobody signed in, held awake by an assertion of its own. Still open before this
   step is built: whether `SMAppService` registers an agent into that session type, and
   whether such a job starts after a restart before anyone has signed in (a person's domain
   exists then only if something made it; ssh did here). Both need the Mac in hand.
3. **Folders and permissions.** What the job reads without a prompt nobody can answer: an
   external disk, a network share, a disk that mounts after the job starts; the app names the
   permission wanted and opens its pane. *Test first:* each of the three, on the M4.
4. **FFmpeg inside the app.** The patched build for macOS with the libraries the Linux image
   has, signed in the bundle, under the confinement the trial found.
5. **Awake while in use.** The server says whether anything plays or scans; the app holds a
   power assertion while it does, and says so once if the Mac is set to sleep.
6. **The release.** darwin/arm64 in the release's build; the bundle signed with the Developer
   ID and notarized in the ceremony; the disk image published with its signature.
7. **Upgrades.** The feed, signed with its own key; the swap of an app whose job runs, by a
   person who is not an admin. *Test first:* that swap on the M4. The updater is asked of the
   owner here (D601 §4).
8. **The guide.** Install, upgrade and remove on a Mac, beside the other routes'.

## Open, for the owner when reached

Both are put for approval, each with a recommendation, in
[proposals-2026-12-02.md](proposals-2026-12-02.md) parts A and B.

- **Proposed, awaiting the owner: the server is a launchd daemon run as the person, not an agent
  of the person** (amending D601's "as the installing person" in how, not in who). An agent
  registered with `SMAppService.agent` lives in the person's signed-in session and ends when
  they log out, so a Mac at its login window, or restarted and not yet signed in to, would
  serve nothing. `SMAppService.daemon` registers a job launchd starts at boot, with `UserName`
  naming the person so it still owns its files as them; it costs one approval by an admin, in
  System Settings' Login Items, at install. Measured so far: VideoToolbox works with nobody at
  the console, and a job of the person in the Background session runs there too once the
  domain exists (step 2), so the daemon is needed only if nothing makes that domain after a
  restart. Not yet known, and tested on the M4 before this is built: which folders
  such a daemon reads without a prompt (step 3), and that the Mac stays awake for it at the
  login window (step 5). The alternative keeps the agent and says in the guide that Orpheum
  runs only while its person is signed in, with automatic login suggested for a Mac kept as a
  server.

- **Tests of the Swift code** run only on a Mac, which no gate has: a Mac runner in CI, or the
  M4 by hand until the beta. A missing capability must fail, not skip
  ([D190](../../decisions/working-notes.md)), so `make check` cannot quietly leave them out.

Answered ([D602](../../decisions/working-notes.md)): the updater is Sparkle, `mac/` is
AGPL-3.0-or-later, and the menu looks for the server at `127.0.0.1:8441`.

## What others' repositories show (read 2026-12-01)

Read from shallow clones of Jellyfin's Mac wrapper, Syncthing's Mac app, Ollama, Stremio's
service, Sonarr, Tailscale's daemon installer and `kardianos/service`. Plex and Emby are closed.

- **None runs its server as a launchd job of its own.** Jellyfin, Syncthing, Ollama and Stremio
  start the server as a child of the menu-bar app and end it when the app quits; start at login
  starts the app. Nothing of theirs serves with nobody signed in. The only ones that do are
  root daemons installed by an admin (Tailscale's `tailscaled`; `kardianos/service`'s default).
  So this plan's job has no precedent among them, and the M4's runs (step 2) are its evidence.
- **Ollama registers with `SMAppService.agent`**, a plist inside the bundle naming its program
  with `BundleProgram`, session type `Aqua`; it leaves a person's refusal alone and removes its
  older login item. Its job starts the app, not a server. No repository uses the Background
  session type or `SMAppService.daemon`.
- **None holds a power assertion.**
- **Signing:** each nested binary signed on its own with the hardened runtime, then the app,
  notarized, stapled, then the disk image signed, notarized and stapled (Ollama's script;
  Syncthing's CI with a keychain made for the run). The Go ones carry no entitlements; all run
  with the App Sandbox off.
- **Updates:** Syncthing uses Sparkle, its feed unsigned; Ollama has its own, and swaps the
  bundle under the running server, which its code marks as not yet right. Sparkle's own
  documentation: no admin is needed where the person can write the app. Nobody shows the swap
  of an app whose launchd job runs.

What it leaves for this plan to settle, none decided: the job's keys (`KeepAlive` and how
Restart is done under launchd); who holds the power assertion when the app is not running (the
job must, if it serves with nobody signed in; step 5 names the app); what the app says when
something else holds the port; that Quit leaving the server running differs from all four, so
the menu must say so.
