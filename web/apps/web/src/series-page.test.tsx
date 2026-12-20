// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A series is one page with a row of its seasons (D367 §9, D379): choosing a season replaces the history's
 * entry, and returning to the series shows the season of the episode one comes back from, that
 * episode focused.
 */

import "./i18n.ts";

import { act, useEffect, useState, type JSX, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { fromTheStart } from "./router.ts";
import {
  episodeReachedOf,
  noteEpisodeReached,
  useEpisodesReachedLetGoOnGoing,
} from "./episode-reached.ts";
import { createNavigation } from "./navigation.ts";
import { PlayTop } from "./play-up.tsx";
import { Series, type SeriesDetail } from "./series.tsx";
import { useRoute } from "./services.ts";
import {
  bodyField,
  click,
  mount,
  playbackCauses,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { fakePlace, testServices, withServices } from "./test-services.tsx";

const series: SeriesDetail = {
  id: 6,
  kind: "series",
  name: "Long Run",
  art: {},
  seasons: [1, 2].map((seasonNumber) => ({ seasonNumber, episodeCount: 1 })),
};

/** An episode of season, numbered number, with id. */
function episode(id: number, season: number) {
  return {
    id,
    seasonNumber: season,
    episodeNumber: 1,
    name: `Episode ${String(id)}`,
    identificationState: "identified",
    hasLiveFile: true,
  };
}

const answers: Answers = {
  "GET /items/6": [200, series],
  "GET /items/6/groups/1": [200, { episodes: [episode(41, 1)] }],
  "GET /items/6/groups/2": [200, { episodes: [episode(42, 2)] }],
  "PUT /interest/page": [204, null],
  "DELETE /interest/page": [204, null],
};

let shown: Mounted | undefined;

/**
 * Shows its children once shown() is called, so a test notes an episode reached after its mount,
 * which forgets what an earlier test left (resetOnEachTestMount), and before the page shows.
 */
let show: (() => void) | undefined;
function ShownLater(props: { readonly children: ReactNode }): JSX.Element {
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    show = () => {
      setIsShown(true);
    };
  }, []);
  return <>{isShown ? props.children : null}</>;
}

/** The Series list, standing in, and a series' page, letting episodes reached go as the app does. */
function ListAndSeries(): JSX.Element {
  useEpisodesReachedLetGoOnGoing();
  const route = useRoute();
  return route.screen === "series-page" ? <Series id={route.collectionId} /> : <p>{"list"}</p>;
}

afterEach(() => {
  shown?.unmount();
  shown = undefined;
});

describe("a series' page, one page with a season picker (D367 §9)", () => {
  it("replaces its entry with the season chosen, adding no step to the history", async () => {
    const place = fakePlace("/browse?library=2");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "series-page", collectionId: 6 });
    shown = await mount(withServices(<Series id={6} />, { ...servedBy(answers), navigation }));
    const { container } = shown;
    await settleUntil(() => container.querySelector(".series__seasons a") !== null);
    // Its poster in the row of seasons (D379 §2), no list opened between.
    await click(container.querySelector('.series__seasons a[href="/series/6?season=2"]'));
    expect(place.addresses).toEqual(["/browse?library=2", "/series/6?season=2"]);
    expect(navigation.route()).toEqual({ screen: "series-page", collectionId: 6, season: 2 });
    expect(navigation.behind()).toEqual([{ screen: "browse", library: 2 }]);
  });

  it("returned to from an episode, shows that episode's season, the episode focused", async () => {
    const place = fakePlace("/series/6?season=1");
    const navigation = createNavigation(place, false);
    shown = await mount(
      withServices(
        <ShownLater>
          <Series id={6} season={1} />
        </ShownLater>,
        { ...servedBy(answers), navigation },
      ),
    );
    noteEpisodeReached(6, { season: 2, episodeId: 42 });
    act(() => {
      show?.();
    });
    await settleUntil(() => document.activeElement?.getAttribute("href") === "/titles/42");
    expect(place.addresses).toEqual(["/series/6?season=2"]);
    expect(shown.container.querySelector("h2")?.textContent).toBe("Season 2");
  });

  // The owner's Fire TV, 2026-10-29: a series opened from the Series list showed an episode played
  // earlier, scrolled down to it, not the page's top.
  it("opened afresh by a step forward shows its own season, though one of its episodes was reached before", async () => {
    const place = fakePlace("/browse?library=2");
    const navigation = createNavigation(place, false);
    shown = await mount(withServices(<ListAndSeries />, { ...servedBy(answers), navigation }));
    noteEpisodeReached(6, { season: 2, episodeId: 42 });
    act(() => {
      navigation.go({ screen: "series-page", collectionId: 6 });
    });
    await settleUntil(() => shown?.container.querySelector('a[href^="/titles/"]') !== null);
    expect(shown.container.querySelector("h2")?.textContent).toBe("Season 1");
    expect(document.activeElement?.getAttribute("href")).not.toBe("/titles/42");
    expect(episodeReachedOf(6)).toBeUndefined();
    expect(place.addresses).toEqual(["/browse?library=2", "/series/6"]);
  });

  it("is told of an episode played, as of one whose page was shown, to show its season", async () => {
    shown = await mount(
      withServices(
        <PlayTop
          titleName="Episode 42"
          isOwn
          video={null}
          plays={{
            itemId: 42,
            kind: "episode",
            episode: { seriesId: 7, seriesName: "Other Run", seasonNumber: 3, episodeNumber: 2 },
          }}
        >
          {null}
        </PlayTop>,
      ),
    );
    expect(episodeReachedOf(7)).toEqual({ season: 3, episodeId: 42 });
  });

  it("forgets, at each test's mount, an episode an earlier test reached, as a new tab would", async () => {
    noteEpisodeReached(6, { season: 2, episodeId: 42 });
    expect(episodeReachedOf(6)).toBeDefined();
    shown = await mount(withServices(<p>{"next test"}</p>));
    expect(episodeReachedOf(6)).toBeUndefined();
  });
});

describe("a series' next episode pressed", () => {
  /** The series' page, its next episode file 7 (episode 41), drawn with its Play; what it heard. */
  async function seriesWithItsNext(heard: Heard[]): Promise<{
    readonly navigation: ReturnType<typeof createNavigation>;
    readonly api: ReturnType<typeof servedBy>["api"];
    readonly play: Element | null;
  }> {
    const place = fakePlace("/series/6");
    const navigation = createNavigation(place, false);
    const withNext: SeriesDetail = {
      ...series,
      nextUp: {
        itemId: 41,
        name: "Episode 41",
        groupNumber: 1,
        numberInGroup: 1,
        fileId: 7,
        isPartway: false,
      },
    };
    const served = servedBy(
      { ...answers, "GET /items/6": [200, withNext], "POST /playback": [200, directDecision()] },
      heard,
    );
    shown = await mount(withServices(<Series id={6} />, { ...served, navigation }));
    const { container } = shown;
    await settleUntil(() => container.querySelector(".title__play-link") !== null);
    return { navigation, api: served.api, play: container.querySelector(".title__play-link") };
  }

  it("warms its next episode up as its Play is pressed, not once the Play page draws (the web client's architecture audit of 2026-11-10, Playback 1)", async () => {
    const heard: Heard[] = [];
    const { navigation, play } = await seriesWithItsNext(heard);
    expect(heard.some((each) => each.methodAndPath === "POST /playback")).toBe(false);
    await click(play);
    expect(navigation.route()).toEqual({
      screen: "play",
      fileId: 7,
      itemId: 41,
      start: fromTheStart,
    });
    // No Play page is drawn here: the press itself asked how the episode plays.
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /playback"));
    const asked = heard.filter((each) => each.methodAndPath === "POST /playback");
    expect(asked).toHaveLength(1);
    // Asked from where that Play starts, the episode's beginning (D743 §4).
    expect(asked.map((each) => bodyField(each, "startsAtMs"))).toEqual([0]);
  });

  // The press's warm-up waits on its code's import, which the Play page's own can beat: a warm-up
  // made after it asked again, and preloaded the episode in a hidden video beside the one playing,
  // to its end (together.spec.ts in check-pr, 2026-11-30).
  it("warms nothing where the Play page it opened asked how the episode plays first", async () => {
    const heard: Heard[] = [];
    const { api, play } = await seriesWithItsNext(heard);
    const { watchingOf } = await import("./watching.ts");
    act(() => {
      play?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
      // The Play page asks at once, before the press's import has come.
      void watchingOf(api).decide(7, testServices().playableFormats(), {
        cause: "playPage",
        itemId: 41,
      });
    });
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /playback"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(playbackCauses(heard)).toEqual(["playPage"]);
  });
});

describe("a series' page drawn from its one read (D477 §1)", () => {
  /** The series as its read answers it carrying season's first page, the episode id alone. */
  const carrying = (season: number, id: number): SeriesDetail => ({
    ...series,
    shownSeason: { seasonNumber: season, episodes: [episode(id, season)] },
  });
  const seasonReads = (heard: readonly Heard[]): string[] =>
    heard
      .map((each) => each.methodAndPath)
      .filter((methodAndPath) => methodAndPath.startsWith("GET /items/6/groups/"));
  const seriesRead = (heard: readonly Heard[]): Heard | undefined =>
    heard.find((each) => each.methodAndPath === "GET /items/6");

  it("draws its shown season's episodes from the series' read, reading no season of its own", async () => {
    const heard: Heard[] = [];
    const served = servedBy({ ...answers, "GET /items/6": [200, carrying(1, 41)] }, heard);
    shown = await mount(withServices(<Series id={6} />, served));
    const { container } = shown;
    await settleUntil(() => container.querySelector('a[href="/titles/41"]') !== null);
    expect(seasonReads(heard)).toEqual([]);
    expect(seriesRead(heard)?.query).toBeUndefined();
  });

  it("names the season it returns to in its read, and draws that season's episodes from it", async () => {
    const heard: Heard[] = [];
    const served = servedBy({ ...answers, "GET /items/6": [200, carrying(2, 42)] }, heard);
    shown = await mount(withServices(<Series id={6} season={2} />, served));
    const { container } = shown;
    await settleUntil(() => container.querySelector('a[href="/titles/42"]') !== null);
    expect(seriesRead(heard)?.query).toBe("?season=2");
    expect(seasonReads(heard)).toEqual([]);
  });

  /** A series' page at the season its address names, as the app routes it (app.tsx). */
  function RoutedSeries(): JSX.Element {
    const route = useRoute();
    return route.screen === "series-page" ? (
      <Series id={route.collectionId} season={route.season} />
    ) : (
      <p>{"elsewhere"}</p>
    );
  }

  it("reads a season the series' read did not carry, as another chosen", async () => {
    const heard: Heard[] = [];
    const navigation = createNavigation(fakePlace("/browse?library=2"), false);
    navigation.go({ screen: "series-page", collectionId: 6 });
    const served = servedBy({ ...answers, "GET /items/6": [200, carrying(1, 41)] }, heard);
    shown = await mount(withServices(<RoutedSeries />, { ...served, navigation }));
    const { container } = shown;
    await settleUntil(() => container.querySelector('a[href="/titles/41"]') !== null);
    await click(container.querySelector('.series__seasons a[href="/series/6?season=2"]'));
    await settleUntil(() => container.querySelector('a[href="/titles/42"]') !== null);
    expect(container.querySelector('a[href="/titles/41"]')).toBeNull();
    expect(seasonReads(heard)).toEqual(["GET /items/6/groups/2"]);
  });
});
