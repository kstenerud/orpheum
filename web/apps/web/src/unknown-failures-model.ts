// SPDX-License-Identifier: MPL-2.0

/** What unknown-failures.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import type { components } from "@orpheum/sdk/gen/api";
import type { Resource } from "./use-resource.ts";
import type { UnknownFailuresReport } from "./unknown-failures-read.ts";

export type Kind = components["schemas"]["UnknownFailureKindBody"];

/** The kinds the report lists; none while it is not read. */
export function reportedKinds(
  report: Resource<UnknownFailuresReport | undefined>,
): readonly Kind[] {
  return report.state === "loaded" ? (report.value?.kinds ?? []) : [];
}
