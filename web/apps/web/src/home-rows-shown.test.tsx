// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { browserStorage } from "./browser-storage.ts";
import { Home } from "./home.tsx";
import { homeRowsShownKey } from "./home-rows-shown.ts";
import { mount, servedBy, settleUntil, unanswered, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

const libraries = { libraries: [{ id: 1, name: "Films", kind: "film" }] };

const homeAnswer = {
  newestFilms: [
    { id: 8, name: "Nosferatu", identificationState: "identified", libraryId: 1, addedAt: 8 },
  ],
};

describe("Home's rows from its first frame (the owner, 2026-11-28)", () => {
  let mounted: Mounted | undefined;
  beforeEach(() => {
    browserStorage().removeItem(homeRowsShownKey);
  });
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    browserStorage().removeItem(homeRowsShownKey);
  });

  it("draws the rows this device last showed, headings and waiting posters, until the read answers", async () => {
    browserStorage().setItem(homeRowsShownKey, JSON.stringify(["continueWatching", "film"]));
    const waiting = servedBy(
      { "GET /home": [unanswered], "GET /libraries": [200, libraries] },
      [],
      "token",
    );
    mounted = await mount(withServices(<Home />, waiting));
    const { container } = mounted;
    const headings = [...container.querySelectorAll("h2")].map((each) => each.textContent);
    expect(headings).toEqual(["Continue watching", "New films"]);
    expect(container.querySelectorAll(".poster-waiting").length).toBeGreaterThan(0);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
  });

  it("replaces them with the answer's rows, and remembers the rows it drew", async () => {
    browserStorage().setItem(homeRowsShownKey, JSON.stringify(["continueWatching", "film"]));
    const answered = servedBy(
      { "GET /home": [200, homeAnswer], "GET /libraries": [200, libraries] },
      [],
      "token",
    );
    mounted = await mount(withServices(<Home />, answered));
    const { container } = mounted;
    await settleUntil(() => container.querySelector(".poster-card__name") !== null);
    expect([...container.querySelectorAll("h2")].map((each) => each.textContent)).toEqual([
      "New films",
    ]);
    expect(container.querySelector(".poster-waiting")).toBeNull();
    expect(browserStorage().getItem(homeRowsShownKey)).toBe(JSON.stringify(["film"]));
  });

  it("draws no row before the read answers on a device that remembers none", async () => {
    const waiting = servedBy(
      { "GET /home": [unanswered], "GET /libraries": [200, libraries] },
      [],
      "token",
    );
    mounted = await mount(withServices(<Home />, waiting));
    expect(mounted.container.querySelectorAll("h2")).toHaveLength(0);
    expect(mounted.container.querySelector(".poster-waiting")).toBeNull();
  });
});
