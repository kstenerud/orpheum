// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's search (file-picker.md §6), pure: which folders a search text finds, in what
 * order, and how new finds join a list already drawn. The text never leaves the client: the server
 * gives folders' paths, and this matches them. Slice 9's backups match their files' names with it.
 */

import type { PickerPlace } from "./file-picker-path.ts";
import { inNaturalOrder } from "./natural-order.ts";

/** How many results are drawn; the count of the rest is said (§6). */
export const shownResultsMost = 50;

/** A search text read once: the text to match, normalised, and the machine it keeps to, if any. */
export interface SearchText {
  readonly text: string;
  readonly hostName?: string;
}

/**
 * Capitals and accents dropped and `\` read as `/`, so that "Écran\Vid" and "ecran/vid" are one
 * text (§6). Applied to the text and to each path alike.
 */
export function foldedForSearch(written: string): string {
  return written.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase().replaceAll("\\", "/");
}

/**
 * The text as typed, read: a machine's name and a colon keep it to that machine ("nas:vid"), where
 * hostNames names one; a trailing `/` is dropped. Fewer than two letters left is undefined: it lists
 * nothing (§6).
 */
export function readSearchText(
  typed: string,
  hostNames: readonly string[],
): SearchText | undefined {
  let text = foldedForSearch(typed.trim());
  let hostName: string | undefined;
  const colon = text.indexOf(":");
  if (colon > 0) {
    const named = hostNames.find((name) => foldedForSearch(name) === text.slice(0, colon));
    if (named !== undefined) {
      hostName = named;
      text = text.slice(colon + 1);
    }
  }
  while (text.endsWith("/")) {
    text = text.slice(0, -1);
  }
  if (text.replaceAll("/", "").length < 2) {
    return undefined;
  }
  return hostName === undefined ? { text } : { text, hostName };
}

/** How well a path matches: 0, 1 or 2, lower first; undefined does not match. */
type Rank = number;

/**
 * Whether the text ends inside the path's last name, and how well: 0 the path ends with it, 1 it
 * starts a name there, 2 otherwise. "edia/vid" finds /tank/media/video and nothing inside it (§6).
 */
export function rankOf(path: string, text: string): Rank | undefined {
  const folded = foldedForSearch(path);
  const lastName = folded.lastIndexOf("/") + 1;
  let best: Rank | undefined;
  for (let at = folded.indexOf(text); at !== -1; at = folded.indexOf(text, at + 1)) {
    const end = at + text.length;
    if (end === folded.length) {
      return 0;
    }
    if (end > lastName) {
      const rank = at === 0 || folded[at - 1] === "/" || text.startsWith("/") ? 1 : 2;
      best = Math.min(best ?? rank, rank);
    }
  }
  return best;
}

/**
 * The places among found that the text finds, in order: those ending exactly with it, then whole
 * names, then the shortest, then natural order (§6).
 */
export function matchedPlaces(found: readonly PickerPlace[], search: SearchText): PickerPlace[] {
  const ranked: { readonly place: PickerPlace; readonly rank: Rank }[] = [];
  for (const place of found) {
    const rank =
      search.hostName === undefined || place.hostName === search.hostName
        ? rankOf(place.path, search.text)
        : undefined;
    if (rank !== undefined) {
      ranked.push({ place, rank });
    }
  }
  // Natural order first, then a stable sort by rank and length, so natural order breaks their ties.
  return inNaturalOrder(ranked, ({ place }) => writtenPlace(place))
    .toSorted((one, other) =>
      one.rank === other.rank
        ? one.place.path.length - other.place.path.length
        : one.rank - other.rank,
    )
    .map(({ place }) => place);
}

/**
 * The results to draw once more is found: those drawn keep their rows, and the new finds go below
 * them in their own order, so that a row never moves under a finger (§6). A changed text orders
 * afresh, with drawn empty.
 */
export function withNewFinds(
  drawn: readonly PickerPlace[],
  matched: readonly PickerPlace[],
): PickerPlace[] {
  const isDrawn = new Set(drawn.map(writtenPlace));
  return [...drawn, ...matched.filter((place) => !isDrawn.has(writtenPlace(place)))];
}

/** A place as one key: machine and path. */
function writtenPlace(place: PickerPlace): string {
  return `${place.hostName}:${place.path}`;
}
