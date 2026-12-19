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

## What it could mean for Orpheum

Two different devices, which the owner's "dedicated Orpheum systems" could mean either of:

1. **A player for the television** (in Kodi's place): the image boots into Orpheum's client full
   screen, the TV's remote driving it over CEC, the film decoded in hardware and the screen switched
   to its rate. Today the client is a web page (native apps wait for the UI to settle, then React
   Native); on such an OS it would be a browser in kiosk form (Chromium or WPE on a Wayland kiosk
   compositor such as cage) or, later, a native player. What a browser on Linux decodes in hardware,
   and whether it switches the refresh rate or passes HD audio through, is much weaker than Kodi's
   own player: that is the first thing to measure.
2. **A server appliance**: the core and the media node on a small box, the library on its disk or
   the network. Here the read-only image, the updates and the hardware list carry over directly; the
   limits are the node's FFmpeg work (a Raspberry Pi 5 has no video encoder, so every transcode is
   software) and arm64, which D205 keeps open but does not yet build or test.

A fork of LibreELEC's build system (as Lakka is) would give the image, the updates and the hardware
support; the cost is a from-source distribution to keep current, and its GPLv2 parts beside
Orpheum's own licences.

## The owner's answer (2026-12-19)

*"I'm only interested in it as a server appliance."* The television player (1 above) is out; the
image would carry the core and the media node.

## Open for the owner

- Which hardware first (a Raspberry Pi 5, whose transcodes would all be software; an Intel N100
  mini PC with Quick Sync)? arm64 would need D205's route built and tested first.
