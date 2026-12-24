// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { i18n } from "./i18n.ts";
import { waitingText } from "./jobs.tsx";

type Destination = components["schemas"]["DestinationBody"];

/**
 * What work needs that is down now, each with why, since when and when it is looked at next
 * (D231 §12): an outside host, a machine, a folder, the server's own storage. Nothing while all is up.
 * Each outside provider's own state is on Settings' Services (D836).
 */
export function DownDestinations(props: {
  readonly destinations: readonly Destination[];
}): JSX.Element | null {
  const { t } = useTranslation();
  if (props.destinations.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="system-down">
      <h2 id="system-down">{t("system.down")}</h2>
      <ul>
        {props.destinations.map((destination) => (
          <li key={destination.destination}>{waitingText(t, destination, i18n.language)}</li>
        ))}
      </ul>
    </section>
  );
}
