// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of attention-list.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useTranslation } from "react-i18next";
import { attentionLine } from "./attention-lines.ts";
import { itemsOf, type AttentionItem, type AttentionPageKey } from "./attention-pages.ts";
import { useNeedsAttention } from "./needs-attention-read.ts";

/**
 * A page's own items of what needs the admin (D538 §12), as Overview and the menu's
 * marks read them (D478): those of a kind this app knows, none while they are read or failed.
 */
export function usePageAttention(page: AttentionPageKey): readonly AttentionItem[] {
  const { t, i18n } = useTranslation();
  const [counts] = useNeedsAttention();
  if (counts.state !== "loaded") {
    return [];
  }
  return itemsOf(counts.value.pages, page).filter(
    (item) => attentionLine(t, item, i18n.language) !== undefined,
  );
}
