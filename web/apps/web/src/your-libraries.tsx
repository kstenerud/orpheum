// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";
import "./your-libraries.css";

import { use, useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useLibrariesSorted, type LibraryBody } from "./libraries-reached.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { favoriteToggledOrder, isFavorite, steppedOrder } from "./library-move.ts";
import { rowMoreClass, useLibraryOrderInput } from "./library-order-input.ts";
import { LibraryOrderMovingContext, type LibraryOrderMoving } from "./library-order-moving.ts";
import { libraryRowAttribute, rowLinkClass } from "./library-row-marks.ts";
import { LibraryRowsInOrder } from "./library-rows.tsx";
import { useLibraryShownChoice } from "./library-shown-choice.ts";
import { Link } from "./link.tsx";
import { MoreActions, type MoreAction } from "./more-actions.tsx";
import { Page } from "./page.tsx";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { Switch } from "./switch.tsx";

/**
 * Your libraries (the owner, 2026-12-15: "make an edit button at the top that brings you to a
 * library edit page where you can set the ordering, hide from the home page, etc."): the person's
 * own choices of their libraries, each kept on their account and no one else's. Every library is a
 * row saying it by its kind's icon, its name and its kind in words, leading to it; the favorites,
 * which the rail shows, stand above a line and the rest below it. A row moves by a pointer, by the
 * keys after its menu's Move and by its menu's named actions (library-order-input.ts, D722 §5), the
 * one move the navigation draws from (library-order-moving.ts), so the rail follows it at once;
 * across the line a library becomes a favorite or stops being one. Each row's Show on Home leaves
 * the library out of Home or puts it back (D366 §5). The shell gives the order; outside one, the
 * page draws nothing.
 */
export function YourLibraries(): JSX.Element | null {
  const moving = use(LibraryOrderMovingContext);
  return moving === undefined ? null : <YourLibrariesOf moving={moving} />;
}

/** The page (YourLibraries) of the order the shell gives. */
function YourLibrariesOf(props: { readonly moving: LibraryOrderMoving }): JSX.Element {
  const { t } = useTranslation();
  const { moving } = props;
  const listRef = useRef<HTMLDivElement>(null);
  const libraries = useLibrariesSorted();
  useLibraryOrderInput(listRef, moving);
  return (
    <Page
      heading={t("yourLibraries.heading")}
      job={t("yourLibraries.explain")}
      status={
        moving.refusal === undefined ? null : (
          <StatusNote
            told={{
              kind: "problem",
              text: t("nav.orderNotKept", { why: problemText(t, moving.refusal) }),
            }}
          />
        )
      }
    >
      <div ref={listRef} className="your-libraries">
        {moving.movedBy === "keys" ? (
          <p className="libraries-list__hint">{t("nav.moveByKeysHint")}</p>
        ) : null}
        <LibraryRowsInOrder
          order={moving.order}
          libraries={libraries}
          favoritesLineWords={t("yourLibraries.showInSidebar")}
          lineWords={t("yourLibraries.onlyInLibraries")}
          row={(library) => <LibraryRow key={library.id} library={library} moving={moving} />}
        />
      </div>
    </Page>
  );
}

/** A library's kind in words, where this client knows it; nothing for a kind it does not. */
function useKindWords(kind: string): string | undefined {
  const { t } = useTranslation();
  const words = new Map([
    ["film", t("libraries.kindMovies")],
    ["series", t("libraries.kindShows")],
    ["other", t("yourLibraries.kindOther")],
  ]);
  return words.get(kind);
}

/**
 * A library's row: its link, by its kind's icon, its name and its kind; its Show on Home; and the
 * "…" that holds what moves it without a pointer.
 */
function LibraryRow(props: {
  readonly library: LibraryBody;
  readonly moving: LibraryOrderMoving;
}): JSX.Element {
  const { t } = useTranslation();
  const { library, moving } = props;
  const kindWords = useKindWords(library.kind);
  const shown = useLibraryShownChoice(library.id);
  const isMoved = moving.movedId === library.id;
  return (
    <li
      className={
        isMoved ? "libraries-list__row libraries-list__row--moving" : "libraries-list__row"
      }
      {...{ [libraryRowAttribute]: library.id }}
    >
      <fieldset className="your-libraries__row" aria-label={library.name}>
        <Link to={{ screen: "browse", library: library.id }} className={rowLinkClass}>
          <LibraryKindGlyph kind={library.kind} className="navigation__icon" />
          <span className="your-libraries__names">
            <span className="your-libraries__name">{library.name}</span>
            {kindWords === undefined ? null : (
              <span className="your-libraries__kind">{kindWords}</span>
            )}
          </span>
        </Link>
        {shown.isShownOnHome === undefined ? null : (
          <Switch
            label={t("libraryConfigure.showOnHome")}
            isOn={shown.isShownOnHome}
            onSwitch={shown.setShownOnHome}
          />
        )}
        <MoreActions
          actions={useRowActions(library.id, moving)}
          label={t("nav.libraryActions", { name: library.name })}
          className={rowMoreClass}
        />
      </fieldset>
      {shown.refusal === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: problemText(t, shown.refusal) }} />
      )}
    </li>
  );
}

/**
 * What a row's menu holds: Move, which hands the row to the arrow keys, and the named actions that
 * need neither a pointer nor a held key (D722 §5). A step the row has no room for is left out.
 */
function useRowActions(libraryId: number, moving: LibraryOrderMoving): readonly MoreAction[] {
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
