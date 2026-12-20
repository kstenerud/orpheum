// SPDX-License-Identifier: MPL-2.0

/**
 * The one read of what needs the admin, which the status tray's warning sign and the Needs attention
 * page share by its key (D478): the page shows the sign's answer at once and reads again behind it,
 * and what it reads the sign shows too (useNeedsAttention). Apart from either, so the shell loads
 * none of the page's code.
 */

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";

import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useResource, type ResourceOptions } from "./use-resource.ts";

/** What needs the admin, counted, as GET /needs-attention answers. */
export type NeedsAttentionCounts = components["schemas"]["NeedsAttentionBody"];

/** The key both readers read it by (useResource). */
const needsAttentionKey = "needs-attention";

/** Reads what needs the admin. */
async function readNeedsAttention(api: Api): Promise<NeedsAttentionCounts> {
  return dataOrThrow(await api.GET("/needs-attention"));
}

/**
 * What needs the admin, read under its one key, and how to read it again: the hook its readers
 * share, given the shell's answer where it has one (options.given).
 */
export function useNeedsAttention(
  options?: ResourceOptions<NeedsAttentionCounts>,
): [Resource<NeedsAttentionCounts>, () => void] {
  const { api } = useServices();
  return useResource(needsAttentionKey, async () => await readNeedsAttention(api), options);
}
