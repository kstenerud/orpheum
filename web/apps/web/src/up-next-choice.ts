// SPDX-License-Identifier: MPL-2.0

import type { Ending } from "@orpheum/sdk/up-next-lead";
import { noOfferChoice, offerState, type OfferChoice } from "@orpheum/sdk/up-next-offer";
import { useState } from "react";

import { useTellsOffered, type OfferPlace } from "./offer-place.ts";

/**
 * What the person did to Up next's offer, and so whether it shows and counts (offerState, D555 §3),
 * told to onOffered where given; moved back from the end, the offer comes again as it nears it. The
 * one choice the offer over the video here (UpNextOffer) and over a castee (CasteeUpNext) make by.
 */
export function useOfferChoice(
  ending: Ending,
  { isAutoplayOn, onOffered }: Pick<OfferPlace, "onOffered"> & { readonly isAutoplayOn: boolean },
): {
  readonly isShown: boolean;
  readonly isCounting: boolean;
  readonly setChoice: (change: OfferChoice | ((choice: OfferChoice) => OfferChoice)) => void;
} {
  const [choice, setChoice] = useState<OfferChoice>(noOfferChoice);
  const { isNearTheEnd, isShown, isCounting } = offerState(ending, choice, isAutoplayOn);
  // Adjusted as it renders.
  const [wasNear, setWasNear] = useState(isNearTheEnd);
  if (wasNear !== isNearTheEnd) {
    setWasNear(isNearTheEnd);
    if (!isNearTheEnd) {
      setChoice(noOfferChoice);
    }
  }
  useTellsOffered(isShown, onOffered);
  return { isShown, isCounting, setChoice };
}
