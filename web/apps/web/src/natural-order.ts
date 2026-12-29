// SPDX-License-Identifier: MPL-2.0

/**
 * The order names are shown in, wherever a person reads a list of folders or files: the file
 * browser's (D539 §1) and the file picker's (file-picker.md §2). A module of its own, so a pure one
 * (file-picker-state.ts) sorts as a view does without importing it.
 */

/** Names in natural order, ignoring case: "Season 2" before "Season 10" (D539 §1). */
const naturalCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** entries in natural order of their names (D539 §1), a copy. */
export function inNaturalOrder<T>(entries: readonly T[], nameOf: (entry: T) => string): T[] {
  return entries.toSorted((one, other) => naturalCollator.compare(nameOf(one), nameOf(other)));
}
