// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { sendFailuresTo } from "@orpheum/sdk/problem";
import { Activity, Profiler, act, useState, useSyncExternalStore, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Screen } from "./app.tsx";
import { WithKeptPage } from "./kept-page.tsx";
import { LibrariesReachedContext } from "./libraries-reached.ts";
import { answerFreshForMs } from "./answer-freshness.ts";
import { BackgroundChangesContext, type Poller } from "./polling.ts";
import { resumes, type Route } from "./router.ts";
import { useRoute } from "./services.ts";
import { mount, servedBy, settleUntil, type Heard, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import { useResource } from "./use-resource.ts";
import { ScreenCodeNotLoaded } from "./screen-code-load.ts";

/** Home's read with film 7 watched placed of a thousand milliseconds. */
function homeWith(placed: number): readonly [number, unknown] {
  return [
    200,
    {
      continueWatching: [
        { id: 7, name: "Film 7", libraryId: 1, fileId: 70, positionMs: placed, durationMs: 1000 },
      ],
      newestFilms: [],
      newestSeries: [],
    },
  ];
}

/** The screen of the route the services' navigation is at, as the app shows it. */
function Routed(): JSX.Element {
  return <Screen route={useRoute()} />;
}

/** Film 7's card in Continue watching, if drawn. */
function theCard(container: HTMLElement): Element | null {
  return container.querySelector('[aria-labelledby="continue-watching-heading"] .poster-card');
}

describe("the page under Play (D637)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
  });

  it("keeps Home, its poll stopped and nothing read while Play shows, and reads it again as it shows", async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /home": [homeWith(250), homeWith(600)],
        "POST /playback": [200, directDecision({ resumePositionMs: 0 })],
        // The bar's read of the film being started, as it goes in the bar (D787 §1).
        "GET /items/7": [200, { id: 7, kind: "film", name: "Film 7" }],
        "GET /files/70/waits": [200, {}],
        "GET /files/70/up-next": [200, {}],
        "GET /files/70/trickplay": [404, {}],
        "DELETE /playback/t": [204, null],
      },
      heard,
      "token",
    );
    services.navigation.replace({ screen: "home" });
    let polls = 0;
    const counting: Poller = {
      start: () => {
        polls += 1;
        return () => {
          polls -= 1;
        };
      },
    };
    mounted = await mount(
      withServices(
        <BackgroundChangesContext value={counting}>
          <LibrariesReachedContext
            value={{ libraries: { state: "loaded", value: [] }, readAgain: () => undefined }}
          >
            <Routed />
          </LibrariesReachedContext>
        </BackgroundChangesContext>,
        services,
      ),
    );
    const { container } = mounted;
    const card = theCard(container);
    expect(card?.querySelector("progress")?.getAttribute("value")).toBe("25");
    expect(polls).toBe(1);
    const play: Route = { screen: "play", fileId: 70, itemId: 7, start: resumes };
    await act(async () => {
      services.navigation.go(play);
      await Promise.resolve();
    });
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /playback"));
    // Kept, hidden, its poll stopped: nothing of Home runs while Play shows.
    expect(card?.isConnected).toBe(true);
    expect(polls).toBe(0);
    const readsOfHome = (): number =>
      heard.filter((each) => each.methodAndPath === "GET /home").length;
    expect(readsOfHome()).toBe(1);
    // Play shown longer than Home's answer stays fresh, so Home showing again reads (D891 §3).
    vi.setSystemTime(Date.now() + answerFreshForMs);
    await act(async () => {
      services.navigation.back();
      await Promise.resolve();
    });
    await settleUntil(() => card?.querySelector("progress")?.getAttribute("value") === "60");
    // The very card, at the film's new place: read again as it shows, not drawn anew.
    expect(theCard(container)).toBe(card);
    // Read again as it shows, and once more as the film's last report lands (D763 §3).
    await settleUntil(() => readsOfHome() === 3);
    expect(readsOfHome()).toBe(3);
    expect(polls).toBe(1);
  });
});

describe("a read shown again as its page shows again (D637)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("draws nothing anew where its answer has not changed", async () => {
    const services = servedBy({ "GET /home": homeWith(250) }, [], "token");
    // What the read's component draws, as Home draws its rows: drawn again only when the read gives
    // it something new. The component itself React may call, and then leave what it draws be.
    let draws = 0;
    const Reader = (): JSX.Element => {
      // A key of its own: what it reads is the whole answer, not Home's rows (home-read.ts's key).
      const [home] = useResource("rows", async () => await services.api.GET("/home"));
      return (
        <Profiler
          id="rows"
          onRender={() => {
            draws += 1;
          }}
        >
          <p>{home.state}</p>
        </Profiler>
      );
    };
    // Shown or hidden as the test says, one element of Reader throughout, as the kept page's is
    // (WithKeptPage).
    let isShown = true;
    const listeners = new Set<() => void>();
    const showing = {
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      read: () => isShown,
    };
    const show = async (isNowShown: boolean): Promise<void> => {
      await act(async () => {
        isShown = isNowShown;
        for (const listener of listeners) {
          listener();
        }
        await Promise.resolve();
      });
    };
    const reader = <Reader />;
    const Kept = (): JSX.Element => {
      const isShownNow = useSyncExternalStore(showing.subscribe, showing.read);
      return <Activity mode={isShownNow ? "visible" : "hidden"}>{reader}</Activity>;
    };
    mounted = await mount(withServices(<Kept />, services));
    await settleUntil(() => mounted?.container.textContent === "loaded");
    await show(false);
    const before = draws;
    await show(true);
    await settleUntil(() => mounted?.container.textContent === "loaded");
    expect(draws).toBe(before);
  });
});

describe("Play's code not loaded over a kept page (D637)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    sendFailuresTo(() => undefined);
    vi.restoreAllMocks();
  });

  it("says so in Play's place and keeps the page under it, the very page on Back", async () => {
    sendFailuresTo(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let made = 0;
    const Home = (): JSX.Element => {
      const [which] = useState(() => (made += 1));
      return <p className="home">home {which}</p>;
    };
    const NotLoaded = (): JSX.Element => {
      throw new ScreenCodeNotLoaded("play", new TypeError("Failed to fetch"));
    };
    const screenOf = (route: Route): JSX.Element =>
      route.screen === "play" ? <NotLoaded /> : <Home />;
    const Shown = (): JSX.Element => <WithKeptPage route={useRoute()} screenOf={screenOf} />;
    const services = servedBy({}, [], "token");
    services.navigation.replace({ screen: "home" });
    mounted = await mount(withServices(<Shown />, services));
    const { container } = mounted;
    const home = container.querySelector(".home");
    expect(home?.textContent).toBe("home 1");
    await act(async () => {
      services.navigation.go({ screen: "play", fileId: 70, itemId: 7, start: resumes });
      await Promise.resolve();
    });
    await settleUntil(() => container.querySelector('[role="alert"]') !== null);
    expect(home?.isConnected).toBe(true);
    await act(async () => {
      services.navigation.back();
      await Promise.resolve();
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector(".home")).toBe(home);
    expect(made).toBe(1);
  });
});
