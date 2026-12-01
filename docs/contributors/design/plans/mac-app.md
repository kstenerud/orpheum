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
   person's own launchd domain, one encode, the person signed out.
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

- **The updater** (step 7): Sparkle, as the research's liked ones use, or another.
- **Tests of the Swift code** run only on a Mac, which no gate has: a Mac runner in CI, or the
  M4 by hand until the beta. A missing capability must fail, not skip
  ([D190](../../decisions/working-notes.md)), so `make check` cannot quietly leave them out.
- **The licence of `mac/`**: the lead's reading is the server's, AGPL-3.0-or-later, the app
  being the server's own install and not a client.
