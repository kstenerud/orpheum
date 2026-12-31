// SPDX-License-Identifier: MPL-2.0

/**
 * The Play page's hand-over from the playback on screen to the one asked for again in its place (a
 * sound range, another track, a fetched subtitle, the original chosen; play-opened.ts's
 * DecideAgainCause): the one on screen plays on while the next is readied out of sight, paused,
 * and is swapped for it only once the next holds the film where the one on screen has got to. Taking
 * the one on screen down first showed a black picture for about a second while the next loaded from
 * nothing (the test iPhone on staging, 2026-12-11: no video on the page for 0.1 s, then the next at
 * readyState 0 for 1 s before its first frame).
 *
 * Ready is the same for hls.js and a browser's own HLS, both of which say what they hold in the
 * element's buffered ranges: the next holds from where the one on screen stands to handOverLeadSeconds past
 * it (isReadyToTakeOver). The next is then sought to that place, again ahead while the one on screen
 * ran on through the seek, and, as the one on screen reaches where the next stands, the one on screen
 * is paused and the next played, in that order and in one task, so the sound never doubles and the
 * film never replays; paused, the next stays paused there (handOver).
 *
 * Not while the video on screen shows in its own full screen, an iPhone's player of one video
 * (isInItsOwnFullScreen): full screen there is the element's, granted only at a touch, and the swap
 * to a second dropped it and left the second paused (the test iPhone, 2026-12-11). Such an ask is
 * asked in that one video (videoKeptAcrossTheAsk), its view taken down and the next loaded into it,
 * the black second kept; the video never leaves the document meanwhile, as iOS ends its full screen
 * once it is out across a task (keepAcrossTheAsk). Inline, an iPhone hands over as every browser does
 * (the owner, 2026-12-11: "Yes, build both").
 */

import "./play-words.ts";

import { isInItsOwnFullScreen } from "@orpheum/player";
import { heardVolumeOf, setHeardVolume } from "@orpheum/player/without-hls";
import { soundChangedBy } from "@orpheum/sdk/sound-change-cause";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { keepAcrossTheAsk, letGoOfTheParked } from "./film-stage-video.ts";
import { useLatest } from "./latest.ts";
import type { Seen } from "./play-opened.ts";
import type { Opened } from "./play-start-timing.ts";
import { pressedVideoBeside, type PressedVideos } from "./video-pressed-for-play.ts";
import { HAVE_CURRENT_DATA } from "@orpheum/sdk/media-element";

/** How far past where the one on screen stands the next must hold the film to take over, in s. */
const handOverLeadSeconds = 1;

/**
 * Whether incoming holds the film from where outgoing stands to handOverLeadSeconds past it, or to its end;
 * or outgoing shows no picture to keep, having none yet, when there is nothing to wait for.
 */
export function isReadyToTakeOver(incoming: HTMLMediaElement, outgoing: HTMLMediaElement): boolean {
  if (outgoing.readyState < HAVE_CURRENT_DATA) {
    return true;
  }
  const from = outgoing.currentTime;
  const endSeconds = Number.isFinite(incoming.duration)
    ? incoming.duration
    : Number.POSITIVE_INFINITY;
  const to = Math.min(from + handOverLeadSeconds, endSeconds);
  const { buffered } = incoming;
  for (let index = 0; index < buffered.length; index += 1) {
    if (buffered.start(index) <= from && buffered.end(index) >= to) {
      return true;
    }
  }
  return false;
}

/**
 * How far past where the one on screen will stand as its seek ends the next is sought again, beyond
 * how far the one on screen ran during the seek before, in s: a seek a little slower than the last
 * still ends ahead, to be waited for, not behind, to be sought once more (handOver).
 */
const handOverMarginSeconds = 0.1;

/** How many seeks a hand-over asks of the next before it takes over wherever it stands. */
export const handOverSeeks = 3;

/**
 * Hands the film over from outgoing to incoming: incoming at outgoing's volume, sought to where
 * outgoing stands; paused, as the seek ends, outgoing paused, incoming left paused there, and done
 * told. Outgoing with no picture to keep hands over at once. Returns what stops a hand-over not yet
 * done.
 *
 * While outgoing plays, its clock runs on through the seek, and the next never takes over standing
 * behind it: that replayed the film and its sound, a step back of up to 0.3 s heard as a blip (the
 * Pixel 3a, 2026-12-11: 0.4 s; Safari 26.6 on a Mac, the owner, 2026-12-11: about 0.2 s, every ask while
 * playing). A next behind as its seek ends is sought again, outgoing still playing and shown, to where
 * outgoing stands plus as far as outgoing ran during the seek just ended (measured on this device,
 * this seek) plus handOverMarginSeconds. A next at or ahead of outgoing waits, out of sight, while outgoing
 * plays on to its place, looked at each animation frame and each timeupdate (which a hidden tab still
 * has); as outgoing gets there, outgoing is paused and incoming played, in that order and in one task,
 * so the film neither replays nor skips and the sound never doubles (takeOver). Outgoing paused
 * meanwhile has incoming sought to where it stands. At most handOverSeeks seeks, then it takes over
 * wherever it stands, so a seek that never keeps up cannot hold the hand-over for ever.
 */
export function handOver(
  incomingVideo: HTMLMediaElement,
  outgoing: HTMLMediaElement,
  done: () => void,
): () => void {
  const incoming = incomingVideo; // the one the hand-over plays, its own to set
  soundChangedBy(incoming, "player");
  setHeardVolume(incoming, heardVolumeOf(outgoing)); // the person's, not a levelling's lowering (D436)
  incoming.muted = outgoing.muted;
  incoming.playbackRate = outgoing.playbackRate;
  const seeking = { count: 0, askedPositionSeconds: 0 };
  const seekTo = (placeSeconds: number): void => {
    seeking.count += 1;
    seeking.askedPositionSeconds = outgoing.currentTime;
    incoming.currentTime = placeSeconds;
  };
  const handing: { readonly onSeeked: () => void } = {
    onSeeked: () => {
      const standsSeconds = outgoing.currentTime;
      if (!outgoing.paused && incoming.currentTime >= standsSeconds) {
        arrival.start();
      } else if (!outgoing.paused && seeking.count < handOverSeeks) {
        const ranSeconds = Math.max(standsSeconds - seeking.askedPositionSeconds, 0);
        seekTo(standsSeconds + Math.min(ranSeconds + handOverMarginSeconds, handOverLeadSeconds));
      } else {
        stop();
        takeOver(incoming, outgoing, done);
      }
    },
  };
  const arrival = waitedArrival(incoming, outgoing, {
    onArrived: () => {
      stop();
      takeOver(incoming, outgoing, done);
    },
    onPaused: () => {
      seekTo(outgoing.currentTime);
    },
  });
  function stop(): void {
    incoming.removeEventListener("seeked", handing.onSeeked);
    arrival.stop();
  }
  if (outgoing.readyState < HAVE_CURRENT_DATA) {
    takeOver(incoming, outgoing, done);
    return () => undefined;
  }
  incoming.addEventListener("seeked", handing.onSeeked);
  seekTo(outgoing.currentTime);
  return stop;
}

/** Outgoing paused, then incoming played where outgoing was playing, and done told: the swap. */
function takeOver(incoming: HTMLMediaElement, outgoing: HTMLMediaElement, done: () => void): void {
  const isPlaying = !outgoing.paused;
  outgoing.pause();
  if (isPlaying) {
    // A refusal leaves it paused at the place, for the person's press.
    incoming.play().catch(() => undefined);
  }
  done();
}

/**
 * The wait, once started, for playing outgoing to reach where incoming stands, looked at each
 * animation frame and each timeupdate of outgoing: told onArrived as it gets there, onPaused if it is
 * paused first, once either way.
 */
function waitedArrival(
  incoming: HTMLMediaElement,
  outgoing: HTMLMediaElement,
  told: { readonly onArrived: () => void; readonly onPaused: () => void },
): { readonly start: () => void; readonly stop: () => void } {
  const view = outgoing.ownerDocument.defaultView;
  const waiting: { isOn: boolean; frame: number | undefined } = { isOn: false, frame: undefined };
  const stop = (): void => {
    waiting.isOn = false;
    if (waiting.frame !== undefined) {
      view?.cancelAnimationFrame(waiting.frame);
      waiting.frame = undefined;
    }
    outgoing.removeEventListener("timeupdate", look);
    outgoing.removeEventListener("pause", look);
  };
  const look = (): void => {
    waiting.frame = undefined;
    if (!waiting.isOn) {
      return;
    }
    if (outgoing.paused) {
      stop();
      told.onPaused();
    } else if (outgoing.currentTime >= incoming.currentTime) {
      stop();
      told.onArrived();
    } else {
      waiting.frame ??= view?.requestAnimationFrame(look);
    }
  };
  const start = (): void => {
    if (waiting.isOn) {
      return;
    }
    waiting.isOn = true;
    outgoing.addEventListener("timeupdate", look);
    outgoing.addEventListener("pause", look);
    look();
  };
  return { start, stop };
}

/** What, on incoming, may make it ready to take over; and on outgoing, what moves where it stands. */
const incomingEvents = ["loadedmetadata", "loadeddata", "progress", "canplay", "canplaythrough"];
const outgoingEvents = ["timeupdate", "seeked", "emptied"];

/** Has video load all it can ahead, as one readied to take over must. */
function loadedAhead(video: HTMLMediaElement): void {
  const readied = video; // the readied video, its own to set
  readied.preload = "auto";
}

/**
 * Hands the film over from outgoing to incoming (handOver) once incoming is ready to take over
 * (isReadyToTakeOver), loading it meanwhile, and tells onHandedOver; none while either is null.
 */
function useHandedOverWhenReady(
  incoming: HTMLMediaElement | null,
  outgoing: HTMLMediaElement | null,
  onHandedOver: () => void,
): void {
  const handedOver = useLatest(onHandedOver);
  useEffect(() => {
    if (incoming === null || outgoing === null) {
      return undefined;
    }
    const next: HTMLMediaElement = incoming;
    const shown: HTMLMediaElement = outgoing;
    loadedAhead(next);
    const handing: { stop: (() => void) | undefined } = { stop: undefined };
    const check = (): void => {
      if (handing.stop !== undefined || !isReadyToTakeOver(next, shown)) {
        return;
      }
      listen("removeEventListener");
      handing.stop = handOver(next, shown, () => {
        handedOver.current();
      });
    };
    const listen = (how: "addEventListener" | "removeEventListener"): void => {
      for (const name of incomingEvents) {
        next[how](name, check);
      }
      for (const name of outgoingEvents) {
        shown[how](name, check);
      }
    };
    listen("addEventListener");
    check();
    return () => {
      listen("removeEventListener");
      handing.stop?.();
    };
  }, [incoming, outgoing, handedOver]);
}

/** What the Play page's hand-over gives the page (useHandingOver). */
export interface HandingOver {
  /** The playback readied out of sight to take over from the one on screen; undefined when none. */
  readonly readied: Opened | undefined;
  /** What failed of the last one readied, told while the one on screen plays on. */
  readonly failed: string | undefined;
  /** The video the playback with this media token plays in, of the two a press readied, if any. */
  readonly keptVideoOf: (mediaToken: string) => HTMLVideoElement | undefined;
  /** Told the video each playback plays in by its media token, and null as it goes. */
  readonly onStageVideo: (mediaToken: string, video: HTMLVideoElement | null) => void;
  /** Told what failed of the playback with this media token, which is readied: it is dropped. */
  readonly onReadiedFailed: (mediaToken: string, told: string) => void;
}

/** What failed of a playback readied to take over, by its media token. */
interface ReadiedFailed {
  readonly mediaToken: string;
  readonly told: string;
}

/**
 * Of the videos a press readied, the one on screen as the page asks again, where it shows in its own
 * full screen (isInItsOwnFullScreen): the ask is asked in it, not handed over from it, and it is kept
 * in the document until the next playback is placed in it (keepAcrossTheAsk). Undefined otherwise,
 * the ask handed over.
 */
export function videoKeptAcrossTheAsk(
  pressed: PressedVideos | undefined,
): HTMLVideoElement | undefined {
  const kept = pressed?.find((video) => video.isConnected && isInItsOwnFullScreen(video));
  if (kept !== undefined) {
    keepAcrossTheAsk(kept);
  }
  return kept;
}

/** What of the Play page's session its hand-over follows (usePlaySession). */
type HandedOverSession = Pick<Seen, "opened" | "outgoing" | "keptAcrossTheAsk"> & {
  readonly handedOver: (mediaToken: string) => void;
};

/**
 * The Play page's hand-over: while outgoing plays on screen, the playback opened in its place is
 * readied out of sight, in the pressed video beside outgoing's on an iPhone or an iPad
 * (pressedVideoBeside), and takes over once ready (useHandedOverWhenReady), handedOver told its
 * media token; one that fails is dropped, outgoing playing on, and what failed is told. An ask asked
 * in the video on screen (keptAcrossTheAsk, videoKeptAcrossTheAsk) has no outgoing: the next plays
 * in that video, which is let go of if the ask fails or the page goes (letGoOfTheParked).
 */
export function useHandingOver(
  pressed: PressedVideos | undefined,
  session: HandedOverSession,
): HandingOver {
  const { opened, outgoing, keptAcrossTheAsk, handedOver } = session;
  useParkedLetGo(pressed, opened.state === "failed");
  const { videos, onStageVideo } = useStageVideos();
  const next = outgoing !== undefined && opened.state === "loaded" ? opened.value : undefined;
  const nextToken = next?.decision.mediaToken;
  const { failed, onReadiedFailed } = useReadiedFailed(nextToken);
  const readied = failed === undefined ? next : undefined;
  const shownVideo = videoOf(videos, outgoing?.decision.mediaToken);
  useHandedOverWhenReady(videoOf(videos, readied?.decision.mediaToken), shownVideo, () => {
    if (nextToken !== undefined) {
      handedOver(nextToken);
    }
  });
  useFailedShownWhereNothingToKeep(
    failed === undefined ? undefined : nextToken,
    shownVideo,
    handedOver,
  );
  // Of the two pressed: the one it plays in; new, the one the last ask was asked in, kept for it; or
  // the one beside what it takes over from.
  const keptVideoOf = (mediaToken: string): HTMLVideoElement | undefined => {
    if (pressed === undefined) {
      return undefined;
    }
    const taken = mediaToken === nextToken ? shownVideo : null;
    return (
      videos.get(mediaToken) ?? keptAcrossTheAsk ?? pressedVideoBeside(pressed, taken ?? undefined)
    );
  };
  return { readied, failed, keptVideoOf, onStageVideo, onReadiedFailed };
}

/**
 * Lets go of a pressed video kept across an ask that no playback will be placed in
 * (letGoOfTheParked): as the ask fails (isFailed), and as the page goes.
 */
function useParkedLetGo(pressed: PressedVideos | undefined, isFailed: boolean): void {
  useEffect(() => {
    if (pressed !== undefined && isFailed) {
      letGoOfTheParked(pressed);
    }
  }, [pressed, isFailed]);
  useEffect(
    () => () => {
      if (pressed !== undefined) {
        letGoOfTheParked(pressed);
      }
    },
    [pressed],
  );
}

/**
 * Tells handedOver the failed playback's media token where the one on screen, in shownVideo, shows
 * no picture to keep: it is shown as it fails, as before the hand-over.
 */
function useFailedShownWhereNothingToKeep(
  failedToken: string | undefined,
  shownVideo: HTMLVideoElement | null,
  handedOver: (mediaToken: string) => void,
): void {
  const isNothingToKeep = shownVideo === null || shownVideo.readyState < HAVE_CURRENT_DATA;
  useEffect(() => {
    if (failedToken !== undefined && isNothingToKeep) {
      handedOver(failedToken);
    }
  }, [failedToken, isNothingToKeep, handedOver]);
}

/** The video the playback with this media token plays in, of those videos knows; null if none. */
function videoOf(
  videos: ReadonlyMap<string, HTMLVideoElement>,
  mediaToken: string | undefined,
): HTMLVideoElement | null {
  return mediaToken === undefined ? null : (videos.get(mediaToken) ?? null);
}

/** The video each playback on the page plays in, by its media token, told by onStageVideo. */
function useStageVideos(): Pick<HandingOver, "onStageVideo"> & {
  readonly videos: ReadonlyMap<string, HTMLVideoElement>;
} {
  const [videos, setVideos] = useState<ReadonlyMap<string, HTMLVideoElement>>(() => new Map());
  const onStageVideo = useCallback((mediaToken: string, video: HTMLVideoElement | null) => {
    setVideos((now) => {
      if (video === null ? !now.has(mediaToken) : now.get(mediaToken) === video) {
        return now;
      }
      const after = new Map(now);
      if (video === null) {
        after.delete(mediaToken);
      } else {
        after.set(mediaToken, video);
      }
      return after;
    });
  }, []);
  return { videos, onStageVideo };
}

/** What failed of the playback readied next, of nextToken, told by onReadiedFailed. */
function useReadiedFailed(
  nextToken: string | undefined,
): Pick<HandingOver, "onReadiedFailed" | "failed"> {
  const [readiedFailed, setReadiedFailed] = useState<ReadiedFailed | undefined>(undefined);
  const onReadiedFailed = useCallback((mediaToken: string, told: string) => {
    setReadiedFailed((now) =>
      now?.mediaToken === mediaToken && now.told === told ? now : { mediaToken, told },
    );
  }, []);
  const isNext = nextToken !== undefined && readiedFailed?.mediaToken === nextToken;
  return { failed: isNext ? readiedFailed.told : undefined, onReadiedFailed };
}

/**
 * The video a Play page's film plays in, told to onStageVideo by its media token; null, as nothing
 * follows it, while its playback is readied out of sight; and whether the hand-over plays it, as
 * one readied is, then and after.
 */
export function useStageVideo(props: {
  readonly isReadiedToTakeOver?: boolean | undefined;
  readonly onStageVideo?:
    ((mediaToken: string, video: HTMLVideoElement | null) => void) | undefined;
  readonly decision: { readonly mediaToken: string };
}): {
  readonly video: HTMLVideoElement | null;
  readonly setVideo: (video: HTMLVideoElement | null) => void;
  readonly isPlayedByHandOver: boolean;
} {
  const [stageVideo, setStageVideo] = useState<HTMLVideoElement | null>(null);
  const [isPlayedByHandOver] = useState(props.isReadiedToTakeOver === true);
  const { onStageVideo } = props;
  const { mediaToken } = props.decision;
  useEffect(() => {
    onStageVideo?.(mediaToken, stageVideo);
  }, [onStageVideo, mediaToken, stageVideo]);
  return {
    video: props.isReadiedToTakeOver === true ? null : stageVideo,
    setVideo: setStageVideo,
    isPlayedByHandOver,
  };
}

/**
 * What a film's player tells of failure, in the words of key, its reason the failure; told to
 * onFailed each time it comes to fail, as a readied playback's is, to be dropped.
 */
export function useFailureTold(
  key: "play.directFailed" | "play.ladderFailed",
  failure: string | undefined,
  onFailed: ((told: string) => void) | undefined,
): string | undefined {
  const { t } = useTranslation();
  const told = failure === undefined ? undefined : t(key, { reason: failure });
  useEffect(() => {
    if (told !== undefined) {
      onFailed?.(told);
    }
  }, [told, onFailed]);
  return told;
}
