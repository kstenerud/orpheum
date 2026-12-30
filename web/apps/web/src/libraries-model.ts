// SPDX-License-Identifier: MPL-2.0

/** What libraries.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import "./libraries-words.ts";
import type { components } from "@orpheum/sdk/gen/api";

/** A library, as an admin sees it. */
export type Library = components["schemas"]["LibraryBody"];
