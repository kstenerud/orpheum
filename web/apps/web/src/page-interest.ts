// SPDX-License-Identifier: MPL-2.0

import { shownWithin } from "@orpheum/sdk/shown-page";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type Context,
} from "react";

import { useServices } from "./services.ts";

/**
 * How often, in seconds, a shown film's or series' page says so: the server's
 * interestSaidEverySeconds, its starting value until the client settings are read (D324 §1).
 */
export const InterestSaidEveryContext: Context<number> = createContext(15);

/**
 * How long a page's interest, and its tiles', outlasts its tab hidden, in milliseconds: a phone
 * locked for a moment is still its person's, a tab hidden for minutes is nobody's (D341 §1). A
 * constant, not a setting, until a device shows it wrong. The server's interestLapsesAfterSeconds
 * (45) outlasts the interestSaidEverySeconds (15) between words said through it.
 */
export const hiddenPageKeepsInterestMs = 30_000;

/**
 * Whether the tab shows, or was hidden less than graceMs ago (shownWithin, D341): the one reader of
 * the tab's shown-ness that page and tile interest and Up next's countdown keep to; 0 is the tab
 * shown now.
 */
export function useShownWithin(graceMs: number): boolean {
  const reader = useMemo(
    () => shownWithin(typeof document === "undefined" ? undefined : document, graceMs),
    [graceMs],
  );
  return useSyncExternalStore(reader.subscribe, reader.isShown, reader.isShown);
}

/**
 * Says the server's work for itemId comes first while its page is shown (D324 §1): at once, again
 * every interestSaidEverySeconds while the tab shows or was hidden less than
 * hiddenPageKeepsInterestMs ago, and that it left as that grace runs out, the page goes (a kept page
 * under Play too, D637: its effects stop) or the page unloads, the request kept alive past the
 * page; said again as the tab shows (D341 §1). A series' page that shows one season says which,
 * whose episodes the server then raises (the owner, 2026-10-24).
 */
export function usePageInterest(itemId: number, season?: number): void {
  const { api } = useServices();
  const everySeconds = useContext(InterestSaidEveryContext);
  const isShown = useShownWithin(hiddenPageKeepsInterestMs);
  useEffect(() => {
    if (!isShown) {
      return undefined;
    }
    // A series' season is its group (D186 §2); a film's page or a series' own names none.
    const thisPage = { item: itemId, ...(season === undefined ? {} : { group: season }) };
    const say = (): void => {
      void api.PUT("/interest/page", { body: thisPage }).catch(() => undefined);
    };
    const leave = (): void => {
      void api
        .DELETE("/interest/page", { params: { query: thisPage }, keepalive: true })
        .catch(() => undefined);
    };
    say();
    const timer = setInterval(say, everySeconds * 1000);
    window.addEventListener("pagehide", leave);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [api, itemId, season, everySeconds, isShown]);
}
