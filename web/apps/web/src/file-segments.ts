// SPDX-License-Identifier: MPL-2.0

/**
 * The segments of a file a cast plays (D546), as its playback's decision carries them: read from
 * GET /files/{id}/segments, so a cast's remote offers the player's skips and Up next's lead
 * (cast-segments.tsx) without starting a playback of its own.
 */

import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource } from "./use-resource.ts";
import type { MediaSegment } from "./segments-skip.ts";

/** No segments: while the file's are read, and where they cannot be. */
const noSegments: readonly MediaSegment[] = [];

/**
 * The segments of fileId, the file a cast plays, as its playback's decision carries them; none
 * while they are read, and where they cannot be, so the remote offers no skip and Up next keeps
 * its fixed lead then, as for a file with none.
 */
export function useFileSegments(fileId: number): readonly MediaSegment[] {
  const { api } = useServices();
  const [segments] = useResource(
    `segments/${String(fileId)}`,
    async (): Promise<readonly MediaSegment[]> =>
      dataOrThrow(await api.GET("/files/{id}/segments", { params: { path: { id: fileId } } }))
        .segments ?? noSegments,
  );
  return segments.state === "loaded" ? segments.value : noSegments;
}
