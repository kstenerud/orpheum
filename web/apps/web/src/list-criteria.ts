// SPDX-License-Identifier: MPL-2.0

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { useLatest } from "./latest.ts";
import {
  clearedCriteria,
  criteriaKey,
  type ChipsKind,
  type Genre,
  type ListCriteria,
} from "./list-filters.ts";

/**
 * A list's criteria as its Sort and filter pop-up (listing-tools.tsx) changes them: shown at once,
 * kept in the address as the pop-up closes, and asked of the server once typing rests (D417).
 */

/** A list's criteria as its page shows them while its pop-up is open, and how they change. */
export interface ShownCriteria {
  /** The criteria the pop-up shows: those it has changed while open, else the address's. */
  readonly shown: ListCriteria;
  /**
   * The criteria the list is asked for: those shown, but a text still being typed, which is asked for
   * once typing rests or the pop-up closes (useRestedText).
   */
  readonly listed: ListCriteria;
  readonly change: (next: ListCriteria) => void;
  /** Told as the pop-up opens and closes (PopoverButton's onOpenChange). */
  readonly onOpenChange: (isOpen: boolean) => void;
  /** The kind whose genres the chips offer; undefined for a list with no chips. */
  readonly chipsKind: ChipsKind | undefined;
  /**
   * The chips' genres, as the list's first page last named them (D480 §1): none until one answers,
   * and none another scope's (useHeldGenres).
   */
  readonly genres: readonly Genre[];
  /**
   * Told the genres a first page of the list names, asked for with GET /items' genres, so the chips
   * read none of their own (D480 §1).
   */
  readonly onGenres: (genres: readonly Genre[]) => void;
}

/**
 * A list's criteria (ListCriteria), each change shown at once (D417; the UI audit's Q5: a setting
 * applies at once, no Apply), and kept in the address, written by write, so Back from a title opened
 * from the list returns to it as it was (the owner, 2026-11-02). Written as the pop-up closes, not at
 * each change: a step of the history while it is open lets go the entry it holds over the page, so a
 * television's Back, which is the browser's (D367 §10), would leave the page in place of closing it
 * (navigation.ts's whenNoneLaid). What it changed is shown until the address has it.
 */
export function useListCriteria(
  fromAddress: ListCriteria,
  /**
   * The chips' kind, none for a list with no chips, and whose genres they offer (useHeldGenres): the
   * kind's, or on one library's page the library's scope.
   */
  chips: { readonly kind: ChipsKind | undefined; readonly scope?: string },
  write: (criteria: ListCriteria) => void,
): ShownCriteria {
  const { kind: chipsKind, scope: chipsScope = chipsKind } = chips;
  const [held, setHeld] = useState<ListCriteria | undefined>(undefined);
  const [isOpen, setIsOpen] = useState(false);
  const heldRef = useRef<ListCriteria | undefined>(undefined);
  const isOpenRef = useRef(false);
  const addressKey = criteriaKey(fromAddress);
  const addressKeyRef = useLatest(addressKey);
  const writeRef = useLatest(write);
  // The address has what was held, or something else moved it: it is what the list shows again.
  useEffect(() => {
    if (!isOpenRef.current) {
      heldRef.current = undefined;
      setHeld(undefined);
    }
  }, [addressKey]);
  const change = useCallback(
    (next: ListCriteria) => {
      heldRef.current = next;
      setHeld(next);
      if (!isOpenRef.current) {
        writeRef.current(next);
      }
    },
    [writeRef],
  );
  const onOpenChange = useCallback(
    (isOpen: boolean) => {
      isOpenRef.current = isOpen;
      setIsOpen(isOpen);
      if (isOpen) {
        return;
      }
      const now = heldRef.current;
      if (now === undefined) {
        return;
      }
      if (criteriaKey(now) === addressKeyRef.current) {
        heldRef.current = undefined;
        setHeld(undefined);
        return;
      }
      writeRef.current(now);
    },
    [addressKeyRef, writeRef],
  );
  const shown = held ?? fromAddress;
  const listed = useRestedText(shown, isOpen);
  const { genres, onGenres } = useHeldGenres(chipsKind === undefined ? undefined : chipsScope);
  return { shown, listed, change, onOpenChange, chipsKind, genres, onGenres };
}

/**
 * The genres a list's chips offer, as its first page names them (D480 §1), held for the chips'
 * scope: their kind and, on one library's page, the library, whose genres are its own. Those told
 * for another scope, a list's answer arriving after the page moved on, are let go, so another kind's
 * or library's never show. A search or a chip changed keeps the scope: the genres held show until
 * the new first page names them again, the same, as they are the list's before its search and
 * filters, as GET /genres named them before (D480 §1).
 */
function useHeldGenres(scope: string | undefined): {
  readonly genres: readonly Genre[];
  readonly onGenres: (genres: readonly Genre[]) => void;
} {
  const [held, setHeld] = useState<{ readonly scope: string; readonly genres: readonly Genre[] }>();
  const scopeRef = useLatest(scope);
  const onGenres = useCallback(
    (genres: readonly Genre[]) => {
      if (scope !== undefined && scopeRef.current === scope) {
        setHeld({ scope, genres });
      }
    },
    [scope, scopeRef],
  );
  return {
    genres: held !== undefined && held.scope === scope ? held.genres : noGenres,
    onGenres,
  };
}

/** The genres of chips whose list has not yet named them. */
const noGenres: readonly Genre[] = [];

/**
 * How long typing in a list's Sort and filter rests before the list is asked for what is typed: each
 * letter of a word is not a request (as the grouped search's field waited, before D417 took it out).
 */
export const typingRestMs = 200;

/**
 * The criteria a list is asked for, of those shown: where only the text differs from those last
 * asked for, those until typing rests typingRestMs; any other change, a chip, the sort or Clear, at
 * once, the text with it. Closing the pop-up (isTyping false) sends the text at once too: the list
 * is asked again before an arrow pressed after Escape can reach it, so focus moved onto a poster is
 * not left on a list the narrowed one then replaces (focus would fall to the page, stranding a
 * remote's person; the 11-08 batch).
 */
function useRestedText(shown: ListCriteria, isTyping: boolean): ListCriteria {
  const [listed, setListed] = useState(shown);
  const shownRef = useLatest(shown);
  const shownKey = criteriaKey(shown);
  const isTextAlone =
    isTyping &&
    listed.query.trim() !== shown.query.trim() &&
    criteriaKey({ ...listed, query: shown.query }) === shownKey;
  useEffect(() => {
    const rest = setTimeout(
      () => {
        setListed(shownRef.current);
      },
      isTextAlone ? typingRestMs : 0,
    );
    return () => {
      clearTimeout(rest);
    };
  }, [shownKey, isTextAlone, shownRef]);
  return isTextAlone ? listed : shown;
}

/** Clear's press in the pop-up: every filter cleared (clearedCriteria), its sort kept. */
export function clearToTheField(
  criteria: Pick<ShownCriteria, "shown" | "change">,
  fieldRef: RefObject<HTMLInputElement | null>,
): void {
  const { shown, change } = criteria;
  change(clearedCriteria(shown));
  // Clear goes as it clears: focus to the field, the pop-up's first control.
  focusWithTheBrowsersRing(fieldRef.current);
}
