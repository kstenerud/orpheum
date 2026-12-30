// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of debug-tools.tsx, kept apart from its view so that another view layer can take them (D895). */

import { createContext, use, useMemo, type Context } from "react";
import { useFlag } from "./browser-flags.ts";

/**
 * Where this browser keeps whether an admin's debug switch is on (Server › Developer, R72): off until
 * turned on, kept by this browser (D755 §4).
 */
export const isToolsShownKey = "orpheum.debug.isToolsShown";

/** The debug switch of this browser, as Server › Developer shows and turns it. */
export interface DebugSwitch {
  readonly isOn: boolean;
  readonly turn: (isOn: boolean) => void;
}

/** This device's debug switch, read from browser storage once and kept there at each turn. */
export function useDebugSwitch(): DebugSwitch {
  const [isOn, turn] = useFlag(isToolsShownKey);
  return useMemo(() => ({ isOn, turn }), [isOn, turn]);
}

/**
 * The Debug drawer's panel, given while an admin's debug switch is on on this device (R72, D755 §4),
 * and undefined for anyone else, a viewer above all (R4): every debug tool is drawn into it, never
 * inline, and drawn nowhere where it is undefined.
 */
export const DebugToolsContext: Context<HTMLElement | undefined> = createContext<
  HTMLElement | undefined
>(undefined);

/** Whether debug tools are shown: an admin's switch on, on this device. */
export function useShowsDebugTools(): boolean {
  return use(DebugToolsContext) !== undefined;
}
