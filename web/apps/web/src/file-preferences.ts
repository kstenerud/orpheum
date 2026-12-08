// SPDX-License-Identifier: MPL-2.0

/**
 * A person's own preferences for one file, as their account keeps them (PUT /files/{id}/preferences):
 * the audio track they chose (D230) and the file's sound timing (D537 §2), with the Sound menu's
 * Make it everyone's, which sets every person's timing and forgets the admin's own (D537 §3).
 */

import type { Api, components } from "@orpheum/sdk";
import { useMemo } from "react";

import { setEveryonesSoundOffset } from "./everyones-sound-offset.ts";
import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";

/** A change to a person's preferences for a file: the fields it names, the rest left as they are. */
type FilePreferencesChange = components["schemas"]["SetFilePreferencesInputBody"];

/**
 * Writes change to the person's preferences for the file fileId, the one write of them that every
 * purpose's own (here, and file-subtitle-keeping.ts's) goes through; fails with why it was refused.
 */
export async function putFilePreferences(
  api: Api,
  fileId: number,
  change: FilePreferencesChange,
): Promise<void> {
  throwIfRefused(
    await api.PUT("/files/{id}/preferences", { params: { path: { id: fileId } }, body: change }),
  );
}

/**
 * Keeps a person's choice of an audio track in a file. Its language is their last choice in the
 * file's work, which the work's unwatched files start with (D230).
 */
export async function keepAudioChoice(api: Api, fileId: number, streamId: number): Promise<void> {
  await putFilePreferences(api, fileId, { audioChoice: { streamId } });
}

/** Keeps the person's own offset for a file (D537 §2), which overrides every person's for them. */
async function keepOwnFileOffset(api: Api, fileId: number, soundOffsetMs: number): Promise<void> {
  await putFilePreferences(api, fileId, { soundOffsetMs });
}

/**
 * Makes ms the file's offset for every person, an admin's (D537 §3), then forgets the admin's own,
 * which now says the same, so a later change for everyone reaches them too. The setting itself is
 * everyones-sound-offset.ts's, a module the System page reaches without this one's player.
 */
async function makeEveryones(api: Api, fileId: number, soundOffsetMs: number): Promise<void> {
  await setEveryonesSoundOffset(api, fileId, soundOffsetMs);
  await putFilePreferences(api, fileId, { isSoundOffsetEveryones: true });
}

/** The writes of a person's preferences for a file; each fails with why the server refused it. */
export interface FilePreferenceWrites {
  /** Keeps the audio track chosen, streamId, as the person's for fileId. */
  readonly keepAudioChoice: (fileId: number, streamId: number) => Promise<void>;
  /** Keeps soundOffsetMs as the person's own timing for fileId. */
  readonly keepOwnSoundOffset: (fileId: number, soundOffsetMs: number) => Promise<void>;
  /** Makes soundOffsetMs every person's timing for fileId, and forgets the admin's own. */
  readonly makeSoundOffsetEveryones: (fileId: number, soundOffsetMs: number) => Promise<void>;
}

/** The writes of the signed-in person's preferences for a file, on the app's server. */
export function useFilePreferenceWrites(): FilePreferenceWrites {
  const { api } = useServices();
  return useMemo(
    () => ({
      keepAudioChoice: async (fileId, streamId) => {
        await keepAudioChoice(api, fileId, streamId);
      },
      keepOwnSoundOffset: async (fileId, soundOffsetMs) => {
        await keepOwnFileOffset(api, fileId, soundOffsetMs);
      },
      makeSoundOffsetEveryones: async (fileId, soundOffsetMs) => {
        await makeEveryones(api, fileId, soundOffsetMs);
      },
    }),
    [api],
  );
}
