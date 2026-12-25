// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { TFunction } from "i18next";
import { use, useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useClientSettingsRead } from "./client-settings-read.ts";
import { CopyButton } from "./copy-button.tsx";
import { DebugToolsSetting, InDebugDrawer } from "./debug-tools.tsx";
import { useDiagnosticsRead } from "./diagnostics-read.ts";
import { IsAdminContext } from "./is-admin.ts";
import { Link } from "./link.tsx";
import { Loaded } from "./loaded.tsx";
import { Page } from "./page.tsx";
import { DiagnosticsSectionsContext } from "./page-sections.ts";
import { dataOrThrow } from "./problem.ts";
import { useProblemReportsRead } from "./problem-reports.ts";
import type { DiagnosticsPage, Route } from "./router.ts";
import { useServices } from "./services.ts";
import { useShellPart } from "./shell-read.ts";
import { StatusNote } from "./status-note.tsx";
import { Findings } from "./system-findings.tsx";
import { SystemProblemReports } from "./system-problem-reports.tsx";
import { useSystemPageRead } from "./system-report.ts";
import { SystemResourceUse } from "./system-resource-use.tsx";
import { SystemVideos } from "./system-videos.tsx";
import { reportedKinds, UnknownFailures } from "./unknown-failures.tsx";
import { useUnknownFailures } from "./unknown-failures-read.ts";
import { useResource, type Resource } from "./use-resource.ts";
import { diagnosticsCrumb, type Upward } from "./upward.ts";

/** The pages that show what Diagnostics' one read carries: the index, Problem reports, Resource use. */
const readsDiagnostics: ReadonlySet<DiagnosticsPage | undefined> = new Set([
  undefined,
  "problem-reports",
  "resource-use",
]);

/**
 * Diagnostics (K60): its index, or one of its pages, each reading its own; the resource use and the
 * problem reports given by Diagnostics' one read (the client-server audit's finding 10), which a page
 * that shows neither does not ask for.
 */
export function Diagnostics(props: {
  readonly page?: DiagnosticsPage | undefined;
  /** On Checks, the slug of the check to open and focus as the page is drawn (D831). */
  readonly check?: string | undefined;
}): JSX.Element {
  const view =
    props.page === undefined ? (
      <DiagnosticsIndex />
    ) : (
      <DiagnosticsPageView page={props.page} check={props.check} />
    );
  return readsDiagnostics.has(props.page) ? (
    <WithDiagnosticsRead>{view}</WithDiagnosticsRead>
  ) : (
    view
  );
}

/** Gives its children Diagnostics' one read. */
function WithDiagnosticsRead(props: { readonly children: ReactNode }): JSX.Element {
  const read = useDiagnosticsRead();
  return <DiagnosticsSectionsContext value={read}>{props.children}</DiagnosticsSectionsContext>;
}

/** Each page's name in the catalogue, under diagnostics. */
const pageName: Readonly<Record<DiagnosticsPage, string>> = {
  checks: "diagnostics.checks",
  "problem-reports": "diagnostics.problemReports",
  "unexplained-failures": "diagnostics.unexplained",
  "resource-use": "diagnostics.resourceUse",
  "debug-tools": "diagnostics.debugTools",
};

/** A page beneath the index: its trail goes up to Diagnostics. */
function pageUpward(t: TFunction, page: DiagnosticsPage): Upward {
  return { crumbs: [diagnosticsCrumb(t)], here: t(pageName[page]) };
}

/** One of Diagnostics' pages beneath its index, under its name. */
function DiagnosticsPageView(props: {
  readonly page: DiagnosticsPage;
  readonly check?: string | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <Page heading={t(pageName[props.page])} upward={pageUpward(t, props.page)}>
      <PageContent page={props.page} check={props.check} />
    </Page>
  );
}

/** What one page holds. */
function PageContent(props: {
  readonly page: DiagnosticsPage;
  readonly check?: string | undefined;
}): ReactNode {
  switch (props.page) {
    case "checks":
      return <Checks check={props.check} />;
    case "problem-reports":
      return <SystemProblemReports />;
    case "unexplained-failures":
      return <Unexplained />;
    case "resource-use":
      return <SystemResourceUse />;
    case "debug-tools":
      return <DebugTools />;
  }
}

/** What doctor finds (K62), arrived at the check named, by its slug. */
function Checks(props: { readonly check?: string | undefined }): JSX.Element {
  const { report } = useSystemPageRead();
  return (
    <Loaded
      resource={report}
      render={(value) => <Findings findings={value.findings ?? []} arrival={props.check} />}
    />
  );
}

/** The failures of unknown cause in full, with Copy report (K14); with none, it says so. */
function Unexplained(): JSX.Element {
  const { t } = useTranslation();
  const report = useUnknownFailures();
  if (report.state === "loaded" && reportedKinds(report).length === 0) {
    return <StatusNote told={{ kind: "success", text: t("diagnostics.unexplainedNothing") }} />;
  }
  return <UnknownFailures report={report} />;
}

/**
 * This device's debug switch, an admin's (D755 §4), and the videos the server holds in the drawer
 * it opens (K65). Empty to anyone else, whom the switch would not serve.
 */
function DebugTools(): JSX.Element | null {
  if (!use(IsAdminContext)) {
    return null;
  }
  return (
    <div className="system">
      <DebugToolsSetting />
      <InDebugDrawer>
        <SystemVideos />
      </InDebugDrawer>
    </div>
  );
}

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
  const { report } = useSystemPageRead();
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
function useIndexRows(showsDeveloperPages: boolean): readonly IndexRow[] {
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
  return showsDeveloperPages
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

/**
 * Diagnostics' index (K60): Copy details first, its main button (K61), then one row to each page,
 * each with its one-line summary.
 */
function DiagnosticsIndex(): JSX.Element {
  const { t } = useTranslation();
  // The developer's pages, the UI gallery among them, are listed as the shell lists them.
  const settings = useClientSettingsRead(useShellPart((shell) => shell.clientSettings));
  const rows = useIndexRows(settings.state === "loaded" && settings.value.shouldShowDeveloperPages);
  return (
    <Page heading={t("nav.diagnostics")} job={t("diagnostics.job")} actions={<CopyDetails />}>
      <ul className="diagnostics__index">
        {rows.map((row) => (
          <li key={row.name}>
            <Link to={row.to}>{row.name}</Link>
            {row.summary === undefined ? null : <p>{row.summary}</p>}
          </li>
        ))}
      </ul>
    </Page>
  );
}

/**
 * Copy details (K61): the shareable report of now, GET /diagnostics/details's text, to paste where
 * the problem is reported; where the browser refuses the copy, the text is shown to select.
 */
function CopyDetails(): JSX.Element {
  const { t } = useTranslation();
  const { api } = useServices();
  const [details] = useResource(
    "diagnostics-details",
    async () => dataOrThrow(await api.GET("/diagnostics/details")).text,
    { isSingleUse: true },
  );
  const [isTextShown, setIsTextShown] = useState(false);
  if (details.state !== "loaded") {
    return (
      <button type="button" disabled>
        {t("diagnostics.copyDetails")}
      </button>
    );
  }
  return (
    <>
      <CopyButton
        text={details.value}
        label={t("diagnostics.copyDetails")}
        copiedNote={t("diagnostics.copied")}
        refusedNote={t("diagnostics.copyRefused")}
        onRefused={() => {
          setIsTextShown(true);
        }}
        isNoteSpaced
      />
      {isTextShown ? (
        <textarea
          className="diagnostics__details"
          aria-label={t("diagnostics.details")}
          readOnly
          value={details.value}
        />
      ) : null}
    </>
  );
}
