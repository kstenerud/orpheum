// SPDX-License-Identifier: MPL-2.0

/**
 * The problem reports as Diagnostics' Problem reports hold them (D524 §2, §4): their list (GET /problem-reports),
 * given by the page's own read where it holds it; one downloaded in a form (GET
 * /problem-reports/{id}); and one deleted (DELETE /problem-reports/{id}).
 */

import type { components } from "@orpheum/sdk/gen/api";

import { DiagnosticsSectionsContext, useSectionGiven } from "./page-sections.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** The reports, newest first. */
export type ProblemReports = components["schemas"]["ProblemReportsOutputBody"];

/** A form a report downloads in: shareable hides every name, full holds them (D524 §4). */
export type ReportForm = "shareable" | "full";

/** A report as downloaded: the whole of it, and its summary for an issue's body. */
interface ReportText {
  readonly whole: string;
  readonly summary: string;
}

/** The problem reports, and reading them again. */
export function useProblemReportsRead(): readonly [Resource<ProblemReports>, () => void] {
  const { api } = useServices();
  return useResource(
    "problem-reports",
    async () => dataOrThrow(await api.GET("/problem-reports")),
    {
      given: useSectionGiven(DiagnosticsSectionsContext, (sections) => ({
        value: sections.problemReports,
      })),
    },
  );
}

/** Deleting a report: the request's state, and the action. */
export interface ReportDeleting extends RequestState {
  /** Deletes the report; then runs onDeleted. */
  readonly deleteReport: (reportId: number, onDeleted: () => void) => void;
}

/** Deleting a problem report, a refusal said in describeFailure's words. */
export function useReportDeleting(describeFailure: (cause: unknown) => string): ReportDeleting {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    deleteReport: (reportId, onDeleted) => {
      request.runRequest(async () => {
        throwIfRefused(
          await api.DELETE("/problem-reports/{id}", { params: { path: { id: reportId } } }),
        );
        onDeleted();
      });
    },
  };
}

/** What a download asks for: the form, and whether the full form names the other library's videos. */
interface ReportAsked {
  readonly form: ReportForm;
  readonly shouldIncludeOther: boolean;
}

/** Downloading a report: the request's state, and the action. */
export interface ReportDownloading extends RequestState {
  /** Downloads the report as asked; then hands its text to onDownloaded. */
  readonly download: (
    reportId: number,
    asked: ReportAsked,
    onDownloaded: (text: ReportText) => void,
  ) => void;
}

/**
 * Downloading a problem report, a refusal said in describeFailure's words. The other library's
 * videos are asked for only in the full form (D349 §10).
 */
export function useReportDownloading(
  describeFailure: (cause: unknown) => string,
): ReportDownloading {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    download: (reportId, { form, shouldIncludeOther }, onDownloaded) => {
      request.runRequest(async () => {
        const got = dataOrThrow(
          await api.GET("/problem-reports/{id}", {
            params: {
              path: { id: reportId },
              query: {
                form,
                ...(form === "full" && shouldIncludeOther ? { includeOther: true } : {}),
              },
            },
          }),
        );
        onDownloaded({ whole: got.whole, summary: got.summary });
      });
    },
  };
}
