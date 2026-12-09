// SPDX-License-Identifier: MPL-2.0

/**
 * The alphabet rail's state (alphabet-rail.tsx), with no page in it: its letters, those a list's
 * entries are under and where a letter lands among them, the letters a list says to its rail, and
 * the letter jump pressed.
 */

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Context,
} from "react";

import type { Page, Pages } from "./use-pages.ts";

/** A letter of the alphabet rail pressed, counted, so the same letter pressed again jumps again. */
export interface LetterJump {
  readonly letter: string;
  readonly count: number;
}

/** The letters of the alphabet rail, a list's names' first characters: digits and marks, then A to Z. */
export const railLetters: string[] = [
  "#",
  ...Array.from({ length: 26 }, (_, index) => String.fromCodePoint(0x41 + index)),
];

/** Stands a list's alphabet rail at a letter, # or A to Z, by the entry's letter the list says. */
export type StandRailAt = (letter: string | undefined) => void;

/**
 * Where a poster grid says its focused poster's letter: to the rail beside it (useRailStand), so Tab
 * or an arrow from the poster to the rail comes to its letter (the owner, 2026-11-11); nowhere by
 * default, a grid with no rail.
 */
export const RailStandContext: Context<StandRailAt> = createContext<StandRailAt>(() => undefined);

/**
 * The rail letters a list's entries are under, in the rail's order: only those some entry is under
 * (D349 §9), from the list itself, which comes whole with each entry's letter (D475), so its poll
 * keeps them; undefined while it is read. Films, Series and the Libraries page all take them this
 * one way.
 */
export function lettersOf(
  entries: readonly { readonly letter?: string | undefined }[] | undefined,
): readonly string[] | undefined {
  if (entries === undefined) {
    return undefined;
  }
  const under = new Set(entries.map((entry) => entry.letter));
  return railLetters.filter((letter) => under.has(letter));
}

/**
 * Where a jump to a letter lands among a list's entries by name, by the letter each is under: A to
 * Z, the first under the letter or one after it, # the first of all; Z to A, the first under the
 * letter or one before it, Z the first of all (D366 §4). -1 where none is.
 */
export function placeOfLetter(
  entries: readonly { readonly letter?: string | undefined }[],
  letter: string,
  isZToA: boolean,
): number {
  const pressed = railLetters.indexOf(letter);
  return entries.findIndex((entry) => {
    const under = railLetters.indexOf(entry.letter ?? "");
    return under >= 0 && (isZToA ? under <= pressed : under >= pressed);
  });
}

/** How a list says its rail letters to the page: the list it is, by its key, and its letters. */
export type SayLetters = (listKey: string, letters: readonly string[] | undefined) => void;

/**
 * Says a list's rail letters (lettersOf) to the rail beside it, as the list is read and as its poll
 * reads it again: the rail is the list's sibling, which holds them for it.
 */
export function useHeldLetters<T extends { readonly letter?: string | undefined }>(
  pages: Pages<T>,
  listKey: string,
  onLetters: SayLetters,
): void {
  const { held } = pages;
  useEffect(() => {
    if (held !== undefined) {
      onLetters(listKey, lettersOf(held));
    }
  }, [held, listKey, onLetters]);
}

/** The letters a list last said, with the list they are of. */
interface SaidLetters {
  readonly listKey: string;
  readonly letters: readonly string[] | undefined;
}

/**
 * The letters a list's rail shows, and a way for the list to say them (useHeldLetters): kept by the
 * page that holds both, the list and its rail being siblings. Until the list by listKey has said
 * them, they are worked out from the list the tab kept under that key (kept) as the page opened at
 * it, so a list drawn from the tab has its letters in its first frame, not one after; none for a
 * list not read yet. That list is state, read once for each key, since what the tab keeps changes
 * with no drawing (D650 §3). The same letters said again keep the ones shown.
 */
export function useRailLetters(
  listKey: string,
  kept: { get: (key: string) => readonly Page<RailEntry>[] | undefined },
): [readonly string[] | undefined, SayLetters] {
  const [said, setSaid] = useState<SaidLetters | undefined>(undefined);
  const onLetters = useCallback<SayLetters>((key, letters) => {
    setSaid((shown) =>
      shown?.listKey === key && shown.letters?.join() === letters?.join()
        ? shown
        : { listKey: key, letters },
    );
  }, []);
  const [opened, setOpened] = useState(() => ({ listKey, pages: kept.get(listKey) }));
  if (opened.listKey !== listKey) {
    setOpened(() => ({ listKey, pages: kept.get(listKey) }));
  }
  const saidNow = said?.listKey === listKey ? said : undefined;
  const keptPages = saidNow === undefined && opened.listKey === listKey ? opened.pages : undefined;
  const letters = useMemo(
    () => saidNow?.letters ?? lettersOf(keptPages?.flatMap((page) => page.items)),
    [saidNow, keptPages],
  );
  return [letters, onLetters];
}

/** What the rail reads of an entry: the letter it is under. */
interface RailEntry {
  readonly letter?: string | undefined;
}

/**
 * A letter jump counted again, for the same letter pressed twice in a row to jump again, and a way
 * to clear it: a list remounted by a sort change starts with none, not the last letter pressed in
 * another order.
 */
export function useLetterJumpState(): [
  LetterJump | undefined,
  (letter: string) => void,
  () => void,
] {
  const [jump, setJump] = useState<LetterJump | undefined>(undefined);
  const onLetter = useCallback((letter: string) => {
    setJump((last) => ({ letter, count: (last?.count ?? 0) + 1 }));
  }, []);
  const clear = useCallback(() => {
    setJump(undefined);
  }, []);
  return [jump, onLetter, clear];
}

/**
 * Clears a letter jump when key changes: a list remounted under another library, sort, text or chip
 * starts with none, not the last letter pressed in another one; shared by Films, Series and the
 * Libraries page alike.
 */
export function useResetJumpOnChange(key: string, clear: () => void): void {
  const lastKeyRef = useRef(key);
  useEffect(() => {
    if (lastKeyRef.current !== key) {
      lastKeyRef.current = key;
      clear();
    }
  }, [key, clear]);
}
