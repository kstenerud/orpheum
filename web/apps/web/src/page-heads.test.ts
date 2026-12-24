// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { sourcesHere, writtenBeside } from "./test-sources.ts";

/**
 * The sources beside page.tsx that still write a page's heading themselves, each with how many and
 * why Page does not draw it. One more in any file, or one in a file not here, fails (D735).
 */
const ownHeadings: Readonly<Record<string, number>> = {
  // Page itself.
  "page.tsx": 1,
  // Home's heading shares the page's top line with the size control, a row focus moves along.
  "home.tsx": 1,
  // A library's heading shares that top line with the listing's tools; and the page of no
  // library at all, which code-debt.md has for Page.
  "library-browse.tsx": 2,
  // A title's name stands beside its poster, in the head a film, a series and an episode share.
  "title-head.tsx": 1,
  // The playing page's title over the picture: a television's beside its way up (play-up.tsx),
  // elsewhere part of its ←'s press (player-back.tsx; the owner, 2026-12-20).
  "play-up.tsx": 1,
  "player-back.tsx": 1,
  // A castee's page while a film plays on the TV, nothing above its picture (D787 P15): its
  // heading for a screen reader alone, until the bar's way back draws it (P4).
  "play-castee.tsx": 1,
  // A guest's page of a watch together, drawn over the picture with no shell around it.
  "together-guest-controls.tsx": 1,
  // The signed-out forms, a card in the middle of a window with no shell.
  "credentials-form.tsx": 2,
  // The first run's two steps, the same card.
  "welcome.tsx": 2,
  // The name of a frame's list on a phone, where the list is the page.
  "listed-pages-frame.tsx": 1,
  // A credited person's name beside their face; code-debt.md has it for Page.
  "credits.tsx": 1,
  // The development gallery; code-debt.md has it for Page.
  "ui-gallery.tsx": 1,
  // Calibrate display has the whole screen, no shell, rail nor bar, its heading in the middle of
  // the edges it sets (D814 C7, C11); and out of full screen, over its note alone (§8).
  "calibrate-display.tsx": 2,
};

/**
 * The sources that place a way up themselves, each with how many and why Page does not place it.
 */
const ownWaysUp: Readonly<Record<string, number>> = {
  // Page itself, and the trail's own television form.
  "page.tsx": 1,
  "up-trail.tsx": 1,
  // A title's and a series' trail lies over the poster, above the head they share.
  "title.tsx": 1,
  "series.tsx": 1,
  // A frame's page on a phone: the way back to the frame's list, whatever page is drawn under it.
  "listed-pages-frame.tsx": 1,
  // Making a library has no heading of its own: its form's is shared with the first run's.
  // code-debt.md has it for Page.
  "create-library.tsx": 1,
};

const heading = /<h1[\s>]/gu;
const wayUp = /<(?:UpTrail|UpToParent)[\s/>]/gu;

describe("one component draws a page's head (D735)", () => {
  it("leaves every page's heading to Page but those listed with their reason", () => {
    const sources = sourcesHere(".tsx");
    expect(sources.length).toBeGreaterThan(100);
    expect(writtenBeside(sources, heading, ownHeadings)).toEqual([]);
  });

  it("leaves every page's way up to Page but those listed with their reason", () => {
    expect(writtenBeside(sourcesHere(".tsx"), wayUp, ownWaysUp)).toEqual([]);
  });

  it("finds a heading and a way up written by hand, so the checks above can fail", () => {
    const written: readonly (readonly [string, string])[] = [
      ["new-page.tsx", '<section><h1 id="a">A</h1><UpTrail upward={up} /></section>'],
      ["home.tsx", '<h1>A</h1><h1\n  className="b">B</h1>'],
      ["page.tsx", "<h1>A</h1><UpTrail upward={up} />"],
      ["quiet.tsx", "<h2>A</h2><UpTrailer />"],
    ];
    expect(writtenBeside(written, heading, ownHeadings)).toEqual([
      "new-page.tsx: 1",
      "home.tsx: 2",
    ]);
    expect(writtenBeside(written, wayUp, ownWaysUp)).toEqual(["new-page.tsx: 1"]);
  });
});
