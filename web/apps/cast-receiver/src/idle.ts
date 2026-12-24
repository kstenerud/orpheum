// SPDX-License-Identifier: MPL-2.0

/**
 * The receiver's own idle close (the plan file's "A film played to its end with nothing next goes
 * back to its page", its cast part; Google's design checklist for a receiver): CAF's own idle timeout
 * is off, as it cannot see our player, which replaces CAF's (caf.ts), so the receiver times itself by
 * its video. Started with nothing ever put on it, it closes after idleClosesAfterMs; once a film
 * has been on it, paused, ended, or taken off at its end with nothing next, after pausedClosesAfterMs
 * (the owner, 2026-11-18: "20 minutes for all of those chromecast cases"). Playing, it stays; its
 * film stalled, playing but its time not moving on, it closes as paused (D823 §2).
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
 * The video's events after which the idle close reads again whether its film is stalled, beside
 * readAgainAfter: waiting, as Chromium tells a film run out of what it has to play, and timeupdate,
 * as its time moves on again. Not stalled, which tells of a source's fetching, not of the film's
 * play, and which a media source's video, as our player's is, does not fire by its play.
 */
const readStallAfter = ["waiting", "timeupdate"] as const;

/**
 * Where a film stalled at, in seconds of its time, which it stays until its time moves on (D823 §2):
 * set at waiting, kept until its time is elsewhere; none once a new film starts or the video is
 * emptied. A playing film stalled counts toward the idle close as a paused one does.
 */
function stalledAt(
  video: HTMLVideoElement,
  event: string,
  at: number | undefined,
): number | undefined {
  if (event === "waiting") {
    return at ?? video.currentTime;
  }
  if (event === "loadstart" || event === "emptied" || video.currentTime !== at) {
    return undefined;
  }
  return at;
}

/**
 * Has the receiver close, by close, once video has stood idle, no film ever on it, for
 * idleClosesAfterMs, or otherwise not playing for pausedClosesAfterMs, a film stalled counted as
 * paused (D823 §2), timed from when it came to stand so; returns the watch's end. Read at once: a
 * receiver started with nothing on it closes too.
 */
export function closesWhenIdle(video: HTMLVideoElement, close: () => void): () => void {
  let standing: Standing | undefined;
  let hasHadAFilm = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stall: number | undefined;
  const readAgain = (event?: Event): void => {
    stall = event === undefined ? undefined : stalledAt(video, event.type, stall);
    const stood = standingOf(video);
    const now = stood === "playing" && stall !== undefined ? "paused" : stood;
    if (now === standing) {
      return; // timed from when it came to stand so, not from each event since
    }
    standing = now;
    hasHadAFilm ||= now !== "idle";
    clearTimeout(timer);
    timer =
      now === "playing"
        ? undefined
        : setTimeout(
            close,
            now === "idle" && !hasHadAFilm ? idleClosesAfterMs : pausedClosesAfterMs,
          );
  };
  const readAfter = [...readAgainAfter, ...readStallAfter];
  for (const type of readAfter) {
    video.addEventListener(type, readAgain);
  }
  readAgain();
  return () => {
    clearTimeout(timer);
    for (const type of readAfter) {
      video.removeEventListener(type, readAgain);
    }
  };
}
