// SPDX-License-Identifier: MPL-2.0

/**
 * The nodes, as the admin's library pages read them: the create-library form, the offer of a library
 * for each folder and a library's own page. One read and one key for all, so readers mounted together
 * ask once, and a page that opens after another read them draws them at once (D478). They were read
 * under three keys, so the create-library page, which holds the form and the offer, asked twice.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** A node, and the roots it configured when it is connected. */
export type LibraryNode = components["schemas"]["NodeBody"];

/**
 * The one machine's name where GET /nodes lists exactly one, so a folder on it is written as its path
 * alone (placeText, file-picker.md §8); none where it lists several, or none.
 */
export function onlyMachineName(nodes: readonly LibraryNode[]): string | undefined {
  const [only] = nodes;
  return nodes.length === 1 ? only?.name : undefined;
}

/** The nodes, as GET /nodes lists them: one read, under one key. */
export function useNodesRead(): Resource<readonly LibraryNode[]> {
  const { api } = useServices();
  const [nodes] = useResource(
    "nodes",
    async (): Promise<readonly LibraryNode[]> => dataOrThrow(await api.GET("/nodes")).nodes ?? [],
  );
  return nodes;
}
