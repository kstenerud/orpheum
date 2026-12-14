// SPDX-License-Identifier: MPL-2.0

import type { LibraryOrder } from "./navigation-places.ts";

/*
 * A move of one library in a person's order of their libraries (D722 §5): taken, stepped or placed,
 * then dropped or cancelled. The order is one list split by a line, the favorites above it
 * (LibraryOrder), so a place in it is an index and a side of the line, and crossing the line is a
 * step of its own that changes which side the library is on and nothing else. Each function is a
 * plain one of what it is given: a pointer, a key and a named action all move through these, and
 * none works a place out for itself.
 */

/** A library being moved: the order it was taken from, and the order as it stands now. */
export interface LibraryMove {
  readonly libraryId: number;
  /** The order the library was taken from, which a cancel goes back to. */
  readonly takenFrom: LibraryOrder;
  /** The order with the library where the move has it now. */
  readonly order: LibraryOrder;
}

/** Which way a step goes: towards the list's top, or its foot. */
export type MoveStep = "up" | "down";

/** Takes libraryId out of order to move it; undefined where the order does not name it. */
export function takeLibrary(order: LibraryOrder, libraryId: number): LibraryMove | undefined {
  return order.libraryIds.includes(libraryId) ? { libraryId, takenFrom: order, order } : undefined;
}

/**
 * The move one step on. The last favorite stepped down, and the first library below the line
 * stepped up, cross the line and keep their index; any other trades places with its neighbour; the
 * first stepped up and the last stepped down stay.
 */
export function stepMove(move: LibraryMove, step: MoveStep): LibraryMove {
  const { libraryIds, favoriteCount } = move.order;
  const index = libraryIds.indexOf(move.libraryId);
  if (step === "up" && index === favoriteCount) {
    return { ...move, order: { libraryIds, favoriteCount: favoriteCount + 1 } };
  }
  if (step === "down" && index === favoriteCount - 1) {
    return { ...move, order: { libraryIds, favoriteCount: favoriteCount - 1 } };
  }
  const other = step === "up" ? index - 1 : index + 1;
  const neighbour = libraryIds[other];
  if (neighbour === undefined) {
    return move;
  }
  const traded = [...libraryIds];
  traded[index] = neighbour;
  traded[other] = move.libraryId;
  return { ...move, order: { libraryIds: traded, favoriteCount } };
}

/**
 * The move with its library at a place a pointer names: after `before` of the other libraries,
 * and, where that is just where the line is, on the side isAboveLine says. A count past either end
 * is the end.
 */
export function placeMove(move: LibraryMove, before: number, isAboveLine: boolean): LibraryMove {
  const { libraryIds, favoriteCount } = move.order;
  const wasFavorite = libraryIds.indexOf(move.libraryId) < favoriteCount;
  const others = libraryIds.filter((id) => id !== move.libraryId);
  const otherFavorites = favoriteCount - (wasFavorite ? 1 : 0);
  const index = Math.min(Math.max(0, before), others.length);
  const isFavorite = index < otherFavorites || (index === otherFavorites && isAboveLine);
  return {
    ...move,
    order: {
      libraryIds: [...others.slice(0, index), move.libraryId, ...others.slice(index)],
      favoriteCount: otherFavorites + (isFavorite ? 1 : 0),
    },
  };
}

/** Whether the move has changed anything: a library dropped where it was taken writes nothing. */
export function hasMoved(move: LibraryMove): boolean {
  return !isSameOrder(move.order, move.takenFrom);
}

/** Whether two orders name the same libraries in the same places, the line at the same one. */
export function isSameOrder(one: LibraryOrder, other: LibraryOrder): boolean {
  return (
    one.favoriteCount === other.favoriteCount &&
    one.libraryIds.length === other.libraryIds.length &&
    one.libraryIds.every((id, index) => id === other.libraryIds[index])
  );
}

/** Whether libraryId is a favorite in order. */
export function isFavorite(order: LibraryOrder, libraryId: number): boolean {
  const index = order.libraryIds.indexOf(libraryId);
  return index >= 0 && index < order.favoriteCount;
}

/** The order with libraryId one step on (stepMove): the named actions Move up and Move down. */
export function steppedOrder(order: LibraryOrder, libraryId: number, step: MoveStep): LibraryOrder {
  const move = takeLibrary(order, libraryId);
  return move === undefined ? order : stepMove(move, step).order;
}

/**
 * The order with libraryId on the line's other side, next to the line: a favorite becomes the first
 * below it, and any other the last favorite. The named actions Add to and Remove from favorites.
 */
export function favoriteToggledOrder(order: LibraryOrder, libraryId: number): LibraryOrder {
  const move = takeLibrary(order, libraryId);
  if (move === undefined) {
    return order;
  }
  const wasFavorite = isFavorite(order, libraryId);
  const otherFavorites = order.favoriteCount - (wasFavorite ? 1 : 0);
  return placeMove(move, otherFavorites, !wasFavorite).order;
}

/**
 * A person's order as the list draws and moves it: the libraries of order that are reached, in its
 * order, then any reached library it does not name, below the line. The server's answer names every
 * reached library (D722 §4); this holds while the two reads disagree for a moment, and for a person
 * whose answer carries no order.
 */
export function orderOfReached(
  order: LibraryOrder | undefined,
  reachedIds: readonly number[],
): LibraryOrder {
  const named = order?.libraryIds ?? [];
  const favorites = named.slice(0, Math.max(0, order?.favoriteCount ?? 0));
  const isReached = (id: number): boolean => reachedIds.includes(id);
  const kept = named.filter(isReached);
  return {
    libraryIds: [...kept, ...reachedIds.filter((id) => !named.includes(id))],
    favoriteCount: favorites.filter(isReached).length,
  };
}
