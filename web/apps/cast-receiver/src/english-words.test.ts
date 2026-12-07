// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { ReceiverPicturePanel, type PictureDecision } from "./picture-panel.ts";
import { upNextLines } from "./up-next.ts";

/**
 * web/packages/sdk/testdata/english-words.json: how a place and a track are said in English, which
 * the web app's tests hold its catalogue to as well.
 */
interface EnglishWords {
  readonly places: readonly {
    readonly name: string;
    readonly ordering: string;
    readonly place: {
      readonly groupNumber: number;
      readonly numberInGroup: number;
      readonly groupName?: string;
      readonly isOnlyGroup?: boolean;
    };
    readonly says: string;
  }[];
  readonly subtitleTracks: readonly {
    readonly name: string;
    readonly track: Readonly<Record<string, unknown>>;
    readonly says: string;
  }[];
}

const shared = JSON.parse(
  readFileSync(
    path.join(import.meta.dirname, "../../../packages/sdk/testdata/english-words.json"),
    "utf8",
  ),
) as EnglishWords;

describe("a Chromecast's words, as the web app's English catalogue says them (§5 Q2)", () => {
  it.each(shared.places)("says an episode's place in its Up next: $name", (each) => {
    const { isOnlyGroup, ...episode } = each.place;
    const upNext = {
      episode: { ...episode, itemId: 8, fileId: 8, name: "Bag", isPartway: false },
      ordering: each.ordering,
      ...(isOnlyGroup === undefined ? {} : { isOnlyGroup }),
    };
    expect(upNextLines(upNext)?.[0]).toBe(`Up next: ${each.says} · Bag`);
  });

  it.each(shared.subtitleTracks)("names a subtitle track on its remote: $name", (each) => {
    const flags = { isDefault: false, isForced: false, isHearingImpaired: false };
    const decision = {
      subtitles: [{ assUrl: "/s/1.ass", vttUrl: "/s/1.vtt", ...flags, ...each.track }],
    } as unknown as PictureDecision;
    const panel = new ReceiverPicturePanel(
      decision,
      { video: document.createElement("video"), note: () => undefined },
      { fetch: () => Promise.resolve(new Response("WEBVTT\n")), authorization: "", language: "en" },
    );
    expect(panel.read()?.subtitles.map((option) => option.label)).toEqual([each.says]);
  });
});
