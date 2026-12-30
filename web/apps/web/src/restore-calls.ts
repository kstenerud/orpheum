// SPDX-License-Identifier: MPL-2.0

/**
 * A restore's four requests (file-picker.md §9.1, §9.4): the backups' folders, the check of the one
 * chosen, its Cancel, and Restore. An admin's are asked signed in; a new server's carry the setup
 * code in their bodies, never the address, and ask no own password. restore-flow.ts drives either,
 * given as a parameter; the setup page checks the code with the new server's first.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent, newIdempotencyKey } from "./idempotent.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import type { useServices } from "./services.ts";

/** One of the two folders a backup is restored from, and its files, newest first. */
export type RestorePlace = components["schemas"]["RestorePlaceBody"];
/** What the check found in the backup chosen: the question's facts. */
export type RestoreCheck = components["schemas"]["CheckRestoreOutputBody"];

/** The API, as the services give it. */
type Api = ReturnType<typeof useServices>["api"];

/** A backup's file, by its folder and its name. */
type BackupFile = Pick<components["schemas"]["CheckRestoreInputBody"], "place" | "name">;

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
  /** The backups' folders the server has (an empty directory is a folder it has not). */
  readonly files: (signal?: AbortSignal) => Promise<readonly RestorePlace[]>;
  readonly check: (file: BackupFile, signal: AbortSignal) => Promise<RestoreCheck>;
  readonly cancel: (checkId: string) => Promise<void>;
  /** Restore: its restoreId. */
  readonly restore: (order: RestoreOrder) => Promise<string>;
  /** Whether Restore asks the admin's own password: never on a new server, which has none (§9.4). */
  readonly isOwnPasswordAsked: boolean;
}

/** The folders the server has, of those listed. */
function placesHad(listed: { readonly places: RestorePlace[] | null }): readonly RestorePlace[] {
  return (listed.places ?? []).filter((place) => place.directory !== "");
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
    files: async (signal) =>
      placesHad(
        dataOrThrow(await api.GET("/backups/files", signal === undefined ? {} : { signal })),
      ),
    check: async (file, signal) =>
      dataOrThrow(
        await api.POST("/backups/restore/check", {
          body: file,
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
    files: async (signal) =>
      placesHad(
        dataOrThrow(
          await api.POST("/setup/backups/files", {
            body: { setupCode },
            ...(signal === undefined ? {} : { signal }),
            ...idempotent(newIdempotencyKey()),
          }),
        ),
      ),
    check: async (file, signal) =>
      dataOrThrow(
        await api.POST("/setup/backups/check", {
          body: { setupCode, ...file },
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
