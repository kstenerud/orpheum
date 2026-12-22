// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { ComponentType, JSX, RefObject } from "react";

import type { OfferPlace } from "./offer-place.ts";
import type { FilmParts } from "./film-parts.ts";

/**
 * An offer the player draws: Skip intro and its kind (segments.tsx), Up next or Still watching
 * (up-next.tsx). Given to the overlay rather than imported, so the overlay knows no offer's module.
 */
export type OfferPiece = ComponentType<FilmParts & OfferPlace>;

/**
 * The overlay's convenience area: the offer while one is on, which shows alone while the rest of the
 * overlay is hidden, at the film's bottom-right on its own backing (R56; player-overlay.css), above
 * the rows. When the film ends is said by its times or the bar instead (P10, target-timeline.tsx).
 */
export function ConvenienceArea(props: {
  readonly film: FilmParts;
  readonly offer: OfferPiece | undefined;
  readonly hasOffer: boolean;
  readonly isOverlayFull: boolean;
  readonly onOffered: (isOffered: boolean) => void;
  readonly areaRef: RefObject<HTMLDivElement | null>;
}): JSX.Element {
  const { film, offer: Offer, hasOffer, isOverlayFull, onOffered, areaRef } = props;
  return (
    <div ref={areaRef} className="convenience-area" data-has-offer={hasOffer ? "" : undefined}>
      {Offer === undefined ? null : (
        <Offer {...film} isOverlayFull={isOverlayFull} onOffered={onOffered} />
      )}
    </div>
  );
}
