// SPDX-License-Identifier: MPL-2.0

/**
 * The one write of the signed-in person's own preferences (PUT /me/preferences), which every
 * purpose's own goes through: autoplay (autoplay-choice.ts), where a library shows (library-shown-choice.ts), the sound choices (own-sound-keeping.ts) and a
 * Watch Together guest's sound (together-sound.ts). What follows a write is each purpose's own.
 */

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";

import { throwIfRefused } from "./problem.ts";

/** A change to the person's own preferences: the fields it names, the rest left as they are. */
type MyPreferencesChange = components["schemas"]["SetMyPreferencesInputBody"];

/** Writes change to the signed-in person's preferences; fails with why it was refused. */
export async function putMyPreferences(api: Api, change: MyPreferencesChange): Promise<void> {
  throwIfRefused(await api.PUT("/me/preferences", { body: change }));
}
