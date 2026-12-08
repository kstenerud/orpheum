// SPDX-License-Identifier: MPL-2.0

/**
 * The server settings every client reads (GET /client-settings, D237), its first read the shell's
 * where the shell carried them (D476), for the shell (app.tsx).
 */

import type { components } from "@orpheum/sdk";

import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.tsx";
import { useResource, type ResourceOptions } from "./use-resource.ts";

/** The server's settings for clients, as GET /client-settings answers. */
export type ClientSettings = components["schemas"]["ClientSettingsBody"];

/** The client settings, read once, given stands for the first read where it is a value. */
export function useClientSettingsRead(
  given: ResourceOptions<ClientSettings>["given"],
): Resource<ClientSettings> {
  const { api } = useServices();
  const [clientSettings] = useResource(
    "client-settings",
    async () => dataOrThrow(await api.GET("/client-settings")),
    { given },
  );
  return clientSettings;
}
