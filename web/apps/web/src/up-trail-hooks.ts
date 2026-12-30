// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of up-trail.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useTranslation } from "react-i18next";
import { useServices } from "./services.ts";
import type { LibraryContext } from "./upward.ts";

/** What a page needs to name its crumbs and find them behind it in the app's history. */
export function useLibraryContext(): LibraryContext {
  const { t } = useTranslation();
  const { navigation } = useServices();
  return { t, behind: navigation.behind() };
}
