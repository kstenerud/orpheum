// SPDX-License-Identifier: MPL-2.0

/**
 * One library's files the scanner saw, of one filing or every one, as its Files page lists them
 * (files.tsx): read from GET /files a page at a time, and again as the server's state changes.
 */

import type { components } from "@orpheum/sdk/gen/api";
import type { paths } from "@orpheum/sdk/gen/api";
import { useCallback } from "react";

import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { usePages, type Page, type Pages } from "./use-pages.ts";

/** One file the scanner saw, as the server sends it. */
export type SeenFile = components["schemas"]["FileBody"];

/** The filings to show: one, or every one (""). */
export type FilingChoice =
  "" | "listed" | "extra" | "attached" | "skipped" | "errored" | "unidentified";

/** GET /files's query, the API's own, so a renamed parameter fails to compile (D227). */
type FilesQuery = NonNullable<paths["/files"]["get"]["parameters"]["query"]>;

/** The files of the library libraryId filed as filingFilter, read a page at a time. */
export function useLibraryFilesPages(
  libraryId: number,
  filingFilter: FilingChoice,
): Pages<SeenFile> {
  const { api } = useServices();
  const loadPage = useCallback(
    async (cursor: string): Promise<Page<SeenFile>> => {
      const query = {
        library: libraryId,
        filing: filingFilter,
        // The API's maximum, as on every list: a page that loads at once, of a list that is read a
        // page at a time.
        limit: 500,
        ...(cursor === "" ? {} : { cursor }),
      } satisfies FilesQuery;
      const filesPage = dataOrThrow(await api.GET("/files", { params: { query } }));
      return { items: filesPage.files ?? [], nextCursor: filesPage.nextCursor ?? "" };
    },
    [api, libraryId, filingFilter],
  );
  return usePages(loadPage, useBackgroundChangesPoller());
}
