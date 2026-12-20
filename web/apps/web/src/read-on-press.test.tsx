// SPDX-License-Identifier: MPL-2.0

// @vitest-environment happy-dom
import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { AppShell } from "./app-shell.tsx";
import { seriesKey, titleKey } from "./item-detail.ts";
import { Link } from "./link.tsx";
import type { Heard } from "./test-dom.tsx";
import { click, mount, servedBy, settleUntil, unanswered } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { Title } from "./title.tsx";
import { heldAnswer } from "./use-resource.ts";

const film = { id: 7, kind: "film", name: "Metropolis", versions: [] };
const series = { id: 9, kind: "series", name: "Metropolis", seasons: [] };

/** The shell, drawing links to film 7's page and series 9's, its requests heard. */
async function shellWithLinks(heard: Heard[]) {
  const services = servedBy(
    {
      "GET /libraries": [200, { libraries: [] }],
      "GET /home": [200, { continueWatching: [] }],
      "GET /items/7": [200, film],
      "GET /items/9": [200, series],
    },
    heard,
  );
  return await mount(
    withServices(
      <AppShell
        isAdmin={false}
        canHostWatchTogether={false}
        currentScreen="browse"
        onSignOut={() => undefined}
        signedInAs={{ name: "partner", deviceName: undefined }}
      >
        <Link to={{ screen: "title", itemId: 7 }}>film</Link>
        <Link to={{ screen: "series-page", collectionId: 9, season: 2 }}>series</Link>
      </AppShell>,
      services,
    ),
  );
}

describe("a press of a link to an item's page (the owner, 2026-11-28)", () => {
  it("reads a film's page as it is pressed, under the page's own key", async () => {
    const heard: Heard[] = [];
    const mounted = await shellWithLinks(heard);
    await click(mounted.container.querySelector('a[href="/titles/7"]'));
    expect(heard.filter((each) => each.methodAndPath === "GET /items/7")).toHaveLength(1);
    await settleUntil(() => heldAnswer(titleKey(7)) !== undefined);
    expect(heldAnswer(titleKey(7))).toEqual(film);
    mounted.unmount();
  });

  it("reads a series' page at the season its link names", async () => {
    const heard: Heard[] = [];
    const mounted = await shellWithLinks(heard);
    await click(mounted.container.querySelector('a[href^="/series/9"]'));
    const read = heard.filter((each) => each.methodAndPath === "GET /items/9");
    expect(read.map((each) => each.query)).toEqual(["?season=2"]);
    await settleUntil(() => heldAnswer(seriesKey(9)) !== undefined);
    expect(heldAnswer(seriesKey(9))).toEqual(series);
    mounted.unmount();
  });
});

describe("a title's page still unread (the owner, 2026-11-28)", () => {
  it("draws no trail, so an episode's never names Films before its series", async () => {
    const services = servedBy({
      "GET /items/7": [unanswered],
      "PUT /interest/page": [204, null],
      "DELETE /interest/page": [204, null],
    });
    const page = await mount(withServices(<Title id={7} />, services));
    expect(page.container.textContent).toContain("Loading");
    expect(page.container.querySelector(".up-trail")).toBeNull();
    page.unmount();
  });
});
