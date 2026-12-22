// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  evidenceMemoryIn,
  refusalsTestedAfterMs,
  type EvidenceStorage,
  type PictureEvidence,
} from "./picture-evidence.ts";
import { PictureRoom, type HeldSpan } from "./picture-room.ts";

/** Chunks 2 to 4 loaded, 12 s to 30 s, chunk 5 the next. */
const loadedTo30: HeldSpan = { start: 12, end: 30 };

const silk = "Mozilla/5.0 (Linux; Android 9; AFTSSS Build/PS7633) Silk/138";

const pictureBufferEvidenceKey = "orpheum.pictureBufferEvidence";

/** A storage of its own, which may refuse every use. */
function storageOf(isRefused = false): EvidenceStorage & { readonly kept: Map<string, string> } {
  const kept = new Map<string, string>();
  const refuse = (): void => {
    if (isRefused) {
      throw new Error("SecurityError");
    }
  };
  return {
    kept,
    getItem: (key) => {
      refuse();
      return kept.get(key) ?? null;
    },
    setItem: (key, value) => {
      refuse();
      kept.set(key, value);
    },
    removeItem: (key) => {
      refuse();
      kept.delete(key);
    },
  };
}

/** The evidence storage keeps for silk. */
function keptIn(storage: ReturnType<typeof storageOf>): PictureEvidence {
  return evidenceMemoryIn(storage, {
    userAgent: silk,
    nowMs: () => 0,
    told: () => undefined,
  }).read();
}

/** Keeps evidence in storage for userAgent, as an earlier playback would have. */
function keep(
  storage: ReturnType<typeof storageOf>,
  evidence: PictureEvidence,
  userAgent = silk,
): void {
  storage.kept.set(pictureBufferEvidenceKey, JSON.stringify({ userAgent, ...evidence }));
}

/**
 * A playback's room of 30 MB on the device storage keeps for, made at nowMs, holding chunks 2 to 4
 * at megabytes each, and its notes.
 */
function playback(
  storage: EvidenceStorage,
  megabytes: readonly [number, number, number],
  options: { readonly nowMs?: number; readonly userAgent?: string } = {},
): { readonly room: PictureRoom; readonly notes: string[] } {
  const notes: string[] = [];
  const told = (note: string): void => {
    notes.push(note);
  };
  const room = new PictureRoom({
    assumedBytes: 30_000_000,
    memory: evidenceMemoryIn(storage, {
      userAgent: options.userAgent ?? silk,
      nowMs: () => options.nowMs ?? 0,
      told,
    }),
    note: told,
  });
  megabytes.forEach((each, index) => {
    const sn = index + 2;
    room.buffered(
      { sn, level: 3, startSeconds: sn * 6, endSeconds: sn * 6 + 6, bytes: each * 1e6 },
      loadedTo30,
    );
  });
  return { room, notes };
}

describe("a refusal, met in the playback it comes in (D651 §1)", () => {
  // One refusal with a single small chunk held set a Chromecast's limit to 0.37 MB for days.
  it("bounds the rest of the playback at once, and leaves the next playback the table's", () => {
    const storage = storageOf();
    const first = playback(storage, [0.2, 0.1, 0.1]);
    first.room.refused(1.7e6, loadedTo30);
    expect(first.room.limitBytes()).toBe(2_100_000);
    expect(first.notes).toEqual([
      "picture buffer refused with 0.4 MB held and a chunk of 1.7 MB: kept; limit 30.0 MB, 2.1 MB for this playback",
    ]);
    first.room.refused(2e6, loadedTo30); // looser than its first: nothing
    expect([first.room.limitBytes(), first.notes.length]).toEqual([2_100_000, 1]);
    expect(playback(storage, [0.2, 0.1, 0.1], { nowMs: 1000 }).room.limitBytes()).toBe(30_000_000);
  });

  it("bounds the playback where the browser keeps nothing, and the next is the table's", () => {
    const refusing = playback(storageOf(true), [5, 5, 5]);
    refusing.room.refused(1e6, loadedTo30);
    expect(refusing.room.limitBytes()).toBe(16_000_000);
    expect(playback(storageOf(true), [1, 1, 1]).room.limitBytes()).toBe(30_000_000);
  });
});

describe("the limit worked out from the device's evidence (D651 §2, §3)", () => {
  it("is the second-tightest bound of refusals of two playbacks or more, said in what it rests on", () => {
    const storage = storageOf();
    playback(storage, [0.2, 0.1, 0.1], { nowMs: 0 }).room.refused(1.7e6, loadedTo30);
    playback(storage, [0.2, 0.1, 0.1], { nowMs: 1000 }).room.refused(2.6e6, loadedTo30);
    const third = playback(storage, [0.2, 0.1, 0.1], { nowMs: 2000 });
    expect(third.room.limit()).toEqual({
      bytes: 3_000_000,
      said: "from 2 refusals",
      isTest: false,
    });
    third.room.refused(2e6, loadedTo30);
    const fourth = playback(storage, [0.2, 0.1, 0.1], { nowMs: 3000 });
    expect(fourth.room.limit()).toEqual({
      bytes: 2_400_000,
      said: "from 2 refusals",
      isTest: false,
    });
  });

  it("keeps only each playback's tightest refusal, the eight most recent", () => {
    const storage = storageOf();
    const first = playback(storage, [0.2, 0.1, 0.1]);
    first.room.refused(2.6e6, loadedTo30);
    first.room.refused(1.6e6, loadedTo30);
    expect(keptIn(storage).refusals.map((each) => each.boundBytes)).toEqual([2_000_000]);
    for (let at = 1; at <= 9; at += 1) {
      playback(storage, [0.2, 0.1, 0.1], { nowMs: at * 1000 }).room.refused(at * 1e6, loadedTo30);
    }
    const kept = keptIn(storage).refusals.map((each) => each.refusedAtMs);
    expect(kept).toEqual([9000, 8000, 7000, 6000, 5000, 4000, 3000, 2000]);
  });

  it("keeps the most held at once across playbacks, only rising, written a megabyte on", () => {
    const storage = storageOf();
    playback(storage, [5, 5, 5]);
    expect(keptIn(storage).mostHeldBytes).toBe(15_000_000);
    playback(storage, [1, 1, 1], { nowMs: 1000 });
    expect(keptIn(storage).mostHeldBytes).toBe(15_000_000);
    playback(storage, [5, 5, 5.5], { nowMs: 2000 });
    expect(keptIn(storage).mostHeldBytes).toBe(15_000_000);
    playback(storage, [5, 5, 6.5], { nowMs: 3000 });
    expect(keptIn(storage).mostHeldBytes).toBe(16_500_000);
  });

  it("says a refusal the most held contradicts, or no less than the table's, and keeps neither", () => {
    const storage = storageOf();
    playback(storage, [9, 9, 9]);
    const small = playback(storage, [0.2, 0.1, 0.1], { nowMs: 1000 });
    small.room.refused(1.7e6, loadedTo30);
    expect(small.notes).toEqual([
      "picture buffer refused with 0.4 MB held and a chunk of 1.7 MB: the device has held 27.0 MB, so not its size",
    ]);
    // Met in its playback, never below the most held.
    expect(small.room.limitBytes()).toBe(27_000_000);
    const full = playback(storage, [10, 10, 10], { nowMs: 2000 });
    full.room.refused(1e6, loadedTo30);
    expect(full.notes).toEqual([
      "picture buffer refused with 30.0 MB held and a chunk of 1.0 MB: no less than the table's 30.0 MB, so not its size",
    ]);
    expect(full.room.limitBytes()).toBe(30_000_000);
    expect(keptIn(storage)).toEqual({ mostHeldBytes: 30_000_000, refusals: [] });
  });

  it("reads a refusal kept before D783 under its old atMs, and keeps it as refusedAtMs (D783 §5)", () => {
    const storage = storageOf();
    storage.kept.set(
      pictureBufferEvidenceKey,
      JSON.stringify({
        userAgent: silk,
        mostHeldBytes: 1_000_000,
        refusals: [{ boundBytes: 5_000_000, atMs: 1000, playbackId: 1000 }],
      }),
    );
    expect(keptIn(storage).refusals).toEqual([
      { boundBytes: 5_000_000, refusedAtMs: 1000, playbackId: 1000 },
    ]);
    playback(storage, [0.2, 0.1, 0.1], { nowMs: 2000 }).room.refused(2.6e6, loadedTo30);
    const written = storage.kept.get(pictureBufferEvidenceKey) ?? "";
    expect(written).not.toContain('"atMs"');
    expect(keptIn(storage).refusals.map((each) => each.refusedAtMs)).toEqual([2000, 1000]);
  });

  it("drops refusals the device later holds more than, said", () => {
    const storage = storageOf();
    keep(storage, {
      mostHeldBytes: 1_000_000,
      refusals: [
        { boundBytes: 5_000_000, refusedAtMs: 0, playbackId: 0 },
        { boundBytes: 6_000_000, refusedAtMs: 1000, playbackId: 1000 },
      ],
    });
    const later = playback(storage, [2, 2, 2], { nowMs: 2000 });
    expect(later.notes).toEqual([
      "picture buffer held 6.0 MB at once, more than 2 refusals kept said it could: not its size, and dropped",
    ]);
    expect(later.room.limitBytes()).toBe(30_000_000);
    expect(keptIn(storage)).toEqual({ mostHeldBytes: 6_000_000, refusals: [] });
  });
});

describe("a limit grown old, tested (D651 §5)", () => {
  /** Kept: two refusals, at 19 MB and 20 MB, the newest at 1000, with 10 MB held. */
  function grownOld(): ReturnType<typeof storageOf> {
    const storage = storageOf();
    keep(storage, {
      mostHeldBytes: 10_000_000,
      refusals: [
        { boundBytes: 19_000_000, refusedAtMs: 0, playbackId: 0 },
        { boundBytes: 20_000_000, refusedAtMs: 1000, playbackId: 1000 },
      ],
    });
    return storage;
  }

  it("is untested until its newest refusal is a week old, then tried a step above, said once", () => {
    const young = playback(grownOld(), [1, 1, 1], { nowMs: 1000 + refusalsTestedAfterMs - 1 });
    expect([young.room.limitBytes(), young.notes]).toEqual([20_000_000, []]);
    const old = playback(grownOld(), [1, 1, 1], { nowMs: 1000 + refusalsTestedAfterMs });
    expect(old.room.limit()).toEqual({
      bytes: 25_000_000,
      said: "testing 20.0 MB from 2 refusals",
      isTest: true,
    });
    expect(old.notes).toEqual([
      "picture buffer testing 20.0 MB from 2 refusals, its newest refusal a week old or more: tried at 25.0 MB",
    ]);
  });

  it("is gone where the test holds more than it", () => {
    const storage = grownOld();
    const test = playback(storage, [7, 7, 7], { nowMs: 1000 + refusalsTestedAfterMs });
    expect(test.notes.at(-1)).toBe(
      "picture buffer held 21.0 MB at once, more than 2 refusals kept said it could: not its size, and dropped",
    );
    expect(test.room.limitBytes()).toBe(30_000_000);
    const next = playback(storage, [1, 1, 1], { nowMs: 2000 + refusalsTestedAfterMs });
    expect([next.room.limitBytes(), next.notes]).toEqual([30_000_000, []]);
  });

  it("stands, renewed, where the test is refused at or under its step", () => {
    const storage = grownOld();
    const test = playback(storage, [6, 6, 6], { nowMs: 1000 + refusalsTestedAfterMs });
    test.room.refused(5e6, loadedTo30);
    // Its refusal at 23 MB renews the two under it, whose 20 MB holds at once.
    expect(test.room.limit()).toEqual({
      bytes: 20_000_000,
      said: "from 2 refusals",
      isTest: false,
    });
    const next = playback(storage, [1, 1, 1], { nowMs: 2000 + refusalsTestedAfterMs });
    expect(next.room.limit()).toEqual({
      bytes: 20_000_000,
      said: "from 2 refusals",
      isTest: false,
    });
    expect(next.notes).toEqual([]);
  });
});

describe("the evidence kept (D651 §2)", () => {
  it("removes the limit kept before D651, which is never read", () => {
    const storage = storageOf();
    storage.kept.set("orpheum.pictureBufferLimit", JSON.stringify({ userAgent: silk, bytes: 1 }));
    expect(playback(storage, [1, 1, 1]).room.limitBytes()).toBe(30_000_000);
    expect(storage.kept.has("orpheum.pictureBufferLimit")).toBe(false);
  });

  it("is none for another user agent, and a kept one that is no evidence is said and read as none", () => {
    const storage = storageOf();
    const refusals = [
      { boundBytes: 5_000_000, refusedAtMs: 0, playbackId: 0 },
      { boundBytes: 6_000_000, refusedAtMs: 1000, playbackId: 1000 },
    ];
    keep(storage, { mostHeldBytes: 1_000_000, refusals });
    expect(playback(storage, [0.2, 0.1, 0.1]).room.limitBytes()).toBe(6_000_000);
    keep(storage, { mostHeldBytes: 1_000_000, refusals });
    const updated = playback(storage, [0.2, 0.1, 0.1], { userAgent: `${silk}.1` });
    expect([updated.room.limitBytes(), updated.notes]).toEqual([30_000_000, []]);
    for (const bad of [
      "[not json",
      "7",
      JSON.stringify({ userAgent: silk, mostHeldBytes: "1", refusals: [] }),
      JSON.stringify({ userAgent: silk, mostHeldBytes: 1 }),
      JSON.stringify({ userAgent: silk, mostHeldBytes: 1, refusals: [{ boundBytes: 2e6 }] }),
    ]) {
      storage.kept.set(pictureBufferEvidenceKey, bad);
      const odd = playback(storage, [0.2, 0.1, 0.1]);
      expect([odd.room.limitBytes(), odd.notes.length]).toEqual([30_000_000, 1]);
    }
  });
});
