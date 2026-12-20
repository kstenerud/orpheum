// SPDX-License-Identifier: MPL-2.0

/**
 * The server settings every client reads (GET /client-settings, D237), its first read the shell's
 * where the shell carried them (D476), for the shell (app.tsx).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { setReadyAheadPercent } from "@orpheum/sdk/ready-ahead";
import { useEffect, useState } from "react";

import { backgroundChangeWaits, changingWaitsPoller, clientWaits, type Poller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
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

/**
 * Has every player of the page wait, before it plays, by the server's margin on its next chunk's
 * load, once read (readyAheadOfNextChunkPercent; the SDK's ready-ahead.ts).
 */
export function useReadyAheadOfTheServer(
  read: components["schemas"]["ClientSettingsBody"] | undefined,
): void {
  const percent = read?.readyAheadOfNextChunkPercent;
  useEffect(() => {
    if (percent !== undefined) {
      setReadyAheadPercent(percent);
    }
  }, [percent]);
}

/**
 * The poller of screens showing what the server changes in the background, on the waits the
 * server's client settings say (D237); D237's starting waits until they are read. A longest wait
 * shorter than the first is the first. One poller for the page's life, which takes the waits read
 * from its next wait on: a new one started every polled screen again, so each read twice at the
 * start (the audit of 2026-10-25, W3).
 */
export function useServersPoller(
  read: components["schemas"]["ClientSettingsBody"] | undefined,
): Poller {
  const firstSeconds = read?.screenRefreshFirstWaitSeconds;
  const longestSeconds = read?.screenRefreshLongestWaitSeconds;
  const failedSeconds = read?.screenRefreshFailedWaitSeconds;
  const [changing] = useState(() => changingWaitsPoller(backgroundChangeWaits));
  useEffect(() => {
    changing.setWaits(
      firstSeconds === undefined || longestSeconds === undefined || failedSeconds === undefined
        ? backgroundChangeWaits
        : clientWaits({ firstSeconds, longestSeconds, failedSeconds }),
    );
  }, [changing, firstSeconds, longestSeconds, failedSeconds]);
  return changing.poller;
}
