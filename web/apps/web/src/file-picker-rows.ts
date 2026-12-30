// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's rows and its choice (file-picker.md §3.2): what the list draws at the picker's
 * level, and what the main button would give, both read from the picker's state alone.
 */

import type { HostFolders, PickerPlace } from "./file-picker-path.ts";
import type { PickerFile, PickerListing, PickerState } from "./file-picker-state.ts";
import { inNaturalOrder } from "./natural-order.ts";
import { folderInside } from "./node-folders.ts";

/** A row of the list (§3.2). */
type PickerRow =
  | {
      readonly kind: "machine";
      readonly key: string;
      readonly hostName: string;
      readonly isAnswering: boolean;
    }
  | {
      readonly kind: "root";
      readonly key: string;
      readonly place: PickerPlace;
      readonly problem: "notOpened" | undefined;
    }
  | {
      readonly kind: "folder";
      readonly key: string;
      readonly place: PickerPlace;
    }
  | {
      readonly kind: "file";
      readonly key: string;
      readonly name: string;
      readonly isMarked: boolean;
      /** Its user may not read it: drawn, never marked (D884 §5). */
      readonly isNotAllowed: boolean;
    };

/** Which of a folder's files are listed before Show all, and in what order. */
export interface FilesShown {
  /** The files listed before Show all: those of the kind asked for. */
  readonly isShownAtFirst: (file: PickerFile) => boolean;
  /** Whether they keep the host's order, a restore's backups newest first, not natural order. */
  readonly isHostOrderKept?: boolean;
}

/** The list's rows, and how many files are hidden until all are shown. */
export interface PickerRows {
  readonly rows: readonly PickerRow[];
  readonly hiddenFileCount: number;
}

/**
 * The rows of state's level: the machines, those answering first; a machine's folders; a folder's
 * folders, then its files, those isShownAtFirst refuses hidden until all are shown, the marked one
 * always shown. Each in natural order, but files where isHostOrderKept: in the host's order.
 */
export function pickerRows(state: PickerState, files: FilesShown): PickerRows {
  const { view } = state;
  switch (view.kind) {
    case "machines":
      return { rows: machineRows(state.hosts), hiddenFileCount: 0 };
    case "roots":
      return {
        rows: rootRows(state.hosts.find((host) => host.name === view.hostName)),
        hiddenFileCount: 0,
      };
    case "folder":
      return state.shown?.kind === "listed"
        ? folderRows(state, { place: view.place, listing: state.shown.listing }, files)
        : { rows: [], hiddenFileCount: 0 };
  }
}

/** The machines, those answering first. */
function machineRows(hosts: readonly HostFolders[]): PickerRow[] {
  return [true, false].flatMap((isAnswering) =>
    inNaturalOrder(
      hosts.filter((host) => host.isAnswering === isAnswering),
      (host) => host.name,
    ).map((host): PickerRow => ({
      kind: "machine",
      key: host.name,
      hostName: host.name,
      isAnswering,
    })),
  );
}

/** The folders host gives. */
function rootRows(host: HostFolders | undefined): PickerRow[] {
  if (host === undefined) {
    return [];
  }
  return inNaturalOrder(host.roots, (root) => root.path).map((root) => ({
    kind: "root",
    key: root.path,
    place: { hostName: host.name, path: root.path },
    problem: root.problem,
  }));
}

/** A listed folder's folders, then its files shown. */
function folderRows(
  state: PickerState,
  folder: { readonly place: PickerPlace; readonly listing: PickerListing },
  filesShown: FilesShown,
): PickerRows {
  const { place, listing } = folder;
  const { isShownAtFirst } = filesShown;
  const folders = inNaturalOrder(listing.folders, (name) => name).map((name): PickerRow => ({
    kind: "folder",
    key: name,
    place: {
      hostName: place.hostName,
      path: folderInside(place.path, name),
    },
  }));
  const shown = listing.files.filter(
    (name) => state.isShowingAll || name === state.marked || isShownAtFirst({ name }),
  );
  const ordered =
    filesShown.isHostOrderKept === true ? shown : inNaturalOrder(shown, (name) => name);
  const files = ordered.map((name): PickerRow => ({
    kind: "file",
    key: name,
    name,
    isMarked: name === state.marked,
    isNotAllowed: listing.notAllowedFiles.includes(name),
  }));
  return { rows: [...folders, ...files], hiddenFileCount: listing.files.length - shown.length };
}

/**
 * What the main button would choose: the open folder, listed, where a folder is wanted; the marked
 * file isChoosable takes where a file is. Never one its user may not use (D884 §5).
 */
export function pickerChoice(
  state: PickerState,
  wants: "folder" | { readonly isChoosable: (file: PickerFile) => boolean },
): PickerPlace | undefined {
  const { view, marked } = state;
  if (view.kind !== "folder" || state.shown?.kind !== "listed") {
    return undefined;
  }
  if (wants === "folder") {
    return state.shown.isNotAllowed === true ? undefined : view.place;
  }
  return marked !== undefined &&
    wants.isChoosable({ name: marked }) &&
    !state.shown.listing.notAllowedFiles.includes(marked)
    ? {
        hostName: view.place.hostName,
        path: folderInside(view.place.path, marked),
      }
    : undefined;
}
