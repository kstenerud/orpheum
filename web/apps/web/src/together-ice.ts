// SPDX-License-Identifier: MPL-2.0

/**
 * The relay's ICE servers for a Watch Together membership (GET /together/{id}/ice, D243 §8), which
 * a person's voice connects through.
 */

import type { Api } from "@orpheum/sdk/client";
import { useCallback } from "react";

import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { membershipHeaders, type Membership } from "./together-storage.ts";

/**
 * Fetching the relay's ICE servers for the membership of sessionId by credential (iceServersFor), as
 * a person's voice asks as it connects (together-voice.tsx): the same fetch while those stay.
 */
export function useIceServersFetch(
  sessionId: number,
  credential: string,
): () => Promise<readonly RTCIceServer[]> {
  const { api } = useServices();
  return useCallback(
    async () => await iceServersFor(api, { sessionId, credential }),
    [api, sessionId, credential],
  );
}

/** The relay's ICE servers for a membership (D243 §8), as the browser's RTCPeerConnection takes them. */
async function iceServersFor(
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
