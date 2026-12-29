// SPDX-License-Identifier: MPL-2.0

/** The gallery's made-up folder walks for the picker's search (file-picker.md §6): no server is read. */

import type { FoundFolders, PickerHost } from "./file-picker-state.ts";

/**
 * A machine's folders found for search (file-picker.md §6): the pages given at once, then, where
 * isEndless, a walk that never ends until the picker closes; a walk that throws, where pages is an
 * Error, a machine not answering.
 */
export function walk(
  pages: readonly FoundFolders[] | Error,
  isEndless = false,
): Pick<PickerHost, "folders"> {
  return {
    async *folders(signal) {
      if (pages instanceof Error) {
        throw pages;
      }
      yield* pages;
      if (isEndless) {
        await new Promise((resolve) => {
          signal.addEventListener("abort", resolve);
        });
      }
    },
  };
}
