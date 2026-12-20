// SPDX-License-Identifier: MPL-2.0

/**
 * The folders in a folder on a node, as the server lists them (GET /nodes/{name}/folders): every
 * page, for the folder chooser (file-browser-choose.tsx, useChooserFolders) and the offer of a library for each folder
 * of a media folder (library-offer.tsx).
 */

import type { Api } from "@orpheum/sdk/client";
import { allPages } from "@orpheum/sdk/pages";

import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useResource } from "./use-resource.ts";

/** The folders in a folder on a node, every page of them, with the videos each holds where counted. */
export interface FolderListing {
  readonly path: string;
  readonly state: "readable" | "notAnswering" | "missing" | "failed";
  readonly folders: readonly string[];
  /**
   * How many videos each folder holds, in it and below it, by its name (D539 §7); a folder the
   * node did not count in time is absent, its count unknown, never 0.
   */
  readonly videoCounts: Readonly<Record<string, number>>;
  readonly failure?: string;
}

/**
 * Asks the server for the folders in a folder on a node (D359 §2): every page of them, the first
 * page's state and path with them all (D432 §3), and every page's counts (D539 §7).
 */
export async function listFolders(api: Api, place: Place): Promise<FolderListing> {
  let first: Omit<FolderListing, "folders" | "videoCounts"> | undefined;
  const counts: Record<string, number> = {};
  const folders = await allPages(async (query) => {
    const page = dataOrThrow(
      await api.GET("/nodes/{name}/folders", {
        params: { path: { name: place.nodeName }, query: { path: place.path, ...query } },
      }),
    );
    first ??= {
      path: page.path,
      state: page.state,
      ...(page.failure === undefined ? {} : { failure: page.failure }),
    };
    Object.assign(counts, page.videoCounts ?? {});
    return { entries: page.folders ?? [], nextCursor: page.nextCursor };
  });
  if (first === undefined) {
    throw new Error("the server answered no page of folders");
  }
  return { ...first, folders, videoCounts: counts };
}

/**
 * The folders in place, as the folder chooser reads them: every page (listFolders) under the
 * chooser's own key for the folder, and how to read them again.
 */
export function useChooserFolders(place: Place): [Resource<FolderListing>, () => void] {
  const { api } = useServices();
  return useResource(`choose-folder/${place.nodeName}:${place.path}`, () =>
    listFolders(api, place),
  );
}

/** A place a library folder can be: a node, and a path on it. */
export interface Place {
  readonly nodeName: string;
  readonly path: string;
}

/** The folder above path, as far as start, where browsing began: none above start. */
export function folderAbove(path: string, start: string): string | undefined {
  if (path === start) {
    return undefined;
  }
  const cut = path.lastIndexOf("/");
  return cut <= 0 ? "/" : path.slice(0, cut);
}

/** The folder name inside path. */
export function folderInside(path: string, name: string): string {
  return path === "/" ? `/${name}` : `${path}/${name}`;
}

/** A path's last name: the folder it names, or the path itself at a disk's top. */
export function folderName(path: string): string {
  return path.split("/").findLast((part) => part !== "") ?? path;
}
