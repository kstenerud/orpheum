// SPDX-License-Identifier: MPL-2.0

/**
 * Making libraries (POST /libraries), as the create-library form (create-library.tsx) and the offer
 * of a library for each folder of a media folder (library-offer.tsx) do it, the libraries read
 * again after: with the hours the form starts from, out of the server's settings (server-config.ts),
 * and the folders the offer is made of (GET /nodes/{name}/folders, node-folders.ts).
 */

import { reportFailure } from "@orpheum/sdk/problem";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  changeWarnings,
  makeOrHold,
  type ChangeWarning,
  type WarnedChange,
} from "./change-preview.ts";
import { blankLibrary, libraryToCreate, type NewLibrary } from "./library-draft.ts";
import type { OfferRow } from "./library-offer-kinds.ts";
import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { useReadLibrariesAgain } from "./libraries-reached.ts";
import { listFolders } from "./node-folders.ts";
import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useServerSettings } from "./server-config.ts";
import type { Setting } from "./setting-values.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource } from "./use-resource.ts";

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
  /** A create whose preview warned of something, held for the admin's answer (D671 §6). */
  readonly held: WarnedChange | undefined;
  readonly dismiss: () => void;
}

/**
 * The create-library form's create; describe says why the server refused it. It asks what creating
 * would do first (POST /libraries/preview, D671 §6): creates at once where nothing moves, else holds
 * the create until the admin goes on. A refusal of the preview is the create's.
 */
export function useLibraryCreate(describe: (cause: unknown) => string): LibraryCreate {
  const { api } = useServices();
  const { t } = useTranslation();
  const requestState = useRequest(describe);
  const [held, setHeld] = useState<WarnedChange | undefined>(undefined);
  const create = (body: NewLibrary, onCreated: (libraryId: number) => void): void => {
    const make = async (idempotencyKey: string): Promise<void> => {
      const created = dataOrThrow(
        await api.POST("/libraries", { body, ...idempotent(idempotencyKey) }),
      );
      onCreated(created.id);
    };
    requestState.runRequest(async (idempotencyKey) => {
      await makeOrHold(t, {
        preview: async () =>
          dataOrThrow(
            await api.POST("/libraries/preview", { body, ...idempotent(newIdempotencyKey()) }),
          ),
        make: () => make(idempotencyKey),
        hold: (warnings) => {
          setHeld({
            warnings,
            go: () => {
              requestState.runRequest(make);
            },
          });
        },
      });
    });
  };
  return {
    create,
    requestState,
    held,
    dismiss: () => {
      setHeld(undefined);
    },
  };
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
  /** A press whose previews warned of something, held for the admin's answer (D671 §6). */
  readonly held: WarnedChange | undefined;
  readonly dismiss: () => void;
};

/**
 * What making each of rows would do (POST /libraries/preview, D671 §6): every warning, and why the
 * server refused a row's, by its path, in describe's words.
 */
async function previewOffered(
  api: ReturnType<typeof useServices>["api"],
  asked: {
    readonly rows: readonly OfferRow[];
    readonly t: ReturnType<typeof useTranslation>["t"];
    readonly describe: (cause: unknown) => string;
  },
): Promise<{ warnings: ChangeWarning[]; problems: Map<string, string> }> {
  const warnings: ChangeWarning[] = [];
  const problems = new Map<string, string>();
  for (const row of asked.rows) {
    try {
      const preview = dataOrThrow(
        await api.POST("/libraries/preview", {
          body: offeredLibrary(row),
          ...idempotent(newIdempotencyKey()),
        }),
      );
      warnings.push(...changeWarnings(asked.t, preview));
    } catch (cause: unknown) {
      problems.set(row.path, asked.describe(cause));
    }
  }
  return { warnings, problems };
}

/** The library a ticked offered row is made as. */
function offeredLibrary(row: OfferRow): NewLibrary {
  return libraryToCreate({
    ...blankLibrary(),
    // One press makes it, so the form's question is not asked: a file added later is
    // noticed, as a person at their first library expects (the owner, 2026-11-29).
    changeDetection: "watch",
    name: row.name,
    kind: row.kind,
    folders: [{ nodeName: row.nodeName, path: row.path }],
  });
}

/**
 * The press that makes each ticked row's library; one refused is named, in the words describe
 * gives, the others made. onMade is told once every ticked library was. Each row's preview is asked
 * first (D671 §6): a row whose preview is refused is not made, and where any preview warns of
 * something, the press is held until the admin goes on.
 */
export function useOfferedLibrariesMade(
  rows: readonly OfferRow[],
  asked: { readonly onMade: () => void; readonly describe: (cause: unknown) => string },
): OfferedLibrariesMade {
  const { api } = useServices();
  const { t } = useTranslation();
  const { onMade, describe } = asked;
  const readLibrariesAgain = useReadLibrariesAgain();
  const [result, setResult] = useState<Made>(() => ({ made: new Set(), problems: new Map() }));
  const [held, setHeld] = useState<WarnedChange | undefined>(undefined);
  const request = useRequest(describe);
  const ticked = rows.filter((row) => row.isTicked && !result.made.has(row.path));
  const makeRows = async (
    toMake: readonly OfferRow[],
    sent: { readonly idempotencyKey: string; readonly refused: ReadonlyMap<string, string> },
  ): Promise<void> => {
    const now = await makeOffered(api, { rows: toMake, made: result.made, describe, ...sent });
    setResult(now);
    if (now.made.size > result.made.size) {
      readLibrariesAgain();
    }
    if (now.problems.size === 0) {
      onMade();
    }
  };
  const make = (): void => {
    request.runRequest(async (idempotencyKey) => {
      const { warnings, problems: refused } = await previewOffered(api, {
        rows: ticked,
        t,
        describe,
      });
      const toMake = ticked.filter((row) => !refused.has(row.path));
      if (warnings.length === 0 || toMake.length === 0) {
        await makeRows(toMake, { idempotencyKey, refused });
        return;
      }
      setHeld({
        warnings,
        go: () => {
          request.runRequest((key) => makeRows(toMake, { idempotencyKey: key, refused }));
        },
      });
    });
  };
  const dismiss = (): void => {
    setHeld(undefined);
  };
  return { ...result, ticked, make, isBusy: request.isBusy, held, dismiss };
}

/**
 * Makes each of rows' libraries, one after another, keyed under idempotencyKey: what is made with
 * made, and why each refused was not, beside the rows whose previews were refused.
 */
async function makeOffered(
  api: ReturnType<typeof useServices>["api"],
  asked: {
    readonly rows: readonly OfferRow[];
    readonly made: ReadonlySet<string>;
    readonly refused: ReadonlyMap<string, string>;
    readonly idempotencyKey: string;
    readonly describe: (cause: unknown) => string;
  },
): Promise<Made> {
  const nowMade = new Set(asked.made);
  const nowProblems = new Map(asked.refused);
  for (const row of asked.rows) {
    try {
      dataOrThrow(
        await api.POST("/libraries", {
          body: offeredLibrary(row),
          ...idempotent(`${asked.idempotencyKey}:${row.path}`),
        }),
      );
      nowMade.add(row.path);
    } catch (cause: unknown) {
      nowProblems.set(row.path, asked.describe(cause));
    }
  }
  return { made: nowMade, problems: nowProblems };
}
