// SPDX-License-Identifier: MPL-2.0

/**
 * Every failure of unknown cause, by kind, in full (GET /unknown-failures, D511 §6), as the Needs
 * attention pages read it: for an admin alone, nothing asked for anyone else (D511 §7).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { use } from "react";

import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";
import { IsAdminContext } from "./is-admin.ts";

/**
 * Every failure of unknown cause, for an admin; nothing is asked for anyone else (D511 §7), who
 * reads undefined.
 */
export function useUnknownFailures(): Resource<UnknownFailuresReport | undefined> {
  const { api } = useServices();
  const isAdmin = use(IsAdminContext);
  const [report] = useResource(
    isAdmin ? "unknown-failures" : "unknown-failures-not-admin",
    async () => (isAdmin ? dataOrThrow(await api.GET("/unknown-failures")) : undefined),
  );
  return report;
}

/** Every failure of unknown cause, by kind, in full, as GET /unknown-failures answers (D511 §6). */
export type UnknownFailuresReport = components["schemas"]["UnknownFailuresBody"];
