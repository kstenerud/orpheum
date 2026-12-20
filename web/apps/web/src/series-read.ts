// SPDX-License-Identifier: MPL-2.0

/**
 * A series' detail (GET /items/{id}, readSeries) with a season's first page of episodes, read under
 * its key (seriesKey) so the series' page and a press that reads it ahead share one read (D477 §1).
 */

import type { components } from "@orpheum/sdk/gen/api";

import { readSeries, seriesKey } from "./item-detail.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useResource, type ResourceOptions } from "./use-resource.ts";

/** A series' detail, as GET /items/{id} answers it for a series. */
type SeriesDetail = components["schemas"]["SeriesBody"];

/**
 * The series seriesId's detail, with season's first page, or the server's choice of season where
 * season is undefined, read with options, and how to read it again.
 */
export function useSeriesRead(
  at: { readonly seriesId: number; readonly season: number | undefined },
  options?: ResourceOptions<SeriesDetail>,
): [Resource<SeriesDetail>, () => void] {
  const { api } = useServices();
  const { seriesId, season } = at;
  return useResource(
    seriesKey(seriesId),
    async () => await readSeries(api, seriesId, season),
    options,
  );
}
