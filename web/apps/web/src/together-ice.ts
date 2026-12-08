// SPDX-License-Identifier: MPL-2.0

/**
 * The relay's ICE servers for a Watch Together membership (GET /together/{id}/ice, D243 §8), which
 * a person's voice connects through.
 */

import type { Api } from "@orpheum/sdk";

import { dataOrThrow } from "./problem.ts";
import { membershipHeaders, type Membership } from "./together-storage.ts";

/** The relay's ICE servers for a membership (D243 §8), as the browser's RTCPeerConnection takes them. */
export async function iceServersFor(
  api: Api,
  membership: Pick<Membership, "sessionId" | "credential">,
): Promise<readonly RTCIceServer[]> {
  const answer = dataOrThrow(
    await api.GET("/together/{id}/ice", {
      params: { path: { id: membership.sessionId } },
      headers: membershipHeaders(membership.credential),
    }),
  );
  return (answer.iceServers ?? []).map((server) => ({
    urls: server.urls ?? [],
    username: server.username,
    credential: server.credential,
  }));
}
