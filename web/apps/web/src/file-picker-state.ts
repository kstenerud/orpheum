// SPDX-License-Identifier: MPL-2.0

/**
 * Where the file picker is and every move (file-picker.md §3, §3.2, §3.4): a pure reducer, with no
 * React and no requests. A move that needs a folder's listing says so in `asking`, numbered; the
 * dialog asks the machine and hands the answer back with that number, so an answer to an older move
 * is dropped (§3.3, "only the latest listing asked for is drawn"). Every action carries `at`, the
 * clock's time in milliseconds, so the reducer reads no clock.
 *
 * A level with one choice is skipped, going down and coming up: one machine opens on its folders,
 * and a machine giving one folder opens on it.
 */

import {
  readTyped,
  spelledAlike,
  type HostFolders,
  type PathReading,
  type PickerPlace,
} from "./file-picker-path.ts";
import { isAtOrInside } from "./folder-nesting.ts";
import { inNaturalOrder } from "./natural-order.ts";
import { folderAbove, folderInside, folderName } from "./node-folders.ts";

/** A file in a folder's listing, as the page's choices about files read it. */
export interface PickerFile {
  readonly name: string;
}

/** A folder's listing as a machine answers it (§4). */
export interface PickerListing {
  readonly state: "readable" | "notAnswering" | "missing" | "failed";
  /** Why a failed folder failed, where the node can say: its user may not read it. */
  readonly failureKind?: "notAllowed";
  readonly failure?: string;
  /** The core's own wait passed while the node goes on reading; asking again joins that read. */
  readonly isStillWaiting: boolean;
  readonly folders: readonly string[];
  readonly files: readonly string[];
  readonly hiddenCount: number;
  readonly linkCount: number;
  readonly unreadableNameCount: number;
  readonly isFilesCut: boolean;
  readonly ownVideoCount?: number;
}

/** A machine the picker can use: what it gives, and its folders' listings. */
export interface PickerHost extends HostFolders {
  readonly list: (path: string, signal: AbortSignal) => Promise<PickerListing>;
  /** The user id the machine reads its folders as, where it says, for a folder it may not read (§3.4). */
  readonly userId?: number;
}

/** How long a waking disk is asked again for, the node's own window (§4). */
export const stillWaitingMilliseconds = 30_000;

/** The level the picker shows. */
type PickerView =
  | { readonly kind: "machines" }
  | { readonly kind: "roots"; readonly hostName: string }
  | { readonly kind: "folder"; readonly place: PickerPlace };

/** What the open folder shows (§3.4). */
type PickerShown =
  /** Its listing asked for since `since`; a disk waking says so after a second, with the seconds. */
  | { readonly kind: "asking"; readonly since: number }
  | { readonly kind: "listed"; readonly listing: PickerListing }
  /** Opened, but no longer there. */
  | { readonly kind: "gone" }
  /** The node's user may not read it. */
  | { readonly kind: "notAllowed"; readonly failure: string | undefined }
  | { readonly kind: "failed"; readonly failure: string | undefined }
  /** A folder the machine gives that it could not open at its start. */
  | { readonly kind: "notOpened" }
  /** Its machine is not answering; it heals by itself when the machine answers again. */
  | { readonly kind: "notAnswering" };

/** Why a listing is asked for, which says what its missing or failed answer does. */
type AskPurpose =
  /** A folder opened from a row: one not there is shown gone. */
  | "open"
  /** Where the picker starts, or a machine come back: the nearest folder above that is there. */
  | "start"
  /**
   * A typed path: the folders above are asked to find what is missing, and the picker then goes back
   * to where it was before the typing, saying what (D883).
   */
  | "typed";

/** The listing the dialog is to ask for: `place`, on the way to `wanted`. */
interface PickerAsking {
  readonly seq: number;
  readonly place: PickerPlace;
  readonly wanted: PickerPlace;
  readonly purpose: AskPurpose;
  readonly since: number;
  /** Where a typed path was typed: the picker goes back there if what it names is missing (D883). */
  readonly before?: PickerState;
  /** The wanted folder's own failure, kept while the folder above says whether it is a file. */
  readonly failure?: string | undefined;
}

/** What a typed path answered, which the requestor over the picker says (D883). */
type PickerNote =
  /** What a typed path answered that opens nothing: another machine offered, which asked, a refusal. */
  | {
      readonly kind: "typed";
      readonly reading: Exclude<PathReading, { kind: "open" | "nothing" | "machine" }>;
    }
  /** A name that isn't there: what, in which folder, and one spelled alike. */
  | {
      readonly kind: "missing";
      readonly name: string;
      readonly in: PickerPlace;
      readonly similar: string | undefined;
    };

/** Where the picker is. */
export interface PickerState {
  readonly hosts: readonly HostFolders[];
  readonly view: PickerView;
  /** What a folder view shows; at the machines and the roots, nothing is asked. */
  readonly shown: PickerShown | undefined;
  readonly asking: PickerAsking | undefined;
  /** The number of the latest move; an answer carrying another is dropped. */
  readonly seq: number;
  /** The row that the last ‹ came out of, its key, for focus (§3.2). */
  readonly cameFrom: string | undefined;
  /** The file marked in the open folder. */
  readonly marked: string | undefined;
  readonly note: PickerNote | undefined;
  /** Whether the files hidden at first are shown. */
  readonly isShowingAll: boolean;
  readonly isFileWanted: boolean;
}

/** A move, or an answer. */
export type PickerAction =
  | { readonly kind: "openMachine"; readonly hostName: string; readonly at: number }
  | { readonly kind: "go"; readonly place: PickerPlace; readonly at: number }
  | { readonly kind: "up"; readonly at: number }
  | { readonly kind: "typed"; readonly text: string; readonly at: number }
  | { readonly kind: "mark"; readonly name: string }
  | { readonly kind: "showAll" }
  /** The requestor's OK: its note goes, and the picker stays where it is (D883). */
  | { readonly kind: "dismissNote" }
  | {
      readonly kind: "listed";
      readonly seq: number;
      readonly listing: PickerListing;
      readonly at: number;
    }
  | {
      readonly kind: "listFailed";
      readonly seq: number;
      readonly failure: string | undefined;
      readonly at: number;
    }
  | { readonly kind: "hostsChanged"; readonly hosts: readonly HostFolders[]; readonly at: number };

/** How the picker opens. */
export interface PickerStart {
  readonly hosts: readonly HostFolders[];
  /** Where it opens, or the nearest folder above that exists. */
  readonly startAt?: PickerPlace;
  readonly isFileWanted: boolean;
  readonly at: number;
}

/** The picker as it opens: at startAt, else at the top, a level of one choice skipped. */
export function startPicker(start: PickerStart): PickerState {
  const state: PickerState = {
    hosts: start.hosts,
    view: { kind: "machines" },
    shown: undefined,
    asking: undefined,
    seq: 0,
    cameFrom: undefined,
    marked: undefined,
    note: undefined,
    isShowingAll: false,
    isFileWanted: start.isFileWanted,
  };
  const { startAt } = start;
  const host = startAt === undefined ? undefined : hostNamed(state, startAt.hostName);
  if (startAt !== undefined && host !== undefined && rootOf(host, startAt.path) !== undefined) {
    return toFolder(state, startAt, { purpose: "start", at: start.at });
  }
  return atTop(state, start.at);
}

/** state after action. */
export function pickerReducer(state: PickerState, action: PickerAction): PickerState {
  if (action.kind === "listed" || action.kind === "listFailed") {
    return answered(state, action);
  }
  return action.kind === "hostsChanged"
    ? hostsChanged(state, action.hosts, action.at)
    : personMoved(state, action);
}

/** A move the person made. */
function personMoved(
  state: PickerState,
  action: Exclude<PickerAction, { kind: "listed" | "listFailed" | "hostsChanged" }>,
): PickerState {
  switch (action.kind) {
    case "openMachine":
      return openMachine(state, action.hostName, action.at);
    case "go":
      return toFolder(state, action.place, { purpose: "open", at: action.at });
    case "up":
      return up(state, action.at);
    case "typed":
      return typed(state, action.text, action.at);
    case "mark":
      return { ...state, marked: action.name };
    case "showAll":
      return { ...state, isShowingAll: true };
    case "dismissNote":
      return { ...state, note: undefined };
  }
}

/** A listing answered, or its ask failed; dropped where it answers an older move. */
function answered(
  state: PickerState,
  action: Extract<PickerAction, { kind: "listed" | "listFailed" }>,
): PickerState {
  const { asking } = state;
  if (asking?.seq !== action.seq) {
    return state;
  }
  return action.kind === "listed"
    ? listed(state, asking, action)
    : settled(state, { kind: "failed", failure: action.failure });
}

/** The machine named name. */
function hostNamed(state: PickerState, name: string): HostFolders | undefined {
  return state.hosts.find((host) => host.name === name);
}

/** The folder host gives that path is at or inside. */
function rootOf(host: HostFolders, path: string): HostFolders["roots"][number] | undefined {
  return host.roots.find((root) => isAtOrInside(path, root.path));
}

/** A new move: a new number, and what the last one asked, marked and said forgotten. */
function moved(state: PickerState, view: PickerView): PickerState {
  return {
    ...state,
    view,
    shown: undefined,
    asking: undefined,
    seq: state.seq + 1,
    cameFrom: undefined,
    marked: undefined,
    note: undefined,
    isShowingAll: false,
  };
}

/** The top: the machines, or with one machine its own top. */
function atTop(state: PickerState, at: number): PickerState {
  const [only] = state.hosts;
  return only !== undefined && state.hosts.length === 1
    ? openMachine(state, only.name, at)
    : moved(state, { kind: "machines" });
}

/** A machine's top: the folder it gives where it gives one, else its folders. */
function openMachine(state: PickerState, hostName: string, at: number): PickerState {
  const host = hostNamed(state, hostName);
  const [only] = host?.roots ?? [];
  if (host !== undefined && only !== undefined && host.roots.length === 1) {
    return toFolder(state, { hostName, path: only.path }, { purpose: "open", at });
  }
  return moved(state, { kind: "roots", hostName });
}

/** How a folder is opened. */
interface Opening {
  readonly purpose: AskPurpose;
  readonly at: number;
  /** The folder this one is asked on the way to, where it is not this one. */
  readonly wanted?: PickerPlace;
  /** Where a typed path was typed. */
  readonly before?: PickerState | undefined;
  /** The wanted folder's own failure, where its read failed. */
  readonly failure?: string | undefined;
}

/** The folder at place, asked for, or what keeps it from being asked. */
function toFolder(state: PickerState, place: PickerPlace, opening: Opening): PickerState {
  const next = moved(state, { kind: "folder", place });
  const host = hostNamed(state, place.hostName);
  if (host?.isAnswering !== true) {
    return { ...next, shown: { kind: "notAnswering" } };
  }
  if (rootOf(host, place.path)?.problem === "notOpened") {
    return { ...next, shown: { kind: "notOpened" } };
  }
  return asked(next, place, opening);
}

/** state asking for place's listing under a new number. */
function asked(state: PickerState, place: PickerPlace, opening: Opening): PickerState {
  const seq = state.seq + 1;
  return {
    ...state,
    seq,
    shown: { kind: "asking", since: opening.at },
    asking: {
      seq,
      place,
      wanted: opening.wanted ?? place,
      purpose: opening.purpose,
      since: opening.at,
      ...(opening.before === undefined ? {} : { before: opening.before }),
      ...(opening.failure === undefined ? {} : { failure: opening.failure }),
    },
  };
}

/** One level up, a level of one choice skipped, focus to come on the row it came out of. */
function up(state: PickerState, at: number): PickerState {
  const { view } = state;
  switch (view.kind) {
    case "machines":
      return state;
    case "roots":
      return state.hosts.length > 1
        ? cameOutOf(moved(state, { kind: "machines" }), view.hostName)
        : state;
    case "folder":
      return upFromFolder(state, view.place, at);
  }
}

/** state with focus to come on the row key. */
function cameOutOf(state: PickerState, key: string): PickerState {
  return { ...state, cameFrom: key };
}

/** Up from the folder at place: its parent, or above the folder its machine gives. */
function upFromFolder(state: PickerState, place: PickerPlace, at: number): PickerState {
  const host = hostNamed(state, place.hostName);
  const root = host === undefined ? undefined : rootOf(host, place.path);
  const parent = root === undefined ? undefined : folderAbove(place.path, root.path);
  if (parent !== undefined) {
    const opened = toFolder(
      state,
      { hostName: place.hostName, path: parent },
      { purpose: "open", at },
    );
    return cameOutOf(opened, folderName(place.path));
  }
  if (host !== undefined && host.roots.length > 1) {
    return cameOutOf(moved(state, { kind: "roots", hostName: place.hostName }), place.path);
  }
  return state.hosts.length > 1
    ? cameOutOf(moved(state, { kind: "machines" }), place.hostName)
    : state;
}

/** Whether ‹ goes anywhere: false at the top, levels of one choice counted as none. */
export function canGoUp(state: PickerState): boolean {
  return up(state, 0).seq !== state.seq;
}

/** The machine the picker is on, none at the list of machines: a path typed without one is on it. */
export function openHostName(view: PickerView): string | undefined {
  switch (view.kind) {
    case "machines":
      return undefined;
    case "roots":
      return view.hostName;
    case "folder":
      return view.place.hostName;
  }
}

/** A path typed, then Enter (§3.3). */
function typed(state: PickerState, text: string, at: number): PickerState {
  const reading = readTyped(text, state.hosts, openHostName(state.view));
  switch (reading.kind) {
    case "nothing":
      return state;
    case "open":
      return toFolder(state, reading.place, { purpose: "typed", at, before: state });
    case "machine":
      return openMachine(state, reading.hostName, at);
    case "offer":
    case "which":
    case "refused":
      return { ...state, note: { kind: "typed", reading } };
  }
}

/** The listing answered for asking. */
function listed(
  state: PickerState,
  asking: PickerAsking,
  action: { readonly listing: PickerListing; readonly at: number },
): PickerState {
  const { listing } = action;
  if (listing.isStillWaiting) {
    return action.at - asking.since < stillWaitingMilliseconds
      ? { ...state, seq: state.seq + 1, asking: { ...asking, seq: state.seq + 1 } }
      : settled(state, { kind: "notAnswering" });
  }
  switch (listing.state) {
    case "readable":
      return arrived(state, asking, action);
    case "notAnswering":
      return settled(state, { kind: "notAnswering" });
    case "missing":
      return notThere(state, asking, { shown: { kind: "gone" }, at: action.at });
    case "failed":
      return listing.failureKind === "notAllowed"
        ? settled(state, { kind: "notAllowed", failure: listing.failure })
        : notThere(state, asking, {
            shown: { kind: "failed", failure: listing.failure },
            at: action.at,
          });
  }
}

/** state showing shown, nothing more asked. */
function settled(state: PickerState, shown: PickerShown): PickerState {
  return { ...state, shown, asking: undefined };
}

/**
 * A folder not there, or not one: shown so where a row opened it, else the folder above is asked, up
 * to the folder its machine gives.
 */
function notThere(
  state: PickerState,
  asking: PickerAsking,
  answer: { readonly shown: PickerShown; readonly at: number },
): PickerState {
  const host = hostNamed(state, asking.place.hostName);
  const root = host === undefined ? undefined : rootOf(host, asking.place.path);
  const parent = root === undefined ? undefined : folderAbove(asking.place.path, root.path);
  if (asking.purpose === "open" || parent === undefined) {
    return settled(state, answer.shown);
  }
  const place = { hostName: asking.place.hostName, path: parent };
  return asked({ ...state, view: { kind: "folder", place } }, place, {
    purpose: asking.purpose,
    wanted: asking.wanted,
    at: answer.at,
    before: asking.before,
    failure:
      asking.place.path === asking.wanted.path && answer.shown.kind === "failed"
        ? answer.shown.failure
        : asking.failure,
  });
}

/**
 * The folder listed: where it was asked on the way to another, the file that one names is marked if a
 * file is wanted; a typed folder there but unread is shown failed; else a typed one goes back where it
 * was typed and says what is missing (D883).
 */
function arrived(
  state: PickerState,
  asking: PickerAsking,
  answer: { readonly listing: PickerListing; readonly at: number },
): PickerState {
  const { listing, at } = answer;
  const done = settled(state, { kind: "listed", listing });
  const { place, wanted } = asking;
  if (wanted.path === place.path) {
    return done;
  }
  const rest = wanted.path.slice(place.path === "/" ? 1 : place.path.length + 1);
  const [name = rest] = rest.split("/");
  if (name === rest && listing.files.includes(name)) {
    return state.isFileWanted ? { ...done, marked: name } : done;
  }
  if (asking.purpose !== "typed") {
    return done;
  }
  return typedMissed(done, asking, { listing, name, isLast: name === rest, at });
}

/** A typed path not all there: a folder there but unread is shown failed; else the picker goes back. */
function typedMissed(
  done: PickerState,
  asking: PickerAsking,
  miss: {
    readonly listing: PickerListing;
    readonly name: string;
    readonly isLast: boolean;
    readonly at: number;
  },
): PickerState {
  const { listing, name } = miss;
  if (miss.isLast && listing.folders.includes(name)) {
    // There, but its own read failed: a real path, shown failed, with Try again.
    return settled(moved(done, { kind: "folder", place: asking.wanted }), {
      kind: "failed",
      failure: asking.failure,
    });
  }
  const note: PickerNote = {
    kind: "missing",
    name,
    in: asking.place,
    similar: spelledAlike(name, [...listing.folders, ...listing.files]),
  };
  return asking.before === undefined
    ? { ...done, note }
    : { ...returnedTo(done, asking.before, miss.at), note };
}

/**
 * The picker back where a typed path was typed (D883): its level, what it showed, the file marked and
 * whether all are shown, under a new number; what it was still asking then, asked again.
 */
function returnedTo(state: PickerState, before: PickerState, at: number): PickerState {
  const back: PickerState = { ...before, hosts: state.hosts, seq: state.seq + 1, note: undefined };
  const { asking } = before;
  if (asking === undefined) {
    return back;
  }
  return asked({ ...back, seq: state.seq }, asking.place, {
    purpose: asking.purpose,
    wanted: asking.wanted,
    at,
    before: asking.before,
    failure: asking.failure,
  });
}

/**
 * The machines changed (`GET /nodes` read again): one that stopped answering keeps the folders last
 * known, as the list names none while it is away; the open one that stopped shows so, and heals when
 * it answers again; a machine gone, or a level now of one choice, goes up or in.
 */
function hostsChanged(state: PickerState, hosts: readonly HostFolders[], at: number): PickerState {
  const next = { ...state, hosts: hosts.map((host) => withKnownRoots(host, state.hosts)) };
  const { view } = next;
  switch (view.kind) {
    case "machines":
      return next.hosts.length === 1 ? atTop(next, at) : next;
    case "roots":
      return rootsHostChanged(next, view.hostName, at);
    case "folder":
      return folderHostChanged(next, view.place, at);
  }
}

/** The machine whose folders are shown changed: gone, it goes to the top; giving one, into it. */
function rootsHostChanged(state: PickerState, hostName: string, at: number): PickerState {
  const host = hostNamed(state, hostName);
  if (host === undefined) {
    return atTop(state, at);
  }
  return host.roots.length === 1 ? openMachine(state, hostName, at) : state;
}

/** host, with the folders last known where it is away and names none. */
function withKnownRoots(host: HostFolders, known: readonly HostFolders[]): HostFolders {
  const before = known.find((each) => each.name === host.name);
  return !host.isAnswering && host.roots.length === 0 && before !== undefined
    ? { ...host, roots: before.roots }
    : host;
}

/** The open folder's machine gone, stopped answering, or answering again. */
function folderHostChanged(state: PickerState, place: PickerPlace, at: number): PickerState {
  const host = hostNamed(state, place.hostName);
  if (host === undefined) {
    return atTop(state, at);
  }
  if (!host.isAnswering) {
    return state.shown?.kind === "notAnswering"
      ? state
      : { ...state, seq: state.seq + 1, asking: undefined, shown: { kind: "notAnswering" } };
  }
  return state.shown?.kind === "notAnswering" && state.asking === undefined
    ? toFolder(state, place, { purpose: "start", at })
    : state;
}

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
  | { readonly kind: "folder"; readonly key: string; readonly place: PickerPlace }
  | {
      readonly kind: "file";
      readonly key: string;
      readonly name: string;
      readonly isMarked: boolean;
    };

/** The list's rows, and how many files are hidden until all are shown. */
export interface PickerRows {
  readonly rows: readonly PickerRow[];
  readonly hiddenFileCount: number;
}

/**
 * The rows of state's level: the machines, those answering first; a machine's folders; a folder's
 * folders, then its files, those isShownAtFirst refuses hidden until all are shown, the marked one
 * always shown. Each in natural order.
 */
export function pickerRows(
  state: PickerState,
  isShownAtFirst: (file: PickerFile) => boolean,
): PickerRows {
  const { view } = state;
  switch (view.kind) {
    case "machines":
      return { rows: machineRows(state.hosts), hiddenFileCount: 0 };
    case "roots":
      return { rows: rootRows(hostNamed(state, view.hostName)), hiddenFileCount: 0 };
    case "folder":
      return state.shown?.kind === "listed"
        ? folderRows(state, { place: view.place, listing: state.shown.listing }, isShownAtFirst)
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
  isShownAtFirst: (file: PickerFile) => boolean,
): PickerRows {
  const { place, listing } = folder;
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
  const files = inNaturalOrder(shown, (name) => name).map((name): PickerRow => ({
    kind: "file",
    key: name,
    name,
    isMarked: name === state.marked,
  }));
  return { rows: [...folders, ...files], hiddenFileCount: listing.files.length - shown.length };
}

/**
 * What the main button would choose: the open folder, listed, where a folder is wanted; the marked
 * file isChoosable takes where a file is.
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
    return view.place;
  }
  return marked !== undefined && wants.isChoosable({ name: marked })
    ? {
        hostName: view.place.hostName,
        path: folderInside(view.place.path, marked),
      }
    : undefined;
}
