// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of server-settings.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./settings-words.ts";
import { useCallback, useMemo } from "react";
import type { Setting, SettingValue } from "./setting-values.ts";

/**
 * A setting shown in a larger unit than the one it is kept in, the short page's sign-in lapse in days
 * where it is kept in hours (the plan's answer 2.2, D836): its label's key, naming the unit, and how
 * many of the kept unit make one shown.
 */
export interface SettingScale {
  readonly label: string;
  readonly storedUnitsPerShownUnit: number;
}

/** The setting in the larger unit: its value and start rounded, its bounds kept inside its own. */
function scaledSetting(setting: Setting, storedUnitsPerShownUnit: number): Setting {
  const shown = (value: unknown): unknown =>
    typeof value === "number" ? Math.round(value / storedUnitsPerShownUnit) : value;
  return {
    ...setting,
    value: shown(setting.value),
    startingValue: shown(setting.startingValue),
    ...(setting.minimum === undefined
      ? {}
      : { minimum: Math.ceil(setting.minimum / storedUnitsPerShownUnit) }),
    ...(setting.maximum === undefined
      ? {}
      : { maximum: Math.floor(setting.maximum / storedUnitsPerShownUnit) }),
  };
}

/** The setting in the unit it is shown in, and what saves a value shown in that unit. */
export function useScaled(
  kept: Setting,
  scale: SettingScale | undefined,
  onSave: (key: string, value: SettingValue) => void,
): { setting: Setting; save: (key: string, value: SettingValue) => void } {
  const setting = useMemo(
    () => (scale === undefined ? kept : scaledSetting(kept, scale.storedUnitsPerShownUnit)),
    [kept, scale],
  );
  const save = useCallback(
    (key: string, value: SettingValue): void => {
      onSave(
        key,
        scale !== undefined && typeof value === "number"
          ? value * scale.storedUnitsPerShownUnit
          : value,
      );
    },
    [onSave, scale],
  );
  return { setting, save };
}
