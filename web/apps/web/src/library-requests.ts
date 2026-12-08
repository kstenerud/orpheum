// SPDX-License-Identifier: MPL-2.0

/**
 * What an admin asks the server about one library on its page (library-manage.tsx): a scan (POST
 * /libraries/{id}/scan) and a rescan (POST /libraries/{id}/rescan, D535 §5), an answer about one of
 * its folders (POST /libraries/{id}/roots/removals, mount-gone or retire, D208), a folder moved
 * (POST /repoints, D429 §2) or added (POST /libraries/{id}/roots, D359 §3), its change detection
 * (PUT /libraries/{id}/change-detection), and its deletion (DELETE /libraries/{id}).
 */

import type { Api, components } from "@orpheum/sdk";
import { useMemo } from "react";

import { idempotent } from "./idempotent.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import type { Place } from "./repoint-root.tsx";
import type { RootAnswerRequest } from "./root-answers.ts";
import { discardQuery } from "./rescan-action.tsx";
import { useServices } from "./services.tsx";

/** One of a library's folders, as the server lists it. */
type Root = components["schemas"]["RootBody"];

/** How a library notices changes, as the API takes it (D184). */
export type ChangeDetection = Pick<
  components["schemas"]["LibraryBody"],
  "changeDetection" | "checkEveryHours"
>;

/** The library's requests, each refused or failed by a throw; the keys are idempotency keys. */
export interface LibraryRequests {
  /** Asks for a scan of its roots: how many it asked for, and how many no node was given. */
  readonly scan: (
    idempotencyKey: string,
  ) => Promise<{ readonly askedRootCount: number; readonly notGivenRootCount: number }>;
  /** Asks for a rescan, discarding what was read where isDiscarding: whether one started. */
  readonly rescan: (isDiscarding: boolean, idempotencyKey: string) => Promise<boolean>;
  readonly answerAboutRoot: (request: RootAnswerRequest, idempotencyKey: string) => Promise<void>;
  /** Says root moved to to: how many files went with it. */
  readonly repoint: (
    move: { readonly root: Root; readonly to: Place },
    idempotencyKey: string,
  ) => Promise<number>;
  readonly addRoot: (to: Place, idempotencyKey: string) => Promise<void>;
  readonly setChangeDetection: (choice: ChangeDetection) => Promise<void>;
  readonly deleteLibrary: () => Promise<void>;
}

/** The requests about the library libraryId. */
export function useLibraryRequests(libraryId: number): LibraryRequests {
  const { api } = useServices();
  return useMemo(() => libraryRequests(api, libraryId), [api, libraryId]);
}

/** The requests about the library libraryId, through api. */
function libraryRequests(api: Api, libraryId: number): LibraryRequests {
  const path = { path: { id: libraryId } };
  return {
    scan: async (idempotencyKey) =>
      dataOrThrow(
        await api.POST("/libraries/{id}/scan", { params: path, ...idempotent(idempotencyKey) }),
      ),
    rescan: async (isDiscarding, idempotencyKey) =>
      dataOrThrow(
        await api.POST("/libraries/{id}/rescan", {
          params: { ...path, query: discardQuery(isDiscarding) },
          ...idempotent(idempotencyKey),
        }),
      ).isStarted,
    answerAboutRoot: async (request, idempotencyKey) => {
      throwIfRefused(
        await api.POST(request.endpoint, {
          params: path,
          body: request.body,
          ...idempotent(idempotencyKey),
        }),
      );
    },
    repoint: async ({ root, to }, idempotencyKey) =>
      dataOrThrow(
        await api.POST("/repoints", {
          body: {
            nodeName: root.nodeName,
            path: root.rootPath,
            newNodeName: to.nodeName,
            newPath: to.path,
          },
          ...idempotent(idempotencyKey),
        }),
      ).livePlaceCount,
    addRoot: async (to, idempotencyKey) => {
      throwIfRefused(
        await api.POST("/libraries/{id}/roots", {
          params: path,
          body: { nodeName: to.nodeName, path: to.path },
          ...idempotent(idempotencyKey),
        }),
      );
    },
    setChangeDetection: async (choice) => {
      throwIfRefused(
        await api.PUT("/libraries/{id}/change-detection", { params: path, body: choice }),
      );
    },
    deleteLibrary: async () => {
      throwIfRefused(await api.DELETE("/libraries/{id}", { params: path }));
    },
  };
}
