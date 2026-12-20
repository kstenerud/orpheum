// SPDX-License-Identifier: MPL-2.0

import { sendFailuresTo, type SentLevel } from "@orpheum/sdk/problem";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SenderSeen } from "./caf.ts";
import { SenderNotes, senderEventsKept, senderMark } from "./sender-notes.ts";

const mac: SenderSeen = {
  id: "48:3f2a9c1e-7d1b-4c0a-9e33-aa01b2c3d4e5.15:sender-0c9e8f",
  userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0",
};
const pixel: SenderSeen = {
  id: "48:3f2a9c1e-7d1b-4c0a-9e33-aa01b2c3d4e5.22:sender-71aa04",
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 3a) AppleWebKit/537.36 Chrome/131.0",
};

afterEach(() => {
  vi.restoreAllMocks();
  sendFailuresTo(() => undefined);
});

/** What the core's log is sent from now on, each line with its level. */
function sentToTheLog(): (readonly [string, SentLevel])[] {
  vi.spyOn(console, "debug").mockImplementation(() => undefined);
  const sent: (readonly [string, SentLevel])[] = [];
  sendFailuresTo((text, level) => sent.push([text, level]));
  return sent;
}

describe("the receiver's notes of its senders (VQ482)", () => {
  it("say to the core's log, as the receiver answers, how many senders CAF has connected and which, with their comings and goings", () => {
    // The owner's Mac, 2026-12-12: the receiver signed in for the Mac's grant at once, yet the Mac
    // heard no ready; nothing said whether the answer had the Mac's sender to go to.
    const sent = sentToTheLog();
    let now = Date.parse("2026-12-12T18:04:05.120Z");
    const notes = new SenderNotes(
      () => [pixel, mac],
      () => new Date(now),
    );
    notes.heard("SENDER_CONNECTED", pixel);
    now += 2000;
    notes.heard("SENDER_CONNECTED", mac);
    notes.answered({ type: "ready", deviceId: 7 });
    expect(sent).toEqual([
      [
        "the receiver answered ready at 18:04:07.120Z to every sender: 2 connected " +
          "(71aa04 (Android), 0c9e8f (Mac)); senders' comings and goings: " +
          "18:04:05.120Z SENDER_CONNECTED 71aa04 (Android); 18:04:07.120Z SENDER_CONNECTED 0c9e8f (Mac)",
        "debug",
      ],
    ]);
  });

  it("say a failed answer's code, and none connected where CAF lists none or cannot", () => {
    const sent = sentToTheLog();
    const notes = new SenderNotes(() => {
      throw new Error("CAF has no senders to give");
    });
    notes.answered({ type: "failed", reason: "refused", code: "versionMismatch" });
    expect(sent[0]?.[0]).toMatch(
      /^the receiver answered failed \(versionMismatch\) at .* 0 connected \(none\); senders' comings and goings: none heard$/u,
    );
    expect(sent[0]?.[0]).not.toContain("refused");
  });

  it("keep the last of the senders' comings and goings alone", () => {
    const sent = sentToTheLog();
    const notes = new SenderNotes(() => []);
    for (let count = 0; count < senderEventsKept + 3; count += 1) {
      notes.heard(`EVENT_${String(count)}`, undefined);
    }
    notes.answered({ type: "ready", deviceId: 1 });
    expect(sent[0]?.[0]).not.toContain("EVENT_2;");
    expect(sent[0]?.[0]).toContain(`EVENT_3;`);
    expect(sent[0]?.[0]).toContain(`EVENT_${String(senderEventsKept + 2)}`);
  });

  it("mark a sender by its id's last characters and its kind of device, never its whole user agent", () => {
    expect(senderMark(mac)).toBe("0c9e8f (Mac)");
    expect(senderMark({ id: "x", userAgent: "" })).toBe("x (other)");
  });
});
