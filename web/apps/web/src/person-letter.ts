// SPDX-License-Identifier: MPL-2.0

/**
 * What a person's chip shows of their name: its first letter, a capital, one letter whatever the
 * font or the reader's magnification, the full name a press or a focus away (D757, amending D440 §2).
 * A letter is what a reader sees as one, an accent or a joined emoji with it.
 */
export function chipLetter(name: string): string {
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name.trim());
  const first = segments.containing(0)?.segment;
  return first === undefined ? "?" : first.toLocaleUpperCase();
}
