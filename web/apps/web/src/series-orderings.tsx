// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { StatusNote } from "./status-note.tsx";
import type { SaveTold } from "./status-note-hooks.ts";
import type { SeriesDetail } from "./series-orderings-hooks.ts";

/**
 * How the ordering chosen went, on the page, its choice being in the "…", gone once chosen: why it
 * was not kept (useOrderingActions), and that it is being fetched, until it is
 * (episode-orderings.md §4).
 */
export function OrderingFetching(props: {
  readonly series: SeriesDetail;
  readonly told: SaveTold;
}): JSX.Element {
  const { t } = useTranslation();
  const { series } = props;
  const chosen = (series.orderings ?? []).find((ordering) => ordering.name === series.ordering);
  return (
    <>
      <StatusNote told={props.told} />
      {chosen?.isAwaitingFetch === true ? (
        <p className="series__absent">{t("ordering.fetching")}</p>
      ) : null}
    </>
  );
}
