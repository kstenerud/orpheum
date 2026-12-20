// SPDX-License-Identifier: MPL-2.0

/**
 * A credited person, as their page shows them (credits.tsx's CreditedPerson, search-by-more §4.4):
 * their name (GET /people/{id}) and every title they reach that credits them, newest first as the
 * server orders them (GET /items, page after page), read together.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { loadAgain } from "./use-pages.ts";
import { useResource } from "./use-resource.ts";

/** How many of a person's titles one request asks for: the most GET /items gives. */
const creditedPageSize = 500;

/** A title crediting a person, as GET /items lists it. */
export type PersonItem =
  components["schemas"]["TitleEntryBody"] | components["schemas"]["SeriesEntryBody"];

/** A credited person: their name, as the server sends it, and the titles crediting them. */
export type CreditedPersonRead = components["schemas"]["PersonBody"] & {
  readonly titles: PersonItem[];
};

/**
 * The person id, their name and the titles crediting them. One no title the person reaches credits
 * is not found (the server's 404), the read's failure.
 */
export function useCreditedPerson(id: number): Resource<CreditedPersonRead> {
  const { api } = useServices();
  const [person] = useResource(`person/${String(id)}`, async () => {
    // Their name and the titles crediting them are read together, neither waiting on the other
    // (D477 §4).
    const naming = api.GET("/people/{id}", { params: { path: { id } } });
    // Every title crediting them, page after page: the page lists them all (D425 §7).
    const crediting = loadAgain(async (cursor) => {
      const query = {
        person: id,
        // The kinds a list by release date may name: an other video has no release date, and a
        // list naming none names every kind, which the server refuses in that order (the owner,
        // 2026-11-14: "The server could not accept that" on the phone).
        kind: ["film", "series"] satisfies ("film" | "series")[],
        sort: "released" as const,
        limit: creditedPageSize,
        ...(cursor === "" ? {} : { cursor }),
      };
      const page = dataOrThrow(await api.GET("/items", { params: { query } }));
      return { items: page.items ?? [], nextCursor: page.nextCursor ?? "" };
    }, Number.POSITIVE_INFINITY);
    // A failed name is the page's failure, the titles' own, then, heard and dropped.
    crediting.catch(() => undefined);
    const named = dataOrThrow(await naming);
    const pages = await crediting;
    return { ...named, titles: pages.flatMap((page) => page.items) };
  });
  return person;
}
