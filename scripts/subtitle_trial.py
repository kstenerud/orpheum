#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Generates the subtitle trial: one synthetic video whose ASS track tries everything a
# ABOUTME: cue can do, with libass's own drawing of it inset in the picture to compare against.
"""Build `<dest>/Subtitle trial/Subtitle trial.mkv` with the pinned FFmpeg: nothing copyrighted.

The film is a run of trials, each a few seconds long and each trying one thing a subtitle can do:
short and back-to-back cues, overlaps, long lines, the nine alignments, placed, moving, fading,
shown-by-transform, karaoke, turned and layered lines, a drawing, a sign moved frame by frame, and
all of them at once. It exists so a device's way of drawing subtitles is judged by eye against the
truth, above all the step of Simple's clock (D691, D693).

What the picture shows, all of it burned in:

* **Top left:** the trial's number and name, and what to look for.
* **Under it:** one box per cue, lit exactly while that cue is due, in the trials of timing.
* **Left edge:** the video's own time, to the millisecond.
* **Top right:** the whole picture again, small, with the same subtitles drawn by libass. This is
  what the file means; the player's own drawing lies over the full picture.

A tick sounds at every whole second. The file carries two subtitle tracks: the ASS one, and a plain
SRT one holding the trials of timing, overlap and length only, for the browser's own cues.

Times are whole centiseconds throughout, as ASS writes them.
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

WIDTH, HEIGHT = 1280, 720
# The pictures a second the trial is made at, a file each: a film's two usual rates, and the rare 60.
RATES = (24, 30, 60)
INSET_WIDTH, INSET_HEIGHT = 512, 288
LEAD = 100  # centiseconds of quiet before a trial's first cue, to read its label in

HEADER = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {WIDTH}
PlayResY: {HEIGHT}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,sans-serif,44,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,3,0,2,40,40,40,1
Style: Sign,sans-serif,40,&H0000FFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,0,5,40,40,40,1
Style: Top,sans-serif,40,&H00FFFF00,&H000000FF,&H00000000,&H80000000,0,-1,0,0,100,100,0,0,1,3,0,8,40,40,40,1
Style: Turned,sans-serif,40,&H0000FF00,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,15,1,3,0,5,40,40,40,1
Style: Karaoke,sans-serif,44,&H0000FFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,3,0,2,40,40,120,1
Style: Label,sans-serif,24,&H00C0C0C0,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,2,0,7,16,16,12,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

LONG_LINE = (
    "This line is long enough that no screen holds it in one row, so it has to be broken by "
    "whoever draws it, and the rows it is broken into should be about as long as each other."
)


@dataclass(frozen=True)
class Cue:
    """One line of the trial; its times are centiseconds from the trial's first cue."""

    start: int
    end: int
    text: str
    style: str = "Default"
    layer: int = 0


@dataclass(frozen=True)
class Trial:
    name: str
    look_for: str
    cues: tuple[Cue, ...]
    is_timed_by_boxes: bool = False
    is_plain_too: bool = False

    @property
    def length(self) -> int:
        """The trial's whole length: the quiet before, its cues, and a second after."""
        return LEAD + max(cue.end for cue in self.cues) + 100


def stamp(centiseconds: int) -> str:
    """A time as ASS writes it: h:mm:ss.cc."""
    seconds, cs = divmod(centiseconds, 100)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours}:{minutes:02d}:{seconds:02d}.{cs:02d}"


def srt_stamp(centiseconds: int) -> str:
    """A time as SRT writes it: hh:mm:ss,mmm."""
    return "0" + stamp(centiseconds).replace(".", ",") + "0"


def one_after_another(texts: list[str], length: int, gap: int = 0, start: int = 0) -> list[Cue]:
    """Cues of one length, each starting gap after the one before ends."""
    return [Cue(start + i * (length + gap), start + i * (length + gap) + length, text)
            for i, text in enumerate(texts)]


def starts_and_ends() -> Trial:
    cues, at = [], 0
    for length in (100, 50, 20, 10, 5, 2):
        cues.append(Cue(at, at + length, f"{length * 10} ms"))
        at += length + 80
    return Trial("Short cues", "Each line shows as long as its box is lit: 1000 ms down to 20 ms.",
                 tuple(cues), is_timed_by_boxes=True, is_plain_too=True)


def back_to_back() -> Trial:
    cues = one_after_another(["A", "B", "C", "D"], 50)
    at = 280
    for gap in (1, 5, 10):
        cues += one_after_another([f"before a gap of {gap * 10} ms", f"after a gap of {gap * 10} ms"],
                                  60, gap, at)
        at += 200
    return Trial("Back to back", "A to D with no gap, never two at once nor none; then three gaps.",
                 tuple(cues), is_timed_by_boxes=True, is_plain_too=True)


def rapid_fire() -> Trial:
    tenths = one_after_another([f"tenth {n}" for n in range(1, 31)], 10)
    frames = [Cue(350 + round(n * 100 / 24), 350 + round((n + 1) * 100 / 24), f"frame {n + 1}")
              for n in range(48)]
    return Trial("Rapid fire", "30 cues of a tenth of a second, then 48 of one film frame each.",
                 (*tenths, *frames), is_timed_by_boxes=True, is_plain_too=True)


def overlaps() -> Trial:
    return Trial("Overlaps at the foot", "Three speakers stacked; none moves as another comes or goes.", (
        Cue(0, 400, "First speaker, on screen for four seconds."),
        Cue(100, 300, "Second speaker, from second one to three."),
        Cue(200, 500, "Third speaker, from second two to five."),
    ), is_timed_by_boxes=True, is_plain_too=True)


def lengths() -> Trial:
    return Trial("Long and short lines", "One letter; a line broken by the player; three rows; one long word.", (
        Cue(0, 150, "I"),
        Cue(200, 600, LONG_LINE),
        Cue(650, 900, "A first row\\Na second row that is rather longer\\Na third"),
        Cue(950, 1200, "Pneumonoultramicroscopicsilicovolcanoconiosis" * 2),
    ), is_plain_too=True)


def inline_styling() -> Trial:
    return Trial("Styling inside a line", "Italic, bold, underline, colour, size; compare with the inset.", (
        Cue(0, 250, "Plain, {\\i1}italic{\\i0}, {\\b1}bold{\\b0}, {\\u1}underlined{\\u0}, {\\s1}struck{\\s0}."),
        Cue(300, 550, "{\\c&H0000FF&}Red, {\\c&H00FF00&}green, {\\c&HFF0000&}blue, {\\r}and back."),
        Cue(600, 850, "{\\fs24}small {\\fs44}usual {\\fs72}large"),
        Cue(900, 1150, "{\\bord8\\3c&H0000FF&}A thick red outline{\\r} and {\\shad6}a shadow."),
    ))


def alignments() -> Trial:
    names = ("bottom left", "bottom middle", "bottom right", "middle left", "centre", "middle right",
             "top left", "top middle", "top right")
    return Trial("The nine alignments", "Nine lines at once, each where its name says.", tuple(
        Cue(0, 500, f"{{\\an{n + 1}}}{name}") for n, name in enumerate(names)
    ))


def placed() -> Trial:
    points = ((200, 420), (640, 300), (1000, 600), (320, 640), (640, 500))
    cues = [Cue(i * 50, 500, f"{{\\pos({x},{y})}}placed at {x},{y}", "Sign") for i, (x, y) in enumerate(points)]
    return Trial("Placed lines", "Five signs, one more each half second, each at its point.", tuple(cues))


def moving() -> Trial:
    return Trial("Moving lines", "Smooth in the inset; the player's steps are its clock's.", (
        Cue(0, 400, "{\\move(100,400,1100,400)}across in four seconds", "Sign"),
        Cue(450, 500, "{\\move(100,500,1100,500)}across in half a second", "Sign"),
        Cue(550, 950, "{\\move(200,620,1000,440,1000,3000)}waits, moves for two seconds, waits", "Sign"),
        Cue(1000, 1400, "{\\move(100,440,1100,440)}one way", "Sign"),
        Cue(1000, 1400, "{\\move(1100,560,100,560)}the other way", "Sign"),
    ))


def fades() -> Trial:
    return Trial("Fades", "In and out over 200 ms, over a second, and by the long form.", (
        Cue(0, 200, "{\\fad(200,200)}fades in and out over 200 ms"),
        Cue(250, 550, "{\\fad(1000,1000)}fades in and out over a second"),
        Cue(600, 1000, "{\\fade(255,0,255,0,1000,3000,4000)}in for a second, out for the last"),
        Cue(1050, 1250, "{\\fad(0,1500)}fades out for most of its time"),
    ))


def over_itself() -> Trial:
    here = "\\an5\\pos(640,420)"
    return Trial("A line fading in over itself", "Light to dark in place: no jump, no gap (D691).", (
        Cue(0, 300, f"{{{here}\\fad(500,500)}}The same words at the same point"),
        Cue(250, 550, f"{{{here}\\c&H202020&\\3c&HFFFFFF&\\fad(500,500)}}The same words at the same point"),
        Cue(500, 800, f"{{{here}\\fad(500,500)}}The same words at the same point"),
    ))


def transforms() -> Trial:
    return Trial("Shown and hidden by a transform", "The line is on screen only where it says.", (
        Cue(0, 300, "{\\alpha&HFF&\\t(1000,1000,\\alpha&H00&)}appears at one second"),
        Cue(350, 650, "{\\t(1000,1000,\\alpha&HFF&)}disappears at one second"),
        Cue(700, 1000, "{\\alpha&HFF&\\t(500,1500,\\alpha&H00&)}fades in from 0.5 s to 1.5 s"),
        Cue(1050, 1350, "{\\t(0,3000,\\c&H0000FF&\\fs72)}turns red and grows (the inset's)"),
    ))


def karaoke() -> Trial:
    beats = "".join(f"{{\\k50}}{word} " for word in ("each", "word", "lights", "at", "its", "half", "second"))
    sweeps = "".join(f"{{\\kf100}}{word} " for word in ("each", "sweeps", "for", "a", "second"))
    outlines = "".join(f"{{\\ko50}}{word} " for word in ("outlines", "come", "one", "by", "one"))
    return Trial("Karaoke", "Whole words by the beat, then swept, then by their outlines.", (
        Cue(0, 400, beats, "Karaoke"),
        Cue(450, 1000, sweeps, "Karaoke"),
        Cue(1050, 1350, outlines, "Karaoke"),
    ))


def turned() -> Trial:
    return Trial("Turned lines", "Each at its angle, about its own point.", (
        Cue(0, 400, "{\\pos(300,440)}turned 15 degrees by its style", "Turned"),
        Cue(0, 400, "{\\pos(900,440)\\frz-30}turned 30 degrees the other way", "Sign"),
        Cue(450, 850, "{\\pos(120,450)\\frz90}up the left side", "Sign"),
        Cue(450, 850, "{\\pos(640,500)\\frz180}upside down", "Sign"),
        Cue(900, 1300, "{\\pos(640,460)\\t(\\frz360)}turning the whole time (the inset's)", "Sign"),
    ))


def drawing() -> Trial:
    square = "m 0 0 l 200 0 200 120 0 120"
    return Trial("A drawing", "The inset shows a box behind the sign; Simple leaves it out.", (
        Cue(0, 400, f"{{\\an7\\pos(540,400)\\c&H804000&\\p1}}{square}{{\\p0}}"),
        Cue(0, 400, "{\\pos(640,460)}a sign on a box", "Sign", 1),
    ))


def layers() -> Trial:
    here = "\\pos(640,440)"
    return Trial("One line in layers", "One sign with a wide soft edge, not two signs apart.", (
        Cue(0, 400, f"{{{here}\\bord10\\blur6\\3c&HFF8000&\\1a&HFF&}}LAYERED SIGN", "Sign", 0),
        Cue(0, 400, f"{{{here}\\bord0}}LAYERED SIGN", "Sign", 1),
    ))


def over_the_foot() -> Trial:
    return Trial("A sign where speech stands", "The sign and the speech are both readable.", (
        Cue(0, 500, "Speech at the foot, there the whole time."),
        Cue(100, 400, "{\\an2\\pos(640,680)}a sign placed at the foot", "Sign"),
        Cue(200, 400, "A second speaker joins."),
    ))


def frame_by_frame() -> Trial:
    """A sign typeset one film frame at a time, as a file follows a moving picture."""
    cues = []
    for n in range(120):
        x, y = 200 + n * 7, 460 + round(60 * ((n % 48) / 24 - 1) ** 2)
        cues.append(Cue(round(n * 100 / 24), round((n + 1) * 100 / 24), f"{{\\pos({x},{y})}}frame by frame", "Sign"))
    return Trial("A sign moved frame by frame", "120 cues of one frame each; the sign bounces along.",
                 tuple(cues))


def all_at_once() -> Trial:
    cues = list(one_after_another([f"Speech changes every half second: {n}" for n in range(1, 17)], 50))
    for n in range(4):
        y, late = 330 + n * 60, n * 13 + 7
        cues.append(Cue(late, 780, f"{{\\move(150,{y},1130,{y})\\fad(700,700)}}moving and fading {n + 1}", "Sign"))
    cues.append(Cue(33, 780, "{\\an8\\k40}each {\\k40}beat {\\k40}lights {\\k40}one {\\k40}word " * 3, "Top"))
    cues.append(Cue(61, 780, "{\\pos(250,600)\\frz20\\fad(1000,1000)}turned and fading", "Sign"))
    cues.append(Cue(97, 780, "{\\pos(1030,600)\\alpha&HFF&\\t(2000,2000,\\alpha&H00&)}shown after two seconds", "Sign"))
    return Trial("Everything at once", "Seven lines changing on their own times under speech.", tuple(cues))


def trials() -> list[Trial]:
    return [starts_and_ends(), back_to_back(), rapid_fire(), overlaps(), lengths(), inline_styling(),
            alignments(), placed(), moving(), fades(), over_itself(), transforms(), karaoke(), turned(),
            drawing(), layers(), over_the_foot(), frame_by_frame(), all_at_once()]


def starts_of(plan: list[Trial]) -> list[int]:
    """Where each trial's first cue is due, in the film's own centiseconds."""
    starts, at = [], 0
    for trial in plan:
        starts.append(at + LEAD)
        at += trial.length
    return starts


def event(cue: Cue, offset: int) -> str:
    return (f"Dialogue: {cue.layer},{stamp(offset + cue.start)},{stamp(offset + cue.end)},"
            f"{cue.style},,0,0,0,,{cue.text}\n")


def subtitles_of(plan: list[Trial]) -> str:
    """The ASS track: every trial's cues at the film's times."""
    return HEADER + "".join(event(cue, start) for trial, start in zip(plan, starts_of(plan), strict=True)
                            for cue in trial.cues)


def box(cue: Cue, slot: int) -> Cue:
    """A square lit while cue is due, in one of eight places so that neighbours are told apart."""
    x = 16 + slot * 56
    return Cue(cue.start, cue.end, f"{{\\pos({x},84)\\c&H00FF00&\\bord0\\p1}}m 0 0 l 48 0 48 48 0 48{{\\p0}}", "Label")


HAND_TURN = 200  # centiseconds the hand takes to go round: upright on even seconds, 3 degrees a picture at 60


def hand(length: int) -> list[Cue]:
    """A hand going round evenly for length, and its four marks: a picture dropped or held shows in it."""
    x, y, reach = 80, 380, 56
    marks = [(x - 3, y - reach - 12), (x + reach + 6, y - 3), (x - 3, y + reach + 6), (x - reach - 12, y - 3)]
    drawn = [Cue(0, length, f"{{\\pos({mx},{my})\\c&H808080&\\bord0\\p1}}m 0 0 l 6 0 6 6 0 6{{\\p0}}", "Label")
             for mx, my in marks]
    degrees = -360 * length // HAND_TURN  # clockwise, which ASS counts down
    turning = f"\\pos({x - 3},{y - reach})\\org({x},{y})\\c&HFFFFFF&\\bord0\\p1\\t(\\frz{degrees})"
    return [*drawn, Cue(0, length, f"{{{turning}}}m 0 0 l 6 0 6 {reach} 0 {reach}{{\\p0}}", "Label")]


def labels_of(plan: list[Trial]) -> str:
    """What is burned into the picture: the hand, each trial's name, what to look for, and its boxes."""
    out = [HEADER, *(event(cue, 0) for cue in hand(sum(trial.length for trial in plan)))]
    for number, (trial, start) in enumerate(zip(plan, starts_of(plan), strict=True), 1):
        words = f"{number} of {len(plan)}: {trial.name}\\N{{\\fs18\\b0}}{trial.look_for}"
        out.append(event(Cue(-LEAD, trial.length - LEAD, words, "Label"), start))
        if trial.is_timed_by_boxes:
            out += [event(box(cue, i % 8), start) for i, cue in enumerate(trial.cues)]
    return "".join(out)


def plain_of(plan: list[Trial]) -> str:
    """The SRT track: the words alone of the trials a browser's own cues can show."""
    blocks = []
    for trial, start in zip(plan, starts_of(plan), strict=True):
        for cue in trial.cues if trial.is_plain_too else ():
            words = re.sub(r"\{[^}]*\}", "", cue.text).replace("\\N", "\n")
            blocks.append(f"{len(blocks) + 1}\n{srt_stamp(start + cue.start)} --> "
                          f"{srt_stamp(start + cue.end)}\n{words}\n")
    return "\n".join(blocks)


def picture(seconds: int, rate: int) -> str:
    """The filter graph at rate pictures a second: the labelled picture, its clock and rate, and libass's
    drawing of the track inset in it."""
    clock = (f"drawtext=font=monospace:fontsize=28:fontcolor=0xC0C0C0:x=16:y=250:"
             f"text='%{{pts\\:hms}}  {rate} a second'")
    return (
        f"color=c=0x20242A:s={WIDTH}x{HEIGHT}:r={rate}:d={seconds},"
        f"drawgrid=w=160:h=90:t=1:c=0x343A42,{clock},ass=labels.ass,split[whole][small];"
        f"[small]ass=subtitle.ass,scale={INSET_WIDTH}:{INSET_HEIGHT},"
        "drawbox=c=0x808080:t=2[inset];"
        "[whole][inset]overlay=W-w-16:16,format=yuv420p[picture]"
    )


def ffmpeg_args(ffmpeg: Path, seconds: int, rate: int, out: Path) -> list[str]:
    tick = f"aevalsrc=exprs=0.4*sin(2*PI*1000*t)*lt(mod(t\\,1)\\,0.04):s=48000:d={seconds}"
    return [
        str(ffmpeg), "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", tick, "-i", "subtitle.ass", "-i", "plain.srt",
        "-filter_complex", picture(seconds, rate),
        "-map", "[picture]", "-map", "0:a", "-map", "1:s", "-map", "2:s",
        "-c:v", "libx264", "-preset", "medium", "-profile:v", "high", "-crf", "20", "-g", str(rate * 2),
        "-c:a", "aac", "-ac", "2", "-b:a", "128k", "-c:s:0", "ass", "-c:s:1", "srt",
        "-metadata:s:a:0", "language=eng",
        "-metadata:s:s:0", "language=eng", "-metadata:s:s:0", "title=Every effect",
        "-metadata:s:s:1", "language=eng", "-metadata:s:s:1", "title=Words only",
        "-t", str(seconds), str(out),
    ]


def build(ffmpeg_dir: Path, dest: Path) -> list[Path]:
    """Makes the trial once at each of RATES, each a film of its own in dest."""
    plan = trials()
    seconds = -(-sum(trial.length for trial in plan) // 100)
    made = []
    with tempfile.TemporaryDirectory() as work:
        # FFmpeg runs in the folder of the scripts, so that no filter needs a path escaped.
        Path(work, "subtitle.ass").write_text(subtitles_of(plan))
        Path(work, "labels.ass").write_text(labels_of(plan))
        Path(work, "plain.srt").write_text(plain_of(plan))
        for rate in RATES:
            out = out_of(dest, rate)
            out.parent.mkdir(parents=True, exist_ok=True)
            done = subprocess.run(ffmpeg_args(ffmpeg_dir.resolve() / "ffmpeg", seconds, rate, out), cwd=work,
                                  capture_output=True, text=True, check=False)
            if done.returncode != 0:
                out.unlink(missing_ok=True)
                raise SystemExit(f"FFmpeg failed:\n{done.stderr[-2000:]}")
            made.append(out)
    return made


def out_of(dest: Path, rate: int) -> Path:
    """The file of the trial at rate pictures a second, in a folder of its name, as a film is kept."""
    name = f"Subtitle trial {rate}"
    return (dest / name / f"{name}.mkv").resolve()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--ffmpeg-dir", required=True, type=Path)
    ap.add_argument("--dest", required=True, type=Path)
    args = ap.parse_args()
    for out in build(args.ffmpeg_dir, args.dest):
        print(f"subtitle trial: {out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
