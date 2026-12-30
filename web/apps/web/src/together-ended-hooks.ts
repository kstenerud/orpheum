// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-ended.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useTranslation } from "react-i18next";
import type { EndedSession } from "./together-ended-session.ts";

/** What the pop-up is headed: who ended the session, else, no host known, why it is over (told). */
export function useEndedHeading(ended: EndedSession | undefined, told: string | undefined): string {
  const { t } = useTranslation();
  return ended === undefined ? (told ?? "") : t("together.ended.heading", { host: ended.hostName });
}
