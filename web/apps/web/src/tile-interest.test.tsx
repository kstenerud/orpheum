// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PosterGrid } from "./browse.tsx";
import { hiddenPageKeepsInterestMs } from "./page-interest.ts";
import { hideTheDocument } from "./test-hidden.ts";
import { bodyField, mount, servedBy, settleUntil, type Heard } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import type { Entry } from "./items-pages.ts";

/** An IntersectionObserver a test drives: it keeps what it watches, and the test says what shows. */
class HandObserver {
  static all: HandObserver[] = [];
  readonly watched = new Set<Element>();
  constructor(readonly tell: (entries: { target: Element; isIntersecting: boolean }[]) => void) {
    HandObserver.all.push(this);
  }
  observe(element: Element): void {
    this.watched.add(element);
  }
  unobserve(element: Element): void {
    this.watched.delete(element);
  }
  disconnect(): void {
    this.watched.clear();
  }
}

/** Films 1 to 4, each a tile of the grid. */
const films = [1, 2, 3, 4].map((id): Entry => ({
  id,
  kind: "film",
  name: `Film ${String(id)}`,
  identificationState: "identified",
  addedAtMs: 1,
}));

/** What the grid said of its tiles: each PUT's item ids, and each DELETE. */
function tilesSaid(heard: readonly Heard[]): string[] {
  return heard
    .filter((request) => request.methodAndPath.endsWith("/interest/tiles"))
    .map((request) =>
      request.methodAndPath.startsWith("PUT")
        ? `PUT ${JSON.stringify(bodyField(request, "items"))}`
        : request.methodAndPath,
    );
}

afterEach(() => {
  HandObserver.all = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a grid's tiles in view (D362 §4)", () => {
  it("says the tiles in view once they settle, those scrolled to in their place, and none when it goes", async () => {
    vi.stubGlobal("IntersectionObserver", HandObserver);
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    const heard: Heard[] = [];
    const services = servedBy(
      { "PUT /interest/tiles": [204, null], "DELETE /interest/tiles": [204, null] },
      heard,
    );
    const grid = await mount(withServices(<PosterGrid entries={films} />, services));
    const tile = (index: number): Element => {
      const found = grid.container.querySelectorAll(".poster-card")[index];
      if (found === undefined) {
        throw new Error(`no tile ${String(index)}`);
      }
      return found;
    };
    const observer = HandObserver.all.find((each) => each.watched.size === films.length);
    act(() => {
      observer?.tell([
        { target: tile(0), isIntersecting: true },
        { target: tile(1), isIntersecting: true },
      ]);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await settleUntil(() => tilesSaid(heard).length === 1);
    expect(tilesSaid(heard)).toEqual(["PUT [1,2]"]);
    act(() => {
      observer?.tell([
        { target: tile(0), isIntersecting: false },
        { target: tile(2), isIntersecting: true },
      ]);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await settleUntil(() => tilesSaid(heard).length === 2);
    expect(tilesSaid(heard)).toEqual(["PUT [1,2]", "PUT [2,3]"]);
    grid.unmount();
    await settleUntil(() => tilesSaid(heard).at(-1) === "DELETE /interest/tiles");
  });
});

describe("a grid as the tiles in view change (web architecture audit, 2026-11-10)", () => {
  it("is not drawn again, only what says them", async () => {
    vi.stubGlobal("IntersectionObserver", HandObserver);
    const services = servedBy({ "PUT /interest/tiles": [204, null] }, []);
    // The grid draws its tiles by mapping its entries: each draw of the grid maps them once more.
    const entries = [...films];
    let draws = 0;
    Object.defineProperty(entries, "map", {
      value: (...mapping: Parameters<Entry[]["map"]>) => {
        draws += 1;
        return films.map(...mapping);
      },
    });
    const grid = await mount(withServices(<PosterGrid entries={entries} />, services));
    const drawn = draws;
    const observer = HandObserver.all.find((each) => each.watched.size === films.length);
    const tiles = [...grid.container.querySelectorAll(".poster-card")];
    act(() => {
      observer?.tell(tiles.slice(0, 2).map((target) => ({ target, isIntersecting: true })));
    });
    act(() => {
      observer?.tell(tiles.slice(1, 4).map((target) => ({ target, isIntersecting: true })));
    });
    expect(observer).toBeDefined();
    expect(draws).toBe(drawn);
    grid.unmount();
  });
});

describe("a grid's tiles as its tab hides (D341 §1)", () => {
  it("keeps them through 30 s hidden, says none at 30 s, and says them again as the tab shows", async () => {
    vi.stubGlobal("IntersectionObserver", HandObserver);
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    const heard: Heard[] = [];
    const services = servedBy(
      { "PUT /interest/tiles": [204, null], "DELETE /interest/tiles": [204, null] },
      heard,
    );
    const grid = await mount(withServices(<PosterGrid entries={films} />, services));
    const observer = HandObserver.all.find((each) => each.watched.size === films.length);
    const tiles = [...grid.container.querySelectorAll(".poster-card")];
    act(() => {
      observer?.tell(tiles.slice(0, 2).map((target) => ({ target, isIntersecting: true })));
    });
    const waitMs = async (ms: number): Promise<void> => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    };
    await waitMs(500);
    await settleUntil(() => tilesSaid(heard).length === 1);
    let showTheDocument: (() => void) | undefined = hideTheDocument();
    try {
      await waitMs(hiddenPageKeepsInterestMs - 1000);
      expect(tilesSaid(heard)).not.toContain("DELETE /interest/tiles");
      await waitMs(1000);
      await settleUntil(() => tilesSaid(heard).at(-1) === "DELETE /interest/tiles");
      const dropped = tilesSaid(heard).length;
      await waitMs(60_000);
      expect(tilesSaid(heard)).toHaveLength(dropped);
      showTheDocument();
      showTheDocument = undefined;
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await waitMs(500);
      await settleUntil(() => tilesSaid(heard).length === dropped + 1);
      expect(tilesSaid(heard).at(-1)).toBe("PUT [1,2]");
    } finally {
      showTheDocument?.();
      grid.unmount();
    }
  });
});
