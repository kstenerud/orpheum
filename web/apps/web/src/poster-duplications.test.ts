// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { rulesOf, sourcesHere, writtenBeside, writtenTwice } from "./test-sources.ts";

type Sources = readonly (readonly [string, string])[];

/** Every source here that is not a test. */
function shipped(): Sources {
  return [...sourcesHere(".ts"), ...sourcesHere(".tsx")];
}

const clockDrawn = /<PosterClock\b/gu;
const clocksDrawn: Readonly<Record<string, number>> = {
  // PosterWaiting: the one poster not yet here, behind a tile's image, in a row and in a grid.
  "poster.tsx": 1,
  // The gallery shows the icon itself, among the icons.
  "ui-gallery.tsx": 1,
};

/** A scroll sideways: the place read or set, or a scroll asked for by how far left. */
const rowScrolledSideways = /\bscrollLeft\b|\.scroll(?:To|By)\(\{\s*left\b/gu;
const rowsScrolledSideways: Readonly<Record<string, number>> = {
  // scrollRowAPage and showPosterInRow, which know the row's padding and its fade.
  "poster-row-ends.ts": 4,
  // usePathEndShown: not a row but the file picker's path field, its end (the folder's name) shown
  // while it is not edited (file-picker.md §3.1). An input has no padding or fade to keep clear of.
  "file-picker-focus.ts": 1,
};

describe("a poster's drawing is written once (the forms audit's §4, item 11)", () => {
  it("draws the poster not yet here in one place", () => {
    expect(writtenBeside(shipped(), clockDrawn, clocksDrawn)).toEqual([]);
  });

  it("scrolls a row sideways in one place, which keeps a poster clear of the row's fade", () => {
    expect(writtenBeside(shipped(), rowScrolledSideways, rowsScrolledSideways)).toEqual([]);
  });

  it("writes no rule of a poster's sheets a second time", () => {
    const sheets = sourcesHere(".css").filter(([name]) => name.startsWith("poster"));
    expect(sheets.map(([name]) => name)).toEqual([
      "poster-card.css",
      "poster-row.css",
      "poster.css",
    ]);
    expect(writtenTwice(rulesOf(sheets))).toEqual([]);
  });

  it("finds each of them written again, so the checks above can fail", () => {
    const copied: Sources = [
      ["home.tsx", "<span><PosterClock /></span>"],
      ["series-season-shown.ts", "row.scrollLeft += box.right - rowBox.right;"],
      ["series.tsx", "row.scrollBy({ left: 40 });"],
    ];
    expect(writtenBeside(copied, clockDrawn, clocksDrawn)).toEqual(["home.tsx: 1"]);
    expect(writtenBeside(copied, rowScrolledSideways, rowsScrolledSideways)).toEqual([
      "series-season-shown.ts: 1",
      "series.tsx: 1",
    ]);
    const sheet: Sources = [
      [
        "poster.css",
        `.poster { display: grid; place-items: center; aspect-ratio: 2 / 3; color: red; }
         .poster-waiting { display: grid; place-items: center; aspect-ratio: 2 / 3; color: red; }`,
      ],
    ];
    expect(writtenTwice(rulesOf(sheet))).toEqual([".poster | .poster-waiting: 4"]);
  });
});
