// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of taken-over-dialog.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useTranslation } from "react-i18next";
import "./take-over-words.ts";

export function useTakenOverWords(device: string | undefined): string {
  const { t } = useTranslation();
  return device === undefined || device === ""
    ? t("takeOver.takenOver.byAnother")
    : t("takeOver.takenOver.by", { device });
}
