// SPDX-License-Identifier: MPL-2.0

/**
 * The server's own sound timing clip (GET /system-videos/{purpose}/{codec}, D435 §6), as the sound
 * timing page reads it: the H.264 and AAC one, read again as the server's background changes, and
 * kept for that page alone.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** A system video as the server answers it: made and playable, or still being made. */
export type SystemVideo = components["schemas"]["SystemVideoBody"];

/** The sound timing clip, as the server last said it. */
export function useSoundTimingClip(): Resource<SystemVideo> {
  const { api } = useServices();
  const [clip] = useResource(
    "sound-timing-clip",
    async () =>
      dataOrThrow(
        await api.GET("/system-videos/{purpose}/{codec}", {
          params: { path: { purpose: "soundTiming", codec: "h264-aac" } },
        }),
      ),
    { poller: useBackgroundChangesPoller(), isSingleUse: true }, // its clip plays on this page alone
  );
  return clip;
}
