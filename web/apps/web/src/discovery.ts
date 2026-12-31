// SPDX-License-Identifier: MPL-2.0

/**
 * The core's standing with its discovery, as the Network page and the welcome read and change it
 * (D273, D391, D527, D617): where it stands (GET /system/discovery, one key for every reader), and the
 * requests that enrol it, show an issuer's identity, link it to an account, claim it by a key, ask
 * again, leave and change its key. Each request is sent with the click's idempotency key, and fails
 * with why it was refused; how it is run and said is its caller's.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "@orpheum/sdk/idempotent";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** Where the core stands with its discovery. */
export type DiscoveryStanding = components["schemas"]["DiscoveryStatusBody"];

/**
 * Where the core stands, and reading it again; read again on the background's changes when
 * isPolled.
 */
export function useDiscoveryStanding(
  isPolled: boolean,
): readonly [Resource<DiscoveryStanding>, () => void] {
  const { api } = useServices();
  const poller = useBackgroundChangesPoller();
  return useResource(
    "discovery",
    async () => dataOrThrow(await api.GET("/system/discovery")),
    isPolled ? { poller } : {},
  );
}

/**
 * What an admin sends to a discovery: its issuer, "" for the one the core is enrolled with or
 * suggests; their password, "" where none was asked; and the identity they confirmed, if any.
 */
interface DiscoveryAsk {
  readonly issuer: string;
  readonly password: string;
  readonly identity?: string | undefined;
}

/** The identity a discovery's issuer shows, and its name (D393 §4). */
interface ShownIdentity {
  readonly identity: string;
  readonly name: string;
}

/** The requests that change the core's standing, each given the click's idempotency key. */
export interface DiscoveryRequests {
  /** Asks the issuer typed for the identity it shows. */
  readonly identify: (issuer: string, idempotencyKey: string) => Promise<ShownIdentity>;
  /** Enrols the core with a discovery, unlinked, by the admin's password (D391 §3). */
  readonly enrol: (ask: DiscoveryAsk, idempotencyKey: string) => Promise<void>;
  /** Links the core to an account (D527 §2.1): the discovery's page that links it, to go to. */
  readonly link: (ask: DiscoveryAsk, idempotencyKey: string) => Promise<string>;
  /** Claims the core by the account's key and the admin's password. */
  readonly claim: (key: string, password: string, idempotencyKey: string) => Promise<void>;
  readonly askAgain: (idempotencyKey: string) => Promise<void>;
  readonly leave: (idempotencyKey: string) => Promise<void>;
  /** Changes the server's identity key (D617, D618 §1). */
  readonly rekey: (idempotencyKey: string) => Promise<void>;
}

/** The requests that change where the core stands with its discovery. */
export function useDiscoveryRequests(): DiscoveryRequests {
  const { api } = useServices();
  return {
    identify: async (issuer, idempotencyKey) =>
      dataOrThrow(
        await api.POST("/system/discovery/identify", {
          body: { issuer },
          ...idempotent(idempotencyKey),
        }),
      ),
    enrol: async ({ issuer, password, identity }, idempotencyKey) => {
      dataOrThrow(
        await api.POST("/system/discovery", {
          body: identity === undefined ? { issuer, password } : { issuer, password, identity },
          ...idempotent(idempotencyKey),
        }),
      );
    },
    link: async (ask, idempotencyKey) => {
      const body = {
        ...(ask.issuer === "" ? {} : { issuer: ask.issuer }),
        ...(ask.identity === undefined ? {} : { identity: ask.identity }),
        ...(ask.password === "" ? {} : { password: ask.password }),
      };
      return dataOrThrow(
        await api.POST("/system/discovery/link", { body, ...idempotent(idempotencyKey) }),
      ).linkUrl;
    },
    claim: async (key, password, idempotencyKey) => {
      dataOrThrow(
        await api.POST("/system/discovery/claim", {
          body: { key, password },
          ...idempotent(idempotencyKey),
        }),
      );
    },
    askAgain: async (idempotencyKey) => {
      throwIfRefused(await api.POST("/system/discovery/ask-again", idempotent(idempotencyKey)));
    },
    leave: async (idempotencyKey) => {
      throwIfRefused(await api.DELETE("/system/discovery", idempotent(idempotencyKey)));
    },
    rekey: async (idempotencyKey) => {
      throwIfRefused(await api.POST("/system/discovery/rekey", idempotent(idempotencyKey)));
    },
  };
}
