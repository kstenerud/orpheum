// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createNavigation } from "./navigation.ts";
import { click, mount, servedBy, settleUntil } from "./test-dom.tsx";
import { fakePlace, withServices } from "./test-services.tsx";
import { Title, TitleView, type TitleDetail } from "./title.tsx";
import { IsAdminContext } from "./is-admin.ts";

/** A film of one file, with a tagline and an overview, as its page reads it. */
const metropolis: TitleDetail = {
  id: 10,
  kind: "film",
  name: "Metropolis",
  year: 1927,
  runtimeMs: 170 * 60_000,
  tagline: "A Los Angeles crime saga",
  overview: "A crime saga.",
  identificationState: "identified",
  art: { posterSha256: "p1" },
  versions: [
    {
      id: 1,
      files: [
        {
          id: 1,
          path: "/m/Metropolis (1927).mkv",
          streams: [
            { id: 1, kind: "video", codec: "h264" },
            { id: 2, kind: "audio", codec: "truehd", language: "en", channelCount: 8 },
          ],
        },
      ],
    },
  ],
  extras: [],
};

const played = (resumePositionMs: number): [number, unknown] => [
  200,
  { delivery: "direct", url: "/u", notDirectReasons: [], mediaToken: "a", resumePositionMs },
];

// The information page's layout, the owner's of 2026-11-26 (plans/info-page-revamp.md).
describe("a film's and an episode's page", () => {
  // The owner, 2026-10-29: "Play is the page's first button, not its last", and the rarely used
  // ones under a vertical "…", Mark as watched among them (plans/info-page-revamp.md).
  it("has Play as its first button, then the …, no Mark as watched nor correction loose on the page", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <IsAdminContext value={true}>
          <TitleView
            title={metropolis}
            onMatchCorrected={() => undefined}
            onWatchedChanged={() => undefined}
          />
        </IsAdminContext>,
      ),
    );
    const controls = [
      ...markup.matchAll(
        /<(?:a [^>]*class="title__play"|button|div [^>]*role="button")[^>]*>(?:<svg[^]*?<\/svg>)?([^<]*)/gu,
      ),
    ].map((control) => /aria-label="([^"]*)"/u.exec(control[0])?.[1] ?? control[1]);
    expect(controls).toEqual(["Play", "Play on this device. Change", "More actions"]);
    expect(markup).not.toContain("Mark as watched");
    expect(markup).not.toContain("Identified incorrectly");
    expect(markup).not.toContain("Report this");
  });

  // plans/info-page-revamp.md, "The action buttons": |< before Play, to the page before; greyed,
  // not gone, on a series' first or last; Play still the arrival though drawn after Previous.
  it("goes to an episode's previous page by its Previous, before its Play, its arrival still Play, and greys a Next with none", async () => {
    const finale: TitleDetail = {
      ...metropolis,
      id: 40,
      kind: "episode",
      name: "Pilot",
      art: {},
      episode: { seriesId: 20, seriesName: "Brass Arena", seasonNumber: 2, episodeNumber: 1 },
      extras: null,
      previous: { fileId: 6, itemId: 39, groupNumber: 1, numberInGroup: 9, isPartway: false },
    };
    const place = fakePlace("/titles/40");
    const services = servedBy({
      "GET /items/40": [200, finale],
      "POST /playback": played(0),
      "PUT /interest/page": [204, null],
      "DELETE /interest/page": [204, null],
    });
    const mounted = await mount(
      withServices(<Title id={40} />, { ...services, navigation: createNavigation(place) }),
    );
    const page = mounted.container;
    await settleUntil(() => page.querySelector("a.title__play") !== null);
    const row = [
      ...(page
        .querySelector(".title-head__actions")
        ?.querySelectorAll("a, :is(button, [role=button])") ?? []),
    ];
    const named = row.map((each) => each.getAttribute("aria-label") ?? each.textContent);
    expect(named.slice(0, 4)).toEqual([
      "Previous episode",
      "Play",
      "Play on this device. Change",
      "Next episode",
    ]);
    expect(row[0]?.getAttribute("aria-disabled")).toBeNull();
    expect(row[3]?.getAttribute("aria-disabled")).toBe("true");
    expect(page.querySelector('[data-focus-start="arrival"] a')?.className).toBe("title__play");
    await click(row[3]);
    expect(place.location.pathname).toBe("/titles/40");
    await click(row[0]);
    expect(place.location.pathname).toBe("/titles/39");
    mounted.unmount();
  });

  it("has no Previous nor Next on a film, not even greyed", () => {
    const markup = renderToStaticMarkup(withServices(<TitleView title={metropolis} />));
    expect(markup).not.toContain("Previous episode");
    expect(markup).not.toContain("Next episode");
  });

  // plans/info-page-revamp.md §4–5: the synopsis whole under the picture, the rest in a fold.
  it("says what it is about whole under its picture, with no More, and keeps its files in a closed fold", () => {
    const markup = renderToStaticMarkup(withServices(<TitleView title={metropolis} />));
    expect(markup).toContain(
      '<div class="title-head__about"><p class="title-head__tagline">A Los Angeles crime saga</p><p>A crime saga.</p></div>',
    );
    expect(markup).not.toContain("title-head__more");
    const fold =
      /<details class="title__fold"><summary>Cast, crew and file details<\/summary>.*<\/details>/su.exec(
        markup,
      )?.[0];
    expect(fold).toContain('<details class="title__details"><summary>File details</summary>');
  });

  // plans/info-page-revamp.md: beside the picture, the year and the length only.
  it("says its facts on one line: year and length, and the sound its Play plays in its fold", () => {
    const markup = renderToStaticMarkup(withServices(<TitleView title={metropolis} />));
    expect(markup).toContain(
      '<p class="title-head__facts"><span>1927</span><span>170 min</span></p>',
    );
    expect(/<details class="title__fold">.*<\/details>/su.exec(markup)?.[0]).toContain(
      "<span>TRUEHD · 7.1</span>",
    );
  });
});
