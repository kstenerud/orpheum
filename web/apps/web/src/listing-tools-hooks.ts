// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of listing-tools.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useTranslation } from "react-i18next";
import { useDeviceForm } from "./device-on-root.ts";
import type { ShownCriteria } from "./list-criteria.ts";
import { criteriaSummary } from "./list-filters.ts";

/**
 * Whether Sort and filter's button shows its name beside its icon: not on a phone, where the button
 * is its icon and its summary alone, the summary saying what it sets. Its accessible name says it on
 * every device.
 */
export function useIsOpenerNamed(): boolean {
  return useDeviceForm() !== "phone";
}

/** A list's criteria's few words (criteriaSummary), the chosen genre named once its name is read. */
export function useSummary(criteria: ShownCriteria): string {
  const { t } = useTranslation();
  const { genre } = criteria.shown.filters;
  const genreName = criteria.genres.find((each) => each.id === genre)?.name;
  return criteriaSummary(t, criteria.shown, genreName);
}
