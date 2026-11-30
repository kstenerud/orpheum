> **ABOUTME:** Research on giving a Mac hardware encoding: why Docker on a Mac cannot, what every
> other container technology there offers (Apple's `container` among them), how other media
> servers do it, and what a native node or a native server on macOS would take of this code.
> Read it before a Mac install route is designed. It proposes; it decides nothing.

# Hardware Encoding on a Mac: Containers, Competitors and a Native Route

- **Date:** 2026-11-30. The owner asked why a Mac never encodes in hardware, then: *"Research
  the idea of that. Also look at other container technologies that might work. Possibly Apple
  container?"* and *"Also look at our competitors. Do they support hardware on Mac? If so, how?"*
- **Method:** one agent on the web (about 80 fetches and searches), one reading this repository
  and `ffmpeg-fdproxy`. Nothing here was run on a Mac. "Confirmed" means read on the page linked;
  what a forum or one person reports is marked so.

## 1. The answer in short

1. **No container or virtual machine on macOS gives a Linux guest a hardware video encoder**, and
   none has one on a roadmap we could find. Apple's `container` is the furthest from it.
2. **Every media server that encodes in hardware on a Mac does it natively**, through
   VideoToolbox in its FFmpeg: Jellyfin, Plex, Emby, Channels DVR. Jellyfin's documents say a
   container on macOS is not supported at all.
3. **Our binary already compiles for macOS** and most of the node degrades there, not fails. A
   native *node beside a core in Docker* is blocked by the Unix sockets the two talk over; a
   *whole server native on the Mac* is not.
4. **Recommended, if a Mac is to be a supported server:** a native install of the whole server on
   macOS, after a short trial on the M4 of the three things nobody documents (§6).

## 2. Containers and virtual machines on macOS

| Technology | Can a guest reach the Mac's encoder? | What it has |
| --- | --- | --- |
| Docker Desktop | No | `--gpus` is Windows/WSL 2 only; its Mac machine (Docker VMM) names it unsupported ([GPU](https://docs.docker.com/desktop/features/gpu/), [VMM](https://docs.docker.com/desktop/features/vmm/)) |
| OrbStack | No | Its FAQ lists the GPU among what it cannot do ([FAQ](https://orbstack.dev/docs/faq)) |
| colima, Lima (vz) | No | Apple's Virtualization framework gives a guest a 2D display device alone |
| colima, Lima, Podman with krunkit/libkrun | No | A Vulkan device translated to Metal, Apple silicon only, documented for compute shaders alone ([Podman](https://podman-desktop.io/docs/podman/gpu), [Lima](https://lima-vm.io/docs/config/gpu/)) |
| UTM/QEMU | No | 3D acceleration is an open request; video is not named |
| Apple `container` | No | No GPU of any kind; see below |

**Why the one GPU path does not help.** libkrun's guest sees Vulkan, and FFmpeg has Vulkan
encoders (`h264_vulkan`, `hevc_vulkan`), but they need the Vulkan video extensions, which neither
MoltenVK (its request open since 2021: [issue 1337](https://github.com/KhronosGroup/MoltenVK/issues/1337))
nor the newer KosmicKrisp driver is documented to have. No paravirtual video device exists for a
macOS host; the Linux guest side (virtio-media) is still under review and does nothing yet.

**Apple `container`** ([repository](https://github.com/apple/container)):

- **What it is:** Apple's own tool, one lightweight virtual machine per container, each with its
  own address. Apple silicon and macOS 26 or later only; "under active development"; 1.7.1 at
  the time of writing.
- **Hardware:** the request for `--gpus` is open with no maintainer's answer
  ([issue 1511](https://github.com/apple/container/issues/1511)), and an earlier one in the
  framework under it was closed as won't-fix
  ([containerization 46](https://github.com/apple/containerization/issues/46)).
- **As an install route for us, apart from hardware:** it has no Compose support of its own
  (third-party tools cover part), and its issue list has port bugs that touch us: one port cannot
  be published for both TCP and UDP ([992](https://github.com/apple/container/issues/992)), which
  our 8444 is, and its UDP forwarder leaks sockets under load
  ([2015](https://github.com/apple/container/issues/2015)).
- **Reading:** it removes Docker Desktop's licence and gives nothing else we lack; it would be a
  second Mac route to support, with no gain in encoding.

**A far route, named for completeness:** macOS 27 lets an app write its own virtio device
(`VZCustomVirtioDevice`). A device wired to VideoToolbox is possible in principle; none exists,
and it would need a host app, a guest driver and macOS 27. A research project, not a route.

## 3. What the others do

| Project | Hardware encoding on a Mac | How it is packaged | Paid |
| --- | --- | --- | --- |
| Jellyfin | Yes, native only | A `.app` with a menu-bar icon, from a disk image | No |
| Plex | Yes, native; not in a virtual machine | A Mac app, menu bar | Plex Pass |
| Emby | Yes; forum reports of software fallback for HEVC on Apple silicon | A Mac app | Premiere |
| Channels DVR | Yes, native | A launchd agent, or a daemon with `--system` | Subscription |
| Tdarr, Unmanic | A native Mac worker beside a server elsewhere | Separate binaries | — |
| Kyoo, Dim | No: VAAPI, Quick Sync and NVENC alone | Docker | No |

- **All of them use VideoToolbox through FFmpeg** (`h264_videotoolbox`, `hevc_videotoolbox`).
  Jellyfin adds decoding, scaling (`scale_vt`) and tone mapping on the GPU through its own FFmpeg
  fork, the one ours is built on
  ([Jellyfin on Apple](https://jellyfin.org/docs/general/post-install/transcoding/hardware-acceleration/apple/)).
- **Jellyfin on containers:** running in a container on macOS is "not supported", hardware
  transcoding listed as broken there
  ([containers](https://jellyfin.org/docs/general/installation/container/)).
- **Server in a container, encoder on the Mac** exists only as work-arounds: an SSH tunnel to a
  native FFmpeg, and a small project serving VideoToolbox over TCP to a patched FFmpeg. Tdarr and
  Unmanic split by design, but they convert files, with shared paths or by sending the file; they
  do not serve a film as it is asked for.
- **Their troubles, from their forums:** macOS's Local Network and disk permissions being asked
  for again or lost after an update (Plex); and Channels DVR's users reporting that the hardware
  encoder is gone when it runs as a system daemon and not in the signed-in person's session. The
  cause of the last is not confirmed, and it decides how we would be started.

## 4. VideoToolbox as an encoder

- **What is certain, from FFmpeg's source:** H.264 at 8 bits and HEVC at 8 and 10; no AV1 encoder
  on any Apple chip. `-g` and forced keyframes are passed to the encoder; `-maxrate` becomes a
  limit over one second, with no separate buffer size; constant quality (`-q:v`) on Apple silicon
  alone. B-frames may or may not come out, by chip.
- **Quality:** below x264 at the same bitrate; one measurement had x264 need two to five times
  fewer bytes at equal quality (single sources). At our streaming bitrates this is the same trade
  our other hardware encoders make.
- **Speed and count:** Jellyfin's documents have a base M1 doing three 4K HEVC transcodes with
  tone mapping at once; one report has an M1 encoding 1440p H.264 at about seven times real time.
- **Not confirmed, and what our chunks stand on:** that every forced keyframe is a true IDR at
  exactly the asked time (QSV and NVENC each need a flag for it here); and how strictly the
  bitrate limit holds.

## 5. What a native route takes of this code

Read from the code; the full inventory is in the survey this note was written from.

**Already there:**

- The binary compiles for darwin/arm64, and the gate already vets it for darwin. No cgo; SQLite is
  pure Go.
- The patched FFmpeg (D330) builds and passes its tests on macOS 26 on the M4, by
  `ffmpeg-fdproxy`'s own README. It is built on Jellyfin's fork, which has VideoToolbox.
- The Linux-only parts each have a fallback that compiles.

**The blocker of a node beside a core in Docker:** core and node talk both ways over Unix
sockets, each dialled by its path, each with a key file read from beside it (D127). Docker's
machine on a Mac cannot share a socket with the Mac (D589 §2), which is why the Mac's compose file
keeps both in a volume of the machine's own. A split needs a TCP transport both ways with its own
credentials: the remote node that D193 leaves for later and D448 §11 does not plan.

**A whole server native on the Mac has no such blocker**: the sockets are on one filesystem. It
also ends what the Mac route works around today: the server would hold the Mac's own address and
could ask the router for a port itself (D588, D592, D593 exist because Docker's machine hides
both).

**Work either way:**

| What | Size | Note |
| --- | --- | --- |
| A VideoToolbox encoder kind: trial, arguments, the name in the API and the System page | Small | The core already treats any encoder but x264 as hardware |
| A macOS build of the patched FFmpeg, published and pinned | Small | Today's darwin pin is the stock build, for development alone |
| Confinement of FFmpeg on macOS | Design | None today (D235 §7); the node starts locked until an admin accepts it unconfined (D450 §1). macOS's sandbox profiles are the candidate |
| File watching | Medium | The stub refuses every watch; libraries would be scanned on their schedule alone |
| Disks and mounts | Medium | Reads `/proc` and `/sys`; today it degrades to "every root is one disk" |
| Stall detection, FFmpeg ending with the node, idle priority | Small each | Each has a Linux call with no darwin twin yet |
| A release for macOS: build, signing and notarisation, an installer, launchd, updates | Large | Releases are Linux images alone. Needs an Apple developer account, the owner's |
| macOS permissions: media folders on outside and network disks, Local Network | Design | Granted to a signed app's identity; a bare binary under launchd is refused silently (reports) |
| The gate: tests that run on macOS | Design | Nothing of ours runs there today; the M4 is the only Mac |

## 6. Recommendation

1. **Do not pursue another container technology.** None reaches the encoder, and Apple's
   `container` would be a second Mac route with port bugs on the very ports we publish.
2. **If a Mac is to encode in hardware, install the whole server natively**, not a node beside
   Docker: it needs no new transport between core and node, and it removes the Mac route's address
   and port work-arounds. Docker on a Mac stays as it is, in software, for trying the server out.
3. **Before any design, a trial of half a day on the M4**, by the owner's hands with a script
   from the lead, of the three unknowns everything rests on:
   1. `h264_videotoolbox` from the patched FFmpeg makes our chunks with a keyframe at each asked
      time, and how fast.
   2. Whether the encoder is there when FFmpeg is started by a launchd daemon with nobody signed
      in, or only by an agent in a person's session.
   3. Whether a launchd-started binary reads a library on an outside disk and is reached from the
      home network, and which permissions macOS asks for.
4. **It is a platform, not a feature.** The encoder is a few days; the release, signing,
   permissions, confinement and a gate on macOS are weeks, and each release after carries them.
   Against that: two beta testers so far, one on a Mac, and software encoding there at 720p works.

## 7. Questions for the owner

1. Is a Mac to be a supported server, or a place to try Orpheum out? Only the first is worth §6.
2. If supported: is the trial of §6.3 on the M4 wanted now, or filed behind the beta's batches?
3. Would an Apple developer account (signing and notarisation) be the owner's to open?

## The trial's first run (the M4, 2026-11-30)

Run over ssh as the non-admin user made for the sandbox, the owner signed in at the screen, with
jellyfin-ffmpeg 8.1.3-1's macOS build (the pin of `scripts/fetch_ffmpeg.py`), on a generated
picture of 60 s with a cut every 2.5 s. macOS 26.6.2.

- **Keyframes: yes.** `h264_videotoolbox` and `hevc_videotoolbox`, given `-force_key_frames` at
  every 4 s, made 15 keyframes of 15 asked, each on the first frame at or after its time, each a
  true IDR slice (`trace_headers`), at 1080p and at 360p, from a 1080p H.264 and a 2160p 10-bit
  HEVC source. This was the unknown that could have ended the route.
- **The rate holds.** Asked 4000 kbps capped at 6000, the busiest second was 4157 kbps; asked 400
  capped at 600, 470.
- **No B-frames** came out, asked for or not, so the picture's order needs no care.
- **It runs with no screen of its own**: an ssh session of a user who is not the one signed in
  reached the encoder. A background service before anyone signs in is still untested.
- **Speed is not yet measured**: each 60 s encode took 6–7 s, four at once 25 s, and libx264
  `veryfast` 4 s, on a picture far easier than a film; whole seconds are too coarse. A film-like
  source and the encoder's share of the time are the next run's.
- The build has `scale_vt` and `tonemap_videotoolbox`. One case failed, hardware decode of the
  2160p source into `scale_vt`, by the trial's own mistake (a software `format` after it).

Still unknown: a launchd daemon with nobody signed in, and the permissions macOS asks a
launchd-started server for (both need an admin on the Mac); the patched FFmpeg built for macOS.
