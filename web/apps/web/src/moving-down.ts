// SPDX-License-Identifier: MPL-2.0

import type { LadderOffer } from "@orpheum/sdk/moving-down";

// A stalled player's move to a lower quality is the SDK's (MovingDown, its moving-down.ts), which the
// one report assembly's stalls tell (playback-assembled-once.md phases 2 and 3c).
export type { LadderOffer } from "@orpheum/sdk/moving-down";

/**
 * Where a chunked player starts on an offer, at positionMs of the film: the quality the offer chose,
 * from there, choosing its own within the share of the link the offer says (D247 §6), at the
 * steadiness level the offer says its device last ended at on its network (D352 Q2), and knowing the
 * link the offer says its device last measured there, where it says one (D257 §1), with its spread
 * and how many samples it counts as, which the player's estimate starts from
 * (bandwidth-sampling-2026-10-29.md P2).
 */
export function startOn(
  offer: Pick<LadderOffer, "startBitRateKbps" | "linkSharePercent" | "steadiness"> & {
    readonly rememberedLinkKbps?: number | undefined;
    readonly rememberedLinkSpread?: number | undefined;
    readonly rememberedLinkSamples?: number | undefined;
    /**
     * Whether the player chooses its first quality from the remembered link by its own rule (D381):
     * a playback's own start on its ladder, which no stalled player's offer nor the page's own start is.
     */
    readonly shouldStartByRememberedLink?: boolean | undefined;
    /** Whether its node's speed held the start (start-quality-by-node-speed.md §4), as its offer says. */
    readonly isStartHeldByNodeSpeed?: boolean | undefined;
  },
  positionMs: number,
): {
  readonly startBitRateKbps: number;
  readonly linkSharePercent: number;
  readonly startPositionSeconds: number;
  readonly startSteadiness: number;
  readonly rememberedLinkKbps?: number;
  readonly rememberedLinkSpread?: number;
  readonly rememberedLinkSamples?: number;
  readonly shouldStartByRememberedLink?: boolean;
  readonly isStartHeldByNodeSpeed?: boolean;
} {
  const { rememberedLinkKbps, rememberedLinkSpread, rememberedLinkSamples } = offer;
  return {
    ...(offer.shouldStartByRememberedLink === true ? { shouldStartByRememberedLink: true } : {}),
    // Only a playback's own start jumps: never a stalled player's lower quality nor the page's own.
    ...(offer.shouldStartByRememberedLink === true && offer.isStartHeldByNodeSpeed === true
      ? { isStartHeldByNodeSpeed: true }
      : {}),
    startBitRateKbps: offer.startBitRateKbps,
    linkSharePercent: offer.linkSharePercent,
    startPositionSeconds: positionMs / 1000,
    startSteadiness: offer.steadiness,
    ...(rememberedLinkKbps === undefined ? {} : { rememberedLinkKbps }),
    ...(rememberedLinkSpread === undefined ? {} : { rememberedLinkSpread }),
    ...(rememberedLinkSamples === undefined ? {} : { rememberedLinkSamples }),
  };
}
