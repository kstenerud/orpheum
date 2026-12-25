// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { createApi } from "@orpheum/sdk/client";
import { upNextLeadMs } from "@orpheum/sdk/up-next-lead";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UpNextCard, upNextLines } from "./up-next.ts";

const bag = {
  itemId: 8,
  fileId: 8,
  name: "Bag",
  groupNumber: 1,
  numberInGroup: 3,
  isPartway: false,
};
const chosenThere = "Choose it on your phone or computer";

describe("a Chromecast's Up next words (D471)", () => {
  it("say the episode as the caster's offer does, and where it is chosen", () => {
    const disc = { ...bag, groupNumber: 2, groupName: "Disc 2" };
    expect(upNextLines({ episode: disc, ordering: "dvd" })).toEqual([
      "Up next: Disc 2 · 3 · Bag",
      chosenThere,
    ]);
    expect(upNextLines({ episode: { ...bag, groupNumber: 2 }, ordering: "dvd" })?.[0]).toBe(
      "Up next: Part 2 · 3 · Bag",
    );
    expect(upNextLines({ episode: bag, ordering: "absolute", isOnlyGroup: true })?.[0]).toBe(
      "Up next: Episode 3 · Bag",
    );
  });

  it("are none where nothing plays next, or it cannot be read now, as the caster offers none", () => {
    expect(upNextLines(undefined)).toBeUndefined();
    const away = { reason: "nodeAway", nodeName: "devnas" } as const;
    expect(
      upNextLines({ episode: { ...bag, unavailable: away }, ordering: "aired" }),
    ).toBeUndefined();
  });
});

describe("a Chromecast's Up next card (D471)", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  /** A video in the page, at positionSeconds of a film of durationSeconds, which the test moves along. */
  function videoAt(durationSeconds: number): {
    video: HTMLVideoElement;
    at: (positionSeconds: number) => void;
  } {
    const video = document.createElement("video");
    let positionSeconds = 0;
    Object.defineProperty(video, "duration", { get: () => durationSeconds });
    Object.defineProperty(video, "currentTime", { get: () => positionSeconds });
    Object.defineProperty(video, "ended", { get: () => positionSeconds >= durationSeconds });
    document.body.append(video);
    return {
      video,
      at: (to) => {
        positionSeconds = to;
        video.dispatchEvent(new Event("timeupdate"));
      },
    };
  }

  it("shows what plays next near the film's end, by the caster's rule, and goes before it and after", async () => {
    const asked: string[] = [];
    const api = createApi({
      origin: "https://core.example",
      getToken: () => "token",
      fetch: (request) => {
        asked.push(`${request.method} ${new URL(request.url).pathname}`);
        const body = { upNext: { episode: { ...bag, groupName: "Disc 1" }, ordering: "dvd" } };
        return Promise.resolve(Response.json(body));
      },
    });
    const { video, at } = videoAt(1200);
    const card = new UpNextCard(video, api, () => undefined);
    const shown = (): string | undefined => {
      const drawn = document.querySelector<HTMLElement>(".receiver__up-next");
      return drawn?.hidden === false ? drawn.textContent : undefined;
    };
    card.plays(7);
    await vi.waitFor(() => {
      expect(asked).toEqual(["GET /api/v1/files/7/up-next"]);
    });
    at(100);
    expect(shown()).toBeUndefined();
    at(1200 - upNextLeadMs / 1000 + 1);
    expect(shown()).toBe(`Up next: Disc 1 · 3 · Bag${chosenThere}`);
    // Seeked back, as the caster's remote hides its own.
    at(600);
    expect(shown()).toBeUndefined();
    at(1200);
    expect(shown()).toBe(`Up next: Disc 1 · 3 · Bag${chosenThere}`);
    // The next film plays: nothing until its own is read.
    card.plays(0);
    expect(shown()).toBeUndefined();
    card.remove();
    expect(document.querySelector(".receiver__up-next")).toBeNull();
  });

  it("shows it from the film's credits where it has a credits segment, as the player does (D546)", async () => {
    const api = createApi({
      origin: "https://core.example",
      getToken: () => "token",
      fetch: () => Promise.resolve(Response.json({ upNext: { episode: bag, ordering: "aired" } })),
    });
    const { video, at } = videoAt(1200);
    const card = new UpNextCard(video, api, () => undefined);
    const shown = (): boolean =>
      document.querySelector<HTMLElement>(".receiver__up-next")?.hidden === false;
    card.plays(7, [
      { type: "intro", startMs: 0, endMs: 60_000 },
      { type: "credits", startMs: 900_000, endMs: 1_000_000 },
      { type: "credits", startMs: 1_100_000, endMs: 1_200_000 },
    ]);
    at(1100);
    await vi.waitFor(() => {
      expect(shown()).toBe(true);
    });
    at(1099);
    expect(shown()).toBe(false);
    // The next film, with no credits segment, is back on the fixed lead.
    card.plays(8);
    at(1200 - upNextLeadMs / 1000 + 1);
    await vi.waitFor(() => {
      expect(shown()).toBe(true);
    });
    at(1100);
    expect(shown()).toBe(false);
    card.remove();
  });

  it("draws the card and tells it shown once as it comes to show, not at each timeupdate (the web audit, 2026-12-02)", async () => {
    const api = createApi({
      origin: "https://core.example",
      getToken: () => "token",
      fetch: () => Promise.resolve(Response.json({ upNext: { episode: bag, ordering: "aired" } })),
    });
    const { video, at } = videoAt(1200);
    const card = new UpNextCard(video, api, () => undefined);
    const told: number[] = [];
    card.tellsShown((next) => told.push(next.fileId));
    card.plays(7);
    at(1199);
    await vi.waitFor(() => {
      expect(told).toEqual([8]);
    });
    const line = document.querySelector(".receiver__up-next p");
    at(1199.25);
    at(1199.5);
    expect(told).toEqual([8]);
    expect(document.querySelector(".receiver__up-next p")).toBe(line);
    // Seeked back and on again: it comes to show again, and says so.
    at(600);
    at(1199);
    expect(told).toEqual([8, 8]);
    card.remove();
  });

  // The owner, 2026-12-25: Android's cast controls had no next and previous over a series (D858).
  it("tells which ways the cast can move from each film, none as each starts", async () => {
    const answers: Record<string, unknown> = {
      "/api/v1/files/7/up-next": { upNext: { episode: bag, ordering: "aired" }, previous: bag },
      "/api/v1/files/8/up-next": { previous: bag },
      "/api/v1/files/9/up-next": {
        upNext: { episode: { ...bag, unavailable: { reason: "nodeAway" } }, ordering: "aired" },
      },
    };
    const api = createApi({
      origin: "https://core.example",
      getToken: () => "token",
      fetch: (request) => Promise.resolve(Response.json(answers[new URL(request.url).pathname])),
    });
    const { video } = videoAt(1200);
    const card = new UpNextCard(video, api, () => undefined);
    const told: string[] = [];
    card.tellsWays((ways) => told.push(`${String(ways.hasNext)} ${String(ways.hasPrevious)}`));
    for (const [index, fileId] of [7, 8, 9].entries()) {
      card.plays(fileId);
      await vi.waitFor(() => {
        expect(told).toHaveLength(2 * (index + 1));
      });
    }
    card.plays(0);
    expect(told).toEqual([
      "false false",
      "true true",
      "false false",
      "false true",
      "false false",
      "false false",
      "false false",
    ]);
    card.remove();
  });
});
