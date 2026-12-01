// SPDX-License-Identifier: MPL-2.0

import type { Device } from "./accounts.ts";
import type { PlaybackDecision } from "./watching.ts";

/** One of a decision's sounds. */
type SoundTrack = NonNullable<PlaybackDecision["tracks"]["sounds"]>[number];

/** A sound not measured yet: played as it is (D226). */
const unlevelled = { levelling: { isMeasured: false, gainDb: 0 }, carriedGainDb: 0 };

/**
 * What a sound in a decision's tracks says of itself beyond its form, for a test that reads none of
 * it: its stream unnamed, its loudness not measured, carrying no gain.
 */
export const unmeasuredSound: Pick<SoundTrack, "stream" | "levelling" | "carriedGainDb"> = {
  stream: "",
  ...unlevelled,
};

/** A decision to play the original as it is, with what a test changes of it. */
export function directDecision(changes: Partial<PlaybackDecision> = {}): PlaybackDecision {
  return {
    delivery: "direct",
    url: "/api/v1/bytes/media/direct/abc",
    notDirectReasons: [],
    subtitles: [],
    audioTracks: [],
    segments: [],
    preferences: {
      subtitleOffsetMs: 0,
      isDialogueBoostOn: false,
      isLevellingOn: true,
      isAutoplayOn: true,
      soundRange: "full",
    },
    resumePositionMs: 0,
    mediaToken: "t",
    playbackId: 7,
    soundOffsetMs: 0,
    fileSoundOffset: { soundOffsetMs: 0, everyonesMs: 0 },
    levelling: unlevelled.levelling,
    fileBitRateKbps: 2400,
    durationMs: 0,
    tracks: {
      pictures: [{ codec: "h264", width: 1920, height: 1080, kbps: 2400, isOriginal: true }],
      sounds: [
        {
          audioTrackIndex: 0,
          isBoosted: false,
          codec: "aac",
          channelCount: 2,
          kbps: 0,
          isOriginal: true,
          ...unmeasuredSound,
        },
      ],
      filePicture: { codec: "h264", width: 1920, height: 1080 },
      fileSounds: [{ audioTrackIndex: 0, codec: "aac", channelCount: 2 }],
    },
    ...changes,
  };
}

/** Another of the person's devices, the living room's television, with what a test changes of it. */
export function television(changes: Partial<Device> = {}): Device {
  return {
    id: 7,
    name: "Living room TV",
    platform: "web",
    addedAt: 1,
    lastUsedAt: 1,
    isSignedIn: true,
    isByCode: false,
    isThisDevice: false,
    soundOffsetMs: 0,
    dataCaps: {},
    ...changes,
  };
}
