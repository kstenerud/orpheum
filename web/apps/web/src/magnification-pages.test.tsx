// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JSX } from "react";

import { Browse, type BrowseKind } from "./browse.tsx";
import { Home } from "./home.tsx";
import { magnificationKey } from "./magnification.ts";
import { BackgroundChangesContext, type Poller } from "./polling.ts";
import { buttonNamed, click, mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** A poller that never asks: each page is read once. */
const neverAsks: Poller = { start: () => () => undefined };

/** A server with no library and nothing to list. */
const nothingListed = {
  "GET /home": [200, { continueWatching: [], newestFilms: [], newestSeries: [] }],
  "GET /libraries": [200, { libraries: [] }],
  "GET /items": [200, { items: [] }],
  "GET /me": [200, { id: 1, name: "owner", role: "user", isAdmin: false, preferences: {} }],
} as const;

describe("the gear of a page of posters (D694 §3)", () => {
  let mounted: Mounted | undefined;
  /** A computer's 1920-pixel screen and mouse: nine posters a row its own. */
  beforeEach(() => {
    vi.stubGlobal("screen", { width: 1920, height: 1080 });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    mounted?.unmount();
    mounted = undefined;
    localStorage.clear();
    document.documentElement.removeAttribute("style");
  });

  /** Opens page's gear and makes the posters smaller once; the root's poster width after it. */
  async function steppedDownOn(page: JSX.Element): Promise<string> {
    mounted = await mount(
      <BackgroundChangesContext value={neverAsks}>
        {withServices(page, servedBy(nothingListed, [], "token"))}
      </BackgroundChangesContext>,
    );
    const { container } = mounted;
    await settleUntil(() => buttonNamed(container, "Display") !== undefined);
    await click(buttonNamed(container, "Display"));
    await settleUntil(() => buttonNamed(container, "Smaller posters") !== undefined);
    await click(buttonNamed(container, "Smaller posters"));
    return document.documentElement.style.getPropertyValue("--poster-width");
  }

  // Ten a row across the screen: 1920 less a 2rem margin, a 4rem gutter and nine 0.75rem gaps.
  it("is on Home, and sets this device's posters a row", async () => {
    expect(await steppedDownOn(<Home />)).toBe("171px");
    expect(localStorage.getItem(magnificationKey)).toBe("10");
  });

  it.each<BrowseKind>(["film", "series"])("is on the page of every %s", async (kind) => {
    expect(await steppedDownOn(<Browse kind={kind} state={{}} />)).toBe("171px");
  });

  // The owner, 2026-12-13: "The gear is placed too close to the sort and filter gadget, and the
  // outline ends up running into the adjacent item": a row's gap is the layout part's, not each
  // page's own.
  it.each([
    ["Home", <Home key="home" />, "layout-space-4"],
    ["a listing", <Browse key="films" kind="film" state={{}} />, "layout-space-3"],
  ] as const)("is laid beside its neighbours by a Cluster on %s", async (_name, page, space) => {
    await steppedDownOn(page);
    const row = buttonNamed(mounted!.container, "Display")?.closest(".cluster");
    expect(row?.classList.contains(space)).toBe(true);
  });
});
