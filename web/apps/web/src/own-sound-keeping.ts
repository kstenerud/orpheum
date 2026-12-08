// SPDX-License-Identifier: MPL-2.0

/**
 * Keeping the person's own sound choices as their preferences (PUT /me/preferences): the dialogue
 * boost and levelling for every file they play, and the range this device plays sound at.
 */

import type { Api, components } from "@orpheum/sdk";

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";

/** The range a device plays sound at (D336 §2, §5): the film's own, or narrowed for a quiet room. */
export type SoundRange = components["schemas"]["MyPreferencesBody"]["soundRange"];

/**
 * A choice of the person's own, which holds in every file they play: its name in PUT /me/preferences,
 * taken from the API's own body so a renamed field fails to compile rather than being refused.
 */
export type OwnChoice = keyof components["schemas"]["SetMyPreferencesInputBody"];

/** Keeps one of the person's own choices: the dialogue boost (D83, D222), levelling (D226). */
export async function keepOwnChoice(api: Api, choice: OwnChoice, isOn: boolean): Promise<void> {
  throwIfRefused(await api.PUT("/me/preferences", { body: { [choice]: isOn } }));
}

/** Keeps one of the person's own choices through this page's API (keepOwnChoice). */
export function useOwnChoiceKeeping(): (choice: OwnChoice, isOn: boolean) => Promise<void> {
  const { api } = useServices();
  return (choice, isOn) => keepOwnChoice(api, choice, isOn);
}

/** Keeps the range this device plays sound at, for every film it plays (D336 §5, D103). */
export function useSoundRangeKeeping(): (soundRange: SoundRange) => Promise<void> {
  const { api } = useServices();
  return async (soundRange) => {
    throwIfRefused(await api.PUT("/me/preferences", { body: { soundRange } }));
  };
}
