// SPDX-License-Identifier: MPL-2.0

import type { StringStorage } from "./browser-storage.ts";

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
export const cardMenuHintKey = "orpheum.cardMenu.hint";

/** The tab's key: that this tab's showing was counted. Named in client-keys.ts. */
export const cardMenuHintCountedKey = "orpheum.cardMenu.hintCounted";

/**
 * How many tabs show the hint: "the first few times" (D597 §4), three, the lead's reading until the
 * owner says. A justified constant.
 */
export const cardMenuHintTimes = 3;

/** What the browser's key says: used, or how many tabs showed the hint. */
function timesShown(browser: StringStorage): number | "used" {
  const kept = browser.getItem(cardMenuHintKey);
  if (kept === "used") {
    return "used";
  }
  const times = Number(kept ?? "0");
  return Number.isInteger(times) && times >= 0 ? times : 0;
}

/** Whether a focused card shows the hint now, in this tab. */
export function isCardMenuHintDue(browser: StringStorage, tab: StringStorage): boolean {
  const times = timesShown(browser);
  if (times === "used") {
    return false;
  }
  return tab.getItem(cardMenuHintCountedKey) === null
    ? times < cardMenuHintTimes
    : times <= cardMenuHintTimes;
}

/** Notes that a card showed the hint: the tab's first counts one time. */
export function noteCardMenuHintShown(browser: StringStorage, tab: StringStorage): void {
  const times = timesShown(browser);
  if (times === "used" || tab.getItem(cardMenuHintCountedKey) !== null) {
    return;
  }
  tab.setItem(cardMenuHintCountedKey, "1");
  browser.setItem(cardMenuHintKey, String(times + 1));
}

/** Notes that a long press opened a card's "…": the hint is never shown again on this device. */
export function noteCardMenuHeld(browser: StringStorage): void {
  browser.setItem(cardMenuHintKey, "used");
}
