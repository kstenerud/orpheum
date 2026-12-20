// SPDX-License-Identifier: MPL-2.0

/**
 * The admin's list of files that failed (D583), as failed-files.tsx shows it: read from GET
 * /failed-files, and looked at (PUT /failed-files/looked-at), after which what needs the admin is
 * read again, so its line of files that failed goes.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useCallback, useEffect } from "react";

import { useNeedsAttention } from "./needs-attention-read.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useResource } from "./use-resource.ts";

/** One file and one thing that failed of it, as GET /failed-files lists it (D583). */
export type FailedFile = components["schemas"]["FailedFileBody"];

/** The files that failed, and how to say the admin has looked at them. */
export interface FailedFilesRead {
  /** The files that failed, the newest failure first. */
  readonly files: Resource<readonly FailedFile[]>;
  /**
   * Keeps that the admin has looked at the list, no file unseen until one fails again, then reads
   * what needs the admin again. A look that is not kept leaves the line where it was, to be looked
   * at again. The same function every time the server is the same.
   */
  readonly lookAt: () => void;
}

/** The files that failed, as the admin's list reads them, and the look at them. */
export function useFailedFiles(): FailedFilesRead {
  const { api } = useServices();
  const [files] = useResource(
    "failed-files",
    async (): Promise<readonly FailedFile[]> =>
      dataOrThrow(await api.GET("/failed-files")).files ?? [],
  );
  const [, readAttentionAgain] = useNeedsAttention();
  const lookAt = useCallback((): void => {
    const look = async (): Promise<void> => {
      throwIfRefused(await api.PUT("/failed-files/looked-at"));
    };
    look().then(readAttentionAgain, () => undefined);
  }, [api, readAttentionAgain]);
  return { files, lookAt };
}

/**
 * Tells the server, with lookAt, that the admin has looked at the files that failed once files shows
 * one failed since they last looked (D583), so what needs the admin no longer lists them.
 */
export function useLooksAtFailuresShown(
  files: Resource<readonly FailedFile[]>,
  lookAt: () => void,
): void {
  const isAnyUnseen = files.state === "loaded" && files.value.some((file) => file.isUnseen);
  useEffect(() => {
    if (isAnyUnseen) {
      lookAt();
    }
  }, [isAnyUnseen, lookAt]);
}
