// SPDX-License-Identifier: MPL-2.0

/**
 * A file's sound offset for every person, an admin's to set (PUT /files/{id}/sound-offset, D537 §2),
 * in a module that reaches no player, so Diagnostics' Problem reports set it without loading hls.js.
 */

import type { Api } from "@orpheum/sdk/client";
import { useMemo } from "react";

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";

/**
 * Sets a file's sound offset for every person, an admin's alone (D537 §2, D754 §3): the one way to,
 * for 🔊's file timing (file-sound-offset.tsx) and a report's Apply to everyone alike
 * (system-problem-reports.tsx). It is a module of its own, which reaches no player, so the System
 * page sets it without loading hls.js.
 */
export async function setEveryonesSoundOffset(
  api: Api,
  fileId: number,
  soundOffsetMs: number,
): Promise<void> {
  throwIfRefused(
    await api.PUT("/files/{id}/sound-offset", {
      params: { path: { id: fileId } },
      body: { soundOffsetMs },
    }),
  );
}

/** Sets soundOffsetMs as fileId's offset for every person; fails with why the server refused it. */
export type SetEveryonesSoundOffset = (fileId: number, soundOffsetMs: number) => Promise<void>;

/** Setting a file's sound offset for every person, on the app's server. */
export function useEveryonesSoundOffset(): SetEveryonesSoundOffset {
  const { api } = useServices();
  return useMemo(
    () => (fileId: number, soundOffsetMs: number) =>
      setEveryonesSoundOffset(api, fileId, soundOffsetMs),
    [api],
  );
}
