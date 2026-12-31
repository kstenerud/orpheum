// SPDX-License-Identifier: MPL-2.0

/**
 * What the server knows of an update, for its admins (GET /system/update; security-updates.md), as
 * the client reads it: the shell's kept read, again each time the page is shown and every ten
 * minutes (D462 §10.9), and a screen's own single read where no shell holds one; and Check now's
 * reading of the release record at once (POST /system/update/check).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { reportFailure } from "@orpheum/sdk/problem";
import { useRef } from "react";

import { idempotent } from "@orpheum/sdk/idempotent";
import { shownAndEveryPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useShellPart } from "./shell-read.ts";
import { useRequest } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** What the server knows of an update, for its admins (GET /system/update; security-updates.md). */
export type Update = components["schemas"]["UpdateBody"];

/** How often a shown page reads the update state again (D462 §10.9): ten minutes. */
export const updateReadEveryMs: number = 10 * 60 * 1000;

/** The update state's poller: when the page is shown again, and every ten minutes (D462 §10.9). */
const updatePoller = shownAndEveryPoller(updateReadEveryMs);

/** The update state as read, and how to read it again now. */
export interface UpdateRead {
  readonly update: Resource<Update | undefined>;
  readonly readAgain: () => void;
}

/**
 * The shell's read of the update state, for an admin: again each time the page is shown and every
 * ten minutes. A read that fails keeps what was read before, so a moment offline takes no mark
 * away. Nothing is asked for anyone else, whom the server would refuse. The shell's read says it
 * first (D476).
 */
export function useKeptUpdateRead(isAdmin: boolean): UpdateRead {
  const { api } = useServices();
  const lastReadRef = useRef<Update>(undefined);
  const fromShell = useShellPart((shell) => shell.update);
  const shellUpdate =
    fromShell === undefined || fromShell === "waiting" ? undefined : fromShell.value;
  const [update, readAgain] = useResource(
    isAdmin ? "system-update" : "system-update-not-admin",
    async (signal) => {
      if (!isAdmin) {
        return undefined;
      }
      try {
        lastReadRef.current = dataOrThrow(
          await api.GET("/system/update", { signal: signal ?? null }),
        );
      } catch (cause) {
        lastReadRef.current ??= shellUpdate;
        if (lastReadRef.current === undefined) {
          throw cause;
        }
        reportFailure(cause);
      }
      return lastReadRef.current;
    },
    isAdmin ? { poller: updatePoller, given: fromShell } : {},
  );
  return { update, readAgain };
}

/** A screen's own single read of the update state, made only when isAsked; undefined otherwise. */
export function useOwnUpdateRead(isAsked: boolean): Resource<Update | undefined> {
  const { api } = useServices();
  const [update] = useResource(isAsked ? "system-update" : "system-update-not-read", async () =>
    isAsked ? dataOrThrow(await api.GET("/system/update")) : undefined,
  );
  return update;
}

/** Check now's request: whether it runs, why it failed, and asking it. */
export interface UpdateCheck {
  readonly isBusy: boolean;
  /** Why the last check failed, in the words describeFailure gave; undefined otherwise. */
  readonly problem: string | undefined;
  /** Has the server read the release record now, then calls onChecked with what it found. */
  readonly check: (onChecked: (answer: Update) => void) => void;
}

/** Checking for an update now, a failure told in describeFailure's words. */
export function useUpdateCheck(describeFailure: (cause: unknown) => string): UpdateCheck {
  const { api } = useServices();
  const { isBusy, problem, runRequest } = useRequest(describeFailure);
  return {
    isBusy,
    problem,
    check: (onChecked) => {
      runRequest(async (idempotencyKey) => {
        onChecked(dataOrThrow(await api.POST("/system/update/check", idempotent(idempotencyKey))));
      });
    },
  };
}
