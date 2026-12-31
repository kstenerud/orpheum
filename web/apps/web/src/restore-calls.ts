// SPDX-License-Identifier: MPL-2.0

/**
 * A restore's five requests (file-picker.md §9.1, §9.4, D888): the places the picker opens at and a
 * backup's endings, a folder anywhere the server can read, the check of the backup chosen by its
 * absolute path, its Cancel, and Restore. An admin's are asked signed in; a new server's carry the
 * setup code in their bodies, never the address, and ask no own password. restore-flow.ts drives
 * either, given as a parameter; the setup page checks the code with the new server's first.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import type { useServices } from "./services.ts";

/** One of the two folders a backup is restored from: the backups folder, and the copies beside it. */
type RestorePlace = components["schemas"]["RestorePlaceBody"];
/** A folder on the server's machine as the restore's picker lists it. */
export type RestoreFolder = components["schemas"]["RestoreFolderBody"];
/** What the check found in the backup chosen: the question's facts. */
export type RestoreCheck = components["schemas"]["CheckRestoreOutputBody"];

/** Where the picker opens, and the endings a backup's name has, which alone let Use be pressed. */
export interface RestorePlaces {
  /** The places the server has (an empty directory is a place it has not). */
  readonly places: readonly RestorePlace[];
  readonly backupEndings: readonly string[];
}

/** The API, as the services give it. */
type Api = ReturnType<typeof useServices>["api"];

/**
 * What Restore sends: the check, the admin's own password, and the keys' password where it is asked,
 * or the tick to restore without it.
 */
interface RestoreOrder {
  readonly checkId: string;
  readonly ownPassword: string;
  readonly keysPassword: string | undefined;
  readonly isWithoutKeys: boolean;
}

/** The restore's requests, each failing with the server's refusal. */
export interface RestoreCalls {
  readonly places: (signal?: AbortSignal) => Promise<RestorePlaces>;
  /** A folder by its absolute path on the server's machine (D888). */
  readonly folder: (path: string, signal: AbortSignal) => Promise<RestoreFolder>;
  /** The check of a backup by its absolute path on the server's machine (D888). */
  readonly check: (path: string, signal: AbortSignal) => Promise<RestoreCheck>;
  readonly cancel: (checkId: string) => Promise<void>;
  /** Restore: its restoreId. */
  readonly restore: (order: RestoreOrder) => Promise<string>;
  /** Whether Restore asks the admin's own password: never on a new server, which has none (§9.4). */
  readonly isOwnPasswordAsked: boolean;
}

/** The places the server has, of those listed, and a backup's endings. */
function placesHad(listed: components["schemas"]["RestorePlacesOutputBody"]): RestorePlaces {
  return {
    places: (listed.places ?? []).filter((place) => place.directory !== ""),
    backupEndings: listed.backupEndings ?? [],
  };
}

/** The keys' password or the tick, as an order names them. */
function keysOf(
  order: RestoreOrder,
): Pick<components["schemas"]["AskRestoreInputBody"], "keysPassword" | "withoutKeys"> {
  return {
    ...(order.keysPassword === undefined ? {} : { keysPassword: order.keysPassword }),
    ...(order.isWithoutKeys ? { withoutKeys: true } : {}),
  };
}

/** An admin's restore, from Updates and backups (§9.1). */
export function adminRestoreCalls(api: Api): RestoreCalls {
  return {
    places: async (signal) =>
      placesHad(
        dataOrThrow(await api.GET("/backups/places", signal === undefined ? {} : { signal })),
      ),
    folder: async (path, signal) =>
      dataOrThrow(await api.GET("/backups/folder", { params: { query: { path } }, signal })),
    check: async (path, signal) =>
      dataOrThrow(
        await api.POST("/backups/restore/check", {
          body: { path },
          signal,
          ...idempotent(newIdempotencyKey()),
        }),
      ),
    cancel: async (checkId) => {
      throwIfRefused(
        await api.DELETE("/backups/restore/check/{checkId}", { params: { path: { checkId } } }),
      );
    },
    restore: async (order) =>
      dataOrThrow(
        await api.POST("/backups/restore", {
          body: { checkId: order.checkId, ownPassword: order.ownPassword, ...keysOf(order) },
          ...idempotent(newIdempotencyKey()),
        }),
      ).restoreId,
    isOwnPasswordAsked: true,
  };
}

/** A new server's restore, from its first page, every call carrying setupCode in its body (§9.4). */
export function setupRestoreCalls(api: Api, setupCode: string): RestoreCalls {
  return {
    places: async (signal) =>
      placesHad(
        dataOrThrow(
          await api.POST("/setup/backups/places", {
            body: { setupCode },
            ...(signal === undefined ? {} : { signal }),
            ...idempotent(newIdempotencyKey()),
          }),
        ),
      ),
    folder: async (path, signal) =>
      dataOrThrow(
        await api.POST("/setup/backups/folder", {
          body: { setupCode, path },
          signal,
          ...idempotent(newIdempotencyKey()),
        }),
      ),
    check: async (path, signal) =>
      dataOrThrow(
        await api.POST("/setup/backups/check", {
          body: { setupCode, path },
          signal,
          ...idempotent(newIdempotencyKey()),
        }),
      ),
    cancel: async (checkId) => {
      throwIfRefused(
        await api.POST("/setup/backups/cancel", {
          body: { setupCode, checkId },
          ...idempotent(newIdempotencyKey()),
        }),
      );
    },
    restore: async (order) =>
      dataOrThrow(
        await api.POST("/setup/backups/restore", {
          body: { setupCode, checkId: order.checkId, ...keysOf(order) },
          ...idempotent(newIdempotencyKey()),
        }),
      ).restoreId,
    isOwnPasswordAsked: false,
  };
}
