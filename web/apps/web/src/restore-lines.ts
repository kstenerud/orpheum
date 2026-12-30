// SPDX-License-Identifier: MPL-2.0

import "./restore-words.ts";

import type { TFunction } from "i18next";

import { dateTimeText } from "./date-time-text.ts";
import { byteSizeText } from "./number-text.ts";
import type { RestoreCheck } from "./restore-calls.ts";
import { isPageLeftBehind, type ChosenBackup } from "./restore-flow.ts";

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
 * What the question says of the page coming back (file-picker.md §9.3): why it may not, and the
 * address to open, or none where the restored settings name none.
 */
function comeBackText(t: TFunction, check: RestoreCheck): string {
  const why = check.isReachChanged ? t("restore.comeBackReach") : t("restore.comeBackCertificate");
  const open =
    check.restoredAddress === ""
      ? t("restore.comeBackOpenAgain")
      : t("restore.comeBackOpen", { address: check.restoredAddress });
  return `${why} ${open}`;
}

/**
 * The lines the check adds where it finds them (file-picker.md §9.3): that the page may not come
 * back by itself, and which address to open; and that this admin may be locked out until at home.
 */
function checkedLines(
  t: TFunction,
  check: RestoreCheck,
): readonly (readonly [label: string, text: string])[] {
  return [
    ...(isPageLeftBehind(check)
      ? [[t("restore.comeBackLabel"), comeBackText(t, check)] as const]
      : []),
    ...(check.mayLockOutFromAway
      ? [[t("restore.fromAwayLabel"), t("restore.fromAway")] as const]
      : []),
  ];
}

/**
 * The question's lines (file-picker.md §9.1), each a label and its words: the backup, when it was
 * made where the listing said, its size, who made it, its keys, what it brings back, who stays
 * signed in, what is here now, and what happens; then, where the check found them, that the page may
 * not come back by itself and that the admin may be locked out from away (§9.3). The line left out
 * until the check says it: the Orpheum version beside this one's.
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
    ...checkedLines(t, check),
  ];
}
