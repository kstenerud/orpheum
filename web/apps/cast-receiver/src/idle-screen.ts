// SPDX-License-Identifier: MPL-2.0

import wordmarkSource from "@orpheum/sdk-web/orpheum-logo.svg";

import { readAgainAfter, standingOf } from "./idle.ts";

/** What the idle screen says under the wordmark (D821 §1). */
export const waitingWords = "Waiting for something to play";

/**
 * The receiver's idle screen (D821): Orpheum's wordmark and waitingWords, shown while nothing is on
 * video, as before any film or once one is taken off at its end, so that a TV cast to with nothing
 * playing does not look switched off; hidden while a film is on it, playing or paused. It starts in
 * the centre and drifts slowly about the screen (index.html's receiver__idle), so that nothing stands still on a TV for
 * the 20 minutes before the receiver closes itself (idle.ts). Returns the screen, put before video's
 * caption and panels by its caller.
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
  const readAgain = (): void => {
    screen.hidden = standingOf(video) !== "idle";
  };
  for (const type of readAgainAfter) {
    video.addEventListener(type, readAgain);
  }
  readAgain();
  return screen;
}
