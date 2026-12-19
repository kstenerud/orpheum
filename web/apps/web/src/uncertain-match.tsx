// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { UncertainMatchIcon } from "./icons.tsx";

/**
 * The same cue on a film's or series' page, with what it means: an admin's alone, who can correct it
 * (R70; statusCues).
 */
export function UncertainMatchNote(): JSX.Element {
  const { t } = useTranslation();
  return (
    <p className="status-note">
      <UncertainMatchIcon isRinged={false} />
      <span>
        <strong>{t("warning.uncertainMatch")}.</strong> {t("warning.uncertainMatchForAdmin")}
      </span>
    </p>
  );
}
