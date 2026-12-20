// SPDX-License-Identifier: MPL-2.0

/**
 * A button whose press repeats while held: a remote pad's Volume down and up (remote-pad.tsx, D548
 * §6), and a stepper's − and + (stepper.tsx).
 */

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

import { useLatest } from "./latest.ts";

/** How long Volume down or up is held before it repeats, in ms (D548 §6). A justified constant. */
const heldRepeatsAfterMs = 500;

/** How often a held Volume down or up repeats, in ms (D548 §6). A justified constant. */
const heldRepeatsEveryMs = 300;

/**
 * A button's press that repeats while held (D548 §6): once at a click, as a keyboard's Enter or a
 * short tap presses it; held down, again after heldRepeatsAfterMs and every heldRepeatsEveryMs
 * after, until the pointer lifts, leaves the button or is cancelled. A pointer's click after a hold
 * that repeated is its end, not one press more; a keyboard's click (detail 0) is always a press.
 */
export function useHeldRepeats(press: () => void): {
  readonly onPress: (event: MouseEvent<HTMLDivElement>) => void;
  readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
} {
  const pressRef = useLatest(press);
  const stopRef = useRef<(() => void) | undefined>(undefined);
  const hasRepeatedRef = useRef(false);
  useEffect(
    () => () => {
      stopRef.current?.();
    },
    [],
  );
  return {
    onPress: (event) => {
      if (hasRepeatedRef.current && event.detail > 0) {
        hasRepeatedRef.current = false;
        return;
      }
      pressRef.current();
    },
    onPointerDown: (event) => {
      stopRef.current?.();
      hasRepeatedRef.current = false;
      const button = event.currentTarget;
      let repeats: ReturnType<typeof setInterval> | undefined;
      const wait = setTimeout(() => {
        hasRepeatedRef.current = true;
        pressRef.current();
        repeats = setInterval(() => {
          pressRef.current();
        }, heldRepeatsEveryMs);
      }, heldRepeatsAfterMs);
      const stop = (): void => {
        clearTimeout(wait);
        clearInterval(repeats);
        button.removeEventListener("pointerleave", stop);
        window.removeEventListener("pointerup", stop, true);
        window.removeEventListener("pointercancel", stop, true);
        stopRef.current = undefined;
      };
      button.addEventListener("pointerleave", stop);
      window.addEventListener("pointerup", stop, true);
      window.addEventListener("pointercancel", stop, true);
      stopRef.current = stop;
    },
  };
}
