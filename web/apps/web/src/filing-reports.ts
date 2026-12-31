// SPDX-License-Identifier: MPL-2.0

/**
 * Reports of works filed wrongly (D306 §3), as filing-report.tsx shows them: an admin's "Report
 * this", which has the server write one (POST /items/{id}/filing-report); Libraries' list of them
 * (GET /filing-reports, D832 §6), read again as the server's state changes; one report, read when
 * opened (GET /filing-reports/{name}); and one deleted once dealt with (DELETE /filing-reports/{name}).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { allPages } from "@orpheum/sdk/pages";
import { useState } from "react";

import { idempotent } from "@orpheum/sdk/idempotent";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** A report, as the server wrote it: its Markdown and where it is on the server's disk. */
export type FilingReport = components["schemas"]["FilingReportBody"];

/** A report in Libraries' list. */
export type FilingReportEntry = components["schemas"]["FilingReportEntryBody"];

/** A report asked for, how the ask went, and the way to ask. */
export interface FilingReportAsked {
  /** The report, once the server has answered; undefined before. */
  readonly report: FilingReport | undefined;
  /** Asks for it. */
  readonly ask: () => void;
  readonly isBusy: boolean;
  /** Why the last ask failed, in the words describe gave; undefined while none has. */
  readonly problem: string | undefined;
}

/** "Report this" for the work itemId: the server writes the report; describe says why it could not. */
export function useFilingReportWrite(
  itemId: number,
  describe: (cause: unknown) => string,
): FilingReportAsked {
  const { api } = useServices();
  const [report, setReport] = useState<FilingReport | undefined>(undefined);
  const { isBusy, problem, runRequest } = useRequest(describe);
  const ask = (): void => {
    runRequest(async (idempotencyKey) => {
      setReport(
        dataOrThrow(
          await api.POST("/items/{id}/filing-report", {
            params: { path: { id: itemId } },
            ...idempotent(idempotencyKey),
          }),
        ),
      );
    });
  };
  return { report, ask, isBusy, problem };
}

/** Libraries' reports, newest first, and reading them again. */
export function useFilingReports(): readonly [Resource<FilingReportEntry[]>, () => void] {
  const { api } = useServices();
  return useResource(
    "filing-reports",
    async () =>
      await allPages(async (query) => {
        const page = dataOrThrow(await api.GET("/filing-reports", { params: { query } }));
        return { entries: page.reports ?? [], nextCursor: page.nextCursor };
      }),
    { poller: useBackgroundChangesPoller() },
  );
}

/** Deleting a report: the request's state, and the action. */
export interface FilingReportDeleting extends RequestState {
  /** Deletes the report named name; then runs onDeleted. */
  readonly deleteReport: (name: string, onDeleted: () => void) => void;
}

/** Deleting a report the admin has dealt with (D832 §6), a refusal said in describe's words. */
export function useFilingReportDeleting(
  describe: (cause: unknown) => string,
): FilingReportDeleting {
  const { api } = useServices();
  const request = useRequest(describe);
  return {
    ...request,
    deleteReport: (name, onDeleted) => {
      request.runRequest(async () => {
        throwIfRefused(await api.DELETE("/filing-reports/{name}", { params: { path: { name } } }));
        onDeleted();
      });
    },
  };
}

/** The report named name, read once when first asked; describe says why it could not be. */
export function useFilingReportRead(
  name: string,
  describe: (cause: unknown) => string,
): FilingReportAsked {
  const { api } = useServices();
  const [report, setReport] = useState<FilingReport | undefined>(undefined);
  const { isBusy, problem, runRequest } = useRequest(describe);
  const ask = (): void => {
    if (report !== undefined) {
      return;
    }
    runRequest(async () => {
      setReport(
        dataOrThrow(await api.GET("/filing-reports/{name}", { params: { path: { name } } })),
      );
    });
  };
  return { report, ask, isBusy, problem };
}
