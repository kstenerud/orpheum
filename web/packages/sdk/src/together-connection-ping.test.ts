// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { noRight, startingTuning, type TogetherSocketListeners } from "./together.ts";
import {
  castReceiverPingEveryMs,
  createTogetherConnection,
  pingEveryMs,
  youngPingEveryMs,
  youngPings,
} from "./together-connection.ts";

const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 4,
  sessionId: 1,
  memberId: 7,
  deviceId: 9,
  group: { state: "paused", positionMs: 1000, rate: 1, fileId: 3 },
  roster: [{ id: 7, name: "Gran", devices: [{ id: 9, role: "video" }] }],
};

describe("a connection given its own ping interval (D826 §2)", () => {
  it("pings each pingEveryMs it is given, and each pingEveryMs when given none", () => {
    vi.useFakeTimers();
    try {
      const pingsEach = (given: number | undefined): number[] => {
        const sent: Record<string, unknown>[] = [];
        const opened: TogetherSocketListeners[] = [];
        const connection = createTogetherConnection({
          credential: "c",
          openSocket: (listeners) => {
            opened.push(listeners);
            return {
              send: (text) => sent.push(JSON.parse(text) as Record<string, unknown>),
              close: () => undefined,
            };
          },
          monotonicMs: () => 0,
          pingEveryMs: given,
        });
        connection.open();
        opened[0]!.onOpen();
        opened[0]!.onMessage(JSON.stringify(welcome));
        const pings = (): number => sent.filter((each) => each["type"] === "ping").length;
        vi.advanceTimersByTime(youngPings * youngPingEveryMs); // past its young pings
        const counted: number[] = [];
        for (let second = 1; second <= 30; second += 1) {
          const before = pings();
          vi.advanceTimersByTime(1000);
          if (pings() > before) {
            counted.push(second);
          }
          opened[0]!.onMessage(JSON.stringify({ type: "pong", tMono: 0 }));
        }
        connection.close();
        return counted;
      };
      const gaps = (seconds: number[]): number[] =>
        seconds.slice(1).map((each, index) => (each - seconds[index]!) * 1000);
      expect(gaps(pingsEach(castReceiverPingEveryMs))).toEqual(
        Array(5).fill(castReceiverPingEveryMs),
      );
      expect(gaps(pingsEach(undefined))).toEqual([pingEveryMs]);
    } finally {
      vi.useRealTimers();
    }
  });
});
