// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's behaviour (file-picker.tsx draws it; file-picker.md §3): where it is, from the
 * pure reducer (file-picker-state.ts), each listing it asks for asked of its machine and only the
 * latest drawn, the seconds a waking disk has taken, the path being typed and the folders that fit it,
 * and what the live region says. Every move is stamped with the time it was made, the reducer's `at`.
 */

import "./file-picker-words.ts";

import { useEffect, useReducer, useRef, useState, type FocusEvent } from "react";
import { useTranslation } from "react-i18next";

import {
  matchingNames,
  placeText,
  typedFolder,
  type HostFolders,
  type PickerPlace,
} from "./file-picker-path.ts";
import {
  pickerReducer,
  startPicker,
  type PickerAction,
  type PickerHost,
  type PickerState,
  openHostName,
} from "./file-picker-state.ts";
import { layoutNow } from "./layout-decision.ts";
import { useLatest } from "./latest.ts";
import { folderInside } from "./node-folders.ts";
import { problemText } from "./problem.ts";

/** How the picker opens, and what it tells the page that opened it. */
export interface PickerOpening {
  readonly hosts: readonly PickerHost[];
  readonly startAt?: PickerPlace | undefined;
  readonly isFileWanted: boolean;
  /** A folder listed: the page keeps it, so the picker opened again starts there (§2). */
  readonly onOpened?: ((place: PickerPlace) => void) | undefined;
}

/** The moves a person makes, each stamped as it is made. */
export interface PickerMoves {
  readonly openMachine: (hostName: string) => void;
  readonly go: (place: PickerPlace) => void;
  readonly up: () => void;
  /** A path typed, then Enter or Tab; with isToUse, Use, which uses it once open (D884 §4). */
  readonly typed: (text: string, isToUse?: boolean) => void;
  readonly mark: (name: string) => void;
  readonly showAll: () => void;
  /** The requestor's OK: its note goes, the picker where it was (D883). */
  readonly dismissNote: () => void;
}

/** The picker's state and its moves, its listings asked as it asks for them. */
export function usePicker(opening: PickerOpening): {
  readonly state: PickerState;
  readonly moves: PickerMoves;
} {
  const [state, dispatch] = useReducer(pickerReducer, opening, (start) =>
    startPicker({
      hosts: start.hosts,
      ...(start.startAt === undefined ? {} : { startAt: start.startAt }),
      isFileWanted: start.isFileWanted,
      at: Date.now(),
    }),
  );
  useHostsFollowed(opening.hosts, dispatch);
  useListingsAsked(state, opening.hosts, dispatch);
  useOpenedTold(state, opening.onOpened);
  return { state, moves: movesOf(dispatch) };
}

/** The moves, dispatched with the time each is made. */
function movesOf(dispatch: (action: PickerAction) => void): PickerMoves {
  return {
    openMachine: (hostName) => {
      dispatch({ kind: "openMachine", hostName, at: Date.now() });
    },
    go: (place) => {
      dispatch({ kind: "go", place, at: Date.now() });
    },
    up: () => {
      dispatch({ kind: "up", at: Date.now() });
    },
    typed: (text, isToUse) => {
      dispatch({ kind: "typed", text, ...(isToUse === true ? { isToUse } : {}), at: Date.now() });
    },
    mark: (name) => {
      dispatch({ kind: "mark", name });
    },
    showAll: () => {
      dispatch({ kind: "showAll" });
    },
    dismissNote: () => {
      dispatch({ kind: "dismissNote" });
    },
  };
}

/** What the picker knows of the machines without asking them, as one text to compare. */
function hostsKey(hosts: readonly HostFolders[]): string {
  return JSON.stringify(
    hosts.map((host) => [host.name, host.isAnswering, host.roots.map((r) => [r.path, r.problem])]),
  );
}

/**
 * Tells the reducer when the machines change: one that stops answering while open, one that comes
 * back (§3.4). A page passes new hosts at each render, so only what they say is compared.
 */
function useHostsFollowed(
  hosts: readonly PickerHost[],
  dispatch: (action: PickerAction) => void,
): void {
  const key = hostsKey(hosts);
  const hostsRef = useLatest(hosts);
  const toldRef = useRef(key);
  useEffect(() => {
    if (toldRef.current !== key) {
      toldRef.current = key;
      dispatch({ kind: "hostsChanged", hosts: hostsRef.current, at: Date.now() });
    }
  }, [key, hostsRef, dispatch]);
}

/**
 * Asks the machine for the listing the reducer is asking for, each time it asks anew; the ask of an
 * older move is aborted, and its answer, were one to come, the reducer drops by its number.
 */
function useListingsAsked(
  state: PickerState,
  hosts: readonly PickerHost[],
  dispatch: (action: PickerAction) => void,
): void {
  const { t } = useTranslation();
  const hostsRef = useLatest(hosts);
  const { asking } = state;
  useEffect(() => {
    const host = hostsRef.current.find((each) => each.name === asking?.place.hostName);
    if (asking === undefined || host === undefined) {
      return undefined;
    }
    const controller = new AbortController();
    host.list(asking.place.path, controller.signal).then(
      (listing) => {
        dispatch({ kind: "listed", seq: asking.seq, listing, at: Date.now() });
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) {
          dispatch({
            kind: "listFailed",
            seq: asking.seq,
            failure: problemText(t, cause),
            at: Date.now(),
          });
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, [asking, hostsRef, dispatch, t]);
}

/** Tells onOpened each folder listed. */
function useOpenedTold(
  state: PickerState,
  onOpened: ((place: PickerPlace) => void) | undefined,
): void {
  const onOpenedRef = useLatest(onOpened);
  const place = state.view.kind === "folder" ? state.view.place : undefined;
  const isListed = state.shown?.kind === "listed";
  useEffect(() => {
    if (place !== undefined && isListed) {
      onOpenedRef.current?.(place);
    }
  }, [place, isListed, onOpenedRef]);
}

/**
 * Where the picker is, as the path field writes it when it is not being edited (§8): the file marked,
 * where a file is wanted, so the box holds the path Use would give (D883).
 */
function shownPathText(state: PickerState): string {
  const isOneMachine = state.hosts.length === 1;
  const { view } = state;
  switch (view.kind) {
    case "machines":
      return "";
    case "roots":
      return isOneMachine ? "" : `${view.hostName}:`;
    case "folder": {
      const { hostName, path } = view.place;
      const { marked } = state;
      return state.isFileWanted && marked !== undefined
        ? placeText(hostName, folderInside(path, marked), isOneMachine)
        : placeText(hostName, path, isOneMachine);
    }
  }
}

/** How long a waking disk has been read, in whole seconds, from one second on (§3.4). */
export function useWaitingSeconds(state: PickerState): number | undefined {
  const since = state.shown?.kind === "asking" ? state.shown.since : undefined;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === undefined) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [since]);
  const seconds = since === undefined ? 0 : Math.floor((now - since) / 1000);
  return seconds >= 1 ? seconds : undefined;
}

/** How long a typed folder waits before its listing is asked for suggestions (§3.3). */
const suggestDelayMilliseconds = 150;

/** A folder suggested for what is typed: its name, and the text that opens it. */
export interface Suggestion {
  readonly name: string;
  readonly text: string;
}

/**
 * The folders that fit the path being typed (§3.3): from the last whole folder's listing, asked once
 * a `/` completes it, after 150 ms, the older ask aborted; above the machine's folders, the names
 * toward them. None on a television, nor while nothing is being typed.
 */
export function useSuggestions(
  draft: string | undefined,
  state: PickerState,
  hosts: readonly PickerHost[],
): readonly Suggestion[] {
  const typed =
    draft === undefined || layoutNow().form === "television"
      ? ({ kind: "none" } as const)
      : typedFolder(draft, state.hosts, openHostName(state.view));
  const place = typed.kind === "list" ? typed.place : undefined;
  const listed = useFolderNames(place, hosts);
  if (draft === undefined || typed.kind === "none") {
    return [];
  }
  const names = typed.kind === "names" ? typed.names : listed;
  const stem = draft.slice(0, draft.lastIndexOf("/") + 1);
  return matchingNames(typed.partial, names).map((name) => ({ name, text: `${stem}${name}` }));
}

/** The folders in the folder at place, asked after suggestDelayMilliseconds; none while asked. */
function useFolderNames(
  place: PickerPlace | undefined,
  hosts: readonly PickerHost[],
): readonly string[] {
  const hostsRef = useLatest(hosts);
  const key = place === undefined ? "" : `${place.hostName}\u0000${place.path}`;
  const [answer, setAnswer] = useState<{ readonly key: string; readonly names: string[] }>({
    key: "",
    names: [],
  });
  useEffect(() => {
    const [hostName = "", path = ""] = key.split("\u0000");
    const host = hostsRef.current.find((each) => each.name === hostName);
    if (key === "" || host === undefined) {
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      host.list(path, controller.signal).then(
        (listing) => {
          setAnswer({ key, names: [...listing.folders] });
        },
        () => undefined,
      );
    }, suggestDelayMilliseconds);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, hostsRef]);
  return answer.key === key ? answer.names : [];
}

/** The path field: what it shows, and the person's edits of it (§3.3). */
export interface PathDraft {
  /** What is being typed, none while the field shows where the picker is. */
  readonly draft: string | undefined;
  /** What the field shows: the draft, else where the picker is. */
  readonly text: string;
  readonly edit: (text: string) => void;
  /** What is typed and not yet opened, where it names another place than the open one (D884 §4). */
  readonly toOpen: string | undefined;
  /** Whether what was typed is being opened. */
  readonly isOpening: boolean;
  /** Enter: what is typed opened; an empty field shows where the picker is again. */
  readonly submit: () => void;
  /** Use: what is typed opened, and used once it is (D884 §4). */
  readonly openToUse: () => void;
  /** Tab: the field's leaving opens what is typed, wherever focus goes (D884 §4). */
  readonly tab: () => void;
  /**
   * The field left: what is typed opened, but where a press that acts at once left it, which clears
   * it itself, or nothing changed.
   */
  readonly leave: (event: FocusEvent) => void;
  /** Another move made: the field shows where the picker is again. */
  readonly clear: () => void;
}

/**
 * The path field's text and its edits. What is typed and opened stays until the opening settles: while
 * the requestor says what it answered, it stays under it, and OK puts the last valid path back (D883);
 * anything else shows where the picker went.
 */
export function usePathDraft(
  state: PickerState,
  moves: PickerMoves,
  isActingAtOnce: (event: FocusEvent) => boolean,
): PathDraft {
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [sent, setSent] = useState<string | undefined>(undefined);
  const tabbedRef = useRef(false);
  const shown = shownPathText(state);
  const isSettled = state.asking === undefined && state.note === undefined;
  /** What was typed and sent has opened and settled: the field shows where the picker went. */
  const isDone = sent !== undefined && isSettled && draft === sent;
  const typing = isDone ? undefined : draft;
  const isSent = typing !== undefined && typing === sent;
  const clear = (): void => {
    setDraft(undefined);
    setSent(undefined);
  };
  const open = (text: string, isToUse?: boolean): void => {
    if (text.trim() === "" || text === shown) {
      clear();
      return;
    }
    setSent(text);
    moves.typed(text, isToUse);
  };
  return {
    draft: typing,
    text: typing ?? shown,
    edit: (text) => {
      setSent(undefined);
      setDraft(text);
    },
    toOpen: isSent ? undefined : opensElsewhere(typing, shown),
    isOpening: isSent && state.asking !== undefined,
    submit: () => {
      open(typing ?? shown);
    },
    openToUse: () => {
      if (typing !== undefined) {
        open(typing, true);
      }
    },
    tab: () => {
      tabbedRef.current = true;
    },
    // Left by a press that acts at once, the draft stays until the press itself clears it: cleared
    // here, the suggestions it lists went before the press's click, and it landed on nothing.
    // A draft already sent is not sent again: its requestor takes focus from the field, and a second
    // sending would close the requestor and open it again, focus going back and forth.
    // Tab opens what is typed wherever focus goes, Cancel among them: a key acts on nothing at once.
    leave: (event) => {
      const isTabbed = tabbedRef.current;
      tabbedRef.current = false;
      if (typing !== undefined && typing !== sent && (isTabbed || !isActingAtOnce(event))) {
        open(typing);
      }
    },
    clear,
  };
}

/** typing, where it names a place other than the one shown, which opening it would move to. */
function opensElsewhere(typing: string | undefined, shown: string): string | undefined {
  return typing === undefined || typing.trim() === "" || typing === shown ? undefined : typing;
}

/** How seldom the live region says a count (§3.2): no oftener than every two seconds. */
const toldEveryMilliseconds = 2000;

/**
 * What the picker's polite live region says: an opened folder at once, once; a count that changes
 * as the person types, no oftener than every two seconds, the latest of them.
 */
export function useTold(opened: string | undefined, counted: string | undefined): string {
  const [told, setTold] = useState(opened ?? "");
  const [lastOpened, setLastOpened] = useState(opened);
  const lastRef = useRef(0);
  if (opened !== lastOpened) {
    setLastOpened(opened);
    if (opened !== undefined) {
      setTold(opened);
    }
  }
  useEffect(() => {
    if (counted === undefined) {
      return undefined;
    }
    const wait = Math.max(0, lastRef.current + toldEveryMilliseconds - Date.now());
    const timer = setTimeout(() => {
      lastRef.current = Date.now();
      setTold(counted);
    }, wait);
    return () => {
      clearTimeout(timer);
    };
  }, [counted]);
  return told;
}
