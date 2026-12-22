// SPDX-License-Identifier: MPL-2.0

import { linkShareForQuality } from "@orpheum/sdk/moving-down";
import { describe, expect, it } from "vitest";

import {
  backToBackWithinMs,
  chunksNotHeld,
  chunksWhileStill,
  heldAheadAtLeastSeconds,
  arrivingWithinMs,
  giveUpFor,
  givenUpSample,
  givenUpText,
  arrivesStillAtMostMs,
  chunksWhileArrivingStill,
  isUnplayable,
  isWaitingToPlay,
  loadedAheadSOf,
  linkShare,
  linkShareWhenAhead,
  measuresFromBytesAtLeast,
  measuresTheLink,
  joinsSmallChunks,
  SmallChunkRun,
  startingLevel,
  standsStillAtMostMs,
  standsWithAheadAtLeastSeconds,
  steadyLevel,
  voiceCeiling,
  type ChunkOnItsWay,
  commonStartLevel,
  keptOwnPicture,
  ownPictureLevel,
} from "./abr-choice.ts";

/** A film's ladder on staging: four qualities, then its own picture, its peak 36 Mb/s. */
const levels = [
  { bitrate: 696_000, averageBitrate: 496_000 },
  { bitrate: 1_896_000, averageBitrate: 1_296_000 },
  { bitrate: 4_596_000, averageBitrate: 3_096_000 },
  { bitrate: 36_208_176, averageBitrate: 5_117_192 },
];

describe("where a playback starts (D247 §6, D260 §3)", () => {
  it("is the highest quality within the speed it was offered, by its peak", () => {
    expect(startingLevel(levels, 2_000_000)).toBe(1);
    expect(startingLevel(levels, 40_000_000)).toBe(3);
  });

  it("is the lowest when even it is beyond the speed", () => {
    expect(startingLevel(levels, 500_000)).toBe(0);
  });
});

describe("the share of the link a quality may take as it plays (D265 §4)", () => {
  it("is 70% with ten seconds or less ahead, 95% with 25 or more, and evenly between", () => {
    expect(linkShare(0)).toBe(linkShareForQuality);
    expect(linkShare(10)).toBe(linkShareForQuality);
    expect(linkShare(17.5)).toBeCloseTo((linkShareForQuality + linkShareWhenAhead) / 2);
    expect(linkShare(25)).toBe(linkShareWhenAhead);
    expect(linkShare(60)).toBe(linkShareWhenAhead);
  });
});

describe("the share of the link the offer says (the constants sweep, 2026-10-20)", () => {
  it("is where the share rises from, with little ahead, and what a steady choice is made within", () => {
    expect(linkShare(0, 0.5)).toBe(0.5);
    expect(linkShare(17.5, 0.5)).toBeCloseTo((0.5 + linkShareWhenAhead) / 2);
    expect(linkShare(25, 0.5)).toBe(linkShareWhenAhead);
    // 5 Mb/s carries 3.1 Mb/s at the starting 70%, and only 1.3 Mb/s at half.
    expect(
      steadyLevel({ levels, ceiling: 3, linkBitsPerSecond: 5_000_000, bufferAheadSeconds: 0 }),
    ).toBe(2);
    expect(
      steadyLevel({
        levels,
        ceiling: 3,
        linkBitsPerSecond: 5_000_000,
        bufferAheadSeconds: 0,
        shareForQuality: 0.5,
      }),
    ).toBe(1);
  });
});

/** A ten-second chunk of the film's own picture on its way, nothing ahead, nothing measured. */
const pictureOnItsWay: ChunkOnItsWay = {
  levels,
  loadingLevel: 3,
  lowestLevel: 0,
  durationSeconds: 10,
  loadingMs: 6000,
  firstByteMs: 0,
  loadedBytes: 0,
  totalBytes: 0,
  linkBitsPerSecond: undefined,
  bufferAheadSeconds: 0,
};

describe("giving up a chunk on its way (D265 §3)", () => {
  it("waits for one arriving as fast as it plays, or not loading half its length yet", () => {
    // 5.2 Mb/s, faster than the picture's 5.1 average.
    expect(giveUpFor({ ...pictureOnItsWay, loadedBytes: 3_900_000 })).toBeUndefined();
    // Slow, but only four seconds of a ten-second chunk.
    expect(
      giveUpFor({ ...pictureOnItsWay, loadingMs: 4000, loadedBytes: 100_000 }),
    ).toBeUndefined();
  });

  it("gives a slow one up for the highest quality within 70% of the speed it arrives at", () => {
    // 1 Mb/s: 0.7 Mb/s carries the 360p quality only.
    expect(giveUpFor({ ...pictureOnItsWay, loadedBytes: 750_000 })).toBe(0);
    // 2 Mb/s: 1.4 Mb/s carries 480p.
    expect(giveUpFor({ ...pictureOnItsWay, loadedBytes: 1_500_000 })).toBe(1);
  });

  it("measures the speed from the chunk's first byte, not from asking for it", () => {
    // 1.5 MB over the 3 s since its first byte: 4 Mb/s, within 2.8 Mb/s of 480p, not of 720p.
    expect(giveUpFor({ ...pictureOnItsWay, firstByteMs: 3000, loadedBytes: 1_500_000 })).toBe(1);
  });

  it("gives it up for the lowest when nothing has arrived and nothing is measured, never below", () => {
    expect(giveUpFor({ ...pictureOnItsWay, loadingLevel: 2, firstByteMs: undefined })).toBe(0);
    expect(
      giveUpFor({ ...pictureOnItsWay, loadingLevel: 0, firstByteMs: undefined }),
    ).toBeUndefined();
    expect(
      giveUpFor({ ...pictureOnItsWay, lowestLevel: 1, firstByteMs: undefined, loadingLevel: 1 }),
    ).toBeUndefined();
  });

  it("gives one up for the lowest quality, which hls.js never does", () => {
    expect(
      giveUpFor({ ...pictureOnItsWay, loadingLevel: 1, loadedBytes: 375_000 }), // 0.5 Mb/s
    ).toBe(0);
  });

  it("waits for one the core is still making, on a link measured to carry it (D250 §5)", () => {
    expect(
      giveUpFor({ ...pictureOnItsWay, firstByteMs: undefined, linkBitsPerSecond: 20_000_000 }),
    ).toBeUndefined();
  });

  it("waits while what is loaded ahead outlasts the rest of it", () => {
    // 2 Mb/s, the rest of a 6.4 MB chunk in under 20 s, with 30 s ahead.
    expect(
      giveUpFor({ ...pictureOnItsWay, loadedBytes: 1_500_000, bufferAheadSeconds: 30 }),
    ).toBeUndefined();
  });

  it("waits when the lower quality's whole chunk would take as long as the rest of this one", () => {
    // 4.4 Mb/s and nearly all of it here: 0.1 MB left, 0.2 s; 480p's whole chunk takes 3 s.
    expect(
      giveUpFor({
        ...pictureOnItsWay,
        loadedBytes: 3_300_000,
        totalBytes: 3_400_000,
      }),
    ).toBeUndefined();
  });
});

describe("what the next chunk is of as it plays (D265 §4)", () => {
  it("is the ceiling while nothing is measured", () => {
    expect(
      steadyLevel({ levels, ceiling: 2, linkBitsPerSecond: undefined, bufferAheadSeconds: 0 }),
    ).toBe(2);
  });

  it("is the highest within the buffer's share of the link, never above the ceiling", () => {
    // 5 Mb/s: 3.5 with nothing ahead carries 720p; 4.75 with plenty ahead, still 720p.
    expect(
      steadyLevel({ levels, ceiling: 3, linkBitsPerSecond: 5_000_000, bufferAheadSeconds: 0 }),
    ).toBe(2);
    // 6 Mb/s: 4.2 with nothing ahead, 720p; 5.7 with plenty, the picture.
    expect(
      steadyLevel({ levels, ceiling: 3, linkBitsPerSecond: 6_000_000, bufferAheadSeconds: 0 }),
    ).toBe(2);
    expect(
      steadyLevel({ levels, ceiling: 3, linkBitsPerSecond: 6_000_000, bufferAheadSeconds: 30 }),
    ).toBe(3);
    expect(
      steadyLevel({ levels, ceiling: 1, linkBitsPerSecond: 50_000_000, bufferAheadSeconds: 30 }),
    ).toBe(1);
  });
});

describe("the film giving way to voice (D262 §2, D265 §6)", () => {
  it("is capped at the highest quality within half the link as measured", () => {
    expect(voiceCeiling(levels, 3_000_000)).toBe(1); // 1.5 Mb/s carries 480p
    expect(voiceCeiling(levels, 800_000)).toBe(0); // none within 0.4 Mb/s: the lowest
    expect(voiceCeiling(levels, undefined)).toBe(3); // nothing measured: no cap
  });
});

describe("what measures the link (D265 §7)", () => {
  const loaded = {
    loadMs: 2000,
    arrivingMs: 1900,
    bytes: 1_000_000,
    paceBitsPerSecond: undefined,
    isFromCache: undefined,
  };

  it("is a chunk that came over the link, not from the browser's cache", () => {
    expect(measuresTheLink(loaded)).toBe(true);
    expect(measuresTheLink({ ...loaded, loadMs: 4, arrivingMs: 1 })).toBe(false);
  });

  it("is not a chunk so small its time is its request's wait (the owner's test, 2026-10-18)", () => {
    expect(measuresTheLink({ ...loaded, bytes: 44_794 })).toBe(false); // A Hollow Continent's black opening
    expect(measuresTheLink({ ...loaded, bytes: measuresFromBytesAtLeast })).toBe(true);
  });

  it("goes by what the browser says of its cache, where it says, however long the load took", () => {
    expect(measuresTheLink({ ...loaded, isFromCache: true })).toBe(false);
    // A fast link on the house's network: over the link, in under cacheHitUnderMs.
    expect(measuresTheLink({ ...loaded, loadMs: 4, arrivingMs: 1, isFromCache: false })).toBe(true);
  });

  it("is a paced chunk only when the link, not its pace, held it back", () => {
    // 4.2 Mb/s arriving: at a 4.4 Mb/s pace, the pace held it; at 6 Mb/s, the link did.
    expect(measuresTheLink({ ...loaded, paceBitsPerSecond: 4_400_000 })).toBe(false);
    expect(measuresTheLink({ ...loaded, paceBitsPerSecond: 6_000_000 })).toBe(true);
  });
});

describe("small chunks loaded back to back measure the link together (D414 §3)", () => {
  /** A small chunk of level 0, asked at askedMs, its 40 KB arriving from 50 ms after for 200 ms. */
  const small = (askedMs: number, level = 0) => ({
    level,
    askedMs,
    measuredFromMs: askedMs + 50,
    endMs: askedMs + 250,
    bytes: 40_000,
    measuredBytes: 40_000,
  });

  it("are one sample once four 40 KB chunks, each asked as the last ended, reach the floor", () => {
    const run = new SmallChunkRun();
    expect(run.add(small(0), 50)).toBeUndefined();
    expect(run.add(small(260), 50)).toBeUndefined();
    expect(run.add(small(520), 50)).toBeUndefined();
    // 160 KB from the first one's first byte, at 50 ms, to the last one's end, at 1030 ms.
    expect(run.add(small(780), 50)).toEqual({
      level: 0,
      bytes: 160_000,
      arrivedMs: 980,
      firstByteMs: 50,
    });
    // The run starts afresh after its sample.
    expect(run.add(small(1040), 50)).toBeUndefined();
  });

  it("are not chunks with a rest between them, nor of another quality", () => {
    const run = new SmallChunkRun();
    run.add(small(0), 50);
    run.add(small(250 + backToBackWithinMs + 1), 50); // rested: starts its own run
    run.add(small(600, 1), 50); // another quality: its own
    expect(run.add(small(860, 1), 50)).toBeUndefined();
    run.clear();
    run.add(small(1120, 1), 50);
    run.add(small(1380, 1), 50);
    expect(run.add(small(1640, 1), 50)).toBeUndefined(); // three since the clear: 120 KB
  });

  it("are small chunks over the link, unpaced", () => {
    const loaded = {
      loadMs: 250,
      arrivingMs: 200,
      bytes: 40_000,
      paceBitsPerSecond: undefined,
      isFromCache: undefined,
    };
    expect(joinsSmallChunks(loaded)).toBe(true);
    expect(joinsSmallChunks({ ...loaded, bytes: measuresFromBytesAtLeast })).toBe(false); // alone
    expect(joinsSmallChunks({ ...loaded, isFromCache: true })).toBe(false);
    expect(joinsSmallChunks({ ...loaded, paceBitsPerSecond: 2_000_000 })).toBe(false);
  });
});

describe("a quality this device cannot play (D266)", () => {
  it("is one whose video stood still while its chunks kept arriving", () => {
    expect(
      isUnplayable({
        forMs: standsStillAtMostMs,
        chunksLoaded: chunksWhileStill,
        chunksNotHeld: 0,
        loadedAheadSeconds: 0,
        arrivingForMs: 0,
        pictureAheadSeconds: 0,
      }),
    ).toBe(true);
  });

  it("is one whose video stood still, playing, with heldAheadAtLeastSeconds loaded and no chunk coming", () => {
    const fullStill = {
      forMs: standsStillAtMostMs,
      chunksLoaded: 0,
      chunksNotHeld: 0,
      arrivingForMs: 0,
      pictureAheadSeconds: 0,
    };
    expect(isUnplayable({ ...fullStill, loadedAheadSeconds: heldAheadAtLeastSeconds })).toBe(true);
    expect(isUnplayable({ ...fullStill, loadedAheadSeconds: heldAheadAtLeastSeconds - 1 })).toBe(
      false,
    );
    expect(
      isUnplayable({ ...fullStill, forMs: standsStillAtMostMs - 1, loadedAheadSeconds: 30 }),
    ).toBe(false);
  });

  it("is, at once, one whose chunks the browser took and held nothing of", () => {
    expect(
      isUnplayable({
        forMs: 1000,
        chunksLoaded: 2,
        chunksNotHeld,
        loadedAheadSeconds: 0,
        arrivingForMs: 0,
        pictureAheadSeconds: 0,
      }),
    ).toBe(true);
    expect(
      isUnplayable({
        forMs: 1000,
        chunksLoaded: 2,
        chunksNotHeld: chunksNotHeld - 1,
        loadedAheadSeconds: 0,
        arrivingForMs: 0,
        pictureAheadSeconds: 0,
      }),
    ).toBe(false);
  });

  it("is not yet one that stood still briefly, or whose chunks were slow to come", () => {
    expect(
      isUnplayable({
        forMs: standsStillAtMostMs - 1,
        chunksLoaded: 10,
        chunksNotHeld: 0,
        loadedAheadSeconds: 0,
        arrivingForMs: 0,
        pictureAheadSeconds: 0,
      }),
    ).toBe(false);
    expect(
      isUnplayable({
        forMs: 60_000,
        chunksLoaded: chunksWhileStill - 1,
        chunksNotHeld: 0,
        loadedAheadSeconds: 0,
        arrivingForMs: 0,
        pictureAheadSeconds: 0,
      }),
    ).toBe(false);
  });
});

describe("what a video holds ahead of where it stands (D266, D780 §5)", () => {
  const at = (currentTime: number, ...ranges: [number, number][]) =>
    loadedAheadSOf({
      currentTime,
      buffered: {
        length: ranges.length,
        start: (index: number) => ranges[index]![0],
        end: (index: number) => ranges[index]![1],
      },
    });

  it("is nothing at a range's very end, and what a range starting at that instant holds", () => {
    expect(at(2, [0, 4])).toBe(2);
    expect(at(0, [0, 4])).toBe(4);
    expect(at(4, [0, 4])).toBe(0);
    expect(at(4, [0, 4], [4, 9])).toBe(5);
    expect(at(5, [0, 4], [6, 9])).toBe(0);
  });
});

describe("a video waiting to play (D266)", () => {
  it("is one playing, or paused short of the data to play on, as an autoplaying one is", () => {
    expect(isWaitingToPlay({ paused: false, readyState: 4 })).toBe(true);
    expect(isWaitingToPlay({ paused: true, readyState: 1 })).toBe(true);
    expect(isWaitingToPlay({ paused: true, readyState: 4 })).toBe(false); // a person paused it
  });
});

describe("the film's own picture in a Watch Together group (D286 §2)", () => {
  const ladder = [
    { bitrate: 1_896_000, averageBitrate: 1_296_000, uri: "q1200k480p/stream.m3u8" },
    { bitrate: 36_208_176, averageBitrate: 5_117_192, uri: "picture/stream.m3u8" },
  ];

  it("is the quality whose playlist is picture/, kept while the link carries its average", () => {
    expect(ownPictureLevel(ladder)).toBe(1);
    expect(ownPictureLevel([ladder[0]!])).toBe(-1);
    expect(keptOwnPicture(ladder, 5_117_192)).toBe(1);
    expect(keptOwnPicture(ladder, 5_000_000)).toBeUndefined();
    expect(keptOwnPicture(ladder, undefined)).toBeUndefined();
  });
});

describe("the common quality a group's encoded devices start a jump on (D286 §3)", () => {
  it("is the highest the server makes at or under 720p, never the film's own picture", () => {
    const ladder = [
      { bitrate: 1_000_000, averageBitrate: 700_000, height: 432 },
      { bitrate: 4_596_000, averageBitrate: 3_096_000, height: 720 },
      { bitrate: 36_208_176, averageBitrate: 5_117_192, height: 816, uri: "picture/stream.m3u8" },
    ];
    expect(commonStartLevel(ladder)).toBe(1);
    expect(commonStartLevel([ladder[0]!, ladder[2]!])).toBe(0);
    expect(commonStartLevel([ladder[2]!])).toBe(-1);
  });
});

describe("what a chunk given up says of the link (bandwidth-sampling-2026-10-29.md P3)", () => {
  const arriving = {
    level: 3,
    loadingMs: 6000,
    firstByteMs: 400,
    arrivedBytes: 700_000,
    sinceArrivedMs: 200,
  };

  it("is a sample over its first byte to the give-up while its bytes were arriving", () => {
    expect(givenUpSample(arriving)).toEqual({
      level: 3,
      bytes: 700_000,
      arrivedMs: 5600,
      firstByteMs: 400,
    });
    expect(
      givenUpText({ loadedBytes: 700_000, loadingMs: 6000, sinceArrivedMs: 200, isSample: true }),
    ).toBe("700000 B in 6000 ms");
  });

  it("is none when it was stuck, or too few of its bytes came to measure the link", () => {
    expect(givenUpSample({ ...arriving, sinceArrivedMs: arrivingWithinMs + 1 })).toBeUndefined();
    expect(
      givenUpSample({ ...arriving, arrivedBytes: measuresFromBytesAtLeast - 1 }),
    ).toBeUndefined();
    expect(givenUpSample({ ...arriving, firstByteMs: undefined, arrivedBytes: 0 })).toBeUndefined();
    expect(
      givenUpText({ loadedBytes: 5000, loadingMs: 6000, sinceArrivedMs: 5500, isSample: false }),
    ).toBe("stuck: 5000 B in 6000 ms, none for 5500 ms");
    expect(
      givenUpText({ loadedBytes: 9000, loadingMs: 6000, sinceArrivedMs: 0, isSample: false }),
    ).toBe("9000 B in 6000 ms, too few to measure");
  });

  it("is one that stood still for arrivesStillAtMostMs, holding nothing where it stands, while chunks arrived", () => {
    const nothingHeld = {
      forMs: 0,
      chunksNotHeld: 0,
      loadedAheadSeconds: 0,
      pictureAheadSeconds: 0,
    };
    const arriving = { ...nothingHeld, chunksLoaded: chunksWhileArrivingStill };
    expect(isUnplayable({ ...arriving, arrivingForMs: arrivesStillAtMostMs })).toBe(true);
    expect(isUnplayable({ ...arriving, arrivingForMs: arrivesStillAtMostMs - 1 })).toBe(false);
    expect(
      isUnplayable({
        ...nothingHeld,
        chunksLoaded: chunksWhileArrivingStill - 1,
        arrivingForMs: 60_000,
      }),
    ).toBe(false);
  });

  it("is not one that stood still holding its picture ahead and nothing of both: its sound is what it lacks", () => {
    const soundless = {
      forMs: 0,
      chunksNotHeld: 0,
      loadedAheadSeconds: 0,
      chunksLoaded: chunksWhileArrivingStill,
      arrivingForMs: arrivesStillAtMostMs,
    };
    expect(isUnplayable({ ...soundless, pictureAheadSeconds: standsWithAheadAtLeastSeconds })).toBe(
      false,
    );
    expect(
      isUnplayable({ ...soundless, pictureAheadSeconds: standsWithAheadAtLeastSeconds - 0.1 }),
    ).toBe(true);
  });
});
