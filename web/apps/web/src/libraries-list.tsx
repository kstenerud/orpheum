// SPDX-License-Identifier: MPL-2.0

import "./libraries-list.css";

import { useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import {
  libraryRowAttribute,
  lineClass,
  rowMoreClass,
  useLibrariesListInput,
} from "./libraries-list-input.ts";
import type { LibraryBody } from "./libraries-reached.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { favoriteToggledOrder, isFavorite, steppedOrder } from "./library-move.ts";
import type { LibraryOrderMoving } from "./library-order-moving.ts";
import { Link } from "./link.tsx";
import { MoreActions, type MoreAction } from "./more-actions.tsx";
import { problemText } from "./problem.ts";

/** What the list of a person's libraries is told. */
export interface LibrariesListProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  /** The rail's Libraries, which opens the list and where focus returns as it closes. */
  readonly openerRef: RefObject<HTMLElement | null>;
  /** The libraries the person reaches, by name. */
  readonly libraries: readonly LibraryBody[];
  /** The person's order of them as drawn now, and its changing. */
  readonly moving: LibraryOrderMoving;
  /** The library the person is in, where they are in one. */
  readonly currentLibraryId: number | undefined;
}

/**
 * The list of a person's libraries, opened beside the rail (D722 §5): every library a row of its
 * kind's icon, its name and how many titles it holds, the favorites above a line and the rest below
 * it, the library the person is in marked. A choice goes to the library and closes the list. A row
 * moves by a pointer, by the keys after its menu's Move, and by its menu's named actions
 * (libraries-list-input.ts); across the line a library becomes a favorite or stops being one. It is
 * drawn once and hidden while closed, the content dimmed under it, and nothing slides or fades
 * (D722 §12).
 */
export function LibrariesList(props: LibrariesListProps): JSX.Element {
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);
  const { moving } = props;
  useLibrariesListInput({ list: listRef, opener: props.openerRef }, moving, props);
  const rows = moving.order.libraryIds.flatMap((id) => {
    const library = props.libraries.find((reached) => reached.id === id);
    return library === undefined ? [] : [library];
  });
  const row = (library: LibraryBody): JSX.Element => (
    <LibraryRow
      key={library.id}
      library={library}
      moving={moving}
      isCurrent={library.id === props.currentLibraryId}
    />
  );
  const favoriteCount = rows.filter((library) => isFavorite(moving.order, library.id)).length;
  return (
    <>
      <div className="libraries-list__backdrop" hidden={!props.isOpen} />
      <div ref={listRef} className="libraries-list" hidden={!props.isOpen}>
        <h2 className="libraries-list__heading">{t("nav.libraries")}</h2>
        <ol className="libraries-list__rows">
          {/* One keyed run, the line in it: a row carried across the line stays the element it was,
              which a finger's touch keeps telling of its moves (idiosyncrasies.md, "A touch whose
              element left the page"). */}
          {[
            ...rows.slice(0, favoriteCount).map(row),
            <li key="line" className={lineClass}>
              {t("nav.onlyInThisList")}
            </li>,
            ...rows.slice(favoriteCount).map(row),
          ]}
        </ol>
        <div className="navigation__gap" />
        {moving.refusal === undefined ? null : (
          <p className="libraries-list__refusal" role="alert">
            {t("nav.orderNotKept", { why: problemText(t, moving.refusal) })}
          </p>
        )}
        <p className="libraries-list__hint">
          {moving.movedBy === "keys" ? t("nav.moveByKeysHint") : t("nav.moveHint")}
        </p>
      </div>
    </>
  );
}

/** A library's row: its link, and the "…" that holds what moves it without a pointer. */
function LibraryRow(props: {
  readonly library: LibraryBody;
  readonly moving: LibraryOrderMoving;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { library, moving, isCurrent } = props;
  const isMoved = moving.movedId === library.id;
  const linkClass = ["navigation__row", "libraries-list__link"];
  if (isCurrent) {
    linkClass.push("navigation__row--current");
  }
  return (
    <li
      className={
        isMoved ? "libraries-list__row libraries-list__row--moving" : "libraries-list__row"
      }
      {...{ [libraryRowAttribute]: library.id }}
    >
      <Link
        to={{ screen: "browse", library: library.id }}
        className={linkClass.join(" ")}
        isCurrent={isCurrent}
      >
        <LibraryKindGlyph kind={library.kind} className="navigation__icon" />
        <span className="navigation__row-name">{library.name}</span>
        <span className="libraries-list__count">{library.titleCount}</span>
      </Link>
      <MoreActions
        actions={useRowActions(library.id, moving)}
        label={t("nav.libraryActions", { name: library.name })}
        className={rowMoreClass}
      />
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
