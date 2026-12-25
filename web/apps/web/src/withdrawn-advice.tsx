// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { updateBrokeItGuideOnGitHub } from "./agent-help.ts";
import { dateTimeText } from "./date-time-text.ts";
import { exampleFolder } from "./update.tsx";
import type { Update } from "./update-read.ts";

type Withdrawn = NonNullable<Update["withdrawn"]>;

/**
 * Updates and backups' part for a version the publisher withdrew (D852): when and why, then what the
 * publisher advises, chosen at each withdrawal and never a default (§3), a canned fix, the
 * publisher's own words, or both. Going back gives the command that installs the older version and,
 * where the database must be restored first, says so with the copy to restore and what is lost,
 * linking the install guide's steps: the page explains, and never restores for the admin (§5).
 */
export function WithdrawnAdvice(props: { readonly update: Update }): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const { update } = props;
  const { withdrawn } = update;
  if (withdrawn === undefined) {
    return null;
  }
  return (
    <>
      <p className="needs-fixing">
        <output>
          {t("update.withdrawn.found", {
            version: update.version,
            at: dateTimeText(withdrawn.withdrawnAtMs, i18n.language),
            why: withdrawn.why.replace(/\.$/u, ""),
          })}
        </output>
      </p>
      <CannedAdvice update={update} withdrawn={withdrawn} />
      {withdrawn.words === undefined ? null : (
        <p>{t("update.withdrawn.words", { words: withdrawn.words })}</p>
      )}
    </>
  );
}

/** The canned fix the publisher chose; none for its own words alone. */
function CannedAdvice(props: {
  readonly update: Update;
  readonly withdrawn: Withdrawn;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { update, withdrawn } = props;
  switch (withdrawn.advice) {
    case "wait":
      return <p>{t("update.withdrawn.wait")}</p>;
    case "update":
      return (
        <p>
          {update.latest === undefined
            ? t("update.withdrawn.updateSoon")
            : t("update.withdrawn.update", { latest: update.latest })}
        </p>
      );
    case "back":
      return <GoBack update={update} withdrawn={withdrawn} />;
    case "stop":
      return <p>{t("update.withdrawn.stop")}</p>;
    case "own":
      return null;
  }
}

/**
 * Going back to an older version: for a server installed by its script, the command that installs
 * it; for one run from a compose file, pinning it; and the restore it needs first, if any.
 */
function GoBack(props: { readonly update: Update; readonly withdrawn: Withdrawn }): JSX.Element {
  const { t } = useTranslation();
  const { update, withdrawn } = props;
  const back = withdrawn.back ?? "";
  // A server that does not know how it was installed is given both ways, as its update is.
  const isScriptPossible = update.installRoute === undefined || update.installRoute === "script";
  return (
    <>
      <p>{t("update.withdrawn.back", { back })}</p>
      {withdrawn.backCommand === undefined || !isScriptPossible ? null : (
        <BackScript
          back={back}
          command={withdrawn.backCommand}
          isCommandExact={update.installDirectory !== undefined}
        />
      )}
      {update.installRoute === "script" ? null : (
        <p>{t("update.withdrawn.backCompose", { back })}</p>
      )}
      <RestoreNote back={back} withdrawn={withdrawn} />
      <p>
        <a href={updateBrokeItGuideOnGitHub} rel="noreferrer noopener" target="_blank">
          {t("update.withdrawn.guide")}
        </a>
      </p>
    </>
  );
}

/** The install script's command for the older version, written out for a folder the server does not know. */
function BackScript(props: {
  readonly back: string;
  readonly command: string;
  readonly isCommandExact: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <p>{t("update.withdrawn.backScript", { back: props.back })}</p>
      <pre>
        <code>{props.command}</code>
      </pre>
      {props.isCommandExact ? null : (
        <>
          <p>{t("update.step3", { folder: exampleFolder })}</p>
          <pre>
            <code>{props.command + " -s -- --dir " + exampleFolder}</code>
          </pre>
        </>
      )}
    </>
  );
}

/**
 * The restore going back needs, as a fact: the copy the server kept before this version changed the
 * database, by name where the publisher's record gives the older version's schema, and what is lost.
 */
function RestoreNote(props: {
  readonly back: string;
  readonly withdrawn: Withdrawn;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { back, withdrawn } = props;
  if (withdrawn.isRestoreNeeded !== true) {
    return null;
  }
  const schema = withdrawn.backSchema;
  return (
    <p className="needs-fixing">
      {schema === undefined || schema === 0
        ? t("update.withdrawn.restoreMaybe", { back })
        : t("update.withdrawn.restoreNeeded", {
            back,
            file: `pre-migrate-v${String(schema)}.sqlite`,
          })}
    </p>
  );
}
