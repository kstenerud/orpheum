# What the look at fields found on staging (2026-12-25)

> **ABOUTME:** VQ493's list: every file D721's look at fields found woven or telecined on
> staging, by id, grouped by title and by picture, with the few to play first.

The look of D721 has looked at 6,145 of staging's files. It found 5,768 progressive, 373 woven and
3 telecined; one look failed. The 376 found are listed here for the owner to judge by eye (VQ493).
The look records and converts nothing (D721 §7).

**Read from** the staging core's `field_look` table, joined read-only to its files, titles and
probes, on 2026-12-25. Ids are file ids, and titles are named by their item id (a series' id for
an episode). A file plays at `/play/<fileId>` on staging.

**The field order is not known.** The core logged it in each `wovenFieldsFound` line, and those
lines have rotated out of the kept logs; `field_look` keeps the finding alone. A field order
wanted again needs the look run again on the files chosen.

## The classes, and what to play first

Playing 376 files is not a judgement anyone makes; the findings fall into seven kinds of picture,
and a class is judged by the files it holds of its largest titles. Play each at a place with
movement in Chrome on a computer, and say whether its picture shows comb lines on movement.

| Class | Files | Titles | Play these first |
| --- | --- | --- | --- |
| PAL standard definition, 25 | 170 | 1 | `/play/3652` (series 2817) |
| NTSC standard definition | 43 | 13 | `/play/5982` (series 5266), `/play/5963` (series 5244), `/play/1754` (series 941) |
| 1080 lines | 27 | 3 | `/play/18524` (series 645), `/play/12195` (series 5287), `/play/18317` (other video 20608, telecined) |
| 720 lines (progressive by its standard) | 10 | 8 | `/play/5112` (series 4219), `/play/2154` (series 1321), `/play/3178` (series 2407) |
| small or low-rate picture | 87 | 87 | `/play/4731` (series 3990), `/play/17075` (other video 19456), `/play/17078` (other video 19459) |
| film rate, 24 or 23.976 | 38 | 19 | `/play/2718` (series 1850, telecined), `/play/4895` (series 4165), `/play/2176` (series 1372) |
| other | 1 | 1 | `/play/2429` (series 1595) |

**Before playing,** two classes look false by their picture alone:

- **720 lines.** No broadcast standard interlaces 1280×720 or 960×720; a finding there is false
  unless the file was made strangely.
- **Small or low-rate pictures.** 87 files, all but one of them other videos, at 320×240 or
  smaller, most RealVideo at 15 pictures a second. The lead's guess, not measured: fields scaled
  that small blend rather than comb, and idet's thresholds misread the noise of such a picture.

Standard-definition PAL and NTSC, and 1080 lines at 25, are where real interlacing lives: those
classes are likeliest true. Series 2817 alone is 170 of the 376.

## Every file, by title

| Title | Files | Picture | Finding | File ids |
| --- | --- | --- | --- | --- |
| series 2817 | 170 | 720x576 hevc at 25 | woven 170 | listed below the table |
| series 645 | 25 | 1440x1080 hevc at 25 | woven 25 | 18524, 18526–18549 |
| series 5266 | 13 | 720x480 h264 at 29.3; 718x480 h264 at 29.3 … | woven 13 | 5982, 5984, 5986–5987, 5989–5997 |
| series 5244 | 11 | 720x480 h264 at 29.2; 716x480 h264 at 29.2 … | woven 11 | 5963–5967, 5970, 5974, 5976–5977, 5979–5980 |
| series 941 | 9 | 640x480 h264 at 30 | woven 9 | 1754, 1761, 1765–1766, 1768, 1772, 1774–1775, 1779 |
| series 1850 | 5 | 640x480 h264 at 24 | telecined 1, woven 4 | 2718, 2836, 2842, 2845, 2853 |
| series 4165 | 5 | 640x480 h264 at 24 | woven 5 | 4895, 4904, 4916, 4920, 4932 |
| series 1372 | 4 | 1920x1080 hevc at 24 | woven 4 | 2176–2177, 2180–2181 |
| series 2783 | 3 | 720x480 h264 at 24 | woven 3 | 3631, 3634, 3636 |
| series 4219 | 3 | 960x720 hevc at 24 | woven 2, telecined 1 | 5112, 5147, 5179 |
| series 5287 | 3 | 1920x1080 hevc at 24; 1920x1080 hevc at 30 | woven 3 | 12195, 12214, 12247 |
| series 359 | 2 | 720x306 hevc at 24 | woven 2 | 1191, 1196 |
| series 689 | 2 | 1920x1080 h264 at 24 | woven 2 | 1530–1531 |
| series 2335 | 2 | 720x306 hevc at 24 | woven 2 | 3115–3116 |
| series 3139 | 2 | 720x400 h264 at 24 | woven 2 | 3997, 4001 |
| series 3630 | 2 | 720x360 h264 at 24; 1920x960 hevc at 24 | woven 2 | 4375, 4396 |
| film 244 | 1 | 702x472 mpeg4 at 30 | woven 1 | 450 |
| other video 19456 | 1 | 240x180 h264 at 25 | woven 1 | 17075 |
| other video 19459 | 1 | 160x120 h264 at 25 | woven 1 | 17078 |
| other video 19461 | 1 | 160x120 h264 at 25 | woven 1 | 17080 |
| other video 19464 | 1 | 240x180 h264 at 25 | woven 1 | 17083 |
| other video 19466 | 1 | 240x180 h264 at 25 | woven 1 | 17085 |
| other video 19467 | 1 | 240x180 h264 at 25 | woven 1 | 17086 |
| other video 19469 | 1 | 240x180 h264 at 25 | woven 1 | 17088 |
| other video 19475 | 1 | 240x180 h264 at 25 | woven 1 | 17094 |
| other video 19478 | 1 | 240x180 h264 at 25 | woven 1 | 17097 |
| other video 19482 | 1 | 240x180 h264 at 25 | woven 1 | 17101 |
| other video 19484 | 1 | 240x180 h264 at 25 | woven 1 | 17103 |
| other video 19485 | 1 | 240x180 h264 at 25 | woven 1 | 17104 |
| other video 19486 | 1 | 240x180 h264 at 25 | woven 1 | 17105 |
| other video 19495 | 1 | 240x180 h264 at 25 | woven 1 | 17114 |
| other video 19497 | 1 | 240x180 h264 at 25 | woven 1 | 17116 |
| other video 19498 | 1 | 240x180 h264 at 25 | woven 1 | 17117 |
| other video 19507 | 1 | 240x180 h264 at 25 | woven 1 | 17126 |
| other video 19509 | 1 | 240x180 h264 at 25 | woven 1 | 17128 |
| other video 19514 | 1 | 240x180 h264 at 25 | woven 1 | 17133 |
| other video 19539 | 1 | 160x120 rv20 at 30 | woven 1 | 17158 |
| other video 19553 | 1 | 320x240 rv20 at 15 | woven 1 | 17172 |
| other video 19563 | 1 | 320x240 rv20 at 15 | woven 1 | 17182 |
| other video 19565 | 1 | 320x240 rv30 at 15 | woven 1 | 17184 |
| other video 19568 | 1 | 320x240 rv30 at 15 | woven 1 | 17187 |
| other video 19579 | 1 | 160x120 rv30 at 15 | woven 1 | 17198 |
| other video 19587 | 1 | 320x240 rv30 at 15 | woven 1 | 17206 |
| other video 19589 | 1 | 320x240 rv30 at 15 | woven 1 | 17208 |
| other video 19592 | 1 | 320x240 rv30 at 15 | woven 1 | 17211 |
| other video 19595 | 1 | 320x240 rv30 at 15 | woven 1 | 17214 |
| other video 19608 | 1 | 320x240 rv30 at 15 | woven 1 | 17227 |
| other video 19611 | 1 | 320x240 rv30 at 15 | woven 1 | 17230 |
| other video 19612 | 1 | 320x240 rv30 at 15 | woven 1 | 17231 |
| other video 19617 | 1 | 320x240 rv30 at 15 | woven 1 | 17236 |
| other video 19628 | 1 | 320x240 rv30 at 15 | woven 1 | 17247 |
| other video 19642 | 1 | 320x240 rv30 at 15 | woven 1 | 17261 |
| other video 19646 | 1 | 320x240 rv30 at 15 | woven 1 | 17265 |
| other video 19649 | 1 | 160x120 rv20 at 15 | woven 1 | 17268 |
| other video 19655 | 1 | 320x240 rv30 at 15 | woven 1 | 17274 |
| other video 19656 | 1 | 320x240 rv30 at 15 | woven 1 | 17275 |
| other video 19660 | 1 | 320x240 rv30 at 15 | woven 1 | 17279 |
| other video 19665 | 1 | 320x240 rv30 at 15 | woven 1 | 17284 |
| other video 19667 | 1 | 320x240 rv30 at 15 | woven 1 | 17286 |
| other video 19677 | 1 | 320x240 rv30 at 15 | woven 1 | 17294 |
| other video 19681 | 1 | 320x240 rv30 at 15 | woven 1 | 17298 |
| other video 19683 | 1 | 320x240 rv30 at 15 | woven 1 | 17300 |
| other video 19688 | 1 | 320x240 rv30 at 15 | woven 1 | 17305 |
| other video 19698 | 1 | 320x240 rv30 at 15 | woven 1 | 17315 |
| other video 19703 | 1 | 320x240 rv30 at 15 | woven 1 | 17320 |
| other video 19704 | 1 | 320x240 rv30 at 15 | woven 1 | 17321 |
| other video 19707 | 1 | 320x240 rv30 at 15 | woven 1 | 17324 |
| other video 19708 | 1 | 320x240 rv30 at 15 | woven 1 | 17325 |
| other video 19709 | 1 | 320x240 rv30 at 15 | woven 1 | 17326 |
| other video 19711 | 1 | 320x240 rv30 at 15 | woven 1 | 17328 |
| other video 19719 | 1 | 320x240 rv30 at 15 | woven 1 | 17336 |
| other video 19720 | 1 | 320x240 rv30 at 15 | woven 1 | 17337 |
| other video 19723 | 1 | 320x240 rv30 at 15 | woven 1 | 17340 |
| other video 19724 | 1 | 320x240 rv30 at 15 | woven 1 | 17341 |
| other video 19730 | 1 | 640x480 rv30 at 15 | woven 1 | 17347 |
| other video 19731 | 1 | 320x240 rv30 at 15 | woven 1 | 17348 |
| other video 19733 | 1 | 320x240 rv30 at 15 | woven 1 | 17350 |
| other video 19737 | 1 | 320x240 rv30 at 30 | woven 1 | 17354 |
| other video 19742 | 1 | 320x240 rv30 at 15 | woven 1 | 17359 |
| other video 19743 | 1 | 320x240 rv30 at 15 | woven 1 | 17360 |
| other video 19744 | 1 | 320x240 rv30 at 15 | woven 1 | 17361 |
| other video 19745 | 1 | 320x240 rv30 at 15 | woven 1 | 17362 |
| other video 19746 | 1 | 320x240 rv30 at 15 | woven 1 | 17363 |
| other video 19748 | 1 | 320x240 rv30 at 15 | woven 1 | 17365 |
| other video 19756 | 1 | 320x240 rv30 at 15 | woven 1 | 17373 |
| other video 19764 | 1 | 320x240 rv30 at 15 | woven 1 | 17381 |
| other video 19765 | 1 | 160x120 rv30 at 8 | woven 1 | 17382 |
| other video 19771 | 1 | 320x240 rv30 at 15 | woven 1 | 17387 |
| other video 19772 | 1 | 320x240 rv30 at 30 | woven 1 | 17388 |
| other video 19774 | 1 | 320x240 rv30 at 15 | woven 1 | 17390 |
| other video 19778 | 1 | 320x240 rv30 at 15 | woven 1 | 17394 |
| other video 19779 | 1 | 320x240 rv30 at 15 | woven 1 | 17395 |
| other video 19787 | 1 | 320x240 rv30 at 15 | woven 1 | 17403 |
| other video 19791 | 1 | 320x240 rv30 at 30 | woven 1 | 17407 |
| other video 19798 | 1 | 320x240 rv30 at 30 | woven 1 | 17414 |
| other video 19834 | 1 | 320x240 rv30 at 15 | woven 1 | 17450 |
| other video 19841 | 1 | 320x240 rv30 at 15 | woven 1 | 17457 |
| other video 19858 | 1 | 320x240 rv30 at 15 | woven 1 | 17472 |
| other video 19874 | 1 | 320x240 rv30 at 15 | woven 1 | 17488 |
| other video 19905 | 1 | 320x240 rv30 at 15 | woven 1 | 17519 |
| other video 19941 | 1 | 320x240 rv40 at 24 | woven 1 | 17555 |
| other video 19983 | 1 | 320x240 rv40 at 24 | woven 1 | 17595 |
| other video 20210 | 1 | 720x480 mpeg4 at 30 | woven 1 | 18200 |
| other video 20212 | 1 | 640x480 h264 at 30 | woven 1 | 18202 |
| other video 20560 | 1 | 640x480 mpeg4 at 24 | woven 1 | 18269 |
| other video 20561 | 1 | 720x480 mpeg4 at 30 | woven 1 | 18270 |
| other video 20597 | 1 | 640x480 h264 at 30 | woven 1 | 18306 |
| other video 20608 | 1 | 1440x1080 h264 at 30 | telecined 1 | 18317 |
| other video 20673 | 1 | 1280x720 h264 at 24 | woven 1 | 18382 |
| other video 20683 | 1 | 1280x720 h264 at 24 | woven 1 | 18392 |
| other video 20684 | 1 | 1280x720 h264 at 24 | woven 1 | 18393 |
| other video 20691 | 1 | 1280x720 h264 at 24 | woven 1 | 18400 |
| other video 20733 | 1 | 1280x720 h264 at 24 | woven 1 | 18442 |
| other video 20759 | 1 | 424x240 h264 at 29.9 | woven 1 | 18468 |
| other video 20762 | 1 | 424x240 h264 at 29.9 | woven 1 | 18471 |
| other video 20772 | 1 | 316x240 h264 at 15 | woven 1 | 18481 |
| other video 20796 | 1 | 640x480 h264 at 30 | woven 1 | 18505 |
| other video 20797 | 1 | 640x480 h264 at 30 | woven 1 | 18506 |
| series 680 | 1 | 1920x1080 hevc at 24 | woven 1 | 1541 |
| series 758 | 1 | 640x480 h264 at 30 | woven 1 | 1584 |
| series 982 | 1 | 720x400 h264 at 24 | woven 1 | 1943 |
| series 1031 | 1 | 640x480 h264 at 30 | woven 1 | 1809 |
| series 1139 | 1 | 720x404 h264 at 24 | woven 1 | 1953 |
| series 1321 | 1 | 1280x720 h264 at 24 | woven 1 | 2154 |
| series 1530 | 1 | 720x400 hevc at 24 | woven 1 | 2336 |
| series 1595 | 1 | 720x540 mpeg4 at 30 | woven 1 | 2429 |
| series 2407 | 1 | 1280x720 h264 at 24 | woven 1 | 3178 |
| series 2720 | 1 | 1280x640 h264 at 24 | woven 1 | 3484 |
| series 3942 | 1 | 640x480 mpeg4 at 30 | woven 1 | 4692 |
| series 3990 | 1 | 640x368 mpeg4 at 25 | woven 1 | 4731 |
| series 4034 | 1 | 720x400 h264 at 24 | woven 1 | 4765 |


Series 2817's files: 3652, 3655, 3657–3659, 3661–3665, 3667–3668, 3671–3672, 3674, 3677–3682, 3688,
3690–3696, 3698, 3700–3701, 3704–3705, 3708–3711, 3715–3717, 3719–3723, 3725–3730, 3732, 3734–3737,
3739, 3741–3742, 3745, 3748–3750, 3753–3754, 3756–3765, 3767, 3770, 3773, 3776–3780, 3783–3787,
3789–3791, 3793, 3795–3797, 3799–3837, 3840–3842, 3873, 3877–3880, 3883–3886, 3913, 3915–3918,
3920–3930, 3956, 3958, 3960–3961, 3963–3964, 3966.
