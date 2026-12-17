// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { resumes } from "./router.ts";
import { useServices } from "./services.ts";
import { openSessionPanel } from "./session-panel-open.ts";

/**
 * Where an old address leads once it is known (old-addresses.tsx, D384 §2): the page each replaces
 * the address with in the history, never a new entry.
 */

/**
 * Replaces the casting page's old address, once isSendingKnown, with the Play page of fileId, the
 * film this device casts, or home when it casts nothing (0).
 */
export function useCastingAddressLeft(isSendingKnown: boolean, fileId: number): void {
  const { navigation } = useServices();
  useEffect(() => {
    if (isSendingKnown) {
      navigation.replace(
        fileId === 0 ? { screen: "home" } : { screen: "play", fileId, start: resumes },
      );
    }
  }, [isSendingKnown, fileId, navigation]);
}

/** What the Watch Together session this browser is in says, for useTogetherAddressLeft. */
export interface TogetherAddressSays {
  /** The group's film; 0 when nothing plays; undefined while the session has not said. */
  readonly fileId: number | undefined;
  /** Whether the session has ended. */
  readonly isEnded: boolean;
  /** Whether this browser is in no session at all. */
  readonly hasNone: boolean;
}

/**
 * Replaces Watch Together's old page address with the Play page of the group's film, once known;
 * with nothing playing, no session or one ended, with home, the session's panel open over it where a
 * session is on with nothing playing (D722 §7, D740 §1): with none there is no panel, and a session starts
 * from a title's page (D722 §6).
 */
export function useTogetherAddressLeft({ fileId, isEnded, hasNone }: TogetherAddressSays): void {
  const { navigation } = useServices();
  useEffect(() => {
    if (fileId !== undefined && fileId !== 0) {
      navigation.replace({ screen: "play", fileId, start: resumes });
    } else if (hasNone || fileId === 0 || isEnded) {
      navigation.replace({ screen: "home" });
      if (!hasNone && !isEnded) {
        openSessionPanel();
      }
    }
  }, [fileId, isEnded, hasNone, navigation]);
}
