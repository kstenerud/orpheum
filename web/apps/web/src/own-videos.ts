// SPDX-License-Identifier: MPL-2.0

/**
 * The server's own videos, a debug tool (D435 §7): their list (GET /system/videos), and making them
 * all again (POST /system/videos/rebuild), the list read again after.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "@orpheum/sdk/idempotent";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** The node whose system folder holds the videos, and each video. */
type SystemVideos = components["schemas"]["SystemVideosOutputBody"];

/** The videos, the rebuild's request state, and the rebuild. */
export interface SystemVideosState extends RequestState {
  readonly listed: Resource<SystemVideos>;
  /** Makes the videos again; then reads the list again. */
  readonly rebuild: () => void;
}

/** The server's own videos and their rebuild, a refusal said in describeFailure's words. */
export function useSystemVideos(describeFailure: (cause: unknown) => string): SystemVideosState {
  const { api } = useServices();
  const [listed, reload] = useResource("system-videos", async () =>
    dataOrThrow(await api.GET("/system/videos")),
  );
  const request = useRequest(describeFailure);
  return {
    ...request,
    listed,
    rebuild: () => {
      request.runRequest(async (idempotencyKey) => {
        throwIfRefused(await api.POST("/system/videos/rebuild", idempotent(idempotencyKey)));
        reload();
      });
    },
  };
}
