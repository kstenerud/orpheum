// SPDX-License-Identifier: MPL-2.0

import { isPausedAsAsked } from "@orpheum/sdk/playback-interest";
import { startGateWaitChangedEvent } from "@orpheum/sdk/start-gate";
import { createContext, use, type Context, type RefObject } from "react";

import { isChromecastConnecting, useChromecastConnecting } from "./google-cast-connecting.ts";
import { answerPlayerCommand, type CommandRights } from "./player-commands.ts";
import type { PlaybackTarget, TargetTracks } from "./playback-target.ts";
import { PlayerTracksContext } from "./player-tracks-context.ts";
import { useTrackLabel } from "./subtitle-choice.ts";
import { hereTracksOf } from "./target-tracks.ts";
import { askedByOf, seekAimedEvent } from "./seek-ahead.ts";
import { seekAheadOf } from "./seek-ahead-video.ts";
import { useVideoStanding, type StandingTaken, type VideoStanding } from "./video-standing.ts";
import { useVideoSound } from "./video-sound.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// The video on this page as the playback target the player's controls work (useVideoTarget): where
// it stands, its play or pause and seeks over the element itself, and the rights the controls have
// over it (CommandRightsContext). A behaviour, so the bar (player-controls.tsx) only draws (D647).

/**
 * Where a video stands, its length, and whether it is paused, as it says them at its own events;
 * where it stands is a seek's place while one is chosen (positionMs), and the video's own (reportedPositionMs).
 */
interface Standing {
  readonly positionMs: number;
  readonly reportedPositionMs: number;
  readonly durationMs: number;
  readonly isPaused: boolean;
}

/** The rights of the controls over the video here (CommandRights): every one, but a guest's. */
export const CommandRightsContext: Context<CommandRights> = createContext<CommandRights>({
  canPlayPause: true,
  canSeek: true,
  canNext: true,
});

/**
 * The video in videoRef as the playback target here (PlaybackTarget, D555 §8): where it stands, read
 * at its own events, and at each timeupdate only while the bar shows (isHidden false), or where a
 * seek chosen on it sends it (seekAheadOf); play or pause and seeks made on it at once; its sound;
 * and its choices, the film's tracks around its stage (HereChoices), its tracks those mapped
 * (hereTracksOf, D903 §1). While a Google Cast device is
 * being connected it is not ready (D570 §2): its play, seeks and moves wait, its sound does not.
 */
export function useVideoTarget(
  videoRef: RefObject<HTMLVideoElement | null>,
  isHidden = false,
): PlaybackTarget {
  const stand = useStanding(videoRef, isHidden);
  const sound = useVideoSound(videoRef);
  const rights = use(CommandRightsContext);
  const isReady = useChromecastConnecting() === undefined;
  const tracks = useHereTracks();
  return {
    ...stand,
    kind: "here",
    choices: { kind: "here", videoRef },
    tracks,
    isReady,
    canSeek: rights.canSeek,
    canPlayPause: rights.canPlayPause,
    canNext: rights.canNext,
    sound,
    playOrPause: () => {
      const video = videoRef.current;
      if (video !== null && rights.canPlayPause) {
        answerPlayerCommand(video, "playPause"); // waits while connecting (stageOfVideo)
      }
    },
    seekTo: (positionMs) => {
      const video = videoRef.current;
      if (video !== null && rights.canSeek && !isChromecastConnecting()) {
        seekAheadOf(video).aim(positionMs, 0, askedByOf("timeline", "bar"));
      }
    },
  };
}

/**
 * The video's events at which a bar reads where the film stands, hidden or shown: the first as soon
 * as it knows its length, a seek chosen on it as it moves (seekAimedEvent), and a failed load, which
 * ends a wait to play (isPausedAsAsked).
 */
const standingEvents = [
  "loadedmetadata",
  "error",
  "durationchange",
  "play",
  "pause",
  "seeked",
  seekAimedEvent,
  startGateWaitChangedEvent,
];

/** The events at which a shown bar reads where the film stands: its hidden ones and each timeupdate. */
const shownStandingEvents = [...standingEvents, "timeupdate"];

/** The bar's standing from the video's reading: where it stands is a seek's place while one is chosen. */
function barStandingOf(standing: VideoStanding, video: VideoElement): Standing {
  return {
    positionMs: seekAheadOf(video).shownMs(standing.positionMs),
    reportedPositionMs: standing.positionMs,
    durationMs: standing.durationMs,
    // A film meant to play that waits for enough to be loaded shows Pause (isPausedAsAsked).
    isPaused: standing.isPaused && isPausedAsAsked(video),
  };
}

function isSameStanding(one: Standing, other: Standing): boolean {
  return (
    one.positionMs === other.positionMs &&
    one.reportedPositionMs === other.reportedPositionMs &&
    one.durationMs === other.durationMs &&
    one.isPaused === other.isPaused
  );
}

/** The bar's taking of the video's reading while it shows, read at once as it shows. */
const shownTaking: StandingTaken<Standing> = {
  take: barStandingOf,
  isSame: isSameStanding,
  initial: { positionMs: 0, reportedPositionMs: 0, durationMs: 0, isPaused: true },
  isReadAtOnce: true,
};

/** The bar's taking while it is hidden: at its own events alone. */
const hiddenTaking: StandingTaken<Standing> = { ...shownTaking, isReadAtOnce: false };

/**
 * Where the film stands, its length, and whether it is paused, as the video says them, from the one
 * reading every hearer of the video takes (useVideoStanding): read at its own events, and at each
 * timeupdate, four a second, only while the bar shows (not isHidden); where the film stands is a
 * seek's place while it is chosen and on its way, until a seeked says it landed (seekAheadOf). A bar
 * hidden over a playing film rendered again at every timeupdate for the film's length, 1 ms each on a
 * Fire TV (the efficiency audit's finding 7); shown again, it reads where the film stands at once.
 */
function useStanding(videoRef: RefObject<VideoElement | null>, isHidden: boolean): Standing {
  return useVideoStanding(
    videoRef,
    isHidden ? standingEvents : shownStandingEvents,
    isHidden ? hiddenTaking : shownTaking,
  );
}

/** The video here's tracks (hereTracksOf) from the page's (PlayerTracksContext), each named as the menu names it. */
export function useHereTracks(): TargetTracks {
  return hereTracksOf(use(PlayerTracksContext), useTrackLabel());
}
