// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { answerFreshForMs, isFreshSince, neverFresh, readBegunNow } from "./answer-freshness.ts";
import { servedBy } from "./test-dom.tsx";

afterEach(() => {
  vi.useRealTimers();
});

// Play read its film again a moment after the film's page had (D891 §3).
describe("an answer's freshness", () => {
  it("lasts answerFreshForMs from its read's begin", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const begun = readBegunNow();
    vi.setSystemTime(Date.now() + answerFreshForMs - 1);
    expect(isFreshSince(begun)).toBe(true);
    vi.setSystemTime(Date.now() + 1);
    expect(isFreshSince(begun)).toBe(false);
    expect(isFreshSince(neverFresh)).toBe(false);
  });

  it("ends at a write, but not at a read, what the page shows, a problem reported or a playback opened", async () => {
    const { api } = servedBy(
      {
        "GET /me/together": [200, { sessions: [] }],
        "PUT /interest/tiles": [204, null],
        "POST /client-log-archives": [204, null],
        "POST /playback": [200, {}],
        "DELETE /invitations/1": [204, null],
      },
      [],
      "token",
    );
    const begun = readBegunNow();
    await api.GET("/me/together");
    await api.PUT("/interest/tiles", { body: { items: [] } });
    await api.POST("/client-log-archives", {
      body: { entries: [{ message: "a problem", page: "/", metAtMs: 0 }] },
    });
    const playableFormats = {
      containers: [],
      videoCodecs: [],
      audioCodecs: [],
      subtitleFormats: [],
    };
    await api.POST("/playback", { body: { fileId: 7, playableFormats } });
    expect(isFreshSince(begun)).toBe(true);
    await api.DELETE("/invitations/{id}", { params: { path: { id: 1 } } });
    expect(isFreshSince(begun)).toBe(false);
  });
});
