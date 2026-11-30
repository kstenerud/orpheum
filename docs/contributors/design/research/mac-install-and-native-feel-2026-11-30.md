> **ABOUTME:** Research for the Mac install the owner asked for: how other servers package, run
> and update on macOS and what their users say; whether an Intel Mac is worth supporting;
> whether plugins or extensions give a native feel; and a proposed plan. Read it before the Mac
> install (D600) or a client beyond the web one is designed. It proposes; it decides nothing.

# The Mac Install, Intel Macs, and Plugins for a Native Feel

- **Date:** 2026-11-30. The owner asked: *"do the research"* on *"how our competitors package
  their products on Mac, and what the user sentiment is for the strategies they choose"*; *"does
  it make sense to support Intel on Mac?"*; *"I want a plan for an easy to install, easy to use,
  easy to upgrade Mac setup"*; and *"would plugins / extensions work as a way to get a native app
  feel? What are the pros and cons?"*
- **Method:** three agents on the web (about 110 searches and fetches between them). The lead
  read two of the pages the plan leans on itself (Channels' install page; Apple's TN3179), marked
  **read** below. Everything else is as an agent reported it from the page linked, and a claim
  about what happened in 2026 is no better than its link. Reddit and Hacker News could not be
  fetched: the sentiment is from vendors' forums and issue trackers, which over-count the unhappy.
- **Beside it:** [mac-hardware-encoding-2026-11-30.md](mac-hardware-encoding-2026-11-30.md), the
  trial on the M4.

## 1. How others package for a Mac

| Product | Comes as | Runs as | Updates |
| --- | --- | --- | --- |
| Plex | an app in a zip; a Homebrew cask | a menu-bar app, opened at login; no start before login | in the app, asking an admin's password |
| Jellyfin | a disk image, dragged to Applications; a cask | a menu-bar app; start before login asked for since 2021 ([issue 44](https://github.com/jellyfin/jellyfin-server-macos/issues/44)) | by hand: stop, download, replace |
| Emby | an app | a login item | not documented |
| Channels DVR | an installer script | a per-user service; `--system` makes it one that starts at boot | not documented |
| Tailscale | a standalone app (the one it recommends), the App Store, or the open `tailscaled` ([its three kinds](https://tailscale.com/docs/concepts/macos-variants)) | only `tailscaled` runs before login | Sparkle, the App Store, or by hand |
| Syncthing (syncthing-macos) | a disk image, the server binary inside the app | a menu-bar app, a login item if wanted | Sparkle |
| Ollama | a disk image; a Homebrew formula | a login item made at install | downloads by itself, then "Restart to update" |
| Navidrome | a tarball | `service install` makes a system service | by hand |
| Immich | Docker alone | | |

**What their users say**, the commonest first:

1. **It does not start until someone signs in.** Channels' users
   ([one thread](https://community.getchannels.com/t/mac-run-server-without-logging-in/26508)),
   Tailscale's ([issue 987](https://github.com/tailscale/tailscale/issues/987), open six years),
   Jellyfin's (issue 44) and Plex's all ask for it. It is the complaint of the Mac mini in a
   cupboard: after a power cut the server is gone until someone finds a keyboard. The usual way
   round, signing a user in automatically, cannot be had with FileVault on.
2. **The Local Network permission asked again, or listed many times, after updates**: Channels
   as a per-user service, Syncthing from Homebrew. It comes of a signature that changes between
   builds.
3. **An update that needs an admin, or fails.** Plex's stops serving while its password prompt
   waits on a screen nobody is at; Ollama's fails for a user who is not an admin.
4. **Gatekeeper's refusal of an unsigned app** (Navidrome, Sonarr, Radarr). Since macOS 15 there
   is no Control-click way past it, and Homebrew stops taking unsigned casks.
5. **Sleep**, a disk not yet mounted at start, and a Mac with no display throttling its GPU
   (Jellyfin's documentation suggests a dummy plug).

**What they like:** a signed app dragged to Applications, an icon in the menu bar that says the
server runs and opens it in the browser, and an update that is one click or none (Syncthing,
Tailscale's standalone app, Ollama when its update works). Homebrew is the liked second route
among people who already use it.

**What Apple fixes for everyone:**

- Software given out outside the App Store must be signed with a Developer ID and notarized, or
  macOS refuses it. The program is 99 USD a year.
- **Local Network** (**read**:
  [TN3179](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy),
  revised 2026-10-06). macOS allows the local network without asking to "any daemon started by
  `launchd`", "any program running as root", and "command-line tools run from Terminal or over
  SSH, including any child processes they spawn"; the exception "doesn't apply to `launchd`
  agents". A helper's use counts as its app's. The permission follows the code signature, so
  Apple says to sign with an Apple-issued identity. Listening for connections needs no
  permission; connecting out to a local address does (the core to a node on another machine, the
  node to a network disk's server).
- An app can register a daemon of its own from inside its bundle (`SMAppService`, macOS 13 on);
  an admin approves it once. No installer package is needed for it.
- **The one that matters most** (**read**: [Channels' install page](https://getchannels.com/dvr-server/)):
  "the hardware transcoder is not available when running as a service". If VideoToolbox does not
  work in a daemon with nobody signed in, the two things this plan wants, hardware encoding and a
  start at boot, cannot both be had. The trial did not settle it: the encoder worked from an ssh
  session, which has no window server, but the owner was signed in at the screen then, and a
  non-admin could not make a daemon. **It is the first thing to test with an admin.**

## 2. An Intel Mac

- macOS 26 is the last to run on Intel; macOS 27, out since September 2026, is Apple silicon
  alone ([MacRumors](https://www.macrumors.com/2026/05/26/macos-27-will-mark-the-end-of-an-era/)).
  Security updates for 26 go on two or three years.
- About a tenth of Macs in Steam's survey are Intel, falling a point every two months. How many
  home servers are old Intel Macs nobody has counted; guides for them mostly install Linux.
- Homebrew builds nothing new for Intel since September 2026. GitHub's last Intel Mac runner
  ends about autumn 2027. Go still supports darwin/amd64.
- VideoToolbox on Intel is Quick Sync, or the T2 chip on 2018 to 2020 Macs: H.264 everywhere,
  HEVC from 2017's Macs, tone mapping slow, by Jellyfin's documentation. None of it could be
  tried: no Intel Mac is at hand.
- Channels and Emby still ship Intel builds. Whether Plex and Jellyfin do was not confirmed.
- An Intel Mac from before 2018 runs Debian without trouble, and the Linux install then gives it
  Quick Sync through VAAPI, which is tested. A T2 Mac needs a patched kernel
  ([t2linux](https://wiki.t2linux.org/state/)).

**Recommended: Apple silicon alone.** Intel would be a second FFmpeg build and a second hardware
path, on machines none of us has, for a platform every tool is leaving within a year. The
cheapest thing that could be offered later, if someone asks, is the server in software for
Intel, unsupported: the Go binary costs nothing; the FFmpeg build is the cost. An old Intel Mac
is pointed at Linux.

## 3. Plugins and extensions for a native feel

The question has four readings.

| Reading | Gives | Costs | Where |
| --- | --- | --- | --- |
| **A browser extension** | a local helper that opens mpv, IINA or VLC for what the browser cannot play; little else a page lacks | the helper is a second install; each store's review; every server has its own address, so wide permissions; Safari's needs an app around it | desktop browsers alone: not Chrome on Android, not a TV |
| **The web app, installed** (a manifest, Media Session, wake lock) | its own window and icon, media keys, nothing to review; iOS 26 opens any Home Screen site as an app | the browser's codecs still; iOS playback in the background is unreliable | desktop, phones; not TVs |
| **Being a plugin of someone else's app** (a Kodi add-on; an API Infuse or Swiftfin already speak) | a real native player on Apple TV and Kodi: every codec, HDR, passthrough | another project's API to chase, or a second interface in Python; Watch Together and the rest of ours are not there | Apple TV, Kodi boxes |
| **A thin native shell round the web app** (Jellyfin Desktop: Qt, mpv and the web interface; Jellyfin's Android app: a WebView and ExoPlayer) | a store listing, a native player under our own interface, the remote's keys | a bridge between page and player to maintain; a TV WebView's quirks; replaced when the React Native app comes | desktop, Android, Fire OS |

- **An extension is the weakest of the four.** What it adds is the hand-off to an outside
  player, and that needs no extension: mpv, IINA, VLC and Infuse register link schemes a page can
  open (`iina://weblink?url=…`, `vlc://…`, `infuse://…`). Jellyfin's users have written many
  such scripts, which says the wish is real.
- **The installed web app is nearly free** and takes nothing from the later React Native app.
- **A compatible API is the only one that reaches Apple TV without writing an app**, and the
  dearest. It is worth raising again only if Apple TV is wanted before the native app.
- **A shell conflicts with the React Native plan** (native-apps decided: web alone until the
  interface settles, then React Native), most on television, where Amazon's new Vega OS runs
  React Native itself.

**Recommended:** make the web app installable; consider "open in an outside player" links for a
file the browser cannot play; no extension, no shell.

## 4. A proposed plan for the Mac

For the owner to change or refuse. It needs D600's design first; this is its outline.

**Install.** One download from the release: a disk image holding **Orpheum.app**, signed with
the Developer ID and notarized, for Apple silicon, macOS 14 or later. Inside the app: the server
binary and the patched FFmpeg, signed with it. Drag to Applications, open.

**First run.** The app is a small menu-bar program (the one native piece: Swift, a few hundred
lines). It asks one thing, with the admin's password once: *start Orpheum when this Mac starts*.
Yes registers the server as a daemon from inside the app (`SMAppService`), run as the person who
installed it, not root. Then it opens the browser at the server's own first-run page, where
everything else already is. Folders are chosen there; where macOS wants a permission for one (an
external or network disk), the app says which and opens the right pane.

**Use.** The menu-bar icon shows running, stopped or a problem; Open Orpheum; Restart; Check for
updates; Quit. The server runs whether or not the icon does, and whether or not anyone is signed
in. The app keeps the Mac from sleeping while something plays or scans, and says so if the Mac
is set to sleep.

**Upgrade.** Sparkle, the updater the liked ones use: signed updates from the release feed,
checked daily, installed by itself at a quiet moment (nothing playing) unless the owner of the
Mac turns that off; the daemon is stopped, the app swapped, the daemon started, with no password
asked, the helper having been approved at install. One signature for every release, so no
permission is asked twice.

**What must be learnt first, in order,** each able to change the plan:

1. **Does VideoToolbox encode from a daemon with nobody signed in?** With an admin on the M4:
   one `launchd` daemon, one encode, after a restart, before signing in. If not, the fallback is
   a per-user agent with automatic sign-in, which gives up FileVault, and the plan says so on
   its first page.
2. Whether that daemon reads an external disk and a network share without a prompt nobody can
   answer, and what it does when the disk mounts after it starts.
3. The patched FFmpeg built for macOS with the libraries jellyfin's has, signed inside the app.
4. A confinement for FFmpeg on macOS (the trial's `sandbox-exec` profile worked; D600).
5. Sparkle replacing an app whose daemon runs, by a user who is not an admin.

**Not proposed:** the App Store (its sandbox cannot run the daemon or reach chosen disks
freely); Homebrew as the first route (a cask of the same signed app can follow at no cost); an
installer package; Intel.

**Cost to the owner:** the developer account; a Developer ID certificate, whose key joins the
release's signing ceremony and never enters the sandbox; Sparkle's own update key, the same.
Sparkle and a Swift app are a new dependency and a new language, both the owner's to decide.
