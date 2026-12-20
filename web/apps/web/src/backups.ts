// SPDX-License-Identifier: MPL-2.0

/**
 * The server's backups, as the System page shows and asks for them (D242 §5): the list (GET
 * /backups), read again on the background's changes and given by the page's own read where it holds
 * it, and asking for one now (POST /backups), a job.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "./idempotent.ts";
import { SystemSectionsContext, useSectionGiven } from "./page-sections.ts";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** The backups directory, its backups and where they are copied. */
export type Backups = components["schemas"]["BackupsOutputBody"];

/** The backups, and reading them again. */
export function useBackupsRead(): readonly [Resource<Backups>, () => void] {
  const { api } = useServices();
  return useResource("backups", async () => dataOrThrow(await api.GET("/backups")), {
    poller: useBackgroundChangesPoller(),
    given: useSectionGiven(SystemSectionsContext, (sections) => ({ value: sections.backups })),
  });
}

/** Asking for a backup: the request's state, and the action. */
export interface BackupMaking extends RequestState {
  /** Asks for a backup now, with the server's keys in it when shouldIncludeKey; then runs onAsked. */
  readonly makeBackup: (shouldIncludeKey: boolean, onAsked: () => void) => void;
}

/** Asking for a backup now, a refusal said in describeFailure's words. */
export function useBackupMaking(describeFailure: (cause: unknown) => string): BackupMaking {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    makeBackup: (shouldIncludeKey, onAsked) => {
      request.runRequest(async (idempotencyKey) => {
        dataOrThrow(
          await api.POST("/backups", {
            body: { includesKey: shouldIncludeKey },
            ...idempotent(idempotencyKey),
          }),
        );
        onAsked();
      });
    },
  };
}
