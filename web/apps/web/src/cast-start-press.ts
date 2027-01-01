// SPDX-License-Identifier: MPL-2.0

/**
 * The press that starts a cast on a receiver never pressed since it loaded (D468 §2): how it was
 * made, the page full screen asked in it and left again, a line asking for it in this device's
 * words, the focus held on it, and the cast's end while it waits (cast-start.tsx draws the press).
 */

import type { CastToReceive } from "@orpheum/sdk/live-messages";
import type { Press } from "@orpheum/sdk/together-notes";
import { useEffect, type RefObject } from "react";

import { useCastStateTold } from "./cast-state-told.ts";
import { askPageFullScreen, leaveFullScreenAsked } from "./film-fullscreen.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { layoutNow } from "./layout-decision.ts";
import { useLatest } from "./latest.ts";
import { useToken } from "./services.ts";
import { useTogether } from "./use-together.ts";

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
function enterFullScreen(page: Document): Promise<FullScreenAnswer> | undefined {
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
  const mode = layoutNow().input;
  if (mode === "remote") {
    return words.television;
  }
  return mode === "touch" ? words.touch : words.pointer;
}

/** The cast's answer from the press that started it (D468 §2), the page asked full screen in it. */
export function castAnswerTo(castId: number, press: MouseEvent): CastAnswer {
  return { castId, by: pressOf(press), fullScreen: enterFullScreen(document) };
}

/**
 * Focuses the press, and focuses it again wherever the focus goes after: the arrows reach nothing
 * behind it, so OK always answers it. Taken back once the focus has moved, as a focus() in the blur
 * itself is not kept everywhere.
 */
export function useHoldsTheFocus(buttonRef: RefObject<HTMLButtonElement | null>): void {
  useEffect(() => {
    const button = buttonRef.current;
    focusWithTheBrowsersRing(button);
    const takeBack = (event: FocusEvent): void => {
      if (button !== null && event.target !== button) {
        focusWithTheBrowsersRing(button);
      }
    };
    document.addEventListener("focusin", takeBack);
    return () => {
      document.removeEventListener("focusin", takeBack);
    };
  }, [buttonRef]);
}

/**
 * Tells onGone once the cast ends, as its sender stops it while its receiver waits for its press; and
 * tells the cast's session it waits for its OK, which its remote shows (D555 §4).
 */
export function useEndsWithTheCast(cast: CastToReceive, onGone: () => void): void {
  const token = useToken();
  const { connection, snapshot } = useTogether({
    credential: cast.membershipCredential,
    sessionToken: token,
    // The cast's castee, which its sender hears only from a player (the core's cast heartbeat).
    role: "video",
  });
  useCastStateTold(connection, "waitingForOK");
  const isEnded = snapshot?.status === "ended";
  const goneRef = useLatest(onGone);
  useEffect(() => {
    if (isEnded) {
      goneRef.current();
    }
  }, [goneRef, isEnded]);
}
