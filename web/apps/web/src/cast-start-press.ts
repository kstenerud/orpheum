// SPDX-License-Identifier: MPL-2.0

/**
 * The press that starts a cast on a receiver never pressed since it loaded (D468 §2): how it was
 * made, the page full screen asked in it and left again, and a line asking for it in this device's
 * words (cast-start.tsx draws the press).
 */

import type { Press } from "@orpheum/sdk";
import { askPageFullScreen, leaveFullScreenAsked } from "./film-fullscreen.ts";
import { inputModeNow } from "./input-mode.ts";

/** What a browser answered a request to put the page full screen. */
type FullScreenAnswer = "entered" | "refused";

/**
 * The press that started a cast on a receiver whose page had not been pressed since it loaded (D468
 * §2, D358 §2): how it was made, and what the browser answered the full screen asked for in it,
 * undefined where none was asked, the page full screen already.
 */
export interface CastAnswer {
  readonly castId: number;
  readonly by: Press;
  readonly fullScreen: Promise<FullScreenAnswer> | undefined;
}

/**
 * How a click was pressed: by a key (a click a key made has no count, as a remote's OK on a button
 * makes), a touch's tap, or a mouse's click.
 */
export function pressOf(event: MouseEvent): Press {
  if (event.detail === 0) {
    return "key";
  }
  return "pointerType" in event && event.pointerType === "touch" ? "tap" : "click";
}

/**
 * Asks for the whole page full screen, from a press: the Fullscreen API needs one made moments
 * before (transient activation), which a cast's own start never is (idiosyncrasies.md). The page,
 * not the player's stage, which the Play page has not made yet; the stage fills the page then
 * (cast-receiver.tsx). Undefined where the page is full screen already.
 */
export function enterFullScreen(page: Document): Promise<FullScreenAnswer> | undefined {
  if (page.fullscreenElement instanceof Element) {
    return undefined;
  }
  if (typeof page.documentElement.requestFullscreen !== "function") {
    return Promise.resolve("refused");
  }
  return askPageFullScreen(page).then((isEntered): FullScreenAnswer =>
    isEntered ? "entered" : "refused",
  );
}

/** Leaves the full screen enterFullScreen asked for, where the page holds it. */
export function leaveFullScreen(page: Document): void {
  if (page.fullscreenElement === page.documentElement) {
    leaveFullScreenAsked(page);
  }
}

/** A line asking for a press, in the words of each way a device presses. */
export interface PressWords {
  readonly television: string;
  readonly touch: string;
  readonly pointer: string;
}

/**
 * Of words, those for the way this device presses: a television's remote ("Press OK"), a touch
 * screen's tap, or a pointer's click.
 */
export function inThisDevicesWords(words: PressWords): string {
  const mode = inputModeNow();
  if (mode === "remote") {
    return words.television;
  }
  return mode === "touch" ? words.touch : words.pointer;
}
