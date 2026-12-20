// SPDX-License-Identifier: MPL-2.0

/**
 * Reports of works filed wrongly (D306 §3), as filing-report.tsx shows them: an admin's "Report
 * this", which has the server write one (POST /items/{id}/filing-report); the System page's list of
 * them (GET /filing-reports), read again as the server's state changes; and one report, read when
 * opened (GET /filing-reports/{name}).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { allPages } from "@orpheum/sdk/pages";
import { useState } from "react";

import { idempotent } from "./idempotent.ts";
import { SystemSectionsContext, useSectionGiven, wholeListOf } from "./page-sections.ts";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";
import { useResource } from "./use-resource.ts";

/** A report, as the server wrote it: its Markdown and where it is on the server's disk. */
export type FilingReport = components["schemas"]["FilingReportBody"];

/** A report in the System page's list. */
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

/** The System page's reports, newest first, its sections' answer shown first where it has one. */
export function useFilingReports(): Resource<FilingReportEntry[]> {
  const { api } = useServices();
  const [reports] = useResource(
    "filing-reports",
    async () =>
      await allPages(async (query) => {
        const page = dataOrThrow(await api.GET("/filing-reports", { params: { query } }));
        return { entries: page.reports ?? [], nextCursor: page.nextCursor };
      }),
    {
      poller: useBackgroundChangesPoller(),
      given: useSectionGiven(SystemSectionsContext, (sections) =>
        wholeListOf(sections.filingReports.reports, sections.filingReports.nextCursor),
      ),
    },
  );
  return reports;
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
