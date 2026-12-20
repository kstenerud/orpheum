// SPDX-License-Identifier: MPL-2.0

/**
 * Home's rows, as the server sends them in one answer (GET /home, D476, principles §30), read under
 * one key (useHomeRead), and the
 * hide of a work from Continue Watching or Next Up and its undo (D188), as those rows' cards do it
 * (continue-watching.tsx), Home read again after either.
 */

import type { components } from "@orpheum/sdk/gen/api";
import type { Api } from "@orpheum/sdk/client";
import { useCallback } from "react";

import { idempotent } from "./idempotent.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";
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
 * after a film's last report landed, so the bar's last thing played is that film, where it was left.
 */
export function useReadHomeAgain(): () => void {
  const { api } = useServices();
  return useCallback(() => {
    readAgain("home", () => loadHome(api));
  }, [api]);
}

/** Hides a work from Continue Watching or Next Up when isHidden, or brings it back (D188). */
export async function setItemHidden(
  api: Api,
  item: { readonly itemId: number; readonly isHidden: boolean },
  idempotencyKey: string,
): Promise<void> {
  const { itemId, isHidden } = item;
  const options = { params: { path: { id: itemId } } };
  throwIfRefused(
    isHidden
      ? await api.PUT("/items/{id}/hidden", { ...options, ...idempotent(idempotencyKey) })
      : await api.DELETE("/items/{id}/hidden", options),
  );
}

/** The hide of a work from a play row and its undo, and whether one runs. */
export interface ItemHiding {
  readonly isBusy: boolean;
  /**
   * Hides the work itemId when isHidden, or brings it back; onDone follows one the server kept.
   * Home is read again after either, kept or refused: a refusal shows the rows as the server has
   * them, as success does.
   */
  readonly setHidden: (
    item: { readonly itemId: number; readonly isHidden: boolean },
    onDone: () => void,
  ) => void;
}

/** A play row's hide and undo; reload reads Home again after each. */
export function useItemHiding(reload: () => void): ItemHiding {
  const { api } = useServices();
  // A refusal shows the rows as the server has them, as success does.
  const hiding = useRequest(() => "");
  const setHidden: ItemHiding["setHidden"] = (item, onDone) => {
    hiding.runRequest(async (idempotencyKey) => {
      try {
        await setItemHidden(api, item, idempotencyKey);
        onDone();
      } finally {
        reload(); // a refusal shows the row as the server has it
      }
    });
  };
  return { isBusy: hiding.isBusy, setHidden };
}
