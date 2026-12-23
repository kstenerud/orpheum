// SPDX-License-Identifier: MPL-2.0

/**
 * Home's rows, as the server sends them in one answer (GET /home, D476, principles §30), read under
 * one key (useHomeRead).
 */

import type { components } from "@orpheum/sdk/gen/api";
import type { Api } from "@orpheum/sdk/client";
import { useCallback } from "react";

import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { readAgain, useResource, type Resource, type ResourceOptions } from "./use-resource.ts";

/** Home's rows, as the server sends them, every one in one answer (D476, principles §30). */
export type HomeRows = components["schemas"]["HomeOutputBody"];

/** Reads Home's rows: Continue Watching, Next Up, the newest films and the newest series. */
async function loadHome(api: Api, signal?: AbortSignal): Promise<HomeRows> {
  return dataOrThrow(await api.GET("/home", { signal: signal ?? null }));
}

/** Home's rows, read under their key with options, and how to read them again. */
export function useHomeRead(options?: ResourceOptions<HomeRows>): [Resource<HomeRows>, () => void] {
  const { api } = useServices();
  return useResource("home", (signal) => loadHome(api, signal), options);
}

/**
 * How to read Home again for the tab, where it holds Home or shows it (use-resource.ts's readAgain):
 * after a film's last report landed, so Continue Watching has that film where it was left (D763).
 */
export function useReadHomeAgain(): () => void {
  const { api } = useServices();
  return useCallback(() => {
    readAgain("home", () => loadHome(api));
  }, [api]);
}
