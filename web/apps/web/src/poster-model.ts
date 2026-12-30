// SPDX-License-Identifier: MPL-2.0

/** What poster.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

/**
 * Whether an item of kind with this poster shows its 16:9 picture alone in the poster's place, with
 * no "No poster" card: an other video with no poster, wherever it is drawn, the place deciding only
 * its centring and size. A film or series with none shows the "No poster" card with its still in it
 * (Poster). The owner, 2026-11-16: *"If it's type other, it displays only the screenshot if there's
 * no poster"* (D496).
 */
export function isPictureAlone<
  Item extends { readonly kind: string; readonly posterSha256?: string | undefined },
>(item: Item): item is Item & { readonly kind: "other" } {
  return item.kind === "other" && item.posterSha256 === undefined;
}
