// SPDX-License-Identifier: MPL-2.0

/**
 * Text bounded by its characters, Unicode code points, as the core counts them (its
 * internal/platform/chars): the one way a page cuts text to a bound the core holds it to (rule 11).
 * A string's `length` and `slice` count UTF-16 units, two for a character outside the Basic
 * Multilingual Plane, and a cut by them can split one in half; the core counts each one character.
 * Both sides test against internal/platform/chars/testdata/characters.json (the owner, 2026-12-07:
 * "For text, restrict on characters not bytes").
 */

/** How many characters text holds, its code points. */
export function charactersIn(text: string): number {
  return Array.from(text).length;
}

/** Text's first most characters: text itself when it holds no more. */
export function firstCharacters(text: string, most: number): string {
  // A string's UTF-16 units are never fewer than its characters.
  if (text.length <= most) {
    return text;
  }
  return Array.from(text).slice(0, Math.max(0, most)).join("");
}

/** Text's last most characters: text itself when it holds no more. */
export function lastCharacters(text: string, most: number): string {
  if (text.length <= most) {
    return text;
  }
  return most <= 0 ? "" : Array.from(text).slice(-most).join("");
}
