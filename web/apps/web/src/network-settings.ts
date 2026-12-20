// SPDX-License-Identifier: MPL-2.0

/**
 * The house's network settings, which are the app's (D462 §2): read (GET /system/network), undefined
 * on a server that keeps none; kept (PUT /system/network), which the server's next start takes; and
 * the restart that takes them (POST /system/restart).
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "./idempotent.ts";
import { SystemSectionsContext, useSectionGiven } from "./page-sections.ts";
import { ApiProblem, dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** The settings as kept, what runs and what takes them. */
export type NetworkState = components["schemas"]["NetworkStateBody"];

/** The settings an admin keeps. */
export type Network = components["schemas"]["NetworkBody"];

/**
 * The network settings, undefined where the server keeps none, and reading them again. A reload keeps
 * them on screen until it answers, so a Saved stays (D538 §4).
 */
export function useNetworkSettingsRead(): readonly [
  Resource<NetworkState | undefined>,
  () => void,
] {
  const { api } = useServices();
  return useResource(
    "system-network",
    async (signal) => {
      try {
        return dataOrThrow(await api.GET("/system/network", { signal: signal ?? null }));
      } catch (cause) {
        // A server that keeps no network settings says so with a conflict: show it no section.
        if (cause instanceof ApiProblem && cause.code === "conflict") {
          return undefined;
        }
        throw cause;
      }
    },
    // Absent from the page's first read where the server keeps no network settings, as the endpoint
    // refuses then: no section.
    {
      given: useSectionGiven(SystemSectionsContext, (sections) => ({ value: sections.network })),
      isKeptOnReload: true,
    },
  );
}

/** Keeping new settings: the request's state, and the action. */
export interface NetworkSaving extends RequestState {
  /** Keeps the settings given; then runs onSaved. */
  readonly save: (network: Network, onSaved: () => void) => void;
}

/** Keeping new network settings, a refusal said in describeFailure's words. */
export function useNetworkSaving(describeFailure: (cause: unknown) => string): NetworkSaving {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    save: (network, onSaved) => {
      request.runRequest(async () => {
        throwIfRefused(await api.PUT("/system/network", { body: network }));
        onSaved();
      });
    },
  };
}

/** Restarting the server: the request's state, and the action. */
export interface ServerRestart extends RequestState {
  /** Asks the server to restart; then runs onAsked. */
  readonly restart: (onAsked: () => void) => void;
}

/** Restarting the server to take the settings kept, a refusal said in describeFailure's words. */
export function useServerRestart(describeFailure: (cause: unknown) => string): ServerRestart {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    restart: (onAsked) => {
      request.runRequest(async (idempotencyKey) => {
        throwIfRefused(await api.POST("/system/restart", idempotent(idempotencyKey)));
        onAsked();
      });
    },
  };
}
