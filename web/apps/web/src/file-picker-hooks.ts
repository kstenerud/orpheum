// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's behaviour put together for its view (file-picker.tsx): the model's state, moves,
 * path field, suggestions and live region (file-picker-model.ts), and the focus module's moves and
 * keys (file-picker-focus.ts), with the guard that keeps the picker open while the page asks.
 */

import "./file-picker-words.ts";

import type { TFunction } from "i18next";
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useFolderSearch, type FolderSearch } from "./file-picker-finding.ts";
import {
  useFocusAfterBusy,
  useLeavingJudged,
  useListCommands,
  usePathEndShown,
  usePickerArrival,
  usePickerKeys,
  useRowPressed,
  useSearchFocus,
} from "./file-picker-focus.ts";
import {
  usePathDraft,
  usePicker,
  useSuggestions,
  useTold,
  useWaitingSeconds,
  type PathDraft,
  type PickerMoves,
  type Suggestion,
} from "./file-picker-model.ts";
import { useEvidence, type EvidenceOf, type EvidenceShown } from "./file-picker-evidence.ts";
import { placeText, type PickerPlace } from "./file-picker-path.ts";
import { isOnTelevision } from "./input-mode.ts";
import { useLatest } from "./latest.ts";
import type { PickerFile, PickerHost, PickerState } from "./file-picker-state.ts";
import { pickerChoice, pickerRows, type PickerRows } from "./file-picker-rows.ts";

/** What the picker gives: a folder, or a file of the kinds isChoosable takes. */
export type PickerWants =
  | "folder"
  | {
      readonly isChoosable: (file: PickerFile) => boolean;
      /** The files listed before Show all: those of the kind asked for. */
      readonly isShownAtFirst: (file: PickerFile) => boolean;
    };

/** What a page gives the picker, and what the picker tells it. */
export interface FilePickerProps {
  /** The dialog's heading: what the place is for, "Add a folder". */
  readonly label: string;
  readonly hosts: readonly PickerHost[];
  /** Where it opens: where it was last time (§2), else the machines. */
  readonly startAt?: PickerPlace | undefined;
  readonly wants: PickerWants;
  /** The person chose place. The page asks what it asks, then closes the picker, or doesn't. */
  readonly onUse: (place: PickerPlace) => void;
  /** Cancel, Escape, Back or a press outside: done while not busy. */
  readonly onClose: () => void;
  /** The page is asking about the place chosen: every control waits, and nothing closes it. */
  readonly isBusy?: boolean | undefined;
  /** The page's words on the place last chosen, where it would not take it. */
  readonly refusal?: string | undefined;
  /** A folder opened: the page keeps it to open the picker there next time. */
  readonly onOpened?: ((place: PickerPlace) => void) | undefined;
  /**
   * Whether the folder open is the right one, where a folder is wanted (file-picker.md §3, §5): asked
   * a moment after it is open, the signal ending the ask when the picker moves on. Given, the
   * dialog is wider for its panel, and the main button follows its confidence.
   */
  readonly evidenceOf?: EvidenceOf | undefined;
}

/** A row of the list. */
export type PickerRow = PickerRows["rows"][number];

/** Everything the view draws, and the callbacks it gives its parts. */
export interface FilePickerShown {
  readonly state: PickerState;
  readonly moves: PickerMoves;
  readonly rootRef: RefObject<HTMLDivElement | null>;
  readonly pathRef: RefObject<HTMLInputElement | null>;
  readonly path: PathDraft;
  readonly rows: PickerRows;
  readonly suggestions: readonly Suggestion[];
  /** What the live region says. */
  readonly told: string;
  /** The page's evidence on the folder open, none where it gives none. */
  readonly evidence: EvidenceShown;
  /** How long a waking disk has been read, from one second on. */
  readonly waitingSeconds: number | undefined;
  readonly isBusy: boolean;
  /** Cancel, Escape, Back, a press outside: nothing while busy. */
  readonly close: () => void;
  /** The main button: nothing while busy, the page already asking about the last place. */
  readonly use: (place: PickerPlace) => void;
  /** The page's refusal of the place last used, until the requestor's OK (D884 §1). */
  readonly refusal: string | undefined;
  readonly dismissRefusal: () => void;
  /**
   * Back and Escape, the browser's own Back too, offered before they close the picker (§3.2): what is
   * typed put away, the field showing where the picker is, and the Back taken; held while busy, so
   * the history entry stays; else not taken, and the picker closes.
   */
  readonly isBackHeld: () => boolean;
  readonly pressRow: (row: PickerRow, event: MouseEvent) => void;
  /** The search, and what its magnifier, its field and its results do (§6). */
  readonly search: PickerSearch;
}

/** The search as the view draws it, with what its parts do (§2, §6). */
export interface PickerSearch extends FolderSearch {
  /** The magnifier: search on, what is typed in the path put away; and off. */
  readonly onToggle: () => void;
  /** A key in the search field; true where it is the field's to answer, its default not wanted. */
  readonly onKey: (key: string) => boolean;
  /** The field left: on a television, what is typed is matched, its keyboard closed without Done. */
  readonly onLeave: () => void;
  /** A result pressed: its folder opened, and the search ended. */
  readonly open: (place: PickerPlace) => void;
}

/**
 * Where a folder is wanted, each of its files is shown at once: a person knows a folder by its files
 * (file-picker.md §4), a folder holding one video among them.
 */
const everyFileAtFirst = (): boolean => true;

/** The file picker's behaviour, for its view. */
export function useFilePicker(props: FilePickerProps): FilePickerShown {
  const isBusy = props.isBusy === true;
  const { state, moves } = usePicker({
    hosts: props.hosts,
    startAt: props.startAt,
    isFileWanted: props.wants !== "folder",
    onOpened: props.onOpened,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<HTMLInputElement>(null);
  const path = usePathDraft(state, moves, useLeavingJudged(rootRef));
  const rows = pickerRows(
    state,
    props.wants === "folder" ? everyFileAtFirst : props.wants.isShownAtFirst,
  );
  const suggestions = useSuggestions(path.draft, state, props.hosts);
  const search = usePickerSearch(rootRef, { hosts: props.hosts, path, moves });
  const { evidence, told } = useEvidenceTold(props, state, {
    draft: path.draft,
    suggestions,
    search,
  });
  const waitingSeconds = useWaitingSeconds(state);
  usePickerArrival(rootRef, shownKey(state, rows), state.cameFrom);
  useFocusAfterBusy(rootRef, isBusy);
  useListCommands(rootRef);
  usePickerKeys(rootRef);
  usePathEndShown(pathRef, path.text, path.draft !== undefined);
  const rowPressed = useRowPressed(rootRef, moves);
  const refusalTold = useRefusalTold(props.refusal, isBusy);
  const use = (place: PickerPlace): void => {
    if (!isBusy) {
      refusalTold.renew();
      props.onUse(place);
    }
  };
  useUsedOnceOpen(state, props.wants, use);
  return {
    ...{ state, moves, rootRef, pathRef, path, rows, suggestions, told, waitingSeconds, evidence },
    isBusy,
    close: () => {
      if (!isBusy) {
        props.onClose();
      }
    },
    use,
    refusal: refusalTold.refusal,
    dismissRefusal: refusalTold.dismissRefusal,
    isBackHeld: () => isBackHeld({ isBusy, search, path }),
    pressRow: (row, event) => {
      path.clear();
      rowPressed(row, event);
    },
    search,
  };
}

/**
 * Back and Escape offered to the picker (§2, §3.2): held while busy; else the innermost layer closed,
 * the search first, then what is typed in the path; else not held, and the picker closes.
 */
function isBackHeld(at: {
  readonly isBusy: boolean;
  readonly search: FolderSearch;
  readonly path: PathDraft;
}): boolean {
  if (at.isBusy) {
    return true;
  }
  if (at.search.isOn) {
    at.search.close();
    return true;
  }
  if (at.path.draft === undefined) {
    return false;
  }
  at.path.clear();
  return true;
}

/** The arrows that match what a television's keyboard left unmatched, and leave the field (§6). */
const searchArrows = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

/**
 * The search, its magnifier and its field's keys (§6): Enter, Done on a television's keyboard, and
 * Down match what is typed and go to the first result, staying in the text, selected, where there is
 * none; another arrow matches it too, as a television's keyboard closed by Back sent no Enter.
 */
function usePickerSearch(
  rootRef: RefObject<HTMLElement | null>,
  at: {
    readonly hosts: readonly PickerHost[];
    readonly path: PathDraft;
    readonly moves: PickerMoves;
  },
): PickerSearch {
  const search = useFolderSearch(at.hosts);
  const toFirstResult = useSearchFocus(rootRef, search.isOn);
  return {
    ...search,
    onToggle: () => {
      at.path.clear();
      search.toggle();
    },
    onKey: (key) => {
      if (key === "Enter" || key === "ArrowDown") {
        search.match();
        toFirstResult();
        return true;
      }
      if (searchArrows.has(key)) {
        search.match();
      }
      return false;
    },
    onLeave: () => {
      if (isOnTelevision()) {
        search.match();
      }
    },
    open: (place) => {
      search.close();
      at.moves.go(place);
    },
  };
}

/** The live region's words for the search: still looking, or how many folders it found. */
function foundWords(t: TFunction, search: FolderSearch): string | undefined {
  if (search.isTooShort) {
    return undefined;
  }
  if (search.findings.some((finding) => finding.state === "looking")) {
    const count = search.findings.reduce((sum, finding) => sum + finding.paths.length, 0);
    return t("filePicker.stillLooking", { count });
  }
  const count = search.results.length + search.restCount;
  return count === 1 ? t("filePicker.foundOne") : t("filePicker.found", { count });
}

/**
 * The page's refusal of the place last used, said in the requestor until its OK (D884 §1), and again
 * when the page refuses anew, in the same words too, as a place used renews it; none while the page
 * asks.
 */
function useRefusalTold(
  refusal: string | undefined,
  isBusy: boolean,
): Pick<FilePickerShown, "refusal" | "dismissRefusal"> & { readonly renew: () => void } {
  const [last, setLast] = useState(refusal);
  const [isDismissed, setDismissed] = useState(false);
  if (refusal !== last) {
    setLast(refusal);
    setDismissed(false);
  }
  return {
    refusal: isBusy || isDismissed ? undefined : refusal,
    dismissRefusal: () => {
      setDismissed(true);
    },
    renew: () => {
      setDismissed(false);
    },
  };
}

/** A typed path opened to be used (D884 §4): used once open, where what it names can be. */
function useUsedOnceOpen(
  state: PickerState,
  wants: PickerWants,
  use: (place: PickerPlace) => void,
): void {
  const latestRef = useLatest({ state, wants, use });
  const { readyToUse } = state;
  useEffect(() => {
    if (readyToUse === undefined) {
      return;
    }
    const now = latestRef.current;
    const choice = pickerChoice(now.state, now.wants);
    if (choice !== undefined) {
      now.use(choice);
    }
  }, [readyToUse, latestRef]);
}

/** What is shown, as one text: focus arrives anew each time it changes (§3.2). */
function shownKey(state: PickerState, rows: PickerRows): string {
  return [String(state.seq), state.shown?.kind ?? "", String(rows.rows.length > 0)].join("/");
}

/** The live region's words for a folder opened, once listed. */
function openedWords(t: TFunction, state: PickerState): string | undefined {
  if (state.view.kind !== "folder" || state.shown?.kind !== "listed") {
    return undefined;
  }
  const { hostName, path } = state.view.place;
  const place = placeText(hostName, path, state.hosts.length === 1);
  const count = state.shown.listing.folders.length;
  return count === 1
    ? t("filePicker.openedOne", { place })
    : t("filePicker.opened", { place, count });
}

/** The live region's words for the folders that fit what is typed. */
/**
 * The page's evidence on the folder open, and what the live region says: the folder opened, then a
 * suggestion's count or else the evidence, at most every two seconds (file-picker.md §5).
 */
function useEvidenceTold(
  props: FilePickerProps,
  state: PickerState,
  typed: {
    readonly draft: string | undefined;
    readonly suggestions: readonly Suggestion[];
    readonly search: PickerSearch;
  },
): { readonly evidence: EvidenceShown; readonly told: string } {
  const { t } = useTranslation();
  const evidence = useEvidence(props.evidenceOf, state, props.wants === "folder");
  const told = useTold(
    openedWords(t, state),
    typed.search.isOn
      ? foundWords(t, typed.search)
      : (suggestedWords(t, typed.draft, typed.suggestions) ?? evidenceWords(evidence)),
  );
  return { evidence, told };
}

/** What the live region says of the evidence: its words and the nearer folder's, once told. */
function evidenceWords(evidence: EvidenceShown): string | undefined {
  if (evidence.kind !== "told" || evidence.evidence.confidence === "none") {
    return undefined;
  }
  const { words, nearer } = evidence.evidence;
  return nearer === undefined ? words : `${words} ${nearer.words}`;
}

function suggestedWords(
  t: TFunction,
  draft: string | undefined,
  suggestions: readonly Suggestion[],
): string | undefined {
  if (draft === undefined) {
    return undefined;
  }
  return suggestions.length === 1
    ? t("filePicker.suggestedOne")
    : t("filePicker.suggested", { count: suggestions.length });
}
