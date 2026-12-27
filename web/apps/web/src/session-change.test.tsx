// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import type { Route } from "./router.ts";
import { episodeReachedOf, noteEpisodeReached } from "./episode-reached.ts";
import { forgetTheSession, forgottenWithTheSession } from "./session-forgetting.ts";
import { rememberedInTheSession } from "./remembered.ts";
import type { Services } from "./services.ts";
import {
  mount,
  servedBy,
  settleUntil,
  unanswered,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

/** What a signed-in shell asks in the background, whoever is signed in: nothing of an account's. */
const background: Answers = {
  "GET /libraries": [200, { libraries: [] }],
  "GET /client-settings": [
    200,
    {
      screenRefreshFirstWaitSeconds: 2,
      screenRefreshLongestWaitSeconds: 30,
      screenRefreshFailedWaitSeconds: 5,
      interestSaidEverySeconds: 30,
      shouldShowDeveloperPages: false,
    },
  ],
  "GET /me/together": [200, { sessions: [] }],
  "GET /home": [200, { continueWatching: [] }],
  "GET /me": [
    [200, { id: 1, name: "first", role: "user", isAdmin: false, rights: ["browse", "signOut"] }],
    [200, { id: 2, name: "second", role: "user", isAdmin: false, rights: ["browse", "signOut"] }],
  ],
  "PUT /interest/page": [204, null],
  "DELETE /interest/page": [204, null],
  "POST /playback": [200, directDecision({ resumePositionMs: 0 })],
  "DELETE /playback/t": [204, null],
};

/** Film 7 as the first account has it: stopped 12 minutes in. */
const filmOfTheFirst = {
  id: 7,
  kind: "film",
  name: "Film 7",
  identificationState: "identified",
  art: {},
  versions: [
    { id: 1, files: [{ id: 70, path: "/m/a.mkv", streams: [], resumePositionMs: 12 * 60_000 }] },
  ],
};

/** Series 6 as the first account read it. */
const seriesOfTheFirst = {
  id: 6,
  kind: "series",
  name: "Long Run",
  art: {},
  seasons: [{ seasonNumber: 1, episodeCount: 0 }],
};

/**
 * Signs in as the first account at route, waits until shown says the first's page is drawn, then
 * signs out and in as a second account in the same tab, the second's reads never answering: what
 * the page then draws can only be what the tab held of the first.
 */
async function secondAccountAt(
  route: Route,
  answers: Answers,
  /** Whether the page's markup, accessible names included, is the first's page drawn. */
  shown: (drawn: string) => boolean,
): Promise<{ readonly mounted: Mounted; readonly heard: readonly Heard[] }> {
  const heard: Heard[] = [];
  const services: Services = servedBy({ ...background, ...answers }, heard, "first");
  services.navigation.replace(route);
  const mounted = await mount(withServices(<App />, services));
  await settleUntil(() => shown(mounted.container.innerHTML));
  act(() => {
    services.session.signOut();
  });
  act(() => {
    services.session.signIn("second");
    services.navigation.replace(route);
  });
  await settleUntil(() => heard.filter((each) => each.methodAndPath === "GET /me").length >= 2);
  return { mounted, heard };
}

describe("a second account signed in in the same tab (the page-state research, 2026-12-07)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("sees nothing of the first's film or the place the first stopped at while its read is under way", async () => {
    const second = await secondAccountAt(
      { screen: "title", itemId: 7 },
      { "GET /items/7": [[200, filmOfTheFirst], unanswered] },
      // The place stopped at is in Play's name, its triangle drawn alone (PlayIconLink).
      (drawn) => drawn.includes("Film 7") && drawn.includes("12:00"),
    );
    mounted = second.mounted;
    await settleUntil(
      () => second.heard.filter((each) => each.methodAndPath === "GET /items/7").length >= 2,
    );
    expect(mounted.container.innerHTML).not.toContain("Film 7");
    expect(mounted.container.innerHTML).not.toContain("12:00");
  });

  it("sees nothing of a series the first read", async () => {
    const second = await secondAccountAt(
      { screen: "series-page", collectionId: 6 },
      {
        "GET /items/6": [[200, seriesOfTheFirst], unanswered],
        "GET /items/6/groups/1": [200, { episodes: [] }],
      },
      (drawn) => drawn.includes("Long Run"),
    );
    mounted = second.mounted;
    await settleUntil(
      () => second.heard.filter((each) => each.methodAndPath === "GET /items/6").length >= 2,
    );
    expect(mounted.container.innerHTML).not.toContain("Long Run");
  });
});

describe("the session's one forgetter", () => {
  it("forgets every memory a kind of page keeps in the tab, and whatever a module gave it", () => {
    const pages = rememberedInTheSession<string>();
    pages.set("title/7", "the first's");
    let forgotten = 0;
    forgottenWithTheSession(() => {
      forgotten += 1;
    });
    forgetTheSession();
    expect(pages.get("title/7")).toBeUndefined();
    expect(forgotten).toBe(1);
  });

  it("forgets the episode an account reached of a series, which the next account's page of it would open at", () => {
    noteEpisodeReached(7, { season: 2, episodeId: 31 });
    forgetTheSession();
    expect(episodeReachedOf(7)).toBeUndefined();
  });
});
