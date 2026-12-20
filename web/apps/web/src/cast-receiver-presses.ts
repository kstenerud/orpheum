// SPDX-License-Identifier: MPL-2.0

/**
 * The presses a cast's receiver hears before anything else on its page (cast-receiver.tsx): the
 * first, which turns on the sound the browser refused (D358 §5, D468 §4), Back, which stays on the
 * page (ControlledMode), and a mouse's click on the video, which pauses or plays it (D338 §5).
 */

import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type { Press } from "@orpheum/sdk/together-notes";
import { soundOnAtTap } from "@orpheum/sdk/together-sound";
import { useCallback, useEffect, type RefObject } from "react";

import { pressOf } from "./cast-start-press.ts";
import { leaveFullScreenAsked } from "./film-fullscreen.ts";
import { commandOf, keyCodeOf } from "./input-buttons.ts";
import { onCommand } from "./input-commands.ts";
import { useLatest } from "./latest.ts";
import type { Navigation } from "./navigation.ts";
import { useMutedByTheBrowser } from "./played-muted.ts";
import { answerPlayerCommand } from "./player-commands.ts";
import { isAMousesClick, TouchClock, touchClockEvents } from "./player-taps.ts";

/**
 * Turns on, at the receiver's first press, the sound the browser refused while it plays video muted
 * (SoundAtAnyPress, cast-receiver.tsx), telling connection: whether the film plays muted by the
 * browser still.
 */
export function useSoundOnAtAnyPress(props: {
  readonly video: HTMLVideoElement | null;
  readonly connection: Pick<TogetherConnection, "note"> | undefined;
}): boolean {
  const { video } = props;
  const muted = useMutedByTheBrowser(video);
  const latestRef = useLatest(props);
  const { setIsMuted } = muted;
  const turnOn = useCallback(
    (by: Press): void => {
      const { video: shown, connection } = latestRef.current;
      if (shown === null || connection === undefined) {
        return;
      }
      setIsMuted(false);
      soundOnAtTap(shown, connection, by);
    },
    [latestRef, setIsMuted],
  );
  useFirstPressTurnsSoundOn(muted.isMutedRef, turnOn);
  return muted.isMuted;
}

/**
 * Hears, before anything else on the page, the first press while isMutedRef says the film plays
 * muted, and takes it for turnOn: a key that is a press (isNoSoundPress), or a click or a tap, with
 * the click a TV browser makes of the same OK.
 */
function useFirstPressTurnsSoundOn(
  isMutedRef: RefObject<boolean>,
  turnOn: (by: Press) => void,
): void {
  useEffect(() => {
    let keyTurnedItOnAt = Number.NEGATIVE_INFINITY;
    const take = (event: Event): void => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onKey = (event: KeyboardEvent): void => {
      if (!isMutedRef.current || isNoSoundPress(event)) {
        return;
      }
      take(event);
      keyTurnedItOnAt = performance.now();
      turnOn("key");
    };
    const onClick = (event: MouseEvent): void => {
      if (performance.now() - keyTurnedItOnAt <= samePressWithinMs) {
        take(event); // the click a TV browser makes of the OK that turned the sound on
        return;
      }
      if (isMutedRef.current) {
        take(event);
        turnOn(pressOf(event));
      }
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("click", onClick, true);
    };
  }, [isMutedRef, turnOn]);
}

/**
 * Whether a key press is one that turns no sound on: Escape and a modifier, which no browser counts
 * as a press that lets a page play sound (the HTML standard's activation-triggering input events), a
 * shortcut, and Back, which leaves full screen as it always does (ControlledMode).
 */
function isNoSoundPress(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.altKey || event.metaKey || modifierKeys.has(event.key)) {
    return true;
  }
  // Escape is Back too.
  return commandOf({ kind: "key", key: event.key, keyCode: keyCodeOf(event) }) === "back";
}

/** The keys that only modify another. */
const modifierKeys = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Fn"]);

/**
 * How soon after an OK a click is the same press, in milliseconds: a TV browser may follow OK's key
 * with the click it makes on what has focus, which is not a second press. A justified constant, well
 * under any two presses a hand makes.
 */
const samePressWithinMs = 100;

/**
 * Keeps Back on the receiver's page: Back as a command, heard before anything else on the page,
 * leaves full screen where the page is in it and otherwise does nothing, where the Play page's would
 * leave the page; and a Fire TV's Back, a step of the history and never a key (idiosyncrasies.md),
 * steps off an entry held over the page (holdBack), held again each time, never off the page.
 */
export function useBackStaysHere(navigation: Navigation): void {
  useEffect(() => {
    const stopCommands = onCommand(
      window,
      (detail, event) => {
        if (detail.command !== "back") {
          return;
        }
        event.preventDefault();
        if (document.fullscreenElement instanceof Element) {
          leaveFullScreenAsked(document);
        }
      },
      { isCapture: true },
    );
    let release = (): void => undefined;
    const hold = (): void => {
      release = navigation.holdBack(hold);
    };
    hold();
    return () => {
      stopCommands();
      release();
    };
  }, [navigation]);
}

/**
 * Pauses or plays the video a mouse's click lands on (pauseOrPlayAtAClick); a click a key made
 * (detail 0), a finger's or a pen's (touches), or one following OK as the same press, is not a
 * mouse's click.
 */
export function useClicksPauseOrPlay(): void {
  useEffect(() => {
    let lastSelectAt = Number.NEGATIVE_INFINITY;
    const stopCommands = onCommand(
      window,
      (detail) => {
        if (detail.command === "select") {
          lastSelectAt = performance.now();
        }
      },
      { isCapture: true },
    );
    const touches = new TouchClock();
    const onClick = (event: MouseEvent): void => {
      if (performance.now() - lastSelectAt <= samePressWithinMs) {
        return;
      }
      pauseOrPlayAtAClick(event, touches);
    };
    for (const name of touchClockEvents) {
      window.addEventListener(name, touches.heard, { capture: true, passive: true });
    }
    window.addEventListener("click", onClick, true);
    return () => {
      stopCommands();
      for (const name of touchClockEvents) {
        window.removeEventListener(name, touches.heard, { capture: true });
      }
      window.removeEventListener("click", onClick, true);
    };
  }, []);
}

/**
 * Pauses or plays the video a mouse's click lands on, as a click on an ordinary page's video does,
 * whose browser controls answer it; the receiver's video has a television's controls instead (D338
 * §5), and a video with no browser controls does nothing at a click (the owner, Chrome, 2026-10-27).
 * A tap opens the controls alone, as an ordinary page's on a phone does: only a click known to be a
 * mouse's (isAMousesClick), as the player has it, since a tap's click may carry a mouse's pointerType
 * or none (idiosyncrasies.md).
 */
function pauseOrPlayAtAClick(event: MouseEvent, touches: TouchClock): void {
  const { target } = event;
  if (target instanceof HTMLVideoElement && isAMousesClick(event, touches)) {
    answerPlayerCommand(target, "playPause");
  }
}
