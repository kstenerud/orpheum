// SPDX-License-Identifier: MPL-2.0

/**
 * The System page's reads and its retiring of a machine (D225): the page's first read (GET /system
 * with its sections), which carries what its other sections read and stands for each one's first
 * read and the report's; the report (GET /system), read again on the background's changes; and a
 * node retired (POST /nodes/{name}/retire).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useMemo } from "react";

import { idempotent } from "./idempotent.ts";
import { ownGiven, pageReadOf, type PageRead, type SystemSections } from "./page-sections.ts";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

type Report = components["schemas"]["SystemOutputBody"];

/** The page's sections as its first read carries them, the report, and reading the report again. */
export interface SystemPageRead {
  readonly sections: PageRead<SystemSections>;
  readonly report: Resource<Report>;
  readonly reload: () => void;
}

/** The report as GET /system answers it, without what the page's first read carried besides. */
function reportOf(read: Report): Report {
  const report = { ...read };
  delete report.sections;
  return report;
}

/** The System page's first read and its report. */
export function useSystemPageRead(): SystemPageRead {
  const { api } = useServices();
  // The page's first read carries what its other sections read, and stands for each one's first
  // read and the report's (the client-server audit's finding 10). It is good once: each section keeps
  // its own answer for the tab and fresh at its own endpoint, so a page opened again reads it anew,
  // its sections showing their own answers meanwhile, rather than given what the tab held of it.
  const [first] = useResource(
    "system-page",
    async () => dataOrThrow(await api.GET("/system", { params: { query: { sections: true } } })),
    { isSingleUse: true },
  );
  const sections = useMemo(() => pageReadOf<SystemSections>(first), [first]);
  const [report, reload] = useResource(
    "system",
    async () => dataOrThrow(await api.GET("/system")),
    {
      poller: useBackgroundChangesPoller(),
      given: ownGiven(first, (value) => ({ value: reportOf(value) })),
    },
  );
  return { sections, report, reload };
}

/** Retiring a machine: the request's state, and the action. */
export interface NodeRetiring extends RequestState {
  /** Retires the node; then runs onRetired. */
  readonly retireNode: (nodeName: string, onRetired: () => void) => void;
}

/** Retiring a node from the server, a refusal said in describeFailure's words. */
export function useNodeRetiring(describeFailure: (cause: unknown) => string): NodeRetiring {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    retireNode: (nodeName, onRetired) => {
      request.runRequest(async (idempotencyKey) => {
        throwIfRefused(
          await api.POST("/nodes/{name}/retire", {
            params: { path: { name: nodeName } },
            ...idempotent(idempotencyKey),
          }),
        );
        onRetired();
      });
    },
  };
}
