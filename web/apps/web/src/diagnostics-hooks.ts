// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of diagnostics.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./system-words.ts";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useProblemReportsRead } from "./problem-reports.ts";
import type { Route } from "./router.ts";
import { useSystemReportRead } from "./system-report.ts";
import { reportedKinds } from "./unknown-failures-model.ts";
import { useUnknownFailures } from "./unknown-failures-read.ts";
import type { Resource } from "./use-resource.ts";

/** A resource's summary once it is read; nothing while it is read or failed. */
function summaryOf<T>(resource: Resource<T>, say: (value: T) => string): string | undefined {
  return resource.state === "loaded" ? say(resource.value) : undefined;
}

/** A count's words: none, one or many. */
function countText(t: TFunction, count: number, keys: readonly [string, string, string]): string {
  if (count === 0) {
    return t(keys[0]);
  }
  return count === 1 ? t(keys[1]) : t(keys[2], { count });
}

interface IndexRow {
  readonly name: string;
  readonly to: Route;
  readonly summary: string | undefined;
}

/** The summaries the index reads: the checks', the problem reports', the failures' and the machines'. */
interface ReadSummaries {
  readonly checks: string | undefined;
  readonly problemReports: string | undefined;
  readonly unexplained: string | undefined;
  readonly machines: string | undefined;
}

/** The index's summaries that are read, each once its read is in. */
function useReadSummaries(): ReadSummaries {
  const { t } = useTranslation();
  const { report } = useSystemReportRead();
  const [reports] = useProblemReportsRead();
  const unknown = useUnknownFailures();
  return {
    checks: summaryOf(report, (value) =>
      countText(t, (value.findings ?? []).filter((finding) => finding.verdict !== "ok").length, [
        "diagnostics.checksPassed",
        "diagnostics.checksWrongOne",
        "diagnostics.checksWrong",
      ]),
    ),
    problemReports: summaryOf(reports, (value) =>
      countText(t, (value.reports ?? []).length, [
        "diagnostics.problemReportsNone",
        "diagnostics.problemReportsOne",
        "diagnostics.problemReportsCount",
      ]),
    ),
    unexplained: summaryOf(unknown, () =>
      countText(t, reportedKinds(unknown).length, [
        "diagnostics.unexplainedNone",
        "diagnostics.unexplainedOne",
        "diagnostics.unexplainedCount",
      ]),
    ),
    machines: summaryOf(report, (value) => {
      const count = (value.nodes ?? []).length;
      return count === 1 ? t("diagnostics.machinesOne") : t("diagnostics.machines", { count });
    }),
  };
}

/** The index's rows, one to a page, each with its one-line summary (K60). */
export function useIndexRows(isShowingDeveloperPages: boolean): readonly IndexRow[] {
  const { t } = useTranslation();
  const summaries = useReadSummaries();
  const rows: IndexRow[] = [
    {
      name: t("diagnostics.checks"),
      to: { screen: "diagnostics", page: "checks" },
      summary: summaries.checks,
    },
    {
      name: t("diagnostics.activity"),
      to: { screen: "jobs" },
      summary: t("diagnostics.activityAbout"),
    },
    {
      name: t("diagnostics.problemReports"),
      to: { screen: "diagnostics", page: "problem-reports" },
      summary: summaries.problemReports,
    },
    {
      name: t("diagnostics.unexplained"),
      to: { screen: "diagnostics", page: "unexplained-failures" },
      summary: summaries.unexplained,
    },
    {
      name: t("diagnostics.resourceUse"),
      to: { screen: "diagnostics", page: "resource-use" },
      summary: t("diagnostics.resourceUseAbout"),
    },
    {
      name: t("diagnostics.thisMachine"),
      to: { screen: "system" },
      summary: summaries.machines,
    },
    {
      name: t("diagnostics.debugTools"),
      to: { screen: "diagnostics", page: "debug-tools" },
      summary: t("diagnostics.debugToolsAbout"),
    },
  ];
  return isShowingDeveloperPages
    ? [
        ...rows,
        {
          name: t("diagnostics.uiGallery"),
          to: { screen: "ui-gallery" },
          summary: t("diagnostics.uiGalleryAbout"),
        },
      ]
    : rows;
}
