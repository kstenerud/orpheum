// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of title-head.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useDeviceForm } from "./device-on-root.ts";

/**
 * Whether a title's art stands at the start of its words with the words wrapping round it and then
 * running the full width under it, as on a phone; else the art has a column and the words the next.
 */
export function useIsArtWrapped(): boolean {
  return useDeviceForm() === "phone";
}
