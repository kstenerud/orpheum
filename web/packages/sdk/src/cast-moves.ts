// SPDX-License-Identifier: MPL-2.0

import type { CastRequestCarries } from "./cast-plays-nothing.ts";
import type { Api } from "./client.ts";
import type { components } from "./gen/api.ts";
import { dataOrThrow } from "./problem.ts";

/** A cast as one of its devices sees it. */
type Cast = components["schemas"]["CastBody"];

/** Which way a cast moves along its film's sequence: on to the next episode, or back to the previous. */
export type CastMove = "next" | "previous";

/** A cast's move, and what its request carries beyond its route (CastRequestCarries). */
export type CastMoveAsked = { readonly move: CastMove } & CastRequestCarries;

/**
 * Moves the cast castId on to what plays after its film, or back to what plays before it, as asked
 * (D471 §1), which its receiver is handed: the web app's player and remote (its cast.ts), and a
 * Chromecast's ⏮ and ⏭ in the Cast platform's own controls (D858), ask it here; says the cast as it
 * is now, and throws where the core refuses it, as where nothing that can be read now plays that way.
 */
export async function moveCast(api: Api, castId: number, asked: CastMoveAsked): Promise<Cast> {
  const { move, header, headers } = asked;
  return dataOrThrow(
    await api.POST(move === "next" ? "/me/casts/{id}/next" : "/me/casts/{id}/previous", {
      params: { path: { id: castId }, ...(header === undefined ? {} : { header }) },
      ...(headers === undefined ? {} : { headers }),
    }),
  );
}
