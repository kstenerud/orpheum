// SPDX-License-Identifier: MPL-2.0

import "./restore-words.ts";

import type { TFunction } from "i18next";

import { dateTimeText } from "./date-time-text.ts";
import { byteSizeText } from "./number-text.ts";
import type { ChosenBackup, RestoreCheck } from "./restore-flow.ts";

/** The check's madeBy, the server's English words, as the catalogue says them. */
const madeByKeys: Readonly<Record<string, string>> = {
  "This server, by itself": "restore.madeBy.self",
  "An admin, on this server": "restore.madeBy.admin",
  "This server, before a restore": "restore.madeBy.beforeRestore",
  "It can't be checked that this server made it": "restore.madeBy.unknown",
};

/** What the question says of the backup's keys: none, sealed by a password, or not sealed. */
function keysKey(check: RestoreCheck): string {
  if (check.isDatabaseOnly) {
    return "restore.keysNone";
  }
  return check.needsKeysPassword ? "restore.keysSealed" : "restore.keysNotSealed";
}

/**
 * The question's lines (file-picker.md §9.1), each a label and its words: the backup, when it was
 * made where the listing said, its size, who made it, its keys, what it brings back, who stays
 * signed in, what is here now, and what happens. The lines left out until the check says them: the
 * Orpheum version beside this one's, and where the ports and names differ or the admin may be
 * locked out from away (§9.3).
 */
export function restoreLines(
  t: TFunction,
  language: string,
  { backup, check }: { readonly backup: ChosenBackup; readonly check: RestoreCheck },
): readonly (readonly [label: string, text: string])[] {
  const madeByKey = madeByKeys[check.madeBy];
  return [
    [t("restore.file"), check.name],
    ...(backup.madeAtMs === undefined
      ? []
      : [[t("restore.made"), dateTimeText(backup.madeAtMs, language)] as const]),
    [t("restore.size"), byteSizeText(check.sizeBytes, language)],
    [t("restore.madeByLabel"), madeByKey === undefined ? check.madeBy : t(madeByKey)],
    [t("restore.keysLabel"), t(keysKey(check))],
    [t("restore.bringsBackLabel"), t("restore.bringsBack")],
    [t("restore.signedInLabel"), t("restore.signedIn")],
    [t("restore.hereNowLabel"), t("restore.hereNow")],
    [
      t("restore.happensLabel"),
      check.restartsBySelf ? t("restore.happensRestart") : t("restore.happensByHand"),
    ],
  ];
}
