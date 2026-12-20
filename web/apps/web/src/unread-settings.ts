// SPDX-License-Identifier: MPL-2.0

/**
 * The settings this release does not read (GET /config/unused, D202 §2), as Settings' index lists
 * them, and an admin's deleting of one (DELETE /config/unused/{key}), which reads them again.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useTranslation } from "react-i18next";

import { dataOrThrow, problemText, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";
import { useResource } from "./use-resource.ts";

/** A setting this release does not read, as GET /config/unused lists it. */
export type UnreadSetting = components["schemas"]["UnusedBody"];

/** The settings this release does not read, and deleting one, which reads them again. */
export interface UnreadSettings {
  readonly listed: readonly UnreadSetting[];
  /**
   * Whether GET /config/unused answered, or failed: a failure lists none, as before, and holds
   * nothing, so Settings' index never waits on it for ever.
   */
  readonly isAnswered: boolean;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly remove: (key: string) => void;
}

/** Reads the settings this release does not read, deleting one only as a person asks (D202 §2). */
export function useUnreadSettings(): UnreadSettings {
  const { t } = useTranslation();
  const { api } = useServices();
  // Kept on reload: one deleted reads them again, and Settings' index, held until they answered,
  // must not go back to its Loading… for it.
  const [unread, reload] = useResource(
    "unused-settings",
    async () => dataOrThrow(await api.GET("/config/unused")),
    { isKeptOnReload: true },
  );
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const remove = (key: string): void => {
    runRequest(async () => {
      throwIfRefused(await api.DELETE("/config/unused/{key}", { params: { path: { key } } }));
      reload();
    });
  };
  const listed = unread.state === "loaded" ? (unread.value.unusedSettings ?? []) : [];
  return { listed, isAnswered: unread.state !== "loading", isBusy, problem, remove };
}
