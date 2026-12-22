// SPDX-License-Identifier: MPL-2.0

import type { BusyPage } from "./abr-busy.ts";
import type { ChunkOnItsWay } from "./abr-on-its-way.ts";
import type { ChoosingHls, ChoosingLink, ChoosingOptions, FollowedChunk } from "./abr-options.ts";
import type { StandingStill } from "./abr-video.ts";
import type { LinkEstimate } from "./link-estimate.ts";
import type { Steadiness } from "./steadiness.ts";
import type { StepUpShown } from "./step-up.ts";

/**
 * What a QualityCeiling (abr-ceiling.ts) needs: the playback and link it chooses for, and the
 * collaborators it shares with the rest of Choosing (abr.ts) - the link's estimate and steadiness,
 * its step-up note, and the chunk and stall trackers a give-up or an unplayable quality is judged
 * from.
 */
export interface QualityCeilingInit<Chunk extends FollowedChunk> {
  readonly hls: ChoosingHls;
  readonly options: ChoosingOptions;
  readonly link: ChoosingLink<Chunk>;
  readonly estimate: LinkEstimate;
  readonly steadiness: Steadiness;
  readonly stepUpShown: StepUpShown;
  readonly onItsWay: ChunkOnItsWay<Chunk>;
  readonly still: StandingStill;
  readonly busy: BusyPage;
}
