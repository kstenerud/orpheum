// SPDX-License-Identifier: MPL-2.0

/*
 * What this browser keeps of a person's choices about the page itself, the one way to keep each:
 * a flag, on or off (the debug switch, Show cast log), a note put away for good (useDismissed), and
 * a banner put away for a day (useSnoozed). Kept in the services' storage (Services.storage), which a
 * browser that refuses it keeps for the page's life alone.
 */

import { useCallback, useState } from "react";

import type { StringStorage } from "./browser-storage.ts";
import { useServices } from "./services.ts";

/** Whether the flag at key is on in storage: off until turned on ("1"). */
export function isFlagOn(key: string, storage: StringStorage): boolean {
  return storage.getItem(key) === "1";
}

/** Keeps the flag at key on or off in storage, off as no entry at all. */
export function keepFlag(key: string, isOn: boolean, storage: StringStorage): void {
  if (isOn) {
    storage.setItem(key, "1");
  } else {
    storage.removeItem(key);
  }
}

/** The flag at key, read from this browser once as first drawn, and kept there at each turn. */
export function useFlag(key: string): readonly [boolean, (isOn: boolean) => void] {
  const { storage } = useServices();
  const [isOn, setIsOn] = useState(() => isFlagOn(key, storage));
  const turn = useCallback(
    (isNowOn: boolean) => {
      keepFlag(key, isNowOn, storage);
      setIsOn(isNowOn);
    },
    [key, storage],
  );
  return [isOn, turn];
}

/** Whether this browser's person put the note at key away, for good, and the way to put it away. */
export function useDismissed(key: string): readonly [boolean, () => void] {
  const [isDismissed, turn] = useFlag(key);
  const dismiss = useCallback(() => {
    turn(true);
  }, [turn]);
  return [isDismissed, dismiss];
}

/** How long a snooze hides a banner: a day (security-updates.md Part B, D852 §2). */
export const snoozeLastsMs: number = 24 * 60 * 60 * 1000;

/** A banner that can be snoozed: the storage key it is kept at, and what it names, a fix or a version. */
interface SnoozedBanner {
  readonly key: string;
  readonly what: string;
}

/**
 * Whether this browser's admin snoozed banner for what it names, and the day has not passed at
 * nowMs. A snooze of another hides nothing: a new one is shown at once.
 */
function isSnoozed(storage: StringStorage, banner: SnoozedBanner, nowMs: number): boolean {
  const [until = "", snoozedWhat] = (storage.getItem(banner.key) ?? "").split(" ");
  return snoozedWhat === banner.what && nowMs < Number(until);
}

/** Snoozes banner for what it names, in this browser, for a day from nowMs. */
function snooze(storage: StringStorage, banner: SnoozedBanner, nowMs: number): void {
  storage.setItem(banner.key, `${String(nowMs + snoozeLastsMs)} ${banner.what}`);
}

/**
 * Whether the banner at key is snoozed for what it names (none, nothing to snooze yet), and the way
 * to snooze it for a day. Read against the page's time when drawn first: a snooze that ends while the
 * page stays open shows again at its next load.
 */
export function useSnoozed(key: string, what: string | undefined): readonly [boolean, () => void] {
  const { storage } = useServices();
  const [snoozedWhat, setSnoozedWhat] = useState<string | undefined>(undefined);
  const [shownAtMs] = useState(() => Date.now());
  const isSnoozedNow =
    what !== undefined && (snoozedWhat === what || isSnoozed(storage, { key, what }, shownAtMs));
  const snoozeIt = useCallback(() => {
    if (what !== undefined) {
      snooze(storage, { key, what }, Date.now());
      setSnoozedWhat(what);
    }
  }, [key, what, storage]);
  return [isSnoozedNow, snoozeIt];
}
