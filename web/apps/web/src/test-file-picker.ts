// SPDX-License-Identifier: MPL-2.0

import type { PickerHost, PickerListing } from "./file-picker-state.ts";

/** A readable listing, with what is given. */
export function listing(given: Partial<PickerListing> = {}): PickerListing {
  return {
    state: "readable",
    isStillWaiting: false,
    folders: [],
    files: [],
    hiddenCount: 0,
    linkCount: 0,
    unreadableNameCount: 0,
    isFilesCut: false,
    notAllowedFolders: [],
    notAllowedFiles: [],
    unlistedFileCount: 0,
    ...given,
  };
}

/** An answer that never comes: a disk waking. */
export const pending = "pending";

/**
 * A machine answering each path from listings, a picker's host as a test fakes it; a path it doesn't
 * have is missing.
 */
export function machine(
  name: string,
  listings: Readonly<Record<string, PickerListing | Error | typeof pending>>,
  given: Partial<PickerHost> = {},
): PickerHost {
  return {
    name,
    isAnswering: true,
    roots: [{ path: "/tank/media" }],
    list: (path) => {
      const answer = listings[path] ?? listing({ state: "missing" });
      if (answer === pending) {
        return new Promise<PickerListing>(() => undefined);
      }
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
    ...given,
  };
}
