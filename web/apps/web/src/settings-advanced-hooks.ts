// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of settings-advanced.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./settings-words.ts";
import { useFlag } from "./browser-flags.ts";

/**
 * Where this browser keeps that Advanced settings opens without its warning, the person having
 * unticked "Ask me each time" (ruling K51): "1", or absent to ask.
 */
export const isAdvancedWarningSkippedKey = "orpheum.settings.isAdvancedWarningSkipped";

/** Whether this browser shouldAsk before showing Advanced settings, and what changes that. */
export function useAsksEachTime(): readonly [boolean, (shouldAsk: boolean) => void] {
  const [isSkipped, skip] = useFlag(isAdvancedWarningSkippedKey);
  return [
    !isSkipped,
    (shouldAsk: boolean): void => {
      skip(!shouldAsk);
    },
  ];
}
