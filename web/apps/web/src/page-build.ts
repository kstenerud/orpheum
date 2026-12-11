// SPDX-License-Identifier: MPL-2.0

// The build the page is from, read from its meta element: @orpheum/sdk-web's, which the cast receiver reads too.
import { buildOfPage } from "@orpheum/sdk-web/page-build";

export { buildMetaName, buildOfPage } from "@orpheum/sdk-web/page-build";

/** The web client's codebase's name, said in each hello and in D586's question (D675 §6). */
export const pageClientName = "orpheum-web";

/**
 * What the page says of itself in each hello (D675 §6): its name, and its release, the build its
 * meta element names, none in the dev loop.
 */
export function pageClaims(page: Document): {
  readonly name: string;
  readonly release: string | undefined;
} {
  return { name: pageClientName, release: buildOfPage(page) };
}
