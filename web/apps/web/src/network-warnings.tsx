// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { dateTimeText } from "./date-time-text.ts";
import type { DiscoveryStanding } from "./discovery.ts";
import { i18n } from "./i18n.ts";
import { Link } from "./link.tsx";
import { ChangeKey } from "./system-rekey.tsx";

type Standing = DiscoveryStanding;

/**
 * What is wrong with the server's standing at its discovery, each on Network itself and never in its
 * Connection details (K42, plan answer 3.2): a sentence, its one action, and whatever raw text came
 * with it under a Details fold. Drawn from the standing alone, so the gallery draws every one.
 */
export function NetworkWarnings(props: {
  readonly standing: Standing;
  readonly isBusy: boolean;
  readonly onAskAgain: () => void;
  readonly onKeyChanged: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { standing } = props;
  return (
    <>
      <OneCopy standing={standing} isBusy={props.isBusy} onAskAgain={props.onAskAgain} />
      <Removed standing={standing} />
      <KeyChangedElsewhere standing={standing} onKeyChanged={props.onKeyChanged} />
      <Document standing={standing} />
      {standing.deprecatedUntil === undefined ? null : (
        <Warning text={t("system.discovery.deprecated", { date: standing.deprecatedUntil })} />
      )}
      {standing.isHomePortExposed !== true || standing.awayPort === undefined ? null : (
        <Warning text={t("system.discovery.homePortExposed", { port: standing.awayPort })} />
      )}
      {standing.deadEndsLastWeek === 0 ? null : (
        <Warning
          text={t("system.discovery.deadEnds", { count: standing.deadEndsLastWeek })}
          fold={t("system.discovery.deadEndsWhatHelps")}
          raw={t("system.discovery.deadEndsHelp")}
        />
      )}
      {standing.problem === undefined ? null : (
        <Warning
          text={t("system.discovery.problem")}
          fold={t("system.discovery.whatItSaid")}
          raw={standing.problem}
        />
      )}
      <MappingRefused standing={standing} />
      <CertificateMissing standing={standing} />
    </>
  );
}

/**
 * One warning: its sentence, its action after it (children), and the raw text that came with it
 * under a closed fold, which only the curious open.
 */
function Warning(props: {
  readonly text: string;
  readonly fold?: string;
  readonly raw?: ReactNode;
  readonly children?: ReactNode;
}): JSX.Element {
  return (
    <>
      <p className="needs-fixing">
        <output>{props.text}</output>
      </p>
      {props.children}
      {props.raw === undefined ? null : (
        <details className="system__fold">
          <summary>{props.fold}</summary>
          {typeof props.raw === "string" ? <p>{props.raw}</p> : props.raw}
        </details>
      )}
    </>
  );
}

/**
 * One copy of the server serves (D437 §3, §4): this serving copy refused another that tried to start,
 * from where and when; or this copy, refused as a copy of another that serves, stopped asking, with
 * the button that has it ask again. A server older than these fields sends none: missing is neither.
 */
function OneCopy(props: {
  readonly standing: Standing;
  readonly isBusy: boolean;
  readonly onAskAgain: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { standing } = props;
  return (
    <>
      {standing.copyRefusedAtMs > 0 ? (
        <Warning
          text={t("system.discovery.copyRefused", {
            from: standing.copyRefusedFrom ?? "",
            at: dateTimeText(standing.copyRefusedAtMs, i18n.language),
          })}
        />
      ) : null}
      {standing.stoodAsideAtMs > 0 ? (
        <Warning
          text={t("system.discovery.stoodAside", {
            at: dateTimeText(standing.stoodAsideAtMs, i18n.language),
          })}
        >
          <button type="button" disabled={props.isBusy} onClick={props.onAskAgain}>
            {t("system.discovery.askAgain")}
          </button>
        </Warning>
      ) : null}
    </>
  );
}

/**
 * That the server found its key changed twice from the same old key, one change not made here: the
 * old key is in other hands, and changing the key again, beside it, is the remedy (D618 §3).
 */
function KeyChangedElsewhere(props: {
  readonly standing: Standing;
  readonly onKeyChanged: () => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  // A server older than rekeyEquivocatedAt sends none: missing is none found.
  return props.standing.rekeyEquivocatedAtMs > 0 ? (
    <Warning text={t("system.discovery.rekeyEquivocated")}>
      <ChangeKey onChanged={props.onKeyChanged} />
    </Warning>
  ) : null;
}

/** That another server was enrolled with this server's account in its place (D312 §15). */
function Removed(props: { readonly standing: Standing }): JSX.Element | null {
  const { t } = useTranslation();
  // A server older than removedAt sends none: missing is not removed.
  return props.standing.removedAtMs > 0 ? (
    <Warning
      text={t("system.discovery.removed", {
        at: dateTimeText(props.standing.removedAtMs, i18n.language),
      })}
    />
  ) : null;
}

/** Why no newer address document of the discovery's holds, when none does (D391 §2). */
function Document(props: { readonly standing: Standing }): JSX.Element {
  const { t } = useTranslation();
  const { documentProblem, documentStaleAtMs } = props.standing;
  return (
    <>
      {documentStaleAtMs === undefined ? null : (
        <Warning
          text={t("system.discovery.documentStale", {
            at: dateTimeText(documentStaleAtMs, i18n.language),
          })}
        />
      )}
      {documentProblem === undefined ? null : (
        <Warning text={t("system.discovery.documentProblem")} />
      )}
    </>
  );
}

/**
 * That the home router refused to open the server's port (D273 §7), what it said under the fold; and
 * nothing while the core is not asking it.
 */
function MappingRefused(props: { readonly standing: Standing }): JSX.Element | null {
  const { t } = useTranslation();
  const { portMapping } = props.standing;
  const problems = portMapping.problems ?? [];
  if (!portMapping.isWanted || problems.length === 0) {
    return null;
  }
  return (
    <Warning
      text={t("system.discovery.portMapping.refused")}
      fold={t("system.discovery.portMapping.problems")}
      raw={
        <ul>
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      }
    />
  );
}

/**
 * That the public name has no certificate yet, with the way to Activity, which shows its renewal and
 * why it failed if it did (D243 §6, D834 §5); its expiry, once it has one, is a Connection detail.
 */
function CertificateMissing(props: { readonly standing: Standing }): JSX.Element | null {
  const { t } = useTranslation();
  const { certificate } = props.standing;
  if (certificate === undefined || certificate.expiresAtMs !== undefined) {
    return null;
  }
  return (
    <Warning text={t("system.certificate.none", { name: certificate.name })}>
      <p>
        <Link to={{ screen: "jobs" }}>{t("system.certificate.toJobs")}</Link>
      </p>
    </Warning>
  );
}
