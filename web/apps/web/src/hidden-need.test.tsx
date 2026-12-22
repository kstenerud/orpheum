// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { createHiddenNeed, useShowsARemote } from "./hidden-need.ts";
import type { FilmsPage } from "./page-freezes.ts";
import { mount } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

/** A page whose one video, paused at first, plays or ends as the test says. */
function pageWithVideo(): {
  readonly page: FilmsPage;
  readonly play: () => void;
  readonly end: () => void;
} {
  const video = { paused: true, ended: false };
  return {
    page: { querySelectorAll: () => [video] },
    play: () => {
      video.paused = false;
    },
    end: () => {
      video.ended = true;
    },
  };
}

/** A page part that shows a remote, as a cast's page does (guest-cast-page.tsx, play-castee.tsx). */
function ShowsARemote(): null {
  useShowsARemote();
  return null;
}

describe("what a page needs of its WebRTC connection while hidden (D482 §3)", () => {
  it("needs it while a film plays in the page, read as each try is weighed, not once it pauses or ends", () => {
    const video = pageWithVideo();
    const need = createHiddenNeed(video.page);
    expect(need.isNeeded()).toBe(false);
    video.play();
    expect(need.isNeeded()).toBe(true);
    video.end();
    expect(need.isNeeded()).toBe(false);
  });

  it("needs it while any cast's remote is shown, each mark's removal counted once", () => {
    const need = createHiddenNeed(pageWithVideo().page);
    const first = need.remoteShown();
    const second = need.remoteShown();
    first();
    first();
    expect(need.isNeeded()).toBe(true);
    second();
    expect(need.isNeeded()).toBe(false);
  });

  it("is marked by a remote for as long as it is up", async () => {
    const hiddenNeed = createHiddenNeed(document);
    const mounted = await mount(
      withServices(<ShowsARemote />, {
        ...testServices(),
        hiddenNeed,
      }),
    );
    expect(hiddenNeed.isNeeded()).toBe(true);
    mounted.unmount();
    expect(hiddenNeed.isNeeded()).toBe(false);
  });
});
