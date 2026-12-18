// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  bestLookOf,
  callLookOf,
  CallsLinkJudge,
  filmLookOf,
  LinkJudge,
  lostShareBetween,
  type LinkLook,
} from "./together-link.ts";

describe("a device's judgement of its own link (D740 §10)", () => {
  it("sees a call bad from 5% lost or a 500 ms round trip, clear under 2% and 300 ms, and unclear between", () => {
    expect(callLookOf(0, 40)).toBe("clear");
    expect(callLookOf(0.05, 40)).toBe("bad");
    expect(callLookOf(0, 500)).toBe("bad");
    expect(callLookOf(0.03, 40)).toBe("unclear");
    expect(callLookOf(0, 350)).toBe("unclear");
    expect(callLookOf(0.019, 299)).toBe("clear");
  });

  it("sees a film bad once it stalled two seconds of a look, and a moment's seek unclear", () => {
    expect(filmLookOf(0)).toBe("clear");
    expect(filmLookOf(1)).toBe("unclear");
    expect(filmLookOf(2)).toBe("bad");
  });

  it("takes the share lost since the last look, and none where nothing came or the counts went back", () => {
    expect(lostShareBetween(undefined, { packetsReceived: 90, packetsLost: 10 })).toBeCloseTo(0.1);
    const before = { packetsReceived: 1000, packetsLost: 10 };
    expect(lostShareBetween(before, { packetsReceived: 1190, packetsLost: 20 })).toBeCloseTo(0.05);
    expect(lostShareBetween(before, before)).toBe(0);
    expect(lostShareBetween(before, { packetsReceived: 50, packetsLost: 1 })).toBe(0);
  });

  it("looks at a device with several calls by its best, and with none as clear", () => {
    expect(bestLookOf([])).toBe("clear");
    expect(bestLookOf(["bad", "clear"])).toBe("clear");
    expect(bestLookOf(["bad", "unclear"])).toBe("unclear");
    expect(bestLookOf(["bad", "bad"])).toBe("bad");
  });

  it("turns poor after two bad looks in a row and fine after four clear, an unclear look breaking either run", () => {
    const judge = new LinkJudge();
    const said = (looks: readonly LinkLook[]): string[] => looks.map((look) => judge.look(look));
    expect(said(["bad", "unclear", "bad"])).toEqual(["fine", "fine", "fine"]);
    expect(said(["bad"])).toEqual(["poor"]);
    expect(said(["clear", "clear", "clear", "unclear", "clear", "clear", "clear"])).toEqual(
      Array.from({ length: 7 }, () => "poor"),
    );
    expect(said(["clear"])).toEqual(["fine"]);
    expect(judge.link()).toBe("fine");
  });

  it("judges its calls by the worse of the loss either way, a call that cannot say being no evidence", async () => {
    const sending = { packetsReceived: 500, packetsLost: 0, sentLossShare: 0.08, roundTripMs: 40 };
    const lossy = { measure: () => Promise.resolve(sending) };
    const mute = { measure: () => Promise.reject(new Error("closed")) };
    const judge = new CallsLinkJudge();
    expect(await judge.look([lossy, mute])).toBe("fine");
    expect(await judge.look([lossy, mute])).toBe("poor");
  });
});
