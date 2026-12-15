// SPDX-License-Identifier: MPL-2.0

/**
 * The marks a library's row and the line between the favorites and the rest carry
 * (library-rows.tsx draws them), by which the list's input and the moving of a row
 * (libraries-list-input.ts, library-order-input.ts) find them: behaviour never imports a view.
 */

/** The attribute a library's row carries its library's id in. */
export const libraryRowAttribute = "data-library-id";

/** The class of the line between the favorites and the rest. */
export const lineClass = "libraries-list__line";

/** The class of a row's link to its library. */
export const rowLinkClass = "libraries-list__link";
