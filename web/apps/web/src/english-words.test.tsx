// SPDX-License-Identifier: MPL-2.0

import { readFileSync } from "node:fs";
import path from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { placeCode } from "./episode-place.ts";
import { i18n } from "./i18n.ts";
import type { SubtitleTrack } from "./subtitle-choice.ts";
import { useTrackLabel } from "./subtitle-label.ts";

/**
 * web/packages/sdk/testdata/english-words.json: how a place and a track are said in English, which
 * the Google Cast receiver's tests hold the SDK's English to as well.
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
    readonly track: Partial<SubtitleTrack>;
    readonly says: string;
  }[];
}

const shared = JSON.parse(
  readFileSync(
    path.join(import.meta.dirname, "../../../packages/sdk/testdata/english-words.json"),
    "utf8",
  ),
) as EnglishWords;

/** The menu's name of track, as the Play page's menus name it. */
function TrackName(props: { readonly track: SubtitleTrack }): string {
  return useTrackLabel()(props.track);
}

describe("the catalogue's English, as a Chromecast says it (§5 Q2)", () => {
  it.each(shared.places)("says an episode's place: $name", (each) => {
    expect(placeCode(i18n.t.bind(i18n), each.ordering, each.place)).toBe(each.says);
  });

  it.each(shared.subtitleTracks)("names a subtitle track: $name", (each) => {
    const track: SubtitleTrack = {
      assUrl: "/s/1.ass",
      vttUrl: "/s/1.vtt",
      language: "",
      isDefault: false,
      isForced: false,
      isHearingImpaired: false,
      ...each.track,
    };
    expect(renderToStaticMarkup(<TrackName track={track} />)).toBe(each.says);
  });
});
