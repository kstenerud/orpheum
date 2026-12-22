// SPDX-License-Identifier: MPL-2.0

import { use, useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { selectToCopy } from "./clipboard.ts";
import { CopyButton } from "./copy-button.tsx";
import { dateTimeText } from "./date-time-text.ts";
import {
  useFilingReportRead,
  useFilingReports,
  useFilingReportWrite,
  type FilingReport as Report,
  type FilingReportEntry as ReportEntry,
} from "./filing-reports.ts";
import { i18n } from "./i18n.ts";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { IsAdminContext } from "./is-admin.ts";

/**
 * An admin's "Report this", in "Identified incorrectly" on a film's, episode's or series' page
 * (match-correction.tsx; D306 §3): the server
 * writes a Markdown report of how its files were read and filed to its own disk, and shows it here,
 * to copy, edit and post as an issue. Nothing leaves the server by itself. Nothing for anyone else.
 */
export function FilingReportButton(props: { readonly itemId: number }): JSX.Element | null {
  const { t } = useTranslation();
  const isAdmin = use(IsAdminContext);
  const {
    report,
    ask: writeReport,
    isBusy,
    problem,
  } = useFilingReportWrite(props.itemId, (cause) => problemText(t, cause));
  if (!isAdmin) {
    return null;
  }
  return (
    <div className="filing-report">
      <button type="button" disabled={isBusy} onClick={writeReport}>
        {t("filingReport.write")}
      </button>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
      {report === undefined ? null : <ReportText report={report} />}
    </div>
  );
}

/** A report's text, where it is on the server's disk, and a way to copy it. */
function ReportText(props: { readonly report: Report }): JSX.Element {
  const { t } = useTranslation();
  const textRef = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="filing-report__text">
      {props.report.path === undefined ? null : (
        <p>{t("filingReport.savedAt", { path: props.report.path })}</p>
      )}
      <textarea
        ref={textRef}
        readOnly
        rows={12}
        value={props.report.markdown}
        aria-label={t("filingReport.text")}
      />
      <CopyButton
        text={props.report.markdown}
        label={t("filingReport.copy")}
        copiedNote={t("filingReport.copied")}
        // Where the clipboard is not, as at the owner's plain-HTTP LAN address, the text is selected to copy.
        onRefused={() => {
          selectToCopy(textRef);
        }}
      />
    </div>
  );
}

/** The System page's reports of works filed wrongly, newest first, each read when opened. */
export function SystemFilingReports(): JSX.Element {
  const { t } = useTranslation();
  const reports = useFilingReports();
  return (
    <section aria-labelledby="system-filing-reports">
      <h2 id="system-filing-reports">{t("filingReport.heading")}</h2>
      <p>{t("filingReport.what")}</p>
      {reports.state === "loaded" ? <ReportList reports={reports.value} /> : null}
      {reports.state === "failed" ? (
        <StatusNote told={{ kind: "problem", text: problemText(t, reports.cause) }} />
      ) : null}
    </section>
  );
}

/** The reports, newest first, or that there is none. */
function ReportList(props: { readonly reports: readonly ReportEntry[] }): JSX.Element {
  const { t } = useTranslation();
  return props.reports.length === 0 ? (
    <p>{t("filingReport.none")}</p>
  ) : (
    <ul>
      {props.reports.map((report) => (
        <ReportEntryView key={report.name} entry={report} />
      ))}
    </ul>
  );
}

/** One report in the System page's list, read from the server when opened. */
function ReportEntryView(props: { readonly entry: ReportEntry }): JSX.Element {
  const { t } = useTranslation();
  const {
    report,
    ask: open,
    problem,
  } = useFilingReportRead(props.entry.name, (cause) => problemText(t, cause));
  return (
    <li>
      <details onToggle={open}>
        <summary>
          {props.entry.name} · {dateTimeText(props.entry.writtenAtMs, i18n.language)}
        </summary>
        {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
        {report === undefined ? null : <ReportText report={report} />}
      </details>
    </li>
  );
}
