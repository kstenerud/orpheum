// SPDX-License-Identifier: MPL-2.0

/**
 * Keeping the person's own sound choices as their preferences (PUT /me/preferences): the dialogue
 * boost and levelling for every file they play, and the range this device plays sound at.
 */

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";

import { putMyPreferences } from "./my-preferences.ts";
import { useServices } from "./services.ts";

/** The range a device plays sound at (D336 §2, §5): the film's own, or narrowed for a quiet room. */
export type SoundRangeMode = components["schemas"]["MyPreferencesBody"]["soundRangeMode"];

/**
 * A choice of the person's own, which holds in every file they play: its name in PUT /me/preferences,
 * taken from the API's own body so a renamed field fails to compile rather than being refused.
 */
export type OwnChoice = keyof components["schemas"]["SetMyPreferencesInputBody"];

/** Keeps one of the person's own choices: the dialogue boost (D83, D222). */
export async function keepOwnChoice(api: Api, choice: OwnChoice, isOn: boolean): Promise<void> {
  await putMyPreferences(api, { [choice]: isOn });
}

/** Keeps one of the person's own choices through this page's API (keepOwnChoice). */
export function useOwnChoiceKeeping(): (choice: OwnChoice, isOn: boolean) => Promise<void> {
  const { api } = useServices();
  return (choice, isOn) => keepOwnChoice(api, choice, isOn);
}

/** Keeps the range this device plays sound at, for every film it plays (D336 §5, D103). */
export function useSoundRangeModeKeeping(): (soundRangeMode: SoundRangeMode) => Promise<void> {
  const { api } = useServices();
  return (soundRangeMode) => putMyPreferences(api, { soundRangeMode });
}

/** The ranges, in the order the Sound menu offers them, widest first. */
export const soundRangeModes: readonly SoundRangeMode[] = ["full", "light", "night"];

/** One of the person's own choices as it stands: on or off, the way to switch it, and what failed. */
export interface OwnChoiceState {
  readonly isOn: boolean;
  readonly switchTo: (isOn: boolean) => void;
  /** Why keeping the last switch failed, in the viewer's words; undefined while nothing has. */
  readonly problem: string | undefined;
}

/** The device's range as it stands, the way to choose another, and what failed. */
export interface SoundRangeModeState {
  readonly current: SoundRangeMode;
  readonly choose: (soundRangeMode: SoundRangeMode) => void;
  /** Why keeping the last choice failed, in the viewer's words; undefined while nothing has. */
  readonly problem: string | undefined;
}
