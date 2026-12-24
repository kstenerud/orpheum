// SPDX-License-Identifier: MPL-2.0

import wordmarkSource from "@orpheum/sdk-web/orpheum-logo.svg";

import { readAgainAfter, standingOf } from "./idle.ts";

/** What the idle screen says under the wordmark (D821 §1). */
export const waitingWords = "Waiting for something to play";

/**
 * How long a film played to its end stays on the TV before the idle screen covers it (D821 §5; the
 * owner, 2026-12-24: "after a 30s timeout start showing the idle screen again"): long enough to read
 * an Up next offered, short enough that nothing still is left on the TV.
 */
export const endedCoveredAfterMs = 30_000;

/**
 * The receiver's idle screen (D821): Orpheum's wordmark and waitingWords, shown while nothing is on
 * video, as before any film or once one is taken off at its end, so that a TV cast to with nothing
 * playing does not look switched off; and over a film played to its end once it has stood so for
 * endedCoveredAfterMs, its Up next too, the caster's offer still choosable (D821 §5). Hidden while a
 * film is on it otherwise, playing or paused. It starts in the centre and drifts slowly about the
 * screen (index.html's receiver__idle), so that nothing stands still on a TV for the 20 minutes
 * before the receiver closes itself (idle.ts). Returns the screen, put before video's caption and
 * panels by its caller.
 */
export function idleScreen(video: HTMLVideoElement): HTMLElement {
  const screen = document.createElement("div");
  screen.className = "receiver__idle";
  const wordmark = document.createElement("img");
  wordmark.className = "receiver__idle-wordmark";
  wordmark.src = wordmarkSource;
  wordmark.alt = "Orpheum";
  const words = document.createElement("p");
  words.textContent = waitingWords;
  screen.append(wordmark, words);
  let isEndedLong = false;
  let endedTimer: ReturnType<typeof setTimeout> | undefined;
  const readAgain = (): void => {
    screen.hidden = standingOf(video) !== "idle" && !isEndedLong;
  };
  const readAfter = (event: Event): void => {
    clearTimeout(endedTimer);
    isEndedLong = false;
    if (event.type === "ended") {
      endedTimer = setTimeout(() => {
        isEndedLong = true;
        readAgain();
      }, endedCoveredAfterMs);
    }
    readAgain();
  };
  for (const type of readAgainAfter) {
    video.addEventListener(type, readAfter);
  }
  readAgain();
  return screen;
}
