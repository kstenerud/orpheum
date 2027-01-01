// SPDX-License-Identifier: MPL-2.0

/**
 * Where focus goes in the file picker (file-picker.tsx; file-picker.md §3.2), and its keys: the row
 * a move arrives on, the arrows that leave the list for ‹, the main button and the path field, the
 * keys that move within the list, and whether leaving the path field is a press that acts at once.
 */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type RefObject,
} from "react";

import type { PickerMoves } from "./file-picker-model.ts";
import type { PickerRows } from "./file-picker-rows.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import type { Command } from "./input-buttons.ts";
import { layoutNow } from "./layout-decision.ts";
import { useCommandAnswered } from "./input-told.ts";
import { useLatest } from "./latest.ts";

/** The parts focus goes to, by their classes, which the view draws. */
const rowSelector = ".file-picker__row";
/** ‹, an icon button (a button by role), where it can go up. */
const upSelector = '.file-picker__up [role="button"]:not([aria-disabled])';
const pathSelector = ".file-picker__path";
/** The main button where it can be pressed: drawn disabled where there is no place to use (D883). */
const useSelector = ".file-picker__use:not(:disabled)";
const cancelSelector = ".file-picker__cancel";

/** The attribute marking a press that acts at once, never swallowed by the path field's leaving. */
const actsAtOnceAttribute = "data-acts-at-once";

/** Marks a control whose press acts at once (§3.3): Cancel, ‹, a row, a suggestion. */
export const actsAtOnceMark: { readonly [actsAtOnceAttribute]: "" } = {
  [actsAtOnceAttribute]: "",
};

/** Whether element is a text field, where a key is the person's typing. */
function isTextField(element: Element | null): boolean {
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
}

/** Whether focus is in the picker at root, in its dialog, or nowhere, so a move may take it. */
function isFocusOurs(root: HTMLElement): boolean {
  const focused = document.activeElement;
  const around = root.closest("dialog") ?? root;
  return (
    focused === null ||
    focused === document.body ||
    !focused.isConnected ||
    around.contains(focused)
  );
}

/**
 * Where focus arrives after a move (§3.2): on the row it came out of, else the first row, else the
 * state's own button, else ‹, else Cancel; never on nothing.
 */
function arrivalIn(root: HTMLElement, cameFrom: string | undefined): HTMLElement | null {
  const rows = [...root.querySelectorAll<HTMLElement>(rowSelector)];
  return (
    rows.find((row) => row.dataset["rowKey"] === cameFrom) ??
    rows[0] ??
    root.querySelector<HTMLElement>(".file-picker__shown button") ??
    root.querySelector<HTMLElement>(upSelector) ??
    root.querySelector<HTMLElement>(cancelSelector)
  );
}

/**
 * Focuses the arrival each time what is shown changes (shownKey), where focus is the picker's and not
 * in its path field: the person typing there keeps it.
 */
export function usePickerArrival(
  rootRef: RefObject<HTMLElement | null>,
  shownKey: string,
  cameFrom: string | undefined,
): void {
  const cameFromRef = useLatest(cameFrom);
  useEffect(() => {
    const root = rootRef.current;
    if (root !== null && isFocusOurs(root) && !isTextField(document.activeElement)) {
      focusWithTheBrowsersRing(arrivalIn(root, cameFromRef.current));
    }
  }, [rootRef, shownKey, cameFromRef]);
}

/**
 * Gives focus back to the main button as the page's asking ends, where it was lost: the picker's
 * buttons are disabled while the page asks, and a disabled button drops focus (§3.2, "after a
 * cancelled question, on the button").
 */
export function useFocusAfterBusy(rootRef: RefObject<HTMLElement | null>, isBusy: boolean): void {
  const wasBusyRef = useRef(isBusy);
  useEffect(() => {
    const root = rootRef.current;
    const wasBusy = wasBusyRef.current;
    wasBusyRef.current = isBusy;
    const focused = document.activeElement;
    const isLost = focused === null || focused === document.body || !focused.isConnected;
    if (wasBusy && !isBusy && root !== null && isLost) {
      focusWithTheBrowsersRing(
        root.querySelector<HTMLElement>(useSelector) ?? arrivalIn(root, undefined),
      );
    }
  }, [rootRef, isBusy]);
}

/** A row of the list, as the reducer gives it. */
type PickerRow = PickerRows["rows"][number];

/**
 * What pressing a row does (§3.1): a machine, a folder or a machine's folder opens; a file is marked,
 * and on a television OK goes on to the main button, drawn once the file is marked. The second press
 * of a double click opens nothing more: a folder opens at the first, so the second would open the
 * folder under the pointer one level further.
 */
export function useRowPressed(
  rootRef: RefObject<HTMLElement | null>,
  moves: Pick<PickerMoves, "openMachine" | "go" | "mark">,
): (row: PickerRow, event: MouseEvent) => void {
  const [mainWanted, setMainWanted] = useState(0);
  useEffect(() => {
    if (mainWanted > 0) {
      focusWithTheBrowsersRing(rootRef.current?.querySelector<HTMLElement>(useSelector) ?? null);
    }
  }, [rootRef, mainWanted]);
  return (row, event) => {
    if (event.detail > 1) {
      return;
    }
    switch (row.kind) {
      case "machine":
        moves.openMachine(row.hostName);
        return;
      case "root":
      case "folder":
        moves.go(row.place);
        return;
      case "file":
        moves.mark(row.name);
        if (layoutNow().form === "television") {
          setMainWanted((count) => count + 1);
        }
    }
  };
}

/** The picker's part a command from a row goes to: ‹ on Left, the buttons on Right, the path on Up. */
function partFor(root: HTMLElement, command: Command, row: Element): HTMLElement | null {
  if (command === "left") {
    return root.querySelector<HTMLElement>(upSelector);
  }
  if (command === "right") {
    return (
      root.querySelector<HTMLElement>(useSelector) ??
      root.querySelector<HTMLElement>(cancelSelector)
    );
  }
  return command === "up" && root.querySelector(rowSelector) === row
    ? root.querySelector<HTMLElement>(pathSelector)
    : null;
}

/**
 * The arrows that leave the list (§3.2): Left from any row to ‹, Right to the main button, Up from the
 * first row to the path field; any other the input layer's. Answered at the picker's root, drawn from
 * its opening, for a command offered at a row: the list is drawn only once it has a row, and a watch
 * on it, bound as the picker opened, heard nothing.
 */
export function useListCommands(rootRef: RefObject<HTMLElement | null>): void {
  const targetOf = (command: Command, event: Event): HTMLElement | null => {
    const root = rootRef.current;
    const row = event.target instanceof Element ? event.target.closest(rowSelector) : null;
    return root === null || row === null ? null : partFor(root, command, row);
  };
  const targetRef = useRef<HTMLElement | null>(null);
  useCommandAnswered(
    rootRef,
    (command, event) => {
      targetRef.current = targetOf(command, event);
      return targetRef.current !== null;
    },
    () => {
      focusWithTheBrowsersRing(targetRef.current);
    },
  );
}

/** How long the letters typed on the list count as one name begun (§3.2, "a name's first letters"). */
const typeAheadMilliseconds = 700;

/** The row a key moves to from the row at index among rows, a page being perPage rows. */
function rowAfter(
  key: string,
  at: { readonly index: number; readonly perPage: number; readonly count: number },
): number | undefined {
  switch (key) {
    case "Home":
      return 0;
    case "End":
      return at.count - 1;
    case "PageDown":
      return Math.min(at.count - 1, at.index + at.perPage);
    case "PageUp":
      return Math.max(0, at.index - at.perPage);
    default:
      return undefined;
  }
}

/** The first row after the one at index whose name begins with begun, from the top again. */
function rowBegun(rows: readonly HTMLElement[], index: number, begun: string): number | undefined {
  const folded = begun.toLocaleLowerCase();
  const order = [...rows.slice(index + 1), ...rows.slice(0, index + 1)];
  const found = order.find((row) =>
    (row.getAttribute("aria-label") ?? "").toLocaleLowerCase().startsWith(folded),
  );
  return found === undefined ? undefined : rows.indexOf(found);
}

/** Whether a key is a letter or digit typed alone, no modifier with it. */
function isLetter(event: KeyboardEvent): boolean {
  return (
    event.key.length === 1 &&
    /\p{L}|\p{N}/u.test(event.key) &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  );
}

/**
 * The picker's own keys: `/` and Ctrl+L to the path field, while focus is in the picker and not in a
 * text field; on a row, Home, End, Page Up and Down, and a name's first letters (§3.2).
 */
export function usePickerKeys(rootRef: RefObject<HTMLElement | null>): void {
  const begunRef = useRef({ text: "", at: 0 });
  useEffect(() => {
    const root = rootRef.current;
    if (root === null) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || isTextField(document.activeElement)) {
        return;
      }
      if (event.key === "/" || (event.ctrlKey && event.key.toLowerCase() === "l")) {
        event.preventDefault();
        const path = root.querySelector<HTMLInputElement>(pathSelector);
        focusWithTheBrowsersRing(path);
        path?.select();
        return;
      }
      begunRef.current = moveInList(root, event, begunRef.current);
    };
    root.addEventListener("keydown", onKey);
    return () => {
      root.removeEventListener("keydown", onKey);
    };
  }, [rootRef]);
}

/** The letters typed on the list so far, and when the last was. */
interface Begun {
  readonly text: string;
  readonly at: number;
}

/** How many rows the list shows at once, ten where it can't yet be measured. */
function rowsPerPage(rows: readonly HTMLElement[]): number {
  const height = rows[0]?.offsetHeight ?? 0;
  const list = rows[0]?.closest<HTMLElement>(".file-picker__list");
  return height > 0 && list ? Math.max(1, Math.floor(list.clientHeight / height)) : 10;
}

/**
 * A key on a row moving among the rows: see usePickerKeys. Returns the letters typed so far, begun
 * with this key's where it is a letter.
 */
function moveInList(root: HTMLElement, event: KeyboardEvent, begun: Begun): Begun {
  const rows = [...root.querySelectorAll<HTMLElement>(rowSelector)];
  const index = rows.findIndex((row) => row === document.activeElement);
  if (index < 0) {
    return begun;
  }
  let next = rowAfter(event.key, { index, perPage: rowsPerPage(rows), count: rows.length });
  let typed = begun;
  if (next === undefined && isLetter(event)) {
    const now = Date.now();
    const text = now - begun.at < typeAheadMilliseconds ? begun.text + event.key : event.key;
    typed = { text, at: now };
    next = rowBegun(rows, text.length > 1 ? index - 1 : index, text);
  }
  const row = next === undefined ? undefined : rows[next];
  if (row !== undefined) {
    event.preventDefault();
    focusWithTheBrowsersRing(row);
  }
  return typed;
}

/**
 * Judges the path field's leaving (§3.3): a press that acts at once (actsAtOnceMark) is never
 * swallowed by it. Judged by what the last pointer press was on, else by where focus goes: Safari moves
 * no focus to a pressed button (idiosyncrasies.md), so its leaving has no relatedTarget; never by a
 * timer. Returns whether a leaving is such a press.
 */
export function useLeavingJudged(
  rootRef: RefObject<HTMLElement | null>,
): (event: FocusEvent) => boolean {
  const pressedRef = useRef<Element | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (root === null) {
      return undefined;
    }
    const onPress = (event: PointerEvent): void => {
      pressedRef.current = event.target instanceof Element ? event.target : null;
    };
    const onKey = (): void => {
      pressedRef.current = null;
    };
    root.addEventListener("pointerdown", onPress, true);
    root.addEventListener("keydown", onKey, true);
    return () => {
      root.removeEventListener("pointerdown", onPress, true);
      root.removeEventListener("keydown", onKey, true);
    };
  }, [rootRef]);
  return (event) => {
    const pressed = pressedRef.current;
    const goes = event.relatedTarget instanceof Element ? event.relatedTarget : null;
    const judged = pressed !== null && pressed !== event.target ? pressed : goes;
    return (judged?.closest(`[${actsAtOnceAttribute}]`) ?? null) !== null;
  };
}

/** Shows the path field's end while it is not edited (§3.1): the folder's name matters most. */
export function usePathEndShown(
  pathRef: RefObject<HTMLInputElement | null>,
  text: string,
  isEdited: boolean,
): void {
  useLayoutEffect(() => {
    const path = pathRef.current;
    if (path !== null && !isEdited) {
      path.scrollLeft = path.scrollWidth;
    }
  }, [pathRef, text, isEdited]);
}

/** The search text, in the path field's place while search is on, and the magnifier (§6). */
const searchSelector = ".file-picker__search";
const searchToggleSelector = '.file-picker__search-toggle [role="button"]';

/** Whether focus is on nothing, as when what held it was taken away. */
function isFocusLost(): boolean {
  const focused = document.activeElement;
  return focused === null || focused === document.body || !focused.isConnected;
}

/**
 * Where focus goes as search turns on and off (§2, §6): turned on, to the search text, selected, so
 * the last text is typed over; turned off where focus went with the search, as Escape and Back take
 * it, to the magnifier. Returns a call that puts focus on the first result once the render it asks
 * for is drawn, and where there is none, leaves it in the text, selected.
 */
export function useSearchFocus(rootRef: RefObject<HTMLElement | null>, isOn: boolean): () => void {
  const wasOnRef = useRef(isOn);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const wasOn = wasOnRef.current;
    wasOnRef.current = isOn;
    if (root === null || wasOn === isOn) {
      return;
    }
    if (isOn) {
      const field = root.querySelector<HTMLInputElement>(searchSelector);
      focusWithTheBrowsersRing(field);
      field?.select();
    } else if (isFocusLost()) {
      focusWithTheBrowsersRing(root.querySelector<HTMLElement>(searchToggleSelector));
    }
  }, [rootRef, isOn]);
  const [firstWanted, setFirstWanted] = useState(0);
  useEffect(() => {
    const root = rootRef.current;
    if (firstWanted === 0 || root === null) {
      return;
    }
    const first = root.querySelector<HTMLElement>(rowSelector);
    if (first === null) {
      root.querySelector<HTMLInputElement>(searchSelector)?.select();
    } else {
      focusWithTheBrowsersRing(first);
    }
  }, [rootRef, firstWanted]);
  return () => {
    setFirstWanted((count) => count + 1);
  };
}

/**
 * A call that puts focus on the path field once the render it asks for is drawn: after the
 * requestor's OK, whose dialog has to be gone first (D883 §4).
 */
export function usePathFocusAfterOk(pathRef: RefObject<HTMLInputElement | null>): () => void {
  const [okCount, setOkCount] = useState(0);
  useEffect(() => {
    if (okCount > 0) {
      focusWithTheBrowsersRing(pathRef.current);
    }
  }, [okCount, pathRef]);
  return () => {
    setOkCount((count) => count + 1);
  };
}
