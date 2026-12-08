> **ABOUTME:** What browsers and other media servers do with a picture coded as interlaced fields
> (2026-12-08), searched after file 3133 played with a quarter of its frames dropped.

# Interlaced pictures: what browsers and other servers do (2026-12-08)

- **Status:** Backs
  [D645](../../decisions/working-notes.md#d645--a-picture-coded-as-interlaced-fields-is-deinterlaced-wherever-it-is-converted-and-never-copied).
  The frame rate after deinterlacing is open until the owner has seen staging.

The owner asked how others deal with interlaced video, finding it odd that browsers handle it badly.
Web searches, 2026-12-08; forum posts and other projects' pull requests are second-hand, and marked.

## Why a browser plays it badly

- **No browser deinterlaces.** The `<video>` path has no deinterlacing step. Native players (mpv,
  VLC, Kodi, the TV apps) each have one. No Chromium or Mozilla bug was found asking for it: it reads
  as input the web does not support, not as a defect to be fixed.
- **Apple Silicon's hardware decoder refuses interlaced H.264** (second-hand, two projects).
  [filmcraft #2137](https://github.com/storytold/filmcraft/pull/2137) reports the media engine will
  not decode it and falls back to Apple's software decoder;
  [OmacVM #619](https://github.com/gillesgoetsch/OmacVM/pull/619) found that fallback unusable on
  its Mac. File 3133 jittered on a Mac in Chrome and in Firefox; which decoder ran there was not
  read (`chrome://media-internals` would say).

## What others do

- **Apple's HLS authoring specification** is the one formal rule found: "All interlaced source
  content MUST be deinterlaced" (1.14) and "You SHOULD deinterlace 30i content to 60p instead of
  30p" (1.15).
  [The specification](https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices).
- **Jellyfin** deinterlaces where it converts (yadif by default, bwdif a choice), with "double the
  frame rate when deinterlacing" a setting, off by default. It does not convert for interlace alone
  unless the client's profile asks (second-hand: a client's bug report of interlaced pictures copied).
- **Plex** plays 1080i as it is in a browser, and it fails there; choosing "Convert Automatically"
  by hand works (second-hand, a forum thread of 2025 with no answer from staff:
  [1080i in browsers does not work](https://forums.plex.tv/t/1080i-interlaced-in-browsers-does-not-work/911717)).
- **Emby**'s team holds that the client deinterlaces what is played as it is, with a server setting
  to convert instead. It reads only a file's start, so a file that turns interlaced part-way is
  taken wrongly (second-hand:
  [Incorrect detection of interlaced video](https://emby.media/community/topic/133171-incorrect-detection-of-interlaced-video/)).

## What it means here

- D645 (never copied, deinterlaced on the server) is Apple's rule, and stricter than Plex and
  Jellyfin, which is right for a browser.
- For the frame rate, Apple's "30i to 60p" and the look on a television both point at one frame per
  field, at about twice the encoding work and more bytes. The owner decides after seeing staging.
- One field order read for a whole stream misses a file that says progressive and is not, or that
  changes part-way. Filed in the plan file's "Next batch: an interlaced picture its file does not
  say is one", with the owner's rule for where such a check belongs.
