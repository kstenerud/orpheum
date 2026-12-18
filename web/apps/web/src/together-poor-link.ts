// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { NoteTold } from "./corner-notes.tsx";
import { useSessionHere } from "./together-membership.ts";

/**
 * How long this person's connection must have been fine before its turning poor again is told again:
 * a minute (D740 §10), so a link that comes and goes is told once, not each time it goes.
 */
export const poorLinkToldAgainAfterFineMs = 60_000;

/**
 * Tells, by tell, "Your connection is poor" as one of this page's person's devices judges its link so
 * (D740 §10): once, and again only after it has been fine for poorLinkToldAgainAfterFineMs. Only the
 * person whose connection it is is told; the others see its mark on their chip. Called as its user
 * renders.
 */
export function useTellsYourPoorLink(tell: (notes: readonly NoteTold[]) => void): void {
  const { t } = useTranslation();
  const session = useSessionHere();
  const isConnected = session?.status === "connected";
  const isPoor = isConnected && session.you?.isLinkPoor === true;
  const isFine = isConnected && !isPoor;
  const [isTold, setIsTold] = useState(false);
  if (isPoor && !isTold) {
    setIsTold(true);
    tell([t("together.link.yoursPoor")]);
  }
  useEffect(() => {
    if (!isTold || !isFine) {
      return undefined;
    }
    const armed = setTimeout(() => {
      setIsTold(false);
    }, poorLinkToldAgainAfterFineMs);
    return () => {
      clearTimeout(armed);
    };
  }, [isTold, isFine]);
}
