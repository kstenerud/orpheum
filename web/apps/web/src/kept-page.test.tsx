// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { Activity, Profiler, act, useSyncExternalStore, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { Screen } from "./app.tsx";
import { LibrariesReachedContext } from "./libraries-reached.ts";
import { BackgroundChangesContext, type Poller } from "./polling.ts";
import { resumes, type Route } from "./router.ts";
import { useRoute } from "./services.tsx";
import { mount, servedBy, settleUntil, type Heard, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import { useResource } from "./use-resource.ts";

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
  });

  it("keeps Home, its poll stopped and nothing read while Play shows, and reads it again as it shows", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /home": [homeWith(250), homeWith(600)],
        "POST /playback": [200, directDecision({ resumePositionMs: 0 })],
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
    await act(async () => {
      services.navigation.back();
      await Promise.resolve();
    });
    await settleUntil(() => card?.querySelector("progress")?.getAttribute("value") === "60");
    // The very card, at the film's new place: read again as it shows, not drawn anew.
    expect(theCard(container)).toBe(card);
    expect(readsOfHome()).toBe(2);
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
      const [home] = useResource("home", async () => await services.api.GET("/home"));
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
