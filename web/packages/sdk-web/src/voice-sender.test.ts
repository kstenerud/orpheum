// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { followLoss, type LossFollowedSender, voiceLossLookEveryMs } from "./voice-sender.ts";

/** A sender whose partner reports each of losses in turn, one per look, that refuses its first change. */
function lossySender(losses: readonly number[]): {
  sender: LossFollowedSender;
  held: (number | undefined)[];
} {
  const held: (number | undefined)[] = [];
  let look = 0;
  let wasRefused = false;
  const sender = {
    getStats: () => {
      const fractionLost = losses[Math.min(look, losses.length - 1)];
      look += 1;
      return Promise.resolve(
        new Map([
          ["r", { type: "remote-inbound-rtp", kind: "audio", fractionLost, timestamp: look }],
        ]),
      );
    },
    getParameters: () => ({ encodings: [{ maxBitrate: held.at(-1) }] }),
    setParameters: (parameters: { encodings: { maxBitrate?: number }[] }) => {
      if (!wasRefused) {
        wasRefused = true;
        return Promise.reject(new Error("InvalidStateError"));
      }
      held.push(parameters.encodings[0]?.maxBitrate);
      return Promise.resolve();
    },
  };
  return { sender: sender as unknown as LossFollowedSender, held };
}

describe("a call's sender as its partner reports loss (D737 §1)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is held to a lower bitrate at each lossy report, a refused change tried again, until stopped", async () => {
    vi.useFakeTimers();
    const { sender, held } = lossySender([0, 0.1, 0.1, 0.1, 0.1]);
    const stop = followLoss(sender);
    await vi.advanceTimersByTimeAsync(voiceLossLookEveryMs);
    expect(held).toEqual([]);
    await vi.advanceTimersByTimeAsync(voiceLossLookEveryMs);
    expect(held).toEqual([]); // the first change refused
    await vi.advanceTimersByTimeAsync(voiceLossLookEveryMs);
    expect(held).toEqual([16_000]);
    stop();
    await vi.advanceTimersByTimeAsync(10 * voiceLossLookEveryMs);
    expect(held).toEqual([16_000]);
  });
});
