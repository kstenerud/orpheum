// SPDX-License-Identifier: MPL-2.0

/**
 * The server's address in the house, as an admin sets it (D452 §3, §4): the request that keeps it
 * (PUT /system/address-at-home), how it is going, and why it was refused.
 */

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { useRequest, type RequestState } from "./use-request.ts";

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
