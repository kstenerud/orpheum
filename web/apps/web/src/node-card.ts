// SPDX-License-Identifier: MPL-2.0

/**
 * Which card a node's VAAPI encodes on, as an admin names it (D599 §2): the request that keeps the
 * choice (PUT /nodes/{name}/card).
 */

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";

/** Names the card a node encodes on, "" for Automatic; fails with why it was refused. */
export type NameNodeCard = (nodeName: string, card: string) => Promise<void>;

/** Naming the card a node encodes on. */
export function useNodeCardNaming(): NameNodeCard {
  const { api } = useServices();
  return async (nodeName, card) => {
    throwIfRefused(
      await api.PUT("/nodes/{name}/card", { params: { path: { name: nodeName } }, body: { card } }),
    );
  };
}
