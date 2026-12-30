// SPDX-License-Identifier: MPL-2.0

/**
 * Browse's search's one machine (file-picker.md §6, §12): its library, whose folders are its own
 * places in the server's database, so searching them reads no disk. Its walk is
 * `GET /libraries/{id}/folder-names`, a page at a time, as the picker's is a node's.
 */

import { useMemo } from "react";

import type { Api } from "@orpheum/sdk/client";

import type { SearchedHost } from "./file-picker-finding.ts";
import type { FoundFolders } from "./file-picker-state.ts";
import { dataOrThrow } from "./problem.ts";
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
 * The library's folders, a page at a time from the start, each page asked from the last path the one
 * before gave, until the server says it gave them all. The server reads them from its database, so no
 * folder goes unread; a page it fails ends the walk, the library then not answering.
 */
async function* libraryFolders(
  api: Api,
  libraryId: number,
  signal: AbortSignal,
): AsyncGenerator<FoundFolders, void, undefined> {
  let cursor = "";
  for (;;) {
    const page = dataOrThrow(
      await api.GET("/libraries/{id}/folder-names", {
        params: { path: { id: libraryId }, query: cursor === "" ? {} : { cursor } },
        signal,
      }),
    );
    yield {
      paths: (page.paths ?? []).map((path) => `/${path}`),
      unreadCount: 0,
      isDone: page.isDone,
    };
    if (page.isDone || page.nextCursor === undefined) {
      return;
    }
    cursor = page.nextCursor;
  }
}
