// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { ApiProblem } from "@orpheum/sdk/problem";

import { dataOrThrow } from "./problem.ts";

type TitleBody = components["schemas"]["ItemBody"];
type SeriesBody = components["schemas"]["SeriesBody"];

/** One item's detail as GET /items/{id} answers it: a union on kind (D416 §2, D425 §7). */
export type ItemDetail = TitleBody | SeriesBody;

/**
 * The item as a title's detail, for a page that shows a title: a series is no such title, refused
 * as the server refused one before every kind answered at one address.
 */
export function titleOrThrow(item: ItemDetail): TitleBody {
  if (item.kind === "series") {
    throw noSuch(item.id, "a series, not a title");
  }
  return item;
}

/**
 * The title id as GET /items/{id} answers it (titleOrThrow): the Title page's, and the cast's
 * remote's, for its picture, under one key (titleKey).
 */
export async function readTitle(api: Api, id: number, signal?: AbortSignal): Promise<TitleBody> {
  return titleOrThrow(
    dataOrThrow(await api.GET("/items/{id}", { params: { path: { id } }, signal: signal ?? null })),
  );
}

/** The key a title's detail is read under (readTitle), so its pages share one read. */
export function titleKey(id: number): string {
  return `title/${String(id)}`;
}

/**
 * The series id as GET /items/{id} answers it (seriesOrThrow), with season's first page of episodes,
 * or the server's choice of season where season is undefined (D477 §1): the series' page's read,
 * under seriesKey.
 */
export async function readSeries(
  api: Api,
  id: number,
  season: number | undefined,
): Promise<SeriesBody> {
  return seriesOrThrow(
    dataOrThrow(
      await api.GET("/items/{id}", {
        params: { path: { id }, query: season === undefined ? {} : { season } },
      }),
    ),
  );
}

/** The key a series' detail is read under (readSeries). */
export function seriesKey(id: number): string {
  return `series/${String(id)}`;
}

/** The item as a series' detail, for a page that shows a series: a title is no such series. */
export function seriesOrThrow(item: ItemDetail): SeriesBody {
  if (item.kind !== "series") {
    throw noSuch(item.id, "a title, not a series");
  }
  return item;
}

function noSuch(id: number, what: string): ApiProblem {
  return new ApiProblem({ code: "notFound", message: `item ${String(id)} is ${what}` });
}
