// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// Full screen's way back on a Watch Together guest's page (P9, P17): × for it leaves the session
// (D800), the film named as the session names it to every member, a guest by link who reads no title
// among them too (D762, D787 §9). It drew a bare ‹ in a button's box (the owner, 2026-12-22: "I
// don't see the episode info, only a "<" button that looks different than usual").

import "./i18n.ts";

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import { settleUntil } from "./test-dom.tsx";
import { onTheGroupsFilm, welcome } from "./test-group-guest.tsx";

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  Reflect.deleteProperty(document, "fullscreenElement");
});

/** The guest's way back in full screen, the session's group being group. */
async function wayBackOver(
  group: Readonly<Record<string, unknown>>,
): Promise<{ way: Element | null; unmount: () => void }> {
  const { sockets, mounted } = await onTheGroupsFilm(<App />);
  await sockets.session.say({
    ...welcome,
    group: { state: "playing", positionMs: 0, rate: 1, fileId: 5, ...group },
  });
  const stage = mounted.container.querySelector(".film-player__stage");
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => stage });
  act(() => {
    document.dispatchEvent(new Event("fullscreenchange"));
  });
  await settleUntil(
    () => mounted.container.querySelector("button.player-back .player-back__title") !== null,
  );
  return { way: mounted.container.querySelector("button.player-back"), unmount: mounted.unmount };
}

describe("a guest's way back in full screen (P9, P17, D800)", () => {
  it("is a × with the poster, the session's name for the episode and its show and place", async () => {
    const { way, unmount } = await wayBackOver({
      filmName: "Copper Kettle",
      posterSha256: "a".repeat(64),
      showName: "Brass Arena",
      seasonNumber: 1,
      episodeNumber: 4,
    });
    expect(way?.querySelector(".player-back__title")?.textContent).toBe("Copper Kettle");
    expect(way?.querySelector(".player-back__line")?.textContent).toBe("Brass Arena · S1 E4");
    expect(way?.querySelector(".player-back__poster")).not.toBeNull();
    // The cross, not the chevron (player-icons.tsx).
    expect(way?.querySelector(".player-back__arrow path")?.getAttribute("d")).toMatch(/^M5\.6/);
    unmount();
  });

  it("names a film with no poster by the session's still in the No poster card, as Home does", async () => {
    const { way, unmount } = await wayBackOver({ filmName: "Copper Kettle", stillSha256: "5711" });
    const still = way?.querySelector(".poster--with-still img.poster__still");
    expect(still?.getAttribute("src")).toBe("/api/v1/bytes/art/5711/landscape-s.webp");
    unmount();
  });
});
