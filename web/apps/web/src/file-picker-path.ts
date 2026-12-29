// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's paths (file-picker.md §3.3, §8), pure: a place written as a person reads it, a
 * typed path read against the machines the picker may use, and the folders a half-typed one
 * suggests. A place is carried as a machine and a path apart (PickerPlace); the two are written
 * together only to be shown, and the picker never splits a written one to learn a place.
 */

import { isAtOrInside } from "./folder-nesting.ts";
import { folderInside } from "./node-folders.ts";
import { inNaturalOrder } from "./natural-order.ts";

/** Where the picker is, or what it chose: a machine, and a clean absolute path on it. */
export interface PickerPlace {
  readonly hostName: string;
  readonly path: string;
}

/** A folder a machine gives the picker; one it could not open at its start says so. */
export interface PickerRoot {
  readonly path: string;
  readonly problem?: "notOpened";
}

/** What the picker knows of a machine without asking it: its name, whether it answers, its folders. */
export interface HostFolders {
  readonly name: string;
  readonly isAnswering: boolean;
  readonly roots: readonly PickerRoot[];
}

/**
 * A folder and its machine written one way, wherever one is named (§8): as scp writes it,
 * `nas:/tank/media`, among several machines, so what a page shows can be typed into the picker; the
 * path alone with one (ui.md rule 16).
 */
export function placeText(nodeName: string, path: string, isOneMachine: boolean): string {
  return isOneMachine ? path : `${nodeName}:${path}`;
}

/**
 * path, an absolute one, cleaned as a POSIX machine reads it, as every node writes its paths today
 * (§2, "Taken as given": a Windows node would write `/c/Users`): doubled and trailing slashes
 * dropped, `.` and `..` resolved in the text (`..` stops at `/`). A name's own spaces stay.
 */
export function cleanPath(path: string): string {
  const names: string[] = [];
  for (const name of path.split("/")) {
    if (name === "..") {
      names.pop();
    } else if (name !== "" && name !== ".") {
      names.push(name);
    }
  }
  return `/${names.join("/")}`;
}

/** A machine and the folders it gives, as a refusal lists them. */
interface HostGives {
  readonly hostName: string;
  readonly roots: readonly string[];
}

/** Why a typed path opens nothing (§3.3), with what the person can type instead. */
type PathRefusal =
  /** `nas:films`: after a machine's name, or with none, a path starts with `/`. */
  | { readonly kind: "needsSlash"; readonly hostName: string | undefined }
  /** A machine the picker was not given. */
  | {
      readonly kind: "unknownMachine";
      readonly name: string;
      readonly hostNames: readonly string[];
    }
  /** A machine that is not answering, so cannot be opened. */
  | {
      readonly kind: "notAnswering";
      readonly hostName: string;
      readonly hostNames: readonly string[];
    }
  /** `\\nas\media`, `Z:\films`, `smb://…`: the path another computer uses for a share. */
  | { readonly kind: "otherComputer"; readonly gives: readonly HostGives[] }
  /** A path outside every folder the machine gives; in a container a folder can have another path. */
  | { readonly kind: "outside"; readonly path: string; readonly gives: readonly HostGives[] };

/** What a typed path, then Enter, answers (§3.3). */
export type PathReading =
  /** Nothing typed: nothing happens. */
  | { readonly kind: "nothing" }
  /** Open this place; whether it is a folder, a file or not there, its listing says. */
  | { readonly kind: "open"; readonly place: PickerPlace }
  /** `nas:`: the folders that machine gives. */
  | { readonly kind: "machine"; readonly hostName: string }
  /** Not on the open machine, and only another has it: that one is offered, not opened. */
  | { readonly kind: "offer"; readonly place: PickerPlace }
  /** Several machines have it: which is asked. */
  | { readonly kind: "which"; readonly places: readonly PickerPlace[] }
  | { readonly kind: "refused"; readonly refusal: PathRefusal };

/** A typed path taken apart: the machine it names, if any, and the rest. */
interface TypedParts {
  readonly host: HostFolders | undefined;
  readonly rest: string;
}

/**
 * text with its surrounding spaces gone and then one pair of quotes around it, as a pasted path has;
 * the spaces inside quotes stay, so a name ending in a space can be typed whole.
 */
function unwrapped(text: string): string {
  const trimmed = text.trim();
  const quote = trimmed.at(0);
  if (trimmed.length >= 2 && (quote === '"' || quote === "'") && trimmed.endsWith(quote)) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * The machine text starts with, `name:` with its capitals not mattering, the longest names tried
 * first (§3.3), and the rest after it with its leading spaces gone.
 */
function typedParts(text: string, hosts: readonly HostFolders[]): TypedParts {
  const lower = text.toLowerCase();
  const host = hosts
    .toSorted((one, other) => other.name.length - one.name.length)
    .find((each) => lower.startsWith(`${each.name.toLowerCase()}:`));
  return host === undefined
    ? { host: undefined, rest: text }
    : { host, rest: text.slice(host.name.length + 1).trimStart() };
}

/** A share's path as another computer writes it: a UNC path, a drive letter, a URL. */
const otherComputerPath = /^(?:\\\\|[a-z]:(?:[\\/]|$)|[a-z][a-z\d+.-]*:\/\/)/iu;

/** A machine's name before a colon, as hostname rules write one. */
const machineNamed = /^(?<name>[a-z\d-]+):/iu;

/** The machines' names, in natural order. */
function namesOf(hosts: readonly HostFolders[]): string[] {
  return inNaturalOrder(
    hosts.map((host) => host.name),
    (name) => name,
  );
}

/** What each machine gives. */
function givesOf(hosts: readonly HostFolders[]): HostGives[] {
  return hosts.map((host) => ({
    hostName: host.name,
    roots: host.roots.map((root) => root.path),
  }));
}

/** Whether host gives a folder that path is at or inside. */
function holds(host: HostFolders, path: string): boolean {
  return host.roots.some((root) => isAtOrInside(path, root.path));
}

/**
 * The machine a path typed with no machine's name is read on: the open one, or the one there is;
 * none at the top of several.
 */
function hostAt(
  hosts: readonly HostFolders[],
  openHostName: string | undefined,
): HostFolders | undefined {
  return hosts.length === 1 ? hosts[0] : hosts.find((host) => host.name === openHostName);
}

/**
 * What text, typed into the path field and then Enter, answers (§3.3), among hosts, the picker at
 * openHostName (undefined at the list of machines). Enter opens exactly what is typed.
 */
export function readTyped(
  text: string,
  hosts: readonly HostFolders[],
  openHostName: string | undefined,
): PathReading {
  const typed = unwrapped(text);
  if (typed === "") {
    return { kind: "nothing" };
  }
  const { host, rest } = typedParts(typed, hosts);
  if (host !== undefined) {
    return readOnHost(host, rest, hosts);
  }
  const open = hostAt(hosts, openHostName);
  if (otherComputerPath.test(typed)) {
    return refused({
      kind: "otherComputer",
      gives: givesOf(open === undefined ? answering(hosts) : [open]),
    });
  }
  const named = machineNamed.exec(typed)?.groups?.["name"];
  if (named !== undefined) {
    return refused({ kind: "unknownMachine", name: named, hostNames: namesOf(hosts) });
  }
  if (!typed.startsWith("/")) {
    return refused({ kind: "needsSlash", hostName: undefined });
  }
  const path = cleanPath(typed);
  return open === undefined ? readAtTheTop(path, hosts) : readOnTheOpen(path, open, hosts);
}

/** A refusal as a reading. */
function refused(refusal: PathRefusal): PathReading {
  return { kind: "refused", refusal };
}

/** The machines answering. */
function answering(hosts: readonly HostFolders[]): HostFolders[] {
  return hosts.filter((host) => host.isAnswering);
}

/** rest, typed after host's name and colon. */
function readOnHost(host: HostFolders, rest: string, hosts: readonly HostFolders[]): PathReading {
  if (!host.isAnswering) {
    return refused({ kind: "notAnswering", hostName: host.name, hostNames: namesOf(hosts) });
  }
  if (rest === "") {
    return { kind: "machine", hostName: host.name };
  }
  if (!rest.startsWith("/")) {
    return refused({ kind: "needsSlash", hostName: host.name });
  }
  return placeOn(host, cleanPath(rest));
}

/** path on host: opened where host gives it, else refused with what host gives. */
function placeOn(host: HostFolders, path: string): PathReading {
  return holds(host, path)
    ? { kind: "open", place: { hostName: host.name, path } }
    : refused({ kind: "outside", path, gives: givesOf([host]) });
}

/** path, typed with no machine while open is open: there, else on the one other that has it. */
function readOnTheOpen(
  path: string,
  open: HostFolders,
  hosts: readonly HostFolders[],
): PathReading {
  if (holds(open, path) || hosts.length === 1) {
    return open.isAnswering
      ? placeOn(open, path)
      : refused({ kind: "notAnswering", hostName: open.name, hostNames: namesOf(hosts) });
  }
  const others = answering(hosts).filter((host) => host !== open && holds(host, path));
  const [only] = others;
  if (only !== undefined && others.length === 1) {
    return { kind: "offer", place: { hostName: only.name, path } };
  }
  return others.length > 1
    ? { kind: "which", places: placesOn(others, path) }
    : refused({ kind: "outside", path, gives: givesOf([open]) });
}

/** path, typed with no machine at the list of machines: opened if one has it, asked if several. */
function readAtTheTop(path: string, hosts: readonly HostFolders[]): PathReading {
  const having = answering(hosts).filter((host) => holds(host, path));
  const [only] = having;
  if (only !== undefined && having.length === 1) {
    return { kind: "open", place: { hostName: only.name, path } };
  }
  if (having.length > 1) {
    return { kind: "which", places: placesOn(having, path) };
  }
  const away = hosts.find((host) => !host.isAnswering && holds(host, path));
  return away === undefined
    ? refused({ kind: "outside", path, gives: givesOf(answering(hosts)) })
    : refused({ kind: "notAnswering", hostName: away.name, hostNames: namesOf(hosts) });
}

/** path on each of hosts, in natural order of their names. */
function placesOn(hosts: readonly HostFolders[], path: string): PickerPlace[] {
  return inNaturalOrder(hosts, (host) => host.name).map((host) => ({ hostName: host.name, path }));
}

/** What a half-typed path suggests from (§3.3): a folder's listing to ask, or names known already. */
export type TypedFolder =
  /** The last whole folder typed, whose listing's folders are matched against partial. */
  | { readonly kind: "list"; readonly place: PickerPlace; readonly partial: string }
  /** Above every folder the machine gives: the next names toward them, matched against partial. */
  | { readonly kind: "names"; readonly names: readonly string[]; readonly partial: string }
  /** No machine to suggest on, or no path begun. */
  | { readonly kind: "none" };

/**
 * What text, being typed, suggests from: the last whole folder, up to its last `/`, and the name
 * begun after it. The listing is asked once a `/` completes a folder, never at each letter; the
 * caller waits 150 ms and aborts the older ask (§3.3).
 */
export function typedFolder(
  text: string,
  hosts: readonly HostFolders[],
  openHostName: string | undefined,
): TypedFolder {
  const typed = unwrapped(text);
  const parts = typedParts(typed, hosts);
  const host = parts.host ?? hostAt(hosts, openHostName);
  const cut = parts.rest.lastIndexOf("/");
  if (host === undefined || !host.isAnswering || !parts.rest.startsWith("/")) {
    return { kind: "none" };
  }
  const folder = cleanPath(parts.rest.slice(0, cut));
  const partial = parts.rest.slice(cut + 1);
  if (holds(host, folder)) {
    return { kind: "list", place: { hostName: host.name, path: folder }, partial };
  }
  return { kind: "names", names: namesTowardRoots(host, folder), partial };
}

/** The names just below folder on the way to each of host's folders inside it. */
function namesTowardRoots(host: HostFolders, folder: string): string[] {
  const names = host.roots
    .filter((root) => root.path !== folder && isAtOrInside(root.path, folder))
    .map((root) => root.path.slice(folderInside(folder, "").length).split("/")[0] ?? "");
  return [...new Set(names)];
}

/** name with its capitals and accents gone, as matching reads it. */
function folded(name: string): string {
  return name.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();
}

/** The names that begin with partial, capitals and accents not mattering, in natural order. */
export function matchingNames(partial: string, names: readonly string[]): string[] {
  const begun = folded(partial);
  return inNaturalOrder(
    names.filter((name) => folded(name).startsWith(begun)),
    (name) => name,
  );
}

/**
 * A name among names spelled as name is but for its capitals or accents, for "a name that isn't
 * there" (§3.3); none where the only such name is name itself.
 */
export function spelledAlike(name: string, names: readonly string[]): string | undefined {
  const wanted = folded(name);
  return names.find((each) => each !== name && folded(each) === wanted);
}

/**
 * A name as the picker draws it: each control character a visible mark (§3.1), so a name holding a
 * newline or an escape draws as one line and can't pass for another name.
 */
export function shownName(name: string): string {
  return name.replaceAll(/\p{Cc}/gu, (character) => {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20) {
      return String.fromCodePoint(0x2400 + code);
    }
    return code === 0x7f ? "␡" : "�";
  });
}

/**
 * text shortened in its middle to at most `most` characters, an ellipsis where it was cut: a path's
 * start says the machine and its end the folder, so the main button keeps both (§3.1).
 */
export function middleShortened(text: string, most: number): string {
  const characters = Array.from(text);
  if (characters.length <= most) {
    return text;
  }
  const kept = most - 1;
  const head = Math.ceil(kept / 2);
  const tail = characters.slice(characters.length - (kept - head));
  return `${characters.slice(0, head).join("")}…${tail.join("")}`;
}
