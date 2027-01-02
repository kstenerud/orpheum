// SPDX-License-Identifier: MPL-2.0

import { use, useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { selectToCopy } from "./clipboard.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import { CopyButton } from "./copy-button.tsx";
import { dateTimeText } from "./date-time-text.ts";
import {
  useFilingReportDeleting,
  useFilingReportRead,
  useFilingReportWrite,
  type FilingReport as Report,
  type FilingReportEntry as ReportEntry,
} from "./filing-reports.ts";
import { i18n } from "./i18n.ts";
import { WarningIcon } from "./icons.tsx";
import { ApiProblem, problemText } from "./problem.ts";
import { SendReportButton } from "./report-send.tsx";
import type { Resource } from "./resource.ts";
import { StatusNote } from "./status-note.tsx";
import { IsAdminContext } from "./is-admin.ts";

/**
 * An admin's "Report this", in "Identified incorrectly" on a film's, episode's or series' page
 * (match-correction.tsx; D306 §3): the server
 * writes a Markdown report of how its files were read and filed to its own disk, and shows it here,
 * to copy, edit and post as an issue, or send to the developer exactly as shown (D920). Nothing leaves
 * the server by itself. Nothing for anyone else.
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

/** A report's text, where it is on the server's disk, a way to copy it, and its sending (D920). */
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
      <SendReportButton
        report={{ kind: "filing", name: props.report.name }}
        labelForReader={t("reportSend.openFor", { name: props.report.name })}
      />
    </div>
  );
}

/**
 * Libraries' To fix row of reports of works filed wrongly, while there are any (D832 §6): how many,
 * opening to the list, newest first, each read when opened and deleted once dealt with.
 */
export function FilingReportsToFix(props: {
  readonly reports: Resource<readonly ReportEntry[]>;
  /** Reads the list again, once a report is deleted. */
  readonly onDeleted: () => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { reports } = props;
  if (reports.state === "failed") {
    return (
      <li>
        <StatusNote told={{ kind: "problem", text: problemText(t, reports.cause) }} />
      </li>
    );
  }
  if (reports.state !== "loaded" || reports.value.length === 0) {
    return null;
  }
  return (
    <li>
      <details className="filing-report__fold">
        <summary>
          <WarningIcon /> {t("filingReport.count", { count: reports.value.length })}
        </summary>
        <p>{t("filingReport.what")}</p>
        <ul>
          {reports.value.map((report) => (
            <ReportEntryView key={report.name} entry={report} onDeleted={props.onDeleted} />
          ))}
        </ul>
      </details>
    </li>
  );
}

/** One report in Libraries' list, read from the server when opened, and its delete. */
function ReportEntryView(props: {
  readonly entry: ReportEntry;
  /** Reads the list again once the report is deleted. */
  readonly onDeleted: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const describe = (cause: unknown): string =>
    cause instanceof ApiProblem && cause.code === "unreadable"
      ? t("filingReport.tooLarge", { path: props.entry.path })
      : problemText(t, cause);
  const { report, ask: open, problem } = useFilingReportRead(props.entry.name, describe);
  const deleting = useFilingReportDeleting(describe);
  return (
    <li>
      <details onToggle={open}>
        <summary>
          {props.entry.name} · {dateTimeText(props.entry.writtenAtMs, i18n.language)}
        </summary>
        {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
        {report === undefined ? null : <ReportText report={report} />}
      </details>
      <ConfirmButton
        label={t("filingReport.delete")}
        labelForReader={t("filingReport.deleteFor", { name: props.entry.name })}
        question={t("filingReport.deleteQuestion")}
        consequence={t("filingReport.deleteConsequence")}
        confirmLabel={t("filingReport.deleteConfirm")}
        isDisabled={deleting.isBusy}
        onConfirm={() => {
          deleting.deleteReport(props.entry.name, props.onDeleted);
        }}
      />
      {deleting.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: deleting.problem }} />
      )}
    </li>
  );
}
