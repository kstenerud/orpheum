// SPDX-License-Identifier: MPL-2.0

/**
 * A quality a chunked playback gives up as one this device cannot play (D266): the event its video
 * is sent (chunked.ts's sendUnplayable), and the quality read back from it, for the play report and
 * the person's pause.
 */

/**
 * The event a chunked playback's video is sent when it gives up a quality as one this device
 * cannot play, its detail an UnplayableQuality, for the play report to tell the core (D266).
 */
export const playerFoundUnplayableEvent = "orpheumplayerfoundunplayable";

/** A quality given up as unplayable here: its BANDWIDTH, in kbit/s, and where the video stood. */
export interface UnplayableQuality {
  readonly qualityKbps: number;
  readonly positionMs: number;
  /** Whether it was the film's own picture, offered then to none of the device's later playbacks of the film. */
  readonly isFilmsOwnPicture?: boolean;
  /**
   * The video as it was when the quality was given up, before its decoding was built anew: its
   * readyState, whether it was paused, what its picture's and sound's buffers held, and its last
   * error. A stall reported after showed only the rebuilt pipeline refilling (D266).
   */
  readonly readyState?: number;
  readonly isPaused?: boolean;
  readonly videoBuffered?: string;
  readonly audioBuffered?: string;
  readonly lastError?: string;
}

/** An event's UnplayableQuality, or undefined when it carries none. */
export function unplayableOf(event: Event): UnplayableQuality | undefined {
  if (!(event instanceof CustomEvent)) {
    return undefined;
  }
  const detail: unknown = event.detail;
  if (typeof detail !== "object" || detail === null) {
    return undefined;
  }
  const fields = Object.fromEntries(Object.entries(detail));
  const { qualityKbps, positionMs, readyState, isPaused, isFilmsOwnPicture } = fields;
  if (typeof qualityKbps !== "number" || typeof positionMs !== "number") {
    return undefined;
  }
  const text = (key: string): Readonly<Record<string, string>> =>
    typeof fields[key] === "string" ? { [key]: fields[key] } : {};
  return {
    qualityKbps,
    positionMs,
    ...(typeof readyState === "number" ? { readyState } : {}),
    ...(typeof isPaused === "boolean" ? { isPaused } : {}),
    ...(typeof isFilmsOwnPicture === "boolean" ? { isFilmsOwnPicture } : {}),
    ...text("videoBuffered"),
    ...text("audioBuffered"),
    ...text("lastError"),
  };
}
