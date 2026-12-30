// SPDX-License-Identifier: MPL-2.0

import "./layout.css";

import type { JSX, ReactNode } from "react";

/**
 * A step of the space scale (tokens.css's --space-1 to --space-7), the only space a layout primitive
 * takes: a name, never a length, so tsc holds every gap to the scale (the 2026-10-05 architecture
 * research's R2).
 */
export type SpaceStep = "1" | "2" | "3" | "4" | "5" | "6" | "7";

/** How a Cluster's children line up across its row. */
export type ClusterAlign = "start" | "center" | "end" | "baseline";

/**
 * Where a Cluster's children sit along its row: together at its start (the default) or at its end,
 * or spread across it, the first at its start and the last at its end, the room left between them.
 */
export type ClusterJustify = "start" | "end" | "space-between";

/**
 * How a Stack's children line up across its column: each as wide as the column (the default), or
 * each at its own width at the column's start, centre or end.
 */
export type StackAlign = "stretch" | "start" | "center" | "end";

/**
 * The element a Stack is drawn as where its markup is not a plain `div`: a paragraph, a list, a
 * list's item, a header, or an `output` whose words are read out as they change. The Stack sets its column alone; the element keeps its own styles (a
 * list's markers and indent, a paragraph's margins).
 */
export type StackElement = "div" | "p" | "ul" | "ol" | "li" | "header" | "output";

/**
 * The element a Cluster is drawn as where its markup is not a plain `div`: a paragraph, a list's item
 * or a header. The Cluster sets its row alone; the element keeps its own styles (a paragraph's
 * margins).
 */
export type ClusterElement = "div" | "p" | "li" | "header";

/** Each step's class, written out whole, so a search for a stylesheet's class finds it. */
const spaceClass: Readonly<Record<SpaceStep, string>> = {
  "1": "layout-space-1",
  "2": "layout-space-2",
  "3": "layout-space-3",
  "4": "layout-space-4",
  "5": "layout-space-5",
  "6": "layout-space-6",
  "7": "layout-space-7",
};

/** Each alignment's class, written out whole. */
const alignClass: Readonly<Record<ClusterAlign, string>> = {
  start: "cluster--align-start",
  center: "cluster--align-center",
  end: "cluster--align-end",
  baseline: "cluster--align-baseline",
};

/** Each Cluster justification's class, written out whole; at the row's start, none. */
const justifyClass: Readonly<Record<ClusterJustify, string>> = {
  start: "",
  end: " cluster--justify-end",
  "space-between": " cluster--justify-space-between",
};

/** Each Stack alignment's class, written out whole; stretched, none. */
const stackAlignClass: Readonly<Record<StackAlign, string>> = {
  stretch: "",
  start: " stack--align-start",
  center: " stack--align-center",
  end: " stack--align-end",
};

/**
 * Its children in a column, the gap between them a step of the space scale, lined up across it by
 * align (each as wide as the column by default), drawn as element (a `div` by default). It lays out
 * its direct children alone, sets nothing inside them, and shrinks below its content where it is a
 * flex or grid item, so a screen never needs the overflow fix (R2). It answers to its container,
 * never the viewport.
 */
export function Stack(props: {
  readonly space: SpaceStep;
  readonly align?: StackAlign;
  readonly element?: StackElement;
  readonly children: ReactNode;
}): JSX.Element {
  const Element = props.element ?? "div";
  return <Element className={stackClassName(props.space, props.align)}>{props.children}</Element>;
}

/**
 * A Stack's classes, for a part that is a Stack on its own element (a Card of lines): its children in
 * a column, the gap between them space, lined up across it by align (stretched by default).
 */
export function stackClassName(space: SpaceStep, align: StackAlign = "stretch"): string {
  return `stack ${spaceClass[space]}${stackAlignClass[align]}`;
}

/**
 * Its children in a row that wraps where its container is too narrow for them, the gap between them,
 * across and down, a step of the space scale, lined up across the row by align (center by default)
 * and placed along it by justify (together at its start by default), drawn as element (a `div` by
 * default). Like Stack, it lays out its direct children alone and shrinks below its content (R2).
 */
export function Cluster(props: {
  readonly space: SpaceStep;
  readonly align?: ClusterAlign;
  readonly justify?: ClusterJustify;
  readonly element?: ClusterElement;
  readonly children: ReactNode;
}): JSX.Element {
  const Element = props.element ?? "div";
  const align = props.align ?? "center";
  const justify = justifyClass[props.justify ?? "start"];
  return (
    <Element className={`cluster ${alignClass[align]} ${spaceClass[props.space]}${justify}`}>
      {props.children}
    </Element>
  );
}
