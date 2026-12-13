// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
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
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    localStorage.clear();
    document.documentElement.style.removeProperty("--poster-magnification");
  });

  /** Opens page's gear and steps the magnification down once; the root's size after it. */
  async function steppedDownOn(page: JSX.Element): Promise<string> {
    mounted = await mount(
      <BackgroundChangesContext value={neverAsks}>
        {withServices(page, servedBy(nothingListed, [], "token"))}
      </BackgroundChangesContext>,
    );
    const { container } = mounted;
    await settleUntil(() => buttonNamed(container, "Display") !== undefined);
    await click(buttonNamed(container, "Display"));
    await settleUntil(() => container.querySelector("dialog .stepper") !== null);
    await click(buttonNamed(container, "5% smaller"));
    return document.documentElement.style.getPropertyValue("--poster-magnification");
  }

  it("is on Home, and sets this device's magnification", async () => {
    expect(await steppedDownOn(<Home />)).toBe("0.95");
    expect(localStorage.getItem(magnificationKey)).toBe("95");
  });

  it.each<BrowseKind>(["film", "series"])("is on the page of every %s", async (kind) => {
    expect(await steppedDownOn(<Browse kind={kind} state={{}} />)).toBe("0.95");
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
