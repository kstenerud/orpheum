// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, type RefObject } from "react";

import { onCommand, onCommandRelease, type CommandDetail } from "./input-commands.ts";
import { useCommands } from "./input-told.ts";
import { useLatest } from "./latest.ts";

/**
 * How long OK (a remote's select, a keyboard's Enter, a controller's OK) is held on a card before
 * its "…" opens, in ms (D597 §1): longer than a press, which a remote's OK lasts some 100–200 ms,
 * and under a remote's first repeat (400–500 ms, starts-chunks-remote-2026-10-29.md §3.3), so the
 * menu opens before a repeat could act; timed from the first keydown, since whether Silk repeats a
 * held OK is not known. A justified constant.
 */
export const cardHoldOpensAfterMs = 500;

/** A hold of OK on a card being timed: what ends it. */
interface CardHold {
  readonly stop: () => void;
}

/**
 * Opens a card's "…" from its link (the card's, at cardRef: linkOf), while isOn (the card has one), by calling opened
 * (D597 §1): at the Menu key or Shift+F10, and at OK held cardHoldOpensAfterMs. OK let go sooner
 * presses the link then, at its release, as a short press always pressed it; held that long, nothing
 * is pressed, neither the link at the release nor, once the menu took focus, its first entry by the
 * held OK's repeats, nor the link by a click the release might bring. The input layer's own press of
 * OK, at its keydown, is kept from the link, so a long press never also plays the film. A mouse's
 * right-click opens it too, as it opens a file's row's (the audit of the forms' differences, P2),
 * in place of the browser's menu for the link; a finger's long press stays the browser's. A mouse's
 * click and a finger's tap are the link's own.
 */
export function useCardHold(
  cardRef: RefObject<HTMLElement | null>,
  isOn: boolean,
  opened: () => void,
): void {
  const holdRef = useRef<CardHold | undefined>(undefined);
  const openedRef = useLatest(opened);
  useEffect(() => {
    const link = linkOf(cardRef.current);
    if (!isOn || link === null) {
      return undefined;
    }
    const heardKey = (event: KeyboardEvent): void => {
      if (isMenuKey(event) && event.target === link) {
        event.preventDefault();
        openedRef.current();
      }
    };
    let isRightClick = false;
    const pressed = (event: PointerEvent): void => {
      isRightClick = event.pointerType === "mouse" && event.button === 2;
    };
    const asked = (event: MouseEvent): void => {
      if (isRightClick) {
        isRightClick = false;
        event.preventDefault();
        openedRef.current();
      }
    };
    link.addEventListener("keydown", heardKey);
    link.addEventListener("pointerdown", pressed);
    link.addEventListener("contextmenu", asked);
    return () => {
      link.removeEventListener("keydown", heardKey);
      link.removeEventListener("pointerdown", pressed);
      link.removeEventListener("contextmenu", asked);
      holdRef.current?.stop();
    };
  }, [cardRef, isOn, openedRef]);
  useCommands(cardRef, (detail: CommandDetail, event: Event) => {
    const link = linkOf(cardRef.current);
    if (!isOn || detail.command !== "select" || detail.hold === undefined) {
      return;
    }
    if (link === null || document.activeElement !== link) {
      return;
    }
    event.preventDefault();
    if (detail.hold === "continue") {
      return;
    }
    holdRef.current?.stop();
    holdRef.current = startHold(link, () => {
      openedRef.current();
    });
  });
}

/** A card's link, which opens it: the card's own, not one in a pop-up it opened. */
export function linkOf(card: Element | null): HTMLElement | null {
  return card?.querySelector<HTMLElement>(":scope > .poster-card__link") ?? null;
}

/** Times one hold of OK on link: pressed at a short release, open called once held long enough. */
function startHold(link: HTMLElement, open: () => void): CardHold {
  let isOpened = false;
  const timer = setTimeout(() => {
    isOpened = true;
    open();
  }, cardHoldOpensAfterMs);
  // The held OK's repeats, once the menu took focus, are the hold's, not its first entry's.
  const stopRepeats = onCommand(
    document,
    (detail, event) => {
      if (isOpened && detail.command === "select" && detail.hold === "continue") {
        event.preventDefault();
      }
    },
    { isCapture: true },
  );
  const swallowClick = (event: MouseEvent): void => {
    if (isOpened) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  link.addEventListener("click", swallowClick, true);
  const stopReleases = onCommandRelease(window, (release) => {
    if (release.command !== "select") {
      return;
    }
    stopHearing();
    if (!isOpened) {
      link.click();
    }
  });
  function stopHearing(): void {
    clearTimeout(timer);
    stopRepeats();
    stopReleases();
    link.removeEventListener("click", swallowClick, true);
  }
  return { stop: stopHearing };
}

/** Whether a key is a keyboard's own for a context menu: the Menu key, or Shift+F10 (D597 §1). */
export function isMenuKey(event: KeyboardEvent): boolean {
  return event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
}
