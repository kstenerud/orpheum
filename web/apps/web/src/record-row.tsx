// SPDX-License-Identifier: MPL-2.0

import "./record-row.css";

import type { JSX, ReactNode } from "react";

/**
 * How a RecordRow is drawn: `card`, on the surface with the card's corners, its words wrapping
 * anywhere (a library in Libraries); `plain`, on the page itself (a device in Your devices).
 */
export type RecordRowLook = "card" | "plain";

/**
 * How a RecordRow's parts line up across it: `baseline`, by their text's (words and a link beside
 * them); `center`, by their middles (words beside a control).
 */
export type RecordRowAlign = "baseline" | "center";

/**
 * Each look's and alignment's class, written out whole, so a search for a stylesheet's class finds
 * it; the plain look is the row's own, with no class of its own.
 */
const lookClass: Readonly<Record<RecordRowLook, string>> = {
  card: " record-row--card",
  plain: "",
};
const alignClass: Readonly<Record<RecordRowAlign, string>> = {
  baseline: "record-row--align-baseline",
  center: "record-row--align-center",
};

/**
 * A record in a list, one row (the client audit's §4.2, D895): its title, its details after it and
 * its actions last, a step apart down and four along, wrapping onto lines of their own where the row
 * is narrow. It is drawn as a list's item, its parts its own children with no wrapper of its own
 * between, so a page's rule from its list down still reaches them. It takes no class from its user:
 * a look one row needs is a named option here, or the user's own element inside it.
 */
export function RecordRow(props: {
  readonly look: RecordRowLook;
  readonly align: RecordRowAlign;
  readonly title: ReactNode;
  /** What the record holds or how it stands, after its title. */
  readonly children?: ReactNode;
  /** What can be done to the record, last. */
  readonly actions?: ReactNode;
}): JSX.Element {
  return (
    <li className={`record-row${lookClass[props.look]} ${alignClass[props.align]}`}>
      {props.title}
      {props.children}
      {props.actions}
    </li>
  );
}
