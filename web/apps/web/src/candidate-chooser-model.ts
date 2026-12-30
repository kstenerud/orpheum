// SPDX-License-Identifier: MPL-2.0

/** What candidate-chooser.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import type { TFunction } from "i18next";
import { providerProblemText } from "./problem.ts";

/**
 * Why looking up or choosing a match failed, in words a person can act on: the metadata
 * provider's reason (no key, a refused key, not answering) says who can fix it.
 */
export function identifyProblemText(t: TFunction, cause: unknown): string {
  return providerProblemText(t, cause, "identify.providerReason");
}
