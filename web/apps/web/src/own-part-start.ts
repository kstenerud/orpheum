// SPDX-License-Identifier: MPL-2.0

import { tabStorage } from "./browser-storage.ts";
import {
  importModuleAt,
  loadOwnPart,
  shellNote,
  shellWaitMs,
  type PageParts,
} from "./part-load.ts";

/**
 * Loads this page's own part of imports, the loader or the core's client (part-load.ts loadOwnPart),
 * on the page's window and document: the start of the page's entry (main.tsx).
 */
export async function loadThisPagesPart(imports: PageParts): Promise<void> {
  await loadOwnPart({ window, document }, imports, {
    tab: tabStorage(),
    reload: () => {
      window.location.reload();
    },
    wait: shellWaitMs,
    importAt: importModuleAt,
    note: shellNote(document),
  });
}
