// SPDX-License-Identifier: MPL-2.0

import "./card.css";

import type { JSX, ReactNode } from "react";

import { stackClassName, type SpaceStep, type StackAlign } from "./layout.tsx";

/**
 * How far a Card's words sit from its edge: `compact`, a step of the space scale down and one along
 * (a folder on a library's page); `normal`, three down and four along (a job, a file with a
 * problem); `roomy`, four all round (a file in a title's File information).
 */
export type CardPadding = "compact" | "normal" | "roomy";

/** The element a Card is drawn as where its markup is not a plain `div`: a list's item. */
export type CardElement = "div" | "li";

/** Each padding's class, written out whole, so a search for a stylesheet's class finds it. */
const paddingClass: Readonly<Record<CardPadding, string>> = {
  compact: "card--compact",
  normal: "card--normal",
  roomy: "card--roomy",
};

/**
 * A card: a record drawn on the surface, its corners the card's radius, its words kept inside it
 * however long (a path with no break wraps anywhere), its padding a named step (the client audit's
 * §4.2, D895). Given space, its children are a column with that gap, lined up across it by align, as
 * a Stack's are; without, they flow as a block's. It takes no class from its user: a look one card
 * needs is a named option here, or the user's own element inside it.
 */
export function Card(props: {
  readonly padding: CardPadding;
  readonly element?: CardElement;
  readonly space?: SpaceStep;
  readonly align?: StackAlign;
  readonly children: ReactNode;
}): JSX.Element {
  const Element = props.element ?? "div";
  const column = props.space === undefined ? "" : ` ${stackClassName(props.space, props.align)}`;
  return (
    <Element className={`card ${paddingClass[props.padding]}${column}`}>{props.children}</Element>
  );
}
