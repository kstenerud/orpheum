// SPDX-License-Identifier: MPL-2.0

import { useEffect, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/**
 * Gives the element in ref focus, with the browser's ring, as it is first drawn: a device code's
 * question's No (loader-device-code.tsx), a device's name field as its renaming opens
 * (your-devices.tsx).
 */
export function useFocusedAsDrawn(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    focusWithTheBrowsersRing(ref.current);
  }, [ref]);
}
