// SPDX-License-Identifier: MPL-2.0

/**
 * The household's own relay as the server keeps it (the household relay plan's §5): read
 * (GET /system/own-relay), none on a server that keeps no own relay; paired by its address and
 * code (POST) and unpaired (DELETE), each once a click (D244 §4).
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "@orpheum/sdk/idempotent";
import { ApiProblem, dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** The own relay, as the server answers it. */
export type OwnRelay = components["schemas"]["OwnRelayBody"];

/** The own relay's read, and reading it again. */
export interface OwnRelayRead {
  /** Undefined once read on a server that keeps no own relay. */
  readonly relay: Resource<OwnRelay | undefined>;
  readonly readAgain: () => void;
}

/** The own relay, kept on screen while it is read again. */
export function useOwnRelay(): OwnRelayRead {
  const { api } = useServices();
  const [relay, readAgain] = useResource(
    "own-relay",
    async (signal) => {
      try {
        return dataOrThrow(await api.GET("/system/own-relay", { signal: signal ?? null }));
      } catch (cause) {
        // A server that keeps no own relay says so with not found: show it no section.
        if (cause instanceof ApiProblem && cause.code === "notFound") {
          return undefined;
        }
        throw cause;
      }
    },
    { isKeptOnReload: true },
  );
  return { relay, readAgain };
}

/** A change of the own relay: whether it runs, why it failed and with what. */
interface RelayChange {
  readonly isBusy: boolean;
  /** Why the last change failed, in the words describeFailure gave; undefined otherwise. */
  readonly problem: string | undefined;
  /** What the last change failed with, which a form marks its fields by; undefined otherwise. */
  readonly failure: unknown;
}

/** The unpairing of the own relay, and unpairing it. */
export interface OwnRelayUnpairing extends RelayChange {
  /** Unpairs the relay, then calls onUnpaired once the server took it. */
  readonly unpair: (onUnpaired: () => void) => void;
}

/** Unpairing the own relay, a failure told in describeFailure's words. */
export function useOwnRelayUnpairing(
  describeFailure: (cause: unknown) => string,
): OwnRelayUnpairing {
  const { api } = useServices();
  const { isBusy, problem, failure, runRequest } = useRequest(describeFailure);
  return {
    isBusy,
    problem,
    failure,
    unpair: (onUnpaired) => {
      runRequest(async (idempotencyKey) => {
        throwIfRefused(await api.DELETE("/system/own-relay", idempotent(idempotencyKey)));
        onUnpaired();
      });
    },
  };
}

/** A relay to pair: its address, and the code `orpheum relay code` printed on it. */
interface RelayToPair {
  readonly address: string;
  readonly code: string;
}

/** The pairing of the own relay, and pairing it. */
export interface OwnRelayPairing extends RelayChange {
  /** Pairs the relay, then calls onPaired once the server took it. */
  readonly pair: (relay: RelayToPair, onPaired: () => void) => void;
}

/** Pairing the own relay, a failure told in describeFailure's words. */
export function useOwnRelayPairing(describeFailure: (cause: unknown) => string): OwnRelayPairing {
  const { api } = useServices();
  const { isBusy, problem, failure, runRequest } = useRequest(describeFailure);
  return {
    isBusy,
    problem,
    failure,
    pair: (relay, onPaired) => {
      runRequest(async (idempotencyKey) => {
        dataOrThrow(
          await api.POST("/system/own-relay", {
            body: { address: relay.address, code: relay.code },
            ...idempotent(idempotencyKey),
          }),
        );
        onPaired();
      });
    },
  };
}
