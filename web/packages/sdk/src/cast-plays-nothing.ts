// SPDX-License-Identifier: MPL-2.0

import type { Api } from "./client.ts";
import type { components } from "./gen/api.ts";
import { dataOrThrow } from "./problem.ts";

/** A cast as one of its devices sees it. */
type Cast = components["schemas"]["CastBody"];

/**
 * What a cast's request carries beyond its route, by the page that sends it: the web app's, the cast
 * memberships its tab keeps (its cast.ts) and a click's Idempotency-Key (D244 §4); a Chromecast's,
 * neither.
 */
export interface CastRequestCarries {
  readonly header?: { readonly "Orpheum-Cast-Memberships"?: string };
  readonly headers?: Record<string, string>;
}

/**
 * Has the cast castId play nothing, at its film's end with nothing after it (D364 §5): the server
 * hands its receiver nothing, and the receiver waits ready, still connected, for the next video the
 * person plays. A browser receiver and a Chromecast both ask it here (playback-assembled-once.md
 * phase 5); says the cast as it is now, and throws where the core refuses it.
 */
export async function castPlaysNothing(
  api: Api,
  castId: number,
  carries: CastRequestCarries = {},
): Promise<Cast> {
  const { header, headers } = carries;
  return dataOrThrow(
    await api.POST("/me/casts/{id}/play", {
      params: { path: { id: castId }, ...(header === undefined ? {} : { header }) },
      body: {},
      ...(headers === undefined ? {} : { headers }),
    }),
  );
}
