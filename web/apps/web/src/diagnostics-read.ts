// SPDX-License-Identifier: MPL-2.0

/**
 * Diagnostics' read (GET /diagnostics), which carries what its sections read apart, the resource use
 * and the problem reports, and stands for each one's first read (the client-server audit's finding
 * 10).
 */

import { useMemo } from "react";

import { pageReadOf, type DiagnosticsSections, type PageRead } from "./page-sections.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** Diagnostics' sections as its read carries them, for DiagnosticsSectionsContext. */
export function useDiagnosticsRead(): PageRead<DiagnosticsSections> {
  const { api } = useServices();
  // It is good once: each section keeps its own answer for the tab and fresh at its own endpoint, so
  // the page opened again reads it anew, its sections showing their own answers meanwhile.
  const [read] = useResource(
    "diagnostics-page",
    async () => dataOrThrow(await api.GET("/diagnostics")),
    { isSingleUse: true },
  );
  return useMemo(() => pageReadOf<DiagnosticsSections>(read), [read]);
}

/**
 * Copy details' text (K61), GET /diagnostics/details: the shareable report of now, read once each
 * time the page opens, so it says what is true when it is copied.
 */
export function useDiagnosticsDetails(): Resource<string> {
  const { api } = useServices();
  const [details] = useResource(
    "diagnostics-details",
    async () => dataOrThrow(await api.GET("/diagnostics/details")).text,
    { isSingleUse: true },
  );
  return details;
}
