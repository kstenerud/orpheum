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
  /** Those of folders and files the node's user may not open or read, as far as it can tell (D884 §5). */
  readonly notAllowedFolders: readonly string[];
  readonly notAllowedFiles: readonly string[];
  /** The regular files left out: not of what was asked for, or past the cut (D884 §6, §7). */
  readonly unlistedFileCount: number;
  /** Which files were asked for: none, videos, or some by extension; absent, every file (D884 §7). */
  readonly filesAskedFor?: "none" | "videos" | "some";
  /** What the node can tell of a volume at the folder, where it can tell any (D884 §6). */
  readonly volume?: PickerVolume;
}

/** What a node can tell of a volume at a folder (D884 §6). */
export interface PickerVolume {
  readonly isMountPoint: boolean;
  /** With isMountPoint, the mounted file system's type. */
  readonly fileSystem?: string;
  /** The volume the system's mount table names for the folder when none is mounted there. */
  readonly unmountedSource?: string;
  readonly unmountedFileSystem?: string;
}

/** A machine the picker can use: what it gives, and its folders' listings. */
export interface PickerHost extends HostFolders {
  readonly list: (path: string, signal: AbortSignal) => Promise<PickerListing>;
  /** The user id the machine reads its folders as, where it says, for a folder it may not read (§3.4). */
  readonly userId?: number;
  /**
   * The machine's folders, walked a page at a time for search until the walk is done or signal aborts
   * (§6); absent, the machine is not searched.
   */
  readonly folders?: (signal: AbortSignal) => AsyncIterable<FoundFolders>;
}

/** A page of a machine's walk for search: the folders' paths, those it could not read, and its end (§6). */
export interface FoundFolders {
  readonly paths: readonly string[];
  readonly unreadCount: number;
  readonly isDone: boolean;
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
  /** Read; isNotAllowed where the listing it was opened from named it one its user may not use (D884 §5). */
  | { readonly kind: "listed"; readonly listing: PickerListing; readonly isNotAllowed?: true }
  /** Opened, but no longer there. */
  | { readonly kind: "gone" }
  /** The node's user may not read it. */
  | { readonly kind: "notAllowed"; readonly failure: string | undefined }
  | { readonly kind: "failed"; readonly failure: string | undefined }
  /** A folder the machine gives that it could not open at its start. */
  | { readonly kind: "notOpened" }
  /** Its machine is not answering; it heals by itself when the machine answers again. */
  | { readonly kind: "notAnswering" };

/** What the folder asked just before answered, on the way up from one that can't be read. */
interface PickerBelow {
  readonly kind: "missing" | "notAllowed" | "failed";
  readonly failure: string | undefined;
}

/**
 * The listing the dialog is to ask for: `place`, on the way to `wanted`. A move the person made
 * carries `before`, where the picker was: a path that can't be read is then said in the requestor,
 * the picker at the deepest folder of it that can be, else back where it was (D884 §1–§2). A start, or
 * a machine come back, carries none, and shows the nearest folder above that is there.
 */
interface PickerAsking {
  readonly seq: number;
  readonly place: PickerPlace;
  readonly wanted: PickerPlace;
  readonly since: number;
  readonly before?: PickerState;
  /** Whether the place is opened to be used: Use pressed on a typed path (D884 §4). */
  readonly isToUse?: boolean;
  readonly below?: PickerBelow;
  /** Whether the listing it was opened from names place one its user may not use (D884 §5). */
  readonly isNotAllowed?: true;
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
    }
  /** A folder there that can't be opened, and why (D884 §1). */
  | {
      readonly kind: "unreadable";
      readonly place: PickerPlace;
      readonly why: "gone" | "notAllowed" | "failed" | "notAnswering" | "notOpened";
    }
  /** A file's path typed where a folder is wanted: its folder is open (D884 §1). */
  | { readonly kind: "notFolder"; readonly name: string; readonly in: PickerPlace };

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
  /**
   * The number of the move that opened a typed path to be used, once what it names is there: the
   * dialog then uses it (D884 §4).
   */
  readonly readyToUse: number | undefined;
}

/** A move, or an answer. */
export type PickerAction =
  | { readonly kind: "openMachine"; readonly hostName: string; readonly at: number }
  | { readonly kind: "go"; readonly place: PickerPlace; readonly at: number }
  | { readonly kind: "up"; readonly at: number }
  /** A path typed, then Enter, or Tab, or Use, which also uses it once it is open (D884 §4). */
  | {
      readonly kind: "typed";
      readonly text: string;
      readonly isToUse?: boolean;
      readonly at: number;
    }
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
    readyToUse: undefined,
  };
  const { startAt } = start;
  const host = startAt === undefined ? undefined : hostNamed(state, startAt.hostName);
  if (startAt !== undefined && host !== undefined && rootOf(host, startAt.path) !== undefined) {
    return toFolder(state, startAt, { at: start.at });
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
      return toFolder(state, action.place, { at: action.at, before: state });
    case "up":
      return up(state, action.at);
    case "typed":
      return typed(state, action);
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
    : notThere(state, asking, { kind: "failed", failure: action.failure, at: action.at });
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
    readyToUse: undefined,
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
    return toFolder(state, { hostName, path: only.path }, { at });
  }
  return moved(state, { kind: "roots", hostName });
}

/** How a folder is opened. */
interface Opening {
  readonly at: number;
  /** The folder this one is asked on the way to, where it is not this one. */
  readonly wanted?: PickerPlace;
  /** Where the picker was, for a move the person made. */
  readonly before?: PickerState | undefined;
  readonly isToUse?: boolean | undefined;
  readonly below?: PickerBelow | undefined;
  readonly isNotAllowed?: boolean | undefined;
}

/** What keeps the folder at place from being asked for: its machine, or its root. */
function blockedAt(
  state: PickerState,
  place: PickerPlace,
): "notAnswering" | "notOpened" | undefined {
  const host = hostNamed(state, place.hostName);
  if (host?.isAnswering !== true) {
    return "notAnswering";
  }
  return rootOf(host, place.path)?.problem === "notOpened" ? "notOpened" : undefined;
}

/**
 * The folder at place, asked for, or what keeps it from being asked: shown, or for a move the person
 * made, said, the picker staying where it was (D884 §1).
 */
function toFolder(state: PickerState, place: PickerPlace, opening: Opening): PickerState {
  const next = moved(state, { kind: "folder", place });
  const isNotAllowed = isNamedNotAllowed(state, place);
  if (isNotAllowed && opening.before !== undefined) {
    // Entered by the person, the folder the open one names not allowed is told, not opened (D885 §3).
    return told(
      next,
      { kind: "unreadable", place, why: "notAllowed" },
      { ...opening, before: opening.before },
    );
  }
  const blocked = blockedAt(state, place);
  if (blocked === undefined) {
    return asked(next, place, { ...opening, isNotAllowed });
  }
  return opening.before === undefined
    ? { ...next, shown: { kind: blocked } }
    : told(
        next,
        { kind: "unreadable", place, why: blocked },
        { ...opening, before: opening.before },
      );
}

/** Whether the folder state shows names place, inside it, as one its user may not open (D884 §5). */
function isNamedNotAllowed(state: PickerState, place: PickerPlace): boolean {
  const { view, shown } = state;
  if (
    view.kind !== "folder" ||
    shown?.kind !== "listed" ||
    view.place.hostName !== place.hostName
  ) {
    return false;
  }
  const name = folderName(place.path);
  return (
    folderInside(view.place.path, name) === place.path &&
    shown.listing.notAllowedFolders.includes(name)
  );
}

/** The picker back where it was before a move, saying why the move went nowhere. */
function told(
  state: PickerState,
  note: PickerNote,
  move: { readonly before: PickerState; readonly at: number },
): PickerState {
  return { ...returnedTo(state, move.before, move.at), note };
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
      since: opening.at,
      ...(opening.before === undefined ? {} : { before: opening.before }),
      ...(opening.isToUse === true ? { isToUse: true } : {}),
      ...(opening.below === undefined ? {} : { below: opening.below }),
      ...(opening.isNotAllowed === true ? { isNotAllowed: true } : {}),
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
      { at, before: state },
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

/** A path typed, then Enter (§3.3), or Use (D884 §4). */
function typed(state: PickerState, action: Extract<PickerAction, { kind: "typed" }>): PickerState {
  const { at } = action;
  const reading = readTyped(action.text, state.hosts, openHostName(state.view));
  switch (reading.kind) {
    case "nothing":
      return state;
    case "open":
      return toFolder(state, reading.place, { at, before: state, isToUse: action.isToUse });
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
  const { listing, at } = action;
  if (listing.isStillWaiting) {
    return at - asking.since < stillWaitingMilliseconds
      ? { ...state, seq: state.seq + 1, asking: { ...asking, seq: state.seq + 1 } }
      : unanswered(state, asking, at);
  }
  switch (listing.state) {
    case "readable":
      return arrived(state, asking, listing);
    case "notAnswering":
      return unanswered(state, asking, at);
    case "missing":
      return notThere(state, asking, { kind: "missing", failure: undefined, at });
    case "failed":
      return notThere(state, asking, {
        kind: listing.failureKind ?? "failed",
        failure: listing.failure,
        at,
      });
  }
}

/** state showing shown, nothing more asked. */
function settled(state: PickerState, shown: PickerShown): PickerState {
  return { ...state, shown, asking: undefined };
}

/** The machine stopped answering: shown so, or for the person's move, said where the picker was. */
function unanswered(state: PickerState, asking: PickerAsking, at: number): PickerState {
  const { before } = asking;
  return before === undefined
    ? settled(state, { kind: "notAnswering" })
    : told(
        state,
        { kind: "unreadable", place: asking.wanted, why: "notAnswering" },
        { before, at },
      );
}

/** What a folder that can't be read shows, where nothing above it can be either. */
function shownOf(below: PickerBelow): PickerShown {
  return below.kind === "missing" ? { kind: "gone" } : { kind: below.kind, failure: below.failure };
}

/** The note for a folder that can't be read, by what it answered. */
function unreadableNote(place: PickerPlace, below: PickerBelow): PickerNote {
  return { kind: "unreadable", place, why: below.kind === "missing" ? "gone" : below.kind };
}

/**
 * A folder not there, or not readable: the folder above is asked, up to the folder its machine gives
 * (D884 §2). There, for the person's move, the picker goes back where it was and says why; else it
 * shows why. A start at a folder its user may not read shows that one.
 */
function notThere(
  state: PickerState,
  asking: PickerAsking,
  answer: PickerBelow & { readonly at: number },
): PickerState {
  const { before } = asking;
  const { at } = answer;
  const below: PickerBelow = { kind: answer.kind, failure: answer.failure };
  const host = hostNamed(state, asking.place.hostName);
  const root = host === undefined ? undefined : rootOf(host, asking.place.path);
  const parent = root === undefined ? undefined : folderAbove(asking.place.path, root.path);
  if (parent !== undefined && (before !== undefined || below.kind !== "notAllowed")) {
    const place = { hostName: asking.place.hostName, path: parent };
    return asked({ ...state, view: { kind: "folder", place } }, place, {
      wanted: asking.wanted,
      at,
      before,
      isToUse: asking.isToUse,
      below,
    });
  }
  return before === undefined
    ? settled(state, shownOf(below))
    : told(state, unreadableNote(asking.place, below), { before, at });
}

/**
 * The folder listed. Where it was asked on the way to another, the picker stays at it, the deepest
 * folder there of the path (D884 §2): the file that one names is marked where a file is wanted, and
 * for the person's move what kept it from going on is said.
 */
function arrived(state: PickerState, asking: PickerAsking, listing: PickerListing): PickerState {
  const done = settled(state, {
    kind: "listed",
    listing,
    ...(asking.isNotAllowed === true ? { isNotAllowed: true } : {}),
  });
  const { place, wanted } = asking;
  if (wanted.path === place.path) {
    return readied(done, asking, asking.isNotAllowed === true ? place : undefined);
  }
  const rest = wanted.path.slice(place.path === "/" ? 1 : place.path.length + 1);
  const [name = rest] = rest.split("/");
  if (name === rest && listing.files.includes(name)) {
    return fileArrived(done, asking, {
      name,
      isNotAllowed: listing.notAllowedFiles.includes(name),
    });
  }
  return asking.before === undefined ? done : { ...done, note: missedNote(asking, listing, name) };
}

/** The open folder holds the file a path names: marked where a file is wanted, else said. */
function fileArrived(
  done: PickerState,
  asking: PickerAsking,
  file: { readonly name: string; readonly isNotAllowed: boolean },
): PickerState {
  const { name } = file;
  if (done.isFileWanted) {
    const at = { hostName: asking.place.hostName, path: folderInside(asking.place.path, name) };
    return readied({ ...done, marked: name }, asking, file.isNotAllowed ? at : undefined);
  }
  return asking.before === undefined
    ? done
    : { ...done, note: { kind: "notFolder", name, in: asking.place } };
}

/**
 * state, to be used where its place was opened to be (D884 §4); where its user may not use what it
 * opened, at notAllowedAt, said instead (D884 §1, §5).
 */
function readied(
  state: PickerState,
  asking: PickerAsking,
  notAllowedAt?: PickerPlace,
): PickerState {
  if (asking.isToUse !== true) {
    return state;
  }
  return notAllowedAt === undefined
    ? { ...state, readyToUse: state.seq }
    : { ...state, note: { kind: "unreadable", place: notAllowedAt, why: "notAllowed" } };
}

/** Why the path stops at the open folder: the next name there but unreadable, or not there. */
function missedNote(asking: PickerAsking, listing: PickerListing, name: string): PickerNote {
  const { place } = asking;
  if (listing.folders.includes(name)) {
    return unreadableNote(
      { hostName: place.hostName, path: folderInside(place.path, name) },
      asking.below ?? { kind: "failed", failure: undefined },
    );
  }
  return {
    kind: "missing",
    name,
    in: place,
    similar: spelledAlike(name, [...listing.folders, ...listing.files]),
  };
}

/**
 * The picker back where it was before a move (D883): its level, what it showed, the file marked and
 * whether all are shown, under a new number; what it was still asking then, asked again.
 */
function returnedTo(state: PickerState, before: PickerState, at: number): PickerState {
  const back: PickerState = {
    ...before,
    hosts: state.hosts,
    seq: state.seq + 1,
    note: undefined,
    readyToUse: undefined,
  };
  const { asking } = before;
  if (asking === undefined) {
    return back;
  }
  return asked({ ...back, seq: state.seq }, asking.place, {
    wanted: asking.wanted,
    at,
    before: asking.before,
    isToUse: asking.isToUse,
    below: asking.below,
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
    ? toFolder(state, place, { at })
    : state;
}
