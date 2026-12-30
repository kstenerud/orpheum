// SPDX-License-Identifier: MPL-2.0

/**
 * Browse's search's one machine (file-picker.md §6, §12): its library, whose folders are its own
 * places in the server's database, so searching them reads no disk. There is no request giving a
 * library's folder names at once yet: its walk asks for each folder in turn, as Browse asks for the
 * one it opens, a page of finds each.
 */

import { useMemo } from "react";

import type { Api } from "@orpheum/sdk/client";

import type { SearchedHost } from "./file-picker-finding.ts";
import type { FoundFolders } from "./file-picker-state.ts";
import { useServices } from "./services.ts";

/** Browse's search's machines: its library alone, named name, kept while the library is the same. */
export function useLibraryFoldersHosts(libraryId: number, name: string): readonly SearchedHost[] {
  const { api } = useServices();
  return useMemo(() => [libraryFoldersHost(api, libraryId, name)], [api, libraryId, name]);
}

/**
 * The library's folders as search's machine, named name, its paths written from the library's top
 * ("/2024/Summer"), as Browse's path field writes them.
 */
function libraryFoldersHost(api: Api, libraryId: number, name: string): SearchedHost {
  return {
    name,
    isAnswering: true,
    folders: (signal) => libraryFolders(api, libraryId, signal),
  };
}

/**
 * The library's folders, the top's first, then each found folder's in the order found: a page for
 * each folder read, its folders' paths; a folder that can't be read counted as unread, the walk going
 * on without what is below it.
 */
async function* libraryFolders(
  api: Api,
  libraryId: number,
  signal: AbortSignal,
): AsyncIterable<FoundFolders> {
  const toRead: (string | undefined)[] = [undefined];
  for (let folder = toRead.shift(); ; folder = toRead.shift()) {
    const read = await api.GET("/libraries/{id}/folders", {
      params: {
        path: { id: libraryId },
        query: { sort: "name", ...(folder === undefined ? {} : { folder }) },
      },
      signal,
    });
    const found = (read.data?.subfolders ?? []).map((subfolder) => subfolder.path);
    toRead.push(...found);
    yield {
      paths: found.map((path) => `/${path}`),
      unreadCount: read.data === undefined ? 1 : 0,
      isDone: toRead.length === 0,
    };
    if (toRead.length === 0) {
      return;
    }
  }
}
