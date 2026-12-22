// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { startOn, type LadderOffer } from "./moving-down.ts";

const offer: LadderOffer = {
  url: "/api/v1/bytes/media/chunks/t/master.m3u8",
  startBitRateKbps: 1_896,
  qualityKbps: 1200,
  height: 480,
  isBelowTheLowest: false,
  isStartHeldByNodeSpeed: false,
  soundCarriedGainDb: 0,
  isReady: false,
  filmPictureKbps: 9_900,
  linkSharePercent: 70,
  steadiness: 0,
};
describe("where a chunked player starts on an offer", () => {
  it("is the offer's quality and share of the link, from where the film stood", () => {
    expect(startOn({ ...offer, linkSharePercent: 80 }, 95_000)).toEqual({
      startBitRateKbps: 1_896,
      linkSharePercent: 80,
      startPositionSeconds: 95,
      startSteadiness: 0,
    });
  });

  it("knows the link the offer says its device last measured on its network, for its start rule (D257 §1)", () => {
    expect(startOn({ ...offer, rememberedLinkKbps: 9636 }, 0)).toEqual({
      startBitRateKbps: 1_896,
      linkSharePercent: 70,
      startPositionSeconds: 0,
      startSteadiness: 0,
      rememberedLinkKbps: 9636,
    });
    expect(startOn(offer, 0)).not.toHaveProperty("rememberedLinkKbps");
  });

  it("tells a playback's own start that its node's speed held it, and never the page's own start (start-quality-by-node-speed.md §4)", () => {
    const held = { ...offer, isStartHeldByNodeSpeed: true };
    expect(startOn({ ...held, shouldStartByRememberedLink: true }, 0)).toHaveProperty(
      "isStartHeldByNodeSpeed",
      true,
    );
    // A stalled player's lower quality, or a warm-up's settled one, is the page's own start.
    expect(startOn(held, 0)).not.toHaveProperty("isStartHeldByNodeSpeed");
    expect(startOn({ ...offer, shouldStartByRememberedLink: true }, 0)).not.toHaveProperty(
      "isStartHeldByNodeSpeed",
    );
  });

  it("knows the remembered link's spread and how many samples it counts as, for its estimate's prior (bandwidth-sampling P2)", () => {
    expect(
      startOn(
        {
          ...offer,
          rememberedLinkKbps: 17_000,
          rememberedLinkSpread: 0.31,
          rememberedLinkSamples: 2,
        },
        0,
      ),
    ).toMatchObject({
      rememberedLinkKbps: 17_000,
      rememberedLinkSpread: 0.31,
      rememberedLinkSamples: 2,
    });
    expect(startOn(offer, 0)).not.toHaveProperty("rememberedLinkSamples");
  });

  it("chooses its first quality from the remembered link where the playback's own start says so (D381)", () => {
    expect(startOn({ ...offer, shouldStartByRememberedLink: true }, 0)).toMatchObject({
      shouldStartByRememberedLink: true,
      startBitRateKbps: 1_896,
    });
    expect(startOn({ ...offer, shouldStartByRememberedLink: false }, 0)).not.toHaveProperty(
      "shouldStartByRememberedLink",
    );
  });

  it("starts at the steadiness level the offer says its device last ended at (D352 Q2)", () => {
    expect(startOn({ ...offer, steadiness: 2 }, 0)).toEqual({
      startBitRateKbps: 1_896,
      linkSharePercent: 70,
      startPositionSeconds: 0,
      startSteadiness: 2,
    });
  });
});
