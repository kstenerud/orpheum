// SPDX-License-Identifier: MPL-2.0

/**
 * How many may read one of a node's disks at once, as an admin sets it: a number of their own (PUT
 * /nodes/{name}/reader-limit), or given back to the disk kind's setting (DELETE).
 */

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { useRequest, type RequestState } from "./use-request.ts";

/** A disk of a node: the node's name and the disk's key. */
interface NodeDisk {
  readonly nodeName: string;
  readonly deviceKey: string;
}

/** Setting a disk's readers: the request's state, and the action. */
export interface ReaderLimitSetting extends RequestState {
  /** Sets the disk's readers, undefined for its kind's setting; then runs onSet. */
  readonly setReaderLimit: (
    disk: NodeDisk,
    readerLimit: number | undefined,
    onSet: () => void,
  ) => void;
}

/** Setting how many may read a disk at once, a refusal said in describeFailure's words. */
export function useReaderLimitSetting(
  describeFailure: (cause: unknown) => string,
): ReaderLimitSetting {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    setReaderLimit: ({ nodeName, deviceKey }, readerLimit, onSet) => {
      request.runRequest(async () => {
        const name = { name: nodeName };
        throwIfRefused(
          readerLimit === undefined
            ? await api.DELETE("/nodes/{name}/reader-limit", {
                params: { path: name, query: { deviceKey } },
              })
            : await api.PUT("/nodes/{name}/reader-limit", {
                params: { path: name },
                body: { deviceKey, readerLimit },
              }),
        );
        onSet();
      });
    },
  };
}
