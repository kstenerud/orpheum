// SPDX-License-Identifier: MPL-2.0

/**
 * What a Watch Together host asks of the server for their session: starting it (POST /together),
 * ending it (DELETE /together/{id}), making a link (POST /together/{id}/links) and withdrawing one
 * (DELETE /together/{id}/links/{link}), and, for a member, a new link for their place (POST
 * /together/{id}/members/{member}/links), giving or taking their control (PUT .../rights; R24, D752 §7)
 * or ejecting them (POST .../eject).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useMemo } from "react";

import { idempotent } from "./idempotent.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";

/** A session just started: its id, the host's membership credential, and its details. */
type Opened = components["schemas"]["OpenTogetherOutputBody"];

/**
 * A link just made: its secret, the discovery's form of it while a discovery has claimed the server,
 * and when it stops admitting anyone (D346).
 */
interface MadeLink {
  readonly linkId: number;
  /** The place in the join order whoever joins by it takes. */
  readonly joinOrder: number;
  readonly secret: string;
  readonly link?: string | undefined;
  readonly expiresAtMs: number;
}

/** A member of a session: the session's id and the member's. */
interface SessionMemberRef {
  readonly sessionId: number;
  readonly memberId: number;
}

/** What a link a host makes says: the host's note; a link gives no control (R24, D752 §7). */
type LinkAsked = components["schemas"]["TogetherLinkInputBody"];

/** The host's requests; each fails with why the server refused it. */
export interface HostRequests {
  /** Starts a session, under the press's idempotency key. */
  readonly start: (idempotencyKey: string) => Promise<Opened>;
  /** Ends session id; a session the server no longer has is refused as notFound. */
  readonly end: (id: number) => Promise<void>;
  /** Makes a link into session id. */
  readonly makeLink: (id: number, asked: LinkAsked, idempotencyKey: string) => Promise<MadeLink>;
  /** Withdraws a link not used yet. */
  readonly withdrawLink: (id: number, linkId: number) => Promise<void>;
  /** A new link for a member's place. */
  readonly relink: (member: SessionMemberRef, idempotencyKey: string) => Promise<MadeLink>;
  /** Removes a member from the session. */
  readonly eject: (member: SessionMemberRef, idempotencyKey: string) => Promise<void>;
  /** Sets what a guest may do to playback, each right apart, as the server keeps them (D752 §7). */
  readonly giveRights: (member: SessionMemberRef, rights: GivenRights) => Promise<void>;
}

/** What a guest may do to playback, as the host gives it. */
type GivenRights = components["schemas"]["TogetherRightsBody"];

/** The host's requests, the same functions while the server's client is. */
export function useHostRequests(): HostRequests {
  const { api } = useServices();
  return useMemo(
    () => ({
      start: async (idempotencyKey) =>
        dataOrThrow(await api.POST("/together", idempotent(idempotencyKey))),
      end: async (id) => {
        throwIfRefused(await api.DELETE("/together/{id}", { params: { path: { id } } }));
      },
      makeLink: async (id, asked, idempotencyKey) =>
        dataOrThrow(
          await api.POST("/together/{id}/links", {
            params: { path: { id } },
            body: asked,
            ...idempotent(idempotencyKey),
          }),
        ),
      withdrawLink: async (id, linkId) => {
        throwIfRefused(
          await api.DELETE("/together/{id}/links/{link}", {
            params: { path: { id, link: linkId } },
          }),
        );
      },
      relink: async ({ sessionId, memberId }, idempotencyKey) =>
        dataOrThrow(
          await api.POST("/together/{id}/members/{member}/links", {
            params: { path: { id: sessionId, member: memberId } },
            ...idempotent(idempotencyKey),
          }),
        ),
      eject: async ({ sessionId, memberId }, idempotencyKey) => {
        throwIfRefused(
          await api.POST("/together/{id}/members/{member}/eject", {
            params: { path: { id: sessionId, member: memberId } },
            ...idempotent(idempotencyKey),
          }),
        );
      },
      giveRights: async ({ sessionId, memberId }, rights) => {
        throwIfRefused(
          await api.PUT("/together/{id}/members/{member}/rights", {
            params: { path: { id: sessionId, member: memberId } },
            body: rights,
          }),
        );
      },
    }),
    [api],
  );
}
