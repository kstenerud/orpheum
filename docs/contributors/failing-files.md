> **ABOUTME:** The queue of video files that failed in some way (a job, a picture, playback), each
> waiting for a closer look or closed with what was found, by file id alone.

# Failing files

**The owner's standing rule, 2026-11-28:** *"Whenever a video file fails in some way, it gets queued
up for closer investigation."* Asked of an RV40 file whose scrub pictures failed: *"I'd rather these
esoteric problems were dealt with one way or the other rather than just failing and being swept
under the carpet."*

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
| 18306 | staging (as taken; the owner did not say) | playback trouble at about 16:12; the owner knows the file is damaged in several ways | 2026-11-28, the owner | not yet looked at |
| 206 | production | its trickplay job ended failed after 5 attempts with a node's "window is full" as its last word, which is back-pressure, not a failure of the file | 2026-11-28 | the jobs' fault, being traced; the file itself not yet shown to fail |
| 2542, 2546, 2554, 2556, 2558 | production | VP9 in MP4: trickplay ended as stalled twice | 2026-11-28 | cause found and fixed (below); to confirm on production once a node with the fix runs there, and how their failed jobs are run again |
| 15103 | production | RV40: trickplay failed, FFmpeg refusing every frame | 2026-11-28 | cause found and fixed (below); to confirm as above |

## Closed

| File | What failed | What was found | Closed by |
| --- | --- | --- | --- |

Fixed and waiting on production: "fix(node): a video FFmpeg cannot picture by its keyframes is made
decoding every frame, and a slow sheet is no stall" (D576). Nine more VP9 files were still queued
when the five failed and should make their pictures with it.
