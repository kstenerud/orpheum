# A whole OS for a dedicated Orpheum device: LibreELEC as the model (2026-12-19)

The owner, 2026-12-19: *"Have a look at https://libreelec.tv/ . It might be worthwhile to offer a
complete OS for low-powered devices to use them as dedicated Orpheum systems."* For the future; not
ordered. This is what was read, and the questions it leaves for the owner. History, not a
specification.

## What LibreELEC is

- A "just enough OS" Linux distribution whose one job is Kodi; forked from OpenELEC in 2016. No
  window manager or desktop: Kodi draws straight through GBM/DRM and runs as a systemd service.
  (libreelec.tv; github.com/LibreELEC/LibreELEC.tv)
- **Built from source** by a set of scripts that cross-compile some 260–380 packages into one image
  (`PROJECT=Generic ARCH=x86_64 make image`), in Ubuntu 22.04 containers; a first build takes 6–8
  hours, a respin minutes. Out come an `.img.gz` to write to an SD card or USB stick and a `.tar`
  for updates. (wiki.libreelec.tv/development/build-basics.md)
- **A read-only squashfs system**, which survives a cut power; everything the person changes lives
  in `/storage`. (libreelec.tv)
- **Updates:** a file dropped in `/storage/.update` (by hand, over Samba or from the settings) is
  applied on reboot; minor versions update themselves by default; no A/B partitions or rollback
  described, only a safe mode after repeated start failures. (wiki.libreelec.tv/support/update.md)
- **Hardware:** Raspberry Pi (4/400/5/500 decode HEVC up to 4K HDR; 1 GB RAM is the floor), generic
  x86-64 (Intel from Skylake for HEVC, Gen11 for AV1; AMD; nVidia discouraged), Amlogic, Rockchip,
  Allwinner and others. (libreelec.tv/downloads; wiki hardware pages)
- **The television side:** hardware decoding through V4L2 (Pi) and VAAPI (Intel, AMD); HDR10 and HLG,
  not Dolby Vision or HDR10+ on Linux; HDMI-CEC so the TV's remote drives it; HD audio passthrough;
  refresh-rate switching to the film's rate. (libreelec.tv; wiki 4k-hdr.md)
- **Licence:** GPLv2 for its own code, upstream licences for the rest; the wiki is CC BY-NC-SA.
  The project welcomes forks: Lakka (retro gaming) and RetroELEC ship another app than Kodi on its
  build system, CoreELEC a Kodi for Amlogic. (wiki.libreelec.tv/project/forks.md)

## Where it stands

The owner, 2026-12-19: *"I'm only interested in it as a server appliance"*, and later the same day:
*"this is a distant plan, long after native clients. I'm not even sure I'll go through with it. I
just want some information about what it entails, and a list of potential devices (plus an honest
assessment of their capabilities when used as an orpheum server)."* Information, not a plan; nothing
here is ordered. A television player in Kodi's place is out.

## What an Orpheum server asks of a box

What decides a device is the media node's work, not the core's (a Go server and SQLite, which any of
the boxes below runs with room to spare):

- **Making a film the client cannot play as it is into H.264**, in chunks, while it plays. The node
  encodes with `libx264` on the CPU or, on a card, `h264_vaapi`, `h264_qsv` or `h264_nvenc`
  (internal/node/chunks); nothing else. It decodes on the card where it can and on the CPU where the
  card cannot (D568, D663). A film that plays as it is costs almost nothing: it is only read.
- **Measured on today's hardware:** production's and the failover's box is a 2016 Celeron J3455
  (4 cores, Intel Gen 9 graphics). It makes a 1080p HEVC Main 10 film at 2.65 times real time
  decoded on the CPU and 5.94 decoded on the card (start-quality-by-node-speed.md); it serves the
  owner's household. That is the floor this note measures against: a box at or above it works.
- **What costs most:** 4K HEVC 10-bit, decoded in software, is the heaviest ordinary film; HDR
  shown on an SDR screen also asks for tone mapping. A card that decodes HEVC 10-bit and encodes
  H.264 turns both from a struggle into a background task.
- **The rest:** the library's disks (a USB disk, a SATA disk or a network share), a wired network,
  and enough memory for the OS, the core and FFmpeg (2 GB works; 4 GB or more is comfortable).

## What building the appliance entails

1. **An image builder.** Forking LibreELEC's build system (as Lakka did) gives cross-compiled images
   for many boards, the read-only squashfs root and `/storage`; the cost is a from-source distribution
   to keep current, every security fix in some 300 packages included. Lighter routes exist: an image
   built from Debian (mkosi, debos) or Buildroot, or no image at all (a script or a package on a stock
   Debian or Armbian, or Orpheum's container image, D235, on a NAS that runs containers). Which route
   is the first question; most of the work below is the same on each.
2. **Updates with a way back.** The appliance holds the household's database, so an update that fails
   must boot the old one (two system partitions, A/B), and the image must be signed. LibreELEC has no
   rollback, only a safe mode: this part is new work whatever the base.
3. **The node's FFmpeg and the card's drivers in the image:** VAAPI and QSV need Intel's media driver
   (its full build is non-free) or Mesa for AMD; NVENC needs Nvidia's proprietary driver.
4. **arm64**, for every board but the x86 ones: D205 keeps it open but nothing builds or tests it
   yet. A board's own encoder (the Pi 4's, Rockchip's) is a new encoder for the node: FFmpeg's
   `h264_v4l2m2m`, or `rkmpp`, which mainline FFmpeg does not have for encoding (Rockchip boards use
   a fork; Jellyfin carries one).
5. **First start without a screen:** the box found on the network (mDNS), the first admin by the
   setup code the server already has, then the library's disks: finding, formatting and mounting a
   USB or SATA disk, or a network share, from the web client. The disks are the hardest part to make
   plain to a person.
6. **Backups of the database** to another disk or the network, and a way to move to a new box.
7. **One test unit for each device supported**, run on the hardware test regime, and its support.
8. **Licences:** the image ships GPLv2 parts (the kernel, LibreELEC's scripts if forked) and FFmpeg
   with x264 (GPL) beside Orpheum's AGPL and MPL parts; that is allowed, but every image must offer
   its sources.

## Devices, honestly

From what is generally known of these devices as of 2026 (not measured on Orpheum unless said): the
node's own speed trials would say the truth on each. Best first.

| Device | Video card for Orpheum | As an Orpheum server |
| --- | --- | --- |
| **Intel N100 / N150 / N97 / N305 mini PC** (Alder Lake-N, Twin Lake; small fanless boxes, and N100 NAS boards and boxes with SATA bays) | QSV/VAAPI: decodes HEVC 10-bit, VP9 and AV1, encodes H.264 and HEVC; works with the node today | **The best fit.** Several times the J3455 on the CPU, and the card does 4K HEVC 10-bit to H.264 several streams at once with tone mapping on the card. x86, so no arm64 work. One memory channel and few PCIe lanes: fine for this. Low power (about 6–15 W idle). |
| **A used office mini PC, Intel 8th gen or newer** (ThinkCentre Tiny, OptiPlex Micro, EliteDesk Mini) | UHD 630: QSV/VAAPI, HEVC 10-bit decode and encode, VP9 decode, no AV1; 11th gen and newer decode AV1 | **Very good, and cheap secondhand.** Faster CPU than an N100; somewhat more power (about 8–15 W idle). Often a SATA bay beside the NVMe. |
| **Intel Celeron J4125 / J4105, J3455** (Gemini Lake, Apollo Lake; older NUC-likes, older Synology and QNAP) | QSV/VAAPI: HEVC 10-bit decode (Apollo Lake: 8-bit HEVC encode only), no AV1 | **Works; it is what production runs.** One or two transcodes of a 1080p film; 4K HEVC 10-bit only on the card. Fine for a household that mostly plays films as they are. |
| **An AMD Ryzen mini PC** | VAAPI through Mesa: decodes HEVC 10-bit and, on newer ones, AV1; its H.264 encoder's pictures are weaker than Intel's at the same rate | **Good on the CPU, fair on the card.** Works with the node's VAAPI path; the quality at the low rungs is the cost. |
| **A box or PC with an Nvidia card** | NVENC/NVDEC: the strongest; works with the node today | **Strong but not an appliance:** the proprietary driver in the image, and the power a card draws. Jetson boards are not this: the Orin Nano has no encoder at all. |
| **Rockchip RK3588 boards** (Orange Pi 5, Radxa ROCK 5, NanoPC-T6) | Its own encoder and decoder (H.264/HEVC encode, HEVC 10-bit and AV1 decode, 8K) through `rkmpp`, which mainline FFmpeg lacks; not supported by the node | **Capable hardware, much work:** arm64, a forked FFmpeg, a new encoder in the node, and vendor kernels whose mainline support is still arriving. Strong CPU (8 cores) as a fallback. |
| **Raspberry Pi 5** | No encoder at all; HEVC decode only, through an interface Raspberry Pi's own FFmpeg carries | **Fine for films that play as they are; weak at transcoding.** Every encode is x264 on four Cortex-A76 cores, about the J3455's class or somewhat above: likely one 1080p transcode, and a 4K HEVC 10-bit film made smaller in software is marginal at best. Disks over USB 3, or NVMe on a HAT. arm64 work first. The most popular board people will ask about. |
| **Raspberry Pi 4** | H.264 encoder up to 1080p (`h264_v4l2m2m`, weak pictures, not supported by the node), HEVC decode | **Not recommended:** CPU about half a Pi 5's; one 1080p transcode in software is doubtful. |
| **Amlogic TV boxes, Allwinner boards, Pi 3 and older** | Decode only, or encoders without usable mainline support | **No:** too slow to transcode, and their support is aimed at playing, not serving. |
| **A NAS that runs containers** (Synology, QNAP, Ugreen, TrueNAS, Unraid) | Whatever its CPU has: the Intel ones above are good | **Not an appliance image at all:** Orpheum's container image on the NAS's own OS. Worth listing because many households already own one, and it needs none of the work above. |

## Open for the owner, when it comes up

- Which route (a LibreELEC fork, a Debian-built image, or packages and the container image on boxes
  people already run), and which device first. The table points at Intel N-series boxes: no arm64
  work, the node already uses their card, and they cost little.
