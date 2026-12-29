// SPDX-License-Identifier: MPL-2.0

/**
 * The libraries a person reaches, as the banner's Libraries menu, Home and a library's page read them
 * (D349 §9.1): one way to read them for all, and their order, the person's locale's alphabetical.
 * The shell reads them once for every one of them under it (LibrariesReachedContext), so the
 * server is asked and polled once, not once per reader (the web client's architecture audit of
 * 2026-11-10, Startup 10). The admin's Libraries pages read them with what they show besides, each
 * library's folders, files and titles, in a reading of their own (useLibrariesManagedRead, D723 §5).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { createContext, use, useCallback, useMemo, type Context } from "react";

import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useShellPart } from "./shell-read.ts";
import { useResource, type Resource } from "./use-resource.ts";

/**
 * A library, as the shell's read says it: its id, name and kind, what lays a page out, and nothing
 * the admin's pages read besides (D723 §5).
 */
export type LibraryBody = components["schemas"]["LibraryReachedBody"];

/** A library, as the admin's Libraries pages read it: its folders, files and titles counted. */
export type LibraryManaged = components["schemas"]["LibraryBody"];

/** The libraries the person reaches, in their locale's alphabetical order (D349 §9.1). */
export function sortedLibraries<Library extends LibraryBody>(
  loaded: readonly Library[],
): Library[] {
  return [...loaded].sort((first, second) => first.name.localeCompare(second.name));
}

/** The libraries the person reaches, sorted (sortedLibraries); none until they are read. */
export function useLibrariesSorted(): readonly LibraryBody[] {
  const libraries = useLibrariesReached();
  return libraries.state === "loaded" ? sortedLibraries(libraries.value) : [];
}

/** A reading of the libraries, and a way to read them again, as after starting a rescan. */
export interface LibrariesRead<Library extends LibraryBody = LibraryBody> {
  readonly libraries: Resource<readonly Library[]>;
  readonly readAgain: () => void;
}

/**
 * The one reading of the libraries every reader under it shares; the shell provides it
 * (useLibrariesRead). Where none is provided, a reader reads them itself.
 */
export const LibrariesReachedContext: Context<LibrariesRead | undefined> = createContext<
  LibrariesRead | undefined
>(undefined);

/** The libraries the person reaches, as the server lists them, read again as the server changes. */
export function useLibrariesReached(): Resource<readonly LibraryBody[]> {
  return useLibrariesReachedRead().libraries;
}

/** The libraries' shared reading with the way to read it again. */
function useLibrariesReachedRead(): LibrariesRead {
  const shared = use(LibrariesReachedContext);
  const own = useLibrariesRead(shared === undefined);
  return shared ?? own;
}

/**
 * The libraries as the admin's Libraries page and a library's own page read them: each with its
 * folders, its files by filing and how many titles it holds, counted only while one of them is open,
 * not in the shell's read nor its poll (D723 §5). Reading it again reads the shared reading again
 * too, which the navigation lists from.
 */
export function useLibrariesManagedRead(): LibrariesRead<LibraryManaged> {
  const { api } = useServices();
  const poller = useBackgroundChangesPoller();
  const readSharedAgain = useReadLibrariesAgain();
  const [libraries, readOwnAgain] = useResource(
    "libraries-managed",
    async (): Promise<readonly LibraryManaged[]> =>
      dataOrThrow(await api.GET("/libraries", { params: { query: { titleCounts: true } } }))
        .libraries ?? [],
    { poller },
  );
  const readAgain = useCallback((): void => {
    readOwnAgain();
    readSharedAgain();
  }, [readOwnAgain, readSharedAgain]);
  return useMemo(() => ({ libraries, readAgain }), [libraries, readAgain]);
}

/** A read the shared one makes needless: it never answers, so it asks nothing and sets nothing. */
const readsNothing = (): Promise<readonly LibraryBody[]> => new Promise(() => undefined);

/**
 * The reading of the libraries LibrariesReachedContext shares, or, where isNeeded is false (one is
 * shared already), none: no request and no poll. Its first read is the shell's (D476); a poll that
 * fails keeps what was read.
 */
export function useLibrariesRead(isNeeded = true): LibrariesRead {
  const { api } = useServices();
  const poller = useBackgroundChangesPoller();
  const fromShell = useShellPart((shell): readonly LibraryBody[] => shell.libraries ?? []);
  const [libraries, readAgain] = useResource(
    isNeeded ? "libraries-reached" : "libraries-shared",
    isNeeded
      ? async (): Promise<readonly LibraryBody[]> => {
          const answered = await api.GET("/libraries");
          return isRefused(answered.response) ? [] : (dataOrThrow(answered).libraries ?? []);
        }
      : readsNothing,
    // A poll that fails keeps the libraries shown: the rail, the tabs and Your libraries lost them
    // at a failed poll, until the next one answered (found 2026-12-14).
    isNeeded ? { poller, given: fromShell, isKeptThroughFailure: true } : {},
  );
  return useMemo(() => ({ libraries, readAgain }), [libraries, readAgain]);
}

/**
 * Whether the core refused the reading of the libraries: a device whose rights hold no browsing, as
 * a signed-in guest's other device, reaches no library, and its reading is none, not a failure. The
 * shell masks browsing once it knows the device's rights, but asks before they are read and again
 * between a seat's start and their reading again, and the refusal was logged as a failure though
 * the person saw nothing wrong (the overnight walk, 2026-12-27).
 */
function isRefused(response: Response): boolean {
  return response.status === 403;
}

/** Does nothing: where no reading is shared, none is kept that a change could leave behind. */
const readNothingAgain = (): void => undefined;

/**
 * The way to read the shared libraries again after a change the page made itself, as a library
 * created or deleted: the banner's Libraries menu lists them from that reading, and the
 * background-changes poller does not tell it of the change. Where none is shared it does nothing,
 * and reads nothing of its own.
 */
export function useReadLibrariesAgain(): () => void {
  return use(LibrariesReachedContext)?.readAgain ?? readNothingAgain;
}
