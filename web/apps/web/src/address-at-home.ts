// SPDX-License-Identifier: MPL-2.0

/**
 * The server's address in the house, as Network shows it and an admin sets it (D452 §3, §4; D834
 * §5): its read (GET /system/address-at-home), the request that keeps it (PUT), how that is going,
 * and why it was refused.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** The address at home, and how the server came to know it. */
export type AddressAtHome = components["schemas"]["AddressAtHomeBody"];

/** The server's address in the house, read for Network, with what reads it again. */
export function useAddressAtHome(): readonly [Resource<AddressAtHome>, () => void] {
  const { api } = useServices();
  return useResource("address-at-home", async () =>
    dataOrThrow(await api.GET("/system/address-at-home")),
  );
}

/** Setting the address: the request's state, and the action. */
export interface AddressAtHomeSetting extends RequestState {
  /** Keeps the address given, trimmed; then runs onSet. */
  readonly setAddress: (address: string, onSet: () => void) => void;
}

/** Setting the server's address in the house, a refusal said in describeFailure's words. */
export function useAddressAtHomeSetting(
  describeFailure: (cause: unknown) => string,
): AddressAtHomeSetting {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    setAddress: (address, onSet) => {
      request.runRequest(async () => {
        throwIfRefused(
          await api.PUT("/system/address-at-home", { body: { address: address.trim() } }),
        );
        onSet();
      });
    },
  };
}
