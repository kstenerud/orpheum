// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk";

import { throwIfRefused } from "./problem.ts";

/**
 * Sets a file's sound offset for every person, an admin's (D537 §2): the one way to, for the Sound
 * menu's Make it everyone's (file-sound-offset.tsx) and a report's Apply to everyone alike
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
