// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { arrivalMark } from "./focus-navigation.ts";
import { systemCheckSlug } from "./router.ts";

type Finding = components["schemas"]["FindingBody"];

/** The id of one of doctor's checks on Diagnostics' Checks, which `/diagnostics/checks?check=…` leads to. */
function systemCheckId(check: string): string {
  return `system-check-${systemCheckSlug(check)}`;
}

/**
 * What doctor finds: the checks that warn or fail open and first, and those that passed folded
 * under how many did, each opening on its detail (ruling K3, D831). The check arrival names, by its
 * slug, is drawn open with the focus on it, as Settings' `setting` is.
 */
export function Findings(props: {
  readonly findings: readonly Finding[];
  readonly arrival?: string | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const isArrival = (finding: Finding): boolean =>
    props.arrival !== undefined && systemCheckSlug(finding.check) === props.arrival;
  const wrong = props.findings.filter((finding) => finding.verdict !== "ok");
  const passed = props.findings.filter((finding) => finding.verdict === "ok");
  return (
    <section aria-labelledby="system-findings">
      <h2 id="system-findings">{t("system.findings")}</h2>
      {wrong.length === 0 ? null : (
        <FindingList findings={wrong} isOpen={() => true} isArrival={isArrival} />
      )}
      {passed.length === 0 ? null : (
        <details className="system__fold" open={passed.some(isArrival) || undefined}>
          <summary>
            {passed.length === 1
              ? t("system.checksPassedOne")
              : t("system.checksPassed", { count: passed.length })}
          </summary>
          <FindingList findings={passed} isOpen={isArrival} isArrival={isArrival} />
        </details>
      )}
    </section>
  );
}

/** Checks, each a fold whose summary is its verdict and name, its detail and action beneath. */
function FindingList(props: {
  readonly findings: readonly Finding[];
  readonly isOpen: (finding: Finding) => boolean;
  readonly isArrival: (finding: Finding) => boolean;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <ul className="system__findings">
      {props.findings.map((finding) => (
        <li key={finding.check} className={`system__finding system__finding--${finding.verdict}`}>
          <details
            id={systemCheckId(finding.check)}
            open={props.isOpen(finding) || undefined}
            {...(props.isArrival(finding) ? arrivalMark : {})}
          >
            <summary>
              <strong>{t(`system.verdict.${finding.verdict}`)}</strong> {finding.check}
            </summary>
            <p>{finding.detail}</p>
            {finding.action === undefined ? null : (
              <p>{t("system.action", { action: finding.action })}</p>
            )}
          </details>
        </li>
      ))}
    </ul>
  );
}
