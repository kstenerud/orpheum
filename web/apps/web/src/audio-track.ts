// SPDX-License-Identifier: MPL-2.0

/**
 * A file's own audio tracks as a playback's decision lists them, and the one it starts with
 * (audio-tracks.ts draws the choice among them).
 */

import type { components } from "@orpheum/sdk/gen/api";

import type { TrackAskedBy } from "./playback-target.ts";
import type { PlaybackDecision } from "./watching.ts";

/** One of a file's own audio tracks, which a person chooses among (D230 §5). */
export type AudioTrack = components["schemas"]["AudioTrackBody"];

/** The audio track a playback starts with, or undefined for a file with no sound. */
export function startingAudioTrack(decision: PlaybackDecision): AudioTrack | undefined {
  return (decision.audioTracks ?? []).find(
    (track) => track.streamId === decision.startingAudioStreamId,
  );
}

/** A file's audio tracks, the one chosen, the way to choose another, and what failed. */
export interface AudioChoice {
  readonly tracks: readonly AudioTrack[];
  readonly chosenStreamId: number | undefined;
  /** Chooses track, asked by askedBy; the track already chosen, nothing (D903 §3). */
  readonly choose: (track: AudioTrack, askedBy: TrackAskedBy) => void;
  /** Why keeping the last choice failed, in the viewer's words; undefined while nothing has. */
  readonly problem: string | undefined;
}
