// SPDX-License-Identifier: MPL-2.0

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { tabStorage, type StringStorage } from "./browser-storage.ts";
import { linkOf, useCardHold } from "./card-hold.ts";
import { useLayout } from "./layout-decision.ts";
import { useServices } from "./services.ts";

/*
 * The hint a focused card shows where a remote presses, "Hold OK for more" (D597 §4): shown the first
 * few times on this device, and never again once the person has opened a card's "…" by holding OK.
 * Kept per device in the browser's storage (browserStorage), as Home's rows shown are; a time is one
 * tab's, counted at the first card it showed the hint on, so a person reads it across a few visits,
 * not on the first three cards an arrow passes.
 */

/**
 * The browser's key: how many tabs showed the hint, or "used" once a long press opened a card's "…".
 * Named in client-keys.ts.
 */
const hintKey = "orpheum.cardMenu.hint";

/** The tab's key: that this tab's showing was counted. Named in client-keys.ts. */
export const isHintCountedKey = "orpheum.cardMenu.isHintCounted";

/**
 * How many tabs show the hint: "the first few times" (D597 §4), three, the lead's reading until the
 * owner says. A justified constant.
 */
export const cardMenuHintTimes = 3;

/** What the browser's key says: used, or how many tabs showed the hint. */
function timesShown(browser: StringStorage): number | "used" {
  const kept = browser.getItem(hintKey);
  if (kept === "used") {
    return "used";
  }
  const times = Number(kept ?? "0");
  return Number.isInteger(times) && times >= 0 ? times : 0;
}

/** Whether a focused card shows the hint now, in this tab. */
function isCardMenuHintDue(browser: StringStorage, tab: StringStorage): boolean {
  const times = timesShown(browser);
  if (times === "used") {
    return false;
  }
  return tab.getItem(isHintCountedKey) === null
    ? times < cardMenuHintTimes
    : times <= cardMenuHintTimes;
}

/** Notes that a card showed the hint: the tab's first counts one time. */
function noteCardMenuHintShown(browser: StringStorage, tab: StringStorage): void {
  const times = timesShown(browser);
  if (times === "used" || tab.getItem(isHintCountedKey) !== null) {
    return;
  }
  tab.setItem(isHintCountedKey, "1");
  browser.setItem(hintKey, String(times + 1));
}

/** Notes that a long press opened a card's "…": the hint is never shown again on this device. */
function noteCardMenuHeld(browser: StringStorage): void {
  browser.setItem(hintKey, "used");
}

/** What a card's "…" asks of how the card is drawn (useCardMenu). */
export interface CardMenu {
  /** The "…"'s classes: undrawn, and no focus stop, where a remote presses (D597 §2). */
  readonly moreClass: string;
  /** What the link says of the "…" where it is not drawn (D597 §3). */
  readonly linkSays: typeof menuNaming | undefined;
  /** Whether the card shows "Hold OK for more" (D597 §4). */
  readonly isHintShown: boolean;
}

/**
 * A card's "…" as D597 has it: opened by a long press of OK or the Menu key on its link
 * (useCardHold), which presses the "…" itself, drawn or not, as a file's row opens its own
 * (library-folders-view.tsx); where a remote presses, the link says it has a menu, and while it has focus
 * the hint shows the first few times (card-menu-hint.ts). Whether it is due is read from storage as
 * the link takes focus, and is state, since storage changes with no drawing (D650 §3): a hold, which
 * teaches what the hint says, takes it away at once.
 */
export function useCardMenu(cardRef: RefObject<HTMLLIElement | null>, hasMore: boolean): CardMenu {
  const [isHintDue, setIsHintDue] = useState(false);
  const isRemote = useLayout().input === "remote";
  const isHinting = hasMore && isRemote;
  const { storage } = useServices();
  useCardHold(cardRef, hasMore, () => {
    noteCardMenuHeld(storage);
    setIsHintDue(false);
    cardRef.current?.querySelector<HTMLElement>(".poster-card__more")?.click();
  });
  useEffect(() => {
    const link = linkOf(cardRef.current);
    if (!isHinting || link === null) {
      return undefined;
    }
    const focused = (): void => {
      noteCardMenuHintShown(storage, tabStorage());
      setIsHintDue(isCardMenuHintDue(storage, tabStorage()));
    };
    const left = (): void => {
      setIsHintDue(false);
    };
    link.addEventListener("focus", focused);
    link.addEventListener("blur", left);
    return () => {
      link.removeEventListener("focus", focused);
      link.removeEventListener("blur", left);
    };
  }, [cardRef, isHinting, storage]);
  return {
    moreClass: isRemote ? "poster-card__more poster-card__more--undrawn" : "poster-card__more",
    linkSays: isHinting ? menuNaming : undefined,
    isHintShown: isHinting && isHintDue,
  };
}

/**
 * What a card's link says of its "…" where the "…" is not drawn (D597 §3): that it opens a pop-up,
 * and by which keys; a long press, which no attribute names, the hint shows.
 */
const menuNaming = {
  "aria-haspopup": "dialog",
  "aria-keyshortcuts": "ContextMenu Shift+F10",
} as const;

/**
 * A card's element, kept for its "…" (useCardMenu) and told to watch, where given, as it is drawn
 * and gone (PosterCard): placeRef is the card's ref.
 */
export function useCardPlace(watch: ((element: Element | null) => void) | undefined): {
  readonly cardRef: RefObject<HTMLLIElement | null>;
  readonly placeRef: (element: HTMLLIElement | null) => void;
} {
  const cardRef = useRef<HTMLLIElement | null>(null);
  const placeRef = useCallback(
    (element: HTMLLIElement | null) => {
      cardRef.current = element;
      watch?.(element);
    },
    [watch],
  );
  return { cardRef, placeRef };
}
