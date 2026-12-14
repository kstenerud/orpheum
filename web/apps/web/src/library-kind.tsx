// SPDX-License-Identifier: MPL-2.0

/**
 * A library's kind, as the server names it, and the icon it is shown by (D722): a films' library
 * the strip of film, a series' the television, an other library's the video camera, the banner's
 * own places' drawings (icons.tsx). A kind this client does not know, as a later server may send,
 * is shown by the libraries' own icon, never by another kind's.
 */

import { createElement, type JSX } from "react";

import { FilmsIcon, LibrariesIcon, OtherVideosIcon, SeriesIcon } from "./icons.tsx";

/** An icon drawn at the size its className gives. */
export type LibraryKindIcon = (props: { readonly className: string }) => JSX.Element;

const kindIcons: ReadonlyMap<string, LibraryKindIcon> = new Map<string, LibraryKindIcon>([
  ["film", FilmsIcon],
  ["series", SeriesIcon],
  ["other", OtherVideosIcon],
]);

/** The icon of a library of kind: its kind's own, else the libraries' (a kind not known here). */
export function libraryKindIcon(kind: string): LibraryKindIcon {
  return kindIcons.get(kind) ?? LibrariesIcon;
}

/** A library's kind drawn as its icon (libraryKindIcon), at the size className gives. */
export function LibraryKindGlyph(props: {
  readonly kind: string;
  readonly className: string;
}): JSX.Element {
  return createElement(libraryKindIcon(props.kind), { className: props.className });
}
