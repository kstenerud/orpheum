// SPDX-License-Identifier: MPL-2.0

/**
 * The receiver's own idle close (the plan file's "A film played to its end with nothing next goes
 * back to its page", its cast part; Google's design checklist for a receiver): CAF's own idle timeout
 * is off, as it cannot see our player, which replaces CAF's (caf.ts), so the receiver times itself by
 * its video. Started with nothing ever put on it, it closes after idleClosesAfterMs; once a film
 * has been on it, paused, ended, or taken off at its end with nothing next, after pausedClosesAfterMs
 * (the owner, 2026-11-18: "20 minutes for all of those chromecast cases"). Playing, it stays; its
 * film stalled, playing but its time not moving on between two readings of it (stallReadEveryMs),
 * it closes as paused (D823 §2).
 */

/** How long a receiver no film was ever put on stays before it closes: 5 minutes. */
export const idleClosesAfterMs: number = 5 * 60_000;

/**
 * How long the receiver stays with its film paused or ended, or with nothing on once a film was,
 * before it closes: 20 minutes.
 */
export const pausedClosesAfterMs: number = 20 * 60_000;

/** How the receiver's video stands, for its idle close and its idle screen (idle-screen.ts). */
export type Standing = "playing" | "paused" | "idle";

/** The video's events after which how it stands is read again. */
export const readAgainAfter = [
  "loadstart",
  "play",
  "playing",
  "pause",
  "ended",
  "emptied",
] as const;

/**
 * How video stands: playing; paused, a film on it stopped or played to its end; or idle, nothing on
 * it, as before any film or once one is taken off.
 */
export function standingOf(video: HTMLVideoElement): Standing {
  if (video.currentSrc === "" && video.readyState === 0) {
    return "idle";
  }
  return video.paused || video.ended ? "paused" : "playing";
}

/**
 * How often the idle close reads a playing film's time to see it stalled (D823 §2): its time where
 * it was at the reading before, the film counts as stalled from that earlier reading. Read by the
 * film's clock, not by the video's waiting, which a decoder that freezes need not fire (the
 * Chromecast's Chromium 90). 5 s: a film playing moves its time on with each frame, so two readings
 * this far apart never find it standing; and a stall seen up to 5 s after it began is timed from
 * the earlier reading all the same, so its 20 minutes are not lengthened by the reading.
 */
export const stallReadEveryMs = 5000;

/**
 * Has the receiver close, by close, once video has stood idle, no film ever on it, for
 * idleClosesAfterMs, or otherwise not playing for pausedClosesAfterMs, a film stalled counted as
 * paused (D823 §2), timed from when it came to stand so (a stall from the reading its time was
 * first still since); returns the watch's end. Read at once: a receiver started with nothing on it
 * closes too.
 */
export function closesWhenIdle(video: HTMLVideoElement, close: () => void): () => void {
  let standing: Standing | undefined;
  let hasHadAFilm = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isStalled = false;
  /** The film's time at the last reading while it played; undefined since one not playing. */
  let timeRead: number | undefined;
  /** Reads how video stands again, come to stand so sinceMs ago. */
  const readAgain = (sinceMs = 0): void => {
    const stood = standingOf(video);
    const now = stood === "playing" && isStalled ? "paused" : stood;
    if (now === standing) {
      return; // timed from when it came to stand so, not from each reading since
    }
    standing = now;
    hasHadAFilm ||= now !== "idle";
    clearTimeout(timer);
    timer =
      now === "playing"
        ? undefined
        : setTimeout(
            close,
            (now === "idle" && !hasHadAFilm ? idleClosesAfterMs : pausedClosesAfterMs) - sinceMs,
          );
  };
  const heardEvent = (event: Event): void => {
    if (event.type === "loadstart" || event.type === "emptied") {
      isStalled = false; // another film, or none: no stall of the last one's
      timeRead = undefined;
    }
    readAgain();
  };
  const readTime = (): void => {
    if (standingOf(video) !== "playing") {
      isStalled = false;
      timeRead = undefined;
      readAgain();
      return;
    }
    const time = video.currentTime;
    const wasStalled = isStalled;
    isStalled = time === timeRead;
    timeRead = time;
    readAgain(isStalled && !wasStalled ? stallReadEveryMs : 0);
  };
  for (const type of readAgainAfter) {
    video.addEventListener(type, heardEvent);
  }
  const reading = setInterval(readTime, stallReadEveryMs);
  readAgain();
  return () => {
    clearTimeout(timer);
    clearInterval(reading);
    for (const type of readAgainAfter) {
      video.removeEventListener(type, heardEvent);
    }
  };
}
