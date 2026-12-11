// SPDX-License-Identifier: MPL-2.0

/**
 * What an admin asks the server about one library on its page (library-manage.tsx): a scan (POST
 * /libraries/{id}/scan) and a rescan (POST /libraries/{id}/rescan, D535 §5), an answer about one of
 * its folders (POST /libraries/{id}/roots/removals, mount-gone or retire, D208), a folder moved
 * (POST /repoints, D429 §2), added (POST /libraries/{id}/roots, D359 §3) or given to another library
 * (POST /libraries/{id}/roots/give, D671 §8), its change detection (PUT
 * /libraries/{id}/change-detection), its deletion (DELETE /libraries/{id}), and what adding, retiring
 * or giving a folder and deleting it would do, before it is done (each …/preview, D671 §6).
 */

import type { Api, components } from "@orpheum/sdk";
import { useMemo } from "react";

import type { ChangePreview } from "./change-preview.ts";
import { idempotent, newIdempotencyKey } from "./idempotent.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { type RootAnswerRequest, sendRootAnswer } from "./root-answers.ts";
import { useServices } from "./services.ts";
import type { Place } from "./node-folders.ts";
import { discardQuery } from "./item-rescan.ts";

/** One of a library's folders, as the server lists it. */
type Root = components["schemas"]["RootBody"];

/** A folder by its node and path: what a give names. */
type FolderAt = Pick<Root, "nodeName" | "rootPath">;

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
  /** Gives root to the library toLibraryId, nothing retired and nothing scanned again (D671 §8). */
  readonly giveRoot: (
    give: { readonly root: FolderAt; readonly toLibraryId: number },
    idempotencyKey: string,
  ) => Promise<void>;
  /** What adding to, retiring root, giving root and deleting the library would do (D671 §6). */
  readonly previewAddRoot: (to: Place) => Promise<ChangePreview>;
  readonly previewRetire: (root: Root) => Promise<ChangePreview>;
  readonly previewGive: (give: {
    readonly root: FolderAt;
    readonly toLibraryId: number;
  }) => Promise<ChangePreview>;
  readonly previewDelete: () => Promise<ChangePreview>;
  readonly setChangeDetection: (choice: ChangeDetection) => Promise<void>;
  readonly deleteLibrary: () => Promise<void>;
}

/** The requests about the library libraryId. */
export function useLibraryRequests(libraryId: number): LibraryRequests {
  const { api } = useServices();
  return useMemo(() => libraryRequests(api, libraryId), [api, libraryId]);
}

/**
 * The requests about any library, by its id: a folder another library has now is given back by that
 * library's give (D671 §10).
 */
export function useEveryLibrarysRequests(): (libraryId: number) => LibraryRequests {
  const { api } = useServices();
  return useMemo(() => (libraryId: number) => libraryRequests(api, libraryId), [api]);
}

/**
 * What each change to the library's folders, or deleting it, would do (D671 §6). Each changes
 * nothing; it is keyed as every request is (D244 §4).
 */
function previewRequests(
  api: Api,
  libraryId: number,
): Pick<LibraryRequests, "previewAddRoot" | "previewRetire" | "previewGive" | "previewDelete"> {
  const path = { path: { id: libraryId } };
  return {
    previewAddRoot: async (to) =>
      dataOrThrow(
        await api.POST("/libraries/{id}/roots/preview", {
          params: path,
          body: { nodeName: to.nodeName, path: to.path },
          ...idempotent(newIdempotencyKey()),
        }),
      ),
    previewRetire: async (root) =>
      dataOrThrow(
        await api.POST("/libraries/{id}/roots/retire/preview", {
          params: path,
          body: { nodeName: root.nodeName, path: root.rootPath },
          ...idempotent(newIdempotencyKey()),
        }),
      ),
    previewGive: async ({ root, toLibraryId }) =>
      dataOrThrow(
        await api.POST("/libraries/{id}/roots/give/preview", {
          params: path,
          body: { nodeName: root.nodeName, path: root.rootPath, toLibraryId },
          ...idempotent(newIdempotencyKey()),
        }),
      ),
    previewDelete: async () =>
      dataOrThrow(
        await api.POST("/libraries/{id}/removal/preview", {
          params: path,
          ...idempotent(newIdempotencyKey()),
        }),
      ),
  };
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
    answerAboutRoot: (request, idempotencyKey) =>
      sendRootAnswer(api, { libraryId, request }, idempotencyKey),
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
    giveRoot: async ({ root, toLibraryId }, idempotencyKey) => {
      throwIfRefused(
        await api.POST("/libraries/{id}/roots/give", {
          params: path,
          body: { nodeName: root.nodeName, path: root.rootPath, toLibraryId },
          ...idempotent(idempotencyKey),
        }),
      );
    },
    ...previewRequests(api, libraryId),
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
