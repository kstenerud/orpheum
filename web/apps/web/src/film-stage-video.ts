// SPDX-License-Identifier: MPL-2.0

import { keepScreenAwake, pauseWhenHidden, watchPersonsPause } from "@orpheum/player";
import { healPageAudio } from "@orpheum/sdk/page-audio";
import { startGateOf } from "@orpheum/sdk/start-gate";
import { useEffect, useLayoutEffect, type RefObject } from "react";

import { isThisHandheld } from "./handheld.ts";
import { stopSeekAheadOf } from "./seek-ahead-video.ts";
import { noteIfStartRefused } from "./start-refused.ts";

// What the film's stage (film-player.tsx Stage) has its video do and keep as it plays: the screen
// awake, a paused film when the page is hidden on a handheld, the page's audio healed, a start held
// until enough is loaded, the waits stopped as the video goes; and a page's kept video placed in it.

/** Keeps the screen awake while the video in videoRef plays (keepScreenAwake). */
export function useScreenKeptAwake(videoRef: RefObject<HTMLVideoElement | null>): void {
  useEffect(() => {
    const video = videoRef.current;
    // Absent where the page is not served over HTTPS, or the browser has no Screen Wake Lock.
    const locks = "wakeLock" in navigator ? navigator.wakeLock : undefined;
    return video === null ? undefined : keepScreenAwake(video, document, locks);
  }, [videoRef]);
}

/** Pauses the video in videoRef as a handheld's page is hidden (pauseWhenHidden, isThisHandheld). */
export function usePausedWhenHidden(videoRef: RefObject<HTMLVideoElement | null>): void {
  useEffect(() => {
    const video = videoRef.current;
    return video === null ? undefined : pauseWhenHidden(video, document, isThisHandheld());
  }, [videoRef]);
}

/**
 * Heals the page's audio session each time the video's media is torn down (emptied), as when its
 * player moves to another quality or rebuilds its decoding: where an iPhone's session became stuck in
 * the silent switch's category (WebKit bug 323104, page-audio.ts).
 */
export function useHealedOnEmptied(videoRef: RefObject<HTMLVideoElement | null>): void {
  useEffect(() => {
    const video = videoRef.current;
    if (video === null) {
      return undefined;
    }
    video.addEventListener("emptied", healPageAudio);
    return () => {
      video.removeEventListener("emptied", healPageAudio);
    };
  }, [videoRef]);
}

/**
 * Stops what waits on the stage's video as the stage lets the video go, gone or kept for the next
 * film (keptVideo). A seek chosen on it (seekAheadOf): a seek a press aimed waits for the presses to
 * rest, and it outlived the player, seeking a video no page showed (check-pr, 2026-11-18). And a
 * play its start gate holds until enough is loaded, whoever asked it (the page, a session's leader,
 * a seek the gate held): its look-again timer outlived the player, and told a video of a page
 * already torn down (the gate, 2026-11-27).
 */
export function useWaitsStopWithTheVideo(
  videoRef: RefObject<HTMLVideoElement | null>,
  keptVideo: HTMLVideoElement | undefined,
): void {
  useEffect(() => {
    const video = videoRef.current;
    return video === null
      ? undefined
      : () => {
          stopSeekAheadOf(video);
          startGateOf(video).cancel();
        };
  }, [videoRef, keptVideo]);
}

/**
 * Plays the video at each of its loads, where the page composes it to play at once, as the autoplay
 * attribute did, but only once its start gate has enough loaded ahead (start-gate.ts in the SDK):
 * the browser plays at canplay, and a Fire TV's cast, resumed with 1.4 s loaded, ran dry and stalled
 * (the owner, 2026-10-28). It loads ahead meanwhile, as an autoplaying video does. A play the
 * browser refuses for want of a press leaves it paused, as it left an autoplaying one, and tells the
 * core's log and the player's overlay (noteIfStartRefused, VQ272); a session
 * this video leads plays it its own way, muted if it must (together-follow.ts). A load after the
 * person paused it stays paused (watchPersonsPause): its player's rebuild of its media in place, as
 * when the core restarting cut its loads, started a paused film playing as the core came back (the
 * owner, 2026-12-24); the rebuild plays on a film that was playing itself (playOnAfterEachRebuild).
 */
export function useStartsWithEnoughAhead(
  videoRef: RefObject<HTMLVideoElement | null>,
  isAutoPlay: boolean,
): void {
  useLayoutEffect(() => {
    const video = videoRef.current;
    if (video === null || !isAutoPlay) {
      return undefined;
    }
    const gate = startGateOf(video);
    const pause = watchPersonsPause(video);
    const start = (): void => {
      if (pause.isPaused()) {
        return;
      }
      gate.play(() => {
        // A refusal leaves it paused for the person's press.
        video.play().catch(noteIfStartRefused(video));
      });
    };
    video.preload = "auto";
    video.addEventListener("loadstart", start);
    if (video.networkState !== HTMLMediaElement.NETWORK_EMPTY) {
      start();
    }
    return () => {
      video.removeEventListener("loadstart", start);
      pause.stop();
      gate.cancel();
    };
  }, [videoRef, isAutoPlay]);
}

/** What a kept video is placed with (film-player.tsx KeptVideo's props). */
export interface KeptVideoPlacing {
  readonly video: HTMLVideoElement;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly hasControls: boolean;
  readonly isAutoPlay: boolean;
  readonly src?: string | undefined;
  readonly onError?: ((error: MediaError | null) => void) | undefined;
}

/**
 * Places the page's kept video in the slot in slotRef as the video the film plays in, held in its
 * videoRef, before any effect of the film's runs; with the player's own controls as composed, its
 * film's source, and its errors told to onError; and empties it as the film ends, for the next,
 * taking it from the document unless it is kept across an ask (keepAcrossTheAsk).
 */
export function useKeptVideoPlaced(
  slotRef: RefObject<HTMLDivElement | null>,
  placing: KeptVideoPlacing,
): void {
  const { video, videoRef, hasControls, isAutoPlay, src, onError } = placing;
  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (slot === null) {
      return undefined;
    }
    placeVideo(video, slot);
    videoRef.current = video;
    return () => {
      videoRef.current = null;
      letGoOf(video);
      emptyVideo(video);
    };
  }, [slotRef, video, videoRef]);
  useLayoutEffect(() => {
    showControls(video, { hasControls, isAutoPlay });
  }, [video, hasControls, isAutoPlay]);
  useLayoutEffect(() => {
    if (src !== undefined) {
      video.setAttribute("src", src);
    }
  }, [video, src]);
  useEffect(() => {
    if (onError === undefined) {
      return undefined;
    }
    const failed = (): void => {
      onError(video.error);
    };
    video.addEventListener("error", failed);
    return () => {
      video.removeEventListener("error", failed);
    };
  }, [video, onError]);
}

/**
 * Places a kept video in its slot, dressed as Stage's own, its sound on, refusing the browser's
 * picture-in-picture as Stage's own does (D773 §1).
 */
function placeVideo(video: HTMLVideoElement, slot: HTMLElement): void {
  /* eslint-disable no-param-reassign -- the kept video is dressed as Stage's own would be */
  video.className = "film-player__video";
  video.playsInline = true;
  video.disablePictureInPicture = true;
  // A film the last one played muted (playedMutedEvent) starts asking for its sound again.
  video.muted = false;
  /* eslint-enable no-param-reassign -- the video is placed */
  // From the park, where it waited across an ask (keepAcrossTheAsk), in one step: kept in the document.
  slot.append(video);
  keptAcrossTheAsk.delete(video);
}

/**
 * The kept videos an ask again plays its next playback in, each the one on screen at its ask, which
 * must not leave the document until it is placed again (keepAcrossTheAsk).
 */
const keptAcrossTheAsk = new WeakSet<HTMLVideoElement>();

/** Where a video kept across an ask waits between its playbacks, in the document; made as needed. */
let park: HTMLElement | undefined = undefined;

/**
 * Keeps video, the one on screen as the Play page asks again in it, in the document from now until
 * the next playback is placed in it (placeVideo): as its stage goes, it is moved to the park in the
 * same task as it leaves its slot, and from there into the next slot in one step. iOS ends a video's
 * own full screen once the video is out of the document across a task, and keeps it through a move
 * within one (the test iPhone, iOS 18.5, 2026-12-11; idiosyncrasies.md, "iOS ends a video's full
 * screen once it is out of the document across a task").
 */
export function keepAcrossTheAsk(video: HTMLVideoElement): void {
  keptAcrossTheAsk.add(video);
}

/** Takes video from its slot as its stage goes: into the park where it is kept across an ask. */
function letGoOf(video: HTMLVideoElement): void {
  if (keptAcrossTheAsk.has(video) && video.isConnected) {
    parkOf(video.ownerDocument).append(video);
    return;
  }
  video.remove();
}

/**
 * The park in page: out of the page's flow and unseen (film-player.css), as a video waits there only
 * while it shows in its own full screen, or briefly once that ends.
 */
function parkOf(page: Document): HTMLElement {
  if (park?.isConnected !== true || park.ownerDocument !== page) {
    park = page.createElement("div");
    park.className = "film-player__parked";
    page.body.append(park);
  }
  return park;
}

/**
 * Lets go of those of videos kept across an ask whose next playback will not be placed in them, as
 * the ask failed or the page went: out of the park and the document, their full screen ended with it.
 */
export function letGoOfTheParked(videos: readonly HTMLVideoElement[]): void {
  for (const video of videos) {
    if (keptAcrossTheAsk.delete(video) && video.parentElement === park) {
      video.remove();
    }
  }
}

/**
 * Gives a kept video the player's own controls, as the page composes it; never the autoplay
 * attribute, as its start gate plays it (useStartsWithEnoughAhead).
 */
function showControls(
  video: HTMLVideoElement,
  composed: Pick<KeptVideoPlacing, "hasControls" | "isAutoPlay">,
): void {
  /* eslint-disable no-param-reassign -- as Stage's own video's attributes */
  video.controls = composed.hasControls;
  video.autoplay = false;
  /* eslint-enable no-param-reassign -- only these */
}

/**
 * Stops the video and lets go of its film, the source hls.js gave it too, which it leaves to whoever
 * changed it last (its BufferController): the video waits for the next.
 */
function emptyVideo(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute("src");
  video.replaceChildren();
  video.load();
}
