// SPDX-License-Identifier: MPL-2.0

/**
 * The media machines as the file picker's hosts (file-picker.md §3, §4): each node `GET /nodes` lists,
 * the folders it gives without its system folder, and a folder's listing through
 * `GET /nodes/{name}/folders`, whole, in one answer. Asking again while a disk wakes is the picker
 * state's (`isStillWaiting`), not this. Search walks each machine's folders through
 * `GET /nodes/{name}/folder-names`, a page at a time (§6).
 */

import type { Api } from "@orpheum/sdk/client";
import type { components, operations } from "@orpheum/sdk/gen/api";
import { useMemo } from "react";

import type { PickerRoot } from "./file-picker-path.ts";
import type { FoundFolders, PickerHost, PickerListing, PickerVolume } from "./file-picker-state.ts";
import type { LibraryNode } from "./nodes-read.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";

/** What a page using the picker asks of every listing. */
export interface HostListingOptions {
  /** Whether a folder's files are listed beside its folders, as a page choosing a file wants. */
  readonly isListingFiles: boolean;
  /**
   * With isListingFiles, the kinds of file listed, as the node reads a file's kind by its name: a
   * file is listed when it is of one of them or has one of fileExtensions. Neither, or both empty,
   * lists every file (D884 §7).
   */
  readonly fileKinds?: readonly PickerFileKind[];
  /** With isListingFiles, the extensions of the files listed, without the dot, in any case (D884 §7). */
  readonly fileExtensions?: readonly string[];
}

/** A kind of file the node can list a folder's files by (D884 §7). */
type PickerFileKind = NonNullable<
  NonNullable<operations["getNodeFolders"]["parameters"]["query"]>["fileKind"]
>[number];

/**
 * The media machines a page has read (useNodesRead), as hosts through the page's api; the same hosts
 * while the nodes and what is listed are the same. A page gives its kinds and extensions as constants:
 * a new list is new hosts.
 */
export function usePickerHosts(
  nodes: readonly LibraryNode[],
  options: HostListingOptions,
): readonly PickerHost[] {
  const { api } = useServices();
  const { isListingFiles, fileKinds, fileExtensions } = options;
  return useMemo(
    () =>
      pickerHosts(api, nodes, {
        isListingFiles,
        ...(fileKinds === undefined ? {} : { fileKinds }),
        ...(fileExtensions === undefined ? {} : { fileExtensions }),
      }),
    [api, nodes, isListingFiles, fileKinds, fileExtensions],
  );
}

/** The media machines, as hosts, in the order the list names them. */
export function pickerHosts(
  api: Api,
  nodes: readonly LibraryNode[],
  options: HostListingOptions,
): PickerHost[] {
  return nodes.map((node) => pickerHost(api, node, options));
}

/**
 * node, as a host: answering while connected; its folders as it named them, the system folder left
 * out (§4), one it could not open at its start saying so; the user it reads them as, where it says.
 */
export function pickerHost(api: Api, node: LibraryNode, options: HostListingOptions): PickerHost {
  return {
    name: node.name,
    isAnswering: node.isConnected,
    roots: (node.roots ?? []).filter((root) => !root.isSystem).map(rootOf),
    list: async (path, signal) => ({
      ...listingOf(await listWhole(api, { name: node.name, path, options }, signal)),
      ...filesAskedFor(options),
    }),
    folders: (signal) => folderPages(api, node.name, signal),
    ...(node.uid === undefined ? {} : { userId: node.uid }),
  };
}

/**
 * The folders of the node named name, a page at a time from the start, each page asked from the last
 * path the one before gave, until the node says the walk is done (§6). A page the node had no turn for
 * is asked again from the same cursor, the core having waited its turn first; it gives nothing.
 */
async function* folderPages(
  api: Api,
  name: string,
  signal: AbortSignal,
): AsyncGenerator<FoundFolders, void, undefined> {
  let cursor = "";
  for (;;) {
    const page = dataOrThrow(
      await api.GET("/nodes/{name}/folder-names", {
        params: { path: { name }, query: cursor === "" ? {} : { cursor } },
        signal,
      }),
    );
    cursor = page.nextCursor ?? cursor;
    if (page.isWaiting) {
      continue;
    }
    yield { paths: page.paths ?? [], unreadCount: page.unreadCount, isDone: page.isDone };
    if (page.isDone) {
      return;
    }
  }
}

/** A folder a node names, as the picker reads it. */
function rootOf(root: components["schemas"]["NodeRootBody"]): PickerRoot {
  return root.isOpen ? { path: root.path } : { path: root.path, problem: "notOpened" };
}

/** The folder at path on the node named name, whole: no limit, so one answer gives everything (§4). */
async function listWhole(
  api: Api,
  ask: { readonly name: string; readonly path: string; readonly options: HostListingOptions },
  signal: AbortSignal,
): Promise<components["schemas"]["NodeFoldersOutputBody"]> {
  // Neither list said, or an empty one, asks as a page did before there were any: every file.
  const { fileKinds = [], fileExtensions = [] } = ask.options;
  return dataOrThrow(
    await api.GET("/nodes/{name}/folders", {
      params: {
        path: { name: ask.name },
        query: {
          path: ask.path,
          includesFiles: ask.options.isListingFiles,
          ...(fileKinds.length === 0 ? {} : { fileKind: [...fileKinds] }),
          ...(fileExtensions.length === 0 ? {} : { fileExtension: [...fileExtensions] }),
        },
      },
      signal,
    }),
  );
}

/** Which files options ask for, as a listing says it; nothing where they ask for every file. */
function filesAskedFor(options: HostListingOptions): Pick<PickerListing, "filesAskedFor"> {
  const { fileKinds = [], fileExtensions = [] } = options;
  if (!options.isListingFiles) {
    return { filesAskedFor: "none" };
  }
  if (fileKinds.length === 0 && fileExtensions.length === 0) {
    return {};
  }
  const [onlyKind] = fileKinds;
  return fileExtensions.length === 0 && fileKinds.length === 1 && onlyKind === "video"
    ? { filesAskedFor: "videos" }
    : { filesAskedFor: "some" };
}

/** What a node tells of a volume, as the picker reads it. */
function volumeOf(body: components["schemas"]["FolderVolumeBody"]): PickerVolume {
  return {
    isMountPoint: body.isMountPoint,
    ...(body.fileSystem === undefined ? {} : { fileSystem: body.fileSystem }),
    ...(body.unmountedSource === undefined ? {} : { unmountedSource: body.unmountedSource }),
    ...(body.unmountedFileSystem === undefined
      ? {}
      : { unmountedFileSystem: body.unmountedFileSystem }),
  };
}

/** The server's answer, as the picker reads a listing. */
function listingOf(
  body: components["schemas"]["NodeFoldersOutputBody"],
): Omit<PickerListing, "filesAskedFor"> {
  return {
    state: body.state,
    ...(body.failureKind === undefined ? {} : { failureKind: body.failureKind }),
    ...(body.failure === undefined ? {} : { failure: body.failure }),
    isStillWaiting: body.isStillWaiting,
    folders: body.folders ?? [],
    files: body.files ?? [],
    hiddenCount: body.hiddenCount,
    linkCount: body.linkCount,
    unreadableNameCount: body.unreadableNameCount,
    isFilesCut: body.isFilesCut,
    ...(body.ownVideoCount === undefined ? {} : { ownVideoCount: body.ownVideoCount }),
    notAllowedFolders: body.notAllowedFolders ?? [],
    notAllowedFiles: body.notAllowedFiles ?? [],
    unlistedFileCount: body.unlistedFileCount,
    ...(body.volume === undefined ? {} : { volume: volumeOf(body.volume) }),
  };
}
