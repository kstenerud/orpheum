> **ABOUTME:** What the lead's Fire TV stick shows of the subtitle trial at 24, 30 and 60 pictures a
> second, counted 2026-12-13 to 14: the trial of 30 loses pictures with no subtitles on at all, the
> trial of 24 loses none with them on. What that says for the clock's step by device (open since
> D691), and what is still to measure. Research for the owner's decision; nothing here is built.

# The stick's pictures by a film's rate, and the clock's step by device

- **Date:** 2026-12-14.
- **Requested by** the owner, 2026-12-13, among the overnight work: the clock's step measured by
  device, and why the stick drops pictures at 30 a second, set out for a decision.
- **Measured on:** the lead's Fire TV stick in Silk, on staging, by a page script through Silk's
  DevTools: the three trials remade on 2026-12-13 (files 59128, 59129 and 59130: 24, 30 and 60
  pictures a second, each 1280 by 720 and converted by the node). Not measured this night: the
  lead's Pixel and Chromecast (see §4).

## 1. What was counted

Half a minute of play from a place in the film, after a seek and six seconds to settle. Counted:
the frames decoded and dropped (`getVideoPlaybackQuality`), the frame callbacks
(`requestVideoFrameCallback`), the pictures the browser says it presented (the callback's
`presentedFrames`), the callbacks whose picture was more than one picture's time after the last,
and the page's own frames (`requestAnimationFrame`), which stood at 60 a second throughout.

| Film | From (s) | Subtitles | Decoded | Dropped | Presented | Late callbacks |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| 24 | 20 | off | 720 | 0 | not counted | not counted |
| 24 | 80 | on, Simple's element on the page | 720 | 0 | 719 | 8 |
| 24 | 80 | on | 720 | 2 | not counted | not counted |
| 24 | 140 | on | 721 | 0 | not counted | not counted |
| 30 | 20 | off, no caption on the page | 900 | 0 | not counted | not counted |
| 30 | 20 | off | 900 | 31 | 867 | 31 |
| 30 | 20 | off | 899 | 103 | 797 | 103 |
| 30 | 20 | off | 899 | 104 | not counted | not counted |
| 30 | 20 | off | 900 | 121 | not counted | not counted |
| 30 | 80 | off | 901 | 97 | 802 | 97 |
| 30 | 80 | off | 900 | 61 | not counted | not counted |
| 30 | 80 | off | 901 | 64 | not counted | not counted |
| 30 | 140 | off | 900 | 57 | not counted | not counted |
| 30 | 140 | off | 900 | 95 | not counted | not counted |
| 60 | 140 | off | 1801 | 610 | not counted | not counted |

The 24 film's "late callbacks" are of a looser measure than a dropped picture (over 50 ms between
two pictures, where one picture of 24 lasts 42 ms) and none of them is a picture lost.

A first pass tried each film with subtitles off, with every effect and with words only, choosing
by the remote's keys. The keys went astray (they opened Sound, and left the player twice), so which
style those plays had is not known and they are left out of the table, but for one line: a play of
the 24 film counted 718 dropped of 722 while its frame callback came 719 times. That count was
wrong, as the 60 film's is known to be (idiosyncrasies.md, "A Fire TV stick's count of dropped
frames means nothing for a video of 60 frames a second").

## 2. What it says

- **At 30 a second the stick loses pictures, and subtitles have no part in it.** Every play but one
  lost 31 to 121 of 900, with subtitles off and no caption element on the page. Here the count can
  be believed: the pictures presented, the callbacks and the dropped count agree to within one or
  two in the three plays that counted all three, and each lost picture shows as a callback whose
  picture is two pictures after the last.
- **It is not the place in the film.** The same half minute gave 0, 31, 103, 104 and 121.
- **At 24 a second it loses none**, with Simple's captions on: as measured before on the first copy
  (the plan, "Measured on the lead's stick").
- **The page is not short of time.** Its own frames came 60 a second in every play.

So of "the stick, the file or us": not our captions, and not the page's work. Between the stick and
the stream this night does not tell. What would:

1. **The same file played without our player**: the converted stream's first segments saved and
   opened in Silk as a plain file. Pictures lost there too: the stick's decoder or its screen at 30.
   None lost: our player's feeding of it (hls.js, the buffer).
2. **The stream itself read**: whether the node's conversion of the 30 film gives pictures evenly
   33.3 ms apart. The NUC7 has no `ffprobe` of its own; the node's image has.
3. **A film of the owner's at 30 a second**, if the library has one, on the same stick: the trial
   is a generated picture, flat and sharp, and may be an unlike load.
4. **The owner's sticks** (not the lead's to touch): whether a newer stick does the same.

**Recommended:** 1 and 2, the lead's to do with no one's help, before anything is changed. If it is
the stick at 30, it goes to idiosyncrasies.md and nothing of ours changes; a film of 30 a second is
rare in the owner's library and television of 25 or 30 is where it would be seen.

### Measured since, 2026-12-14: it is the pictures' times, rounded to a millisecond

Both recommended steps were done on the lead's stick.

**The stream read** (the node's chunks of the 30 and the 24 film, their boxes parsed): the track
counts in 16,000 ticks a second, and the 30 film's pictures stand 33 or 34 ms apart (two of 33 to
one of 34), the 24 film's 41 or 42. Neither is even: the trials are Matroska files, whose times are
whole milliseconds, and the node keeps a source's times on purpose, copied or converted
(`encodeTimeBase`, `internal/node/chunks/arguments.go`).

**The same chunks played without our player**: a bare page on the NUC7, its `<video>` given the
30 film's first 60 s, counted as in §1 over 30 s. "Even" is a copy of the same chunks whose times
alone were rewritten, every picture exactly one thirtieth of a second after the last.

| How played | Pictures' times | Dropped of 900, each play |
| --- | --- | --- |
| A plain file, picture alone | the node's | 8, 7, 0 |
| A plain file, picture alone | even | 0, 0 |
| The browser's stream interface, picture alone | the node's | 1, 0 |
| The browser's stream interface, picture alone | even | 1 |
| The stream interface, picture and sound | the node's | 0, 0, 140, 0, 97, 55, 0, 0, 54, 65, 70 |
| The stream interface, picture and sound | even | 2, 1, 2, 0, 0, 2, 2, 0, 0, 2 |

The 24 film, with sound and the node's times, lost none, as in our player.

So:

- **Not our player and not hls.js.** A page of twenty lines loses as many as our player did.
- **Not the stick's decoder.** The same pictures with even times lose at most 2 of 900 in ten
  plays; with the node's times six plays of eleven lose 54 to 140.
- **A play either loses many or almost none**, which fits a loss that depends on where the play's
  start falls against the screen's refresh. Why a millisecond's unevenness costs Silk a picture at
  30 a second and nothing at 24 was not looked for (unverified).
- **It is every Matroska file of 30 pictures a second on this stick, copied or converted**, not
  the trial alone: the copy keeps the file's times too. Not measured: 25, 50 and 60 a second, a
  file whose container keeps finer times (MP4), and any other device.

**What could be done** (nothing is decided or built):

1. **Leave it**, and record it (idiosyncrasies.md, done). Films are 24 a second and lose nothing;
   it shows on television and video of 30 a second, on this stick.
2. **Give pictures even times where the file's rate is constant**, in the node: a conversion
   could time its pictures on the rate's grid, and a copy could have its times rewritten the same
   way. It touches the film's grid of chunk bounds and the one timescale hls.js must see across a
   copy and a converted rung (the holes of 0.08 to 0.46 s that `encodeTimeBase` closed), so it is
   a design of its own with its own measurements, the 25, 50 and 60 cases among them.
3. **Measure first what else it reaches**: the same plays on the Chromecast and the Pixel, and on
   the stick at 25 and 60 with even times, before choosing between 1 and 2.

**Recommended:** 3, then decide. It is the lead's to do alone, and it says whether 2 would repair
one stick or every television device.

## 3. The clock's step by device

**Background.** Simple draws a line shown or hidden at an instant, and a karaoke syllable's
lighting, on a clock of 50 ms (D691, D693); a fade, a move and a turn are the browser's own
animation since D699 and wait for no clock. The question left open with D691 was whether a weaker
device should have a longer step.

**What the numbers say.** On the stick, the weakest device measured, a film of 24 a second lost no
picture with the 50 ms clock running, in every play on two nights. The pictures it loses at 30 are
lost with the clock stopped. The Chromecast's trouble, measured for D706 §5, was its reading of the
film's time (standing, then jumping), which D708's steady time answers, not the step.

**Options.**

1. **One step for every device, 50 ms, as now.** Nothing to build or keep.
2. **A longer step on a device named weak.** Fewer draws on it. No measurement shows a picture
   saved by it, and near changes would be drawn later there.
3. **A step set by the film's rate.** The owner closed the like of it on 2026-12-13 ("I don't
   think we need to try taking the clock from the film's frames").

**Decided (the owner, 2026-12-14): 1, the question closed (D711).** It
comes back only when a device shows pictures lost with Simple on that
it keeps with subtitles off. That is the measure to take on any device that comes into doubt, on a
film of 24 a second.

## 4. Not measured

- **The lead's Pixel and Chromecast** at the three rates this night. The Chromecast's last
  measurement is D706's (a page at 29 frames a second, no picture lost on the first trial copies).
- **The stick with every effect and with words only** on the remade trials: the choosing by keys
  failed (§1). The first copies were measured with Simple on (the plan).
- **The 60 film**: its count means nothing on the stick, as before; the one line in the table is
  there to show it, a third "dropped" with the page untroubled.
