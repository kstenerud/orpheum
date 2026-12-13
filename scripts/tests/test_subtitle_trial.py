# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for scripts/subtitle_trial.py: the trial's cues stand at the film's times, no
# ABOUTME: trial runs into the next, and the picture's labels and the plain track follow them.
import re
import sys
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "scripts"))
import subtitle_trial  # noqa: E402
from subtitle_trial import Cue, Trial  # noqa: E402

TWO = [
    Trial("first", "one cue", (Cue(0, 150, "{\\i1}one{\\i0}\\Ntwo"),), is_timed_by_boxes=True, is_plain_too=True),
    Trial("second", "a sign", (Cue(20, 40, "{\\pos(1,2)}sign", "Sign", 1),)),
]


def events_of(script: str) -> list[str]:
    return [line for line in script.splitlines() if line.startswith("Dialogue:")]


class Stamps(unittest.TestCase):
    def test_a_time_is_written_as_ass_writes_it(self) -> None:
        self.assertEqual(subtitle_trial.stamp(0), "0:00:00.00")
        self.assertEqual(subtitle_trial.stamp(366_105), "1:01:01.05")

    def test_a_time_is_written_as_srt_writes_it(self) -> None:
        self.assertEqual(subtitle_trial.srt_stamp(6_105), "00:01:01,050")


class TheFilmsTimes(unittest.TestCase):
    def test_a_trial_starts_a_lead_after_the_one_before_ends(self) -> None:
        # The first: a second's lead, 1.5 s of cue, a second after; the second's lead follows.
        self.assertEqual(subtitle_trial.starts_of(TWO), [100, 450])

    def test_a_cue_stands_at_its_trials_start_with_its_style_and_layer(self) -> None:
        self.assertEqual(events_of(subtitle_trial.subtitles_of(TWO)), [
            "Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,{\\i1}one{\\i0}\\Ntwo",
            "Dialogue: 1,0:00:04.70,0:00:04.90,Sign,,0,0,0,,{\\pos(1,2)}sign",
        ])

    def test_every_style_a_cue_names_is_in_the_script(self) -> None:
        script = subtitle_trial.subtitles_of(subtitle_trial.trials())
        styles = set(re.findall(r"^Style: ([^,]+),", script, re.MULTILINE))
        for trial in subtitle_trial.trials():
            for cue in trial.cues:
                self.assertIn(cue.style, styles, trial.name)

    def test_no_cue_of_the_real_trials_ends_before_it_starts(self) -> None:
        for trial in subtitle_trial.trials():
            for cue in trial.cues:
                self.assertLess(cue.start, cue.end, f"{trial.name}: {cue.text}")
                self.assertGreaterEqual(cue.start, 0, f"{trial.name}: {cue.text}")


class ThePicturesLabels(unittest.TestCase):
    def test_a_trials_label_shows_for_the_whole_trial_and_no_longer(self) -> None:
        labels = events_of(subtitle_trial.labels_of(TWO))
        self.assertIn("Dialogue: 0,0:00:00.00,0:00:03.50,Label,,0,0,0,,1 of 2: first\\N{\\fs18\\b0}one cue", labels)
        self.assertIn("Dialogue: 0,0:00:03.50,0:00:05.90,Label,,0,0,0,,2 of 2: second\\N{\\fs18\\b0}a sign", labels)

    def test_a_box_is_lit_for_a_cues_own_time_only_in_a_trial_timed_by_boxes(self) -> None:
        boxes = [line for line in events_of(subtitle_trial.labels_of(TWO)) if "c&H00FF00&" in line]
        self.assertEqual(len(boxes), 1)
        self.assertTrue(boxes[0].startswith("Dialogue: 0,0:00:01.00,0:00:02.50,Label,"), boxes[0])

    def test_a_hand_goes_round_evenly_every_two_seconds_for_the_whole_film(self) -> None:
        hands = [line for line in events_of(subtitle_trial.labels_of(TWO)) if "\\t(" in line]
        # TWO is 5.9 s long: 2.95 turns clockwise, 1062 degrees.
        self.assertEqual(len(hands), 1)
        self.assertTrue(hands[0].startswith("Dialogue: 0,0:00:00.00,0:00:05.90,Label,"), hands[0])
        self.assertIn("\\org(80,380)", hands[0])
        self.assertIn("\\t(\\frz-1062)", hands[0])

    def test_neighbouring_cues_light_different_boxes(self) -> None:
        self.assertNotEqual(subtitle_trial.box(Cue(0, 1, "a"), 0).text, subtitle_trial.box(Cue(0, 1, "a"), 1).text)


class ThePlainTrack(unittest.TestCase):
    def test_it_holds_the_words_alone_of_the_trials_marked_for_it(self) -> None:
        self.assertEqual(subtitle_trial.plain_of(TWO), "1\n00:00:01,000 --> 00:00:02,500\none\ntwo\n")


class ThePicture(unittest.TestCase):
    def test_the_inset_is_drawn_from_the_very_track_the_file_carries(self) -> None:
        args = subtitle_trial.ffmpeg_args(Path("ffmpeg"), 10, 24, Path("clip.mkv"))
        self.assertIn("subtitle.ass", args)
        self.assertIn("[small]ass=subtitle.ass,scale=512:288", subtitle_trial.picture(10, 24))

    def test_it_is_made_at_the_rate_asked_which_it_shows_with_a_keyframe_every_two_seconds(self) -> None:
        args = subtitle_trial.ffmpeg_args(Path("ffmpeg"), 10, 24, Path("clip.mkv"))
        self.assertEqual(args[args.index("-g") + 1], "48")
        self.assertIn(":r=24:d=10,", subtitle_trial.picture(10, 24))
        self.assertIn("  24 a second'", subtitle_trial.picture(10, 24))

    def test_a_film_is_made_for_each_of_a_films_usual_rates_and_for_sixty(self) -> None:
        self.assertEqual(subtitle_trial.RATES, (24, 30, 60))
        self.assertEqual([subtitle_trial.out_of(Path("/dest"), rate).name for rate in subtitle_trial.RATES],
                         ["Subtitle trial 24.mkv", "Subtitle trial 30.mkv", "Subtitle trial 60.mkv"])


if __name__ == "__main__":
    unittest.main()
