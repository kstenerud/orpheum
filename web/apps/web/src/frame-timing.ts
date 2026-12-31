// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState } from "react";
import type { PresentedFrame, VideoElement } from "@orpheum/sdk/media-element";

/**
 * How late a video's picture reaches the screen, as the browser says of each frame it shows
 * (requestVideoFrameCallback): from the frame's handing to the compositor to when it is expected on
 * screen, and how far it is behind the sound the element plays then. The owner's TCL TV, in TV Bro,
 * showed the picture about half a second after its sound, and nothing measured it (2026-10-24).
 */
export interface FrameTiming {
  /** How many frames the figures are the middle of. */
  readonly frames: number;
  /** From the frame's handing to the compositor to its expected display, in milliseconds. */
  readonly displayAfterMs: number;
  /** How far the picture on screen is behind the sound playing then, in milliseconds. */
  readonly behindSoundMs: number;
}

/** How many frames a timing is the middle of: one sample, two seconds of a 24 fps film. */
export const framesTimed = 48;

/**
 * The farthest a picture is believed behind or ahead of its sound. A real lag is under a second;
 * Safari on a Mac says a frame's mediaTime from the host's clock, not the film's, about 44 days
 * ahead of the sound on the owner's Mac (idiosyncrasies.md, "Safari's requestVideoFrameCallback
 * gives a mediaTime that is not the film's"), and such a figure says nothing.
 */
export const farthestBehindSoundMs = 10_000;

/** The middle of values, which a frame or two held up by a seek or a stall does not move. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * Times a sample of framesTimed frames each time video starts playing, at its start and again after
 * a pause, a seek or a wait, and tells onTiming their middle; between samples it asks the browser
 * for no frame. A callback asked for on every frame runs the page's rendering steps for each, 24 to
 * 60 a second, beside a weak device's decoding, for as long as the film plays (the efficiency
 * audit's finding 2, web-client-efficiency-audit-2026-10-28.md). A video already playing is sampled
 * at once. It returns the stop. A browser without requestVideoFrameCallback is told as undefined,
 * once, and so is a sample whose picture is farther from its sound than farthestBehindSoundMs: its
 * browser does not say the frames' times in the film.
 */
export function timeFrames(
  video: VideoElement,
  onTiming: (timing: FrameTiming | undefined) => void,
): () => void {
  const request = video.requestVideoFrameCallback; // the port's optional part, called as its method
  if (typeof request !== "function") {
    onTiming(undefined);
    return () => undefined;
  }
  let isStopped = false;
  let isSampling = false;
  const displayAfter: number[] = [];
  const behind: number[] = [];
  const onFrame = (nowMs: number, frame: PresentedFrame): void => {
    if (isStopped) {
      return;
    }
    if (!video.paused && !video.seeking) {
      // The sound playing when the frame is on screen: where the element is now, and the time
      // until the frame shows.
      const soundPositionSeconds = video.currentTime + (frame.expectedDisplayTime - nowMs) / 1000;
      displayAfter.push(frame.expectedDisplayTime - frame.presentationTime);
      behind.push((soundPositionSeconds - frame.mediaTime) * 1000);
      if (behind.length >= framesTimed) {
        isSampling = false;
        const behindSoundMs = Math.round(median(behind));
        onTiming(
          Math.abs(behindSoundMs) > farthestBehindSoundMs
            ? undefined
            : {
                frames: behind.length,
                displayAfterMs: Math.round(median(displayAfter)),
                behindSoundMs,
              },
        );
        return;
      }
    }
    request.call(video, onFrame);
  };
  const sample = (): void => {
    if (isStopped || isSampling) {
      return;
    }
    isSampling = true;
    displayAfter.length = 0;
    behind.length = 0;
    request.call(video, onFrame);
  };
  video.addEventListener("playing", sample);
  if (!video.paused) {
    sample();
  }
  return () => {
    isStopped = true;
    video.removeEventListener("playing", sample);
  };
}

/**
 * The latest timing of video's frames (timeFrames): undefined until the first, "unknown" when its
 * browser cannot say. One video's sampling runs unbroken however often its page draws again; null
 * times nothing.
 */
export function useFrameTiming(video: VideoElement | null): FrameTiming | undefined | "unknown" {
  const [timing, setTiming] = useState<FrameTiming | undefined | "unknown">(undefined);
  useEffect(() => {
    if (video === null) {
      return undefined;
    }
    return timeFrames(video, (timed) => {
      setTiming(timed ?? "unknown");
    });
  }, [video]);
  return timing;
}
