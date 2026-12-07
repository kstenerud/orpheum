// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { Activity, act, useState, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { hiddenPageKeepsInterestMs, usePageInterest } from "./page-interest.ts";
import { Series, type SeriesDetail } from "./series.tsx";
import { mount, servedBy, settleUntil, type Heard, type Mounted } from "./test-dom.tsx";
import { hideTheDocument } from "./test-hidden.ts";
import { withServices } from "./test-services.tsx";

const series: SeriesDetail = {
  id: 20,
  kind: "series",
  name: "Glass Tide",
  art: {},
  seasons: [
    { seasonNumber: 1, episodeCount: 1 },
    { seasonNumber: 2, episodeCount: 1 },
  ],
};

/** What the page said of its interest: each PUT of /interest/page with its body, each DELETE with its query. */
function interestHeard(heard: readonly Heard[]): string[] {
  return heard
    .filter((request) => request.methodAndPath.endsWith("/interest/page"))
    .map((request) =>
      request.methodAndPath.startsWith("PUT")
        ? `${request.methodAndPath} ${JSON.stringify(request.body)}`
        : request.methodAndPath + (request.query ?? ""),
    );
}

describe("usePageInterest", () => {
  it("says the season a series' page shows, and the series' own page none (the owner, 2026-10-24)", async () => {
    for (const { season, body, query } of [
      { season: 2, body: '{"item":20,"group":2}', query: "?item=20&group=2" },
      { season: undefined, body: '{"item":20}', query: "?item=20" },
    ]) {
      const heard: Heard[] = [];
      const services = servedBy(
        {
          "GET /items/20": [200, series],
          "GET /items/20/groups/1": [200, { episodes: [] }],
          "GET /items/20/groups/2": [200, { episodes: [] }],
          "PUT /interest/page": [204, null],
          "DELETE /interest/page": [204, null],
        },
        heard,
      );
      const page = await mount(withServices(<Series id={20} season={season} />, services));
      expect(interestHeard(heard)).toContain(`PUT /interest/page ${body}`);
      page.unmount();
      await settleUntil(() =>
        heard.some((request) => request.methodAndPath === "DELETE /interest/page"),
      );
      expect(interestHeard(heard).at(-1)).toBe(`DELETE /interest/page${query}`);
    }
  });
});

/** Film 30's page, as far as its interest goes; kept hidden under Play while keepUnder is called with true. */
function FilmPage(props: {
  readonly keepUnder: (call: (isKept: boolean) => void) => void;
}): JSX.Element {
  const [isKept, setIsKept] = useState(false);
  props.keepUnder(setIsKept);
  return (
    <Activity mode={isKept ? "hidden" : "visible"}>
      <Interested />
    </Activity>
  );
}

/** What says film 30's interest. */
function Interested(): null {
  usePageInterest(30);
  return null;
}

/** Advances the fake clock ms, letting what it sets off be heard. */
async function waitMs(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("a page's interest as its tab hides (D341 §1)", () => {
  let mounted: Mounted | undefined;
  let showTheDocument: (() => void) | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    showTheDocument?.();
    showTheDocument = undefined;
    vi.useRealTimers();
  });

  async function filmPage(heard: Heard[]): Promise<(isKept: boolean) => void> {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    const services = servedBy(
      { "PUT /interest/page": [204, null], "DELETE /interest/page": [204, null] },
      heard,
    );
    let keep: (isKept: boolean) => void = () => undefined;
    mounted = await mount(
      withServices(
        <FilmPage
          keepUnder={(call) => {
            keep = call;
          }}
        />,
        services,
      ),
    );
    await settleUntil(() => interestHeard(heard).length === 1);
    return keep;
  }

  it("keeps it through 30 s hidden, drops it at 30 s, and says it again as the tab shows", async () => {
    const heard: Heard[] = [];
    await filmPage(heard);
    showTheDocument = hideTheDocument();
    await waitMs(hiddenPageKeepsInterestMs - 1000);
    // Still said, every interestSaidEverySeconds, and never dropped within the grace.
    expect(interestHeard(heard)).not.toContain("DELETE /interest/page?item=30");
    expect(interestHeard(heard).at(-1)).toBe('PUT /interest/page {"item":30}');
    await waitMs(1000);
    await settleUntil(() => interestHeard(heard).at(-1) === "DELETE /interest/page?item=30");
    const dropped = interestHeard(heard).length;
    await waitMs(60_000);
    expect(interestHeard(heard)).toHaveLength(dropped);
    showTheDocument();
    showTheDocument = undefined;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await settleUntil(() => interestHeard(heard).length === dropped + 1);
    expect(interestHeard(heard).at(-1)).toBe('PUT /interest/page {"item":30}');
  });

  it("needs no word again where the tab shows within the grace", async () => {
    const heard: Heard[] = [];
    await filmPage(heard);
    showTheDocument = hideTheDocument();
    await waitMs(10_000);
    showTheDocument();
    showTheDocument = undefined;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitMs(hiddenPageKeepsInterestMs);
    expect(interestHeard(heard)).not.toContain("DELETE /interest/page?item=30");
  });

  it("drops it at once as the page is kept under Play, the tab shown (D637)", async () => {
    const heard: Heard[] = [];
    const keep = await filmPage(heard);
    act(() => {
      keep(true);
    });
    await settleUntil(() => interestHeard(heard).at(-1) === "DELETE /interest/page?item=30");
  });
});
