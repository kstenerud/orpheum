// SPDX-License-Identifier: MPL-2.0

/**
 * Making libraries (POST /libraries), as the create-library form (create-library.tsx) and the offer
 * of a library for each folder of a media folder (library-offer.tsx) do it, the libraries read
 * again after: with the hours the form starts from, out of the server's settings (server-config.ts),
 * and the folders the offer is made of (GET /nodes/{name}/folders, node-folders.ts).
 */

import { reportFailure, type components } from "@orpheum/sdk";
import { useEffect, useMemo, useState } from "react";

import { blankLibrary, libraryToCreate, type NewLibrary } from "./library-draft.ts";
import type { OfferRow } from "./library-offer-kinds.ts";
import { idempotent } from "./idempotent.ts";
import { useReadLibrariesAgain } from "./libraries-reached.ts";
import { listFolders } from "./node-folders.ts";
import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useServerSettings } from "./server-config.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource } from "./use-resource.ts";

/** A server setting, as /config lists it. */
export type Setting = components["schemas"]["SettingBody"];

/**
 * The hours between checks a new library starts with, as hoursOf reads them from the server's
 * settings: the one read of them Settings makes (useServerSettings), its kept answer shared. A
 * settings list hoursOf finds no hours in fails, as a read that failed, and the console is told it
 * once, as a failed read is (reportFailure); a failed read of the settings themselves was told as
 * it failed (useResource).
 */
export function useNewLibraryHours(
  hoursOf: (settings: readonly Setting[]) => number,
): Resource<number> {
  const settings = useServerSettings();
  const hours = useMemo((): Resource<number> => {
    if (settings.state !== "loaded") {
      return settings;
    }
    try {
      return { state: "loaded", value: hoursOf(settings.value) };
    } catch (cause: unknown) {
      return { state: "failed", cause };
    }
  }, [settings, hoursOf]);
  const hoursFailure =
    settings.state === "loaded" && hours.state === "failed" ? hours.cause : undefined;
  useEffect(() => {
    if (hoursFailure !== undefined) {
      reportFailure(hoursFailure);
    }
  }, [hoursFailure]);
  return hours;
}

/** The form's create, and how it is going. */
export interface LibraryCreate {
  /** Asks the server to create body; onCreated is told the new library's id. */
  readonly create: (body: NewLibrary, onCreated: (libraryId: number) => void) => void;
  readonly requestState: RequestState;
}

/** The create-library form's create; describe says why the server refused it. */
export function useLibraryCreate(describe: (cause: unknown) => string): LibraryCreate {
  const { api } = useServices();
  const requestState = useRequest(describe);
  const create = (body: NewLibrary, onCreated: (libraryId: number) => void): void => {
    requestState.runRequest(async (idempotencyKey) => {
      const created = dataOrThrow(
        await api.POST("/libraries", { body, ...idempotent(idempotencyKey) }),
      );
      onCreated(created.id);
    });
  };
  return { create, requestState };
}

/** The folders of one media folder, as offered. */
export interface Offer {
  readonly nodeName: string;
  readonly root: string;
  readonly rows: readonly OfferRow[];
}

/** A media folder on a node. */
export interface MediaFolder {
  readonly nodeName: string;
  readonly root: string;
}

/**
 * The offers of the media folders roots, each folder's listing read in turn; rowsOf makes a
 * listing's rows. A media folder with no folder, or not readable, offers nothing.
 */
export function useFolderOffers(
  roots: readonly MediaFolder[],
  rowsOf: (root: MediaFolder, folders: readonly string[]) => readonly OfferRow[],
): Resource<Offer[]> {
  const { api } = useServices();
  const [offers] = useResource(
    `library-offer:${JSON.stringify(roots)}`,
    async (): Promise<Offer[]> => {
      const found: Offer[] = [];
      for (const { nodeName, root } of roots) {
        const listing = await listFolders(api, { nodeName, path: root });
        if (listing.state === "readable" && listing.folders.length > 0) {
          found.push({ nodeName, root, rows: rowsOf({ nodeName, root }, listing.folders) });
        }
      }
      return found;
    },
  );
  return offers;
}

/** What one press made and what the server refused: the paths made, and why each other was not. */
interface Made {
  readonly made: ReadonlySet<string>;
  readonly problems: ReadonlyMap<string, string>;
}

/** The offer's press, what it made, the rows still to make, and whether it is running. */
export type OfferedLibrariesMade = Made & {
  readonly ticked: readonly OfferRow[];
  readonly make: () => void;
  readonly isBusy: boolean;
};

/** The library a ticked offered row is made as. */
function offeredLibrary(row: OfferRow): NewLibrary {
  return libraryToCreate({
    ...blankLibrary(),
    // One press makes it, so the form's question is not asked: a file added later is
    // noticed, as a person at their first library expects (the owner, 2026-11-29).
    changeDetection: "watch",
    name: row.name,
    kind: row.kind,
    nodeName: row.nodeName,
    rootPaths: [row.path],
  });
}

/**
 * The press that makes each ticked row's library; one refused is named, in the words describe
 * gives, the others made. onMade is told once every ticked library was.
 */
export function useOfferedLibrariesMade(
  rows: readonly OfferRow[],
  asked: { readonly onMade: () => void; readonly describe: (cause: unknown) => string },
): OfferedLibrariesMade {
  const { api } = useServices();
  const { onMade, describe } = asked;
  const readLibrariesAgain = useReadLibrariesAgain();
  const [result, setResult] = useState<Made>(() => ({ made: new Set(), problems: new Map() }));
  const request = useRequest(describe);
  const ticked = rows.filter((row) => row.isTicked && !result.made.has(row.path));
  const make = (): void => {
    request.runRequest(async (idempotencyKey) => {
      const nowMade = new Set(result.made);
      const nowProblems = new Map<string, string>();
      for (const row of ticked) {
        try {
          dataOrThrow(
            await api.POST("/libraries", {
              body: offeredLibrary(row),
              ...idempotent(`${idempotencyKey}:${row.path}`),
            }),
          );
          nowMade.add(row.path);
        } catch (cause: unknown) {
          nowProblems.set(row.path, describe(cause));
        }
      }
      setResult({ made: nowMade, problems: nowProblems });
      if (nowMade.size > result.made.size) {
        readLibrariesAgain();
      }
      if (nowProblems.size === 0) {
        onMade();
      }
    });
  };
  return { ...result, ticked, make, isBusy: request.isBusy };
}
