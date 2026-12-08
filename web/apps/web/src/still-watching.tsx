// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import { useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { OfferCard } from "./offer-card.tsx";
import { useFocusAsItShows } from "./convenience-area.tsx";
import { forgetAutoplays } from "./still-watching-run.ts";

/**
 * The "Still watching?" card, in Up next's place: Continue plays the next episode, focused so OK
 * presses it; Stop leaves the film.
 */
export function StillWatching(props: {
  readonly onContinue: () => void;
  readonly onStop: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const continueRef = useRef<HTMLButtonElement>(null);
  useFocusAsItShows(true, true, continueRef); // as it shows, wherever focus is
  return (
    <section className="still-watching" aria-label={t("upNext.stillWatching")}>
      <OfferCard
        words={t("upNext.stillWatching")}
        buttons={
          <>
            <button
              ref={continueRef}
              type="button"
              onClick={() => {
                forgetAutoplays();
                props.onContinue();
              }}
            >
              {t("upNext.continue")}
            </button>
            <button type="button" onClick={props.onStop}>
              {t("upNext.stop")}
            </button>
          </>
        }
      />
    </section>
  );
}
