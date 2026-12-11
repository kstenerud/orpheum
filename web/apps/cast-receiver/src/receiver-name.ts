// SPDX-License-Identifier: MPL-2.0

import { buildOfPage } from "@orpheum/sdk-web";

/** The receiver's codebase's name, said in each hello beside its release (D675 §6). */
export const receiverName = "orpheum-cast";

/**
 * What the receiver says of itself in each hello (D675 §6): its name, and its release, the build its
 * page names (vite.config.ts), none in the dev loop.
 */
export function receiverClaims(page: Document): {
  readonly name: string;
  readonly release: string | undefined;
} {
  return { name: receiverName, release: buildOfPage(page) };
}
