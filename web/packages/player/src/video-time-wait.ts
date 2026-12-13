// SPDX-License-Identifier: MPL-2.0

/**
 * The least wait for a fading cue's next showing or hiding (D653): a video whose time stalls just short
 * of it, buffering, is looked at again at most this often, in ms, not in a tight loop. About a frame at
 * 25 frames a second, so a blink is drawn no later than the frame after. A justified constant.
 */
const leastWaitMs = 40;

/** The earlier of two of the video's times, either undefined for none. */
export function earliest(one: number | undefined, other: number | undefined): number | undefined {
  return one === undefined || other === undefined ? (one ?? other) : Math.min(one, other);
}

/**
 * What woke a wait for a video's time: its timer, or an event of the video at which the video's
 * time and the wall's clock can part (a seek, a pause, a play, a wait for data, a change of rate).
 */
export type TimeWake = "timer" | "video";

/** A wait for a video's time, and its end. */
export interface TimeWait {
  /** Calls the wait's onTime when the video's time reaches at, while it plays; none for undefined. */
  readonly waitFor: (at: number | undefined) => void;
  readonly stop: () => void;
}

/**
 * Waits for video's time (D653): one timer at a time, to the time waitFor names, worked out from
 * currentTime and playbackRate, so none runs while the video is paused; and onTime at each seek,
 * pause, play and change of rate, where the time it waits for is worked out anew, and as the video
 * waits for data and plays on again, where a caption's animations are held and run (D699 §2); told
 * which woke it.
 */
export function waitForTimeOf(video: HTMLVideoElement, onTime: (wake: TimeWake) => void): TimeWait {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const events = [
    "seeked",
    "play",
    "pause",
    "ratechange",
    "waiting",
    "stalled",
    "playing",
  ] as const;
  // Called with the wake, never with the event.
  const onEvent = (): void => {
    onTime("video");
  };
  const onTimer = (): void => {
    onTime("timer");
  };
  for (const name of events) {
    video.addEventListener(name, onEvent);
  }
  return {
    waitFor: (at) => {
      clearTimeout(timer);
      timer = undefined;
      if (at === undefined || video.paused || video.playbackRate <= 0) {
        return;
      }
      const waitMs = ((at - video.currentTime) * 1000) / video.playbackRate;
      timer = setTimeout(onTimer, Math.max(waitMs, leastWaitMs));
    },
    stop: () => {
      clearTimeout(timer);
      for (const name of events) {
        video.removeEventListener(name, onEvent);
      }
    },
  };
}
