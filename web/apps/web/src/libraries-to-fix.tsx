// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { attentionLine } from "./attention-lines.ts";
import { AttentionList } from "./attention-list.tsx";
import { usePageAttention } from "./attention-list-hooks.ts";
import type { AttentionItem } from "./attention-pages.ts";
import { FilingReportsToFix } from "./filing-report.tsx";
import { useFilingReports, type FilingReportEntry } from "./filing-reports.ts";
import { WarningIcon } from "./icons.tsx";
import { useNeedsAttention } from "./needs-attention-read.ts";
import { ProblemTitles, unnamedItems } from "./problem-titles.tsx";
import type { Resource } from "./resource.ts";
import { Section } from "./section.tsx";

/** The kinds Libraries itself is the place of: said as a sentence, not a link to the page it is on. */
const saidHere: ReadonlySet<AttentionItem["kind"]> = new Set(["scansLimited", "scansUnmatched"]);

/** Whether To fix has a row of reports: a list with any, or one that failed to read. */
function hasReportsRow(reports: Resource<readonly FilingReportEntry[]>): boolean {
  return reports.state === "failed" || (reports.state === "loaded" && reports.value.length > 0);
}

/**
 * Libraries' To fix, above the libraries, with only the rows that have something in them (K20,
 * D832 §1): each library setup item's line, the titles to check, the series read wrongly and the
 * films without sound named while few (D831 §8), the outside tools' scans limited or unmatched in
 * their sentence, and the reports of wrong filing while there are any (D832 §6). Nothing at all
 * while nothing needs fixing.
 */
export function LibrariesToFix(): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const [counts] = useNeedsAttention();
  const [reports, readReportsAgain] = useFilingReports();
  const setup = usePageAttention("librarySetup");
  const titles = usePageAttention("titlesToCheck");
  const linked = [...setup.filter((item) => !saidHere.has(item.kind)), ...titles];
  const said = setup.filter((item) => saidHere.has(item.kind));
  // A series or film named has its kind's line among the titles to check's, so is counted here.
  if (linked.length === 0 && said.length === 0 && !hasReportsRow(reports)) {
    return null;
  }
  const value = counts.state === "loaded" ? counts.value : undefined;
  return (
    <Section heading={t("libraries.toFix")} mark="warning">
      <AttentionList items={value === undefined ? linked : unnamedItems(value, linked)}>
        {value === undefined ? null : <ProblemTitles value={value} />}
        {said.map((item, index) => (
          <li key={`${item.kind}-${String(index)}`}>
            <WarningIcon /> {attentionLine(t, item, i18n.language)?.text}
          </li>
        ))}
        <FilingReportsToFix reports={reports} onDeleted={readReportsAgain} />
      </AttentionList>
    </Section>
  );
}
