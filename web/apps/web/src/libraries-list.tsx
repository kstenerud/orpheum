// SPDX-License-Identifier: MPL-2.0

import "./libraries-list.css";

import { useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useLibrariesListInput } from "./libraries-list-input.ts";
import type { LibraryBody } from "./libraries-reached.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { libraryRowAttribute, rowLinkClass } from "./library-row-marks.ts";
import { LibraryRowsInOrder } from "./library-rows.tsx";
import { Link } from "./link.tsx";
import type { LibraryOrder } from "./navigation-places.ts";

/** What the list of a person's libraries is told. */
export interface LibrariesListProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  /** The rail's Libraries, which opens the list and where focus returns as it closes. */
  readonly openerRef: RefObject<HTMLElement | null>;
  /** The libraries the person reaches, by name. */
  readonly libraries: readonly LibraryBody[];
  /** The person's order of them as drawn now. */
  readonly order: LibraryOrder;
  /** The library the person is in, where they are in one. */
  readonly currentLibraryId: number | undefined;
}

/**
 * The list of a person's libraries, opened beside the rail (D722 §5): every library a row of its
 * kind's icon and its name, no count of its titles (D723 §5), the favorites above a line and the
 * rest below it, the library the person is in marked. A choice goes to the library and closes the
 * list. Nothing in it changes the order: Edit at its head leads to Your libraries, where it is
 * changed (your-libraries.tsx; the owner, 2026-12-15: "Libraries shouldn't be editable from the
 * popup"). It is drawn once and hidden while closed, the content dimmed under it, and nothing
 * slides or fades (D722 §12).
 */
export function LibrariesList(props: LibrariesListProps): JSX.Element {
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);
  useLibrariesListInput({ list: listRef, opener: props.openerRef }, props);
  return (
    <>
      <div className="libraries-list__backdrop" hidden={!props.isOpen} />
      <div ref={listRef} className="libraries-list" hidden={!props.isOpen}>
        <div className="libraries-list__head">
          <h2 className="libraries-list__heading">{t("nav.libraries")}</h2>
          <Link
            to={{ screen: "your-libraries" }}
            className="libraries-list__edit"
            label={t("nav.editLibraries")}
          >
            {t("nav.edit")}
          </Link>
        </div>
        <LibraryRowsInOrder
          order={props.order}
          libraries={props.libraries}
          lineWords={t("nav.onlyInThisList")}
          row={(library) => (
            <LibraryRow
              key={library.id}
              library={library}
              isCurrent={library.id === props.currentLibraryId}
            />
          )}
        />
      </div>
    </>
  );
}

/** A library's row: its link. */
function LibraryRow(props: {
  readonly library: LibraryBody;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { library, isCurrent } = props;
  const linkClass = ["navigation__row", rowLinkClass];
  if (isCurrent) {
    linkClass.push("navigation__row--current");
  }
  return (
    <li className="libraries-list__row" {...{ [libraryRowAttribute]: library.id }}>
      <Link
        to={{ screen: "browse", library: library.id }}
        className={linkClass.join(" ")}
        isCurrent={isCurrent}
      >
        <LibraryKindGlyph kind={library.kind} className="navigation__icon" />
        <span className="navigation__row-name">{library.name}</span>
      </Link>
    </li>
  );
}
