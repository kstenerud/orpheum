// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// Full screen's way back on the Play page of a guest's group film (P17, P18; D787 §7): the page has
// no page above it, and its × (D800) asks before the guest leaves, as the bar's does.

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { OverlayBack } from "./play-up.tsx";
import { PlayItemContext, PlayLeavingContext, PlayUpwardContext } from "./play-upward.ts";
import { buttonWithText, click, mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { filmDetail } from "./test-walk.tsx";
import { titleCrumb } from "./upward.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const noPageAbove = { crumbs: [], here: "The group's film" };

const leaving = {
  membership: { sessionId: 1, credential: "viewer-credential" },
  onLeft: (): void => undefined,
};

describe("full screen's way back for a guest (P17, P18; D787 §7)", () => {
  it("is a × that asks before leaving, where the page has no page above it", async () => {
    mounted = await mount(
      withServices(
        <PlayUpwardContext value={noPageAbove}>
          <PlayLeavingContext value={leaving}>
            <OverlayBack isFilmNamed />
          </PlayLeavingContext>
        </PlayUpwardContext>,
        servedBy({}),
      ),
    );
    const way = mounted.container.querySelector<HTMLButtonElement>("button.player-back");
    expect(way).not.toBeNull();
    expect(mounted.container.querySelector("a")).toBeNull();
    await click(way);
    await settleUntil(() => document.querySelector("dialog[open]") !== null);
    const asked = document.querySelector<HTMLDialogElement>("dialog[open]");
    expect(asked?.textContent).toContain("Leave Watch Together?");
    expect(buttonWithText(asked ?? document.body, "Keep watching")).toBeDefined();
  });

  it("names a film with no poster by its still in the No poster card, as Home does", async () => {
    const posterless = { ...filmDetail(106, "First Cut"), art: { noPosterStillSha256: "5711" } };
    mounted = await mount(
      withServices(
        <PlayUpwardContext value={{ crumbs: [titleCrumb(106, "First Cut")], here: "First Cut" }}>
          <PlayItemContext value={106}>
            <OverlayBack isFilmNamed />
          </PlayItemContext>
        </PlayUpwardContext>,
        servedBy({ "GET /items/106": [200, posterless] }, [], "token"),
      ),
    );
    await settleUntil(() => mounted?.container.querySelector(".player-back__title") !== null);
    const still = mounted.container.querySelector(
      ".player-back .poster--with-still img.poster__still",
    );
    expect(still?.getAttribute("src")).toBe("/api/v1/bytes/art/5711/landscape-s.webp");
  });

  it("is none for anyone else where the page has no page above it", async () => {
    mounted = await mount(
      withServices(
        <PlayUpwardContext value={noPageAbove}>
          <OverlayBack isFilmNamed />
        </PlayUpwardContext>,
        servedBy({}),
      ),
    );
    expect(mounted.container.querySelector(".player-back")).toBeNull();
  });
});
