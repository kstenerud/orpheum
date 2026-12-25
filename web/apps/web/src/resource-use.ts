// SPDX-License-Identifier: MPL-2.0

/**
 * What the core and each node used of their machines (toolkit.md), as the System page reads it (GET
 * /system/resource-use): read again on the background's changes, and given by the page's own read
 * where it holds it.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { DiagnosticsSectionsContext, useSectionGiven } from "./page-sections.ts";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** Each process's summary over the month kept, and its hours of the last day. */
export type ResourceUse = components["schemas"]["ResourceUseOutputBody"];

/** What the machines used. */
export function useResourceUseRead(): Resource<ResourceUse> {
  const { api } = useServices();
  const [use] = useResource(
    "resource-use",
    async () => dataOrThrow(await api.GET("/system/resource-use")),
    {
      poller: useBackgroundChangesPoller(),
      given: useSectionGiven(DiagnosticsSectionsContext, (sections) => ({
        value: sections.resourceUse,
      })),
    },
  );
  return use;
}
