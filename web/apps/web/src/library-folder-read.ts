// SPDX-License-Identifier: MPL-2.0

/**
 * A library's folder as Browse by folder reads it (library-folders.tsx): the folders in it and its
 * own videos, sorted as chosen, the whole of it in one answer (GET /libraries/{id}/folders, D475),
 * read again as the server's state changes.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { orderQuery, type SortChoice } from "./sort-choices.ts";
import { useResource } from "./use-resource.ts";

/** A library's folder as Browse shows it: the folders in it, and its own videos, each with its file. */
export interface LibraryFolder {
  readonly subfolders: readonly components["schemas"]["SubfolderBody"][];
  readonly videos: readonly components["schemas"]["FolderVideoBody"][];
}

/** The folder of the library libraryId, its top where undefined, sorted as choice says. */
export function useLibraryFolder(
  libraryId: number,
  folder: string | undefined,
  choice: SortChoice,
): [Resource<LibraryFolder>, () => void] {
  const { api } = useServices();
  // An other library's folder has no release date to sort by; its sorts never offer one.
  const sort = choice.sort === "released" ? "recorded" : choice.sort;
  return useResource(
    `browse-folder/${String(libraryId)}/${folder ?? ""}/${sort}/${choice.order}`,
    async (): Promise<LibraryFolder> => {
      const page = dataOrThrow(
        await api.GET("/libraries/{id}/folders", {
          params: {
            path: { id: libraryId },
            query: { sort, ...orderQuery(choice), ...(folder === undefined ? {} : { folder }) },
          },
        }),
      );
      return { subfolders: page.subfolders ?? [], videos: page.videos ?? [] };
    },
    { poller: useBackgroundChangesPoller() },
  );
}
