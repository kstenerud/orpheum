// SPDX-License-Identifier: MPL-2.0

/**
 * A repoint's dry run (POST /repoints/preview, D429 §2): what saying a folder moved would do, asked
 * of the server, which changes nothing.
 */

import type { Api, components } from "@orpheum/sdk";

import type { Place } from "./file-browser.tsx";
import { idempotent, newIdempotencyKey } from "./idempotent.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.tsx";

/** A repoint's dry run, as the server answers it: what would move, and why it would be refused. */
export type RepointReport = components["schemas"]["RepointPreviewOutputBody"];

/**
 * Asks the server what saying from moved to to would do, changing nothing (D429 §2); a press of
 * Check, keyed as every click's request is (D244 §4).
 */
async function previewRepoint(api: Api, from: Place, to: Place): Promise<RepointReport> {
  return dataOrThrow(
    await api.POST("/repoints/preview", {
      ...idempotent(newIdempotencyKey()),
      body: {
        nodeName: from.nodeName,
        path: from.path,
        newNodeName: to.nodeName,
        newPath: to.path,
      },
    }),
  );
}

/** Asks for a repoint's dry run through this page's API (previewRepoint). */
export function useRepointPreview(): (from: Place, to: Place) => Promise<RepointReport> {
  const { api } = useServices();
  return (from, to) => previewRepoint(api, from, to);
}
