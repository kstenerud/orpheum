// SPDX-License-Identifier: MPL-2.0

import "./devices-words.ts";
import "./example-posters.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import poster01 from "./example-posters/poster-01.webp";
import poster02 from "./example-posters/poster-02.webp";
import poster03 from "./example-posters/poster-03.webp";
import poster04 from "./example-posters/poster-04.webp";
import poster05 from "./example-posters/poster-05.webp";
import poster06 from "./example-posters/poster-06.webp";
import poster07 from "./example-posters/poster-07.webp";
import poster08 from "./example-posters/poster-08.webp";
import poster09 from "./example-posters/poster-09.webp";
import poster10 from "./example-posters/poster-10.webp";
import poster11 from "./example-posters/poster-11.webp";
import poster12 from "./example-posters/poster-12.webp";
import poster13 from "./example-posters/poster-13.webp";
import poster14 from "./example-posters/poster-14.webp";
import { ExamplePosterCard, PosterDetail } from "./poster-card.tsx";

/**
 * The made-up films' posters, each by its key in the locale's names (thisDevice.magnification
 * .examples), shipped with the client so that they ask the server for nothing.
 */
const examples = [
  ["poster01", poster01],
  ["poster02", poster02],
  ["poster03", poster03],
  ["poster04", poster04],
  ["poster05", poster05],
  ["poster06", poster06],
  ["poster07", poster07],
  ["poster08", poster08],
  ["poster09", poster09],
  ["poster10", poster10],
  ["poster11", poster11],
  ["poster12", poster12],
  ["poster13", poster13],
  ["poster14", poster14],
] as const;

/**
 * A row of posters at the size this device draws them (D838 K76): made-up films, drawn as every
 * poster list draws a card at --poster-width, as many as the page's width holds, so the person sees
 * the size they choose as they choose it, with no library at all. A picture, not a list: hidden from
 * a screen reader and from focus.
 */
/** An example poster says nothing a reader needs: its name and year are drawn beside it. */
const decorativeText = "";

export function ExamplePosters(): JSX.Element {
  const { t } = useTranslation();
  return (
    <ul className="example-posters" aria-hidden="true" inert>
      {examples.map(([key, source]) => (
        <ExamplePosterCard
          key={key}
          art={
            <img className="poster" src={source} alt={decorativeText} width={240} height={360} />
          }
          name={t(`thisDevice.magnification.examples.${key}.name`)}
          details={
            <PosterDetail>{t(`thisDevice.magnification.examples.${key}.year`)}</PosterDetail>
          }
        />
      ))}
    </ul>
  );
}
