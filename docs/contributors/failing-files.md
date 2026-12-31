> **ABOUTME:** The queue of video files that failed in some way (a job, a picture, playback), each
> waiting for a closer look or closed with what was found, by file id alone.

# Failing files

**The owner's standing rule, 2026-11-28:** *"Whenever a video file fails in some way, it gets queued
up for closer investigation."* Asked of an RV40 file whose scrub pictures failed: *"I'd rather these
esoteric problems were dealt with one way or the other rather than just failing and being swept
under the carpet."*

The queue is this page, the lead's. Whether the product lists its failed files for its admin is put
off until after v0.8.18 (the owner, 2026-11-28): it is new design, where it lives and what failing
covers.

So a file that fails a job, makes no picture, will not play or plays badly gets a row here in the
commit or the turn that met it, and is looked at: the cause found on the file itself (FFmpeg and
ffprobe by hand on the node that holds it, output discarded; production read-only, its runs at the
owner's go), then either compensated for in the code or recorded as beyond compensating, with why. A
row is closed by naming the commit, by its subject, or the reason. A cause that is a tool's
behaviour goes into [idiosyncrasies.md](idiosyncrasies.md) too.

A file is named by its id and where it is (rule 12): never its name, folder or title.

This is the lead's working queue. Whether the server itself should list failed files for its admin
is a design question, the owner's.

## Open

| File | Where | What fails | Seen | State |
| --- | --- | --- | --- | --- |
| 2542, 2546, 2554, 2556, 2558 | production | VP9 in MP4: trickplay ended as stalled twice | 2026-11-28 | cause found and fixed (below); to confirm on production once a node with the fix runs there, and how their failed jobs are run again |
| 2893 | production | a copied picture's runs failed twenty minutes in; playback stood three minutes, then played the encode | 2026-11-28 | cause found and fixed (idiosyncrasies.md, a keyframe shown after it is decoded); to confirm on production once a node with the fix runs there |
| 15103 | production | RV40: trickplay failed, FFmpeg refusing every frame | 2026-11-28 | cause found and fixed (below); to confirm as above |
| 219 | staging, the Fire TV stick's Silk | its own picture (H.264 Main, level 4.1, played as it is) is refused as it is appended: "video SourceBuffer error", the media source ended; hls.js recovers to the 480p encode and starts the video again, about a second lost, then steps back up to the refused picture some 42 s in and is refused again, interrupting the film | 2026-12-06 | open: why the stick refuses it is not found; a playback now chooses the refused picture no more (idiosyncrasies.md, Silk refusing a picture as it is appended), but the next start is offered it again |
| 3133 | production, Chrome 158 on a Mac | its own picture (H.264 High, 1080 lines, 25 frames a second, coded as fields, top first) is copied as it is and plays unwatchably jittery: 51 of 231 frames dropped in the first nine seconds and 26 of the next 104, with 74 s loaded ahead, so not the link; a progressive file on the same page just before dropped none of 42471 | 2026-12-08 | played decently on production under v0.8.35 (the owner, 2026-12-08); fixed by "fix(playback): a picture coded as interlaced fields is deinterlaced, never copied" (D645; idiosyncrasies.md, a browser plays an H.264 picture coded as interlaced fields with frames dropped); to confirm on production once a core and node with the fix run there |
| 14660 | production, Chrome on a phone | the 180p encode's (q1000k180p, h264_vaapi) runs cut chunk 259 short twice, its raw file holding 1125 ms of the 2732 planned, the cut at film 1607.157 s; chunk 146 likewise, cut at film 930.797 s; both given up (D500 §2). The playback stopped near there and a resume 20 s before chunk 259 was refused | 2026-12-31 | the refused resume fixed by "fix(core): a start is not refused for a chunk given up on ahead of the one it starts at"; the player held on chunk 259, never refused it, fixed by "fix(chunks): a chunk given up on is refused whoever wants its run". Cause found: the file (RealMedia, RV20 at 8 frames a second) has holes in its picture, no frame from 1607.157 s to the keyframe at 1608.764 s, nor from 930.797 s to the one at 931.390 s; each keyframe is a chunk's bound, so the chunk before it holds its frames to the hole's start and FFmpeg's cut was right, the span check (`checkSpan`) reading the short chunk as a cut elsewhere. The owner chose to hold the picture before a hole over it (D904), fixed by "fix(node): a hole in a picture is the picture before it held over it"; to confirm on production once a node with the fix runs there |

## Closed

| File | What failed | What was found | Closed by |
| --- | --- | --- | --- |
| 18554 (staging, Chrome on a Mac) | a resume took 31 s to play: the player stood at 1069.797 s holding the picture and no sound there, its ask for the sound's chunk 188 held 30 s with no run planned (`chunkWaitNeverCovered`), then made in 0.6 s | the resume's place is in chunk 189 by the grid (from 1069.777 s) but that chunk's sound starts at 1070.09 s, so hls.js asked for the sound's chunk 188; the planner wants no run that ends before where a player's stream is wanted from (`isWantedLocked`), and the sound's interest never stood at 188 while the player waited: its word of where it plays (1069797 ms), said by the same seek, landed with the GET of 188, its wait for 188 was a HEAD, which is no fetch and moved nothing, and its GETs of chunk 190 moved the sound on past it. Now each chunk a player's request waits for, GET or HEAD, is wanted from its start while the request is held, where it is behind its stream's place. | "fix(core): a chunk a player waits for behind its stream's place is wanted while it waits"; the owner, on staging, 2026-12-12: "I tried jumping to a bunch of places this time and it seems to work fine", the first sighting "only by luck". Not chased: why the sound's chunk starts 0.31 s after the grid's |
| 18306 (staging) | playback stopped at about 16:12, the made sound's chunks refused | its sound, read 31.9 s later in its file (D534), ends six chunks before its picture: the sound's last chunk was short and its run refused twice; then the core refused the sound chunks already made, a minute before that one | "fix(node): a sound made that ends before its film is silence to the film's end" and "fix(core): a chunk made and served is not failed by one given up on ahead of it" (D577) |
| 18306 (staging), again | its film lasted its container's length, its picture ending 20.4 s before its sound's data | the owner's ruling: a film lasts to its longer track's real end, the shorter filled (D578); its picture ends at 1027.19 s, its sound, played 31.9 s early, at 1015.67 s | "feat(node): the probe measures where each track's data really ends" and the commits after it (D578) |
| 206 (production) | its trickplay job ended failed after 5 attempts, a node's "window is full" its last word | no fault of the file: a wait for room was counted as a failed attempt | "fix(core): a wait for room never spends a job's attempt nor fails it"; its failed job is still to be run again |

Fixed and waiting on production: "fix(node): a video FFmpeg cannot picture by its keyframes is made
decoding every frame, and a slow sheet is no stall" (D576). Nine more VP9 files were still queued
when the five failed and should make their pictures with it.
| 18493 (production) | never read: filed as errored, `permissionDenied`, at its one scan on ainas | no fault of the file: ainas's copy was readable only by its owner; nas.lan's is readable by all | production's move to nas.lan: the scan there read it, and the owner sees its film (2026-11-30) |
