// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of your-libraries.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./libraries-words.ts";
import { useTranslation } from "react-i18next";
import { favoriteToggledOrder, isFavorite, steppedOrder } from "./library-move.ts";
import type { LibraryOrderMoving } from "./library-order-moving.ts";
import type { MoreAction } from "./more-actions-model.ts";

/** A library's kind in words, where this client knows it; nothing for a kind it does not. */
export function useKindWords(kind: string): string | undefined {
  const { t } = useTranslation();
  const words = new Map([
    ["film", t("libraries.kindMovies")],
    ["series", t("libraries.kindShows")],
    ["other", t("yourLibraries.kindOther")],
  ]);
  return words.get(kind);
}

/**
 * What a row's menu holds: Move, which hands the row to the arrow keys, and the named actions that
 * need neither a pointer nor a held key (D722 §5). A step the row has no room for is left out.
 */
export function useRowActions(
  libraryId: number,
  moving: LibraryOrderMoving,
): readonly MoreAction[] {
  const { t } = useTranslation();
  const { order } = moving;
  const index = order.libraryIds.indexOf(libraryId);
  const isFavoriteNow = isFavorite(order, libraryId);
  const canStepUp = index > 0 || !isFavoriteNow;
  const canStepDown = index < order.libraryIds.length - 1 || isFavoriteNow;
  return [
    {
      key: "move",
      label: t("nav.move"),
      onChoose: () => {
        moving.take(libraryId, "keys");
      },
    },
    ...(canStepUp
      ? [
          {
            key: "up",
            label: t("nav.moveUp"),
            onChoose: () => {
              moving.change((now) => steppedOrder(now, libraryId, "up"));
            },
          },
        ]
      : []),
    ...(canStepDown
      ? [
          {
            key: "down",
            label: t("nav.moveDown"),
            onChoose: () => {
              moving.change((now) => steppedOrder(now, libraryId, "down"));
            },
          },
        ]
      : []),
    {
      key: "favorite",
      label: isFavoriteNow ? t("nav.removeFromFavorites") : t("nav.addToFavorites"),
      onChoose: () => {
        moving.change((now) => favoriteToggledOrder(now, libraryId));
      },
    },
  ];
}
