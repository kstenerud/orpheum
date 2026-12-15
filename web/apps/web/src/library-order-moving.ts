// SPDX-License-Identifier: MPL-2.0

/**
 * The person's order of their libraries as the navigation draws it while they change it (D722 §5):
 * the server's answer, a move under way over it, and a change dropped but not yet answered. A move
 * is shown at once and written when dropped; a write the server refuses puts the library back and
 * says why. The moves themselves are library-move.ts's; what drives them (a pointer, the keys) is
 * library-order-input.ts's, on Your libraries (your-libraries.tsx).
 */

import { createContext, useCallback, useRef, useState, type Context } from "react";

import {
  hasMoved,
  isSameOrder,
  orderOfReached,
  takeLibrary,
  type LibraryMove,
} from "./library-move.ts";
import { putMyPreferences } from "./my-preferences.ts";
import type { LibraryOrder } from "./navigation-places.ts";
import { useServices } from "./services.ts";

/** What moves a library: a pointer carrying it, or the keys stepping it. */
type MovedBy = "pointer" | "keys";

/** A change dropped and being written: the order it makes, and the server's answer it was made over. */
interface OrderWritten {
  readonly order: LibraryOrder;
  readonly over: LibraryOrder;
}

/** A library taken to be moved: its move, and what moves it. */
interface LibraryTaken {
  readonly move: LibraryMove;
  readonly by: MovedBy;
}

/** The order as drawn now, the move under way in it, and its changing. */
export interface LibraryOrderMoving {
  /** The order to draw: the move's, else a dropped change's, else the server's. */
  readonly order: LibraryOrder;
  /** The library being moved, where one is. */
  readonly movedId: number | undefined;
  /** What moves it, where one is moved. */
  readonly movedBy: MovedBy | undefined;
  /** What refused the last write, undefined where nothing did. */
  readonly refusal: unknown;
  readonly take: (libraryId: number, by: MovedBy) => void;
  /** Moves the library taken to where `to` puts it; nothing where none is taken. */
  readonly moveTo: (to: (move: LibraryMove) => LibraryMove) => void;
  /** Drops the library taken where it is, and writes the order if that changed it. */
  readonly drop: () => void;
  /** Puts the library taken back where it was taken from. */
  readonly cancel: () => void;
  /** Writes the order `to` makes of the one drawn: a named action's, with no move between. */
  readonly change: (to: (order: LibraryOrder) => LibraryOrder) => void;
}

/**
 * The shell's one order and its changing (app-shell.tsx): the navigation draws from it and Your
 * libraries changes it, so the rail follows a move at once. Undefined outside a shell.
 */
export const LibraryOrderMovingContext: Context<LibraryOrderMoving | undefined> = createContext<
  LibraryOrderMoving | undefined
>(undefined);

/**
 * The order to draw with no move under way, over the server's answer `answered`, and the writing of
 * a change to it: the change is drawn at once and stands until the server's answer changes, and a
 * write the server refuses takes it back and keeps why.
 */
function useOrderWritten(
  answered: LibraryOrder,
  write: (order: LibraryOrder) => Promise<void>,
): {
  readonly drawn: LibraryOrder;
  readonly refusal: unknown;
  readonly keep: (order: LibraryOrder) => void;
} {
  const [written, setWritten] = useState<OrderWritten | undefined>(undefined);
  const [refusal, setRefusal] = useState<unknown>(undefined);
  // A dropped change stands until the server's answer changes: that answer then carries it, and
  // the change is forgotten, so an answer that later comes back to the old order is drawn as it is.
  const isStanding = written !== undefined && isSameOrder(written.over, answered);
  if (written !== undefined && !isStanding) {
    setWritten(undefined);
  }
  const drawn = isStanding ? written.order : answered;
  const keep = (order: LibraryOrder): void => {
    if (isSameOrder(order, drawn)) {
      return;
    }
    const change = { order, over: answered };
    setWritten(change);
    setRefusal(undefined);
    write(order).catch((cause: unknown) => {
      setWritten((now) => (now === change ? undefined : now));
      setRefusal(cause);
    });
  };
  return { drawn, refusal, keep };
}

/**
 * The order of the libraries reachedIds, from the server's answer serverOrder, and its changing,
 * each change written by write, which fails with why the server refused it.
 */
export function useLibraryOrderMoving(
  serverOrder: LibraryOrder | undefined,
  reachedIds: readonly number[],
  write: (order: LibraryOrder) => Promise<void>,
): LibraryOrderMoving {
  const { drawn, refusal, keep } = useOrderWritten(orderOfReached(serverOrder, reachedIds), write);
  const [taken, setTaken] = useState<LibraryTaken | undefined>(undefined);
  // The move as its last change left it, for a change or a drop in the same event as the one before.
  const takenRef = useRef<LibraryTaken | undefined>(undefined);
  const setMove = (next: LibraryTaken | undefined): void => {
    takenRef.current = next;
    setTaken(next);
  };
  return {
    order: taken?.move.order ?? drawn,
    movedId: taken?.move.libraryId,
    movedBy: taken?.by,
    refusal,
    take: (libraryId, by) => {
      const move = takeLibrary(drawn, libraryId);
      setMove(move === undefined ? undefined : { move, by });
    },
    moveTo: (to) => {
      const now = takenRef.current;
      if (now !== undefined) {
        setMove({ move: to(now.move), by: now.by });
      }
    },
    drop: () => {
      const now = takenRef.current;
      setMove(undefined);
      if (now !== undefined && hasMoved(now.move)) {
        keep(now.move.order);
      }
    },
    cancel: () => {
      setMove(undefined);
    },
    change: (to) => {
      keep(to(drawn));
    },
  };
}

/**
 * The write of the person's order (PUT /me/preferences, D722 §4), who is signed in read again after
 * it by readMeAgain, so the answer carries the order written.
 */
export function useLibraryOrderWrite(
  readMeAgain: () => void,
): (order: LibraryOrder) => Promise<void> {
  const { api } = useServices();
  return useCallback(
    async (order) => {
      const { libraryIds, favoriteCount } = order;
      await putMyPreferences(api, { libraryOrder: { libraryIds: [...libraryIds], favoriteCount } });
      readMeAgain();
    },
    [api, readMeAgain],
  );
}
