// SPDX-License-Identifier: MPL-2.0

/**
 * The playback target's tracks part (D903 §1): the film's audio and subtitle tracks, here mapped
 * from the page's tracks (PlayerTracks) and on a castee from what it reports, each into the shapes a
 * castee already speaks, so one 💬 draws both. Carrying a choice out stays where it was: here below
 * PlayerTracksProvider, in @orpheum/player; on a castee, the castee itself.
 */

import type { PlaybackReport } from "@orpheum/sdk/together";
import type { CasteeSubtitle, PlaybackTracks } from "@orpheum/sdk/playback-tracks";
import { subtitleTrackKey, type LabelledSubtitle } from "@orpheum/sdk/subtitle-track";

import { useAsPressed } from "./as-pressed.ts";
import { soundTrackOf } from "./audio-tracks.ts";
import type { ReceiverChoices } from "./cast-remote-keep.ts";
import type { TargetAudio, TargetSubtitles, TargetTracks } from "./playback-target.ts";
import type { PlayerTracks } from "./player-tracks-context.ts";
import type { SubtitleTrack } from "./subtitle-choice.ts";
import { useTrackLabel } from "./subtitle-label.ts";

/** A target that says no tracks: a video here outside a film's tracks, a castee before it reports. */
export const noTracks: TargetTracks = {
  audio: undefined,
  subtitles: undefined,
  problem: undefined,
};

/**
 * The video here's tracks as its target holds them: the page's audio tracks, the one playing the
 * chosen, else the first, which plays with none chosen; its subtitle tracks, each named by labelOf,
 * a track with no key left out (D903 §2), as a remote's list leaves it; none outside a film's tracks.
 */
export function hereTracksOf(
  tracks: PlayerTracks | undefined,
  labelOf: (track: SubtitleTrack) => string,
): TargetTracks {
  if (tracks === undefined) {
    return noTracks;
  }
  return {
    audio: hereAudioOf(tracks.audio),
    subtitles: hereSubtitlesOf(tracks.subtitles, labelOf),
    problem: tracks.audio.problem ?? tracks.subtitles.failure,
  };
}

function hereAudioOf(audio: PlayerTracks["audio"]): TargetAudio {
  const { tracks, chosenStreamId } = audio;
  return {
    tracks: tracks.map(soundTrackOf),
    currentStreamId: chosenStreamId ?? tracks[0]?.streamId,
    choose: (streamId, askedBy) => {
      const track = tracks.find((each) => each.streamId === streamId);
      if (track !== undefined) {
        audio.choose(track, askedBy);
      }
    },
  };
}

/**
 * The page's subtitles as a target holds them, each track named by labelOf, a track with no key left
 * out (D903 §2): 💬's, and the chooser's under the film (subtitles.tsx).
 */
export function hereSubtitlesOf(
  subtitles: PlayerTracks["subtitles"],
  labelOf: (track: SubtitleTrack) => string,
): TargetSubtitles {
  const { offsetMs } = subtitles;
  return {
    tracks: subtitles.tracks.flatMap((track) => {
      const key = subtitleTrackKey(track);
      return key === undefined ? [] : [{ key, label: labelOf(track) }];
    }),
    currentKey: subtitles.chosenTrackKey,
    offsetMs,
    choose: (key) => {
      subtitles.choose(key);
    },
    setOffsetMs: (ms) => {
      subtitles.shiftOffset(ms - offsetMs);
    },
    style: { current: subtitles.style, choose: subtitles.chooseStyle },
  };
}

/** What a castee's tracks are made of. */
export interface CasteeTracksFrom {
  /** The castee's last report: which track plays and which subtitles show. */
  readonly playback: PlaybackReport | undefined;
  /** The tracks the core sent for a playback of the castee's (casteeTracksIn, D905 §1). */
  readonly listed: PlaybackTracks | undefined;
  /** The connection each choice is sent through, which keeps the person's (useKeptByTheSender). */
  readonly connection: ReceiverChoices | undefined;
  /** Why keeping the last choice failed; undefined while nothing has. */
  readonly problem: string | undefined;
}

/**
 * A castee's tracks: the lists the core sent for the playback it reports (D905 §1), its subtitles
 * each named by labelOf in this viewer's language (D905 §2), and which plays as it last reported,
 * each choice sent to it through the connection: its audio tracks where it says its sound, its
 * subtitles where it says its picture; none of either before it says it, nor while there is no
 * connection to send a choice over (D555 §10). A choice of the track or subtitle it says it plays
 * sends nothing (D903 §3).
 */
export function casteeTracksOf(
  from: CasteeTracksFrom,
  labelOf: (track: LabelledSubtitle) => string,
): TargetTracks {
  const { playback, connection, problem } = from;
  if (connection === undefined) {
    return { ...noTracks, problem };
  }
  const listed = listedOf(from, labelOf);
  return {
    audio: casteeAudioOf(playback?.sound, listed.audio, connection),
    subtitles: casteeSubtitlesOf(playback?.picture, listed.subtitles, connection),
    problem,
  };
}

/** The tracks the core sent for the playback the castee reports; none for another's (D905 §1). */
function listedOf(
  { playback, listed }: CasteeTracksFrom,
  labelOf: (track: LabelledSubtitle) => string,
): { audio: TargetAudio["tracks"]; subtitles: TargetSubtitles["tracks"] } {
  const mine = listed?.playbackId === playback?.playbackId ? listed : undefined;
  return {
    audio: mine?.audioTracks ?? [],
    subtitles: (mine?.subtitles ?? []).flatMap((track) => casteeSubtitleOf(track, labelOf)),
  };
}

/** A castee's audio tracks, tracks those listed, where it says its sound. */
function casteeAudioOf(
  sound: PlaybackReport["sound"],
  tracks: TargetAudio["tracks"],
  connection: ReceiverChoices,
): TargetAudio | undefined {
  return sound === undefined
    ? undefined
    : {
        tracks,
        currentStreamId: sound.audioStreamId,
        choose: (streamId) => {
          if (streamId !== sound.audioStreamId) {
            connection.chooseSound({ kind: "audioTrack", streamId });
          }
        },
      };
}

/** A castee's subtitles, tracks those listed, where it says its picture. */
function casteeSubtitlesOf(
  picture: PlaybackReport["picture"],
  tracks: TargetSubtitles["tracks"],
  connection: ReceiverChoices,
): TargetSubtitles | undefined {
  return picture === undefined
    ? undefined
    : {
        tracks,
        currentKey: picture.subtitleKey,
        offsetMs: picture.subtitleOffsetMs ?? 0,
        choose: (key) => {
          if (key !== picture.subtitleKey) {
            connection.choosePicture({ kind: "subtitles", key });
          }
        },
        setOffsetMs: (ms) => {
          connection.choosePicture({ kind: "subtitleOffset", ms });
        },
      };
}

/** A castee's subtitle as a menu lists it, keyed as the Play page keys it; none where it has no key. */
function casteeSubtitleOf(
  track: CasteeSubtitle,
  labelOf: (track: LabelledSubtitle) => string,
): TargetSubtitles["tracks"] {
  const key = subtitleTrackKey(track);
  return key === undefined ? [] : [{ key, label: labelOf(labelledOf(track)) }];
}

/** A castee's subtitle's facts as the labeller takes them: its title as a container's. */
function labelledOf(track: CasteeSubtitle): LabelledSubtitle {
  return { ...track, containerTitle: track.title };
}

/**
 * A castee's tracks (casteeTracksOf), its subtitles named in the viewer's language, its subtitle
 * timing shown as pressed until it says it (useAsPressed): two quick steps send two values, each
 * from the one before, never both from the castee's slower word, as its other steppers are; the
 * rest moves on its report alone (D903 §4).
 */
export function useCasteeTracks(from: CasteeTracksFrom): TargetTracks {
  const tracks = casteeTracksOf(from, useTrackLabel());
  const { subtitles } = tracks;
  const [offsetMs, press] = useAsPressed(subtitles?.offsetMs ?? 0, (ms) => {
    subtitles?.setOffsetMs(ms);
  });
  return subtitles === undefined
    ? tracks
    : { ...tracks, subtitles: { ...subtitles, offsetMs, setOffsetMs: press } };
}
