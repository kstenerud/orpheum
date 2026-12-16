// SPDX-License-Identifier: MPL-2.0

import "./libraries-list.css";

import type { JSX } from "react";

import type { LibraryBody } from "./libraries-reached.ts";
import { isFavorite } from "./library-move.ts";
import { lineClass } from "./library-row-marks.ts";
import type { LibraryOrder } from "./navigation-places.ts";

/**
 * A person's libraries in their order (D722 §5), the list's and Your libraries' alike: the
 * favorites, the line saying where the rest are not, then the rest, each drawn by row. A
 * library in the order the person no longer reaches is left out.
 */
export function LibraryRowsInOrder(props: {
  readonly order: LibraryOrder;
  readonly libraries: readonly LibraryBody[];
  readonly row: (library: LibraryBody) => JSX.Element;
  /** What the line says of the libraries under it. */
  readonly lineWords: string;
  /** What a line over the favorites says of them, where the page has one. */
  readonly favoritesLineWords?: string;
}): JSX.Element {
  const { order, row } = props;
  const rows = order.libraryIds.flatMap((id) => {
    const library = props.libraries.find((reached) => reached.id === id);
    return library === undefined ? [] : [library];
  });
  const favoriteCount = rows.filter((library) => isFavorite(order, library.id)).length;
  return (
    <ol className="libraries-list__rows">
      {/* One keyed run, the line in it: a row carried across the line stays the element it was,
          which a finger's touch keeps telling of its moves (idiosyncrasies.md, "A touch whose
          element left the page"). */}
      {[
        // Not the line's class: the order's input finds the one line by it.
        ...(props.favoritesLineWords === undefined
          ? []
          : [
              <li key="favorites-line" className="libraries-list__head-line">
                {props.favoritesLineWords}
              </li>,
            ]),
        ...rows.slice(0, favoriteCount).map(row),
        <li key="line" className={lineClass}>
          {props.lineWords}
        </li>,
        ...rows.slice(favoriteCount).map(row),
      ]}
    </ol>
  );
}
