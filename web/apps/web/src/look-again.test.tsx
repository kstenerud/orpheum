// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { IsAdminContext } from "./is-admin.ts";
import { SeriesView, type SeriesDetail } from "./series.tsx";
import {
  buttonNamed,
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { TitleView, type TitleDetail } from "./title.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const film: TitleDetail = {
  id: 10,
  kind: "film",
  name: "A Film",
  identificationState: "identified",
  art: {},
  versions: [],
  extras: null,
};

const series: SeriesDetail = { id: 20, kind: "series", name: "A Series", art: {}, seasons: [] };

/** Whether the page's ⋮, opened, offers Look again; a page with nothing in it has no ⋮. */
async function isLookAgainOffered(page: HTMLElement): Promise<boolean> {
  const more = buttonNamed(page, "More actions");
  if (more === undefined) {
    return false;
  }
  await click(more);
  return [...page.querySelectorAll("button")].some((button) => button.textContent === "Look again");
}

// The owner, 2026-12-25: a beta tester's film was matched with no poster, and nothing on its page
// could have it looked up again (D857).
describe("an admin's Look again in a title's ⋮ (D857)", () => {
  it.each([
    ["a film's", <TitleView key="film" title={film} onMatchCorrected={() => undefined} />, 10],
    ["a series'", <SeriesView key="series" series={series} />, 20],
  ])("on %s page looks it up again, and says so among its notes", async (_page, view, id) => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <IsAdminContext value={true}>{view}</IsAdminContext>,
        servedBy({ [`POST /items/${String(id)}/refresh`]: [202, { isQueued: true }] }, heard),
      ),
    );
    const page = mounted.container;
    await click(buttonNamed(page, "More actions"));
    await click(buttonWithText(page, "Look again"));
    await settleUntil(() => page.textContent.includes("It will be looked up again shortly."));
    expect(heard.map((request) => request.methodAndPath)).toContain(
      `POST /items/${String(id)}/refresh`,
    );
  });

  it("is offered to no one else, nor on an episode's page, which the server does not look up", async () => {
    mounted = await mount(withServices(<TitleView title={film} />));
    expect(await isLookAgainOffered(mounted.container)).toBe(false);
    mounted.unmount();
    const episode: TitleDetail = {
      ...film,
      kind: "episode",
      episode: { seriesId: 20, seriesName: "A Series", seasonNumber: 1, episodeNumber: 1 },
    };
    mounted = await mount(
      withServices(
        <IsAdminContext value={true}>
          <TitleView title={episode} />
        </IsAdminContext>,
      ),
    );
    expect(await isLookAgainOffered(mounted.container)).toBe(false);
  });
});
