> **ABOUTME:** The 12-13 batch's items 3 and 4, measured: the probe's sampling of a picture's fields
> along the film, the designs for woven fields and for what a play corrects, and one frame per field's
> cost. Read before changing the sampling or the deinterlace's rate.

# Interlaced Sampling and One Frame per Field (2026-12-11)

- **Status:** the sampling is built (ProbeVersion 5, node protocol 94); what a play corrects (§3)
  is built as D676 (node protocol 95), with one report in place of a minute (the owner); woven
  fields and one frame per field on staging are proposals for the owner, not built.
- **Plan:** [the 12-13 batch](../plans/navigation-and-widgets-answers-2026-10-27.md#the-12-11-12-12-and-12-13-batches-what-was-filed-since-2026-12-07-and-is-still-open-the-owner-2026-12-10),
  items 3 and 4, and the sections they come from, "an interlaced picture its file does not say is
  one" and "one frame per field, tried and perhaps a setting" (the owner, 2026-12-08).

Everything here was measured on 2026-12-11 with the pinned FFmpeg (8.1.3, the gate's) on films
FFmpeg generated (`testsrc2` with temporal noise, so a picture costs bits as a real one does), in
the sandbox, 12 cores. None is the owner's library.

## 1. The probe's sampling (item 3, built)

**What was decided and what was taken.** The plan states the design (2026-12-08): the probe reads
FFprobe's per-frame `interlaced_frame` at several places along the file, a few frames each, no
full decode; a picture is interlaced where its stream says so or any sample is; a film of both
kinds is converted whole ([D645](../../decisions/working-notes.md#d645--a-picture-coded-as-interlaced-fields-is-deinterlaced-wherever-it-is-converted-and-never-copied)).
Its place, by the owner's rule of three places, was proposed as the scan, a few frames a file. The
plan leaves open how many places, how many frames and what is recorded; the values below were
taken, and are the owner's to change.

**As built** (`internal/node/probe/fields.go`): after the probe's other runs, one more ffprobe
run decodes the first picture that is not a cover at five places, the middle of each fifth of the
film (10 %, 30 %, 50 %, 70 % and 90 %, in the file's own time), three packets of that stream at
each (`-select_streams`, `-read_intervals 12.000%+#3,…`), and says `interlaced_frame` and
`top_field_first` of each picture. A picture whose stream says progressive becomes interlaced
where any sampled picture is, its field order that picture's (`tt` top first, else `bb`): the
existing `ProbeVideo.FieldOrder`, so no field is added and the core's handling of D645 follows
unchanged (never copied, deinterlaced, what was made of it before made anew). Not sampled: a
picture whose stream already says it is interlaced (no run at all), a disc's title (as the tail's
measure, D578, is not), and the pictures after the first. A run that fails or says nothing leaves
the record as it was.

**Wire.** ProbeVersion 4 → 5 (the record's shape is 4's), and so node protocol 93 → 94, as the
probe's version counts in the wire's shape. No core-to-client change and no schema change. A
release with it reads every file again once (`library/older_probes.go`), as D645's raise did.

**What each fixture says** (stream's `field_order`; the sampled pictures' `interlaced_frame`):

| Film (1080, 60 s) | Stream says | Sampled pictures interlaced | Read as |
| --- | --- | --- | --- |
| progressive H.264 | progressive | 0 of 15 | progressive |
| H.264 coded as fields, top first | `tb` | 15 of 15 (not sampled, the stream says so) | interlaced |
| first 30 s progressive, then coded as fields | progressive | 9 of 15 (from 30 s) | interlaced, `tt` |
| fields woven into pictures coded progressive | progressive | 0 of 15 | progressive (see §2) |
| 23.976 film telecined to 29.97, coded progressive | progressive | 0 of 15 | progressive (see §2) |

**What it costs**, one run, warm cache, three runs each, against the probe's first run and the
tail's (D578) on the same films:

| Film | First run | Tail | 5 places × 1 | 5 × 3 (built) | 5 × 5 |
| --- | --- | --- | --- | --- | --- |
| progressive | 82–91 ms | 78–83 ms | 193–217 ms | 270–284 ms | 338–376 ms |
| coded as fields | 85–87 ms | 82–85 ms | 195–225 ms | 289–300 ms | 357–363 ms |
| turns interlaced | 82–98 ms | 83–100 ms | 225–280 ms | 435–513 ms | 608–697 ms |
| woven | 92–102 ms | 92–106 ms | 210–215 ms | 322–328 ms | 391–400 ms |

So the sampling roughly triples a 1080p file's probe on a warm disk (about 0.3 s more a file);
most of it is decoding from each place's keyframe, not the three pictures (one picture each costs
two thirds of three). On a cold spinning or network disk each place adds a seek. The first scan
after the raise pays it for every file (about half an hour of CPU for 6,000 files, UNVERIFIED on
production's disks); a later scan pays it only for files new or changed.

**Proposed for the owner, not decided:** the place. By the owner's rule, a case that is not common
goes to the background work if it is cheap; the plan proposed the scan since a few pictures a file
were thought cheap. At about three times a probe it is the owner's call whether that counts as
cheap. Moving it to the background work later means a job of its own on the node, a wire change;
the probe's part (`withFieldsSampled`) would move whole.

## 2. Woven fields, proposed (not built)

**What it is.** Two fields woven into one picture that is coded progressive: an old capture, a
telecined film encoded as 29.97 progressive, a broadcast re-encoded without deinterlacing. Nothing
in the stream says so; only the pixels do. A browser plays it without dropping frames, with combs
on movement.

**Measured:** FFmpeg's `idet` over 50 pictures at the film's middle, one run each (with FFmpeg's
start and the seek):

| Film (1080) | idet: TFF / BFF / progressive / undetermined | Repeated fields | Time |
| --- | --- | --- | --- |
| progressive | 0 / 0 / 51 / 0 | 0 | 520 ms |
| coded as fields | 51 / 0 / 0 / 0 | 0 | 665 ms |
| woven, coded progressive | 51 / 0 / 0 / 0 | 0 | 491 ms |
| telecined, coded progressive | 47 / 0 / 4 / 0 | 20 (10 top, 10 bottom) | 487 ms |

`idet` tells woven from progressive cleanly here, and a telecined film by its repeated fields (the
3:2 pattern), which wants `fieldmatch,decimate` (back to 23.976) rather than `bwdif`.

**Proposed:** `idet` at the same five places, 50 pictures each, about 2.5 s a 1080p film, in the
background work after the scan (the owner's second place: not common, and too dear for the scan),
as a job of its own; trickplay's run cannot carry it, as it decodes keyframes alone
(`-skip_frame nokey`). A film is woven where most of a place's pictures are TFF or BFF
(proposed: more than half of the pictures at any place); telecined where repeated fields are at
least a fifth of them. Woven is recorded beside the field order (a new probe fact, or a fact of the
background job's own, which the core joins to the decision as it does the field order), and
converts as interlaced does; telecined is the owner's to decide whether it is inverse-telecined or
deinterlaced like the rest. Questions for the owner: the place (background, or the play, as the
plan proposed), the thresholds, and telecine's handling.

## 3. What a play notices and corrects (built as D676)

**What there is.** Each player's report counts its dropped frames (`internal/core/playback`'s
report); the film D645 was found on dropped a quarter of its frames and nothing acted on it.

**Proposed:** the third place of the owner's rule. Where a play copies the picture and its reports
show a large share of frames dropped (proposed: more than a tenth over a minute) while its buffer
is full (so not a slow link), the core asks the node for an `idet` sample of the film there
(as §2's, one place, where the person is), and, if it finds fields, records the film as interlaced
and moves the play to its encoded twin at the same point, as the ladder already does for a picture
the player cannot decode. A device that drops frames on a progressive picture (a weak stick) then
costs one sample and nothing else. Questions for the owner: whether a play may switch on its own,
the share and the window, and whether the finding is kept for every later play (proposed: yes).

## 4. One frame per field, measured (item 4)

**The node's encode as it is** (`internal/node/encode` `QualityArguments`, software): `bwdif` with
`mode=send_frame` (`execx.Deinterlace`), `setpts=PTS-STARTPTS`, `scale=-2:<height>`, `libx264
-preset veryfast -pix_fmt yuv420p -profile:v high -b:v <kbps>k -maxrate <1.5×> -bufsize <2×> -g
100000 -force_key_frames <every 6 s> -sc_threshold 0`, `-enc_time_base:v demux -fps_mode:v vfr`
(`internal/node/chunks` `qualityEncoding`). The try changes only `mode=send_field`. Rates: the
twin of a 1080i film at 8000k (`decide.TwinKbps`'s most), the software ladder's top, 3000k@720p,
and the twin of a 576i film at 2000k. The films: 60 s, 1080i25 (H.264 at 10 Mb/s) and 576i25 (H.264
at 4 Mb/s), both coded as fields, top first.

| Encode | send_frame time | send_field time | send_frame bytes | send_field bytes | Pictures |
| --- | --- | --- | --- | --- | --- |
| 1080i → 8000k@1080p | 18.6 / 19.3 / 22.8 s | 26.0 / 26.7 / 32.7 s | 60.84–60.92 MB | 60.74–60.78 MB | 1500 → 3000 |
| 1080i → 3000k@720p | 8.4 / 15.2 / 17.6 s | 24.7 / 26.8 / 28.1 s | 22.52–22.54 MB | 22.53–22.55 MB | 1500 → 3000 |
| 576i → 2000k@576p | 3.3 / 6.4 / 7.1 s | 11.8 / 13.1 / 13.8 s | 15.01–15.03 MB | 15.06 MB | 1500 → 3000 |

**The bytes do not double; the pictures' quality halves instead.** Every rate is an average the
encoder holds (`-b:v`, capped at 1.5×), so twice the pictures share the same bytes, each picture
getting about half the bits. D645 §3 said send_field "costs about twice the encode and the bytes";
the bytes half of that is wrong at the node's settings, and a decision amending it is the
owner's. Whether 50 pictures a second at half the bits each look better than 25 at full is the
comparison the owner's eyes make; at the twin's 8 Mb/s for 1080 it is likely still clean, at 2000k
for 576 less so (UNVERIFIED: no quality measure was taken).

**The time:** about 1.4 times at 1080p and 1.6 to 3.5 times at the lower rungs, where the
deinterlace and the scale of twice the pictures weigh more than the encode. The machine was loaded
by other test runs (load average 40 to 50 on 12 cores during the runs), so the times spread widely;
the ratios are the finding, the seconds are not. A node that encodes 1080 at 3 times real time
with send_frame would be near 2 times with send_field: the speed trial and the ladder's capacity
(D250 §6) would have to measure the send_field run, not the send_frame one, if it became a setting.

**Proposed, the smallest way to put it on staging for the owner to compare (not built, not
deployed):** a staging build differing from main in one constant, `execx.Deinterlace`'s
`mode=send_frame` to `mode=send_field`, for the quality encodes alone (trickplay and frame stills
keep one picture per frame, as they choose single pictures). The film's picture stores were made
by send_frame under the same key, so before the owner's play the lead forgets that film's picture
stores on staging (`chunks.Service.ForgetPictureStores`, reached by a read again of the film) so
they are made anew. The owner plays the film D645 was found on, on staging, at
send_frame first, as it is today, then on the send_field build, the same scene, on the same
device; and the encode's speed is read from the node's run lines beside each. The build is
replaced by main's once the owner has seen it. If the owner finds it worth a setting, the setting
is designed then: it must enter the store's key (or QualityRecipe), the speed trial and the
capacity measure, and say what a slow node falls back to.

**As walked (the owner and the lead, 2026-12-14, staging's NUC7):** the build differed from main in
the quality encode's filter alone and in the store's key (`encodeRecipe`), so its stores stood
beside main's and nothing was forgotten. The film D645 was found on is production's and not on
staging under that id, so the owner played file 3119 of staging, of the same shape (H.264, 1080
lines, 25 frames a second, coded as fields, top first), from 5:00 at `q2708k1080p` in Chrome on the
Mac, on the send_field build and then on main's.

| | send_frame | send_field |
| --- | --- | --- |
| Pictures in chunk 1 (14.9 s) | 72 | 144 |
| Bytes of chunks 0 to 5 | 4,073,279 | 4,013,950 |
| Encode speed, times real time (`h264_vaapi`, decoded on the CPU) | 5.9 (150 chunks) | 3.4 to 4.0 (five runs) |

Both speeds were read with the look at the pixels (D721) running beside them. The owner: "I'm
having a hard time telling them apart." So one picture for each field costs about a third of the
encode's speed on this node and no bytes, for a gain the owner did not see on this film; no setting
is proposed. Not compared: the film D645 was found on, a television, and a scene of sport.

## Not tried

- Real broadcast films (PAFF and MBAFF H.264 from DVB, MPEG-2 from DVDs, soft telecine with
  `repeat_first_field`): only x264's field coding and FFmpeg's filters made the fixtures. An
  MPEG-2 film of both kinds was tried and ffprobe sampled none of its pictures; not pursued.
- Cold disks, network disks, the NUC7 and production's machine: every time here is a warm cache
  in the sandbox.
- A quality measure (SSIM, VMAF) of send_field against send_frame at the same bytes.
- Hardware encoders (VAAPI, NVENC): a deinterlaced picture is decoded and deinterlaced on the CPU
  on every encoder (D645 §3), so the deinterlace's share holds, but the encode's was not measured.
- A film whose first picture not a cover is not the one played (several pictures).
