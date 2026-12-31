// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";
import type { components } from "@orpheum/sdk/gen/api";
import type { SoundTrack } from "@orpheum/sdk/playback-sound";
import { languageName } from "@orpheum/sdk/subtitle-track";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useIsGuest } from "./play-guest.ts";
import { useFilePreferenceWrites } from "./file-preferences.ts";
import { problemText } from "./problem.ts";
import type { ActionChoice } from "./route-chooser-model.ts";
import { useSoundPart } from "./sound-panel.ts";
import type { AudioTrack } from "./audio-track.ts";
import type { AudioChoice } from "./audio-track.ts";
import type { TargetAudio, TrackAskedBy } from "./playback-target.ts";

/** The server's decision on how a file plays, as play.tsx names it. */
type PlaybackDecision = components["schemas"]["StartPlaybackOutputBody"];

/**
 * Has a cast's remote show the file's tracks and the one chosen, and choose among them, a choice
 * there made by choose as one here is (sound-panel.ts).
 */
function useTracksWorkedByARemote(
  tracks: readonly AudioTrack[],
  chosenStreamId: number | undefined,
  choose: AudioChoice["choose"],
): void {
  const shownTracks = useMemo(() => tracks.map(soundTrackOf), [tracks]);
  useSoundPart({ kind: "audioTrack", streamId: chosenStreamId, tracks: shownTracks }, (choice) => {
    const track = tracks.find(
      (each) => choice.kind === "audioTrack" && each.streamId === choice.streamId,
    );
    if (track !== undefined) {
      choose(track, "remote");
    }
  });
}

/** A track as a remote names it, its stream and what labels it (audioTrackLabel). */
export function soundTrackOf(track: AudioTrack): SoundTrack {
  return {
    streamId: track.streamId,
    language: track.language,
    ...(track.containerTitle === undefined ? {} : { containerTitle: track.containerTitle }),
    kind: track.kind,
  };
}

/** A track's name in the menu: its language, its container's title, and its kind when not plain. */
export function audioTrackLabel(
  track: {
    readonly language: string;
    readonly containerTitle?: string | undefined;
    readonly kind: AudioTrack["kind"];
  },
  viewerLanguage: string,
  words: { unknownLanguage: string; commentary: string; described: string },
): string {
  const parts = [
    track.language === "" ? words.unknownLanguage : languageName(track.language, viewerLanguage),
  ];
  if (track.containerTitle !== undefined && track.containerTitle !== "") {
    parts.push(track.containerTitle);
  }
  if (track.kind === "commentary") {
    parts.push(words.commentary);
  } else if (track.kind === "described") {
    parts.push(words.described);
  }
  return parts.join(" · ");
}

/** What the choice of a file's audio track is of, and what plays a track chosen. */
interface AudioChoiceWays {
  readonly fileId: number;
  readonly decision: PlaybackDecision;
  readonly onChosen: (track: AudioTrack, askedBy: TrackAskedBy) => void;
}

/**
 * The choice of a file's audio track, starting with the track the playback starts with. A choice is
 * kept for the person, and then onChosen() plays it, told who asked; a choice of the track playing,
 * the chosen or else the first, does nothing, here alone, so no press or remote repeats a switch
 * (D903 §3). A cast's remote shows the tracks and chooses among them whether or not a menu is drawn
 * (sound-panel.ts).
 */
export function useAudioChoice(props: AudioChoiceWays): AudioChoice {
  const { t } = useTranslation();
  const writes = useFilePreferenceWrites();
  const [chosenStreamId, setChosenStreamId] = useState(props.decision.startingAudioStreamId);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const tracks = useMemo(() => props.decision.audioTracks ?? [], [props.decision.audioTracks]);
  // A guest keeps no choice, a person's preferences refused it (D469 §4, D471): it plays one.
  const isGuest = useIsGuest();
  const choose = (track: AudioTrack, askedBy: TrackAskedBy): void => {
    if (track.streamId === (chosenStreamId ?? tracks[0]?.streamId)) {
      return;
    }
    setProblem(undefined);
    setChosenStreamId(track.streamId);
    (isGuest ? Promise.resolve() : writes.keepAudioChoice(props.fileId, track.streamId)).then(
      () => {
        props.onChosen(track, askedBy);
      },
      (cause: unknown) => {
        setProblem(problemText(t, cause));
      },
    );
  };
  useTracksWorkedByARemote(tracks, chosenStreamId, choose);
  return { tracks, chosenStreamId, choose, problem };
}

/**
 * The rows of a target's audio tracks (D903 §2), the one playing current, each choosing its track
 * as a menu's press: 💬's Sound track, here and on a castee alike; none before the target says them.
 */
export function useAudioRows(audio: TargetAudio | undefined): readonly ActionChoice[] {
  const { t, i18n } = useTranslation();
  if (audio === undefined) {
    return [];
  }
  const words = {
    unknownLanguage: t("play.audio.unknownLanguage"),
    commentary: t("play.audio.commentary"),
    described: t("play.audio.described"),
  };
  return audio.tracks.map((track): ActionChoice => ({
    key: String(track.streamId),
    label: audioTrackLabel(track, i18n.language, words),
    isCurrent: track.streamId === audio.currentStreamId,
    onChoose: () => {
      audio.choose(track.streamId, "menu");
    },
  }));
}
